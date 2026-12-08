"""backend/tests/test_capacidades_en_uso.py — lo que cada módulo pide a otro por el contrato existe y se pide bien
(auditoría de integraciones, 2026-11-12; docs/decisiones.md §Integraciones entre módulos).

Un módulo pide una capacidad con `opcional("x.v1")`, `capacidad(...)` o `Perezosa(...)` y llama sus funciones. Tiqsi
resuelve el nombre al usarlo: una función que la Superficie no ofrece, o una llamada con otros argumentos, falla recién
cuando alguien toca esa pantalla (y muchas veces el `except` la convierte en «no disponible» sin aviso). Esta prueba lee
el código de Qillqa y de cada módulo montado (con `ast`, sin ejecutarlo) y comprueba, contra el anfitrión real:

1. que cada función llamada existe en la Superficie de su capacidad;
2. que la llamada cuadra con la firma (cuántos argumentos posicionales, qué nombres, los obligatorios);
3. que el módulo que pide la capacidad la declara en `necesita`, `aprovecha` u `ofrece` de su manifiesto (sin eso, el
   módulo solo no sabe que la usa y «Acerca de» dibuja mal las dependencias).

Los paquetes se buscan donde están instalados (un worktree entra por PYTHONPATH). Sin base de datos.
"""
from __future__ import annotations

import ast
import importlib.util
import inspect
import os
from pathlib import Path
from types import SimpleNamespace

import pytest

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from app import plataforma  # noqa: E402

APP = Path(__file__).resolve().parents[1] / "app"
# Cómo se pide una capacidad: los de Tiqsi y los envoltorios de los módulos con el mismo primer argumento (el motor de
# órdenes del chat: `contrato("x.v1", "Nombre legible")`, rimay/ordenes.py).
ACCESOS = {"opcional", "capacidad", "Perezosa", "contrato", "_opcional"}
# Cómo se pide una función por su nombre escrito: `getattr(c, "f")`, `hasattr(c, "f")` y los del motor de órdenes
# (`capacidad(c, "f", "legible")`, `tiene(c, "f")`).
POR_NOMBRE = {"getattr", "hasattr", "capacidad", "tiene"}

# Paquete → los módulos (ids de manifiesto) cuyo código vive en él.
PAQUETES = {
    "qillqasqa": ("documentos", "proyectos", "representacion"),
    "punku": ("recibidos",),
    "minka": ("tareas",),
    "yachay": ("inteligencia",),
    "qhawana": ("observatorio",),
    "rimay": ("chat",),
    "rikchay": ("fototeca",),
    "yupay": ("rendicion",),
}

# Consumos aún sin declarar en el manifiesto de su repositorio (vacío desde que se fusionaron las ramas
# wip/2026-11-12-integraciones, 2026-11-12): un módulo que declare tarde va aquí mientras tanto.
SIN_DECLARAR_PENDIENTE: dict[str, set[str]] = {}

# Funciones que Qillqa YA PIDE y el proyecto que las ofrecerá todavía no tiene. Solo para lo que se programa a la vez en
# los dos repositorios: aquí el código las pide con `opcional(...)`, comprueba que estén y, mientras no lleguen, ofrece su
# acción apagada con el motivo (no da error). Cada línea se borra cuando la Superficie la ofrece, y
# `test_lo_por_llegar_sigue_sin_llegar` avisa si alguien la deja de más.
# Vacío desde el 2026-12-07: Rimay ya ofrece «conversaciones.v1».quitar_copia y .copias_telegram, que la ficha del
# recibido, la de un documento y la de una actividad usan para gobernar desde Qillqa la copia de sus avisos en Telegram.
POR_LLEGAR: set[tuple[str, str]] = set()


def _carpeta(paquete: str) -> Path:
    spec = importlib.util.find_spec(paquete)
    assert spec is not None and spec.submodule_search_locations, f"{paquete} no está instalado"
    return Path(list(spec.submodule_search_locations)[0])


def _superficies() -> dict[str, dict]:
    """Capacidad → {función: cómo obtenerla}. Cada módulo escribe la suya a su modo (la `Superficie` de Tiqsi, una
    `_Superficie` propia con su lista, una clase con métodos, un SimpleNamespace): lo común es que `dir()` dice qué ofrece."""
    salida = {}
    for nombre, impl in plataforma.anfitrion.capacidades._impl.items():
        nombres = vars(impl) if isinstance(impl, SimpleNamespace) else dir(impl)
        salida[nombre] = {f: (lambda i=impl, f=f: getattr(i, f)) for f in nombres if not f.startswith("_")}
    return salida


SUPERFICIES = _superficies()


def _acceso(n) -> str | None:
    """«x.v1» si `n` es `opcional("x.v1")` (o capacidad / Perezosa)."""
    if not (isinstance(n, ast.Call) and n.args and isinstance(n.args[0], ast.Constant) and isinstance(n.args[0].value, str)):
        return None
    f = n.func.id if isinstance(n.func, ast.Name) else n.func.attr if isinstance(n.func, ast.Attribute) else None
    return n.args[0].value if f in ACCESOS and n.args[0].value.rsplit(".", 1)[-1][:1] == "v" else None


def _ambitos(arbol):
    """El módulo y cada función, con sus nodos propios (sin los de funciones anidadas): una misma variable `d` puede
    ser «directorio.v1» en una función y «documentos.v1» en otra."""
    ambitos = [arbol] + [f for f in ast.walk(arbol) if isinstance(f, (ast.FunctionDef, ast.AsyncFunctionDef))]
    for ambito in ambitos:
        ajenos = {id(x) for f in ast.walk(ambito) if f is not ambito and isinstance(f, (ast.FunctionDef, ast.AsyncFunctionDef))
                  for x in ast.walk(f)}
        yield ambito, [x for x in ast.walk(ambito) if id(x) not in ajenos]


def _tapados(nodos) -> dict[int, set[str]]:
    """id de cada nodo → los nombres que un `for` o una comprensión que lo contiene vuelve a ligar: en
    `{r.origen_id for r in filas}` la `r` es la fila, no la capacidad que se llamaba igual."""
    salida: dict[int, set[str]] = {}
    for n in nodos:
        if isinstance(n, (ast.For, ast.AsyncFor, ast.ListComp, ast.SetComp, ast.DictComp, ast.GeneratorExp)):
            objetivos = [n.target] if isinstance(n, (ast.For, ast.AsyncFor)) else [g.target for g in n.generators]
            nombres = {x.id for t in objetivos for x in ast.walk(t) if isinstance(x, ast.Name)}
            for x in ast.walk(n):
                salida.setdefault(id(x), set()).update(nombres)
    return salida


def _usos(carpeta: Path):
    """(capacidad, función o None, nodo Call o None, archivo:línea) de cada uso en el código de `carpeta`."""
    for py in sorted(carpeta.rglob("*.py")):
        if "tests" in py.parts:
            continue
        arbol = ast.parse(py.read_text(encoding="utf-8"))
        donde = lambda n: f"{py.relative_to(carpeta.parent)}:{n.lineno}"  # noqa: E731
        # def _x(): return opcional("c.v1")  →  _x().funcion(...)
        devuelve = {f.name: _acceso(r.value) for f in ast.walk(arbol) if isinstance(f, (ast.FunctionDef, ast.AsyncFunctionDef))
                    for r in ast.walk(f) if isinstance(r, ast.Return) and r.value is not None and _acceso(r.value)}
        globales: dict[str, str] = {}
        for ambito, nodos in _ambitos(arbol):
            ligadas = dict(globales) if ambito is not arbol else {}
            for n in nodos:
                if isinstance(n, (ast.Assign, ast.AnnAssign)) and n.value is not None:
                    destinos = n.targets if isinstance(n, ast.Assign) else [n.target]
                    v = n.value
                    for t in destinos:
                        if isinstance(t, ast.Tuple) and isinstance(v, ast.Tuple):
                            for tt, vv in zip(t.elts, v.elts):
                                if isinstance(tt, ast.Name) and _acceso(vv):
                                    ligadas[tt.id] = _acceso(vv)
                        elif isinstance(t, ast.Name):
                            c = _acceso(v) or (devuelve.get(v.func.id) if isinstance(v, ast.Call) and isinstance(v.func, ast.Name) else None)
                            if c:
                                ligadas[t.id] = c
                if isinstance(n, ast.NamedExpr) and _acceso(n.value):
                    ligadas[n.target.id] = _acceso(n.value)
            if ambito is arbol:
                globales = dict(ligadas)
            llamadas = {id(n.func): n for n in nodos if isinstance(n, ast.Call)}
            tapados = _tapados(nodos)
            for n in nodos:
                c = _acceso(n)
                if c:
                    yield c, None, None, donde(n)
                f = n.func.id if isinstance(n, ast.Call) and isinstance(n.func, ast.Name) else None
                if f in POR_NOMBRE and len(n.args) >= 2 and isinstance(n.args[1], ast.Constant) and isinstance(n.args[1].value, str):
                    b = n.args[0]
                    c = _acceso(b) or (ligadas.get(b.id) if isinstance(b, ast.Name) else None)
                    if c:
                        yield c, n.args[1].value, None, donde(n)
                if not isinstance(n, ast.Attribute) or n.attr.startswith("_"):
                    continue
                b = n.value
                if isinstance(b, ast.Name) and b.id in tapados.get(id(n), ()):
                    continue
                c = (_acceso(b) or (ligadas.get(b.id) if isinstance(b, ast.Name) else None)
                     or (devuelve.get(b.func.id) if isinstance(b, ast.Call) and isinstance(b.func, ast.Name) else None))
                if c:
                    yield c, n.attr, llamadas.get(id(n)), donde(n)


def _modulos_de(paquete: str) -> list:
    ids = PAQUETES.get(paquete) or tuple(m.id for m in plataforma.MODULOS if plataforma.PROYECTO.get(m.id) == "qillqa")
    return [m for m in plataforma.MODULOS if m.id in ids]


def _declaradas(paquete: str) -> set[str]:
    return {c for m in _modulos_de(paquete) for c in (*m.necesita, *m.aprovecha, *m.ofrece)}


CARPETAS = {"qillqa": APP, **{p: _carpeta(p) for p in PAQUETES}}


def _firma_no_cuadra(funcion, llamada: ast.Call) -> str | None:
    """Por qué la llamada no cuadra con la firma, o None. Con *args o **kwargs en la llamada no se puede saber."""
    if any(isinstance(a, ast.Starred) for a in llamada.args) or any(k.arg is None for k in llamada.keywords):
        return None
    try:
        firma = inspect.signature(funcion)
    except (TypeError, ValueError):
        return None
    try:
        firma.bind(*range(len(llamada.args)), **{k.arg: None for k in llamada.keywords})
    except TypeError as e:
        return str(e)
    return None


@pytest.mark.parametrize("paquete", sorted(CARPETAS))
def test_cada_funcion_pedida_existe_y_se_llama_con_su_firma(paquete):
    faltas = []
    for c, funcion, llamada, donde in _usos(CARPETAS[paquete]):
        if funcion is None or c not in SUPERFICIES:
            continue
        if funcion not in SUPERFICIES[c]:
            # Los métodos de un dict o de None no son del contrato: la variable se reutilizó (no debería, pero no rompe).
            if funcion not in ("get", "items", "keys", "values", "update", "pop", "setdefault") and (c, funcion) not in POR_LLEGAR:
                faltas.append(f"{donde}: «{c}».{funcion} no existe (ofrece: {', '.join(sorted(SUPERFICIES[c]))})")
            continue
        if llamada is not None:
            motivo = _firma_no_cuadra(SUPERFICIES[c][funcion](), llamada)
            if motivo:
                faltas.append(f"{donde}: «{c}».{funcion}(…) no cuadra con su firma: {motivo}")
    assert not faltas, "\n".join(faltas)


def test_lo_por_llegar_sigue_sin_llegar():
    """Lo que ya llegó no se queda en la lista de espera: si la Superficie lo ofrece, la línea de POR_LLEGAR se borra."""
    ya = sorted(f"«{c}».{f}" for c, f in POR_LLEGAR if f in SUPERFICIES.get(c, {}))
    assert not ya, f"{ya} ya existe: bórrelo de POR_LLEGAR, en esta prueba"


@pytest.mark.parametrize("paquete", sorted(CARPETAS))
def test_cada_capacidad_pedida_esta_declarada_en_el_manifiesto(paquete):
    pedidas = {c for c, _, _, _ in _usos(CARPETAS[paquete])}
    ofrecidas = set(plataforma.anfitrion.capacidades._impl)
    sin_nadie = sorted(c for c in pedidas if c not in ofrecidas)
    sin_declarar = pedidas & ofrecidas - _declaradas(paquete) - SIN_DECLARAR_PENDIENTE.get(paquete, set())
    assert not sin_nadie, f"{paquete} pide capacidades que nadie ofrece en Qillqa: {sin_nadie}"
    assert not sin_declarar, (f"{paquete} usa {sorted(sin_declarar)} sin declararlas en `aprovecha` (o `necesita`) "
                              "de su manifiesto")


def test_la_prueba_ve_lo_que_debe_ver():
    """Si no encontrara los usos (una mudanza, otro modo de pedir), pasaría sin mirar nada."""
    usos = {(c, f) for c, f, _, _ in _usos(CARPETAS["punku"])}
    assert ("directorio.v1", "instituciones") in usos
    usos = {(c, f) for c, f, _, _ in _usos(APP)}
    assert ("agenda.v1", "registrar_actividades") in usos
    assert {"directorio.v1", "documentos.v1", "agenda.v1", "recibidos.v1"} <= set(SUPERFICIES)
