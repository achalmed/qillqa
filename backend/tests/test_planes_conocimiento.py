"""Los PEI y PESEM armados con los hechos del Directorio (2026-12-27, servicios/conocimiento/planes.py). Puras."""
from app.servicios.conocimiento import planes as p

ARBOL = {i: {"id": i, "parent_id": de, "nombre": n, "siglas": s, "tipo": t} for i, de, n, s, t in (
    (1, None, "Ministerio de Prueba", "MP", "ministerio"), (2, 1, "Dirección de Riego", "", "organo"),
    (3, 1, "Instituto Adscrito", "IA", "organismo"), (4, None, "Municipalidad de Prueba", "MUN", "municipalidad"))}


def _f(i, inst, tipo, titulo, clave="pei-2025-2030"):
    return {"id": i, "institucion_id": inst, "clave": clave, "tipo": tipo, "titulo": titulo, "norma": "R.M. 1", "norma_clave": "", "url": "", "fecha": "",
            "consulta": "", "calibre_id": None}


_N = iter(range(1, 10_000))


def _h(clase, titulo, texto, datos=None, inst=1, fuente=1, cita="", calidad="extraido"):
    return {"id": next(_N), "institucion_id": inst, "clase": clase, "orden": 0, "titulo": titulo, "texto": texto, "datos": datos or {}, "fuente_id": fuente,
            "cita": cita, "pagina": "10", "calidad": calidad}


PEI = "Plan Estratégico Institucional 2025-2030 del Ministerio de Prueba"


def _plan(*hechos, titulo=PEI):
    return next(iter(p.juntar([_f(1, 1, "pei", titulo)], hechos, ARBOL).values()))


def test_un_codigo_se_lee_como_lo_escribio_cada_plan():
    for t, c in (("OEI.02", (2,)), ("OEI 02", (2,)), ("Acción estratégica 04.01 del PEI", (4, 1)), ("AES01.2 del sector", (1, 2)), ("Objetivo estratégico 3", (3,))):
        assert p.codigo_de_objetivo(_h("objetivo", t, "x")) == c, t
    for t, d, c in (("Indicador de la AEI.11.05", {}, (11, 5)), ("IAEI.01.04.05", {}, (1, 4)), ("IOEI.01.01", {}, (1,)), ("Indicador 8.3.2", {}, (8, 3)),
                    ("Indicador F1 del PEI", {"mide": "OE1"}, (1,)), ("Indicador 4.2 del sector", {"objetivo_del_plan": "OES.04"}, (4,)),
                    ("Indicador 8.3.2", {"objetivo": "AEI.08.03"}, (8, 3))):
        assert p.lugar_de_indicador(_h("indicador", t, "x", d)) == c, t


def test_el_plan_vuelve_a_su_arbol_con_quien_responde():
    r = _plan(_h("objetivo", "OEI.01", "Mejorar el riego."), _h("objetivo", "AEI.01.02", "Canales con mantenimiento. Contribuye al OEI.01.", inst=2),
              _h("indicador", "Indicador de la AEI.01.02", "Kilómetros de canal. Línea de base de 2023: 5. Metas: 2025, 7.",
                 {"accion": "AEI.01.02", "linea_base": 5, "anio_base": 2023, "metas": [{"anio": 2026, "valor": "9 %"}, {"anio": 2025, "valor": 7}], "responsable": "Dir. de Riego"}, inst=2),
              _h("mision", "", "La del programa", inst=2), _h("mision", "", "La del ministerio"))
    o = r["objetivos"][0]
    a = o["acciones"][0]
    i = a["indicadores"][0]
    assert (o["codigo"], a["codigo"], a["texto"]) == ("OEI.01", "AEI.01.02", "Canales con mantenimiento.")
    assert a["responsables"] == [{"id": 2, "nombre": "Dirección de Riego", "plan": ""}] and i["responsables"][0]["plan"] == "Dir. de Riego"
    assert o["responsables"] == []  # el dato está en la entidad y el plan no nombra a nadie: no se supone
    assert (i["nombre"], i["base"], i["metas"]) == ("Kilómetros de canal", {"anio": 2023, "valor": "5"}, [{"anio": 2025, "valor": "7"}, {"anio": 2026, "valor": "9 %"}])
    assert r["mision"]["texto"] == "La del ministerio" and r["cuenta"] == {"objetivos": 1, "acciones": 1, "indicadores": 1}


def test_una_accion_de_numeracion_corrida_no_tapa_al_objetivo_del_mismo_numero():
    r = _plan(_h("objetivo", "Objetivo estratégico 1 del PEI", "Rentabilidad."), _h("objetivo", "Objetivo estratégico 2 del PEI", "Servicio."),
              _h("objetivo", "Acción estratégica 2 del PEI", "Financiar. Contribuye al objetivo estratégico 1. Área responsable en el plan: GF."))
    assert [(o["codigo"], o["texto"], [(a["codigo"], a["texto"]) for a in o["acciones"]]) for o in r["objetivos"]] == [
        ("Objetivo 1", "Rentabilidad.", [("Acción 2", "Financiar. Área responsable en el plan: GF.")]), ("Objetivo 2", "Servicio.", [])]


def test_lo_que_falta_se_dice_y_lo_que_no_tiene_codigo_no_se_adivina():
    r = _plan(_h("objetivo", "AEI.03.01", "Una acción sin su objetivo."), _h("objetivo", "Eje 9: Sostenibilidad", "Texto del eje."))
    assert r["objetivos"][0]["codigo"] == "OEI.03" and r["objetivos"][0]["texto"] == ""
    assert [x["codigo"] for x in r["sin_ubicar"]] == ["Eje 9: Sostenibilidad"]


def test_un_indicador_repetido_es_uno_y_dos_metas_distintas_son_dos():
    def m(anio, v, inst=1):
        return _h("indicador", "Indicador del OEI.01", "Avance", {"metas": [{"anio": anio, "valor": v}]}, inst=inst)
    assert [len(i["responsables"]) for i in _plan(m(2025, "1", 2), m(2025, "1", 3))["objetivos"][0]["indicadores"]] == [2]
    assert [x["anio"] for x in _plan(m(2025, "1"), m(2027, "3"))["objetivos"][0]["indicadores"][0]["metas"]] == [2025, 2027]
    assert len(_plan(m(2025, "1"), m(2025, "2"))["objetivos"][0]["indicadores"]) == 2


def test_el_mismo_documento_en_dos_entidades_es_un_plan_y_un_informe_no_lo_es():
    pesem = "Plan Estratégico Sectorial Multianual 2024-2030 del Sector Prueba"
    fuentes = [_f(1, 3, "pesem", pesem, "pesem"), _f(2, 1, "pesem", pesem, "pesem"), _f(3, 1, "pesem", "Listado de inversiones estratégicas del PESEM 2024-2030", "inv"),
               _f(4, 4, "pei", "Reporte de seguimiento del Plan Estratégico Institucional 2025-2030", "rep")]
    r = p.juntar(fuentes, [_h("objetivo", "OES.01", "Uno.", inst=3, fuente=1), _h("objetivo", "OES.02", "Dos.", fuente=2), _h("indicador", "OEI.01", "x", inst=4, fuente=4),
                           _h("meta", "Inversión, CUI 2514822", "Creación del canal. Departamento: Ayacucho. Costo que declara el listado: S/ 10.9 millones.", {"monto": "10.9 millones", "accion": "AES.02.02"}, fuente=3)], ARBOL)
    assert list(r) == ["1.pesem"] and [o["texto"] for o in r["1.pesem"]["objetivos"]] == ["Uno.", "Dos."]
    f = r["1.pesem"]["inversiones"]["filas"][0]
    assert (f["cui"], f["nombre"], f["costo"], f["accion"]) == ("2514822", "Creación del canal", "S/ 10.9 millones", "AES.02.02")


def test_se_busca_por_tema_y_sale_quien_responde():
    r = _plan(_h("objetivo", "AEI.01.01", "Riego tecnificado para productores.", inst=2), _h("indicador", "Indicador de la AEI.01.01", "Hectáreas con riego"))
    h = p.hallar({"k": r}, "riego")
    assert h["total"] == 2 and all(x["responsables"][0]["id"] == 2 for x in h["planes"][0]["pasajes"])  # el indicador hereda el de su acción
    assert p.hallar({"k": r}, "riego minero")["total"] == 0 and p.hallar({"k": r}, "de")["total"] == 0


def test_el_periodo_sale_del_titulo():
    assert [p.periodo(t) for t in (PEI, "PESEM al 2030 del Sector", "Plan Estratégico 2026", "Plan")] == [("2025", "2030"), ("", "2030"), ("2026", "2026"), ("", "")]


def test_el_contrato_ofrece_los_planes_sin_quitar_lo_que_ya_ofrecia():
    from app.servicios.conocimiento.competencia import CONOCIMIENTO_V1

    assert set(dir(CONOCIMIENTO_V1)) == {"quien_ve", "planes", "plan", "buscar_planes"}
    assert CONOCIMIENTO_V1.planes is p._planes and CONOCIMIENTO_V1.buscar_planes is p._buscar
