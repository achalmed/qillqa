"""Qué documentos de gestión le tocan a cada entidad (servicios/conocimiento/matriz.py). Puras, sin base."""
import pytest

from app.servicios.conocimiento import avance as av, matriz as mz, vocabulario as voc


def test_cada_documento_dice_su_norma_su_plazo_y_responde_por_todas_las_clases():
    for k, d in mz.DOCUMENTOS.items():
        assert len(k) <= 20 and d["nombre"] and d["que_es"] and d["norma"] and d["cada_meses"] > 0 and d["razon"], k
        assert set(d["tipos"]) == set(mz.CLASES_DE_ENTIDAD), k
        assert {e for e, _ in d["tipos"].values()} <= {mz.SI, mz.PUEDE, mz.NO}, k
        assert k == "norma_organizacion" or k in voc.TIPOS_FUENTE, k


@pytest.mark.parametrize("e, clase", [
    ({"tipo": "municipalidad", "nombre": "Municipalidad Distrital de Jesús Nazareno"}, "municipalidad_distrital"),
    ({"tipo": "municipalidad", "nombre": "Municipalidad Provincial de Huanta"}, "municipalidad_provincial"),
    ({"tipo": "universidad", "nombre": "Universidad Nacional Mayor de San Marcos"}, "universidad_publica"),
    ({"tipo": "universidad", "nombre": "Universidad Alas Peruanas"}, "universidad_privada"),
    ({"tipo": "empresa", "nombre": "Servicio de Agua Potable y Alcantarillado de Lima"}, "eps"),
    ({"tipo": "empresa", "nombre": "Banco de la Nación"}, "empresa"),
    ({"tipo": "regulador", "nombre": "OSITRAN"}, "regulador"), ({"tipo": "otro", "nombre": "X"}, "organismo"),
])
def test_la_clase_sale_del_tipo_y_del_nombre(e, clase):
    assert mz.clase_de(e) == clase


@pytest.mark.parametrize("tipo, titulo, clave", [
    ("otro", "Plan de Desarrollo Local Concertado de la Provincia de Huanta 2024-2034", "pdlc"),
    ("otro", "Texto Único de Servicios No Exclusivos (TUSNE) de la Municipalidad", "tusne"),
    ("mapro", "Mapa de Procesos Institucional del Ministerio", "mapa_procesos"), ("mapro", "Manual de Procesos de la UGEL", "mapro"),
    ("presupuesto", "Consulta Amigable de ejecución del gasto 2026", ""), ("presupuesto", "Presupuesto Institucional de Apertura 2027", "presupuesto"),
    ("memoria", "Ayacucho: síntesis de actividad económica", ""), ("ley", "Ley 27867", "norma_organizacion"), ("rof", "ROF", "rof"),
    ("otro", "Ordenanza que regula el transporte", ""), ("mof", "Manual", ""),
])
def test_una_fuente_cargada_se_reconoce(tipo, titulo, clave):
    assert mz.documento_de(tipo, titulo) == clave


def _toca(tipo, nombre="X", **k):
    return {c: e for c, (e, _) in mz.le_toca({"tipo": tipo, "nombre": nombre}, **k).items()}


def test_no_todas_las_entidades_tienen_lo_mismo():
    assert _toca("ministerio")["pesem"] == mz.SI and _toca("regulador")["pesem"] == mz.NO
    assert _toca("region")["pdrc"] == mz.SI and _toca("municipalidad")["pdlc"] == mz.SI
    assert _toca("programa")["rof"] == mz.NO and _toca("programa")["mop"] == mz.SI


def test_lo_corregido_a_mano_manda():
    assert _toca("regulador", a_mano={"pei": False, "mop": True})["pei"] == mz.NO
    assert _toca("regulador", a_mano={"mop": True, "pei": None}) | {"x": 0} == _toca("regulador") | {"mop": mz.SI, "x": 0}


def _medir(tipo, fuentes, nombre="X", a_mano=None):
    e = {"id": 1, "tipo": tipo, "nombre": nombre}
    return av.medir(e, [], {}, fuentes, {}, toca=mz.le_toca(e, a_mano))


def test_el_avance_pide_solo_lo_que_toca():
    assert _medir("region", {"pei": 1, "poi": 1})["planes"]["detalle"] == "Falta PDRC; está PEI y POI"
    empresa = _medir("empresa", {}, "Banco de la Nación")
    assert empresa["planes"] == {"estado": "falta", "detalle": "Falta su plan institucional"} and empresa["tramites"]["estado"] == "no_corresponde"
    assert _medir("empresa", {"plan_empresa": 1}, "Banco de la Nación")["planes"]["estado"] == "listo"
    g = _medir("ministerio", {"presupuesto": 1})["gestion"]
    assert g["estado"] == "a_medias" and "PIA" in g["detalle"]


def test_un_documento_que_no_corresponde_a_mano_deja_de_pedirse():
    assert _medir("regulador", {"poi": 1}, a_mano={"pei": False})["planes"]["estado"] == "listo"
