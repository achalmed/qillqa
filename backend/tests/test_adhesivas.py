"""tests/test_adhesivas.py — las notas adhesivas (servicios/adhesivas.py, api/adhesivas.py): a qué se pegan, cómo queda
el texto, quién ve y quién cambia cada una, el orden, el recordatorio y lo que pasa al unir fichas. Sin base de datos.
Uso: cd backend && .venv/bin/python -m pytest -q tests/test_adhesivas.py
"""
import os

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from datetime import datetime, timedelta, timezone  # noqa: E402

import pytest  # noqa: E402
from pydantic import ValidationError  # noqa: E402

from app.api import adhesivas as api  # noqa: E402
from app.servicios import adhesivas as svc  # noqa: E402


def test_la_clave_es_la_del_mapa_en_su_forma_canonica():
    assert svc.clave_canonica("persona:5") == "persona:5"
    assert svc.clave_canonica(" institucion:4 ") == "inst:4"
    assert svc.clave_canonica("recibido:7") == "entrada:7"
    assert svc.clave_canonica("documento:12") == "doc:12"
    assert svc.clave_canonica("hoja:3") == "hoja:3"
    for mala in ("", "persona", "persona:", "persona:cinco", "persona:0", "persona:-2", "usuario:1", "norma:ley_27444", "cualquiera:9"):
        with pytest.raises(ValueError):
            svc.clave_canonica(mala)


def test_el_texto_se_guarda_plano_y_ordenado():
    assert svc.limpiar_texto("  Llamar antes de las 9.  \r\n\r\n\r\n\r\nPor la tarde no.  ") == "Llamar antes de las 9.\n\nPor la tarde no."
    assert svc.limpiar_texto("x" * svc.MAX_TEXTO) == "x" * svc.MAX_TEXTO
    for malo in ("", "   \n \t", "x" * (svc.MAX_TEXTO + 1)):
        with pytest.raises(ValueError):
            svc.limpiar_texto(malo)


def test_seis_colores_por_nombre():
    assert svc.COLORES == ("amarillo", "verde", "azul", "rosa", "lila", "gris")
    assert svc.color_valido("lila") == "lila"
    for malo in ("", "rojo", "#FAEEDA", "Amarillo"):
        with pytest.raises(ValueError):
            svc.color_valido(malo)


def test_una_privada_solo_la_ve_quien_la_escribio_ni_el_administrador():
    assert svc.visible(False, 7, 7, "secretaria")
    assert not svc.visible(False, 7, 8, "secretaria")
    assert not svc.visible(False, 7, 1, "administrador")
    assert svc.visible(True, 7, 8, "secretaria") and svc.visible(True, 7, 1, "administrador")


def test_el_invitado_no_ve_ninguna_ni_las_compartidas():
    assert not svc.lee("invitado")
    assert not svc.visible(True, 7, 9, "invitado")
    assert not svc.visible(False, 9, 9, "invitado")
    assert not svc.puede_cambiar(9, 9, "invitado") and not svc.puede_quitar(True, 9, 9, "invitado")


def test_la_cambia_su_autor_y_una_compartida_tambien_la_quita_un_administrador():
    assert svc.puede_cambiar(7, 7, "asesor")
    assert not svc.puede_cambiar(7, 1, "administrador")
    assert svc.puede_quitar(False, 7, 7, "asesor")
    assert svc.puede_quitar(True, 7, 1, "administrador")
    assert not svc.puede_quitar(False, 7, 1, "administrador")
    assert not svc.puede_quitar(True, 7, 8, "asesor")


def test_primero_las_fijadas_y_luego_las_mas_recientes():
    hoy = datetime(2026, 12, 13, 10, tzinfo=timezone.utc)
    notas = [("vieja", False, hoy - timedelta(days=3)), ("fijada vieja", True, hoy - timedelta(days=9)),
             ("nueva", False, hoy), ("fijada nueva", True, hoy - timedelta(days=1)), ("sin fecha", False, None)]
    orden = [n[0] for n in sorted(notas, key=lambda n: svc.clave_de_orden(n[1], n[2]))]
    assert orden == ["fijada nueva", "fijada vieja", "nueva", "vieja", "sin fecha"]


def test_el_recordatorio_dice_la_nota_y_a_que_esta_pegada():
    assert svc.texto_recordatorio("Pedir  la\ncopia del oficio", "Oficio N.° 12") == "Recordatorio de tu nota: «Pedir la copia del oficio» (Oficio N.° 12)"
    largo = svc.texto_recordatorio("palabra " * 80)
    assert largo.endswith("…»") and len(largo) < 200
    assert len(svc.texto_recordatorio("x" * 2000, "y" * 400)) <= 500   # cabe en el aviso de la campana


def test_un_recordatorio_sin_zona_es_hora_del_peru():
    sin_zona = svc.con_zona(datetime(2026, 12, 15, 9, 0))
    assert sin_zona.utcoffset() == timedelta(hours=-5)
    con = datetime(2026, 12, 15, 9, 0, tzinfo=timezone.utc)
    assert svc.con_zona(con) is con and svc.con_zona(None) is None


def test_al_unir_fichas_las_notas_pasan_a_la_que_queda():
    assert svc.reapuntadas(["persona:5", "persona:9", "persona:5"], "persona:3") == (["persona:5", "persona:9"], "persona:3")
    assert svc.reapuntadas(["institucion:8"], "inst:2") == (["inst:8"], "inst:2")
    assert svc.reapuntadas(["persona:3"], "persona:3") is None       # la que queda no se mueve a sí misma
    assert svc.reapuntadas([], "persona:3") is None
    assert svc.reapuntadas(["chat:4", "norma:x"], "persona:3") is None  # lo que no lleva notas no cuenta
    assert svc.reapuntadas(["persona:5"], "chat:1") is None


def test_el_pedido_nace_privado_y_valida_lo_que_llega():
    n = api.Nueva(entidad="institucion:4", texto="  Atienden hasta la 1.  ", rotulo="  Mesa   de partes ")
    assert (n.entidad, n.texto, n.color, n.compartida, n.fijada, n.rotulo) == ("inst:4", "Atienden hasta la 1.", "amarillo", False, False, "Mesa de partes")
    assert api.Nueva(entidad="doc:1", texto="x", aviso_en="2026-12-15T09:00:00").aviso_en.utcoffset() == timedelta(hours=-5)
    for malo in ({"entidad": "usuario:1", "texto": "x"}, {"entidad": "doc:1", "texto": "   "}, {"entidad": "doc:1", "texto": "x", "color": "rojo"},
                 {"entidad": "doc:1", "texto": "x", "ancla": "con espacio"}, {"entidad": "doc:1", "texto": "x" * 2001}):
        with pytest.raises(ValidationError):
            api.Nueva(**malo)


def test_el_cambio_distingue_lo_que_no_viaja_de_lo_que_se_quita():
    solo_color = api.Cambio(version=3, color="azul")
    assert solo_color.model_fields_set == {"version", "color"}
    quita_aviso = api.Cambio(version=3, aviso_en=None)
    assert "aviso_en" in quita_aviso.model_fields_set and quita_aviso.aviso_en is None
    with pytest.raises(ValidationError):
        api.Cambio(color="azul")           # sin la versión que la pantalla tenía a la vista no se guarda
    with pytest.raises(ValidationError):
        api.Cambio(version=1, texto="  ")


def test_las_rutas_existen_piden_sesion_y_las_monta_el_nucleo():
    from app import plataforma
    from app.seguridad import usuario_actual

    rutas = {(m, r.path) for r in api.router.routes for m in r.methods}
    assert rutas == {("GET", "/api/adhesivas"), ("POST", "/api/adhesivas"), ("POST", "/api/adhesivas/conteos"),
                     ("GET", "/api/adhesivas/mias"), ("PATCH", "/api/adhesivas/{nid}"), ("POST", "/api/adhesivas/{nid}/archivar"),
                     ("POST", "/api/adhesivas/{nid}/desarchivar"), ("DELETE", "/api/adhesivas/{nid}")}
    for r in api.router.routes:
        assert usuario_actual in [d.call for d in r.dependant.dependencies], r.path
    # «/mias» y «/conteos» se declaran antes que «/{nid}»: si no, FastAPI los leería como el número de una nota.
    orden = [r.path for r in api.router.routes]
    assert orden.index("/api/adhesivas/mias") < orden.index("/api/adhesivas/{nid}")
    nucleo = next(m for m in plataforma.MODULOS if m.id == "nucleo")
    assert api.router in nucleo.routers
    assert plataforma._recordatorios_adhesivas in nucleo.tareas


def test_la_tabla_guarda_la_clave_y_no_una_copia_del_registro():
    from app.modelos import NotaAdhesiva

    columnas = set(NotaAdhesiva.__table__.columns.keys())
    assert columnas >= {"entidad", "texto", "color", "compartida", "fijada", "aviso_en", "avisada_en", "autor_id", "version",
                        "archivada_en", "eliminada_en"}
    assert NotaAdhesiva.__table__.columns["entidad"].index
    assert NotaAdhesiva.__table__.columns["compartida"].default.arg is False   # nace privada
