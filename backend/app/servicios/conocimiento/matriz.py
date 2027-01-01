"""servicios/conocimiento/matriz.py: qué documentos de gestión le tocan a cada clase de entidad, y por qué norma
(2026-12-25, Edison: «¿todos tienen PEI y POI? sería bueno entender cuál sí y cuál no; no todas las entidades son iguales»).

Los datos, en `documentos_gestion.json`: de cada documento, qué es, su norma y artículo, quién lo aprueba, cuánto dura, cada
cuánto conviene mirarlo y, por clase de entidad, si le toca (`si`), si solo a veces (`puede`) o no (`no`), con su nota.
`verificado: false` = no se pudo leer el artículo; la pantalla lo dice.

El avance cuenta solo los prioritarios que le tocan seguro. Un «puede» no cuenta en contra: desde fuera no se sabe.
"""
from __future__ import annotations

import json
import re
from collections.abc import Iterable, Mapping
from pathlib import Path

from app.servicios.contactos import plano

SI, PUEDE, NO = "si", "puede", "no"
DOCUMENTOS: dict[str, dict] = {d["clave"]: d for d in json.loads((Path(__file__).with_name("documentos_gestion.json")).read_text(encoding="utf-8"))["documentos"]}

CLASES_DE_ENTIDAD = {
    "ministerio": "Ministerio", "organismo": "Organismo público", "regulador": "Organismo regulador", "autonomo": "Organismo autónomo", "poder": "Poder del Estado",
    "region": "Gobierno regional", "municipalidad_provincial": "Municipalidad provincial", "municipalidad_distrital": "Municipalidad distrital",
    "universidad_publica": "Universidad pública", "universidad_privada": "Universidad privada", "empresa": "Empresa pública",
    "eps": "Empresa de saneamiento", "programa": "Programa o proyecto", "desconcentrado": "Órgano desconcentrado",
}
# Las que su propia ley saca de la regla de su clase (matriz.md: Ley 26702, art. 346; Decreto Ley 26123, art. 86).
_SIN_LEY_SERVIR = {k: (NO, "Su personal está fuera de la Ley N.° 30057") for k in ("cpe", "cap", "mpp", "pdp")}
_PROPIA = {"mapa_procesos": (PUEDE, "Su ley le da autonomía propia: no se comprobó que la norma de procesos la obligue")}
EXCEPCIONES = {"BCRP": {**_SIN_LEY_SERVIR, **_PROPIA}, "SBS": {**_SIN_LEY_SERVIR, **_PROPIA}}
# Los que mide otro aspecto del avance: aquí no se cuentan dos veces.
PLANES = ("pei", "poi", "pesem", "pdrc", "pdlc")
PLANES_DE_EMPRESA = ("pei", "poi", "plan_empresa", "pmo")
_DE_OTRO_ASPECTO = {"rof", "mop", "norma_organizacion", "tupa", *PLANES, *PLANES_DE_EMPRESA}


def clase_de(e: Mapping) -> str:
    """La clase de entidad que decide su columna de la matriz."""
    tipo, nombre = e.get("tipo") or "", plano(e.get("nombre") or "")
    if tipo == "municipalidad":
        return "municipalidad_distrital" if "distrital" in nombre else "municipalidad_provincial"
    if tipo == "universidad":
        return "universidad_publica" if re.search(r"\b(?:nacional|autonoma)\b", nombre) else "universidad_privada"
    if tipo == "empresa":
        return "eps" if re.search(r"\b(?:saneamiento|agua potable|alcantarillado|eps|seda\w*)\b", nombre) else "empresa"
    if tipo == "programa" or e.get("categoria") in ("programa", "proyecto"):
        return "programa"
    return tipo if tipo in CLASES_DE_ENTIDAD else "organismo"


# «ley» y «reglamento» son la norma de organización de las que no tienen ROF.
_DE_TIPO = {"ley": "norma_organizacion", "reglamento": "norma_organizacion"}
_POR_TITULO = tuple((k, re.compile(p)) for k, p in (
    ("mapa_procesos", r"mapa de procesos"), ("mapro", r"manual de (?:gestion de )?procesos|manual de procedimientos|\bmapro\b"),
    ("tusne", r"servicios no exclusivos|\btusne\b"), ("pdrc", r"plan de desarrollo regional concertado|\bpdrc\b"),
    ("pdlc", r"plan de desarrollo (?:local|provincial|distrital|municipal) concertado|\bpdlc\b"), ("politica_nacional", r"^politica nacional"),
    ("pmi", r"programa(?:cion)? multianual de inversiones|\bpmi\b"), ("pac", r"plan anual de contrataciones"), ("cmn", r"cuadro multianual de necesidades"),
    ("estados_financieros", r"estados financieros"), ("rendicion", r"rendicion de cuentas de(?:l)? titular|transferencia de gestion"),
    ("audiencias", r"audiencias? publicas? de rendicion"), ("participativo", r"presupuesto participativo"), ("pgd", r"plan de gobierno digital"),
    ("pdp", r"plan de desarrollo de (?:las )?personas"), ("ris", r"reglamento interno de (?:los )?(?:servidores|trabajo)"),
    ("integridad", r"programa de integridad"), ("control_interno", r"sistema de control interno"), ("carta_servicios", r"carta de servicios"),
    ("buen_gobierno_eps", r"codigo de buen gobierno corporativo"), ("pmo", r"plan maestro optimizado"),
    ("plan_urbano", r"plan de (?:desarrollo urbano|acondicionamiento territorial)"), ("mop", r"\bmanual de operaciones\b"),
    ("cap", r"cuadro para asignacion de personal"), ("cpe", r"cuadro de puestos de la entidad"),
))
# Lo que se cargó con un tipo amplio y no es el documento: una consulta de ejecución del gasto no es el presupuesto.
_EXIGE = {"presupuesto": re.compile(r"presupuesto|\bpia\b"), "memoria": re.compile(r"memoria|informe de gestion|informe anual")}


def documento_de(tipo: str, titulo: str) -> str:
    """El documento de la matriz que es una fuente cargada; vacío si no es ninguno. Lo cargado como «otro» se reconoce por su
    título; un título que habla de modificar o ejecutar no pasa por el documento."""
    t = plano(titulo or "")
    if tipo in ("otro", "mapro", "presupuesto"):
        for k, p in _POR_TITULO:
            if p.search(t):
                return k
    if tipo in _DE_TIPO:
        return _DE_TIPO[tipo]
    if tipo in _EXIGE and not _EXIGE[tipo].search(t):
        return ""
    return tipo if tipo in DOCUMENTOS else ""


def le_toca(e: Mapping, a_mano: Mapping[str, bool | None] | None = None) -> dict[str, tuple[str, str]]:
    """`{documento: (si | puede | no, por qué)}` de una entidad. Lo que alguien corrigió a mano manda."""
    clase, a_mano = clase_de(e), a_mano or {}
    excepcion = EXCEPCIONES.get((e.get("siglas") or "").upper(), {})
    salida = {}
    for k, d in DOCUMENTOS.items():
        estado, nota = excepcion.get(k) or d["tipos"].get(clase, (NO, ""))
        if a_mano.get(k) is not None:
            estado = SI if a_mano[k] else NO
        salida[k] = (estado, nota)
    return salida


def pedidos(toca: Mapping[str, tuple[str, str]], claves: Iterable[str]) -> list[str]:
    return [k for k in claves if toca.get(k, (NO,))[0] == SI]


def de_gestion(toca: Mapping[str, tuple[str, str]]) -> list[str]:
    """Los prioritarios que le tocan seguro y que ningún otro aspecto del avance cuenta."""
    return [k for k in pedidos(toca, DOCUMENTOS) if DOCUMENTOS[k]["prioritario"] and k not in _DE_OTRO_ASPECTO]


def corto(clave: str) -> str:
    d = DOCUMENTOS[clave]
    return d["sigla"] if d["sigla"] and len(d["sigla"]) <= 8 else d["nombre"].lower()
