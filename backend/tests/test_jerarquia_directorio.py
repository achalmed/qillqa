"""El orden del Directorio (servicios/jerarquia_directorio.py, 2026-11-14): oficinas sueltas en la raíz bajo su entidad."""
from app.servicios import jerarquia_directorio as j


def _i(id_, nombre, siglas="", padre=None, personas=0, activo=True):
    return {"id": id_, "nombre": nombre, "siglas": siglas, "parent_id": padre, "activo": activo, "n_personas": personas, "n_hijas": 0}


BASE = [
    _i(1, "SUNAT", "SUNAT"),
    _i(2, "Superintendencia Nacional de Aduanas y de Administración Tributaria, Oficina Zonal Ayacucho", "SUNAT", 1),
    _i(3, "SUNAT, Oficina Zonal Ayacucho", personas=2),                       # repetida suelta → unir con la 2
    _i(4, "Oficina de Normalización Previsional", "ONP"),
    _i(5, "ONP, Centro de Atención Ayacucho"),                                # nueva → colgar de la 4
    _i(6, "Electrocentro S.A., Unidad de Negocios Ayacucho"),                 # su entidad no está → dudoso
    _i(7, "Cámara de Comercio, Industria y Turismo de Ayacucho"),             # la coma es de su nombre → nada
    _i(8, "Ministerio de Vivienda, Construcción y Saneamiento", "MVCS"),      # ídem
    _i(9, "CONFETEP", personas=1), _i(10, "confetep"),                        # repetidas en la raíz → la 10 a la 9
    _i(11, "Presidencia"), _i(12, "Presidencia", padre=1), _i(13, "Presidencia", padre=4),  # nombre que no distingue → nada
    _i(14, "RENIEC", "RENIEC"),
    _i(15, "Registro Nacional de Identificación y Estado Civil, Oficina Regional 7 Ayacucho", "RENIEC", 14),
    _i(16, "RENIEC, Jefatura Regional 7 Ayacucho"),                           # «Jefatura» y «Oficina» son la misma → unir
    _i(17, "Gobierno Regional de Ayacucho"),
    _i(18, "Subgerencia de Desarrollo Humano", padre=17),                     # ya colgada: no se toca
]


def test_propone_colgar_unir_y_lista_lo_dudoso():
    p = j.propuesta(BASE)
    assert [(c["id"], c["a"]["id"]) for c in p["colgar"]] == [(5, 4)]
    assert sorted((u["id"], u["en"]["id"]) for u in p["unir"]) == [(3, 2), (10, 9), (16, 15)]
    assert [d["id"] for d in p["dudosos"]] == [6]
    assert p["por_cambiar"] == 4


def test_segunda_pasada_no_cambia_nada():
    p = j.propuesta(BASE)
    otra = j.propuesta(j.aplicada(BASE, p))
    assert otra["por_cambiar"] == 0 and [d["id"] for d in otra["dudosos"]] == [6]


def test_entidad_ambigua_no_se_aplica():
    insts = [_i(1, "INPE", "INPE"), _i(2, "Instituto Nacional Penitenciario", "INPE"), _i(3, "INPE, Establecimiento Penitenciario de Huanta")]
    p = j.propuesta(insts)
    assert not p["colgar"] and not p["unir"]
    assert p["dudosos"][0]["id"] == 3 and {c["id"] for c in p["dudosos"][0]["candidatos"]} == {1, 2}


def test_misma_oficina_bajo_otra_entidad_es_dudosa():
    insts = [_i(1, "OECE", "OECE"), _i(2, "OSCE", "OSCE"),
             _i(3, "Organismo Especializado, Centro de Atención de Servicios de Ayacucho", "OECE", 2),
             _i(4, "OECE, Oficina Desconcentrada Ayacucho")]
    p = j.propuesta(insts)
    assert not p["colgar"] and not p["unir"] and p["dudosos"][0]["id"] == 4


def test_palabras_propias():
    assert j.palabras_propias("Oficina Zonal Ayacucho") == {"ayacucho"}
    assert j.palabras_propias("Jefatura Regional 7 Ayacucho") == j.palabras_propias("Oficina Regional 7 Ayacucho")
    assert j.partes("SUNAT, Oficina Zonal") == ("SUNAT", "Oficina Zonal")
