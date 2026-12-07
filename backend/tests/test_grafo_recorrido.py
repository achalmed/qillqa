"""El recorrido de los mapas (2026-11-08): respuestas duplicadas unidas, cadenas completas, cada respuesta desde el cargo
de su destinatario (también varias por cargo) y los anexos de los recibidos."""
from app.servicios.grafo import (agregar_anexos_de_recibidos, agregar_respuestas_por_cargo, completar_cadenas,
                                 unir_respuestas_duplicadas)


def N(i, tipo, etiqueta="", **kw):
    return {"id": i, "tipo": tipo, "etiqueta": etiqueta, **kw}


def A(s, t, tipo="x"):
    return {"source": s, "target": t, "tipo": tipo, "fiable": True, "etiqueta": ""}


def test_la_respuesta_externa_duplicada_se_une_al_recibido():
    mapa = {"nodos": [N("doc:1", "documento"), N("ext:9", "externo", "000821-2026-GRA/DREA-UGELPSS-D"),
                      N("entrada:5", "entrada", "Oficio N° 000821-2026-GRA/DREA-UGELPSS-D"), N("archivo:3", "archivo")],
            "aristas": [A("doc:1", "ext:9", "respondido"), A("entrada:5", "doc:1", "responde"), A("ext:9", "archivo:3", "respuesta")]}
    r = unir_respuestas_duplicadas(mapa)
    ids = {n["id"] for n in r["nodos"]}
    assert "ext:9" not in ids and "entrada:5" in ids
    assert {(a["source"], a["target"]) for a in r["aristas"]} == {("entrada:5", "doc:1"), ("entrada:5", "archivo:3")}


def test_otro_numero_no_se_une():
    mapa = {"nodos": [N("doc:1", "documento"), N("ext:9", "externo", "000999-2026-X"), N("entrada:5", "entrada", "Oficio N° 000821-2026-X")],
            "aristas": [A("doc:1", "ext:9", "respondido"), A("entrada:5", "doc:1", "responde")]}
    assert len(unir_respuestas_duplicadas(mapa)["nodos"]) == 3


def test_completar_cadenas_suma_persona_e_institucion():
    completo = {"nodos": [N("doc:1", "documento"), N("entrada:5", "entrada"), N("persona:2", "persona"), N("inst:3", "institucion")],
                "aristas": [A("entrada:5", "doc:1"), A("entrada:5", "persona:2", "remitente"), A("entrada:5", "inst:3", "emitido_por")]}
    sub = {"nodos": completo["nodos"][:2], "aristas": completo["aristas"][:1]}
    r = completar_cadenas(completo, sub)
    assert {n["id"] for n in r["nodos"]} == {"doc:1", "entrada:5", "persona:2", "inst:3"}


def test_un_cargo_con_varias_respuestas_y_una_sin_cargo():
    sub = {"nodos": [N("doc:1", "documento"), N("archivo:7", "archivo", "Director de la UGEL Huanta", categoria="recepcion", documento=1),
                     N("entrada:5", "entrada"), N("entrada:6", "entrada"), N("entrada:8", "entrada")], "aristas": []}
    r = agregar_respuestas_por_cargo(sub, {1: {5: "Director de la UGEL Huanta", 6: "Director de la UGEL Huanta", 8: "Directora de la UGEL Huamanga"}})
    assert {(a["source"], a["target"]) for a in r["aristas"]} == {("archivo:7", "entrada:5"), ("archivo:7", "entrada:6")}


def test_anexos_de_recibidos():
    sub = {"nodos": [N("entrada:5", "entrada")], "aristas": []}
    r = agregar_anexos_de_recibidos(sub, {5: [{"id": 1, "titulo": "Informe N° 1", "ruta": "/x"}, {"id": 2, "titulo": "Informe N° 2", "ruta": "/y"}]})
    assert [n["etiqueta"] for n in r["nodos"][1:]] == ["Informe N° 1", "Informe N° 2"]
    assert all(a["source"] == "entrada:5" for a in r["aristas"])


def test_el_archivo_de_la_respuesta_externa_cuelga_del_recibido():
    from types import SimpleNamespace

    from app.servicios.grafo import agregar_archivos
    mapa = {"nodos": [N("doc:1", "documento"), N("ext:9", "externo", "000821-2026-X"), N("entrada:5", "entrada", "Oficio N° 000821-2026-X")],
            "aristas": [A("doc:1", "ext:9", "respondido"), A("entrada:5", "doc:1", "responde")]}
    sub = unir_respuestas_duplicadas(mapa)
    adj = SimpleNamespace(id=7, documento_id=1, relacion_id=9, categoria="respuesta", etiqueta="", nombre_original="r.pdf", subido_en=None)
    r = agregar_archivos(sub, [adj], "doc:1")
    assert any(a["source"] == "entrada:5" and a["target"] == "archivo:7" for a in r["aristas"])


# --- OM-0013-2026-2027 (CTS docentes, 2026-11-08): once cargos, uno por UGEL ---------------------------------------
# Edison vio las respuestas de la UGEL Sucre y de la UGEL Huanta colgando del MISMO cargo. Los cargos se habían subido
# sin destinatario: su rótulo era el nombre del archivo (el asunto, igual en los once) y se tomaba el primero.

def _cargos_om(destinatarios):
    return [N(f"archivo:{i}", "archivo", "CR-OM-0013-2026-2027_CTS-docentes.pdf", categoria="recepcion", documento=13,
              destinatario=d) for i, d in enumerate(destinatarios, start=100)]


UGEL = ["Director de la UGEL Huamanga", "Director de la UGEL Sucre", "Director de la UGEL Huanta", "Director de la UGEL La Mar"]


def test_cada_respuesta_cuelga_del_cargo_de_su_destinatario():
    sub = {"nodos": [N("doc:13", "documento"), *_cargos_om(UGEL), N("entrada:433", "entrada"), N("entrada:1732", "entrada")],
           "aristas": []}
    r = agregar_respuestas_por_cargo(sub, {13: {433: "Director de la UGEL Sucre", 1732: "Director de la UGEL Huanta"}})
    assert {(a["source"], a["target"]) for a in r["aristas"]} == {("archivo:101", "entrada:433"), ("archivo:102", "entrada:1732")}


def test_un_cargo_sin_destinatario_no_recibe_respuestas():
    # Antes: la etiqueta vacía caía al nombre del archivo y el primer cargo que «contenía» al destinatario se quedaba con todo.
    sub = {"nodos": [N("doc:13", "documento"), *_cargos_om([""] * 11), N("entrada:433", "entrada"), N("entrada:1732", "entrada")],
           "aristas": []}
    r = agregar_respuestas_por_cargo(sub, {13: {433: "Director de la UGEL Sucre", 1732: "Director de la UGEL Huanta", 9: ""}})
    assert r["aristas"] == []


def test_destinatario_parcial_unico_o_ambiguo():
    sub = {"nodos": [N("doc:13", "documento"), *_cargos_om(["UGEL Sucre", "UGEL Huanta"]), N("entrada:433", "entrada")], "aristas": []}
    r = agregar_respuestas_por_cargo(sub, {13: {433: "Director de la UGEL Sucre"}})
    assert [(a["source"], a["target"]) for a in r["aristas"]] == [("archivo:100", "entrada:433")]
    # Dos cargos que podrían ser de ese destinatario: no se elige ninguno (antes, el primero).
    sub = {"nodos": [N("doc:13", "documento"), *_cargos_om(["UGEL Sucre", "Director UGEL Sucre"]), N("entrada:433", "entrada")],
           "aristas": []}
    assert agregar_respuestas_por_cargo(sub, {13: {433: "Director de la UGEL Sucre"}})["aristas"] == []


def test_el_cargo_lleva_su_destinatario_y_no_el_nombre_del_archivo():
    from types import SimpleNamespace

    from app.servicios.grafo import agregar_archivos
    sub = {"nodos": [N("doc:13", "documento")], "aristas": []}
    adj = [SimpleNamespace(id=1, documento_id=13, relacion_id=None, categoria="recepcion", etiqueta="",
                           nombre_original="CR-OM-0013-2026-2027_CTS-docentes.pdf", subido_en=None),
           SimpleNamespace(id=2, documento_id=13, relacion_id=None, categoria="recepcion", etiqueta=" Director de la UGEL Sucre ",
                           nombre_original="CR-OM-0013-2026-2027_Director-de-la-UGEL-Sucre.pdf", subido_en=None),
           SimpleNamespace(id=3, documento_id=13, relacion_id=None, categoria="firmado", etiqueta="", nombre_original="f.pdf",
                           subido_en=None)]
    nodos = {n["id"]: n for n in agregar_archivos(sub, adj, "doc:13")["nodos"]}
    assert nodos["archivo:1"]["destinatario"] == "" and nodos["archivo:1"]["etiqueta"].startswith("CR-OM-0013")
    assert nodos["archivo:2"]["destinatario"] == "Director de la UGEL Sucre"
    assert "destinatario" not in nodos["archivo:3"]
