"""El centro de control del bot (api/bot.py, servicios/centro_bot.py; 2026-11-14): solo el administrador entra, y lo que
se lee y se escribe pasa por las reglas, el chat y la agenda (sin base: el chat y la agenda son de mentira)."""
import asyncio
import os
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from app import seguridad as seg  # noqa: E402
from app.api import bot as api  # noqa: E402
from app.servicios import centro_bot as cb  # noqa: E402


def _regla(id_, evento, destino="canal:agenda", accion="publicar", activa=True, nombre="", condicion=None, texto=""):
    return SimpleNamespace(id=id_, evento=evento, destino=destino, accion=accion, activa=activa, nombre=nombre,
                           condicion=condicion or {}, texto=texto, de_fabrica="")


def _usuario(rol="administrador"):
    return SimpleNamespace(id=1, nombre_usuario="edison", rol=rol, activo=True)


# --- quién entra ---------------------------------------------------------------------------------------------------------


def test_toda_ruta_del_bot_es_solo_del_administrador():
    from fastapi.routing import APIRoute

    from app.main import app
    from tests.linea_base import _dependencias

    rutas = [r for r in app.routes if isinstance(r, APIRoute) and r.path.startswith("/api/admin/bot")]
    assert len(rutas) >= 10
    for r in rutas:
        assert "solo_administrador" in _dependencias(r.dependant, set()), r.path


def test_los_demas_reciben_403():
    for rol in ("asesor", "secretaria", "prensa", "diputado", "invitado"):
        with pytest.raises(HTTPException) as e:
            asyncio.run(seg.solo_administrador(_usuario(rol)))
        assert e.value.status_code == 403
    assert asyncio.run(seg.solo_administrador(_usuario())).rol == "administrador"


# --- lo puro -------------------------------------------------------------------------------------------------------------


def test_secciones_y_temas_de_destino():
    assert cb.seccion_de("entrada.registrada") == "Recibidos"
    assert cb.seccion_de("evento.recordatorio") == cb.seccion_de("agenda.plazos") == "Agenda"
    assert cb.seccion_de("observatorio.diario") == "Observatorio"
    assert cb.seccion_de("raro.cosa") == "Otros"
    assert cb.tema_de_destino("canal:agenda") == "agenda"
    assert cb.tema_de_destino("canal:{tema_chat}") == "según el recibido"
    assert cb.tema_de_destino("equipo") == ""


def test_el_entorno_nunca_muestra_el_valor():
    filas = cb.entorno({"TELEGRAM_TOKEN": "123:secreto", "TELEGRAM_CHAT": "  "})
    token = next(f for f in filas if f["nombre"] == "TELEGRAM_TOKEN")
    assert token["puesta"] is True and "secreto" not in str(filas)
    assert next(f for f in filas if f["nombre"] == "TELEGRAM_CHAT")["puesta"] is False


def test_avisos_ordenados_por_seccion():
    filas = [cb.fila_de_aviso(r, {"agenda": "Agenda"}, {"evento.creado": "2026-11-13T10:00:00"}) for r in
             (_regla(1, "prensa.pieza_registrada", "canal:prensa"), _regla(2, "evento.creado"), _regla(3, "entrada.registrada", "canal:{tema_chat}"),
              _regla(4, "entrada.proyecto_ley", "equipo", accion="telegram"))]
    orden = cb.ordenar_avisos(filas)
    assert [f["seccion"] for f in orden] == ["Recibidos", "Recibidos", "Agenda", "Prensa y noticias"]
    agenda = next(f for f in orden if f["id"] == 2)
    assert agenda["tema_nombre"] == "Agenda" and agenda["ultimo_evento"] == "2026-11-13T10:00:00"
    assert next(f for f in orden if f["id"] == 4)["tema_nombre"] == "Grupo de Telegram"


def test_programados_sin_inventar():
    voc = {"agenda.programacion_diaria": {"que": "x"}, "agenda.plazos": {"que": "y"}, "evento.recordatorio": {"que": "z"},
           "noticias.resumen": {"que": "Resumen de noticias", "programado": {"cuando": "cada mañana"}}}
    reglas = [_regla(1, "agenda.programacion_diaria", "canal:programacion"), _regla(2, "evento.recordatorio", activa=False)]
    lista = {p["evento"]: p for p in cb.programados(voc, reglas, {})}
    assert lista["agenda.programacion_diaria"]["activa"] and lista["agenda.programacion_diaria"]["reglas"][0]["tema"] == "programacion"
    assert not lista["evento.recordatorio"]["activa"]
    # El observatorio diario aún no existe: se muestra sin reglas ni datos; lo que declara `programado`, se suma.
    assert lista["observatorio.diario"]["existe"] is False and lista["observatorio.diario"]["reglas"] == []
    assert lista["noticias.resumen"]["cuando"] == "cada mañana"


def test_uso_de_los_temas():
    temas = [{"clave": "agenda", "archivado": False, "ultimo_mensaje_en": None},
             {"clave": "recibidos-region", "archivado": False, "ultimo_mensaje_en": None},
             {"clave": "radio", "archivado": False, "ultimo_mensaje_en": None},
             {"clave": "viejo", "archivado": True, "ultimo_mensaje_en": "2026-01-01"}]
    reglas = [_regla(1, "evento.creado"), _regla(2, "entrada.registrada", "canal:{tema_chat}"), _regla(3, "x.y", "canal:radio", activa=False)]
    uso = {t["clave"]: t for t in cb.uso_de_temas(temas, reglas)}
    assert uso["agenda"]["en_uso"] and uso["agenda"]["avisos"] == 1
    assert uso["recibidos-region"]["en_uso"]          # lo alimenta el destino según el recibido
    assert not uso["radio"]["en_uso"]                 # su regla está apagada y no tiene mensajes
    assert not uso["viejo"]["en_uso"]


def test_la_vista_sin_evento_es_la_plantilla():
    assert cb.vista_de_plantilla("Agendado: {titulo}", ["titulo"]) == "Agendado: {titulo}"
    assert cb.vista_de_plantilla("", ["titulo", "inicio"]) == "{titulo} · {inicio}"
    eventos = [SimpleNamespace(datos={"tipo": "pleno"}), SimpleNamespace(datos={"tipo": "despacho"})]
    assert cb.ultimo_que_cumple(eventos, {"tipo": ["despacho", "otro"]}).datos["tipo"] == "despacho"
    assert cb.ultimo_que_cumple(eventos, {"tipo": "medio"}) is None


# --- lectura y escritura por el chat y la agenda -------------------------------------------------------------------------


class _Chat:
    def __init__(self):
        self.control = {"pausado": False, "pausado_por": "", "pausado_en": ""}
        self.ordenes = {}

    async def bot_estado(self):
        return {"activo": True, **self.control}

    async def bot_pausar(self, pausar, por):
        self.control = {"pausado": pausar, "pausado_por": por if pausar else "", "pausado_en": "ahora" if pausar else ""}
        return self.control

    async def bot_sincronizacion(self, sentido, archivos, por, **extra):
        if sentido not in ("ninguno", "salida", "entrada", "ambos"):
            raise ValueError("Sentido desconocido")
        self.control["sincronizacion"] = {"sentido": sentido, "archivos": archivos and sentido != "ninguno", "por": por, "en": "ahora",
                                          **({"pegados": extra["pegados"]} if "pegados" in extra else {})}
        self.extra = extra
        return self.control["sincronizacion"]

    async def bot_fijar_orden(self, nombre, nivel, permitidos, negados):
        if nombre == "nada":
            raise KeyError(nombre)
        if nombre == "operaciones" and nivel == "equipo":
            raise ValueError("es de administración de fábrica")
        self.ordenes[nombre] = {"nombre": nombre, "nivel": nivel or "equipo", "permitidos": permitidos, "negados": negados}
        return self.ordenes[nombre]


    async def bot_fijar_citas(self, clave, personas):
        if clave == "nada":
            raise KeyError(clave)
        if any(p["usuario"] == "sin" for p in personas):
            raise ValueError("Sin Telegram vinculado: Sin.")
        self.citas = {clave: personas}
        return personas


class _Agenda:
    def __init__(self):
        self.ventana = {"desde": 7, "hasta": 12, "origen": "entorno"}

    async def fijar_ventana_programacion(self, desde, hasta):
        if desde is not None and desde >= hasta:
            raise ValueError("La ventana termina después de empezar.")
        self.ventana = {"desde": desde or 7, "hasta": hasta or 12, "origen": "ajuste" if desde is not None else "entorno"}
        return self.ventana


@pytest.fixture
def modulos(monkeypatch):
    chat, agenda = _Chat(), _Agenda()
    monkeypatch.setattr(api, "opcional", lambda n: {"conversaciones.v1": chat, "agenda.v1": agenda}.get(n))
    return chat, agenda


def test_pausar_y_reanudar(modulos):
    chat, _ = modulos
    r = asyncio.run(api.pausar(api.Pausa(pausado=True), _usuario()))
    assert r["pausado"] and r["pausado_por"] == "edison"
    assert asyncio.run(api.estado(_usuario()))["estado"]["pausado"] is True
    assert asyncio.run(api.pausar(api.Pausa(pausado=False), _usuario()))["pausado"] is False


def test_la_sincronizacion_con_telegram(modulos):
    """2026-11-21: el sentido y los archivos, por el chat; un sentido que no existe es un 422."""
    chat, _ = modulos
    r = asyncio.run(api.sincronizar(api.Sincronizacion(sentido="salida", archivos=True), _usuario()))
    assert r == {"sentido": "salida", "archivos": True, "por": "edison", "en": "ahora"}
    assert asyncio.run(api.estado(_usuario()))["estado"]["sincronizacion"]["sentido"] == "salida"
    assert asyncio.run(api.sincronizar(api.Sincronizacion(sentido="ninguno", archivos=True), _usuario()))["archivos"] is False
    with pytest.raises(HTTPException) as e:
        asyncio.run(api.sincronizar(api.Sincronizacion(sentido="arriba"), _usuario()))
    assert e.value.status_code == 422


def test_sin_chat_nuevo_dice_que_llega_despues(monkeypatch):
    monkeypatch.setattr(api, "opcional", lambda n: SimpleNamespace() if n == "conversaciones.v1" else None)
    r = asyncio.run(api.estado(_usuario()))
    assert r["disponible"] is False and r["motivo"] == cb.LLEGA_DESPUES
    with pytest.raises(HTTPException) as e:
        asyncio.run(api.pausar(api.Pausa(pausado=True), _usuario()))
    assert e.value.status_code == 409
    with pytest.raises(HTTPException) as e:
        asyncio.run(api.sincronizar(api.Sincronizacion(sentido="ambos"), _usuario()))
    assert e.value.status_code == 409


class _SesionUsuarios:
    def __init__(self, existen):
        self.existen = existen

    async def execute(self, _consulta):
        return SimpleNamespace(scalars=lambda: list(self.existen))


def test_dar_y_quitar_permiso(modulos):
    chat, _ = modulos
    sesion = _SesionUsuarios(["ana", "luis"])
    fila = asyncio.run(api.fijar_permiso("buscar", api.Permiso(nivel="administrador", permitidos=["ana"], negados=["luis"]), _usuario(), sesion))
    assert fila["nivel"] == "administrador" and chat.ordenes["buscar"]["negados"] == ["luis"]
    with pytest.raises(HTTPException) as e:   # una cuenta que no existe
        asyncio.run(api.fijar_permiso("buscar", api.Permiso(permitidos=["nadie"]), _usuario(), _SesionUsuarios(["ana"])))
    assert e.value.status_code == 422
    with pytest.raises(HTTPException) as e:
        asyncio.run(api.fijar_permiso("operaciones", api.Permiso(nivel="equipo"), _usuario(), sesion))
    assert e.value.status_code == 422
    with pytest.raises(HTTPException) as e:
        asyncio.run(api.fijar_permiso("nada", api.Permiso(), _usuario(), sesion))
    assert e.value.status_code == 404


def test_la_ventana_se_fija_y_se_quita(modulos):
    _, agenda = modulos
    assert asyncio.run(api.fijar_ventana(api.Ventana(desde=6, hasta=10), _usuario()))["origen"] == "ajuste"
    assert asyncio.run(api.fijar_ventana(api.Ventana(), _usuario()))["origen"] == "entorno"
    for mala in (api.Ventana(desde=6), api.Ventana(desde=11, hasta=9)):
        with pytest.raises(HTTPException) as e:
            asyncio.run(api.fijar_ventana(mala, _usuario()))
        assert e.value.status_code == 422


def test_el_observatorio_diario_usa_su_propio_interruptor():
    """La fila «Observatorio diario» toma el interruptor de Qhawana (2026-11-14); sin él, queda como venía."""
    from app.servicios import centro_bot as cb

    fila = {"evento": "observatorio.diario", "nombre": "Observatorio diario", "cuando": "una vez al día", "existe": False,
            "reglas": [], "activa": False, "ultimo_evento": None}
    otra = {**fila, "evento": "agenda.plazos"}
    assert cb.con_observatorio([fila, otra], None) == [fila, otra]
    nuevas = cb.con_observatorio([fila, otra], {"enviar": True, "origen": "ajuste"})
    assert nuevas[0]["existe"] and nuevas[0]["activa"] and nuevas[0]["interruptor"] == "observatorio"
    assert nuevas[1] == otra
    assert cb.con_observatorio([fila], {"enviar": False, "origen": "fábrica"})[0]["activa"] is False


def test_los_pegados_viajan_solo_si_se_dicen(modulos):
    """2026-11-23: si sale tal cual lo que se pega con el resultado de un prompt; sin decirlo, el chat conserva el suyo."""
    chat, _ = modulos
    asyncio.run(api.sincronizar(api.Sincronizacion(sentido="salida", archivos=False), _usuario()))
    assert chat.extra == {}
    r = asyncio.run(api.sincronizar(api.Sincronizacion(sentido="salida", archivos=False, pegados=True), _usuario()))
    assert chat.extra == {"pegados": True} and r["pegados"] is True


def test_borrar_en_telegram_viaja_solo_si_se_dice(modulos):
    """2026-11-23: si borrar, vaciar o archivar en Qillqa borra también en el grupo."""
    chat, _ = modulos
    asyncio.run(api.sincronizar(api.Sincronizacion(sentido="salida", archivos=False, borrar=False), _usuario()))
    assert chat.extra == {"borrar": False}


class _SesionCuentas:
    """Una sesión de mentira que devuelve estas cuentas activas."""
    def __init__(self, *cuentas):
        self.cuentas = cuentas

    async def execute(self, _q):
        return SimpleNamespace(scalars=lambda: iter(self.cuentas))


def test_a_quien_cita_cada_tema(modulos):
    """2026-12-31: se elige en Administración; solo cuentas activas y, sin nadie, el aviso sale sin citar."""
    chat, _ = modulos
    eva = SimpleNamespace(nombre_usuario="eva", nombres="Eva María", nombre_completo="Eva María Ruiz")
    sin = SimpleNamespace(nombre_usuario="sin", nombres="", nombre_completo="Sin Telegram")

    def fijar(clave, usuarios, *cuentas):
        return asyncio.run(api.fijar_citas(clave, api.Citas(usuarios=usuarios), _usuario(), _SesionCuentas(*cuentas)))
    assert fijar("documentos-listos", ["eva", "eva"], eva)["citas"] == [{"usuario": "eva", "nombre": "Eva"}]
    assert fijar("documentos-listos", [])["citas"] == [] and chat.citas == {"documentos-listos": []}
    for clave, usuarios, cuentas, codigo in (("nada", [], (), 404), ("x", ["cesada"], (), 422), ("x", ["sin"], (sin,), 422)):
        with pytest.raises(HTTPException) as e:
            fijar(clave, usuarios, *cuentas)
        assert e.value.status_code == codigo
