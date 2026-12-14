"""backend/tests/test_mesas_partes.py — la mesa de partes del destinatario (servicios/mesas_partes.py):
destinatarios del texto del documento, reconocimiento de su institución (persona, institución nombrada,
cargo de autoridad) y la mesa propia o la de la entidad superior. Datos INVENTADOS.
Uso: cd backend && .venv/bin/python -m pytest -q tests/test_mesas_partes.py
"""
import os

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from app.servicios import mesas_partes as mp  # noqa: E402


def _dir() -> mp.Directorio:
    d = mp.Directorio()
    for i, nombre, siglas, padre, mesa in (
        (1, "Gobierno Regional de Ejemplo", "GORE", None, "https://mesa.gore.example/"),
        (2, "Gerencia Regional de Infraestructura", "", 1, ""),
        (3, "Municipalidad Distrital de Villa Ejemplo", "", None, ""),
        (4, "Ministerio de Pruebas y Ensayos", "MPE", None, ""),
        (5, "Autoridad Nacional de Ensayos", "ANE", None, ""),
        (6, "Dirección Regional de Educación de Ejemplo", "DRE", 1, "https://mesa.dre.example/"),
        (7, "Autoridad Nacional del Ensayo", "ANE2", None, "https://mesa.ane.example/"),
        (8, "Administración Local de Agua Río Ejemplo", "", 7, ""),
    ):
        d.instituciones[i] = {"id": i, "nombre": nombre, "siglas": siglas, "parent_id": padre, "url_mesa_partes": mesa,
                              "url_oficial": "", "email": "", "telefono": ""}
    d.personas.append({"id": 9, "nombre": "Juana Pérez Quispe", "cargo": "Gerente", "institucion_id": 2,
                       "email": "", "celular": "", "telefono": ""})
    d.mesas_por_enlace[4] = "https://facilita.example/t/1"
    return d


def test_destinos_de_uno_y_varios():
    assert mp.destinos_de({"destinatario_nombre": "Juana Pérez Quispe", "destinatario_cargo": "Gerente"}) == [
        {"nombre": "Juana Pérez Quispe", "cargo": "Gerente", "institucion": ""}]
    varios = mp.destinos_de({"destinatario_nombre": "Ana Ruiz — Alcaldesa\nLuis Paz — Director"})
    assert [x["cargo"] for x in varios] == ["Alcaldesa", "Director"]
    assert mp.destinos_de({}) == []


def test_persona_del_directorio_y_mesa_de_la_entidad_superior():
    r = mp.resolver({"destinatario_nombre": "Juana Pérez Quispe", "destinatario_cargo": "Gerente"}, _dir())[0]
    assert r["institucion"]["id"] == 2 and r["como"] == "persona del directorio"
    assert r["mesa_partes"] == "https://mesa.gore.example/" and r["mesa_de"] == "Gobierno Regional de Ejemplo"


def test_institucion_nombrada_y_mesa_por_enlace():
    r = mp.resolver({"destinatario_nombre": "Pedro Gil", "destinatario_cargo": "Jefe de la Autoridad Nacional de Ensayos (ANE)"}, _dir())[0]
    assert r["institucion"]["id"] == 5 and r["mesa_partes"] == ""
    r = mp.resolver({"destinatario_nombre": "Rosa Luna", "destinatario_institucion": "Ministerio de Pruebas y Ensayos"}, _dir())[0]
    assert r["mesa_partes"] == "https://facilita.example/t/1" and r["mesa_de"] == ""


def test_cargo_de_autoridad():
    r = mp.resolver({"destinatario_nombre": "Carlos Soto", "destinatario_cargo": "Alcalde Distrital de Villa Ejemplo"}, _dir())[0]
    assert r["institucion"]["id"] == 3 and r["como"] == "cargo de autoridad"


def test_sin_reconocer():
    r = mp.resolver({"destinatario_nombre": "Presidentes de las APAFA de la región"}, _dir())[0]
    assert r["institucion"] is None and r["mesa_partes"] == ""


def test_director_regional():
    r = mp.resolver({"destinatario_nombre": "Director Regional de Educación de Ejemplo"}, _dir())[0]
    assert r["institucion"]["id"] == 6 and r["mesa_partes"] == "https://mesa.dre.example/" and r["mesa_de"] == ""


def test_dirigido_solo_al_cargo_tambien_tiene_destinatario():
    """Un oficio sin nombre ni institución, con el cargo que nombra a la entidad (2026-12-11)."""
    campos = {"destinatario_cargo": "Director de la Dirección Regional de Educación de Ejemplo"}
    assert mp.destinos_de(campos) == [{"nombre": "", "cargo": campos["destinatario_cargo"], "institucion": ""}]
    r = mp.resolver(campos, _dir())[0]
    assert r["institucion"]["id"] == 6 and r["mesa_partes"] == "https://mesa.dre.example/"


def test_administrador_local_de_agua_usa_la_mesa_de_su_autoridad():
    r = mp.resolver({"destinatario_nombre": "Pedro Gil", "destinatario_cargo": "Administrador Local de Agua Río Ejemplo ",
                     "destinatario_institucion": "ADMINISTRACIÓN LOCAL DE AGUA (ALA)"}, _dir())[0]
    assert r["institucion"]["id"] == 8 and r["mesa_partes"] == "https://mesa.ane.example/"
    assert r["mesa_de"] == "Autoridad Nacional del Ensayo"


def _dir_homonimos() -> mp.Directorio:
    """Tres «Dirección Ejecutiva» de entidades distintas (como PRONABEC, el CEC y una Red de Salud) y la
    Dirección Regional de Salud con sus siglas: el caso del oficio 0208 (2026-11-10). Datos INVENTADOS."""
    d = mp.Directorio()
    for i, nombre, siglas, padre, mesa in (
        (10, "Ministerio de Becas", "MIBEC", None, "https://mesa.mibec.example/"),
        (11, "Programa Nacional de Becas", "PRONABEX", 10, "https://mesa.pronabex.example/"),
        (12, "Consejo Directivo", "", 11, ""),
        (13, "Dirección Ejecutiva", "", 12, ""),
        (20, "Gobierno Regional de Ejemplo", "GORE", None, "https://mesa.gore.example/"),
        (21, "Dirección Regional de Salud de Ejemplo", "DIRESAX", 20, "https://mesa.diresa.example/"),
        (22, "Red de Salud Norte", "REDNOR", 21, "https://mesa.rednorte.example/"),
        (23, "Dirección Ejecutiva", "", 22, ""),
        (30, "Centro de Estudios Ejemplares", "CEE", None, "https://mesa.cee.example/"),
        (31, "Dirección Ejecutiva", "", 30, ""),
        (40, "Congreso de Ejemplo", "CONGREX", None, "https://mesa.congreso.example/"),
        (41, "Mesa Directiva", "", 40, ""),
        (42, "Presidencia del Congreso", "", 41, ""),
        (43, "Oficialía Mayor", "", 42, ""),
        (44, "Dirección General de Archivo", "", 43, ""),
        (45, "Fondo Editorial Ejemplar", "", 44, ""),
        (50, "Ministerio de Sanidad", "MINSAX", None, "https://mesa.minsax.example/"),
        (51, "MINSAX REGIÓN", "MINSAX", None, ""),
    ):
        d.instituciones[i] = {"id": i, "nombre": nombre, "siglas": siglas, "parent_id": padre, "url_mesa_partes": mesa,
                              "url_oficial": "", "email": "", "telefono": ""}
    return d


def test_unidad_homonima_de_otra_entidad_no_da_su_mesa():
    """«Dirección Ejecutiva de Salud Ambiental de la DIRESAX»: ni la Dirección Ejecutiva del programa de becas (la
    primera homónima) ni la de la Red de Salud (que cuelga de la DIRESAX, pero no es la nombrada): la DIRESAX."""
    r = mp.resolver({"destinatario_nombre": "Blgo. Pedro Gil Rojas", "destinatario_cargo": "Director",
                     "destinatario_institucion": " Dirección Ejecutiva de Salud Ambiental de la Dirección Regional de Salud (DIRESAX) Ejemplo"},
                    _dir_homonimos())[0]
    assert r["institucion"]["id"] == 21 and r["mesa_partes"] == "https://mesa.diresa.example/"
    assert r["ruta"] == "Dirección Regional de Salud de Ejemplo · GORE" and r["candidatas"] == []


def test_homonimo_con_su_entidad_nombrada_si_vale():
    r = mp.resolver({"destinatario_nombre": "Ana Ruiz", "destinatario_institucion": "Dirección Ejecutiva de la Red de Salud Norte"},
                    _dir_homonimos())[0]
    assert r["institucion"]["id"] == 23 and r["mesa_partes"] == "https://mesa.rednorte.example/" and r["mesa_de"] == "Red de Salud Norte"


def test_homonimo_suelto_no_se_adivina_y_se_ofrecen_las_candidatas():
    r = mp.resolver({"destinatario_nombre": "Luis Paz", "destinatario_cargo": "Director de la Dirección Ejecutiva"}, _dir_homonimos())[0]
    assert r["institucion"] is None and r["mesa_partes"] == ""
    assert {c["id"] for c in r["candidatas"]} == {13, 23, 31}
    pronabex = next(c for c in r["candidatas"] if c["id"] == 13)
    assert pronabex["ruta"] == "Dirección Ejecutiva · Consejo Directivo · PRONABEX · MIBEC"
    assert pronabex["mesa_partes"] == "https://mesa.pronabex.example/" and pronabex["mesa_de"] == "Programa Nacional de Becas"


def test_entidades_sin_parentesco_no_se_adivinan():
    r = mp.resolver({"destinatario_nombre": "Rosa Luna", "destinatario_institucion": "Gobierno Regional de Ejemplo y Centro de Estudios Ejemplares"},
                    _dir_homonimos())[0]
    assert r["institucion"] is None and {c["id"] for c in r["candidatas"]} == {20, 30}


def test_dependencia_sin_su_entidad_cede_ante_una_entidad_nombrada():
    """Un nombre de unidad suelto que aparece de paso («Red de Salud Norte», sin la DIRESAX) no le quita el
    destinatario a la entidad que sí se nombra entera (en producción: «SEDA Ayacucho» de una municipalidad
    dentro de «Servicio de Agua Potable y Alcantarillado de Ayacucho S.A. SEDA AYACUCHO»)."""
    r = mp.resolver({"destinatario_nombre": "Rosa Luna", "destinatario_institucion": "Centro de Estudios Ejemplares, Red de Salud Norte"},
                    _dir_homonimos())[0]
    assert r["institucion"]["id"] == 30


def test_la_mesa_se_busca_en_toda_la_cadena_de_superiores():
    r = mp.resolver({"destinatario_nombre": "Jefe", "destinatario_institucion": "Fondo Editorial Ejemplar del Congreso de Ejemplo"},
                    _dir_homonimos())[0]
    assert r["institucion"]["id"] == 45 and r["mesa_partes"] == "https://mesa.congreso.example/" and r["mesa_de"] == "Congreso de Ejemplo"


def test_siglas_repetidas_las_decide_el_cargo():
    r = mp.resolver({"destinatario_nombre": "Carlos Soto Ramos", "destinatario_institucion": "Ministro de Sanidad (MINSAX)"},
                    _dir_homonimos())[0]
    assert r["institucion"]["id"] == 50 and r["como"] == "cargo de autoridad" and r["mesa_partes"] == "https://mesa.minsax.example/"
    r = mp.resolver({"destinatario_nombre": "Carlos Soto Ramos", "destinatario_institucion": "MINSAX"}, _dir_homonimos())[0]
    assert r["institucion"] is None and {c["id"] for c in r["candidatas"]} == {50, 51}


def test_siglas_de_una_misma_familia_dan_la_entidad():
    d = _dir_homonimos()
    d.instituciones[46] = {"id": 46, "nombre": "Congreso de Ejemplo, sede regional", "siglas": "CONGREX", "parent_id": 40,
                           "url_mesa_partes": "", "url_oficial": "", "email": "", "telefono": ""}
    r = mp.resolver({"destinatario_nombre": "Jefe", "destinatario_cargo": "Presidente del CONGREX"}, d)[0]
    assert r["institucion"]["id"] == 40


def test_homonimo_bajo_un_despacho_generico_vale_con_su_ministerio():
    """«Secretaría General · Despacho Ministerial · Ministerio»: el despacho se repite en cada ministerio; basta el ministerio."""
    d = _dir_homonimos()
    for i, nombre, siglas, padre in ((60, "Ministerio de Hacienda Ejemplar", "MHEX", None), (61, "Despacho Ministerial", "", 60),
                                     (62, "Secretaría General", "", 61), (63, "Despacho Ministerial", "", 10), (64, "Secretaría General", "", 63)):
        d.instituciones[i] = {"id": i, "nombre": nombre, "siglas": siglas, "parent_id": padre, "url_mesa_partes": "", "url_oficial": "", "email": "", "telefono": ""}
    r = mp.resolver({"destinatario_nombre": "Rosa Paz", "destinatario_institucion": "Secretaría General del Ministerio de Hacienda Ejemplar"}, d)[0]
    assert r["institucion"]["id"] == 62


def test_los_destinos_dados_incluyen_las_copias():
    """Gestión documental pasa el destinatario y las copias ya leídos (2026-11-12): se resuelven tal cual, con su rol."""
    from app.servicios.mesas_partes import de_lista

    lista = de_lista([{"nombre": "Wilfredo Oscorima Núñez", "cargo": "Gobernador Regional", "institucion": "Gobierno Regional de Ayacucho"},
                      {"nombre": "Director de la DREA", "cargo": "", "institucion": "", "rol": "copia", "clave": "Director de la DREA"},
                      {"nombre": "", "cargo": "", "institucion": ""}, "no es un destino"])
    assert [(x["rol"], x["clave"]) for x in lista] == [("destinatario", "Wilfredo Oscorima Núñez"), ("copia", "Director de la DREA")]
