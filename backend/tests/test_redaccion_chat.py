"""backend/tests/test_redaccion_chat.py — los mensajes del sistema escritos como los del equipo en
Telegram (servicios/redaccion_chat.py): estado del expediente, comunicado de lo recibido, agenda,
documento, programación del día y la regla que decide si se usan. Sin base de datos.
Uso: cd backend && .venv/bin/python -m pytest -q tests/test_redaccion_chat.py
"""
import os
import re
from datetime import date, datetime
from types import SimpleNamespace as NS
from zoneinfo import ZoneInfo

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from rimay import chat
from app.servicios import avisos_chat, redaccion_chat as r  # noqa: E402

LIMA = ZoneInfo("America/Lima")


import pytest as _pytest  # noqa: E402


@_pytest.fixture(autouse=True)
def _rotulos_sin_negrita(monkeypatch):
    """Estas pruebas miran el CONTENIDO de cada aviso; la negrita de las etiquetas (2026-11-09) la prueba
    `test_las_etiquetas_van_en_negrita` de test_redaccion_chat.py."""
    monkeypatch.setattr(r, "resaltar_etiqueta", lambda linea: linea)


def test_estado_del_expediente_como_la_captura():
    texto = r.seguimiento({
        "expediente_entidad": "2026-00306144", "destino": "MEF", "numero": "OFICIO N°0018-2026-2027-ABC-CD/CRP",
        "asunto": "Pedido de información sobre el incumplimiento del plazo", "estado_propuesto": "sin_respuesta",
        "ubicacion": "Dirección de Política Fiscal en Pensiones", "responsable_entidad": "", "ultima_fecha": "2026-09-08",
        "plazo_legal": {}, "pendientes": ["que la Dirección evalúe y elabore la respuesta al pedido de informe"],
    }, date(2026, 9, 8))
    lineas = texto.splitlines()
    assert lineas[0] == "📄 Expediente N° 2026-00306144 (MEF)"
    assert lineas[1] == "📑 *OFICIO N°0018-2026-2027-ABC-CD/CRP*"
    # El asunto, en su bloque, igual en todos los avisos (2026-11-09).
    assert '\n\n📝 ASUNTO:\n"Pedido de información sobre el incumplimiento del plazo"\n\n' in texto
    assert "👤 Responsable: no indicado" in texto
    assert "📅 Recibido: 08/09/2026 · ⏱️ 0 días sin movimiento" in texto
    assert "⚖️ Plazo legal: no indicado" in texto
    # Sin párrafos (2026-11-14): al final, una sola línea de estado con lo que falta; sin historial, sin su bloque.
    assert lineas[-1] == "🔵 Estado: RECIBIDO · falta: que la Dirección evalúe y elabore la respuesta al pedido de informe"
    assert "Qué falta" not in texto and "¿Terminado?" not in texto and "EN RESUMEN" not in texto and "HISTORIAL" not in texto
    assert "\n\n\n" not in texto


def test_estado_del_expediente_fuera_de_plazo_y_respondido():
    base = {"numero": "OF-1", "estado_propuesto": "en_tramite", "ultima_fecha": "2026-09-22",
            "plazo_legal": {"norma": "TUO de la Ley 27806", "articulo": "11, literal b", "dias": 10, "vence": "2026-10-06"}}
    vencido = r.seguimiento(base, date(2026, 10, 10))
    assert vencido.endswith("🔴 Estado: EN TRÁMITE · fuera de plazo")
    assert "⚖️ Plazo legal: 10 días hábiles (TUO de la Ley 27806, art. 11, literal b) → vence 06/10/2026 · FUERA DE PLAZO (vencido)" in vencido
    assert "📄 *ESTADO DEL DOCUMENTO*" in vencido  # sin expediente de la entidad
    hecho = r.seguimiento({**base, "estado_propuesto": "respondido", "resumen": "ya contestaron."}, date(2026, 10, 10))
    assert hecho.endswith("🟢 Estado: RESPONDIDO · finalizado") and "· cumplido" in hecho and "ya contestaron" not in hecho


def test_la_invitacion_cuenta_por_el_dia_del_evento():
    """2026-12-16: decía «PLAZO: 25/11/2026 (vencido hace 21 días)» de un encuentro del 14 y 15 de diciembre."""
    d = {"documento": "Oficio N.º 1-2026", "remitente": "Bancada", "asunto": "Invitación al encuentro del 14 y 15 de diciembre",
         "atencion": "agendar", "plazo": "2026-12-15", "plazo_origen": "evento"}
    t = r.recibido(d, date(2026, 11, 23))
    assert "🗓️ FECHA DEL EVENTO: 15/12/2026 (22 días)" in t and "⏳ PLAZO" not in t and "🟡 MEDIA" in t
    assert "FECHA DEL EVENTO: 15/12/2026 (es hoy)" in r.recibido(d, date(2026, 12, 15)) and "🔴 ALTA" in r.recibido(d, date(2026, 12, 15))
    pasado = r.recibido(d, date(2026, 12, 16), "vencida")
    assert "(ya pasó)" in pasado and "ACTIVIDAD YA REALIZADA" in pasado and "vencido" not in pasado


def test_comunicado_de_lo_recibido():
    d = {"documento": "OFICIO N.° 0234-2026-GRA/GR", "remitente": "Gobierno Regional de Ayacucho", "remitente_cargo": "Gerencia General",
         "fecha_documento": "2026-08-12", "fecha_recepcion": "2026-08-14", "via": "std", "std_numero": "0004521",
         "asunto": "«Solicita opinión técnica»", "resumen": "Pide opinión sobre el proyecto. Adjunta informe técnico.",
         "atencion": "responder", "plazo": "2026-08-22", "responsable": "Ana Quispe"}
    t = r.recibido(d, date(2026, 8, 14))
    assert t.startswith("📌 *NUEVO DOCUMENTO RECIBIDO*\n\n📄 *OFICIO N.° 0234-2026-GRA/GR*")
    assert "🏛️ Remitente: Gobierno Regional de Ayacucho, Gerencia General" in t
    assert "📥 Recibido: 14/08/2026 (STD)" in t and "🔖 Registro STD: N.° 0004521" in t
    assert '📝 ASUNTO:\n"Solicita opinión técnica"' in t
    assert "🔍 CONTENIDO:\n- Pide opinión sobre el proyecto.\n- Adjunta informe técnico." in t
    assert "⏳ PLAZO: 22/08/2026 (8 días)" in t and "🚦 PRIORIDAD: 🟡 MEDIA" in t
    assert "🚦 PRIORIDAD: 🔴 ALTA" in r.recibido(d, date(2026, 8, 20))
    assert "PLAZO VENCIDO (2 días)" in r.recibido(d, date(2026, 8, 24), "vencida")
    info = r.recibido({**d, "atencion": "conocimiento", "plazo": ""}, date(2026, 8, 14))
    assert "✅ ACCIÓN REQUERIDA: Ninguna — solo conocimiento." in info and "🟢 INFORMATIVO" in info and "⏳" not in info
    # Lo que no consta no se escribe.
    corto = r.recibido({"asunto": "Invita", "clase": "invitacion"}, date(2026, 8, 14))
    assert "NO INDICA" not in corto and "📄 *INVITACION*" in corto and "⏳" not in corto
    # Quién envía, siempre (2026-11-14): sin remitente ni entidad, se dice que no se indicó.
    assert "🏛️ Remitente: no indicado" in corto
    resp = r.recibido({**d, "respuesta": "OFICIO N°0300"}, date(2026, 8, 20), "respondida")
    assert "📤 Respondido con: *OFICIO N°0300*" in resp and "PRIORIDAD" not in resp


def test_el_recibido_dice_quien_envia_y_su_sede():
    d = {"documento": "OFICIO N.° 029-2026", "remitente": "Federación de Ejemplo", "remitente_cargo": "Secretario General",
         "remitente_tipo": "organizacion", "remitente_departamento": "Junín", "asunto": "Pide audiencia"}
    t = r.recibido(d, date(2026, 11, 11))
    assert "🏛️ Remitente: Federación de Ejemplo, Secretario General\n🏷️ Organización · Junín\n" in t
    assert "🏷️ Entidad pública\n" in r.recibido({**d, "remitente_tipo": "entidad_publica", "remitente_departamento": ""}, date(2026, 11, 11))
    # Sin tipo (una Punku anterior) o del Congreso, la línea no va.
    assert "🏷️" not in r.recibido({**d, "remitente_tipo": "congreso"}, date(2026, 11, 11))
    assert "🏷️" not in r.recibido({k: v for k, v in d.items() if k != "remitente_tipo"}, date(2026, 11, 11))


def test_agenda_y_recordatorio():
    inicio = datetime(2026, 9, 3, 10, 0, tzinfo=LIMA)
    d = {"titulo": "Décima Sesión Ordinaria de la Comisión de Educación", "tipo": "comision", "inicio": inicio,
         "fin": datetime(2026, 9, 3, 12, 0, tzinfo=LIMA), "lugar": "Sala Grau", "modalidad": "presencial",
         "participantes": ["Ana", "Luis"], "descripcion": "Agenda: predictamen sobre infraestructura educativa rural."}
    t = r.agenda(d, datetime(2026, 9, 1, 8, 0, tzinfo=LIMA))
    assert t.startswith("👥 *COMISIÓN — NUEVA SESIÓN*\n\n📌 *Décima Sesión Ordinaria")
    assert "📅 Fecha: Jueves 03/09/2026" in t and "🕒 Hora: 10:00 h – 12:00 h" in t and "📍 Lugar: Sala Grau" in t
    assert "💻 Modalidad: Presencial" in t and "👤 Participa: Ana, Luis" in t and "🔍 DETALLE:" in t
    assert "🚦 PRIORIDAD: 🔴 ALTA" in t
    assert "🟡 MEDIA" in r.agenda(d, datetime(2026, 8, 20, 8, 0, tzinfo=LIMA))
    pleno = r.agenda({**d, "tipo": "pleno", "modalidad": "virtual", "enlace": "https://ejemplo", "lugar": ""}, datetime(2026, 8, 20, tzinfo=LIMA))
    assert pleno.startswith("🏛️ *PLENO — NUEVA SESIÓN*") and "💻 Modalidad: Virtual · https://ejemplo" in pleno
    rec = r.agenda(d, datetime(2026, 9, 3, 9, 30, tzinfo=LIMA), recordatorio=True)
    assert rec.startswith("⏰ *SE ACERCA LA COMISIÓN*") and rec.endswith("⏱️ Empieza en 30 min") and "PRIORIDAD" not in rec
    # Otro tipo: «SE ACERCA»; una serie dice cómo se repite (2026-11-09).
    otro = r.agenda({**d, "tipo": "despacho", "repeticion": "Cada semana: mié"}, datetime(2026, 9, 3, 9, 30, tzinfo=LIMA), recordatorio=True)
    assert otro.startswith("⏰ *SE ACERCA*\n") and "🔁 Se repite: Cada semana: mié" in otro


def test_documento_programacion_y_firma():
    t = r.documento({"numero": "OFICIO N°0142-2026-2027", "asunto": "Traslada pedido", "destinatario": "Juan Pérez", "institucion": "MINSA"}, "FIRMADO")
    assert t.startswith("✍️ *DOCUMENTO FIRMADO — LISTO PARA ENVIAR*\n\n📑 *OFICIO N°0142-2026-2027*")
    assert "👤 Para: Juan Pérez — MINSA" in t and t.endswith("📌 Qué sigue: enviarlo y guardar el cargo de recepción.")
    p = r.programacion({"fecha": "2026-10-19", "n": 2, "actividades": [{"hora": "08:30", "titulo": "Pleno", "lugar": "Hemiciclo"},
                                                                       {"hora": "Todo el día", "titulo": "Semana", "lugar": ""}]})
    assert "📅 Lunes 19/10/2026 · 2 actividades" in p and "🕘 *08:30* · Pleno\n📍 Hemiciclo\n\n🕘 *Todo el día*" in p   # sin sangría y un renglón entre horas (2026-11-10)
    viejo = r.programacion({"fecha": "2026-10-19", "n": 1, "resumen": "09:00 Reunión · Sala"})
    assert "🕘 *09:00* · Reunión · Sala" in viejo
    assert r.firma_de("entrada.registrada") == "Mesa de Partes" and r.firma_de("documento.seguimiento") == "Seguimiento"
    assert r.firma_de("documento.estado") == "Documentos" and r.firma_de("evento.recordatorio") == "Agenda"
    from qillqasqa.servicios.actuaciones import fecha_movimiento   # de Gestión documental desde Qillqasqa Q4a

    assert fecha_movimiento([{"fecha": "2026-09-01", "clase": "envio"}, {"fecha": "2026-09-05", "clase": "derivacion"},
                             {"fecha": "2026-09-09", "clase": "llamada"}]) == "2026-09-05"


def test_la_regla_cambiada_por_quien_administra_manda():
    assert avisos_chat.usa_redaccion(NS(texto="", de_fabrica=""))
    assert avisos_chat.usa_redaccion(NS(texto="Nuevo recibido de {remitente}: «{asunto}» · {atencion} · plazo {plazo}", de_fabrica="canal-recibidos"))
    assert not avisos_chat.usa_redaccion(NS(texto="Llegó: {asunto}", de_fabrica="canal-recibidos"))
    assert not avisos_chat.usa_redaccion(NS(texto="Algo: {asunto}", de_fabrica=""))


def test_temas_propios_con_nombre_del_entorno():
    claves = {t["clave"] for t in chat.temas_propios()}
    assert claves == {"bancada", "grupo-parlamentario", "radio", "denuncias", "recibidos-region"}
    assert all(c in chat.CATEGORIA_FABRICA for c in claves)
    assert not claves & {c["clave"] for c in chat.FABRICA}


def test_lista_y_avisos_sin_asteriscos_ni_saltos():
    assert chat.texto_llano("📌 *NUEVO DOCUMENTO RECIBIDO*\n\n📄 *OF-1*") == "📌 NUEVO DOCUMENTO RECIBIDO · 📄 OF-1"
    assert chat.vista_previa("2 * 3 = 6") == "2 * 3 = 6"


def test_tarea_creada_y_regla_del_mensaje():
    t = r.tarea({"titulo": "Revisar el oficio", "responsable": "Ana", "vence": datetime(2026, 10, 20, 10, 0, tzinfo=LIMA), "con_hora": True,
                 "prioridad": "alta", "descripcion": "Cotejar con el cargo."}, date(2026, 10, 18), "creada")
    assert t.startswith("📋 *TAREA CREADA*\n\n📌 *Revisar el oficio*")
    assert "⏳ Vence: Martes 20/10/2026 a las 10:00 h (2 días)" in t and "🚦 Prioridad: 🔴 ALTA" in t and t.endswith("- Cotejar con el cargo.")
    assert "Prioridad" not in r.tarea({"titulo": "X", "prioridad": "normal"}, date(2026, 10, 18), "creada")
    assert avisos_chat.regla_del_mensaje(["3:notificar→2", "21:publicar→canal:33:mensaje:812"], 812) == 21
    assert avisos_chat.regla_del_mensaje(["21:publicar→canal:33:mensaje:812"], 813) is None


def test_las_etiquetas_van_en_negrita(monkeypatch):
    """2026-11-09: «👤 Propone: Ana» → «👤 *Propone:* Ana»; las viñetas, los títulos y lo que ya está en negrita, igual."""
    monkeypatch.undo()
    assert r.resaltar_etiqueta("👤 Propone: Ana Pérez") == "👤 *Propone:* Ana Pérez"
    assert r.resaltar_etiqueta("🚦 PRIORIDAD: 🟡 MEDIA") == "🚦 *PRIORIDAD:* 🟡 MEDIA"
    assert r.resaltar_etiqueta("- Agenda: predictamen") == "- Agenda: predictamen"
    assert r.resaltar_etiqueta("📝 QUÉ PROPONE:") == "📝 QUÉ PROPONE:"
    assert r.resaltar_etiqueta("📌 *Título: con dos puntos*") == "📌 *Título: con dos puntos*"
    assert r.resaltar_etiqueta("Nota: sin emoji") == "Nota: sin emoji"
    t = r.armar("🗓️ *AGENDA*", ["📅 Fecha: Jueves 03/09/2026", "📍 Lugar: Sala Grau"])
    assert t == "🗓️ *AGENDA*\n\n📅 *Fecha:* Jueves 03/09/2026\n📍 *Lugar:* Sala Grau"


def test_la_actividad_registrada_despues_de_realizada_lo_dice(monkeypatch):
    """2026-11-09: registrada semanas después, no es «nueva» ni tiene prioridad; va con su fecha y dice cuándo se registró."""
    from datetime import datetime, timezone

    from app.servicios import redaccion_chat as r

    ahora = datetime(2026, 11, 9, 15, 0, tzinfo=timezone.utc)
    texto = r.agenda({"titulo": "Reunión con la DREA", "tipo": "despacho", "inicio": "2026-10-27T15:00:00+00:00"}, ahora)
    assert texto.startswith("🗓️ *AGENDA — ACTIVIDAD YA REALIZADA*")
    assert "PRIORIDAD" not in texto and "Se registró el 09/11/2026, después de realizarse." in texto
    assert "27/10/2026" in texto
    pleno = r.agenda({"titulo": "Sesión", "tipo": "pleno", "inicio": "2026-10-27T15:00:00+00:00"}, ahora)
    assert pleno.startswith("🏛️ *PLENO — SESIÓN YA REALIZADA*")
    futura = r.agenda({"titulo": "Sesión", "tipo": "pleno", "inicio": "2026-11-12T15:00:00+00:00"}, ahora)
    assert futura.startswith("🏛️ *PLENO — NUEVA SESIÓN*") and "PRIORIDAD" in futura


def test_una_respuesta_a_lo_que_enviamos_lo_dice():
    """2026-11-09, prueba en vivo: los temas «Respuestas» mostraban «NUEVO DOCUMENTO RECIBIDO»."""
    from datetime import date

    from app.servicios import redaccion_chat as rc

    t = rc.recibido({"documento": "Oficio N° 1848-2026-GRA", "remitente": "Gobierno Regional", "tema_chat": "respuestas-pedidos",
                     "responde_a": "OF-0205-2026", "etiqueta_pedido": "Atiende en parte", "atencion": "conocimiento"}, date(2026, 11, 9))
    assert t.startswith("📨 *RESPUESTA A UN PEDIDO DE INFORMACIÓN*")
    assert "↩️ Responde a: *OF-0205-2026*" in t and "📊 Respuesta: Atiende en parte" in t
    otra = rc.recibido({"documento": "Carta 105", "tema_chat": "respuestas-externas"}, date(2026, 11, 9))
    assert otra.startswith("📨 *RESPUESTA A UN DOCUMENTO DEL DESPACHO*")
    assert rc.recibido({"documento": "Oficio 1", "tema_chat": "recibidos"}, date(2026, 11, 9)).startswith("📌 *NUEVO DOCUMENTO RECIBIDO*")


def test_los_formatos_de_los_temas_que_no_tenian():
    """2026-11-09, Edison: «si no tuviera un formato de cómo se envía, generemos su estructura»: cada tema, su formato."""
    hoy = date(2026, 11, 9)
    t = r.solicitud_reunion({"titulo": "Reunión con la UGEL Huanta", "tipo_nombre": "Reunión", "inicio": "2026-11-12T10:00:00-05:00",
                             "lugar": "Despacho", "descripcion": "Piden tratar la plaza docente."})
    assert t.startswith("🤝 *SOLICITUD DE REUNIÓN — POR CONFIRMAR*") and "🔍 DETALLE:\nPiden tratar" in t
    # Cada recibido en sus líneas, con el asunto entero (2026-12-03, el diputado: «esas notificaciones completas»).
    p = r.plazos({"recibidos": [{"id": 1, "documento": "OF-1", "remitente": "GRA", "asunto": "Pide la plaza docente",
                                 "plazo": "2026-11-11"}],
                  "tareas": [{"titulo": "Responder a la UGEL", "responsable": "Ana", "vence": "2026-11-10"}]}, hoy)
    assert "📥 RECIBIDOS SIN RESPONDER:\n- OF-1 · vence 11/11/2026 (2 días)\n  👤 GRA\n  📝 «Pide la plaza docente»" in p
    assert "📋 TAREAS ABIERTAS:\n- Responder a la UGEL · Ana" in p
    assert "Nada vence" in r.plazos({}, hoy)
    c = r.contacto({"nombre": "Ana Quispe", "cargo": "Directora", "institucion": "UGEL Huanta", "celular": "999999999"})
    assert "👤 *Ana Quispe*" in c and "📱 Celular: 999999999" in c
    assert "📚 NORMAS QUE CAMBIARON:\n- Ley 1: derogada" in r.alerta_normativa({"documento": "OF-3", "nivel": "alto", "normas": [{"nombre": "Ley 1", "motivo": "derogada"}]})
    assert '📝 NORMA:\n"Decreto Supremo 1"' in r.norma_del_dia({"titulo": "Decreto Supremo 1", "entidad": "MEF", "tocan": [{"nombre": "Ley 2"}]})
    assert "🔢 N.°: 123/2026-CR" in r.proyecto_congreso({"numero": "123/2026-CR", "estado": "En comisión", "titulo": "Ley X"})
    assert r.cuaderno({"titulo": "Canon", "tema": "Minería", "tipo": "hallazgo", "contenido": "Una. Dos."}).startswith("📓 *CUADERNO")
    assert r.material({"titulo": "Visita"}, "oficial").startswith("📸 *FOTO OFICIAL")
    assert "✨ LO NUEVO:\n- Algo nuevo" in r.novedades({"version": "Unreleased", "items": ["Algo nuevo"]})
    assert "📝 AVISO:\nLlegó una actualización" in r.aviso_despacho({"texto": "Llegó una actualización"})
    assert "💡 CÓMO SE USA:\n- Mande un PDF" in r.guia_tema("Herramientas · PDF", "Unir y comprimir.", ["Mande un PDF"])
    assert "⏰ Vencidos: 2" in r.pendientes({"vencidas": 2, "proximos": [{"remitente": "GRA", "plazo": "2026-11-11"}]})
    assert r.recibido({"documento": "OF-9", "asunto": "Invitación"}, hoy, "archivada").startswith("📁 *ARCHIVADO PARA CONOCIMIENTO*")
    assert r.documento({"numero": "ACTA-1", "asunto": "Reunión"}, "ACTA").startswith("📝 *ACTA Y ACUERDOS*")


def test_el_aporte_de_afuera():
    """2026-11-09 (prompt 27): una denuncia de Facebook, con su bloque de resumen y lo que pide."""
    t = r.aporte({"clase": "denuncia", "titulo": "Obra paralizada en Huanta", "autor": "Vecinos de Huanta", "origen": "facebook",
                  "fecha": "2026-11-08", "distrito": "Huanta", "resumen": "La obra lleva tres meses parada.", "pedido": "Que se fiscalice.",
                  "accion_sugerida": "pedido_de_informacion", "prioridad": "alta", "verificacion": "por_verificar"})
    assert t.startswith("🚨 *DENUNCIA*") and "📲 Llegó por: Facebook" in t
    assert "🔍 RESUMEN:\nLa obra lleva tres meses parada." in t and "🙋 QUÉ PIDE:\nQue se fiscalice." in t
    assert "🚦 PRIORIDAD: 🔴 ALTA" in t and "⚠️ Por verificar." in t


def test_las_novedades_se_leen_solas():
    """2026-11-09: las viñetas del CHANGELOG salían cortadas a media línea y con sus dos puntos."""
    from app.servicios.muestras_chat import leer_novedades

    texto = ("# Cambios\n\n## [Unreleased]\n\n- **Cada tema con su formato** (2026-11-09; Edison: «todo»):\n  - una subviñeta\n"
             "- Qillqa y Telegram, sincronizados: los avisos\n  van con sus archivos.\n\n## 1.0.0\n\n- viejo\n")
    n = leer_novedades(texto, date(2026, 11, 10))
    assert n["version"] == "actualización del 10/11/2026"
    assert n["items"] == ["Cada tema con su formato", "Qillqa y Telegram, sincronizados: los avisos van con sus archivos."]


def test_los_temas_de_la_sesion_van_breves_en_el_aviso_y_en_la_programacion():
    """2026-11-11 (Edison): la agenda de la sesión, breve y como viene; sin temas, nada."""
    inicio = datetime(2026, 11, 11, 15, 0, tzinfo=LIMA)
    d = {"titulo": "Sesión ordinaria de la Comisión de Trabajo", "tipo": "comision", "inicio": inicio, "lugar": "Sala Grau",
         "temas": ["6.1 Presentación de la superintendenta de SUNAFIL.", "6.2 Predictamen de la Ley 27669.", "y 2 más"],
         "notas": "Convoca: el presidente.", "descripcion": "- 6.1 …\nConvoca: el presidente."}
    t = r.agenda(d, datetime(2026, 11, 9, 8, 0, tzinfo=LIMA))
    assert "📋 TEMAS:\n- 6.1 Presentación de la superintendenta de SUNAFIL.\n- 6.2 Predictamen de la Ley 27669.\n- y 2 más" in t
    assert "🔍 DETALLE:\n- Convoca: el presidente." in t and "6.1 …" not in t     # el detalle, sin repetir los temas
    rec = r.agenda(d, datetime(2026, 11, 11, 13, 0, tzinfo=LIMA), recordatorio=True)
    assert "📋 TEMAS:" in rec and "DETALLE" not in rec
    assert "TEMAS" not in r.agenda({**d, "temas": [], "notas": ""}, datetime(2026, 11, 9, 8, 0, tzinfo=LIMA))
    p = r.programacion({"fecha": "2026-11-11", "n": 1, "actividades": [
        {"hora": "15:00", "titulo": "Sesión ordinaria de la Comisión de Trabajo", "lugar": "Sala Grau", "temas": ["6.1 SUNAFIL", "y 3 más"]}]})
    assert "🕘 *15:00* · Sesión ordinaria de la Comisión de Trabajo\n📍 Sala Grau\n- 6.1 SUNAFIL\n- y 3 más" in p


def test_el_recordatorio_de_una_serie_pide_su_ocurrencia(monkeypatch):
    """2026-11-11: Minka da lo de la fecha del recordatorio (su hora, el título sin ordinal, su responsable)."""
    import asyncio

    pedidos = []

    class Agenda:
        def tipos(self):
            return {"comision": "Comisión"}

        def modalidades(self):
            return {"presencial": "Presencial"}

        async def evento(self, evid, ocurrencia=None):
            pedidos.append((evid, ocurrencia))
            return {"titulo": "Sesión ordinaria de la Comisión de Trabajo", "tipo": "comision",
                    "inicio": "2026-11-11T15:00:00-05:00", "fin": "2026-11-11T18:00:00-05:00", "todo_el_dia": False,
                    "lugar": "Sala Grau", "modalidad": "presencial", "enlace": "", "descripcion": "", "estado": "confirmado",
                    "participantes": [], "responsable_id": None, "recurrencia": {"frecuencia": "semanal"},
                    "repeticion": "Cada semana: mié", "temas": [], "notas": ""}

    import tiqsi.modulo
    monkeypatch.setattr(tiqsi.modulo, "opcional", lambda nombre: Agenda() if nombre == "agenda.v1" else None)
    t = asyncio.run(r.componer(None, "evento.recordatorio", "evento:76", {"inicio": "2026-11-11T15:00:00-05:00"},
                               datetime(2026, 11, 11, 13, 0, tzinfo=LIMA)))
    assert pedidos == [(76, "2026-11-11T15:00:00-05:00")]
    assert "📌 *Sesión ordinaria de la Comisión de Trabajo*" in t and "Miércoles 11/11/2026" in t and "Responsable" not in t


# --- 2026-11-14: quién envía, siempre y con el nombre de la entidad ------------------------------------------------------


def test_el_recibido_dice_cual_entidad_envia():
    """Captura 7: «Entidad pública · Ayacucho» sin decir cuál. Con persona, la persona y su cargo; debajo, el tipo, la
    entidad por su nombre y la sede."""
    d = {"documento": "Oficio N.º 171-2026", "remitente": "Ing. Hernando Ejemplo", "remitente_cargo": "Director General",
         "remitente_tipo": "entidad_publica", "remitente_departamento": "Ayacucho",
         "remitente_entidad": "Instituto de Educación Superior Tecnológico Público Ejemplo", "asunto": "Pide presupuesto"}
    t = r.recibido(d, date(2026, 11, 14))
    assert ("🏛️ Remitente: Ing. Hernando Ejemplo, Director General\n"
            "🏷️ Entidad pública: Instituto de Educación Superior Tecnológico Público Ejemplo · Ayacucho\n") in t
    # Vale para todos los tipos; sin tipo conocido (el Congreso, una Punku anterior), «Institución».
    assert "🏷️ Organización: Instituto" in r.recibido({**d, "remitente_tipo": "organizacion"}, date(2026, 11, 14))
    assert "🏷️ Institución: Instituto" in r.recibido({**d, "remitente_tipo": "congreso"}, date(2026, 11, 14))


def test_el_recibido_de_una_organizacion_sin_persona_la_nombra_de_remitente():
    """Captura 6: una organización sin persona no decía quién enviaba. La entidad va de remitente; debajo, tipo y sede."""
    d = {"documento": "Oficio N° 17-2026-FEC", "remitente": "", "remitente_tipo": "organizacion",
         "remitente_departamento": "Ayacucho", "remitente_entidad": "Federación de Cafetaleros de Ejemplo",
         "asunto": "Solicita modificar el límite"}
    t = r.recibido(d, date(2026, 11, 14))
    assert "🏛️ Remitente: Federación de Cafetaleros de Ejemplo\n🏷️ Organización · Ayacucho\n" in t
    # El remitente registrado ES la entidad (sin persona): va una vez.
    t = r.recibido({**d, "remitente": "FEDERACIÓN DE CAFETALEROS DE EJEMPLO"}, date(2026, 11, 14))
    assert "🏛️ Remitente: Federación de Cafetaleros de Ejemplo\n🏷️ Organización · Ayacucho\n" in t
    # Sin entidad ni persona, pero con cargo: el cargo; sin nada, «no indicado» (también en las variantes).
    assert "🏛️ Remitente: Alcaldía\n" in r.recibido({"remitente_cargo": "Alcaldía", "asunto": "x"}, date(2026, 11, 14))
    assert "🏛️ Remitente: no indicado" in r.recibido({"asunto": "x"}, date(2026, 11, 14), "asignada")


def test_quien_envia_no_repite_el_cargo():
    assert r.quien_envia({"remitente": "Ana Ejemplo, Alcaldesa", "remitente_cargo": "Alcaldesa"}) == ("Ana Ejemplo, Alcaldesa", "")


def test_componer_un_recibido_lee_la_entidad_del_directorio_o_el_membrete(monkeypatch):
    """La entidad, del Directorio por `remitente_institucion_id`; sin vínculo, el membrete que Punku da."""
    import asyncio

    from tiqsi import modulo

    ficha = {"documento": "OF-1", "clase": "oficio", "remitente": "Ana Ejemplo", "remitente_cargo": "Alcaldesa",
             "fecha_documento": "", "fecha_recepcion": "2026-11-13", "via": "correo", "std_numero": "", "resumen": "",
             "atencion": "conocimiento", "plazo": "", "asunto": "Pide", "responsable_id": None, "respuesta_documento_id": None,
             "remitente_tipo": "entidad_publica", "remitente_departamento": "Ayacucho", "remitente_institucion_id": 7,
             "remitente_membrete": "Municipalidad (membrete)"}

    class Recibidos:
        async def fichas(self, ids):
            return {1: dict(ficha)}

    class Directorio:
        async def fichas(self, personas, instituciones):
            return {"personas": {}, "instituciones": {7: {"nombre": "Municipalidad Distrital de Ejemplo"}}}

    capacidades = {"recibidos.v1": Recibidos(), "directorio.v1": Directorio()}
    monkeypatch.setattr(modulo, "opcional", lambda nombre: capacidades.get(nombre))
    ahora = datetime(2026, 11, 13, 19, 0, tzinfo=LIMA)
    t = asyncio.run(r.componer(None, "entrada.registrada", "entrada:1", {}, ahora))
    assert "🏷️ Entidad pública: Municipalidad Distrital de Ejemplo · Ayacucho" in t
    del capacidades["directorio.v1"]
    t = asyncio.run(r.componer(None, "entrada.registrada", "entrada:1", {}, ahora))
    assert "🏷️ Entidad pública: Municipalidad (membrete) · Ayacucho" in t


# --- 2026-11-14: el seguimiento es un historial ------------------------------------------------------------------------


def test_el_seguimiento_es_un_historial_con_una_linea_de_estado():
    """Capturas 11 y 12: en vez de «Qué falta… ¿Terminado?… EN RESUMEN» en párrafos, el movimiento del documento (lo más
    antiguo arriba, como la ruta de Qillqa) y al final una sola línea de estado."""
    historial = [
        {"fecha": "2026-11-12", "clase": "derivacion", "clase_texto": "Derivación", "oficina": "",
         "destino": "Dirección Regional de Educación (DREA)", "texto": "Copia en Dirección; reunión pendiente"},
        {"fecha": "2026-11-11", "clase": "recepcion", "clase_texto": "Recibido por la entidad", "oficina": "GORE",
         "texto": "Cargo sin acreditar en la fuente."},
        {"fecha": "2026-11-12", "clase": "registro", "clase_texto": "Registrado en su mesa de partes", "oficina": "GORE",
         "texto": ""},
    ]
    t = r.seguimiento({"numero": "OF-214", "estado_propuesto": "en_tramite", "asunto": "Reunión de trabajo",
                       "pendientes": ["Wilfredo Ejemplo (destinatario, Gobernador Regional): falta el cargo o aviso de recepción "
                                      "en su mesa de partes; la ficha registra un cargo del 11/11"],
                       "historial": historial, "resumen": "un párrafo que ya no va"}, date(2026, 11, 12))
    assert ("📋 HISTORIAL:\n"
            "🔹 *11/11* · GORE: Recibido por la entidad. Cargo sin acreditar en la fuente.\n"
            "🔹 *12/11* · DREA: Derivación. Copia en Dirección; reunión pendiente.\n"
            "🔹 *12/11* · GORE: Registrado en su mesa de partes.\n\n") in t
    assert t.endswith("🟡 Estado: EN TRÁMITE · falta el cargo o aviso de recepción en su mesa de partes")
    assert "un párrafo" not in t and "Qué falta" not in t


def test_el_historial_largo_dice_cuantos_quedan_fuera():
    movs = [{"fecha": f"2026-11-{d:02d}", "clase": "llamada", "clase_texto": "Llamada", "texto": f"Llamada {d}"} for d in range(1, 11)]
    lineas = r.lineas_historial(movs)
    assert lineas[0] == "▫️ 2 movimientos anteriores en Qillqa" and len(lineas) == 1 + r.MAX_MOVIMIENTOS
    # El detalle que ya empieza con el rótulo no lo repite; sin quién, solo la fecha.
    assert lineas[-1] == "🔹 *10/11*: Llamada 10."
    assert r.lineas_historial([{"fecha": "2026-11-03", "clase": "nota", "texto": "x" * 300}])[0].endswith("…")
    assert r.lineas_historial(None) == []


# --- el registro revisado antes de registrar (2026-11-14, docs/plataforma/propuesta-registro-recibidos.md §4) ---------


def test_recibido_dice_su_naturaleza_y_para_quien_es():
    d = {"documento": "Oficio N.° 12-2026-X", "remitente": "Ana Quispe", "asunto": "Invitación al aniversario",
         "naturaleza": "invitacion_ceremonia", "dirigido": "masivo", "destinatarios_total": 85, "atencion": "conocimiento"}
    t = r.recibido(d, date(2026, 11, 14))
    assert t.startswith("🎖️ *INVITACIÓN A UNA CEREMONIA*")
    assert "📬 Distribución masiva a 85 destinatarios: el despacho es uno más" in t
    assert "🟢 INFORMATIVO" in t
    traslado = r.recibido({**d, "naturaleza": "", "dirigido": "traslado", "dirigido_finalidad": "revision"}, date(2026, 11, 14))
    assert traslado.startswith("📌 *NUEVO DOCUMENTO RECIBIDO*") and "Se nos remite para revisión" in traslado


def test_respuesta_con_su_tipo_y_la_delegacion():
    # REC-2026-00204: la decana responde lo que dirigimos al rector, y autoriza un auditorio (no es un pedido de información).
    d = {"documento": "Oficio N.° 45-2026-UNIV-FAC", "remitente": "Dra. Ana Quispe", "tema_chat": "respuestas-externas",
         "responde_a": "OF-0213-2026", "etiqueta_respuesta_tipo": "Autoriza",
         "delegacion": "Respondió Dra. Ana Quispe, Decana a lo que dirigimos a: Rector de la Universidad", "asunto": "Uso de auditorio"}
    t = r.recibido(d, date(2026, 11, 14))
    assert "RESPUESTA A UN DOCUMENTO DEL DESPACHO" in t and re.search(r"📊 \*?Respuesta:\*? Autoriza", t)
    assert "✍️ Respondió Dra. Ana Quispe, Decana a lo que dirigimos a: Rector de la Universidad" in t


def test_lo_que_confirmo_la_persona_manda():
    d = {"remitente": "Ana", "asunto": "Pide apoyo", "atencion": "responder", "aviso_prioridad": "alta",
         "aviso_accion": "Confirmar la visita por teléfono."}
    t = r.recibido(d, date(2026, 11, 14))
    assert "Confirmar la visita por teléfono." in t and "🔴 ALTA" in t
    assert r.recibido({**d, "aviso_texto": "Texto escrito a mano"}, date(2026, 11, 14)) == "Texto escrito a mano"
    # El texto a mano solo manda en el aviso de llegada.
    assert r.recibido({**d, "aviso_texto": "Texto escrito a mano"}, date(2026, 11, 14), "asignada") != "Texto escrito a mano"


def test_solicitud_por_confirmar_con_la_naturaleza_del_recibido():
    t = r.solicitud_reunion({"titulo": "Aniversario de la UGEL", "naturaleza": "invitacion_ceremonia"})
    assert t.startswith("🎖️ *INVITACIÓN A UNA CEREMONIA — POR CONFIRMAR*")
    assert r.solicitud_reunion({"titulo": "Reunión"}).startswith("🤝 *SOLICITUD DE REUNIÓN — POR CONFIRMAR*")


def test_reenviar_un_recibido_citando_un_aviso_anterior(monkeypatch):
    """2026-11-15: «Volver a enviar a Telegram» compone el aviso con la ficha de hoy, lo publica en el tema y cita el anterior."""
    import asyncio

    publicados = []

    class Chat:
        async def canal(self, destino):
            return {"id": 33, "nombre": "Recibidos · Nacional", "archivado": False} if destino in ("recibidos", "33") else None

        async def publicar_sistema(self, datos):
            publicados.append(datos)
            return 901

        async def del_sistema(self, entidad):
            return [{"id": 800, "canal_id": 33, "texto": "📌 *NUEVO DOCUMENTO RECIBIDO*\n…", "creado_en": "2026-11-14T10:00:00"},
                    {"id": 850, "canal_id": 33, "texto": "👤 *RECIBIDO ASIGNADO*", "creado_en": "2026-11-14T12:00:00"}]

    monkeypatch.setattr(avisos_chat, "opcional", lambda nombre: Chat() if nombre == "conversaciones.v1" else None)
    ficha = {"id": 7, "documento": "Oficio N.° 038-2026-FENCAAP", "remitente": "Ana", "asunto": "Seguimiento", "atencion": "responder",
             "tema_chat": "recibidos", "aviso_texto": "viejo", "naturaleza": "pedido"}
    r = asyncio.run(avisos_chat._reenviar_recibido(ficha, "", "", 800))
    assert r == {"mensaje_id": 901, "canal": "Recibidos · Nacional"}
    d = publicados[0]
    assert d["responde_a_id"] == 800 and d["entidad"] == "entrada:7" and d["canal_id"] == 33
    assert d["texto"].startswith("🙋 *PEDIDO AL DESPACHO*") and "viejo" not in d["texto"]
    asyncio.run(avisos_chat._reenviar_recibido(ficha, "", "Texto a mano", None))
    assert publicados[1]["texto"] == "Texto a mano" and publicados[1]["responde_a_id"] is None
    lista = asyncio.run(avisos_chat._avisos_de_recibido("entrada:7"))
    assert [x["id"] for x in lista] == [850, 800] and lista[1]["resumen"] == "📌 NUEVO DOCUMENTO RECIBIDO"
    assert lista[0]["tema"] == "Recibidos · Nacional"


def test_quitar_de_telegram_no_toca_nada_de_qillqa(monkeypatch):
    """2026-12-07: desde la ficha se saca del grupo la copia de un aviso; el aviso sigue en el chat y el documento, igual."""
    import asyncio

    quitados = []

    class Chat:
        """El chat con `quitar_copia`: solo retira la copia del grupo y dice qué hizo."""
        def telegram_activo(self):
            return True

        async def quitar_copia(self, mensaje_id):
            quitados.append(mensaje_id)
            return {"quitado": True, "motivo": ""}

    monkeypatch.setattr(avisos_chat, "opcional", lambda nombre: Chat() if nombre == "conversaciones.v1" else None)
    assert avisos_chat._telegram_gobernable() == {"puede": True, "motivo": ""}
    assert asyncio.run(avisos_chat._quitar_de_telegram(901)) == {"quitado": True, "motivo": ""}
    assert quitados == [901]
    # El chat no borra el mensaje ni avisa a nadie más: lo único que se le pidió fue la copia.
    assert not hasattr(Chat, "borrar") and not hasattr(Chat, "actualizar")


def test_quitar_de_telegram_apagado_con_su_motivo(monkeypatch):
    """Sin chat, con un chat de antes de `quitar_copia` o con el puente apagado: la acción se apaga y dice por qué."""
    import asyncio

    class Viejo:
        """El chat de antes del 2026-12-07: publica avisos pero no sabe quitar su copia."""
        async def del_sistema(self, entidad):
            return []

    class Apagado(Viejo):
        def telegram_activo(self):
            return False

        async def quitar_copia(self, mensaje_id):
            raise AssertionError("con el puente apagado no se le pide nada al chat")

    class Rota(Viejo):
        def telegram_activo(self):
            return True

        async def quitar_copia(self, mensaje_id):
            raise RuntimeError("el grupo no responde")

    for chat, trozo in ((None, "no está montado"), (Viejo(), "todavía no sabe"), (Apagado(), "está apagado")):
        monkeypatch.setattr(avisos_chat, "opcional", lambda nombre, c=chat: c if nombre == "conversaciones.v1" else None)
        estado = avisos_chat._telegram_gobernable()
        assert estado["puede"] is False and trozo in estado["motivo"]
        quitado = asyncio.run(avisos_chat._quitar_de_telegram(901))
        assert quitado["quitado"] is False and quitado["motivo"] == estado["motivo"]
    # Lo que el chat no pudo hacer tampoco levanta: la ficha lo dice y nada más.
    monkeypatch.setattr(avisos_chat, "opcional", lambda nombre: Rota() if nombre == "conversaciones.v1" else None)
    assert asyncio.run(avisos_chat._quitar_de_telegram(901)) == {"quitado": False, "motivo": "El chat no pudo quitarla (RuntimeError)."}


def test_la_superficie_de_redaccion_ofrece_gobernar_telegram():
    """Punku (la Mesa de Partes) no habla con el chat: pide por «redaccion.v1» quitar la copia y saber si se puede."""
    assert "quitar_de_telegram" in dir(avisos_chat.REDACCION_V1) and "telegram_gobernable" in dir(avisos_chat.REDACCION_V1)
    assert avisos_chat.REDACCION_V1.quitar_de_telegram is avisos_chat._quitar_de_telegram


def test_los_avisos_dicen_que_fue_de_su_copia_en_telegram(monkeypatch):
    """2026-12-07: la línea de la ficha distingue la copia que sigue, la que se quitó y el aviso que nunca salió."""
    import asyncio

    pedidas = []

    class Chat:
        async def del_sistema(self, entidad):
            return [{"id": 800, "canal_id": 33, "texto": "📌 *NUEVO DOCUMENTO RECIBIDO*", "creado_en": "2026-12-07T09:00:00"},
                    {"id": 850, "canal_id": 33, "texto": "👤 *RECIBIDO ASIGNADO*", "creado_en": "2026-12-07T12:00:00"},
                    {"id": 900, "canal_id": 33, "texto": "🔁 *AVISO REENVIADO*", "creado_en": "2026-12-07T13:00:00"}]

        async def canal(self, destino):
            return {"id": 33, "nombre": "Recibidos · Nacional", "archivado": False}

        async def copias_telegram(self, entidades):
            pedidas.append(list(entidades))
            return [{"entidad": "entrada:7", "mensaje_id": 800, "quitado_en": "2026-12-07T14:00:00"},
                    {"entidad": "entrada:7", "mensaje_id": 900, "quitado_en": None}]

    monkeypatch.setattr(avisos_chat, "opcional", lambda nombre: Chat() if nombre == "conversaciones.v1" else None)
    lista = asyncio.run(avisos_chat._avisos_de_recibido("entrada:7"))
    assert {x["id"]: x["copia"] for x in lista} == {900: "si", 850: "nunca", 800: "quitada"}
    # Una sola consulta para todos los avisos: esto pinta fichas y listas.
    assert pedidas == [["entrada:7"]]


def test_sin_copias_telegram_la_ficha_no_afirma_nada_de_la_copia(monkeypatch):
    """Un chat de antes del 2026-12-07, o que falla al responder: `copia` es None y la línea solo dice dónde está el aviso."""
    import asyncio

    class Viejo:
        async def del_sistema(self, entidad):
            return [{"id": 800, "canal_id": 33, "texto": "📌 *NUEVO DOCUMENTO RECIBIDO*", "creado_en": "2026-12-07T09:00:00"}]

        async def canal(self, destino):
            return {"id": 33, "nombre": "Recibidos · Nacional", "archivado": False}

    class Rota(Viejo):
        async def copias_telegram(self, entidades):
            raise RuntimeError("el chat no responde")

    for chat in (Viejo(), Rota()):
        monkeypatch.setattr(avisos_chat, "opcional", lambda nombre, c=chat: c if nombre == "conversaciones.v1" else None)
        assert [x["copia"] for x in asyncio.run(avisos_chat._avisos_de_recibido("entrada:7"))] == [None]


def test_documento_en_revision_nombra_al_revisor_y_al_responsable():
    # 2026-12-11, Edison: «debería decir revisor, y responsable soy yo».
    from app.servicios import redaccion_chat as rc

    t = rc.documento({"numero": "Oficio S/N", "asunto": "Invitación", "responsable": "Ana Quispe", "revisor": "Luis Rojas"}, "EN_REVISION")
    assert "🙋 Responsable: Ana Quispe" in t and "👀 Revisor: Luis Rojas" in t
    assert t.index("Responsable") < t.index("Revisor")
    assert "Revisor" not in rc.documento({"numero": "Oficio 1", "asunto": "x", "responsable": "Ana Quispe"}, "FIRMADO")
