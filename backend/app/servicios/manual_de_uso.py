"""backend/app/servicios/manual_de_uso.py — LECTOR del manual de uso (`docs/manual-de-uso.md`) por secciones (2026-11-10).

El chat responde «/tutorial <tema>» con lo que dice el manual, no con un texto propio: aquí se parte el manual en sus
secciones (`###` y `####`), se buscan las que casan con un tema y se devuelve de cada una el título, un texto breve y
el ancla (la de su encabezado, como la arma GitHub). Todo es determinista: palabras del tema contra el título y el
cuerpo, sin tildes ni mayúsculas; primero las que casan en el título.

- `secciones(texto)`: el manual en secciones {titulo, nivel, parte, ancla, texto} (puro);
- `buscar(texto, tema, limite)`: las que casan con TODAS las palabras del tema, ordenadas (puro);
- `leer()`: el manual del repositorio (vacío si no está, como en una instalación sin `docs/`).
"""
from __future__ import annotations

import re
import unicodedata
from pathlib import Path

RUTA = Path(__file__).resolve().parents[3] / "docs" / "manual-de-uso.md"
BREVE = 600          # caracteres del texto breve de una sección
LIMITE = 5           # cuántas secciones responde una búsqueda, como mucho
_VACIAS = {"de", "del", "la", "el", "los", "las", "un", "una", "y", "o", "en", "a", "al", "que", "como", "para", "por", "con", "se"}


def plano(texto: str) -> str:
    """Sin tildes ni mayúsculas (la «ñ» se conserva): para comparar (puro)."""
    descompuesto = unicodedata.normalize("NFD", str(texto or "").replace("ñ", "\0").replace("Ñ", "\0"))
    return "".join(c for c in descompuesto if unicodedata.category(c) != "Mn").replace("\0", "ñ").lower()


def ancla(titulo: str) -> str:
    """El ancla del encabezado como la arma GitHub: minúsculas, sin puntuación, espacios a guiones (puro)."""
    limpio = re.sub(r"[^\w\s-]", "", str(titulo or "").strip().lower(), flags=re.UNICODE)
    return re.sub(r"\s", "-", limpio)


def _prosa(lineas: list[str]) -> str:
    """El cuerpo de una sección en un texto corrido: sin bloques de código, sin tablas ni marcas de formato."""
    partes: list[str] = []
    en_codigo = False
    for linea in lineas:
        if linea.lstrip().startswith("```"):
            en_codigo = not en_codigo
            continue
        if en_codigo or linea.lstrip().startswith(("|", "<!--", "#")):
            continue
        partes.append(linea.strip())
    texto = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", " ".join(partes))   # [texto](enlace) → texto
    return re.sub(r"\s+", " ", re.sub(r"[*`]", "", texto)).strip()


def abreviar(texto: str, largo: int = BREVE) -> str:
    """El texto hasta `largo` caracteres, cortado en una palabra y con «…» si sigue (puro)."""
    if len(texto) <= largo:
        return texto
    return texto[:largo - 1].rsplit(" ", 1)[0].rstrip(",;:") + "…"


def secciones(texto: str) -> list[dict]:
    """El manual en secciones (puro): cada encabezado `###` o `####` con su cuerpo hasta el siguiente encabezado.
    `parte` es el `##` que la contiene («Parte B — Uso diario»). Lo que hay dentro de un bloque de código no cuenta
    como encabezado."""
    salida: list[dict] = []
    parte = ""
    actual: dict | None = None
    en_codigo = False
    for linea in str(texto or "").splitlines():
        if linea.lstrip().startswith("```"):
            en_codigo = not en_codigo
        m = None if en_codigo else re.match(r"^(#{2,4})\s+(.+?)\s*$", linea)
        if m is None:
            if actual is not None:
                actual["lineas"].append(linea)
            continue
        nivel, titulo = len(m.group(1)), m.group(2)
        if nivel == 2:
            parte, actual = titulo, None
            continue
        actual = {"titulo": titulo, "nivel": nivel, "parte": parte, "ancla": ancla(titulo), "lineas": []}
        salida.append(actual)
    for s in salida:
        s["texto"] = _prosa(s.pop("lineas"))
    return salida


def palabras(tema: str) -> list[str]:
    """Las palabras con que se busca un tema: planas, sin las vacías («de», «la»…) y sin repetir (puro)."""
    vistas: list[str] = []
    for w in re.findall(r"[\wñ]+", plano(tema)):
        if w not in _VACIAS and w not in vistas:
            vistas.append(w)
    return vistas


def buscar(texto: str, tema: str, limite: int = LIMITE) -> list[dict]:
    """Las secciones del manual que casan con TODAS las palabras de `tema` (puro) → [{titulo, texto, ancla, parte}],
    primero las que las traen en el título y, a igualdad, en el orden del manual. Sin palabras que buscar, nada."""
    buscadas = palabras(tema)
    if not buscadas:
        return []
    halladas: list[tuple[int, int, dict]] = []
    for orden, s in enumerate(secciones(texto)):
        titulo, cuerpo = plano(s["titulo"]), plano(s["texto"])
        if not all(w in titulo or w in cuerpo for w in buscadas):
            continue
        en_titulo = sum(1 for w in buscadas if w in titulo)
        halladas.append((-en_titulo, orden, s))
    halladas.sort(key=lambda h: (h[0], h[1]))
    return [{"titulo": s["titulo"], "texto": abreviar(s["texto"]), "ancla": s["ancla"], "parte": s["parte"]}
            for _, _, s in halladas[:max(1, min(int(limite), 20))]]


def leer() -> str:
    """El manual del repositorio; vacío si no está."""
    try:
        return RUTA.read_text(encoding="utf-8")
    except OSError:
        return ""
