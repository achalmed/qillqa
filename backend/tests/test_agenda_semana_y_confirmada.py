"""2026-12-11 (Edison, por la respuesta de una UGEL que concedía la reunión que el despacho pidió en un oficio de la Semana
y salió como «solicitud de reunión, por confirmar» en «Solicitudes de reunión»: «no es solicitud, es reunión confirmada a
nuestro documento» y «debería redireccionar al subgrupo de Semana de representación»): las actividades de la Semana van a
su tema, y lo que una entidad concede a un oficio nuestro se anuncia como confirmado, con los dos documentos."""
from __future__ import annotations

import asyncio
from datetime import datetime
from types import SimpleNamespace as NS
from zoneinfo import ZoneInfo

from app.servicios import eventos_sistema as es
from app.servicios import redaccion_chat as r

LIMA = ZoneInfo("America/Lima")
HECHOS = ("evento.creado", "evento.recordatorio", "evento.reprogramado", "evento.estado")


def _destinos(evento, datos):
    return [x["destino"] for x in es.FABRICA if x["evento"] == evento and x["activa"] and es.cumple(x["condicion"], datos)]


def test_lo_de_la_semana_va_a_su_tema_y_solo_a_el():
    for hecho in HECHOS:
        assert _destinos(hecho, {"tipo": es.TIPO_SEMANA, "estado": "confirmado"}) == ["canal:representacion"], hecho
        for tipo in es.TIPOS_DE_AGENDA:
            assert _destinos(hecho, {"tipo": tipo, "estado": "confirmado"}) == ["canal:agenda"], (hecho, tipo)
    assert es.TIPO_SEMANA not in es.TIPOS_DE_AGENDA
    # Lo que aún está por confirmar se decide en «Solicitudes de reunión», sea de la Semana o no.
    assert _destinos("evento.solicitado", {"tipo": es.TIPO_SEMANA}) == ["canal:solicitudes-reunion"]


def test_su_tema_es_de_un_aviso_vivo_por_actividad_sin_tocar_los_pedidos_de_la_semana():
    from rimay import chat

    assert chat.en_flujo("representacion", "evento:254") == "representacion" and chat.en_flujo("representacion", "sr:7") == ""
    assert "representacion" in es.SALEN_AL_DESCARTAR


def _regla(i, clave, tipos, destino="canal:agenda", **mas):
    return NS(id=i, de_fabrica=clave, destino=destino, condicion={"tipo": list(tipos), **mas})


def test_las_reglas_ya_sembradas_dejan_la_semana_una_vez_y_lo_cambiado_se_respeta():
    antes = es.TIPOS_DE_AGENDA_CON_SEMANA
    reglas = [_regla(1, "canal-agenda", antes), _regla(2, "canal-agenda-reprogramado", antes, estado="confirmado"),
              _regla(3, "canal-agenda-estado", ("despacho", "externa")),                 # alguien la cambió
              _regla(4, "canal-agenda-recordatorio", antes, destino="canal:general"),    # alguien la mandó a otro tema
              _regla(5, "canal-pleno", ("pleno",), destino="canal:pleno"),
              NS(id=6, de_fabrica="canal-agenda", destino="canal:agenda", condicion={})]
    cambios = es.cambios_de_la_semana(reglas)
    assert cambios == {1: {"tipo": list(es.TIPOS_DE_AGENDA)}, 2: {"tipo": list(es.TIPOS_DE_AGENDA), "estado": "confirmado"}}
    # Aplicado, ya no hay nada que cambiar.
    reglas[0].condicion, reglas[1].condicion = cambios[1], cambios[2]
    assert es.cambios_de_la_semana(reglas) == {}


# --- el aviso ---------------------------------------------------------------------------------------------------------

D = {"titulo": "Reunión con la UGEL", "tipo": "semana_representacion", "inicio": "2026-12-14T11:00:00-05:00",
     "fin": "2026-12-14T12:00:00-05:00", "lugar": "Despacho de la Dirección de la UGEL", "estado": "confirmado"}
AHORA = datetime(2026, 12, 11, 18, 0, tzinfo=LIMA)


def test_lo_que_la_entidad_concede_se_anuncia_como_confirmado_con_los_dos_documentos():
    t = r.agenda({**D, "confirma": {"nuestro": "Oficio N.° 0282-2026", "recibido": "Oficio N° 002729-2026 · Ana Pérez"}}, AHORA)
    assert t.startswith("✅ *REUNIÓN CONFIRMADA POR LA ENTIDAD*")
    assert "↩️ *A nuestro:* Oficio N.° 0282-2026" in t and "📨 *La confirma:* Oficio N° 002729-2026 · Ana Pérez" in t
    assert "POR CONFIRMAR" not in t and "confirmarla, reprogramarla o declinarla" not in t and "SOLICITUD" not in t
    # Sin esa respuesta, el aviso de siempre; y el recordatorio o la reprogramación no cambian de cabecera.
    assert r.agenda(D, AHORA).startswith("🗓️ *AGENDA — NUEVA ACTIVIDAD*")
    confirma = {"nuestro": "Oficio N.° 0282-2026", "recibido": "Oficio N° 002729-2026"}
    assert r.agenda({**D, "confirma": confirma}, AHORA, recordatorio=True).startswith("⏰ *SE ACERCA*")
    assert "A nuestro" not in r.agenda({**D, "confirma": confirma}, AHORA, recordatorio=True)


def test_cual_recibido_confirma():
    concede = {"id": 358, "responde_a_documento_id": 602, "respuesta_tipo": "autoriza", "atencion": "agendar"}
    assert r.respuesta_que_confirma([{"id": 1, "responde_a_documento_id": None, "respuesta_tipo": ""}, concede]) is concede
    assert r.respuesta_que_confirma([{**concede, "respuesta_tipo": "niega"}]) is None
    assert r.respuesta_que_confirma([{**concede, "respuesta_tipo": "acusa_recibo"}]) is None
    assert r.respuesta_que_confirma([{**concede, "respuesta_tipo": ""}]) is not None            # sin tipo, pero pide agendar
    assert r.respuesta_que_confirma([{**concede, "respuesta_tipo": "", "atencion": "conocimiento"}]) is None
    assert r.respuesta_que_confirma([{**concede, "responde_a_documento_id": None}]) is None      # una invitación cualquiera
    assert r.respuesta_que_confirma([]) is None


class _Agenda:
    def tipos(self):
        return {"semana_representacion": "Semana de representación"}

    def modalidades(self):
        return {"presencial": "Presencial"}

    async def evento(self, evid, ocurrencia=None):
        return {**D, "todo_el_dia": False, "modalidad": "presencial", "enlace": "", "descripcion": "", "participantes": [],
                "responsable_id": None, "recurrencia": None, "repeticion": "", "temas": [], "notas": ""}

    async def detalle_evento(self, evid):
        return {"vinculos": [{"id": "doc:602"}, {"id": "entrada:358"}]}


class _Recibidos:
    async def fichas(self, ids):
        return {358: {"id": 358, "documento": "Oficio N° 002729-2026", "remitente": "Ana Pérez", "responde_a_documento_id": 602,
                      "respuesta_tipo": "autoriza", "atencion": "agendar"}}


class _Documentos:
    async def descripciones(self, ids):
        return {602: {"mostrado": "Oficio N.° 0282-2026", "asunto": "Solicita reunión de trabajo", "destinatario": "", "institucion": "",
                      "expediente_entidad": "", "responsable_id": None}}


def test_al_confirmarse_el_aviso_lee_de_los_vinculos_quien_la_concedio(monkeypatch):
    import tiqsi.modulo

    piezas = {"agenda.v1": _Agenda(), "recibidos.v1": _Recibidos(), "documentos.v1": _Documentos()}
    monkeypatch.setattr(tiqsi.modulo, "opcional", lambda n: piezas.get(n))

    async def nadie(_s, _id):
        return ""

    monkeypatch.setattr(r, "_nombre", nadie)
    t = asyncio.run(r.componer(None, "evento.creado", "evento:254", {"titulo": D["titulo"], "tipo": D["tipo"], "inicio": D["inicio"]}, AHORA))
    assert t.startswith("✅ *REUNIÓN CONFIRMADA POR LA ENTIDAD*")
    assert "↩️ *A nuestro:* Oficio N.° 0282-2026" in t and "📨 *La confirma:* Oficio N° 002729-2026 · Ana Pérez" in t
    assert "🏷️ Semana de representación" in t


# --- sin documento de respuesta (2026-12-13) ---------------------------------------------------------------------------

def test_pide_reunion_distingue_el_pedido_de_la_invitacion():
    assert r.pide_reunion("Solicita reunión de trabajo y facilidades de ambiente sobre el Complejo Wari")
    assert r.pide_reunion("SOLICITO REUNIÓN")
    assert not r.pide_reunion("Invita a reunión de trabajo sobre el Complejo Wari")   # la reunión es nuestra
    assert not r.pide_reunion("Solicita informe sobre el estado de conservación")    # pide otra cosa
    assert not r.pide_reunion("")


class _AgendaSinRespuesta(_Agenda):
    async def detalle_evento(self, evid):
        return {"vinculos": [{"id": "doc:622"}, {"id": "doc:578"}, {"id": "doc:624"}]}


class _DocumentosDDC:
    DOCS = {578: {"mostrado": "Oficio N.° 0283-2026", "asunto": "Solicita reunión de trabajo y facilidades de ambiente"},
            622: {"mostrado": "", "asunto": "Invita a reunión de trabajo"},                     # borrador
            624: {"mostrado": "Oficio Múltiple N.° 0019-2026", "asunto": "Invita a reunión de trabajo"}}

    async def descripciones(self, ids):
        return {i: {**self.DOCS[i], "destinatario": "", "institucion": "", "expediente_entidad": "", "responsable_id": None}
                for i in ids if i in self.DOCS}


def _componer_con(monkeypatch, documentos, recibidos=None):
    import tiqsi.modulo

    piezas = {"agenda.v1": _AgendaSinRespuesta(), "recibidos.v1": recibidos, "documentos.v1": documentos}
    monkeypatch.setattr(tiqsi.modulo, "opcional", lambda n: piezas.get(n))

    async def nadie(_s, _id):
        return ""

    monkeypatch.setattr(r, "_nombre", nadie)
    return asyncio.run(r.componer(None, "evento.creado", "evento:250", {"titulo": D["titulo"], "tipo": D["tipo"], "inicio": D["inicio"]}, AHORA))


def test_confirmada_sin_documento_de_respuesta_dice_nuestro_oficio(monkeypatch):
    t = _componer_con(monkeypatch, _DocumentosDDC(), _Recibidos())
    assert t.startswith("✅ *REUNIÓN CONFIRMADA POR LA ENTIDAD*")
    assert "↩️ *A nuestro:* Oficio N.° 0283-2026" in t
    assert "Confirmada sin documento de respuesta" in t and "La confirma" not in t


def test_sin_oficio_que_pida_la_reunion_es_el_aviso_de_siempre(monkeypatch):
    class _SoloInvitaciones(_DocumentosDDC):
        DOCS = {k: v for k, v in _DocumentosDDC.DOCS.items() if k != 578}

    t = _componer_con(monkeypatch, _SoloInvitaciones())
    assert not t.startswith("✅ *REUNIÓN CONFIRMADA") and "Confirmada sin documento" not in t


# --- «No es reunión confirmada» (2026-12-16, Edison, por SEDA y la SUNASS: no confirmaron y se va igual) -----------

def test_sin_documento_de_respuesta_lo_dice_la_respuesta_de_cada_invitado():
    assert r.sin_documento_de_respuesta("OF-1", None) == {"nuestro": "OF-1", "recibido": ""}   # sin respuestas anotadas
    assert r.sin_documento_de_respuesta("OF-1", {"invitados": 1, "todos": True, "decidido": True}) == {"nuestro": "OF-1", "recibido": ""}
    assert r.sin_documento_de_respuesta("OF-1", {"invitados": 2, "todos": False, "decidido": True})["va_igual"] is True
    assert r.sin_documento_de_respuesta("OF-1", {"invitados": 2, "todos": False, "decidido": False}) is None


def test_vamos_igual_no_es_reunion_confirmada_por_la_entidad():
    d = {**D, "confirma": {"nuestro": "Oficio N.° 0303-2026", "recibido": "", "va_igual": True}}
    t = r.agenda(d, AHORA)
    assert not t.startswith("✅ *REUNIÓN CONFIRMADA") and "Confirmada sin documento" not in t
    assert "Sin confirmación de la entidad: vamos igual" in t and "Oficio N.° 0303-2026" in t
