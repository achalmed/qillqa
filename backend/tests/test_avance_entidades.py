"""El avance por entidad: qué está listo, qué va a medias y qué falta (servicios/conocimiento/avance.py)."""
from app.servicios.conocimiento import avance as av

ENTIDAD = {"id": 1, "parent_id": None, "tipo": "ministerio", "url_mesa_partes": "https://mesa.gob.pe", "email": "a@b.pe",
           "direccion": "Jr. Uno 1", "ruc": "20131312955"}
ORGANOS = [{"id": i, "norma": "DS 1"} for i in range(2, 12)]


def _medir(hechos=None, fuentes=None, personas=None, entidad=ENTIDAD, organos=ORGANOS, cotejado=False):
    return av.medir(entidad, organos, hechos or {}, fuentes or {}, personas or {}, cotejado)


def test_todo_aspecto_responde_siempre_y_con_una_frase():
    for m in (_medir(), _medir(organos=[]), _medir(entidad={"id": 1, "tipo": "organismo"})):
        assert list(m) == list(av.ASPECTOS)
        assert all(x["estado"] in (av.LISTO, av.A_MEDIAS, av.FALTA, av.NO_CORRESPONDE) and x["detalle"] for x in m.values())


def test_las_funciones_estan_listas_desde_el_ochenta_por_ciento():
    con = lambda n: _medir({i: {"funcion": 3} for i in range(2, 2 + n)})["funciones"]  # noqa: E731
    assert [con(n)["estado"] for n in (0, 1, 7, 8, 10)] == ["falta", "a_medias", "a_medias", "listo", "listo"]
    assert con(7)["detalle"] == "7 de 10 órganos con sus funciones"


def test_las_funciones_generales_no_bastan():
    assert _medir({1: {"competencia": 4}})["funciones"] == {"estado": "a_medias", "detalle": "Solo las generales de la entidad"}


def test_un_ministerio_necesita_tambien_su_pesem():
    fuentes = {"pei": 1, "poi": 1}
    assert _medir(fuentes=fuentes)["planes"] == {"estado": "a_medias", "detalle": "Falta PESEM; está PEI y POI"}
    assert _medir(fuentes=fuentes, entidad={**ENTIDAD, "tipo": "regulador"})["planes"]["estado"] == "listo"


def test_tramites_y_normas_piden_el_dato_y_su_documento():
    assert _medir({2: {"procedimiento": 5}})["tramites"] == {"estado": "a_medias", "detalle": "5 trámites; falta su TUPA"}
    assert _medir({2: {"procedimiento": 1}}, {"tupa": 1})["tramites"] == {"estado": "listo", "detalle": "1 trámite"}
    assert _medir(fuentes={"rof": 1})["normas"]["estado"] == "a_medias"
    assert _medir({1: {"norma": 2}}, {"rof": 1})["normas"]["estado"] == "listo"


def test_los_funcionarios_se_miden_contra_los_organos():
    assert _medir(personas={1: 3})["funcionarios"] == {"estado": "a_medias", "detalle": "3 personas para 10 órganos"}
    assert _medir(personas={1: 5, 2: 4})["funcionarios"]["estado"] == "listo"
    assert _medir(personas={1: 15}, organos=[])["funcionarios"]["estado"] == "a_medias"   # sin organigrama, nunca listo
    assert _medir(personas={99: 50})["funcionarios"]["estado"] == "falta"


def test_el_contacto_dice_que_dato_falta():
    assert _medir()["contacto"] == {"estado": "listo", "detalle": "Completo"}
    assert _medir(entidad={**ENTIDAD, "ruc": "2013", "email": ""})["contacto"]["detalle"] == "Falta correo y RUC"


def test_lo_marcado_a_mano_manda_sin_esconder_lo_medido():
    r = av.con_ajustes(_medir(), {"tramites": ("no_corresponde", "No tiene TUPA")})
    assert (r["tramites"]["estado"], r["tramites"]["medido"], r["tramites"]["nota"], r["tramites"]["a_mano"]) == ("no_corresponde", "falta", "No tiene TUPA", True)
    assert r["funciones"]["a_mano"] is False


def test_un_adscrito_tiene_avance_propio_y_una_direccion_o_un_sindicato_no():
    assert av.es_entidad({"parent_id": 1, "categoria": "adscrito", "tipo": "organismo"})
    assert not av.es_entidad({"parent_id": 1, "categoria": "organo_linea", "tipo": "direccion"})
    assert not av.es_entidad({"parent_id": None, "tipo": "organizacion"})
