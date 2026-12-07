"""backend/tests/test_biblioteca.py — biblioteca Calibre en solo lectura (2026-10-06):
referencia APA 7, cita corta, normalización y búsqueda, sobre una metadata.db mínima."""
import importlib.util
import os
import sqlite3
from pathlib import Path

import pytest

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from app.servicios import biblioteca as b  # noqa: E402

ESQUEMA = """
CREATE TABLE books (id INTEGER PRIMARY KEY, title TEXT, pubdate TEXT);
CREATE TABLE authors (id INTEGER PRIMARY KEY, name TEXT);
CREATE TABLE books_authors_link (id INTEGER PRIMARY KEY, book INTEGER, author INTEGER);
CREATE TABLE publishers (id INTEGER PRIMARY KEY, name TEXT);
CREATE TABLE books_publishers_link (id INTEGER PRIMARY KEY, book INTEGER, publisher INTEGER);
CREATE TABLE series (id INTEGER PRIMARY KEY, name TEXT);
CREATE TABLE books_series_link (id INTEGER PRIMARY KEY, book INTEGER, series INTEGER);
CREATE TABLE tags (id INTEGER PRIMARY KEY, name TEXT);
CREATE TABLE books_tags_link (id INTEGER PRIMARY KEY, book INTEGER, tag INTEGER);
CREATE TABLE languages (id INTEGER PRIMARY KEY, lang_code TEXT);
CREATE TABLE books_languages_link (id INTEGER PRIMARY KEY, book INTEGER, lang_code INTEGER, item_order INTEGER);
CREATE TABLE identifiers (id INTEGER PRIMARY KEY, book INTEGER, type TEXT, val TEXT);

INSERT INTO books VALUES (1, 'Introducción a la econometría', '2010-06-01 00:00:00+00:00'),
                         (2, 'Clases, Estado y Nación en el Perú', '1978-01-01'),
                         (3, 'Memoria anual', '0101-01-01 00:00:00+00:00'),
                         (4, 'The science of monetary policy', '1999-12-01'),
                         (5, 'Economía política', '2001-01-01');
INSERT INTO authors VALUES (1, 'Jeffrey M.| Wooldridge'), (2, 'Julio Cotler'),
                           (3, 'Banco Central de Reserva del Perú'), (4, 'Richard| Clarida'),
                           (5, 'Jordi| Galí'), (6, 'Mark| Gertler'), (7, 'Hernando de Soto');
INSERT INTO books_authors_link (book, author) VALUES (1, 1), (2, 2), (3, 3), (4, 4), (4, 5), (4, 6), (5, 7), (5, 2);
INSERT INTO publishers VALUES (1, 'Cengage'), (2, 'Banco Central de Reserva del Perú'), (3, 'IEP');
INSERT INTO books_publishers_link (book, publisher) VALUES (1, 1), (3, 2), (2, 3);
INSERT INTO series VALUES (1, 'Perú Problema');
INSERT INTO books_series_link (book, series) VALUES (2, 1);
INSERT INTO tags VALUES (1, 'Sociología'), (2, 'Econometría');
INSERT INTO books_tags_link (book, tag) VALUES (2, 1), (1, 2);
INSERT INTO languages VALUES (1, 'spa'), (2, 'eng');
INSERT INTO books_languages_link (book, lang_code, item_order) VALUES (1, 1, 0), (4, 2, 0);
INSERT INTO identifiers (book, type, val) VALUES (1, 'isbn', '978-607-481-312-8'), (4, 'doi', '10.3386/W7147'),
                                                 (4, 'url', 'https://example.org');
"""


@pytest.fixture()
def libros(tmp_path):
    base = tmp_path / "biblioteca con espacio#1" / "metadata.db"
    base.parent.mkdir()
    c = sqlite3.connect(base)
    c.executescript(ESQUEMA)
    c.commit()
    c.close()
    return b.cargar(base)


def test_normalizacion():
    assert b.norm("  Economía   POLÍTICA, ¿del Perú? ") == "economia politica del peru"
    assert b.norm_isbn("978-607-481-312-8") == "9786074813128"
    assert b.anio_de("0101-01-01") == "s. f." and b.anio_de("") == "s. f." and b.anio_de("2010-06-01") == "2010"


def test_autores_apa():
    assert b.autor_apa("Jeffrey M.| Wooldridge") == "Wooldridge, J. M."
    assert b.autor_apa("Julio Cotler") == "Cotler, J."
    assert b.autor_apa("Hernando de Soto") == "De Soto, H."
    assert b.autor_apa("Jean-Luc| Godard") == "Godard, J.-L."
    assert b.autor_apa("Banco Central de Reserva del Perú") == "Banco Central de Reserva del Perú"
    assert b.autor_apa("INEI") == "INEI"
    assert b.autor_corto("Hernando de Soto") == "De Soto"


def test_citas(libros):
    assert libros[1]["cita_apa"] == "Wooldridge, J. M. (2010). Introducción a la econometría. Cengage."
    assert libros[1]["cita_apa_md"] == "Wooldridge, J. M. (2010). *Introducción a la econometría*. Cengage."
    assert libros[1]["cita_corta"] == "Wooldridge, 2010"
    # Autor corporativo que es también la editorial: no se repite; sin año, «s. f.».
    assert libros[3]["cita_apa"] == "Banco Central de Reserva del Perú. (s. f.). Memoria anual."
    assert libros[3]["cita_corta"] == "Banco Central de Reserva del Perú, s. f."
    # Tres autores: APA 7 «et al.» en la cita corta; el DOI como URL al final.
    assert libros[4]["cita_apa"] == ("Clarida, R., Galí, J. y Gertler, M. (1999). The science of monetary policy. "
                                     "https://doi.org/10.3386/w7147")
    assert libros[4]["cita_corta"] == "Clarida et al., 1999"
    assert libros[5]["cita_corta"] == "De Soto y Cotler, 2001"
    assert libros[1]["idioma"] == "spa" and libros[2]["serie"] == "Perú Problema" and libros[2]["etiquetas"] == ["Sociología"]


def test_busqueda(libros):
    ids = lambda q, **k: [x["calibre_id"] for x in b.buscar_en(libros, q, **k)]  # noqa: E731
    assert ids("econometria") == [1]                     # sin tildes ni mayúsculas
    assert ids("WOOLDRIDGE intro") == [1]                # autor + título, prefijos
    assert sorted(ids("cotler")) == [2, 5]               # por el autor, sea el primero o no
    assert ids("peru problema") == [2]                   # por la serie
    assert ids("sociologia") == [2]                      # por la etiqueta
    assert ids("9786074813128") == [1] and ids("978-607-481-312-8") == [1]
    assert ids("https://doi.org/10.3386/w7147") == [4]
    assert ids("calibre:3") == [3] and ids("calibre:999") == []
    assert ids("") == [] and ids("zzzz") == []
    assert len(ids("e", limite=2)) == 2
    claves = set(b.buscar_en(libros, "econometria")[0])
    assert {"calibre_id", "titulo", "autores", "anio", "editorial", "isbn", "doi", "cita_apa", "cita_corta"} <= claves
    assert not any(k.startswith("_") for k in claves)


def test_solo_lectura_y_ausente(tmp_path, monkeypatch):
    base = tmp_path / "metadata.db"
    sqlite3.connect(base).executescript(ESQUEMA)
    con = b._abrir(base)
    with pytest.raises(sqlite3.OperationalError):
        con.execute("DELETE FROM books")
    con.close()
    # Sin base: apagado, sin error.
    monkeypatch.setattr(b, "ruta_base", lambda: tmp_path / "no-existe.db")
    assert b.estado()["disponible"] is False and b.buscar("x") == []
    assert not (tmp_path / "no-existe.db").exists()      # mode=ro no la crea
    monkeypatch.setattr(b, "ruta_base", lambda: base)
    assert b.estado()["libros"] == 5 and b.obtener(2)["titulo"].startswith("Clases")


def _core_biblioteca():
    d = Path(__file__).resolve()
    while d != d.parent and not (d / "core" / "py-common" / "biblioteca.py").exists():
        d = d.parent
    ruta = d / "core" / "py-common" / "biblioteca.py"
    if not ruta.exists():
        return None
    spec = importlib.util.spec_from_file_location("core_biblioteca", ruta)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


@pytest.mark.parametrize("nombre", [
    "Jeffrey M.| Wooldridge", "Julio Cotler", "Hernando de Soto", "Jean-Luc| Godard", "INEI",
    "Banco Central de Reserva del Perú", "Superintendencia de Banca, Seguros y AFP", "Wasserman| L.",
    "Transparencia Internacional", "PROMPERÚ (adscrito a MINCETUR)", "JUAN PÉREZ", "Juan Carlos de la Cruz",
    # Los que se partían hasta el 2026-11-23, y las personas que no deben tomarse por institución.
    "Jurado Nacional de Elecciones", "Municipalidad Provincial de Huamanga", "Library of Congress", "R Core Team",
    "Mesa de Concertación para la Lucha contra la Pobreza", "Red de Salud San Francisco", "Write the Docs",
    "ISO/TC 46/SC 11", "Citation Style Language", "Carlos Mesa", "Luis Company", "William of Ockham",
])
def test_espejo_de_core(nombre):
    """El espejo coincide con core/py-common/biblioteca.py (si el workspace está a mano)."""
    core = _core_biblioteca()
    if core is None:
        pytest.skip("sin workspace: core/py-common/biblioteca.py no está")
    assert b.autor_apa(nombre) == core.autor_apa(nombre)
    d = {"autores": [nombre, "Julio Cotler"], "titulo": "Un título", "pubdate": "2001-01-01", "editorial": "IEP"}
    assert b.cita_apa({**d, "anio": "2001"}, cursiva=True) == core.apa(d)


@pytest.mark.parametrize("tabla", ["_PARTICULAS", "_INSTITUCION", "_INSTITUCION_INICIAL", "_ENLACES", "_INSTITUCION_NOMBRE"])
def test_espejo_de_los_vocabularios(tabla):
    """Una palabra que entra en core y no aquí (o al revés) falla, esté o no entre los nombres de arriba."""
    core = _core_biblioteca()
    if core is None:
        pytest.skip("sin workspace: core/py-common/biblioteca.py no está")
    assert getattr(b, tabla) == getattr(core, tabla)


@pytest.mark.parametrize("nombre, firma", [
    ("Jurado Nacional de Elecciones", "Jurado Nacional de Elecciones"), ("Carlos Mesa", "Mesa, C."),
])
def test_autor_corporativo_entero(nombre, firma):
    """Sin workspace también: la institución va entera y la persona se parte."""
    assert b.autor_apa(nombre) == firma


# --- las normas publicadas que llegan como anexo a la Mesa de Partes (2026-11-18) ------------------------------------

ESQUEMA_NORMAS = """
CREATE TABLE books (id INTEGER PRIMARY KEY, title TEXT, pubdate TEXT, path TEXT);
CREATE TABLE data (id INTEGER PRIMARY KEY, book INTEGER, format TEXT, uncompressed_size INTEGER, name TEXT);
CREATE TABLE identifiers (id INTEGER PRIMARY KEY, book INTEGER, type TEXT, val TEXT);
"""


@pytest.fixture()
def con_normas(tmp_path, monkeypatch):
    """Una biblioteca con tres normas: la Ley 32568 (por identificador), un decreto con la grafía abreviada y una
    resolución que solo se reconoce por el título; cada una con su PDF."""
    base = tmp_path / "biblioteca" / "metadata.db"
    base.parent.mkdir()
    c = sqlite3.connect(base)
    c.executescript(ESQUEMA_NORMAS)
    pdfs = {}
    for bid, titulo, ident, contenido in (
            (10, "Ley que autoriza el nombramiento", "ley_32568", b"%PDF-1.7 ley 32568"),
            (11, "Decreto supremo de vivienda", "ds_012-2021-vivienda", b"%PDF-1.7 ds 012"),
            (12, "Resolución Ministerial N.° 179-2026-TR, que aprueba el proyecto", "", b"%PDF-1.7 rm 179"),
            (13, "Reglamento de la Ley N.° 32568", "", b"%PDF-1.7 reglamento")):
        carpeta = f"Autor/{titulo[:10]} ({bid})"
        (base.parent / carpeta).mkdir(parents=True)
        (base.parent / carpeta / "libro.pdf").write_bytes(contenido)
        pdfs[bid] = base.parent / carpeta / "libro.pdf"
        c.execute("INSERT INTO books VALUES (?, ?, '2026-01-01', ?)", (bid, titulo, carpeta))
        c.execute("INSERT INTO data (book, format, uncompressed_size, name) VALUES (?, 'PDF', ?, 'libro')", (bid, len(contenido)))
        if ident:
            c.execute("INSERT INTO identifiers (book, type, val) VALUES (?, 'norma', ?)", (bid, ident))
    c.commit()
    c.close()
    monkeypatch.setattr(b, "ruta_base", lambda: base)
    return pdfs


def test_clave_norma():
    assert b.clave_norma("Ley N.º 32568") == b.clave_norma("ley_32568") == "ley 32568"
    assert b.clave_norma("Decreto Supremo N° 012-2021-VIVIENDA") == b.clave_norma("ds_012_2021_vivienda") \
        == "decreto supremo 12 2021 vivienda"
    assert b.clave_norma("RESOLUCIÓN MINISTERIAL Nº 179-2026-TR") == "resolucion ministerial 179 2026 tr"


def test_norma_por_identificador_huella_y_titulo(con_normas):
    import hashlib

    # Por el identificador `norma:` (también con la grafía abreviada); el reglamento de la ley NO es la ley.
    hallado = b.norma("Ley N.° 32568")
    assert [h["calibre_id"] for h in hallado] == [10] and hallado[0]["por"] == "identificador" and not hallado[0]["identico"]
    assert b.norma("Decreto Supremo N.º 012-2021-VIVIENDA")[0]["calibre_id"] == 11
    # Por el título que empieza con la norma.
    assert b.norma("Resolución Ministerial 179-2026-TR")[0]["por"] == "título"
    # El mismo archivo: idéntico, aunque el nombre de la norma no se haya leído; y su ruta es la del PDF de la biblioteca.
    contenido = con_normas[10].read_bytes()
    sha = hashlib.sha256(contenido).hexdigest()
    por_huella = b.norma("", sha, len(contenido))
    assert por_huella[0]["calibre_id"] == 10 and por_huella[0]["identico"] and por_huella[0]["ruta"] == str(con_normas[10])
    # Con la clave y la huella, la misma norma sale idéntica.
    assert b.norma("ley 32568", sha, len(contenido))[0]["identico"] is True
    # Otra norma, nada.
    assert b.norma("Ley 32569") == []
    assert b.pdf_de(12)["ruta"] == str(con_normas[12]) and b.pdf_de(99) is None


def test_norma_sin_biblioteca(tmp_path, monkeypatch):
    monkeypatch.setattr(b, "ruta_base", lambda: tmp_path / "no-existe.db")
    assert b.norma("Ley 32568") == [] and b.pdf_de(1) is None
    assert not (tmp_path / "no-existe.db").exists()


def test_biblioteca_v1_ofrece_normas():
    assert {"norma", "pdf"} <= set(dir(b.BIBLIOTECA_V1))
