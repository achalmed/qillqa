"""El aviso de una firma anulada (2026-12-15, el oficio 0309 y el oficio múltiple 0020).

Se corrigió la hora de dos oficios ya firmados: la firma se anuló, pero en «Por firmar y enviar» siguió el aviso
«Firmado — listo para enviar» con el PDF que ya no valía. Ahora la anulación se anuncia (`documento.estado` con
`firma_anulada`) y el aviso que la reemplaza lo dice con sus palabras.

Pruebas puras. Uso: .venv/bin/python -m pytest -q tests/test_aviso_firma_anulada.py
"""
import os

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from app.servicios import redaccion_chat  # noqa: E402

DATOS = {"numero": "Oficio N°0309-2026-2027-ABC-CD/CRP", "destinatario": "Presidente",
         "asunto": "Invitación a la reunión con los padres de familia"}


def test_la_firma_anulada_pide_volver_a_firmar():
    texto = redaccion_chat.documento({**DATOS, "firma_anulada": True}, "APROBADO")
    assert "FIRMA ANULADA — VOLVER A FIRMAR" in texto
    assert "la anterior ya no vale" in texto
    assert "LISTO PARA ENVIAR" not in texto


def test_un_aprobado_de_siempre_no_cambia():
    texto = redaccion_chat.documento(dict(DATOS), "APROBADO")
    assert "DOCUMENTO APROBADO" in texto and "FIRMA ANULADA" not in texto


def test_la_marca_no_toca_otros_estados():
    """Recompuesto después del firmado nuevo, el aviso de FIRMADO es el de siempre aunque el evento traiga la marca."""
    texto = redaccion_chat.documento({**DATOS, "firma_anulada": True}, "FIRMADO")
    assert "LISTO PARA ENVIAR" in texto and "FIRMA ANULADA" not in texto
