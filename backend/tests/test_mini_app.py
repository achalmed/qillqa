"""La MINI APP de Qillqa dentro de Telegram (2026-12-09, docs/plataforma/propuesta-mini-app-telegram.md).

Lo puro: a dónde lleva el `startapp` del enlace directo, y qué NO puede pedir una sesión nacida en Telegram. Quién
abrió la Mini App lo comprueba el puente, que es el dueño del token del bot (`rimay/tests/test_ingreso.py`).
"""
from __future__ import annotations

import os

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

import jwt  # noqa: E402

from app.config import config  # noqa: E402
from app.modelos import Usuario  # noqa: E402
from app.seguridad import VIA_TELEGRAM, crear_token, vedado_en_telegram  # noqa: E402
from app.servicios.mini_app import entidad_de_start_param  # noqa: E402


# --- a dónde iba el enlace ------------------------------------------------------------------------------------


def test_el_startapp_se_vuelve_entidad():
    assert entidad_de_start_param("entrada_32") == "entrada:32"
    assert entidad_de_start_param("doc_1024") == "doc:1024"


def test_solo_se_traduce_el_primer_guion_bajo():
    """El resto puede ser parte del identificador."""
    assert entidad_de_start_param("proyecto_ley_7") == "proyecto:ley_7"


def test_un_startapp_vacio_o_raro_lleva_a_la_portada():
    for malo in ("", "   ", "entrada", "_32", "entrada_", "entrada:32", "../admin", "a" * 101):
        assert entidad_de_start_param(malo) == "", malo


def test_lo_que_no_se_reconozca_lo_resuelve_la_pagina_de_siempre():
    """Aquí no hay lista de tipos: `/ir?a=` ya es la única autoridad y lo que no conoce lleva a la portada. Así un
    tipo nuevo no obliga a tocar esto."""
    assert entidad_de_start_param("tipoqueaunnoexiste_9") == "tipoqueaunnoexiste:9"


# --- el alcance de una sesión nacida en Telegram ---------------------------------------------------------------


def test_administracion_no_se_toca_desde_telegram():
    for ruta in ("/api/admin/usuarios", "/api/admin/bot/estado", "/api/admin/tokens-carga"):
        assert vedado_en_telegram(ruta, "GET"), ruta


def test_no_se_cambia_la_contrasena_desde_telegram():
    """Si se pudiera, bastaría un celular prestado con la sesión de Telegram abierta para quedarse con la cuenta."""
    assert vedado_en_telegram("/api/auth/clave", "POST")


def test_no_se_emiten_credenciales_desde_telegram():
    """La regla de los tokens de studios: una credencial que entra por otra puerta no fabrica otra."""
    assert vedado_en_telegram("/api/cuenta/tokens-studios", "POST")


def test_no_se_abre_la_boveda_de_claves_desde_telegram():
    assert vedado_en_telegram("/api/contrasenas", "GET")


def test_no_se_elimina_nada_desde_telegram():
    assert vedado_en_telegram("/api/entradas/32", "DELETE")
    assert vedado_en_telegram("/api/cualquier/cosa", "delete")   # el método, sin importar cómo venga escrito


def test_lo_que_sirve_de_pie_si_se_puede():
    """Consultar, aprobar, marcar hecho y firmar lo ya preparado: eso es la Mini App."""
    for ruta, metodo in (("/api/entradas", "GET"), ("/api/documentos/12", "GET"), ("/api/tareas/5", "PATCH"),
                         ("/api/documentos/12/firmar", "POST"), ("/api/perfil", "GET")):
        assert not vedado_en_telegram(ruta, metodo), f"{metodo} {ruta}"


# --- la sesión que se emite ------------------------------------------------------------------------------------


def _usuario() -> Usuario:
    return Usuario(id=7, nombre_completo="Ana Quispe", rol="asesor", nombre_usuario="aquispe",
                   clave_hash="pbkdf2$falso", activo=True, debe_cambiar_clave=False)


def _carga(token: str) -> dict:
    return jwt.decode(token, config.jwt_secret, algorithms=["HS256"])


def test_la_sesion_de_la_web_no_cambia():
    """Sin `via` la carga es la de antes: publicar esto no saca a nadie de su sesión ni le cambia la vigencia."""
    carga = _carga(crear_token(_usuario()))
    assert "via" not in carga
    assert carga["exp"] - carga["iat"] == config.horas_sesion * 3600


def test_la_sesion_de_telegram_queda_marcada_y_dura_menos():
    carga = _carga(crear_token(_usuario(), via=VIA_TELEGRAM, horas=config.qillqa_telegram_horas_sesion))
    assert carga["via"] == VIA_TELEGRAM
    assert carga["exp"] - carga["iat"] == config.qillqa_telegram_horas_sesion * 3600
    assert carga["exp"] - carga["iat"] < config.horas_sesion * 3600


def test_la_sesion_de_telegram_sigue_atada_a_la_clave_vigente():
    """Lleva su `cv` como cualquier otra: si la persona cambia la contraseña, esta sesión también deja de valer."""
    assert _carga(crear_token(_usuario(), via=VIA_TELEGRAM, horas=2))["cv"]


# --- el canje completo: el endpoint del ingreso ----------------------------------------------------------------
#
# Como el resto del repo, se llama a la función con una sesión falsa en vez de levantar la API: lo que se vigila aquí
# es el flujo (qué se niega y qué se emite), no el enrutamiento.

import asyncio  # noqa: E402

import pytest  # noqa: E402
from fastapi import HTTPException  # noqa: E402

from app.api import auth  # noqa: E402


class _Resultado:
    def __init__(self, usuario):
        self._usuario = usuario

    def scalar_one_or_none(self):
        return self._usuario


class _Sesion:
    """Lo único que toca el ingreso de la Mini App: buscar la cuenta por su nombre de usuario."""

    def __init__(self, usuario=None):
        self._usuario = usuario

    async def execute(self, *_a, **_k):
        return _Resultado(self._usuario)


def _peticion():
    from starlette.requests import Request

    return Request({"type": "http", "method": "POST", "path": "/api/auth/telegram", "headers": [],
                    "query_string": b"", "client": ("127.0.0.1", 9999)})


class _Puente:
    """El chat con la capacidad «ingreso_telegram»: devuelve lo que diría tras comprobar la firma."""

    def __init__(self, identidad):
        self._identidad = identidad

    def ingreso_telegram(self, _init_data, _validez=0):
        return self._identidad


def _entrar(monkeypatch, puente, usuario, init_data="firmado"):
    monkeypatch.setattr(auth, "opcional", lambda _c: puente)
    monkeypatch.setattr(auth.perfil, "pide_bienvenida", lambda *_a, **_k: False)

    async def _ajuste(*_a, **_k):
        return {}

    monkeypatch.setattr(auth.modulos, "ajuste_cacheado", _ajuste)
    return asyncio.run(auth.iniciar_sesion_telegram(
        auth.IngresoTelegram(init_data=init_data), _peticion(), _Sesion(usuario)))


_IDENTIDAD = {"telegram_id": "987654321", "usuario": "aquispe", "nombre": "Ana Quispe",
              "usuario_telegram": "anaq", "start_param": "entrada_32"}


def test_se_entra_sin_escribir_contrasena_y_se_sabe_a_donde_ir(monkeypatch):
    datos = _entrar(monkeypatch, _Puente(_IDENTIDAD), _usuario())
    assert datos["entidad"] == "entrada:32"
    assert _carga(datos["token"])["via"] == VIA_TELEGRAM
    assert datos["usuario"]["cuenta"] == "aquispe" and datos["usuario"]["telegram"] == "anaq"


def test_sin_el_puente_montado_no_se_identifica_a_nadie(monkeypatch):
    """El chat no está, o es de antes de esta capacidad: 503, no un 500 ni una sesión de nadie."""
    with pytest.raises(HTTPException) as e:
        _entrar(monkeypatch, None, _usuario())
    assert e.value.status_code == 503

    class _Viejo:
        pass

    with pytest.raises(HTTPException) as e:
        _entrar(monkeypatch, _Viejo(), _usuario())
    assert e.value.status_code == 503


def test_una_firma_que_no_cuadra_o_una_cuenta_sin_vincular_es_403(monkeypatch):
    """Nunca «usuario o contraseña incorrectos»: aquí nadie escribió ninguna, y el mensaje dice qué hacer."""
    with pytest.raises(HTTPException) as e:
        _entrar(monkeypatch, _Puente(None), _usuario())
    assert e.value.status_code == 403
    assert "no está vinculada" in e.value.detail


def test_la_cuenta_vinculada_que_ya_no_existe_o_no_esta_activa_es_403(monkeypatch):
    for usuario in (None, Usuario(id=7, nombre_completo="Ana", rol="asesor", nombre_usuario="aquispe",
                                  clave_hash="x", activo=False)):
        with pytest.raises(HTTPException) as e:
            _entrar(monkeypatch, _Puente(_IDENTIDAD), usuario)
        assert e.value.status_code == 403


def test_con_clave_temporal_se_manda_al_navegador(monkeypatch):
    """Si entrara, quedaría encerrada: cambiar la contraseña es justo lo que una sesión de Telegram no puede pedir."""
    temporal = _usuario()
    temporal.debe_cambiar_clave = True
    with pytest.raises(HTTPException) as e:
        _entrar(monkeypatch, _Puente(_IDENTIDAD), temporal)
    assert e.value.status_code == 403 and "navegador" in e.value.detail


def test_sin_start_param_se_entra_a_la_portada(monkeypatch):
    datos = _entrar(monkeypatch, _Puente({**_IDENTIDAD, "start_param": ""}), _usuario())
    assert datos["entidad"] == ""


# --- quien llama a `usuario_autenticado` a mano (2026-12-09) ---------------------------------------------------
#
# Al darle la petición como primer parámetro, dos llamadas directas quedaron sin ella: `usuario_o_studio` (el
# `usuario_actual` de TODOS los módulos) y `usuario_o_carga` daban 500 a cualquier sesión de la web. Ninguna prueba
# recorría ese camino con una sesión; lo encontró el ensayo por HTTP. Estas lo recorren.

import ast  # noqa: E402
from datetime import datetime, timezone  # noqa: E402
from pathlib import Path  # noqa: E402

from fastapi.security import HTTPAuthorizationCredentials  # noqa: E402

from app import seguridad as seg  # noqa: E402


class _SesionViva(_Sesion):
    async def get(self, *_a, **_k):
        return self._usuario

    async def commit(self):
        pass

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_a):
        return False


def _pedido(metodo: str, ruta: str):
    from starlette.requests import Request

    return Request({"type": "http", "method": metodo, "path": ruta, "headers": [], "query_string": b""})


def _con_sesion(via: str = ""):
    usuario = _usuario()
    usuario.datos_completos_en = datetime.now(timezone.utc)
    cred = HTTPAuthorizationCredentials(scheme="Bearer", credentials=crear_token(usuario, via=via))
    return usuario, cred, _SesionViva(usuario)


@pytest.mark.parametrize("puerta", ["usuario_o_studio", "usuario_o_carga"])
def test_una_sesion_de_la_web_pasa_por_las_puertas_que_llaman_a_mano(monkeypatch, puerta):
    monkeypatch.setattr("tiqsi.modulo.opcional", lambda _contrato: None)
    usuario, cred, sesion = _con_sesion()
    entro = asyncio.run(getattr(seg, puerta)(_pedido("GET", "/api/documentos"), cred, sesion))
    assert entro is usuario


def test_lo_vedado_en_telegram_tambien_rige_en_los_modulos(monkeypatch):
    """Los módulos entran por `usuario_o_studio`: ahí también, consultar sí y eliminar no."""
    monkeypatch.setattr("tiqsi.modulo.opcional", lambda _contrato: None)
    usuario, cred, sesion = _con_sesion(VIA_TELEGRAM)
    assert asyncio.run(seg.usuario_o_studio(_pedido("GET", "/api/minka/tareas"), cred, sesion)) is usuario
    with pytest.raises(HTTPException) as e:
        asyncio.run(seg.usuario_o_studio(_pedido("DELETE", "/api/minka/tareas/3"), cred, sesion))
    assert e.value.status_code == 403


@pytest.mark.parametrize("via", ["", VIA_TELEGRAM])
def test_el_socket_del_chat_identifica_sin_peticion(monkeypatch, via):
    """«identidad.v1».de_ficha no tiene petición HTTP: usa el núcleo, y sin ruta no hay nada que vedar."""
    from app import plataforma

    usuario, cred, sesion = _con_sesion(via)
    monkeypatch.setattr("app.db.SesionAsincrona", lambda: sesion)
    assert asyncio.run(plataforma._de_ficha(cred.credentials)) is usuario


def test_nadie_llama_a_usuario_autenticado_sin_la_peticion():
    """La guarda de fondo: toda llamada directa lleva sus tres argumentos (petición, credenciales, sesión)."""
    cortas = []
    for archivo in sorted((Path(seg.__file__).parent).rglob("*.py")):
        for nodo in ast.walk(ast.parse(archivo.read_text(encoding="utf-8"))):
            if isinstance(nodo, ast.Call) and getattr(nodo.func, "id", getattr(nodo.func, "attr", "")) == "usuario_autenticado":
                if len(nodo.args) + len(nodo.keywords) < 3:
                    cortas.append(f"{archivo.name}:{nodo.lineno}")
    assert not cortas, f"llaman a usuario_autenticado sin la petición (usen usuario_de_token): {cortas}"


# --- lo que vive bajo /api/admin y es de todos (2026-12-09) ----------------------------------------------------
#
# Vedar por prefijo supone que la dirección dice el permiso, y /api/admin/equipo (la lista para «encargar a…») es
# de cualquier usuario: vedada, el selector de responsable salía vacío dentro de Telegram, sin decir por qué.


def test_la_lista_del_equipo_se_puede_pedir_desde_telegram():
    assert not vedado_en_telegram("/api/admin/equipo", "GET")
    assert vedado_en_telegram("/api/admin/equipo", "DELETE")          # solo lo declarado, con su método
    assert vedado_en_telegram("/api/admin/equipos-de-otra-cosa", "GET")
    assert vedado_en_telegram("/api/admin/usuarios", "GET")


def test_toda_ruta_de_admin_que_no_pide_administrador_esta_declarada():
    """La guarda de fondo: si mañana nace otra ruta «de todos» bajo /api/admin, esta prueba obliga a decidir si se
    permite desde Telegram, en vez de vedarla en silencio."""
    from app.main import app

    def dependencias(d, vistas=None):
        vistas = set() if vistas is None else vistas
        for s in d.dependencies:
            if s.call not in vistas:
                vistas.add(s.call)
                dependencias(s, vistas)
        return vistas

    de_todos = set()

    def andar(rutas):
        for r in rutas:
            if hasattr(r, "routes") and not hasattr(r, "methods"):
                andar(r.routes)
            elif getattr(r, "path", "").startswith("/api/admin") and hasattr(r, "dependant"):
                if seg.solo_administrador not in dependencias(r.dependant):
                    de_todos.update((m, r.path) for m in r.methods - {"HEAD", "OPTIONS"})

    andar(app.routes)
    assert de_todos == set(seg.PERMITIDO_EN_TELEGRAM)
