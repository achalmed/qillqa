"""Avisos por clase (2026-12-21, servicios/clases_aviso.py): de qué clase es cada aviso que hoy emite la campana, qué llega
sin haber elegido nada y qué guarda cada elección. Los textos son los de cada módulo: si uno cambia el suyo, esta prueba
dice de qué clase pasaría a ser."""
import pytest

from app.servicios import clases_aviso as ca
from app.servicios import eventos_sistema as ev


@pytest.mark.parametrize(("clase", "tipo", "texto", "destino", "documento", "proyecto"), [
    # Gestión documental y Proyectos de ley (qillqasqa/api/seguimiento.py, documentos.py, proyectos.py)
    ("asignado", "indicacion", "Ana Pérez le encargó el documento: para hoy", "", 12, None),
    ("asignado", "indicacion", "Ana Pérez le encargó firmar el documento.", "", 12, None),
    ("asignado", "compartido", "Ana Pérez compartió con usted el borrador #12: Informe", "", 12, None),
    ("asignado", "documento", "Moción de saludo lista para revisar: Vinchos, aniversario el 3 de enero", "", 12, None),
    ("asignado", "proyecto", "Le sumaron al equipo de PL-01 (redactor).", "resumen", None, 3),
    ("asignado", "proyecto", "PL-01: le encargaron la fase «Consulta».", "fase:2", None, 3),
    ("asignado", "proyecto", "PL-01: nueva tarea para usted — Pedir opinión", "tarea:4", None, 3),
    ("asignado", "proyecto", "PL-01: le asignaron la tarea — Pedir opinión", "tarea:4", None, 3),
    ("asignado", "proyecto", "PL-01: le encargaron redactar «Costo beneficio».", "parte:cb", None, 3),
    ("seguimiento", "proyecto", "PL-01: «Costo beneficio» quedó observada: falta la fuente.", "parte:cb", None, 3),
    ("seguimiento", "indicacion", "Ana Pérez dejó una indicación: revise el anexo", "", 12, None),
    ("seguimiento", "observacion", "Ana Pérez dejó una observación: falta el sello", "", 12, None),
    ("seguimiento", "subsanacion", "Ana Pérez subsanó su observación «falta el sello». Revise…", "", 12, None),
    ("seguimiento", "conformidad", "Ana Pérez dio conformidad a la subsanación de «falta el sello».", "", 12, None),
    ("mensajes", "mencion", "Ana Pérez le mencionó en PL-01: vea esto", "conversacion", None, 3),
    # Mesa de Partes (punku/entradas.py, api_entradas.py, api_casos.py, api_mesa_publica.py)
    ("asignado", "entrada", "Ana Pérez le encargó un documento recibido (responder): «Invitación», plazo 2026-12-24.", "entrada:7", None, None),
    ("asignado", "entrada", "Ana Pérez le encargó en el caso «Agua»: llamar (plazo 2026-12-24)", "", None, None),
    ("plazo", "entrada", "Sin respuesta: venció el plazo (2026-12-20) de «Invitación».", "entrada:7", None, None),
    ("recibidos", "entrada", "Recibido respondido: «Invitación» (el oficio de respuesta pasó a enviado).", "entrada:7", None, None),
    ("recibidos", "entrada", "Subsanación recibida por la mesa virtual: MV-0001 «Pedido».", "entrada:7", None, None),
    # El asunto de un recibido o el título de una tarea ajena no deciden la clase.
    ("recibidos", "entrada", "Recibido respondido: «Informa que le encargó la obra»", "entrada:7", None, None),
    ("seguimiento", "tarea", "Tarea hecha por Ana Pérez: ver a quién le encargaron la obra", "tarea:4", None, None),
    # Tareas y Agenda (minka/tareas.py, acciones.py)
    ("asignado", "tarea", "Nueva tarea para usted: Pedir opinión", "tarea:4", None, None),
    ("seguimiento", "tarea", "Ana Pérez comentó «Pedir opinión»: ya está", "tarea:4", None, None),
    ("plazo", "plazo", "Vence 21/12 18:00: Pedir opinión", "tarea:4", None, None),
    ("plazo", "plazo", "Venció 20/12: Pedir opinión", "tarea:4", None, None),
    ("agenda", "agenda", "Recordatorio: 21/12 09:00 · Sesión · Hemiciclo", "evento:9", None, None),
    ("agenda", "agenda", "Agenda: lo incluyeron en «Sesión» (21/12 09:00)", "evento:9", None, None),
    # Las reglas, el chat, Yachay, OpenProject, las notas y Raphi
    ("plazo", "regla", "Venció sin respuesta: «Invitación» (plazo 2026-12-20).", "entrada:7", None, None),
    ("recibidos", "regla", "Nuevo recibido: «Invitación» de la UGEL (responder).", "entrada:7", None, None),
    ("seguimiento", "regla", "Se numeró Oficio N° 1: «Invitación».", "doc:12", None, None),
    ("firma", "firma", "Por firmar Oficio N° 1: «Invitación».", "doc:12", None, None),
    ("mensajes", "chat", "Ana Pérez: hola", "chat:5:99", None, None),
    ("investigacion", "inteligencia", "Nota publicada: Agua", "inteligencia:nota:3", None, None),
    ("asignado", "openproject", "OpenProject: le asignaron «Pedir opinión» (Despacho)", "op:8", None, None),
    ("otros", "nota", "Recordatorio de tu nota: «llamar»", "evento:9", None, None),
    ("otros", "raphi.trabajo", "Raphi · Descargar video o audio: terminó", "raphi:trabajo:3", None, None),
    ("otros", "", "Algo nuevo", "", None, None),
])
def test_clase_de_cada_aviso_de_hoy(clase, tipo, texto, destino, documento, proyecto):
    assert ca.clase_de(tipo, texto, destino, documento, proyecto) == clase


def test_sin_elegir_nada_llega_lo_de_siempre():
    # «firma» es la única apagada: antes nadie la recibía, así que no quita nada a nadie.
    assert {c for c in ca.CLASES if not ca.quiere(None, c)} == {"firma"}
    assert ca.quiere(None, "chat") and ca.quiere({}, "prueba") and ca.quiere(None, "")


def test_apagar_y_encender():
    assert not ca.quiere({"plazo": False}, "plazo") and ca.quiere({"plazo": False}, "agenda")
    assert not ca.quiere({"mensajes": False}, "chat")          # el chat dice «chat»; en Mi perfil es «Mensajes»
    assert ca.quiere({"firma": True}, "firma")
    apagadas = {c: False for c in ca.CLASES}
    assert not any(ca.quiere(apagadas, c) for c in ca.CLASES) and ca.quiere(apagadas, "prueba")


def test_se_guarda_solo_lo_que_se_aparta_del_inicio():
    assert ca.solo_lo_cambiado({"plazo": False, "agenda": True, "firma": True}) == {"plazo": False, "firma": True}
    assert ca.limpiar({"plazo": "no", "inventada": True, "agenda": False}) == {"agenda": False}
    assert ca.limpiar(None) == {} == ca.limpiar(["plazo"])


def test_la_vista_de_mi_perfil():
    v = ca.vista({"plazo": False})
    assert [x["clave"] for x in v] == list(ca.CLASES)
    assert {x["clave"] for x in v if not x["activa"]} == {"firma", "plazo"}
    assert all(x["nombre"] and x["detalle"] for x in v)


def test_las_reglas_que_avisan_lo_que_espera_firma():
    reglas = {r["de_fabrica"]: r for r in ev.FABRICA if r["destino"] == "piden_firma"}
    assert set(reglas) == {"aviso-por-firmar", "aviso-por-firmar-de-nuevo", "aviso-por-enviar"}
    assert all(r["accion"] == "notificar" for r in reglas.values())
