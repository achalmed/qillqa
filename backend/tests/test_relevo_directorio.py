"""backend/tests/test_relevo_directorio.py — un relevo en el Directorio se cuenta a quien guarda documentos
(«directorio.relevo», 2026-12-29). Sin base: la bandeja de salida se reemplaza por una lista."""
import asyncio
import os
from types import SimpleNamespace

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from app import plataforma  # noqa: E402
from app.servicios import directorio, eventos_bandeja  # noqa: E402


def test_salir_del_puesto_cuenta_quien_sale_y_quien_entra(monkeypatch):
    guardado = []

    async def salida(_sesion, tipo, datos):
        guardado.append((tipo, datos))

    monkeypatch.setattr(eventos_bandeja, "salida", salida)
    sale = SimpleNamespace(id=7, nombre="Juan Pérez", cargo="Oficial mayor", activo=True)
    entra = SimpleNamespace(id=9, nombre="Ana Ríos", cargo="Oficial mayor", tratamiento="Señora:")
    usuario = SimpleNamespace(id=1, nombre_completo="Quien registra")
    asyncio.run(directorio.sale_del_puesto(SimpleNamespace(add=lambda _x: None), sale, entra, usuario))
    assert sale.activo is False
    assert [d for t, d in guardado if t == "directorio.relevo"] == [{
        "sale": {"id": 7, "nombre": "Juan Pérez", "cargo": "Oficial mayor"},
        "entra": {"id": 9, "nombre": "Ana Ríos", "cargo": "Oficial mayor", "tratamiento": "Señora:"}, "por": 1}]


def test_gestion_documental_lo_oye():
    assert ("directorio.relevo", "documentos") in plataforma.anfitrion.bus.suscripciones()
