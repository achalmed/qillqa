"""Router del conocimiento institucional del Directorio (2026-12-24): qué hace cada órgano, con qué norma, con quién
se relaciona y cómo cambió. Cuelga de `/api/directorio/conocimiento` y lo monta el mismo manifiesto del Directorio.

Leer (la ficha de un órgano, la búsqueda, la historia) es de cualquier usuario con sesión. Cargar y revertir, solo
del administrador o de un token de carga suyo: una carga puede traer miles de datos. Qillqa no llama a ningún modelo:
sirve el prompt, y lo que el asistente devuelve se analiza (sin escribir), se revisa y recién entonces se aplica.
"""
from __future__ import annotations

from datetime import date
from typing import Literal

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import obtener_sesion
from app.modelos import Institucion, Usuario
from app.modelos_conocimiento import EstructuraVersion, FuenteInstitucional, Hecho, ImportacionConocimiento, NovedadOficial
from app.seguridad import administrador_o_carga, es_de_carga, usuario_o_carga
from app.servicios.conocimiento import almacen, almacen_seguimiento as seg, avance as av, enlaces as svc_enlaces, lectura, matriz as mz, prompt as svc_prompt
from app.servicios.conocimiento import estructura as est
from app.servicios.conocimiento import plan as planes
from app.servicios.conocimiento import seguimiento as sg
from app.servicios.conocimiento import vocabulario as voc
from app.servicios.eventos_bandeja import anotar_bitacora
from app.servicios.organigramas import almacen as organigramas
from app.servicios.organigramas import mias
from app.servicios.organigramas.auditoria import ESTADOS
from app.servicios.organigramas.revision import PASOS

router = APIRouter(prefix="/api/directorio/conocimiento", tags=["directorio"])


async def _institucion(sesion: AsyncSession, inst_id: int) -> Institucion:
    inst = await sesion.get(Institucion, inst_id)
    if inst is None:
        raise HTTPException(404, "La institución no existe.")
    return inst


def _fecha(valor: str) -> date | None:
    if not valor:
        return None
    try:
        return date.fromisoformat(valor)
    except ValueError:
        raise HTTPException(422, "La fecha va como AAAA-MM-DD.") from None


@router.get("/vocabulario")
async def vocabulario(_: Usuario = Depends(usuario_o_carga)) -> dict:
    """Las clases, los grupos de la ficha, las calidades, los tipos de fuente y de relación, y los documentos que
    tienen prompt: la web no los repite."""
    return {
        "clases": {c: {"grupo": g, "etiqueta": e, "unica": u} for c, (g, e, u) in voc.CLASES.items()},
        "grupos": voc.GRUPOS, "calidades": voc.CALIDADES, "fuentes": voc.TIPOS_FUENTE, "relaciones": voc.RELACIONES,
        "documentos": {k: v[0] for k, v in svc_prompt.DOCUMENTOS.items()},
    }


@router.get("/instituciones/{inst_id}")
async def ficha(inst_id: int, fecha: str = Query("", max_length=10), _: Usuario = Depends(usuario_o_carga),
                sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Lo que se sabe de un órgano: hoy, o como estaba en `fecha`."""
    await _institucion(sesion, inst_id)
    return await almacen.ficha(sesion, inst_id, _fecha(fecha))


@router.get("/instituciones/{inst_id}/historia")
async def historia(inst_id: int, _: Usuario = Depends(usuario_o_carga), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Lo que cambió en un órgano (cada dato que dejó de estar vigente y el que lo reemplazó), las estructuras
    fechadas de su entidad y las cargas hechas."""
    await _institucion(sesion, inst_id)
    estructuras = list((await sesion.execute(
        select(EstructuraVersion).where(EstructuraVersion.institucion_id == inst_id)
        .order_by(EstructuraVersion.vigente_desde.desc().nulls_last(), EstructuraVersion.id.desc())
    )).scalars())
    cargas = list((await sesion.execute(
        select(ImportacionConocimiento).where(ImportacionConocimiento.institucion_id == inst_id)
        .order_by(ImportacionConocimiento.creada_en.desc()).limit(50)
    )).scalars())
    fuentes = {f.id: f for f in (await sesion.execute(
        select(FuenteInstitucional).where(FuenteInstitucional.institucion_id == inst_id)
    )).scalars()}
    return {
        "cambios": await almacen.historia(sesion, inst_id),
        "estructuras": [{"id": e.id, "etiqueta": e.etiqueta, "nodos": len(e.nodos or []),
                         "vigente_desde": e.vigente_desde.isoformat() if e.vigente_desde else None} for e in estructuras],
        "cargas": [{"id": c.id, "creada_en": c.creada_en.isoformat(), "resumen": c.resumen,
                    "revertida_en": c.revertida_en.isoformat() if c.revertida_en else None,
                    "fuente": (fuentes[c.fuente_id].norma or fuentes[c.fuente_id].titulo) if c.fuente_id in fuentes else ""}
                   for c in cargas],
        "fuentes": [almacen.fuente_a_dict(f) for f in sorted(fuentes.values(), key=lambda f: str(f.vigente_desde or ""), reverse=True)],
    }


@router.get("/instituciones/{inst_id}/cobertura")
async def cobertura(inst_id: int, _: Usuario = Depends(usuario_o_carga), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Cuántos datos hay de cada órgano de la entidad, por grupo: lo que el organigrama marca en cada tarjeta."""
    await _institucion(sesion, inst_id)
    datos = await almacen.cobertura(sesion, inst_id)
    return {"organos": {str(k): v for k, v in datos.items()}, "total": sum(sum(v.values()) for v in datos.values())}


@router.get("/avance")
async def avance(_: Usuario = Depends(usuario_o_carga), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Qué está implementado y qué falta de cada entidad, en ocho aspectos: el anillo de la lista, la ficha y el tablero."""
    return {
        "aspectos": [{"clave": k, "nombre": n, "que": q} for k, (n, q) in av.ASPECTOS.items()],
        "entidades": await almacen.avance(sesion),
    }


class AjusteDeAvance(BaseModel):
    # Vacío: se quita la marca y vuelve a valer lo medido.
    estado: Literal["listo", "no_corresponde", ""]
    nota: str = Field(default="", max_length=300)


@router.put("/instituciones/{inst_id}/avance/{aspecto}")
async def ajustar_avance(inst_id: int, aspecto: str, datos: AjusteDeAvance, usuario: Usuario = Depends(administrador_o_carga),
                         sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Dar un aspecto por listo, decir que no corresponde a esa entidad o quitar la marca."""
    await _institucion(sesion, inst_id)
    if aspecto not in av.ASPECTOS:
        raise HTTPException(422, "Ese aspecto no existe.")
    await almacen.ajustar_avance(sesion, inst_id, aspecto, datos.estado, datos.nota, usuario.id)
    await sesion.commit()
    return {"ok": True}


@router.get("/matriz")
async def matriz(_: Usuario = Depends(usuario_o_carga)) -> dict:
    """Qué documentos de gestión le tocan a cada clase de entidad, con su norma y su artículo."""
    return {"clases": [{"clave": k, "nombre": n} for k, n in mz.CLASES_DE_ENTIDAD.items()], "documentos": list(mz.DOCUMENTOS.values()),
            "excepciones": {s: {k: list(v) for k, v in x.items()} for s, x in mz.EXCEPCIONES.items()}}


@router.get("/vigencias")
async def vigencias(_: Usuario = Depends(usuario_o_carga), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Qué tan al día está cada entidad y qué toca actualizar primero, con cada cuánto se mira cada dato."""
    return await seg.vigencias(sesion)


class AjusteDeSeguimiento(BaseModel):
    elperuano: bool | None = None
    gobpe: bool | None = None
    # Meses por dato; 0 devuelve el propuesto.
    frecuencias: dict[str, int] | None = None


@router.put("/vigencias")
async def ajustar_vigencias(datos: AjusteDeSeguimiento, usuario: Usuario = Depends(administrador_o_carga), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Encender o apagar cada fuente automática y cambiar cada cuánto se mira un dato."""
    cambios = datos.model_dump(exclude_none=True)
    if "frecuencias" in cambios:
        validas = {f["clave"] for f in sg.frecuencias()}
        if not set(cambios["frecuencias"]) <= validas or not all(0 <= m <= 120 for m in cambios["frecuencias"].values()):
            raise HTTPException(422, "Ese dato o esa frecuencia no existe.")
        actuales = (await seg.leer_ajuste(sesion))["frecuencias"]
        cambios["frecuencias"] = {k: m for k, m in {**actuales, **cambios["frecuencias"]}.items() if m}
    await seg.guardar_ajuste(sesion, cambios)
    await anotar_bitacora(sesion, usuario, "directorio", "Cambió el seguimiento de vigencias del Directorio")
    await sesion.commit()
    return {"ok": True}


@router.get("/instituciones/{inst_id}/seguimiento")
async def seguimiento(inst_id: int, _: Usuario = Depends(usuario_o_carga), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Todo lo que se sigue de una entidad: cada dato y documento que le toca, con sus fechas, su fase y por qué le toca."""
    await _institucion(sesion, inst_id)
    return await seg.de_una(sesion, inst_id)


class MarcaDeSeguimiento(BaseModel):
    """Solo cambia lo que viene; `null` quita lo dicho y vuelve a valer lo calculado."""
    corresponde: bool | None = None
    revisado_en: date | None = None
    cada_meses: int | None = Field(default=None, ge=1, le=120)
    vence: date | None = None
    nota: str = Field(default="", max_length=300)


@router.put("/instituciones/{inst_id}/seguimiento/{clave}")
async def marcar_seguimiento(inst_id: int, clave: str, datos: MarcaDeSeguimiento, usuario: Usuario = Depends(administrador_o_carga),
                             sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Decir que un dato se revisó, que le toca o no a la entidad, cada cuánto mirarlo o cuándo vence."""
    await _institucion(sesion, inst_id)
    if clave not in {f["clave"] for f in sg.frecuencias()}:
        raise HTTPException(422, "Ese dato no se sigue.")
    if datos.revisado_en and datos.revisado_en > date.today():
        raise HTTPException(422, "La revisión no puede ser de un día que aún no llega.")
    await seg.ajustar(sesion, inst_id, clave, {k: getattr(datos, k) for k in datos.model_fields_set}, usuario.id)
    await sesion.commit()
    return {"ok": True}


@router.get("/novedades")
async def novedades(_: Usuario = Depends(usuario_o_carga), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Lo que las fuentes oficiales publicaron sobre las entidades y nadie ha revisado aún."""
    return {"novedades": await seg.novedades(sesion)}


class EstadoDeNovedad(BaseModel):
    estado: Literal["nuevo", "atendido", "descartado"]


@router.put("/novedades/{novedad_id}")
async def resolver_novedad(novedad_id: int, datos: EstadoDeNovedad, usuario: Usuario = Depends(administrador_o_carga),
                           sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    n = await sesion.get(NovedadOficial, novedad_id)
    if n is None:
        raise HTTPException(404, "Esa novedad ya no existe.")
    n.estado, n.usuario_id = datos.estado, usuario.id
    await sesion.commit()
    return {"ok": True}


class BusquedaDeNovedades(BaseModel):
    # Con una entidad, solo su página de gob.pe; sin ella, la vuelta del día en corto.
    institucion_id: int | None = None


@router.post("/novedades/buscar")
async def buscar_novedades(datos: BusquedaDeNovedades, _: Usuario = Depends(administrador_o_carga), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Buscar ahora, sin esperar la vuelta del día. No cambia ninguna ficha: deja propuestas."""
    if datos.institucion_id is None:
        return {"resultado": await seg.buscar_novedades(sesion, por_vez=3, pausa=3)}
    inst = await _institucion(sesion, datos.institucion_id)
    try:
        async with seg.cliente_web() as cliente:
            r = await seg.buscar_en_gobpe(sesion, inst, cliente)
    except (httpx.HTTPError, ValueError):
        raise HTTPException(502, "gob.pe no respondió como se esperaba. Pruebe más tarde o copie el prompt.") from None
    if not r["pagina"]:
        raise HTTPException(422, "La entidad no tiene su página de gob.pe en «Página web».")
    await sesion.commit()
    return r


@router.get("/instituciones/{inst_id}/organigrama")
async def organigrama(inst_id: int, _: Usuario = Depends(usuario_o_carga), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """El organigrama de una entidad o de uno de sus órganos, listo para trazar: qué es cada caja, qué la une a las demás, qué
    quedó fuera y contra qué documento se cotejó."""
    await _institucion(sesion, inst_id)
    return await organigramas.organigrama(sesion, inst_id)


@router.get("/instituciones/{inst_id}/organigrama/relaciones")
async def relaciones_del_organigrama(inst_id: int, _: Usuario = Depends(usuario_o_carga), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Qué encarga la norma a cada órgano, cómo se relacionan entre ellos y con qué otras entidades se relaciona esta, con su cita."""
    await _institucion(sesion, inst_id)
    return await organigramas.relaciones(sesion, inst_id)


@router.get("/instituciones/{inst_id}/organigrama/versiones")
async def versiones_del_organigrama(inst_id: int, _: Usuario = Depends(usuario_o_carga), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Las estructuras guardadas de la entidad, con el documento que aprobó cada una y desde cuándo rige."""
    await _institucion(sesion, inst_id)
    return {"versiones": await organigramas.versiones(sesion, inst_id)}


@router.get("/instituciones/{inst_id}/organigrama/versiones/{version_id}")
async def version_del_organigrama(inst_id: int, version_id: int, contra: int | None = Query(None), _: Usuario = Depends(usuario_o_carga),
                                  sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Una estructura guardada, lista para trazar, y qué cambió respecto de otra (`contra`). 0 es la de hoy."""
    await _institucion(sesion, inst_id)
    try:
        return await organigramas.historica(sesion, inst_id, version_id, contra)
    except LookupError as e:
        raise HTTPException(404, str(e)) from None


async def _guardar_mia(sesion: AsyncSession, inst_id: int, usuario: Usuario, v: mias.VistaMia, vista_id: int | None = None) -> dict:
    await _institucion(sesion, inst_id)
    try:
        guardada = await mias.guardar(sesion, inst_id, usuario.id, v, vista_id)
    except LookupError as e:
        raise HTTPException(404, str(e)) from None
    except ValueError as e:
        raise HTTPException(409, str(e)) from None
    await sesion.commit()
    return {"id": guardada, "vistas": await mias.listar(sesion, inst_id, usuario.id)}


@router.get("/instituciones/{inst_id}/organigrama/mias")
async def mis_vistas(inst_id: int, usuario: Usuario = Depends(usuario_o_carga), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Las vistas de este organigrama que ajustó quien pregunta. Las de otra persona no se ven."""
    await _institucion(sesion, inst_id)
    return {"vistas": await mias.listar(sesion, inst_id, usuario.id)}


@router.post("/instituciones/{inst_id}/organigrama/mias")
async def crear_vista(inst_id: int, v: mias.VistaMia, usuario: Usuario = Depends(usuario_o_carga), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    return await _guardar_mia(sesion, inst_id, usuario, v)


@router.put("/instituciones/{inst_id}/organigrama/mias/{vista_id}")
async def cambiar_vista(inst_id: int, vista_id: int, v: mias.VistaMia, usuario: Usuario = Depends(usuario_o_carga),
                        sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    return await _guardar_mia(sesion, inst_id, usuario, v, vista_id)


@router.delete("/instituciones/{inst_id}/organigrama/mias/{vista_id}")
async def eliminar_vista(inst_id: int, vista_id: int, usuario: Usuario = Depends(usuario_o_carga), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    try:
        await mias.eliminar(sesion, inst_id, usuario.id, vista_id)
    except LookupError as e:
        raise HTTPException(404, str(e)) from None
    await sesion.commit()
    return {"vistas": await mias.listar(sesion, inst_id, usuario.id)}


@router.put("/instituciones/{inst_id}/organigrama")
async def declarar_organigrama(inst_id: int, datos: organigramas.Oficial, usuario: Usuario = Depends(administrador_o_carga),
                               sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Guarda cómo dibuja la entidad su organigrama oficial. No cambia ningún órgano: solo cómo se representan."""
    inst = await _institucion(sesion, inst_id)
    try:
        await organigramas.declarar(sesion, inst_id, datos, usuario.id)
    except ValueError as e:
        raise HTTPException(422, str(e)) from None
    await anotar_bitacora(sesion, usuario, "directorio", f"Declaró cómo dibuja su organigrama oficial «{inst.nombre}»")
    await sesion.commit()
    return await organigramas.organigrama(sesion, inst_id)


@router.get("/instituciones/{inst_id}/organigrama/revision")
async def revision_del_organigrama(inst_id: int, _: Usuario = Depends(usuario_o_carga), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Contra qué documento se mira el organigrama de la entidad, en qué estado está, qué se le observa y quién lo cotejó."""
    await _institucion(sesion, inst_id)
    return await organigramas.revisar(sesion, inst_id)


@router.post("/instituciones/{inst_id}/organigrama/revision")
async def revisar_organigrama(inst_id: int, paso: organigramas.Paso, usuario: Usuario = Depends(administrador_o_carga), por_token: bool = Depends(es_de_carga),
                              sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Un paso de la revisión: un cotejo, una observación o una decisión sobre ella. Lo que llega con un token de carga lo hizo un
    programa: nunca deja un organigrama verificado."""
    inst = await _institucion(sesion, inst_id)
    paso.asistido = paso.asistido or por_token
    try:
        await organigramas.anotar(sesion, inst_id, paso, usuario.id)
    except ValueError as e:
        raise HTTPException(409 if paso.tipo in ("conforme", "reabrir") else 422, str(e)) from None
    await anotar_bitacora(sesion, usuario, "directorio", f"{PASOS[paso.tipo]} en el organigrama de «{inst.nombre}»")
    await sesion.commit()
    return await organigramas.revisar(sesion, inst_id)


@router.get("/organigramas")
async def panorama_de_organigramas(_: Usuario = Depends(usuario_o_carga), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """El estado de revisión del organigrama de cada entidad."""
    return {"estados": ESTADOS, "entidades": await organigramas.panorama(sesion)}


@router.get("/buscar")
async def buscar(q: str = Query("", max_length=200), clase: str = Query("", max_length=200),
                 entidad: int | None = Query(None), _: Usuario = Depends(usuario_o_carga),
                 sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Qué órgano tiene una función, una competencia o una base legal que diga `q`. `clase`: una o varias, con comas."""
    clases = [c for c in (voc.clase_de(x) for x in clase.split(",")) if c]
    return await almacen.buscar(sesion, q, clases, entidad)


class EnlacesEntrada(BaseModel):
    simular: bool = True
    # Con `simular` en falso, los datos cuyo enlace se acepta.
    ids: list[int] = Field(default_factory=list, max_length=5000)


@router.post("/enlaces")
async def enlazar_relaciones(datos: EnlacesEntrada, usuario: Usuario = Depends(administrador_o_carga), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Las relaciones que nombran a una entidad sin llevar a su ficha (2026-12-27, conocimiento/enlaces.py). Con `simular`
    (por omisión) solo propone. Al aplicar recalcula la propuesta aquí y enlaza las `ids` elegidas que sigan en ella."""
    fichas = [dict(f._mapping) for f in await sesion.execute(
        select(Institucion.id, Institucion.nombre, Institucion.siglas, Institucion.tipo, Institucion.categoria, Institucion.parent_id).where(Institucion.activo.is_(True)))]
    hechos = {h.id: h for h in (await sesion.execute(select(Hecho).where(
        Hecho.clase == "relacion", Hecho.destino_id.is_(None), Hecho.cerrado_por_id.is_(None), Hecho.vigente_hasta.is_(None)))).scalars()}
    prop = svc_enlaces.proponer([{"id": h.id, "institucion_id": h.institucion_id, "destino": (h.datos or {}).get("destino"),
                                  "tipo": (h.datos or {}).get("tipo"), "sentido": (h.datos or {}).get("sentido"), "texto": h.texto, "cita": h.cita} for h in hechos.values()], fichas)
    if datos.simular:
        return {**prop, "simulado": True}
    elegidas = set(datos.ids)
    if not elegidas:
        raise HTTPException(422, "Elija al menos un enlace.")
    puestos = [e for e in prop["enlaces"] if e["id"] in elegidas]
    for e in puestos:
        hechos[e["id"]].destino_id = e["destino_id"]
    if puestos:
        await anotar_bitacora(sesion, usuario, "directorio", f"Enlazó {len(puestos)} relaciones con su ficha (dato→ficha): "
                              f"{', '.join(f'{e['id']}→{e['destino_id']}' for e in puestos)}"[:4000])
        await sesion.commit()
    return {"enlaces": puestos, "quedan": prop["quedan"], "simulado": False}


@router.get("/estructuras/comparar")
async def comparar(a: int = Query(...), b: int = Query(0), _: Usuario = Depends(usuario_o_carga),
                   sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Qué cambió de la estructura `a` a la `b`. Con `b=0`, contra el organigrama vivo del Directorio."""
    ea = await sesion.get(EstructuraVersion, a)
    if ea is None:
        raise HTTPException(404, "Esa estructura no existe.")
    if b:
        eb = await sesion.get(EstructuraVersion, b)
        if eb is None or eb.institucion_id != ea.institucion_id:
            raise HTTPException(404, "La otra estructura no existe o es de otra entidad.")
        despues, etiqueta = eb.nodos, eb.etiqueta
    else:
        despues = est.foto_del_arbol(ea.institucion_id, await almacen.arbol_de(sesion, ea.institucion_id))
        etiqueta = "El organigrama del Directorio"
    return {"antes": ea.etiqueta, "despues": etiqueta, **est.comparar(ea.nodos, despues)}


@router.get("/prompt")
async def prompt(institucion_id: int = Query(...), documento: str = Query("rof", max_length=20),
                 _: Usuario = Depends(usuario_o_carga), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """El prompt para que un asistente lea un documento oficial de esta institución y devuelva el YAML que se carga
    aquí. Lleva los órganos que el Directorio ya tiene, con su id."""
    inst = await _institucion(sesion, institucion_id)
    if documento not in svc_prompt.DOCUMENTOS:
        raise HTTPException(422, "No hay un prompt para ese tipo de documento.")
    dentro = planes.descendientes(inst.id, await almacen.arbol_de(sesion, inst.id))
    organos = svc_prompt.lista_de_organos(inst.id, dentro)
    texto = svc_prompt.armar(documento, {"id": inst.id, "nombre": inst.nombre, "siglas": inst.siglas}, organos)
    return {"prompt": texto, "documento": documento, "organos": len(dentro) - 1}


class Carga(BaseModel):
    texto: str = Field(min_length=1, max_length=lectura.MAX_TEXTO)


@router.post("/organigrama-propuesto")
async def organigrama_propuesto(datos: Carga, _: Usuario = Depends(administrador_o_carga),
                                sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Cuando la estructura que trae el YAML no es la del Directorio: el sobre para la carga de organigramas
    (`POST /instituciones/{id}/organigrama`), con `antes` en lo que cambió de nombre o de lugar. No escribe: quien
    administra lo revisa, lo simula allí y lo carga; después se analiza de nuevo el YAML y ya ubica los órganos."""
    return await _proponer(sesion, _leer(datos.texto))


async def _proponer(sesion: AsyncSession, lec: lectura.Lectura) -> dict:
    if not lec.estructura:
        raise HTTPException(422, "El YAML no trae «estructura».")
    inst = await almacen.entidad_de(sesion, lec)
    if inst is None:
        raise HTTPException(422, "No se encontró la institución del YAML en el Directorio.")
    arbol = await almacen.arbol_de(sesion, inst.id)
    f = lec.fuente
    nodos, fuera = est.sobre_organigrama(inst.id, arbol, lec.estructura)
    return {
        "institucion_id": inst.id, "fuera": fuera,
        "sobre": {"fuente": f["titulo"][:200], "url_fuente": f["url"], "norma": f["norma"],
                  "fecha_consulta": f["fecha_consulta"].isoformat() if f["fecha_consulta"] else "",
                  "reemplazar": True, "simular": True, "nodos": nodos},
    }


@router.post("/ensayar-organigrama")
async def ensayar_organigrama(datos: Carga, usuario: Usuario = Depends(administrador_o_carga),
                              sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Cómo quedaría el organigrama si se cargara este YAML y qué le observa la revisión que hoy no le observa. No deja nada escrito."""
    lec = _leer(datos.texto)
    propuesto = await _proponer(sesion, lec)
    inst = await _institucion(sesion, propuesto["institucion_id"])
    try:
        return {**propuesto, **await organigramas.ensayar(sesion, inst, lec, datos.texto, propuesto["sobre"], usuario.id)}
    except ValueError as e:
        raise HTTPException(422, str(e)) from None


class CargaAplicar(Carga):
    # Las operaciones que la persona desmarcó en la revisión (su `ref`); todo lo demás se aplica.
    rechazados: list[str] = Field(default_factory=list, max_length=lectura.MAX_HECHOS)
    estructura: bool = True


def _leer(texto: str) -> lectura.Lectura:
    try:
        return lectura.leer(texto)
    except ValueError as e:
        raise HTTPException(422, str(e)) from None


@router.post("/analizar")
async def analizar(datos: Carga, _: Usuario = Depends(administrador_o_carga), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Qué haría la carga, sin escribir nada: órganos ubicados y no ubicados, altas, cambios (con el texto anterior),
    bajas, lo que ya estaba, y cómo cambia la estructura."""
    try:
        return await almacen.analizar(sesion, _leer(datos.texto))
    except ValueError as e:
        raise HTTPException(422, str(e)) from None


@router.post("/aplicar")
async def aplicar(datos: CargaAplicar, usuario: Usuario = Depends(administrador_o_carga),
                  sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Aplica la carga menos lo rechazado. Lo que reemplaza no se borra: queda como versión anterior."""
    lec = _leer(datos.texto)
    try:
        res = await almacen.aplicar(sesion, lec, datos.texto, usuario.id, set(datos.rechazados), datos.estructura)
        res["dibujo"] = datos.estructura and await organigramas.declarar_de(sesion, res["entidad"]["id"], lec, usuario.id, res["importacion_id"])
    except ValueError as e:
        raise HTTPException(422, str(e)) from None
    await anotar_bitacora(
        sesion, usuario, "directorio",
        f"Cargó conocimiento institucional de «{res['entidad']['nombre']}» desde «{lec.fuente['norma'] or lec.fuente['titulo']}»: "
        f"+{res['alta']}, {res['cambio']} cambios, {res['baja']} bajas (carga #{res['importacion_id']})",
    )
    await sesion.commit()
    return res


@router.post("/importaciones/{carga_id}/revertir")
async def revertir(carga_id: int, usuario: Usuario = Depends(administrador_o_carga),
                   sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Deshace una carga: borra lo que creó y devuelve la vigencia a lo que había cerrado."""
    try:
        res = await almacen.revertir(sesion, carga_id, usuario.id)
        await organigramas.deshacer_declaracion(sesion, carga_id, usuario.id)
    except LookupError as e:
        raise HTTPException(404, str(e)) from None
    except ValueError as e:
        raise HTTPException(409, str(e)) from None
    await anotar_bitacora(sesion, usuario, "directorio",
                          f"Revirtió la carga #{carga_id} de conocimiento institucional ({res['borrados']} datos)")
    await sesion.commit()
    return res
