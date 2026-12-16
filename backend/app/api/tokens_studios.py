"""Tokens de los studios (2026-11-17, docs/decisiones.md §Tokens de los studios): lo que cada persona emite en Mi perfil
para que Biblioteca Studio, LaTeX Studio y Datafw Studio hablen con Yachay a su nombre.

- `GET /api/cuenta/tokens-studios`: los míos (vigentes y los de los últimos 90 días), el más nuevo primero.
- `POST /api/cuenta/tokens-studios` {nombre, dias, alcance, escritura}: emite uno y lo devuelve en `token`: es la única
  vez que se puede ver (la base guarda su SHA-256). `alcance` «yachay» (los studios) o «mediateca» (2026-12-15: el Atajo
  del iPhone que sube las favoritas; la respuesta trae además `direccion`, adónde subir).
- `DELETE /api/cuenta/tokens-studios/{id}`: lo revoca (deja de valer en la petición siguiente; no se borra).

Todo pide una SESIÓN de la web (`usuario_actual` de Qillqa): con un token de studio no se fabrica otro, porque ese
token solo vale en `/api/inteligencia/*`. Cada persona ve y revoca solo los suyos; el administrador no los ve.
"""

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import obtener_sesion
from app.modelos import TokenStudio, Usuario
from app.seguridad import (ALCANCES_STUDIO, DIAS_STUDIO, DIAS_STUDIO_MAX, PREFIJO_STUDIO, huella_clave,
                           huella_token_studio, nuevo_token_studio, usuario_actual)
from app.servicios.eventos_bandeja import anotar_bitacora

router = APIRouter(prefix="/api/cuenta/tokens-studios", tags=["perfil"])

MAX_VIGENTES = 10   # uno por studio y por equipo alcanza; diez es ya un descuido


class NuevoToken(BaseModel):
    nombre: str = Field(default="", max_length=120)
    dias: int = Field(default=DIAS_STUDIO, ge=1, le=DIAS_STUDIO_MAX)
    alcance: str = "yachay"
    escritura: bool = True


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
    ahora = datetime.now(timezone.utc)
    vigentes = (await sesion.execute(
        select(TokenStudio.id).where(TokenStudio.usuario_id == usuario.id, TokenStudio.revocado_en.is_(None),
                                     TokenStudio.vence_en > ahora)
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
