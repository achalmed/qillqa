"""backend/tests/test_telefono_hoy.py — el resumen del día del widget «Hoy» (2026-12-21, Fase 13, M2): qué trae, qué no
puede traer (lo reservado y los asuntos), qué pasa sin pendientes, con un módulo apagado y sin sesión. Los contratos se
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

    async def programacion_del_dia(self, fecha=None):
        self.pedida = fecha
        return {**self.dia, "fecha": fecha}


class _Recibidos:
    filas = [{"id": 1, "asunto": "Asunto que no debe verse", "remitente": "Una persona", "vencida": True, "por_vencer": False},
             {"id": 2, "asunto": "Otro", "remitente": "Otra", "vencida": False, "por_vencer": True},
             {"id": 3, "asunto": "Uno más", "remitente": "Otra", "vencida": False, "por_vencer": False}]

    async def listar(self, filtros=None, limite=50, orden="recientes"):
        self.filtros, self.limite = filtros, limite
        return {"total": len(self.filas), "items": self.filas[:limite]}


@pytest.fixture
def montado(monkeypatch):
    """La ruta con los tres módulos simulados; `m.apagados` apaga uno y `m.contratos` lo desmonta."""
    m = SimpleNamespace(apagados=set(), contratos={"documentos.v1": _Documentos(), "agenda.v1": _Agenda(),
                                                   "recibidos.v1": _Recibidos()})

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
    assert r["generado"].startswith(r["fecha"]) and montado.contratos["agenda.v1"].pedida == r["fecha"]


def test_los_recibidos_son_los_abiertos_de_quien_pregunta(montado):
    montado.cliente.get("/api/telefono/hoy")
    recibidos = montado.contratos["recibidos.v1"]
    assert recibidos.filtros == {"responsable": "5", "estado": "abiertas"} and recibidos.limite == 5000


def test_no_viajan_asuntos_ni_remitentes_ni_lugares(montado):
    texto = montado.cliente.get("/api/telefono/hoy").text
    for prohibido in ("asunto", "remitente", "lugar", "Asunto que no debe verse", "Una persona", "Lugar reservado", "Sala 2",
                      "evento_id"):
        assert prohibido not in texto


def test_sin_pendientes_son_ceros_y_no_un_error(montado):
    montado.contratos["documentos.v1"].cuantos = {}
    montado.contratos["agenda.v1"].dia = {"n": 0, "resumen": "", "actividades": [], "ruta": ""}
    montado.contratos["recibidos.v1"].filas = []
    r = montado.cliente.get("/api/telefono/hoy").json()
    assert r["documentos"] == {"por_firmar": 0, "por_enviar": 0} and r["agenda"] == {"n": 0, "actividades": []}
    assert r["recibidos"] == {"asignados": 0, "vencidos": 0, "por_vencer": 0}


@pytest.mark.parametrize("mid, clave", [("tareas", "agenda"), ("recibidos", "recibidos")])
def test_un_modulo_apagado_no_se_cuenta(montado, mid, clave):
    montado.apagados.add(mid)
    r = montado.cliente.get("/api/telefono/hoy").json()
    assert r[clave] is None and r["documentos"]["por_firmar"] == 3


def test_un_modulo_sin_montar_tampoco(montado):
    montado.contratos = {}
    r = montado.cliente.get("/api/telefono/hoy").json()
    assert (r["documentos"], r["agenda"], r["recibidos"]) == (None, None, None) and r["fecha"]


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
