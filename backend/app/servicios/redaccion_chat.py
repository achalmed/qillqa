"""backend/app/servicios/redaccion_chat.py — lo que el sistema publica en el chat, escrito como lo
escribía una persona del equipo en Telegram (2026-10-18; Edison, con la captura de un «Estado de
expediente»: «que parezca enviado por un humano, ordenado, para que todos entendamos rápido de qué
trata el documento, qué agenda es»).

Rescata los formatos de los prompts que el despacho usaba para Telegram antes del contrato de pegado
(repo de prompts, commit e1d11d0: `prompt-estado-expediente-telegram.md` y
`Prompt_Maestro_Comunicado_Documentos_STD.md`): COMUNICADO (lo que llega a Mesa de Partes), AGENDA
(una actividad) y ESTADO DEL EXPEDIENTE (el seguimiento de un documento propio); los demás avisos
(numerado, firmado, enviado, tareas, prensa…) siguen el mismo estilo. Una línea por dato con su
emoji, el número en *negrita* (la de WhatsApp y Telegram), el asunto literal entre comillas, el
semáforo de prioridad y, donde ayuda, una línea final en lenguaje simple. Lo que no consta no se
escribe: en el chat no hay «NO INDICA».

Dos capas: las funciones puras (`recibido`, `agenda`, `seguimiento`, `documento`…) arman el texto
desde un dict y la fecha de hoy (pruebas en `tests/test_redaccion_chat.py`); `componer` lee la
entidad VIGENTE de la base (el recibido, el evento, el documento) y elige la función. El mismo texto
sirve para el chat y para el puente de Telegram (`eventos_sistema._aplicar`).
"""
from __future__ import annotations

import logging
import re
from datetime import date, datetime

log = logging.getLogger(__name__)

DIAS = ("Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo")

# Quién «firma» cada aviso en el chat (el nombre sobre la burbuja), por la familia del evento.
FIRMAS = {
    "entrada": "Mesa de Partes", "documento.actuacion": "Seguimiento", "documento.seguimiento": "Seguimiento",
    "documento": "Documentos", "evento": "Agenda", "agenda": "Agenda", "tarea": "Tareas", "prensa": "Prensa",
    "sr": "Semana de representación", "pl": "Proyectos de ley",
    "agenda.plazos": "Plazos", "entrada.vencidas": "Plazos", "evento.solicitado": "Agenda", "normas": "Yachay",
    "cuaderno": "Yachay", "foto": "Mediateca", "anuncio": "Avisos de la entidad", "qillqa": "Qillqa · Novedades",
    "aporte": "Desde afuera",
    "noticia": "Noticias",
}

VIAS = {"std": "STD", "correo": "correo", "mesa_partes": "mesa de partes física", "mano": "entregado en mano",
        "mesa_virtual": "mesa de partes virtual", "whatsapp": "WhatsApp", "telegram": "Telegram"}
# EL REGISTRO REVISADO ANTES DE REGISTRAR (2026-11-14, Edison; docs/plataforma/propuesta-registro-recibidos.md §4): la cabecera
# según la NATURALEZA real (no todo lo que invita es una solicitud de reunión), para quién es y la prioridad que confirmó una
# persona. Lo que no consta no cambia nada: la cabecera de siempre.
CABECERA_NATURALEZA = {
    "invitacion_evento": "🎟️ *INVITACIÓN A UN EVENTO*", "invitacion_actividad": "📍 *INVITACIÓN A UNA ACTIVIDAD*",
    "invitacion_ceremonia": "🎖️ *INVITACIÓN A UNA CEREMONIA*", "solicitud_reunion": "🤝 *SOLICITUD DE REUNIÓN*",
    "citacion": "🏛️ *CITACIÓN*", "pedido": "🙋 *PEDIDO AL DESPACHO*", "denuncia": "⚠️ *DENUNCIA O QUEJA*",
    "proyecto_ley": "📜 *PROYECTO DE LEY RECIBIDO*",
}
FINALIDAD = {"conocimiento": "para conocimiento", "revision": "para revisión", "consideracion": "para consideración",
             "opinion": "para opinión"}
PRIORIDAD_FIJADA = {"alta": "🔴 ALTA", "media": "🟡 MEDIA", "informativo": "🟢 INFORMATIVO"}
# Lo que el aviso toma de la ficha de la Mesa de Partes (Punku, `aviso.claves`), además de lo de siempre.
CLAVES_AVISO = ("naturaleza", "dirigido", "dirigido_finalidad", "destinatarios_total", "respuesta_tipo", "etiqueta_respuesta_tipo",
                "delegacion", "aviso_prioridad", "aviso_accion", "aviso_texto")
# Quién envía un recibido (2026-11-11, contrato de los recibidos: `remitente_tipo` del bloque, que Punku guarda): la línea
# breve debajo del remitente, «🏷️ Organización · Junín» (tipo · sede). El Congreso no la lleva: tiene su tema.
TIPO_REMITENTE = {"entidad_publica": "Entidad pública", "organizacion": "Organización", "empresa": "Empresa",
                  "particular": "Particular"}
# Qué pide a la entidad quien manda un proyecto de ley (prompt 25, esquema `proyecto-ley-recibido`).
PEDIDO_PL = {"firmar": "firmarlo", "adherirse": "adherirse", "patrocinar": "patrocinarlo (presentarlo como propio)",
             "opinar": "opinar", "apoyar": "apoyarlo en comisión o Pleno", "conocimiento": "conocimiento"}
ACCION = {"responder": "Responder por escrito.", "agendar": "Agendar la actividad.", "emitir_opinion": "Emitir opinión.",
          "interceder": "Interceder ante la entidad.", "conocimiento": "Ninguna — solo conocimiento."}
# Estado del trámite (seguimiento): semáforo, rótulo y aclaración (la guía del prompt de Telegram).
ESTADO_TRAMITE = {
    "en_tramite": ("🟡", "EN TRÁMITE", "avanzando"),
    "sin_respuesta": ("🔵", "RECIBIDO", "pendiente de atención"),
    "respondido": ("🟢", "RESPONDIDO", "finalizado"),
    "respondido_parcial": ("🟡", "RESPONDIDO EN PARTE", "falta completar"),
    "vencido": ("🔴", "VENCIDO", "fuera de plazo"),
    "archivado": ("⚪", "ARCHIVADO", "finalizado"),
    "desconocido": ("🔵", "POR CONFIRMAR", "sin datos de la entidad"),
}
CABECERA_DOCUMENTO = {
    "numerado": ("🔢", "DOCUMENTO NUMERADO", "firmarlo y enviarlo."),
    "EN_REVISION": ("👀", "DOCUMENTO EN REVISIÓN", "revisarlo y aprobarlo u observarlo."),
    "OBSERVADO": ("⚠️", "DOCUMENTO OBSERVADO", "levantar las observaciones."),
    "APROBADO": ("👍", "DOCUMENTO APROBADO", "firmarlo."),
    "FIRMADO": ("✍️", "DOCUMENTO FIRMADO — LISTO PARA ENVIAR", "enviarlo y guardar el cargo de recepción."),
    "ENVIADO": ("📤", "DOCUMENTO ENVIADO", "hacer el seguimiento hasta la respuesta."),
    "ARCHIVADO": ("🗄️", "DOCUMENTO ARCHIVADO", ""),
    "ACTA": ("📝", "ACTA Y ACUERDOS", "cumplir los acuerdos y anotarlos en la agenda."),
}
FIRMA_ANULADA = ("🔁", "FIRMA ANULADA — VOLVER A FIRMAR", "firmar la versión corregida; la anterior ya no vale.")
CLASE_ACTUACION = {"envio": "ENVÍO", "reiteracion": "REITERACIÓN", "llamada": "LLAMADA", "reunion": "REUNIÓN", "respuesta": "RESPUESTA",
                   "compromiso": "COMPROMISO", "derivacion": "DERIVACIÓN", "nota": "NOTA"}


# --- piezas ----------------------------------------------------------------------------------


def firma_de(nombre: str) -> str:
    return FIRMAS.get(nombre) or FIRMAS.get(nombre.split(".", 1)[0], "Sistema")


def _t(d: dict, k: str) -> str:
    v = d.get(k)
    return "" if v is None else str(v).strip()


def _fecha(valor) -> date | None:
    if isinstance(valor, datetime):
        return _local(valor).date()
    if isinstance(valor, date):
        return valor
    texto = str(valor or "").strip()
    try:
        return _local(datetime.fromisoformat(texto.replace("Z", "+00:00"))).date() if "T" in texto else date.fromisoformat(texto[:10])
    except ValueError:
        return None


def _local(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt
    from zoneinfo import ZoneInfo

    from app.config import config

    return dt.astimezone(ZoneInfo(config.zona_horaria or "America/Lima"))


def _hora(valor) -> datetime | None:
    if isinstance(valor, datetime):
        return _local(valor)
    try:
        return _local(datetime.fromisoformat(str(valor or "").replace("Z", "+00:00")))
    except ValueError:
        return None


def ddmm(valor) -> str:
    """«03/09/2026»; lo que no es fecha, tal cual."""
    f = _fecha(valor)
    return f"{f:%d/%m/%Y}" if f else str(valor or "").strip()


def dia_largo(valor) -> str:
    """«Jueves 03/09/2026»."""
    f = _fecha(valor)
    return f"{DIAS[f.weekday()]} {f:%d/%m/%Y}" if f else str(valor or "").strip()


def dias(n: int) -> str:
    return f"{n} día" if abs(n) == 1 else f"{n} días"


def faltan(fecha, hoy: date) -> str:
    """«(8 días)», «(vence hoy)», «(mañana)», «(vencido hace 3 días)»."""
    f = _fecha(fecha)
    if f is None:
        return ""
    n = (f - hoy).days
    if n < 0:
        return f"(vencido hace {dias(-n)})"
    return "(vence hoy)" if n == 0 else "(mañana)" if n == 1 else f"({dias(n)})"


def literal(asunto: str) -> str:
    """El asunto entre comillas, sin duplicarlas si ya venía citado."""
    a = re.sub(r"\s+", " ", asunto or "").strip().strip('"“”«»').strip()
    return f"\"{a}\"" if a else ""


def vinetas(texto: str, maximo: int = 4) -> list[str]:
    """Un resumen en hasta `maximo` viñetas: por línea o, si viene en un párrafo, por oración."""
    t = (texto or "").strip()
    if not t:
        return []
    partes = [p.strip(" -•·\t") for p in t.splitlines() if p.strip(" -•·\t")]
    if len(partes) == 1:
        partes = [p.strip() for p in re.split(r"(?<=[.;])\s+(?=[A-ZÁÉÍÓÚÑ])", partes[0]) if p.strip()]
    return [f"- {p}" for p in partes[:maximo]]


def prioridad(dias_restantes: int | None, accion: bool, agenda: bool = False) -> str:
    """Semáforo del prompt de comunicados: vencido o ≤ 3 días = ALTA; con acción = MEDIA; sin acción =
    INFORMATIVO (no existe en agenda)."""
    if dias_restantes is not None and dias_restantes < 0:
        return "🔴 ALTA — ACTIVIDAD YA REALIZADA" if agenda else f"🔴 ALTA — PLAZO VENCIDO ({dias(-dias_restantes)})"
    if dias_restantes is not None and dias_restantes <= 3 and (accion or agenda):
        return "🔴 ALTA"
    if accion or agenda:
        return "🟡 MEDIA"
    return "🟢 INFORMATIVO"


# La etiqueta de una línea de dato, en negrita (2026-11-09, Edison: las respuestas del bot «con negritas… que el mensaje no
# se vea en un solo párrafo»; lo mismo en los avisos del chat y de Telegram): «👤 Propone: Ana» → «👤 *Propone:* Ana». Solo
# si la línea empieza con un emoji, la etiqueta es corta y sigue un valor; las viñetas («- …») y los títulos no se tocan.
_ETIQUETA = re.compile(r"^(\S{1,3}) ([A-ZÁÉÍÓÚÑa-záéíóúñ][^:*\n]{0,27}): (?=\S)")


def resaltar_etiqueta(linea: str) -> str:
    m = _ETIQUETA.match(linea)
    if not m or not m.group(1) or ord(m.group(1)[0]) < 0x2000:
        return linea
    return f"{m.group(1)} *{m.group(2)}:* {linea[m.end():]}"


def armar(*bloques: list[str] | str) -> str:
    """Une los bloques con una línea en blanco entre ellos; cada bloque es una línea o una lista de
    líneas, y lo vacío se cae (no quedan líneas en blanco dobles). Las etiquetas de los datos, en negrita."""
    salida = []
    for b in bloques:
        lineas = [b] if isinstance(b, str) else list(b)
        lineas = [resaltar_etiqueta(x) for x in lineas if x and x.strip()]
        if lineas:
            salida.append("\n".join(lineas))
    return "\n\n".join(salida)


def _si(etiqueta: str, valor: str) -> str:
    return f"{etiqueta}{valor}" if valor else ""


# LO QUE ES TEXTO LARGO VA EN SU BLOQUE, igual en todos los avisos (2026-11-09, Edison: «el asunto debe verse igual en
# cualquier tema que tenga un asunto: en mayúscula, con su espacio arriba y abajo; y lo que sea similar, igual»): un rótulo
# en mayúsculas («📝 ASUNTO:») en su línea y el texto debajo, como bloque aparte (`armar` deja la línea en blanco arriba y
# abajo; Telegram lo pinta con sangría, rimay/telegram.py::formato_aviso).
def bloque(rotulo: str, lineas: list[str] | str) -> list[str]:
    """[«📝 ASUNTO:», …texto] o [] si no hay texto (puro)."""
    cuerpo = [x for x in ([lineas] if isinstance(lineas, str) else lineas) if x and str(x).strip()]
    return [rotulo, *cuerpo] if cuerpo else []


def bloque_asunto(asunto: str) -> list[str]:
    return bloque("📝 ASUNTO:", literal(asunto))


# --- formatos ----------------------------------------------------------------------------------


def tipo_y_sede(d: dict) -> str:
    """«Organización · Junín»: el tipo de quien envía y su sede (`remitente_tipo`, `remitente_departamento`); sin tipo (o
    del Congreso), "" (pura)."""
    tipo = TIPO_REMITENTE.get(_t(d, "remitente_tipo"), "")
    return " · ".join(x for x in (tipo, _t(d, "remitente_departamento")) if x) if tipo else ""


def _sin_signos(texto: str) -> str:
    import unicodedata

    t = unicodedata.normalize("NFKD", texto or "").encode("ascii", "ignore").decode().lower()
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9]+", " ", t)).strip()


def _es_la_entidad(texto: str, entidad: str) -> bool:
    """¿`texto` (lo que el recibido trae de remitente) nombra a la entidad misma y no a una persona? Sin tildes ni signos,
    uno contiene al otro (pura)."""
    a, b = _sin_signos(texto), _sin_signos(entidad)
    return bool(a and b) and (a in b or b in a)


def quien_envia(d: dict) -> tuple[str, str]:
    """QUIÉN ENVÍA un recibido, en dos líneas (2026-11-14, Edison: «aquí nos estamos olvidando el remitente» y «dice entidad
    pública pero no dice cuál es esa entidad»): (remitente, tipo y entidad). El remitente es la persona con su cargo
    («Ing. X, Director General»); sin persona, la entidad por su nombre; sin nada, «no indicado». La segunda línea dice
    de qué tipo es quien envía, CUÁL es y su sede («Entidad pública: Gobierno Regional de Ayacucho · Ayacucho»); si la
    entidad ya va de remitente, solo el tipo y la sede. `remitente_entidad`: el nombre del Directorio o el membrete que
    leyó el prompt (`componer`). Pura."""
    persona, cargo, entidad = _t(d, "remitente"), _t(d, "remitente_cargo"), _t(d, "remitente_entidad")
    if persona and entidad and _es_la_entidad(persona, entidad):
        persona = ""   # el remitente registrado es la entidad misma: va una vez, por su nombre
    if persona:
        cargo = "" if cargo and _sin_signos(cargo) in _sin_signos(persona) else cargo
        remitente = f"{persona}, {cargo}" if cargo else persona
    else:
        remitente = entidad or cargo or "no indicado"
    tipo = TIPO_REMITENTE.get(_t(d, "remitente_tipo"), "")
    sede = _t(d, "remitente_departamento")
    if persona and entidad:
        rotulo = f"{tipo or 'Institución'}: {entidad}"
        return remitente, " · ".join(x for x in (rotulo, sede) if x)
    return remitente, " · ".join(x for x in (tipo, sede) if x) if tipo else ""


def para_quien(d: dict) -> str:
    """«Con copia a la entidad, para conocimiento», «Se nos remite para revisión», «Distribución masiva a 85 destinatarios: el
    despacho es uno más»; "" si va dirigido a la entidad o no consta (pura)."""
    dirigido, finalidad = _t(d, "dirigido"), FINALIDAD.get(_t(d, "dirigido_finalidad"), "")
    if dirigido == "copia":
        return "Con copia a la entidad" + (f", {finalidad}" if finalidad else "")
    if dirigido == "traslado":
        return f"Se nos remite {finalidad or 'para conocimiento'}: va dirigido a otra entidad"
    if dirigido == "masivo":
        n = d.get("destinatarios_total")
        return "Distribución masiva" + (f" a {n} destinatarios" if isinstance(n, int) and n > 0 else "") + ": el despacho es uno más"
    return ""


def recibido(d: dict, hoy: date, que: str = "registrada") -> str:
    """COMUNICADO: lo que llega a Mesa de Partes (también la subsanación, la asignación, el vencimiento
    y la respuesta del mismo recibido). El aviso de llegada que una persona escribió a mano al registrar (`aviso_texto`,
    2026-11-14) sale tal cual."""
    if que == "registrada" and _t(d, "aviso_texto"):
        return _t(d, "aviso_texto")
    cabecera = {
        "registrada": "📌 *NUEVO DOCUMENTO RECIBIDO*", "subsanada": "📌 *SUBSANACIÓN RECIBIDA*", "asignada": "👤 *RECIBIDO ASIGNADO*",
        "vencida": "⏰ *VENCIÓ EL PLAZO SIN RESPUESTA*", "por_vencer": "⏳ *PLAZO POR VENCER*", "respondida": "✅ *RECIBIDO RESPONDIDO*",
        "archivada": "📁 *ARCHIVADO PARA CONOCIMIENTO*", "agendada": "🗓️ *RECIBIDO QUE PASÓ A LA AGENDA*",
    }.get(que, "📌 *DOCUMENTO RECIBIDO*")
    # Una RESPUESTA a lo que enviamos (2026-11-09, la prueba de los temas «Respuestas»: decía «nuevo documento recibido»).
    respuesta = que in ("registrada", "subsanada") and _t(d, "tema_chat").startswith("respuestas-")
    if respuesta:
        cabecera = ("📨 *RESPUESTA A UN PEDIDO DE INFORMACIÓN*" if _t(d, "tema_chat") == "respuestas-pedidos"
                    else "📨 *RESPUESTA A UN DOCUMENTO DEL DESPACHO*")
    elif que in ("registrada", "subsanada") and _t(d, "naturaleza") in CABECERA_NATURALEZA:
        cabecera = CABECERA_NATURALEZA[_t(d, "naturaleza")]
    documento = _t(d, "documento") or _t(d, "clase").replace("_", " ").upper()
    remitente, quien = quien_envia(d)
    via = VIAS.get(_t(d, "via"), "")
    recibido_el = ddmm(d.get("fecha_recepcion")) + (f" ({via})" if via and d.get("fecha_recepcion") else "")
    datos = [
        _si("📄 ", f"*{documento}*" if documento else ""),
        f"🏛️ Remitente: {remitente}",
        _si("🏷️ ", quien),
        _si("📅 Fecha del documento: ", ddmm(d.get("fecha_documento"))),
        _si("📥 Recibido: ", recibido_el.strip()),
        _si("🔖 Registro STD: N.° ", _t(d, "std_numero")),
        _si("🗂️ Expediente: ", _t(d, "expediente")),
        _si("📬 ", para_quien(d)),
    ]
    if respuesta or _t(d, "responde_a"):
        # Qué hace la respuesta (2026-11-14: no todo es un pedido de información; REC-2026-00204 autoriza un auditorio) y,
        # si firma otra persona que aquella a quien lo dirigimos, la delegación.
        datos += [_si("↩️ Responde a: ", f"*{_t(d, 'responde_a')}*" if _t(d, "responde_a") else ""),
                  _si("📊 Respuesta: ", _t(d, "etiqueta_respuesta_tipo") or _t(d, "etiqueta_pedido")),
                  _si("✍️ ", _t(d, "delegacion"))]
    asunto = bloque_asunto(_t(d, "asunto"))
    contenido = bloque("🔍 CONTENIDO:", vinetas(_t(d, "resumen"))) if que in ("registrada", "subsanada") else []
    if que in ("archivada", "agendada"):
        cierre = [_si("🗓️ En la agenda: ", _t(d, "agendado")), _si("👤 Responsable: ", _t(d, "responsable"))]
        return armar(cabecera, datos, asunto, cierre)
    if que == "respondida":
        cierre = [_si("📤 Respondido con: ", f"*{_t(d, 'respuesta')}*" if _t(d, "respuesta") else ""), _si("👤 Responsable: ", _t(d, "responsable"))]
        return armar(cabecera, datos, asunto, cierre)
    atencion = _t(d, "atencion")
    con_accion = atencion not in ("", "conocimiento")
    plazo = _fecha(d.get("plazo"))
    restantes = (plazo - hoy).days if plazo else None
    # La fecha que cuenta es la del evento cuando la Mesa de Partes la da (`plazo_origen` = «evento», 2026-12-16): una
    # invitación al 14 y 15 de diciembre decía «PLAZO: 25/11/2026 (vencido hace 21 días)», los 2 días hábiles que la
    # regla pone a todo lo que hay que agendar.
    evento = _t(d, "plazo_origen") == "evento"
    if not plazo:
        linea_plazo = "⏳ PLAZO: sin plazo explícito" if con_accion else ""
    elif evento:
        linea_plazo = f"🗓️ FECHA DEL EVENTO: {ddmm(plazo)} " + ("(ya pasó)" if restantes < 0 else faltan(plazo, hoy).replace("vence hoy", "es hoy"))
    else:
        linea_plazo = f"⏳ PLAZO: {ddmm(plazo)} {faltan(plazo, hoy)}"
    # La acción y la prioridad que confirmó una persona al registrar (2026-11-14) mandan sobre la regla.
    accion = _t(d, "aviso_accion") or ACCION.get(atencion, atencion.replace("_", " ").capitalize() + "." if atencion else "")
    cierre = [
        _si("✅ ACCIÓN REQUERIDA: ", accion),
        _si("👤 Responsable: ", _t(d, "responsable")),
        linea_plazo.strip(),
        f"🚦 PRIORIDAD: {PRIORIDAD_FIJADA.get(_t(d, 'aviso_prioridad')) or prioridad(restantes, con_accion, agenda=evento)}",
    ]
    if d.get("fuera_de_plazo"):
        cierre.insert(0, "⚠️ Llegó fuera del plazo de subsanación.")
    return armar(cabecera, datos, asunto, contenido, cierre)



def _zona():
    """La hora de aquí (ZONA_HORARIA de la plataforma)."""
    from zoneinfo import ZoneInfo

    from app.config import config

    try:
        return ZoneInfo(config.zona_horaria)
    except Exception:  # noqa: BLE001
        return ZoneInfo("UTC")

def _antes(d: dict) -> str:
    """«Miércoles 25/11/2026, 15:00 h»: la fecha que tenía lo reprogramado; sin ella (o si es la misma), vacío."""
    antes = _hora(d.get("inicio_anterior"))
    if antes is None or antes == _hora(d.get("inicio")):
        return ""
    return dia_largo(antes) + ("" if d.get("todo_el_dia") else f", {antes:%H:%M} h")


# El cambio de estado de una actividad (2026-11-24): qué se lee arriba del aviso.
CABECERA_ESTADO = {"confirmado": ("✅", "CONFIRMADA"), "suspendido": ("⏸️", "SUSPENDIDA"), "cancelado": ("🚫", "CANCELADA"),
                   "realizado": ("☑️", "REALIZADA"), "propuesto": ("⏳", "VUELVE A POR CONFIRMAR")}


def agenda(d: dict, ahora: datetime, recordatorio: bool = False, reprogramada: bool = False, cambio: str = "") -> str:
    """AGENDA: una actividad, con el cuándo y el dónde primero (es lo que el grupo busca). `reprogramada` (2026-11-24): la
    que cambió de fecha u hora; dice la de antes y reemplaza a su aviso anterior en el tema."""
    from tiqsi.modulo import opcional

    agenda_v1 = opcional("agenda.v1")   # los catálogos de Tareas y Agenda (fase 10.2b)
    TIPOS = agenda_v1.tipos() if agenda_v1 is not None else {}
    MODALIDADES = agenda_v1.modalidades() if agenda_v1 is not None else {}

    inicio, fin = _hora(d.get("inicio")), _hora(d.get("fin"))
    hoy = _local(ahora).date() if ahora.tzinfo else ahora.date()
    todo = bool(d.get("todo_el_dia")) or inicio is None
    if todo:
        hora = "Todo el día"
    else:
        hora = f"{inicio:%H:%M} h" + (f" – {fin:%H:%M} h" if fin and fin.date() == inicio.date() and fin > inicio else "")
    tipo = _t(d, "tipo")
    # Registrada DESPUÉS de hecha (2026-11-09, Edison: «si registro una agenda de semanas anteriores, ¿se puede enviar con la
    # fecha que le corresponde?»): Telegram y el chat fechan el mensaje al enviarlo, así que el aviso lo dice arriba y
    # pone su fecha primero; no es «nueva» ni tiene prioridad (ya pasó). `ahora` es cuándo se publicó el aviso.
    pasada = not recordatorio and (inicio.date() if inicio else _fecha(d.get("inicio")) or hoy) < hoy
    pasada = pasada and cambio not in CABECERA_ESTADO
    confirma = d.get("confirma") if isinstance(d.get("confirma"), dict) and not (recordatorio or reprogramada or cambio) else None
    if cambio in CABECERA_ESTADO:
        icono, rotulo = CABECERA_ESTADO[cambio]
        cosa = {"pleno": "PLENO — SESIÓN", "comision": "COMISIÓN — SESIÓN"}.get(tipo, "AGENDA — ACTIVIDAD")
        cabecera = f"{icono} *{cosa} {rotulo}*" if cambio != "propuesto" else f"{icono} *{cosa.split(' — ')[0]} — {rotulo}*"
    elif pasada:
        cabecera = {"pleno": "🏛️ *PLENO — SESIÓN YA REALIZADA*", "comision": "👥 *COMISIÓN — SESIÓN YA REALIZADA*"}.get(
            tipo, "🗓️ *AGENDA — ACTIVIDAD YA REALIZADA*")
    elif recordatorio:
        # Cada recordatorio reemplaza al aviso anterior del mismo evento en su tema (2026-11-09).
        cabecera = {"pleno": "⏰ *SE ACERCA EL PLENO*", "comision": "⏰ *SE ACERCA LA COMISIÓN*"}.get(tipo, "⏰ *SE ACERCA*")
    elif reprogramada:
        cabecera = {"pleno": "🔁 *PLENO — SESIÓN REPROGRAMADA*", "comision": "🔁 *COMISIÓN — SESIÓN REPROGRAMADA*"}.get(
            tipo, "🔁 *AGENDA — ACTIVIDAD REPROGRAMADA*")
    elif tipo == "pleno":
        cabecera = "🏛️ *PLENO — NUEVA SESIÓN*"
    elif tipo == "comision":
        cabecera = "👥 *COMISIÓN — NUEVA SESIÓN*"
    elif confirma and not confirma.get("va_igual"):
        # La entidad concedió lo que el despacho pidió en su oficio (2026-12-11, Edison: «no es solicitud, es reunión
        # confirmada a nuestro documento»): se dice así, con el oficio nuestro y el que la confirma.
        cabecera = "✅ *REUNIÓN CONFIRMADA POR LA ENTIDAD*"
    else:
        cabecera = "🗓️ *AGENDA — NUEVA ACTIVIDAD*"
    modalidad = MODALIDADES.get(_t(d, "modalidad"), _t(d, "modalidad").capitalize())
    if modalidad and _t(d, "enlace") and _t(d, "modalidad") != "presencial":
        modalidad += f" · {_t(d, 'enlace')}"
    participantes = ", ".join(str(p) for p in (d.get("participantes") or []) if p)
    datos = [
        f"📌 *{_t(d, 'titulo')}*",
        _si("🏷️ ", TIPOS.get(tipo, "") if tipo not in ("", "otro") else ""),
        _si("↩️ A nuestro: ", _t(confirma, "nuestro") if confirma else ""),
        _si("📨 La confirma: ", _t(confirma, "recibido") if confirma else ""),
        "📨 Confirmada sin documento de respuesta" if confirma and not _t(confirma, "recibido") and not confirma.get("va_igual") else "",
        # La entidad no confirmó y el despacho decidió ir igual (2026-12-16, Edison: «no es reunión confirmada»).
        "📨 Sin confirmación de la entidad: vamos igual" if confirma and confirma.get("va_igual") else "",
        _si("📅 Fecha: ", dia_largo(inicio or d.get("inicio"))),
        f"🕒 Hora: {hora}",
        _si("↩️ Antes: ", _antes(d) if reprogramada else ""),
        _si("📆 Alcance: ", "esta fecha y las siguientes" if _t(d, "alcance") == "siguientes" else
            "solo esta fecha" if cambio and _t(d, "alcance") == "fecha" else ""),
        _si("🔁 Se repite: ", _t(d, "repeticion")),
        _si("📍 Lugar: ", _t(d, "lugar")),
        _si("💻 Modalidad: ", modalidad if _t(d, "modalidad") != "presencial" or _t(d, "lugar") else ""),
        _si("👤 Participa: ", participantes),
        _si("🙋 Responsable: ", _t(d, "responsable")),
    ]
    # Los temas de la sesión (2026-11-11, Edison): breves, como vienen (hasta 4 y «y N más»; Minka los recorta), también
    # en el recordatorio. El detalle, con lo demás de la descripción.
    temas = [f"- {t}" for t in d.get("temas") or [] if str(t).strip()]
    temas = ["📋 TEMAS:", *temas] if temas else []
    detalle = vinetas(_t(d, "notas") if "temas" in d else _t(d, "descripcion"))
    detalle = ["🔍 DETALLE:", *detalle] if detalle and not recordatorio else []
    if cambio in CABECERA_ESTADO and cambio != "confirmado":
        cierre = []   # lo suspendido, cancelado, realizado o por confirmar no tiene prioridad que leer
    elif pasada:
        cierre = [f"🗂️ Se registró el {ddmm(ahora)}, después de realizarse."]
    elif recordatorio:
        cierre = [_cuando(inicio, ahora) if inicio and not todo else ""]
    else:
        restantes = ((inicio.date() if inicio else _fecha(d.get("inicio")) or hoy) - hoy).days
        cierre = [f"🚦 PRIORIDAD: {prioridad(restantes, True, agenda=True)}"]
    if _t(d, "estado") in ("suspendido", "cancelado") and _t(d, "estado") != cambio:
        cierre.insert(0, f"⚠️ {_t(d, 'estado').upper()}")
    return armar(cabecera, datos, temas, detalle, cierre)


def _cuando(inicio: datetime, ahora: datetime) -> str:
    """«⏱️ Empieza en 30 min», «⏱️ Empieza en 2 h», «⏱️ Empieza mañana a las 09:00 h»."""
    ahora = _local(ahora) if ahora.tzinfo else ahora
    minutos = int(((inicio if ahora.tzinfo else inicio.replace(tzinfo=None)) - ahora).total_seconds() // 60)
    if minutos < 0:
        return "⏱️ Ya empezó"
    if minutos < 60:
        return f"⏱️ Empieza en {minutos} min"
    if inicio.date() == ahora.date():
        return f"⏱️ Empieza en {minutos // 60} h" + (f" {minutos % 60} min" if minutos % 60 else "")
    return f"⏱️ Empieza el {dia_largo(inicio).split(' ')[0].lower()} a las {inicio:%H:%M} h"


def seguimiento(d: dict, hoy: date) -> str:
    """ESTADO DEL EXPEDIENTE: dónde está un documento propio, quién lo tiene, desde cuándo y el plazo legal; después, su
    HISTORIAL (una línea por movimiento, lo más antiguo arriba, como la ruta del documento en Qillqa) y al final UNA línea
    de estado con lo que falta (2026-11-14, Edison: «debe ir el histórico o el movimiento del documento, no párrafos»).
    `historial`: las actuaciones del documento (`documentos.v1.historial`: fecha, clase, clase_texto, texto, oficina,
    destino); sin ellas, el aviso va sin ese bloque. Pura."""
    estado = _t(d, "estado_propuesto") or "desconocido"
    semaforo, rotulo, aclaracion = ESTADO_TRAMITE.get(estado, ESTADO_TRAMITE["desconocido"])
    terminado = estado in ("respondido", "archivado")
    plazo = d.get("plazo_legal") or {}
    vence = _fecha(plazo.get("vence")) if isinstance(plazo, dict) else None
    fuera = bool(vence and vence < hoy and not terminado)
    if fuera and semaforo != "🔴":
        semaforo, aclaracion = "🔴", "fuera de plazo"
    ultima = _fecha(d.get("ultima_fecha"))
    quieto = (hoy - ultima).days if ultima else None
    ubicacion = _t(d, "ubicacion")

    expediente = _t(d, "expediente_entidad")
    destino = _t(d, "destino")
    titulo = f"📄 Expediente N° {expediente}" + (f" ({destino})" if destino else "") if expediente else "📄 *ESTADO DEL DOCUMENTO*" + (f" ({destino})" if destino else "")
    cabeza = [titulo, _si("📑 ", f"*{_t(d, 'numero')}*" if _t(d, "numero") else "")]
    if isinstance(plazo, dict) and plazo.get("dias"):
        norma = ", ".join(x for x in (str(plazo.get("norma") or ""), f"art. {plazo['articulo']}" if plazo.get("articulo") else "") if x)
        marca = "no indicado" if not vence else ("FUERA DE PLAZO (vencido)" if fuera else ("cumplido" if terminado else "DENTRO DE PLAZO"))
        plazo_txt = f"{dias(int(plazo['dias']))} hábiles" + (f" ({norma})" if norma else "") + (f" → vence {ddmm(vence)} · {marca}" if vence else "")
    else:
        plazo_txt = "no indicado"
    lugar = [
        f"📍 Ubicación: {ubicacion or 'no indicada'}",
        f"👤 Responsable: {_t(d, 'responsable_entidad') or 'no indicado'}",
        f"📅 Recibido: {ddmm(ultima)} · ⏱️ {dias(quieto)} sin movimiento" if ultima else "",
        f"⚖️ Plazo legal: {plazo_txt}",
    ]
    movimientos = lineas_historial(d.get("historial"))
    pendientes = [str(p).strip() for p in (d.get("pendientes") or []) if str(p).strip()]
    if terminado:
        falta = aclaracion
    elif pendientes:
        falta = _falta(pendientes[0])
    else:
        falta = aclaracion
    detalle = " · ".join(x for x in (rotulo, "fuera de plazo" if fuera and falta != "fuera de plazo" else "", falta) if x)
    return armar(cabeza, bloque_asunto(_t(d, "asunto")), lugar, bloque("📋 HISTORIAL:", movimientos),
                 f"{semaforo} Estado: {detalle}")


MAX_MOVIMIENTOS = 8   # el historial del aviso; lo de antes se ve en Qillqa


def _breve(texto: str, largo: int) -> str:
    """El texto en una línea y sin pasar de `largo` caracteres, cortado en una palabra con «…» (pura)."""
    t = re.sub(r"\s+", " ", texto or "").strip()
    if len(t) <= largo:
        return t
    return t[:largo].rsplit(" ", 1)[0].rstrip(" ,;:.") + "…"


def _quien_corto(texto: str) -> str:
    """La sigla o el nombre corto de quien movió el documento: «Dirección Regional de Educación (DREA)» → «DREA»; un nombre
    largo sin sigla, recortado (pura)."""
    t = re.sub(r"\s+", " ", texto or "").strip()
    if len(t) <= 28:
        return t
    sigla = re.search(r"\(([A-ZÁÉÍÓÚÑ0-9][A-ZÁÉÍÓÚÑ0-9.\-/ ]{1,15})\)", t)
    return sigla.group(1).strip() if sigla else _breve(t, 28)


def _oracion(texto: str) -> str:
    t = texto.strip()
    return t if not t or t[-1] in ".…!?" else t + "."


def lineas_historial(movimientos: list[dict] | None) -> list[str]:
    """Una línea por movimiento del documento, lo más antiguo arriba (como `actuaciones.ruta` de Qillqasqa), con su fecha
    dd/mm, quién (la oficina o el destino, en corto), qué pasó (el rótulo de la clase de actuación) y el detalle breve:
    «🔹 *12/11* · DREA: Derivación. Copia en Dirección; reunión pendiente.» Pasando de MAX_MOVIMIENTOS, los últimos y una
    línea que dice cuántos más hay. Pura."""
    lista = [m for m in (movimientos or []) if isinstance(m, dict) and (m.get("fecha") or m.get("texto"))]
    lista = sorted(enumerate(lista), key=lambda x: (str(x[1].get("fecha") or "")[:10], x[0]))
    lista = [m for _, m in lista]
    antes = max(0, len(lista) - MAX_MOVIMIENTOS)
    salida = [f"▫️ {antes} movimiento{'s' if antes != 1 else ''} anterior{'es' if antes != 1 else ''} en Qillqa"] if antes else []
    for m in lista[antes:]:
        fecha = _fecha_dm(str(m.get("fecha") or ""))
        quien = _quien_corto(str(m.get("oficina") or m.get("destino") or ""))
        clase = str(m.get("clase") or "")
        rotulo = str(m.get("clase_texto") or "").strip() or (clase.replace("_", " ").capitalize() if clase else "")
        texto = _breve(str(m.get("texto") or ""), 110)
        if texto and rotulo and _sin_signos(texto).startswith(_sin_signos(rotulo)):
            rotulo = ""   # el detalle ya empieza diciendo qué pasó
        que = " ".join(x for x in (_oracion(rotulo), _oracion(texto)) if x)
        cabeza = " · ".join(x for x in (f"*{fecha}*" if fecha else "", quien) if x)
        salida.append(f"🔹 {cabeza}: {que}" if cabeza and que else f"🔹 {cabeza or que}")
    return salida


def _falta(pendiente: str) -> str:
    """Lo que falta, corto, para la línea de estado: «Gobernador (destinatario): falta el cargo…; la ficha…» → «falta el
    cargo…» (lo de después del rótulo y antes del primer «;»). Pura."""
    t = re.sub(r"\s+", " ", pendiente or "").strip()
    m = re.search(r":\s+(?=falta\b|esperar\b|pendiente\b)", t, re.I)
    if m:
        t = t[m.end():]
    t = _breve(t.split(";")[0].strip().rstrip("."), 100)
    if not t:
        return ""
    return t if re.match(r"^(falta|esperar|pendiente)\b", t, re.I) else "falta: " + t[0].lower() + t[1:] if t[1:2].islower() else "falta: " + t


def _fecha_dm(iso: str) -> str:
    return f"{iso[8:10]}/{iso[5:7]}" if len(iso or "") >= 10 else ""


def lineas_entrega(entrega: list[dict] | None) -> list[str]:
    """A quién ya llegó el documento (2026-11-12; `documentos.v1.entrega`): una línea por destino, con su medio y su
    fecha o «pendiente»; [] con un solo destino (el aviso ya lo dice) o sin datos (pura)."""
    lista = [e for e in (entrega or []) if isinstance(e, dict) and e.get("quien")]
    if len(lista) < 2:
        return []
    hechos = sum(1 for e in lista if e.get("entregado"))
    cabeza = f"📬 Entregado a todos ({hechos})" if hechos == len(lista) else f"📬 Entregado a {hechos} de {len(lista)}:"
    filas = []
    for e in lista:
        quien = f"{e['quien']} (copia)" if e.get("rol") == "copia" else str(e["quien"])
        como = ", ".join(x for x in (str(e.get("como") or ""), _fecha_dm(str(e.get("fecha") or ""))) if x)
        filas.append(f"✅ {quien}{f' · {como}' if como else ''}" if e.get("entregado") else f"⏳ {quien} · pendiente")
    return [cabeza, *filas]


def documento(d: dict, que: str) -> str:
    """Un documento propio: numerado, en revisión, observado, firmado, enviado… El enviado (y el que se va enviando,
    `ENVIO_PARCIAL`) dice a quién ya llegó."""
    entrega = lineas_entrega(d.get("entrega")) if que in ("ENVIADO", "ENVIO_PARCIAL") else []
    if que == "ENVIO_PARCIAL":
        lista = [e for e in (d.get("entrega") or []) if isinstance(e, dict)]
        hechos = sum(1 for e in lista if e.get("entregado"))
        emoji, rotulo, sigue = ("📤", f"DOCUMENTO ENVIADO A {hechos} DE {len(lista)}" if lista else "DOCUMENTO EN ENVÍO",
                                "enviarlo a los que faltan y guardar sus cargos.")
    elif que == "APROBADO" and d.get("firma_anulada"):
        # Se corrigió un documento ya firmado (2026-12-15): el aviso reemplaza al «Firmado — listo para enviar» de la
        # versión anulada, que no debe enviarse.
        emoji, rotulo, sigue = FIRMA_ANULADA
    else:
        emoji, rotulo, sigue = CABECERA_DOCUMENTO.get(que, ("🔄", f"DOCUMENTO {que.replace('_', ' ')}".upper(), ""))
    institucion = _t(d, "institucion") if _t(d, "institucion") not in _t(d, "destinatario") else ""
    para = " — ".join(x for x in (_t(d, "destinatario"), institucion) if x)
    datos = [
        _si("📑 ", f"*{_t(d, 'numero')}*" if _t(d, "numero") else ""),
        _si("👤 Para: ", para),
        _si("🗂️ Expediente en la entidad: ", _t(d, "expediente_entidad") if que in ("ENVIADO", "ENVIO_PARCIAL") else ""),
        _si("🙋 Responsable: ", _t(d, "responsable")),
        _si("👀 Revisor: ", _t(d, "revisor")),
    ]
    return armar(f"{emoji} *{rotulo}*", datos, entrega, bloque_asunto(_t(d, "asunto")), _si("📌 Qué sigue: ", sigue))


def actuacion(d: dict) -> str:
    """Una actuación anotada a mano en el seguimiento (una llamada, una reiteración, una reunión)."""
    clase = CLASE_ACTUACION.get(_t(d, "clase"), _t(d, "clase").upper())
    return armar(
        f"🧭 *SEGUIMIENTO — {clase}*" if clase else "🧭 *SEGUIMIENTO*",
        [_si("📑 ", f"*{_t(d, 'numero')}*" if _t(d, "numero") else ""), _si("📅 ", ddmm(d.get("fecha"))), _si("🔖 Fuente: ", _t(d, "fuente"))],
        bloque_asunto(_t(d, "asunto")),
        bloque("🔍 DETALLE:", _t(d, "texto")),
    )


def programacion(d: dict) -> str:
    """La programación del día: la fecha y una entrada por actividad (hora en negrita, lugar debajo)."""
    n = int(d.get("n") or 0)
    # Cada actividad, su bloque: un renglón en blanco entre horas y el lugar sin sangría (2026-11-10, Edison: «para no
    # abrumar el chat»). La ficha en imagen de cada una va debajo (`avisos_chat.adjuntos_de`).
    actividades: list[list[str]] = []
    for a in d.get("actividades") or []:
        # Los temas de la sesión, breves y como vienen, debajo del lugar (2026-11-11, Edison); sin temas, nada.
        actividades.append([f"🕘 *{a.get('hora') or 'Todo el día'}* · {a.get('titulo') or ''}".rstrip(" ·"),
                            f"📍 {a['lugar']}" if a.get("lugar") else "",
                            *[f"- {t}" for t in a.get("temas") or [] if str(t).strip()]])
    if not actividades:  # un evento viejo, solo con el resumen de una línea por actividad
        for ln in str(d.get("resumen") or "").splitlines():
            m = re.match(r"^(\d{1,2}:\d{2}|Todo el día)\s+(.*)$", ln.strip())
            actividades.append([f"🕘 *{m.group(1)}* · {m.group(2)}" if m else f"▫️ {ln.strip()}"])
    return armar("🗓️ *PROGRAMACIÓN DEL DÍA*", f"📅 {dia_largo(d.get('fecha'))}" + (f" · {n} actividad{'es' if n != 1 else ''}" if n else ""),
                 *actividades)


def tarea(d: dict, hoy: date, que: str = "asignada") -> str:
    """Una tarea creada en el chat, asignada o vencida."""
    vence = _fecha(d.get("vence"))
    hora = _hora(d.get("vence")) if d.get("con_hora") else None
    cuando = f"{dia_largo(vence)}" + (f" a las {hora:%H:%M} h" if hora else "") if vence else ""
    prioridad_txt = {"alta": "🔴 ALTA", "urgente": "🔴 URGENTE", "baja": "🟢 BAJA"}.get(_t(d, "prioridad"), "")
    return armar(
        {"vencida": "⏰ *VENCIÓ UNA TAREA*", "creada": "📋 *TAREA CREADA*"}.get(que, "📋 *TAREA ASIGNADA*"),
        [f"📌 *{_t(d, 'titulo')}*", _si("🙋 Responsable: ", _t(d, "responsable")),
         f"⏳ Vence: {cuando} {faltan(vence, hoy)}".strip() if vence else "", _si("🚦 Prioridad: ", prioridad_txt)],
        bloque("🔍 DETALLE:", vinetas(_t(d, "descripcion"), 3)),
    )


# La fuente de una noticia o de una pieza de prensa, como referencia APA 7 (2026-11-16, Edison: «las fuentes deben ser
# estrictamente en sistema APA, en todo el sistema Qillqa»; docs/decisiones.md §Toda fuente, en APA 7): el titular, la
# fecha, el medio en cursiva (la «_» del chat y de Telegram) y el enlace entero, con `tiqsi.apa.referencia_noticia`.
def referencia_prensa(d: dict, cursiva: tuple[str, str] = ("_", "_")) -> str:
    """«Titular. (2026, 12 de noviembre). _Medio_. https://…» de una noticia (`medio`) o una pieza (`fuente`); sin medio
    ni enlace, vacío (no se inventa la fuente). Pura."""
    from tiqsi.apa import referencia_noticia

    medio, enlace = _t(d, "medio") or _t(d, "fuente"), _t(d, "enlace")
    if not _t(d, "titular") or not (medio or enlace):
        return ""
    return referencia_noticia(_t(d, "titular"), medio, _t(d, "fecha")[:10], _t(d, "autor"), enlace, cursiva=cursiva)


# Los eventos de prensa traen su fuente ya en APA en `referencia` (2026-11-16), para las plantillas de las reglas y las
# tarjetas: «Noticia: {referencia}».
EVENTOS_DE_PRENSA = ("prensa.pieza_registrada", "noticia.registrada")


def con_referencia(nombre: str, datos: dict | None) -> dict:
    """Los datos del evento con `referencia` (la fuente en APA, en texto llano) si es de prensa; los demás, tal cual. Pura."""
    datos = dict(datos or {})
    if nombre in EVENTOS_DE_PRENSA and not datos.get("referencia"):
        datos["referencia"] = referencia_prensa(datos, cursiva=("", ""))
    return datos


def prensa(d: dict) -> str:
    clase = _t(d, "clase")
    noticia = clase.startswith("noticia")
    return armar(
        "📰 *NOTICIA*" if noticia else "📰 *PIEZA DE PRENSA*",
        [f"📌 *{_t(d, 'titular')}*", _si("🏷️ ", clase.replace("_", " ").capitalize()),
         _si("💡 Sugerido: ", _t(d, "accion_sugerida"))],
        # La fuente en APA al final (2026-11-16): su enlace es el último del mensaje.
        _si("🗞️ Fuente: ", referencia_prensa(d)),
    )


def proyecto_recibido(d: dict, hoy: date) -> str:
    """PROYECTO DE LEY RECIBIDO: la ficha que la Mesa de Partes guarda con el prompt 25, con los rótulos del mensaje que
    el mismo prompt entrega para el grupo."""
    proponente = " — ".join(x for x in (_t(d, "proponente"), _t(d, "proponente_cargo")) if x)
    if proponente and _t(d, "grupo_parlamentario"):
        proponente += f" ({_t(d, 'grupo_parlamentario')})"
    via = VIAS.get(_t(d, "via"), _t(d, "via"))
    llego = (ddmm(d.get("fecha_recepcion")) + (f" por {via}" if via else "")).strip()
    normas = []
    for n in d.get("normas") or []:
        if isinstance(n, dict) and str(n.get("norma") or "").strip():
            arts = str(n.get("articulos") or "").strip()
            normas.append(f"{str(n['norma']).strip()} (art. {arts})" if arts else str(n["norma"]).strip())
    propuesta = [f"- {str(x).strip()}" for x in (d.get("propuesta") or []) if str(x or "").strip()][:4]
    alertas = [str(x).strip() for x in (d.get("alertas") or []) if str(x or "").strip()]
    plazo = _fecha(d.get("plazo"))
    pedido = _t(d, "pedido")
    return armar(
        "⚖️ *PROYECTO DE LEY RECIBIDO*",
        [f"📌 *{_t(d, 'titulo')}*", _si("👤 Propone: ", proponente),
         f"🔢 N.°: {_t(d, 'numero') or 'sin presentar'}", _si("📥 Llegó: ", llego), _si("🔖 Registro STD: N.° ", _t(d, "std_numero")),
         _si("🙋 Pide a la entidad: ", PEDIDO_PL.get(pedido, pedido.replace("_", " ")))],
        bloque("📝 QUÉ PROPONE:", propuesta),
        [_si("📚 Normas: ", "; ".join(normas)), f"⚠️ Alertas: {'; '.join(alertas) if alertas else 'ninguna'}"],
        [f"⏳ PLAZO: {ddmm(plazo)} {faltan(plazo, hoy)}".strip() if plazo else "⏳ PLAZO: sin plazo",
         _si("🚦 PRIORIDAD: ", _t(d, "prioridad").upper())],
        bloque("🔍 RESUMEN:", _t(d, "resumen")),
    )


def representacion(d: dict, que: str) -> str:
    if que == "sr.informe_aprobado":
        # Con el PDF debajo para revisarlo y corregirlo (2026-11-10, Edison); si no se generó, se dice y no se adjunta.
        titulo = " · ".join(x for x in (_t(d, "isr"), _t(d, "codigo")) if x)
        error = (_t(d, "error").splitlines() or [""])[0][:160].rstrip(".")
        pdf = ("📎 El PDF va adjunto para su revisión y corrección." if _t(d, "pdf") else
               f"⚠️ Sin PDF: no se pudo generar{f' ({error})' if error else ''}. Se adjuntará al volver a aprobarlo.")
        return armar("🤝 *SEMANA DE REPRESENTACIÓN — INFORME APROBADO*",
                     [_si("📌 ", f"*{titulo}*" if titulo else ""), _si("🗂️ Tema: ", _t(d, "tema")), _si("📅 Periodo: ", _t(d, "periodo")),
                      _si("🔖 Versión: ", _t(d, "version")), _si("✅ Aprobó: ", _t(d, "aprobo"))],
                     pdf)
    if que == "sr.pedido_derivado":
        return armar("🤝 *SEMANA DE REPRESENTACIÓN — PEDIDO DERIVADO*",
                     [_si("📌 Pedido ", f"{_t(d, 'codigo')}: {_t(d, 'pedido')}".strip(": ")), _si("📑 Oficio: ", f"*{_t(d, 'numero')}*" if _t(d, "numero") else "")])
    return armar("🤝 *SEMANA DE REPRESENTACIÓN — ACTIVIDAD*",
                 [f"📌 *{_t(d, 'titulo')}*", _si("📍 ", _t(d, "distrito")), _si("📅 ", dia_largo(d.get("fecha")) if d.get("fecha") else "")])


def proyecto(d: dict) -> str:
    return armar("⚖️ *PROYECTO DE LEY*", [f"📌 *{_t(d, 'proyecto')}*", _si("🧩 Parte: ", _t(d, "parte")), _si("🔄 Estado: ", _t(d, "estado").lower())])


def proyecto_estado(d: dict) -> str:
    """El proyecto de ley cambió de estado (2026-11-12): de cuál a cuál y, si ya lo tiene, su número oficial."""
    cambio = f"{_t(d, 'estado_anterior').lower()} → {_t(d, 'estado').lower()}" if _t(d, "estado_anterior") else _t(d, "estado").lower()
    return armar("⚖️ *PROYECTO DE LEY*", [f"📌 *{_t(d, 'proyecto')}*", _si("📝 ", _t(d, "titulo")), _si("🔄 Estado: ", cambio),
                                         _si("🏛️ Proyecto de Ley N.º ", _t(d, "numero_oficial"))])


# LOS TEMAS QUE NO TENÍAN FORMATO (2026-11-09, Edison: «si no tuviera una estructura o formato de cómo se envía, generemos
# su estructura y formatos para los temas que aún no lo tienen»). Mismas reglas: cabecera en negrita, datos con etiqueta,
# lo largo en su bloque (`bloque`).


def solicitud_reunion(d: dict, reprogramada: bool = False) -> str:
    """Quién pide reunirse con el despacho (la solicitud por confirmar de la Agenda). Con la NATURALEZA del recibido que la
    originó (2026-11-14), una invitación a un evento, a una actividad o a una ceremonia lo dice en su cabecera."""
    inicio = _hora(d.get("inicio"))
    cuando = (dia_largo(inicio) + (f" a las {inicio:%H:%M} h" if inicio and not d.get("todo_el_dia") else "")) if inicio else ""
    naturaleza = CABECERA_NATURALEZA.get(_t(d, "naturaleza"), "🤝 *SOLICITUD DE REUNIÓN*")
    decidida = {"propuesto": "", "": "", "descartado": "DESCARTADA", "cancelado": "CANCELADA"}.get(_t(d, "estado"), "CONFIRMADA")
    situacion = decidida or ("POR CONFIRMAR, NUEVA FECHA" if reprogramada else "POR CONFIRMAR")
    return armar(f"{naturaleza[:-1]} — {situacion}*",
                 [f"📌 *{_t(d, 'titulo')}*", _si("🏷️ ", _t(d, "tipo_nombre")), _si("📅 Fecha propuesta: ", cuando),
                  _si("↩️ Antes: ", _antes(d) if reprogramada else ""),
                  _si("📍 Lugar: ", _t(d, "lugar"))],
                 bloque("🔍 DETALLE:", _t(d, "descripcion")),
                 "" if decidida else "📌 *Qué sigue:* confirmarla, reprogramarla o declinarla en la Agenda.")


# LOS DOS AVISOS DE PLAZOS ESCRIBEN IGUAL CADA RECIBIDO (2026-12-03, Edison, lo que pide el diputado: «esas notificaciones
# completas y con documentos… parece que el asunto también está poniendo resumido»). Antes, el de los vencidos cortaba el
# asunto en 70 caracteres y el diario no lo decía siquiera: en un oficio, ninguno de los dos alcanza para saber qué pide
# quien escribe. Ahora cada recibido va en sus líneas, con el asunto ENTERO, y es el número de recibidos el que cede
# cuando el mensaje no da: nunca un asunto a medias.
MAX_VENCIDOS_EN_EL_AVISO = 20
# Cuánto puede ocupar el bloque de recibidos: Telegram corta en 4096 y su HTML suma etiquetas (rimay.ordenes_formato.LIMITE
# = 3900). Pasada esta medida entran MENOS recibidos: los que no caben se cuentan al final y se abren en la Mesa de Partes.
LARGO_DE_LOS_PLAZOS = 3000


def _recibido_con_plazo(x: dict, cuando: str) -> list[str]:
    """Un recibido dentro de un aviso de plazos, en sus líneas: el documento con su fecha (`cuando`: «venció 02/12/2026»
    o «vence 05/12 (en 2 días)»), quién lo envía y su asunto entero. Pura."""
    cabeza = " · ".join(p for p in (_t(x, "documento") or "Recibido", cuando) if p)
    asunto = re.sub(r"\s+", " ", _t(x, "asunto"))
    return [f"- {cabeza}",
            *([f"  👤 {_t(x, 'remitente')}"] if _t(x, "remitente") else []),
            *([f"  📝 «{asunto}»"] if asunto else [])]


def _los_que_caben(filas: list[dict], lineas_de, tope: int, largo: int) -> tuple[list[str], int]:
    """Las líneas de los recibidos que caben en un mensaje, y cuántos entraron: el primero siempre; de ahí en adelante,
    solo mientras el bloque no pase de `largo` caracteres. Nunca se recorta un asunto para que entre uno más. Pura."""
    lineas: list[str] = []
    cabidos = 0
    for x in filas[:tope]:
        suyas = lineas_de(x)
        if cabidos and sum(len(linea) + 1 for linea in (*lineas, *suyas)) > largo:
            break
        lineas += suyas
        cabidos += 1
    return lineas, cabidos


def plazos(d: dict, hoy: date) -> str:
    """Lo que vence hoy y en los próximos días: recibidos sin responder (con su asunto entero) y tareas abiertas. Los
    documentos de lo que vence hoy o mañana van debajo del aviso (`avisos_chat._archivos_de_los_plazos`)."""
    tareas = [f"- {_t(x, 'titulo')}" + (f" · {_t(x, 'responsable')}" if _t(x, "responsable") else "") +
              (f" · vence {ddmm(x.get('vence'))} {faltan(_fecha(x.get('vence')), hoy)}" if x.get("vence") else "") for x in d.get("tareas") or []]
    filas = list(d.get("recibidos") or [])
    # Las tareas van enteras (una línea cada una): lo que sobra del mensaje es para los recibidos.
    sobra = LARGO_DE_LOS_PLAZOS - sum(len(t) + 1 for t in tareas)
    recibidos, cabidos = _los_que_caben(filas, lambda x: _recibido_con_plazo(x, _vence(x, hoy)), MAX_VENCIDOS_EN_EL_AVISO, sobra)
    if len(filas) > cabidos:
        recibidos.append(f"- y {len(filas) - cabidos} más en la Mesa de Partes")
    return armar("⏳ *PLAZOS POR VENCER*", f"📅 {dia_largo(hoy)}",
                 bloque("📥 RECIBIDOS SIN RESPONDER:", recibidos), bloque("📋 TAREAS ABIERTAS:", tareas),
                 "" if recibidos or tareas else "✅ Nada vence en los próximos días.")


def _vence(x: dict, hoy: date) -> str:
    """«vence 05/12 (en 2 días)» de un recibido por vencer, o "" si no tiene plazo (pura)."""
    return f"vence {ddmm(x.get('plazo'))} {faltan(_fecha(x.get('plazo')), hoy)}".strip() if x.get("plazo") else ""


def vencidos(d: dict, hoy: date) -> str:
    """Los recibidos que vencieron sin respuesta en una pasada, en UN aviso (2026-11-23, Edison: uno por documento tapaba lo
    importante): cuántos, cada uno con su documento, quién lo envía y su asunto entero, y qué hacer con ellos. Los archivos
    de cada recibido van debajo del aviso (`avisos_chat._archivos_de_los_plazos`)."""
    filas = list(d.get("recibidos") or [])
    n = int(d.get("n") or len(filas))
    lineas, cabidos = _los_que_caben(
        filas, lambda x: _recibido_con_plazo(x, f"venció {ddmm(x.get('plazo'))}" if x.get("plazo") else ""),
        MAX_VENCIDOS_EN_EL_AVISO, LARGO_DE_LOS_PLAZOS)
    if n > cabidos:
        lineas.append(f"- y {n - cabidos} más en la Mesa de Partes")
    return armar(f"⏰ *PLAZOS VENCIDOS SIN RESPUESTA ({n})*", f"📅 {dia_largo(_fecha(d.get('fecha')) or hoy)}",
                 bloque("📥 RECIBIDOS:", lineas),
                 "📌 *Qué sigue:* responderlos o, si ya se atendieron o no piden respuesta, marcar «Requiere atención: No» en "
                 "la Mesa de Partes: así dejan de avisarse.")


def contacto(d: dict) -> str:
    """Un contacto del Directorio (lo que /contacto devuelve)."""
    lugar = ", ".join(x for x in (_t(d, "distrito"), _t(d, "provincia")) if x)
    return armar("📇 *CONTACTO DEL DIRECTORIO*",
                 [f"👤 *{_t(d, 'nombre')}*", _si("💼 Cargo: ", _t(d, "cargo")), _si("🏛️ Institución: ", _t(d, "institucion")),
                  _si("📱 Celular: ", _t(d, "celular")), _si("☎️ Teléfono: ", _t(d, "telefono")), _si("✉️ Correo: ", _t(d, "email")),
                  _si("📍 Lugar: ", lugar)])


def alerta_normativa(d: dict) -> str:
    """Una norma que cita un documento de la entidad cambió (Inteligencia Legislativa)."""
    normas = [f"- {_t(n, 'nombre')}" + (f": {_t(n, 'motivo')}" if _t(n, "motivo") else "") for n in d.get("normas") or []]
    # La gravedad en palabras («Derogadas o suspendidas»), no el número del nivel (2026-11-09).
    gravedad = _t(d, "gravedad") or ("" if _t(d, "nivel").isdigit() else _t(d, "nivel").capitalize())
    return armar("⚠️ *ALERTA NORMATIVA*", [f"📄 *{_t(d, 'documento')}*", _si("🚦 Gravedad: ", gravedad), _si("📅 Fecha: ", ddmm(d.get("fecha")))],
                 bloque("📚 NORMAS QUE CAMBIARON:", normas))


def norma_del_dia(d: dict) -> str:
    """Una norma publicada en El Peruano que toca a la entidad."""
    tocan = [f"- {_t(t, 'nombre')}" for t in d.get("tocan") or [] if _t(t, "nombre")]
    return armar("📜 *NORMA DEL DÍA — EL PERUANO*", [_si("🏛️ Emite: ", _t(d, "entidad")), _si("📅 Publicada: ", ddmm(d.get("fecha")))],
                 bloque("📝 NORMA:", literal(_t(d, "titulo"))), bloque("🔗 TOCA AL DESPACHO:", tocan))


def proyecto_congreso(d: dict) -> str:
    """Un proyecto de ley que el despacho sigue, con su estado en el Congreso."""
    normas = [f"- {_t(n, 'nombre') if isinstance(n, dict) else str(n)}" for n in d.get("normas") or []]
    return armar("🏛️ *PROYECTO EN EL CONGRESO*", [_si("🔢 N.°: ", _t(d, "numero")), _si("🔄 Estado: ", _t(d, "estado")), _si("📅 Fecha: ", ddmm(d.get("fecha")))],
                 bloque("📝 TÍTULO:", literal(_t(d, "titulo"))), bloque("📚 NORMAS QUE TOCA:", normas))


def cuaderno(d: dict) -> str:
    """Una nota publicada en un cuaderno de investigación."""
    return armar("📓 *CUADERNO DE INVESTIGACIÓN*", [f"📌 *{_t(d, 'titulo')}*", _si("🗂️ Tema: ", _t(d, "tema")), _si("🏷️ ", _t(d, "tipo").capitalize())],
                 bloque("🔍 RESUMEN:", vinetas(_t(d, "contenido"), 3)))


def material(d: dict, que: str) -> str:
    """Una foto, una pieza gráfica o un video de la Mediateca."""
    cabecera = {"oficial": "📸 *FOTO OFICIAL — LISTA PARA PUBLICAR*", "equipo": "📷 *FOTOS DEL EQUIPO*",
                "pieza": "🎨 *PIEZA GRÁFICA*", "video": "🎬 *VIDEO EDITADO*"}.get(que, "📸 *MEDIATECA*")
    return armar(cabecera, [f"📌 *{_t(d, 'titulo') or 'Sin título'}*", _si("🗂️ Álbum: ", _t(d, "album")), _si("📅 ", ddmm(d.get("fecha")))])


def novedades(d: dict) -> str:
    """Lo nuevo de Qillqa en la última actualización: hasta seis viñetas y, si hay más, cuántas quedan (2026-11-10: lo
    que no se ve también cuenta como anunciado, así que se dice que existe)."""
    lineas = [f"- {x}" for x in d.get("items") or []]
    if len(lineas) > 6:
        lineas = lineas[:6] + [f"- …y {len(lineas) - 6} más."]
    return armar("🆕 *NOVEDADES DE QILLQA*", _si("🔖 Versión: ", _t(d, "version")), bloque("✨ LO NUEVO:", lineas))


def aviso_despacho(d: dict) -> str:
    """Un aviso de la entidad para todo el equipo (el anuncio de Qillqa)."""
    return armar("📣 *AVISO DEL DESPACHO*", bloque("📝 AVISO:", _t(d, "texto")), _si("📅 ", ddmm(d.get("fecha"))))


def pendientes(r: dict) -> str:
    """Lo que responde /pendientes en Consultas: las cifras de la Mesa de Partes y los plazos más cercanos."""
    proximos = [f"- {_t(x, 'remitente') or 'Recibido'} · vence {ddmm(x.get('plazo'))}" for x in r.get("proximos") or [] if x.get("plazo")]
    return armar("🔎 *CONSULTA: /pendientes*",
                 [f"📥 Nuevos: {r.get('nuevas', 0)}", f"👀 En atención: {r.get('en_atencion', 0)}", f"⏰ Vencidos: {r.get('vencidas', 0)}",
                  f"⏳ Por vencer: {r.get('por_vencer', 0)}", f"📋 Acciones de casos pendientes: {r.get('acciones_pendientes', 0)}"],
                 bloque("📅 PLAZOS MÁS CERCANOS:", proximos))


CABECERA_APORTE = {
    "denuncia": "🚨 *DENUNCIA*", "pedido_ciudadano": "🙋 *PEDIDO CIUDADANO*", "acceso_informacion": "📂 *PEDIDO DE ACCESO A LA INFORMACIÓN*",
    "solicitud_reunion": "🤝 *SOLICITUD DE REUNIÓN — SIN FECHA*", "pedido_inversion": "🏗️ *PEDIDO POR UN PROYECTO DE INVERSIÓN*",
    "presupuesto": "💰 *PEDIDO SOBRE EL PRESUPUESTO*", "bancada": "🏛️ *BANCADA*", "grupo_parlamentario": "🏛️ *GRUPO PARLAMENTARIO*",
}
ORIGEN_APORTE = {"x": "X (Twitter)", "whatsapp": "WhatsApp", "web": "página web", "llamada": "llamada", "visita": "visita"}
ACCION_APORTE = {"pedido_de_informacion": "Pedido de información.", "derivar": "Derivarlo a la entidad competente.",
                 "orientar": "Orientar a quien lo pide.", "visita": "Una visita al lugar.", "agendar": "Agendarlo.",
                 "responder": "Responder.", "archivar": "Archivarlo."}


def aporte(d: dict) -> str:
    """Lo que llegó de afuera (redes, WhatsApp, llamada o visita; prompt 27): quién, qué pide y por qué importa."""
    lugar = ", ".join(x for x in (_t(d, "distrito"), _t(d, "provincia"), _t(d, "departamento")) if x)
    origen = _t(d, "origen")
    return armar(CABECERA_APORTE.get(_t(d, "clase"), "📨 *APORTE DE AFUERA*"),
                 [f"📌 *{_t(d, 'titulo')}*", _si("👤 Autor: ", _t(d, "autor")), _si("📲 Llegó por: ", ORIGEN_APORTE.get(origen, origen.capitalize())),
                  _si("📅 Fecha: ", ddmm(d.get("fecha"))), _si("📍 Lugar: ", lugar), _si("🏛️ Entidad: ", _t(d, "entidad")),
                  _si("🔗 Enlace: ", _t(d, "enlace"))],
                 bloque("🔍 RESUMEN:", _t(d, "resumen")), bloque("🙋 QUÉ PIDE:", _t(d, "pedido")),
                 bloque("💡 POR QUÉ IMPORTA:", _t(d, "relevancia")),
                 [_si("✅ ACCIÓN SUGERIDA: ", ACCION_APORTE.get(_t(d, "accion_sugerida"), "")),
                  _si("🚦 PRIORIDAD: ", {"alta": "🔴 ALTA", "media": "🟡 MEDIA", "baja": "🟢 BAJA"}.get(_t(d, "prioridad"), "")),
                  "⚠️ Por verificar." if _t(d, "verificacion") == "por_verificar" else ""])


# La noticia que se comparte (2026-11-14, prompt 30; Edison, con un comunicado pegado a mano y sin formato: «que se envíen
# las noticias de manera más elegante»): arriba qué es y su alcance, el titular en negrita, el resumen en su bloque, por qué
# importa y el enlace AL FINAL, para que Telegram muestre debajo la vista previa de la nota (el aviso la pide en su tarjeta:
# `avisos_chat.tarjeta_de`). Desde el 2026-11-16 de quién, cuándo y el enlace van juntos en la última línea, como referencia
# APA 7 («🗞️ Fuente: Titular. (2026, 12 de noviembre). _Medio_. https://…»): el enlace sigue siendo lo último.
GENERO_NOTICIA = {"noticia": "NOTICIA", "comunicado": "COMUNICADO", "pronunciamiento": "PRONUNCIAMIENTO", "entrevista": "ENTREVISTA",
                  "reportaje": "REPORTAJE", "opinion": "OPINIÓN"}
AMBITO_NOTICIA = {"internacional": "INTERNACIONAL", "nacional": "NACIONAL", "regional": "REGIONAL", "local": "LOCAL"}


def noticia(d: dict) -> str:
    """📰 NOTICIA · REGIONAL: el bloque `noticia` del prompt 30, listo para su tema de noticias (pura)."""
    cabecera = " · ".join(x for x in (GENERO_NOTICIA.get(_t(d, "genero"), "NOTICIA"), AMBITO_NOTICIA.get(_t(d, "ambito"), "")) if x)
    resumen = d.get("resumen")
    lineas = [f"- {str(x).strip()}" for x in resumen if str(x or "").strip()][:4] if isinstance(resumen, list) else vinetas(str(resumen or ""), 4)
    temas = d.get("temas")
    temas = " · ".join(str(x).strip() for x in temas if str(x or "").strip()) if isinstance(temas, list) else _t(d, "temas")
    return armar(f"📰 *{cabecera}*",
                 [f"📌 *{_t(d, 'titular')}*", _si("📍 Lugar: ", _t(d, "lugar"))],
                 bloque("🔍 RESUMEN:", lineas),
                 bloque("💡 POR QUÉ IMPORTA:", _t(d, "por_que_importa")),
                 [_si("🏷️ Temas: ", temas), _si("🗞️ Fuente: ", referencia_prensa(d))])


def guia_tema(nombre: str, descripcion: str, usos: list[str]) -> str:
    """El tema que es de conversación o de órdenes (no lo alimenta un módulo): para qué es y cómo se usa."""
    return armar(f"🧭 *{nombre.upper()}*", descripcion, bloque("💡 CÓMO SE USA:", [f"- {u}" for u in usos]))


# --- con la base -----------------------------------------------------------------------------------


def _id(entidad: str, prefijo: str) -> int | None:
    m = re.match(rf"^{prefijo}:(\d+)$", entidad or "")
    return int(m.group(1)) if m else None


async def _nombre(sesion, usuario_id) -> str:
    from app.modelos import Usuario

    if not usuario_id:
        return ""
    u = await sesion.get(Usuario, int(usuario_id))
    return (u.nombre_completo or u.nombre_usuario) if u else ""


async def _nombre_institucion(institucion_id) -> str:
    """El nombre vigente de una institución del Directorio por «directorio.v1»; "" sin vínculo, sin directorio o si falla."""
    from tiqsi.modulo import opcional

    directorio = opcional("directorio.v1") if institucion_id else None
    if directorio is None:
        return ""
    try:
        i = ((await directorio.fichas([], [int(institucion_id)])).get("instituciones") or {}).get(int(institucion_id))
    except Exception:  # noqa: BLE001 — sin el nombre, el aviso usa el membrete
        log.warning("No se pudo leer la institución %s del Directorio.", institucion_id, exc_info=True)
        return ""
    return str((i or {}).get("nombre") or "").strip()


async def _historial(doc_id: int | None) -> list[dict]:
    """Los movimientos vigentes del documento por «documentos.v1».historial (Qillqasqa, 2026-11-14), lo más antiguo
    primero; [] sin el documento, con una versión que aún no lo ofrece o si falla (el aviso sale sin historial)."""
    from tiqsi.modulo import opcional

    documentos = opcional("documentos.v1") if doc_id else None
    if documentos is None or not hasattr(documentos, "historial"):
        return []
    try:
        return list(await documentos.historial(int(doc_id)))
    except Exception:  # noqa: BLE001
        log.warning("No se pudo leer el historial del documento %s.", doc_id, exc_info=True)
        return []


async def _datos_documento(sesion, doc_id: int | None) -> dict:
    """Lo vigente del documento, por «documentos.v1» (Gestión documental; Qillqasqa Q4a): se compone después del commit
    de quien lo cambió (sus hechos llegan por su bandeja), así que lo guardado ya es lo vigente."""
    from tiqsi.modulo import opcional

    documentos = opcional("documentos.v1") if doc_id else None
    d = (await documentos.descripciones([doc_id])).get(int(doc_id)) if documentos is not None else None
    if d is None:
        return {}
    datos = {"numero": d["mostrado"], "asunto": d["asunto"], "destinatario": d["destinatario"], "institucion": d["institucion"],
             "expediente_entidad": d["expediente_entidad"], "responsable": await _nombre(sesion, d["responsable_id"])}
    # Cada quien por lo que hace (2026-12-11, Edison: «debería decir revisor, y responsable soy yo»): si quien lo tiene
    # lo recibió para revisarlo, es el revisor, y el responsable es quien lo envió a revisión.
    if d.get("revisor_id"):
        datos.update(revisor=await _nombre(sesion, d["revisor_id"]), responsable=await _nombre(sesion, d.get("a_cargo_id")))
    # A quién ya llegó (2026-11-12): con varios destinos, el aviso de Enviados lo dice; otra versión sin `entrega`, nada.
    if hasattr(documentos, "entrega"):
        try:
            datos["entrega"] = await documentos.entrega(int(doc_id))
        except Exception:  # noqa: BLE001 — sin la lista, el aviso sale igual
            log.warning("No se pudo leer a quién se entregó el documento %s.", doc_id, exc_info=True)
    return datos


async def datos_de_recibido(sesion, e: dict, d: dict) -> dict:
    """Pone en `d` lo que el aviso de un recibido lee de su ficha de «recibidos.v1» (`e`), con los nombres vigentes del
    responsable, la entidad y los documentos propios. Lo usan `componer` y la vista previa (`vista_previa_recibido`)."""
    d.update({k: e.get(k) for k in ("documento", "clase", "remitente", "remitente_cargo", "fecha_documento", "fecha_recepcion",
                                    "via", "std_numero", "resumen", "atencion", "plazo")})
    # La fecha que cuenta, no la que puso la regla (2026-12-16): la Mesa de Partes da `plazo_limite` y de dónde sale
    # (`plazo_origen`: «fijado», «evento» o «sugerido»), lo mismo que ve la pantalla y que decide si venció.
    if e.get("plazo_limite"):
        d["plazo"], d["plazo_origen"] = e["plazo_limite"], e.get("plazo_origen") or ""
    d.update({"asunto": e.get("asunto") or e.get("documento"), "responsable": e.get("responsable") or await _nombre(sesion, e.get("responsable_id"))})
    if e.get("respuesta_documento_id"):
        d["respuesta"] = (await _datos_documento(sesion, e["respuesta_documento_id"])).get("numero", "")
    d.update({k: e.get(k, "") for k in ("tema_chat", "etiqueta_pedido")})
    # Quién envía y su sede (2026-11-11): de la ficha si Punku ya los da; si no, los del evento (o nada).
    d.update({k: e[k] for k in ("remitente_tipo", "remitente_departamento") if e.get(k)})
    # CUÁL entidad envía (2026-11-14): la del Directorio si el recibido está vinculado; si no, el membrete que leyó
    # el prompt (Punku lo da como `remitente_membrete`).
    entidad = await _nombre_institucion(e.get("remitente_institucion_id")) or str(e.get("remitente_membrete") or "").strip()
    if entidad:
        d["remitente_entidad"] = entidad
    if e.get("responde_a_documento_id"):
        d["responde_a"] = (await _datos_documento(sesion, e["responde_a_documento_id"])).get("numero", "")
    # La naturaleza, para quién es, el tipo de respuesta, la delegación y lo que confirmó una persona (2026-11-14).
    d.update({k: e[k] for k in CLAVES_AVISO if e.get(k) not in (None, "")})
    return d


async def vista_previa_documento(doc_id: int, estado: str, responsable_id: int | None = None, quien_id: int | None = None) -> str:
    """El aviso del documento al pasar a `estado`, tal como saldrá (2026-11-17, «Enviar a revisión» lo muestra antes de
    enviar): lo vigente del documento con el revisor que se está eligiendo, que aún no está guardado. Al enviar a
    revisión, el elegido es el REVISOR y el responsable, quien lo envía (`quien_id`). No escribe nada."""
    from app.db import SesionAsincrona

    async with SesionAsincrona() as sesion:
        d = await _datos_documento(sesion, int(doc_id))
        if responsable_id and d and str(estado or "").upper() == "EN_REVISION":
            d["revisor"] = await _nombre(sesion, responsable_id)
            d["responsable"] = (await _nombre(sesion, quien_id) if quien_id else "") or d.get("responsable", "")
        elif responsable_id:
            d["responsable"] = await _nombre(sesion, responsable_id) or d.get("responsable", "")
    if not d:
        return ""
    return documento(d, str(estado or "").upper())


async def vista_previa_recibido(e: dict, ahora: datetime | None = None) -> str:
    """El aviso de llegada de un recibido que aún no se registra (la ficha en pantalla, con la forma de «recibidos.v1»),
    tal como saldrá: la misma `recibido` de siempre (2026-11-14). No escribe nada."""
    from app.db import SesionAsincrona

    ahora = (ahora or datetime.now(_zona())).astimezone(_zona())
    async with SesionAsincrona() as sesion:
        d = await datos_de_recibido(sesion, e, {})
    return recibido(d, ahora.date(), "registrada")


# Lo que dice de una respuesta que CONCEDE lo que el despacho pidió (`respuesta_tipo` de la Mesa de Partes).
RESPUESTAS_QUE_CONCEDEN = ("autoriza", "confirma")


def respuesta_que_confirma(fichas) -> dict | None:
    """De los recibidos vinculados a una actividad, el que CONTESTA un documento de la entidad concediendo lo pedido
    (autoriza o confirma; o pide agendar sin decir su tipo): su ficha, o None. Pura."""
    for f in fichas or []:
        tipo = str(f.get("respuesta_tipo") or "")
        if f.get("responde_a_documento_id") and (tipo in RESPUESTAS_QUE_CONCEDEN or (not tipo and f.get("atencion") == "agendar")):
            return f
    return None


def pide_reunion(asunto: str) -> bool:
    """¿El asunto de un documento de la entidad PIDE una reunión a la entidad («Solicita reunión de trabajo…»)? Lo que
    invita a una reunión nuestra («Invita a reunión…») no: esa no la confirma nadie de fuera. Pura."""
    t = _sin_signos(asunto)
    return t.startswith("solicit") and "reunion" in t


def sin_documento_de_respuesta(nuestro: str, asistencia: dict | None) -> dict | None:
    """Sin recibido que la conceda, ¿la confirmó la entidad? Lo dice la respuesta anotada de cada invitado (2026-12-16,
    Edison, por SEDA y la SUNASS, que no confirmaron y a las que se va igual: «no es reunión confirmada»): confirmada si
    todos confirmaron; «vamos igual» (`va_igual`) si alguno no confirmó y el despacho decidió ir; None si alguno no
    respondió o pide otra cosa. Sin respuestas anotadas (antes de existir), como el 2026-12-13: la confirmó. Pura."""
    a = asistencia or {}
    if not a.get("invitados"):
        return {"nuestro": nuestro, "recibido": ""}
    if a.get("todos"):
        return {"nuestro": nuestro, "recibido": ""}
    if a.get("decidido"):
        return {"nuestro": nuestro, "recibido": "", "va_igual": True}
    return None


async def _confirmacion_de_evento(sesion, evento_id: int | None) -> dict | None:
    """{nuestro, recibido} si la actividad la confirmó una entidad en respuesta a un documento de la entidad (2026-12-11):
    el número vigente del nuestro y el del recibido que la concede, con quien lo firma. None si no es el caso o algo
    falta (entonces, el aviso de siempre). Por «agenda.v1».detalle_evento, «recibidos.v1» y «documentos.v1».

    Sin recibido que la conceda (2026-12-13, Edison, por la DDC que confirmó la hora por su cuenta: «en este caso no
    tenemos doc de respuesta»): si la actividad está ligada a un oficio nuestro YA NUMERADO que pedía la reunión, la
    confirmó la entidad igual; `recibido` va vacío y el aviso lo dice."""
    from tiqsi.modulo import opcional

    agenda_v1, recibidos = opcional("agenda.v1"), opcional("recibidos.v1")
    if not evento_id or agenda_v1 is None or not hasattr(agenda_v1, "detalle_evento"):
        return None
    try:
        ficha = await agenda_v1.detalle_evento(int(evento_id))
        vinculos = [str(v.get("id") or "") for v in (ficha or {}).get("vinculos") or []]
        ids = [i for v in vinculos if (i := _id(v, "entrada"))]
        f = respuesta_que_confirma((await recibidos.fichas(ids)).values()) if ids and recibidos is not None else None
        if f is not None:
            nuestro = (await _datos_documento(sesion, int(f["responde_a_documento_id"]))).get("numero", "")
            recibido = " · ".join(x for x in (str(f.get("documento") or "").strip(), str(f.get("remitente") or "").strip()) if x)
            return {"nuestro": nuestro, "recibido": recibido} if nuestro else None
        for doc_id in [i for v in vinculos if (i := _id(v, "doc"))]:
            d = await _datos_documento(sesion, doc_id)
            if d.get("numero") and pide_reunion(d.get("asunto") or ""):
                return sin_documento_de_respuesta(d["numero"], (ficha or {}).get("asistencia"))
    except Exception:  # noqa: BLE001 — sin ese dato, la cabecera de siempre
        log.warning("No se pudo leer qué recibido confirma la actividad %s.", evento_id, exc_info=True)
    return None


async def _naturaleza_de_evento(evento_id: int | None) -> str:
    """La naturaleza del recibido que originó una actividad por confirmar (2026-11-14), por «agenda.v1».detalle_evento y
    «recibidos.v1»; "" si no hay o algo falta."""
    from tiqsi.modulo import opcional

    agenda, recibidos = opcional("agenda.v1"), opcional("recibidos.v1")
    if not evento_id or agenda is None or recibidos is None or not hasattr(agenda, "detalle_evento"):
        return ""
    try:
        ficha = await agenda.detalle_evento(int(evento_id))
        ids = [i for v in (ficha or {}).get("vinculos") or [] if (i := _id(str(v.get("id") or ""), "entrada"))]
        fichas = await recibidos.fichas(ids) if ids else {}
    except Exception:  # noqa: BLE001 — sin la naturaleza, la cabecera de siempre
        log.warning("No se pudo leer la naturaleza del recibido de la actividad %s.", evento_id, exc_info=True)
        return ""
    return next((str(f.get("naturaleza") or "") for f in fichas.values() if f.get("naturaleza")), "")


async def componer(sesion, nombre: str, entidad: str, datos: dict | None, ahora: datetime | None = None) -> str:
    """El texto «humano» del evento, con la entidad vigente; "" si el evento no tiene formato propio
    (quien llama usa entonces la plantilla de la regla)."""
    d = dict(datos or {})
    ahora = (ahora or datetime.now(_zona())).astimezone(_zona())
    hoy = ahora.date()
    familia = nombre.split(".", 1)[0]
    if nombre == "entrada.proyecto_ley":
        # La ficha viaja entera en el evento (Punku la guarda en el recibido); de él solo se toma su n.º STD.
        return proyecto_recibido(d, hoy)
    if nombre == "entrada.vencidas":   # el resumen de una pasada, sin una entidad (2026-11-23)
        return vencidos(d, hoy)
    if familia == "entrada":
        from tiqsi.modulo import opcional

        # Lo recibido es de la Mesa de Partes: por «recibidos.v1» (Punku P2).
        eid, recibidos = _id(entidad, "entrada"), opcional("recibidos.v1")
        e = (await recibidos.fichas([eid])).get(eid) if eid and recibidos is not None else None
        if e is not None:
            await datos_de_recibido(sesion, e, d)
        return recibido(d, hoy, nombre.split(".", 1)[1])
    if nombre == "documento.estado" and _t(d, "aviso_texto"):
        # El aviso que se vio y ajustó al cambiar el estado (2026-11-17, «Enviar a revisión»): tal cual, también al
        # recomponerlo (`_recomponer` vuelve aquí con los mismos datos del evento).
        return _t(d, "aviso_texto")
    if nombre in ("documento.numerado", "documento.estado", "documento.cargo"):
        # «documento.cargo» (2026-11-10): el aviso de Enviados otra vez, ahora con el cargo que llegó después.
        d.update({k: v for k, v in (await _datos_documento(sesion, _id(entidad, "doc"))).items() if v})
        if nombre == "documento.numerado" and _t(d, "tipo") == "acta":
            return documento(d, "ACTA")   # el acta numerada va a «Reuniones y acuerdos» (2026-11-09)
        if nombre == "documento.cargo":
            # Una entrega antes de completar el envío (2026-11-12): «enviado a 1 de 2».
            return documento(d, "ENVIO_PARCIAL" if d.get("parcial") else "ENVIADO")
        return documento(d, "numerado" if nombre == "documento.numerado" else _t(d, "estado").upper())
    if nombre == "documento.actuacion":
        doc = await _datos_documento(sesion, _id(entidad, "doc"))
        d.update({"numero": doc.get("numero") or ("" if str(d.get("numero", "")).startswith(("doc:", "entrada:")) else d.get("numero")), "asunto": doc.get("asunto", "")})
        return actuacion(d)
    if nombre == "documento.seguimiento":
        doc = await _datos_documento(sesion, _id(entidad, "doc"))
        d.setdefault("destino", doc.get("institucion") or doc.get("destinatario") or "")
        d["numero"] = d.get("numero") or doc.get("numero", "")
        d["asunto"] = d.get("asunto") or doc.get("asunto", "")
        if "historial" not in d:
            d["historial"] = await _historial(_id(entidad, "doc"))
        return seguimiento(d, hoy)
    if nombre in ("evento.creado", "evento.recordatorio", "evento.reprogramado", "evento.estado"):
        from tiqsi.modulo import opcional

        import inspect

        # Una solicitud (por confirmar) al moverse: lo que era entonces decide cómo se escribe, aunque después se confirme.
        era_solicitud = nombre == "evento.reprogramado" and _t(d, "estado") == "propuesto"
        evid = _id(entidad, "evento")
        agenda_v1 = opcional("agenda.v1")   # el evento, de Tareas y Agenda por su contrato (fase 10.2b)
        # El recordatorio de una SERIE es de una ocurrencia (2026-11-09): su fecha, no la del inicio de la serie. Desde el
        # 2026-11-11 Minka da lo de esa fecha (`ocurrencia`): su hora, el título sin el ordinal de la primera sesión, su
        # responsable (vacío si nadie lo puso para ese día) y sus temas.
        pedida = d.get("inicio") if nombre == "evento.recordatorio" else d.get("ocurrencia") if nombre == "evento.estado" else None
        cambio = _t(d, "estado") if nombre == "evento.estado" else ""   # el de este hecho, aunque después cambie otra vez
        por_fecha = agenda_v1 is not None and "ocurrencia" in inspect.signature(agenda_v1.evento).parameters
        e = None
        if evid and agenda_v1 is not None:
            e = await (agenda_v1.evento(evid, ocurrencia=pedida) if pedida and por_fecha else agenda_v1.evento(evid))
        if e is not None:
            participantes = []
            for p in e["participantes"]:
                participantes.append(p["nombre"] or await _nombre(sesion, p["usuario_id"]))
            inicio, fin = e["inicio"], e["fin"]
            ocurrencia = _hora(pedida) if pedida and not por_fecha and e.get("recurrencia") else None
            if ocurrencia is not None and _hora(inicio) is not None:   # un Minka de antes: se corre la hora aquí
                corrida = ocurrencia - _hora(inicio)
                inicio = ocurrencia.isoformat()
                fin = (_hora(fin) + corrida).isoformat() if _hora(fin) is not None else fin
            d.update({"titulo": e["titulo"], "tipo": e["tipo"], "inicio": inicio, "fin": fin, "todo_el_dia": e["todo_el_dia"],
                      "lugar": e["lugar"], "modalidad": e["modalidad"], "enlace": e["enlace"], "descripcion": e["descripcion"],
                      "estado": e["estado"], "participantes": [x for x in participantes if x],
                      "responsable": await _nombre(sesion, e["responsable_id"]), "repeticion": e.get("repeticion") or d.get("repeticion", "")})
            if "temas" in e:   # los temas de la sesión, breves, y la descripción sin ellos (2026-11-11)
                d.update({"temas": list(e["temas"] or []), "notas": e.get("notas") or ""})
        if nombre == "evento.creado" and "confirma" not in d:
            d["confirma"] = await _confirmacion_de_evento(sesion, evid)   # la entidad la concedió a nuestro oficio (2026-12-11)
        if era_solicitud:
            d["tipo_nombre"] = (agenda_v1.tipos() if agenda_v1 is not None else {}).get(_t(d, "tipo"), "")
            d.setdefault("naturaleza", await _naturaleza_de_evento(evid))
            return solicitud_reunion(d, reprogramada=True)
        return agenda(d, ahora, recordatorio=nombre == "evento.recordatorio", reprogramada=nombre == "evento.reprogramado",
                      cambio=cambio)
    if nombre == "agenda.programacion_diaria":
        return programacion(d)
    if nombre in ("tarea.asignada", "tarea.vencida"):
        d["responsable"] = await _nombre(sesion, d.get("responsable_id"))
        return tarea(d, hoy, "vencida" if nombre == "tarea.vencida" else "asignada")
    if nombre == "prensa.pieza_registrada":
        return prensa(d)
    if nombre == "sr.informe_aprobado":
        d["aprobo"] = await _nombre(sesion, d.get("aprobo_id"))
        return representacion(d, nombre)
    if nombre in ("sr.pedido_derivado", "sr.actividad_registrada"):
        # El oficio viaja como «doc:N» (qillqasqa/api/semanas_sr.py): su número vigente, no la referencia (2026-11-09).
        if str(d.get("numero") or "").startswith("doc:"):
            d["numero"] = (await _datos_documento(sesion, _id(str(d["numero"]), "doc"))).get("numero", "")
        return representacion(d, nombre)
    if nombre == "pl.parte_estado":
        return proyecto(d)
    if nombre == "proyecto.estado":
        return proyecto_estado(d)
    # Los temas que no tenían formato (2026-11-09): cada hecho nuevo, su aviso.
    if nombre == "agenda.plazos":
        return plazos(d, hoy)
    if nombre == "evento.solicitado":
        d.setdefault("naturaleza", await _naturaleza_de_evento(_id(entidad, "evento")))
        # Lo vigente (2026-11-24): movida en el calendario o ya decidida, su aviso lo dice sin que salga otro.
        from tiqsi.modulo import opcional

        agenda_v1, evid = opcional("agenda.v1"), _id(entidad, "evento")
        e = await agenda_v1.evento(evid) if agenda_v1 is not None and evid else None
        if e is not None:
            d.update({"titulo": e["titulo"], "inicio": e["inicio"], "lugar": e["lugar"], "todo_el_dia": e["todo_el_dia"], "estado": e["estado"]})
        return solicitud_reunion(d)
    if nombre == "normas.alerta":
        return alerta_normativa(d)
    if nombre == "normas.peruano":
        return norma_del_dia(d)
    if nombre == "normas.congreso":
        return proyecto_congreso(d)
    if nombre == "cuaderno.nota_publicada":
        return cuaderno(d)
    if nombre == "foto.oficial":
        return material(d, "oficial")
    if nombre == "anuncio.publicado":
        return aviso_despacho(d)
    if nombre == "qillqa.novedades":
        return novedades(d)
    if nombre == "aporte.registrado":
        return aporte(d)
    if nombre == "noticia.registrada":
        return noticia(d)
    return ""


async def anuncio(sesion, entidad: str, ahora: datetime | None = None) -> str:
    """Lo que alguien creó desde el chat y deja anunciado (`POST /canales/{id}/anunciar`): la tarea
    («TAREA CREADA») o la actividad (el formato de la agenda), con lo que está en la base."""
    from tiqsi.modulo import opcional

    ahora = (ahora or datetime.now(_zona())).astimezone(_zona())
    tid = _id(entidad, "tarea")
    if tid:
        tareas_v1 = opcional("tareas.v1")   # la tarea, de Tareas y Agenda por su contrato (fase 10.2b)
        t = await tareas_v1.tarea(tid) if tareas_v1 is not None else None
        if t is None:
            return ""
        return tarea({"titulo": t["titulo"], "responsable": await _nombre(sesion, t["responsable_id"]), "vence": t["vence_en"],
                      "con_hora": t["con_hora"], "prioridad": t["prioridad"],
                      "descripcion": t["descripcion"] if t["origen"] not in ("regla", "pegado") else ""}, ahora.date(), "creada")
    if _id(entidad, "evento"):
        return await componer(sesion, "evento.creado", entidad, {}, ahora)
    return ""


def firma_de_entidad(entidad: str) -> str:
    return "Tareas" if entidad.startswith("tarea:") else "Agenda"
