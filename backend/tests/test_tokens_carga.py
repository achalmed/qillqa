"""Tokens de carga (2026-10-28, seguridad.py §tokens de carga, api/tokens_carga.py): un script carga el Directorio
sin usuario ni clave, el token vence y se revoca, y fuera de `/api/directorio` no abre nada. Sin base de datos: la
sesión es un doble que guarda lo que se le pide."""

import asyncio
import os
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import jwt
import pytest
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials
from pydantic import ValidationError

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from app import seguridad as seg  # noqa: E402
from app.config import config  # noqa: E402
from app.modelos import TokenCarga, Usuario, UsoTokenCarga  # noqa: E402


def _admin(**resto) -> Usuario:
    return Usuario(id=7, nombre_usuario="admin", nombre_completo="Admin Prueba", clave_hash="x", rol="administrador",
                   activo=True, debe_cambiar_clave=False, datos_completos_en=datetime.now(timezone.utc), **resto)


def _ficha(fila: TokenCarga | None = None, usuario: Usuario | None = None):
    """Un token firmado y la fila que lo respalda (vigente, de alcance «directorio»)."""
    ahora = datetime.now(timezone.utc)
    usuario = usuario or _admin()
    fila = fila or TokenCarga(id=3, jti="jti-de-prueba", usuario_id=usuario.id, alcance="directorio", usos=0,
                              creado_en=ahora, vence_en=ahora + timedelta(hours=8))
    return seg.crear_token_carga(usuario, fila.jti, fila.alcance, fila.vence_en), fila, usuario


class _Sesion:
    """Lo justo de AsyncSession para `_usuario_de_carga`."""

    def __init__(self, fila, usuario):
        self.fila, self.usuario, self.agregados, self.commits = fila, usuario, [], 0

    async def execute(self, _consulta):
        return SimpleNamespace(scalar_one_or_none=lambda: self.fila)

    async def get(self, _modelo, _id):
        return self.usuario

    def add(self, objeto):
        self.agregados.append(objeto)

    async def commit(self):
        self.commits += 1


def _peticion(metodo="POST", ruta="/api/directorio/personas"):
    return SimpleNamespace(method=metodo, url=SimpleNamespace(path=ruta))


def _usar(token, sesion, alcance="directorio"):
    cred = HTTPAuthorizationCredentials(scheme="Bearer", credentials=token)
    return asyncio.run(seg._usuario_de_carga(_peticion(), cred, sesion, alcance))


# --- el token -----------------------------------------------------------------------------------------
def test_el_token_de_carga_se_lee_y_el_de_sesion_sigue_su_camino():
    token, fila, usuario = _ficha()
    carga = seg.leer_token_carga(token)
    assert carga["sub"] == "7" and carga["alcance"] == "directorio" and carga["jti"] == fila.jti
    # Un token de sesión no trae audiencia: `None`, y lo atiende `usuario_actual` como siempre.
    assert seg.leer_token_carga(seg.crear_token(usuario)) is None


def test_vencido_o_con_otra_firma_es_401():
    _, fila, usuario = _ficha()
    vencido = seg.crear_token_carga(usuario, fila.jti, "directorio", datetime.now(timezone.utc) - timedelta(minutes=1))
    with pytest.raises(HTTPException) as e:
        seg.leer_token_carga(vencido)
    assert e.value.status_code == 401
    ajeno = jwt.encode({"sub": "7", "aud": seg.AUDIENCIA_CARGA, "jti": "x",
                        "exp": datetime.now(timezone.utc) + timedelta(hours=1)}, "otro-secreto-de-32-bytes-o-mas!!", algorithm="HS256")
    with pytest.raises(HTTPException):
        seg.leer_token_carga(ajeno)


def test_las_horas_tienen_tope():
    from app.api.tokens_carga import NuevoToken

    assert NuevoToken().horas == seg.HORAS_CARGA == 8
    with pytest.raises(ValidationError):
        NuevoToken(horas=seg.HORAS_CARGA_MAX + 1)
    with pytest.raises(ValidationError):
        NuevoToken(horas=0)


# --- usarlo, vencerlo, revocarlo ----------------------------------------------------------------------
def test_un_token_vigente_entra_y_queda_anotado():
    token, fila, usuario = _ficha()
    sesion = _Sesion(fila, usuario)
    assert _usar(token, sesion) is usuario
    assert fila.usos == 1 and fila.ultimo_uso is not None and sesion.commits == 1
    (uso,) = sesion.agregados
    assert isinstance(uso, UsoTokenCarga) and (uso.metodo, uso.ruta) == ("POST", "/api/directorio/personas")


def test_revocado_vencido_o_de_otro_alcance_no_entra():
    for cambio in ({"revocado_en": datetime.now(timezone.utc)},
                   {"vence_en": datetime.now(timezone.utc) - timedelta(seconds=1)},   # la base manda aunque el JWT siga vivo
                   {"alcance": "documentos"}):
        token, fila, usuario = _ficha()
        for campo, valor in cambio.items():
            setattr(fila, campo, valor)
        sesion = _Sesion(fila, usuario)
        with pytest.raises(HTTPException) as e:
            _usar(token, sesion)
        assert e.value.status_code == 401 and fila.usos == 0 and not sesion.agregados, cambio


def test_token_borrado_de_la_base_no_entra():
    token, _, usuario = _ficha()
    with pytest.raises(HTTPException):
        _usar(token, _Sesion(None, usuario))


def test_el_alcance_lo_pide_la_ruta():
    token, fila, usuario = _ficha()
    with pytest.raises(HTTPException):
        _usar(token, _Sesion(fila, usuario), alcance="documentos")


def test_cuenta_desactivada_o_con_clave_temporal_no_carga():
    for cambio in ({"activo": False}, {"debe_cambiar_clave": True}):
        token, fila, usuario = _ficha()
        for campo, valor in cambio.items():
            setattr(usuario, campo, valor)
        with pytest.raises(HTTPException):
            _usar(token, _Sesion(fila, usuario))


def test_sin_cabecera_o_con_sesion_no_es_de_carga():
    _, fila, usuario = _ficha()
    sesion = _Sesion(fila, usuario)
    assert asyncio.run(seg._usuario_de_carga(_peticion(), None, sesion, "directorio")) is None
    cred = HTTPAuthorizationCredentials(scheme="Bearer", credentials=seg.crear_token(usuario))
    assert asyncio.run(seg._usuario_de_carga(_peticion(), cred, sesion, "directorio")) is None
    assert not sesion.agregados


def test_las_acciones_de_administrador_siguen_el_rol_de_hoy():
    asesor = _admin()
    asesor.rol = "asesor"
    with pytest.raises(HTTPException) as e:
        asyncio.run(seg.administrador_o_carga(asesor))
    assert e.value.status_code == 403
    assert asyncio.run(seg.administrador_o_carga(_admin())).rol == "administrador"


# --- nada fuera del Directorio ------------------------------------------------------------------------
def test_la_sesion_comun_rechaza_un_token_de_carga():
    """`usuario_autenticado` (todo el resto de la API, el WebSocket del chat por «identidad.v1») y la
    telemetría lo rechazan antes de mirar la base: la audiencia propia basta."""
    token, _, _ = _ficha()
    cred = HTTPAuthorizationCredentials(scheme="Bearer", credentials=token)
    with pytest.raises(HTTPException) as e:
        asyncio.run(seg.usuario_autenticado(_peticion(), cred, None))
    assert e.value.status_code == 401
    with pytest.raises(jwt.InvalidAudienceError):
        jwt.decode(token, config.jwt_secret, algorithms=["HS256"])   # como lo decodifica api/uso.py

    from app.api.uso import Lote, _usuario_del_lote

    peticion = SimpleNamespace(headers={"authorization": f"Bearer {token}"})
    assert asyncio.run(_usuario_del_lote(peticion, Lote(), None)) is None


def test_solo_el_directorio_acepta_tokens_de_carga():
    """Toda ruta que acepta un token de carga está bajo /api/directorio, y toda ruta del Directorio lo acepta
    (ninguna se quedó con la sesión sola por descuido). Crear y revocar tokens, solo con sesión."""
    from fastapi.routing import APIRoute

    from app.main import app
    from tests.linea_base import _dependencias

    de_carga = {"usuario_o_carga", "administrador_o_carga"}
    for r in app.routes:
        if not isinstance(r, APIRoute):
            continue
        deps = _dependencias(r.dependant, set())
        if r.path.startswith("/api/directorio/"):
            assert deps & de_carga, r.path
        else:
            assert not deps & de_carga, f"{r.path} acepta tokens de carga"
        if r.path.startswith("/api/admin/tokens-carga"):
            assert "solo_administrador" in deps, r.path
