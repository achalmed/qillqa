"""
La vista de cada cuenta, guardada en el servidor (2026-12-13). Edison: «que los grupos se guarden también en mis otros
dispositivos». Los grupos de trabajo de la vista dividida vivían solo en el navegador de cada equipo; aquí se guardan
por cuenta, tal como la web los arma (`frontend/src/grupos.ts`): el servidor no los interpreta, solo los custodia.

- `GET /api/vista/grupos`: {"grupos": {...} | null, "en": milisegundos del último cambio}.
- `PUT /api/vista/grupos`: {"grupos", "en"}. Gana el cambio más reciente: uno más viejo que el guardado no se escribe
  y se devuelve el guardado, para que ese equipo lo adopte.
"""

from __future__ import annotations

import json

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import obtener_sesion
from app.modelos import Ajuste, Usuario
from app.seguridad import usuario_actual

router = APIRouter(prefix="/api/vista", tags=["vista"])

# Doce grupos con sus paneles caben de sobra; más que esto no es una lista de grupos.
TOPE_BYTES = 200_000


def clave_de(usuario_id: int) -> str:
    return f"grupos_vista:{usuario_id}"


def mas_nuevo(guardado: dict | None, en: int) -> bool:
    """¿El cambio que llega (`en`, ms) es más nuevo que lo guardado? Sin nada guardado, sí. Pura."""
    return not guardado or int(en) > int(guardado.get("en") or 0)


class GruposDeVista(BaseModel):
    grupos: dict
    en: int = Field(ge=0)


@router.get("/grupos")
async def leer_grupos(usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    fila = await sesion.get(Ajuste, {"despacho_id": 1, "clave": clave_de(usuario.id)})
    valor = fila.valor if fila is not None else {}
    return {"grupos": valor.get("grupos"), "en": int(valor.get("en") or 0)}


@router.put("/grupos")
async def guardar_grupos(datos: GruposDeVista, usuario: Usuario = Depends(usuario_actual),
                         sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    if len(json.dumps(datos.grupos, ensure_ascii=False).encode()) > TOPE_BYTES:
        raise HTTPException(413, "Son demasiados grupos para guardarlos.")
    fila = await sesion.get(Ajuste, {"despacho_id": 1, "clave": clave_de(usuario.id)})
    if fila is not None and not mas_nuevo(fila.valor, datos.en):
        return {"grupos": fila.valor.get("grupos"), "en": int(fila.valor.get("en") or 0), "guardado": False}
    valor = {"grupos": datos.grupos, "en": datos.en}
    if fila is None:
        sesion.add(Ajuste(despacho_id=1, clave=clave_de(usuario.id), valor=valor))
    else:
        fila.valor = valor
    await sesion.commit()
    return {**valor, "guardado": True}
