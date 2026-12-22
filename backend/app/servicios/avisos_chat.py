"""backend/app/servicios/avisos_chat.py — LO QUE QILLQA DICE EN EL CHAT (fase 10.2b, Rimay R1, 2026-10-20).

El chat (proyecto Rimay) guarda, difunde y muestra los mensajes; QUÉ dice el sistema cuando pasa algo es de Qillqa,
porque habla de sus documentos, recibidos, proyectos y semanas: la tarjeta de cada evento, el texto «como lo
escribía el equipo» (`redaccion_chat.py`), la recomposición cuando cambia lo vinculado y la reescritura única de los
avisos viejos. Todo llega al chat por su contrato, «conversaciones.v1»:

- una regla `publicar` compone el mensaje en la transacción del evento y lo deja en la bandeja de salida de Qillqa
  (`eventos_bandeja.salida`, «conversaciones.publicar»); tras el commit el repartidor se lo entrega al chat, que lo
  publica en su sesión (a lo sumo ~2 s después; Edison lo aceptó el 2026-10-20);
- lo vinculado cambió: se recomponen sus mensajes y se envían como «conversaciones.actualizar», también tras el
  commit (si quien cambió la entidad deshace, el mensaje no cambia);
- lo que el chat pide para escribir (el anuncio de una tarea o una actividad, la tarjeta de un aviso viejo) Qillqa
  lo ofrece como «redaccion.v1»;
- y por esa misma puerta cada módulo gobierna desde la ficha de su registro lo que ya salió al grupo de Telegram
  (2026-12-07): ver qué copia tiene y en qué tema, quitarla del grupo sin tocar nada en Qillqa y volver a enviar el
  aviso con los datos de hoy, citando el anterior.

Las reglas puras (tarjetas, texto automático, la regla de un mensaje) se prueban en tests/test_chat_avisos.py,
test_chat.py y test_redaccion_chat.py.
"""
from __future__ import annotations

import inspect
import logging
import re
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from tiqsi.modulo import opcional

from app.servicios.contratos_plataforma import Superficie
from app.servicios.eventos_bandeja import salida

log = logging.getLogger("qillqa.chat")

_DIAS = ("lun", "mar", "mié", "jue", "vie", "sáb", "dom")


def cuando_legible(fecha: datetime | None, con_hora: bool = True) -> str:
    """«lun 14/10 10:30» en la hora de la entidad; sin hora, «lun 14/10» (la misma regla que el chat)."""
    if fecha is None:
        return ""
    from zoneinfo import ZoneInfo

    from app.config import config

    local = fecha.astimezone(ZoneInfo(config.zona_horaria or "America/Lima")) if fecha.tzinfo else fecha
    base = f"{_DIAS[local.weekday()]} {local:%d/%m}"
    return f"{base} {local:%H:%M}" if con_hora else base


def texto_automatico(que: str, datos: dict, plantilla: str = "") -> str:
    """El cuerpo de un mensaje que publica una regla: la plantilla rellenada o «qué pasó» con
    los datos más útiles en una línea."""
    from app.servicios.eventos_sistema import plantilla as rellenar

    cuerpo = rellenar(plantilla, datos) if plantilla else ""
    if cuerpo:
        return cuerpo
    partes = [str(datos[k]) for k in ("numero", "asunto", "titulo", "remitente", "estado", "plazo") if datos.get(k)]
    return f"{que}: " + " · ".join(partes) if partes else que


# Tarjeta de un mensaje del sistema (2026-10-13; Edison: «ordenado, fácil de entender; cuando está todo
# junto es abrumador»). Una línea de QUÉ pasó (ícono + «Numerado»), el número o nombre en negrita
# (`titulo`), el asunto (`detalle`, la web lo corta a dos líneas con «ver más») y los datos sueltos
# (`meta`: plazo, lugar, quién). La acción es una sola (la del mensaje). El número va solo en el título:
# ni el texto ni un chip lo repiten.
_ESTADO_TARJETA = {"FIRMADO": ("Firmado", "firmado"), "ENVIADO": ("Enviado", "enviado"), "EN_REVISION": ("En revisión", "revision"),
                   "OBSERVADO": ("Observado", "observado"), "APROBADO": ("Aprobado", "aprobado"), "ARCHIVADO": ("Archivado", "estado")}
_ATENCION = {"responder": "por responder", "conocimiento": "para conocimiento", "agendar": "por agendar"}


def _fecha_legible(valor) -> str:
    """«lun 14/10 10:30» de un ISO (o «lun 14/10» si es solo fecha); lo que no es fecha, tal cual."""
    if not valor:
        return ""
    texto = str(valor)
    try:
        if len(texto) == 10:
            from datetime import date

            d = date.fromisoformat(texto)
            return f"{_DIAS[d.weekday()]} {d:%d/%m}"
        return cuando_legible(datetime.fromisoformat(texto.replace("Z", "+00:00")))
    except ValueError:
        return texto


def tarjeta_de(nombre: str, datos: dict | None, texto: str = "") -> dict:
    """La tarjeta de lo que publica el sistema. Con el evento (`nombre`, `datos`) se arma campo por
    campo; sin evento (un anuncio «Tarea creada: … · vence …») se lee del texto. {} = sin tarjeta
    (se muestra el texto llano)."""
    from app.servicios.redaccion_chat import con_referencia

    d = con_referencia(nombre, datos)   # la fuente de prensa, en APA en `referencia` (2026-11-16)
    t = lambda k: str(d.get(k) or "").strip()  # noqa: E731
    meta = lambda *xs: [x for x in xs if x]  # noqa: E731
    if nombre == "documento.numerado":
        return {"que": "Numerado", "icono": "numerado", "titulo": t("numero"), "detalle": t("asunto"), "meta": []}
    if nombre == "documento.estado":
        que, icono = _ESTADO_TARJETA.get(t("estado").upper(), (f"Pasó a {t('estado').lower().replace('_', ' ')}", "estado"))
        # `estado`: Telegram pone en el de «En revisión» la indicación de aprobar con una reacción (2026-11-12).
        return {"que": que, "icono": icono, "titulo": t("numero"), "detalle": t("asunto"), "meta": [], "estado": t("estado").upper()}
    if nombre == "documento.cargo":   # el «Enviado» otra vez, con el cargo que llegó después (2026-11-10)
        # Una entrega antes de completar el envío (2026-11-12): «Enviado en parte».
        if d.get("parcial"):
            return {"que": "Enviado en parte", "icono": "enviado", "titulo": t("numero"), "detalle": t("asunto"), "meta": ["faltan destinos"]}
        return {"que": "Enviado", "icono": "enviado", "titulo": t("numero"), "detalle": t("asunto"), "meta": ["con cargo de recepción"]}
    if nombre == "documento.actuacion":
        return {"que": "Seguimiento", "icono": "seguimiento", "titulo": t("numero"), "detalle": t("texto"),
                "meta": meta(t("clase").replace("_", " ").capitalize(), _fecha_legible(d.get("fecha")))}
    if nombre == "documento.seguimiento":
        return {"que": "Estado del trámite", "icono": "seguimiento", "titulo": t("numero"), "detalle": t("ubicacion"),
                "meta": meta(t("estado_propuesto").replace("_", " "), t("expediente_entidad"))}
    if nombre == "entrada.proyecto_ley":
        return {"que": "Proyecto de ley recibido", "icono": "proyecto", "titulo": t("titulo"), "detalle": t("resumen"),
                "meta": meta(t("proponente"), f"pide {t('pedido')}" if t("pedido") else "", f"plazo {_fecha_legible(d.get('plazo'))}" if d.get("plazo") else "")}
    if nombre in ("entrada.registrada", "entrada.subsanada", "entrada.respondida", "entrada.asignada", "entrada.vencida",
                  "entrada.por_vencer"):
        que = {"entrada.registrada": "Llegó", "entrada.subsanada": "Subsanación", "entrada.respondida": "Respondido",
               "entrada.asignada": "Asignado", "entrada.vencida": "Venció el plazo", "entrada.por_vencer": "Por vencer"}[nombre]
        titulo = t("remitente") or t("expediente") or t("std_numero")
        return {"que": que, "icono": "vencido" if nombre in ("entrada.vencida", "entrada.por_vencer") else "recibido",
                "titulo": titulo, "detalle": t("asunto"),
                "meta": meta(_ATENCION.get(t("atencion"), t("atencion")), f"plazo {_fecha_legible(d.get('plazo'))}" if d.get("plazo") else "",
                             t("expediente") if titulo != t("expediente") else "", t("documento"))}
    if nombre == "entrada.vencidas":   # el resumen de una pasada (2026-11-23)
        n = int(d.get("n") or len(d.get("recibidos") or []))
        return {"que": "Plazos vencidos", "icono": "vencido", "titulo": f"{n} recibido{'s' if n != 1 else ''} sin respuesta",
                "detalle": "", "meta": meta(_fecha_legible(d.get("fecha")))}
    if nombre in ("evento.creado", "evento.recordatorio"):
        return {"que": "Agendado" if nombre == "evento.creado" else "Se acerca", "icono": "agenda" if nombre == "evento.creado" else "recordatorio",
                "titulo": t("titulo"), "detalle": "", "meta": meta(_fecha_legible(d.get("inicio")), t("lugar"))}
    if nombre == "agenda.programacion_diaria":
        return {"que": "Programación del día", "icono": "programacion", "titulo": _fecha_legible(d.get("fecha")) or t("fecha"),
                "detalle": str(d.get("resumen") or ""), "meta": meta(f"{d.get('n')} actividad(es)" if d.get("n") else "")}
    if nombre == "sr.pedido_derivado":
        return {"que": "Pedido derivado", "icono": "enviado", "titulo": t("codigo"), "detalle": t("pedido"), "meta": meta(t("numero"))}
    if nombre == "sr.informe_aprobado":
        return {"que": "Informe aprobado", "icono": "aprobado", "titulo": " · ".join(x for x in (t("isr"), t("codigo")) if x),
                "detalle": t("tema"), "meta": meta(f"v{t('version')}" if t("version") else "", t("periodo"), "sin PDF" if not t("pdf") else "")}
    if nombre == "sr.actividad_registrada":
        return {"que": "Actividad de la Semana", "icono": "agenda", "titulo": t("titulo"), "detalle": "", "meta": meta(t("distrito"), _fecha_legible(d.get("fecha")))}
    if nombre == "prensa.pieza_registrada":
        return {"que": "Pieza de prensa", "icono": "prensa", "titulo": t("titular"), "detalle": "",
                # La fuente en APA (2026-11-16): `referencia`, que pone `redaccion_chat.con_referencia`.
                "meta": meta(t("clase").replace("_", " ").capitalize(), f"sugerido: {t('accion_sugerida')}" if t("accion_sugerida") else "",
                             f"Fuente: {t('referencia')}" if t("referencia") else "")}
    if nombre == "noticia.registrada":
        # El enlace va al final del aviso y Telegram muestra su vista previa (2026-11-14, prompt 30): la tarjeta la pide.
        return {"que": "Noticia", "icono": "prensa", "titulo": t("titular"), "detalle": "",
                "meta": meta(t("ambito").capitalize(), f"Fuente: {t('referencia')}" if t("referencia") else ""), "vista_previa": bool(t("enlace"))}
    if nombre == "normas.afectada":
        return {"que": "Norma afectada", "icono": "evento", "titulo": t("norma"), "detalle": f"{t('origen')} {t('tipo')}".strip(), "meta": []}
    if nombre == "pl.parte_estado":
        return {"que": "Proyecto de ley", "icono": "proyecto", "titulo": t("proyecto"), "detalle": t("parte"), "meta": meta(t("estado").lower())}
    if nombre == "proyecto.estado":
        return {"que": "Proyecto de ley", "icono": "proyecto", "titulo": t("proyecto"), "detalle": t("titulo"),
                "meta": meta(f"{t('estado_anterior').lower()} → {t('estado').lower()}" if t("estado_anterior") else t("estado").lower(),
                             f"PL N.º {t('numero_oficial')}" if t("numero_oficial") else "")}
    if nombre in ("tarea.asignada", "tarea.vencida"):
        return {"que": "Tarea asignada" if nombre == "tarea.asignada" else "Venció una tarea", "icono": "tarea", "titulo": t("titulo"), "detalle": "",
                "meta": meta(f"vence {_fecha_legible(d.get('vence'))}" if d.get("vence") else "")}
    if nombre in ("tarea.completada", "tarea.reabierta", "tarea.comentada"):   # 2026-11-12
        que, icono = {"tarea.completada": ("Tarea hecha", "aprobado"), "tarea.reabierta": ("Tarea reabierta", "tarea"),
                      "tarea.comentada": ("Avance de una tarea", "seguimiento")}[nombre]
        vence = f"vence {_fecha_legible(d.get('vence'))}" if d.get("vence") and nombre != "tarea.completada" else ""
        return {"que": que, "icono": icono, "titulo": t("titulo"), "detalle": t("texto") if nombre == "tarea.comentada" else "",
                "meta": meta(vence)}
    if nombre in ("evento.reprogramado", "evento.cancelado", "evento.descartado"):   # 2026-11-12
        if nombre == "evento.reprogramado":
            antes = _fecha_legible(d.get("inicio_anterior"))
            return {"que": "Cambió de fecha", "icono": "agenda", "titulo": t("titulo"), "detalle": "",
                    "meta": meta(_fecha_legible(d.get("inicio")), f"antes {antes}" if antes else "", t("lugar"))}
        return {"que": "Cancelado" if nombre == "evento.cancelado" else "Solicitud descartada", "icono": "estado",
                "titulo": t("titulo"), "detalle": "", "meta": meta(_fecha_legible(d.get("inicio")), t("lugar"))}
    if nombre == "evento.estado":   # 2026-11-24
        que = {"confirmado": "Confirmado", "suspendido": "Suspendido", "cancelado": "Cancelado", "realizado": "Realizado",
               "propuesto": "Vuelve a por confirmar"}.get(t("estado"), "Cambió de estado")
        return {"que": que, "icono": "estado", "titulo": t("titulo"), "detalle": "", "meta": meta(_fecha_legible(d.get("inicio")), t("lugar"))}
    if nombre == "prensa.pieza_estado":   # 2026-11-12
        estado = t("estado_texto") or t("estado").replace("_", " ").capitalize()
        return {"que": f"Pieza {estado.lower()}" if estado else "Pieza de prensa", "icono": "prensa", "titulo": t("titular"), "detalle": "",
                "meta": meta(t("clase").replace("_", " ").capitalize())}
    if nombre:
        from app.servicios.eventos_sistema import VOCABULARIO

        que = VOCABULARIO.get(nombre, {}).get("que", "")
        titulo = t("numero") or t("titulo") or t("asunto")
        if que and titulo:
            return {"que": que, "icono": "evento", "titulo": titulo, "detalle": t("asunto") if titulo != t("asunto") else "", "meta": []}
    # Sin evento: los anuncios del chat («Tarea creada: Revisar · vence lun 14/10 · Ana»).
    for prefijo, que, icono in (("Tarea creada: ", "Tarea creada", "tarea"), ("Actividad agendada: ", "Actividad agendada", "agenda")):
        if (texto or "").startswith(prefijo):
            partes = texto[len(prefijo):].split(" · ")
            return {"que": que, "icono": icono, "titulo": partes[0].strip(), "detalle": "", "meta": [x.strip() for x in partes[1:] if x.strip()]}
    return {}


def usa_redaccion(regla) -> bool:
    """¿El mensaje se escribe con el formato del equipo (`redaccion_chat`)? Sí, si la regla no tiene
    texto o conserva el de fábrica; no, si quien administra lo cambió (su plantilla manda)."""
    from app.servicios.eventos_sistema import FABRICA as REGLAS

    texto = (regla.texto or "").strip()
    if not texto:
        return True
    from app.servicios.eventos_sistema import TEXTOS_ANTERIORES

    de_fabrica = next((r for r in REGLAS if r["de_fabrica"] == (regla.de_fabrica or "")), None)
    # El texto de fábrica de antes también cuenta (2026-11-16, la fuente en APA: las reglas sembradas guardan el viejo).
    return bool(de_fabrica and texto in (de_fabrica["texto"].strip(), *TEXTOS_ANTERIORES.get(de_fabrica["de_fabrica"], ())))



# --- la regla «publicar» ---------------------------------------------------------------------------------------


_PUBLICADO = re.compile(r"^(\d+):publicar→canal:(\d+)(?::mensaje:(\d+))?$")


def regla_del_mensaje(acciones: list[str] | None, mensaje_id: int, canal_id: int | None = None) -> int | None:
    """La regla que publicó un mensaje, leída de `eventos_sistema.acciones`. Hasta Rimay R1 la acción decía el
    mensaje («21:publicar→canal:33:mensaje:812»); desde R1 el chat lo escribe después del commit y la acción dice
    solo el canal («21:publicar→canal:33»): entonces se reconoce por el canal del mensaje."""
    for x in acciones or []:
        m = _PUBLICADO.match(str(x))
        if not m:
            continue
        if m.group(3) is not None:
            if int(m.group(3)) == mensaje_id:
                return int(m.group(1))
        elif canal_id is not None and int(m.group(2)) == canal_id:
            return int(m.group(1))
    return None


def _destino(regla, datos: dict | None = None) -> str:
    """El canal de una regla `publicar`: `canal:<id o clave>`, o `canal:{campo}` con el campo del evento (2026-11-09: lo
    recibido va al tema que le da la Mesa de Partes, `tema_chat`; sin él, «recibidos»). Sin datos, una plantilla no
    resuelve: "" (quien la mira sin el evento, la deja)."""
    destino = (regla.destino or "")[6:] if (regla.destino or "").startswith("canal:") else ""
    if "{" not in destino:
        return destino
    if datos is None:
        return ""
    return re.sub(r"\{([a-z_]+)\}", lambda m: str((datos or {}).get(m.group(1)) or "recibidos"), destino)


async def publicar_por_regla(sesion: AsyncSession, regla, evento) -> str:
    """Acción `publicar` de una regla: el canal es `canal:<id>` o `canal:<clave>` (general, recibidos, documentos…).
    El mensaje lleva el texto de la plantilla (o qué pasó y sus datos), la entidad del evento y la acción de abrirla.
    Se compone aquí y sale por la bandeja: el chat lo publica tras el commit."""
    from app.servicios import redaccion_chat
    from app.servicios.eventos_sistema import VOCABULARIO

    conversaciones = opcional("conversaciones.v1")
    if conversaciones is None:
        return "publicar→(sin chat)"
    destino = _destino(regla, evento.datos or {})
    canal = await conversaciones.canal(destino) if destino else None
    if canal is None and destino != _destino(regla, {}):
        canal = await conversaciones.canal("recibidos")   # un tema que aún no existe: al de siempre
    if canal is None or canal["archivado"]:
        return "publicar→(canal no existe)"
    que = VOCABULARIO.get(evento.nombre, {}).get("que", evento.nombre)
    # Escrito como lo escribía el equipo en Telegram (2026-10-18; `redaccion_chat.py`), salvo que quien
    # administra haya cambiado el texto de la regla: entonces manda su plantilla.
    humano = await redaccion_chat.componer(sesion, evento.nombre, evento.entidad, evento.datos) if usa_redaccion(regla) else ""
    cuerpo = humano or texto_automatico(que, redaccion_chat.con_referencia(evento.nombre, evento.datos), regla.texto)
    acciones = [{"texto": "Abrir", "entidad": evento.entidad}] if evento.entidad else []
    if not acciones and (evento.datos or {}).get("ruta"):  # un resumen sin entidad (la programación del día)
        acciones = [{"texto": "Abrir", "ruta": str(evento.datos["ruta"])}]
    tarjeta = tarjeta_de(evento.nombre, evento.datos, cuerpo)
    if humano:
        tarjeta = {**tarjeta, "estilo": "mensaje", "firma": redaccion_chat.firma_de(evento.nombre)}
    await salida(sesion, "conversaciones.publicar", {"canal_id": canal["id"], "texto": cuerpo, "entidad": evento.entidad or "",
                                                     "evento_sistema_id": evento.id, "acciones": acciones, "tarjeta": tarjeta,
                                                     "adjuntos": await adjuntos_de(evento.nombre, evento.entidad or "", evento.datos)})
    return f"publicar→canal:{canal['id']}"


# Qué ARCHIVOS lleva cada aviso en Telegram (2026-11-09, Edison: «los mensajes deberían enviarse junto con sus archivos…
# el aviso de un documento recibido por Mesa de Partes debería incluir los archivos que lo acompañan. En el caso de las
# agendas… la imagen de cada ficha»): lo recibido, con su principal y sus anexos tal como llegaron; lo numerado, firmado
# o enviado, con su PDF (el firmado si ya está); una actividad, con su ficha. Cada módulo lo da por su contrato; si no
# lo ofrece (otra versión, apagado), el aviso sale sin archivos. El informe aprobado de la Semana, con su PDF (2026-11-10).
# Lo ENVIADO lleva además sus adjuntos y sus cargos de recepción (2026-11-10, Edison: «si un documento fue enviado,
# también considerar enviar su cargo y sus adjuntos cuando corresponda»), por `documentos.v1.archivos_del_envio`.
CON_ARCHIVOS_DEL_RECIBIDO = ("entrada.registrada", "entrada.subsanada", "entrada.proyecto_ley", "entrada.vencida",
                             "entrada.por_vencer")
# LOS DOS AVISOS DE PLAZOS no están en esa lista porque no tienen entidad (hablan de varios recibidos, no de uno): sus
# archivos los reúne `_archivos_de_los_plazos` con los `id` que vienen en los datos (2026-12-03, Edison, lo que pide el
# diputado: «esas notificaciones completas y con documentos»). El resumen de los vencidos («entrada.vencidas») iba sin
# ningún archivo desde que salen juntos (2026-11-23), porque el que los llevaba era el aviso de uno por uno
# («entrada.vencida»); el diario («agenda.plazos») nunca llevó ninguno.
# APROBADO (2026-11-23, Edison: en «Por firmar y enviar» el aprobado salía solo con su imagen, «tiene que mandar el pdf
# y la imagen»): quien firma lo recibe para firmarlo.
CON_EL_PDF = {"documento.numerado": None, "documento.estado": ("APROBADO", "FIRMADO", "ENVIADO")}
# La IMAGEN de la primera página (2026-11-12, Edison: «que mande con el imagen del documento… ya el imagen que genera
# Qillqa»): lo que está en revisión, sin número ni firma, solo con su imagen; lo que espera firma (numerado, aprobado,
# firmado), con la imagen sin firmar y su PDF; lo enviado, con la imagen del firmado delante de sus archivos.
# Lo FIRMADO, con la imagen del firmado (2026-11-17, Edison: «cuando el documento se cambia a firmado, el bot envía la
# imagen del documento sin firmar»); si aún no se subió el firmado, `imagen_del_documento` cae en la del generado.
CON_LA_IMAGEN_SIN_FIRMA = ("EN_REVISION", "OBSERVADO", "OBSERVADO_ENVIADO", "APROBADO")
CON_LA_IMAGEN_FIRMADA = ("FIRMADO",)
MAX_ARCHIVOS_DEL_ENVIO = 6   # los que Rimay sube a Telegram (su MAX_ADJUNTOS): el documento y los cargos no se quedan fuera
CON_LA_FICHA = ("evento.creado", "evento.recordatorio", "evento.reprogramado", "evento.estado")
MAX_FICHAS_DEL_DIA = 8   # la programación lleva la ficha de cada actividad, hasta este tope


async def ficha_de(agenda, evento_id: int, ocurrencia=None) -> str | None:
    """La ficha en imagen de la actividad por «agenda.v1».ficha; de una serie, la de su `ocurrencia` (AAAA-MM-DD o el
    inicio ISO de un recordatorio): su día, su hora, su título y su responsable, no los de la primera fecha (2026-11-11).
    Un Minka sin `ocurrencia` en la firma da la de siempre."""
    if agenda is None:
        return None
    if ocurrencia and "ocurrencia" in inspect.signature(agenda.ficha).parameters:
        return await agenda.ficha(int(evento_id), ocurrencia=ocurrencia)
    return await agenda.ficha(int(evento_id))


def _id_de(entidad: str, prefijo: str) -> int | None:
    m = re.match(rf"^{prefijo}:(\d+)$", entidad or "")
    return int(m.group(1)) if m else None


def con_tope_del_envio(archivos: list[dict], tope: int = MAX_ARCHIVOS_DEL_ENVIO) -> list[dict]:
    """[{nombre, ruta}] de lo enviado (`archivos_del_envio`: documento, adjuntos, cargos) sin pasar de `tope` (pura): si
    sobran, se quedan fuera los últimos adjuntos, nunca el documento ni sus cargos; el orden no cambia."""
    caben = max(0, tope - sum(1 for a in archivos if a.get("clase") != "adjunto"))
    elegidos, adjuntos = [], 0
    for a in archivos:
        if a.get("clase") == "adjunto":
            if adjuntos >= caben:
                continue
            adjuntos += 1
        elegidos.append({"nombre": a["nombre"], "ruta": a["ruta"]})
    return elegidos[:tope]


def _es_lo_enviado(nombre: str, datos: dict | None) -> bool:
    return nombre == "documento.cargo" or (nombre == "documento.estado" and str((datos or {}).get("estado") or "") == "ENVIADO")


async def imagen_de(doc_id: int | None, firmado: bool) -> list[dict]:
    """[{nombre, ruta}] con la imagen de la primera página por «documentos.v1».imagen_del_documento, o [] (otra versión
    de Gestión documental, sin PDF, o un fallo al rasterizar: el aviso sale con lo demás)."""
    documentos = opcional("documentos.v1")
    if not doc_id or documentos is None or not hasattr(documentos, "imagen_del_documento"):
        return []
    try:
        img = await documentos.imagen_del_documento(int(doc_id), firmado=firmado)
    except Exception:  # noqa: BLE001
        log.warning("No se pudo sacar la imagen del documento %s.", doc_id, exc_info=True)
        return []
    return [{"nombre": img["nombre"], "ruta": img["ruta"]}] if img and img.get("ruta") else []


async def adjuntos_de(nombre: str, entidad: str, datos: dict | None) -> list[dict]:
    """[{nombre, ruta}] que el aviso de este evento lleva debajo en el grupo de Telegram. Nunca falla."""
    return await _archivos_del_aviso(nombre, entidad, datos)


async def _archivos_del_aviso(nombre: str, entidad: str, datos: dict | None) -> list[dict]:
    doc_id = _id_de(entidad, "doc")
    estado = str((datos or {}).get("estado") or "")
    if doc_id and _es_lo_enviado(nombre, datos):
        imagen = await imagen_de(doc_id, True)
        documentos = opcional("documentos.v1")
        if imagen and documentos is not None and hasattr(documentos, "archivos_del_envio"):
            try:   # la imagen delante; el tope deja fuera los últimos adjuntos, nunca el documento ni sus cargos
                return [*imagen, *con_tope_del_envio(list(await documentos.archivos_del_envio(doc_id)), MAX_ARCHIVOS_DEL_ENVIO - 1)]
            except Exception:  # noqa: BLE001
                log.warning("No se pudieron reunir los archivos del envío de %s.", entidad, exc_info=True)
                return imagen
        return [*imagen, *(await _archivos_previos(nombre, entidad, datos))][:MAX_ARCHIVOS_DEL_ENVIO]
    if doc_id and nombre == "documento.estado" and estado in ("EN_REVISION", "OBSERVADO", "OBSERVADO_ENVIADO"):
        return await imagen_de(doc_id, False)
    if doc_id and nombre == "documento.estado" and estado in CON_LA_IMAGEN_FIRMADA:
        return [*(await imagen_de(doc_id, True)), *(await _archivos_previos(nombre, entidad, datos))]
    if doc_id and (nombre == "documento.numerado" or (nombre == "documento.estado" and estado in CON_LA_IMAGEN_SIN_FIRMA)):
        return [*(await imagen_de(doc_id, False)), *(await _archivos_previos(nombre, entidad, datos))]
    return await _archivos_previos(nombre, entidad, datos)


async def _archivos_de_recibidos(ids: list[int]) -> list[dict]:
    recibidos = opcional("recibidos.v1")
    if recibidos is None:
        return []
    archivos: list[dict] = []
    for i in ids:
        archivos += list(await recibidos.adjuntos(int(i)))
    return archivos[:MAX_ARCHIVOS_DEL_ENVIO]


async def _archivos_de_los_plazos(ids: list[int]) -> list[dict]:
    """[{nombre, ruta}] que lleva debajo un aviso de plazos: si es UNO, sus archivos tal como llegaron (el principal y sus
    anexos, como el aviso de cuando llegó); si son varios, el documento PRINCIPAL de cada uno, en el orden del aviso,
    hasta `MAX_ARCHIVOS_DEL_ENVIO` (los que Rimay sube en un álbum de Telegram). Los que no caben se abren en la Mesa de
    Partes, como ya lo dice el texto del aviso."""
    recibidos = opcional("recibidos.v1")
    if recibidos is None or not ids:
        return []
    if len(ids) == 1:
        return list(await recibidos.adjuntos(int(ids[0])))[:MAX_ARCHIVOS_DEL_ENVIO]
    archivos: list[dict] = []
    for i in ids[:MAX_ARCHIVOS_DEL_ENVIO]:
        if suyos := list(await recibidos.adjuntos(int(i))):
            archivos.append(suyos[0])
    return archivos[:MAX_ARCHIVOS_DEL_ENVIO]


def _ids_de(datos: dict | None) -> list[int]:
    """Los `id` de los recibidos de un aviso de plazos, en su orden (pura)."""
    return [int(r["id"]) for r in (datos or {}).get("recibidos") or [] if str(r.get("id") or "").isdigit()]


# El aviso DIARIO sale cada mañana con lo que vence en los próximos siete días, así que mandar el documento de todos
# subiría los mismos PDF siete mañanas seguidas —justo lo que se quiso evitar el 2026-11-23, cuando los vencidos tapaban
# lo importante—. Van los de lo que vence HOY o MAÑANA: lo que ya toca hacer, y cada documento sube dos veces como mucho.
# Lo demás se abre con el botón «Abrir» que el aviso trae (2026-12-03).
DIAS_CON_DOCUMENTO_EN_LOS_PLAZOS = 1


def _ids_que_vencen_ya(datos: dict | None) -> list[int]:
    """Los `id` del aviso diario cuyo documento va debajo: los que vencen hoy o mañana, por la fecha del aviso (pura)."""
    from datetime import date

    def dia(valor):
        try:
            return date.fromisoformat(str(valor or "")[:10])
        except ValueError:
            return None

    hoy = dia((datos or {}).get("fecha"))
    salida = []
    for r in (datos or {}).get("recibidos") or []:
        plazo = dia(r.get("plazo"))
        if not str(r.get("id") or "").isdigit() or plazo is None:
            continue
        if hoy is None or (plazo - hoy).days <= DIAS_CON_DOCUMENTO_EN_LOS_PLAZOS:
            salida.append(int(r["id"]))
    return salida


async def recibidos_de_la_actividad(agenda, evento_id: int | None) -> list[dict]:
    """[{nombre, ruta}] de los recibidos vinculados a una actividad (su principal y sus anexos), por «agenda.v1».detalle_evento
    y «recibidos.v1».adjuntos; [] sin alguno de los dos o si la actividad no tiene recibidos."""
    if agenda is None or not evento_id or not hasattr(agenda, "detalle_evento"):
        return []
    ficha = await agenda.detalle_evento(int(evento_id))
    ids = [_id_de(str(v.get("id") or ""), "entrada") for v in (ficha or {}).get("vinculos") or []]
    return await _archivos_de_recibidos([i for i in ids if i])


async def hojas_de_la_actividad(entidad: str) -> list[dict]:
    """[{nombre, ruta}] de los PDF de celular de las hojas vinculadas que van con la tarjeta, por «hojas.v1»; [] sin ese
    contrato o si falla: el aviso sale con lo demás."""
    hojas = opcional("hojas.v1")
    if hojas is None:
        return []
    try:
        return list(await hojas.archivos_de(entidad))
    except Exception:  # noqa: BLE001
        log.warning("No se pudieron reunir las hojas de %s.", entidad, exc_info=True)
        return []


async def _archivos_previos(nombre: str, entidad: str, datos: dict | None) -> list[dict]:
    try:
        if nombre == "entrada.respondida" and _id_de(entidad, "entrada"):
            # «Recibidos atendidos» con lo recibido y la respuesta (2026-11-12, Edison: «todos los chats relacionados a
            # documentos deben enviar los documentos»): la imagen y el PDF del documento con que se respondió, y el recibido.
            respuesta = _id_de(str((datos or {}).get("documento") or ""), "doc")
            documentos = opcional("documentos.v1")
            e = await documentos.entregable(respuesta) if respuesta and documentos is not None else None
            propios = [*(await imagen_de(respuesta, True)), *([{"nombre": Path(e["ruta"]).name, "ruta": e["ruta"]}] if e and e.get("ruta") else [])]
            return [*propios, *(await _archivos_de_recibidos([_id_de(entidad, "entrada")]))][:MAX_ARCHIVOS_DEL_ENVIO]
        if nombre == "entrada.vencidas":
            # El resumen de la pasada, con el documento de cada recibido vencido (2026-12-03): sin entidad, por los `id`
            # que Punku manda en `recibidos` (`entradas.resumen_de_vencidas`).
            return await _archivos_de_los_plazos(_ids_de(datos))
        if nombre == "agenda.plazos":
            # El aviso diario, con el documento de lo que vence hoy o mañana (2026-12-03): por los `id` que Minka manda
            # en `recibidos` (`programacion.recibidos_por_vencer`).
            return await _archivos_de_los_plazos(_ids_que_vencen_ya(datos))
        if nombre == "evento.solicitado" and _id_de(entidad, "evento"):
            # La solicitud de reunión con el documento que la pide (2026-11-12): los recibidos vinculados a la actividad.
            return await recibidos_de_la_actividad(opcional("agenda.v1"), _id_de(entidad, "evento"))
        if _es_lo_enviado(nombre, datos) and _id_de(entidad, "doc"):
            documentos = opcional("documentos.v1")
            if documentos is not None and hasattr(documentos, "archivos_del_envio"):
                return con_tope_del_envio(list(await documentos.archivos_del_envio(_id_de(entidad, "doc"))))
            nombre = "documento.estado"   # una Gestión documental sin la función: solo su PDF, como antes
        if nombre == "entrada.por_vencer" and str((datos or {}).get("vence_ya") or "") != "si":
            # El aviso suelto sale cada mañana mientras el recibido siga abierto: su documento, solo cuando ya toca
            # (hoy o mañana; Minka lo marca en `vence_ya`). Los demás días el aviso va con su botón «Abrir» (2026-12-03).
            return []
        if nombre in CON_ARCHIVOS_DEL_RECIBIDO and _id_de(entidad, "entrada"):
            recibidos = opcional("recibidos.v1")
            return list(await recibidos.adjuntos(_id_de(entidad, "entrada"))) if recibidos is not None else []
        if nombre in CON_EL_PDF and _id_de(entidad, "doc"):
            estados = CON_EL_PDF[nombre]
            if estados is not None and str((datos or {}).get("estado") or "") not in estados:
                return []
            documentos = opcional("documentos.v1")
            e = await documentos.entregable(_id_de(entidad, "doc")) if documentos is not None else None
            if e and e.get("ruta"):
                return [{"nombre": Path(e["ruta"]).name, "ruta": e["ruta"]}]
            return []
        if nombre == "sr.informe_aprobado" and (datos or {}).get("pdf") and _id_de(entidad, "sr"):
            # El PDF aprobado de la Semana, por «semanas.v1» (2026-11-10): para revisarlo y corregirlo desde el tema.
            semanas = opcional("semanas.v1")
            ruta = await semanas.informe_pdf(_id_de(entidad, "sr"), str(datos.get("version") or "") or None) if semanas is not None else None
            return [{"nombre": Path(ruta).name, "ruta": ruta}] if ruta else []
        if nombre == "foto.oficial" and (datos or {}).get("archivo"):
            medios = opcional("medios.v2")
            ruta = medios.ruta_original(str(datos["archivo"])) if medios is not None else None
            return [{"nombre": str((datos or {}).get("nombre") or Path(str(ruta)).name), "ruta": str(ruta)}] if ruta else []
        if nombre == "agenda.programacion_diaria":
            # La ficha en imagen de cada actividad del día, como los avisos de la Agenda (2026-11-10, Edison).
            # De una serie, la ficha de HOY (2026-11-11: el 11/11 salió la del 21/10, su primera fecha): la ocurrencia
            # de la actividad o, en una programación de antes, el día de la programación.
            agenda = opcional("agenda.v1")
            dia = (datos or {}).get("fecha")
            # UNA sola imagen con toda la programación (2026-11-14, Edison: «en vez de mandar varias imágenes, solo una con
            # toda la programación del día»), si Minka ya la dibuja; si no, la ficha de cada actividad, como antes.
            if agenda is not None and hasattr(agenda, "ficha_programacion") and (datos or {}).get("actividades"):
                ruta = await agenda.ficha_programacion(dict(datos or {}))
                return [{"nombre": f"Programacion-{dia or 'del-dia'}.png", "ruta": ruta}] if ruta else []
            pedidas = {a["evento_id"]: a.get("ocurrencia") or dia for a in (datos or {}).get("actividades") or [] if a.get("evento_id")}
            fichas = []
            for i, ocurrencia in pedidas.items():
                if ruta := await ficha_de(agenda, int(i), ocurrencia):
                    fichas.append({"nombre": f"Ficha-{i}.png", "ruta": ruta})
            return fichas[:MAX_FICHAS_DEL_DIA]
        if nombre == "evento.reprogramado" and str((datos or {}).get("estado") or "") == "propuesto":
            # La solicitud que cambió de fecha, con el documento que la pide, como al llegar (2026-11-24).
            return await recibidos_de_la_actividad(opcional("agenda.v1"), _id_de(entidad, "evento"))
        if nombre in CON_LA_FICHA and _id_de(entidad, "evento"):
            # El recordatorio es de una ocurrencia: su ficha, con su fecha (2026-11-11).
            ocurrencia = (datos or {}).get("inicio") if nombre == "evento.recordatorio" else (datos or {}).get("ocurrencia")
            agenda = opcional("agenda.v1")
            ruta = await ficha_de(agenda, _id_de(entidad, "evento"), ocurrencia)
            # Y debajo, el documento recibido que la originó (2026-11-23, el diputado: «y compartir el doc recibido por aquí
            # también»): los recibidos vinculados a la actividad, como en la solicitud de reunión.
            # Entre los dos, las hojas que su dueño pidió enviar con la tarjeta (2026-12-22, Edison: «mandar esas ayudas
            # memoria para celular junto con la tarjeta de agenda»): van antes, porque alguien las eligió una por una.
            return [*([{"nombre": "Ficha.png", "ruta": ruta}] if ruta else []), *(await hojas_de_la_actividad(entidad)),
                    *(await recibidos_de_la_actividad(agenda, _id_de(entidad, "evento")))][:MAX_ARCHIVOS_DEL_ENVIO]
    except Exception:  # noqa: BLE001 — sin archivos, el aviso sale igual
        log.warning("No se pudieron reunir los archivos del aviso de %s (%s).", entidad, nombre, exc_info=True)
    return []


async def republicar_con_el_cargo(sesion: AsyncSession, ev) -> list[str]:
    """«documento.cargo» (2026-11-10): llegó el cargo de un documento que ya estaba ENVIADO. Las reglas `publicar` que
    publican su «Enviado» (las de `documento.estado` que se cumplen con ENVIADO, encendidas, con su texto) lo publican
    otra vez con este evento, ahora con el documento, sus adjuntos y sus cargos; el chat retira el aviso anterior del
    mismo documento en su flujo, aquí y en Telegram («un aviso vivo por cosa»). Editarlo no basta: en Telegram un aviso
    que es la leyenda de su PDF no gana archivos al editarse. En la transacción del evento; anota lo hecho en sus
    acciones (así se reconoce la regla del mensaje al recomponerlo). → lo hecho."""
    from app.modelos import ReglaEvento
    from app.servicios.eventos_sistema import cumple

    datos = dict(ev.datos or {})
    # Una entrega antes de completar el envío (2026-11-12, `parcial`) publica también el aviso de Enviados («enviado a
    # 1 de 2»): las reglas son las mismas que publican el ENVIADO.
    if datos.get("parcial"):
        datos["estado"] = "ENVIADO"
    if str(datos.get("estado") or "") != "ENVIADO" or not _id_de(ev.entidad or "", "doc"):
        return []
    reglas = (await sesion.execute(select(ReglaEvento).where(
        ReglaEvento.evento == "documento.estado", ReglaEvento.accion == "publicar", ReglaEvento.activa.is_(True))
        .order_by(ReglaEvento.id))).scalars().all()
    hechas: list[str] = []
    for r in reglas:
        if not cumple(r.condicion, datos):
            continue
        try:
            hechas.append(f"{r.id}:{await publicar_por_regla(sesion, r, ev)}")
        except Exception as e:  # noqa: BLE001  una regla rota no deja sin aviso a las demás
            log.exception("No se pudo publicar otra vez el envío de %s con la regla %s", ev.entidad, r.id)
            hechas.append(f"{r.id}:error:{type(e).__name__}")
    ev.acciones = [*(ev.acciones or []), *hechas]
    return hechas


async def retirar_del_tablero(sesion: AsyncSession, entidad: str, flujo: str) -> str:
    """La cosa salió del tablero (un documento que vuelve a borrador o se archiva, 2026-11-09): sus avisos dejan de verse
    en los temas del flujo, aquí y en Telegram. Sale por la bandeja: el chat lo aplica tras el commit."""
    if opcional("conversaciones.v1") is None:
        return "retirar→(sin chat)"
    await salida(sesion, "conversaciones.retirar", {"entidad": entidad, "flujo": flujo})
    return f"retirar→{flujo}"


# --- lo vinculado cambió: sus mensajes, al día -----------------------------------------------------------------


async def _recomponer(sesion: AsyncSession, filas: list[dict], arranque: bool = False) -> list[dict]:
    """Los cambios {id, texto, tarjeta} de los mensajes del sistema `filas` (fichas de «conversaciones.v1»), escritos
    otra vez con lo vigente: desde su evento (`redaccion_chat.componer`, con la fecha de entonces) o desde su anuncio
    (`redaccion_chat.anuncio`). Se respeta la regla con texto propio. `arranque`: la reescritura única de los avisos
    de antes del 2026-10-18 (sin `actualizado_en` y poniendo al día también el ícono de lo ya escrito así)."""
    from app.modelos import EventoSistema, ReglaEvento
    from app.servicios import redaccion_chat

    ids = {m["evento_sistema_id"] for m in filas if m["evento_sistema_id"]}
    eventos = {e.id: e for e in (await sesion.execute(select(EventoSistema).where(EventoSistema.id.in_(ids)))).scalars()} if ids else {}
    reglas: dict[int, ReglaEvento] | None = None
    cambios: list[dict] = []
    for m in filas:
        e = eventos.get(m["evento_sistema_id"] or 0)
        anterior = dict(m["tarjeta"] or {})
        creado = datetime.fromisoformat(m["creado_en"]) if m.get("creado_en") else None
        if arranque and anterior.get("estilo") == "mensaje":
            if e is not None:  # ya escrito así: solo se pone al día su ícono (el del seguimiento nació sin el suyo)
                cambios.append({"id": m["id"], "texto": m["texto"], "tarjeta": {
                    **tarjeta_de(e.nombre, e.datos, m["texto"]), "estilo": "mensaje",
                    "firma": anterior.get("firma") or redaccion_chat.firma_de(e.nombre)}})
            continue
        texto, firma, tarjeta = "", "", {}
        if e is not None:
            if reglas is None:
                reglas = {r.id: r for r in (await sesion.execute(select(ReglaEvento))).scalars()}
            regla = reglas.get(regla_del_mensaje(e.acciones, m["id"], m["canal_id"]) or 0)
            if regla is not None and not usa_redaccion(regla):
                continue
            texto = await redaccion_chat.componer(sesion, e.nombre, e.entidad, e.datos, creado)
            firma = redaccion_chat.firma_de(e.nombre)
            tarjeta = tarjeta_de(e.nombre, e.datos, (m["texto"] if arranque else texto or m["texto"]))
        elif re.match(r"^(tarea|evento):\d+$", m["entidad"] or "") and (
                not arranque or (m["texto"] or "").startswith(("Tarea creada: ", "Actividad agendada: "))):
            texto = await redaccion_chat.anuncio(sesion, m["entidad"], creado)
            firma = redaccion_chat.firma_de_entidad(m["entidad"])
            tarjeta = tarjeta_de("", {}, m["texto"] if arranque else texto or m["texto"])
        else:
            continue
        if arranque:
            if texto:
                cambios.append({"id": m["id"], "texto": texto, "tarjeta": {**(anterior or tarjeta), "estilo": "mensaje", "firma": firma},
                                "reescrito": True})
            continue
        if not texto or texto == m["texto"]:
            continue
        cambios.append({"id": m["id"], "texto": texto, "tarjeta": {
            **anterior, **{k: v for k, v in tarjeta.items() if k in ("que", "icono", "titulo", "detalle", "meta")},
            "estilo": "mensaje", "actualizado_en": datetime.now(timezone.utc).isoformat()}})
    return cambios


async def refrescar_mensajes_de(sesion: AsyncSession, entidad: str) -> int:
    """La entidad cambió (otra hora, otro nombre, otro asunto, otro responsable): los mensajes que el sistema
    escribió sobre ella se RECOMPONEN con lo vigente (2026-10-18, Edison: «los mensajes automáticos se actualizan
    cuando cambia el registro vinculado, sin duplicar mensajes»). Un mensaje por hecho, siempre el mismo;
    `tarjeta.actualizado_en` dice que el sistema lo puso al día (no es «editado»). Se compone en la transacción de
    quien cambió la entidad y sale por la bandeja: el chat lo aplica tras el commit y lo difunde en vivo. Nunca hace
    fallar a quien llama. → cuántos mensajes cambiarán."""
    if not re.match(r"^[a-z]+:\d+$", entidad or ""):
        return 0
    conversaciones = opcional("conversaciones.v1")
    if conversaciones is None:
        return 0
    try:
        filas = [m for m in await conversaciones.del_sistema(entidad) if (m["tarjeta"] or {}).get("estilo") == "mensaje"]
        if not filas:
            return 0
        cambios = await _recomponer(sesion, filas)
        movidos = await _mover_si_cambio_de_tema(sesion, entidad, filas)
        if entidad.startswith("evento:") and cambios:
            # La ficha cambió con la actividad (otra hora, otro lugar): la imagen de debajo, también. La de cada mensaje:
            # el recordatorio de una serie lleva la de su fecha, no la de la primera (2026-11-11).
            from app.modelos import EventoSistema

            ids = {m["id"]: m["evento_sistema_id"] for m in filas if m.get("evento_sistema_id")}
            hechos = {e.id: e for e in (await sesion.execute(select(EventoSistema).where(
                EventoSistema.id.in_(set(ids.values()))))).scalars()} if ids else {}
            fichas: dict = {}
            for c in cambios:
                hecho = hechos.get(ids.get(c["id"]) or 0)
                # La solicitud conserva el documento que la pide, no gana la ficha (2026-11-24: su aviso también se pone al día).
                que = hecho.nombre if hecho is not None and hecho.nombre in (*CON_LA_FICHA, "evento.solicitado") else "evento.creado"
                datos = dict(hecho.datos or {}) if hecho is not None and que not in ("evento.creado", "evento.solicitado") else {}
                clave = (que, str(datos.get("inicio") or ""))
                if clave not in fichas:
                    fichas[clave] = await adjuntos_de(que, entidad, datos)
                c["adjuntos"] = fichas[clave]
        if entidad.startswith("evento:") and movidos:
            # Lo que se mueve de tema sale con la ficha VIGENTE (2026-12-16): sin `adjuntos`, Rimay reenvía el archivo que
            # ya tenía la copia, y la visita del OF-0272 llegó al tema de la Semana con su título y su tipo viejos en la
            # imagen aunque la leyenda era la nueva.
            vigentes = {c["id"]: c["adjuntos"] for c in cambios if "adjuntos" in c}
            for x in movidos:
                x["adjuntos"] = vigentes.get(x["id"]) or await adjuntos_de("evento.creado", entidad, {})
        if cambios or movidos:
            async with sesion.begin_nested():
                if cambios:
                    await salida(sesion, "conversaciones.actualizar", {"cambios": cambios})
                if movidos:
                    await salida(sesion, "conversaciones.mover", {"cambios": movidos})
        return len(cambios) + len(movidos)
    except Exception:  # noqa: BLE001 — un aviso desactualizado no puede tumbar el cambio de la entidad
        log.exception("No se pudieron refrescar los mensajes de %s", entidad)
        return 0


# --- la programación del día, al día con la Agenda (2026-12-16) ----------------------------------------------------
# Edison, con la de la mañana ya en el grupo: «la programación del día se actualiza cuando agrego más agenda durante el
# día? sería bueno que se actualice; por ejemplo, tenemos reunión a las 4 pm en el INIA». Sale una vez, cada mañana
# (`minka/programacion.py`); desde hoy, si una actividad nace, cambia o se cancela después, ESE mismo aviso se rehace
# (texto e imagen), aquí y en Telegram: un aviso vivo por día, como lo demás del chat. La actividad nueva ya tiene su
# propio aviso en su tema, que es el que suena; la programación solo queda fiel a la Agenda.

_VISTA_PROGRAMACION = ("hora", "titulo", "lugar", "tipo", "temas")


def programacion_cambio(antes: dict, ahora: dict) -> bool:
    """¿La programación de hoy ya no dice lo que se publicó? Compara lo que se ve: cuántas y, de cada actividad, la hora,
    el título, el lugar, el tipo y los temas. Pura."""
    def vista(d: dict) -> tuple:
        return (int(d.get("n") or 0), [{k: a.get(k) for k in _VISTA_PROGRAMACION} for a in d.get("actividades") or []])

    return vista(dict(antes or {})) != vista(dict(ahora or {}))


async def refrescar_programacion(sesion: AsyncSession) -> int:
    """Si la programación de HOY ya se publicó y la Agenda dice otra cosa, su aviso se recompone con lo vigente: el texto
    y la imagen de la programación (Telegram cambia la foto y su leyenda). Lo llama todo cambio de una actividad
    (`etiquetas.propagar`) y toda actividad nueva (`eventos_sistema.desde_bus`). Antes de publicarse no hace nada: la de
    la mañana ya saldrá completa. Un día que se queda sin actividades no se toca (el aviso de la cancelación ya lo dice).
    En la transacción de quien llama, por la bandeja; nunca lo hace fallar. → cuántos mensajes cambiarán."""
    from app.modelos import EventoSistema

    agenda, conversaciones = opcional("agenda.v1"), opcional("conversaciones.v1")
    if agenda is None or conversaciones is None or not hasattr(agenda, "programacion_del_dia"):
        return 0
    try:
        ahora = dict(await agenda.programacion_del_dia())
        ev = (await sesion.execute(select(EventoSistema).where(
            EventoSistema.nombre == "agenda.programacion_diaria",
            EventoSistema.clave == f"agenda:{ahora.get('fecha')}:programacion_diaria"))).scalar_one_or_none()
        if ev is None or not ahora.get("n") or not programacion_cambio(ev.datos or {}, ahora):
            return 0
        ev.datos = {**dict(ev.datos or {}), **ahora}
        filas = [m for m in await conversaciones.del_sistema("")
                 if m["evento_sistema_id"] == ev.id and (m["tarjeta"] or {}).get("estilo") == "mensaje"]
        cambios = await _recomponer(sesion, filas) if filas else []
        if not cambios:
            return 0
        archivos = await adjuntos_de("agenda.programacion_diaria", "", ev.datos)
        for c in cambios:
            c["adjuntos"] = archivos
        async with sesion.begin_nested():
            await salida(sesion, "conversaciones.actualizar", {"cambios": cambios})
        return len(cambios)
    except Exception:  # noqa: BLE001 — una programación desactualizada no puede tumbar el cambio de la actividad
        log.exception("No se pudo poner al día la programación del día")
        return 0


async def reenviar_programacion(sesion: AsyncSession) -> dict:
    """«Volver a enviar la de hoy» (2026-12-16, Edison: «mandar la programación del día», cuando la de la mañana ya no
    estaba en el grupo). Pone al día el aviso de hoy con la Agenda vigente y vuelve a poner su copia en el grupo de
    Telegram con la imagen nueva (la anterior se quita si aún está). Si hoy aún no salió, la publica ahora, como en la
    ventana de la mañana (misma clave: la de la mañana ya no saldrá otra vez). → {enviado, motivo}. Commit de quien llama."""
    from app.modelos import EventoSistema, ReglaEvento
    from app.servicios import eventos_sistema

    agenda, conversaciones = opcional("agenda.v1"), opcional("conversaciones.v1")
    if agenda is None or conversaciones is None or not hasattr(agenda, "programacion_del_dia"):
        return {"enviado": False, "motivo": "La Agenda o el chat no están en este Qillqa."}
    ahora = dict(await agenda.programacion_del_dia())
    if not ahora.get("n"):
        return {"enviado": False, "motivo": "Hoy no hay actividades confirmadas y publicadas en la Agenda."}
    clave = f"agenda:{ahora.get('fecha')}:programacion_diaria"
    ev = (await sesion.execute(select(EventoSistema).where(
        EventoSistema.nombre == "agenda.programacion_diaria", EventoSistema.clave == clave))).scalar_one_or_none()
    if ev is None:
        await eventos_sistema.emitir(sesion, "agenda.programacion_diaria", "", ahora, clave=clave)
        return {"enviado": True, "motivo": f"Publicada la de hoy ({ahora['n']} actividades)."}
    ev.datos = {**dict(ev.datos or {}), **ahora}
    filas = [m for m in await conversaciones.del_sistema("")
             if m["evento_sistema_id"] == ev.id and (m["tarjeta"] or {}).get("estilo") == "mensaje"]
    if not filas:   # el aviso de la mañana se retiró también en Qillqa: sale otra vez por sus reglas
        reglas = (await sesion.execute(select(ReglaEvento).where(
            ReglaEvento.evento == "agenda.programacion_diaria", ReglaEvento.accion == "publicar",
            ReglaEvento.activa.is_(True)))).scalars().all()
        ev.acciones = [*(ev.acciones or []), *[f"{r.id}:{await publicar_por_regla(sesion, r, ev)}" for r in reglas]]
        return {"enviado": bool(reglas), "motivo": "Publicada otra vez." if reglas else "No hay una regla encendida que la publique."}
    cambios = await _recomponer(sesion, filas)
    if cambios:   # el texto de Qillqa, al día ANTES de copiarlo al grupo (sin pasar por la bandeja, que llega después)
        await conversaciones.actualizar(cambios)
    archivos = await adjuntos_de("agenda.programacion_diaria", "", ev.datos)
    enviados = sum([bool(await conversaciones.reenviar_copia(m["id"], archivos)) for m in filas])
    return {"enviado": bool(enviados), "motivo": f"Enviada otra vez al grupo con {ahora['n']} actividades." if enviados else
            "El tema de la programación no sale a Telegram (o el puente está apagado)."}


async def _mover_si_cambio_de_tema(sesion: AsyncSession, entidad: str, filas: list[dict]) -> list[dict]:
    """Una actividad que cambió de tipo (de reunión a Pleno, de Pleno a comisión) lleva su aviso y sus recordatorios al
    tema que hoy le toca (2026-11-09, Edison: «si edito una agenda que ya se envió a sus topics, el mensaje anterior debería
    retirarse y reemplazarse por la versión vigente»). Se mueve lo que publicó una regla que ya no se cumple, al tema de
    la ÚNICA regla del mismo evento que sí se cumple; si ninguna o varias, se deja. → [{id, canal_id}]."""
    from app.modelos import EventoSistema, ReglaEvento
    from app.servicios.eventos_sistema import cumple

    if _id_de(entidad, "entrada"):
        return await _mover_recibido(sesion, entidad, filas)
    evid = _id_de(entidad, "evento")
    agenda = opcional("agenda.v1")
    conversaciones = opcional("conversaciones.v1")
    if not evid or agenda is None or conversaciones is None:
        return []
    actual = await agenda.evento(evid)
    if actual is None:
        return []
    ids = {m["evento_sistema_id"] for m in filas if m["evento_sistema_id"]}
    eventos = {e.id: e for e in (await sesion.execute(select(EventoSistema).where(EventoSistema.id.in_(ids)))).scalars()} if ids else {}
    reglas = [r for r in (await sesion.execute(select(ReglaEvento).where(ReglaEvento.activa.is_(True),
                                                                          ReglaEvento.accion == "publicar"))).scalars()]
    movidos: list[dict] = []
    for m in filas:
        e = eventos.get(m["evento_sistema_id"] or 0)
        if e is None or e.nombre not in CON_LA_FICHA:
            continue
        datos = {**(e.datos or {}), "tipo": actual["tipo"]}
        suya = next((r for r in reglas if r.id == regla_del_mensaje(e.acciones, m["id"], m["canal_id"])), None)
        if suya is not None and cumple(suya.condicion, datos):
            continue   # la regla que lo publicó aún vale: está donde debe
        destinos = set()
        for r in reglas:
            if r.evento == e.nombre and cumple(r.condicion, datos) and _destino(r):
                c = await conversaciones.canal(_destino(r))
                if c and not c["archivado"]:
                    destinos.add(c["id"])
        # (Un aviso ya movido no tiene su regla en las acciones del evento: se mira solo si su tema es uno de los vigentes.)
        if len(destinos) == 1 and m["canal_id"] not in destinos:
            movido = {"id": m["id"], "canal_id": destinos.pop()}
            if not publicar_al_mover(actual.get("inicio"), datetime.now(timezone.utc)):
                movido["publicar"] = False
            movidos.append(movido)
    return movidos


def publicar_al_mover(inicio, ahora: datetime) -> bool:
    """¿El aviso de una actividad que cambió de tema sale HOY en el grupo, en su tema nuevo? Solo si la actividad es de hoy
    (2026-12-16, Edison, por la reunión del jueves que llegó el miércoles al tema de la Semana: «es algo confuso, se pierden
    las agendas del día… que llegue en su día correspondiente; las nuevas actividades, y solo las confirmadas, llegar a
    cualquier día»). La de otro día deja el tema equivocado sin hacer ruido y llega en su día, en la Programación del día
    y en su recordatorio. Sin fecha (otra versión del contrato), como antes: sale. Pura."""
    from zoneinfo import ZoneInfo

    from app.config import config

    if not inicio:
        return True
    try:
        cuando = inicio if isinstance(inicio, datetime) else datetime.fromisoformat(str(inicio))
    except ValueError:
        return True
    zona = ZoneInfo(config.zona_horaria or "America/Lima")
    if cuando.tzinfo is None:
        cuando = cuando.replace(tzinfo=zona)
    return cuando.astimezone(zona).date() == ahora.astimezone(zona).date()


async def _mover_recibido(sesion: AsyncSession, entidad: str, filas: list[dict]) -> list[dict]:
    """Un recibido que cambió de tema (reclasificado, o corregido su remitente; 2026-11-12) lleva su aviso de llegada al
    tema que hoy le toca, el de `tema_chat` de su ficha en «recibidos.v1». Solo los avisos de llegada (los que se
    publican en «canal:{tema_chat}»), nunca los de atendido o archivado, que tienen su propio tema. → [{id, canal_id}]."""
    from app.modelos import EventoSistema

    recibidos, conversaciones = opcional("recibidos.v1"), opcional("conversaciones.v1")
    if recibidos is None or conversaciones is None:
        return []
    ficha = await recibidos.ficha(_id_de(entidad, "entrada"))
    tema = str((ficha or {}).get("tema_chat") or "")
    canal = await conversaciones.canal(tema) if tema else None
    if not canal or canal["archivado"]:
        return []
    ids = {m["evento_sistema_id"] for m in filas if m["evento_sistema_id"]}
    eventos = {e.id: e.nombre for e in (await sesion.execute(select(EventoSistema).where(EventoSistema.id.in_(ids)))).scalars()} if ids else {}
    movidos = [{"id": m["id"], "canal_id": canal["id"]} for m in filas
               if eventos.get(m["evento_sistema_id"] or 0) in ("entrada.registrada", "entrada.subsanada") and m["canal_id"] != canal["id"]]
    if movidos:   # con sus documentos de hoy: un aviso viejo no guardaba los suyos (2026-11-12)
        archivos = await adjuntos_de("entrada.registrada", entidad, {})
        movidos = [{**x, "adjuntos": archivos} for x in movidos]
    return movidos


async def redactar_avisos_viejos(sesion: AsyncSession) -> int:
    """UNA VEZ (2026-10-18; ajuste `chat_avisos_redactados`): lo que el sistema publicó antes con la tarjeta corta
    pasa al formato del equipo (`redaccion_chat`), con la entidad de hoy y la fecha de entonces (los «8 días» del
    plazo se cuentan desde el día del aviso). Se respeta la regla con texto propio y lo que no tiene evento ni es un
    anuncio de tarea o actividad. Lo aplica el chat en el acto, sin difundir (es al arrancar). Commit propio.
    → cuántos mensajes cambió."""
    from app.modelos import Ajuste

    if await sesion.get(Ajuste, {"despacho_id": 1, "clave": "chat_avisos_redactados"}):
        return 0
    conversaciones = opcional("conversaciones.v1")
    if conversaciones is None:
        return 0
    cambios = await _recomponer(sesion, await conversaciones.del_sistema(None), arranque=True)
    reescritos = sum(1 for c in cambios if c.pop("reescrito", False))
    if cambios:
        await conversaciones.actualizar(cambios, difundir=False)
    sesion.add(Ajuste(despacho_id=1, clave="chat_avisos_redactados", valor={"mensajes": reescritos, "fecha": datetime.now(timezone.utc).isoformat()}))
    await sesion.commit()
    log.info("Avisos del chat reescritos con el formato del equipo: %s", reescritos)
    return reescritos


# --- el chat sembró temas nuevos: las reglas de fábrica que se ordenan ------------------------------------------


async def al_sembrar_temas(evento) -> None:
    """Una sola vez, cuando el chat siembra sus temas nuevos («conversaciones.temas_nuevos», 2026-10-13): lo que ahora
    tiene su propio tema deja de repetirse en el general. Solo si la regla sigue como vino de fábrica (si alguien la
    cambió, se respeta). Lo firmado y enviado → «Documentos listos» y «Documentos enviados» (Documentos queda con lo
    numerado); las noticias → «Noticias» (Prensa queda con lo propio)."""
    from app.db import SesionAsincrona
    from app.modelos import ReglaEvento

    recien = set((evento.datos or {}).get("claves") or [])
    async with SesionAsincrona() as sesion:
        if "documentos-listos" in recien or "documentos-enviados" in recien:
            r = (await sesion.execute(select(ReglaEvento).where(ReglaEvento.de_fabrica == "canal-documentos-estado"))).scalar_one_or_none()
            if r and r.activa and r.destino == "canal:documentos" and sorted((r.condicion or {}).get("estado") or []) == ["ENVIADO", "FIRMADO"]:
                r.activa = False
                log.info("Regla «%s» apagada: lo firmado y enviado va a sus temas propios.", r.nombre)
        if (evento.datos or {}).get("tablero"):
            await _reglas_al_tablero(sesion)
        if "recibidos-congreso" in recien:
            await _reglas_a_la_estructura(sesion)
        if "noticias" in recien:
            r = (await sesion.execute(select(ReglaEvento).where(ReglaEvento.de_fabrica == "canal-prensa"))).scalar_one_or_none()
            if r and r.activa and not (r.condicion or {}):
                r.condicion = {"clase": ["nota_de_prensa", "comunicado", "entrevista", "agenda_de_medios"]}
                log.info("Regla «%s»: las noticias van al tema Noticias.", r.nombre)
        await sesion.commit()


# Lo que el tablero (2026-11-09) cambia en las reglas de fábrica ya sembradas, si siguen como vinieron:
# {de_fabrica: ({campo: valor de antes}, {campo: valor nuevo})}.
_TABLERO_REGLAS = {
    "canal-recibidos-respondido": ({"destino": "canal:recibidos"}, {"destino": "canal:recibidos-atendidos",
                                                                    "nombre": "Pasar a «Recibidos atendidos» lo respondido"}),
    "canal-documentos": ({"destino": "canal:documentos"}, {"destino": "canal:documentos-listos",
                                                           "nombre": "Pasar a «Por firmar y enviar» cada documento numerado"}),
    "canal-documentos-listos": ({"condicion": {"estado": "FIRMADO"}}, {"condicion": {"estado": ["FIRMADO", "APROBADO"]},
                                                                       "nombre": "Contar en «Por firmar y enviar» lo firmado (o vuelto a aprobado)"}),
    "canal-documentos-enviados": ({"destino": "canal:documentos-enviados"}, {"nombre": "Contar en «Enviados» cada documento enviado"}),
    "canal-borradores": ({"condicion": {"estado": ["EN_REVISION", "OBSERVADO"]}}, {
        "condicion": {"estado": ["EN_REVISION", "OBSERVADO", "OBSERVADO_ENVIADO"]},
        "nombre": "Contar en «En revisión» lo que pasa a revisión u observado"}),
    "canal-seguimiento": ({"destino": "canal:seguimiento"}, {"nombre": "Pasar a «En seguimiento» cada actuación anotada"}),
    "canal-seguimiento-estado": ({"destino": "canal:seguimiento"}, {"nombre": "Contar en «En seguimiento» el estado del trámite al pegar el seguimiento"}),
    "canal-agenda": ({"condicion": {}}, {"nombre": "Contar en el canal Agenda cada evento agendado (salvo Pleno y comisiones)"}),
    "canal-agenda-recordatorio": ({"condicion": {}}, {"nombre": "Recordar en el canal Agenda lo que se acerca (salvo Pleno y comisiones)"}),
    "telegram-proyectos-recibidos": ({"activa": True, "accion": "telegram"}, {"activa": False}),
}


async def _reglas_al_tablero(sesion: AsyncSession) -> int:
    """Una vez, con los temas del tablero (2026-11-09): cada regla de fábrica que nadie cambió toma su tema nuevo (lo
    respondido, a «Recibidos atendidos»; lo numerado, a «Por firmar y enviar»; Pleno y comisiones, fuera de «Agenda»;
    el envío directo de proyectos de ley a Telegram se apaga porque su tema ya sale allá). Sin commit. → cuántas."""
    from app.modelos import ReglaEvento
    from app.servicios.eventos_sistema import TIPOS_DE_AGENDA

    cambiadas = 0
    for r in (await sesion.execute(select(ReglaEvento).where(ReglaEvento.de_fabrica.in_(list(_TABLERO_REGLAS))))).scalars():
        antes, despues = _TABLERO_REGLAS[r.de_fabrica]
        if any((getattr(r, k) or ({} if k == "condicion" else None)) != v for k, v in antes.items()):
            continue   # alguien la cambió: se respeta
        despues = dict(despues)
        if r.de_fabrica in ("canal-agenda", "canal-agenda-recordatorio"):
            despues["condicion"] = {"tipo": list(TIPOS_DE_AGENDA)}
        for k, v in despues.items():
            setattr(r, k, v)
        cambiadas += 1
    if cambiadas:
        log.info("Tablero del chat: %s reglas de fábrica llevadas a sus temas nuevos.", cambiadas)
    return cambiadas


# La estructura completa (2026-11-09): lo que cambia en las reglas ya sembradas, si siguen como vinieron.
_ESTRUCTURA_REGLAS = {
    "canal-recibidos": ({"destino": "canal:recibidos"}, {"destino": "canal:{tema_chat}"}),
    "canal-recibidos-subsanado": ({"destino": "canal:recibidos"}, {"destino": "canal:{tema_chat}"}),
    "canal-recibidos-vencido": ({"destino": "canal:recibidos"}, {"destino": "canal:{tema_chat}"}),
    "canal-noticias": ({"destino": "canal:noticias"}, {"condicion": {"clase": "noticia_local"},
                                                      "nombre": "Contar en «Noticias · Locales y regionales» cada noticia local"}),
    "canal-prensa": ({"destino": "canal:prensa"}, {"condicion": {"clase": ["nota_de_prensa", "comunicado"]},
                                                  "nombre": "Contar en «Prensa · Notas y comunicados» cada nota y comunicado"}),
    "canal-proyectos-recibidos": ({"destino": "canal:proyectos"}, {"destino": "canal:analisis-pl",
                                                                  "nombre": "Contar en «Análisis de proposiciones legislativas» cada proyecto recibido"}),
}


async def _reglas_a_la_estructura(sesion: AsyncSession) -> int:
    """Una vez, cuando el chat siembra la estructura completa: cada regla de fábrica que nadie cambió toma su tema nuevo.
    Sin commit. → cuántas."""
    from app.modelos import ReglaEvento

    cambiadas = 0
    for r in (await sesion.execute(select(ReglaEvento).where(ReglaEvento.de_fabrica.in_(list(_ESTRUCTURA_REGLAS))))).scalars():
        antes, despues = _ESTRUCTURA_REGLAS[r.de_fabrica]
        if any(getattr(r, k) != v for k, v in antes.items()):
            continue   # alguien la cambió: se respeta
        for k, v in despues.items():
            setattr(r, k, v)
        cambiadas += 1
    if cambiadas:
        log.info("Estructura del chat: %s reglas de fábrica llevadas a sus temas nuevos.", cambiadas)
    return cambiadas


# Los plazos y lo agendado (2026-11-23, Edison: «lo agendado, solo en Agenda»; los vencidos tapaban lo importante en los
# temas de Recibidos): las reglas de fábrica ya sembradas que siguen como vinieron se apagan; los vencidos salen en un resumen
# por pasada a «Notificaciones · Plazos» (la regla nueva «canal-notificaciones-vencidos», que siembra `sembrar_fabrica`).
_PLAZOS_REGLAS = {
    "canal-atendidos-agendados": ({"activa": True, "destino": "canal:atendidos-agendados"}, {
        "activa": False, "nombre": "Contar en «Atendidos · Agendados» lo que pasó a la agenda (apagada: lo agendado va solo a «Agenda»)"}),
    "canal-recibidos-vencido": ({"activa": True, "destino": "canal:{tema_chat}"}, {
        "activa": False, "nombre": "Marcar en «Recibidos por atender» el recibido vencido (apagada: los vencidos van juntos a «Notificaciones · Plazos»)"}),
}
AJUSTE_PLAZOS = "reglas_plazos_2026_11_23"


def cambios_de_plazos(reglas) -> dict[int, dict]:
    """{id de la regla: lo que cambia} de las reglas de `_PLAZOS_REGLAS` que siguen como vinieron (pura; lo que alguien cambió
    o ya apagó, se respeta)."""
    salida_: dict[int, dict] = {}
    for r in reglas:
        antes, despues = _PLAZOS_REGLAS.get(r.de_fabrica or "", (None, None))
        if antes is None or any(getattr(r, k) != v for k, v in antes.items()):
            continue
        salida_[r.id] = dict(despues)
    return salida_


async def reglas_de_plazos(sesion: AsyncSession) -> int:
    """UNA VEZ (ajuste `reglas_plazos_2026_11_23`): aplica `cambios_de_plazos`. Commit propio. → cuántas cambió."""
    from app.modelos import Ajuste, ReglaEvento

    if await sesion.get(Ajuste, {"despacho_id": 1, "clave": AJUSTE_PLAZOS}):
        return 0
    reglas = list((await sesion.execute(select(ReglaEvento).where(ReglaEvento.de_fabrica.in_(list(_PLAZOS_REGLAS))))).scalars())
    cambios = cambios_de_plazos(reglas)
    for r in reglas:
        for k, v in cambios.get(r.id, {}).items():
            setattr(r, k, v)
    sesion.add(Ajuste(despacho_id=1, clave=AJUSTE_PLAZOS, valor={"reglas": sorted(r.de_fabrica for r in reglas if r.id in cambios),
                                                                 "fecha": datetime.now(timezone.utc).isoformat()}))
    await sesion.commit()
    if cambios:
        log.info("Plazos: %s reglas de fábrica apagadas (lo agendado, solo en Agenda; los vencidos, en un resumen).", len(cambios))
    return len(cambios)


# --- «redaccion.v1»: lo que el chat pide para escribir ---------------------------------------------------------


async def _anuncio(entidad: str) -> dict | None:
    """El anuncio de una tarea o una actividad creada desde el chat, escrito como el equipo: {texto, firma}, o None."""
    from app.db import SesionAsincrona
    from app.servicios import redaccion_chat

    async with SesionAsincrona() as sesion:
        texto = await redaccion_chat.anuncio(sesion, entidad)
    return {"texto": texto, "firma": redaccion_chat.firma_de_entidad(entidad)} if texto else None


async def _tarjetas_viejas(mensajes: list[dict]) -> dict[int, dict]:
    """La tarjeta de lo que el sistema publicó antes del 2026-10-13 (sin `tarjeta` guardada), armada desde su evento
    o su texto: `mensajes` = [{id, evento_sistema_id, texto}] → {id: tarjeta} (sin las vacías)."""
    from app.db import SesionAsincrona
    from app.modelos import EventoSistema

    ids = {m["evento_sistema_id"] for m in mensajes if m.get("evento_sistema_id")}
    eventos = {}
    if ids:
        async with SesionAsincrona() as sesion:
            eventos = {e.id: (e.nombre, dict(e.datos or {})) for e in (await sesion.execute(
                select(EventoSistema).where(EventoSistema.id.in_(ids)))).scalars()}
    salida_: dict[int, dict] = {}
    for m in mensajes:
        nombre, datos = eventos.get(m.get("evento_sistema_id") or 0, ("", {}))
        t = tarjeta_de(nombre, datos, m.get("texto") or "")
        if t:
            salida_[m["id"]] = t
    return salida_


async def _vista_previa_documento(doc_id: int, estado: str, responsable_id: int | None = None, quien_id: int | None = None) -> str:
    """El aviso de un documento al cambiar de estado, antes de cambiarlo (2026-11-17; Gestión documental, «Enviar a revisión»)."""
    from app.servicios import redaccion_chat

    return await redaccion_chat.vista_previa_documento(doc_id, estado, responsable_id, quien_id)


async def _vista_previa_recibido(ficha: dict) -> str:
    """El aviso de llegada de un recibido aún sin registrar (2026-11-14; Punku `aviso.vista_previa`)."""
    from app.servicios import redaccion_chat

    return await redaccion_chat.vista_previa_recibido(ficha)


async def _reenviar_recibido(ficha: dict, tema: str = "", texto: str = "", responde_a_id: int | None = None) -> dict:
    """«Volver a enviar a Telegram» (2026-11-15, Edison, desde la ficha de un recibido): el aviso de llegada con los datos de
    hoy (o el `texto` que escribió la persona), en el tema que se elija (o el que le da la Mesa de Partes), al chat y, por el
    puente de Rimay, a Telegram; con `responde_a_id`, citando un aviso anterior. → {mensaje_id, canal}. LookupError si no
    hay chat o el tema no existe."""
    from app.db import SesionAsincrona
    from app.servicios import redaccion_chat

    conversaciones = opcional("conversaciones.v1")
    if conversaciones is None:
        raise LookupError("El chat no está disponible.")
    entidad = f"entrada:{int(ficha['id'])}"
    async with SesionAsincrona() as sesion:
        d = await redaccion_chat.datos_de_recibido(sesion, {k: v for k, v in ficha.items() if k != "aviso_texto"}, {})
    hoy = datetime.now(redaccion_chat._zona()).date()
    cuerpo = (texto or "").strip() or redaccion_chat.recibido(d, hoy, "registrada")
    canal = await conversaciones.canal(tema or str(ficha.get("tema_chat") or "") or "recibidos") or await conversaciones.canal("recibidos")
    if canal is None or canal["archivado"]:
        raise LookupError("El tema del chat no existe.")
    tarjeta = {**tarjeta_de("entrada.registrada", d, cuerpo), "estilo": "mensaje", "firma": redaccion_chat.firma_de("entrada.registrada")}
    mid = await conversaciones.publicar_sistema({
        "canal_id": canal["id"], "texto": cuerpo, "entidad": entidad, "acciones": [{"texto": "Abrir", "entidad": entidad}],
        "tarjeta": tarjeta, "adjuntos": await adjuntos_de("entrada.registrada", entidad, {}), "responde_a_id": responde_a_id})
    return {"mensaje_id": mid, "canal": canal["nombre"]}


async def _copias_en_telegram(conversaciones, entidad: str) -> dict[int, str] | None:
    """Qué fue de la copia de cada aviso de `entidad` en el grupo: {mensaje_id: «si» | «quitada»}; «nunca» no se guarda
    (es no estar). None si el chat no sabe decirlo: entonces la ficha no afirma nada sobre la copia. Una sola consulta,
    porque esto pinta fichas y listas (2026-12-07)."""
    if "copias_telegram" not in dir(conversaciones):
        return None
    try:
        filas = await conversaciones.copias_telegram([entidad]) or []
    except Exception:  # noqa: BLE001
        log.exception("No se pudo preguntar al chat por las copias de %s en Telegram", entidad)
        return None
    return {int(c["mensaje_id"]): ("quitada" if c.get("quitado_en") else "si") for c in filas}


async def _avisos_de_recibido(entidad: str, limite: int = 10) -> list[dict]:
    """Los avisos vigentes del chat sobre un recibido, del más nuevo al más viejo, para la línea de Telegram de la ficha
    y para elegir cuál citar al volver a enviarlo: [{id, tema, creado_en, resumen, copia}]. `copia` dice qué fue de su
    copia en el grupo —«si» (sigue), «quitada» (se quitó desde la ficha), «nunca» (no salió)— o None si el chat no lo
    sabe decir: lo que no se sabe no se afirma."""
    conversaciones = opcional("conversaciones.v1")
    if conversaciones is None:
        return []
    salida_: list[dict] = []
    temas: dict[int, str] = {}
    copias = await _copias_en_telegram(conversaciones, entidad)
    for m in list(reversed(await conversaciones.del_sistema(entidad)))[:limite]:
        cid = int(m["canal_id"])
        if cid not in temas:
            temas[cid] = ((await conversaciones.canal(str(cid))) or {}).get("nombre", "")
        primera = next((x for x in str(m.get("texto") or "").splitlines() if x.strip()), "")
        salida_.append({"id": m["id"], "tema": temas[cid], "creado_en": m.get("creado_en"),
                        "resumen": re.sub(r"[*_]", "", primera).strip()[:120],
                        "copia": None if copias is None else copias.get(int(m["id"]), "nunca")})
    return salida_


# --- gobernar desde Qillqa lo que el sistema puso en Telegram (2026-12-07) ----------------------------------------------
# El 2026-12-07, en Telegram Desktop, al querer borrar UN aviso del bot se marcó «Delete all from Qillqa», la casilla de
# moderación que borra TODOS los mensajes del bot en TODOS los temas. Ese menú es de Telegram y no se puede cambiar: la
# decisión de Edison es que lo que Qillqa manda al grupo se gobierne DESDE QILLQA (la ficha del registro), para que nadie
# tenga que abrir ese menú. Quitar la copia no toca nada de Qillqa: el aviso sigue en el chat y el documento, igual. Lo
# hace el chat («conversaciones.v1».quitar_copia); mientras no exista, la acción se ofrece apagada con su motivo.


def _telegram_gobernable() -> dict:
    """¿Se puede quitar desde aquí la copia que un aviso tiene en el grupo de Telegram? → {puede, motivo}. El motivo es
    para decirlo en la pantalla: la acción se muestra apagada, nunca da error."""
    conversaciones = opcional("conversaciones.v1")
    if conversaciones is None:
        return {"puede": False, "motivo": "El chat no está montado: desde aquí no se puede tocar Telegram."}
    if "quitar_copia" not in dir(conversaciones):
        return {"puede": False, "motivo": "Esta versión del chat todavía no sabe quitar la copia de un aviso en Telegram."}
    try:
        if "telegram_activo" in dir(conversaciones) and not conversaciones.telegram_activo():
            return {"puede": False, "motivo": "El puente con Telegram está apagado: no hay copia en el grupo que quitar."}
    except Exception:  # noqa: BLE001
        log.exception("No se pudo preguntar al chat si el puente con Telegram está puesto")
    return {"puede": True, "motivo": ""}


async def _quitar_de_telegram(mensaje_id: int) -> dict:
    """Saca del grupo de Telegram la copia del aviso `mensaje_id` y NO TOCA NADA DE QILLQA: el aviso sigue en el chat y el
    documento, igual. → {quitado, motivo}; nunca levanta: lo que no se pudo viene como `quitado` falso con su motivo."""
    estado = _telegram_gobernable()
    if not estado["puede"]:
        return {"quitado": False, "motivo": estado["motivo"]}
    conversaciones = opcional("conversaciones.v1")
    try:
        r = conversaciones.quitar_copia(int(mensaje_id))
        if inspect.isawaitable(r):
            r = await r
    except Exception as e:  # noqa: BLE001
        log.exception("No se pudo quitar de Telegram la copia del mensaje %s del chat", mensaje_id)
        return {"quitado": False, "motivo": f"El chat no pudo quitarla ({type(e).__name__})."}
    r = dict(r or {})
    return {"quitado": bool(r.get("quitado")), "motivo": str(r.get("motivo") or "")}


# Lo mismo, para Gestión documental («doc:<id>») y la Agenda («evento:<id>»), que comparten este camino: qué copia
# tiene hoy cada registro, y volver a enviar su aviso con los datos de hoy citando el anterior (2026-12-07).


async def _copias_telegram(entidades: list[str]) -> list[dict]:
    """Qué copia tiene hoy en el grupo cada uno de esos registros («doc:12», «evento:9», «entrada:7»), por
    «conversaciones.v1».copias_telegram: [{entidad, mensaje_id, canal_id, tema, copia_id, enviado_en, quitado_en}].
    Sin chat (o con una versión que aún no lo sabe), [] y la ficha deja sus acciones apagadas; nunca falla."""
    conversaciones = opcional("conversaciones.v1")
    if conversaciones is None or not hasattr(conversaciones, "copias_telegram"):
        return []
    try:
        return [dict(c) for c in await conversaciones.copias_telegram(list(entidades))]
    except Exception:  # noqa: BLE001 — sin el estado, la ficha se abre igual
        log.warning("No se pudieron leer las copias de Telegram de %s.", entidades, exc_info=True)
        return []


async def _avisos_de(entidad: str, limite: int = 10) -> list[dict]:
    """Los avisos vigentes del chat sobre CUALQUIER registro («doc:12», «evento:9»), del más nuevo al más viejo, para
    elegir cuál citar al volver a enviarlo (2026-12-07): el mismo listado que la Mesa de Partes, que nunca mira de qué
    clase es la entidad."""
    return await _avisos_de_recibido(entidad, limite)


async def _tema_vigente(sesion: AsyncSession, nombre: str, datos: dict) -> str:
    """El tema que las reglas vigentes le dan HOY a este aviso: el destino de la ÚNICA regla `publicar` de ese evento
    que se cumple con estos datos; si ninguna o varias, "" (entonces el tema lo elige quien reenvía). Así una solicitud
    por confirmar vuelve a «Solicitudes de reunión» y una actividad confirmada a «Agenda», «Pleno» o «Comisiones», sin
    repetir aquí lo que ya saben las reglas (el automatismo que mueve el aviso viejo, `_mover_si_cambio_de_tema`, no se
    toca: esto es volver a enviar a mano)."""
    from app.modelos import ReglaEvento
    from app.servicios.eventos_sistema import cumple

    reglas = (await sesion.execute(select(ReglaEvento).where(
        ReglaEvento.activa.is_(True), ReglaEvento.accion == "publicar"))).scalars()
    destinos = {d for r in reglas if r.evento == nombre and cumple(r.condicion, datos) and (d := _destino(r, datos))}
    return destinos.pop() if len(destinos) == 1 else ""


async def _publicar_otra_vez(nombre: str, entidad: str, datos: dict, cuerpo: str, tema: str,
                             responde_a_id: int | None) -> dict:
    """El aviso otra vez en el chat y, por el puente de Rimay, en el grupo de Telegram, con sus archivos de hoy y
    citando el anterior si se pide: el mismo camino de `_reenviar_recibido`. → {mensaje_id, canal}. LookupError si no
    hay chat o el tema no existe."""
    from app.servicios import redaccion_chat

    conversaciones = opcional("conversaciones.v1")
    if conversaciones is None:
        raise LookupError("El chat no está disponible.")
    canal = await conversaciones.canal(tema) if tema else None
    if canal is None or canal["archivado"]:
        raise LookupError("El tema del chat no existe.")
    tarjeta = {**tarjeta_de(nombre, datos, cuerpo), "estilo": "mensaje", "firma": redaccion_chat.firma_de(nombre)}
    mid = await conversaciones.publicar_sistema({
        "canal_id": canal["id"], "texto": cuerpo, "entidad": entidad, "acciones": [{"texto": "Abrir", "entidad": entidad}],
        "tarjeta": tarjeta, "adjuntos": await adjuntos_de(nombre, entidad, datos), "responde_a_id": responde_a_id})
    return {"mensaje_id": mid, "canal": canal["nombre"]}


async def _datos_del_documento(doc_id: int) -> dict:
    """Lo que las reglas y la tarjeta necesitan de un documento para su aviso ({estado, tipo, numero, asunto}), por
    «documentos.v1». LookupError si Gestión documental no está o el documento ya no está."""
    documentos = opcional("documentos.v1")
    if documentos is None:
        raise LookupError("Gestión documental no está disponible.")
    desc = (await documentos.descripciones([int(doc_id)])).get(int(doc_id))
    if desc is None:
        raise LookupError("Ese documento ya no está.")
    return {"estado": str(desc.get("estado") or "").upper(), "tipo": str(desc.get("tipo") or ""),
            "numero": str(desc.get("mostrado") or ""), "asunto": str(desc.get("asunto") or "")}


async def _reenviar_documento(doc_id: int, tema: str = "", texto: str = "", responde_a_id: int | None = None) -> dict:
    """«Volver a enviar» desde la ficha de un documento (2026-12-07): el aviso de su estado de HOY (o el `texto` que
    escribió la persona), en el tema que le dan las reglas (o el que se elija), citando un aviso anterior con
    `responde_a_id`. No cambia el estado ni toca el documento. → {mensaje_id, canal}."""
    from app.db import SesionAsincrona
    from app.servicios import redaccion_chat

    datos = await _datos_del_documento(doc_id)
    cuerpo = (texto or "").strip() or await redaccion_chat.vista_previa_documento(int(doc_id), datos["estado"])
    if not cuerpo:
        raise LookupError("No se pudo escribir el aviso de ese documento.")
    async with SesionAsincrona() as sesion:
        destino = tema or await _tema_vigente(sesion, "documento.estado", datos)
    return await _publicar_otra_vez("documento.estado", f"doc:{int(doc_id)}", datos, cuerpo, destino, responde_a_id)


async def _actividad_para_el_aviso(sesion: AsyncSession, evento_id: int) -> tuple[str, dict, str]:
    """(nombre del hecho, datos, texto) del aviso de una actividad tal como saldría hoy. Una solicitud por confirmar se
    anuncia como solicitud («evento.solicitado», tema «Solicitudes de reunión»); lo confirmado, como lo agendado
    («evento.creado», tema «Agenda», «Pleno» o «Comisiones»): el nombre del hecho decide el texto Y, por las reglas, el
    tema. LookupError si la Agenda no está o la actividad ya no está."""
    from app.servicios import redaccion_chat

    agenda = opcional("agenda.v1")
    if agenda is None:
        raise LookupError("La Agenda no está disponible.")
    e = await agenda.evento(int(evento_id))
    if e is None:
        raise LookupError("Esa actividad ya no está.")
    nombre = "evento.solicitado" if str(e.get("estado") or "") == "propuesto" else "evento.creado"
    datos = {k: e.get(k) or "" for k in ("tipo", "estado", "titulo", "inicio", "lugar")}
    if nombre == "evento.solicitado":
        datos["tipo_nombre"] = (agenda.tipos() or {}).get(datos["tipo"], "")
    return nombre, datos, await redaccion_chat.componer(sesion, nombre, f"evento:{int(evento_id)}", dict(datos))


async def _vista_previa_actividad(evento_id: int) -> str:
    """El aviso de una actividad tal como saldrá al volver a enviarlo (2026-12-07; lo que `vista_previa_documento` hace
    con un documento). No escribe nada; "" si no se pudo escribir."""
    from app.db import SesionAsincrona

    async with SesionAsincrona() as sesion:
        return (await _actividad_para_el_aviso(sesion, evento_id))[2]


async def _reenviar_actividad(evento_id: int, tema: str = "", texto: str = "", responde_a_id: int | None = None) -> dict:
    """«Volver a enviar» desde la ficha de una actividad (2026-12-07): su aviso con los datos de HOY (o el `texto` que
    escribió la persona), en el tema que le dan las reglas según cómo está (por confirmar o confirmada) y de qué tipo es
    (o el que se elija), citando un aviso anterior con `responde_a_id`. No cambia la actividad. → {mensaje_id, canal}."""
    from app.db import SesionAsincrona

    async with SesionAsincrona() as sesion:
        nombre, datos, automatico = await _actividad_para_el_aviso(sesion, evento_id)
        destino = tema or await _tema_vigente(sesion, nombre, datos)
    cuerpo = (texto or "").strip() or automatico
    if not cuerpo:
        raise LookupError("No se pudo escribir el aviso de esa actividad.")
    return await _publicar_otra_vez(nombre, f"evento:{int(evento_id)}", datos, cuerpo, destino, responde_a_id)


REDACCION_V1 = Superficie("redaccion.v1", {"anuncio": lambda: _anuncio, "tarjetas_viejas": lambda: _tarjetas_viejas,
                                           # La vista previa del aviso en la ventana de registro de la Mesa de Partes.
                                           "vista_previa_recibido": lambda: _vista_previa_recibido,
                                           # El aviso de un documento antes de cambiar su estado (2026-11-17).
                                           "vista_previa_documento": lambda: _vista_previa_documento,
                                           # Volver a enviar el aviso de un recibido, citando uno anterior (2026-11-15).
                                           "reenviar_recibido": lambda: _reenviar_recibido,
                                           "avisos_de_recibido": lambda: _avisos_de_recibido,
                                           # Gobernar desde la ficha lo que salió al grupo de Telegram (2026-12-07):
                                           # Gestión documental («doc:<id>») y la Agenda («evento:<id>»).
                                           "copias_telegram": lambda: _copias_telegram,
                                           "telegram_gobernable": lambda: _telegram_gobernable,
                                           "quitar_de_telegram": lambda: _quitar_de_telegram,
                                           "avisos_de": lambda: _avisos_de,
                                           "vista_previa_actividad": lambda: _vista_previa_actividad,
                                           "reenviar_documento": lambda: _reenviar_documento,
                                           "reenviar_actividad": lambda: _reenviar_actividad})
