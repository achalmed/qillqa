"""Novedades de las fuentes oficiales (servicios/conocimiento/novedades.py). Puras: ni base ni red."""
from datetime import date

import pytest

from app.servicios import lista_contactos as lc
from app.servicios.conocimiento import novedades as nv


@pytest.mark.parametrize("url, pagina", [
    ("https://www.gob.pe/minsa", "minsa"), ("https://www.gob.pe/institucion/unah", "unah"),
    ("https://www.gob.pe/institucion/regionhuanuco/institucional", "regionhuanuco"),
    ("https://www.bcrp.gob.pe", ""), ("https://www.gob.pe/", ""), ("", ""),
])
def test_la_pagina_de_una_entidad_en_gobpe(url, pagina):
    assert nv.pagina_de(url) == pagina


TARJETA = '<a class="x" href="/institucion/ip/funcionarios/1-a"><h3 class="t">{}</h3></a><p>{} </p><div>otro</div>'
PAGINA = TARJETA.format("Ana P&eacute;rez Rojas", "Jefa de la Oficina de Planes") + TARJETA.format("Luis Soto Vega", "Gerente General") + TARJETA.format("Sin Cargo Alguno", "")
DATOS = {"officials": [
    {"name": "Ana Pérez Rojas", "num_document": "12345678", "started_at": "2026-07-28", "ended_at": None, "email": "APerez@ip.gob.pe", "phone1": "219-7000",
     "annex1": "12", "resolution": "Resolución 1-2026", "biography": "<div>Larga</div>"},
    {"name": "Luis Soto Vega", "num_document": "87654321", "started_at": "2020-01-01", "ended_at": "2021-01-01"}]}


def test_de_la_pagina_sale_el_cargo_y_nunca_el_dni_ni_la_biografia():
    r = nv.leer_funcionarios(PAGINA, DATOS)
    assert [x["cargo"] for x in r] == ["Jefa de la Oficina de Planes", "Gerente General"]
    assert r[0]["desde"] == "2026-07-28" and r[0]["email"] == "aperez@ip.gob.pe"
    assert r[1]["desde"] == ""                       # su dato era de un periodo que ya terminó
    assert "12345678" not in str(r) and "Larga" not in str(r)


def test_la_misma_persona_con_un_nombre_mas_corto():
    assert nv.misma_persona("Luis Galarreta Velarde", "Luis Fernando GALARRETA Velarde")
    assert not nv.misma_persona("Luis Soto", "Luis Soto Vega")
    assert not nv.misma_persona("Ana Pérez Rojas", "Ana Pérez Ríos")


def test_cotejar_separa_a_los_nuevos_y_no_acusa_a_quien_la_pagina_no_nombra():
    r = nv.cotejar(nv.leer_funcionarios(PAGINA, DATOS), [{"id": 1, "nombre": "Ana María Pérez Rojas"}, {"id": 2, "nombre": "Otra Persona Más"}])
    assert [x["nombre"] for x in r["nuevos"]] == ["Luis Soto Vega"] and r["comprobados"] == [1]


ORGANOS = [{"id": 5, "nombre": "Oficina de Planes"}, {"id": 6, "nombre": "Oficina de Planes y Presupuesto"}, {"id": 7, "nombre": "Archivo Central"}, {"id": 8, "nombre": "Archivo Central"}]


def test_el_organo_sale_del_cargo_y_un_empate_no_se_adivina():
    assert nv.organo_del_cargo("Jefa de la Oficina de Planes", ORGANOS) == 5
    assert nv.organo_del_cargo("Jefe de la Oficina de Planes y Presupuesto", ORGANOS) == 6
    assert nv.organo_del_cargo("Jefe del Archivo Central", ORGANOS) is None


def test_lo_nuevo_viaja_en_el_mismo_yaml_que_se_pega_a_mano():
    filas = lc.leer(nv.yaml_de(nv.leer_funcionarios(PAGINA, DATOS), ORGANOS, "https://www.gob.pe/institucion/ip/funcionarios", 9))
    assert [f["organo"] for f in filas] == ["5", "9"] and filas[0]["nombre"] == "Ana Pérez Rojas"
    assert "Resolución 1-2026" in filas[0]["notas"] and filas[0]["fuente"].endswith("/funcionarios")


@pytest.mark.parametrize("titulo, asunto", [
    ("Resolución Suprema N.° 048-2026-EM: Designan Viceministro de Electricidad del Ministerio de Energía y Minas", "funcionarios"),
    ("Resolución N.° 541-2026-CG: Dan por terminada la designación de Jefa del Órgano de Control Institucional del INEN", "funcionarios"),
    ("Resolución N.° 3743-2026-MP-FN: Aceptan renuncia de fiscal adjunta provincial provisional", ""),
    ("Resolución Ministerial N.° 732-2026-RE: Designan representantes titular y alterno de la APCI", ""),
    ("Resolución Ministerial N.° 385-2026-TR: Crean el Grupo de Trabajo encargado de elaborar una propuesta", ""),
    ("Resolución Ministerial N.° 1110-2026/MINSA: Aprueban la Sección Segunda del Reglamento de Organización y Funciones del Ministerio de Salud", "rof"),
    ("Resolución N.° 000123-2026-INACAL/PE: Formalizan acuerdo del Consejo Directivo del INACAL que aprueba el Plan Operativo Institucional (POI) 2027", "poi"),
    ("Resolución N.° 0697-2026/SEL-INDECOPI: Declaran barreras burocráticas ilegales requisitos del Texto Único de Procedimientos Administrativos", ""),
    ("Ordenanza N.° 016-2026-GRA/CR: Aprueban el Cuadro para Asignación de Personal Provisional de la Dirección Regional", "cap"),
    ("Decreto Supremo N.° 1-2026-EF: Aprueban un crédito suplementario", ""),
    ("Resolución Suprema N.° 206-2026-RE: Dan por terminadas las funciones de Cónsul General del Perú en Córdoba", ""),
    ("Resolución N.° 326-2026-MIGRACIONES: Designan Auxiliar Coactivo de la Unidad de Contabilidad", ""),
])
def test_que_dato_toca_cada_norma(titulo, asunto):
    assert nv.asunto_de(titulo) == asunto


ENT = [{"id": 1, "nombre": "Ministerio de Salud", "siglas": "MINSA"}, {"id": 2, "nombre": "Instituto Nacional de Calidad", "siglas": "INACAL"},
       {"id": 3, "nombre": "Ministerio de la Producción", "siglas": "PRODUCE"}, {"id": 4, "nombre": "Presidencia del Consejo de Ministros", "siglas": "PCM"},
       {"id": 5, "nombre": "Municipalidad Provincial de Huanta", "siglas": "MPH"}, {"id": 6, "nombre": "Municipalidad Provincial de Huamanga", "siglas": "MPH"},
       {"id": 7, "nombre": "Instituto Nacional de Enfermedades Neoplásicas", "siglas": "INEN"}]


@pytest.mark.parametrize("titulo, sector, esperada", [
    ("Resolución Ministerial N.° 1079-2026/MINSA: Designan Ejecutivo Adjunto", "SALUD", 1),
    ("Resolución N.° 000123-2026-INACAL/PE: Aprueban el POI 2027 del Instituto Nacional de Calidad", "PRODUCE", 2),   # no el sector: el que nombra
    ("Resolución N.° 541-2026-CG: Dan por terminada la designación de Jefa del Instituto Nacional de Enfermedades Neoplásicas", "CONTRALORÍA GENERAL", 7),
    ("Resolución Ministerial N.° 9-2026: Designan Secretario General", "PRESIDENCIA DEL CONSEJO DE MINISTROS", 4),
    ("Ordenanza N.° 1-2026: Aprueban el TUPA de la Municipalidad Provincial de Ilo", "SALUD", None),                  # la nombra y no está
    ("Ordenanza N.° 2-2026: Aprueban el TUPA de la Municipalidad Provincial de Huanta", "MUNICIPALIDADES", 5),
    ("Resolución N.° 3-2026: Designan Gerente", "", None),
])
def test_de_que_entidad_habla_una_norma(titulo, sector, esperada):
    assert nv.entidad_de(titulo, sector, ENT) == esperada


def test_solo_salen_las_normas_que_tocan_a_una_entidad_del_directorio():
    r = nv.de_normas([{"titulo": "Resolución Ministerial N.° 1-2026/MINSA: Designan Director General", "entidad": "SALUD", "enlace": "https://x/1", "fecha": "2026-12-24"},
                      {"titulo": "Decreto Supremo N.° 1-2026-EF: Aprueban un crédito suplementario", "entidad": "ECONOMÍA Y FINANZAS"}], ENT)
    assert [(x["institucion_id"], x["asunto"], x["clave"]) for x in r] == [(1, "funcionarios", "https://x/1")]


def test_primero_se_mira_la_pagina_que_nunca_se_miro():
    hoy = date(2026, 12, 25)
    assert nv.toca_revisar({1: date(2026, 12, 24), 2: None, 3: date(2026, 12, 1), 4: date(2026, 11, 1)}, hoy, 7, 2) == [2, 4]
