"""«Solo para mí» en Contraseñas (2026-12-29): quién ve cada cuenta y cada ingreso visto por la extensión."""

import sys
from pathlib import Path

import pytest
from fastapi import HTTPException

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.api.contrasenas import _pendiente, cambia_visibilidad, es_de, la_gobierna, la_ve, observada_del_equipo  # noqa: E402
from app.modelos import Credencial, Usuario  # noqa: E402

ADMIN = Usuario(id=1, rol="administrador", nombre_completo="Ana Uno")
ASESOR = Usuario(id=2, rol="asesor", nombre_completo="Beto Dos")
URLS = ["https://mesa.entidad.pe/login"]


def test_la_del_equipo_la_ven_todos_y_la_privada_solo_su_dueno():
    equipo, privada = Credencial(), Credencial(privada_de=2)
    assert la_ve(equipo, ADMIN) and la_ve(equipo, ASESOR) and la_ve(equipo, None)
    assert la_ve(privada, ASESOR)
    assert not la_ve(privada, ADMIN) and not la_ve(privada, None)


def test_quien_borra_y_quien_oculta():
    assert la_gobierna(Credencial(), ADMIN) and not la_gobierna(Credencial(), ASESOR)
    assert la_gobierna(Credencial(privada_de=2), ASESOR) and not la_gobierna(Credencial(privada_de=2), ADMIN)
    assert cambia_visibilidad(Credencial(creado_por=2), ASESOR) and cambia_visibilidad(Credencial(), ADMIN)
    assert not cambia_visibilidad(Credencial(creado_por=1), ASESOR) and not cambia_visibilidad(Credencial(privada_de=2, creado_por=1), ADMIN)


def test_lo_visto_nace_oculto_salvo_en_un_sitio_del_equipo():
    assert not observada_del_equipo({"host": "personal.example"}, URLS)
    assert observada_del_equipo({"host": "mesa.entidad.pe"}, URLS)
    assert not observada_del_equipo({"host": "mesa.entidad.pe", "equipo": False}, URLS)
    assert observada_del_equipo({"host": "personal.example", "equipo": True}, URLS)


def test_de_quien_es_lo_visto():
    assert es_de({"visto_por": "Beto Dos"}, ASESOR)   # las de antes, por el nombre
    assert es_de({"visto_por": "Otro nombre", "visto_por_id": 2}, ASESOR)
    assert not es_de({"visto_por": "Beto Dos", "visto_por_id": 1}, ASESOR)


def test_una_ajena_oculta_no_existe():
    lista = [{"id": "a", "host": "personal.example", "estado": "pendiente", "visto_por_id": 2}]
    assert _pendiente(lista, "a", ASESOR, URLS) is lista[0]
    with pytest.raises(HTTPException) as e:
        _pendiente(lista, "a", ADMIN, URLS)
    assert e.value.status_code == 404
