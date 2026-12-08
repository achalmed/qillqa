"""backend/tests/test_eventos_cableados.py — lo que un módulo cuenta por el bus le llega a alguien (auditoría de
integraciones, 2026-11-12; docs/decisiones.md §Integraciones entre módulos).

Un módulo aislado cuenta lo que pasa por su bandeja de salida; el repartidor de Tiqsi lo entrega a cada suscripción que
coincide y, si no hay ninguna, lo da por entregado sin decir nada (tiqsi/bandeja.py). Así se perdía «pl.parte_estado»:
Qillqasqa lo emitía, el vocabulario de reglas lo ofrecía, la regla de fábrica «canal-proyectos-partes» lo esperaba, y el
núcleo no se suscribía a «pl.*». Esta prueba lee (con `ast`) los tipos de evento que emite cada paquete montado y
comprueba que alguien los oye, y que todo lo que el vocabulario de reglas ofrece al usuario tiene quién lo emita.
Sin base de datos.
"""
from __future__ import annotations

import ast
import importlib.util
import os
import re
from fnmatch import fnmatchcase
from pathlib import Path

import pytest

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from app import plataforma  # noqa: E402
from app.servicios import eventos_sistema  # noqa: E402

APP = Path(__file__).resolve().parents[1] / "app"
PAQUETES = ("qillqasqa", "punku", "minka", "yachay", "rikchay", "awana", "rimay", "yupay", "qhawana")
TIPO = re.compile(r"^[a-z_]+\.[a-z_]+$")
EMISORES = ("emitir", "guardar", "publicar")

# Lo que se emite a propósito sin suscriptor en el bus: lo oye otro camino (lo directo del módulo) o es para después.
# Vacío desde el 2026-11-12: Yachay ya no cuenta los «inteligencia.*» que nadie oía (pendiente 6).
SIN_OYENTE_A_PROPOSITO: set[str] = set()

# Lo que el vocabulario de reglas ofrece y nadie emite aún (docs/decisiones.md §Integraciones, pendiente 7): una regla
# sobre ellos nunca salta. Se vacía cuando cada uno tenga quién lo emita (o se retire del vocabulario).
OFRECIDO_SIN_EMISOR: set[str] = set()   # vacío desde el 2026-11-12 (pendiente 7): todo lo ofrecido tiene emisor

# Lo que se emite en una rama aún sin fusionar: con los paquetes de producción todavía no hay emisor. Vacía desde que
# las ramas de la auditoría (pl-congreso, inteligencia, vocabulario y papelera) entraron a main el 2026-11-12, y desde que
# entraron las de eventos de Minka y Awana (`wip/2026-11-12-eventos`) el mismo día.
EMISOR_AL_FUSIONAR: set[str] = set()

# Lo que Qillqa misma emite con `eventos_sistema.emitir` (no viaja por el bus de entrada: ya pasó por las reglas).
DE_QILLQA = {"aporte.registrado", "chat.reconocido", "anuncio.publicado", "qillqa.novedades",
             "pegado.aplicado",   # api/pegar.py::registrar (2026-11-12)
             "noticia.registrada",   # servicios/registro_chat.py::registrar (2026-11-14, prompt 30)
             # servicios/registro_chat.py::actualizar_recibido (2026-12-07): un bloque que corrige un recibido registrado.
             "recibido.corregido_por_pegado"}


def _carpeta(paquete: str) -> Path:
    spec = importlib.util.find_spec(paquete)
    assert spec is not None and spec.submodule_search_locations, f"{paquete} no está instalado"
    return Path(list(spec.submodule_search_locations)[0])


def _emitidos(carpeta: Path) -> dict[str, str]:
    """Tipo de evento → dónde se emite (el primero), de cada `…emitir(…, "x.y", …)`, `guardar(…)` o `publicar(…)` con el
    tipo escrito entre los tres primeros argumentos, y de cada fila de bandeja `Salida…(tipo="x.y")`."""
    salida: dict[str, str] = {}
    for py in sorted(carpeta.rglob("*.py")):
        if "tests" in py.parts:
            continue
        for n in ast.walk(ast.parse(py.read_text(encoding="utf-8"))):
            if not isinstance(n, ast.Call):
                continue
            f = n.func.attr if isinstance(n.func, ast.Attribute) else n.func.id if isinstance(n.func, ast.Name) else ""
            # La fila de la bandeja escrita a mano: `SalidaAwana(tipo="prensa.pieza_registrada", …)`.
            if f.startswith("Salida"):
                for k in n.keywords:
                    if k.arg == "tipo" and isinstance(k.value, ast.Constant) and TIPO.match(str(k.value.value)):
                        salida.setdefault(k.value.value, f"{py.relative_to(carpeta.parent)}:{n.lineno}")
                continue
            if not f.endswith(EMISORES):
                continue
            for a in n.args[:3]:
                if isinstance(a, ast.Constant) and isinstance(a.value, str) and TIPO.match(a.value):
                    salida.setdefault(a.value, f"{py.relative_to(carpeta.parent)}:{n.lineno}")
                    break
    return salida


EMITIDOS = {p: _emitidos(_carpeta(p)) for p in PAQUETES}
SUSCRITOS = [p for p, _ in plataforma.anfitrion.bus.suscripciones()]


def _oido(tipo: str) -> bool:
    return any(fnmatchcase(tipo, p) for p in SUSCRITOS)


@pytest.mark.parametrize("paquete", PAQUETES)
def test_lo_que_cada_modulo_emite_lo_oye_alguien(paquete):
    sordos = [f"{t} ({donde})" for t, donde in sorted(EMITIDOS[paquete].items())
              if not _oido(t) and t not in SIN_OYENTE_A_PROPOSITO]
    assert not sordos, f"{paquete} emite eventos que nadie oye (el bus los da por entregados): " + ", ".join(sordos)


def test_lo_que_el_vocabulario_de_reglas_ofrece_llega_a_las_reglas():
    """Una regla solo salta con lo que entra por `desde_bus`/`desde_qillqasqa` (o lo que Qillqa emite ella misma)."""
    emitidos = {t for e in EMITIDOS.values() for t in e}
    for tipo in eventos_sistema.VOCABULARIO:
        if tipo in DE_QILLQA or tipo in OFRECIDO_SIN_EMISOR or (tipo in EMISOR_AL_FUSIONAR and tipo not in emitidos):
            continue
        assert tipo in emitidos, f"el vocabulario de reglas ofrece «{tipo}» y ningún módulo lo emite"
        assert _oido(tipo), f"«{tipo}» se emite pero el núcleo no se suscribe: sus reglas nunca saltan"


def test_las_listas_de_excepciones_no_esconden_lo_ya_resuelto():
    emitidos = {t for e in EMITIDOS.values() for t in e}
    assert not (OFRECIDO_SIN_EMISOR & emitidos), f"ya se emiten, sácalos de la lista: {OFRECIDO_SIN_EMISOR & emitidos}"
    assert OFRECIDO_SIN_EMISOR <= set(eventos_sistema.VOCABULARIO)


def test_lo_que_el_vocabulario_no_conoce_se_descarta_por_eso_se_declara():
    """`eventos_sistema.emitir` descarta (con un aviso en el registro) el tipo que no está en el VOCABULARIO: lo que un
    módulo emite y el núcleo oye por `desde_bus` debe estar ahí, o se pierde en silencio."""
    faltan = sorted(t for p in ("punku", "minka", "yachay", "rikchay", "awana", "qillqasqa") for t in EMITIDOS[p]
                    if _oido(t) and not t.startswith(("aviso.", "bitacora.", "recibidos.", "referencias.", "conversaciones."))
                    and t not in eventos_sistema.VOCABULARIO
                    and any(fnmatchcase(t, p) for p, m in plataforma.anfitrion.bus.suscripciones() if m == "nucleo"))
    assert not faltan, f"el núcleo los oye pero no están en VOCABULARIO (se descartan): {faltan}"


def test_la_prueba_ve_lo_que_debe_ver():
    assert "pl.parte_estado" in EMITIDOS["qillqasqa"] and "entrada.registrada" in EMITIDOS["punku"]
    assert "tarea.asignada" in EMITIDOS["minka"] and "normas.alerta" in EMITIDOS["yachay"]
