"""Todo lo que se sigue de una entidad, con su fase (servicios/conocimiento/seguimiento.py). Puras, sin base."""
from datetime import date

from app.servicios.conocimiento import novedades as nv, seguimiento as sg

HOY = date(2026, 12, 25)
MESES = {f["clave"]: f["meses"] for f in sg.frecuencias()}


def _items(tipo="regulador", documentos=None, personas=(HOY,), a_mano=None, novedades=None):
    e = {"id": 1, "tipo": tipo, "nombre": "X", "procedencia": [{"campo": "ruc", "fecha": "2026-12-01"}]}
    return {i["clave"]: i for i in sg.de_entidad(e, documentos or {}, personas, True, a_mano or {}, MESES, novedades or {}, HOY)}


def _doc(**k):
    return {"id": 1, "titulo": "PEI 2025-2030", "url": "", "fecha_publicacion": None, "vigente_desde": None, "vigente_hasta": None, "fecha_consulta": HOY, **k}


def test_cada_frecuencia_dice_su_razon_y_se_puede_cambiar():
    assert all(f["razon"] and f["meses"] == f["propuesto"] for f in sg.frecuencias())
    pei = next(f for f in sg.frecuencias({"pei": 3}) if f["clave"] == "pei")
    assert pei["meses"] == 3 and pei["propuesto"] == 12


def test_lo_que_no_le_toca_no_aparece_y_lo_dudoso_no_cuenta():
    i = _items()
    assert "pesem" not in i and i["mop"]["toca_seguro"] == "puede" and i["mop"]["fase"] == "" and not i["mop"]["cuenta"]
    assert i["pei"]["fase"] == "falta" and i["pei"]["cuenta"]


def test_un_plan_cargado_dice_hasta_cuando_rige_y_que_se_dedujo():
    pei = _items(documentos={"pei": [_doc()]})["pei"]
    assert (pei["fase"], pei["hasta"], pei["deducido"]) == ("al_dia", "2030-12-31", True)


def test_una_publicacion_oficial_saca_del_al_dia():
    i = _items(documentos={"pei": [_doc()]}, novedades={"pei": 1})["pei"]
    assert i["fase"] == "por_revisar" and i["novedades"] == 1


def test_lo_dicho_a_mano_manda():
    i = _items(a_mano={"pei": {"corresponde": False}, "mop": {"corresponde": True}, "funcionarios": {"cada_meses": 1}}, personas=(date(2026, 11, 1),))
    assert i["pei"]["toca_seguro"] == "no" and not i["pei"]["cuenta"] and i["mop"]["fase"] == "falta"
    assert i["funcionarios"]["fase"] == "por_revisar"


def test_el_resumen_pone_primero_lo_mas_urgente():
    r = sg.resumen(_items(documentos={"poi": [_doc(titulo="POI 2025")], "pei": [_doc()]}).values())
    assert r["fase"] == "vencido" and r["pendientes"][0]["clave"] == "poi" and all(p["fase"] != "al_dia" for p in r["pendientes"])


def test_el_numero_de_una_norma_se_compara_sin_puntos():
    assert nv.numero_de("Resolución Ministerial N.° 1110-2026/MINSA: Aprueban") in nv.solo_numero("Resolución Ministerial N° 1110-2026/MINSA")
    assert nv.numero_de("Acuerdo N.° 098: Aprueban") == ""
