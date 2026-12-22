"""Lugar por ubigeo (2026-10-27, servicios/ubigeo.py): el catálogo, resolver los selectores, reconocer un lugar escrito
con la regla de la entidad y derivar el texto `lugar`. Pruebas puras, sin base de datos."""

from types import SimpleNamespace

import pytest

from app.servicios import ubigeo as u


def entrada(**kw):
    """Lo que llega al endpoint: lo que no viene es None."""
    base = {c: None for c in ("lugar", "departamento", "provincia", "distrito", "centro_poblado", "direccion")}
    return SimpleNamespace(**{**base, **kw})


def persona(**kw):
    base = {"lugar": "", "departamento": "", "provincia": "", "distrito": "", "centro_poblado": "", "direccion": "", "ubigeo": ""}
    return SimpleNamespace(**{**base, **kw})


def institucion(**kw):
    base = {"region": "", "departamento": "", "provincia": "", "distrito": "", "centro_poblado": "", "direccion": "", "ubigeo": ""}
    return SimpleNamespace(**{**base, **kw})


# --- el catálogo -------------------------------------------------------------------------------

def test_catalogo_completo_y_con_tildes():
    cat = u.catalogo()
    assert len(cat.distritos) == 1892 and len(cat.departamentos) == 25 and len(cat.provincias) == 196
    assert cat.por_codigo["050116"].distrito == "Andrés Avelino Cáceres Dorregaray"
    assert cat.por_codigo["050115"].distrito == "Jesús Nazareno"
    assert cat.departamentos["02"] == "Áncash" and cat.provincias["0508"] == "Páucar del Sara Sara"
    # La capital distinta del distrito sirve de alias («San Francisco» es la capital de Ayna).
    assert cat.por_codigo["050503"].capital == "San Francisco"


def test_arbol_para_los_selectores():
    arbol = u.catalogo().arbol()
    ayacucho = next(d for d in arbol if d["codigo"] == "05")
    assert ayacucho["nombre"] == "Ayacucho" and len(ayacucho["provincias"]) == 11
    huamanga = next(p for p in ayacucho["provincias"] if p["codigo"] == "0501")
    assert huamanga["distritos"][0] == {"codigo": "050101", "nombre": "Ayacucho"}
    assert '"defecto": "050101"' in u.arbol_json()


# --- resolver (los selectores) -------------------------------------------------------------------

def test_resolver_devuelve_nombres_canonicos_y_codigo():
    r = u.resolver("ayacucho", "HUAMANGA", "andres avelino caceres")
    assert (r.departamento, r.provincia, r.distrito, r.ubigeo) == ("Ayacucho", "Huamanga", "Andrés Avelino Cáceres Dorregaray", "050116")


def test_resolver_por_niveles():
    assert u.resolver("Ayacucho").ubigeo == "050000"
    assert u.resolver("Ayacucho", "La Mar").ubigeo == "050500"
    assert u.resolver("Ayacucho", "La Mar", "Ayna").ubigeo == "050503"
    # Sin departamento no hay lugar; un nombre que no está se conserva y el código se queda en lo conocido.
    assert u.resolver("", "Huamanga", "Quinua") == u.Lugar()
    r = u.resolver("Ayacucho", "Huamanga", "Un barrio")
    assert (r.distrito, r.ubigeo) == ("Un barrio", "050100")
    assert u.resolver("Narnia", "x", "y").ubigeo == ""


# --- parsear (un lugar escrito) ------------------------------------------------------------------

@pytest.mark.parametrize("texto, esperado", [
    # Los tres textos que agrupaban por separado el mismo distrito el 2026-10-27.
    ("Andrés Avelino Cáceres, Huamanga", "Ayacucho, Huamanga, Andrés Avelino Cáceres Dorregaray"),
    ("Andrés Avelino Cáceres Dorregaray, Huamanga", "Ayacucho, Huamanga, Andrés Avelino Cáceres Dorregaray"),
    ("Ayacucho, Huamanga, Andrés Avelino Cáceres", "Ayacucho, Huamanga, Andrés Avelino Cáceres Dorregaray"),
    # La regla de la entidad: una provincia o un departamento solos resuelven a su capital.
    ("Ayacucho", "Ayacucho, Huamanga, Ayacucho"),
    ("Huamanga", "Ayacucho, Huamanga, Ayacucho"),
    ("Huanta", "Ayacucho, Huanta, Huanta"),
    # Una provincia o un departamento solos se quedan en su nivel (no se inventa la capital)…
    ("La Mar", "Ayacucho, La Mar"),
    ("Lima", "Lima"),
    ("Lima Metropolitana", "Lima, Lima"),
    ("San Martín", "San Martín"),
    ("La Libertad", "La Libertad"),
    ("Ucayali", "Ucayali"),
    ("Ucayali, Loreto", "Loreto, Ucayali"),
    ("San Borja", "Lima, Lima, San Borja"),
    ("Pichari", "Cusco, La Convención, Pichari"),
    # La capital de un distrito lo nombra y queda como centro poblado.
    ("San Francisco", "Ayacucho, La Mar, Ayna, San Francisco"),
    ("Chiquintirca", "Ayacucho, La Mar, Anco, Chiquintirca"),
    # El INEI la escribe «Pampa - Cangallo»; la gente, «Pampa Cangallo» (capital de Los Morochucos; 2026-10-27).
    ("Pampa Cangallo", "Ayacucho, Cangallo, Los Morochucos, Pampa Cangallo"),
    # Ya en el formato único: no cambia.
    ("Ayacucho, La Mar, Ayna, San Francisco", "Ayacucho, La Mar, Ayna, San Francisco"),
    # El orden viejo (distrito primero) y las mayúsculas no importan.
    ("quinua, huamanga, ayacucho", "Ayacucho, Huamanga, Quinua"),
    # Lo que no es un nombre del catálogo: centro poblado si parece un nombre, dirección si parece una vía.
    ("Ayacucho, Huamanga, Quinua, Jr. Lima 123", "Ayacucho, Huamanga, Quinua, Jr. Lima 123"),
    ("Vinchos, Paccha", "Ayacucho, Huamanga, Vinchos, Paccha"),
    ("Vinchos, Paccha, Mz. B Lt. 4", "Ayacucho, Huamanga, Vinchos, Paccha, Mz. B Lt. 4"),
    ("Jesús Nazareno; Av. Universitaria 400", "Ayacucho, Huamanga, Jesús Nazareno, Av. Universitaria 400"),
])
def test_parsear(texto, esperado):
    r = u.parsear(texto)
    assert r is not None and r.texto == esperado


def test_parsear_departamento_solo_y_defecto():
    assert u.parsear("Cajamarca").ubigeo == "060000" and u.parsear("Ayacucho").ubigeo == "050101" and u.parsear("Huamanga").ubigeo == "050101"


def test_parsear_nombre_repetido_gana_el_departamento_por_defecto():
    r = u.parsear("San Juan Bautista")
    assert (r.ubigeo, r.departamento) == ("050110", "Ayacucho")
    # Con su departamento o provincia dicho, gana ese.
    assert u.parsear("San Juan Bautista, Loreto").ubigeo.startswith("16")
    assert u.parsear("Maynas, San Juan Bautista").departamento == "Loreto"


def test_parsear_nombre_de_varios_distritos_sin_mas_no_se_adivina():
    # «Miraflores» está en Lima, Arequipa, Huánuco y Yauyos: solo no dice cuál (el primero del catálogo era Arequipa).
    assert u.parsear("Miraflores") is None
    assert u.parsear("Av. Ficticia 123, Miraflores") is None
    # Si uno de los que empatan es capital de su provincia, ese: «Sancos» es la de Huanca Sancos, no el de Lucanas.
    assert u.parsear("Sancos").ubigeo == "050301"
    assert u.parsear("Lucanas, Sancos").ubigeo == "050619"
    # Con su provincia o su departamento, sí.
    assert u.parsear("Miraflores, Lima").ubigeo == "150122"
    assert u.parsear("Lima, Lima, Miraflores").ubigeo == "150122"
    assert u.parsear("Arequipa, Miraflores").ubigeo == "040110"
    # Y como texto se conserva tal cual.
    class P: lugar = departamento = provincia = distrito = ubigeo = centro_poblado = direccion = ""
    class D: lugar = "Miraflores"
    p = P(); u.aplicar(p, D())
    assert (p.lugar, p.distrito, p.ubigeo) == ("Miraflores", "", "")


def test_parsear_lo_que_no_se_reconoce():
    assert u.parsear("") is None and u.parsear(None) is None
    assert u.parsear("Barrio Santa Ana, Av. Los Incas 500") is None
    # Un nombre de otro departamento que no casa con el distrito se descarta, no pasa a dirección.
    r = u.parsear("Cusco, Huamanga, Quinua")
    assert r.texto == "Ayacucho, Huamanga, Quinua" and r.descartado == ["Cusco"]


def test_parece_direccion():
    assert u.parece_direccion("Jr. Lima 123") and u.parece_direccion("Mz. B Lt. 4") and u.parece_direccion("Av. Universitaria")
    assert not u.parece_direccion("Paccha") and not u.parece_direccion("San Francisco")


# --- aplicar (lo que hace el endpoint) -------------------------------------------------------------

def test_aplicar_con_los_campos_nuevos_deriva_lugar():
    p = persona()
    u.aplicar(p, entrada(departamento="Ayacucho", provincia="La Mar", distrito="Ayna", centro_poblado="San Francisco", direccion="Av. Principal s/n"))
    assert p.ubigeo == "050503" and p.lugar == "Ayacucho, La Mar, Ayna, San Francisco, Av. Principal s/n"
    # Vaciar el departamento vacía el lugar.
    u.aplicar(p, entrada(departamento="", provincia="", distrito="", centro_poblado="", direccion=""))
    assert (p.ubigeo, p.lugar, p.distrito) == ("", "", "")


def test_aplicar_con_solo_lugar_lo_parsea_como_un_cliente_viejo():
    p = persona()
    u.aplicar(p, entrada(lugar="Andrés Avelino Cáceres, Huamanga"))
    assert p.ubigeo == "050116" and p.lugar == "Ayacucho, Huamanga, Andrés Avelino Cáceres Dorregaray"
    # El mismo texto derivado de vuelta (el formulario reenvía la ficha): no toca nada.
    p.direccion = "Jr. Lima 123"
    u.aplicar(p, entrada(lugar=p.lugar))
    assert p.direccion == "Jr. Lima 123" and p.ubigeo == "050116"


def test_aplicar_texto_desconocido_se_conserva():
    p = persona()
    u.aplicar(p, entrada(lugar="Comunidad de Occollo"))
    assert p.lugar == "Comunidad de Occollo" and p.ubigeo == "" and p.departamento == ""


def test_aplicar_sin_lugar_no_toca_nada():
    p = persona(lugar="Ayacucho, Huamanga, Quinua", departamento="Ayacucho", provincia="Huamanga", distrito="Quinua", ubigeo="050108")
    u.aplicar(p, entrada())
    assert p.lugar == "Ayacucho, Huamanga, Quinua" and p.ubigeo == "050108"


def test_aplicar_institucion_llena_region_y_no_tiene_lugar():
    i = institucion(region="")
    u.aplicar(i, entrada(departamento="Ayacucho", provincia="Huanta", distrito="Huanta"))
    assert (i.ubigeo, i.region) == ("050401", "Ayacucho") and not hasattr(i, "lugar")
    assert u.lugar_de(i.departamento, i.provincia, i.distrito, i.centro_poblado) == "Ayacucho, Huanta, Huanta"


# --- el departamento de la entidad (2026-11-14, el lugar con que abre Contactos) ---------------------

def test_departamento_del_despacho_del_entorno_o_del_ubigeo(monkeypatch):
    monkeypatch.setattr(u.config, "departamento_despacho", "ayacucho")
    assert u.departamento_del_despacho() == "Ayacucho"          # como lo escribe el catálogo
    monkeypatch.setattr(u.config, "departamento_despacho", "Huancavelica ")
    assert u.departamento_del_despacho() == "Huancavelica"
    monkeypatch.setattr(u.config, "departamento_despacho", "Región Inventada")
    assert u.departamento_del_despacho() == "Región Inventada"  # fuera del catálogo, tal como está escrito
    monkeypatch.setattr(u.config, "departamento_despacho", "")
    monkeypatch.setattr(u.config, "ubigeo_defecto", "150101")
    assert u.departamento_del_despacho() == "Lima"               # sin la variable, el de UBIGEO_DEFECTO
    monkeypatch.setattr(u.config, "ubigeo_defecto", "")
    assert u.departamento_del_despacho() == ""
