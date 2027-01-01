"""servicios/conocimiento/propuestas_organos.py: las oficinas que un documento recibido nombra y el organigrama no tiene igual, POR
REVISAR (2026-12-31, Edison: «aquí no cambiamos nada de nombres de oficinas de organigramas, pero sí una propuesta para su revisión,
su agregación, actualización»).

Es una novedad más del Directorio (`NovedadOficial`, origen «documento»). Se guarda solo lo que el documento dijo (oficina, de quién
depende y qué documento); si falta, se parece a otra o está en otro lugar se calcula al leerla contra el organigrama de ese momento,
así que la que ya se resolvió por otro camino (la carga de un ROF) deja de salir sola. Descartada, no se vuelve a proponer.
"""
from __future__ import annotations

import hashlib
import json
from collections.abc import Iterable, Mapping
from datetime import date

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modelos import Institucion
from app.modelos_conocimiento import NovedadOficial
from app.servicios import cargo_unico, lista_aplicar
from app.servicios.conocimiento import avance as av

ORIGEN, ASUNTO = "documento", "organigrama"


def huella(o: Mapping) -> str:
    """Lo mismo propuesto por dos documentos es una sola propuesta. Pura."""
    partes = ["lugar", str(o["organo_id"]), str(o["superior_id"])] if o["que"] == "lugar" else ["falta", *sorted(cargo_unico._palabras(o["nombre"]))]
    return hashlib.sha256("\n".join([ORIGEN, *partes]).encode()).hexdigest()


async def _entidad_de(sesion: AsyncSession, inst: Institucion) -> int:
    """La entidad con organigrama propio de la que es parte: ahí se ven sus novedades."""
    n, vistos = inst, {inst.id}
    while not av.es_entidad({"tipo": n.tipo, "parent_id": n.parent_id, "categoria": n.categoria}) and n.parent_id and n.parent_id not in vistos:
        vistos.add(n.parent_id)
        arriba = await sesion.get(Institucion, n.parent_id)
        if arriba is None:
            break
        n = arriba
    return n.id


async def con_estado(sesion: AsyncSession, inst: Institucion, organos: list[dict]) -> list[dict]:
    """Los mismos, con `estado`: vacío (sin proponer), nuevo (ya está por revisar), atendido o descartado."""
    por_ver = {huella(o): o for o in organos if o["que"]}
    estados = {}
    if por_ver:
        estados = dict((await sesion.execute(select(NovedadOficial.huella, NovedadOficial.estado).where(
            NovedadOficial.institucion_id == await _entidad_de(sesion, inst), NovedadOficial.huella.in_(por_ver)))).tuples().all())
    return [{**o, "estado": estados.get(huella(o), "") if o["que"] else ""} for o in organos]


async def proponer(sesion: AsyncSession, inst: Institucion, dentro: Mapping[int, Mapping], organos: Iterable[Mapping], fuente: str) -> list[str]:
    """Deja por revisar las oficinas marcadas ({nombre, superior}) que de verdad no cuadran con el organigrama. → sus nombres."""
    nombrados = lista_aplicar.organos_nombrados([{"area": o.get("nombre"), "area_superior": o.get("superior")} for o in organos], dentro, inst.id)
    pedidos = {cargo_unico._palabras(str(o.get("nombre") or "")) for o in organos}
    entidad_id, salida = await _entidad_de(sesion, inst), []
    for o in await con_estado(sesion, inst, nombrados):
        if not o["que"] or o["estado"] or cargo_unico._palabras(o["nombre"]) not in pedidos:
            continue
        sesion.add(NovedadOficial(
            institucion_id=entidad_id, asunto=ASUNTO, origen=ORIGEN, huella=huella(o), titulo=o["nombre"], fecha=date.today(),
            pegado=json.dumps({"nombre": o["nombre"], "superior": o["superior"], "fuente": fuente[:200], "raiz": inst.id}, ensure_ascii=False)))
        salida.append(o["nombre"])
    await sesion.flush()
    return salida


async def al_dia(sesion: AsyncSession, novedades: list[dict]) -> list[dict]:
    """Las novedades con cada propuesta de un documento puesta al día (`organo`); las que el organigrama ya resolvió no salen."""
    arboles: dict[int, dict[int, dict]] = {}
    salida = []
    for n in novedades:
        if n["origen"] != ORIGEN:
            salida.append(n)
            continue
        try:
            d = json.loads(n["pegado"])
            raiz = int(d["raiz"])
            if raiz not in arboles:
                arboles[raiz] = (await lista_aplicar.dentro_de(sesion, raiz))[1]
        except (ValueError, KeyError, TypeError, LookupError):
            continue
        clave = cargo_unico._palabras(d["nombre"])
        o = next((x for x in lista_aplicar.organos_nombrados([{"area": d["nombre"], "area_superior": d.get("superior")}], arboles[raiz], raiz)
                  if cargo_unico._palabras(x["nombre"]) == clave), None)
        if o and o["que"]:
            # Sin un superior que el organigrama tenga, se propone dentro de la entidad del documento.
            salida.append({**n, "pegado": "", "organo": {**o, "superior_id": o["superior_id"] or raiz, "fuente": d.get("fuente") or ""}})
    return salida
