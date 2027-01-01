"""backend/app/servicios/organigramas/mias.py — las vistas del organigrama que cada persona ajusta para sí (2026-12-25).

Se guarda lo que se eligió mostrar, nunca órganos ni vínculos: el dibujo sale siempre de los datos de hoy. Un órgano que ya no
esté se ignora al dibujar (frontend/src/componentes/organigrama/personalizada.ts)."""
from __future__ import annotations

from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modelos_conocimiento import VistaDeOrganigrama

TOPE = 50
Ids = Annotated[list[int], Field(max_length=3000)]


class Ajuste(BaseModel):
    desde: int | None = None
    """El órgano que encabeza: se dibuja solo su rama."""
    sin: list[Literal["linea", "apoyo", "control", "consulta", "resolutivos", "desconcentrados", "adscritos"]] = Field(default_factory=list, max_length=7)
    ocultos: Ids = Field(default_factory=list)
    debajo: Literal["nada", "encargo", "relaciones", "ambos"] = "nada"
    plegados: Ids = Field(default_factory=list)


class VistaMia(BaseModel):
    nombre: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
    ajuste: Ajuste


class Repetida(ValueError):
    pass


async def listar(sesion: AsyncSession, inst_id: int, usuario_id: int) -> list[dict]:
    """Las de esta persona para esta entidad; la última que tocó, primero."""
    filas = (await sesion.execute(select(VistaDeOrganigrama).where(
        VistaDeOrganigrama.usuario_id == usuario_id, VistaDeOrganigrama.institucion_id == inst_id,
    ).order_by(VistaDeOrganigrama.actualizado_en.desc(), VistaDeOrganigrama.id.desc()))).scalars()
    return [{"id": f.id, "nombre": f.nombre, "ajuste": Ajuste.model_validate(f.ajuste).model_dump()} for f in filas]


async def _suya(sesion: AsyncSession, inst_id: int, usuario_id: int, vista_id: int) -> VistaDeOrganigrama:
    f = await sesion.get(VistaDeOrganigrama, vista_id)
    if f is None or f.usuario_id != usuario_id or f.institucion_id != inst_id:
        raise LookupError("Esa vista ya no está.")
    return f


async def guardar(sesion: AsyncSession, inst_id: int, usuario_id: int, v: VistaMia, vista_id: int | None = None) -> int:
    """Crea una vista o cambia una suya. Dos con el mismo nombre no se distinguirían en el menú."""
    f = await _suya(sesion, inst_id, usuario_id, vista_id) if vista_id else None
    otras = [x for x in await listar(sesion, inst_id, usuario_id) if x["id"] != vista_id]
    if any(x["nombre"].casefold() == v.nombre.casefold() for x in otras):
        raise Repetida(f"Ya tienes una vista llamada “{v.nombre}” en esta entidad.")
    if f is None:
        if len(otras) >= TOPE:
            raise ValueError(f"Ya tienes {TOPE} vistas de esta entidad: elimina alguna.")
        f = VistaDeOrganigrama(usuario_id=usuario_id, institucion_id=inst_id)
        sesion.add(f)
    f.nombre, f.ajuste = v.nombre, v.ajuste.model_dump()
    await sesion.flush()
    return f.id


async def eliminar(sesion: AsyncSession, inst_id: int, usuario_id: int, vista_id: int) -> None:
    await sesion.delete(await _suya(sesion, inst_id, usuario_id, vista_id))
    await sesion.flush()
