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


# --- todos los datos, directo y campo por campo (2026-12-21, tarde) ---------------------------------------------


def test_la_ficha_completa_trae_todo_lo_que_tiene_casilla_y_no_el_dni():
    p = _persona(tratamiento="Sra.", area="Gerencia", oficina="Sede central", anexo="204", direccion="Jr. Prueba 123",
                 centro_poblado="", departamento="Ayacucho", provincia="Huamanga", distrito="Ayacucho", lugar="x",
                 notas="  Llamar por la tarde \n", etiquetas=["prensa", "Alcaldes", "prensa"], foto="directorio/fotos/p1-1a2b3c4d.jpg",
                 dni="12345678", formacion="Economista")
    f = quien_llama.ficha(p, "Municipalidad X", "MX", completa=True)
    assert (f["tratamiento"], f["area"], f["oficina"], f["anexo"]) == ("Sra.", "Gerencia", "Sede central", "204")
    assert (f["direccion"], f["localidad"], f["notas"]) == ("Jr. Prueba 123", "Ayacucho, Huamanga, Ayacucho", "Llamar por la tarde")
    assert f["etiquetas"] == ["Alcaldes", "prensa"] and f["foto"] == "p1-1a2b3c4d"
    assert "dni" not in f and "formacion" not in f
    assert "notas" not in quien_llama.ficha(p)   # la de llamadas sigue siendo lo mínimo


def test_sin_ubigeo_la_localidad_es_el_lugar_escrito():
    assert quien_llama.localidad(_persona(lugar="Comunidad de prueba", departamento="", provincia="", distrito="")) == "Comunidad de prueba"


def test_la_version_cambia_con_la_foto_y_las_notas():
    a = quien_llama.ficha(_persona(), completa=True)["v"]
    assert quien_llama.ficha(_persona(foto="directorio/fotos/p1-99999999.jpg"), completa=True)["v"] != a
    assert quien_llama.ficha(_persona(notas="Otra cosa"), completa=True)["v"] != a


def test_una_app_anterior_no_borra_lo_que_no_conoce():
    # La 0.11 no manda notas ni etiquetas: ni en lo que tenía ni en lo que quedó, así que no cambian.
    assert svc.cambios_propuestos(ANTES, {**ANTES, "cargo": "Gerenta general"}) == {"cargo": "Gerenta general"}


def test_las_notas_conservan_sus_lineas_y_las_etiquetas_no_su_orden():
    antes = {**ANTES, "notas": "Uno", "etiquetas": ["b", "a"]}
    c = svc.cambios_propuestos(antes, {**antes, "notas": "Uno\r\nDos  ", "etiquetas": ["a", "b"]})
    assert c == {"notas": "Uno\nDos"}


def test_un_cambio_de_localidad_lleva_la_direccion_entera():
    antes = {**ANTES, "direccion": "Jr. Prueba 123", "localidad": "Ayacucho, Huamanga, Ayacucho"}
    c = svc.cambios_propuestos(antes, {**antes, "localidad": "Lima, Lima, Miraflores"})
    assert c == {"localidad": "Lima, Lima, Miraflores", "direccion": "Jr. Prueba 123", "centro_poblado": ""}
    assert svc.a_campos(c, INSTS) == {"lugar": "Lima, Lima, Miraflores", "direccion": "Jr. Prueba 123", "centro_poblado": ""}


def test_a_campos_lleva_los_datos_nuevos():
    c = {"tratamiento": "Dr.", "area": "A", "oficina": "O", "anexo": "12", "notas": "N", "etiquetas": ["prensa"]}
    assert svc.a_campos(c, INSTS) == c


ACTUAL = {**ANTES, "notas": "", "etiquetas": []}


def test_entra_lo_que_solo_cambio_en_el_telefono():
    entra, choques = svc.repartir(ACTUAL, ACTUAL, {"cargo": "Gerenta general"})
    assert entra == {"cargo": "Gerenta general"} and choques == []


def test_si_en_qillqa_cambio_otro_campo_se_juntan():
    hoy = {**ACTUAL, "notas": "Lo puso otra persona"}
    entra, choques = svc.repartir(hoy, ACTUAL, {"cargo": "Gerenta general"})
    assert entra == {"cargo": "Gerenta general"} and choques == []


def test_si_los_dos_cambiaron_lo_mismo_gana_qillqa():
    hoy = {**ACTUAL, "cargo": "Subgerenta"}
    entra, choques = svc.repartir(hoy, ACTUAL, {"cargo": "Gerenta general", "notas": "Nueva"})
    assert entra == {"notas": "Nueva"} and choques == ["cargo"]


def test_lo_que_ya_esta_asi_en_qillqa_no_choca():
    hoy = {**ACTUAL, "cargo": "Gerenta general"}
    assert svc.repartir(hoy, ACTUAL, {"cargo": "Gerenta general"}) == ({}, [])


def test_el_nombre_choca_entero():
    hoy = {**ACTUAL, "apellidos": "Prueba Tres", "nombre": "Rosa Prueba Tres"}
    entra, choques = svc.repartir(hoy, ACTUAL, {"nombres": "Rosa María", "apellidos": "Prueba Uno"})
    assert entra == {} and choques == ["nombres", "apellidos"]


@pytest.mark.parametrize("admin, cuantas, recientes, directo", [
    (True, 1, 0, True), (True, 10, 0, True), (True, 11, 0, False), (True, 3, 8, False), (False, 1, 0, False)])
def test_borrar_desactiva_solo_un_administrador_y_sin_pasar_del_tope(admin, cuantas, recientes, directo):
    assert svc.bajas_directas(admin, cuantas, recientes) is directo


def test_el_alcance_contactos_abre_las_rutas_nuevas_y_nada_mas():
    for metodo, ruta in (("POST", "/api/telefono/contactos/bajas"), ("PUT", "/api/telefono/contactos/12/favorito"),
                         ("GET", "/api/telefono/contactos/12/foto"), ("PUT", "/api/telefono/contactos/12/foto"),
                         ("DELETE", "/api/telefono/contactos/12/foto")):
        assert seg.ruta_del_alcance("contactos", ruta, metodo), ruta
    assert not seg.ruta_del_alcance("contactos", "/api/directorio/personas/12/foto", "PUT")
    assert not seg.ruta_del_alcance("contactos", "/api/directorio/personas/12", "DELETE")
    assert not seg.ruta_del_alcance("contactos", "/api/telefono/contactos/12", "DELETE")


@pytest.fixture
def montado2(monkeypatch):
    m = SimpleNamespace(rol="administrador", bajas=None, favorito=None)

    async def _bajas(_sesion, usuario, lista):
        m.bajas = (usuario.id, lista)
        return {"estados": {r: "aplicada" for r, _ in lista}, "directo": True}

    async def _favorito(_sesion, usuario, pid, si):
        m.favorito = (usuario.id, pid, si)
        return {"persona_id": pid, "favorito": si}

    monkeypatch.setattr(api.svc_contactos, "bajas", _bajas)
    monkeypatch.setattr(api.svc_contactos, "favorito", _favorito)
    app = FastAPI()
    app.include_router(api.router)
    app.dependency_overrides[obtener_sesion] = lambda: None
    app.dependency_overrides[usuario_o_studio] = lambda: SimpleNamespace(id=5, rol=m.rol)
    m.cliente = TestClient(app, raise_server_exceptions=False)
    return m


def test_la_ruta_de_bajas(montado2):
    r = montado2.cliente.post("/api/telefono/contactos/bajas", json={"bajas": [{"ref": "abc:7", "persona_id": 12}]})
    assert r.status_code == 200 and r.json()["estados"] == {"abc:7": "aplicada"}
    assert montado2.bajas == (5, [("abc:7", 12)])


def test_la_ruta_de_la_estrella(montado2):
    r = montado2.cliente.put("/api/telefono/contactos/12/favorito", json={"favorito": True})
    assert r.status_code == 200 and montado2.favorito == (5, 12, True)


def test_el_invitado_no_borra_ni_marca(montado2):
    montado2.rol = "invitado"
    assert montado2.cliente.post("/api/telefono/contactos/bajas", json={"bajas": []}).status_code == 403
    assert montado2.cliente.put("/api/telefono/contactos/12/favorito", json={"favorito": True}).status_code == 403
    assert montado2.bajas is None and montado2.favorito is None


def test_la_foto_cambiada_en_qillqa_gana():
    with pytest.raises(api.HTTPException) as e:
        api._choque_de_foto(SimpleNamespace(foto="directorio/fotos/p1-22222222.jpg"), "p1-11111111")
    assert e.value.status_code == 409 and e.value.detail["foto"] == "p1-22222222"
    api._choque_de_foto(SimpleNamespace(foto="directorio/fotos/p1-11111111.jpg"), "p1-11111111")
    api._choque_de_foto(SimpleNamespace(foto=""), "")
