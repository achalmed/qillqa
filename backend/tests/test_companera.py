"""backend/tests/test_companera.py — quién ve a Qinti (servicios/companera.py), 2026-11-24. Sin base de datos.
Uso: cd backend && .venv/bin/python -m pytest -q tests/test_companera.py
"""
import os

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from app.servicios import companera as c  # noqa: E402


def test_de_fabrica_todos_y_se_apaga_por_cuenta():
    assert c.activa_para({}, 7) and c.activa_para(None, 7)
    v = c.con({}, 7, False)
    assert v == {"sin": [7]} and not c.activa_para(v, 7) and c.activa_para(v, 8)
    v = c.con(c.con(v, 9, False), 7, True)
    assert v == {"sin": [9]} and c.activa_para(v, 7)
    assert c.con(v, 9, False) == v and c.con({"sin": []}, 3, True) == {"sin": []}


def test_lo_guardado_mal_no_apaga_a_nadie():
    for raro in ({"sin": "7"}, {"sin": ["7", True, -1, 0, None]}, {"otra": 1}, [7], {"sin": {"7": 1}}):
        assert c.normalizar(raro) == {"sin": []}
    assert c.normalizar({"sin": [3, 3, 1]}) == {"sin": [1, 3]}


def test_la_cuenta_sabe_lo_suyo_y_solo_administracion_lo_cambia():
    from app.api import admin, perfil

    assert any(r.path == "/api/cuenta/qinti" and r.methods == {"GET"} for r in perfil.router.routes)
    assert "qinti" in admin.CambioUsuario.model_fields
