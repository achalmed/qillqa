"""Los consolidados vinculados a un documento (servicios/consolidados_documento.py, 2026-11-12): la tabla del documento sale
del resultado del motor con sus rótulos y su total, y las operaciones desde el documento cambian la configuración."""
import pytest

from app.servicios import consolidados_documento as vinc


def _resultado():
    return {"columnas": [{"clave": "distrito", "etiqueta": "Distrito", "tipo": "texto"},
                         {"clave": "titulo", "etiqueta": "Título", "tipo": "texto"},
                         {"clave": "clave", "etiqueta": "Clave", "tipo": "texto"},
                         {"clave": "datos_monto_despacho", "etiqueta": "Monto según la relación de la entidad", "tipo": "monto"}],
            "filas": [["Huanta", "Agua potable", "2502788", 1500000.0], ["Tambo", "Pistas", "2623312", None]],
            "ids": ["10", "11"], "indicadores": {"numericos": {"datos_monto_despacho": {"suma": 1500000.0}}}}


def _textos(fila: dict) -> list[str]:
    return [(c["content"][0].get("content") or [{"text": ""}])[0]["text"] for c in fila["content"]]


def test_nodo_tabla_con_rotulos_numeracion_y_total():
    nodo = vinc.nodo_tabla(7, 3, _resultado(), {"rotulos": {"titulo": "Proyecto de inversión", "clave": "Código único de inversión", "datos_monto_despacho": "Monto (S/)"}})
    assert nodo["attrs"]["consolidado"] == "7" and nodo["attrs"]["consolidado_version"] == "3"
    cab, f1, f2, total = nodo["content"]
    assert _textos(cab) == ["N°", "Distrito", "Proyecto de inversión", "Código único de inversión", "Monto (S/)"]
    assert all(c["type"] == "tableHeader" for c in cab["content"])
    assert _textos(f1) == ["1", "Huanta", "Agua potable", "2502788", "1,500,000.00"]
    assert _textos(f2)[-1] == "—"
    # El formato de la hoja de cálculo de Gestión documental: una celda por columna, «Total» antes del primer monto.
    assert total["attrs"] == {"tipo": "total"} and _textos(total) == ["", "", "", "Total", "1,500,000.00"]
    assert nodo["attrs"]["numerar"] is True
    assert cab["content"][4]["attrs"]["formato"] == "moneda" and cab["content"][4]["attrs"]["sumar"] == "si"
    assert cab["content"][2]["attrs"]["sumar"] == "no"


def test_sin_numerar_ni_total_y_tabla_vacia():
    nodo = vinc.nodo_tabla(1, 1, _resultado(), {"numerar": False, "total": False})
    assert len(nodo["content"]) == 3 and _textos(nodo["content"][0])[0] == "Distrito"
    vacio = vinc.nodo_tabla(1, 1, {**_resultado(), "filas": [], "ids": []})
    assert len(vacio["content"]) == 2 and _textos(vacio["content"][1])[0] == "Sin registros con estos filtros."
    assert len(vacio["content"][1]["content"]) == len(vacio["content"][0]["content"])


def test_total_de_un_monto_de_periodo_es_el_del_motor():
    r = _resultado()
    r["indicadores"]["numericos"]["datos_monto_despacho"] = {"suma": 999.0, "periodo": "2026"}
    assert _textos(vinc.nodo_tabla(1, 1, r)["content"][-1])[-1] == "999.00"


def test_operaciones_agregar_quitar_devolver():
    cfg, t, fuera = vinc.aplicar({"op": "agregar", "id": "12"}, {"fuente": "casos"}, {}, ["12"], [])
    assert cfg["agregados"] == ["12"] and fuera == []
    cfg, t, fuera = vinc.aplicar({"op": "quitar", "id": "12"}, {**cfg, "orden_manual": ["11", "12"]}, t, fuera, [])
    assert cfg["agregados"] == [] and fuera == ["12"] and cfg["orden_manual"] == ["11"]
    _, _, fuera = vinc.aplicar({"op": "devolver", "id": "12"}, cfg, t, fuera, [])
    assert fuera == []


def test_mover_columnas_y_rotulo():
    cfg, _, _ = vinc.aplicar({"op": "mover", "id": "12", "a": 0}, {"fuente": "casos"}, {}, [], ["10", "11", "12"])
    assert cfg["orden_manual"] == ["12", "10", "11"]
    with pytest.raises(vinc.OperacionInvalida):
        vinc.aplicar({"op": "mover", "id": "99", "a": 0}, {}, {}, [], ["10"])
    cfg, _, _ = vinc.aplicar({"op": "columnas", "columnas": ["clave", "inventado", "clave", "distrito"]}, {}, {}, [], [], {"clave", "distrito"})
    assert cfg["columnas"] == ["clave", "distrito"]
    with pytest.raises(vinc.OperacionInvalida):
        vinc.aplicar({"op": "columnas", "columnas": []}, {}, {}, [], [])
    _, t, _ = vinc.aplicar({"op": "rotulo", "campo": "clave", "texto": "CUI"}, {}, {}, [], [])
    assert t["rotulos"] == {"clave": "CUI"}
    _, t, _ = vinc.aplicar({"op": "rotulo", "campo": "clave", "texto": ""}, {}, t, [], [])
    assert t["rotulos"] == {}
    _, t, _ = vinc.aplicar({"op": "total", "valor": False}, {}, {}, [], [])
    assert t["total"] is False and t["numerar"] is True
    with pytest.raises(vinc.OperacionInvalida):
        vinc.aplicar({"op": "borrar_todo"}, {}, {}, [], [])


def test_filas_sin_excluidos():
    filas = [{"_id": "1"}, {"_id": "2"}]
    assert vinc.filas_sin_excluidos(filas, ["2"]) == [{"_id": "1"}]
    assert vinc.filas_sin_excluidos(filas, []) is filas


def test_el_total_cuando_el_monto_es_la_primera_columna():
    r = {"columnas": [{"clave": "m", "etiqueta": "Monto", "tipo": "monto"}, {"clave": "d", "etiqueta": "Distrito", "tipo": "texto"}],
         "filas": [[10.0, "A"], [5.0, "B"]], "ids": ["1", "2"], "indicadores": {}}
    assert _textos(vinc.nodo_tabla(1, 1, r)["content"][-1]) == ["Total", "15.00", ""]
    assert _textos(vinc.nodo_tabla(1, 1, r, {"numerar": False})["content"][-1]) == ["Total: 15.00", ""]


def test_el_tema_lo_dice_la_plantilla_de_origen():
    """Una plantilla que cambia de tema se lleva sus consolidados de documento (2026-11-12: los artículos para el Presupuesto
    2027 pasaron de inversión, caso 1, a proyectos de ley, caso 5)."""
    import asyncio

    from app.api.consolidados import _tema_de_origen

    assert asyncio.run(_tema_de_origen(None, "predefinido:presupuesto_2027_articulos")) == "5"
    assert asyncio.run(_tema_de_origen(None, "predefinido:cui_priorizados")) == "1"
    assert asyncio.run(_tema_de_origen(None, "")) == ""


def test_cada_encabezado_lleva_su_campo_para_quitar_la_columna_desde_el_documento():
    """2026-11-12: quitar una columna en el documento la quita del consolidado; para eso el encabezado dice su campo."""
    nodo = vinc.nodo_tabla(7, 3, _resultado(), {"numerar": True})
    cab = nodo["content"][0]["content"]
    assert cab[0]["attrs"].get("campo") is None
    assert [c["attrs"]["campo"] for c in cab[1:]] == [c["clave"] for c in _resultado()["columnas"]]


def test_cada_fila_lleva_su_registro_y_el_orden_se_fija_de_una_vez():
    """2026-11-12: mover u ordenar filas en el documento llega al consolidado (orden a mano)."""
    res = _resultado()
    res["ids"] = [f"id{i}" for i in range(len(res["filas"]))]
    nodo = vinc.nodo_tabla(7, 3, res, {"numerar": True, "total": False})
    assert [f["attrs"]["registro"] for f in nodo["content"][1:]] == res["ids"]
    ids = res["ids"]
    cfg, _t, _fuera = vinc.aplicar({"op": "orden", "ids": list(reversed(ids[:2])) + ["otro"]}, {}, {}, [], ids)
    assert cfg["orden_manual"] == list(reversed(ids[:2])) + ids[2:]
