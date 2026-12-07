"""Contactos repetidos del directorio (2026-10-23): qué se une y cómo queda la principal."""
from app.servicios import repetidos


def p(i, nombre, **extra):
    return {"id": i, "nombre": nombre, "celular": "", "email": "", "email_alterno": "", "etiquetas": [], "notas": "", **extra}


def test_grupos_por_nombre_celular_y_correo():
    fichas = [
        p(1, "Edith Mota Palomino", celular="955000111"),
        p(2, "Edith Mota Palomino", cargo="Secretaria"),
        p(3, "Nathaly Nahomy Huallanca Huamaní"),
        p(4, "Nathaly NahomyHuallanca Huamaní"),
        p(5, "Renán Quispe Najarro", email="rquispe@entidad.gob.pe"),
        p(6, "Renán Quispe Navarro", email="RQuispe@entidad.gob.pe"),
        p(7, "Rosa María Quispe Huamán", celular="922 222 222"),
        p(8, "Yochi Jara", celular="+51922222222"),
        p(9, "Ana Rojas"),
        p(10, "Hugo"), p(11, "Hugo"),  # un nombre suelto no basta
    ]
    assert repetidos.grupos(fichas) == [[1, 2], [3, 4], [5, 6], [7, 8]]
    assert repetidos.grupos(fichas, {frozenset((5, 6))}) == [[1, 2], [3, 4], [7, 8]]


def test_principal_y_fusion():
    cuenta = p(368, "Edith Mota Palomino", cargo="Técnico", usuario_id=6, celular="955000111", etiquetas=["Equipo"],
               notas="Cuenta de Qillqa.")
    vieja = p(154, "Edith Mota Palomino", cargo="Secretaria de la entidad", institucion_id=33, anexo="7347",
              etiquetas=["Despacho", "equipo"], notas="Secretaria desde 2026.")
    assert repetidos.principal_sugerida([vieja, cuenta]) == 368
    cambios = repetidos.fusion(cuenta, [vieja], dictado={"nombre", "cargo", "email", "celular", "activo"})
    assert cambios["institucion_id"] == 33 and cambios["anexo"] == "7347"
    assert "cargo" not in cambios  # lo dicta la cuenta
    assert cambios["etiquetas"] == ["Equipo", "Despacho"]
    assert cambios["notas"] == "Cuenta de Qillqa.\n\nSecretaria desde 2026."
    assert repetidos.fusion(vieja, [vieja]) == {}


def test_el_correo_distinto_no_se_pierde():
    cuenta = p(365, "Elmer Achalma", email="yo@example.com", usuario_id=2)
    vieja = p(155, "Elmer Achalma", email="eachalma@entidad.gob.pe", email_alterno="yo@example.com")
    cambios = repetidos.fusion(cuenta, [vieja], dictado={"nombre", "email"})
    assert cambios["email_alterno"] == "eachalma@entidad.gob.pe"
    igual = p(1, "Ana Rojas", email="a@x.pe", email_alterno="A@x.pe")
    assert repetidos.fusion(igual, [p(2, "Ana Rojas", email="a@x.pe")])["email_alterno"] == ""
