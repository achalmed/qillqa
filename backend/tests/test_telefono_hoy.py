"""backend/tests/test_telefono_hoy.py — el resumen del día del widget «Hoy» (2026-12-21, Fase 13, M2): qué trae, qué no
puede traer (lo reservado y los asuntos), qué pasa sin pendientes, con un módulo apagado y sin sesión. Y lo que suma para los
demás widgets (2026-12-21): la agenda de siete días, las tareas a cargo y la Semana de Representación vigente. Los contratos se
simulan con lo que devuelven de verdad; el recorrido completo se hizo en una instancia aislada."""
import os
from types import SimpleNamespace

import pytest

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from fastapi import FastAPI  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.api import telefono as api  # noqa: E402
from app.db import obtener_sesion  # noqa: E402
from app.seguridad import usuario_o_studio  # noqa: E402


class _Documentos:
    cuantos = {"BORRADOR": 9, "APROBADO": 3, "FIRMADO": 2, "ENVIADO": 40}

    async def cuantos_por_estado(self):
        return self.cuantos


class _Agenda:
    dia = {"n": 2, "resumen": "Reunión y mesa", "ruta": "/agenda?vista=dia", "actividades": [
        {"hora": "Todo el día", "titulo": "Jornada de campo", "lugar": "Lugar reservado al equipo", "tipo": "campo",
         "evento_id": 7, "ocurrencia": None, "temas": []},
        {"hora": "15:30", "titulo": "Mesa de trabajo", "lugar": "Sala 2", "tipo": "reunion", "evento_id": 8,
         "ocurrencia": None, "temas": ["agua"]}]}

    def __init__(self):
        self.pedidas = []

    async def programacion_del_dia(self, fecha=None):
        self.pedidas.append(fecha)
        return {**self.dia, "fecha": fecha}


class _Recibidos:
    filas = [{"id": 1, "asunto": "Asunto que no debe verse", "remitente": "Una persona", "vencida": True, "por_vencer": False},
             {"id": 2, "asunto": "Otro", "remitente": "Otra", "vencida": False, "por_vencer": True},
             {"id": 3, "asunto": "Uno más", "remitente": "Otra", "vencida": False, "por_vencer": False}]

    async def listar(self, filtros=None, limite=50, orden="recientes"):
        self.filtros, self.limite = filtros, limite
        return {"total": len(self.filas), "items": self.filas[:limite]}


class _Tareas:
    """Lo que devuelve `tareas_de` de Minka: con el título, que no debe viajar."""
    filas = [{"id": 1, "titulo": "Tarea que no debe verse", "vencida": True, "vence_en": "2026-12-01T23:59:00-05:00",
              "automatica": False},
             {"id": 2, "titulo": "Llamar", "vencida": False, "vence_en": None, "automatica": False},
             {"id": 3, "titulo": "Firmar el oficio", "vencida": True, "vence_en": "2026-12-02T23:59:00-05:00", "automatica": True}]

    async def tareas_de(self, usuario_id=None, limite=30):
        self.de, self.limite = usuario_id, limite
        return self.filas


class _Semanas:
    lista = []

    async def periodos(self, desde, hasta):
        self.pedido = (desde, hasta)
        return self.lista


@pytest.fixture
def montado(monkeypatch):
    """La ruta con los tres módulos simulados; `m.apagados` apaga uno y `m.contratos` lo desmonta."""
    m = SimpleNamespace(apagados=set(), contratos={"documentos.v1": _Documentos(), "agenda.v1": _Agenda(),
                                                   "recibidos.v1": _Recibidos(), "tareas.v1": _Tareas(),
                                                   "semanas.v1": _Semanas()})

    async def _activo(_sesion, mid):
        return mid not in m.apagados

    monkeypatch.setattr(api, "opcional", lambda nombre: m.contratos.get(nombre))
    monkeypatch.setattr(api.svc_modulos, "activo", _activo)
    app = FastAPI()
    app.include_router(api.router)
    app.dependency_overrides[obtener_sesion] = lambda: None
    app.dependency_overrides[usuario_o_studio] = lambda: SimpleNamespace(id=5, rol="editor")
    m.app, m.cliente = app, TestClient(app, raise_server_exceptions=False)
    return m


def test_el_resumen_del_dia(montado):
    r = montado.cliente.get("/api/telefono/hoy").json()
    assert r["documentos"] == {"por_firmar": 3, "por_enviar": 2}
    assert r["agenda"] == {"n": 2, "actividades": [{"hora": "Todo el día", "titulo": "Jornada de campo"},
                                                   {"hora": "15:30", "titulo": "Mesa de trabajo"}]}
    assert r["recibidos"] == {"asignados": 3, "vencidos": 1, "por_vencer": 1}
    assert r["generado"].startswith(r["fecha"]) and montado.contratos["agenda.v1"].pedidas[0] == r["fecha"]


def test_los_recibidos_son_los_abiertos_de_quien_pregunta(montado):
    montado.cliente.get("/api/telefono/hoy")
    recibidos = montado.contratos["recibidos.v1"]
    assert recibidos.filtros == {"responsable": "5", "estado": "abiertas"} and recibidos.limite == 5000


def test_no_viajan_asuntos_ni_remitentes_ni_lugares(montado):
    texto = montado.cliente.get("/api/telefono/hoy").text
    montado.contratos["semanas.v1"].lista = [{"id": 4, "codigo": "SR-05", "inicio": "2000-01-01", "fin": "2999-12-31"}]
    for prohibido in ("asunto", "remitente", "lugar", "Asunto que no debe verse", "Una persona", "Lugar reservado", "Sala 2",
                      "evento_id", "Tarea que no debe verse", "Llamar", "titulo\": \"Firmar", "temas", "agua"):
        assert prohibido not in texto


def test_sin_pendientes_son_ceros_y_no_un_error(montado):
    montado.contratos["documentos.v1"].cuantos = {}
    montado.contratos["agenda.v1"].dia = {"n": 0, "resumen": "", "actividades": [], "ruta": ""}
    montado.contratos["recibidos.v1"].filas = []
    r = montado.cliente.get("/api/telefono/hoy").json()
    assert r["documentos"] == {"por_firmar": 0, "por_enviar": 0} and r["agenda"] == {"n": 0, "actividades": []}
    assert r["recibidos"] == {"asignados": 0, "vencidos": 0, "por_vencer": 0}


@pytest.mark.parametrize("mid, clave", [("tareas", "agenda"), ("recibidos", "recibidos"), ("tareas", "semana"),
                                        ("tareas", "tareas"), ("representacion", "representacion")])
def test_un_modulo_apagado_no_se_cuenta(montado, mid, clave):
    montado.apagados.add(mid)
    r = montado.cliente.get("/api/telefono/hoy").json()
    assert r[clave] is None and r["documentos"]["por_firmar"] == 3


def test_un_modulo_sin_montar_tampoco(montado):
    montado.contratos = {}
    r = montado.cliente.get("/api/telefono/hoy").json()
    assert (r["documentos"], r["agenda"], r["recibidos"]) == (None, None, None) and r["fecha"]
    assert (r["semana"], r["tareas"], r["representacion"]) == (None, None, None)


def test_si_un_modulo_falla_no_se_responde_un_cero_falso(montado):
    async def _roto(_fecha=None):
        raise RuntimeError("sin base")

    montado.contratos["agenda.v1"].programacion_del_dia = _roto
    assert montado.cliente.get("/api/telefono/hoy").status_code == 500


def test_sin_sesion_ni_token_no_hay_resumen(montado):
    del montado.app.dependency_overrides[usuario_o_studio]
    assert montado.cliente.get("/api/telefono/hoy").status_code == 401


def test_es_solo_de_lectura(montado):
    for metodo in ("post", "put", "delete"):
        assert getattr(montado.cliente, metodo)("/api/telefono/hoy").status_code == 405


class _SesionQueAnota:
    """Una sesión sin filas que guarda el SQL de cada consulta: con ella se ve qué piden de verdad los contratos."""

    def __init__(self, consultas):
        self.consultas = consultas

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_):
        return False

    async def execute(self, consulta, *_):
        self.consultas.append(str(consulta.compile(compile_kwargs={"literal_binds": False})))
        vacio = SimpleNamespace(all=lambda: [], first=lambda: None, unique=lambda: vacio)
        return SimpleNamespace(scalars=lambda: vacio, all=lambda: [], scalar_one_or_none=lambda: None)

    async def scalar(self, *_):
        return None

    async def get(self, *_):
        return None


def test_los_contratos_apartan_lo_reservado_al_preguntar(montado, monkeypatch):
    """Con los contratos de verdad de Minka y Qillqasqa: la agenda pide solo lo no reservado, sin la excepción de lo propio
    (nadie ve lo suyo reservado en la pantalla de inicio), y los documentos, solo los públicos."""
    from minka import contrato as agenda
    from minka import db as db_minka
    from qillqasqa import db as db_qillqasqa
    from qillqasqa.servicios import documentos_contrato as documentos

    de_agenda, de_documentos = [], []
    monkeypatch.setattr(db_minka, "SesionMinka", lambda: _SesionQueAnota(de_agenda))
    monkeypatch.setattr(db_qillqasqa, "SesionQillqasqa", lambda: _SesionQueAnota(de_documentos))
    montado.contratos = {"agenda.v1": agenda, "documentos.v1": documentos}
    r = montado.cliente.get("/api/telefono/hoy").json()
    assert r["agenda"] == {"n": 0, "actividades": []} and r["documentos"] == {"por_firmar": 0, "por_enviar": 0}
    eventos = next(q for q in de_agenda if "FROM agenda_eventos" in q)
    condiciones = eventos.split("WHERE", 1)[1]
    assert "agenda_eventos.privado IS false" in condiciones and "creado_por" not in condiciones
    assert "documentos.personal IS false" in de_documentos[0] and "documentos.oculto IS false" in de_documentos[0]


def test_la_agenda_de_siete_dias_empieza_hoy(montado):
    from datetime import date, timedelta

    r = montado.cliente.get("/api/telefono/hoy").json()
    hoy = date.fromisoformat(r["fecha"])
    assert [d["fecha"] for d in r["semana"]["dias"]] == [(hoy + timedelta(days=i)).isoformat() for i in range(7)]
    assert montado.contratos["agenda.v1"].pedidas == [d["fecha"] for d in r["semana"]["dias"]]
    assert r["semana"]["dias"][0] == {"fecha": r["fecha"], **r["agenda"]}
    assert r["semana"]["dias"][3]["actividades"][1] == {"hora": "15:30", "titulo": "Mesa de trabajo"}


def test_las_tareas_son_las_propias_y_sin_las_automaticas(montado):
    r = montado.cliente.get("/api/telefono/hoy").json()
    tareas = montado.contratos["tareas.v1"]
    assert tareas.de == 5 and tareas.limite == 5000
    assert r["tareas"] == {"abiertas": 2, "vencidas": 1, "hoy": 0}


def test_las_tareas_que_vencen_hoy(montado):
    from datetime import datetime
    from zoneinfo import ZoneInfo

    hoy = datetime.now(ZoneInfo(api.config.zona_horaria or "America/Lima")).date().isoformat()
    montado.contratos["tareas.v1"].filas = [
        {"id": 1, "vencida": False, "vence_en": f"{hoy}T23:59:00-05:00", "automatica": False},
        {"id": 2, "vencida": True, "vence_en": f"{hoy}T00:01:00-05:00", "automatica": False},   # ya venció: no es «hoy»
        {"id": 3, "vencida": False, "vence_en": "2999-01-01T23:59:00-05:00", "automatica": False}]
    assert montado.cliente.get("/api/telefono/hoy").json()["tareas"] == {"abiertas": 3, "vencidas": 1, "hoy": 1}


def test_sin_semana_vigente(montado):
    r = montado.cliente.get("/api/telefono/hoy").json()
    assert r["representacion"] == {"vigente": None}
    assert montado.contratos["semanas.v1"].pedido == (r["fecha"], r["fecha"])


def test_la_semana_vigente_dice_en_que_dia_va(montado):
    from datetime import date, timedelta

    hoy = date.fromisoformat(montado.cliente.get("/api/telefono/hoy").json()["fecha"])
    montado.contratos["semanas.v1"].lista = [{"id": 4, "codigo": "SR-05", "inicio": (hoy - timedelta(days=2)).isoformat(),
                                              "fin": (hoy + timedelta(days=2)).isoformat()}]
    r = montado.cliente.get("/api/telefono/hoy").json()["representacion"]["vigente"]
    assert r == {"codigo": "SR-05", "inicio": (hoy - timedelta(days=2)).isoformat(), "fin": (hoy + timedelta(days=2)).isoformat(),
                 "dia": 3, "dias": 5}
