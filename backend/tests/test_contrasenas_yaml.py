"""Subir accesos desde un YAML (servicios/contrasenas_yaml.py, 2026-12-29). Todos los datos son inventados."""

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.servicios import contrasenas_yaml as cy  # noqa: E402

DIFICIL = "+Ab3H\"&k!Q-#7'%"


def _yaml(*filas: str) -> str:
    return "accesos:\n" + "\n".join(filas)


def _fila(clave: str, **campos: str) -> str:
    lineas = [f'{k}: "{v}"' for k, v in campos.items()] + ["clave: |-", f"  {clave}"]
    return "  - " + "\n    ".join(lineas)


def _cuentas() -> list[dict]:
    return [
        {"ref": "1", "nombre": "Ministerio Uno (MUNO)", "url": "https://mesa.uno.gob.pe", "ingresos": [{"id": "a", "usuario": "11112222", "clave": ""}]},
        {"ref": "2", "nombre": "Correo", "url": "https://correo.dos.pe", "ingresos": [
            {"id": "b", "usuario": "Ana@dos.pe", "clave": "vieja"}, {"id": "c", "usuario": "beto@dos.pe", "clave": None}]},
        {"ref": "3", "nombre": "Instituto Tres (ITRES)", "url": "", "ingresos": [{"id": "d", "usuario": "11112222", "clave": ""}]},
    ]


@pytest.mark.parametrize("clave", [DIFICIL, "0123", "on", "null", "'x9P: #a!!", "a\\b", "{x}", "- x", "Punto.", "a```b"])
def test_la_clave_llega_tal_cual(clave):
    assert cy.leer(_yaml(_fila(clave, usuario="11112222")))[0]["clave"] == clave


def test_lee_la_respuesta_de_una_ia_con_cerca_y_texto_alrededor():
    filas = cy.leer("Aquí está:\n```yaml\n" + _yaml(_fila(DIFICIL, id="1", nombre="X", usuario="u")) + "\n```\nListo.")
    assert filas == [{"id": "1", "nombre": "X", "url": "", "usuario": "u", "clave": DIFICIL, "categoria": "", "notas": "", "por_confirmar": []}]


def test_el_error_no_cita_lo_pegado():
    with pytest.raises(ValueError) as e:
        cy.leer('accesos:\n  - usuario: "u"\n    clave: "secreto"x"\n')
    assert "secreto" not in str(e.value) and "línea 3" in str(e.value)
    assert e.value.__suppress_context__


@pytest.mark.parametrize("texto", ["", "hola", "accesos: []", "accesos:\n  - 5"])
def test_lo_que_no_es_una_lista_se_rechaza(texto):
    with pytest.raises(ValueError):
        cy.leer(texto)


def test_la_plantilla_trae_solo_lo_que_falta_y_vuelve_a_entrar():
    cuentas = [{"id": 7, "nombre": 'Sitio "raro"', "url": "", "ingresos": [
        {"usuario": "u1", "tiene_clave": False}, {"usuario": "u2", "tiene_clave": True}]}]
    texto = cy.plantilla(cuentas)
    assert "u2" not in texto
    assert cy.leer(texto)[0] | {"notas": ""} == {"id": "7", "nombre": 'Sitio "raro"', "url": "", "usuario": "u1", "clave": "",
                                                  "categoria": "", "notas": "", "por_confirmar": []}
    assert cy.leer(texto.replace(cy.POR_LLENAR, DIFICIL))[0]["clave"] == DIFICIL


def test_el_prompt_no_lleva_usuarios_ni_claves():
    p = cy.prompt([{"id": 7, "nombre": "Sitio", "url": "https://www.sitio.pe/x", "ingresos": [{"usuario": "SECRETO", "tiene_clave": True}]}])
    assert "- 7: Sitio · sitio.pe" in p and "SECRETO" not in p and cy.MARCA_MENSAJES in p


def _plan(*filas: str) -> list[dict]:
    return cy.planear(cy.leer(_yaml(*filas)), _cuentas())


def test_cada_accion():
    plan = _plan(
        _fila("k1", id="1", usuario="11112222"),                     # estaba sin clave
        _fila("k2", url="correo.dos.pe/login", usuario="ana@DOS.pe"),  # tenía otra
        _fila("k3", id="2", usuario="beto@dos.pe"),                  # no se pudo descifrar: se avisa como reemplazo
        _fila("k4", id="2", usuario="caro@dos.pe"),                  # otra forma de ingreso
        _fila("k5", nombre="Nuevo", url="https://nuevo.pe", usuario="x"),
        _fila("k6", nombre="ITRES", usuario="11112222"),             # por su sigla
    )
    assert [p["accion"] for p in plan] == ["poner", "reemplazar", "reemplazar", "agregar", "crear", "poner"]
    assert [p["ref"] for p in plan] == ["1", "2", "2", "2", "n4", "3"]
    assert not any(k in str(plan) for k in ("k1", "k2", "k3", "k4", "k5", "k6", "vieja"))


def test_la_misma_clave_no_se_toca_y_un_repetido_distinto_se_avisa():
    plan = _plan(_fila("vieja", id="2", usuario="ana@dos.pe"), _fila("k", id="1", usuario="11112222"),
                 _fila("k", id="1", usuario="11112222"), _fila("otra", id="1", usuario="11112222"))
    assert [p["accion"] for p in plan] == ["igual", "poner", "igual", "problema"]


def test_dos_usuarios_de_un_sitio_nuevo_son_una_cuenta():
    plan = _plan(_fila("k1", url="https://nuevo.pe", usuario="a"), _fila("k2", url="https://nuevo.pe", usuario="b"))
    assert [(p["accion"], p["ref"]) for p in plan] == [("crear", "n0"), ("agregar", "n0")]


def test_sin_usuario():
    plan = _plan(_fila("k", id="1"), _fila("k", id="2"), _fila("k", nombre="Nuevo"))
    assert [p["accion"] for p in plan] == ["poner", "problema", "crear"]
    assert plan[0]["usuario"] == "11112222" and plan[0]["avisos"] and plan[2]["avisos"]


def test_un_id_que_no_cuadra_con_el_sitio_se_avisa():
    assert "otro.pe" in _plan(_fila("k", id="1", url="https://otro.pe", usuario="11112222"))[0]["avisos"][0]


def test_una_direccion_que_no_es_web_no_entra():
    assert _plan(_fila("k", nombre="X", url="javascript:alert(1)"))[0]["accion"] == "problema"
    assert _plan(_fila("k", nombre="X", url="equipo.local:8080"))[0]["url"] == "https://equipo.local:8080"


def test_sin_clave_no_se_sube():
    assert _plan('  - id: "1"\n    usuario: "11112222"')[0]["accion"] == "sin_clave"
