"""backend/tests/test_graficos.py — el motor de gráficos de Qillqa (servicios/graficos.py, 2026-11-18) y cómo un consolidado
arma los suyos (servicios/consolidados.py: especificaciones, grafico_de): el mismo dibujo en la pantalla (SVG) y en el PDF,
cifras a la peruana, lo que falta sin dibujar y las series que se piden, ni una más."""
import os

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

import pymupdf  # noqa: E402

from app.servicios import consolidados as svc  # noqa: E402
from app.servicios import graficos as g  # noqa: E402

CRUCE = {"etiqueta_filas": "Periodo", "etiqueta_columnas": "Variable", "etiqueta_sumar": "Cifra",
         "filas": [{"valor": "2023"}, {"valor": "2024"}], "columnas": [{"valor": "Devengado largo"}, {"valor": "PIA largo"}],
         "celdas": {"2023": {"Devengado largo": 1, "PIA largo": 1}, "2024": {"Devengado largo": 1}},
         "sumas": {"2023": {"Devengado largo": 41070.6, "PIA largo": 42063.6}, "2024": {"Devengado largo": 46031.2}}}


def test_lo_puro_del_motor():
    assert g.miles(46031.24, 1) == "46 031,2" and g.miles(None) == "—" and g.miles(-0.0) == "0"
    assert g.decimales_de([69244, 56160]) == 0 and g.decimales_de([3.32, 4.15]) == 2 and g.decimales_de([33.4, 78.4]) == 1
    assert g.escala(52332) == [0, 20000, 40000, 60000] and g.escala(5, -3) == [-4.0, -2.0, 0.0, 2.0, 4.0, 6.0]
    assert g.valido({"tipo": "barras", "categorias": ["a"], "series": [{"valores": [1]}]})
    assert not g.valido({"tipo": "pastel", "categorias": ["a"], "series": [{"valores": [1]}]})
    # El idioma es el de datafw: sus clases valen y los nombres anteriores se leen como ellas.
    import importlib.util, pathlib
    esq = pathlib.Path(__file__).resolve().parents[3] / "datafw" / "resultados" / "esquema.py"
    if esq.is_file():
        spec = importlib.util.spec_from_file_location("esquema_datafw", esq)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        assert set(g.TIPOS) <= set(mod.CLASES_FIGURA)
    assert g.clase("apiladas") == "barras_apiladas" and g.clase("horizontal") == "barras_h" and g.clase("linea") == "linea"


def test_cada_tipo_se_dibuja_y_sale_igual_en_svg():
    cats = ["2022", "2023", "2024"]
    for tipo in g.TIPOS:
        spec = {"tipo": tipo, "categorias": cats, "unidad": "millones de soles",
                "series": [{"nombre": "Devengado", "valores": [35500.0, None, 46031.2]}, {"nombre": "PIM", "valores": [39068, 44740, 48857], "eje": 2}],
                "referencias": [{"valor": 40000, "etiqueta": "Referencia"}]}
        doc = pymupdf.open()
        pagina = doc.new_page(width=540, height=260)
        g.dibujar(pagina, pymupdf.Rect(6, 4, 534, 256), spec)
        texto = pagina.get_text()
        assert "46 031,2" in texto or "46 031,2" in texto or "46031" in texto.replace(" ", ""), tipo
        assert pagina.get_drawings(), tipo
        assert g.svg(spec).startswith("<svg"), tipo


def test_el_grafico_de_un_cruce_toma_las_series_pedidas_con_sus_nombres_cortos():
    r = {"cruce": CRUCE, "columnas": [], "filas": [],
         "configuracion": {"cruce": {"nombres": {"PIA largo": "PIA", "Devengado largo": "Devengado"}},
                           "grafico": {"tipo": "combinado", "eje": "columnas", "series": ["Devengado largo", "PIA largo"],
                                       "referencias": [{"valor": 45000, "etiqueta": "Meta"}],
                                       "mas": [{"tipo": "barras", "eje": "filas", "series": ["2023"]}]}}}
    uno, dos = svc.graficos_del_resultado(r)
    assert uno["categorias"] == ["2023", "2024"] and [s["nombre"] for s in uno["series"]] == ["Devengado", "PIA"]
    assert uno["series"][1]["valores"] == [42063.6, None]          # lo que falta, None: no se dibuja como cero
    assert uno["referencias"] == [{"valor": 45000, "etiqueta": "Meta"}]
    assert dos["categorias"] == ["PIA", "Devengado"] and dos["series"][0]["valores"] == [42063.6, 41070.6]
    # Una serie nombrada que no está no inventa otra: no hay gráfico.
    r["configuracion"]["grafico"] = {"tipo": "barras", "series": ["Lima"]}
    assert svc.graficos_del_resultado(r) == []


def test_sin_grafico_propio_la_agrupacion_trae_el_suyo():
    r = {"configuracion": {}, "columnas": [], "filas": [],
         "grupos": {"etiqueta": "Bancada", "granularidad": "", "sumar": [], "items": [{"valor": f"B{i}", "etiqueta": f"B{i}", "total": 10 - i, "sumas": {}} for i in range(9)]}}
    (grafico,) = svc.graficos_del_resultado(r)
    assert grafico["tipo"] == "barras_h" and grafico["series"][0]["nombre"] == "Registros" and grafico["series"][0]["valores"][0] == 10


def test_un_consolidado_sale_en_el_formato_de_datafw():
    """El puente con Data Studio (2026-11-18): las figuras son especificaciones de datafw (sus clases y campos), con el cuadro,
    los registros y las fuentes; lo que falta no viaja como cero."""
    cruce = {**CRUCE, "totales_filas": {"2023": 2, "2024": 1}, "totales_columnas": {"Devengado largo": 2, "PIA largo": 1},
             "totales_sumas_filas": {"2023": 83134.2, "2024": 46031.2}, "totales_sumas_columnas": {"Devengado largo": 87101.8, "PIA largo": 42063.6}}
    r = {"cruce": cruce, "columnas": [{"clave": "periodo", "etiqueta": "Periodo"}], "filas": [["2023"]], "total": 3,
         "fuentes_apa": ["MEF. (2026). *Datos* [Conjunto de datos]."], "filtros_texto": "Perú",
         "configuracion": {"cruce": {"nombres": {"PIA largo": "PIA", "Devengado largo": "Devengado"}, "totales": "ninguno"},
                           "grafico": {"tipo": "combinado", "eje": "columnas", "series": ["Devengado largo", "PIA largo"], "unidad2": "%",
                                       "referencias": [{"valor": 45000, "etiqueta": "Meta"}]}}}
    d = svc.a_datafw({"clave": "observatorio_series", "nombre": "Series", "modulo": "observatorio"}, r, "Presupuesto", "La función Educación")
    (f,) = d["figuras"]
    assert f["clase"] == "combinado" and f["series_barras"][0]["nombre"] == "Devengado" and f["eje2_unidad"] == "%"
    assert f["series"][1]["datos"] == [["2023", 42063.6]]            # 2024 sin dato: no viaja
    assert f["limites"] == [{"valor": 45000, "etiqueta": "Meta"}] and f["fuente"].startswith("MEF.")
    assert d["cuadro"]["columnas"][0] == "Periodo" and d["registros"]["filas"] == [["2023"]] and d["formato"] == "qillqa-consolidado/1"
    import importlib.util, pathlib
    esq = pathlib.Path(__file__).resolve().parents[3] / "datafw" / "resultados" / "esquema.py"
    if esq.is_file():                                                # la figura cumple el contrato de figura de datafw
        spec = importlib.util.spec_from_file_location("esquema_datafw2", esq)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        assert mod.validar_figura({**f, "ind": ["qillqa"]}, ("qillqa",)) == []
