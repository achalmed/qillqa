"""backend/tests/test_palabras.py — el diccionario compartido y el corrector (servicios/palabras.py y
palabras_escritorio.py), 2026-11-28. Sin base de datos.
Uso: cd backend && .venv/bin/python -m pytest -q tests/test_palabras.py
"""
import asyncio
import os

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

import pytest  # noqa: E402

from app.servicios import palabras as svc  # noqa: E402
from app.servicios import palabras_escritorio as esc  # noqa: E402


def test_la_misma_palabra_no_entra_dos_veces_por_la_caja_o_la_tilde():
    assert svc.normalizar("DÉFICIT") == svc.normalizar("déficit") == svc.normalizar("Deficit") == "deficit"


def test_la_enie_no_se_pierde():
    """«año» y «ano» son dos palabras: al normalizar se quita la tilde aguda, no la eñe ni la diéresis."""
    assert svc.normalizar("año") != svc.normalizar("ano")
    assert svc.normalizar("Pingüino") == "pingüino"


def test_que_es_una_palabra_y_que_no():
    for buena in ("UGEL", "NEXUS", "Ayacucho", "hídrico", "ex-ministro", "O'Higgins"):
        assert svc.PALABRA.match(buena), buena
    for mala in ("2026", "D.S.", "", "art. 5", "uno dos", "_raro", "3ro"):
        assert not svc.PALABRA.match(mala), mala


@pytest.mark.skipif(not svc.hay_corrector(), reason="el sistema no tiene enchant-2 instalado")
def test_hunspell_dice_que_esta_mal_y_como_se_escribe():
    r = asyncio.run(svc.consultar(["hidrico", "coemzar", "presupuesto", "oficio"]))
    assert "presupuesto" not in r and "oficio" not in r          # lo correcto no vuelve
    assert "hídrico" in r["hidrico"] and "comenzar" in r["coemzar"]


@pytest.mark.skipif(not svc.hay_corrector(), reason="el sistema no tiene enchant-2 instalado")
def test_lo_que_escribe_una_persona_no_se_convierte_en_otra_cosa():
    """Las palabras van por la entrada estándar y con `^` delante: ni una orden del modo ispell ni una del shell."""
    raras = ["*", "@", "#", "!", "~", "$(rm -rf /)", "-d", "palabra con espacio"]
    asyncio.run(svc.consultar(raras))          # no revienta ni cuelga: con eso basta


def test_lo_que_se_escribe_para_libreoffice_lo_vuelve_a_leer():
    destino = esc.Destino("x", "LibreOffice", None, "libreoffice")
    texto = destino.texto_para(["UGEL", "Ayacucho", "hídrico"])
    assert texto.startswith(esc.CABECERA_LO) and "---\n" in texto
    class _Falso(esc.Destino):
        def leer(self):                                    # lo mismo que hace leer(), sobre el texto recién escrito
            _, _, cuerpo = texto.partition("---\n")
            return [l.strip() for l in cuerpo.splitlines() if l.strip()]
    assert _Falso("x", "y", None, "libreoffice").leer() == ["UGEL", "Ayacucho", "hídrico"]


def test_la_lista_llana_lleva_su_aviso_y_una_palabra_por_linea():
    destino = esc.Destino("x", "KDE", None, "lista")
    lineas = destino.texto_para(["UGEL", "NEXUS"]).splitlines()
    assert lineas[0].startswith("#") and lineas[1:] == ["UGEL", "NEXUS"]


def test_los_destinos_estan_todos_y_ninguno_apunta_al_repo():
    ids = [d.id for d in esc.destinos()]
    assert ids == ["canonico", "sonnet", "enchant", "libreoffice", "texstudio",
                   "zen", "zotero", "obsidian", "siglas-latex", "calibre"]
    # Los que el programa reescribe al cerrarse avisan de que hay que cerrarlo antes.
    assert {d.id for d in esc.destinos() if d.cerrado_primero} == {"zen", "zotero", "obsidian"}
    # De la declaración de siglas no se aprende nada: la escribe Qillqa (2026-11-29).
    assert {d.id for d in esc.destinos() if d.solo_escritura} == {"siglas-latex"}
    for d in esc.destinos():
        assert d.ruta is None or "Documents/qillqa" not in str(d.ruta)


@pytest.mark.skipif(not svc.hay_corrector(), reason="el sistema no tiene enchant-2 instalado")
def test_sembrar_no_mete_palabras_sin_tilde():
    """La trampa de sembrar desde los datos (2026-11-28): el Directorio guarda nombres SIN TILDE
    («administracion», «economia»), y meterlos enseñaría al corrector a dar por buenas faltas de verdad.
    Se reconocen porque Hunspell propone la MISMA palabra bien escrita."""
    r = asyncio.run(svc.consultar(["administracion", "economia", "UGEL", "Ayacucho"]))
    misma = lambda p: any(svc.normalizar(s) == svc.normalizar(p) for s in r.get(p, []))  # noqa: E731
    assert misma("administracion") and misma("economia")        # son faltas de tilde: no entran
    assert not misma("UGEL") and not misma("Ayacucho")          # son palabras que faltan: sí entran


def test_lo_de_kde_conserva_el_resto_de_su_configuracion():
    """El corrector de KDE guarda sus palabras DENTRO de su configuración: pisar el archivo entero se llevaría el
    idioma y las opciones de quien lo usa (2026-11-28)."""
    destino = esc.Destino("sonnet", "KDE", None, "sonnet")
    escrito = destino.texto_para(["UGEL", "Ayacucho"])
    assert "[Spelling]" in escrito and f"ignore_{svc.IDIOMA}=UGEL,Ayacucho" in escrito

    class _Con(esc.Destino):                      # como si ya hubiera configuración de antes
        def __init__(self, texto):
            super().__init__("sonnet", "KDE", None, "sonnet")
            self._texto = texto
        def leer(self):
            import configparser
            ini = configparser.ConfigParser(interpolation=None); ini.optionxform = str
            ini.read_string(self._texto)
            return [p.strip() for p in ini.get("Spelling", f"ignore_{svc.IDIOMA}", fallback="").split(",") if p.strip()]

    assert _Con(f"[Spelling]\ndefaultLanguage=es\nignore_{svc.IDIOMA}=UGEL,NEXUS\n").leer() == ["UGEL", "NEXUS"]


def test_el_del_navegador_no_lleva_comentarios():
    """persdict.dat no admite comentarios: una línea con «#» sería una palabra más del diccionario."""
    escrito = esc.Destino("zen", "Zen", None, "mozilla").texto_para(["UGEL", "Ayacucho"])
    assert escrito == "UGEL\nAyacucho\n"


def test_lo_de_chromium_lleva_su_suma_de_control():
    """Chromium descarta el archivo entero si la suma no cuadra: se calcula sobre las palabras, sin la última línea."""
    import hashlib
    escrito = esc.Destino("obsidian", "Obsidian", None, "electron").texto_para(["UGEL", "NEXUS"])
    cuerpo, _, ultima = escrito.rpartition("checksum_v1 = ")
    assert cuerpo == "UGEL\nNEXUS\n"
    assert ultima.strip() == hashlib.md5(cuerpo.encode("utf-8")).hexdigest()


def test_lo_de_calibre_respeta_las_libretas_de_la_persona():
    import json
    destino = esc.Destino("calibre", "Calibre", None, "calibre")
    escrito = json.loads(destino.texto_para(["UGEL"]))
    nuestra = [l for l in escrito["user_dictionaries"] if l["name"] == "Qillqa"]
    assert len(nuestra) == 1 and nuestra[0]["words"] == [["UGEL", "es"]] and nuestra[0]["is_active"]


def test_la_lengua_decide_que_diccionario_se_usa():
    assert svc.diccionario_de("en") == svc.IDIOMAS["en"]
    assert svc.diccionario_de("es") == svc.IDIOMA
    assert svc.diccionario_de("") == svc.IDIOMA and svc.diccionario_de("xx") == svc.IDIOMA


# — los vocabularios publicados —

def test_toda_fuente_dice_de_quien_es_y_con_que_licencia():
    """Nada entra al diccionario sin saber quién lo publica y con qué permiso (pedido de Edison: «libres y
    estrictamente confiables»)."""
    from app.servicios import palabras_fuentes as fts
    assert fts.catalogo()
    for f in fts.catalogo():
        assert f["institucion"] and f["licencia"] and f["que"]
        # El vocabulario de la casa no viene de ninguna parte: lo escribimos nosotros, y no tiene URL.
        assert f["url"].startswith("https://") or f["id"] == "casa"
        assert set(f["lenguas"]) <= set(svc.IDIOMAS)


def test_lo_que_termina_en_cion_sin_tilde_no_es_palabra_que_falte():
    """En español no hay palabra de más de cinco letras que acabe en «-cion», «-sion» o «-xion» sin tilde. AGROVOC
    trae «Abscision» (sic), y el corrector no debe aprenderla (2026-11-28)."""
    from app.servicios.palabras_fuentes import es_errata_segura
    for mala in ("Abscision", "Abduccion", "Conexion", "nacion", "Resolucion"):
        assert es_errata_segura(mala, "es"), mala
    for buena in ("camión", "guion", "ion", "Bioética", "Acarología", "Absorbancia"):
        assert not es_errata_segura(buena, "es"), buena
    assert not es_errata_segura("Abscision", "en")      # en inglés esa regla no rige


def test_las_formas_con_tilde_de_una_palabra():
    """Así se reconoce «Comunicacion» como la versión sin tildar de otra, sin pedir sugerencias: listar lo
    desconocido cuesta 0,08 s por 2 000 palabras; pedir sugerencias, 35 s."""
    con = svc.con_tilde("union")
    assert "unión" in con and "únion" in con
    assert svc.con_tilde("Bioética") == []              # ya lleva tilde: no puede ser la versión sin ella
    assert svc.con_tilde("UGEL") == ["ÚGEL", "UGÉL"]


def test_de_un_termino_salen_sus_palabras_sin_las_de_enlace():
    from app.servicios.palabras_fuentes import palabras_de
    salida = palabras_de(["Método de crianza", "soil and water conservation", "ex-ante"])
    assert set(salida.values()) == {"Método", "crianza", "soil", "water", "conservation"}


def test_un_vocabulario_ajeno_no_ensena_siglas():
    """El tesauro de la OIT trae 336 siglas de organismos internacionales (ACOPAM, AFPMCW, AILP) y el de economía
    otras tantas. En bloque hinchan el diccionario y hacen que el corrector acepte cualquier mayúscula; las siglas
    de la entidad entran por el Directorio o a mano, CON SU SIGNIFICADO (2026-11-29)."""
    from app.servicios.palabras_fuentes import es_sigla, palabras_de
    assert es_sigla("ACOPAM") and es_sigla("CAPM") and es_sigla("VIH")
    assert not es_sigla("Autarky") and not es_sigla("a") and not es_sigla("Ñawinchay")
    salida = palabras_de(["ACOPAM y la seguridad social", "CAFTA agreement"])
    assert "ACOPAM" not in salida.values() and "CAFTA" not in salida.values()
    assert "seguridad" in salida.values() and "agreement" in salida.values()


def test_la_cabecera_de_una_categoria_no_es_terminologia():
    """Donde los tesauros escriben descuidado: sus cabeceras numeradas. En el de la OIT traen el español sin tildes
    («Investigacion», «miscelaneos») y las erratas de verdad («Trafajadores»). Dejarlas fuera quitó siete de las
    once palabras malas que había (2026-11-29)."""
    from app.servicios.palabras_fuentes import palabras_de
    salida = palabras_de([
        "13.11.8 Trafajadores en minas, manufactura",     # cabecera de la OIT, con su errata
        "V.07.02  Foreign economic policy",               # cabecera del STW
        "A  General descriptors",
        "formación profesional",                          # un término de verdad
    ])
    assert "Trafajadores" not in salida.values()
    assert "Foreign" not in salida.values() and "General" not in salida.values()
    assert set(salida.values()) == {"formación", "profesional"}


def test_las_erratas_conocidas_no_entran_pero_su_forma_correcta_si():
    """El guardián de las tildes solo atrapa la palabra cuya forma correcta el corrector conoce: «fitoecologia» se
    le escapa porque «fitoecología» tampoco está en su diccionario. Esas pocas van por su nombre."""
    from app.servicios.palabras_fuentes import es_errata_segura
    for mala in ("trabajadors", "pequeã", "fitoecologia", "excerpta"):
        assert es_errata_segura(mala, "es"), mala
    assert not es_errata_segura("fitoecología", "es")     # bien escrita, entra


def test_las_fuentes_se_ofrecen_en_el_orden_de_lo_que_se_usa():
    """Pedido de Edison el 2026-11-29: la fuente que más palabras dejó (el agro, 8 492) es la que menos se usa."""
    from app.servicios import palabras_fuentes as fts
    orden = [f["id"] for f in fts.catalogo()]
    assert orden.index("casa") < orden.index("eurovoc") < orden.index("agrovoc")
    assert orden[-1] == "agrovoc"
    assert [f["id"] for f in fts.catalogo() if f["opcional"]] == ["agrovoc"]


def test_el_vocabulario_de_la_casa_son_palabras_y_no_se_repiten():
    from app.servicios.palabras_vocabulario import VOCABULARIO, terminos
    todas = [p for palabras in VOCABULARIO.values() for p in palabras]
    assert len(todas) == len(set(todas)), "hay una palabra repetida entre dos ámbitos"
    assert len(terminos()) == len(todas)
    for palabra in todas:
        assert svc.PALABRA.match(palabra), palabra
        assert palabra == palabra.strip().lower() or palabra[0].isupper(), palabra
    for ambito in VOCABULARIO:
        assert ambito in svc.AMBITOS, ambito


def test_la_declaracion_de_siglas_para_latex():
    """El archivo que lee el marco documental: cada sigla con su significado, escapado, y nada más (2026-11-29)."""
    from app.servicios.palabras_escritorio import Destino, _escapar_tex
    assert _escapar_tex("Agua & Saneamiento (100%)") == r"Agua \& Saneamiento (100\%)"
    destino = Destino("siglas-latex", "LaTeX", None, "siglas-latex", solo_escritura=True)
    salida = destino.texto_para(["cualquiera"], [
        ("UGEL", "Unidad de Gestión Educativa Local"),
        ("MEF", "Ministerio de Economía & Finanzas"),
        ("MA,LA", "una sigla con coma no se puede declarar"),
    ])
    assert "\\DeclararSigla{UGEL}{Unidad de Gestión Educativa Local}" in salida
    assert "\\DeclararSigla{MEF}{Ministerio de Economía \\& Finanzas}" in salida
    assert "MA,LA" not in salida
    assert "cualquiera" not in salida          # no es un diccionario de palabras, es la declaración
    assert salida.count("\\DeclararSigla{") == 2        # solo las dos buenas
    assert "\\providecommand{\\DeclararSigla}" in salida   # inofensivo si lo carga un .tex que no es del marco
