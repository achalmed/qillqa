"""backend/app/servicios/organigramas/carga.py — poner en el Directorio la estructura que trae un documento (2026-08-24; aquí desde el
2026-12-25, para que la carga y su ensayo usen el mismo código). Escribe en la sesión y no confirma: quien llama decide."""
from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.modelos import Credencial, Enlace, Institucion, Persona
from app.modelos_conocimiento import EstructuraVersion
from app.servicios import organigrama_traslado as svc_traslado
from app.servicios.conocimiento import almacen as svc_conocimiento
from app.servicios.conocimiento import estructura as svc_estructura


class NodoOrganigrama(BaseModel):
    """Un órgano/unidad del organigrama oficial, con sus dependencias."""
    nombre: str
    siglas: str = ""
    tipo: str = ""                      # vacío: el que ya tiene; si se crea, «organo»
    # alta_direccion | organo_linea | organo_apoyo | organo_asesoramiento |
    # organo_control | organo_resolutivo | organo_especializado | organo_desconcentrado |
    # unidad_organica | programa | proyecto | adscrito | comision
    categoria: str = ""
    hijos: list["NodoOrganigrama"] = Field(default_factory=list)
    # Cuando la estructura cambia (2026-12-22, `servicios/organigrama_traslado.py`): `antes`, el nombre que tenía este
    # órgano (se renombra y se mueve ESE, con su id y sus personas); `absorbe`, los que desaparecen dentro de él.
    antes: list[str] = Field(default_factory=list)
    absorbe: list[str] = Field(default_factory=list)
    id: int | None = None               # el órgano del Directorio que es: manda sobre el nombre
    conserva: bool = False              # el documento no lo desarrolla: sus dependencias no se desactivan


NodoOrganigrama.model_rebuild()


class OrganigramaEntrada(BaseModel):
    """Carga del organigrama OFICIAL de una institución como árbol JSON, con
    su procedencia (fuente/URL/fecha/norma). Idempotente: upsert por nombre
    bajo cada padre; `reemplazar=True` desactiva los sub-órganos previos
    (origen 'organigrama') que ya no figuren — actualización de estructura."""
    fuente: str = ""
    url_fuente: str = ""
    fecha_consulta: str = ""
    norma: str = ""
    reemplazar: bool = False
    simular: bool = False               # devuelve el plan (qué se crea, se traslada, se absorbe o se desactiva) y no escribe
    nodos: list[NodoOrganigrama] = Field(default_factory=list)


async def cargar(sesion: AsyncSession, raiz: Institucion, datos: OrganigramaEntrada) -> dict:
    """Pone la estructura de `datos` bajo `raiz` y dice qué hizo. No hace commit."""
    res: dict = {"creados": 0, "actualizados": 0, "desactivados": 0, "trasladados": 0, "absorbidos": 0}

    # Todo lo que cuelga de la raíz, activo o no: el plan (puro) decide con el árbol entero a la vista.
    arbol: dict[int, Institucion] = {}
    frente = [raiz.id]
    while frente:
        hijos = list((await sesion.execute(select(Institucion).where(Institucion.parent_id.in_(frente)))).scalars().all())
        frente = [h.id for h in hijos if h.id not in arbol]
        arbol.update({h.id: h for h in hijos})
    plan = svc_traslado.planear(
        raiz.id,
        [{"id": i.id, "parent_id": i.parent_id, "nombre": i.nombre, "activo": i.activo, "origen": i.origen, "categoria": i.categoria}
         for i in arbol.values()],
        datos.nodos, datos.reemplazar,
    )
    personas = dict((await sesion.execute(
        select(Persona.institucion_id, func.count()).where(
            Persona.institucion_id.in_(list(arbol) or [0]), Persona.activo.is_(True)).group_by(Persona.institucion_id)
    )).all())
    nombres = {raiz.id: raiz.nombre, **{i.id: i.nombre for i in arbol.values()}}
    res["dudas"] = plan["dudas"]
    res["plan"] = svc_traslado.resumen(plan["ops"], personas, nombres)
    # La estructura que había, antes de tocarla (2026-12-24, conocimiento institucional): si la carga la cambia, su
    # foto queda fechada para poder comparar después cómo era. La primera carga de una entidad no tiene nada que guardar.
    foto_previa = svc_estructura.foto_del_arbol(raiz.id, [
        {"id": i.id, "parent_id": i.parent_id, "nombre": i.nombre, "activo": i.activo, "orden": i.orden, "categoria": i.categoria,
         "origen": i.origen}
        for i in arbol.values()])
    etiqueta_previa = (raiz.norma or raiz.fuente or "Organigrama anterior")[:200]
    cambia = any(o["op"] != "poner" or "nuevo" in o or "de_nombre" in o for o in plan["ops"])

    creados: dict[int, int] = {}        # el número provisional del plan → el id que le dio la base
    hoy = datetime.now().strftime("%Y-%m-%d")
    for op in plan["ops"]:
        if op["op"] == "desactivar":
            arbol[op["id"]].activo = False
            res["desactivados"] += 1
            continue
        if op["op"] == "absorber":
            viejo, destino = arbol[op["id"]], creados.get(op["en"], op["en"])
            await sesion.execute(update(Persona).where(Persona.institucion_id == viejo.id).values(institucion_id=destino))
            await sesion.execute(update(Credencial).where(Credencial.institucion_id == viejo.id).values(institucion_id=destino))
            await sesion.execute(update(Enlace).where(Enlace.institucion_id == viejo.id).values(institucion_id=destino))
            await sesion.execute(update(Institucion).where(Institucion.parent_id == viejo.id).values(parent_id=destino))
            await svc_conocimiento.pasar_a(sesion, [viejo.id], destino)   # lo que se sabía de él pasa al que queda
            viejo.activo = False
            viejo.notas = (viejo.notas + "\n" if viejo.notas else "") + f"Absorbido por «{op['en_nombre']}» ({hoy})."
            res["absorbidos"] += 1
            continue
        padre = creados.get(op["parent"], op["parent"])
        if "nuevo" in op:
            existente = Institucion(
                nombre=op["nombre"],
                parent_id=padre,
                origen="organigrama",
                nivel_gobierno=raiz.nivel_gobierno,
                region=raiz.region,
                departamento=raiz.departamento, provincia=raiz.provincia, distrito=raiz.distrito, ubigeo=raiz.ubigeo,
            )
            sesion.add(existente)
            res["creados"] += 1
        else:
            existente = arbol[op["id"]]
            if "de_nombre" in op:
                existente.nombre, existente.parent_id = op["nombre"], padre
                res["trasladados"] += 1
            else:
                res["actualizados"] += 1
        existente.siglas = op["siglas"] or existente.siglas
        existente.tipo = op["tipo"] or (existente.tipo if "id" in op else "organo")
        existente.categoria = op["categoria"] or existente.categoria
        existente.orden = op["orden"]
        existente.activo = True
        existente.fuente = datos.fuente or existente.fuente
        existente.url_fuente = datos.url_fuente or existente.url_fuente
        existente.fecha_consulta = datos.fecha_consulta or existente.fecha_consulta
        existente.norma = datos.norma or existente.norma
        await sesion.flush()
        if "nuevo" in op:
            creados[op["nuevo"]] = existente.id
            arbol[existente.id] = existente
    if foto_previa and cambia:
        sesion.add(EstructuraVersion(institucion_id=raiz.id, etiqueta=etiqueta_previa, nodos=foto_previa))
    # La procedencia también queda registrada en la raíz.
    raiz.fuente = datos.fuente or raiz.fuente
    raiz.url_fuente = datos.url_fuente or raiz.url_fuente
    raiz.fecha_consulta = datos.fecha_consulta or raiz.fecha_consulta
    raiz.norma = datos.norma or raiz.norma
    return res
