"""backend/tests/test_proyecto_estado.py — el estado de un proyecto de ley ya no cambia en silencio (pendiente 4 de la
auditoría de integraciones, 2026-11-12): «proyecto.estado» y «proyecto.numero_oficial» llegan a las reglas, el chat los
cuenta con su formato y su tarjeta. Sin base; datos inventados."""
import os
from fnmatch import fnmatchcase

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from app import plataforma  # noqa: E402
from app.servicios import avisos_chat, eventos_sistema, redaccion_chat  # noqa: E402

DATOS = {"proyecto": "PL-2025-007", "titulo": "Ley que protege los humedales de prueba", "estado": "Presentado",
         "estado_anterior": "En redacción", "estado_clave": "presentado", "numero_oficial": "1234/2025-CR",
         "fecha_presentacion": "2025-05-02", "responsable_id": 3}


def test_estan_en_el_vocabulario_y_el_nucleo_los_oye():
    for tipo in ("proyecto.estado", "proyecto.numero_oficial"):
        assert tipo in eventos_sistema.VOCABULARIO
        assert any(fnmatchcase(tipo, p) for p, m in plataforma.anfitrion.bus.suscripciones() if m == "nucleo"), tipo
    assert set(eventos_sistema.VOCABULARIO["proyecto.estado"]["campos"]) == set(DATOS)


def test_la_regla_de_fabrica_lo_publica_en_proyectos_de_ley():
    regla = next(r for r in eventos_sistema.FABRICA if r["de_fabrica"] == "canal-proyectos-estado")
    assert regla["evento"] == "proyecto.estado" and regla["destino"] == "canal:proyectos" and regla["activa"]
    assert eventos_sistema.plantilla(regla["texto"], DATOS) == "PL-2025-007: En redacción → Presentado"


def test_el_chat_lo_cuenta_con_su_formato_y_su_tarjeta():
    texto = redaccion_chat.proyecto_estado(DATOS)
    assert "PL-2025-007" in texto and "en redacción → presentado" in texto and "1234/2025-CR" in texto
    sin_numero = redaccion_chat.proyecto_estado({**DATOS, "numero_oficial": ""})
    assert "N.º" not in sin_numero
    t = avisos_chat.tarjeta_de("proyecto.estado", DATOS)
    assert t["titulo"] == "PL-2025-007" and t["icono"] == "proyecto"
    assert "en redacción → presentado" in t["meta"] and "PL N.º 1234/2025-CR" in t["meta"]


def test_la_norma_afectada_esta_en_el_vocabulario_y_tiene_su_tarjeta():
    assert "normas.afectada" in eventos_sistema.VOCABULARIO
    assert any(fnmatchcase("normas.afectada", p) for p, m in plataforma.anfitrion.bus.suscripciones() if m == "nucleo")
    t = avisos_chat.tarjeta_de("normas.afectada", {"norma": "Ley 27444", "origen": "Informe X", "tipo": "modifica"})
    assert t["titulo"] == "Ley 27444" and t["detalle"] == "Informe X modifica"
