"""API de las NOTAS ADHESIVAS (2026-12-13; servicios/adhesivas.py, docs/arquitectura.md §44).

    GET    /api/adhesivas?entidad=persona:5        las notas de ese registro que ve la cuenta (las suyas y las compartidas)
    POST   /api/adhesivas/conteos {entidades}      cuántas hay en cada registro de una lista (para el icono con número)
    GET    /api/adhesivas/mias                     las que escribió la cuenta, con el nombre vigente de cada registro
    POST   /api/adhesivas                          pega una · PATCH /{id} la cambia (con `version`; 409 `nota_modificada`)
    POST   /api/adhesivas/{id}/archivar            la quita de la ficha · /desarchivar la devuelve · DELETE /{id} la elimina

Una sola pieza para todos los módulos: la nota se pega a la clave del mapa («persona:5», «entrada:7», «doc:12», «hoja:3»)
y la web la monta con `<NotasAdhesivas entidad="…" />` de `@qillqa/tiqsi/adhesivas`, que habla por los servicios del
anfitrión `adhesivas.*` (frontend/src/anfitrionWeb.ts). Quién ve y quién cambia: servicios/adhesivas.py.
"""
from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import obtener_sesion
from app.modelos import NotaAdhesiva, Usuario
from app.seguridad import usuario_actual
from app.servicios import adhesivas as svc

router = APIRouter(prefix="/api/adhesivas", tags=["adhesivas"])


class _Campos(BaseModel):
    """Lo que valida igual al pegar y al cambiar."""

    @field_validator("texto", check_fields=False)
    @classmethod
    def _texto(cls, v):
        return svc.limpiar_texto(v) if v is not None else v

    @field_validator("color", check_fields=False)
    @classmethod
    def _color(cls, v):
        return svc.color_valido(v) if v is not None else v

    @field_validator("aviso_en", check_fields=False)
    @classmethod
    def _aviso(cls, v):
        return svc.con_zona(v)


class Nueva(_Campos):
    entidad: str = Field(min_length=3, max_length=120)
    texto: str = Field(min_length=1, max_length=4000)
    color: str = "amarillo"
    compartida: bool = False
    fijada: bool = False
    aviso_en: datetime | None = None
    ancla: str = Field(default="", max_length=120)
    rotulo: str = Field(default="", max_length=200)

    @field_validator("entidad")
    @classmethod
    def _entidad(cls, v: str) -> str:
        return svc.clave_canonica(v)

    @field_validator("ancla")
    @classmethod
    def _ancla(cls, v: str) -> str:
        return svc.ancla_valida(v)

    @field_validator("rotulo")
    @classmethod
    def _rotulo(cls, v: str) -> str:
        return " ".join((v or "").split())


class Cambio(_Campos):
    """Solo viaja lo que cambia; `version` es la que la pantalla tenía a la vista."""

    version: int = Field(ge=1)
    texto: str | None = Field(default=None, max_length=4000)
    color: str | None = None
    compartida: bool | None = None
    fijada: bool | None = None
    aviso_en: datetime | None = None


class Conteos(BaseModel):
    entidades: list[str] = Field(default_factory=list, max_length=svc.MAX_CLAVES)


def _iso(f: datetime | None) -> str | None:
    return f.isoformat() if f else None


def _dict(n: NotaAdhesiva, usuario: Usuario, nombres: dict[int, str], etiqueta: str | None = None) -> dict:
    d = {"id": n.id, "entidad": n.entidad, "ancla": n.ancla, "texto": n.texto, "color": n.color, "compartida": n.compartida,
         "fijada": n.fijada, "aviso_en": _iso(n.aviso_en), "avisada": n.avisada_en is not None, "version": n.version,
         "autor": nombres.get(n.autor_id or 0, ""), "propia": n.autor_id == usuario.id,
         "puede_cambiar": svc.puede_cambiar(n.autor_id, usuario.id, usuario.rol),
         "puede_quitar": svc.puede_quitar(n.compartida, n.autor_id, usuario.id, usuario.rol),
         "creada_en": _iso(n.creada_en), "actualizada_en": _iso(n.actualizada_en), "archivada": n.archivada_en is not None}
    if etiqueta is not None:
        d["etiqueta"] = etiqueta
    return d


async def _nombres(sesion: AsyncSession, ids) -> dict[int, str]:
    ids = {i for i in ids if i}
    return dict((await sesion.execute(select(Usuario.id, Usuario.nombre_completo).where(Usuario.id.in_(ids)))).all()) if ids else {}


def _a_la_vista(usuario: Usuario):
    """Las notas que la cuenta puede ver y que no se eliminaron (las condiciones de la consulta)."""
    return (NotaAdhesiva.eliminada_en.is_(None), or_(NotaAdhesiva.compartida.is_(True), NotaAdhesiva.autor_id == usuario.id))


def _puede_escribir(usuario: Usuario) -> None:
    if not svc.lee(usuario.rol):
        raise HTTPException(403, "La cuenta de invitado no usa notas adhesivas.")


@router.get("")
async def listar(entidad: str = Query(..., min_length=3, max_length=120), archivadas: bool = False,
                 usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Las notas del registro: primero las fijadas y luego las más recientes. Con `archivadas`, las que se quitaron."""
    if not svc.lee(usuario.rol):
        return {"puede_escribir": False, "notas": [], "archivadas": 0}
    try:
        clave = svc.clave_canonica(entidad)
    except ValueError as e:
        raise HTTPException(422, str(e)) from e
    filas = (await sesion.execute(select(NotaAdhesiva).where(NotaAdhesiva.entidad == clave, *_a_la_vista(usuario)))).scalars().all()
    nombres = await _nombres(sesion, [n.autor_id for n in filas])
    quitadas = [n for n in filas if n.archivada_en is not None]
    elegidas = quitadas if archivadas else [n for n in filas if n.archivada_en is None]
    elegidas.sort(key=lambda n: svc.clave_de_orden(n.fijada, n.actualizada_en))
    return {"puede_escribir": True, "notas": [_dict(n, usuario, nombres) for n in elegidas], "archivadas": len(quitadas)}


@router.post("/conteos")
async def conteos(datos: Conteos, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Cuántas notas a la vista tiene cada registro de la lista (los que no tienen ninguna no vienen)."""
    if not svc.lee(usuario.rol):
        return {"conteos": {}}
    claves: dict[str, str] = {}
    for e in datos.entidades:
        try:
            claves[svc.clave_canonica(e)] = e
        except ValueError:
            continue
    if not claves:
        return {"conteos": {}}
    filas = (await sesion.execute(
        select(NotaAdhesiva.entidad, func.count()).where(NotaAdhesiva.entidad.in_(list(claves)), NotaAdhesiva.archivada_en.is_(None),
                                                         *_a_la_vista(usuario)).group_by(NotaAdhesiva.entidad))).all()
    return {"conteos": {claves[c]: n for c, n in filas}}


@router.get("/mias")
async def mias(archivadas: bool = False, usuario: Usuario = Depends(usuario_actual),
               sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Lo que la cuenta dejó anotado, en todo el sistema, con el nombre vigente de cada registro."""
    if not svc.lee(usuario.rol):
        return {"notas": []}
    from app.servicios import etiquetas

    condicion = NotaAdhesiva.archivada_en.is_not(None) if archivadas else NotaAdhesiva.archivada_en.is_(None)
    filas = (await sesion.execute(
        select(NotaAdhesiva).where(NotaAdhesiva.autor_id == usuario.id, NotaAdhesiva.eliminada_en.is_(None), condicion)
        .order_by(NotaAdhesiva.actualizada_en.desc()).limit(300))).scalars().all()
    rotulos = await etiquetas.etiquetas_de(sesion, {n.entidad for n in filas})
    yo = {usuario.id: usuario.nombre_completo or ""}
    return {"notas": [_dict(n, usuario, yo, rotulos.get(n.entidad) or n.rotulo or n.entidad) for n in filas]}


@router.post("", status_code=201)
async def pegar(datos: Nueva, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    _puede_escribir(usuario)
    n = NotaAdhesiva(entidad=datos.entidad, ancla=datos.ancla, rotulo=datos.rotulo, texto=datos.texto, color=datos.color,
                     compartida=datos.compartida, fijada=datos.fijada, aviso_en=datos.aviso_en, autor_id=usuario.id)
    sesion.add(n)
    await sesion.commit()
    await sesion.refresh(n)
    return _dict(n, usuario, {usuario.id: usuario.nombre_completo or ""})


async def _nota(sesion: AsyncSession, nid: int, usuario: Usuario) -> NotaAdhesiva:
    """La nota, si la cuenta la ve; una privada ajena responde lo mismo que una que no existe."""
    n = await sesion.get(NotaAdhesiva, nid)
    if n is None or n.eliminada_en is not None or not svc.visible(n.compartida, n.autor_id, usuario.id, usuario.rol):
        raise HTTPException(404, "La nota no existe.")
    return n


async def _para_quitar(sesion: AsyncSession, nid: int, usuario: Usuario) -> NotaAdhesiva:
    _puede_escribir(usuario)
    n = await _nota(sesion, nid, usuario)
    if not svc.puede_quitar(n.compartida, n.autor_id, usuario.id, usuario.rol):
        raise HTTPException(403, "Solo quien la escribió (o un administrador, si es compartida) puede quitarla.")
    return n


@router.patch("/{nid}")
async def cambiar(nid: int, datos: Cambio, usuario: Usuario = Depends(usuario_actual),
                  sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    _puede_escribir(usuario)
    n = await _nota(sesion, nid, usuario)
    if not svc.puede_cambiar(n.autor_id, usuario.id, usuario.rol):
        raise HTTPException(403, "Solo quien la escribió puede cambiarla.")
    if n.version != datos.version:
        raise HTTPException(409, detail={"codigo": "nota_modificada", "mensaje": "La nota cambió en otra pantalla. Vuelva a abrirla.",
                                         "version": n.version})
    enviados = datos.model_fields_set - {"version"}
    for campo in ("texto", "color", "compartida", "fijada"):
        if campo in enviados and getattr(datos, campo) is not None:
            setattr(n, campo, getattr(datos, campo))
    if "aviso_en" in enviados and datos.aviso_en != n.aviso_en:   # puesto, cambiado o quitado: vuelve a quedar por avisar
        n.aviso_en, n.avisada_en = datos.aviso_en, None
    n.version += 1
    n.actualizada_en = datetime.now(timezone.utc)
    await sesion.commit()
    await sesion.refresh(n)
    return _dict(n, usuario, await _nombres(sesion, [n.autor_id]))


@router.post("/{nid}/archivar")
async def archivar(nid: int, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Quitarla de la ficha: no se borra, queda entre las archivadas del registro."""
    n = await _para_quitar(sesion, nid, usuario)
    if n.archivada_en is None:
        n.archivada_en = datetime.now(timezone.utc)
        n.version += 1
        await sesion.commit()
        await sesion.refresh(n)
    return _dict(n, usuario, await _nombres(sesion, [n.autor_id]))


@router.post("/{nid}/desarchivar")
async def desarchivar(nid: int, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    n = await _para_quitar(sesion, nid, usuario)
    if n.archivada_en is not None:
        n.archivada_en = None
        n.version += 1
        await sesion.commit()
        await sesion.refresh(n)
    return _dict(n, usuario, await _nombres(sesion, [n.autor_id]))


@router.delete("/{nid}")
async def eliminar(nid: int, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Eliminarla del todo para quien usa el sistema (borrado lógico: la fila se conserva con su fecha)."""
    n = await _para_quitar(sesion, nid, usuario)
    n.eliminada_en = datetime.now(timezone.utc)
    await sesion.commit()
    return {"ok": True}
