"""API de las CONSULTAS GUARDADAS del panel común de filtros (2026-11-10; fase 2 del plan de los filtros que aprobó Edison).

    GET    /api/consultas?vista=oficio_varios_cui   las de esa vista que ve la cuenta (las suyas y las compartidas)
    POST   /api/consultas                           guarda lo elegido con un nombre · PUT /{id} lo cambia · DELETE /{id} la quita

Una consulta es lo elegido en las facetas (`Seleccion` de `@qillqa/tiqsi`, web/src/facetas.ts): se guarda la ELECCIÓN y no
los registros, así que al abrirla se aplica sobre los datos de ese momento. La web la ofrece por los servicios del
anfitrión `consultas.*` (frontend/src/anfitrionWeb.ts); un módulo que corre solo, sin ellos, no muestra el menú.
Permisos: como los consolidados guardados (api/consolidados.py): la cuenta de invitado no guarda; una consulta la cambia o
quita quien la guardó o un administrador.
"""
from __future__ import annotations

import json
import re

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import obtener_sesion
from app.modelos import ConsultaGuardada, Usuario
from app.seguridad import usuario_actual

router = APIRouter(prefix="/api/consultas", tags=["consultas"])

_VISTA = re.compile(r"^[a-z0-9_.:-]{1,80}$")
# Lo que una elección puede llevar (web/src/facetas.ts, `Eleccion`); lo demás se descarta.
_CLAVES_ELECCION = {"valores", "min", "max", "desde", "hasta", "codigos", "sinDato"}
_MAX_JSON = 50_000


def limpiar_seleccion(sel: dict) -> dict:
    """La selección tal como se guarda: cada faceta con solo las claves de una elección y sin las vacías. Lanza ValueError
    si no tiene la forma de una selección o si es demasiado grande."""
    if not isinstance(sel, dict):
        raise ValueError("La selección debe ser un objeto.")
    salida: dict = {}
    for clave, e in sel.items():
        if not isinstance(clave, str) or not clave or len(clave) > 80 or not isinstance(e, dict):
            raise ValueError(f"La faceta «{clave}» no tiene la forma de una elección.")
        limpia = {k: v for k, v in e.items() if k in _CLAVES_ELECCION and v not in (None, "", [])}
        for k in ("valores", "codigos"):
            if k in limpia and not (isinstance(limpia[k], list) and all(isinstance(x, str) for x in limpia[k])):
                raise ValueError(f"«{k}» de la faceta «{clave}» debe ser una lista de textos.")
        for k in ("min", "max"):
            if k in limpia and (isinstance(limpia[k], bool) or not isinstance(limpia[k], (int, float))):
                raise ValueError(f"«{k}» de la faceta «{clave}» debe ser un número.")
        if limpia.get("sinDato") is False:
            limpia.pop("sinDato")
        if set(limpia) - {"sinDato"}:
            salida[clave] = limpia
    if len(json.dumps(salida, ensure_ascii=False)) > _MAX_JSON:
        raise ValueError("La selección es demasiado grande para guardarla.")
    return salida


class Pedido(BaseModel):
    vista: str = Field(min_length=1, max_length=80)
    nombre: str = Field(min_length=1, max_length=200)
    seleccion: dict = Field(default_factory=dict)
    compartido: bool = True

    @field_validator("vista")
    @classmethod
    def _vista(cls, v: str) -> str:
        if not _VISTA.match(v):
            raise ValueError("La vista es un nombre corto en minúsculas («oficio_varios_cui»).")
        return v

    @field_validator("nombre")
    @classmethod
    def _nombre(cls, v: str) -> str:
        v = " ".join(v.split())
        if not v:
            raise ValueError("La consulta necesita un nombre.")
        return v

    @field_validator("seleccion")
    @classmethod
    def _seleccion(cls, v: dict) -> dict:
        return limpiar_seleccion(v)


def _puede_escribir(u: Usuario) -> None:
    if u.rol == "invitado":
        raise HTTPException(403, "La cuenta de invitado solo puede consultar.")


def _dict(c: ConsultaGuardada, usuario: Usuario, nombres: dict[int, str]) -> dict:
    return {"id": c.id, "vista": c.vista, "nombre": c.nombre, "seleccion": c.seleccion or {}, "compartido": c.compartido,
            "propia": c.creado_por == usuario.id, "puede_cambiar": c.creado_por == usuario.id or usuario.rol == "administrador",
            "autor": nombres.get(c.creado_por or 0, ""),
            "actualizado_en": c.actualizado_en.isoformat() if c.actualizado_en else None}


async def _nombres(sesion: AsyncSession, ids) -> dict[int, str]:
    ids = {i for i in ids if i}
    return dict((await sesion.execute(select(Usuario.id, Usuario.nombre_completo).where(Usuario.id.in_(ids)))).all()) if ids else {}


@router.get("")
async def listar(vista: str = Query(..., min_length=1, max_length=80), usuario: Usuario = Depends(usuario_actual),
                 sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    filas = (await sesion.execute(
        select(ConsultaGuardada).where(ConsultaGuardada.vista == vista,
                                       or_(ConsultaGuardada.compartido.is_(True), ConsultaGuardada.creado_por == usuario.id))
        .order_by(ConsultaGuardada.nombre))).scalars().all()
    nombres = await _nombres(sesion, [c.creado_por for c in filas])
    return {"consultas": [_dict(c, usuario, nombres) for c in filas]}


@router.post("", status_code=201)
async def guardar(datos: Pedido, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    _puede_escribir(usuario)
    c = ConsultaGuardada(vista=datos.vista, nombre=datos.nombre, seleccion=datos.seleccion, compartido=datos.compartido,
                         creado_por=usuario.id)
    sesion.add(c)
    await sesion.commit()
    await sesion.refresh(c)
    return _dict(c, usuario, {usuario.id: usuario.nombre_completo or ""})


async def _propia(sesion: AsyncSession, cid: int, usuario: Usuario) -> ConsultaGuardada:
    c = await sesion.get(ConsultaGuardada, cid)
    if c is None or (not c.compartido and c.creado_por != usuario.id):
        raise HTTPException(404, "La consulta no existe.")
    if c.creado_por != usuario.id and usuario.rol != "administrador":
        raise HTTPException(403, "Solo quien la guardó (o un administrador) puede cambiarla.")
    return c


@router.put("/{cid}")
async def cambiar(cid: int, datos: Pedido, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    _puede_escribir(usuario)
    c = await _propia(sesion, cid, usuario)
    if c.vista != datos.vista:
        raise HTTPException(409, "La consulta es de otra vista.")
    c.nombre, c.seleccion, c.compartido = datos.nombre, datos.seleccion, datos.compartido
    await sesion.commit()
    await sesion.refresh(c)
    return _dict(c, usuario, await _nombres(sesion, [c.creado_por]))


@router.delete("/{cid}")
async def quitar(cid: int, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    _puede_escribir(usuario)
    c = await _propia(sesion, cid, usuario)
    await sesion.delete(c)
    await sesion.commit()
    return {"ok": True}
