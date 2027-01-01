"""Vigencia de los datos de una entidad (servicios/conocimiento/vigencia.py). Puras, sin base."""
from datetime import date

import pytest

from app.servicios.conocimiento import vigencia as v

HOY = date(2026, 12, 25)


@pytest.mark.parametrize("tipo, titulo, esperado", [
    ("pei", "Plan Estratégico Institucional 2025-2030 del COFOPRI", (date(2025, 1, 1), date(2030, 12, 31))),
    ("poi", "Plan Operativo Institucional 2026 del Banco Central", (date(2026, 1, 1), date(2026, 12, 31))),
    ("poi", "POI Multianual 2027-2029 del Ministerio de Salud, anexo B-4 de la UE 000123", (date(2027, 1, 1), date(2029, 12, 31))),
    ("pesem", "Plan Estratégico Sectorial Multianual al 2030 del Sector Educación", (None, date(2030, 12, 31))),
    ("poi", "Plan Operativo Institucional 2026, aprobado por la Resolución N.° 033-2025-EF", (date(2026, 1, 1), date(2026, 12, 31))),
    ("poi", "Informe de 2025 sobre el POI 2026", (None, None)),            # dos años sueltos: no se elige
    ("rof", "Reglamento de Organización y Funciones de 2017", (None, None)),   # una norma no vence por su año
    ("pei", "Plan Estratégico Institucional", (None, None)),
])
def test_el_periodo_sale_solo_de_lo_que_dice_el_titulo(tipo, titulo, esperado):
    assert v.periodo_de(tipo, titulo) == esperado


def test_las_fases():
    f = lambda **k: v.fase(HOY, 12, **k)[0]  # noqa: E731
    assert f(hasta=date(2026, 6, 30), revisado=HOY) == v.VENCIDO
    assert f(hasta=date(2027, 1, 31), revisado=HOY) == v.POR_VENCER
    assert f(hasta=date(2030, 12, 31), revisado=date(2025, 12, 1)) == v.POR_REVISAR
    assert f(hasta=date(2030, 12, 31), revisado=date(2026, 12, 1)) == v.AL_DIA
    assert f() == v.SIN_FECHA
    assert f(publicado=date(2017, 3, 5)) == v.POR_REVISAR      # se sabe de cuándo es y nadie lo comprobó
    assert v.fase(HOY, 12, revisado=date(2026, 12, 1), hasta=date(2027, 6, 1)) == (v.AL_DIA, date(2027, 6, 1))


def test_sumar_meses_cuida_el_fin_de_mes():
    assert v.sumar_meses(date(2026, 11, 30), 3) == date(2027, 2, 28)
    assert v.sumar_meses(date(2026, 12, 25), 1) == date(2027, 1, 25)


def _doc(id, titulo, **k):
    return {"id": id, "titulo": titulo, "fecha_publicacion": None, "vigente_desde": None, "vigente_hasta": None, "fecha_consulta": HOY, **k}


def test_el_plan_que_vence_esta_cubierto_si_ya_esta_el_que_sigue():
    solo = v.de_documentos("poi", [_doc(1, "POI 2026")], HOY, 6)
    assert solo["fase"] == v.POR_VENCER and solo["hasta"] == "2026-12-31" and solo["deducido"]
    con = v.de_documentos("poi", [_doc(1, "POI 2026"), _doc(2, "POI 2027-2029")], HOY, 6)
    assert con["fase"] == v.AL_DIA and "2027-2029" in con["motivo"] and con["titulo"] == "POI 2026"


def test_manda_el_vigente_y_los_anteriores_son_reemplazados():
    r = v.de_documentos("pei", [_doc(1, "PEI 2020-2024"), _doc(2, "PEI 2025-2030"), _doc(3, "PEI 2017-2019")], HOY, 12)
    assert r["titulo"] == "PEI 2025-2030" and r["reemplazados"] == 2 and r["fase"] == v.AL_DIA
    assert v.de_documentos("pei", [], HOY, 12)["fase"] == v.FALTA


def test_lo_escrito_a_mano_manda_y_deja_de_ser_deducido():
    r = v.de_documentos("poi", [_doc(1, "POI 2026")], HOY, 6, {"vence": date(2027, 12, 31), "revisado_en": HOY})
    assert r["hasta"] == "2027-12-31" and not r["deducido"] and r["fase"] == v.AL_DIA


def test_la_fecha_de_consulta_sale_de_la_nota():
    assert v.consultado_en("Fuente: x (consultado el 14/12/2026).\nOtra (consultado el 2026-10-01)") == date(2026, 12, 14)
    assert v.consultado_en("consultado el 45/45/2026") is None and v.consultado_en("") is None


def test_los_funcionarios_se_miden_por_el_que_lleva_mas_tiempo_sin_comprobar():
    r = v.de_personas([date(2026, 12, 1), date(2026, 5, 1), None], HOY, 3)
    assert r["fase"] == v.POR_REVISAR and r["pasadas"] == 2 and r["toca"] == "2026-08-01"
    assert v.de_personas([date(2026, 12, 1)], HOY, 3)["fase"] == v.AL_DIA
    assert v.de_personas([None], HOY, 3)["fase"] == v.SIN_FECHA and v.de_personas([], HOY, 3)["fase"] == v.FALTA
    assert v.de_personas([date(2026, 5, 1)], HOY, 3, {"revisado_en": HOY})["fase"] == v.AL_DIA


def test_el_contacto_se_fecha_por_su_procedencia_aunque_este_incompleto():
    e = {"procedencia": [{"campo": "email", "fecha": "2026-11-01"}, {"campo": "ruc", "fecha": "octubre"}], "fecha_consulta": "2025-01-01"}
    assert v.de_contacto(e, True, HOY, 6) == {"fase": v.AL_DIA, "toca": "2027-05-01", "motivo": "", "revisado": "2026-11-01"}
    assert v.de_contacto(e, False, HOY, 6)["motivo"] == "Le faltan datos"   # lo que falta lo dice el avance; no esconde la fecha


def test_en_la_lista_se_pinta_lo_mas_urgente():
    assert v.peor([{"fase": v.AL_DIA}, {"fase": v.POR_REVISAR}, {"fase": v.VENCIDO}]) == v.VENCIDO
    assert v.peor([]) == v.AL_DIA
