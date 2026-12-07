"""backend/tests/test_directorio_documentos.py — la sección «Documentos» de la ficha de un contacto y de una institución
(2026-11-14): lo enviado llega de «documentos.v1».de_destinatario y lo recibido, de «recibidos.v1».todas filtrado por el
remitente reconocido (`servicios/directorio.py::recibidos_de`). Sin base de datos; los contratos, falsos; datos inventados.
"""
import asyncio
import os
from types import SimpleNamespace

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

import pytest  # noqa: E402
from fastapi import HTTPException  # noqa: E402

from app.api import directorio as api  # noqa: E402
from app.modelos import Institucion, Persona  # noqa: E402
from app.servicios import directorio as svc  # noqa: E402

ASESORA = SimpleNamespace(id=7, rol="asesor")
INVITADO = SimpleNamespace(id=8, rol="invitado")
RECIBIDOS = [
    {"id": 1, "documento": "OFICIO N.° 12-2026", "fecha": "2026-10-01", "asunto": "Pedido\n de  datos", "estado": "registrada",
     "remitente_persona_id": 5, "remitente_institucion_id": 4},
    {"id": 2, "documento": "", "nombre_original": "carta.pdf", "fecha": "2026-11-02", "asunto": "Invitación", "estado": "atendida",
     "remitente_persona_id": None, "remitente_institucion_id": 4},
    {"id": 3, "documento": "INFORME 3", "fecha": "2026-11-03", "asunto": "Otro", "estado": "registrada",
     "remitente_persona_id": 6, "remitente_institucion_id": 9},
]


def test_recibidos_de_una_persona_o_una_institucion():
    assert [x["id"] for x in svc.recibidos_de(RECIBIDOS, persona_id=5)] == [1]
    por_inst = svc.recibidos_de(RECIBIDOS, institucion_id=4)
    assert [x["id"] for x in por_inst] == [2, 1]                     # del más nuevo al más viejo
    assert por_inst[0]["numero"] == "carta.pdf" and por_inst[1]["asunto"] == "Pedido de datos"
    assert svc.recibidos_de(RECIBIDOS) == []                          # sin a quién, nada


class Sesion:
    async def get(self, modelo, ident):
        if modelo is Persona and ident == 5:
            return SimpleNamespace(id=5, nombre="Ana Quispe Rojas")
        if modelo is Institucion and ident == 4:
            return SimpleNamespace(id=4, nombre="Municipalidad Provincial de Huanta", siglas="MPH")
        return None


class Documentos:
    def __init__(self):
        self.pedidos = []

    async def de_destinatario(self, **kw):
        self.pedidos.append(kw)
        return {"total": 1, "documentos": [{"id": 10, "numero": "OF-10", "fecha": "2026-11-01", "asunto": "x", "estado": "ENVIADO",
                                            "tipo": "oficio", "rol": "copia", "por": "nombre"}]}


class Mesa:
    async def todas(self):
        return RECIBIDOS


def _modulos(monkeypatch, documentos, mesa):
    import tiqsi.modulo as m
    monkeypatch.setattr(m, "opcional", lambda nombre: {"documentos.v1": documentos, "recibidos.v1": mesa}.get(nombre))


def test_la_ficha_de_una_persona_junta_lo_enviado_y_lo_recibido(monkeypatch):
    docs = Documentos()
    _modulos(monkeypatch, docs, Mesa())
    r = asyncio.run(api.documentos_de_persona(5, ASESORA, Sesion()))
    assert docs.pedidos == [{"persona": {"id": 5, "nombre": "Ana Quispe Rojas"}, "institucion": None, "usuario_id": 7,
                             "limite": api.LIMITE_DOCUMENTOS_FICHA}]
    assert r["enviados"]["documentos"][0]["rol"] == "copia"
    assert [x["id"] for x in r["recibidos"]["documentos"]] == [1]
    assert r["modulos"] == {"documentos": True, "recibidos": True}


def test_la_ficha_de_una_institucion_y_sin_modulos(monkeypatch):
    docs = Documentos()
    _modulos(monkeypatch, docs, None)
    r = asyncio.run(api.documentos_de_institucion(4, ASESORA, Sesion()))
    assert docs.pedidos[0]["institucion"] == {"id": 4, "nombre": "Municipalidad Provincial de Huanta", "siglas": "MPH"}
    assert r["recibidos"] == {"total": 0, "documentos": []} and r["modulos"]["recibidos"] is False
    _modulos(monkeypatch, None, None)
    r = asyncio.run(api.documentos_de_institucion(4, ASESORA, Sesion()))
    assert r["enviados"] == {"total": 0, "documentos": []}


def test_invitado_y_ficha_que_no_existe(monkeypatch):
    _modulos(monkeypatch, Documentos(), Mesa())
    with pytest.raises(HTTPException) as e:
        asyncio.run(api.documentos_de_persona(5, INVITADO, Sesion()))
    assert e.value.status_code == 403
    with pytest.raises(HTTPException) as e:
        asyncio.run(api.documentos_de_institucion(99, ASESORA, Sesion()))
    assert e.value.status_code == 404


class _Filas:
    def __init__(self, filas):
        self._f = filas

    def all(self):
        return self._f


class SesionRelleno:
    def __init__(self):
        self.commits = 0
        self.llamadas = 0

    async def execute(self, consulta):
        self.llamadas += 1
        return _Filas([(5, "Ana Quispe Rojas")] if self.llamadas == 1 else [(4, "Municipalidad Provincial de Huanta", "MPH")])

    async def commit(self):
        self.commits += 1


def test_el_relleno_simula_por_omision_y_pasa_el_directorio(monkeypatch):
    pedidos = []

    class Docs:
        async def rellenar_vinculos(self, personas, instituciones, aplicar=False):
            pedidos.append((personas, instituciones, aplicar))
            return {"simulado": not aplicar, "documentos": 0, "cambios": []}

    _modulos(monkeypatch, Docs(), None)
    s = SesionRelleno()
    r = asyncio.run(api.rellenar_vinculos(api.RellenoEntrada(), SimpleNamespace(id=1, rol="administrador"), s))
    assert r["simulado"] is True and s.commits == 0
    assert pedidos == [([{"id": 5, "nombre": "Ana Quispe Rojas"}], [{"id": 4, "nombre": "Municipalidad Provincial de Huanta", "siglas": "MPH"}], False)]
