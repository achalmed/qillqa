"""La tarjeta de una actividad lleva los PDF de las hojas que su dueño pidió enviar (2026-12-22, «hojas.v1» de Qillqasqa;
servicios/avisos_chat.py). Sin base de datos."""
import asyncio
import os
from types import SimpleNamespace as NS

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "x" * 40)

from app.servicios import avisos_chat  # noqa: E402


def _preparar(monkeypatch, archivos_de=None, recibidos=()):
    async def ficha(*_a):
        return "/f/ficha.png"

    async def de_recibidos(*_a):
        return [{"nombre": n, "ruta": f"/r/{n}"} for n in recibidos]

    monkeypatch.setattr(avisos_chat, "ficha_de", ficha)
    monkeypatch.setattr(avisos_chat, "recibidos_de_la_actividad", de_recibidos)
    contratos = {"hojas.v1": NS(archivos_de=archivos_de)} if archivos_de else {}
    monkeypatch.setattr(avisos_chat, "opcional", contratos.get)


def _nombres(evento="evento.creado"):
    return [a["nombre"] for a in asyncio.run(avisos_chat._archivos_previos(evento, "evento:281", {}))]


def test_van_entre_la_ficha_y_los_recibidos(monkeypatch):
    pedidas = []

    async def archivos_de(destino):
        pedidas.append(destino)
        return [{"nombre": "Ayuda.pdf", "ruta": "/h/Ayuda.pdf"}]

    _preparar(monkeypatch, archivos_de, ["REC.pdf"])
    for evento in avisos_chat.CON_LA_FICHA:
        assert _nombres(evento) == ["Ficha.png", "Ayuda.pdf", "REC.pdf"]
    assert set(pedidas) == {"evento:281"}


def test_la_ficha_y_cinco_hojas_caben_en_un_aviso(monkeypatch):
    async def archivos_de(_d):
        return [{"nombre": f"H{i}.pdf", "ruta": f"/h/{i}"} for i in range(5)]

    _preparar(monkeypatch, archivos_de, ["REC.pdf"])
    assert _nombres() == ["Ficha.png", "H0.pdf", "H1.pdf", "H2.pdf", "H3.pdf", "H4.pdf"]


def test_sin_el_contrato_o_si_falla_el_aviso_sale_igual(monkeypatch):
    async def roto(_d):
        raise RuntimeError("sin base")

    _preparar(monkeypatch, None, ["REC.pdf"])
    assert _nombres() == ["Ficha.png", "REC.pdf"]
    _preparar(monkeypatch, roto, ["REC.pdf"])
    assert _nombres() == ["Ficha.png", "REC.pdf"]
