"""servicios/conocimiento/seguimiento.py: todo lo que se sigue de una entidad (sus funcionarios, su contacto y los documentos
de gestión que le tocan), cada cosa con su fase y con cuándo toca mirarla (2026-12-25).

Une las tres piezas puras: `matriz` (qué le toca), `vigencia` (qué tan al día está) y lo que una persona ajustó a mano. No lee la
base: `de_entidad` recibe lo contado, y así la lista, la ficha y el tablero dicen lo mismo.
"""
from __future__ import annotations

from collections.abc import Iterable, Mapping
from datetime import date

from app.servicios.conocimiento import matriz as mz, vigencia as vg

# Lo que no es un documento: (nombre, cada cuántos meses, por qué).
DATOS = {
    "funcionarios": ("Funcionarios", 3, "Los cargos de confianza cambian en cualquier momento; la Ley de Transparencia pide publicar el personal cada trimestre"),
    "contacto": ("Contacto", 6, "Los teléfonos, correos y mesas de partes cambian poco, pero sin aviso"),
}
_DICHO = ("corresponde", "revisado_en", "cada_meses", "vence")


def frecuencias(ajuste: Mapping | None = None) -> list[dict]:
    """Cada cuánto se mira cada dato: lo propuesto, su razón y lo que se cambió a mano."""
    ajuste = ajuste or {}
    filas = [(k, n, m, r) for k, (n, m, r) in DATOS.items()] + [
        (k, d["nombre"], d["cada_meses"], d["razon"]) for k, d in mz.DOCUMENTOS.items()]
    return [{"clave": k, "nombre": n, "propuesto": m, "meses": ajuste.get(k) or m, "razon": r} for k, n, m, r in filas]


def de_entidad(entidad: Mapping, documentos: Mapping[str, list[Mapping]], personas: Iterable[date | None], contacto_completo: bool,
               a_mano: Mapping[str, Mapping], meses: Mapping[str, int], novedades: Mapping[str, int], hoy: date) -> list[dict]:
    """Los ítems de una entidad. Entra lo que le toca seguro y lo que ya está cargado; lo que «puede» tocarle y no está viaja
    con `toca: puede`, sin fase, para que se pueda decir si le toca. `cuenta` = entra en «qué actualizar primero»."""
    m = lambda k: (a_mano.get(k) or {}).get("cada_meses") or meses[k]  # noqa: E731
    items = [
        {"clave": "funcionarios", "nombre": "Funcionarios", "toca_seguro": mz.SI, "cuenta": True, "cada_meses": m("funcionarios"),
         **vg.de_personas(personas, hoy, m("funcionarios"), a_mano.get("funcionarios"))},
        {"clave": "contacto", "nombre": "Contacto", "toca_seguro": mz.SI, "cuenta": True, "cada_meses": m("contacto"),
         **vg.de_contacto(entidad, contacto_completo, hoy, m("contacto"), a_mano.get("contacto"))},
    ]
    toca = mz.le_toca(entidad, {k: v.get("corresponde") for k, v in a_mano.items()})
    for k, d in mz.DOCUMENTOS.items():
        estado, nota = toca[k]
        cargados = documentos.get(k) or []
        if estado == mz.NO:
            if (a_mano.get(k) or {}).get("corresponde") is False:
                items.append({"clave": k, "nombre": d["nombre"], "toca_seguro": mz.NO, "cuenta": False, "cada_meses": m(k), "fase": "", "toca": None,
                              "motivo": "Alguien indicó que no le corresponde"})
            continue
        base = {"clave": k, "nombre": d["nombre"], "toca_seguro": estado, "cada_meses": m(k), "por_que": nota}
        if estado == mz.PUEDE and not cargados:
            items.append({**base, "cuenta": False, "fase": "", "toca": None, "motivo": "Solo si la entidad lo tiene"})
            continue
        v = vg.de_documentos(k, cargados, hoy, m(k), a_mano.get(k))
        items.append({**base, "cuenta": bool(cargados) or bool(d["prioritario"]), **v})
    for i in items:
        n = novedades.get(i["clave"], 0)
        i["novedades"], i["a_mano"] = n, bool(a_mano.get(i["clave"]))
        dicho = a_mano.get(i["clave"]) or {}
        i["nota"] = dicho.get("nota") or ""
        i["dicho"] = {k: v.isoformat() if isinstance(v, date) else v for k, v in dicho.items() if k in _DICHO and v is not None}
        # Algo oficial se publicó sobre este dato: ya no se puede decir que está al día.
        if n and i["fase"] in (vg.AL_DIA, vg.SIN_FECHA):
            i["fase"], i["motivo"] = vg.POR_REVISAR, "Hay una publicación oficial por revisar"
    return items


def resumen(items: Iterable[Mapping]) -> dict:
    """Lo que viaja en la lista: la fase más urgente, cuántos hay de cada una y lo que hay que hacer (sin lo que está al día)."""
    suyos = [i for i in items if i["cuenta"] and i["fase"]]
    cuenta: dict[str, int] = {}
    for i in suyos:
        cuenta[i["fase"]] = cuenta.get(i["fase"], 0) + 1
    pendientes = [{k: i.get(k) for k in ("clave", "nombre", "fase", "toca", "motivo", "novedades")} for i in suyos if i["fase"] != vg.AL_DIA]
    pendientes.sort(key=lambda i: (vg.URGENCIA.index(i["fase"]), i["toca"] or "9999", i["nombre"]))
    # Lo que no está cargado no envejece: solo manda si no hay nada más.
    cargados = [i for i in suyos if i["fase"] != vg.FALTA]
    return {"fase": vg.peor(cargados or suyos), "cuenta": cuenta, "pendientes": pendientes}
