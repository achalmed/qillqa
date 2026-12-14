"""Lo que se mueve de fecha en la Agenda (2026-11-24, Edison: «el antiguo mensaje debe eliminarse para quedarnos solo con el
reprogramado»): a qué tema va, cómo se escribe, qué archivos lleva y cuándo se pone al día lo demás."""
from __future__ import annotations

import asyncio
import inspect
from datetime import datetime
from types import SimpleNamespace as NS
from zoneinfo import ZoneInfo

from app.servicios import avisos_chat
from app.servicios import eventos_sistema as es
from app.servicios import redaccion_chat as r

LIMA = ZoneInfo("America/Lima")
DATOS = {"titulo": "Sesión ordinaria", "tipo": "comision", "estado": "confirmado", "lugar": "Sala Grau",
         "inicio": "2026-11-27T10:00:00-05:00", "inicio_anterior": "2026-11-25T15:00:00-05:00"}


def _destinos(datos):
    return [x["destino"] for x in es.FABRICA if x["evento"] == "evento.reprogramado" and x["activa"] and es.cumple(x["condicion"], datos)]


def test_cada_reprogramado_a_un_solo_tema():
    assert _destinos({"tipo": "pleno", "estado": "confirmado"}) == ["canal:pleno"]
    assert _destinos({"tipo": "comision", "estado": "confirmado"}) == ["canal:comisiones"]
    for tipo in es.TIPOS_DE_AGENDA:
        assert _destinos({"tipo": tipo, "estado": "confirmado"}) == ["canal:agenda"]
    assert _destinos({"tipo": "pleno", "estado": "propuesto"}) == []   # mover lo por confirmar no manda nada
    assert _destinos({"tipo": "pleno", "estado": "realizado"}) == []


def test_sus_temas_son_de_un_aviso_vivo_por_cosa():
    """El aviso anterior de la misma actividad se retira porque el tema está en un flujo del chat."""
    from rimay import chat

    for destino in ("agenda", "pleno", "comisiones", "solicitudes-reunion", "representacion"):
        assert destino in chat.FLUJO_DE


class _Agenda:
    def __init__(self, estado="confirmado"):
        self.estado = estado

    def tipos(self):
        return {"comision": "Comisión"}

    def modalidades(self):
        return {"presencial": "Presencial"}

    async def evento(self, evid, ocurrencia=None):
        return {"titulo": DATOS["titulo"], "tipo": "comision", "inicio": DATOS["inicio"], "fin": "2026-11-27T12:00:00-05:00",
                "todo_el_dia": False, "lugar": "Sala Grau", "modalidad": "presencial", "enlace": "", "descripcion": "",
                "estado": self.estado, "participantes": [], "responsable_id": None, "recurrencia": None, "repeticion": "",
                "temas": [], "notas": ""}


def _componer(monkeypatch, datos, estado):
    import tiqsi.modulo

    monkeypatch.setattr(tiqsi.modulo, "opcional", lambda nombre: _Agenda(estado) if nombre == "agenda.v1" else None)
    return asyncio.run(r.componer(None, "evento.reprogramado", "evento:9", datos, datetime(2026, 11, 24, 16, 0, tzinfo=LIMA)))


def test_el_aviso_dice_la_fecha_nueva_y_la_de_antes(monkeypatch):
    t = _componer(monkeypatch, DATOS, "confirmado")
    assert t.startswith("🔁 *COMISIÓN — SESIÓN REPROGRAMADA*")
    assert "Viernes 27/11/2026" in t and "10:00 h – 12:00 h" in t and "Miércoles 25/11/2026, 15:00 h" in t
    assert r.agenda({**DATOS, "tipo": "externa"}, datetime(2026, 11, 24, tzinfo=LIMA), reprogramada=True).startswith("🔁 *AGENDA — ACTIVIDAD REPROGRAMADA*")


def test_la_solicitud_movida_sigue_siendo_solicitud(monkeypatch):
    """Con la regla encendida a mano: el aviso de entonces, con la fecha nueva y la de antes."""
    t = _componer(monkeypatch, {**DATOS, "estado": "propuesto", "naturaleza": ""}, "propuesto")
    assert "POR CONFIRMAR, NUEVA FECHA*" in t.splitlines()[0] and "Viernes 27/11/2026 a las 10:00 h" in t and "Miércoles 25/11/2026" in t


def test_lleva_su_ficha_y_la_solicitud_su_documento(monkeypatch):
    async def recibidos(_agenda, _eid):
        return [{"nombre": "REC.pdf", "ruta": "/r/1.pdf"}]

    async def ficha(_agenda, eid, ocurrencia=None):
        return f"/fichas/{eid}.png"

    monkeypatch.setattr(avisos_chat, "opcional", lambda _n: NS())
    monkeypatch.setattr(avisos_chat, "recibidos_de_la_actividad", recibidos)
    monkeypatch.setattr(avisos_chat, "ficha_de", ficha)
    assert [a["nombre"] for a in asyncio.run(avisos_chat.adjuntos_de("evento.reprogramado", "evento:9", DATOS))] == ["Ficha.png", "REC.pdf"]
    solicitud = asyncio.run(avisos_chat.adjuntos_de("evento.reprogramado", "evento:9", {**DATOS, "estado": "propuesto"}))
    assert [a["nombre"] for a in solicitud] == ["REC.pdf"]


def test_lo_demas_se_pone_al_dia_despues_de_publicar():
    """El orden en la bandeja: primero el aviso nuevo (que retira el anterior), después la puesta al día de lo demás."""
    codigo = inspect.getsource(es.desde_bus)
    assert codigo.index("await emitir(") < codigo.index("etiquetas.propagar") < codigo.index("sesion.commit()")


# --- el cambio de estado (2026-11-24, Edison: «volver a mandar solo cuando se confirma o se cambia de estado») -------------


def _componer_estado(monkeypatch, nombre, datos, estado_hoy):
    import tiqsi.modulo

    monkeypatch.setattr(tiqsi.modulo, "opcional", lambda n: _Agenda(estado_hoy) if n == "agenda.v1" else None)
    return asyncio.run(r.componer(None, nombre, "evento:9", datos, datetime(2026, 11, 24, 16, 0, tzinfo=LIMA)))


def test_cada_cambio_de_estado_a_un_solo_tema():
    def destinos(datos):
        return [x["destino"] for x in es.FABRICA if x["evento"] == "evento.estado" and x["activa"] and es.cumple(x["condicion"], datos)]

    assert destinos({"tipo": "pleno"}) == ["canal:pleno"] and destinos({"tipo": "comision"}) == ["canal:comisiones"]
    for tipo in es.TIPOS_DE_AGENDA:
        assert destinos({"tipo": tipo}) == ["canal:agenda"]


def test_el_aviso_dice_su_estado_y_su_alcance(monkeypatch):
    d = {**DATOS, "estado": "suspendido", "estado_anterior": "confirmado", "alcance": "fecha", "ocurrencia": "2026-11-27"}
    t = _componer_estado(monkeypatch, "evento.estado", d, "suspendido")
    assert t.startswith("⏸️ *COMISIÓN — SESIÓN SUSPENDIDA*") and "solo esta fecha" in t and "PRIORIDAD" not in t and "⚠️" not in t
    assert "esta fecha y las siguientes" in _componer_estado(monkeypatch, "evento.estado", {**d, "alcance": "siguientes"}, "suspendido")
    assert _componer_estado(monkeypatch, "evento.estado", {**d, "estado": "cancelado"}, "cancelado").startswith("🚫 *COMISIÓN — SESIÓN CANCELADA*")


def test_descartar_retira_sin_publicar():
    assert not [x for x in es.FABRICA if x["evento"] == "evento.descartado"]
    assert set(es.SALEN_AL_DESCARTAR) == {"agenda", "pleno", "comisiones", "representacion"}


def test_el_aviso_de_la_solicitud_dice_lo_vigente(monkeypatch):
    async def naturaleza(_):
        return ""

    monkeypatch.setattr(r, "_naturaleza_de_evento", naturaleza)
    d = {"titulo": "Pedido", "inicio": "2026-11-20T09:00:00-05:00", "tipo_nombre": "Externa"}
    t = _componer_estado(monkeypatch, "evento.solicitado", dict(d), "propuesto")
    assert "POR CONFIRMAR*" in t and "Viernes 27/11/2026 a las 10:00 h" in t   # la fecha a la que se movió
    for estado, rotulo in (("confirmado", "CONFIRMADA"), ("descartado", "DESCARTADA")):
        t = _componer_estado(monkeypatch, "evento.solicitado", dict(d), estado)
        assert f"— {rotulo}*" in t.splitlines()[0] and "Qué sigue" not in t
