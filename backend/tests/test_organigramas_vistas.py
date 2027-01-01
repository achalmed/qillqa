"""Las vistas funcional, interinstitucional e histórica (servicios/organigramas/vistas.py, 2026-12-25). Entidades inventadas, sin base."""
from app.servicios.organigramas import vistas as v


def n(id, padre, nombre, categoria="", tipo="organo", **k):
    return {"id": id, "parent_id": padre, "nombre": nombre, "siglas": "", "categoria": categoria, "tipo": tipo, "origen": "organigrama", "norma": "ROF",
            "activo": True, "orden": 0} | k


def r(de, tipo, a=None, destino="", calidad="extraido", **datos):
    return {"institucion_id": de, "clase": "relacion", "destino_id": a, "texto": f"{tipo} {destino}", "cita": "art. 1", "calidad": calidad,
            "datos": {"tipo": tipo, "destino": destino} | datos}


FILAS = [n(1, None, "Instituto de Pruebas", tipo="organismo"), n(2, 1, "Jefatura", "alta_direccion"), n(3, 2, "Oficina de Planes", "organo_apoyo"),
         n(4, 2, "Dirección de Ensayos", "organo_linea"), n(10, None, "Ministerio de Pruebas", tipo="ministerio"),
         n(11, None, "Junta de Pruebas (JP)", tipo="autonomo"), n(12, 11, "Oficina de la Junta", "organo_apoyo")]


def grupos(*hechos, raiz=0, filas=FILAS):
    x = v.relaciones(filas[raiz], filas, list(hechos))
    return {g["clave"]: g["entidades"] for g in x["grupos"]}, x["internas"]


def test_el_encargo_es_la_frase_de_la_norma_y_si_no_la_primera_funcion():
    h = {"clase": "naturaleza", "texto": "Es el órgano de apoyo encargado de conducir los planes. Depende de la Jefatura.", "cita": "art. 5"}
    assert v.encargo([h]) == {"texto": "Conducir los planes", "cita": "art. 5"}
    assert v.encargo([{**h, "texto": "Es el órgano responsable del control."}])["texto"] == "El control"
    assert v.encargo([{**h, "texto": "Responsable de operar Puertos S.A. y su red; y de vigilarla (3). Otra cosa."}])["texto"] == "Operar Puertos S.A. y su red; y de vigilarla (3)"
    f = [{"clase": "funcion", "texto": "Segunda.", "orden": 2}, {"clase": "funcion", "texto": "Proponer normas.", "orden": 1, "cita": "art. 6"}]
    assert v.encargo([{**h, "texto": "Es el órgano de apoyo."}, *f]) == {"texto": "Proponer normas", "cita": "art. 6"}
    assert v.encargo([]) is None
    largo = v.encargo([{**h, "texto": "Unidad encargada de " + "evaluar y supervisar " * 20}])["texto"]
    assert len(largo) <= v.LARGO + 1 and largo.endswith("…") and largo[:-1].split()[-1] in ("evaluar", "y", "supervisar")


def test_lo_que_pasa_dentro_no_sale_como_otra_entidad():
    g, internas = grupos(r(3, "coordina_con", 4), r(4, "coordina_con", destino="Oficina de Planes"))
    assert not g and [(i["de"], i["a"]) for i in internas] == [(3, 4), (4, 3)]


def test_quien_solo_esta_escrito_se_busca_por_su_nombre_exacto_y_si_no_queda_sin_ficha():
    g, _ = grupos(r(3, "coordina_con", destino="Junta de Pruebas"), r(3, "coordina_con", destino="entidades públicas"))
    assert [(e["id"] > 0, e["con_ficha"], e["nombre"]) for e in g["coordina"]] == [(True, True, "Junta de Pruebas (JP)"), (False, False, "entidades públicas")]
    # Dos entidades con el mismo nombre: no se adivina cuál.
    g, _ = grupos(r(3, "coordina_con", destino="Junta de Pruebas"), filas=[*FILAS, n(13, None, "Junta de Pruebas", tipo="autonomo")])
    assert not g["coordina"][0]["con_ficha"]


def test_la_relacion_se_lee_desde_el_lado_de_la_entidad():
    g, _ = grupos(r(1, "adscrito", 10, "Ministerio de Pruebas"), r(11, "supervisa", 1), r(1, "fiscaliza", 11), r(2, "integra", 11, sentido="la integra"))
    assert {k: [e["id"] for e in x] for k, x in g.items()} == {"adscrita_a": [10], "la_supervisan": [11], "fiscaliza": [11], "la_integran": [11]}
    g, _ = grupos(r(10, "adscrito", 1), raiz=4)
    assert [e["id"] for e in g["adscritos"]] == [1]


def test_un_organo_de_otra_entidad_dice_de_quien_es_y_un_cargo_no_es_una_entidad():
    g, _ = grupos(r(3, "coordina_con", 12), r(3, "depende_de", destino="Ministro"))
    assert set(g) == {"coordina"} and g["coordina"][0]["de"] == "Junta de Pruebas (JP)"


def test_la_norma_que_la_vincula_manda_sobre_la_carpeta_del_directorio():
    f = [*FILAS, n(20, 10, "Banco de Pruebas", "adscrito", "empresa")]
    assert [e["id"] for e in grupos(raiz=4, filas=f)[0]["adscritos"]] == [20]
    assert set(grupos(r(10, "vinculada", 20), raiz=4, filas=f)[0]) == {"vinculadas"}
    assert set(grupos(raiz=7, filas=f)[0]) == {"adscrita_a"} and set(grupos(r(10, "vinculada", 20), raiz=7, filas=f)[0]) == {"vinculadas"}


def test_la_misma_relacion_dos_veces_es_una_y_guarda_su_calidad():
    g, _ = grupos(r(3, "coordina_con", 11, calidad="inferido"), r(3, "coordina_con", 11, calidad="inferido"))
    assert [x["calidad"] for x in g["coordina"][0]["relaciones"]] == ["inferido"]


ANTES = [{"codigo": "1", "nombre": "Jefatura", "padre": "", "categoria": "alta_direccion", "institucion_id": 2},
         {"codigo": "2", "nombre": "Oficina de Planeamiento", "padre": "1", "categoria": "organo_apoyo", "institucion_id": 3},
         {"codigo": "3", "nombre": "Unidad Suprimida", "padre": "1", "categoria": "", "institucion_id": None}]
HOY = [{**ANTES[0], "codigo": "i2"}, {**ANTES[1], "codigo": "i3", "padre": "i2", "nombre": "Oficina de Planes"},
       {"codigo": "i4", "nombre": "Dirección de Ensayos", "padre": "i2", "categoria": "organo_linea", "institucion_id": 4}]


def test_una_estructura_guardada_se_dibuja_y_lo_que_ya_no_existe_no_tiene_ficha():
    d, ids = v.de_foto(FILAS[0], ANTES)
    assert ids == {"1": 2, "2": 3, "3": -3}
    assert [(c["id"], sorted(h["id"] for h in c["hijos"])) for c in d["cabezas"]] == [(2, [-3, 3])]


def test_lo_que_cuelga_de_un_adscrito_no_se_compara():
    n = [*ANTES, {"codigo": "4", "nombre": "Agencia", "padre": "1", "categoria": "adscrito"}, {"codigo": "5", "nombre": "Suya", "padre": "4", "categoria": ""},
         {"codigo": "6", "nombre": "De la suya", "padre": "5", "categoria": ""}]
    assert [x["codigo"] for x in v.sin_lo_ajeno(n)] == ["1", "2", "3", "4"]


def test_un_cambio_se_dice_segun_cual_de_las_dos_es_anterior():
    _, ids = v.de_foto(FILAS[0], HOY)
    c = v.cambios(HOY, ANTES, ids, "antes")
    assert {i: x["texto"] for i, x in c["notas"].items()} == {3: "Antes: Oficina de Planeamiento", 4: "Nuevo"}
    assert [f["nombre"] for f in c["faltan"]] == ["Unidad Suprimida"] and c["iguales"] == 1 and not c["parcial"]
    _, ids = v.de_foto(FILAS[0], ANTES)
    c = v.cambios(ANTES, HOY, ids, "despues")
    assert {i: x["texto"] for i, x in c["notas"].items()} == {3: "Después: Oficina de Planes", -3: "Después ya no está"}
    assert v.cambios(HOY, ANTES[:1], {"i2": 2, "i3": 3, "i4": 4}, "")["parcial"]


def test_sin_superior_declarado_no_se_da_por_movido_en_ningun_sentido():
    suelto = [ANTES[0], {**ANTES[1], "padre": ""}]
    for x, y in ((ANTES[:2], suelto), (suelto, ANTES[:2])):
        assert not v.cambios(x, y, v.de_foto(FILAS[0], x)[1], "")["notas"]
