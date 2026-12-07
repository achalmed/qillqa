"""Tokens de carga (2026-10-28, docs/decisiones.md §Tokens de carga): lo que un administrador genera para que
un script cargue el Directorio sin escribir usuario y clave en cada corrida.

El token se muestra UNA vez, al crearlo: la base guarda su `jti`, no el token. Vence en horas (8 por omisión,
24 como mucho), se revoca desde la misma pantalla y cada petición que atiende queda en `usos_token_carga`.
Crear, listar y revocar exigen una SESIÓN de administrador (`solo_administrador`): con un token de carga no
se fabrica otro, porque ese token no vale fuera de `/api/directorio`.
"""

import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import obtener_sesion
from app.modelos import TokenCarga, Usuario, UsoTokenCarga
from app.seguridad import ALCANCES_CARGA, HORAS_CARGA, HORAS_CARGA_MAX, crear_token_carga, solo_administrador
from app.servicios.eventos_bandeja import anotar_bitacora

router = APIRouter(prefix="/api/admin/tokens-carga", tags=["administración"])


class NuevoToken(BaseModel):
    nombre: str = Field(default="", max_length=120)
    horas: int = Field(default=HORAS_CARGA, ge=1, le=HORAS_CARGA_MAX)
    alcance: str = "directorio"


def estado_de(t: TokenCarga, ahora: datetime) -> str:
    if t.revocado_en is not None:
        return "revocado"
    return "vencido" if t.vence_en <= ahora else "vigente"


def _vista(t: TokenCarga, dueno: str, ahora: datetime) -> dict:
    return {
        "id": t.id, "nombre": t.nombre, "alcance": t.alcance, "dueno": dueno, "estado": estado_de(t, ahora),
        "creado_en": t.creado_en.isoformat() if t.creado_en else None, "vence_en": t.vence_en.isoformat(),
        "revocado_en": t.revocado_en.isoformat() if t.revocado_en else None,
        "usos": t.usos, "ultimo_uso": t.ultimo_uso.isoformat() if t.ultimo_uso else None,
    }


@router.get("")
async def listar(
    admin: Usuario = Depends(solo_administrador),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> list[dict]:
    """Los tokens de los últimos 30 días y los vigentes, el más nuevo primero."""
    ahora = datetime.now(timezone.utc)
    filas = (await sesion.execute(
        select(TokenCarga, Usuario.nombre_completo).join(Usuario, Usuario.id == TokenCarga.usuario_id)
        .where((TokenCarga.creado_en >= ahora - timedelta(days=30)) | (TokenCarga.vence_en > ahora))
        .order_by(TokenCarga.id.desc())
    )).all()
    return [_vista(t, dueno, ahora) for t, dueno in filas]


@router.post("", status_code=status.HTTP_201_CREATED)
async def crear(
    datos: NuevoToken,
    admin: Usuario = Depends(solo_administrador),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    """Genera un token y lo devuelve en `token`: es la única vez que se puede ver."""
    if datos.alcance not in ALCANCES_CARGA:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Ese alcance no existe.")
    ahora = datetime.now(timezone.utc)
    fila = TokenCarga(jti=secrets.token_urlsafe(24), usuario_id=admin.id, nombre=datos.nombre.strip(),
                      alcance=datos.alcance, creado_en=ahora, vence_en=ahora + timedelta(hours=datos.horas))
    sesion.add(fila)
    await sesion.flush()
    await anotar_bitacora(sesion, admin, "ajustes",
                          f"Token de carga «{fila.nombre or fila.id}» para {fila.alcance}, {datos.horas} h")
    await sesion.commit()
    return {**_vista(fila, admin.nombre_completo, ahora), "token": crear_token_carga(admin, fila.jti, fila.alcance, fila.vence_en)}


@router.delete("/{token_id}")
async def revocar(
    token_id: int,
    admin: Usuario = Depends(solo_administrador),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    """Revoca el token: deja de servir en la petición siguiente. No se borra (su registro de usos queda)."""
    fila = await sesion.get(TokenCarga, token_id)
    if fila is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Ese token no existe.")
    ahora = datetime.now(timezone.utc)
    if fila.revocado_en is None:
        fila.revocado_en = ahora
        fila.revocado_por = admin.id
        await anotar_bitacora(sesion, admin, "ajustes", f"Token de carga «{fila.nombre or fila.id}» revocado")
        await sesion.commit()
    dueno = await sesion.get(Usuario, fila.usuario_id)
    return _vista(fila, dueno.nombre_completo if dueno else "", ahora)


@router.get("/{token_id}/usos")
async def usos(
    token_id: int,
    admin: Usuario = Depends(solo_administrador),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> list[dict]:
    """Las últimas 200 peticiones que atendió el token: cuándo, qué método y qué ruta."""
    filas = (await sesion.execute(
        select(UsoTokenCarga).where(UsoTokenCarga.token_id == token_id).order_by(UsoTokenCarga.id.desc()).limit(200)
    )).scalars().all()
    return [{"momento": u.momento.isoformat(), "metodo": u.metodo, "ruta": u.ruta} for u in filas]
