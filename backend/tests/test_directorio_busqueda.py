"""backend/tests/test_directorio_busqueda.py — lo que «directorio.v1» suma para el motor de órdenes del chat
(2026-11-10): buscar personas e instituciones con su límite y el resumen de una institución. Sin base de datos: las
partes puras y lo que se responde sin llegar a abrirla. Los datos son inventados.
"""
import asyncio
import os

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

import tiqsi.modulo  # noqa: E402

from app.servicios import directorio_contrato as svc  # noqa: E402


def test_el_limite_de_una_busqueda_va_entre_uno_y_el_tope():
    assert svc.limite_de_busqueda(5) == 5
    assert svc.limite_de_busqueda("12") == 12
    assert svc.limite_de_busqueda(0) == 1 and svc.limite_de_busqueda(-3) == 1
    assert svc.limite_de_busqueda(10_000) == svc.LIMITE_BUSQUEDA
    assert svc.limite_de_busqueda(None) == 8 and svc.limite_de_busqueda("muchos") == 8
    assert svc.limite_de_busqueda(None, por_defecto=3) == 3


def test_con_menos_de_dos_letras_no_se_busca():
    assert svc.texto_de_busqueda("  municipalidad   de  prueba ") == "municipalidad de prueba"
    assert svc.texto_de_busqueda("ab") == "ab"
    for q in ("", " ", "a", " a ", None):
        assert svc.texto_de_busqueda(q) == ""


def test_la_ficha_de_un_contacto_trae_el_nombre_de_su_institucion():
    instituciones = {4: ("Institución de Prueba", "IDP"), 5: ("Otra Entidad", None)}
    ficha = svc.ficha_de_contacto({"id": 1, "nombre": "Persona Inventada", "institucion_id": 4}, instituciones)
    assert ficha["institucion_nombre"] == "Institución de Prueba" and ficha["institucion_siglas"] == "IDP"
    assert ficha["id"] == 1 and ficha["nombre"] == "Persona Inventada"
    sin_siglas = svc.ficha_de_contacto({"id": 2, "institucion_id": 5}, instituciones)
    assert sin_siglas["institucion_nombre"] == "Otra Entidad" and sin_siglas["institucion_siglas"] == ""
    for suelta in ({"id": 3, "institucion_id": None}, {"id": 3}, {"id": 3, "institucion_id": 99}):
        assert svc.ficha_de_contacto(suelta, instituciones)["institucion_nombre"] == ""


def test_la_superficie_ofrece_las_busquedas_nuevas_sin_quitar_las_de_antes():
    ofrecidas = set(dir(svc.DIRECTORIO_V1))
    assert {"buscar_personas", "buscar_instituciones", "institucion"} <= ofrecidas
    assert {"ubigeo", "buscar", "contactos", "instituciones", "personas_por_nombre", "destinos"} <= ofrecidas
    directorio = tiqsi.modulo.opcional("directorio.v1")
    assert directorio is not None and directorio.buscar_personas is svc._buscar_personas


def test_una_busqueda_sin_texto_responde_vacio_sin_abrir_la_base():
    # La base de estas pruebas no existe: si llegara a abrirla, fallaría la conexión.
    assert asyncio.run(svc._buscar_personas("")) == []
    assert asyncio.run(svc._buscar_personas("a", limite=50)) == []
    assert asyncio.run(svc._buscar_instituciones(None)) == []
    assert asyncio.run(svc._buscar_instituciones(" x ")) == []


def test_el_resumen_de_una_institucion_sin_numero_no_existe():
    assert asyncio.run(svc._institucion(None)) is None
    assert asyncio.run(svc._institucion("no es un número")) is None


def test_personas_de_pagina_y_sin_numero_no_existe():
    """`personas_de` (2026-11-12): todas las personas activas de una institución, por páginas."""
    assert svc.pagina_de_personas(10, 20) == (10, 20)
    assert svc.pagina_de_personas("mucho", "no") == (200, 0)
    assert svc.pagina_de_personas(9999, -3) == (svc.LIMITE_PERSONAS_DE, 0)
    assert svc.pagina_de_personas(0, 0) == (1, 0)
    assert asyncio.run(svc._personas_de(None)) is None and asyncio.run(svc._personas_de("x")) is None
    assert tiqsi.modulo.opcional("directorio.v1").personas_de is svc._personas_de


# --- auditoría de integraciones (2026-11-12): las consultas que comparten los módulos ----------------------------------

def _sql(consulta) -> str:
    from sqlalchemy.dialects import postgresql

    return str(consulta.compile(dialect=postgresql.dialect(), compile_kwargs={"literal_binds": True}))


def test_por_ruc_prefiere_la_activa_y_no_busca_el_ruc_vacio():
    sql = _sql(svc.consulta_por_ruc("20123456789"))
    assert "instituciones.ruc = '20123456789'" in sql and "instituciones.ruc != ''" in sql
    assert "ORDER BY instituciones.activo DESC, instituciones.id" in sql
    assert asyncio.run(svc._institucion_por_ruc("")) is None and asyncio.run(svc._institucion_por_ruc("  ")) is None


def test_por_texto_compara_sin_tildes_ni_mayusculas_como_buscar():
    assert svc.plano("  Municipalidad  de AYACUCHO ") == "municipalidad  de ayacucho"
    assert svc.plano("Dirección Regional de Educación") == "direccion regional de educacion"
    sql = _sql(svc.consulta_por_texto("MINSA Ayacucho"))
    assert "translate(lower(instituciones.siglas)" in sql and "translate(lower(instituciones.nombre)" in sql
    assert "'minsa ayacucho'" in sql and "instituciones.activo IS true" in sql and "ORDER BY instituciones.id" in sql
    assert asyncio.run(svc._institucion_por_texto("  ")) is None


def test_los_diputados_son_solo_las_fichas_activas():
    sql = _sql(svc.consulta_diputados())
    assert "personas.activo IS true" in sql and "personas.cargo ILIKE" in sql and "diputad" in sql


# --- el reconocedor único del destinatario (pendiente 2 de la auditoría, 2026-11-12) ------------------------------------

PERSONAS = [
    {"id": 1, "nombre": "Ana María Quispe Rojas", "cargo": "Directora", "institucion_id": 10, "activo": True},
    {"id": 2, "nombre": "Ana Quispe", "cargo": "", "institucion_id": None, "activo": False},       # unida a la 1
    {"id": 3, "nombre": "Luis Pérez", "cargo": "Alcalde", "institucion_id": 11, "activo": True},
    {"id": 4, "nombre": "Pérez, Luis", "cargo": "Regidor", "institucion_id": None, "activo": True},  # homónimo
]
INSTITUCIONES = [
    {"id": 10, "nombre": "Dirección Regional de Educación de Prueba", "siglas": "DREP", "activo": True},
    {"id": 11, "nombre": "Municipalidad de Prueba", "siglas": "", "activo": True},
    {"id": 12, "nombre": "Dirección Regional de Educación (repetida)", "siglas": "DRE-R", "activo": False},
]
UNIDO = {2: 1}


def _rec(**k):
    base = {"nombre": "", "institucion": "", "persona_id": None, "institucion_id": None}
    base.update(k)
    return svc.reconocer_en(base["nombre"], base["institucion"], base["persona_id"], base["institucion_id"], PERSONAS, INSTITUCIONES, UNIDO)


def test_reconocer_por_el_numero_elegido_sigue_la_union():
    r = _rec(nombre="Ana Quispe", persona_id=2)
    assert r["persona"]["id"] == 1 and r["motivo"]["persona"] == "elegida"
    assert r["institucion"]["id"] == 10 and r["motivo"]["institucion"] == "persona"


def test_reconocer_por_nombre_con_el_criterio_del_directorio():
    r = _rec(nombre="QUISPE ROJAS, Ana María", institucion="DREP")
    assert r["persona"]["id"] == 1 and r["motivo"]["persona"] == "nombre"
    assert r["institucion"]["id"] == 10 and r["motivo"]["institucion"] == "nombre"
    assert _rec(nombre="Luis Pérez")["persona"] is None             # dos fichas con el mismo nombre: no se adivina
    assert _rec(nombre="Ana")["persona"] is None                    # una palabra no basta
    assert _rec(nombre="Ana María Quispe Rojas\nOtro Destinatario")["persona"] is None   # varios destinatarios


def test_una_institucion_unida_o_inactiva_no_vale_por_su_numero():
    r = _rec(institucion="Dirección Regional de Educación de Prueba", institucion_id=12)
    assert r["institucion"]["id"] == 10 and r["motivo"]["institucion"] == "nombre"
    assert _rec(institucion_id=12)["institucion"] is None
    assert _rec(institucion_id="x", persona_id="y") == {"persona": None, "institucion": None, "motivo": {"persona": None, "institucion": None}}


def test_reconocer_esta_en_el_contrato_y_sin_datos_no_abre_la_base():
    assert "reconocer" in dir(svc.DIRECTORIO_V1)
    assert asyncio.run(svc._reconocer())["persona"] is None
