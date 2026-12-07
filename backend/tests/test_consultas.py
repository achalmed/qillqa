"""tests/test_consultas.py — las consultas guardadas del panel común de filtros (api/consultas.py): lo que se guarda de una
selección (solo las claves de una elección, sin las vacías) y lo que se rechaza."""
import os

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

import pytest  # noqa: E402
from pydantic import ValidationError  # noqa: E402

from app.api.consultas import Pedido, limpiar_seleccion  # noqa: E402


def test_se_guarda_solo_lo_que_filtra():
    sel = {
        "estado": {"valores": ["Activo", ""], "abierta": True},
        "pim": {"min": 0, "max": 1_000_000, "sinDato": True},
        "provincia": {"valores": []},
        "viable": {"desde": "", "sinDato": False},
        "solo_sin_dato": {"sinDato": True},
    }
    assert limpiar_seleccion(sel) == {"estado": {"valores": ["Activo", ""]}, "pim": {"min": 0, "max": 1_000_000, "sinDato": True}}


@pytest.mark.parametrize("sel", [
    {"estado": "Activo"},
    {"estado": {"valores": "Activo"}},
    {"pim": {"min": "mucho"}},
    {"pim": {"min": True}},
    {"": {"valores": ["x"]}},
    {"cui": {"codigos": [str(i) * 40 for i in range(2000)]}},
])
def test_lo_que_no_es_una_seleccion_se_rechaza(sel):
    with pytest.raises(ValueError):
        limpiar_seleccion(sel)


def test_el_pedido_valida_la_vista_y_el_nombre():
    p = Pedido(vista="oficio_varios_cui", nombre="  Activos   de Ayacucho ", seleccion={"estado": {"valores": ["Activo"]}})
    assert (p.nombre, p.compartido) == ("Activos de Ayacucho", True)
    for malo in ({"vista": "Oficio Varios", "nombre": "x"}, {"vista": "recibidos", "nombre": "   "}):
        with pytest.raises(ValidationError):
            Pedido(**malo)
