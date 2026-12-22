"""backend/tests/test_contactos_telefono.py — el Directorio en los contactos del teléfono, en los dos sentidos (2026-12-21;
servicios/contactos_telefono.py): la ficha completa, lo que se propone, cómo se traduce a la ficha del Directorio, los alcances
«contactos» y «agenda» y las rutas. Los nombres y los números son inventados; contra una base de verdad se probó en una instancia
aislada."""
import os
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from fastapi import FastAPI  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app import seguridad as seg  # noqa: E402
from app.api import telefono as api  # noqa: E402
from app.db import obtener_sesion  # noqa: E402
from app.seguridad import usuario_o_studio  # noqa: E402
from app.servicios import contactos_telefono as svc  # noqa: E402
from app.servicios import quien_llama  # noqa: E402

AHORA = datetime(2026, 12, 21, 15, 0, tzinfo=timezone.utc)


def _persona(id=1, **resto):
    datos = dict(id=id, nombre="Rosa Prueba Uno", nombres="Rosa", apellidos="Prueba Uno", cargo="Gerenta", celular="911111111",
                 celular2="", telefono="", email="rosa@ejemplo.gob.pe", email_alterno="", activo=True, unido_a=None, organizacion="",
                 organizacion_siglas="", organizacion_cargo="", actualizado_en=AHORA - timedelta(days=30))
    return SimpleNamespace(**{**datos, **resto})


# --- la ficha completa ------------------------------------------------------------------------------------------


def test_la_ficha_completa_trae_nombres_apellidos_correos_y_la_institucion_entera():
    largo = "Gobierno Regional de una Región con un Nombre Bastante Largo"
    f = quien_llama.ficha(_persona(), largo, "GRX", completa=True)
    assert f["institucion"] == largo and f["nombres"] == "Rosa" and f["apellidos"] == "Prueba Uno"
    assert f["correos"] == ["rosa@ejemplo.gob.pe"] and f["telefonos"] == ["+51911111111"]
    assert quien_llama.ficha(_persona(), largo, "GRX")["institucion"] == "GRX"   # la de llamadas no cambia


def test_en_los_contactos_basta_un_correo_y_en_llamadas_no():
    sin_tel = _persona(celular="")
    assert quien_llama.ficha(sin_tel, completa=True)["telefonos"] == []
    assert quien_llama.ficha(sin_tel) is None


def test_la_ficha_de_llamadas_no_lleva_correos():
    assert "correos" not in quien_llama.ficha(_persona())


def test_los_correos_se_limpian_y_no_se_repiten():
    assert quien_llama.correos("Rosa@Ejemplo.gob.pe; rosa@ejemplo.gob.pe", "no es correo", "otra@x.pe") == ["rosa@ejemplo.gob.pe", "otra@x.pe"]


# --- lo que se propone ------------------------------------------------------------------------------------------

ANTES = {"nombres": "Rosa", "apellidos": "Prueba Uno", "nombre": "Rosa Prueba Uno", "cargo": "Gerenta", "institucion": "Municipalidad X",
         "telefonos": ["+51911111111"], "correos": ["rosa@ejemplo.gob.pe"]}


def test_una_correccion_lleva_solo_lo_que_cambio():
    ahora = {**ANTES, "cargo": "Gerenta general", "telefonos": ["+51911111111", "922 222 222"]}
    assert svc.cambios_propuestos(ANTES, ahora) == {"cargo": "Gerenta general", "telefonos": ["+51911111111", "+51922222222"]}


def test_sin_cambios_no_hay_nada_que_proponer():
    assert svc.cambios_propuestos(ANTES, {**ANTES, "cargo": " Gerenta "}) == {}


def test_un_cambio_de_apellido_lleva_nombres_y_apellidos_y_no_el_nombre():
    c = svc.cambios_propuestos(ANTES, {**ANTES, "apellidos": "Prueba Dos", "nombre": "Rosa Prueba Dos"})
    assert c == {"nombres": "Rosa", "apellidos": "Prueba Dos"}


def test_un_contacto_nuevo_lleva_todo_lo_que_tiene():
    c = svc.cambios_propuestos(None, {"nombres": "Luis", "apellidos": "Nuevo", "telefonos": ["987 654 321"], "correos": []})
    assert c == {"nombres": "Luis", "apellidos": "Nuevo", "nombre": "Luis Nuevo", "telefonos": ["+51987654321"]}


def test_un_numero_que_no_se_lee_va_tal_cual_para_quien_revisa():
    assert svc.cambios_propuestos(None, {"nombre": "X", "telefonos": ["123"]})["telefonos"] == ["123"]


# --- a la ficha del Directorio ----------------------------------------------------------------------------------

INSTS = svc.mapa_instituciones([(4, "Municipalidad X", "MX"), (5, "Otra Entidad", "OE"), (6, "Tercera", "OE")])


def test_la_sigla_de_dos_instituciones_no_vale():
    assert INSTS == {"municipalidad x": 4, "mx": 4, "otra entidad": 5, "tercera": 6}


def test_la_institucion_conocida_va_por_su_id_y_la_otra_como_organizacion():
    assert svc.a_campos({"institucion": "mx"}, INSTS) == {"institucion_id": 4, "organizacion": ""}
    assert svc.a_campos({"institucion": "Sindicato Y"}, INSTS) == {"institucion_id": None, "organizacion": "Sindicato Y"}


def test_los_telefonos_se_reparten_en_celulares_y_fijo():
    c = svc.a_campos({"telefonos": ["+51911111111", "+5166300000", "+51922222222", "+15551234567"]}, INSTS)
    assert c == {"celular": "911111111", "celular2": "922222222", "telefono": "066300000"}


def test_los_correos_van_al_principal_y_al_alterno():
    assert svc.a_campos({"correos": ["a@x.pe", "b@x.pe"]}, INSTS) == {"email": "a@x.pe", "email_alterno": "b@x.pe"}
    assert svc.a_campos({"correos": []}, INSTS) == {"email": "", "email_alterno": ""}


def test_el_nombre_va_por_nombres_y_apellidos_si_vienen():
    assert svc.a_campos({"nombres": "Luis", "apellidos": "Nuevo", "nombre": "Luis Nuevo"}, INSTS) == {"nombres": "Luis", "apellidos": "Nuevo"}
    assert svc.a_campos({"nombre": "Luis Nuevo"}, INSTS) == {"nombre": "Luis Nuevo"}


@pytest.mark.parametrize("ref, vale", [("a1b2-c3:42", True), ("x:1", True), ("sin-id", False), ("a/b:1", False), ("a:1:2", False)])
def test_la_referencia_del_telefono(ref, vale):
    assert bool(svc.REF.fullmatch(ref)) is vale


# --- los alcances -----------------------------------------------------------------------------------------------


def test_el_alcance_contactos_abre_solo_sus_dos_rutas():
    assert seg.ruta_del_alcance("contactos", "/api/telefono/contactos", "GET")
    assert seg.ruta_del_alcance("contactos", "/api/telefono/contactos/propuestas", "POST")
    assert not seg.ruta_del_alcance("contactos", "/api/telefono/contactos/propuestas", "GET")
    assert not seg.ruta_del_alcance("contactos", "/api/directorio/personas", "POST")
    assert not seg.ruta_del_alcance("contactos", "/api/directorio/propuestas/1/aceptar", "POST")


def test_el_alcance_agenda_abre_solo_las_rutas_del_telefono():
    assert seg.ruta_del_alcance("agenda", "/api/agenda/telefono", "GET")
    assert seg.ruta_del_alcance("agenda", "/api/agenda/telefono", "POST")
    assert seg.ruta_del_alcance("agenda", "/api/agenda/telefono/12:2026-12-25", "DELETE")
    assert seg.ruta_del_alcance("agenda", "/api/agenda/telefono/12", "PUT")
    assert not seg.ruta_del_alcance("agenda", "/api/agenda/eventos/12", "PUT")
    assert not seg.ruta_del_alcance("agenda", "/api/agenda/telefono/12/otra", "PUT")


def test_los_dos_se_piden_por_codigo_y_escriben():
    for alcance in ("contactos", "agenda"):
        assert alcance in seg.ALCANCES_TELEFONO and alcance not in seg.LECTURA_TELEFONO and alcance in seg.DONDE_VALE_STUDIO


# --- las rutas --------------------------------------------------------------------------------------------------


@pytest.fixture
def montado(monkeypatch):
    m = SimpleNamespace(rol="editor", leido="nada", propuesto=None)

    async def _leer(_sesion, usuario, desde=None):
        m.leido = desde
        r = quien_llama.respuesta([(_persona(1), "Municipalidad X", "MX", None)], AHORA, desde, completa=True)
        return {**r, "propuestas": []}

    async def _proponer(_sesion, usuario, ref, persona_id, antes, ahora):
        m.propuesto = (usuario.id, ref, persona_id, antes, ahora)
        return {"id": 3, "ref": ref, "estado": "por_revisar"}

    monkeypatch.setattr(api.svc_contactos, "leer", _leer)
    monkeypatch.setattr(api.svc_contactos, "proponer", _proponer)
    app = FastAPI()
    app.include_router(api.router)
    app.dependency_overrides[obtener_sesion] = lambda: None
    app.dependency_overrides[usuario_o_studio] = lambda: SimpleNamespace(id=5, rol=m.rol)
    m.cliente = TestClient(app, raise_server_exceptions=False)
    return m


def test_la_ruta_lee_el_directorio_completo(montado):
    r = montado.cliente.get("/api/telefono/contactos").json()
    assert montado.leido is None and r["fichas"][0]["correos"] == ["rosa@ejemplo.gob.pe"] and r["propuestas"] == []


def test_la_ruta_deja_la_propuesta(montado):
    cuerpo = {"ref": "abc:7", "persona_id": None, "ahora": {"nombre": "Luis Nuevo"}}
    r = montado.cliente.post("/api/telefono/contactos/propuestas", json=cuerpo)
    assert r.status_code == 200 and r.json()["estado"] == "por_revisar"
    assert montado.propuesto == (5, "abc:7", None, None, {"nombre": "Luis Nuevo"})


def test_la_cuenta_de_invitado_no_lee_ni_propone(montado):
    montado.rol = "invitado"
    assert montado.cliente.get("/api/telefono/contactos").status_code == 403
    assert montado.cliente.post("/api/telefono/contactos/propuestas", json={"ref": "a:1", "ahora": {}}).status_code == 403
    assert montado.leido == "nada" and montado.propuesto is None
