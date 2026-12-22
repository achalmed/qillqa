"""UN CARGO, UNA PERSONA (2026-12-22, Edison: «no puede haber dos, solo uno: cuando hay cambios de personal se actualiza
el existente y el antiguo queda solo en el historial»).

Reconoce si el puesto de una ficha ya lo ocupa otra persona activa. Vale solo para los cargos de TITULAR (quien dirige:
ministro, director, jefe, alcalde, secretario general…): asesores, regidores, técnicos o coordinadores parlamentarios
son varios a la vez y no se miran. Lo dudoso no se señala: sin institución, o con otra unidad, otra organización u otro
lugar, es otro puesto. Lo usan todas las entradas del Directorio (`directorio.revisar_cargo`). Todo aquí es puro.
"""

from __future__ import annotations

import re

from app.servicios.contactos import plano

# Cómo empieza un cargo que ocupa una sola persona en su unidad (sin tildes, en cualquier género).
TITULAR = re.compile(
    r"^(?:(?:primer|segund|tercer)[oa]? )?(?:vice)?(?:ministr[oa]|alcalde(?:sa)?|gobernador[a]?|president[ea]|rector[a]?|decan[oa])\b"
    r"|^(?:sub)?(?:director[a]?|jef[ea]|gerente|intendente|prefect[oa])\b"
    r"|^(?:superintendente|contralor[a]?|oficial mayor|comandante general|(?:pro)?secretari[oa] general|coordinador[a]? general)\b")
# No es el titular aunque empiece igual («Director adjunto» sí es un puesto, pero suele haber varios).
VARIOS = re.compile(r"\b(?:adjunt[oa]s?|alterno|alterna|suplente)\b")
VACIAS = {"de", "del", "la", "el", "los", "las", "en", "y", "e", "a", "para", "por", "direccion", "general"}


def _sin_genero(cargo: str) -> str:
    return re.sub(r"\((?:a|o|e|as|os)\)", "", plano(cargo)).strip()


def _raiz(palabra: str) -> str:
    """La palabra sin género ni número («viceministra» = «viceministro»)."""
    if len(palabra) < 4 or not palabra.isalpha():
        return palabra
    raiz = re.sub(r"(?:as|os|es|a|o|e)$", "", palabra)
    return raiz if len(raiz) >= 3 else palabra


def _palabras(texto: str) -> frozenset[str]:
    return frozenset(_raiz(p) for p in re.findall(r"[a-z0-9ñ]+", _sin_genero(texto)) if p not in VACIAS)


def es_de_titular(cargo: str) -> bool:
    c = _sin_genero(cargo)
    return bool(TITULAR.match(c)) and not VARIOS.search(c)


def puesto(ficha: dict) -> tuple | None:
    """La clave del puesto de una ficha (`resumen_persona`), o None si el cargo no es de una sola persona. El cargo y la
    unidad se comparan juntos y por palabras: «Director General de Presupuesto» y «Director» con la unidad «Dirección
    General de Presupuesto» son el mismo."""
    inst, cargo = ficha.get("institucion_id"), ficha.get("cargo") or ""
    if not inst or not es_de_titular(cargo):
        return None
    return inst, _palabras(f"{cargo} {ficha.get('area') or ''}"), _palabras(ficha.get("organizacion") or "")


def _otro_lugar(a: dict, b: dict) -> bool:
    """Los dos dicen su lugar y no es el mismo. Uno sin lugar (el formulario de un documento, la lista del celular) no
    basta para que sea otro puesto."""
    pares = ((plano(a.get(c) or ""), plano(b.get(c) or "")) for c in ("departamento", "provincia", "distrito"))
    return any(x and y and x != y for x, y in pares)


def ocupantes(ficha: dict, activas: list[dict], sin: int | None = None) -> list[dict]:
    """Las fichas activas que ya ocupan el puesto de `ficha`. `sin`: una que no cuenta (ella misma)."""
    clave = puesto(ficha)
    if clave is None:
        return []
    return [x for x in activas if x.get("id") != sin and x.get("activo", True)
            and puesto(x) == clave and not _otro_lugar(x, ficha)]
