"""El DNI del contacto (2026-12-21): 8 dígitos o vacío, halla repetidos y entra por la lista pegada."""
import pytest

from app.servicios import contactos as c
from app.servicios import lista_contactos as lc
from app.servicios import repetidos


def test_validar_dni_limpia_y_rechaza_lo_que_no_es():
    assert c.validar_dni("") == ""
    assert c.validar_dni("  ") == ""
    assert c.validar_dni("1000 0001") == "10000001"
    assert c.validar_dni("10.000.001") == "10000001"
    with pytest.raises(ValueError, match="7 dígitos"):
        c.validar_dni("1000000")
    with pytest.raises(ValueError, match="9 dígitos"):
        c.validar_dni("100000011")


def test_el_mismo_dni_es_la_misma_persona_antes_que_el_nombre():
    directorio = [
        {"id": 1, "nombre": "Ana María Ejemplo Prueba", "dni": "10000001", "celular": "", "email": ""},
        {"id": 2, "nombre": "Ana", "dni": "", "celular": "911111111", "email": ""},
    ]
    indice = c.Indice(directorio)
    assert indice.buscar({"nombre": "A. Ejemplo", "dni": "10000001", "celular": "911111111"}) == (1, "dni")
    assert c.MOTIVO["dni"] == "mismo DNI"
    # Un DNI incompleto no es clave: sigue por el celular.
    assert indice.buscar({"nombre": "Otra", "dni": "1000", "celular": "911 111 111"}) == (2, "celular")


def test_repetidos_por_dni_y_la_union_lo_completa():
    fichas = [
        {"id": 7, "nombre": "Luis Alberto Muestra Ficticio", "dni": "20000002", "celular": "", "email": "", "email_alterno": "",
         "etiquetas": [], "notas": ""},
        {"id": 8, "nombre": "Luis", "dni": "20000002", "celular": "922222222", "email": "", "email_alterno": "",
         "etiquetas": [], "notas": ""},
        {"id": 9, "nombre": "Luis", "dni": "", "celular": "", "email": "", "email_alterno": "", "etiquetas": [], "notas": ""},
    ]
    assert repetidos.grupos(fichas) == [[7, 8]]
    assert repetidos.fusion({**fichas[0], "dni": ""}, [fichas[1]])["dni"] == "20000002"


def test_la_lista_pegada_trae_el_dni_y_lo_compara():
    f = lc.leer('contactos:\n  - nombres: Ana María\n    apellidos: Ejemplo Prueba\n    documento: "10000001"\n')[0]
    assert f["dni"] == "10000001"
    difs = lc.diferencias({"dni": ""}, f)
    assert {"campo": "dni", "rotulo": "DNI", "antes": "", "despues": "10000001", "tipo": "nuevo"} in difs
    assert lc.cambios({"nombres": "Ana María", "apellidos": "Ejemplo Prueba", "dni": "10000001"}, f, "completar") == {}
    assert "dni:" in lc.prompt()
