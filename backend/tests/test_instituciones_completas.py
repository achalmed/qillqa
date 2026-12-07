"""El directorio completo de las entidades (2026-10-28): horario, correo de mesa de partes, procedencia y pendientes.
Pruebas puras (sin base de datos): la entrada, su validación y cómo se aplica a la institución."""

from types import SimpleNamespace

import pytest
from pydantic import ValidationError


def _api():
    # Se importa dentro de cada prueba: el conftest fija DATABASE_URL antes (la API crea su motor al importarse).
    from app.api.directorio import InstitucionEntrada, _aplicar_completos

    return InstitucionEntrada, _aplicar_completos


def institucion(**kw):
    base = {"horario": "L-V 8:00 a 16:30", "email_mesa_partes": "mesa@entidad.gob.pe", "procedencia": [{"campo": "telefono", "url": "", "fecha": "", "confirmar": False}],
            "pendientes": {"falta": ["horario"]}}
    return SimpleNamespace(**{**base, **kw})


def test_sin_los_campos_nuevos_no_se_toca_nada():
    InstitucionEntrada, _aplicar_completos = _api()
    i = institucion()
    _aplicar_completos(i, InstitucionEntrada(nombre="X"))
    assert i.horario == "L-V 8:00 a 16:30" and i.email_mesa_partes == "mesa@entidad.gob.pe"
    assert i.procedencia[0]["campo"] == "telefono" and i.pendientes == {"falta": ["horario"]}


def test_se_aplican_limpios():
    InstitucionEntrada, _aplicar_completos = _api()
    i = institucion()
    _aplicar_completos(i, InstitucionEntrada(
        nombre="X", horario="  Lunes a viernes   8:00 a 16:30  ", email_mesa_partes=" Mesa.Partes@Entidad.Gob.PE ",
        procedencia=[{"campo": "direccion", "url": " https://www.gob.pe/x ", "fecha": "2026-10-28", "confirmar": True},
                     {"campo": "horario", "url": "https://www.gob.pe/y", "fecha": "2026-10-27"}],
        pendientes={"falta": ["email_mesa_partes", "email_mesa_partes", " "], "confirmar": ["horario"], "nota": "Llamar al 066"}))
    assert i.horario == "Lunes a viernes 8:00 a 16:30"
    assert i.email_mesa_partes == "mesa.partes@entidad.gob.pe"
    assert i.procedencia == [{"campo": "direccion", "url": "https://www.gob.pe/x", "fecha": "2026-10-28", "confirmar": True},
                             {"campo": "horario", "url": "https://www.gob.pe/y", "fecha": "2026-10-27", "confirmar": False}]
    assert i.pendientes == {"falta": ["email_mesa_partes"], "confirmar": ["horario"], "nota": "Llamar al 066"}


def test_vacios_limpian():
    InstitucionEntrada, _aplicar_completos = _api()
    i = institucion()
    _aplicar_completos(i, InstitucionEntrada(nombre="X", horario="", email_mesa_partes="", procedencia=[], pendientes={}))
    assert (i.horario, i.email_mesa_partes, i.procedencia, i.pendientes) == ("", "", [], {})


def test_la_forma_se_valida():
    InstitucionEntrada, _aplicar_completos = _api()
    with pytest.raises(ValidationError):
        InstitucionEntrada(nombre="X", procedencia=[{"url": "https://x"}])  # falta `campo`
    with pytest.raises(ValidationError):
        InstitucionEntrada(nombre="X", pendientes={"falta": "horario"})  # una lista, no un texto
    with pytest.raises(ValidationError):
        InstitucionEntrada(nombre="X", horario="x" * 201)
