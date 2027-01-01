"""El enlace que le falta a una relación (servicios/conocimiento/enlaces.py). Puras, sin base."""
from app.servicios.conocimiento.enlaces import proponer
from app.servicios.conocimiento.vocabulario import leer_relacion


def f(id, nombre, siglas="", parent=None, categoria=""):
    return {"id": id, "nombre": nombre, "siglas": siglas, "parent_id": parent, "categoria": categoria}


def r(id, de, destino, tipo="coordina_con"):
    return {"id": id, "institucion_id": de, "destino": destino, "tipo": tipo, "texto": "Coordina.", "cita": "art. 5"}


FICHAS = [f(1, "Contraloría General de la República", "CGR"), f(6, "Ministerio de Justicia y Derechos Humanos", "MINJUSDH"),
          f(42, "Superintendencia Nacional de los Registros Públicos", "SUNARP", 6, "adscrito"),
          f(60, "Secretaría General", "", 6, "organo"), f(43, "Secretaría General", "", 42, "organo"),
          f(44, "Oficina de Control", "", 42, "organo"), f(45, "Oficina de Control", "", 42, "organo"),
          f(70, "Consejo Superior del Sistema de Acreditación", "SINEACE")]


def _uno(destino, de=6):
    e = proponer([r(9, de, destino)], FICHAS)["enlaces"]
    return (e[0]["destino_id"], e[0]["regla"]) if e else None


def test_por_su_nombre_con_o_sin_la_sigla_al_final():
    assert _uno("Superintendencia Nacional de los Registros Públicos") == (42, "entidad")
    assert _uno("superintendencia nacional de los registros publicos (SUNARP)") == (42, "entidad")


def test_un_organo_solo_se_busca_en_su_propia_entidad():
    assert _uno("Secretaría General", 44) == (43, "organo")
    assert _uno("Secretaría General", 1) is None


def test_la_entidad_nombrada_por_su_organo_es_una_entidad():
    assert _uno("Ministerio de Justicia y Derechos Humanos", 60) == (6, "entidad")


def test_por_la_sigla_se_dice_que_fue_por_la_sigla():
    assert _uno("Sistema de Acreditación (SINEACE)") == (70, "sigla")
    assert _uno("CGR") == (1, "sigla")


def test_no_se_propone_lo_repetido_ni_a_si_misma_ni_un_grupo():
    assert _uno("Oficina de Control", 43) is None
    assert _uno("Contraloría General de la República", 1) is None
    p = proponer([r(1, 6, "Gobiernos regionales"), r(2, 999, "Contraloría General de la República"), r(3, 6, "")], FICHAS)
    assert p == {"enlaces": [], "quedan": 1}


def test_un_bucle_de_superiores_no_cuelga():
    fichas = [f(1, "A", "", 2, "organo"), f(2, "B", "", 1, "organo")]
    assert proponer([r(1, 1, "Z")], fichas) == {"enlaces": [], "quedan": 1}


def test_la_adscripcion_se_lee_desde_quien_habla():
    min_ = {"id": 6, "nombre": "Ministerio de Justicia y Derechos Humanos", "tipo": "ministerio", "categoria": "", "parent_id": None}
    sunarp = {"id": 42, "nombre": "SUNARP", "tipo": "organismo", "categoria": "adscrito", "parent_id": 6}
    pnp = {"id": 656, "nombre": "Policía Nacional del Perú", "tipo": "organismo", "categoria": "organo_linea", "parent_id": 5}
    assert leer_relacion({"tipo": "adscrito"}, min_, sunarp) == "tiene adscrito a"
    assert leer_relacion({"tipo": "adscrito"}, sunarp, min_) == "es entidad adscrita a"
    assert leer_relacion({"tipo": "adscrito"}, sunarp, {"nombre": "Ministerio de Justicia"}) == "es entidad adscrita a"   # sin ficha
    assert leer_relacion({"tipo": "adscrito"}, {**sunarp, "id": 660}, pnp) == "es entidad adscrita a"                      # SALUDPOL y la Policía
    assert leer_relacion({"tipo": "adscrito"}, min_, {"nombre": "Organismo sin ficha"}) == "tiene adscrito a"
    assert leer_relacion({"tipo": "coordina_con"}, sunarp, min_) == "coordina con" and leer_relacion({"tipo": ""}, sunarp, min_) == ""


def test_un_consejo_no_integra_a_sus_miembros():
    consejo, miembro = {"id": 1, "nombre": "Consejo Directivo", "tipo": "organo"}, {"nombre": "Viceministro de Salud Pública"}
    assert leer_relacion({"tipo": "integra", "sentido": "la integra"}, consejo, miembro) == "tiene como integrante a"
    assert leer_relacion({"tipo": "integra"}, consejo, {"nombre": "Ministerio de Pruebas", "tipo": "ministerio"}) == "tiene como integrante a"
    assert leer_relacion({"tipo": "integra"}, consejo, {"nombre": "Comité de emergencias", "tipo": "comision"}) == "integra"
