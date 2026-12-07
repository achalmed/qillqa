"""backend/tests/test_nombre_visible.py — el módulo de `../yachay` se llama «Yachay» en pantalla (Edison, 2026-11-15;
fase H de `../yachay/docs/propuesta-escritura-en-qillqa.md` §6), con el subtítulo «Investigación y escritura».

«Inteligencia Legislativa» ya no nombra al módulo: no vuelve a ningún texto que Qillqa muestre (los literales de
`backend/app`, los valores de sus esquemas YAML y el código de `frontend/src`; los comentarios y las docstrings no
cuentan). Lo legislativo de verdad queda en `LEGITIMOS`, con su razón. El id `inteligencia`, las rutas `/inteligencia/…`,
la API y las claves guardadas no cambian. El lado de Yachay lo vigila `../yachay/tests/test_nombre_visible.py`.
"""
from __future__ import annotations

import ast
import re
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
VIEJO = "Inteligencia Legislativa"

# (archivo relativo a la raíz del repo, fragmento de la línea): un uso legítimo del nombre viejo y por qué.
LEGITIMOS: dict[tuple[str, str], str] = {
    # La categoría de los prompts legislativos (`prompts/06 legislativo`): normas y proyectos de ley, no el módulo.
    ("backend/app/esquemas/catalogo.yml", "legislativo:      {nombre: Inteligencia Legislativa,"): "categoría legislativa de prompts",
}


def _literales_python(ruta: Path) -> list[tuple[int, str]]:
    """Las cadenas del archivo que no son docstrings, con su línea (las partes fijas de un f-string, también)."""
    arbol = ast.parse(ruta.read_text(encoding="utf-8"))
    docstrings: set[int] = set()
    for nodo in ast.walk(arbol):
        if isinstance(nodo, (ast.Module, ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)) and nodo.body:
            primero = nodo.body[0]
            if isinstance(primero, ast.Expr) and isinstance(primero.value, ast.Constant) and isinstance(primero.value.value, str):
                docstrings.add(id(primero.value))
    return [(n.lineno, n.value) for n in ast.walk(arbol)
            if isinstance(n, ast.Constant) and isinstance(n.value, str) and id(n) not in docstrings]


_COMENTARIO_BLOQUE = re.compile(r"/\*.*?\*/", re.S)
_COMENTARIO_LINEA = re.compile(r"(?<![:'\"\\])//.*")


def _sin_comentarios_ts(texto: str) -> str:
    """El código TS/TSX sin comentarios, con las líneas en su sitio (cada bloque deja sus saltos de línea)."""
    texto = _COMENTARIO_BLOQUE.sub(lambda m: "\n" * m.group(0).count("\n"), texto)
    return "\n".join(_COMENTARIO_LINEA.sub("", linea) for linea in texto.splitlines())


def _sin_comentarios_yaml(linea: str) -> str:
    return "" if linea.lstrip().startswith("#") else re.sub(r"\s#\s.*$", "", linea)


def _legitimo(rel: str, linea: str) -> bool:
    return any(rel == archivo and fragmento in linea for archivo, fragmento in LEGITIMOS)


def _hallazgos() -> list[str]:
    malos: list[str] = []
    for ruta in sorted((RAIZ / "backend" / "app").rglob("*.py")):
        rel = ruta.relative_to(RAIZ).as_posix()
        lineas = ruta.read_text(encoding="utf-8").splitlines()
        for n, valor in _literales_python(ruta):
            if VIEJO in valor and not _legitimo(rel, lineas[n - 1] if n <= len(lineas) else ""):
                malos.append(f"{rel}:{n}: {valor.strip()[:100]}")
    for ruta in sorted([*(RAIZ / "backend" / "app").rglob("*.yml"), *(RAIZ / "backend" / "app").rglob("*.yaml")]):
        rel = ruta.relative_to(RAIZ).as_posix()
        for n, linea in enumerate(ruta.read_text(encoding="utf-8").splitlines(), 1):
            if VIEJO in _sin_comentarios_yaml(linea) and not _legitimo(rel, linea):
                malos.append(f"{rel}:{n}: {linea.strip()[:100]}")
    web = RAIZ / "frontend" / "src"
    for ruta in sorted([*web.rglob("*.ts"), *web.rglob("*.tsx")]):
        rel = ruta.relative_to(RAIZ).as_posix()
        for n, linea in enumerate(_sin_comentarios_ts(ruta.read_text(encoding="utf-8")).splitlines(), 1):
            if VIEJO in linea and not _legitimo(rel, linea):
                malos.append(f"{rel}:{n}: {linea.strip()[:100]}")
    return malos


def test_el_nombre_viejo_no_vuelve_a_la_interfaz():
    malos = _hallazgos()
    assert not malos, "«Inteligencia Legislativa» como nombre del módulo (ahora «Yachay»):\n" + "\n".join(malos)


def test_la_lista_blanca_no_guarda_lo_que_ya_no_existe():
    """Cada excepción sigue haciendo falta: si su línea cambió, se quita de `LEGITIMOS`."""
    for (archivo, fragmento), razon in LEGITIMOS.items():
        assert fragmento in (RAIZ / archivo).read_text(encoding="utf-8"), f"{archivo}: «{fragmento}» ya no está ({razon})"


def test_el_detector_ve_literales_y_no_comentarios(tmp_path):
    """El detector mismo: un literal cuenta; un comentario o una docstring, no."""
    py = tmp_path / "x.py"
    py.write_text(f'"""Docstring de {VIEJO}."""\n# comentario de {VIEJO}\nA = "{VIEJO}"\nB = f"en {VIEJO} {{1}}"\n', encoding="utf-8")
    assert [n for n, v in _literales_python(py) if VIEJO in v] == [3, 4]
    ts = f"/** {VIEJO} */\nconst a = 1 // {VIEJO}\nconst b = '{VIEJO}'\nconst u = 'http://x'\n<p>{VIEJO}</p>\n"
    limpio = _sin_comentarios_ts(ts).splitlines()
    assert [i for i, l in enumerate(limpio, 1) if VIEJO in l] == [3, 5] and "http://x" in limpio[3]
    assert _sin_comentarios_yaml(f"# {VIEJO}") == "" and VIEJO in _sin_comentarios_yaml(f"a: {{nombre: {VIEJO}}}  # nota")


def test_los_nombres_de_qillqa_para_el_modulo_dicen_yachay():
    """Las tablas de Qillqa que nombran al módulo por su id `inteligencia`: el id se queda, el nombre es «Yachay»."""
    from app.servicios import modulos
    assert modulos.POR_ID["inteligencia"]["nombre"] == "Yachay"
    for archivo in ("frontend/src/consolidados.ts", "frontend/src/componentes/prompts/facetasPrompts.ts"):
        assert "inteligencia: 'Yachay'" in (RAIZ / archivo).read_text(encoding="utf-8"), archivo
