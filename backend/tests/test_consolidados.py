"""backend/tests/test_consolidados.py — el motor de consolidados del anfitrión (servicios/consolidados.py): reúne las fuentes
que ofrecen las capacidades montadas (sin tocar una base), ejecuta una configuración, arma el expediente por un
identificador, los predefinidos apuntan a fuentes que existen, el informe en Markdown y el PDF salen sin inventar nada."""
import asyncio
import os

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from tiqsi import Capacidades  # noqa: E402
from tiqsi.consolidados import Campo, Fuente  # noqa: E402

from app.servicios import consolidados as svc  # noqa: E402

CASOS = Fuente(clave="casos", nombre="Fichas de caso", modulo="recibidos", objeto="caso", ruta="/recibidos?vista=casos&caso={_id}",
               campos=(Campo("clave", "CUI"), Campo("titulo", "Proyecto"), Campo("distrito", "Distrito"), Campo("monto", "Monto", "monto"),
                       Campo("responsable_id", "Responsable", "usuario")), enlaces={"clave": "cui", "distrito": "distrito"},
               predeterminadas=("clave", "titulo", "monto"))
RECIBIDOS = Fuente(clave="recibidos", nombre="Recibidos", modulo="recibidos", objeto="recibido", campos=(Campo("asunto", "Asunto"), Campo("cui", "CUI", "lista")),
                   enlaces={"cui": "cui"})
FILAS_CASOS = [{"_id": 1, "_procedencia": "ficha 1", "clave": "2519492", "titulo": "San Martín", "distrito": "Tambo", "monto": "S/ 31,335,705.20", "responsable_id": 7},
               {"_id": 2, "_procedencia": "ficha 2", "clave": "2628243", "titulo": "Faustino", "distrito": "San Juan Bautista", "monto": None, "responsable_id": None}]
FILAS_RECIBIDOS = [{"_id": 10, "_procedencia": "recibido 10", "asunto": "Expediente técnico", "cui": ["2519492"]},
                   {"_id": 11, "_procedencia": "recibido 11", "asunto": "Otro", "cui": []}]


class _Cap:
    def __init__(self, fuentes, filas):
        self._f, self._filas = fuentes, filas

    async def fuentes(self):
        return [f.como_dict() for f in self._f]

    async def consolidado(self, clave, filtros):
        return list(self._filas.get(clave, []))


class _SinFuentes:
    def __getattr__(self, n):
        raise AttributeError(n)


def _capacidades():
    c = Capacidades()
    c.ofrecer("recibidos.v1", _Cap([CASOS, RECIBIDOS], {"casos": FILAS_CASOS, "recibidos": FILAS_RECIBIDOS}), "recibidos")
    c.ofrecer("identidad.v1", _SinFuentes(), "qillqa")
    return c


def _sin_usuarios(monkeypatch):
    async def nada(f, filas):
        return filas

    monkeypatch.setattr(svc, "_resolver_usuarios", nada)


def test_reune_las_fuentes_de_quien_las_ofrece():
    lista = asyncio.run(svc.fuentes(_capacidades()))
    assert [f["clave"] for f in lista] == ["casos", "recibidos"] and lista[0]["capacidad"] == "recibidos.v1"
    assert asyncio.run(svc.fuentes(None)) == []


def test_ejecutar_una_configuracion(monkeypatch):
    _sin_usuarios(monkeypatch)
    r = asyncio.run(svc.ejecutar(_capacidades(), {"fuente": "casos", "columnas": ["clave", "titulo", "monto"], "agrupar": {"campo": "distrito", "sumar": ["monto"]}}))
    assert r["fuente"]["clave"] == "casos" and r["resultado"]["total"] == 2
    assert r["resultado"]["filas"][0] == ["2519492", "San Martín", 31335705.2]
    assert r["resultado"]["indicadores"]["faltantes"] == {"monto": 1}
    assert r["resultado"]["grupos"]["items"][0]["sumas"]["monto"] in (31335705.2, 0)


def test_una_fuente_desconocida_se_rechaza():
    import pytest

    with pytest.raises(svc.FuenteDesconocida):
        asyncio.run(svc.ejecutar(_capacidades(), {"fuente": "nada"}))


def test_el_expediente_cruza_por_el_identificador(monkeypatch):
    _sin_usuarios(monkeypatch)
    e = asyncio.run(svc.expediente(_capacidades(), "cui", "2519492"))
    assert e["asunto"] == "Proyecto de inversión (CUI)" and [s["fuente"]["clave"] for s in e["secciones"]] == ["casos", "recibidos"] and e["total"] == 2
    assert e["secciones"][1]["resultado"]["filas"] == [["Expediente técnico", "2519492"]]
    vacio = asyncio.run(svc.expediente(_capacidades(), "cui", "0000000"))
    assert vacio["secciones"] == [] and vacio["total"] == 0
    import pytest

    with pytest.raises(ValueError):
        asyncio.run(svc.expediente(_capacidades(), "titulo", "x"))


def test_los_predefinidos_apuntan_a_fuentes_reales_y_a_los_casos():
    from punku import consolidados as punku_c
    from qhawana import consolidados as qh_c
    from qillqasqa.servicios import consolidados as q_c
    from yachay import consolidados as y_c

    fuentes = {f.clave: f for f in (*punku_c.fuentes_declaradas(), *q_c.FUENTES_DOCUMENTOS, *q_c.FUENTES_PROYECTOS, *q_c.FUENTES_SEMANAS, *y_c.FUENTES,
                                     *qh_c.FUENTES)}
    lista = svc.predefinidos(set(fuentes))
    # Los siete casos del encargo, la educación pública (8, 2026-11-18: las series del Observatorio) y los pedidos ciudadanos
    # frente a las autoridades (9, 2026-11-18: las agendas de la Mesa de Partes).
    assert {p["caso"] for p in lista} == {1, 2, 3, 4, 5, 6, 7, 8, 9}
    for p in lista:
        assert p["disponible"], p["clave"]
        f = fuentes[p["configuracion"]["fuente"]]
        cfg = svc.motor.normalizar_config(p["configuracion"], f)
        assert svc.motor.validar(cfg, f) == [], (p["clave"], svc.motor.validar(cfg, f))
    sin_documentos = {p["clave"]: p for p in svc.predefinidos({"casos"})}
    assert not sin_documentos["oficios_enviados"]["disponible"]   # sin Gestión documental, los oficios no están
    assert sin_documentos["cui_priorizados"]["disponible"]


def test_sugerencias_y_contexto(monkeypatch):
    _sin_usuarios(monkeypatch)
    s = asyncio.run(svc.sugerencias(_capacidades()))
    assert s["sugerencias"][0]["titulo"] == "Expediente consolidado por cui"
    assert "## Fichas de caso (`casos`, módulo recibidos) — 2 caso(s)" in s["contexto"]
    assert "| `monto` | Monto | monto | sí | 1 |" in s["contexto"] and "No inventes campos ni datos" in s["contexto"]
    assert "San Martín" not in s["contexto"]   # ningún dato individual


def test_informe_markdown_y_pdf(monkeypatch):
    _sin_usuarios(monkeypatch)
    r = asyncio.run(svc.ejecutar(_capacidades(), {"fuente": "casos", "columnas": ["clave", "titulo", "monto"], "agrupar": {"campo": "distrito", "sumar": ["monto"]},
                                                  "cruce": {"filas": "distrito", "columnas": "clave"}, "filtros": [{"campo": "distrito", "op": "no_vacio"}]}))
    md = svc.informe_markdown(r["fuente"], r["resultado"], "Proyectos 2027")
    assert md.startswith("# Proyectos 2027\n") and "Filtros: Distrito con dato." in md and "- Registros: **2**" in md
    assert "| 2628243 | Faustino | — |" in md and "## Por distrito" in md and "## Distrito × CUI" in md and "- ficha 1: 1" in md
    bloques = svc.bloques_de_resultado(r["fuente"], r["resultado"])
    # 2026-11-18: los filtros van en la nota de cada cuadro (Selección: …); con agrupación, su gráfico; los registros, solo si se
    # piden como anexo.
    assert [b["tipo"] for b in bloques] == ["indicadores", "grafico", "tabla", "tabla"]
    assert all("Selección: Distrito con dato." in b["nota"] for b in bloques if b["tipo"] == "tabla")
    from app.servicios import informe_pdf

    pdf = informe_pdf.pdf_informe("Proyectos 2027", bloques, "nota", quien="Alguien", apaisado=True)
    assert pdf[:5] == b"%PDF-" and len(pdf) > 1000
    import pymupdf

    texto = pymupdf.open(stream=pdf, filetype="pdf")[0].get_text()
    assert "Proyectos 2027" in texto and "Alguien" in texto and "Pág. 1 de" in texto


def test_facetas_y_cruce_que_suma_en_el_informe(monkeypatch):
    """Fase 3 del plan de los filtros (2026-11-10): las facetas viajan en la configuración y se dicen en el informe; el
    cruce con `sumar` escribe las sumas y cuántos registros no tenían el monto."""
    _sin_usuarios(monkeypatch)
    r = asyncio.run(svc.ejecutar(_capacidades(), {"fuente": "casos", "columnas": ["clave", "distrito", "monto"],
                                                  "facetas": {"distrito": {"valores": ["Tambo", "San Juan Bautista"]}},
                                                  "cruce": {"filas": "distrito", "columnas": "clave", "sumar": "monto"}}))["resultado"]
    assert r["total"] == 2 and r["conteos"]["quedan"] == 2 and "Distrito: Tambo, San Juan Bautista" in r["filtros_texto"]
    md = svc.informe_markdown({"nombre": "Fichas de caso", "clave": "casos"}, r, "Montos")
    assert "## Suma de monto: Distrito × CUI" in md and "| Tambo | 31,335,705.20 |  | 31,335,705.20 |" in md
    assert "1 registro(s) sin monto: no entran en la suma." in md
    tabla = [b for b in svc.bloques_de_resultado({"nombre": "Fichas de caso"}, r) if b["tipo"] == "tabla"][0]
    assert tabla["titulo"] == "Suma de monto: Distrito × CUI" and tabla["filas"][0] == ["Tambo", 31335705.2, None, 31335705.2]


def test_el_pdf_repite_encabezado_y_cabecera_en_cada_pagina():
    """El pedido de Edison (2026-11-09): el encabezado en cada página, la cabecera de la tabla repetida al partirse, sin
    huecos (el contenido corre seguido) y las celdas centradas en vertical."""
    import pymupdf

    from app.servicios import informe_pdf

    filas = [[f"{2500000 + i}", f"Mejoramiento del servicio educativo número {i} " * 3, "Huamanga", 1234567.5 + i] for i in range(80)]
    bloques = [{"tipo": "indicadores", "items": [{"etiqueta": f"Cifra {k}", "valor": k * 1000.5} for k in range(9)]},
               {"tipo": "tabla", "titulo": "Fichas de caso", "cabecera": ["Clave (CUI, proyecto de ley, oficio del pedido)", "Título", "Provincia", "Monto"],
                "filas": filas}]
    doc = pymupdf.open(stream=informe_pdf.pdf_informe("Todos los proyectos", bloques, quien="Prueba"), filetype="pdf")
    assert doc.page_count >= 3
    for i, pagina in enumerate(doc):
        texto = pagina.get_text()
        assert "Todos los proyectos" in texto and "Qillqa ·" in texto and f"Pág. {i + 1} de {doc.page_count}" in texto
        assert "Provincia" in texto            # la fila de cabecera, también en las páginas que siguen
    # La primera página no queda medio vacía: la tabla empieza en ella.
    assert "2500000" in doc[0].get_text()


def test_un_encabezado_no_queda_solo_al_pie_de_la_pagina():
    """2026-11-19 (los cuadros del criterio de incorporación de un proyecto de ley): el «b.» quedaba al pie de una página y su
    figura en la siguiente. El encabezado pasa con lo que encabeza."""
    import pymupdf

    from app.servicios import informe_pdf

    for relleno in range(20, 60):
        bloques = [{"tipo": "texto", "texto": "\n".join(f"Línea de relleno {i}." for i in range(relleno))},
                   {"tipo": "texto", "texto": "# Encabezado de prueba\n\nSu párrafo."},
                   {"tipo": "tabla", "titulo": "Lo que sigue", "cabecera": ["A", "B"], "filas": [["x", 1]] * 6}]
        doc = pymupdf.open(stream=informe_pdf.pdf_informe("Encabezados", bloques), filetype="pdf")
        con_encabezado = [i for i, p in enumerate(doc) if "Encabezado de prueba" in p.get_text()]
        con_tabla = [i for i, p in enumerate(doc) if "Lo que sigue" in p.get_text()]
        assert con_encabezado[0] == con_tabla[0], relleno


def test_lo_puro_del_pdf():
    from app.servicios import informe_pdf as ip

    medir = lambda t, tam, neg=False: len(t) * tam * 0.5  # noqa: E731
    assert ip.partir("uno dos tres cuatro", 40, medir, 8) == ["uno dos", "tres", "cuatro"]
    assert ip.partir("x " * 100, 20, medir, 8, max_lineas=3)[-1].endswith("…")
    assert ip.texto_de(None) == "—" and ip.texto_de(1234567.5) == "1\u2009234\u2009567,50" and ip.texto_de(True) == "Sí" and ip.texto_de(3.0) == "3"
    assert ip.es_numerica([1, 2.5, None]) and not ip.es_numerica(["1", 2]) and not ip.es_numerica([None])
    anchos = ip.anchos_columnas(["N°", "Proyecto de inversión"], [["1", "Mejoramiento del servicio educativo " * 3]] * 3, 500, medir, 8)
    assert abs(sum(anchos) - 500) < 0.01 and anchos[1] > anchos[0] * 2


def test_la_api_del_motor_esta_en_el_nucleo():
    from app import plataforma

    rutas = {(m, r.path) for mod in plataforma.MODULOS if mod.id == "nucleo" for router in mod.routers for r in router.routes for m in getattr(r, "methods", ())}
    assert {("GET", "/api/consolidados/fuentes"), ("POST", "/api/consolidados/ejecutar"), ("GET", "/api/consolidados/expediente"),
            ("POST", "/api/consolidados/guardados"), ("POST", "/api/consolidados/informe"), ("POST", "/api/consolidados/pdf"),
            ("POST", "/api/exportar/libro")} <= rutas


def test_agregar_a_mano_lo_resuelve_el_modulo_y_lo_agregado_pasa_los_filtros(monkeypatch):
    """2026-11-10: el código escrito a mano lo resuelve la capacidad dueña de la fuente; sin `agregar` en la fuente, no se
    ofrece. Lo agregado (por su id) se ve aunque no cumpla los filtros, y el módulo lo entrega porque se le piden todas."""
    _sin_usuarios(monkeypatch)
    pedidos = []

    class _ConAgregar(_Cap):
        async def agregar(self, clave, texto, confirmar, extra, usuario_id):
            pedidos.append((clave, texto, confirmar, extra, usuario_id))
            return {"estado": "listo", "id": 2, "mensaje": "CUI 2628243 agregado"}

        async def consolidado(self, clave, filtros):
            return [f for f in self._filas.get(clave, []) if not filtros]   # un módulo que «lee menos» con filtros

    con = Fuente.desde_dict({**CASOS.como_dict(), "agregar": "CUI"})
    caps = Capacidades()
    caps.ofrecer("recibidos.v1", _ConAgregar([con], {"casos": FILAS_CASOS}), "recibidos")
    r = asyncio.run(svc.agregar(caps, "casos", "2628243", False, {}, 5))
    assert r == {"estado": "listo", "id": "2", "mensaje": "CUI 2628243 agregado"} and pedidos == [("casos", "2628243", False, {}, 5)]
    # Sin `agregar` declarado en la fuente, no se llama al módulo.
    assert asyncio.run(svc.agregar(_capacidades(), "casos", "1", False, {}, 5))["estado"] == "error"
    cfg = {"fuente": "casos", "filtros": [{"campo": "distrito", "op": "igual", "valor": "Tambo"}], "agregados": ["2"]}
    e = asyncio.run(svc.ejecutar(caps, cfg))["resultado"]
    assert e["ids"] == ["1", "2"] and e["total"] == 2


def test_el_informe_dice_el_anio_que_suma():
    """Un monto de un año fiscal (2026-11-11): el informe y el PDF dicen qué año suman y cuántos quedaron fuera."""
    r = {"total": 3, "columnas": [{"clave": "datos_pim", "etiqueta": "PIM del año (según el MEF)"}], "filas": [],
         "indicadores": {"numericos": {"datos_pim": {"suma": 150, "promedio": 75, "minimo": 50, "maximo": 100, "con_dato": 2,
                                                      "periodo": "2026", "de_otro_periodo": 1}}}}
    md = svc.informe_markdown({"nombre": "Fichas de caso", "clave": "casos"}, r, "PIM")
    assert "PIM del año 2026 (según el MEF): suma" in md and "1 de otro periodo, sin sumar" in md
    ind = [b for b in svc.bloques_de_resultado({"nombre": "Fichas de caso"}, r) if b["tipo"] == "indicadores"][0]
    assert ind["items"][1]["etiqueta"] == "Suma de PIM del año 2026 (según el MEF)"


def test_la_agenda_y_las_tareas_entran_al_motor_por_su_capacidad():
    """Tareas y Agenda aporta «tareas» y «agenda» (2026-11-12, auditoría de integraciones, pendiente 11). Con un Minka
    anterior, no las ofrece y la prueba se salta."""
    import asyncio

    import pytest
    from tiqsi.consolidados import Fuente

    from app import plataforma

    claves = []
    for nombre in ("tareas.v1", "agenda.v1"):
        cap = plataforma.anfitrion.capacidades.opcional(nombre)
        fn = getattr(cap, "fuentes", None) if cap is not None else None
        if fn is None:
            pytest.skip("Minka sin fuentes de consolidados (rama wip/2026-11-12-consolidados sin fusionar)")
        for d in asyncio.run(fn()):
            f = Fuente.desde_dict(d)
            assert not f.errores() and getattr(cap, "consolidado", None) is not None
            claves.append(f.clave)
    assert claves == ["tareas", "agenda"]


def test_el_expediente_por_departamento_cruza_el_observatorio_con_lo_recibido():
    """«departamento» es un asunto del expediente (2026-11-12, auditoría de integraciones, pendiente 12): las cifras del
    Observatorio (por departamento) se cruzan con lo que el despacho tiene del territorio. Módulos de mentira."""
    import asyncio
    from types import SimpleNamespace

    from tiqsi.consolidados import Campo, Fuente

    from app.servicios import consolidados as svc

    obs = Fuente(clave="indicadores", nombre="Indicadores", modulo="observatorio", campos=(Campo("departamento", "Departamento"),),
                 enlaces={"departamento": "departamento"})
    mesa = Fuente(clave="recibidos", nombre="Recibidos", modulo="recibidos",
                  campos=(Campo("departamento", "Departamento"), Campo("provincia", "Provincia")),
                  enlaces={"departamento": "departamento", "provincia": "provincia"})
    filas = {"indicadores": [{"_id": "1", "departamento": "Ayacucho"}, {"_id": "2", "departamento": "Cusco"}],
             "recibidos": [{"_id": "9", "departamento": "AYACUCHO", "provincia": "Huanta"}]}

    def cap(f):
        async def fuentes():
            return [f.como_dict()]

        async def consolidado(clave, filtros=None):
            return filas[clave]

        return SimpleNamespace(fuentes=fuentes, consolidado=consolidado)

    caps = {"observatorio.v1": cap(obs), "recibidos.v1": cap(mesa)}
    capacidades = SimpleNamespace(ofrecidas=lambda: dict.fromkeys(caps), opcional=lambda n: caps.get(n))
    assert svc.ASUNTOS["departamento"] == "Departamento"
    r = asyncio.run(svc.expediente(capacidades, "departamento", "Ayacucho"))
    assert r["total"] == 2 and sorted(s["fuente"]["clave"] for s in r["secciones"]) == ["indicadores", "recibidos"]


# --- los cuadros por año: totales, gráficos del cruce y la firma (2026-11-18, el consolidado de la educación pública) ---

CRUCE = {"etiqueta_filas": "Territorio", "etiqueta_columnas": "Periodo", "etiqueta_sumar": "Cifra",
         "filas": [{"valor": "Perú"}, {"valor": "Ayacucho"}], "columnas": [{"valor": "2023"}, {"valor": "2024"}],
         "celdas": {"Perú": {"2023": 1, "2024": 1}, "Ayacucho": {"2023": 1}},
         "sumas": {"Perú": {"2023": 33.1, "2024": 33.4}, "Ayacucho": {"2023": 27.0}},
         "totales_filas": {"Perú": 2, "Ayacucho": 1}, "totales_columnas": {"2023": 2, "2024": 1},
         "totales_sumas_filas": {"Perú": 66.5, "Ayacucho": 27.0}, "totales_sumas_columnas": {"2023": 60.1, "2024": 33.4}}


def test_los_totales_del_cruce_se_eligen():
    assert svc.totales_del_cruce(None) == (True, True) and svc.totales_del_cruce({"totales": "ninguno"}) == (False, False)
    assert svc.totales_del_cruce({"totales": "filas"}) == (True, False) and svc.totales_del_cruce({"totales": "columnas"}) == (False, True)
    r = {"columnas": [], "filas": [], "cruce": CRUCE, "configuracion": {"cruce": {"totales": "ninguno"}}}
    tabla = [b for b in svc.bloques_de_resultado({"nombre": "Series"}, r) if b["tipo"] == "tabla"][0]
    assert tabla["cabecera"] == ["Territorio", "2023", "2024"] and tabla["filas"] == [["Perú", 33.1, 33.4], ["Ayacucho", 27.0, None]]
    assert tabla["titulo"] == "Cifra por territorio, 2023-2024"
    r["configuracion"]["cruce"] = {}
    tabla = [b for b in svc.bloques_de_resultado({"nombre": "Series"}, r) if b["tipo"] == "tabla"][0]
    assert tabla["cabecera"][-1] == "Total" and tabla["filas"][-1] == ["Total", 60.1, 33.4, 93.5]


def test_cruce_graficar_dibuja_una_fila_o_una_columna_y_omite_lo_que_no_esta():
    g = svc.graficos_del_cruce(CRUCE, {"graficar": ["Perú", "2023", "Lima"]}, "% de locales")
    assert [(x["titulo"], x["etiquetas"], x["valores"]) for x in g] == [
        ("Perú, por periodo", ["2023", "2024"], [33.1, 33.4]), ("2023, por territorio", ["Ayacucho"], [27.0])]
    assert g[0]["unidad"] == "% de locales"
    assert svc.graficos_del_cruce({**CRUCE, "sumas": None}, {"graficar": ["Perú"]}) == []


def test_el_pdf_dibuja_el_grafico_y_lleva_la_firma_de_qillqa():
    import pymupdf

    from app.servicios import informe_pdf as ip

    from app.servicios import graficos as gr

    assert gr.escala(46031) == [0, 20000, 40000, 60000] and gr.escala(33.4) == [0, 10, 20, 30, 40] and gr.escala(0) == [0.0, 1.0]
    assert gr.miles(46031.24, 1) == "46\u2009031,2" and gr.miles(33.4, 1) == "33,4" and gr.miles(-0.01, 1) == "0,0"
    bloques = [{"tipo": "grafico", "titulo": "Locales con internet", "etiquetas": [str(a) for a in range(2019, 2025)],
                "valores": [33.9, 33.0, 28.2, None, 31.5, 33.4], "unidad": "% de locales"}]
    doc = pymupdf.open(stream=ip.pdf_informe("Conectividad", bloques, quien="Prueba"), filetype="pdf")
    texto = doc[0].get_text()
    assert "Locales con internet" in texto and "% de locales" in texto and "2021" in texto and "28,2" in texto
    assert "Qillqa" in texto and "Prueba" in texto
    # El sello de la marca entra como dibujo en el encabezado (si el icono está en el repositorio).
    if ip.LOGO.is_file():
        assert doc[0].get_drawings() and len(doc[0].get_xobjects()) >= 1


def test_el_cuadro_de_cifras_sale_profesional_sin_tocar_nada():
    """2026-11-19 (Edison: «resultados profesionales de manera sencilla»): un cruce de cifras que no se suman sale sin totales,
    con un título que dice qué muestra, la referencia destacada, los decimales y la unidad declarados, la nota del cuadro
    antes de la selección y las columnas calculadas sin total."""
    import pytest

    from app.servicios import consolidados as svc
    from tiqsi import consolidados as motor

    fuente = motor.Fuente(clave="series", nombre="Series", modulo="prueba",
                          campos=(motor.Campo("territorio", "Territorio"), motor.Campo("nombre", "Variable"),
                                  motor.Campo("periodo", "Periodo", "fecha"), motor.Campo("valor", "Cifra", "numero", sumable=False)),
                          series=("nombre", "territorio"), periodo="periodo")
    filas = [{"_id": f"{n}{t}", "territorio": t, "nombre": n, "periodo": "2025", "valor": v}
             for t, (a, b) in {"Puno": (37.47, 11.75), "Ica": (4.48, 0.2), "Perú": (25.67, 4.65)}.items() for n, v in (("Total", a), ("Extrema", b))]
    cfg = {"filtros": [{"campo": "periodo", "op": "ultimo"}],
           "cruce": {"filas": "territorio", "columnas": "nombre", "sumar": "valor", "ordenar_por": "Total", "descendente": True,
                     "referencia": "Perú", "calculadas": [{"nombre": "No extrema", "op": "resta", "a": "Total", "b": "Extrema"}],
                     "nombres": {"Total": "Pobreza total", "Extrema": "Pobreza extrema"}, "decimales": 1, "unidad": "% de personas",
                     "nota": "Lima incluye el Callao."}}
    r = motor.ejecutar(fuente, filas, cfg)
    r["filtros_texto"] = "Periodo: el último disponible de cada serie"
    tabla = [b for b in svc.bloques_de_resultado({"nombre": "Series"}, r) if b["tipo"] == "tabla"][0]
    assert tabla["cabecera"] == ["Territorio", "Pobreza total", "Pobreza extrema", "No extrema"]      # sin «Total»
    assert [f[0] for f in tabla["filas"]] == ["Perú", "Puno", "Ica"] and tabla["destacar"] == [0]
    assert tabla["filas"][1][3] == pytest.approx(25.72) and tabla["decimales"] == 1
    assert tabla["titulo"] == "Pobreza total, Pobreza extrema y No extrema, por territorio (% de personas)"
    assert tabla["nota"].startswith("Lima incluye el Callao. Selección:")
    md = svc.informe_markdown({"nombre": "Series"}, r, "Pobreza", "", None)
    assert "| **Perú** |" in md and "| Territorio | Pobreza total | Pobreza extrema | No extrema |" in md
    # Con totales pedidos, la columna calculada no se suma.
    cfg["cruce"]["totales"] = "ambos"
    tabla = [b for b in svc.bloques_de_resultado({"nombre": "Series"}, motor.ejecutar(fuente, filas, cfg)) if b["tipo"] == "tabla"][0]
    assert tabla["filas"][-1][0] == "Total" and tabla["filas"][-1][3] is None


def test_el_orden_de_columnas_sobrevive_al_guardado():
    """2026-11-19: un guardado vuelve de la base (JSONB) con las claves de `nombres` reordenadas (por largo); el orden de las
    columnas va en la lista `orden_columnas`, que sí se conserva."""
    from app.servicios import consolidados as svc

    revuelto = {"Extrema": "Pobreza extrema", "No extrema": "No extrema", "Total": "Pobreza total"}
    r = {"configuracion": {"cruce": {"nombres": revuelto, "orden_columnas": ["Total", "Extrema", "No extrema"]}}}
    assert svc.en_orden_de_nombres(["No extrema", "Extrema", "Total", "Otra"], r) == ["Total", "Extrema", "No extrema", "Otra"]
    # Sin la lista, como antes: el orden de los nombres cortos.
    r = {"configuracion": {"cruce": {"nombres": revuelto}}}
    assert svc.en_orden_de_nombres(["Total", "Extrema"], r) == ["Extrema", "Total"]
