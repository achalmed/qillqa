"""La clase de cada entidad según su norma (servicios/clasificacion_estado.py). Puras, sin base."""
from app.servicios import clasificacion_estado as ce


def f(id, nombre, siglas="", tipo="organismo", parent=None, categoria="", **k):
    return {"id": id, "nombre": nombre, "siglas": siglas, "tipo": tipo, "parent_id": parent, "categoria": categoria, "activo": True, "clase": "", **k}


BASE = [f(1, "Presidencia del Consejo de Ministros", "PCM", "ministerio"), f(8, "Ministerio de Justicia y Derechos Humanos", "MINJUSDH", "ministerio"),
        f(3, "Ministerio de Economía y Finanzas", "MEF", "ministerio")]


def _de(r, id):
    return next((c["nuevo"] for c in r["cambios"] if c["id"] == id), None)


def test_los_reguladores_son_cuatro_y_cada_entrada_dice_su_norma():
    assert {e.siglas for e in ce.CATALOGO if e.tipo == "regulador"} == {"OSIPTEL", "OSINERGMIN", "OSITRAN", "SUNASS"}
    assert {e.clase for e in ce.CATALOGO if e.tipo == "poder"} == {"legislativo", "ejecutivo", "judicial"}
    assert all(e.norma and e.url.startswith("https://") for e in ce.CATALOGO)
    assert all(e.clase in ("", *ce.CLASES) for e in ce.CATALOGO)
    assert len({e.siglas for e in ce.CATALOGO}) == len(ce.CATALOGO)


def test_la_pge_no_es_un_poder_sino_un_organismo_de_justicia():
    r = ce.proponer([*BASE, f(23, "PGE", "PGE", "poder")])
    assert _de(r, 23) == {"nombre": "Procuraduría General del Estado", "tipo": "organismo", "clase": "tecnico", "parent_id": 8, "categoria": "adscrito"}


def test_las_camaras_son_organos_del_congreso_y_la_presidencia_encabeza_el_ejecutivo():
    r = ce.proponer([*BASE, f(21, "Congreso de la República", "CR", "poder"), f(90, "Senado", "CS", "poder", 21, "alta_direccion"), f(20, "Presidencia", "", "poder")])
    assert _de(r, 90) == {"tipo": "organo"} and _de(r, 21) == {"clase": "legislativo"}
    assert _de(r, 20) == {"nombre": "Presidencia de la República", "clase": "ejecutivo"}


def test_una_superintendencia_no_es_reguladora_por_su_nombre():
    r = ce.proponer([*BASE, f(41, "Superintendencia Nacional de Aduanas y de Administración Tributaria", "SUNAT", "regulador", 3, "adscrito")])
    assert _de(r, 41) == {"tipo": "organismo", "clase": "tecnico"}


def test_dos_entidades_con_las_mismas_siglas_no_se_confunden():
    r = ce.proponer([*BASE, f(166, "Despacho Presidencial", "DP", "organismo", 1, "adscrito"), f(26, "Defensoría del Pueblo", "DP", "autonomo")])
    assert r["cambios"] == []


def test_lo_dudoso_viaja_con_su_motivo_y_lo_desconocido_se_lista():
    r = ce.proponer([*BASE, f(47, "SUNEDU", "SUNEDU", "regulador", 7, "adscrito"), f(99, "COVIC", "COVIC", "organizacion"), f(98, "Junta de Riego", "", "organizacion")])
    assert "31520" in next(c for c in r["cambios"] if c["id"] == 47)["duda"]
    assert [x["id"] for x in r["sin_nombre"]] == [99]


def test_lo_ya_ordenado_no_se_vuelve_a_proponer():
    fila = f(23, "PGE", "PGE", "poder")
    fila.update(_de(ce.proponer([*BASE, fila]), 23))
    assert ce.proponer([*BASE, fila])["cambios"] == []


def test_un_organo_interno_con_siglas_iguales_no_se_toca():
    assert ce.proponer([*BASE, f(50, "INS", "INS", "oficina", 1, "organo_apoyo")]) == {"cambios": [], "sin_nombre": []}
