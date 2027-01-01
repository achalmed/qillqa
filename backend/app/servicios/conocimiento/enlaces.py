"""El otro extremo de una relación, llevado a su ficha (2026-12-27).

Al cargar un documento, una relación se enlaza si nombra un órgano de la misma entidad. Lo demás queda como texto:
«Contraloría General de la República» no lleva a la Contraloría. Aquí se propone el enlace que falta y se aplica solo lo
que una persona marca. Reglas, de la más segura a la menos:

1. `organo`: un órgano de la misma entidad con ese nombre exacto. Va primero porque «Dirección Ejecutiva» hay en
   muchas entidades y solo la de casa puede ser.
2. `entidad`: una entidad o un programa con ese nombre exacto, sin contar la sigla entre paréntesis del final.
3. `sigla`: coincide la sigla y no el nombre. Puede ser otra cosa (el SINEACE y su Consejo Superior): llega sin marcar.

Si dos fichas se llaman igual no se propone ninguna. Un nombre de grupo («Gobiernos regionales») no es una ficha.
"""
from __future__ import annotations

import re
from collections import defaultdict
from collections.abc import Iterable, Mapping

from app.servicios.conocimiento import vocabulario as voc

REGLAS = ("entidad", "organo", "sigla")
_CON_SIGLA = re.compile(r"^(.+?)\s*\(([^()]{2,20})\)\s*$")


def _es_cabeza(n: Mapping) -> bool:
    return n.get("parent_id") is None or n.get("categoria") in ("adscrito", "programa")


def _cabezas(fichas: Mapping[int, Mapping]) -> dict[int, int]:
    """La entidad (o el programa) a la que pertenece cada ficha."""
    r: dict[int, int] = {}
    for i in fichas:
        actual, vistos = i, set()
        while not _es_cabeza(fichas[actual]) and fichas[actual]["parent_id"] in fichas and actual not in vistos:
            vistos.add(actual)
            actual = fichas[actual]["parent_id"]
        r[i] = actual
    return r


def proponer(relaciones: Iterable[Mapping], fichas: Iterable[Mapping]) -> dict:
    """`relaciones`: las vigentes sin enlace (`id`, `institucion_id`, `destino`, `tipo`, `sentido`, `texto`, `cita`). `fichas`: las
    activas. Devuelve `enlaces`, cada uno con su destino y la regla que lo encontró, y cuántas quedan como texto."""
    por_id = {n["id"]: n for n in fichas}
    cabeza = _cabezas(por_id)
    entidades, siglas, organos = defaultdict(list), defaultdict(list), defaultdict(list)
    for i, n in por_id.items():
        nombre = voc.normal(n["nombre"])
        organos[cabeza[i], nombre].append(i)
        if cabeza[i] == i:
            entidades[nombre].append(i)
            if n.get("siglas"):
                siglas[voc.normal(n["siglas"])].append(i)

    enlaces, quedan = [], 0
    for r in relaciones:
        dicho = (r.get("destino") or "").strip()
        origen = por_id.get(r["institucion_id"])
        if not dicho or origen is None:
            continue
        con = _CON_SIGLA.match(dicho)
        nombres = [voc.normal(x) for x in ((con[1], dicho) if con else (dicho,))]
        casa = cabeza[origen["id"]]
        hallados: list[int] = []
        regla = ""
        for regla, donde in (("organo", [organos.get((casa, k)) for k in nombres]),
                             ("entidad", [entidades.get(k) for k in nombres]),
                             ("sigla", [siglas.get(voc.normal(con[2] if con else dicho))])):
            hallados = next((x for x in donde if x), [])
            if hallados:
                break
        if len(hallados) != 1 or hallados[0] == origen["id"]:
            quedan += 1
            continue
        d = por_id[hallados[0]]
        # La entidad misma, nombrada por uno de sus órganos, se lee como entidad.
        if regla == "organo" and d["id"] == casa:
            regla = "entidad"
        enlaces.append({
            "id": r["id"], "regla": regla, "dicho": dicho,
            "tipo": voc.leer_relacion(r, origen, d), "texto": r.get("texto") or "", "cita": r.get("cita") or "",
            "origen": origen["nombre"], "origen_id": origen["id"],
            "origen_entidad": "" if casa == origen["id"] else por_id[casa].get("siglas") or por_id[casa]["nombre"],
            "destino_id": d["id"], "destino": d["nombre"], "destino_siglas": d.get("siglas") or "",
            "destino_entidad": "" if cabeza[d["id"]] == d["id"] else por_id[cabeza[d["id"]]]["nombre"],
        })
    enlaces.sort(key=lambda e: (REGLAS.index(e["regla"]), voc.normal(e["destino"]), e["destino_id"], voc.normal(e["origen"]), e["id"]))
    return {"enlaces": enlaces, "quedan": quedan}
