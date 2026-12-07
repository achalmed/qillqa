"""backend/tests/test_fondo.py — el fondo de Qillqa (servicios/fondo.py), 2026-11-25. Sin base de datos.
Uso: cd backend && .venv/bin/python -m pytest -q tests/test_fondo.py
"""
import os

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from app.servicios import fondo as f  # noqa: E402


def test_mientras_no_se_abra_a_todos_solo_su_dueno_lo_ve():
    assert f.para({}, True) == f.DE_FABRICA and f.para({}, False) == "ninguno" and f.para(None, False) == "ninguno"
    v = {"fondo": "acero", "todos": False}
    assert f.para(v, True) == "acero" and f.para(v, False) == "ninguno"
    assert f.para({**v, "todos": True}, False) == "acero"


def test_lo_guardado_mal_vuelve_a_lo_de_fabrica_y_no_se_abre_a_nadie():
    for raro in ({"fondo": 3, "todos": 1}, {"fondo": "A;B", "todos": "si"}, [1], "x", None):
        assert f.normalizar(raro) == {"fondo": f.DE_FABRICA, "todos": False}


def test_las_direcciones_existen_y_la_de_administracion_es_de_su_dueno():
    from app.api import admin, perfil

    assert any(r.path == "/api/cuenta/fondo" and r.methods == {"GET"} for r in perfil.router.routes)
    rutas = [r for r in admin.router.routes if r.path == "/api/admin/fondo"]
    assert {m for r in rutas for m in r.methods} == {"GET", "PUT"}
    for r in rutas:
        assert admin._dueno_del_fondo in [d.call for d in r.dependant.dependencies]
