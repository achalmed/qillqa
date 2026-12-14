"""El historial de cambios de una ficha del Directorio (2026-12-13): qué cuenta como cambio."""

import os

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from app.servicios import directorio as svc  # noqa: E402
from app.servicios.directorio import CAMPOS_HISTORIAL, diferencias  # noqa: E402


def test_solo_lo_que_cambio():
    antes = {"nombre": "Ana Pérez", "celular": "999 000 111", "email": "", "etiquetas": ["a", "b"], "foto": "x"}
    despues = {"nombre": "Ana Pérez", "celular": "999 000 222", "email": None, "etiquetas": ["b", "a"], "foto": "y"}
    assert diferencias(antes, despues) == {"celular": ["999 000 111", "999 000 222"]}


def test_vacio_y_ausente_son_lo_mismo_y_el_cargo_cuenta():
    assert diferencias({"cargo": ""}, {"cargo": None}) == {}
    assert diferencias({"cargo": "Director"}, {"cargo": "Jefe"}) == {"cargo": ["Director", "Jefe"]}
    assert diferencias({"activo": True}, {"activo": False}) == {"activo": [True, False]}
    assert "institucion_id" in CAMPOS_HISTORIAL


def test_el_relevo_hereda_el_puesto_y_no_lo_personal():
    anterior = {"nombre": "Juan Pérez", "cargo": "Gerente General", "tratamiento": "Señor:", "institucion_id": 4,
                "telefono": "(066) 313848", "anexo": "12", "oficina": "Sede central", "area": "Gerencia",
                "celular": "999000111", "email": "jperez@x.pe", "notas": "Atiende por las tardes", "formacion": "Ing.",
                "etiquetas": ["Agua"], "departamento": "Ayacucho", "provincia": "Huamanga", "distrito": "", "lugar": "Huamanga, Ayacucho"}
    f = svc.ficha_del_relevo(anterior, svc.RelevoEntrada(nombres="Ana", apellidos="Quispe", celular="988000222", email="aquispe@x.pe"))
    assert (f.cargo, f.institucion_id, f.telefono, f.anexo, f.oficina, f.area) == ("Gerente General", 4, "(066) 313848", "12", "Sede central", "Gerencia")
    assert (f.etiquetas, f.departamento, f.provincia) == (["Agua"], "Ayacucho", "Huamanga")
    assert (f.celular, f.email, f.tratamiento, f.notas, f.formacion) == ("988000222", "aquispe@x.pe", "", "", None)
    # El cargo cambia solo si se escribe otro.
    assert svc.ficha_del_relevo(anterior, svc.RelevoEntrada(nombre="Ana Quispe", cargo="Gerenta General (e)")).cargo == "Gerenta General (e)"
