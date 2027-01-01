"""La revisión de un organigrama (servicios/organigramas, 2026-12-24): qué une a cada órgano y qué dice mal el dibujo.
Entidades inventadas, sin base."""
import os

from app.servicios.organigramas import auditoria as aud
from app.servicios.organigramas import criterios as cri
from app.servicios.organigramas import dibujo as dib
from app.servicios.organigramas import revision as rev


def n(id, padre, nombre, categoria="", tipo="organo", origen="organigrama", norma="ROF"):
    return {"id": id, "parent_id": padre, "nombre": nombre, "categoria": categoria, "tipo": tipo, "origen": origen,
            "norma": norma, "activo": True, "orden": 0}


def dep(de, a, cita="art. 1", texto="", calidad="extraido"):
    return {"institucion_id": de, "destino_id": a, "cita": cita, "texto": texto, "calidad": calidad, "datos": {"tipo": "depende_de"}}


RAIZ = n(1, None, "Ministerio de Pruebas", tipo="ministerio", origen="import")
BASE = [RAIZ, n(2, 1, "Despacho Ministerial", "alta_direccion"), n(3, 2, "Secretaría General", "alta_direccion")]


def reglas(filas, hechos=(), **k):
    return {(h.regla, h.institucion_id): h for h in aud.revisar(filas[0], filas, hechos, **k).hallazgos}


def test_un_sindicato_y_una_entidad_ajena_no_son_dependencias():
    r = reglas([*BASE, n(9, 1, "Sindicato de Pruebas", tipo="organizacion", origen="manual"),
                n(10, 1, "Corte de Pruebas", tipo="organismo", origen="manual")])
    assert r[("ajena_dentro", 9)].gravedad == "grave" and ("ajena_dentro", 10) in r


def test_un_adscrito_se_une_a_la_entidad_y_no_a_un_organo():
    f = [*BASE, n(5, 2, "Superintendencia de Pruebas", "adscrito", "organismo")]
    assert ("adscrita_bajo_organo", 5) in reglas(f)
    assert ("adscrita_bajo_organo", 5) not in reglas([*BASE, {**f[-1], "parent_id": 1}])


def test_lo_que_cuelga_de_un_adscrito_no_se_revisa_como_propio():
    f = [*BASE, n(5, 1, "Superintendencia de Pruebas", "adscrito", "organismo"), n(6, 5, "Gerencia General")]
    r = aud.revisar(RAIZ, f)
    assert r.organos == 2 and ("arrastra_otro_organigrama", 5) in reglas(f) and ("sin_clase", 6) not in reglas(f)


def test_el_control_no_se_subordina_aunque_el_oficial_use_la_linea_continua():
    f = [*BASE, n(4, 2, "Órgano de Control Institucional", "organo_control")]
    assert reglas(f)[("linea_que_no_corresponde", 4)].gravedad == "media"
    d = dib.armar(f[0], f, (), {"trazos": {"organo_control": "continua"}})
    control = next(o for o, _ in dib.recorrer(d) if o["id"] == 4)
    assert (control["vinculo"], control["trazo"]) == ("control", "continua")


def test_un_consejo_de_coordinacion_sin_clase_se_reconoce_por_su_nombre():
    assert cri.vinculo(n(4, 1, "Consejo de Coordinación Local Provincial")) == "coordinacion"
    assert cri.clase_por_nombre("Gerencia de Administración Tributaria") == ""


def test_manda_lo_que_dice_la_norma():
    f = [*BASE, n(4, 2, "Oficina General de Administración", "organo_apoyo")]
    assert reglas(f, [dep(4, 3)])[("depende_de_otro", 4)].gravedad == "grave"
    assert reglas(f, [dep(4, 3, calidad="inferido")])[("depende_de_otro", 4)].gravedad == "media"
    r = reglas(f, [dep(4, 1)])
    assert ("depende_de_otro", 4) not in r and r[("depende_de_la_entidad", 4)].gravedad == "leve"
    assert not any(k[1] == 4 for k in reglas(f, [dep(4, 2)]))


def test_la_caja_que_reune_a_varios_no_les_quita_su_superior():
    f = [*BASE, n(4, 3, "Intendencias (Tipo 1)", "organo_desconcentrado"), n(5, 4, "Intendencia de Prueba", "organo_desconcentrado")]
    assert ("depende_de_otro", 5) not in reglas(f, [dep(4, 3, "art. 9"), dep(5, 3, "art. 9")])
    # Si el artículo no es el mismo, la caja de en medio puede mandar: se avisa.
    assert ("depende_de_otro", 5) in reglas(f, [dep(4, 3, "art. 8"), dep(5, 3, "art. 9")])
    assert ("depende_de_otro", 5) in reglas(f, [dep(5, 3, "art. 9")])
    assert ("depende_de_otro", 5) in reglas(f, [dep(4, 3, ""), dep(5, 3, "")])
    # Y la caja que los reúne también tiene que estar en su sitio.
    f[3] = {**f[3], "parent_id": 2}
    assert {("depende_de_otro", 4), ("depende_de_otro", 5)} <= reglas(f, [dep(4, 3, "art. 9"), dep(5, 3, "art. 9")]).keys()


def test_depender_de_una_dependencia_es_colgar_de_su_direccion():
    f = [*BASE, n(4, 2, "Dirección Regional de Pruebas", "organo_desconcentrado"), n(5, 4, "Dirección", "alta_direccion"),
         n(6, 5, "Unidades Locales", "organo_desconcentrado"), n(7, 6, "Unidad Local Norte", "organo_desconcentrado"),
         n(8, 5, "Oficina de Apoyo", "organo_apoyo"), n(9, 8, "Archivo", "unidad_organica")]
    r = reglas(f, [dep(6, 4, "art. 29"), dep(7, 4, "art. 29"), dep(9, 4, "art. 40")])
    assert ("depende_de_otro", 6) not in r and ("depende_de_otro", 7) not in r and ("depende_de_otro", 9) in r
    # Entre dos órganos de dirección no hay atajo: colgar de la subjefatura no es depender de la jefatura.
    f = [*BASE, n(4, 3, "Oficinas Departamentales", "organo_desconcentrado")]
    assert reglas(f, [dep(4, 2, "art. 75")])[("depende_de_otro", 4)].gravedad == "grave"


def test_el_nombre_solo_alcanza_para_dudar():
    assert reglas([*BASE, n(4, 2, "Instituto Vial Provincial", "organo_linea")])[("persona_propia_dentro", 4)].gravedad == "media"


def test_la_norma_de_la_entidad_no_es_la_de_los_distritos_que_cuelgan_de_ella():
    os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
    from app.servicios.organigramas import almacen
    provincia = n(1, None, "Municipalidad Provincial de Pruebas", tipo="municipalidad")
    distrito = n(3, 1, "Municipalidad Distrital de Ensayos", tipo="municipalidad", origen="manual", norma="")
    f = [provincia, n(2, 1, "Alcaldía", "alta_direccion", norma="Ordenanza provincial"), distrito,
         *(n(i, 3, f"Gerencia {i}", "organo_linea", norma="Ordenanza distrital") for i in range(4, 8))]
    f = [{**x, "fuente": x["norma"], "url_fuente": "", "fecha_consulta": ""} for x in f]
    assert almacen._referencia(almacen.Juego(f[0], 1, f, []), None)["norma"] == "Ordenanza provincial"


def test_la_doble_dependencia_no_se_calla():
    f = [*BASE, n(4, 3, "Dirección Regional", "organo_linea")]
    r = reglas(f, [dep(4, 3, "art. 9", "Depende administrativamente"), dep(4, 2, "art. 9", "Depende técnica y normativamente")])
    assert ("doble_dependencia_oculta", 4) in r and ("depende_de_otro", 4) not in r


def test_la_dependencia_tecnica_de_un_ministerio_y_la_presupuestal_del_pliego():
    f = [*BASE, n(4, 3, "Dirección Regional", "organo_linea")]
    texto = "Relación técnico normativa con el Ministerio y administrativa con el pliego"
    pliego = {**dep(4, 1, texto=texto), "datos": {"tipo": "depende_de", "condicion": "presupuestal"}}
    assert ("doble_dependencia_oculta", 4) not in reglas(f, [dep(4, 3), pliego])
    ministerio = {**dep(4, None, texto=texto), "datos": {"tipo": "otro", "condicion": "técnico-normativa", "destino": "Ministerio"}}
    assert "Ministerio" in reglas(f, [dep(4, 3), pliego, ministerio])[("doble_dependencia_oculta", 4)].dice


def test_un_organo_no_cuelga_de_una_unidad_organica():
    f = [*BASE, n(4, 3, "Unidad de Pagos", "unidad_organica"), n(5, 4, "Dirección General de Aguas", "organo_linea")]
    assert ("nivel_incoherente", 5) in reglas(f)


def test_duplicados_solo_cuando_lo_parecen():
    f = [*BASE, n(4, 2, "Oficina de Tesorería"), n(5, 3, "Oficina de la Tesorería", origen="manual"), n(6, 2, "Intendencia A"),
         n(7, 2, "Intendencia B"), n(8, 2, "Dirección de Aguas"), n(9, 8, "Dirección de Normatividad"), n(10, 6, "Dirección de Normatividad")]
    assert [k[1] for k in reglas(f) if k[0] == "duplicado"] == [5]


def test_lo_que_esta_en_la_norma_y_falta_en_el_dibujo():
    foto = {"etiqueta": "ROF", "nodos": [{"codigo": "1", "nombre": "Despacho Ministerial", "padre": "", "categoria": ""},
                                         {"codigo": "2", "nombre": "Dirección General de Suelos", "padre": "1", "categoria": ""}]}
    hs = aud.revisar(RAIZ, BASE, foto=foto).hallazgos
    assert [h.nombre for h in hs if h.regla == "omitido"] == ["Dirección General de Suelos"]


def test_nada_es_verificado_sin_el_cotejo_de_una_persona():
    limpio = {"etiqueta": "ROF", "nodos": [{"codigo": "1", "nombre": "Despacho Ministerial", "padre": "", "categoria": ""},
                                           {"codigo": "2", "nombre": "Secretaría General", "padre": "1", "categoria": ""}]}
    assert aud.revisar(RAIZ, BASE).estado == "sin_verificar"
    assert aud.revisar(RAIZ, BASE, foto=limpio).estado == "parcial"
    assert aud.revisar(RAIZ, BASE, cotejo={"documento": "ROF", "completo": True}).estado == "verificado"
    grave = {"regla": "omitido", "gravedad": "grave", "institucion_id": 1, "nombre": "X", "dice": "", "sustento": "", "correccion": ""}
    assert aud.revisar(RAIZ, BASE, cotejo={"documento": "ROF", "completo": True}, observadas=[grave]).estado == "parcial"
    assert aud.revisar(RAIZ, [{**x, "norma": ""} for x in BASE]).estado == "construccion"
    assert aud.revisar(RAIZ, [RAIZ]).estado == "construccion"


def test_una_defensoria_no_es_defensa_juridica():
    f = [*BASE, n(4, 2, "Defensoría del Usuario", "organo_defensa"), n(5, 2, "Procuraduría Pública", "organo_defensa")]
    assert ("clase_dudosa", 4) in reglas(f) and ("clase_dudosa", 5) not in reglas(f)


def test_el_organo_especializado_depende_del_despacho_y_no_es_defensa_ni_apoyo():
    f = [*BASE, n(4, 2, "Defensoría del Usuario", "organo_especializado"), n(5, 2, "Tribunal de Disciplina", "organo_especializado")]
    assert not {4, 5} & {i for _, i in reglas(f)}
    o, padre = dibujados(dib.armar(f[0], f))[4]
    assert (o["vinculo"], o["trazo"], padre) == ("jerarquica", "continua", 2)


def dibujados(d):
    return {o["id"]: (o, padre and padre["id"]) for o, padre in dib.recorrer(d)}


def test_el_dibujo_deja_fuera_lo_ajeno_y_dice_por_que():
    f = [*BASE, n(9, 2, "Sindicato de Pruebas", tipo="organizacion", origen="manual"), n(10, 1, "Empresa S.A.", tipo="empresa", origen="manual"),
         n(11, 3, "Instituto Nacional", "adscrito", tipo="organismo"), n(12, 11, "Jefatura", "alta_direccion"),
         n(13, 3, "Oficina sin papeles", origen="manual", norma="")]
    d = dib.armar(f[0], f)
    assert set(dibujados(d)) == {2, 3}
    assert [(a["id"], a["propio"]) for a in d["adscritos"]] == [(11, True)]
    assert {x["id"]: x["motivo"] for x in d["fuera"]} == {9: "organizacion", 10: "ajena", 13: "sin_documento"}
    assert not [h for h in dib.pendientes(d, aud.revisar(f[0], f).hallazgos) if h.donde == "dibujo"]


def test_si_todo_se_cargo_a_mano_no_se_esconde_nada():
    f = [RAIZ, n(2, 1, "Oficina A", origen="manual", norma=""), n(3, 1, "Oficina B", origen="manual", norma="")]
    d = dib.armar(f[0], f)
    assert d["cabezas"][0]["clase"] == "entidad" and set(dibujados(d)) == {1, 2, 3} and not d["fuera"]
    assert dibujados(d)[2][0]["sin_sustento"]


def test_lo_que_declara_el_oficial_entra_como_dato():
    f = [RAIZ, n(2, 1, "Consejo Regional", "alta_direccion"), n(3, 1, "Gobernación", "alta_direccion"), n(4, 3, "Vicegobernación", "alta_direccion"),
         n(5, 1, "Consejo de Coordinación", "comision"), n(6, 3, "Dirección Subregional", "organo_desconcentrado")]
    d = dib.armar(f[0], f, (), {"cabezas": [{"a": 2, "b": 3, "vinculo": "coordinacion"}], "dentro": {"4": 3}, "bandas": {"6": "Órganos descentralizados"}})
    v = dibujados(d)
    assert {c["id"] for c in d["cabezas"]} == {2, 3} and v[5][1] == 3 and 4 not in v
    assert v[3][0]["dentro"] == [{"id": 4, "nombre": "Vicegobernación"}] and v[6][0]["banda"] == "Órganos descentralizados"


def test_la_segunda_dependencia_y_las_ramas_iguales_o_de_otra_norma():
    f = [*BASE, *(n(20 + i, 3, f"Unidad Territorial {i}", "organo_desconcentrado") for i in range(4)),
         *(n(30 + i, 20 + i, "Área de Gestión") for i in range(4)), n(40, 3, "Dirección Regional", "organo_linea", norma="Otro ROF"),
         n(41, 40, "Oficina", norma="Otro ROF")]
    ministerio = {**dep(40, None), "datos": {"tipo": "otro", "condicion": "técnico-normativa", "destino": "Ministerio B"}}
    v = {k: o for k, (o, _) in dibujados(dib.armar(f[0], f, [ministerio])).items()}
    assert v[20]["cerrado"] and v[40]["cerrado"] and v[40]["otra_norma"] == "Otro ROF" and "otra_norma" not in v[41]
    assert v[40]["ademas"][0]["nombre"] == "Ministerio B" and v[40]["ademas"][0]["vinculo"] == "funcional"


def test_estar_adscrita_a_un_ministerio_no_lo_hace_adscrito_suyo():
    rel = lambda destino, i: {"id": i, "institucion_id": 1, "destino_id": None, "cita": "art. 5", "datos": {"tipo": "adscrito", "destino": destino}}
    d = dib.armar(RAIZ, BASE, [rel("Ministerio de Cultura", 1), rel("Instituto Geológico", 2)])
    assert [a["nombre"] for a in d["adscritos"]] == ["Instituto Geológico"]


def test_las_adscritas_no_se_repiten_y_toda_la_clase_se_pliega_igual():
    f = [*BASE, n(11, 3, "Instituto Geológico", "adscrito", tipo="organismo"),
         *(n(20 + i, 3, f"Dirección Subregional {i}", "organo_desconcentrado") for i in range(5)),
         *(n(30 + i, 20 + i, "Área de Gestión") for i in range(5)), n(40, 20, "Oficina de más")]
    rel = {"id": 5, "institucion_id": 1, "destino_id": None, "cita": "art. 5", "datos": {"tipo": "adscrito", "destino": "Instituto Geológico (INGEO)"}}
    d = dib.armar(f[0], f, [rel])
    assert len(d["adscritos"]) == 1 and all(dibujados(d)[20 + i][0]["cerrado"] for i in range(5))


def test_una_oficina_regional_no_se_dice_ajena_y_un_programa_se_dibuja():
    f = [*BASE, n(50, 1, "OSIPTEL, Oficina Desconcentrada de Ayacucho", tipo="organismo", origen="manual"),
         n(51, 1, "Municipalidad Provincial de Lucanas", tipo="municipalidad", origen="manual"),
         n(52, 1, "Programa Nacional de Becas", "programa", tipo="regulador", origen="import"),
         n(53, 1, "Cámara de Diputados", "alta_direccion", tipo="poder", origen="manual"), n(54, 53, "Pleno")]
    d = dib.armar(f[0], f, [])
    assert {x["id"]: x["motivo"] for x in d["fuera"]} == {50: "oficina", 51: "ajena"} and 52 in dibujados(d)
    assert dibujados(d)[53][0]["cerrado"]


def test_verificado_vale_mientras_el_dibujo_sea_el_que_se_cotejo():
    d = rev.mirar(RAIZ, BASE, [])
    cotejo = {"id": 1, "tipo": "cotejo", "datos": {"documento": "ROF", "completo": True, "asistido": False, "foto": d["foto"]}}
    assert rev.mirar(RAIZ, BASE, [], pasos=[cotejo])["estado"] == "verificado"
    r = rev.mirar(RAIZ, [*BASE, n(4, 2, "Oficina Nueva", "organo_apoyo")], [], pasos=[cotejo])
    assert r["estado"] == "parcial" and r["cambios"] == ["Se añadió «Oficina Nueva»."]
    for otro in ({"completo": False}, {"asistido": True}):
        assert rev.mirar(RAIZ, BASE, [], pasos=[{**cotejo, "datos": {**cotejo["datos"], **otro}}])["estado"] == "parcial"


def test_los_cambios_se_dicen_uno_por_uno():
    antes = {"1": [None, "A", "", "jerarquica", "continua"], "2": ["1", "B", "", "jerarquica", "continua"], "3": ["1", "C", "", "jerarquica", "continua"]}
    ahora = {"1": antes["1"], "2": ["3", "B", "linea", "jerarquica", "continua"], "3": ["1", "Z", "", "jerarquica", "discontinua"]}
    assert rev.cambios(antes, ahora) == ["«B» cambió de clase.", "«B» pasó a depender de «Z».", "«C» ahora se llama «Z».", "«Z» cambió de línea."]
    assert rev.cambios(antes, antes) == []


def test_una_observacion_dada_por_buena_vuelve_si_dice_otra_cosa():
    f = [*BASE, n(4, 2, "Oficina General de Administración", "organo_apoyo")]
    r = rev.mirar(RAIZ, f, [dep(4, 3)])
    o = next(x for x in r["observaciones"] if x["regla"] == "depende_de_otro")
    paso = {"id": 7, "tipo": "conforme", "datos": {"clave": o["clave"], "dice": o["dice"], "motivo": "Así está en el oficial"}}
    r = rev.mirar(RAIZ, f, [dep(4, 3)], pasos=[paso])
    assert [x["clave"] for x in r["conformes"]] == [o["clave"]] and o["clave"] not in {x["clave"] for x in r["observaciones"]}
    movido = [*BASE, n(5, 2, "Gabinete", "organo_apoyo"), n(4, 5, "Oficina General de Administración", "organo_apoyo")]
    assert o["clave"] in {x["clave"] for x in rev.mirar(RAIZ, movido, [dep(4, 3)], pasos=[paso])["observaciones"]}
    abierta = rev.mirar(RAIZ, f, [dep(4, 3)], pasos=[paso, {"id": 8, "tipo": "reabrir", "datos": {"clave": o["clave"], "motivo": "No"}}])
    assert not abierta["conformes"]


def test_lo_que_anota_una_persona_pesa_como_una_regla():
    foto = rev.mirar(RAIZ, BASE, [])["foto"]
    pasos = [{"id": 1, "tipo": "cotejo", "datos": {"documento": "ROF", "completo": True, "asistido": False, "foto": foto}},
             {"id": 2, "tipo": "observacion", "datos": {"institucion_id": 3, "nombre": "Secretaría General", "gravedad": "grave",
                                                        "dice": "El oficial la dibuja aparte.", "sustento": "ROF, p. 3", "correccion": ""}}]
    r = rev.mirar(RAIZ, BASE, [], pasos=pasos)
    clave = "observacion-2:3"
    assert r["estado"] == "parcial" and clave in {o["clave"] for o in r["observaciones"]}
    pasos.append({"id": 3, "tipo": "conforme", "datos": {"clave": clave, "dice": "El oficial la dibuja aparte.", "motivo": "Corregido"}})
    assert rev.mirar(RAIZ, BASE, [], pasos=pasos)["estado"] == "verificado"


def test_los_organos_se_cuentan_una_sola_vez_y_sin_lo_que_quedo_fuera():
    r = rev.mirar(RAIZ, [*BASE, n(9, 2, "Unidad Suelta", origen="manual", norma="")], [dep(3, 2)])
    assert [f["id"] for f in r["dibujo"]["fuera"]] == [9]
    assert (r["organos"], r["sin_cita"]) == (2, 1)


def test_la_lista_guarda_cada_entidad_y_nota_cualquier_cambio(monkeypatch):
    os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
    from app.servicios.organigramas import almacen

    veces, mirar = [], rev.mirar
    monkeypatch.setattr(almacen, "_resumenes", {})
    monkeypatch.setattr(almacen.revision, "mirar", lambda *a: veces.append(1) or mirar(*a))
    juego = lambda filas, hechos=(): almacen.Juego(RAIZ, RAIZ["id"], filas, list(hechos))  # noqa: E731
    primero = almacen._resumen(juego(BASE))
    assert almacen._resumen(juego([dict(f) for f in BASE])) == primero and len(veces) == 1
    assert almacen._resumen(juego([*BASE, n(9, 2, "Oficina Nueva")]))["organos"] == primero["organos"] + 1
    almacen._resumen(juego(BASE, [dep(3, 2)]))
    assert len(veces) == 3


def test_depender_de_la_contraloria_no_es_estar_mal_ubicado():
    f = [*BASE, n(4, 2, "Órgano de Control Institucional", "organo_control"), n(5, 2, "Procuraduría Pública", "organo_defensa"),
         n(6, 2, "Oficina de Pruebas", "organo_apoyo"), n(30, None, "Contraloría de Pruebas", tipo="autonomo")]
    r = reglas(f, [dep(4, 30), dep(5, 30), dep(6, 30)])
    assert ("depende_de_otro", 4) not in r and ("depende_de_otro", 5) not in r and ("depende_de_otro", 6) in r
    # Dentro de la entidad sí se comprueba: su norma dice Secretaría General y cuelga del Despacho.
    assert ("depende_de_otro", 4) in reglas(f, [dep(4, 3)])


def test_lo_que_dice_la_estructura_cargada_ya_no_se_duda():
    f = [*BASE, n(4, 2, "Gerencia de Administración", "organo_linea"), n(5, 2, "Primera Cámara", "alta_direccion"),
         n(6, 5, "Comisión de Justicia", "comision", origen="manual"), n(7, 2, "Segunda Cámara", "alta_direccion"),
         n(8, 7, "Comisión de Justicia", "comision")]
    sin = reglas(f)
    assert ("clase_dudosa", 4) in sin and any(k[0] == "duplicado" for k in sin)
    foto = {"etiqueta": "ROF", "nodos": [{"codigo": str(x["id"]), "padre": str(x["parent_id"]), "nombre": x["nombre"],
                                          "categoria": x["categoria"], "institucion_id": x["id"]} for x in f[1:]]}
    con = reglas(f, foto=foto)
    assert ("clase_dudosa", 4) not in con and not any(k[0] == "duplicado" for k in con)


def test_un_programa_con_su_propio_manual_no_es_una_omision():
    foto = {"etiqueta": "ROF", "nodos": [{"codigo": str(x["id"]), "padre": "" if x["parent_id"] == 1 else str(x["parent_id"]), "nombre": x["nombre"],
                                          "categoria": x["categoria"], "institucion_id": x["id"]} for x in BASE[1:]]}
    f = [*BASE, n(4, 2, "Programa de Becas", "programa", tipo="programa"), n(5, 4, "Dirección Ejecutiva", "unidad_organica")]
    assert {("no_consta", 4), ("no_consta", 5)} <= set(reglas(f, foto=foto))
    assert not any(k[0] == "no_consta" for k in reglas(f, [dep(4, 2)], foto=foto))


def test_a_una_unidad_funcional_no_le_falta_clase():
    r = reglas([*BASE, n(4, 2, "Unidad Funcional de Pruebas"), n(5, 2, "Oficina de Pruebas")])
    assert ("sin_clase", 4) not in r and ("no_se_grafica", 4) in r and ("sin_clase", 5) in r


def test_un_punto_de_atencion_no_es_organo_y_se_dice_fuera():
    puntos = [n(20, 2, "Seguro Integral, módulo de atención del Centro MAC Pruebas", origen="manual", norma=""),
              n(21, 2, "Centro Emergencia Mujer Pruebas (Programa Aurora)", origen="manual", norma="", tipo="programa"),
              n(22, 1, "Centro Emergencia Mujer Otra (Programa Aurora)", origen="manual", norma="", tipo="organismo")]
    f = [*BASE, *puntos, n(23, 2, "Oficina de Pruebas", origen="manual", norma="")]
    r, d = reglas(f), dib.armar(f[0], f)
    assert not {20, 21} & {i for _, i in r} and {("sin_clase", 23), ("anadido_a_mano", 23)} <= set(r)
    assert {x["id"]: x["motivo"] for x in d["fuera"]} == {20: "punto", 21: "punto", 22: "punto", 23: "sin_documento"}
    assert d["motivos"]["punto"]
    # Tampoco es órgano donde aún no hay ningún organigrama cargado; una oficina, ahí, sí se dibuja.
    solo = [RAIZ, n(20, 1, "Centro de Atención de Servicios de Pruebas", origen="manual", norma=""), n(23, 1, "Oficina de Pruebas", origen="manual", norma="")]
    assert set(dibujados(dib.armar(solo[0], solo))) == {23}


def test_el_punto_de_atencion_que_nombra_un_reglamento_es_lo_que_el_reglamento_diga():
    nombre = "Centro de Atención de Pruebas"
    for con in ({"clase": "organo_desconcentrado", "norma": ""}, {"norma": "ROF"}, {"norma": "", "origen": "organigrama"}):
        f = [*BASE, n(20, 2, nombre, con.get("clase", ""), origen=con.get("origen", "manual"), norma=con["norma"])]
        assert not [x for x in dib.armar(f[0], f)["fuera"] if x["motivo"] == "punto"]


# --- cuando el oficial no dibuja el árbol del Directorio (2026-12-29) ----------------------------------------------------------
def _parlamento():
    filas = [n(1, None, "Congreso", "", "poder"), n(2, 1, "Pleno", "alta_direccion"), n(3, 1, "Comisión Directiva", "alta_direccion"),
             n(4, 1, "Presidencia", "alta_direccion"), n(5, 4, "Oficialía Mayor", "alta_direccion", norma="ROF viejo"),
             n(6, 5, "Dirección Antigua", "organo_linea", norma="ROF viejo"), n(7, 6, "Departamento Antiguo", "unidad_organica", norma="ROF viejo"),
             n(8, 1, "Cámara", "alta_direccion", "poder"), n(9, 8, "Presidencia de la Cámara", "alta_direccion"),
             n(10, 8, "Comisión de Salud", "comision"), n(11, 4, "Oficina de Defensa de las Leyes", "organo_asesoramiento")]
    datos = {"cuelga": {"4": 3, "5": 4, "9": 3}, "tambien": {"9": [4]}, "fuera": {"2": "no_dibujado", "8": "no_dibujado", "6": "anterior"}}
    return filas, datos


def test_el_dibujo_sigue_al_oficial_y_el_directorio_no_se_mueve():
    filas, datos = _parlamento()
    d = dib.armar(filas[0], filas, [], datos)
    cajas = {o["id"]: (padre or {}).get("id") for o, padre in dib.recorrer(d)}
    assert cajas == {3: None, 4: 3, 5: 4, 9: 3, 11: 4}                     # encabeza la única que queda en el primer nivel
    assert {f["id"]: f["motivo"] for f in d["fuera"]} == {2: "no_dibujado", 8: "no_dibujado", 6: "anterior"}     # la rama, no cada hoja
    assert next(o for o, _ in dib.recorrer(d) if o["id"] == 9)["ademas"][0]["id"] == 4
    assert filas[3]["parent_id"] == 1 and filas[8]["parent_id"] == 8


def test_lo_que_declara_el_oficial_no_se_observa_y_lo_demas_si():
    filas, datos = _parlamento()
    norma = {"etiqueta": "ROF", "nodos": [{"codigo": str(f["id"]), "nombre": f["nombre"], "padre": str(f["parent_id"]) if f["parent_id"] != 1 else "",
                                         "categoria": f["categoria"], "institucion_id": f["id"]} for f in filas[1:] if f["norma"] == "ROF"]}
    sin = rev.mirar(filas[0], filas, [], None, norma)
    assert {o["institucion_id"] for o in sin["observaciones"] if o["regla"] == "no_consta"} == {5, 6, 7}     # lo derogado se avisa
    con = rev.mirar(filas[0], filas, [], {"documento": "Organigrama 2026", "datos": datos}, norma)
    assert not [o for o in con["observaciones"] if o["gravedad"] == "grave" or o["regla"] == "no_consta"]
    assert con["organos"] == 5


def test_un_lugar_declarado_que_ya_no_existe_se_ignora():
    filas, _ = _parlamento()
    d = dib.armar(filas[0], filas, [], {"cuelga": {"4": 99, "99": 4}, "fuera": {"77": "anterior"}, "tambien": {"4": [98]}})
    assert {o["id"] for o, _ in dib.recorrer(d)} == {f["id"] for f in filas} and not d["fuera"]
