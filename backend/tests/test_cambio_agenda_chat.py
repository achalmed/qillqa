"""backend/tests/test_cambio_agenda_chat.py — lo que un documento cambia en la Agenda (2026-11-11): los campos nuevos de la
actividad (`agenda-actividades` v2, también en el bloque `agenda` del recibido) y lo que el chat dice de lo aplicado
(servicios/registro_chat.py). Sin base de datos. Uso: cd backend && .venv/bin/python -m pytest -q tests/test_cambio_agenda_chat.py
"""
import os

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from app.servicios import pegado, registro_chat  # noqa: E402

SUSPENSION = """tipo: documento-recibido
version: 9
asunto: "Suspensión de la sesión ordinaria"
documento: "Oficio Circular N.° 012-2026"
clase: oficio
agenda:
  titulo: "Suspensión de la Novena Sesión Ordinaria de la Comisión de Trabajo"
  tipo: comision
  inicio: 2026-11-11 15:00
  cambio: se suspende
  fecha_anterior: 2026-11-11 15:00
  organo: "Comisión de Trabajo"
  sesion: "Novena Sesión Ordinaria"
  sesion_numero: 9
  temas:
    - "Aprobación del acta"
  motivo: "por ser día no laborable"
"""


def test_el_bloque_agenda_lee_el_cambio_la_sesion_y_los_temas():
    le = pegado.interpretar(SUSPENSION, ("documento-recibido",))
    assert le.valido and not le.avisos
    ag = le.valores["agenda"]
    assert ag["cambio"] == "suspension" and ag["fecha_anterior"] == "2026-11-11T15:00:00"
    assert ag["sesion_numero"] == 9 and ag["temas"] == ["Aprobación del acta"] and ag["motivo"] == "por ser día no laborable"


def test_la_version_1_de_actividades_se_lee_sin_aviso_y_la_2_trae_el_cambio():
    v1 = pegado.interpretar("tipo: agenda-actividades\nversion: 1\nactividades:\n  - titulo: Sesión\n    inicio: 2026-10-20 10:00\n")
    assert v1.valido and not v1.avisos
    v2 = pegado.interpretar("tipo: agenda-actividades\nversion: 2\nactividades:\n  - titulo: Sesión\n    inicio: 2026-11-12 10:00\n"
                            "    cambio: reprogramación\n    fecha_anterior: 2026-11-11 15:00\n")
    assert v2.valido and not v2.avisos and v2.valores["actividades"][0]["cambio"] == "reprogramacion"


def test_lo_que_dice_el_chat_de_lo_aplicado():
    assert registro_chat.mensaje_cambio_agenda({"accion": "actualizado", "cambios": ["Estado: confirmado → suspendido"]}, "Sesión") == \
        " Actualicé en la Agenda «Sesión»: Estado: confirmado → suspendido."
    assert "elíjala en la Mesa de Partes" in registro_chat.mensaje_cambio_agenda({"accion": "elegir"}, "Sesión")
    assert registro_chat.mensaje_cambio_agenda({"accion": "crear"}, "Sesión") == ""
    texto = registro_chat.texto_cambios_agenda({"actualizados": [{"id": 7, "titulo": "Sesión del Pleno", "cambios": ["Lugar: Hemiciclo"]}],
                                                "por_elegir": ["Sesión ordinaria"], "sin_actividad": []})
    assert texto == "; actualicé 1: Sesión del Pleno (Lugar: Hemiciclo); 1 puede(n) ser más de una actividad, elíjala en la Agenda: Sesión ordinaria"
    assert registro_chat.texto_cambios_agenda({"creados": [], "existentes": []}) == ""
