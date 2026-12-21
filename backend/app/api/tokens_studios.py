"""Tokens de los studios (2026-11-17, docs/decisiones.md §Tokens de los studios): lo que cada persona emite en Mi perfil
para que Biblioteca Studio, LaTeX Studio y Datafw Studio hablen con Yachay a su nombre.

- `GET /api/cuenta/tokens-studios`: los míos (vigentes y los de los últimos 90 días), el más nuevo primero.
- `POST /api/cuenta/tokens-studios` {nombre, dias, alcance, escritura}: emite uno y lo devuelve en `token`: es la única
  vez que se puede ver (la base guarda su SHA-256). `alcance` «yachay» (los studios) o «mediateca» (2026-12-15: el Atajo
  del iPhone que sube las favoritas; la respuesta trae además `direccion`, adónde subir).
- `DELETE /api/cuenta/tokens-studios/{id}`: lo revoca (deja de valer en la petición siguiente; no se borra).
- `POST /api/cuenta/tokens-studios/codigo` {alcance}: un código de un solo uso, de cinco minutos, para que la app del
  teléfono (chaski, 2026-12-21) consiga su token sin que nadie lo copie. Solo los alcances de `ALCANCES_TELEFONO`.
- `POST /api/cuenta/tokens-studios/canje` {codigo, nombre}: la app cambia ese código por su token. Es la única ruta sin
  sesión: el código (256 bits, dado a una persona con su sesión abierta) es la credencial, y se gasta al usarlo.

Lo demás pide una SESIÓN de la web (`usuario_actual` de Qillqa): con un token de studio no se fabrica otro, porque ese
token solo vale en `/api/inteligencia/*`. Cada persona ve y revoca solo los suyos; el administrador no los ve.
"""

import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import obtener_sesion
from app.modelos import TokenStudio, Usuario
from app.seguridad import (ALCANCES_STUDIO, ALCANCES_TELEFONO, DIAS_STUDIO, DIAS_STUDIO_MAX, DIAS_TELEFONO,
                           LECTURA_TELEFONO, PREFIJO_STUDIO, huella_clave, huella_token_studio, nuevo_token_studio, usuario_actual)
from app.servicios.eventos_bandeja import anotar_bitacora

router = APIRouter(prefix="/api/cuenta/tokens-studios", tags=["perfil"])

MAX_VIGENTES = 10   # uno por studio y por equipo alcanza; diez es ya un descuido
MAX_TELEFONOS = 3   # por alcance del teléfono: al canjear otro, el más viejo se revoca solo (reinstalar la app deja uno suelto)
SEGUNDOS_CODIGO = 300

# Los códigos a la espera: huella → (usuario, huella de su clave, alcance, vence). En memoria porque la API es un solo
# proceso y viven cinco minutos; si se reinicia en medio, la persona vuelve a tocar el botón.
_CODIGOS: dict[str, tuple[int, str, str, datetime]] = {}


class NuevoToken(BaseModel):
    nombre: str = Field(default="", max_length=120)
    dias: int = Field(default=DIAS_STUDIO, ge=1, le=DIAS_STUDIO_MAX)
    alcance: str = "yachay"
    escritura: bool = True


class PedirCodigo(BaseModel):
    alcance: str = Field(max_length=30)


class Canje(BaseModel):
    codigo: str = Field(min_length=20, max_length=100)
    nombre: str = Field(default="", max_length=120)


def nuevo_codigo(usuario: Usuario, alcance: str, ahora: datetime) -> str:
    """Un código para `usuario`; el que tuviera a la espera para ese alcance deja de valer."""
    for h, (uid, _, a, vence) in list(_CODIGOS.items()):
        if vence <= ahora or (uid == usuario.id and a == alcance):
            del _CODIGOS[h]
    codigo = secrets.token_urlsafe(32)
    _CODIGOS[huella_token_studio(codigo)] = (usuario.id, huella_clave(usuario), alcance, ahora + timedelta(seconds=SEGUNDOS_CODIGO))
    return codigo


def gastar_codigo(codigo: str, ahora: datetime) -> tuple[int, str, str] | None:
    """(usuario, huella de su clave, alcance) del código si vale; se gasta aunque haya vencido."""
    dato = _CODIGOS.pop(huella_token_studio(codigo), None)
    return dato[:3] if dato is not None and dato[3] > ahora else None


def estado_de(t: TokenStudio, ahora: datetime) -> str:
    if t.revocado_en is not None:
        return "revocado"
    return "vencido" if t.vence_en <= ahora else "vigente"


def _vista(t: TokenStudio, ahora: datetime) -> dict:
    return {
        "id": t.id, "nombre": t.nombre, "alcance": t.alcance, "escritura": bool(t.escritura), "prefijo": t.prefijo,
        "estado": estado_de(t, ahora),
        "creado_en": t.creado_en.isoformat() if t.creado_en else None, "vence_en": t.vence_en.isoformat(),
        "revocado_en": t.revocado_en.isoformat() if t.revocado_en else None,
        "usos": t.usos, "ultimo_uso": t.ultimo_uso.isoformat() if t.ultimo_uso else None,
    }


@router.get("")
async def listar(usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> list[dict]:
    ahora = datetime.now(timezone.utc)
    filas = (await sesion.execute(
        select(TokenStudio).where(TokenStudio.usuario_id == usuario.id)
        .where((TokenStudio.creado_en >= ahora - timedelta(days=90))
               | (TokenStudio.revocado_en.is_(None) & (TokenStudio.vence_en > ahora)))
        .order_by(TokenStudio.id.desc())
    )).scalars().all()
    return [_vista(t, ahora) for t in filas]


@router.post("", status_code=status.HTTP_201_CREATED)
async def crear(datos: NuevoToken, usuario: Usuario = Depends(usuario_actual),
                sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Emite un token y lo devuelve en `token`: es la única vez que se puede ver."""
    if datos.alcance not in ALCANCES_STUDIO:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Ese alcance no existe.")
    if datos.alcance in ALCANCES_TELEFONO:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Ese token lo pide sola la app Qillqa del teléfono.")
    ahora = datetime.now(timezone.utc)
    vigentes = (await sesion.execute(   # los del teléfono no cuentan: tienen su propio tope
        select(TokenStudio.id).where(TokenStudio.usuario_id == usuario.id, TokenStudio.revocado_en.is_(None),
                                     TokenStudio.vence_en > ahora, TokenStudio.alcance.not_in(ALCANCES_TELEFONO))
    )).all()
    if len(vigentes) >= MAX_VIGENTES:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Ya tiene {MAX_VIGENTES} tokens vigentes: revoque alguno antes.")
    token = nuevo_token_studio()
    fila = TokenStudio(usuario_id=usuario.id, nombre=datos.nombre.strip(), alcance=datos.alcance,
                       escritura=datos.escritura, huella=huella_token_studio(token),
                       prefijo=token[:len(PREFIJO_STUDIO) + 6], cv=huella_clave(usuario), creado_en=ahora,
                       vence_en=ahora + timedelta(days=datos.dias))
    sesion.add(fila)
    await sesion.flush()
    await anotar_bitacora(sesion, usuario, "ajustes",
                          f"Token de studio «{fila.nombre or fila.prefijo}» para {fila.alcance}, {datos.dias} días")
    await sesion.commit()
    salida = {**_vista(fila, ahora), "token": token}
    if fila.alcance == "mediateca":
        # La dirección que pide el Atajo del iPhone: la pública del `.env` (QILLQA_URL_PUBLICA); vacía, la web pone la suya.
        from app.config import config

        base = (config.qillqa_url_publica or "").rstrip("/")
        salida["direccion"] = f"{base}/api/fototeca/subir" if base else ""
    return salida


@router.post("/codigo", status_code=status.HTTP_201_CREATED)
async def pedir_codigo(datos: PedirCodigo, usuario: Usuario = Depends(usuario_actual)) -> dict:
    """Un código de un solo uso para que la app del teléfono consiga su token a nombre de quien tiene la sesión."""
    if datos.alcance not in ALCANCES_TELEFONO:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Ese alcance no se da con un código.")
    return {"codigo": nuevo_codigo(usuario, datos.alcance, datetime.now(timezone.utc)), "cuenta": usuario.id,
            "segundos": SEGUNDOS_CODIGO}


@router.post("/canje", status_code=status.HTTP_201_CREATED)
async def canjear(datos: Canje, sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """El código por su token. Sin sesión: lo llama la app, que no la tiene. Lo que no vale responde siempre lo mismo."""
    ahora = datetime.now(timezone.utc)
    dato = gastar_codigo(datos.codigo, ahora)
    usuario = await sesion.get(Usuario, dato[0]) if dato else None
    if (dato is None or usuario is None or not usuario.activo or usuario.debe_cambiar_clave
            or huella_clave(usuario) != dato[1]):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED,
                            "El código venció o ya se usó: vuelva a tocar el botón del teléfono en Qillqa.")
    alcance = dato[2]
    vigentes = (await sesion.execute(
        select(TokenStudio).where(TokenStudio.usuario_id == usuario.id, TokenStudio.alcance == alcance,
                                  TokenStudio.revocado_en.is_(None), TokenStudio.vence_en > ahora)
        .order_by(TokenStudio.id.desc())
    )).scalars().all()
    for viejo in vigentes[MAX_TELEFONOS - 1:]:
        viejo.revocado_en = ahora
    dias = DIAS_TELEFONO.get(alcance, DIAS_STUDIO)
    token = nuevo_token_studio()
    fila = TokenStudio(usuario_id=usuario.id, nombre=datos.nombre.strip() or "Teléfono", alcance=alcance,
                       escritura=alcance not in LECTURA_TELEFONO, huella=huella_token_studio(token),
                       prefijo=token[:len(PREFIJO_STUDIO) + 6], cv=huella_clave(usuario), creado_en=ahora,
                       vence_en=ahora + timedelta(days=dias))
    sesion.add(fila)
    await sesion.flush()
    await anotar_bitacora(sesion, usuario, "ajustes", f"Token del teléfono «{fila.nombre}» para {alcance}, {dias} días")
    await sesion.commit()
    return {"token": token, "alcance": alcance, "cuenta": usuario.id, "vence_en": fila.vence_en.isoformat()}


@router.delete("/{token_id}")
async def revocar(token_id: int, usuario: Usuario = Depends(usuario_actual),
                  sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Revoca el token: deja de valer en la petición siguiente. No se borra (queda su último uso)."""
    fila = await sesion.get(TokenStudio, token_id)
    if fila is None or fila.usuario_id != usuario.id:     # el de otro, como si no existiera
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Ese token no existe.")
    ahora = datetime.now(timezone.utc)
    if fila.revocado_en is None:
        fila.revocado_en = ahora
        await anotar_bitacora(sesion, usuario, "ajustes", f"Token de studio «{fila.nombre or fila.prefijo}» revocado")
        await sesion.commit()
    return _vista(fila, ahora)
