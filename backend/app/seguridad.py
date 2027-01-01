"""Autenticacion de Qillqa: hash de claves (stdlib) y sesiones JWT.

Sin dependencias de hashing externas: PBKDF2-SHA256 de hashlib con sal
aleatoria por usuario. Las cuentas las crea el administrador (no hay
autoregistro).
"""

import hashlib
import hmac
import re
import secrets
from datetime import datetime, timedelta, timezone

import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import config
from app.db import obtener_sesion
from app.modelos import TokenCarga, TokenStudio, Usuario, UsoTokenCarga

_ITERACIONES = 200_000
_esquema_bearer = HTTPBearer(auto_error=False)

# Largo mínimo de una contraseña. Ocho no es un número mágico: es el punto a
# partir del cual una clave deja de caer en el primer intento de un ataque de
# diccionario. Rige tanto para la que elige cada persona como para la temporal
# que pone el administrador (Edison 2026-09-05).
LARGO_MINIMO_CLAVE = 8

# Claves que NO se aceptan aunque tengan el largo: son las primeras que alguien
# probaría en un sistema del Estado peruano con enlace público.
_CLAVES_PROHIBIDAS = {
    "12345678", "123456789", "1234567890", "contrasena", "contraseña",
    "password", "qwertyui", "abcd1234", "despacho", "congreso",
}


def clave_inicial(nombre_usuario: str, dni: str = "") -> str:
    """La contraseña con la que se estrena una cuenta: el DNI de la persona
    (regla de Edison 2026-09-05) o, si la cuenta no tiene DNI, el mismo nombre
    de usuario. Es deliberadamente adivinable —para que el administrador no
    tenga que inventar ni comunicar nada— y por eso NUNCA sirve para trabajar:
    entra una vez y el sistema exige cambiarla."""
    dni = (dni or "").strip()
    return dni if dni else nombre_usuario.strip().lower()


def validar_clave(
    clave: str, usuario: str = "", temporal: bool = False, dni: str = ""
) -> None:
    """Rechaza las contraseñas que no sirven. Lanza HTTPException con el motivo
    en castellano llano: el mensaje lo lee quien la está eligiendo.

    `temporal=True` afloja las reglas para la clave de un solo uso que entrega
    el administrador: puede ser corta y puede ser igual al usuario (de hecho,
    por omisión ES el usuario). No es una excepción peligrosa porque esa clave
    no deja hacer NADA: `usuario_actual` bloquea la API hasta cambiarla.
    """
    clave = clave.strip()
    if temporal:
        if len(clave) < 3:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_ENTITY,
                "La contraseña temporal debe tener al menos 3 caracteres.",
            )
        return
    if len(clave) < LARGO_MINIMO_CLAVE:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            f"La contraseña debe tener al menos {LARGO_MINIMO_CLAVE} caracteres.",
        )
    if clave.lower() in _CLAVES_PROHIBIDAS:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "Esa contraseña es de las primeras que alguien probaría. Elija otra.",
        )
    if dni and clave == dni.strip():
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "La contraseña no puede ser su DNI: esa fue solo la clave de entrada.",
        )
    if usuario and clave.lower() == usuario.strip().lower():
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "La contraseña no puede ser igual al nombre de usuario.",
        )


def _normalizar(clave: str) -> str:
    """Los espacios de los BORDES no cuentan, ni al guardar ni al verificar.

    No es cosmetica: la clave viaja por WhatsApp y se PEGA, y el teclado del
    celular agrega un espacio despues de la ultima palabra. Antes esto se
    hacia solo al GUARDARLA (auth.py) y no al verificarla, y esa asimetria
    dejaba a la persona fuera de su propia cuenta: cambiaba su clave, seguia
    trabajando con la sesion abierta, y al volver el sistema comparaba
    «MiClave » contra el hash de «MiClave» y respondia «contraseña
    incorrecta» —con el DNI ya invalidado, porque el cambio SI se habia
    guardado— (bug reportado por Edison 2026-09-09).

    La regla vive aqui, en la primitiva, y no en cada llamador: mientras
    estuvo en el llamador, el camino de lectura se olvido de aplicarla.
    Los espacios INTERIORES se respetan: una frase de paso los necesita.
    """
    return clave.strip()


def hashear_clave(clave: str) -> str:
    sal = secrets.token_bytes(16)
    resumen = hashlib.pbkdf2_hmac(
        "sha256", _normalizar(clave).encode(), sal, _ITERACIONES
    )
    return f"{sal.hex()}:{resumen.hex()}"


def verificar_clave(clave: str, guardado: str) -> bool:
    try:
        sal_hex, resumen_hex = guardado.split(":")
    except ValueError:
        return False
    resumen = hashlib.pbkdf2_hmac(
        "sha256", _normalizar(clave).encode(), bytes.fromhex(sal_hex), _ITERACIONES
    )
    return secrets.compare_digest(resumen.hex(), resumen_hex)


def huella_clave(usuario: Usuario) -> str:
    """La huella de la clave vigente que lleva cada sesión (`cv`, auditoría AD-03, 2026-11-14): HMAC del hash
    guardado con el secreto. Cambiar la clave (la propia o el restablecimiento del administrador) cambia el hash y,
    con él, la huella: toda sesión emitida antes deja de valer, sin columna nueva. No sirve para adivinar la clave:
    el hash lleva su sal y el HMAC, el secreto."""
    return hmac.new(config.jwt_secret.encode(), f"sesion:{usuario.clave_hash}".encode(), "sha256").hexdigest()[:16]


def sesion_vigente(carga: dict, usuario: Usuario | None) -> bool:
    """Si la sesión de `carga` sigue valiendo para `usuario`: cuenta activa y emitida con su clave vigente. Una
    sesión sin `cv` es de antes de la huella y vale hasta su vencimiento (`horas_sesion`): así publicar esto no
    saca a nadie de su sesión."""
    if usuario is None or not usuario.activo:
        return False
    cv = carga.get("cv")
    return cv is None or hmac.compare_digest(str(cv), huella_clave(usuario))


# De dónde nació una sesión, cuando no es la web (2026-12-09, decisiones §Qillqa se abre dentro de Telegram como Mini
# App): una sesión que nace dentro del WebView de Telegram lleva `via: "telegram"` y NO puede todo lo que puede la web.
# El motivo no es desconfiar de la persona: es que ese WebView es menos defendible que el navegador (el celular puede
# estar prestado; la sesión de Telegram puede estar abierta en una computadora compartida). Sigue el criterio de los
# tokens de studios: una credencial que entra por otra puerta no fabrica otra credencial.
VIA_TELEGRAM = "telegram"

# Lo que una sesión nacida en Telegram no puede pedir, por prefijo de ruta.
VEDADO_EN_TELEGRAM = (
    "/api/admin",                   # Administración: cuentas, claves, el centro del bot, los tokens de carga
    "/api/auth/clave",              # cambiar la propia contraseña
    "/api/cuenta/tokens-studios",   # emitir credenciales para los studios
    "/api/cuenta/llaves",           # activar o quitar el ingreso con huella
    "/api/contrasenas",             # la bóveda con las claves de las mesas de partes
)


# Lo que vive bajo un prefijo vedado y aun así es de TODOS (2026-12-09): la lista del equipo para «encargar a…» está
# en /api/admin por herencia y la pide cualquier usuario; vedada, el selector de responsable salía vacío sin decir por
# qué. `test_mini_app.py` exige declarar aquí toda ruta de /api/admin que no pida administrador.
PERMITIDO_EN_TELEGRAM = (("GET", "/api/admin/equipo"),)


def vedado_en_telegram(ruta: str, metodo: str) -> bool:
    """Si una sesión nacida en Telegram no puede pedir eso (pura). Además de los prefijos, ningún DELETE: la Mini App
    consulta, aprueba, marca hecho y firma lo ya preparado; eliminar se hace desde la web. Se abre cuando una pantalla
    de la Mini App lo necesite, no antes."""
    if (metodo.upper(), ruta.rstrip("/")) in PERMITIDO_EN_TELEGRAM:
        return False
    if metodo.upper() == "DELETE":
        return True
    return ruta.startswith(VEDADO_EN_TELEGRAM)


def crear_token(usuario: Usuario, via: str = "", horas: int | None = None) -> str:
    """El JWT de una sesión. `via` dice por qué puerta entró si no es la web (hoy solo «telegram»), y `horas` cuánto
    dura; sin ellos, la sesión de siempre, con la misma carga que antes."""
    ahora = datetime.now(timezone.utc)
    carga = {
        "sub": str(usuario.id),
        "nombre": usuario.nombre_completo,
        "rol": usuario.rol,
        "cv": huella_clave(usuario),
        "iat": ahora,
        "exp": ahora + timedelta(hours=horas if horas is not None else config.horas_sesion),
    }
    if via:
        carga["via"] = via
    return jwt.encode(carga, config.jwt_secret, algorithm="HS256")


async def usuario_de_token(
    credenciales: HTTPAuthorizationCredentials | None,
    sesion: AsyncSession,
    ruta: str = "",
    metodo: str = "GET",
) -> Usuario:
    """El usuario activo de un JWT válido, o 401. Es el núcleo de `usuario_autenticado`, sin la petición: lo llama
    también quien no tiene una (el WebSocket del chat, «identidad.v1».de_ficha). `ruta` y `metodo` dicen QUÉ se pide,
    para lo que una sesión nacida en Telegram no puede pedir; sin ruta no hay nada que vedar.

    NO comprueba si la clave es temporal: eso es de `usuario_actual`."""
    no_autorizado = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Sesión inválida o vencida. Vuelva a iniciar sesión.",
    )
    if credenciales is None:
        raise no_autorizado
    try:
        carga = jwt.decode(
            credenciales.credentials, config.jwt_secret, algorithms=["HS256"]
        )
    except jwt.InvalidTokenError:
        raise no_autorizado
    usuario = (
        await sesion.execute(
            select(Usuario).where(Usuario.id == int(carga["sub"]))
        )
    ).scalar_one_or_none()
    if not sesion_vigente(carga, usuario):   # también si se cambió la clave después de emitirla (AD-03)
        raise no_autorizado
    # La vía por la que nació la sesión limita lo que puede pedir (2026-12-09): se comprueba aquí, que es por donde
    # pasa toda la API, y no pantalla por pantalla, donde una ruta nueva se olvidaría.
    if carga.get("via") == VIA_TELEGRAM and vedado_en_telegram(ruta, metodo):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Esto no se puede hacer desde Telegram. Abra Qillqa en el navegador.",
        )
    return usuario


async def usuario_autenticado(
    peticion: Request,
    credenciales: HTTPAuthorizationCredentials | None = Depends(_esquema_bearer),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> Usuario:
    """Dependencia: exige un JWT válido y devuelve el usuario activo.

    NO comprueba si la clave es temporal: la usa solo el cambio de contraseña,
    que tiene que funcionar justamente cuando el resto está bloqueado. Todo lo
    demás usa `usuario_actual`.

    Quien la llame A MANO pasa la petición primero (2026-12-09: dos llamadas sin ella daban 500 a toda sesión de la
    web en los módulos); quien no tenga petición usa `usuario_de_token`."""
    return await usuario_de_token(credenciales, sesion, peticion.url.path, peticion.method)


async def usuario_con_clave_propia(
    usuario: Usuario = Depends(usuario_autenticado),
) -> Usuario:
    """Sesión válida Y contraseña ya elegida, aunque falten los datos del primer ingreso: la usa
    el propio perfil (`api/perfil.py`), que es justo donde se completan.

    Mientras la cuenta tenga una clave TEMPORAL (la que puso el administrador y
    viajó por un mensaje), esto responde 428 y el sistema no deja hacer nada
    más que cambiarla. La guarda vive en el servidor y no en la pantalla a
    propósito: ocultar el botón no impide llamar a la API con la clave que se
    filtró. `codigo` permite al frontend distinguir este caso de otros 428.
    """
    if usuario.debe_cambiar_clave:
        raise HTTPException(
            status_code=status.HTTP_428_PRECONDITION_REQUIRED,
            detail={
                "codigo": "clave_temporal",
                "mensaje": (
                    "Su contraseña es temporal: elija una propia antes de "
                    "continuar."
                ),
            },
        )
    return usuario


async def usuario_actual(
    usuario: Usuario = Depends(usuario_con_clave_propia),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> Usuario:
    """Dependencia normal de la API: sesión válida, contraseña ya elegida y, si al entrar por
    primera vez se le piden sus datos (servicios/perfil.py::pide_bienvenida), ya confirmados.
    Si no, 428 `datos_pendientes` y la web lleva al paso de bienvenida (2026-10-18)."""
    if usuario.datos_completos_en is None:
        from app.servicios import modulos, perfil

        cfg = perfil.normalizar_primer_ingreso(await modulos.ajuste_cacheado(sesion, perfil.CLAVE_PRIMER_INGRESO))
        if perfil.pide_bienvenida(usuario, cfg):
            raise HTTPException(
                status_code=status.HTTP_428_PRECONDITION_REQUIRED,
                detail={"codigo": "datos_pendientes", "mensaje": "Complete sus datos para empezar."},
            )
    # Devolver la conexión al pool apenas se leyó la cuenta (2026-10-24): si no, cada petición la retiene hasta el
    # final, también mientras compila o espera un bloqueo en la base de un módulo, y bastan quince peticiones lentas
    # para agotar el pool y dejar sin servicio a todos (incidente del candado de compilación). La sesión sigue
    # sirviendo: lo que la use después abre otra transacción (expire_on_commit=False).
    await sesion.commit()
    return usuario


async def solo_administrador(
    usuario: Usuario = Depends(usuario_actual),
) -> Usuario:
    """Dependencia: exige que el usuario autenticado sea administrador.

    Se apoya en `usuario_actual` (JWT válido + cuenta activa) y encima
    verifica el rol. La usan los endpoints del panel de administración.
    """
    if usuario.rol != "administrador":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Esta acción es solo para administradores.",
        )
    return usuario


# ------------------------------ tokens de carga ------------------------------
# Lo que un script presenta en vez de usuario y clave para cargar el Directorio (2026-10-28;
# docs/decisiones.md §Tokens de carga). Es un JWT firmado con el mismo secreto, pero con audiencia
# propia: PyJWT rechaza un token con `aud` en todo `jwt.decode` que no pida esa audiencia, así que
# `usuario_autenticado`, la telemetría (api/uso.py) y el WebSocket del chat lo tratan como sesión
# inválida sin tocar una línea. Solo las dependencias de abajo lo aceptan, y solo en su alcance.

AUDIENCIA_CARGA = "qillqa-carga"
ALCANCES_CARGA = ("directorio",)
HORAS_CARGA = 8          # lo que dura si no se pide otra cosa: una jornada de carga
HORAS_CARGA_MAX = 24     # nunca días: un token olvidado en un archivo deja de servir solo


def crear_token_carga(usuario: Usuario, jti: str, alcance: str, vence: datetime) -> str:
    carga = {
        "sub": str(usuario.id),
        "aud": AUDIENCIA_CARGA,
        "alcance": alcance,
        "jti": jti,
        "iat": datetime.now(timezone.utc),
        "exp": vence,
    }
    return jwt.encode(carga, config.jwt_secret, algorithm="HS256")


def leer_token_carga(token: str) -> dict | None:
    """La carga de un token de carga válido (firma, audiencia y vencimiento); `None` si es un token de
    sesión (no trae audiencia), para que siga su camino de siempre. Cualquier otro fallo, 401."""
    try:
        return jwt.decode(token, config.jwt_secret, algorithms=["HS256"], audience=AUDIENCIA_CARGA,
                          options={"require": ["aud", "exp", "jti"]})  # «aud» primero: sin ella es de sesión
    except jwt.MissingRequiredClaimError as e:
        if e.claim == "aud":
            return None
        raise _token_carga_invalido()
    except jwt.InvalidTokenError:
        raise _token_carga_invalido()


def _token_carga_invalido() -> HTTPException:
    return HTTPException(
        status.HTTP_401_UNAUTHORIZED,
        "El token de carga venció, fue revocado o no es válido. Genere otro en Administración → Integraciones.",
    )


async def _usuario_de_carga(
    peticion: Request, credenciales: HTTPAuthorizationCredentials | None, sesion: AsyncSession, alcance: str
) -> Usuario | None:
    """El dueño de un token de carga vigente para `alcance`, con el uso ya anotado; `None` si lo que
    llegó no es un token de carga (sin cabecera o un token de sesión)."""
    if credenciales is None:
        return None
    carga = leer_token_carga(credenciales.credentials)
    if carga is None:
        return None
    ahora = datetime.now(timezone.utc)
    fila = (await sesion.execute(select(TokenCarga).where(TokenCarga.jti == str(carga["jti"])))).scalar_one_or_none()
    if (fila is None or fila.revocado_en is not None or fila.vence_en <= ahora
            or carga.get("alcance") != alcance or fila.alcance != alcance or str(fila.usuario_id) != carga.get("sub")):
        raise _token_carga_invalido()
    usuario = await sesion.get(Usuario, fila.usuario_id)
    # Una cuenta desactivada o con clave temporal no carga nada, como no entraría por la web.
    if usuario is None or not usuario.activo or usuario.debe_cambiar_clave:
        raise _token_carga_invalido()
    fila.usos += 1
    fila.ultimo_uso = ahora
    sesion.add(UsoTokenCarga(token_id=fila.id, metodo=peticion.method[:8], ruta=peticion.url.path[:200]))
    # Como `usuario_actual`: el uso queda anotado y la conexión vuelve al pool antes de atender.
    await sesion.commit()
    return usuario


async def usuario_o_carga(
    peticion: Request,
    credenciales: HTTPAuthorizationCredentials | None = Depends(_esquema_bearer),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> Usuario:
    """`usuario_actual` del Directorio: una sesión de la web o un token de carga de alcance «directorio».
    Solo la usa api/directorio.py: en el resto de la API un token de carga es una sesión inválida."""
    usuario = await _usuario_de_carga(peticion, credenciales, sesion, "directorio")
    if usuario is not None:
        return usuario
    return await usuario_actual(await usuario_con_clave_propia(await usuario_autenticado(peticion, credenciales, sesion)), sesion)


def es_de_carga(credenciales: HTTPAuthorizationCredentials | None = Depends(_esquema_bearer)) -> bool:
    """Si la petición la hace un programa con un token de carga, y no una persona con su sesión."""
    return credenciales is not None and leer_token_carga(credenciales.credentials) is not None


async def administrador_o_carga(usuario: Usuario = Depends(usuario_o_carga)) -> Usuario:
    """`solo_administrador` del Directorio: con un token de carga, vale lo que su dueño puede HOY (si dejó
    de ser administrador, sus tokens ya no desactivan ni importan)."""
    if usuario.rol != "administrador":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Esta acción es solo para administradores.")
    return usuario


# ------------------------------ tokens de los studios ------------------------------
# Lo que Biblioteca Studio, LaTeX Studio y Datafw Studio presentan para hablar con Yachay a nombre de una persona
# (2026-11-17, docs/decisiones.md §Tokens de los studios; contrato en docs/arquitectura.md §15). NO es un JWT: es un
# secreto aleatorio con prefijo propio («qst_»), así `jwt.decode` lo rechaza en todo el resto de la API sin tocar una
# línea, y la base guarda solo su SHA-256. Lo acepta únicamente `usuario_o_studio`, que Qillqa conecta al marcador
# `usuario_actual` de Tiqsi, y solo en las rutas de su alcance: en Minka, Rimay o la API propia de Qillqa es una sesión
# inválida. Con un token de studio no se emite otro (Mi perfil pide sesión).

PREFIJO_STUDIO = "qst_"
# alcance → prefijos de ruta donde vale. El de los studios cubre Yachay y, desde el 2026-11-18, la LECTURA de Consolidados
# en el formato de datafw (`/api/consolidados/datafw`: el puente con Data Studio, que abre allí lo que el equipo arma en Qillqa).
# El de la Mediateca (2026-12-15) solo SUBE fotos: lo usa el Atajo del iPhone que manda solas las favoritas de la galería
# (`/existen` para no reenviar lo que ya está); no lee, no lista ni borra nada.
# Desde el 2026-12-22 también sube a «Solo para mí» (`/privadas`), lo que la app del teléfono elige para su dueño. Las dos rutas
# enteras: `/api/fototeca/privadas` abriría la lista y los originales de lo privado a quien tuviera el token.
ALCANCES_STUDIO = {
    "yachay": ("/api/inteligencia", "/api/consolidados/datafw"),
    "mediateca": ("/api/fototeca/subir", "/api/fototeca/existen", "/api/fototeca/privadas/subir",
                  "/api/fototeca/privadas/existen"),
    # El del escáner (2026-12-21) solo DEJA un PDF «por revisar» en la Mesa de Partes, a la vista de su dueño: lo usa la app
    # Qillqa del teléfono (chaski). No lista, no abre, no registra ni borra. Va la ruta entera, no `/api/entradas/escaneos`:
    # el prefijo abriría también lo que se hace con ellos.
    "escaner": ("/api/entradas/escaneos/subir",),
    # El del recorrido (2026-12-21) sube las fotos tomadas durante una Semana de Representación y lee, de una Semana vigente,
    # sus días y a qué actividad toca cada hora: nada más. Es aparte de «mediateca» porque dura lo que una Semana y no puede
    # preguntar qué hay en la Mediateca. Las rutas enteras: `/api/semanas` abriría pedidos, participantes y textos.
    "recorrido": ("/api/semanas/recorrido", "/api/fototeca/subir"),
    # El del widget «Hoy» (2026-12-21) lee el resumen del día de su dueño, sin asuntos ni nada reservado: nada más.
    "hoy": ("/api/telefono/hoy",),
    # El de la grabadora (2026-12-21) abre y envía las reuniones que graba su dueño, y lee la frase del aviso. No lista, no lee ni
    # escucha ninguna, tampoco las suyas. Van con su método porque la misma dirección, con GET o DELETE, es leerla o borrarla.
    "grabadora": ("GET /api/reuniones/aviso", "PUT /api/reuniones/{}", "PUT /api/reuniones/{}/trozos/{}",
                  "POST /api/reuniones/{}/fin", "POST /api/reuniones/{}/cerrar"),
    # El de la galería (2026-12-21) lee qué pidió su dueño desde la Mediateca para las fotos de SU celular (eliminar, marcar
    # favorita, poner en un álbum) y dice qué hizo. No crea ni quita esas órdenes, ni ve la Mediateca. Desde «En mi celular»
    # (el mismo día) baja además el original de lo que su dueño marcó para tener sin conexión, y solo por su orden pendiente:
    # no abre `/api/fototeca/{id}/original`, que daría cualquier foto.
    "galeria": ("GET /api/fototeca/celular/ordenes", "GET /api/fototeca/celular/ordenes/{}/archivo",
                "POST /api/fototeca/celular/ordenes/hechas"),
    # El de saber quién llama (2026-12-21) lee nombre, cargo, institución y teléfonos del Directorio. No abre `/api/directorio`,
    # que trae además correos, notas y direcciones.
    "llamadas": ("GET /api/telefono/directorio",),
    # El de los contactos (2026-12-21) lleva todo el Directorio a la cuenta «Qillqa» de los contactos del teléfono, con todo lo que
    # tiene casilla allí, y lleva al Directorio lo que la persona guarda, corrige o borra allí (por el camino de siempre, campo por
    # campo; borrar desactiva, y solo un administrador), su estrella (su favorito) y la foto. No abre `/api/directorio`.
    "contactos": ("GET /api/telefono/contactos", "POST /api/telefono/contactos/propuestas", "POST /api/telefono/contactos/bajas",
                  "PUT /api/telefono/contactos/{}/favorito", "GET /api/telefono/contactos/{}/foto",
                  "PUT /api/telefono/contactos/{}/foto", "DELETE /api/telefono/contactos/{}/foto"),
    # El de la agenda (2026-12-21) lee la Agenda que ve su dueño, desplegada para el calendario del teléfono, crea actividades
    # (nacen reservadas), cambia las suyas sueltas y cancela; nunca borra. Solo esas rutas de Minka (`api_agenda_telefono.py`).
    "agenda": ("GET /api/agenda/telefono", "POST /api/agenda/telefono", "PUT /api/agenda/telefono/{}",
               "DELETE /api/agenda/telefono/{}"),
}
# Los que no se copian a mano: la app los pide con un código de un solo uso que la web le pasa en el enlace
# (api/tokens_studios.py, `/codigo` y `/canje`). «mediateca» no entra: encenderla sube fotos a la vista del equipo.
ALCANCES_TELEFONO = ("escaner", "recorrido", "hoy", "grabadora", "galeria", "llamadas", "contactos", "agenda")
# Los que solo leen: el canje los emite sin escritura, aunque mañana su ruta admita otro método.
LECTURA_TELEFONO = frozenset({"hoy", "llamadas"})
# Lo que dura el de cada función del teléfono, si no es un año: el del recorrido, la Semana y lo que tarde en subir la cola.
DIAS_TELEFONO = {"recorrido": 21}
# Dónde vale cada uno, para el 403 de una ruta ajena.
DONDE_VALE_STUDIO = {
    "yachay": "solo en Yachay y en la lectura de Consolidados para Data Studio",
    "mediateca": "solo para subir fotos a la Mediateca",
    "escaner": "solo para dejar escaneos por revisar en la Mesa de Partes",
    "recorrido": "solo para subir las fotos del recorrido de una Semana",
    "hoy": "solo para leer el resumen del día en el widget del teléfono",
    "grabadora": "solo para enviar las reuniones que graba el teléfono",
    "galeria": "solo para lo que se pidió hacer en la galería del teléfono",
    "llamadas": "solo para leer quién es cada teléfono del Directorio",
    "contactos": "solo para llevar el Directorio a los contactos del teléfono y lo que cambie allí al Directorio",
    "agenda": "solo para la Agenda en el calendario del teléfono",
}
DIAS_STUDIO = 365        # lo que dura si no se pide otra cosa: un año
DIAS_STUDIO_MAX = 730    # nunca más de dos: un token olvidado deja de servir solo
_METODOS_LECTURA = frozenset({"GET", "HEAD", "OPTIONS"})


def nuevo_token_studio() -> str:
    return PREFIJO_STUDIO + secrets.token_urlsafe(32)


def huella_token_studio(token: str) -> str:
    """La huella que guarda la base: SHA-256 del token (aleatorio, 256 bits: sin sal ni iteraciones)."""
    return hashlib.sha256(token.encode()).hexdigest()


def es_token_studio(token: str | None) -> bool:
    return bool(token) and token.startswith(PREFIJO_STUDIO)


def ruta_del_alcance(alcance: str, ruta: str, metodo: str = "GET") -> bool:
    """Si el alcance abre `ruta`. Una entrada que empieza por «/» es un prefijo: ella misma o algo bajo ella
    («/api/inteligenciaX» no cuenta), con cualquier método. Una con método («PUT /api/reuniones/{}») vale solo para él y
    para esa ruta entera; cada `{}` es un segmento."""
    def abre(entrada: str) -> bool:
        if entrada.startswith("/"):
            return ruta == entrada or ruta.startswith(entrada + "/")
        suyo, _, forma = entrada.partition(" ")
        return metodo.upper() == suyo and re.fullmatch(re.escape(forma).replace(r"\{\}", "[^/]+"), ruta) is not None

    return any(abre(p) for p in ALCANCES_STUDIO.get(alcance, ()))


def _token_studio_invalido() -> HTTPException:
    return HTTPException(
        status.HTTP_401_UNAUTHORIZED,
        "El token del studio venció, fue revocado o no es válido. Emita otro en Mi perfil → Tokens de los studios.",
    )


async def _usuario_de_studio(
    peticion: Request, credenciales: HTTPAuthorizationCredentials | None, sesion: AsyncSession
) -> Usuario | None:
    """El dueño de un token de studio vigente para esta ruta, con el uso ya anotado; `None` si lo que llegó no es un
    token de studio (sin cabecera o una sesión de la web), para que siga su camino de siempre."""
    if credenciales is None or not es_token_studio(credenciales.credentials):
        return None
    ahora = datetime.now(timezone.utc)
    fila = (await sesion.execute(
        select(TokenStudio).where(TokenStudio.huella == huella_token_studio(credenciales.credentials))
    )).scalar_one_or_none()
    if fila is None or fila.revocado_en is not None or fila.vence_en <= ahora:
        raise _token_studio_invalido()
    if not ruta_del_alcance(fila.alcance, peticion.url.path, peticion.method):
        raise HTTPException(status.HTTP_403_FORBIDDEN, f"Este token vale {DONDE_VALE_STUDIO.get(fila.alcance, 'en otro sitio')}.")
    if not fila.escritura and peticion.method.upper() not in _METODOS_LECTURA:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Este token de studio es de solo lectura.")
    usuario = await sesion.get(Usuario, fila.usuario_id)
    # Una cuenta desactivada, con clave temporal o con la clave cambiada después de emitirlo no entra (como una sesión).
    if (usuario is None or not usuario.activo or usuario.debe_cambiar_clave
            or not hmac.compare_digest(fila.cv or "", huella_clave(usuario))):
        raise _token_studio_invalido()
    fila.usos += 1
    fila.ultimo_uso = ahora
    # Como `usuario_actual`: el uso queda anotado y la conexión vuelve al pool antes de atender.
    await sesion.commit()
    return usuario


async def usuario_o_studio(
    peticion: Request,
    credenciales: HTTPAuthorizationCredentials | None = Depends(_esquema_bearer),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> Usuario:
    """El `usuario_actual` que Qillqa da a los módulos (el marcador de Tiqsi): una sesión de la web o, en las rutas de
    su alcance, un token de studio. El usuario es el de la cuenta de HOY: su rol y su privacidad (los trabajos
    personales, los resaltados de cada quien) se aplican igual que en la web."""
    usuario = await _usuario_de_studio(peticion, credenciales, sesion)
    if usuario is not None:
        return usuario   # un token de studio nunca entra al espacio personal
    usuario = await usuario_actual(await usuario_con_clave_propia(await usuario_autenticado(peticion, credenciales, sesion)), sesion)
    # DESDE QUIÉN se trabaja (2026-11-28; Gestión documental, `documentos.v1`.contexto_emisor): la web manda el emisor
    # activo en cada petición y se enciende su contexto; «personal» solo para su dueño (antes era la ruta /personal).
    from tiqsi.modulo import opcional

    documentos = opcional("documentos.v1")
    if documentos is None:
        return usuario
    emisor = peticion.headers.get(CABECERA_EMISOR)
    if emisor:
        documentos.contexto_emisor(usuario, emisor)
    elif peticion.headers.get(CABECERA_ESPACIO):
        # Una pestaña abierta antes del cambio, que aún manda la cabecera de antes.
        documentos.espacio_personal(usuario, peticion.headers.get(CABECERA_ESPACIO))
    return usuario


# La cabecera con que la web dice desde qué emisor se trabaja (frontend/src/contextoEmisor.ts): «despacho», el id de
# un emisor o «personal».
CABECERA_EMISOR = "x-qillqa-emisor"
# La de antes, del espacio personal (2026-11-18), que ya no manda la web: una pestaña sin recargar todavía la usa.
CABECERA_ESPACIO = "x-qillqa-espacio"
