"""Inicio de sesión (usuario y clave -> token JWT) y cambio de contraseña.

El cambio de contraseña vive aquí y no en el panel de administración porque es
del USUARIO, no del administrador: cada persona elige la suya. El panel solo
puede RESTABLECERLA, y al hacerlo la deja marcada como temporal.
"""

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import select, or_, func
from sqlalchemy.ext.asyncio import AsyncSession

from tiqsi.modulo import opcional

from app.config import config, ve_generador_prompts
from app.db import obtener_sesion
from app.servicios import limites_ingreso, mini_app, modulos, perfil
from app.servicios.cuentas import DOMINIO
from app.modelos import SolicitudClave, Usuario
from app.seguridad import (
    VIA_TELEGRAM,
    crear_token,
    hashear_clave,
    usuario_autenticado,
    validar_clave,
    verificar_clave,
)

router = APIRouter(prefix="/api/auth", tags=["autenticación"])


class Credenciales(BaseModel):
    usuario: str
    clave: str


class IngresoTelegram(BaseModel):
    """El `initData` que Telegram entrega a la Mini App (no es una credencial escrita por nadie: es una firma)."""

    init_data: str = Field(max_length=4096)


class CambioClavePropia(BaseModel):
    clave_actual: str
    clave_nueva: str = Field(max_length=200)


class OlvideClave(BaseModel):
    usuario: str = Field(max_length=50)
    nota: str = Field(default="", max_length=500)


@router.post("/login")
async def iniciar_sesion(
    credenciales: Credenciales,
    peticion: Request,
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    # Se entra con el usuario, con el correo institucional completo o con su
    # parte local (rquispe@entidad.gob.pe o rquispe): así una cuenta antigua cuyo
    # usuario no coincide con el correo sigue entrando de las dos formas.
    ingresado = credenciales.usuario.strip().lower()
    local = ingresado.split("@", 1)[0]
    # Límite de fallos por conexión (AD-01, servicios/limites_ingreso.py): se mira antes de la clave.
    ip = limites_ingreso.conexion(peticion)
    limites_ingreso.antes_de_ingresar(ip, ingresado)
    usuario = (
        await sesion.execute(
            select(Usuario).where(
                or_(
                    Usuario.nombre_usuario == ingresado,
                    func.lower(Usuario.email) == ingresado,
                    func.lower(Usuario.email) == f"{local}@{DOMINIO}",
                )
            ).order_by(Usuario.id)
        )
    ).scalars().first()
    if (
        usuario is None
        or not usuario.activo
        or not verificar_clave(credenciales.clave, usuario.clave_hash)
    ):
        limites_ingreso.ingreso_fallido(ip, ingresado)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Usuario o contraseña incorrectos.",
        )
    return await datos_de_ingreso(sesion, usuario)


async def datos_de_ingreso(sesion: AsyncSession, usuario: Usuario) -> dict:
    """La sesión y lo que la web guarda al entrar: la misma respuesta con la contraseña y con la huella
    (api/llaves_acceso.py)."""
    return {
        "token": crear_token(usuario),
        "usuario": {
            "nombre": usuario.nombre_completo,
            # Con qué cuenta se entró: con la huella nadie escribió el usuario.
            "cuenta": usuario.nombre_usuario,
            "rol": usuario.rol,
            # Clave TEMPORAL (la puso el administrador): la interfaz manda
            # directo a la pantalla de cambio y el servidor bloquea el resto.
            "debe_cambiar_clave": usuario.debe_cambiar_clave,
            # Después de la contraseña, el paso de bienvenida (2026-10-18): sus datos.
            "debe_completar_datos": await _pide_datos(sesion, usuario),
            # La página «Generador de prompts», solo para su dueño (2026-11-16).
            "generador_prompts": ve_generador_prompts(usuario.nombre_usuario),
        },
    }


async def _pide_datos(sesion: AsyncSession, usuario: Usuario) -> bool:
    cfg = perfil.normalizar_primer_ingreso(await modulos.ajuste_cacheado(sesion, perfil.CLAVE_PRIMER_INGRESO))
    return perfil.pide_bienvenida(usuario, cfg)


# Lo que cuenta el límite de intentos cuando se entra por la Mini App: no hay un usuario escrito que contar, así que
# se cuenta la conexión. Un atacante que pruebe `initData` inventados queda igual de limitado que probando claves.
_ETIQUETA_TELEGRAM = "«telegram»"


@router.post("/telegram")
async def iniciar_sesion_telegram(
    datos: IngresoTelegram,
    peticion: Request,
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    """La sesión de la MINI APP de Telegram (2026-12-09, `docs/plataforma/propuesta-mini-app-telegram.md`).

    No es una puerta nueva: es un CANJE, como los tokens de carga y los de studios. Telegram firma con el token del
    bot los datos de quien abrió la Mini App; el puente comprueba esa firma (el token es suyo, no de Qillqa) y dice a
    qué cuenta de Qillqa está vinculada; Qillqa emite la sesión de siempre, con dos diferencias: lleva
    `via: "telegram"` y dura `QILLQA_TELEGRAM_HORAS_SESION` horas en vez de las doce de la web. Lo que esa marca no
    deja hacer está en `seguridad.vedado_en_telegram`.

    Nunca dice «usuario o contraseña incorrectos», porque aquí nadie escribió ninguna: un 403 significa que esa
    cuenta de Telegram no está vinculada a una de Qillqa, y el mensaje lo explica.
    """
    ip = limites_ingreso.conexion(peticion)
    limites_ingreso.antes_de_ingresar(ip, _ETIQUETA_TELEGRAM)
    chat = opcional("conversaciones.v1")
    quien = getattr(chat, "ingreso_telegram", None) if chat is not None else None
    if quien is None:
        # El chat no está montado, o es de antes de esta capacidad: la Mini App no puede identificar a nadie.
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="El puente con Telegram no está disponible. Abra Qillqa en el navegador.",
        )
    identidad = quien(datos.init_data, config.qillqa_telegram_segundos_initdata)
    if identidad is None:
        limites_ingreso.ingreso_fallido(ip, _ETIQUETA_TELEGRAM)
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Esta cuenta de Telegram no está vinculada a una de Qillqa. Pida que la vinculen en "
                   "Administración, o entre al sistema desde el navegador.",
        )
    usuario = (
        await sesion.execute(
            select(Usuario).where(Usuario.nombre_usuario == identidad["usuario"])
        )
    ).scalar_one_or_none()
    if usuario is None or not usuario.activo:
        limites_ingreso.ingreso_fallido(ip, _ETIQUETA_TELEGRAM)
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="La cuenta vinculada a esta cuenta de Telegram ya no está activa.",
        )
    if usuario.debe_cambiar_clave:
        # Si no, queda encerrada: entraría sin poder hacer nada y sin poder arreglarlo, porque cambiar la contraseña
        # es justamente una de las cosas que una sesión de Telegram no puede pedir.
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Primero entre desde el navegador para elegir su contraseña; después podrá usar Qillqa aquí.",
        )
    return {
        "token": crear_token(usuario, via=VIA_TELEGRAM, horas=config.qillqa_telegram_horas_sesion),
        # A dónde iba el enlace que abrió la Mini App, ya autenticado (viajó dentro de la firma, no en la URL). La
        # web lo abre con `/ir?a=<entidad>`, la misma página de siempre.
        "entidad": mini_app.entidad_de_start_param(identidad["start_param"]),
        "usuario": {
            "nombre": usuario.nombre_completo,
            # La cuenta con que se entró: la web la guarda como cualquier ingreso (`qillqa_usuario`).
            "cuenta": usuario.nombre_usuario,
            "rol": usuario.rol,
            "debe_cambiar_clave": False,
            "debe_completar_datos": await _pide_datos(sesion, usuario),
            "generador_prompts": ve_generador_prompts(usuario.nombre_usuario),
            # La pantalla lo usa para saludar con el nombre de Telegram cuando no coincide con el de la cuenta.
            "telegram": identidad.get("usuario_telegram", ""),
        },
    }


@router.post("/clave")
async def cambiar_clave_propia(
    datos: CambioClavePropia,
    usuario: Usuario = Depends(usuario_autenticado),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    """Cada persona cambia SU contraseña, dando la actual.

    Depende de `usuario_autenticado` y no de `usuario_actual` a propósito:
    tiene que funcionar justamente cuando la clave es temporal y el resto de la
    API está bloqueada. Exigir la clave actual evita que quien deje la sesión
    abierta en una computadora ajena le cambie la contraseña al dueño.
    """
    if not verificar_clave(datos.clave_actual, usuario.clave_hash):
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED, "La contraseña actual no es correcta."
        )
    if verificar_clave(datos.clave_nueva, usuario.clave_hash):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "La contraseña nueva no puede ser la misma que la anterior.",
        )
    validar_clave(datos.clave_nueva, usuario.nombre_usuario, dni=usuario.dni or "")
    # Sin .strip() aqui a proposito: la normalizacion de los bordes vive
    # DENTRO de hashear_clave/verificar_clave (seguridad.py::_normalizar), que
    # es lo unico que garantiza que guardar y verificar usen el mismo criterio.
    usuario.clave_hash = hashear_clave(datos.clave_nueva)
    usuario.debe_cambiar_clave = False
    await sesion.commit()
    # Token nuevo: el anterior se emitió cuando la cuenta aún estaba bloqueada.
    return {"ok": True, "token": crear_token(usuario), "debe_completar_datos": await _pide_datos(sesion, usuario)}


@router.post("/olvide")
async def olvide_mi_clave(
    datos: OlvideClave,
    peticion: Request,
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    """«¿Olvidaste tu contraseña?» — deja un aviso para el administrador.

    No hay recuperación por correo porque el sistema no guarda correos de los
    usuarios ni tiene servidor de envío: inventar un flujo de enlaces mágicos
    sería más frágil que el que ya existe, donde el administrador está en el
    mismo despacho. Lo que hace es registrar la solicitud; el administrador la
    ve en su panel y restablece la cuenta a su clave inicial con un clic.

    Responde SIEMPRE lo mismo, exista o no la cuenta: si contestara distinto,
    cualquiera podría averiguar qué usuarios hay probando nombres.
    """
    # Cinco avisos por conexión y hora (AD-02), y una sola solicitud abierta por nombre: repetirla no llena el panel.
    limites_ingreso.aviso_de_clave(limites_ingreso.conexion(peticion))
    nombre = datos.usuario.strip().lower()[:50]
    abierta = nombre and (
        await sesion.execute(
            select(SolicitudClave.id).where(SolicitudClave.nombre_usuario == nombre, SolicitudClave.atendida.is_(False))
            .limit(1)
        )
    ).scalar_one_or_none()
    if nombre and not abierta:
        usuario = (
            await sesion.execute(
                select(Usuario).where(Usuario.nombre_usuario == nombre)
            )
        ).scalar_one_or_none()
        sesion.add(
            SolicitudClave(
                nombre_usuario=nombre,
                usuario_id=usuario.id if usuario else None,
                nota=datos.nota.strip(),
            )
        )
        await sesion.commit()
    return {
        "ok": True,
        "mensaje": (
            "Aviso enviado. El administrador de la entidad restablecerá su "
            "contraseña y se lo comunicará."
        ),
    }
