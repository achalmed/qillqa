"""El conocimiento institucional del Directorio (servicios/conocimiento, 2026-12-24): leer el YAML, ubicar los órganos,
planear altas, cambios y bajas, y comparar dos estructuras. Datos inventados, sin base."""
import pytest

from app.servicios.conocimiento import estructura as est
from app.servicios.conocimiento import lectura, plan, prompt
from app.servicios.conocimiento import vocabulario as voc


def n(id, padre, nombre, activo=True, siglas=""):
    return {"id": id, "parent_id": padre, "nombre": nombre, "siglas": siglas, "activo": activo, "orden": 0, "categoria": ""}


ARBOL = [
    n(1, None, "Ministerio de Pruebas", siglas="MP"),
    n(2, 1, "Secretaría General"),
    n(3, 2, "Oficina General de Planeamiento"),
    n(4, 1, "Dirección General de Aguas"),
    n(5, 4, "Dirección de Normatividad"),
    n(6, 1, "Dirección General de Suelos"),
    n(7, 6, "Dirección de Normatividad"),
    n(99, None, "Otra entidad"),
]

YAML = """
Aquí va el resultado:
```yaml
tipo: conocimiento-institucional
version: 1
entidad: {id: 1, nombre: Ministerio de Pruebas}
fuente: {clave: rof-2026, tipo: rof, titulo: ROF del Ministerio de Pruebas, norma: "RM 001-2026", vigente_desde: 2026-07-11}
estructura:
  - {codigo: "01", nombre: Secretaría General, padre: ""}
  - {codigo: "01.1", nombre: Oficina General de Planeamiento, padre: "01"}
organos:
  - raiz: true
    nombre: Ministerio de Pruebas
    hechos:
      - {clase: naturaleza, texto: "Es un organismo del Poder Ejecutivo.", cita: "art. 1"}
  - id: 3
    nombre: Oficina General de Planeamiento
    completo: [funcion]
    hechos:
      - {clase: funciones, clave: a, texto: "Asesorar en la formulación de planes.", cita: "art. 48, lit. a"}
      - {clase: funcion, clave: b, texto: "Dirigir el proceso de modernización.", cita: "art. 48, lit. b"}
      - {clase: relacion, texto: "Depende de la Secretaría General.", cita: "art. 47", destino: Secretaría General, datos: {tipo: depende_de}}
  - nombre: Dirección de Normatividad
    padre: Dirección General de Suelos
    hechos:
      - {clase: funcion, texto: "Proponer normas de suelos.", calidad: inferido}
  - nombre: Dirección de Normatividad
    hechos:
      - {clase: funcion, texto: "Sin padre no se sabe cuál.", cita: "art. 9"}
  - nombre: Oficina que no existe
    hechos:
      - {clase: funcion, texto: "Algo.", cita: "art. 2"}
      - {clase: inventada, texto: "No va."}
      - {clase: funcion, texto: "Dice extraído pero no cita."}
```
Espero que sirva.
"""


def vig(id, inst, clase, texto, clave="", titulo=""):
    return {"id": id, "institucion_id": inst, "clase": clase, "clave": clave, "titulo": titulo, "texto": texto,
            "datos": {}, "destino_id": None, "cita": "", "calidad": "extraido", "fuente_id": 1}


def test_lee_el_yaml_entre_el_texto_del_asistente():
    lec = lectura.leer(YAML)
    assert lec.entidad["id"] == 1 and lec.fuente["clave"] == "rof-2026" and lec.fuente["vigente_desde"].year == 2026
    assert len(lec.estructura) == 2 and len(lec.organos) == 5
    planeamiento = lec.organos[1]
    assert [h["clase"] for h in planeamiento["hechos"]] == ["funcion", "funcion", "relacion"]   # «funciones» es funcion
    assert planeamiento["completo"] == ["funcion"]
    assert planeamiento["hechos"][2]["datos"] == {"tipo": "depende_de", "destino": "Secretaría General"}


def test_lo_que_se_dice_extraido_sin_cita_queda_por_verificar_y_la_clase_desconocida_se_avisa():
    lec = lectura.leer(YAML)
    ultimo = lec.organos[4]["hechos"]
    assert [h["calidad"] for h in ultimo] == ["extraido", "por_verificar"]
    assert any("inventada" in a for a in lec.avisos) and any("no trae cita" in a for a in lec.avisos)
    assert lec.organos[2]["hechos"][0]["calidad"] == "inferido"       # lo inferido no necesita cita


@pytest.mark.parametrize("texto, motivo", [
    ("", "nada pegado"),
    ("tipo: otra-cosa\nversion: 1", "tipo: conocimiento-institucional"),
    ("tipo: conocimiento-institucional\nversion: 9\nentidad: {id: 1}", "versión"),
    ("tipo: conocimiento-institucional\nversion: 1\nentidad: {id: 1}\nfuente: {tipo: rof}", "fuente.titulo"),
    ("tipo: conocimiento-institucional\nversion: 1\nentidad: {id: 1}\nfuente: {titulo: X}", "ningún órgano"),
    ("tipo: [sin cerrar", "YAML válido"),
])
def test_lo_que_no_se_puede_leer_dice_por_que(texto, motivo):
    with pytest.raises(ValueError, match=motivo):
        lectura.leer(texto)


def test_ubica_por_id_por_nombre_y_por_padre_y_no_adivina():
    p = plan.planear(lectura.leer(YAML), 1, ARBOL, [])
    por = {(o["n"]): o for o in p["organos"]}
    assert por[0]["institucion_id"] == 1 and por[1]["institucion_id"] == 3
    assert por[2]["institucion_id"] == 7 and por[2]["ruta"] == "Dirección General de Suelos"
    assert por[3]["institucion_id"] is None and "padre" in por[3]["motivo"]            # dos se llaman igual
    assert por[4]["institucion_id"] is None and "no está" in por[4]["motivo"]
    assert p["resumen"]["sin_ubicar"] == 2 and p["resumen"]["alta"] == 5
    assert plan.ubicar({"id": 99, "nombre": ""}, 1, plan.descendientes(1, ARBOL))[0] is None   # un id de otra entidad


def test_el_plan_distingue_igual_cambio_alta_y_baja():
    vigentes = [
        vig(10, 3, "funcion", "Asesorar en la formulación de planes", clave="c"),      # igual, aunque cambió de literal
        vig(11, 3, "funcion", "Dirigir el proceso de modernización institucional."),   # parecido: cambio
        vig(12, 3, "funcion", "Administrar el archivo central."),                      # ya no viene: baja
        vig(13, 1, "naturaleza", "Era otra cosa completamente distinta."),             # única por órgano: cambio
        vig(14, 2, "funcion", "De otro órgano que el YAML no trae."),                  # no se toca
    ]
    p = plan.planear(lectura.leer(YAML), 1, ARBOL, vigentes)
    ops = {o["n"]: {x["ref"]: x for x in o["ops"]} for o in p["organos"]}
    assert ops[1]["1.0"]["op"] == "igual" and ops[1]["1.0"]["anterior"]["id"] == 10
    assert ops[1]["1.1"]["op"] == "cambio" and ops[1]["1.1"]["anterior"]["id"] == 11
    assert ops[1]["1.2"]["op"] == "alta"
    assert ops[1]["1.b12"]["op"] == "baja"
    assert ops[0]["0.0"]["op"] == "cambio" and ops[0]["0.0"]["anterior"]["id"] == 13
    assert p["resumen"] == {"alta": 2, "cambio": 2, "igual": 1, "baja": 1, "sin_ubicar": 2, "organos": 3}


def test_sin_completo_lo_que_no_viene_no_se_da_de_baja():
    texto = YAML.replace("    completo: [funcion]\n", "")
    p = plan.planear(lectura.leer(texto), 1, ARBOL, [vig(12, 3, "funcion", "Administrar el archivo central.")])
    assert p["resumen"]["baja"] == 0


def test_cargar_dos_veces_lo_mismo_no_cambia_nada():
    lec = lectura.leer(YAML)
    primera = plan.planear(lec, 1, ARBOL, [])
    vigentes, k = [], 100
    for o in primera["organos"]:
        for op in o["ops"]:
            k += 1
            vigentes.append({**vig(k, o["institucion_id"], op["clase"], op["texto"], op["clave"], op["titulo"]), "datos": op["datos"]})
    segunda = plan.planear(lec, 1, ARBOL, vigentes)
    assert segunda["resumen"]["alta"] == segunda["resumen"]["cambio"] == segunda["resumen"]["baja"] == 0
    assert segunda["resumen"]["igual"] == 5


def test_comparar_estructuras_dice_movidos_renombrados_altas_y_bajas():
    antes = est.foto_del_arbol(1, ARBOL)
    assert len(antes) == 6 and antes[0]["padre"] == ""
    despues = [
        {"codigo": "01", "nombre": "Secretaría General", "padre": ""},
        {"codigo": "02", "nombre": "Dirección General de Aguas", "padre": ""},
        {"codigo": "02.1", "nombre": "Dirección de Normatividad", "padre": "02"},
        {"codigo": "02.2", "nombre": "Oficina General de Planeamiento", "padre": "02"},          # se movió
        {"codigo": "03", "nombre": "Dirección General de Suelos y Subsuelos", "padre": ""},      # cambió de nombre
        {"codigo": "04", "nombre": "Oficina de Integridad", "padre": ""},                        # nueva
    ]
    c = est.comparar(antes, despues)
    assert c["iguales"] == 3
    assert c["movidos"] == [{"nombre": "Oficina General de Planeamiento", "de": "Secretaría General",
                             "a": "Dirección General de Aguas", "institucion_id": 3}]
    # «Dirección de Normatividad» la llevan dos: aunque una sobre, no se dice que se movió.
    assert c["renombrados"][0]["antes"] == "Dirección General de Suelos" and c["renombrados"][0]["institucion_id"] == 6
    assert [a["nombre"] for a in c["altas"]] == ["Oficina de Integridad"]
    assert [b["nombre"] for b in c["bajas"]] == ["Dirección de Normatividad"]             # la de Suelos ya no figura


def test_el_prompt_lleva_los_organos_con_su_id_y_el_formato_que_se_lee():
    dentro = plan.descendientes(1, ARBOL)
    organos = prompt.lista_de_organos(1, dentro)
    assert "- id 2: Secretaría General" in organos and "  - id 3: Oficina General de Planeamiento" in organos
    assert "Otra entidad" not in organos
    texto = prompt.armar("rof", {"id": 1, "nombre": "Ministerio de Pruebas", "siglas": "MP"}, organos)
    assert "tipo: conocimiento-institucional" in texto and "entidad: {id: 1," in texto and "`funcion`" in texto
    # El ejemplo del prompt es un YAML que el lector acepta tal cual.
    ejemplo = texto.split("```yaml\n")[1].split("```")[0]
    lec = lectura.leer(ejemplo)
    assert lec.hechos == 5 and not [a for a in lec.avisos if "clase" in a]
    for doc in prompt.DOCUMENTOS:
        assert "Qué extraer" in prompt.armar(doc, {"id": 1, "nombre": "X", "siglas": ""}, "")


def test_un_nodo_sin_padre_declarado_no_se_da_por_movido():
    antes = est.foto_del_arbol(1, ARBOL)
    despues = [{"codigo": "07.1", "nombre": "Oficina General de Planeamiento", "padre": ""}]      # la fuente no dice de quién depende
    c = est.comparar(antes, despues)
    assert c["iguales"] == 1 and not c["movidos"]


def test_el_sobre_del_organigrama_conserva_el_lugar_y_declara_lo_que_cambio():
    nuevos = [
        {"codigo": "01", "nombre": "Secretaría General", "padre": "", "categoria": "alta_direccion"},
        {"codigo": "07.1", "nombre": "Oficina General de Planeamiento y Modernización", "padre": "", "siglas": "OGPM"},  # renombrada, sin padre
        {"codigo": "09.1", "nombre": "Dirección General de Aguas", "padre": ""},
        {"codigo": "09.1.1", "nombre": "Dirección de Normatividad", "padre": "09.1"},
        {"codigo": "09.1.2", "nombre": "Dirección de Riego", "padre": "09.1"},
    ]
    nuevos.append({"codigo": "10.2.1", "nombre": "Superintendencia de Pruebas", "padre": "", "categoria": "adscrito"})
    sobre, fuera = est.sobre_organigrama(1, ARBOL, nuevos)
    assert fuera == ["Superintendencia de Pruebas"]                # un adscrito que hoy no cuelga de la entidad no se crea
    assert [x["nombre"] for x in sobre] == ["Secretaría General", "Dirección General de Aguas"]
    sg, aguas = sobre
    assert sg["categoria"] == "alta_direccion" and not sg["antes"]
    assert sg["hijos"][0]["nombre"].endswith("Modernización") and sg["hijos"][0]["antes"] == ["Oficina General de Planeamiento"]
    assert sg["hijos"][0]["siglas"] == "OGPM"                      # se quedó bajo la Secretaría General, donde está hoy
    assert [h["nombre"] for h in aguas["hijos"]] == ["Dirección de Normatividad", "Dirección de Riego"]
    assert not any("_codigo" in x for x in sobre)


def test_la_busqueda_no_distingue_el_plural():
    assert [voc.raiz(p) for p in "gastos tributarios funciones ley deudas".split()] == ["gasto", "tributario", "funcion", "ley", "deuda"]


def test_un_adscrito_que_no_cuelga_de_la_entidad_no_cuenta_como_organo_nuevo():
    from app.servicios.conocimiento import estructura as est
    comparacion = {"iguales": 3, "movidos": [], "renombrados": [], "bajas": [],
                   "altas": [{"nombre": "Superintendencia de Ensayo", "bajo": "", "codigo": "10.1"},
                             {"nombre": "Oficina Nueva", "bajo": "Secretaría General", "codigo": "05.9"}]}
    nuevos = [{"nombre": "Superintendencia de Ensayo", "categoria": "adscrito"}, {"nombre": "Oficina Nueva", "categoria": "organo_apoyo"}]
    r = est.apartar_adscritos(comparacion, nuevos)
    assert [a["nombre"] for a in r["altas"]] == ["Oficina Nueva"]
    assert r["fuera"] == ["Superintendencia de Ensayo"]
    assert r["iguales"] == 3


def test_dos_fotos_con_los_mismos_organos_son_la_misma_estructura():
    from app.servicios.conocimiento import estructura as est
    a = [{"nombre": "Despacho Ministerial", "padre": "", "institucion_id": 5}, {"nombre": "Secretaría General", "padre": "01"}]
    b = [{"nombre": "Secretaria general", "padre": "01"}, {"nombre": "Despacho Ministerial", "padre": ""}]
    assert est.misma(a, b)
    assert not est.misma(a, b + [{"nombre": "Oficina Nueva", "padre": "01"}])


# ── El organigrama propio: lo que cuelga de la entidad pero es de otra no se toca (2026-12-24, el MEF en producción) ──

_MINISTERIO = [
    {"id": 1, "parent_id": None, "nombre": "Ministerio", "activo": True, "origen": "import"},
    {"id": 2, "parent_id": 1, "nombre": "Despacho Ministerial", "activo": True, "origen": "organigrama"},
    {"id": 3, "parent_id": 2, "nombre": "Órgano de Control Institucional", "activo": True, "origen": "organigrama"},
    {"id": 10, "parent_id": 1, "nombre": "SUNAT", "activo": True, "origen": "import"},
    {"id": 11, "parent_id": 10, "nombre": "Órgano de Control Institucional", "activo": True, "origen": "organigrama"},
    {"id": 12, "parent_id": 10, "nombre": "Superintendencia Nacional de Aduanas y de Administración Tributaria, Oficina Zonal Ayacucho",
     "activo": True, "origen": "manual"},
    {"id": 20, "parent_id": 1, "nombre": "Banco de la Nación", "activo": True, "origen": "import"},
    {"id": 21, "parent_id": 20, "nombre": "Directorio", "activo": True, "origen": "organigrama"},
]


def test_el_organigrama_propio_no_cruza_a_otra_entidad():
    assert [n["id"] for n in est.propios(1, _MINISTERIO)] == [1, 2, 3]
    assert [n["institucion_id"] for n in est.foto_del_arbol(1, _MINISTERIO)] == [2, 3]
    # Una foto guardada no lleva `origen`: se toma entera.
    sin_origen = [{k: v for k, v in n.items() if k != "origen"} for n in _MINISTERIO]
    assert len(est.propios(1, sin_origen)) == len(_MINISTERIO)


def test_el_sobre_deja_fuera_a_los_adscritos_con_vida_propia():
    nuevos = [
        {"codigo": "01", "nombre": "Despacho Ministerial", "padre": "", "categoria": "alta_direccion"},
        {"codigo": "02", "nombre": "Órgano de Control Institucional", "padre": "", "categoria": "control"},
        {"codigo": "90", "nombre": "Superintendencia Nacional de Aduanas y de Administración Tributaria", "padre": "", "categoria": "adscrito"},
        {"codigo": "91", "nombre": "Banco de la Nación", "padre": "", "categoria": "adscrito"},
    ]
    nodos, fuera = est.sobre_organigrama(1, _MINISTERIO, nuevos)
    assert fuera == ["Superintendencia Nacional de Aduanas y de Administración Tributaria", "Banco de la Nación"]
    assert [n["nombre"] for n in nodos] == ["Despacho Ministerial"]
    # El control institucional es el del ministerio (se queda donde está), no el de la SUNAT.
    assert [(h["nombre"], h["antes"]) for h in nodos[0]["hijos"]] == [("Órgano de Control Institucional", [])]


def test_el_id_del_documento_manda_y_lo_que_no_desarrolla_se_queda():
    """El GORE Ayacucho (2026-12-24): órganos añadidos a mano salían como nuevos y se proponía la baja de las redes de salud."""
    arbol = [
        {"id": 1, "parent_id": None, "nombre": "Gobierno Regional", "tipo": "gobierno_regional", "activo": True, "origen": "import"},
        {"id": 2, "parent_id": 1, "nombre": "Dirección Regional de Salud", "tipo": "direccion", "activo": True, "origen": "organigrama"},
        {"id": 3, "parent_id": 2, "nombre": "Red de Salud Norte", "tipo": "red", "activo": True, "origen": "organigrama"},
        {"id": 4, "parent_id": 3, "nombre": "Unidad de Seguros", "tipo": "unidad", "activo": True, "origen": "organigrama"},
        {"id": 5, "parent_id": 1, "nombre": "Direcciones Subregionales (2)", "tipo": "organo", "activo": True, "origen": "organigrama"},
        {"id": 6, "parent_id": 1, "nombre": "Dirección Subregional de Sucre", "tipo": "oficina", "activo": True, "origen": "manual"},
        {"id": 7, "parent_id": 1, "nombre": "Oficina de Enlace", "tipo": "oficina", "activo": True, "origen": "manual"},
    ]
    nuevos = [
        {"codigo": "a", "nombre": "Dirección Regional de Salud", "padre": "", "institucion_id": 2},
        {"codigo": "b", "nombre": "Dirección Subregional de Sucre", "padre": "", "institucion_id": 6},
        {"codigo": "c", "nombre": "Subgerencia de Obras", "padre": ""},
    ]
    foto = est.foto_del_arbol(1, arbol, est.reconocidos(1, arbol, nuevos))
    assert {v["institucion_id"] for v in foto} == {2, 3, 4, 5, 6}         # la 7, a mano y sin nombrar, no entra
    c = est.apartar_sin_desarrollar(est.comparar(foto, nuevos), foto, nuevos)
    assert c["iguales"] == 2 and [a["nombre"] for a in c["altas"]] == ["Subgerencia de Obras"] and not c["renombrados"]
    assert [b["institucion_id"] for b in c["bajas"]] == [5]               # la fila que el documento ya no trae
    assert c["conservados"] == [{"organo": "Dirección Regional de Salud", "cuantos": 2}]
    sobre, _ = est.sobre_organigrama(1, arbol, nuevos)
    assert [(n["id"], n["tipo"], n["conserva"]) for n in sobre] == [(2, "direccion", True), (6, "oficina", True), (None, "subgerencia", False)]


def test_un_id_reconoce_al_renombrado_y_al_movido():
    antes = est.foto_del_arbol(1, _MINISTERIO)
    c = est.comparar(antes, [
        {"codigo": "x", "nombre": "Gabinete", "padre": "", "institucion_id": 2},                                  # nada parecido
        {"codigo": "y", "nombre": "Órgano de Control Institucional", "padre": "x", "institucion_id": 3},           # sigue bajo él
    ])
    assert c["iguales"] == 1 and c["renombrados"][0]["ahora"] == "Gabinete" and not c["altas"] and not c["bajas"] and not c["movidos"]


def test_por_nombre_solo_se_ubica_en_el_organigrama_propio():
    dentro = plan.descendientes(1, _MINISTERIO)
    propio = {n["id"] for n in est.propios(1, _MINISTERIO)}
    assert plan.ubicar({"nombre": "Órgano de Control Institucional"}, 1, dentro, propio) == (3, "")
    assert plan.ubicar({"nombre": "Directorio"}, 1, dentro, propio)[0] is None
    assert plan.ubicar({"id": 21}, 1, dentro, propio) == (21, "")      # con id, todo lo que cuelga de la entidad


# ── Un reglamento en texto, partido en artículos y literales (2026-12-24) ──

def test_reglamento_en_articulos_y_literales():
    from app.servicios.conocimiento import reglamento
    texto = ("TÍTULO I\nArtículo 1.- Naturaleza\nEl Ministerio es un organismo\ndel Poder Ejecutivo.\n 7 \n\f"
             "Artículo 2°.- Funciones\nSon funciones:\na) Formular la política; y\nFAU 20131370645 soft\n\f"
             "b) Supervisar su\n   cumplimiento.\n(Texto según el artículo 3 del Decreto\nSupremo 1)\nCAPÍTULO II\nOtra cosa\n"
             "Artículo 4. Unidades\na) Una.\nc) Tres.\n")
    arts = reglamento.articulos(texto, basura=[r"FAU \d{11}"])
    assert [(a["n"], a["titulo"], a["pagina"]) for a in arts] == [(1, "Naturaleza", 1), (2, "Funciones", 2), (4, "Unidades", 3)]
    assert arts[0]["parrafo"] == "El Ministerio es un organismo del Poder Ejecutivo."
    assert arts[1]["literales"] == [{"literal": "a", "texto": "Formular la política", "pagina": 2},
                                    {"literal": "b", "texto": "Supervisar su cumplimiento.", "pagina": 3}]
    assert arts[1]["nota"] == "Artículo 3 del Decreto Supremo 1"
    assert reglamento.revisar(arts) == ["Faltan los artículos 3.", "Artículo 4: falta el literal b."]


# ------------------------------ ¿a quién le toca este asunto? (2026-12-24) ------------------------------

def _funcion(organo, entidad, texto, interno=False):
    return {"institucion_id": organo, "entidad_id": entidad, "titulo": "", "texto": texto, "interno": interno}


def test_quien_ve_un_asunto_por_sus_palabras_y_no_por_las_del_oficio():
    from app.servicios.conocimiento import competencia as comp

    ix = comp.Indice([
        _funcion(11, 1, "Formular el presupuesto del sector y evaluar su ejecución."),
        _funcion(12, 1, "Supervisar los trabajos encargados a terceros."),
        _funcion(21, 2, "Conducir la política de riego tecnificado y la infraestructura hidráulica agraria."),
        _funcion(22, 2, "Administrar la infraestructura de riego de la sede.", interno=True),
    ])
    filas, tema = comp.ordenar(ix, "Solicita informe sobre la infraestructura de riego en la provincia")
    assert [f["hecho"]["institucion_id"] for f in filas] == [21, 22]      # el de línea, antes que el que ve lo de su sede
    assert len(tema) == 2
    # Lo que dice cualquier oficio no es un tema: no se propone a nadie.
    assert comp.ordenar(ix, "Solicitud de visita de trabajo por semana de representación") == ([], [])
    # Una sola palabra en común no basta si el asunto tiene más.
    assert comp.ordenar(ix, "Riego de parques metropolitanos")[0] == []


def test_un_lugar_no_es_el_tema():
    from app.servicios.conocimiento import competencia as comp

    assert comp.lugares_en("Reunión en Huanta por la unión de juntas", frozenset({"huanta", "union"})) == {"huanta"}


def test_la_entidad_adscrita_no_habla_por_su_ministerio():
    from app.servicios.conocimiento import competencia as comp

    arbol = {1: {"parent_id": None, "tipo": "ministerio", "categoria": ""},
             2: {"parent_id": 1, "tipo": "organo", "categoria": "organo_apoyo"},
             3: {"parent_id": 2, "tipo": "organo", "categoria": "unidad_organica"},
             4: {"parent_id": 1, "tipo": "organismo", "categoria": ""},
             5: {"parent_id": 1, "tipo": "organo", "categoria": "organo_linea"},
             6: {"parent_id": 2, "tipo": "oficina", "categoria": "unidad_organica"},
             7: {"parent_id": 1, "tipo": "organo", "categoria": "adscrito"}}
    assert comp.entidad_con_datos(3, arbol, {1}) == 1
    assert comp.entidad_con_datos(4, arbol, {1}) is None      # adscrita: su reglamento es otro
    assert comp.entidad_con_datos(None, arbol, {1}) is None
    assert comp.entidad_con_datos(6, arbol, {1}) == 1 and comp.es_interno(6, arbol)      # una oficina también es parte
    assert comp.entidad_con_datos(7, arbol, {1}) is None
    assert comp.es_interno(3, arbol) and not comp.es_interno(5, arbol) and not comp.es_interno(1, arbol)


def test_se_reparte_entre_el_destinatario_y_los_demas():
    from app.servicios.conocimiento import competencia as comp

    def fila(organo, entidad, valor):
        return {"hecho": {"institucion_id": organo, "entidad_id": entidad}, "valor": valor}

    filas = [fila(21, 2, 0.9), fila(22, 2, 0.8), fila(11, 1, 0.5), fila(12, 1, 0.4), fila(31, 3, comp.SUELO / 2)]
    suyas, otras = comp.repartir(filas, 1, organo_id=12)
    assert [f["hecho"]["institucion_id"] for f in suyas] == [12, 11]     # el órgano al que va, primero
    assert [f["hecho"]["institucion_id"] for f in otras] == [21]         # una por entidad y sin lo casual
    assert comp.repartir(filas, None)[0] == []


def test_un_organo_anadido_a_mano_se_reconoce_por_su_nombre_exacto():
    arbol = [*({"tipo": "organo", **n} for n in _MINISTERIO),
             {"id": 30, "parent_id": 1, "nombre": "Proyecto Especial del Sur", "tipo": "organo", "activo": True, "origen": "manual"},
             {"id": 31, "parent_id": 1, "nombre": "Autoridad del Agua", "tipo": "organismo", "activo": True, "origen": "manual"}]
    nuevos = [{"codigo": "a", "nombre": "Proyecto especial del sur", "padre": ""}, {"codigo": "b", "nombre": "Autoridad del Agua", "padre": ""},
              {"codigo": "c", "nombre": arbol[5]["nombre"], "padre": ""}]
    assert est.reconocidos(1, arbol, nuevos) == {30}        # ni el organismo ni la oficina de la SUNAT
    assert est.sobre_organigrama(1, arbol, nuevos[:1])[0][0]["id"] == 30


def test_dos_relaciones_con_distinto_destino_no_son_la_misma():
    def rel(clave, destino, **mas):
        return {"clase": "relacion", "clave": clave, "titulo": "", "texto": f"Supervisa: Proyecto Especial {destino}.", "datos": {"tipo": "supervisa"}, **mas}

    vieja = rel("supervisa-peah", "Alto Huallaga (PEAH)", id=1)
    pares, sobran = plan.emparejar([rel("supervisa-pebl", "Binacional Lago (PEBL)")], [vieja])
    assert pares[0][2] == "alta" and sobran == [vieja]
    assert plan.emparejar([rel("supervisa-peah", "Alto Huallaga PEAH, en San Martín")], [vieja])[0][0][2] == "cambio"


def test_una_relacion_reescrita_es_la_misma_si_solo_hay_una_con_ese_destino():
    def rel(texto, tipo="coordina", **mas):
        return {"clase": "relacion", "clave": "", "titulo": "", "texto": texto, "datos": {"tipo": tipo, "destino": "EDUCATEC"}, **mas}

    larga = "La ley la crea como organismo público. No se halló norma posterior que apruebe su reglamento ni presupuesto que la financie."
    vieja = rel("La ley la crea.", id=1)
    assert plan.emparejar([rel(larga)], [vieja])[0][0][1:] == (vieja, "cambio")
    assert plan.emparejar([rel(larga, tipo="supervisa")], [vieja])[0][0][2] == "alta"            # otro vínculo
    assert plan.emparejar([rel(larga)], [{**vieja, "ajeno": True}])[0][0][2] == "alta"           # lo dijo otra norma
    assert plan.emparejar([rel(larga)], [vieja, rel("Le da sus datos.", id=2)])[0][0][2] == "alta"   # hay dos: no se adivina
    assert [p[2] for p in plan.emparejar([rel(larga), rel("Otra cosa muy distinta.")], [vieja])[0]] == ["alta", "alta"]


def test_quien_ve_este_asunto_entiende_como_lo_dice_el_reglamento():
    from app.servicios.conocimiento import competencia as comp

    def h(i, texto):
        return {"institucion_id": i, "entidad_id": 1, "interno": False, "organo": f"Órgano {i}", "titulo": "", "texto": texto}

    ix = comp.Indice([h(1, "Determinar los índices de distribución de recursos de los gobiernos regionales."),
                      h(2, "Diseñar mejoras en la política tributaria, incluyendo el gasto tributario."),
                      h(3, "Administrar la distribución de almuerzos."), h(4, "Controlar el gasto en combustible.")])
    ve = lambda asunto: [f["hecho"]["institucion_id"] for f in comp.ordenar(ix, asunto)[0]]  # noqa: E731
    assert ve("Transferencia del canon") == [1] and ve("Solicita informe sobre exoneraciones tributarias") == [2]
    assert ve("canon")[0] == 1


def test_la_busqueda_usa_la_expresion_del_indice():
    """Si la consulta y el índice dejan de decir lo mismo, PostgreSQL vuelve a repasarlo todo y nadie se entera. Y la columna
    quita las mismas tildes que la búsqueda: `voc.normal` en lo buscado, `translate` en lo guardado."""
    import asyncio

    from sqlalchemy.dialects import postgresql

    from app.servicios.conocimiento import almacen

    vistas = []

    class Sesion:
        async def execute(self, consulta):
            vistas.append(str(consulta.compile(dialect=postgresql.dialect())))
            raise StopAsyncIteration

    async def correr():
        try:
            await almacen.buscar(Sesion(), "Contrabando", [], None)
        except StopAsyncIteration:
            pass

    asyncio.run(correr())
    assert almacen.TEXTO_PLANO + " ~ " in vistas[0] and "cerrado_por_id IS NULL" in vistas[0]
    columna, indice = almacen.INDICE_DE_TEXTO[-2:]
    assert "ADD COLUMN IF NOT EXISTS texto_plano" in columna and f"'{almacen._CON_TILDE}', '{almacen._SIN_TILDE}'" in columna
    assert indice.endswith("(texto_plano gin_trgm_ops) WHERE cerrado_por_id IS NULL")
    assert "instituciones.activo IS true" in vistas[0]        # un órgano de baja no responde (2026-12-25)


def test_quien_ve_no_cuenta_los_organos_de_baja():
    import asyncio

    from sqlalchemy.dialects import postgresql

    from app.servicios.conocimiento import competencia

    vistas = []

    class Sesion:
        async def execute(self, consulta):
            vistas.append(str(consulta.compile(dialect=postgresql.dialect())))
            raise StopAsyncIteration

    async def correr():
        try:
            await competencia._indice(Sesion())
        except StopAsyncIteration:
            pass

    asyncio.run(correr())
    assert "instituciones.activo IS true" in vistas[0]


def test_dos_normas_que_dicen_casi_lo_mismo_conservan_cada_una_lo_suyo():
    def fun(clave, texto, **mas):
        return {"clase": "funcion", "clave": clave, "titulo": "", "texto": texto, "datos": {}, **mas}

    tesoreria = fun("dl1441-1", "Ejercer la rectoría del Sistema Nacional de Tesorería y dictar sus normas.", id=1)
    deuda = fun("dl1437-1", "Ejercer la rectoría del Sistema Nacional de Endeudamiento y dictar sus normas.")
    pares, sobran = plan.emparejar([deuda], [{**tesoreria, "ajeno": True}])
    assert pares[0][2] == "alta" and len(sobran) == 1
    assert plan.emparejar([fun("a", tesoreria["texto"])], [{**tesoreria, "ajeno": True}])[0][0][2] == "igual"   # el mismo texto, sí
    assert plan.emparejar([deuda], [tesoreria])[0][0][2] == "cambio"                                            # la misma norma


def test_los_organos_de_un_adscrito_no_son_del_ministerio():
    def n(i, padre, nombre, categoria="linea", origen="organigrama"):
        return {"id": i, "parent_id": padre, "nombre": nombre, "siglas": "", "tipo": "organo", "categoria": categoria, "origen": origen, "activo": True}

    arbol = [n(1, None, "Ministerio", ""), n(2, 1, "Despacho Ministerial"), n(3, 2, "Procuraduría Pública"),
             n(4, 2, "Organismo", "adscrito"), n(5, 4, "Procuraduría Pública"), n(6, 5, "Coordinación")]
    assert {x["id"] for x in est.propios(1, arbol)} == {1, 2, 3, 4}
    assert {x["id"] for x in est.propios(4, arbol)} == {4, 5, 6}                      # desde él, lo suyo
    assert {x["id"] for x in est.propios(1, arbol, frozenset({6}))} == {1, 2, 3, 4, 5, 6}   # lo que se nombra por su id entra
    dentro = plan.descendientes(1, arbol)
    assert plan.ubicar({"nombre": "Procuraduría Pública"}, 1, dentro, {x["id"] for x in est.propios(1, arbol)}) == (3, "")
    assert {x["institucion_id"] for x in est.foto_del_arbol(1, arbol)} == {2, 3, 4}   # ni se propone darlos de baja


def test_la_busqueda_va_por_palabras_y_lo_pertinente_primero():
    from app.servicios.conocimiento import competencia as comp

    assert comp.patron("mentales") == r"\mmental"
    valor = lambda organo, texto, clase="funcion": comp.pertinencia(["salud", "mental"], clase, texto, organo)  # noqa: E731
    assert valor("Dirección de Salud Mental", "Formular normas.") > valor("Oficina", "Atender la salud mental.") > valor(
        "Oficina", "Atender la salud física y también la mental.") > valor("Oficina", "Ley de salud y bienestar mental.", "norma")
    hechos = [{"institucion_id": o, "valor": v} for o, v in ((1, 1), (1, 2), (1, 3), (2, 5), (3, 0.5))]
    assert [(h["institucion_id"], h["valor"]) for h in comp.escoger(hechos, 3)] == [(2, 5), (1, 3), (3, 0.5)]
    assert len(comp.escoger(hechos, 60)) == 5


def test_una_clave_propia_distinta_es_otro_dato_y_un_literal_que_cambia_no():
    def ind(clave, codigo):
        return {"clase": "indicador", "clave": clave, "titulo": codigo, "texto": "", "datos": {}}

    pei = ind("pei-IAEI.01.11.01", "IAEI.01.11.01")
    pares, sobran = plan.emparejar([ind("pesem-IAES.01.11.01", "IAES.01.11.01")], [pei])
    assert pares[0][2] == "alta" and sobran == [pei]
    # El reglamento nuevo corrió los literales: la función es la misma con otra redacción.
    def fun(clave, texto):
        return {"clase": "funcion", "clave": clave, "titulo": "", "texto": texto, "datos": {}}
    viejo = fun("123.a", "Formular la política de riego tecnificado del sector.")
    assert plan.emparejar([fun("98.c", "Formular y evaluar la política de riego tecnificado del sector.")], [viejo])[0][0][1:] == (viejo, "cambio")


def test_la_busqueda_entiende_las_palabras_de_la_misma_familia():
    import re

    from app.servicios.conocimiento import competencia as comp

    def halla(palabra, texto):
        return bool(re.search(comp.patron(palabra).replace(r"\m", r"\b"), texto))

    assert halla("sindicatos", "registro de organizaciones sindicales")
    assert halla("laboral", "sistema de inspeccion del trabajo") and not halla("laboral", "integrar los grupos de trabajo")
    assert halla("inspección".replace("ó", "o"), "fiscalizar el cumplimiento") and not halla("fiscalizacion", "inspeccion tecnica")
    assert halla("ambulancias", "atencion movil de urgencias") and halla("titulacion", "saneamiento fisico legal de predios")
    ceabe = "ejecutar los procesos de contratacion de bienes estrategicos"
    assert halla("compra", ceabe) and halla("medicamentos", ceabe) and halla("adquisicion", "abastecimiento oportuno")
    assert not halla("compra", "contratacion de personal") and not halla("medicamentos", "planes estrategicos")
    assert comp.raiz("sindicatos") == comp.raiz("sindical")
    # A igualdad, quien lo dice con la palabra buscada va antes que quien lo dice con otra.
    dice = lambda t: comp.pertinencia(["sindicatos"], "funcion", t, "Oficina")  # noqa: E731
    assert dice("Registrar los sindicatos.") > dice("Registrar lo sindical.")


def test_la_frase_seguida_gana_al_nombre_que_trae_las_palabras_sueltas():
    from app.servicios.conocimiento import competencia as comp

    valor = lambda organo, texto: comp.pertinencia(["conflictos", "sociales"], "funcion", texto, organo)  # noqa: E731
    assert valor("Secretaría de Diálogo", "Gestionar los conflictos sociales en el territorio.") > valor(
        "Dirección de Conflictos Laborales y Responsabilidad Social", "Prevenir conflictos y promover políticas sociales.")


def test_un_documento_no_da_de_baja_lo_que_sustenta_otro():
    fuentes = {1: {"clave": "rof-2020", "tipo": "rof"}, 2: {"clave": "rs-0005-2026", "tipo": "otro"}}
    viejo = vig(12, 3, "funcion", "Administrar el archivo central.")
    otra = {**vig(13, 3, "funcion", "Conducir la unidad funcional de datos abiertos.", clave="a"), "fuente_id": 2}
    p = plan.planear(lectura.leer(YAML), 1, ARBOL, [viejo, otra], fuentes)
    ops = {x["ref"]: x["op"] for x in p["organos"][1]["ops"]}
    assert ops["1.b12"] == "baja" and "1.b13" not in ops and p["otra_fuente"] == 1      # el ROF nuevo reemplaza al ROF
    assert ops["1.0"] == "alta"                                                          # su literal «a» no es el de la otra
    # Dos resoluciones sueltas conviven: volver a cargar una no cierra la otra, y cada una cierra lo suyo.
    suelta = lectura.leer(YAML.replace("clave: rof-2026, tipo: rof", "clave: rs-0006-2026, tipo: otro"))
    assert plan.planear(suelta, 1, ARBOL, [otra], fuentes)["resumen"]["baja"] == 0
    misma = lectura.leer(YAML.replace("clave: rof-2026, tipo: rof", "clave: rs-0005-2026, tipo: otro"))
    assert plan.planear(misma, 1, ARBOL, [{**otra, "clave": "z"}], fuentes)["resumen"]["baja"] == 1


def test_las_siglas_ubican_a_la_entidad_y_no_a_su_sede():
    def f(id, padre, nombre, tipo="organismo"):
        return {"id": id, "parent_id": padre, "nombre": nombre, "tipo": tipo, "categoria": ""}

    nacional, sede = f(1, 9, "Superintendencia de Pruebas"), f(2, None, "Superintendencia de Pruebas, Intendencia de Ayacucho")
    assert plan.escoger_entidad([sede], "Superintendencia de Pruebas") is None        # solo está la sede: que lo diga
    assert plan.escoger_entidad([nacional, sede], "Superintendencia de Pruebas") == 1
    assert plan.escoger_entidad([nacional, {**sede, "parent_id": 1}], "") == 1         # solo con las siglas
    assert plan.escoger_entidad([f(3, 1, "Oficina Zonal", "oficina")], "") is None
    assert plan.escoger_entidad([f(4, None, "Contraloría")], "Contraloría General de la República") == 4
    assert plan.escoger_entidad([f(5, None, "Municipalidad A"), f(6, None, "Municipalidad B")], "") is None


def test_en_una_entidad_grande_gana_quien_hace_y_no_quien_menciona():
    from app.servicios.conocimiento import competencia as comp

    assert comp.es_residual("Cumplir otras funciones que, en el ámbito de su competencia, le encomiende la Gerencia de Prevención del Contrabando.")
    assert comp.es_residual("Las demás funciones que le asigne la Dirección General de Aguas.")
    assert not comp.es_residual("Realizar otras acciones de control del contrabando.")
    nombres = frozenset(voc.normal(x) for x in ("Gerencia de Fiscalización", "Gerencia de Fiscalización I", "División de Cobranza"))
    assert comp.sin_organos("Comunicar a la Gerencia de Fiscalización I los indicios de delito.", nombres) == "comunicar a la los indicios de delito"

    def h(inst, organo, texto):
        return {"institucion_id": inst, "entidad_id": 1, "organo": organo, "titulo": "", "texto": texto}

    indice = comp.Indice([
        h(1, "División de Cobranza", "Comunicar a la Gerencia de Fiscalización I los indicios de delito."),
        h(1, "División de Cobranza", "Cumplir otras funciones que le encomiende la Gerencia de Fiscalización."),
        h(2, "Gerencia de Fiscalización", "Programar las acciones de fiscalización de los contribuyentes en todo el territorio."),
        h(3, "División de Archivo", "Custodiar los expedientes de fiscalización."),
        h(4, "Gerencia de Prevención del Contrabando", "Planificar los operativos en frontera."),
    ], nombres)
    def suyas(asunto):
        return [f["hecho"]["institucion_id"] for f in comp.repartir(comp.ordenar(indice, asunto)[0], 1)[0]]
    assert suyas("Fiscalización a los contribuyentes")[0] == 2 and 1 not in suyas("Fiscalización")
    assert suyas("Contrabando") == [4]                  # lo dice su nombre, no sus funciones
    assert comp.raiz("impuestos") == comp.raiz("tributos")


def test_una_camara_responde_con_lo_de_su_congreso_y_un_poder_suelto_no():
    from app.servicios.conocimiento import competencia as comp

    def n(i, padre, tipo, categoria=""):
        return {"id": i, "parent_id": padre, "tipo": tipo, "categoria": categoria, "nombre": str(i)}

    arbol = {x["id"]: x for x in (n(1, None, "poder"), n(2, 1, "poder", "alta_direccion"), n(3, 2, "oficina", "apoyo"),
                                  n(4, 1, "organismo", "adscrito"), n(5, None, "poder"), n(6, 1, "poder"))}
    assert [comp.entidad_con_datos(i, arbol, {1}) for i in (1, 2, 3, 4, 5, 6)] == [1, 1, 1, None, None, None]


def _nodo(codigo, nombre, padre="", id=None):
    return {"codigo": codigo, "nombre": nombre, "padre": padre, "categoria": "", "institucion_id": id}


def test_por_parecido_no_se_toma_lo_de_un_organo_que_el_documento_no_abre():
    """La Red San Francisco de la DIRESA (2026-12-25): su «Dirección Ejecutiva» no es la de Salud Ambiental."""
    hoy = [_nodo("i10", "Dirección General", id=10), {**_nodo("i20", "Red de Salud San Francisco", id=20), "categoria": "organo_desconcentrado"},
           _nodo("i21", "Dirección Ejecutiva de Salud", "i20", id=21), _nodo("i11", "Oficina de Personal", "i10", id=11)]
    doc = [_nodo("1", "Dirección General", id=10), _nodo("1.1", "Oficina de Personal", "1"),
           _nodo("2", "Red de Salud San Francisco", id=20), _nodo("3", "Dirección Ejecutiva de Salud Ambiental")]
    pares, libres = est.emparejar(hoy, doc)
    assert [t for _n, _v, t in pares] == ["igual", "igual", "igual", "alta"]
    assert [v["institucion_id"] for v in libres] == [21]
    assert est.sin_desarrollar(hoy, doc) == {"i21": "Red de Salud San Francisco"}


def test_un_organo_que_salio_de_otro_sigue_siendo_traslado():
    hoy = [_nodo("i1", "Secretaría General", id=1), _nodo("i2", "Dirección de Aguas", id=2), _nodo("i3", "Oficina de Archivo", "i2", id=3)]
    doc = [_nodo("1", "Secretaría General"), _nodo("1.1", "Oficina de Archivo", "1"), _nodo("2", "Dirección de Aguas")]
    assert [t for _n, _v, t in est.emparejar(hoy, doc)[0]] == ["igual", "movido", "igual"]


def _def(texto, **k):
    return {"clase": "naturaleza", "clave": "naturaleza", "titulo": "", "texto": texto, "datos": {}, **k}


def test_otro_documento_no_cierra_la_naturaleza_que_dio_el_primero():
    pares, libres = plan.emparejar([_def("Según su manual")], [_def("Según el ROF", id=1, ajeno=True)], unica=True)
    assert (pares[0][2], len(libres)) == ("alta", 1)
    pares, _ = plan.emparejar([_def("Nueva")], [_def("Según el ROF", id=1, ajeno=True), _def("Vieja", id=2, ajeno=False)], unica=True)
    assert (pares[0][2], pares[0][1]["id"]) == ("cambio", 2)
    pares, _ = plan.emparejar([_def("La misma")], [_def("La misma", id=1, ajeno=True)], unica=True)
    assert pares[0][2] == "igual"


def test_un_destino_de_otra_entidad_conserva_su_enlace_o_avisa():
    from types import SimpleNamespace
    rel = lambda i, d="": {"clase": "relacion", "titulo": "", "texto": f"Relación {i}", "datos": {"destino": d} if d else {}, "destino_id": i}  # noqa: E731
    lec = SimpleNamespace(organos=[{"nombre": "SEDA", "hechos": [rel(36), rel(36, "sunass"), rel(36, "OTASS"), rel(900), rel(2), rel(None)]}])
    valen, avisos = plan.completar_destinos(lec, {1, 2}, {36: "SUNASS"})
    hs = lec.organos[0]["hechos"]
    assert valen == {36} and hs[0]["datos"] == {"destino": "SUNASS"} and hs[1]["datos"] == {"destino": "sunass"}
    assert len(avisos) == 2 and "OTASS" in avisos[0] and "900" in avisos[1]
    assert hs[4]["datos"] == {}


def test_lo_conferido_es_residual_y_las_carceles_se_hallan():
    from app.servicios.conocimiento import competencia
    assert competencia.es_residual("Otras funciones que le sean conferidas por la Primera Adjuntía.")
    assert competencia.es_residual("Las demás que le sean encomendadas por el Defensor.")
    assert not competencia.es_residual("Conferir poderes a los abogados de la institución.")
    assert "penitenciari" in voc.parientes("carceles") and "privadas de libertad" in voc.parientes("carcel")


def test_lo_que_no_cambio_pasa_a_citar_el_reglamento_mas_nuevo():
    """La ATU (2026-12-25): del ROF de 2023 al de 2025, 35 datos iguales seguían citando el de 2023."""
    lec = lectura.leer(YAML)
    n = next(o for o in lec.organos if o["hechos"][0]["clase"] == "naturaleza")["hechos"][0]
    viejo = {**n, "id": 5, "institucion_id": 1, "fuente_id": 70}

    def op(clave, tipo, desde):
        p = plan.planear(lectura.leer(YAML), 1, ARBOL, [viejo], {70: {"clave": clave, "tipo": tipo, "vigente_desde": desde}})
        x = next(x for o in p["organos"] for x in o["ops"] if x["clase"] == "naturaleza")
        return x["op"], x["solo_cita"]
    assert op("rof-2023", "rof", "2023-01-10") == ("cambio", True)
    assert op("rof-2027", "rof", "2027-01-10") == ("igual", False)          # se carga uno anterior
    assert op("rof-2023", "rof", None) == ("igual", False)                  # sin fecha no se sabe
    assert op("ley-1", "ley", "2023-01-10") == ("igual", False)             # la ley sigue respondiendo por lo suyo
    assert op("rof-2026", "rof", "2023-01-10") == ("igual", False)          # el mismo documento, otra vez


def test_el_mismo_documento_con_la_cita_corregida_la_cambia():
    """El D. Leg. 1438 (MEF, 2026-12-25): recargado con la cita de su TUO, 8 datos iguales conservaban la del original."""
    def hechos(citas, base=0):
        return [{"id": base + k, "clase": "funcion", "clave": "", "titulo": "", "texto": "Emitir opinión.", "datos": {}, "cita": c}
                for k, c in enumerate(citas)]
    mismo, otro = {"clave": "dl-1438"}, {"clave": "dl-1441"}
    n, v = hechos(["TUO, art. 5"])[0], hechos(["art. 5"])[0]
    assert plan._corrige_cita(mismo, mismo, n, v)
    assert not plan._corrige_cita(mismo, mismo, v, v)
    assert not plan._corrige_cita(mismo, otro, n, v)
    assert not plan._corrige_cita(mismo, mismo, {**n, "cita": ""}, v)       # sin cita no se pierde la que había
    # El mismo texto en dos artículos: cada uno se queda con el suyo, aunque lleguen en otro orden.
    pares, _ = plan.emparejar(hechos(["art. 9", "art. 5"]), hechos(["art. 5", "art. 9"], 10))
    assert [(a["cita"], b["cita"], op) for a, b, op in pares] == [("art. 9", "art. 9", "igual"), ("art. 5", "art. 5", "igual")]


def test_tipo_de_cambio_es_una_sola_frase():
    import re

    from app.servicios.conocimiento import competencia as comp

    assert voc.partes("Tipo de cambio en Ayacucho") == ["tipo de cambio", "en", "ayacucho"]
    assert voc.partes("cambio climático") == ["cambio", "climatico"]
    halla = lambda q, texto: all(re.search(comp.patron(p).replace(r"\m", r"\b"), voc.normal(texto)) for p in voc.partes(q))  # noqa: E731
    assert halla("tipo de cambio", "Ejecutar la intervención en el mercado cambiario.")
    assert halla("tipo de cambio", "Elaborar indicadores de tipo de cambio real.")
    assert not halla("tipo de cambio", "Registrar el tipo de predio y todo cambio de titular.")


def _con_estructura(nodos, extra=""):
    return lectura.leer("tipo: conocimiento-institucional\nversion: 1\nentidad: {id: 1}\nfuente: {titulo: ROF, norma: O.M. 1}\n" + extra
                        + "estructura:\n" + "".join(f"  - {x}\n" for x in nodos))


def test_un_superior_que_no_existe_o_en_circulo_se_avisa_y_no_pierde_al_organo():
    lec = _con_estructura(['{codigo: a, nombre: Alcaldía}', '{codigo: b, nombre: Gerencia Municipal, padre: Alcaldia}',
                           '{codigo: c, nombre: Oficina de Pruebas, padre: "9.9"}', '{codigo: d, nombre: Área Uno, padre: e}',
                           '{codigo: e, nombre: Área Dos, padre: d}'])
    padres = {n["codigo"]: n["padre"] for n in lec.estructura}
    assert padres["b"] == "a" and padres["c"] == "" and sorted((padres["d"], padres["e"])) in (["", "d"], ["", "e"])
    assert any("Oficina de Pruebas" in a and "9.9" in a for a in lec.incoherencias) and any("uno del otro" in a for a in lec.incoherencias)
    nodos, _ = est.sobre_organigrama(1, [{"id": 1, "parent_id": None, "nombre": "Entidad"}], lec.estructura)
    def nombres(ns):
        return [x for n in ns for x in [n["nombre"], *nombres(n["hijos"])]]
    assert len(nombres(nodos)) == 5


def test_lo_repetido_y_la_categoria_desconocida_se_avisan():
    lec = _con_estructura(['{codigo: a, nombre: Uno, id: 5, categoria: Órgano de línea}', '{codigo: a, nombre: Dos, id: 5, categoria: organo linea}'])
    assert [n["categoria"] for n in lec.estructura] == ["", "organo_linea"]
    assert sum(x in a for a in lec.incoherencias for x in ("códigos repetidos", "mismo id", "no existe")) == 3


def test_como_dibuja_el_oficial_llega_con_sus_codigos_y_lo_que_no_se_entiende_se_avisa():
    nodos = ['{codigo: a, nombre: Concejo, categoria: alta_direccion}', '{codigo: b, nombre: Alcaldía, categoria: alta_direccion}',
             '{codigo: c, nombre: Instituto Vial, padre: b, trazo: Punteada, banda: Órganos descentralizados}', '{codigo: d, nombre: Vicealcaldía, dentro: b, trazo: roja}']
    assert _con_estructura(nodos[:2]).organigrama is None
    lec = _con_estructura(nodos, "organigrama: {trazos: {organo_control: continua, inventada: continua}, cabezas: [{a: a, b: b}, {a: a, b: z}], leyenda: [Línea continua]}\n")
    assert lec.organigrama == {"documento": "O.M. 1", "trazos": {"organo_control": "continua", "codigo:c": "discontinua"},
                               "bandas": {"c": "Órganos descentralizados"}, "dentro": {"d": "b"},
                               "cabezas": [{"a": "a", "b": "b", "vinculo": "coordinacion"}], "leyenda": ["Línea continua"]}
    assert set(lec.estructura[2]) == {"codigo", "nombre", "padre", "categoria", "siglas", "institucion_id"}
    assert sum(x in a for a in lec.avisos for x in ("inventada", "«z»", "«roja»")) == 3


def test_un_documento_se_registra_solo_si_se_pide():
    """El formulario de la web manda el documento con sus fechas y nada más (2026-12-26); un YAML de IA vacío sigue siendo un error."""
    import json
    sobre = {"tipo": "conocimiento-institucional", "version": 1, "entidad": {"id": 8},
             "fuente": {"tipo": "pei", "titulo": "PEI 2025-2030", "url": "https://x.pe/a.pdf", "vigente_desde": "2025-01-01"}}
    with pytest.raises(ValueError):
        lectura.leer(json.dumps(sobre))
    lec = lectura.leer(json.dumps({**sobre, "solo_documento": True}))
    assert lec.fuente["tipo"] == "pei" and lec.fuente["vigente_desde"].isoformat() == "2025-01-01" and not lec.organos
