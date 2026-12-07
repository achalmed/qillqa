"""Unir instituciones repetidas y no volver a crearlas (2026-11-12). Datos inventados."""

from app.servicios.directorio import fusion_institucion, misma_institucion, siglas_ajenas


def test_fusion_solo_rellena_lo_vacio_y_suma_notas():
    principal = {"id": 1, "nombre": "Zona Registral X", "notas": "Sede zonal.", "telefono": "066 111", "email": "", "tipo": "otro"}
    otras = [{"id": 2, "nombre": "SUNARP Zona X", "notas": "Dato de 2026.", "telefono": "066 999", "email": "zona@x.example", "tipo": "oficina"}]
    c = fusion_institucion(principal, otras)
    assert c["email"] == "zona@x.example" and c["tipo"] == "oficina" and "telefono" not in c
    assert c["notas"] == "Sede zonal.\nDe «SUNARP Zona X» (#2): Dato de 2026."


def test_fusion_sin_nada_que_traer_no_cambia():
    assert fusion_institucion({"id": 1, "nombre": "A", "notas": "", "email": "a@x"}, [{"id": 2, "nombre": "B", "notas": "", "email": ""}]) == {}


def test_mismo_nombre_y_misma_superior_es_la_misma():
    activas = [(5, "MINSA Ayacucho", None), (6, "Secretaría General", 1)]
    assert misma_institucion("minsa ayacucho", None, activas) == 5
    assert misma_institucion("Secretaría General", 2, activas) is None


def test_siglas_de_otra_entidad():
    assert siglas_ajenas("minsa", [(8, "MINSA")]) and not siglas_ajenas("DIRESA", [(8, "MINSA")])
