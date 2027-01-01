"""La carga de contactos desde una lista pegada (servicios/lista_contactos.py): lectura tolerante del YAML y
comparación con la ficha que ya existe. Puras, sin base."""
import pytest

from app.servicios import lista_contactos as lc

YAML = """Aquí está la lista:

```yaml
contactos:
  - tratamiento: Ing.
    nombres: Pedro
    apellidos: Condori Ayala
    cargo: Director
    institución: Instituto Nacional de Innovación Agraria
    siglas: inia
    dependencia: Estación Experimental Agraria Canaán
    departamento: Ayacucho
    celular: 966555444
    correo: PCondori@Entidad.gob.pe
    etiquetas: [Agro, Semana de representación]
    fuente: https://www.gob.pe/inia
    por_confirmar: [celular]
  - nombre: Rosa Huamán
    celular: "999000111"
  - {}
```
Avíseme si falta algo."""


def test_leer_quita_la_cerca_y_reconoce_sinonimos():
    filas = lc.leer(YAML)
    assert len(filas) == 2
    a = filas[0]
    assert a["nombre"] == "Pedro Condori Ayala"
    assert a["institucion"] == "Instituto Nacional de Innovación Agraria"
    assert a["institucion_siglas"] == "INIA"
    assert a["area"] == "Estación Experimental Agraria Canaán"
    assert a["celular"] == "966555444"          # un número sin comillas llega como texto
    assert a["email"] == "pcondori@entidad.gob.pe"
    assert a["etiquetas"] == ["Agro", "Semana de representación"]
    assert a["por_confirmar"] == ["celular"]
    assert filas[1]["nombres"] == "" and filas[1]["nombre"] == "Rosa Huamán"


def test_leer_admite_la_lista_suelta_y_una_ficha_sola():
    assert len(lc.leer("- nombre: Ana Pérez\n- nombre: Luis Rojas\n")) == 2
    assert lc.leer("nombres: Ana\napellidos: Pérez\n")[0]["nombre"] == "Ana Pérez"


@pytest.mark.parametrize("texto, parte", [
    ("", "nada pegado"),
    ("contactos: [", "YAML válido"),
    ("hola, esta es mi lista", "No se reconoce una lista"),
    ("contactos:\n  - cargo: Director\n", "ningún contacto"),
])
def test_leer_dice_por_que_no(texto, parte):
    with pytest.raises(ValueError, match=parte):
        lc.leer(texto)


def test_diferencias_no_cuenta_lo_vacio_ni_lo_igual():
    persona = {"cargo": "Director", "celular": "966 555 444", "email": "", "area": "Canaán"}
    nueva = {"cargo": "director", "celular": "966555444", "email": "a@b.pe", "area": "Estación Canaán", "distrito": ""}
    difs = {d["campo"]: d["tipo"] for d in lc.diferencias(persona, nueva)}
    assert difs == {"email": "nuevo", "area": "cambia"}


def test_cambios_completar_solo_rellena_y_reemplazar_tambien_cambia():
    persona = {"cargo": "Director", "email": "", "area": "Canaán", "etiquetas": ["Agro"], "notas": "Visto en agosto."}
    nueva = {"cargo": "Director", "email": "a@b.pe", "area": "Estación Canaán", "etiquetas": ["agro", "INIA"], "notas": "Fuente: x."}
    completar = lc.cambios(persona, nueva, "completar")
    assert completar == {"email": "a@b.pe", "etiquetas": ["Agro", "INIA"], "notas": "Visto en agosto.\nFuente: x."}
    assert lc.cambios(persona, nueva, "reemplazar")["area"] == "Estación Canaán"
    # Sin novedades no hay nada que escribir.
    assert lc.cambios(persona, {"cargo": "Director", "etiquetas": ["Agro"], "notas": "visto en agosto."}, "reemplazar") == {}


def test_la_nota_lleva_lo_pendiente_y_la_fuente_con_fecha():
    from datetime import date
    nota = lc.nota_de({"notas": "Atiende por la tarde.", "por_confirmar": ["celular", "cargo"], "fuente": "https://www.gob.pe/inia"}, date(2026, 12, 14))
    assert nota == "Atiende por la tarde.\nPor confirmar: celular, cargo.\nFuente: https://www.gob.pe/inia (consultado el 14/12/2026)."


def test_el_prompt_lleva_la_lista_dentro():
    assert lc.MARCA_LISTA in lc.prompt()
    p = lc.prompt("Pedro Condori, INIA Canaán")
    assert lc.MARCA_LISTA not in p and p.rstrip().endswith("Pedro Condori, INIA Canaán")


def test_lo_ya_leido_se_vuelve_a_leer_igual_y_admite_lo_corregido():
    """La revisión devuelve las filas con lo corregido a mano (2026-12-31): releerlas no cambia lo que no se tocó."""
    from app.api.directorio import ListaTexto

    filas = lc.leer(YAML)
    assert [lc.leer_ficha(f) for f in filas] == filas
    corregida = ListaTexto(contactos=[{**filas[0], "cargo": "Directora"}]).contactos
    assert corregida is not None and lc.leer_ficha(corregida[0]) == {**filas[0], "cargo": "Directora"}
