"""backend/tests/test_catalogo_prompts.py — el catálogo de prompts (servicios/pegado/catalogo.py): se arma de los esquemas,
lo que aporta un módulo manda sobre las variantes del esquema, filtra y recomienda sin inventar (puro, sin base)."""
import os

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

import asyncio  # noqa: E402

from app.servicios.pegado import cargar  # noqa: E402
from app.servicios.pegado import catalogo as cat  # noqa: E402


def test_las_categorias_y_los_formatos_del_catalogo_existen():
    d = cat.definicion()
    assert {"recepcion", "inversion", "legislativo", "informes", "pedidos", "fiscalizacion", "representacion", "datos"} <= set(d["categorias"])
    # Cada formato del anfitrión está en el catálogo con su categoría, y cada categoría nombrada existe.
    for tipo in cargar():
        assert tipo in d["formatos"], f"{tipo} no está en catalogo.yml"
        assert d["formatos"][tipo].get("categoria") in d["categorias"], tipo


def test_las_entradas_del_anfitrion_salen_de_los_esquemas():
    entradas = cat.entradas_del_anfitrion()
    claves = {e["clave"] for e in entradas}
    assert "documento-recibido" in claves and "documento-administrativo:revision" in claves
    # Las variantes del estudio normativo entran una por una mientras Inteligencia Legislativa no aporte las suyas.
    assert "estudio-normativo:presupuestal" in claves
    e = next(x for x in entradas if x["clave"] == "documento-administrativo:revision")
    assert e["variante"] == "revision" and e["prompt"].endswith("prompt_20_revision_documento_administrativo.md")
    assert e["nombre"] == "Revisar un documento ya redactado"


def test_lo_que_aporta_un_modulo_reemplaza_a_las_variantes_del_esquema():
    base = cat.entradas_del_anfitrion()
    aportadas = {"analisis-documental": [{"clave": "analisis-documental:inversion_publica", "nombre": "Proyecto de inversión", "categoria": "inversion",
                                          "finalidad": "qué dice", "variante": "inversion_publica", "prompt": "prompts/x.md", "modulo": "entradas",
                                          "tipos_documentales": ["expediente_tecnico"]}]}
    todas = cat.fusionar(base, aportadas)
    de_analisis = [e for e in todas if e["formato"] == "analisis-documental"]
    assert [e["clave"] for e in de_analisis] == ["analisis-documental:inversion_publica"]
    assert de_analisis[0]["fuente"] == "modulo" and de_analisis[0]["objeto"] == ""
    # Los demás formatos siguen intactos.
    assert any(e["clave"] == "documento-recibido" for e in todas)


def test_filtrar_y_recomendar():
    entradas = [
        {"clave": "analisis-documental:inversion_publica", "nombre": "Proyecto de inversión", "finalidad": "CUI", "categoria": "inversion",
         "objeto": "recibido", "formato": "analisis-documental", "variante": "inversion_publica", "tipos_documentales": ["expediente_tecnico", "obra_publica"]},
        {"clave": "analisis-documental:general", "nombre": "Correspondencia", "finalidad": "qué pide", "categoria": "correspondencia",
         "objeto": "recibido", "formato": "analisis-documental", "variante": "general", "tipos_documentales": []},
        {"clave": "estudio-normativo:proyecto", "nombre": "Proyecto de ley", "finalidad": "viable", "categoria": "legislativo",
         "objeto": "norma", "formato": "estudio-normativo", "variante": "proyecto", "tipos_documentales": []},
        {"clave": "estudio-documental:doc_control", "nombre": "Informe de control", "finalidad": "hallazgos", "categoria": "informes",
         "objeto": "documento_acervo", "formato": "estudio-documental", "variante": "doc_control", "tipos_documentales": []},
    ]
    # Por tipo documental: las que lo nombran y las que valen para cualquiera.
    assert [e["clave"] for e in cat.filtrar(entradas, tipo_documental="expediente_tecnico")] == [
        "analisis-documental:inversion_publica", "analisis-documental:general", "estudio-normativo:proyecto", "estudio-documental:doc_control"]
    assert [e["clave"] for e in cat.filtrar(entradas, tipo_documental="oficio")] == [
        "analisis-documental:general", "estudio-normativo:proyecto", "estudio-documental:doc_control"]
    assert [e["clave"] for e in cat.filtrar(entradas, objeto="recibido")] == ["analisis-documental:inversion_publica", "analisis-documental:general"]
    assert [e["clave"] for e in cat.filtrar(entradas, q="HALLAZGOS")] == ["estudio-documental:doc_control"]
    # Recomendar: el perfil sugerido primero, después el tipo documental, después lo que piden los códigos.
    r = cat.recomendar(entradas, tipo_documental="expediente_tecnico", identificadores=("cui", "pl"), perfil_sugerido="inversion_publica")
    assert r[0] == "analisis-documental:inversion_publica" and "estudio-normativo:proyecto" in r
    assert "estudio-documental:doc_control" not in r
    assert cat.recomendar(entradas) == []


def test_version_de_un_prompt_que_no_esta():
    assert cat.version_de("prompts/no/existe.md") == {"version": "", "estado": "", "disponible": False}


def test_el_catalogo_sin_modulos_se_arma_entero():
    r = asyncio.run(cat.catalogo(None))
    assert r["total"] > 15 and r["recomendadas"] == []
    claves = {e["clave"] for c in r["categorias"] for e in c["entradas"]}
    assert "documento-recibido" in claves and "analisis-documental" in claves
    assert [c["clave"] for c in r["categorias"]][0] == "recepcion"


def test_una_capacidad_que_aporta_varios_formatos_reparte_sus_entradas():
    class Cap:
        async def prompts(self):
            return [{"clave": "estudio-normativo:juridico", "nombre": "Jurídico", "categoria": "legislativo", "finalidad": "", "formato": "estudio-normativo", "variante": "juridico", "prompt": "x"},
                    {"clave": "estudio-documental:doc_critica", "nombre": "Lectura crítica", "categoria": "informes", "finalidad": "", "formato": "estudio-documental", "variante": "doc_critica", "prompt": "y"}]

    class Caps:
        def opcional(self, nombre):
            return Cap() if nombre == "normas.v1" else None

    r = asyncio.run(cat.catalogo(Caps()))
    claves = [e["clave"] for c in r["categorias"] for e in c["entradas"]]
    assert claves.count("estudio-normativo:juridico") == 1 and claves.count("estudio-documental:doc_critica") == 1
    assert "estudio-normativo:presupuestal" not in claves      # las variantes del esquema ceden a lo que aporta el módulo


def test_las_partes_de_un_escrito_las_aporta_yachay_y_su_prompt_se_sirve_por_la_variante():
    """2026-11-16 (`parte-de-escrito`, yachay/docs/prompts-por-parte.md): un prompt por parte de un escrito, que Yachay
    aporta con `prompts()`; «Copiar» lo pide como variante y el esquema no copia la lista."""
    class Cap:
        async def prompts(self):
            return [{"clave": "parte-de-escrito:prompt_05_partes_del_informe", "nombre": "Partes del informe", "categoria": "escritura",
                     "finalidad": "", "formato": "parte-de-escrito", "variante": "prompt_05_partes_del_informe",
                     "prompt": "prompts/03 escritura/prompt_05_partes_del_informe.md"}]

    class Caps:
        def opcional(self, nombre):
            return Cap() if nombre == "normas.v1" else None

    r = asyncio.run(cat.catalogo(Caps(), categoria="escritura"))
    claves = [e["clave"] for c in r["categorias"] for e in c["entradas"]]
    assert "parte-de-escrito:prompt_05_partes_del_informe" in claves and "parte-de-escrito" not in claves
    assert asyncio.run(cat.ruta_aportada(Caps(), "parte-de-escrito", "prompt_05_partes_del_informe")) == "prompts/03 escritura/prompt_05_partes_del_informe.md"
    assert asyncio.run(cat.ruta_aportada(Caps(), "parte-de-escrito", "otra")) is None
    assert asyncio.run(cat.ruta_aportada(Caps(), "documento-recibido", "x")) is None      # un formato que nadie aporta
    assert asyncio.run(cat.ruta_aportada(None, "parte-de-escrito", "prompt_05_partes_del_informe")) is None


def test_la_variante_de_la_peticion_solo_elige_en_la_lista_del_modulo(tmp_path):
    """La ruta del archivo nunca se arma con lo que llega en la petición: la variante se busca en `prompts()` y la ruta es
    la que el módulo declara; aun esa no sale de la carpeta de prompts."""
    class Cap:
        async def prompts(self):
            return [{"clave": "parte-de-escrito:bueno", "formato": "parte-de-escrito", "variante": "bueno", "prompt": "prompts/a/bueno.md"},
                    {"clave": "parte-de-escrito:fuera", "formato": "parte-de-escrito", "variante": "fuera", "prompt": "prompts/../../etc/passwd"}]

    class Caps:
        def opcional(self, nombre):
            return Cap() if nombre == "normas.v1" else None

    for pedida in ("../../etc/passwd", "prompts/a/bueno.md", "a/bueno"):
        assert asyncio.run(cat.ruta_aportada(Caps(), "parte-de-escrito", pedida)) is None
    raiz = tmp_path / "prompts"
    (raiz / "a").mkdir(parents=True)
    assert cat.archivo_de_prompt(raiz, asyncio.run(cat.ruta_aportada(Caps(), "parte-de-escrito", "bueno"))) == (raiz / "a" / "bueno.md").resolve()
    assert cat.archivo_de_prompt(raiz, asyncio.run(cat.ruta_aportada(Caps(), "parte-de-escrito", "fuera"))) is None
    assert cat.archivo_de_prompt(raiz, "/etc/passwd") is None and cat.archivo_de_prompt(raiz, "prompts/a/x.txt") is None


def test_la_clave_de_un_favorito_es_la_de_una_entrada():
    # Toda entrada del anfitrión tiene una clave que se puede marcar (y cabe en prompts_favoritos.clave).
    for e in cat.entradas_del_anfitrion():
        assert cat.clave_valida(e["clave"]), e["clave"]
        assert len(e["clave"]) <= 120
    assert cat.clave_valida("analisis-documental:pedido_informacion")
    for mala in ("", "Analisis", "a:b:c", "../prompts", "a b", "x" * 61, "analisis-documental:"):
        assert not cat.clave_valida(mala), mala


# --- Los prompts del equipo (tabla prompts_propios; api/pegar.py /propios).

def test_un_prompt_del_equipo_entra_al_catalogo_como_del_equipo():
    e = cat.entrada_propia({"id": 7, "nombre": "Oficio de saludo", "categoria": "correspondencia", "finalidad": "Saluda",
                            "ruta": "/documentos", "version": 3, "autor": "Ana", "puede_cambiar": True})
    assert e["clave"] == "propio:7" and cat.clave_valida(e["clave"])
    assert e["modulo"] == cat.MODULO_EQUIPO and e["fuente"] == "propio" and e["disponible"] is True
    assert e["version"] == "3" and e["ruta"] == "/documentos" and e["puede_cambiar"] is True
    assert cat._con_version(e) is e        # no se busca su archivo en el repositorio de prompts
    r = asyncio.run(cat.catalogo(None, propias=[e]))
    corr = next(c for c in r["categorias"] if c["clave"] == "correspondencia")
    assert corr["entradas"][-1]["clave"] == "propio:7"


ENTRADAS = [
    {"clave": "analisis-documental:pedido_informacion", "nombre": "Pedido de información",
     "finalidad": "Analiza la respuesta de una entidad a un pedido de información", "categoria": "pedidos", "modulo": "entradas"},
    {"clave": "estudio-normativo:fiscal", "nombre": "Estudio presupuestal y fiscal",
     "finalidad": "Costos y efectos fiscales de una norma", "categoria": "legislativo", "modulo": "inteligencia"},
    {"clave": "propio:3", "nombre": "Saludo protocolar", "finalidad": "Carta breve de saludo", "categoria": "correspondencia", "modulo": "equipo"},
]
TEXTO_3 = "Redacta una carta de saludo protocolar dirigida a la autoridad con tono formal y breve, en tres párrafos cortos."


def test_parecidos_por_el_mismo_nombre_sin_tildes():
    r = cat.parecidos({"nombre": "PEDIDO DE INFORMACION", "finalidad": "otra cosa"}, ENTRADAS)
    assert r[0]["clave"] == "analisis-documental:pedido_informacion" and "el mismo nombre" in r[0]["motivo"] and r[0]["parecido"] == 1.0


def test_parecidos_por_el_nombre_dentro_de_otro():
    entradas = ENTRADAS + [{"clave": "analisis-documental:pedido", "nombre": "Pedido de información (recibido o por formular)",
                            "finalidad": "Qué información pide un documento o qué pedido nuevo conviene hacer en un caso.",
                            "categoria": "pedidos", "modulo": "entradas"}]
    r = cat.parecidos({"nombre": "Pedido de informacion"}, entradas)
    assert "analisis-documental:pedido" in [x["clave"] for x in r]
    assert next(x for x in r if x["clave"] == "analisis-documental:pedido")["motivo"] == "nombre parecido"
    # Una sola palabra en común no basta («Pedido» está en muchos).
    assert cat.parecidos({"nombre": "Pedido"}, entradas) == []


def test_parecidos_por_nombre_y_finalidad():
    r = cat.parecidos({"nombre": "Respuesta a pedidos", "finalidad": "Analizar la respuesta de la entidad al pedido de información"}, ENTRADAS)
    assert [x["clave"] for x in r] == ["analisis-documental:pedido_informacion"]
    assert r[0]["motivo"] == "nombre y finalidad parecidos"


def test_parecidos_por_el_texto_solo_contra_los_textos_dados():
    b = {"nombre": "Carta a la autoridad", "finalidad": "", "texto": TEXTO_3 + " Firma el titular."}
    assert cat.parecidos(b, ENTRADAS) == []                                   # sin textos, el texto no se compara
    r = cat.parecidos(b, ENTRADAS, {"propio:3": TEXTO_3})
    assert r[0]["clave"] == "propio:3" and r[0]["motivo"] == "casi el mismo texto"


def test_nada_parecido_y_el_que_se_edita_no_se_compara_consigo():
    assert cat.parecidos({"nombre": "Ficha de un evento de emergencia", "finalidad": "Daños y ayuda"}, ENTRADAS) == []
    assert cat.parecidos({"nombre": "Saludo protocolar"}, ENTRADAS, excepto="propio:3") == []
    assert len(cat.parecidos({"nombre": "Saludo protocolar"}, ENTRADAS * 9, limite=5)) == 5


def test_el_borrador_valida_categoria_ruta_y_texto():
    import pytest
    from pydantic import ValidationError

    from app.api.pegar import Borrador

    b = Borrador(categoria="correspondencia", nombre="  Saludo   protocolar ", finalidad="Carta\nbreve", texto="\n\nHola\n", ruta="/documentos")
    assert (b.nombre, b.finalidad, b.texto) == ("Saludo protocolar", "Carta breve", "Hola")
    for malo in ({"categoria": "no_existe"}, {"ruta": "https://afuera.pe"}, {"ruta": "documentos"}, {"texto": "   "}, {"nombre": ""}):
        with pytest.raises(ValidationError):
            Borrador(**{"categoria": "correspondencia", "nombre": "x", "texto": "y", **malo})


def test_el_prompt_que_se_copia_va_sin_frontmatter_aunque_falte_el_traductor(tmp_path):
    """2026-11-16 (Edison: los prompts se pegan en IAs externas que no ven nuestras carpetas): nunca el frontmatter."""
    t = cat.para_ia_externa("---\ntipo: prompt\nid: x\nversion: '1.0.0'\n---\n# Prompt\n\nTexto.\n", tmp_path)
    assert t.startswith("# Prompt") and "tipo: prompt" not in t


def test_el_aviso_antes_de_copiar_es_el_del_traductor(tmp_path):
    """2026-11-18 (C12.3): el prompt que declara `datos_sensibles` trae su aviso para mostrarlo antes de copiar; sin el
    traductor, ninguno (el prompt se copia igual)."""
    sensible = "---\ntipo: prompt\ndatos_sensibles: [despacho]\n---\n# Prompt\n\nTexto.\n"
    assert cat.aviso_sensible(sensible, tmp_path) == ""
    (tmp_path / "scripts").mkdir()
    (tmp_path / "scripts" / "para_ia_externa.py").write_text(
        "def aviso_sensible(t):\n    return 'Puede llevar datos de la entidad.' if 'datos_sensibles: [despacho]' in t else None\n"
        "def para_ia_externa(t, raiz=None):\n    return t\n", encoding="utf-8")
    assert cat.aviso_sensible(sensible, tmp_path) == "Puede llevar datos de la entidad."
    assert cat.aviso_sensible(sensible.replace("[despacho]", "ninguno"), tmp_path) == ""
    raiz = cat.raiz_prompts()
    if (raiz / "scripts" / "para_ia_externa.py").is_file():
        assert "datos de la entidad" in cat.aviso_sensible(sensible, raiz)


def test_los_prompts_del_catalogo_se_copian_sin_rutas_ni_ordenes_de_abrir_archivos():
    """Con el repositorio de prompts a mano, cada prompt que sirve `GET /api/pegar/prompt` pasa su comprobador."""
    import importlib.util

    raiz = cat.raiz_prompts()
    ruta = raiz / "scripts" / "para_ia_externa.py"
    if not ruta.is_file():
        import pytest

        pytest.skip("sin el repositorio de prompts con su traductor")
    spec = importlib.util.spec_from_file_location("pie_prueba", ruta)
    pie = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(pie)
    rutas = {r for e in cargar().values() for r in [e.prompt, *e.variantes.values()] if r}
    for r in sorted(rutas):
        archivo = cat.archivo_de_prompt(raiz, r)
        if archivo is None or not archivo.is_file():
            continue
        texto = cat.para_ia_externa(archivo.read_text(encoding="utf-8"), raiz)
        assert not pie.problemas(texto), (r, pie.problemas(texto)[:2])
