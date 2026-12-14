"""Los grupos de la vista dividida, guardados por cuenta (2026-12-13, app/api/vista.py)."""

import os

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from app.api.vista import clave_de, mas_nuevo  # noqa: E402


def test_gana_el_cambio_mas_reciente():
    assert mas_nuevo(None, 0) is True
    assert mas_nuevo({}, 5) is True
    assert mas_nuevo({"en": 10}, 11) is True
    assert mas_nuevo({"en": 10}, 10) is False
    assert mas_nuevo({"en": 10}, 3) is False


def test_la_clave_cabe_en_la_columna():
    assert clave_de(7) == "grupos_vista:7"
    assert len(clave_de(10**12)) <= 60
