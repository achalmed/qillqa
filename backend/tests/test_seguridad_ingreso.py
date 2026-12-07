"""backend/tests/test_seguridad_ingreso.py — la auditoría de seguridad AD-01 a AD-05 (2026-11-14): límite de fallos del
ingreso y de «¿Olvidaste tu contraseña?», sesiones que mueren al cambiar la clave, el esquema de la API fuera del
enlace público y el arranque que rechaza el secreto de fábrica. Pruebas puras (sin base de datos).
"""
import asyncio
import os

import jwt
import pytest
from fastapi import HTTPException
from starlette.requests import Request

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from app import config as modulo_config  # noqa: E402
from app.config import config  # noqa: E402
from app.modelos import Usuario  # noqa: E402
from app.seguridad import crear_token, hashear_clave, huella_clave, sesion_vigente  # noqa: E402
from app.servicios import limites_ingreso as li  # noqa: E402


@pytest.fixture(autouse=True)
def _limpio():
    li.LIMITES.vaciar()
    yield
    li.LIMITES.vaciar()


def _usuario(clave: str = "una clave larga", activo: bool = True) -> Usuario:
    return Usuario(id=7, nombre_usuario="rquispe", nombre_completo="R. Quispe", rol="asesor", activo=activo,
                   clave_hash=hashear_clave(clave))


def _carga(token: str) -> dict:
    return jwt.decode(token, config.jwt_secret, algorithms=["HS256"])


def _peticion(par: str, reenviado: str = "") -> Request:
    cabeceras = [(b"x-forwarded-for", reenviado.encode())] if reenviado else []
    return Request({"type": "http", "method": "POST", "path": "/api/auth/login", "headers": cabeceras,
                    "client": (par, 5173)})


# --- AD-03: cambiar la clave cierra las sesiones anteriores --------------------------------------------------------


def test_la_sesion_lleva_la_huella_de_la_clave_y_muere_al_cambiarla():
    u = _usuario()
    carga = _carga(crear_token(u))
    assert carga["cv"] == huella_clave(u) and sesion_vigente(carga, u)
    u.clave_hash = hashear_clave("otra clave larga")      # la propia o el restablecimiento del administrador
    assert not sesion_vigente(carga, u)
    assert sesion_vigente(_carga(crear_token(u)), u)       # la sesión nueva que devuelve el cambio sí vale


def test_la_sesion_de_antes_de_la_huella_vale_y_la_cuenta_inactiva_no():
    u = _usuario()
    vieja = {k: v for k, v in _carga(crear_token(u)).items() if k != "cv"}
    assert sesion_vigente(vieja, u)                        # publicar esto no saca a nadie de su sesión
    assert not sesion_vigente(_carga(crear_token(u)), _usuario(activo=False))
    assert not sesion_vigente(_carga(crear_token(u)), None)


def test_la_huella_no_es_el_hash_ni_se_repite_entre_cuentas():
    a, b = _usuario("misma clave larga"), _usuario("misma clave larga")
    assert huella_clave(a) != huella_clave(b)              # la sal de cada hash
    assert huella_clave(a) not in a.clave_hash and len(huella_clave(a)) == 16


# --- AD-01 y AD-02: límites de intentos ----------------------------------------------------------------------------


def test_cinco_fallos_por_conexion_y_usuario_bloquean_solo_a_esa_pareja():
    for _ in range(li.FALLOS_POR_USUARIO[0]):
        li.antes_de_ingresar("1.2.3.4", "rquispe")
        li.ingreso_fallido("1.2.3.4", "rquispe")
    with pytest.raises(HTTPException) as e:
        li.antes_de_ingresar("1.2.3.4", "rquispe")
    assert e.value.status_code == 429 and e.value.headers["Retry-After"] == "900"
    li.antes_de_ingresar("1.2.3.4", "otra")                # otro usuario desde la misma conexión
    li.antes_de_ingresar("5.6.7.8", "rquispe")             # la persona desde su conexión: nadie la deja fuera


def test_treinta_fallos_desde_una_conexion_la_bloquean_con_cualquier_usuario():
    for i in range(li.FALLOS_POR_CONEXION[0]):
        li.ingreso_fallido("1.2.3.4", f"u{i}")
    with pytest.raises(HTTPException):
        li.antes_de_ingresar("1.2.3.4", "nueva")
    li.antes_de_ingresar("5.6.7.8", "nueva")


def test_el_bloqueo_se_mira_antes_que_la_clave():
    from app.api.auth import Credenciales, iniciar_sesion

    for _ in range(li.FALLOS_POR_USUARIO[0]):
        li.ingreso_fallido("200.1.2.3", "rquispe")
    # Sin base de datos: si llegara a buscar la cuenta, fallaría con otra cosa que un 429.
    with pytest.raises(HTTPException) as e:
        asyncio.run(iniciar_sesion(Credenciales(usuario=" RQuispe ", clave="x"),
                                   _peticion("127.0.0.1", "200.1.2.3"), sesion=None))
    assert e.value.status_code == 429


def test_la_conexion_es_la_ip_real_tras_el_proxy():
    assert li.conexion(_peticion("127.0.0.1", "8.8.8.8, 200.1.2.3")) == "200.1.2.3"
    assert li.conexion(_peticion("200.1.2.3", "9.9.9.9")) == "200.1.2.3"   # de fuera, la cabecera no se cree


def test_olvide_mi_clave_cinco_por_conexion_y_hora():
    for _ in range(li.AVISOS_DE_CLAVE[0]):
        li.aviso_de_clave("1.2.3.4")
    with pytest.raises(HTTPException) as e:
        li.aviso_de_clave("1.2.3.4")
    assert e.value.status_code == 429
    li.aviso_de_clave("5.6.7.8")


# --- AD-04 y AD-05: el esquema y el secreto -------------------------------------------------------------------------


def test_el_esquema_de_la_api_no_se_sirve_por_omision():
    from app.main import app

    assert config.documentacion_api is False
    assert app.docs_url is None and app.redoc_url is None and app.openapi_url is None
    assert not {"/docs", "/redoc", "/openapi.json"} & {getattr(r, "path", "") for r in app.routes}


@pytest.mark.parametrize("secreto", ["", "  ", "cambiar-en-produccion", "cambia-esto"])
def test_el_secreto_de_fabrica_no_arranca(monkeypatch, secreto):
    monkeypatch.setattr(config, "jwt_secret", secreto)
    assert modulo_config.secreto_de_fabrica()
    from app.main import app, ciclo_de_vida

    async def arrancar():
        async with ciclo_de_vida(app):
            pass

    with pytest.raises(RuntimeError, match="JWT_SECRET"):
        asyncio.run(arrancar())


def test_un_secreto_propio_si_arranca(monkeypatch):
    monkeypatch.setattr(config, "jwt_secret", "a" * 64)
    assert not modulo_config.secreto_de_fabrica()
