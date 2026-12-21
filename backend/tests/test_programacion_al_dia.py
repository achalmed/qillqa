"""La programación del día, al día con la Agenda (2026-12-16, Edison: «la programación del día se actualiza cuando agrego
más agenda durante el día? sería bueno que se actualice»): una actividad que nace, cambia o se cancela después de las 7
rehace el aviso de la mañana, sin mandar otro."""
from __future__ import annotations

import asyncio
import inspect
from contextlib import asynccontextmanager
from types import SimpleNamespace as NS

from app.servicios import avisos_chat
from app.servicios import etiquetas
from app.servicios import eventos_sistema as es

SEMANA = {"hora": "Todo el día", "titulo": "Semana de Representación", "lugar": "Región Ayacucho: Huamanga, Huanta y La Mar",
          "tipo": "semana_representacion", "temas": [], "evento_id": 56, "ocurrencia": "2026-12-14"}
CAS = {"hora": "18:00", "titulo": "Reunión con CAS Huamanga", "lugar": "", "tipo": "semana_representacion", "temas": [],
       "evento_id": 279, "ocurrencia": "2026-12-16"}
INIA = {"hora": "16:00", "titulo": "Reunión en el INIA", "lugar": "INIA", "tipo": "reunion", "temas": [], "evento_id": 300,
        "ocurrencia": "2026-12-16"}


def _dia(*actividades):
    return {"fecha": "2026-12-16", "n": len(actividades), "resumen": "", "actividades": list(actividades), "ruta": ""}


def test_cambia_si_cambia_lo_que_se_ve():
    antes = _dia(SEMANA, CAS)
    assert not avisos_chat.programacion_cambio(antes, _dia(SEMANA, CAS))
    assert avisos_chat.programacion_cambio(antes, _dia(SEMANA, INIA, CAS))                       # una actividad más
    assert avisos_chat.programacion_cambio(antes, _dia({**SEMANA, "lugar": "Huamanga"}, CAS))     # otro lugar
    assert avisos_chat.programacion_cambio(antes, _dia(SEMANA, {**CAS, "hora": "17:00"}))         # otra hora
    assert avisos_chat.programacion_cambio(antes, _dia(SEMANA))                                   # una cancelada
    # Lo que no se ve (el id, la ocurrencia, la ruta) no rehace el aviso.
    assert not avisos_chat.programacion_cambio(antes, {**_dia(SEMANA, {**CAS, "ocurrencia": "x"}), "ruta": "/otra"})


class _Sesion:
    def __init__(self, ev):
        self.ev = ev

    async def execute(self, _consulta):
        return NS(scalar_one_or_none=lambda: self.ev)

    @asynccontextmanager
    async def begin_nested(self):
        yield


def _montar(monkeypatch, ahora, ev, mensajes):
    salidas = []

    async def programacion_del_dia():
        return ahora

    async def del_sistema(entidad):
        assert entidad == ""
        return mensajes

    async def recomponer(sesion, filas):
        assert [m["id"] for m in filas] == [2631]
        return [{"id": m["id"], "texto": "nuevo", "tarjeta": {}} for m in filas]

    async def adjuntos(nombre, entidad, datos):
        assert nombre == "agenda.programacion_diaria" and datos["actividades"] == ahora["actividades"]
        return [{"nombre": "Programacion-2026-12-16.png", "ruta": "/tmp/programacion-nueva.png"}]

    async def salida(sesion, tipo, datos):
        salidas.append((tipo, datos))

    modulos = {"agenda.v1": NS(programacion_del_dia=programacion_del_dia), "conversaciones.v1": NS(del_sistema=del_sistema)}
    monkeypatch.setattr(avisos_chat, "opcional", modulos.get)
    monkeypatch.setattr(avisos_chat, "_recomponer", recomponer)
    monkeypatch.setattr(avisos_chat, "adjuntos_de", adjuntos)
    monkeypatch.setattr(avisos_chat, "salida", salida)
    return _Sesion(ev), salidas


MENSAJES = [{"id": 2631, "evento_sistema_id": 2367, "tarjeta": {"estilo": "mensaje"}},
            {"id": 9, "evento_sistema_id": 1, "tarjeta": {"estilo": "mensaje"}}]   # el de otro día: no se toca


def test_rehace_el_aviso_publicado_con_su_imagen(monkeypatch):
    ev = NS(id=2367, datos=_dia(SEMANA, CAS))
    sesion, salidas = _montar(monkeypatch, _dia(SEMANA, INIA, CAS), ev, MENSAJES)
    assert asyncio.run(avisos_chat.refrescar_programacion(sesion)) == 1
    assert ev.datos["actividades"] == [SEMANA, INIA, CAS]   # el hecho guarda lo vigente: la próxima vez compara con esto
    [(tipo, datos)] = salidas
    assert tipo == "conversaciones.actualizar"
    assert datos["cambios"][0]["adjuntos"][0]["ruta"] == "/tmp/programacion-nueva.png"


def test_no_toca_nada_si_no_cambio_o_no_salio(monkeypatch):
    ev = NS(id=2367, datos=_dia(SEMANA, CAS))
    sesion, salidas = _montar(monkeypatch, _dia(SEMANA, CAS), ev, MENSAJES)
    assert asyncio.run(avisos_chat.refrescar_programacion(sesion)) == 0   # igual que lo publicado
    sesion, salidas = _montar(monkeypatch, _dia(SEMANA, INIA, CAS), None, MENSAJES)
    assert asyncio.run(avisos_chat.refrescar_programacion(sesion)) == 0   # aún no se publicó: la de la mañana saldrá completa
    sesion, salidas = _montar(monkeypatch, _dia(), ev, MENSAJES)
    assert asyncio.run(avisos_chat.refrescar_programacion(sesion)) == 0   # se quedó sin actividades: no se toca
    assert salidas == []


def test_un_fallo_no_tumba_el_cambio(monkeypatch):
    async def rota():
        raise RuntimeError("Minka caída")

    monkeypatch.setattr(avisos_chat, "opcional", {"agenda.v1": NS(programacion_del_dia=rota), "conversaciones.v1": NS()}.get)
    assert asyncio.run(avisos_chat.refrescar_programacion(_Sesion(None))) == 0


def test_lo_llaman_el_cambio_y_el_alta_de_una_actividad():
    assert "refrescar_programacion" in inspect.getsource(etiquetas.propagar)
    fuente = inspect.getsource(es.desde_bus)
    assert 'evento.tipo == "evento.creado"' in fuente and "refrescar_programacion" in fuente


def test_volver_a_enviar_la_de_hoy(monkeypatch):
    """«Mandar la programación del día» (2026-12-16): la de la mañana ya no estaba en el grupo. Se pone al día en Qillqa y
    su copia vuelve al grupo con la imagen de ahora."""
    ev = NS(id=2367, datos=_dia(SEMANA, CAS), acciones=[])
    sesion, salidas = _montar(monkeypatch, _dia(SEMANA, INIA, CAS), ev, MENSAJES)
    hechos = []

    async def actualizar(cambios):
        hechos.append(("actualizar", [c["id"] for c in cambios]))

    async def reenviar_copia(mid, adjuntos):
        hechos.append(("reenviar", mid, adjuntos[0]["ruta"]))
        return True

    modulos = {"agenda.v1": avisos_chat.opcional("agenda.v1"),
               "conversaciones.v1": NS(del_sistema=avisos_chat.opcional("conversaciones.v1").del_sistema,
                                       actualizar=actualizar, reenviar_copia=reenviar_copia)}
    monkeypatch.setattr(avisos_chat, "opcional", modulos.get)
    r = asyncio.run(avisos_chat.reenviar_programacion(sesion))
    assert r["enviado"] and "3 actividades" in r["motivo"]
    assert hechos == [("actualizar", [2631]), ("reenviar", 2631, "/tmp/programacion-nueva.png")]
    assert ev.datos["actividades"] == [SEMANA, INIA, CAS]


def test_volver_a_enviar_sin_actividades_no_manda_nada(monkeypatch):
    ev = NS(id=2367, datos=_dia(SEMANA), acciones=[])
    sesion, _ = _montar(monkeypatch, _dia(), ev, MENSAJES)
    r = asyncio.run(avisos_chat.reenviar_programacion(sesion))
    assert not r["enviado"] and "no hay actividades" in r["motivo"].lower()
