"""servicios/conocimiento/avance.py — qué está implementado de cada entidad y qué falta (2026-12-25, Edison: «que
visualmente pueda darme cuenta qué falta implementar en cada entidad y qué ya está implementado»).

Ocho aspectos y una sola regla para todos los que se cuentan por órgano: listo desde el 80 %, a medias con algo, falta
sin nada. Aquí no se lee la base: `medir` recibe lo contado y responde, así que el anillo de la lista, la ficha y el
tablero dicen siempre lo mismo. Lo que una persona marca a mano (`conocimiento_avance`) manda sobre lo medido, pero no lo
esconde: `medido` viaja siempre.
"""
from __future__ import annotations

import re
from collections.abc import Iterable, Mapping

from app.servicios.conocimiento import matriz as mz

LISTO, A_MEDIAS, FALTA, NO_CORRESPONDE = "listo", "a_medias", "falta", "no_corresponde"
A_MANO = (LISTO, NO_CORRESPONDE)
SUFICIENTE = 0.8

# clave: (nombre, qué se mira)
ASPECTOS: dict[str, tuple[str, str]] = {
    "organigrama": ("Organigrama", "Sus órganos y la norma que los aprueba"),
    "funciones": ("Funciones", "Qué hace cada órgano, según su reglamento"),
    "normas": ("Base legal", "Su reglamento o ley de organización y las normas que la sustentan"),
    "funcionarios": ("Funcionarios", "Las personas a cargo de sus órganos"),
    "tramites": ("Trámites", "Los procedimientos y servicios de su TUPA"),
    "planes": ("Planes", "Los planes que le tocan: PEI, POI y, según la entidad, el sectorial o el de desarrollo"),
    # 2026-12-25: los demás prioritarios de la matriz (servicios/conocimiento/matriz.py), solo los que le tocan seguro.
    "gestion": ("Gestión", "Los demás documentos de gestión que le tocan: presupuesto, mapa de procesos, memoria"),
    "contacto": ("Contacto", "Mesa de partes, correo, dirección y RUC"),
}
ORGANIZACION = ("rof", "mop", "mof", "ley", "reglamento", "cpe")
QUE_HACE = ("funcion", "competencia", "atribucion")
SIN_AVANCE = ("organizacion", "otro")   # un sindicato o una asociación no tiene ROF ni TUPA

# Los mismos cuatro datos y las mismas comprobaciones de `requisitosInstitucion` (frontend/src/directorio.ts).
_CONTACTO = (
    ("url_mesa_partes", "mesa de partes virtual", re.compile(r"^https?://\S+\.\S+", re.I)),
    ("email", "correo", re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")),
    ("direccion", "dirección", re.compile(r"\S")),
    ("ruc", "RUC", re.compile(r"^\s*\d{11}\s*$")),
)


def es_entidad(n: Mapping) -> bool:
    """Las que tienen avance propio: las que no dependen de nadie y los adscritos, que tienen su ROF y su TUPA."""
    if (n.get("tipo") or "") in SIN_AVANCE:
        return False
    return n.get("parent_id") is None or n.get("categoria") == "adscrito"


def grupo_de(n: Mapping) -> str:
    tipo = n.get("tipo") or ""
    if tipo in ("poder", "autonomo", "ministerio", "region", "municipalidad", "empresa", "universidad"):
        return tipo
    return "organismo"


def falta_contacto(e: Mapping) -> list[str]:
    return [nombre for campo, nombre, forma in _CONTACTO if not forma.search(e.get(campo) or "")]


def _cuantos(n: int, uno: str, varios: str) -> str:
    return f"{n} {uno if n == 1 else varios}"


def _por_parte(n: int, de: int) -> str:
    return FALTA if not n else LISTO if n >= SUFICIENTE * de else A_MEDIAS


def _lista(xs: list[str]) -> str:
    return xs[0] if len(xs) == 1 else ", ".join(xs[:-1]) + " y " + xs[-1]


def medir(entidad: Mapping, organos: Iterable[Mapping], hechos: Mapping[int, Mapping[str, int]], fuentes: Mapping[str, int],
          personas: Mapping[int, int], cotejado: bool = False,
          toca: Mapping[str, tuple[str, str]] | None = None) -> dict[str, dict]:
    """`{aspecto: {estado, detalle}}` de una entidad. `organos`, los de su propio organigrama sin ella; `hechos`, cuántos
    datos vigentes de cada clase tiene cada órgano; `fuentes`, cuántos documentos de cada tipo; `personas`, por órgano;
    `toca`, qué documentos le tocan (`matriz.le_toca`)."""
    toca = toca if toca is not None else mz.le_toca(entidad)
    organos = list(organos)
    total = len(organos)
    ids = [o["id"] for o in organos]
    suma = lambda *clases: sum(hechos.get(i, {}).get(c, 0) for i in (*ids, entidad["id"]) for c in clases)  # noqa: E731

    con_norma = sum(1 for o in organos if (o.get("norma") or "").strip())
    organigrama = FALTA if not total else LISTO if con_norma >= SUFICIENTE * total else A_MEDIAS
    d_organigrama = "Sin organigrama" if not total else _cuantos(total, "órgano", "órganos") + (
        ", cotejado con el oficial" if cotejado else "" if organigrama == LISTO else f"; {total - con_norma} sin la norma que los aprueba")

    con_funcion = sum(1 for i in ids if any(hechos.get(i, {}).get(c) for c in QUE_HACE))
    propias = sum(hechos.get(entidad["id"], {}).get(c, 0) for c in QUE_HACE)
    if total:
        funciones = _por_parte(con_funcion, total)
        if funciones == FALTA and propias:
            funciones = A_MEDIAS
        d_funciones = f"{con_funcion} de {total} órganos con sus funciones" if con_funcion else (
            "Solo las generales de la entidad" if propias else "Sin funciones cargadas")
    else:
        funciones, d_funciones = (A_MEDIAS, "Solo las generales de la entidad") if propias else (FALTA, "Sin funciones cargadas")

    n_normas, de_organizacion = suma("norma"), [t for t in ORGANIZACION if fuentes.get(t)]
    normas = LISTO if n_normas and de_organizacion else A_MEDIAS if n_normas or de_organizacion else FALTA
    d_normas = {
        LISTO: _cuantos(n_normas, "norma", "normas") + " y su documento de organización",
        FALTA: "Sin normas cargadas",
        A_MEDIAS: "Está su documento de organización; faltan sus normas" if de_organizacion
        else _cuantos(n_normas, "norma", "normas") + "; falta su reglamento o ley de organización",
    }[normas]

    n_personas = sum(personas.get(i, 0) for i in (*ids, entidad["id"]))
    # Sin organigrama no se sabe cuántos cargos faltan: quince personas de un ministerio sin sus órganos no es «listo».
    funcionarios = _por_parte(n_personas, total) if total else A_MEDIAS if n_personas else FALTA
    d_funcionarios = "Nadie registrado" if not n_personas else _cuantos(n_personas, "persona", "personas") + (
        f" para {_cuantos(total, 'órgano', 'órganos')}" if total else "; sin organigrama no se sabe cuántas faltan")

    n_tramites, tupa = suma("procedimiento", "servicio"), bool(fuentes.get("tupa"))
    tramites = LISTO if n_tramites and tupa else A_MEDIAS if n_tramites or tupa else FALTA
    if tramites == FALTA and toca["tupa"][0] != mz.SI:
        tramites = NO_CORRESPONDE
    d_tramites = "No está obligada a tener TUPA; si lo tiene, cárguelo" if tramites == NO_CORRESPONDE else "Sin trámites cargados" if tramites == FALTA else (
        _cuantos(n_tramites, "trámite", "trámites") + ("" if tupa else "; falta su TUPA") if n_tramites else "Está su TUPA, sin trámites")

    def documentos(pedidos: list[str]) -> tuple[str, str]:
        hay, no_hay = [mz.corto(p) for p in pedidos if fuentes.get(p)], [mz.corto(p) for p in pedidos if not fuentes.get(p)]
        return LISTO if not no_hay else A_MEDIAS if hay else FALTA, (
            f"Falta {_lista(no_hay)}" + (f"; está {_lista(hay)}" if hay else "") if no_hay else _lista(hay))

    suyos = mz.pedidos(toca, mz.PLANES)
    if suyos:
        planes, d_planes = documentos(suyos)
    else:
        # Una empresa o una universidad privada planifica con el suyo: basta uno, el que tenga.
        hay = [mz.corto(p) for p in mz.PLANES_DE_EMPRESA if fuentes.get(p)]
        alguno = hay or any(toca.get(p, (mz.NO,))[0] == mz.PUEDE for p in mz.PLANES_DE_EMPRESA)
        planes, d_planes = (LISTO, _lista(hay)) if hay else (FALTA, "Falta su plan institucional") if alguno else (NO_CORRESPONDE, "No le toca ninguno")

    de_gestion = mz.de_gestion(toca)
    gestion, d_gestion = documentos(de_gestion) if de_gestion else (NO_CORRESPONDE, "No le toca ninguno de los prioritarios")

    faltan = falta_contacto(entidad)
    contacto = LISTO if not faltan else FALTA if len(faltan) == len(_CONTACTO) else A_MEDIAS
    d_contacto = f"Falta {_lista(faltan)}" if faltan else "Completo"

    return {
        "organigrama": {"estado": organigrama, "detalle": d_organigrama},
        "funciones": {"estado": funciones, "detalle": d_funciones},
        "normas": {"estado": normas, "detalle": d_normas},
        "funcionarios": {"estado": funcionarios, "detalle": d_funcionarios},
        "tramites": {"estado": tramites, "detalle": d_tramites},
        "planes": {"estado": planes, "detalle": d_planes},
        "gestion": {"estado": gestion, "detalle": d_gestion},
        "contacto": {"estado": contacto, "detalle": d_contacto},
    }


def con_ajustes(medidos: dict[str, dict], ajustes: Mapping[str, tuple[str, str]]) -> dict[str, dict]:
    """Lo medido con lo que una persona marcó encima: `{aspecto: (estado, nota)}`."""
    return {
        k: {**m, "estado": ajustes[k][0], "medido": m["estado"], "nota": ajustes[k][1], "a_mano": True} if k in ajustes
        else {**m, "medido": m["estado"], "nota": "", "a_mano": False}
        for k, m in medidos.items()
    }
