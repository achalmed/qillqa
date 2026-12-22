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


@pytest.mark.parametrize("ruta", ["/api/fototeca/subir", "/api/fototeca/existen", "/api/fototeca/privadas/subir",
                                  "/api/fototeca/privadas/existen"])
def test_el_de_la_mediateca_sube_fotos(ruta):
    token, fila, usuario = _emitido(alcance="mediateca", nombre="iPhone")
    assert _usar(token, _Sesion(fila, usuario), metodo="POST", ruta=ruta) is usuario


@pytest.mark.parametrize("ruta", ["/api/fototeca", "/api/fototeca/12/original", "/api/fototeca/lote",
                                  "/api/fototeca/subirX", "/api/inteligencia/fichas", "/api/fototeca/privadas",
                                  "/api/fototeca/privadas/3/original", "/api/fototeca/privadas/3/miniatura",
                                  "/api/fototeca/privadas/3/enlace-video", "/api/fototeca/privadas/al-equipo",
                                  "/api/fototeca/privadas/eliminar", "/api/fototeca/privadas/borrar"])
def test_el_de_la_mediateca_no_lee_ni_toca_otra_cosa(ruta):
    token, fila, usuario = _emitido(alcance="mediateca")
    with pytest.raises(HTTPException) as e:
        _usar(token, _Sesion(fila, usuario), ruta=ruta)
    assert e.value.status_code == 403 and "subir fotos" in e.value.detail


def test_el_del_escaner_solo_deja_escaneos():
    token, fila, usuario = _emitido(alcance="escaner", nombre="Teléfono")
    assert _usar(token, _Sesion(fila, usuario), metodo="POST", ruta="/api/entradas/escaneos/subir") is usuario


@pytest.mark.parametrize("ruta", ["/api/entradas/escaneos", "/api/entradas/escaneos/3", "/api/entradas/escaneos/3/analizar",
                                  "/api/entradas/escaneos/subirX", "/api/entradas", "/api/entradas/12", "/api/entradas/analizar",
                                  "/api/fototeca/subir", "/api/inteligencia/fichas", "/api/documentos",
                                  "/api/cuenta/tokens-studios/codigo"])
def test_el_del_escaner_no_lista_ni_abre_ni_registra(ruta):
    token, fila, usuario = _emitido(alcance="escaner")
    with pytest.raises(HTTPException) as e:
        _usar(token, _Sesion(fila, usuario), ruta=ruta)
    assert e.value.status_code == 403 and "escaneos por revisar" in e.value.detail


@pytest.mark.parametrize("metodo, ruta", [("GET", "/api/semanas/recorrido"), ("POST", "/api/fototeca/subir")])
def test_el_del_recorrido_lee_los_tramos_y_sube_las_fotos(metodo, ruta):
    token, fila, usuario = _emitido(alcance="recorrido", nombre="Teléfono")
    assert _usar(token, _Sesion(fila, usuario), metodo=metodo, ruta=ruta) is usuario


@pytest.mark.parametrize("ruta", ["/api/semanas", "/api/semanas/3", "/api/semanas/3/fotos-subir", "/api/semanas/recorridoX",
                                  "/api/fototeca", "/api/fototeca/existen", "/api/fototeca/12/original", "/api/fototeca/lote",
                                  "/api/fototeca/subirX", "/api/fototeca/privadas/subir", "/api/fototeca/privadas", "/api/entradas/escaneos/subir", "/api/agenda/eventos",
                                  "/api/inteligencia/fichas", "/api/documentos", "/api/cuenta/tokens-studios/codigo"])
def test_el_del_recorrido_no_abre_nada_mas(ruta):
    for metodo in ("GET", "POST", "DELETE"):
        token, fila, usuario = _emitido(alcance="recorrido")
        with pytest.raises(HTTPException) as e:
            _usar(token, _Sesion(fila, usuario), metodo=metodo, ruta=ruta)
        assert e.value.status_code == 403 and "recorrido" in e.value.detail


def test_el_del_widget_lee_el_resumen_del_dia():
    token, fila, usuario = _emitido(alcance="hoy", nombre="Teléfono", escritura=False)
    assert _usar(token, _Sesion(fila, usuario), ruta="/api/telefono/hoy") is usuario


@pytest.mark.parametrize("ruta", ["/api/telefono", "/api/telefono/hoyX", "/api/documentos", "/api/documentos/3", "/api/entradas",
                                  "/api/agenda/hoy", "/api/agenda/eventos", "/api/tareas/resumen", "/api/notificaciones",
                                  "/api/entradas/escaneos/subir", "/api/semanas/recorrido", "/api/fototeca/subir",
                                  "/api/inteligencia/fichas", "/api/cuenta/tokens-studios/codigo"])
def test_el_del_widget_no_abre_nada_mas(ruta):
    for metodo in ("GET", "POST", "DELETE"):
        token, fila, usuario = _emitido(alcance="hoy", escritura=False)
        with pytest.raises(HTTPException) as e:
            _usar(token, _Sesion(fila, usuario), metodo=metodo, ruta=ruta)
        assert e.value.status_code == 403 and "resumen del día" in e.value.detail


def test_el_del_widget_no_escribe_ni_en_su_ruta():
    token, fila, usuario = _emitido(alcance="hoy", escritura=False)
    with pytest.raises(HTTPException) as e:
        _usar(token, _Sesion(fila, usuario), metodo="POST", ruta="/api/telefono/hoy")
    assert e.value.status_code == 403


REUNION = "/api/reuniones/0b0e7c1a-5d2f-4c3b-9a8e-7f6d5c4b3a21"


@pytest.mark.parametrize("metodo, ruta", [("GET", "/api/reuniones/aviso"), ("PUT", REUNION), ("PUT", f"{REUNION}/trozos/12"),
                                          ("POST", f"{REUNION}/fin"), ("POST", f"{REUNION}/cerrar")])
def test_el_de_la_grabadora_abre_y_envia_una_reunion(metodo, ruta):
    token, fila, usuario = _emitido(alcance="grabadora", nombre="Teléfono")
    assert _usar(token, _Sesion(fila, usuario), metodo=metodo, ruta=ruta) is usuario


@pytest.mark.parametrize("metodo, ruta", [
    ("GET", "/api/reuniones"), ("GET", REUNION), ("GET", f"{REUNION}/audio"), ("HEAD", f"{REUNION}/audio"),   # ni listar, ni leer, ni oír
    ("PATCH", REUNION), ("DELETE", REUNION), ("POST", f"{REUNION}/transcribir"), ("POST", REUNION),
    ("GET", f"{REUNION}/trozos/1"), ("PUT", f"{REUNION}/trozos/1/x"), ("PUT", "/api/reuniones"), ("PUT", "/api/reuniones/"),
    ("PUT", f"{REUNION}/fin"), ("PUT", f"{REUNION}/audio"), ("POST", "/api/reuniones/aviso"),
    ("POST", "/api/entradas/escaneos/subir"), ("POST", "/api/fototeca/subir"), ("GET", "/api/telefono/hoy"), ("GET", "/api/documentos"),
    ("GET", "/api/inteligencia/fichas"), ("POST", "/api/cuenta/tokens-studios/codigo")])
def test_el_de_la_grabadora_no_abre_nada_mas(metodo, ruta):
    token, fila, usuario = _emitido(alcance="grabadora")
    with pytest.raises(HTTPException) as e:
        _usar(token, _Sesion(fila, usuario), metodo=metodo, ruta=ruta)
    assert e.value.status_code == 403 and "reuniones que graba" in e.value.detail


@pytest.mark.parametrize("metodo, ruta", [("GET", "/api/fototeca/celular/ordenes"), ("POST", "/api/fototeca/celular/ordenes/hechas"),
                                          ("GET", "/api/fototeca/celular/ordenes/41/archivo")])
def test_el_de_la_galeria_lee_lo_pedido_y_dice_que_hizo(metodo, ruta):
    token, fila, usuario = _emitido(alcance="galeria", nombre="Teléfono")
    assert _usar(token, _Sesion(fila, usuario), metodo=metodo, ruta=ruta) is usuario
    for otro in ("yachay", "mediateca", "escaner", "recorrido", "hoy", "grabadora"):
        token, fila, usuario = _emitido(alcance=otro)
        with pytest.raises(HTTPException) as e:
            _usar(token, _Sesion(fila, usuario), metodo=metodo, ruta=ruta)
        assert e.value.status_code == 403


@pytest.mark.parametrize("metodo, ruta", [
    ("GET", "/api/fototeca"), ("GET", "/api/fototeca/celular"), ("PATCH", "/api/fototeca/celular"), ("POST", "/api/fototeca/celular/eliminar"),
    ("DELETE", "/api/fototeca/celular/pendientes"), ("GET", "/api/fototeca/12"), ("DELETE", "/api/fototeca/12"), ("PATCH", "/api/fototeca/lote"),
    ("POST", "/api/fototeca/subir"), ("GET", "/api/fototeca/celular/ordenes/hechas"), ("GET", "/api/documentos"),
    ("GET", "/api/fototeca/12/original"), ("GET", "/api/fototeca/celular/copias"), ("POST", "/api/fototeca/celular/copias"),
    ("DELETE", "/api/fototeca/celular/ordenes/41/archivo"), ("GET", "/api/fototeca/celular/ordenes/41/archivo/x"),
    ("GET", "/api/fototeca/celular/ordenes/41/hechas")])
def test_el_de_la_galeria_no_abre_nada_mas(metodo, ruta):
    token, fila, usuario = _emitido(alcance="galeria")
    with pytest.raises(HTTPException) as e:
        _usar(token, _Sesion(fila, usuario), metodo=metodo, ruta=ruta)
    assert e.value.status_code == 403 and "galería del teléfono" in e.value.detail


def test_los_otros_tokens_no_envian_reuniones():
    for alcance in ("yachay", "mediateca", "escaner", "recorrido", "hoy", "galeria"):
        token, fila, usuario = _emitido(alcance=alcance)
        with pytest.raises(HTTPException) as e:
            _usar(token, _Sesion(fila, usuario), metodo="PUT", ruta=REUNION)
        assert e.value.status_code == 403


def test_los_otros_tokens_no_leen_el_resumen_del_dia():
    for alcance in ("yachay", "mediateca", "escaner", "recorrido", "grabadora"):
        token, fila, usuario = _emitido(alcance=alcance)
        with pytest.raises(HTTPException) as e:
            _usar(token, _Sesion(fila, usuario), ruta="/api/telefono/hoy")
        assert e.value.status_code == 403


def test_el_de_las_llamadas_lee_quien_es_cada_telefono():
    token, fila, usuario = _emitido(alcance="llamadas", nombre="Teléfono", escritura=False)
    assert _usar(token, _Sesion(fila, usuario), ruta="/api/telefono/directorio") is usuario


@pytest.mark.parametrize("ruta", ["/api/telefono/directorio/3", "/api/telefono/directorioX", "/api/telefono/hoy", "/api/telefono",
                                  "/api/directorio/personas", "/api/directorio/personas/3", "/api/directorio/exportar",
                                  "/api/directorio/instituciones", "/api/reuniones/aviso", "/api/fototeca/existen",
                                  "/api/inteligencia/fichas", "/api/cuenta/tokens-studios/codigo"])
def test_el_de_las_llamadas_no_abre_nada_mas(ruta):
    for metodo in ("GET", "POST", "PUT", "DELETE"):
        token, fila, usuario = _emitido(alcance="llamadas", escritura=False)
        with pytest.raises(HTTPException) as e:
            _usar(token, _Sesion(fila, usuario), metodo=metodo, ruta=ruta)
        assert e.value.status_code == 403 and "quién es cada teléfono" in e.value.detail


def test_el_de_las_llamadas_no_escribe_ni_en_su_ruta():
    for metodo in ("POST", "PUT", "PATCH", "DELETE"):
        token, fila, usuario = _emitido(alcance="llamadas", escritura=False)
        with pytest.raises(HTTPException) as e:
            _usar(token, _Sesion(fila, usuario), metodo=metodo, ruta="/api/telefono/directorio")
        assert e.value.status_code == 403


def test_los_otros_tokens_no_leen_el_directorio_del_telefono():
    for alcance in set(seg.ALCANCES_STUDIO) - {"llamadas"}:
        token, fila, usuario = _emitido(alcance=alcance)
        with pytest.raises(HTTPException) as e:
            _usar(token, _Sesion(fila, usuario), ruta="/api/telefono/directorio")
        assert e.value.status_code == 403


def test_los_otros_tokens_no_leen_el_recorrido():
    for alcance in ("yachay", "mediateca", "escaner"):
        token, fila, usuario = _emitido(alcance=alcance)
        with pytest.raises(HTTPException) as e:
            _usar(token, _Sesion(fila, usuario), ruta="/api/semanas/recorrido")
        assert e.value.status_code == 403


def test_los_otros_tokens_no_dejan_escaneos():
    for alcance in ("yachay", "mediateca", "recorrido"):
        token, fila, usuario = _emitido(alcance=alcance)
        with pytest.raises(HTTPException) as e:
            _usar(token, _Sesion(fila, usuario), metodo="POST", ruta="/api/entradas/escaneos/subir")
        assert e.value.status_code == 403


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


# --- el código del teléfono (2026-12-21) ----------------------------------------------------------------------
class _SesionCanje:
    """Lo justo de AsyncSession para `canjear`: la cuenta, sus tokens vigentes y lo que se agrega."""

    def __init__(self, usuario, vigentes=()):
        self.usuario, self.vigentes, self.agregados, self.commits = usuario, list(vigentes), [], 0

    async def get(self, _modelo, _id):
        return self.usuario if self.usuario is not None and self.usuario.id == _id else None

    async def execute(self, _consulta):
        return SimpleNamespace(scalars=lambda: SimpleNamespace(all=lambda: self.vigentes))

    def add(self, fila):
        self.agregados.append(fila)

    async def flush(self):
        pass

    async def commit(self):
        self.commits += 1


def _canjear(codigo, sesion):
    return asyncio.run(api.canjear(api.Canje(codigo=codigo, nombre="A57"), sesion))


def _codigo(usuario, alcance="escaner"):
    return asyncio.run(api.pedir_codigo(api.PedirCodigo(alcance=alcance), usuario))["codigo"]


def test_el_codigo_se_cambia_una_sola_vez_por_un_token_del_escaner():
    usuario = _persona()
    sesion = _SesionCanje(usuario)
    codigo = _codigo(usuario)
    r = _canjear(codigo, sesion)
    fila = next(x for x in sesion.agregados if isinstance(x, TokenStudio))
    assert r["alcance"] == fila.alcance == "escaner" and r["cuenta"] == usuario.id and sesion.commits == 1
    assert fila.huella == seg.huella_token_studio(r["token"]) and fila.cv == seg.huella_clave(usuario)
    assert codigo not in api._CODIGOS                 # en memoria, solo su huella
    with pytest.raises(HTTPException) as e:
        _canjear(codigo, sesion)
    assert e.value.status_code == 401


@pytest.mark.parametrize("alcance, dias", [("escaner", seg.DIAS_STUDIO), ("recorrido", 21), ("hoy", seg.DIAS_STUDIO),
                                           ("grabadora", seg.DIAS_STUDIO), ("galeria", seg.DIAS_STUDIO),
                                           ("llamadas", seg.DIAS_STUDIO)])
def test_cada_funcion_del_telefono_dura_lo_suyo(alcance, dias):
    usuario = _persona()
    sesion = _SesionCanje(usuario)
    assert _canjear(_codigo(usuario, alcance), sesion)["alcance"] == alcance
    fila = next(x for x in sesion.agregados if isinstance(x, TokenStudio))
    assert fila.vence_en - fila.creado_en == timedelta(days=dias)
    assert fila.escritura is (alcance not in ("hoy", "llamadas"))      # el del widget y el de las llamadas solo leen


def test_los_codigos_de_dos_funciones_no_se_pisan():
    usuario = _persona()
    uno, otro = _codigo(usuario, "escaner"), _codigo(usuario, "recorrido")
    assert _canjear(uno, _SesionCanje(usuario))["alcance"] == "escaner"
    assert _canjear(otro, _SesionCanje(usuario))["alcance"] == "recorrido"


def test_un_codigo_vencido_inventado_o_reemplazado_no_vale():
    usuario = _persona()
    viejo = api.nuevo_codigo(usuario, "escaner", datetime.now(timezone.utc) - timedelta(seconds=api.SEGUNDOS_CODIGO + 1))
    primero = _codigo(usuario)
    _codigo(usuario)
    for codigo in (viejo, primero, "x" * 43):
        with pytest.raises(HTTPException) as e:
            _canjear(codigo, _SesionCanje(usuario))
        assert e.value.status_code == 401


@pytest.mark.parametrize("cambio", [{"activo": False}, {"debe_cambiar_clave": True}, {"clave_hash": "hash-2"}])
def test_el_codigo_cae_con_la_cuenta_o_con_la_clave(cambio):
    codigo = _codigo(_persona())
    with pytest.raises(HTTPException) as e:
        _canjear(codigo, _SesionCanje(_persona(**cambio)))
    assert e.value.status_code == 401


def test_solo_el_alcance_del_telefono_va_por_codigo_y_no_se_emite_a_mano():
    with pytest.raises(HTTPException) as e:
        asyncio.run(api.pedir_codigo(api.PedirCodigo(alcance="mediateca"), _persona()))
    assert e.value.status_code == 422
    for alcance in seg.ALCANCES_TELEFONO:
        with pytest.raises(HTTPException) as e:
            asyncio.run(api.crear(api.NuevoToken(alcance=alcance), _persona(), _SesionCanje(_persona())))
        assert e.value.status_code == 422


def test_un_telefono_mas_revoca_el_mas_viejo():
    usuario = _persona()
    vigentes = [_emitido(usuario, id=i, alcance="escaner")[1] for i in (9, 8, 7)]    # el más nuevo primero
    _canjear(_codigo(usuario), _SesionCanje(usuario, vigentes))
    assert [v.revocado_en is None for v in vigentes] == [True, True, False]


def test_desde_telegram_no_se_pide_el_codigo():
    assert seg.vedado_en_telegram("/api/cuenta/tokens-studios/codigo", "POST")
