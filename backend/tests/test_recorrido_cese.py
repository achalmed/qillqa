"""El recorrido con Qinti y el cese de una cuenta (2026-12-24): lo puro de servicios/recorrido.py y servicios/cese.py."""
from datetime import date

from app.servicios import cese, recorrido


def test_recorrido_cuenta_nueva_lo_debe_y_al_terminar_ya_no():
    v = recorrido.con_deuda({}, 7, True)
    assert recorrido.estado(v, 7) == {"visto_en": None, "obligatorio": True}
    assert recorrido.estado(v, 8) == {"visto_en": None, "obligatorio": False}   # una cuenta anterior: solo se le ofrece
    v = recorrido.al_terminar(v, 7, "2026-12-24T10:00:00+00:00")
    assert recorrido.estado(v, 7) == {"visto_en": "2026-12-24T10:00:00+00:00", "obligatorio": False}


def test_recorrido_exceptuado_no_se_obliga_y_se_puede_volver_a_pedir():
    v = recorrido.con_deuda({}, 7, True)
    assert recorrido.estado(v, 7, exceptuado=True)["obligatorio"] is False
    v = recorrido.con_deuda(recorrido.al_terminar(v, 7, "2026-12-24T10:00:00+00:00"), 7, True)
    assert recorrido.estado(v, 7) == {"visto_en": "2026-12-24T10:00:00+00:00", "obligatorio": True}


def test_recorrido_normaliza_basura():
    assert recorrido.normalizar({"debe": [3, 3, "x", True, -1], "visto": {"3": "f", "x": "f", "4": 5}}) == {"debe": [3], "visto": {"3": "f"}}
    assert recorrido.normalizar(None) == {"debe": [], "visto": {}}


def test_cese_registro_se_pone_y_se_quita():
    v = cese.con({}, 5, {"en": "2026-12-24T10:00:00+00:00", "por": "Ana", "motivo": "x" * 500})
    assert cese.de(v, 5)["por"] == "Ana" and len(cese.de(v, 5)["motivo"]) == cese.MAX_MOTIVO
    assert cese.de(v, 6) is None
    assert cese.de(cese.con(v, 5, None), 5) is None


def test_cese_cuenta_lo_abierto_a_su_nombre():
    tareas = [{"responsable_id": 5, "vencida": True}, {"responsable_id": 5}, {"responsable_id": 9, "vencida": True}]
    recibidos = [{"responsable_id": 5, "abierta": True, "plazo": "2026-12-01"}, {"responsable_id": 5, "abierta": True, "plazo": "2027-01-10"},
                 {"responsable_id": 5, "abierta": False, "plazo": "2026-12-01"}, {"responsable_id": 5, "abierta": True, "plazo": "mal"}]
    assert cese.contar_abiertos(tareas, recibidos, 5, date(2026, 12, 24)) == {"tareas": 2, "tareas_vencidas": 1, "recibidos": 3, "recibidos_vencidos": 1}
    # Sin el módulo, no se dice «cero»: se dice que no se sabe.
    assert cese.contar_abiertos(None, None, 5, date(2026, 12, 24))["tareas"] is None


def test_cese_pide_revisar_las_pestanas_abiertas_de_esa_cuenta_y_no_las_de_otra():
    from app.servicios import difusor

    suya, ajena = difusor.suscribir(9001), difusor.suscribir(9002)
    try:
        assert cese.cortar_en_vivo(9001) == 1
        assert suya.get_nowait() == {"tipo": "revisar_sesion"} and ajena.empty()
        assert cese.cortar_en_vivo(9003) == 0   # sin pestañas abiertas no pasa nada
    finally:
        difusor.cancelar(9001, suya)
        difusor.cancelar(9002, ajena)
