"""Las personas y los órganos que trae un documento (servicios/lista_aplicar.py). Puras, sin base; datos inventados."""
from app.servicios import directorio_contrato as contrato
from app.servicios import lista_aplicar as la

ARBOL = {1: {"id": 1, "nombre": "Hospital de Prueba", "parent_id": None}, 2: {"id": 2, "nombre": "Departamento de Emergencia y Cuidados Críticos", "parent_id": 1},
         3: {"id": 3, "nombre": "Oficina de Personal", "parent_id": 1}, 4: {"id": 4, "nombre": "Oficina de Personal", "parent_id": 2}}


def test_organo_por_nombre_sin_tildes_y_sin_adivinar():
    assert la.organo_por_nombre("DEPARTAMENTO DE EMERGENCIA Y CUIDADOS CRITICOS", ARBOL, 1)["id"] == 2
    assert la.organo_por_nombre("Oficina de Personal", ARBOL, 1) is None      # hay dos: no se elige
    assert la.organo_por_nombre("Hospital de Prueba", ARBOL, 1) is None       # la entidad no es órgano de sí misma
    assert la.organo_por_nombre("", ARBOL, 1) is None


def test_organos_nombrados_el_superior_primero_y_sin_repetir():
    fichas = [{"area": "Unidad de Telemedicina", "area_superior": "Departamento de Emergencia y Cuidados Criticos"},
              {"area": "UNIDAD DE TELEMEDICINA"}, {"area": ""}]
    organos = la.organos_nombrados(fichas, ARBOL, 1)
    assert [(o["nombre"], o["id"]) for o in organos] == [("Departamento de Emergencia y Cuidados Críticos", 2), ("Unidad de Telemedicina", None)]
    assert organos[1]["superior"].startswith("Departamento de Emergencia")
    assert [(o["que"], o["superior_id"]) for o in organos] == [("", None), ("falta", 2)]


def test_una_oficina_que_se_parece_a_otra_lo_dice():
    o = la.organos_nombrados([{"area": "Unidad de Personal"}], {1: ARBOL[1], 3: ARBOL[3]}, 1)[0]
    assert (o["que"], o["organo_id"], o["id"]) == ("parecido", 3, None)
    assert la.organos_nombrados([{"area": "Departamento de Pediatría"}], ARBOL, 1)[0]["que"] == "falta"


def test_con_dos_del_mismo_nombre_o_la_propia_entidad_no_se_propone_nada():
    assert [o["que"] for o in la.organos_nombrados([{"area": "Oficina de Personal"}, {"area": "Hospital de Prueba"}], ARBOL, 1)] == ["", ""]


def test_otro_lugar_solo_si_el_superior_no_esta_arriba():
    arbol = {**ARBOL, 5: {"id": 5, "nombre": "Servicio de Triaje", "parent_id": 4}, 6: {"id": 6, "nombre": "Oficina de Logística", "parent_id": 1}}
    def que(superior):
        return next(o for o in la.organos_nombrados([{"area": "Servicio de Triaje", "area_superior": superior}], arbol, 1) if o["nombre"] == "Servicio de Triaje")
    assert que("Departamento de Emergencia y Cuidados Críticos")["que"] == ""     # el membrete se saltó un nivel
    assert que("Oficina que nadie conoce")["que"] == ""
    lugar = que("Oficina de Logística")
    assert (lugar["que"], lugar["organo_id"], lugar["superior_id"], lugar["superior_hoy"]) == ("lugar", 5, 6, "Oficina de Personal")


def test_lo_mismo_de_dos_documentos_es_una_sola_propuesta():
    from app.servicios.conocimiento.propuestas_organos import huella

    a, b, c = (la.organos_nombrados([{"area": x}], ARBOL, 1)[0] for x in ("Unidad de Telemedicina", "UNIDAD DE TELEMEDICINA", "Unidad de Seguros"))
    assert huella(a) == huella(b) != huella(c)


def test_la_ficha_queda_en_su_organo():
    f = contrato._en_su_organo({"nombre": "Ana", "area": "Departamento de emergencia y cuidados criticos"}, ARBOL, 1)
    assert f["organo"] == "2" and f["area"] == ""
    assert contrato._en_su_organo({"area": "Unidad nueva"}, ARBOL, 1) == {"area": "Unidad nueva"}


def test_las_personas_del_documento_conservan_su_area_superior():
    f = contrato._del_documento([{"nombre": "Ana Ruiz", "area": "Unidad X", "area_superior": "Departamento Y", "otra": 1}])[0]
    assert f["nombre"] == "Ana Ruiz" and f["area_superior"] == "Departamento Y" and "otra" not in f


def test_el_numero_del_documento_no_se_lee_como_dni():
    from app.servicios.directorio_contrato import _del_documento

    assert _del_documento([{"nombre": "Rosa Quispe", "cargo": "Jefa", "documento": "Informe N° 12-2026"}])[0]["dni"] == ""
