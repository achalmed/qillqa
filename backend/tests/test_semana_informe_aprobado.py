"""backend/tests/test_semana_informe_aprobado.py — el informe APROBADO de la Semana, con su PDF, en el tema «Semana de
representación» (2026-11-10, Edison: «solo cuando lo ponga en aprobado en Qillqa, no cuando esté como borrador»): la regla
de fábrica, la redacción, la tarjeta y el adjunto que da «semanas.v1». Sin base de datos.
Uso: cd backend && .venv/bin/python -m pytest -q tests/test_semana_informe_aprobado.py
"""
import asyncio
import os

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from app.servicios import avisos_chat, eventos_sistema as es, redaccion_chat as r  # noqa: E402

DATOS = {"semana": 7, "codigo": "SR-04", "tema": "Agua y riego", "isr": "ISR-04-2026", "periodo": "Del 2 al 6 de noviembre",
         "version": "1.0", "pdf": "ISR-04_2026-11_v1.0.pdf", "aprobo_id": 3, "error": ""}


def test_una_sola_regla_lo_publica_en_su_tema_y_se_puede_apagar():
    reglas = [x for x in es.FABRICA if x["evento"] == "sr.informe_aprobado"]
    assert [(x["accion"], x["destino"], x["activa"]) for x in reglas] == [("publicar", "canal:representacion", True)]
    assert es.cumple(reglas[0]["condicion"], DATOS)
    assert "sr.informe_aprobado" not in es.SALEN_DEL_TABLERO and "sr.informe_aprobado" not in es.PROPAGAN
    assert r.firma_de("sr.informe_aprobado") == "Semana de representación"


def test_el_aviso_es_breve_y_dice_que_lleva_el_pdf():
    texto = r.representacion({**DATOS, "aprobo": "Ana Quispe"}, "sr.informe_aprobado")
    assert texto.startswith("🤝 *SEMANA DE REPRESENTACIÓN — INFORME APROBADO*")
    for parte in ("*ISR-04-2026 · SR-04*", "Agua y riego", "Del 2 al 6 de noviembre", "1.0", "Ana Quispe", "va adjunto"):
        assert parte in texto, parte
    assert "  " not in texto and "\n\n\n" not in texto


def test_sin_pdf_el_aviso_lo_dice():
    texto = r.representacion({**DATOS, "pdf": "", "error": "LuaLaTeX falló"}, "sr.informe_aprobado")
    assert "no se pudo generar (LuaLaTeX falló)." in texto and "va adjunto" not in texto


def test_componer_pone_el_nombre_de_quien_aprobo(monkeypatch):
    async def nombre(sesion, uid):
        return "Ana Quispe" if uid == 3 else ""

    monkeypatch.setattr(r, "_nombre", nombre)
    texto = asyncio.run(r.componer(None, "sr.informe_aprobado", "sr:7", DATOS))
    assert "Aprobó:" in texto and "Ana Quispe" in texto


def test_la_tarjeta():
    t = avisos_chat.tarjeta_de("sr.informe_aprobado", DATOS)
    assert t["que"] == "Informe aprobado" and t["titulo"] == "ISR-04-2026 · SR-04" and "v1.0" in t["meta"]
    assert "sin PDF" in avisos_chat.tarjeta_de("sr.informe_aprobado", {**DATOS, "pdf": ""})["meta"]


def test_el_adjunto_es_el_pdf_aprobado_que_da_la_semana(monkeypatch):
    pedidos = []

    class Semanas:
        async def informe_pdf(self, semana_id, version=None):
            pedidos.append((semana_id, version))
            return "/x/salida/ISR-04_2026-11_v1.0.pdf" if version == "1.0" else None

    monkeypatch.setattr(avisos_chat, "opcional", lambda nombre: Semanas() if nombre == "semanas.v1" else None)
    adj = asyncio.run(avisos_chat.adjuntos_de("sr.informe_aprobado", "sr:7", DATOS))
    assert adj == [{"nombre": "ISR-04_2026-11_v1.0.pdf", "ruta": "/x/salida/ISR-04_2026-11_v1.0.pdf"}] and pedidos == [(7, "1.0")]
    # Sin PDF generado, sin la Semana o sin el archivo: el aviso sale sin adjunto (nunca falla).
    assert asyncio.run(avisos_chat.adjuntos_de("sr.informe_aprobado", "sr:7", {**DATOS, "pdf": ""})) == []
    assert asyncio.run(avisos_chat.adjuntos_de("sr.informe_aprobado", "sr:7", {**DATOS, "version": "1.1"})) == []
    monkeypatch.setattr(avisos_chat, "opcional", lambda nombre: None)
    assert asyncio.run(avisos_chat.adjuntos_de("sr.informe_aprobado", "sr:7", DATOS)) == []
