"""Completar una entidad con ayuda de IA (servicios/lista_entidad.py). Puras, sin base."""
from app.servicios import lista_contactos as lc
from app.servicios import lista_entidad as le

ENTIDAD = {"id": 7, "nombre": "Instituto de Pruebas", "siglas": "IP", "url_oficial": "https://www.gob.pe/ip", "email": "", "ruc": ""}
DENTRO = {7: {"id": 7, "parent_id": None, "nombre": "Instituto de Pruebas"},
          8: {"id": 8, "parent_id": 7, "nombre": "Jefatura", "orden": 1},
          9: {"id": 9, "parent_id": 8, "nombre": "Oficina de Planes", "orden": 1},
          10: {"id": 10, "parent_id": 7, "nombre": "Agencia Adscrita", "categoria": "adscrito"},
          11: {"id": 11, "parent_id": 7, "nombre": "Oficina Cerrada", "activo": False}}


def test_el_prompt_lleva_los_organos_con_su_id_y_quien_figura():
    p = le.armar("funcionarios", ENTIDAD, DENTRO, {8: ["Ana Pérez, Jefa"]})
    assert "id 8: Jefatura (hoy figura: Ana Pérez, Jefa)" in p and "id 9: Oficina de Planes (sin nadie registrado)" in p
    assert "Agencia Adscrita" not in p and "Oficina Cerrada" not in p   # tiene su propia carga; ya no existe
    assert lc.MARCA_LISTA in p and "entidad:" not in p


def test_el_prompt_de_contacto_dice_lo_que_falta_y_lo_que_ya_esta():
    p = le.armar("contacto", ENTIDAD, DENTRO, {})
    faltan = next(x for x in p.splitlines() if x.startswith("FALTAN"))
    assert "RUC" in faltan and "Correo" in faltan and "Portal oficial" not in faltan
    assert "- Portal oficial: https://www.gob.pe/ip" in p and "contactos:" not in p


def test_la_plantilla_del_prompt_es_un_yaml_que_se_puede_leer():
    """Lo que el prompt enseña como forma tiene que abrir sin error: el asistente lo copia tal cual."""
    for que in le.QUE:
        assert isinstance(lc.abrir(le.armar(que, ENTIDAD, DENTRO, {})), dict)


YAML = """```yaml
entidad:
  Mesa de partes: https://mesa.pruebas.gob.pe
  correo: Informes@Pruebas.gob.pe
  ruc: 20123456789
  telefono: "(01) 311 1111"
  fuente: {correo: https://www.gob.pe/ip/contacto, ruc: "sin página"}
  por_confirmar: [telefono]
contactos:
  - {organo: 8, nombres: Ana, apellidos: Pérez, cargo: Jefa}
```"""


def test_lee_los_datos_de_la_entidad_y_sus_personas():
    e, personas = le.leer_todo(YAML)
    assert e and e["url_mesa_partes"] == "https://mesa.pruebas.gob.pe" and e["email"] == "informes@pruebas.gob.pe" and e["ruc"] == "20123456789"
    assert personas[0]["organo"] == "8" and personas[0]["nombre"] == "Ana Pérez"
    e, personas = le.leer_todo("entidad:\n  ruc: '20123456789'\n")
    assert e and personas == []
    assert le.leer_todo("contactos:\n  - nombre: Ana Pérez\n")[0] is None


def test_las_diferencias_dicen_lo_nuevo_lo_que_cambia_y_lo_que_no_pasa():
    e, _ = le.leer_todo(YAML)
    difs = {d["campo"]: d for d in le.diferencias({**ENTIDAD, "telefono": "(01) 222 2222"}, e)}
    assert difs["email"]["tipo"] == "nuevo" and difs["email"]["fuente"].endswith("/contacto") and not difs["email"]["confirmar"]
    assert difs["telefono"]["tipo"] == "cambia" and difs["telefono"]["confirmar"]
    assert difs["ruc"]["confirmar"] and difs["ruc"]["fuente"] == ""       # sin página oficial, queda por confirmar
    mala = le.leer_entidad({"entidad": {"ruc": "123", "url_oficial": "www.x.pe"}})
    assert {d["campo"]: bool(d["problema"]) for d in le.diferencias({}, mala)} == {"ruc": True, "url_oficial": True}


def test_un_dato_igual_o_vacio_no_cuenta():
    e = le.leer_entidad({"entidad": {"url_oficial": "https://www.gob.pe/ip/", "email": ""}})
    assert le.diferencias(ENTIDAD, e) == []


def test_la_procedencia_reemplaza_solo_la_del_dato_que_cambia():
    previa = [{"campo": "email", "url": "a", "fecha": "2026-01-01", "confirmar": True}, {"campo": "ruc", "url": "b", "fecha": "2026-01-01", "confirmar": False}]
    r = le.con_procedencia(previa, [{"campo": "email", "fuente": "c", "confirmar": False}], "2026-12-25")
    assert [(x["campo"], x["url"]) for x in r] == [("ruc", "b"), ("email", "c")]
