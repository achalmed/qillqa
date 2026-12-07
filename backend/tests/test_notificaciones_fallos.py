"""backend/tests/test_notificaciones_fallos.py — el aviso en vivo y el push de la campana nunca impiden crear el aviso,
pero su fallo ya no se traga en silencio (2026-11-12, auditoría de integraciones, pendiente 13). Sin base."""
import logging
import os

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from app.servicios import difusor, notificaciones, push  # noqa: E402


class _Sesion:
    def __init__(self):
        self.agregado = []

    def add(self, x):
        self.agregado.append(x)


def test_un_aviso_en_vivo_o_un_push_roto_se_anota_y_el_aviso_queda(monkeypatch, caplog):
    def roto(*a, **k):
        raise RuntimeError("socket caído")

    monkeypatch.setattr(difusor, "publicar", roto)
    monkeypatch.setattr(push, "sin_la_app_a_la_vista", roto)
    monkeypatch.setattr(notificaciones, "_ANOTADOS", set())
    sesion = _Sesion()
    with caplog.at_level(logging.DEBUG, logger="qillqa.notificaciones"):
        n1 = notificaciones.crear(sesion, 5, "Aviso de prueba", "regla", destino="doc:12")
        n2 = notificaciones.crear(sesion, 5, "Otro aviso", "regla", destino="doc:13")
    assert n1 is not None and n2 is not None and len(sesion.agregado) == 2
    niveles = [(r.levelno, r.getMessage()) for r in caplog.records if r.name == "qillqa.notificaciones"]
    assert [n for n, _ in niveles] == [logging.WARNING, logging.WARNING, logging.DEBUG, logging.DEBUG]
    assert "en vivo" in niveles[0][1] and "push" in niveles[1][1]
