"""backend/tests/test_plataforma_contrato.py — los contratos que consume el motor de órdenes del chat (2026-11-10):
«plataforma.v1» (avisos, novedades, versión y manual), lo nuevo de «identidad.v1» (la ficha de la cuenta con el permiso
ya resuelto y `por_usuario`) y que publicar un aviso valida dentro. Sin base de datos: lo que la tocaría se prueba hasta
donde rechaza antes de abrirla.
"""
import asyncio
import os
from datetime import datetime, timezone
from types import SimpleNamespace

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

import pytest  # noqa: E402
import tiqsi.modulo  # noqa: E402

from app import plataforma  # noqa: E402
from app.servicios import acerca, plataforma_contrato as contrato  # noqa: E402


def _cuenta(**cambios):
    base = {"id": 7, "nombre_usuario": "persona.prueba", "nombre_completo": "Persona de Prueba", "nombres": "Persona",
            "cargo": "", "dni": "", "rol": "asesor", "activo": True}
    return SimpleNamespace(**{**base, **cambios})


# --- plataforma.v1 ------------------------------------------------------------------------------------------------

def test_la_superficie_ofrece_las_cinco_funciones_y_ninguna_mas():
    assert sorted(n for n in dir(contrato.PLATAFORMA_V1) if not n.startswith("_")) == [
        "anuncios", "manual", "novedades", "publicar_anuncio", "version"]
    with pytest.raises(AttributeError):
        contrato.PLATAFORMA_V1.borrar_anuncio


def test_un_modulo_la_pide_al_anfitrion_sin_importar_a_qillqa():
    superficie = tiqsi.modulo.opcional("plataforma.v1")
    assert superficie is not None
    assert superficie.publicar_anuncio is contrato._publicar_anuncio
    nucleo = next(m for m in plataforma.MODULOS if "plataforma.v1" in m.ofrece)
    assert nucleo.ofrece["plataforma.v1"] is contrato.PLATAFORMA_V1


def test_solo_quien_administra_publica_un_aviso():
    contrato.exigir_administrador({"rol": "administrador", "activo": True})
    for cuenta in (None, {}, {"rol": "asesor", "activo": True}, {"rol": "invitado", "activo": True},
                   {"rol": "administrador", "activo": False}):
        with pytest.raises(PermissionError) as error:
            contrato.exigir_administrador(cuenta)
        assert str(error.value) == contrato.SOLO_ADMINISTRA


def test_publicar_rechaza_el_texto_antes_de_abrir_la_base():
    # La base de estas pruebas no existe: si llegara a abrirla, el error sería otro.
    for texto, accion in (("   ", "entendido"), ("x" * 301, "entendido"), ("Hola", "borrar_todo")):
        with pytest.raises(ValueError):
            asyncio.run(contrato._publicar_anuncio(texto, 1, accion))


def test_publicar_no_manda_al_chat_si_no_se_pide():
    import inspect

    firma = inspect.signature(contrato._publicar_anuncio)
    assert list(firma.parameters) == ["texto", "usuario_id", "accion", "horas", "chat"]
    assert firma.parameters["chat"].default is False
    assert firma.parameters["accion"].default == "entendido"


def test_la_ficha_de_un_aviso_dice_cuando_vence():
    creado = datetime(2026, 11, 10, 9, 0, tzinfo=timezone.utc)
    vence = datetime(2026, 11, 11, 9, 0, tzinfo=timezone.utc)
    ficha = contrato.ficha_de_anuncio(SimpleNamespace(id=3, texto="Llegó una actualización", accion="recargar",
                                                      creado_en=creado, vence_en=vence))
    assert ficha["id"] == 3 and ficha["texto"] == "Llegó una actualización" and ficha["accion"] == "recargar"
    assert ficha["vence_en"] == vence.isoformat()
    assert contrato.ficha_de_anuncio(None) is None


def test_la_version_es_la_declarada_y_el_codigo_del_arranque():
    v = asyncio.run(contrato._version())
    assert v == {"version": acerca.VERSION, "commit": acerca.CODIGO["commit"], "fecha_commit": acerca.CODIGO["fecha"],
                 "arranque": acerca.ARRANQUE}


def test_las_novedades_traen_su_version_y_sus_items():
    n = asyncio.run(contrato._novedades())
    assert set(n) == {"version", "items"}
    assert isinstance(n["version"], str) and isinstance(n["items"], list)
    assert all(isinstance(x, str) for x in n["items"])


def test_el_manual_responde_secciones_y_calla_sin_tema():
    assert asyncio.run(contrato._manual("")) == []
    assert asyncio.run(contrato._manual("zzzqqq palabra-que-no-existe")) == []
    halladas = asyncio.run(contrato._manual("chat", limite="no es un número"))
    assert 1 <= len(halladas) <= 5
    assert all(set(s) == {"titulo", "texto", "ancla", "parte"} for s in halladas)
    assert len(asyncio.run(contrato._manual("chat", limite=1))) == 1


# --- identidad.v1 -------------------------------------------------------------------------------------------------

def test_la_ficha_de_la_cuenta_trae_el_permiso_resuelto():
    ficha = plataforma._ficha_cuenta(_cuenta())
    assert ficha["id"] == 7 and ficha["usuario"] == "persona.prueba" and ficha["nombre"] == "Persona de Prueba"
    assert ficha["activo"] is True and ficha["es_administrador"] is False and ficha["es_invitado"] is False
    assert plataforma._ficha_cuenta(_cuenta(rol="administrador"))["es_administrador"] is True
    assert plataforma._ficha_cuenta(_cuenta(rol="invitado"))["es_invitado"] is True
    assert plataforma._ficha_cuenta(_cuenta(activo=False))["activo"] is False
    assert ficha["puede_escribir"] is True
    assert plataforma._ficha_cuenta(_cuenta(rol="invitado"))["puede_escribir"] is False


def test_una_cuenta_desactivada_no_administra_ni_escribe_aunque_conserve_su_rol():
    # Un administrador desactivado que sigue en TELEGRAM_CUENTAS: la ficha no le da ningún permiso.
    admin = plataforma._ficha_cuenta(_cuenta(rol="administrador", activo=False))
    assert admin["rol"] == "administrador" and admin["activo"] is False
    assert admin["es_administrador"] is False and admin["puede_escribir"] is False
    asesor = plataforma._ficha_cuenta(_cuenta(activo=False))
    assert asesor["es_administrador"] is False and asesor["puede_escribir"] is False
    # La ficha y la guarda de publicar un aviso dicen lo mismo.
    for rol in ("administrador", "asesor", "invitado"):
        for activo in (True, False):
            ficha = plataforma._ficha_cuenta(_cuenta(rol=rol, activo=activo))
            try:
                contrato.exigir_administrador(ficha)
                pasa = True
            except PermissionError:
                pasa = False
            assert pasa is ficha["es_administrador"]


def test_la_ficha_de_la_cuenta_no_lleva_correo_ni_telefono():
    ficha = plataforma._ficha_cuenta(_cuenta(correo="alguien@ejemplo.test", telefono="000000000"))
    assert not {"correo", "email", "telefono", "celular"} & set(ficha)
    assert "alguien@ejemplo.test" not in ficha.values() and "000000000" not in ficha.values()


def test_sin_nombre_completo_se_muestra_el_de_la_cuenta_y_el_cargo_de_su_rol():
    ficha = plataforma._ficha_cuenta(_cuenta(nombre_completo=None, nombres=None, cargo=None, dni=None))
    assert ficha["nombre"] == "persona.prueba" and ficha["nombre_completo"] == "" and ficha["cargo"] == ""
    assert isinstance(ficha["cargo_vigente"], str)


def test_la_identidad_ofrece_buscar_una_cuenta_por_su_nombre_de_usuario():
    identidad = tiqsi.modulo.opcional("identidad.v1")
    assert identidad is not None
    for nombre in ("cuenta", "cuentas", "por_usuario", "persona", "de_ficha"):
        assert callable(getattr(identidad, nombre)), nombre
    # Sin nombre que buscar no hay cuenta, y no hace falta la base para saberlo.
    assert asyncio.run(identidad.por_usuario("")) is None
    assert asyncio.run(identidad.por_usuario("   ")) is None
    assert asyncio.run(identidad.por_usuario(None)) is None
