"""backend/tests/test_quien_llama.py — el Directorio para saber quién llama (2026-12-21, Fase 13, M2; servicios/quien_llama.py):
los teléfonos en formato internacional, lo mínimo de cada ficha, las diferencias con sus bajas y quién puede leerlo. Los nombres y
los números son inventados; contra una base de verdad se probó en una instancia aislada."""
import os
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from fastapi import FastAPI  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.api import telefono as api  # noqa: E402
from app.db import obtener_sesion  # noqa: E402
from app.seguridad import usuario_o_studio  # noqa: E402
from app.servicios import quien_llama as svc  # noqa: E402

AHORA = datetime(2026, 12, 21, 15, 0, tzinfo=timezone.utc)
ANTES = AHORA - timedelta(days=3)


def _persona(id=1, **resto):
    datos = dict(id=id, nombre="Rosa Prueba Uno", cargo="Gerenta", celular="911111111", celular2="", telefono="", activo=True, unido_a=None,
                 organizacion="", organizacion_siglas="", organizacion_cargo="", actualizado_en=AHORA - timedelta(days=30))
    return SimpleNamespace(**{**datos, **resto})


def _fila(p, institucion="Entidad de Prueba", siglas="EP", cambio=None):
    return (p, institucion, siglas, cambio)


# --- los teléfonos ---------------------------------------------------------------------------------------------
@pytest.mark.parametrize("escrito, salen", [
    ("911111111", ["+51911111111"]),
    ("911 111 111", ["+51911111111"]),
    ("+51 911-111-111", ["+51911111111"]),
    ("0051911111111", ["+51911111111"]),
    ("51911111111", ["+51911111111"]),
    ("(01) 300-0000", ["+5113000000"]),
    ("3000000", ["+5113000000"]),                       # siete cifras: solo en Lima y Callao
    ("(066) 300000", ["+5166300000"]),
    ("066 - 300000", ["+5166300000"]),
    ("66300000", ["+5166300000"]),
    ("5166300000", ["+5166300000"]),
    ("+51 066 300000", ["+5166300000"]),
    ("+1 555 010 0000", ["+15550100000"]),
    ("(01) 300-0000 anexo 7400, 7401", ["+5113000000"]),
    ("(066) 300000  12", ["+5166300000"]),                              # el anexo, ya sin su palabra, como lo guarda el Directorio
    ("(01) 300-0000  7400 7401", ["+5113000000"]),
    ("911111111922222222", ["+51911111111", "+51922222222"]),          # pegados
    ("911111111 / 922222222", ["+51911111111", "+51922222222"]),
    ("911111111 y 066 300000", ["+51911111111", "+5166300000"]),
])
def test_un_telefono_sale_en_formato_internacional(escrito, salen):
    assert svc.telefonos(escrito) == salen


@pytest.mark.parametrize("malo", ["", None, "300000", "90000000", "9111111112", "anexo 3702", "sin teléfono", "0800 12345", "099 300000",
                                  "000000000", "90000000190000000", "+0 911111111", "+51 12", "911111111 23", "300000  12"])
def test_el_que_no_se_lee_con_certeza_no_sale(malo):
    assert svc.telefonos(malo) == []


def test_los_repetidos_de_una_ficha_salen_una_vez():
    assert svc.telefonos("911111111", "+51 911 111 111", "0051911111111") == ["+51911111111"]


# --- la ficha --------------------------------------------------------------------------------------------------
def test_la_ficha_trae_solo_lo_minimo():
    f = svc.ficha(_persona(nombre="  Rosa   Prueba Uno "), "Entidad de Prueba", "EP")
    assert set(f) == {"id", "v", "nombre", "cargo", "institucion", "telefonos"}
    assert (f["nombre"], f["cargo"], f["institucion"], f["telefonos"]) == ("Rosa Prueba Uno", "Gerenta", "Entidad de Prueba", ["+51911111111"])


def test_una_institucion_larga_va_con_sus_siglas_y_sin_institucion_va_la_organizacion():
    larga = "Dirección Regional de Asuntos Inventados para las Pruebas"
    assert svc.ficha(_persona(), larga, "DRAIP")["institucion"] == "DRAIP"
    assert svc.ficha(_persona(), larga, "")["institucion"] == larga
    f = svc.ficha(_persona(cargo="", organizacion="Junta de Prueba", organizacion_cargo="Presidenta"), None, None)
    assert (f["cargo"], f["institucion"]) == ("Presidenta", "Junta de Prueba")


@pytest.mark.parametrize("cambio", [{"activo": False}, {"unido_a": 7}, {"celular": ""}, {"celular": "12"}, {"nombre": "  "}])
def test_quien_no_esta_vigente_o_no_tiene_telefono_no_sale(cambio):
    assert svc.ficha(_persona(**cambio), "Entidad", "") is None


# --- las diferencias -------------------------------------------------------------------------------------------
def _aplicar(copia: dict, r: dict) -> dict:
    """Lo que hace la app con una respuesta (chaski, `Directorio.aplicar`)."""
    copia = {} if r["completo"] else dict(copia)
    for i in r["bajas"]:
        copia.pop(i, None)
    copia.update({f["id"]: f for f in r["fichas"]})
    return copia


def test_la_primera_vez_van_todas_y_despues_solo_lo_que_cambio():
    filas = [_fila(_persona(1)), _fila(_persona(2, celular="922222222")), _fila(_persona(3, celular="933333333")),
             _fila(_persona(4, celular="944444444"))]
    primera = svc.respuesta(filas, ANTES)
    copia = _aplicar({}, primera)
    assert primera["completo"] and sorted(copia) == [1, 2, 3, 4] and primera["bajas"] == []

    ayer = AHORA - timedelta(days=1)
    filas = [_fila(_persona(1)),                                                            # igual
             _fila(_persona(2, celular="922222222", cargo="Alcaldesa", actualizado_en=ayer)),   # cambió de cargo
             _fila(_persona(3, celular="933333333", activo=False, actualizado_en=ayer)),        # salió (relevo)
             _fila(_persona(4, celular="", actualizado_en=ayer)),                               # se quedó sin teléfono
             _fila(_persona(5, celular="933333333", nombre="Luis Prueba", actualizado_en=ayer))]   # entró, con el mismo teléfono
    r = svc.respuesta(filas, AHORA, datetime.fromisoformat(primera["marca"]))
    assert not r["completo"] and [f["id"] for f in r["fichas"]] == [2, 5] and r["bajas"] == [3, 4] and r["total"] == 3
    copia = _aplicar(copia, r)
    assert sorted(copia) == [1, 2, 5] and copia[2]["cargo"] == "Alcaldesa"
    assert svc.huella(list(copia.values())) == r["huella"]


def test_si_cambia_el_nombre_de_la_institucion_van_sus_personas():
    filas = [_fila(_persona(1), "Entidad con otro nombre", "", AHORA - timedelta(hours=1)), _fila(_persona(2), cambio=ANTES - timedelta(days=9))]
    assert [f["id"] for f in svc.respuesta(filas, AHORA, ANTES)["fichas"]] == [1]


def test_un_cambio_confirmado_tarde_no_se_pierde():
    """La fecha es la del inicio de la transacción: la que empezó antes de la marca y se confirmó después entra en la siguiente."""
    fila = _fila(_persona(1, actualizado_en=ANTES - timedelta(minutes=2)))
    assert [f["id"] for f in svc.respuesta([fila], AHORA, ANTES)["fichas"]] == [1]


def test_lo_que_se_borra_o_cambia_sin_mover_su_fecha_se_nota_en_la_huella():
    antes = svc.respuesta([_fila(_persona(1)), _fila(_persona(2))], ANTES)
    copia = _aplicar({}, antes)
    r = svc.respuesta([_fila(_persona(1))], AHORA, ANTES)                       # la 2, borrada de la tabla
    assert r["fichas"] == [] and r["bajas"] == [] and svc.huella(list(_aplicar(copia, r).values())) != r["huella"]
    r = svc.respuesta([_fila(_persona(1, cargo="Otra")), _fila(_persona(2))], AHORA, ANTES)
    assert svc.huella(list(_aplicar(copia, r).values())) != r["huella"]


def test_una_marca_imposible_trae_todo():
    assert svc.respuesta([_fila(_persona(1))], AHORA, AHORA + timedelta(days=1))["completo"]
    assert not svc.respuesta([_fila(_persona(1))], AHORA, ANTES.replace(tzinfo=None))["completo"]


def test_la_huella_es_la_misma_que_calcula_la_app():
    """El mismo caso está en chaski (`DirectorioTest`): si una cambia, cambia la otra."""
    assert svc.huella([{"id": 10, "v": "bb"}, {"id": 2, "v": "aa"}]) == "a9ddba2535f74635a8dfd8f69ce38741c8f83974f960779ad49bbec41a8fae3d"
    assert svc.huella([]) == "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"


# --- la ruta ---------------------------------------------------------------------------------------------------
@pytest.fixture
def montado(monkeypatch):
    m = SimpleNamespace(rol="editor", pedido="nada")

    async def _leer(_sesion, desde=None):
        m.pedido = desde
        return svc.respuesta([_fila(_persona(1))], AHORA, desde)

    monkeypatch.setattr(api.svc_quien_llama, "leer", _leer)
    app = FastAPI()
    app.include_router(api.router)
    app.dependency_overrides[obtener_sesion] = lambda: None
    app.dependency_overrides[usuario_o_studio] = lambda: SimpleNamespace(id=5, rol=m.rol)
    m.app, m.cliente = app, TestClient(app, raise_server_exceptions=False)
    return m


def test_la_ruta_lee_todo_y_por_diferencias(montado):
    r = montado.cliente.get("/api/telefono/directorio").json()
    assert montado.pedido is None and r["completo"] and len(r["fichas"]) == 1
    r = montado.cliente.get("/api/telefono/directorio", params={"desde": r["marca"]}).json()
    assert montado.pedido == AHORA and not r["completo"] and r["fichas"] == []
    assert montado.cliente.get("/api/telefono/directorio", params={"desde": "ayer"}).status_code == 422


def test_la_cuenta_de_invitado_no_se_lleva_el_directorio(montado):
    montado.rol = "invitado"
    assert montado.cliente.get("/api/telefono/directorio").status_code == 403 and montado.pedido == "nada"


def test_sin_sesion_no_hay_directorio(montado):
    del montado.app.dependency_overrides[usuario_o_studio]
    assert montado.cliente.get("/api/telefono/directorio").status_code == 401
