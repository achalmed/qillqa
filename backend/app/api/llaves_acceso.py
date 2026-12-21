"""backend/app/api/llaves_acceso.py — entrar con la huella (llaves de acceso WebAuthn, 2026-12-21, fase 13 M1.5;
servicios/llaves_acceso.py; docs/decisiones.md §Entrar con la huella).

En el ingreso, sin sesión:
- `GET  /api/auth/llaves?origen=`: si desde esa dirección se puede entrar con la huella (la web pinta el botón o no).
- `POST /api/auth/llaves/opciones`: el desafío que firma el equipo. No pide el usuario: la llave dice de quién es.
- `POST /api/auth/llaves/entrar`: la firma, a cambio de la MISMA sesión que da la contraseña.

En Mi perfil, con sesión:
- `GET    /api/cuenta/llaves`: las mías, con nombre y último uso.
- `POST   /api/cuenta/llaves/opciones` {clave}: pide la contraseña actual y da el desafío para crear una.
- `POST   /api/cuenta/llaves` {nombre, credencial}: la guarda.
- `DELETE /api/cuenta/llaves/{id}`: la quita; deja de valer en el acto.

La contraseña sigue entrando siempre. Los rechazos del ingreso dicen todos lo mismo; el motivo queda en `api.log`.
"""
from __future__ import annotations

import logging
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.auth import datos_de_ingreso
from app.db import obtener_sesion
from app.modelos import Usuario
from app.modelos_llaves import LlaveAcceso
from app.seguridad import huella_clave, usuario_actual, verificar_clave
from app.servicios import limites_ingreso
from app.servicios import llaves_acceso as svc
from app.servicios.eventos_bandeja import anotar_bitacora

log = logging.getLogger("qillqa.llaves")
router = APIRouter(prefix="/api", tags=["autenticación"])

NO_ENTRO = "No se pudo entrar con la huella. Entre con su contraseña."
OPCIONES_POR_CONEXION = (60, 900.0)      # desafíos del ingreso por conexión, en 15 minutos


class RespuestaRegistro(BaseModel):
    clientDataJSON: str = Field(max_length=4096)
    attestationObject: str = Field(max_length=32768)


class RespuestaIngreso(BaseModel):
    clientDataJSON: str = Field(max_length=4096)
    authenticatorData: str = Field(max_length=4096)
    signature: str = Field(max_length=8192)
    userHandle: str = Field(default="", max_length=200)


class CredencialNueva(BaseModel):
    """Lo que devuelve `navigator.credentials.create()`, con los bytes en base64url."""
    id: str = Field(max_length=1400)
    rawId: str = Field(max_length=1400)
    type: str = Field(max_length=20)
    response: RespuestaRegistro


class CredencialIngreso(BaseModel):
    """Lo que devuelve `navigator.credentials.get()`, con los bytes en base64url."""
    id: str = Field(max_length=1400)
    rawId: str = Field(max_length=1400)
    type: str = Field(max_length=20)
    response: RespuestaIngreso


class PedirRegistro(BaseModel):
    clave: str = Field(max_length=200)


class NuevaLlave(BaseModel):
    nombre: str = Field(default="", max_length=120)
    credencial: CredencialNueva


def _exigir_configurada() -> None:
    if not svc.configurada():
        # 409 y no 503: la web entiende un 503 como «el servidor no responde».
        raise HTTPException(status.HTTP_409_CONFLICT, "El ingreso con huella no está configurado en este Qillqa.")


# --- el ingreso ----------------------------------------------------------------------------------------------------
@router.get("/auth/llaves")
async def se_puede_entrar_con_huella(origen: str = "") -> dict:
    return {"disponible": svc.disponible_en(origen)}


@router.post("/auth/llaves/opciones")
async def opciones_para_entrar(peticion: Request) -> dict:
    _exigir_configurada()
    maximo, ventana = OPCIONES_POR_CONEXION
    if not limites_ingreso.LIMITES.permitir(f"huella:{limites_ingreso.conexion(peticion)}", maximo, ventana):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, limites_ingreso.DEMASIADOS,
                            headers={"Retry-After": str(int(ventana))})
    return svc.opciones_de_ingreso()


@router.post("/auth/llaves/entrar")
async def entrar_con_huella(credencial: CredencialIngreso, peticion: Request,
                            sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    _exigir_configurada()
    # Los mismos límites que la contraseña, contando la llave donde allá se cuenta el usuario.
    ip, etiqueta = limites_ingreso.conexion(peticion), f"«huella» {credencial.id}"
    limites_ingreso.antes_de_ingresar(ip, etiqueta)
    datos = credencial.model_dump()
    llave = usuario = None
    try:
        desafio = svc.gastar_desafio_de_ingreso(datos)
        llave = (await sesion.execute(
            select(LlaveAcceso).where(LlaveAcceso.credencial_id == credencial.id))).scalar_one_or_none()
        if llave is None:
            raise svc.LlaveRechazada("esa llave no existe")
        svc.comprobar_ingreso(llave, datos, desafio)
        usuario = await sesion.get(Usuario, llave.usuario_id)
        if usuario is None or not usuario.activo:
            raise svc.LlaveRechazada("la cuenta está desactivada")
    except svc.LlaveRechazada as e:
        limites_ingreso.ingreso_fallido(ip, etiqueta)
        log.warning("Ingreso con huella rechazado (llave %s): %s", llave.id if llave else "desconocida", e)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, NO_ENTRO)
    if usuario.debe_cambiar_clave or not svc.vigente(llave, usuario):
        # La firma es buena: a quien tiene la llave se le puede decir por qué no entra.
        raise HTTPException(status.HTTP_403_FORBIDDEN,
                            "Su contraseña cambió después de activar esta huella. Entre con la contraseña y vuelva a "
                            "activarla en Mi perfil.")
    llave.ultimo_uso = datetime.now(timezone.utc)
    await sesion.commit()
    return await datos_de_ingreso(sesion, usuario)


# --- Mi perfil -----------------------------------------------------------------------------------------------------
async def _mias(sesion: AsyncSession, usuario: Usuario) -> list[LlaveAcceso]:
    return list((await sesion.execute(
        select(LlaveAcceso).where(LlaveAcceso.usuario_id == usuario.id).order_by(LlaveAcceso.id.desc())
    )).scalars().all())


def _vista(x: LlaveAcceso, usuario: Usuario) -> dict:
    return {"id": x.id, "nombre": x.nombre, "credencial": x.credencial_id, "respaldada": bool(x.respaldada),
            "vigente": svc.vigente(x, usuario), "creada_en": x.creada_en.isoformat() if x.creada_en else None,
            "ultimo_uso": x.ultimo_uso.isoformat() if x.ultimo_uso else None}


@router.get("/cuenta/llaves")
async def listar(usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    return {"configurada": svc.configurada(), "rp_id": svc.rp_id(),
            "llaves": [_vista(x, usuario) for x in await _mias(sesion, usuario)]}


@router.post("/cuenta/llaves/opciones")
async def opciones_para_activar(datos: PedirRegistro, peticion: Request, usuario: Usuario = Depends(usuario_actual),
                                sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Pide la contraseña: quien encuentre la sesión abierta no puede dejarse una puerta propia. El desafío que se da
    aquí es la prueba de que se escribió; sin él, `activar` no guarda nada."""
    _exigir_configurada()
    ip, etiqueta = limites_ingreso.conexion(peticion), f"«activar huella» {usuario.nombre_usuario}"
    limites_ingreso.antes_de_ingresar(ip, etiqueta)
    if not verificar_clave(datos.clave, usuario.clave_hash):
        limites_ingreso.ingreso_fallido(ip, etiqueta)
        # 403 y no 401: con un 401 fuera del ingreso, la web cierra la sesión.
        raise HTTPException(status.HTTP_403_FORBIDDEN, "La contraseña actual no es correcta.")
    vigentes = [x.credencial_id for x in await _mias(sesion, usuario) if svc.vigente(x, usuario)]
    if len(vigentes) >= svc.MAX_LLAVES:
        raise HTTPException(status.HTTP_409_CONFLICT,
                            f"Ya tiene la huella activada en {svc.MAX_LLAVES} equipos: quite alguno antes.")
    return svc.opciones_de_registro(usuario, vigentes)


@router.post("/cuenta/llaves", status_code=status.HTTP_201_CREATED)
async def activar(datos: NuevaLlave, usuario: Usuario = Depends(usuario_actual),
                  sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    _exigir_configurada()
    try:
        nueva = svc.comprobar_registro(usuario, datos.credencial.model_dump())
    except svc.LlaveRechazada as e:
        log.warning("No se activó la huella de la cuenta %s: %s", usuario.id, e)
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY,
                            "No se pudo activar la huella. Vuelva a intentarlo; la solicitud dura tres minutos.")
    # Las que dejaron de valer al cambiar la contraseña ya cumplieron su aviso en la lista.
    for x in await _mias(sesion, usuario):
        if not svc.vigente(x, usuario):
            await sesion.delete(x)
    fila = LlaveAcceso(usuario_id=usuario.id, credencial_id=nueva.credencial_id, clave_publica=nueva.clave_publica,
                       firmas=nueva.firmas, respaldada=nueva.respaldada, nombre=datos.nombre.strip() or "Equipo",
                       cv=huella_clave(usuario), creada_en=datetime.now(timezone.utc))
    sesion.add(fila)
    try:
        await sesion.flush()
    except IntegrityError:
        await sesion.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "Esa llave ya está registrada.")
    await anotar_bitacora(sesion, usuario, "ajustes", f"Ingreso con huella activado en «{fila.nombre}»")
    await sesion.commit()
    return _vista(fila, usuario)


@router.delete("/cuenta/llaves/{llave_id}")
async def quitar(llave_id: int, usuario: Usuario = Depends(usuario_actual),
                 sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    fila = await sesion.get(LlaveAcceso, llave_id)
    if fila is None or fila.usuario_id != usuario.id:      # la de otro, como si no existiera
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Ese equipo no está en su lista.")
    await sesion.delete(fila)
    await anotar_bitacora(sesion, usuario, "ajustes", f"Ingreso con huella quitado de «{fila.nombre}»")
    await sesion.commit()
    return {"ok": True}
