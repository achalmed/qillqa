"""Tokens de los studios (2026-11-17, seguridad.py §tokens de los studios, api/tokens_studios.py): un studio habla con
Yachay a nombre de su dueño, solo en `/api/inteligencia/*`; vence, se revoca, cae con la clave y con la cuenta, y en el
resto de la API (Qillqa, otros módulos) es una sesión inválida. Sin base de datos: la sesión es un doble."""

import asyncio
import os
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials
from pydantic import ValidationError

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from app import seguridad as seg  # noqa: E402
from app.api import tokens_studios as api  # noqa: E402
from app.modelos import TokenStudio, Usuario  # noqa: E402


def _persona(**resto) -> Usuario:
    datos = dict(id=9, nombre_usuario="asesora", nombre_completo="Asesora Prueba", clave_hash="hash-1", rol="asesor",
                 activo=True, debe_cambiar_clave=False, datos_completos_en=datetime.now(timezone.utc))
    datos.update(resto)
    return Usuario(**datos)


def _emitido(usuario: Usuario | None = None, **resto):
    usuario = usuario or _persona()
    token = seg.nuevo_token_studio()
    ahora = datetime.now(timezone.utc)
    datos = dict(id=4, usuario_id=usuario.id, nombre="Biblioteca Studio", alcance="yachay", escritura=True,
                 huella=seg.huella_token_studio(token), prefijo=token[:10], cv=seg.huella_clave(usuario), usos=0,
                 creado_en=ahora, vence_en=ahora + timedelta(days=365))
    datos.update(resto)
    return token, TokenStudio(**datos), usuario


class _Sesion:
    """Lo justo de AsyncSession para `_usuario_de_studio`: devuelve la fila solo si se busca por su huella."""

    def __init__(self, fila, usuario):
        self.fila, self.usuario, self.commits, self.consultas = fila, usuario, 0, []

    async def execute(self, consulta):
        self.consultas.append(consulta)
        buscada = consulta.compile().params.get("huella_1")
        return SimpleNamespace(scalar_one_or_none=lambda: self.fila if self.fila and buscada == self.fila.huella else None)

    async def get(self, _modelo, _id):
        return self.usuario

    async def commit(self):
        self.commits += 1


def _peticion(metodo="GET", ruta="/api/inteligencia/cambios"):
    return SimpleNamespace(method=metodo, url=SimpleNamespace(path=ruta))


def _usar(token, sesion, **peticion):
    cred = HTTPAuthorizationCredentials(scheme="Bearer", credentials=token) if token is not None else None
    return asyncio.run(seg._usuario_de_studio(_peticion(**peticion), cred, sesion))


# --- el token -------------------------------------------------------------------------------------------------
def test_el_token_es_largo_tiene_prefijo_y_la_base_guarda_su_huella():
    token = seg.nuevo_token_studio()
    assert token.startswith("qst_") and len(token) >= 40 and seg.es_token_studio(token)
    assert seg.huella_token_studio(token) != token and len(seg.huella_token_studio(token)) == 64
    assert seg.nuevo_token_studio() != token
    # Una sesión de la web (un JWT) no es un token de studio: sigue su camino de siempre.
    assert not seg.es_token_studio(seg.crear_token(_persona()))


def test_vale_en_yachay_a_nombre_de_su_dueno_y_anota_el_uso():
    token, fila, usuario = _emitido()
    sesion = _Sesion(fila, usuario)
    assert _usar(token, sesion) is usuario
    assert _usar(token, sesion, metodo="PATCH", ruta="/api/inteligencia/lector/resaltados/3") is usuario
    assert fila.usos == 2 and fila.ultimo_uso is not None and sesion.commits == 2


@pytest.mark.parametrize("ruta", ["/api/documentos", "/api/cuenta/tokens-studios", "/api/tareas/1", "/api/inteligenciaX"])
def test_fuera_de_yachay_no_abre_nada(ruta):
    token, fila, usuario = _emitido()
    with pytest.raises(HTTPException) as e:
        _usar(token, _Sesion(fila, usuario), ruta=ruta)
    assert e.value.status_code == 403


@pytest.mark.parametrize("ruta", ["/api/fototeca/subir", "/api/fototeca/existen"])
def test_el_de_la_mediateca_sube_fotos(ruta):
    token, fila, usuario = _emitido(alcance="mediateca", nombre="iPhone")
    assert _usar(token, _Sesion(fila, usuario), metodo="POST", ruta=ruta) is usuario


@pytest.mark.parametrize("ruta", ["/api/fototeca", "/api/fototeca/12/original", "/api/fototeca/lote",
                                  "/api/fototeca/subirX", "/api/inteligencia/fichas"])
def test_el_de_la_mediateca_no_lee_ni_toca_otra_cosa(ruta):
    token, fila, usuario = _emitido(alcance="mediateca")
    with pytest.raises(HTTPException) as e:
        _usar(token, _Sesion(fila, usuario), ruta=ruta)
    assert e.value.status_code == 403 and "subir fotos" in e.value.detail


def test_de_solo_lectura_no_escribe():
    token, fila, usuario = _emitido(escritura=False)
    assert _usar(token, _Sesion(fila, usuario)) is usuario
    with pytest.raises(HTTPException) as e:
        _usar(token, _Sesion(fila, usuario), metodo="POST", ruta="/api/inteligencia/fichas")
    assert e.value.status_code == 403


@pytest.mark.parametrize("cambio", [
    {"revocado_en": datetime.now(timezone.utc)},
    {"vence_en": datetime.now(timezone.utc) - timedelta(minutes=1)},
])
def test_revocado_o_vencido_es_401(cambio):
    token, fila, usuario = _emitido(**cambio)
    with pytest.raises(HTTPException) as e:
        _usar(token, _Sesion(fila, usuario))
    assert e.value.status_code == 401


def test_un_token_que_no_existe_es_401():
    token, fila, usuario = _emitido()
    with pytest.raises(HTTPException) as e:
        _usar(seg.nuevo_token_studio(), _Sesion(fila, usuario))
    assert e.value.status_code == 401


@pytest.mark.parametrize("cuenta", [{"activo": False}, {"debe_cambiar_clave": True}])
def test_cuenta_desactivada_o_con_clave_temporal_es_401(cuenta):
    token, fila, _ = _emitido()
    with pytest.raises(HTTPException) as e:
        _usar(token, _Sesion(fila, _persona(**cuenta)))
    assert e.value.status_code == 401


def test_cambiar_la_clave_revoca_los_tokens():
    token, fila, usuario = _emitido()
    usuario.clave_hash = "hash-2"     # la cambió ella o la restableció el administrador
    with pytest.raises(HTTPException) as e:
        _usar(token, _Sesion(fila, usuario))
    assert e.value.status_code == 401


def test_sin_token_de_studio_sigue_el_camino_de_la_sesion():
    _, fila, usuario = _emitido()
    sesion = _Sesion(fila, usuario)
    assert _usar(None, sesion) is None
    assert _usar(seg.crear_token(usuario), sesion) is None
    assert sesion.consultas == []      # ni siquiera se buscó


def test_un_token_de_studio_es_sesion_invalida_en_el_resto_de_la_api():
    token, fila, usuario = _emitido()
    cred = HTTPAuthorizationCredentials(scheme="Bearer", credentials=token)
    with pytest.raises(HTTPException) as e:
        asyncio.run(seg.usuario_autenticado(_peticion(), cred, _Sesion(fila, usuario)))
    assert e.value.status_code == 401


def test_qillqa_conecta_el_marcador_de_tiqsi_al_que_acepta_el_token():
    from tiqsi import puertos

    from app.plataforma import anfitrion

    assert anfitrion.dependencias[puertos.usuario_actual] is seg.usuario_o_studio
    # El administrador de los módulos sigue pidiendo sesión: un token de studio nunca administra.
    assert anfitrion.dependencias[puertos.solo_administrador] is seg.solo_administrador


# --- la pantalla de la cuenta ---------------------------------------------------------------------------------
def test_lo_que_se_pide_al_emitir_tiene_topes():
    assert api.NuevoToken().dias == seg.DIAS_STUDIO
    with pytest.raises(ValidationError):
        api.NuevoToken(dias=seg.DIAS_STUDIO_MAX + 1)
    with pytest.raises(ValidationError):
        api.NuevoToken(dias=0)


def test_la_vista_nunca_lleva_el_token_ni_su_huella():
    _, fila, _ = _emitido()
    vista = api._vista(fila, datetime.now(timezone.utc))
    assert vista["estado"] == "vigente" and vista["prefijo"] == fila.prefijo
    assert "token" not in vista and "huella" not in vista and "cv" not in vista
