"""backend/app/servicios/eventos_sistema.py — los eventos del sistema y sus reglas (2026-10-12, fase 7;
`docs/plataforma/propuesta-automatizacion.md` §4).

Un módulo que hace algo relevante llama a `emitir(sesion, nombre, entidad, datos, clave, usuario)`
dentro de su transacción (sin commit: el módulo lo da). `emitir` guarda el hecho en
`eventos_sistema` con una `clave` única (idempotencia: si ya existe, no hace nada) y aplica las
reglas activas de `reglas_evento` para ese nombre: `notificar` (campana), `tarea` (crea una
tarea) o `publicar` (un canal del chat: lo compone Qillqa y lo publica el chat tras el commit,
servicios/avisos_chat.py).
Las notificaciones que cada módulo ya daba a mano siguen igual: las reglas añaden lo
configurable, no reemplazan lo que funciona (se migrarán una a una).

Sin bus externo: en proceso, como la presencia (KISS). Reglas puras (plantilla, condición,
destinatarios) probadas en `backend/tests/test_eventos_sistema.py`.
"""
from __future__ import annotations

import logging
import re
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modelos import Ajuste, EventoSistema, ReglaEvento, Usuario

log = logging.getLogger("qillqa.eventos")

# Vocabulario: nombre → (qué es, campos que viajan en `datos` y sirven en la plantilla y la condición).
VOCABULARIO: dict[str, dict] = {
    # Los temas que no tenían quién los alimentara (2026-11-09, Edison: «que todos los temas estén operativos»).
    "agenda.plazos": {"que": "Lo que vence hoy y en los próximos días (cada mañana)", "campos": ["fecha", "recibidos", "tareas"]},
    "evento.solicitado": {"que": "Alguien pidió una reunión (por confirmar)", "campos": ["titulo", "tipo_nombre", "inicio", "lugar", "descripcion"]},
    "entrada.archivada": {"que": "Un recibido se archivó para conocimiento", "campos": ["asunto", "remitente"]},
    "entrada.agendada": {"que": "Un recibido pasó a la agenda", "campos": ["asunto", "remitente", "agendado"]},
    "normas.alerta": {"que": "Cambió una norma que cita un documento de la entidad", "campos": ["documento", "nivel", "normas"]},
    "normas.peruano": {"que": "El Peruano publicó una norma que toca a la entidad", "campos": ["titulo", "entidad", "fecha", "tocan"]},
    "normas.congreso": {"que": "Cambió de estado un proyecto de ley que se sigue", "campos": ["numero", "titulo", "estado", "fecha"]},
    # Una norma que alguien sigue quedó tocada por una relación nueva (2026-11-12; antes «inteligencia.norma_afectada», que
    # nadie oía): la entidad es lo de la entidad que la toca, si lo es.
    "normas.afectada": {"que": "Una norma que se sigue quedó afectada por otra", "campos": ["norma", "clave", "tipo", "origen", "ruta", "seguidores"]},
    "cuaderno.nota_publicada": {"que": "Se publicó una nota en un cuaderno de investigación", "campos": ["titulo", "tema", "tipo"]},
    "foto.oficial": {"que": "Una foto quedó lista para publicar", "campos": ["titulo", "album", "fecha", "archivo"]},
    "anuncio.publicado": {"que": "Un aviso de la entidad para todo el equipo", "campos": ["texto", "fecha"]},
    "qillqa.novedades": {"que": "Lo nuevo de Qillqa en una actualización", "campos": ["version", "items"]},
    "aporte.registrado": {"que": "Se registró un aporte que llegó de afuera (redes, WhatsApp, llamada o visita)",
                          "campos": ["clase", "titulo", "resumen", "pedido", "origen", "autor", "prioridad", "agendado"]},
    # Una noticia o un comunicado compartido desde el chat (2026-11-14, prompt 30, esquema `noticia`): su `ambito` decide el tema.
    "noticia.registrada": {"que": "Se compartió una noticia en su tema (prompt 30)",
                           "campos": ["titular", "genero", "medio", "fecha", "ambito", "lugar", "por_que_importa", "enlace", "temas", "referencia"]},
    "entrada.registrada": {"que": "Se registró un documento recibido", "campos": ["asunto", "remitente", "clase", "atencion", "plazo", "responsable_id", "std_numero", "via", "expediente"]},
    # Mesa de partes virtual (2026-10-12): el remitente subió lo que subsana una observación.
    "entrada.subsanada": {"que": "Llegó una subsanación por la mesa de partes virtual", "campos": ["asunto", "remitente", "responsable_id", "expediente", "fuera_de_plazo"]},
    "entrada.asignada": {"que": "Se asignó un recibido a alguien", "campos": ["asunto", "responsable_id", "atencion", "plazo"]},
    # Un resultado de prompt que CORRIGE un recibido ya registrado (2026-12-07): se actualizó en su sitio, sin borrar el
    # registro ni subirlo de nuevo. `campos` dice qué datos cambiaron; el número de registro, el trámite y los vínculos
    # nunca están entre ellos (app/servicios/pegado/actualizar.py::INTOCABLES).
    "recibido.corregido_por_pegado": {"que": "Se corrigió la ficha de un recibido con un resultado de prompt pegado",
                                      "campos": ["registro", "campos", "de_donde", "usuario_id"]},
    # `aparte` (2026-12-03): «si» cuando en la pasada vencieron pocos (menos de 5) y cada uno sale en su propio aviso;
    # «no» cuando van juntos en «entrada.vencidas». Lo decide la Mesa de Partes y lo lee la condición de la regla.
    "entrada.vencida": {"que": "Venció el plazo de un recibido sin respuesta", "campos": ["asunto", "responsable_id", "plazo", "aparte"]},
    # Un recibido que está POR vencer, en su propio aviso (2026-12-03): lo emite Minka cada mañana, uno por recibido,
    # cuando son menos de cinco; de ahí en adelante van juntos en la lista de «agenda.plazos». `vence_ya` («si» = hoy o
    # mañana) decide si su documento va debajo: el aviso se repite cada mañana y el archivo no tiene que repetirse igual.
    "entrada.por_vencer": {"que": "El plazo de un recibido está por vencer (cada mañana, cuando son pocos)",
                           "campos": ["asunto", "documento", "remitente", "plazo", "vence_ya"]},
    # Un resumen por pasada (2026-11-23, Edison: 15 a 25 vencidos de golpe tapaban lo importante): los que vencieron, juntos.
    "entrada.vencidas": {"que": "Recibidos que vencieron sin respuesta (un resumen por pasada)", "campos": ["fecha", "n", "recibidos"]},
    "entrada.respondida": {"que": "Un recibido quedó respondido", "campos": ["asunto", "responsable_id", "documento"]},
    # Un recibido a la papelera (auditoría de integraciones, 2026-11-12): la Mesa de Partes lo emitía y se descartaba por no
    # estar aquí; ahora queda en los eventos del sistema y una regla puede avisarlo.
    "entrada.eliminada": {"que": "Un recibido se mandó a la papelera", "campos": ["asunto", "remitente", "clase", "responsable_id", "std_numero", "via"]},
    # Y volvió de la papelera con su número (2026-11-12, pendiente 8): la Agenda desmarca sus vínculos.
    "entrada.restaurada": {"que": "Un recibido volvió de la papelera", "campos": ["asunto", "remitente", "clase", "responsable_id", "std_numero", "via"]},
    # Un recibido CADUCÓ y se fue solo a la papelera (2026-12-03; punku/caducidad.py): la invitación a un acto que ya
    # pasó, la agenda de una sesión, una masiva que nadie tomó. Se declara por lo mismo que «entrada.eliminada» en su
    # día: sin estar aquí se descartaba en silencio y no quedaba rastro de qué se fue ni por qué. SIN regla de fábrica
    # a propósito: el punto de la caducidad es quitar ruido, no añadirlo al chat; que algo está por caducar lo avisa el
    # panel «Qué deja de servir» con días de antelación, y lo que se fue queda aquí y en la bitácora.
    "entrada.caducada": {"que": "Un recibido caducó y pasó a la papelera",
                         "campos": ["etiqueta", "regla", "razon", "papelera_id"]},
    # Proyecto de ley recibido (2026-11-03, prompt 25): al guardar en la Mesa de Partes la ficha de la propuesta de ley
    # que trae un recibido (quién propone qué, qué pide a la entidad y para cuándo).
    "entrada.proyecto_ley": {"que": "Se registró un proyecto de ley recibido", "campos": [
        "titulo", "numero", "situacion", "origen", "proponente", "proponente_cargo", "grupo_parlamentario", "pedido", "plazo",
        "via", "fecha_recepcion", "materia", "propuesta", "normas", "alertas", "prioridad", "resumen", "std_numero", "responsable_id"]},
    "documento.numerado": {"que": "Un documento recibió su número oficial", "campos": ["numero", "tipo", "asunto", "responsable_id", "autor_id"]},
    "documento.eliminado": {"que": "Se eliminó un documento", "campos": ["etiqueta"]},
    "proyecto.eliminado": {"que": "Se eliminó un proyecto de ley", "campos": ["etiqueta"]},
    # El trámite de un proyecto de ley (2026-11-12, auditoría de integraciones, pendiente 4): antes solo quedaba en la
    # bitácora; ahora lo cuenta Proyectos de ley por su bandeja.
    "proyecto.estado": {"que": "Un proyecto de ley cambió de estado", "campos": [
        "proyecto", "titulo", "estado", "estado_anterior", "estado_clave", "numero_oficial", "fecha_presentacion", "responsable_id"]},
    "proyecto.numero_oficial": {"que": "Un proyecto de ley recibió su número oficial", "campos": [
        "proyecto", "titulo", "numero_oficial", "numero_anterior", "fecha_presentacion", "responsable_id"]},
    "documento.estado": {"que": "Un documento cambió de estado", "campos": ["numero", "tipo", "asunto", "estado", "estado_anterior", "responsable_id", "autor_id"]},
    # El cargo que llega con el documento ya enviado (2026-11-10, Edison): el aviso de Enviados se publica otra vez con él
    # por las reglas que publicaron el «Enviado» (avisos_chat.republicar_con_el_cargo); no tiene reglas propias.
    "documento.cargo": {"que": "Llegó el cargo de recepción de un documento enviado", "campos": ["numero", "tipo", "asunto", "estado", "cargo", "categoria", "responsable_id", "autor_id"]},
    "documento.actuacion": {"que": "Se anotó una actuación del seguimiento", "campos": ["numero", "clase", "texto", "fecha", "fuente", "responsable_id"]},
    # Estado del expediente (2026-10-18): al aplicar el pegado de seguimiento, dónde está el documento y qué falta.
    "documento.seguimiento": {"que": "Se actualizó el estado del trámite de un documento", "campos": ["numero", "asunto", "expediente_entidad", "estado_propuesto", "ubicacion", "responsable_entidad", "ultima_fecha", "plazo_legal", "pendientes", "resumen"]},
    "evento.creado": {"que": "Se agendó un evento", "campos": ["titulo", "tipo", "inicio", "lugar", "responsable_id"]},
    "evento.recordatorio": {"que": "Llegó la hora de avisar un evento",
                            "campos": ["titulo", "tipo", "inicio", "lugar", "responsable_id", "minutos", "falta", "repeticion"]},
    # Programación del día (2026-10-13): cada mañana, las actividades de hoy (servicios/programacion.py).
    "agenda.programacion_diaria": {"que": "La programación de actividades del día", "campos": ["fecha", "n", "resumen", "ruta"]},
    "tarea.asignada": {"que": "Se asignó una tarea", "campos": ["titulo", "responsable_id", "vence"]},
    "tarea.vencida": {"que": "Venció una tarea", "campos": ["titulo", "responsable_id", "vence"]},
    # Lo que una persona hace con una tarea o un evento, desde la web o desde el chat (2026-11-12, «funciones que faltan en
    # los contratos»; Minka lo emite en `acciones`). Sin regla de fábrica: el aviso que ya presenta la tarea o el evento
    # en el chat lo pone al día `propagar` («Cancelado»), y un segundo mensaje lo repetiría. La excepción es
    # `evento.reprogramado` (2026-11-24): se publica con su fecha nueva y el aviso anterior se retira.
    "tarea.completada": {"que": "Una tarea quedó hecha", "campos": ["titulo", "responsable_id", "creado_por", "vence", "estado_anterior"]},
    "tarea.reabierta": {"que": "Se reabrió una tarea", "campos": ["titulo", "responsable_id", "creado_por", "vence", "estado", "estado_anterior"]},
    "tarea.comentada": {"que": "Se anotó un avance en una tarea", "campos": ["titulo", "responsable_id", "creado_por", "vence", "texto", "autor_id"]},
    "evento.reprogramado": {"que": "Cambió la fecha de un evento",
                            "campos": ["titulo", "tipo", "inicio", "inicio_anterior", "lugar", "estado", "responsable_id"]},
    "evento.estado": {"que": "Cambió el estado de un evento",
                      "campos": ["titulo", "tipo", "inicio", "lugar", "estado", "estado_anterior", "alcance", "responsable_id"]},
    "evento.cancelado": {"que": "Se canceló un evento", "campos": ["titulo", "tipo", "inicio", "lugar", "responsable_id", "estado_anterior"]},
    "evento.descartado": {"que": "Se descartó una solicitud de reunión", "campos": ["titulo", "tipo", "inicio", "lugar", "responsable_id"]},
    # Lo emite la Semana al registrar una actividad a mano o al traerla de la Agenda (2026-11-12; `origen`: «a mano» o «agenda»).
    "sr.actividad_registrada": {"que": "Se registró una actividad de la Semana de representación", "campos": ["semana", "codigo", "titulo", "fecha", "distrito", "origen"]},
    "sr.pedido_derivado": {"que": "Un pedido de la Semana se derivó con oficio", "campos": ["semana", "codigo", "pedido", "numero"]},
    # El informe aprobado, con su PDF para revisarlo y corregirlo (2026-11-10, Edison): solo al aprobar, nunca un borrador.
    "sr.informe_aprobado": {"que": "Se aprobó el informe de la Semana de representación",
                            "campos": ["semana", "codigo", "tema", "isr", "periodo", "version", "pdf", "aprobo_id", "error"]},
    "pl.parte_estado": {"que": "Una parte de un proyecto de ley cambió de estado", "campos": ["proyecto", "parte", "estado", "responsable_id"]},
    "pegado.aplicado": {"que": "Se aplicó el resultado de un prompt", "campos": ["tipo", "entidad", "usuario_id"]},
    # `referencia` (2026-11-16): la fuente en APA 7 (titular, fecha, medio y enlace), `redaccion_chat.con_referencia`.
    "prensa.pieza_registrada": {"que": "Se registró una pieza de prensa",
                                "campos": ["titular", "clase", "fuente", "fecha", "enlace", "accion_sugerida", "responsable_id", "referencia"]},
    # El paso de una pieza entre sus estados, desde la web o desde el chat (2026-11-12; Awana, `piezas.cambiar_estado`).
    "prensa.pieza_estado": {"que": "Una pieza de prensa cambió de estado", "campos": ["titular", "clase", "estado", "estado_anterior", "estado_texto", "responsable_id"]},
    "chat.reconocido": {"que": "El chat reconoció un resultado de prompt y lo registró", "campos": ["tipo", "entidad", "canal", "usuario_id"]},
}
ACCIONES = ("notificar", "tarea", "publicar", "telegram")
# Eventos tras los cuales se recomponen las copias vinculadas a la entidad (servicios/etiquetas.propagar).
PROPAGAN = {"documento.numerado", "documento.estado"}
# «piden_firma»: quien encendió «Por firmar y enviar» en Mi perfil → Avisos y sonidos (2026-12-21, clases_aviso.py).
DESTINOS_FIJOS = ("responsable", "autor", "equipo", "administradores", "piden_firma")
ROLES = ("administrador", "secretaria", "asesor", "diputado", "prensa")

# Los tipos de la Agenda que van a su tema «Agenda»; el Pleno y las comisiones van a los suyos (2026-11-09: un aviso en
# un solo tema, sin repetirse en dos). Desde el 2026-12-11 (Edison, por la reunión de una Semana que salió en otro tema:
# «este mensaje debería redireccionar al subgrupo de Semana de representación»), lo de la Semana va también al suyo.
TIPO_SEMANA = "semana_representacion"
TIPOS_DE_AGENDA = ("despacho", "externa", "medio", "otro")
# Como eran hasta el 2026-12-11: las reglas ya sembradas con esta lista (y que nadie cambió) toman la nueva una vez
# (`reglas_de_la_semana`).
TIPOS_DE_AGENDA_CON_SEMANA = ("despacho", "externa", TIPO_SEMANA, "medio", "otro")

# Reglas de fábrica: se siembran una vez (`ajustes.reglas_evento_fabrica`); si alguien las borra o
# apaga, se respeta. Nada de la entidad: solo roles y campos.
FABRICA: list[dict] = [
    {"de_fabrica": "entrada-registrada-admin", "evento": "entrada.registrada", "nombre": "Avisar a quien administra de cada recibido nuevo",
     "condicion": {}, "accion": "notificar", "destino": "administradores", "texto": "Nuevo recibido: «{asunto}» de {remitente} ({atencion}).", "activa": False},
    {"de_fabrica": "entrada-vencida-admin", "evento": "entrada.vencida", "nombre": "Avisar a quien administra de un recibido vencido",
     "condicion": {}, "accion": "notificar", "destino": "administradores", "texto": "Venció sin respuesta: «{asunto}» (plazo {plazo}).", "activa": True},
    {"de_fabrica": "documento-numerado-equipo", "evento": "documento.numerado", "nombre": "Avisar al equipo de cada documento numerado",
     "condicion": {}, "accion": "notificar", "destino": "equipo", "texto": "Se numeró {numero}: «{asunto}».", "activa": False},
    {"de_fabrica": "entrada-agendar-tarea", "evento": "entrada.registrada", "nombre": "Crear la tarea de responder un recibido que lo pide",
     "condicion": {"atencion": "responder"}, "accion": "tarea", "destino": "responsable", "texto": "Responder: {asunto}", "activa": False},
    # Canales temáticos del chat (2026-10-12, fase 9): lo que pasa en cada módulo se cuenta en su canal.
    {"de_fabrica": "canal-recibidos", "evento": "entrada.registrada", "nombre": "Contar en el canal Mesa de Partes cada recibido nuevo",
     "condicion": {}, "accion": "publicar", "destino": "canal:{tema_chat}", "texto": "Nuevo recibido de {remitente}: «{asunto}» · {atencion} · plazo {plazo}", "activa": True},
    {"de_fabrica": "canal-recibidos-subsanado", "evento": "entrada.subsanada", "nombre": "Contar en el canal Mesa de Partes cada subsanación de la mesa virtual",
     "condicion": {}, "accion": "publicar", "destino": "canal:{tema_chat}", "texto": "Subsanación recibida ({expediente}) de {remitente}: «{asunto}»", "activa": True},
    {"de_fabrica": "canal-recibidos-respondido", "evento": "entrada.respondida", "nombre": "Pasar a «Recibidos atendidos» lo respondido",
     "condicion": {}, "accion": "publicar", "destino": "canal:recibidos-atendidos", "texto": "Respondido: «{asunto}»", "activa": True},
    {"de_fabrica": "canal-documentos", "evento": "documento.numerado", "nombre": "Pasar a «Por firmar y enviar» cada documento numerado",
     "condicion": {}, "accion": "publicar", "destino": "canal:documentos-listos", "texto": "Numerado {numero}: «{asunto}»", "activa": True},
    {"de_fabrica": "canal-documentos-estado", "evento": "documento.estado", "nombre": "Contar en el canal Documentos lo firmado y enviado",
     "condicion": {"estado": ["FIRMADO", "ENVIADO"]}, "accion": "publicar", "destino": "canal:documentos", "texto": "{numero} pasó a {estado}: «{asunto}»", "activa": True},
    {"de_fabrica": "canal-agenda", "evento": "evento.creado", "nombre": "Contar en el canal Agenda cada evento agendado (salvo Pleno y comisiones)",
     "condicion": {"tipo": list(TIPOS_DE_AGENDA)}, "accion": "publicar", "destino": "canal:agenda", "texto": "Agendado: {titulo} · {inicio} · {lugar}", "activa": True},
    {"de_fabrica": "canal-agenda-recordatorio", "evento": "evento.recordatorio", "nombre": "Recordar en el canal Agenda lo que se acerca (salvo Pleno y comisiones)",
     "condicion": {"tipo": list(TIPOS_DE_AGENDA)}, "accion": "publicar", "destino": "canal:agenda", "texto": "Se acerca: {titulo} · {inicio} · {lugar}", "activa": True},
    {"de_fabrica": "canal-representacion", "evento": "sr.pedido_derivado", "nombre": "Contar en el canal Semana cada pedido derivado",
     "condicion": {}, "accion": "publicar", "destino": "canal:representacion", "texto": "Pedido {codigo} derivado con oficio: {pedido}", "activa": True},
    {"de_fabrica": "canal-prensa", "evento": "prensa.pieza_registrada", "nombre": "Contar en el canal Prensa cada pieza registrada",
     "condicion": {}, "accion": "publicar", "destino": "canal:prensa", "texto": "Pieza ({clase}): {titular} · sugerido: {accion_sugerida} · Fuente: {referencia}", "activa": True},
]


# Temas nuevos del chat (2026-10-13, «temáticas de Telegram»; `servicios/chat.py::FABRICA`): cada uno se
# llena solo con lo que le toca. Al sembrarlos, la regla vieja que contaba lo firmado y enviado en
# «Documentos» se apaga y la de Prensa deja las noticias a su tema (`chat._ordenar_reglas_viejas`).
FABRICA += [
    {"de_fabrica": "canal-documentos-listos", "evento": "documento.estado", "nombre": "Contar en «Por firmar y enviar» lo firmado (o vuelto a aprobado)",
     "condicion": {"estado": ["FIRMADO", "APROBADO"]}, "accion": "publicar", "destino": "canal:documentos-listos", "texto": "Firmado {numero}: «{asunto}»", "activa": True},
    {"de_fabrica": "canal-documentos-enviados", "evento": "documento.estado", "nombre": "Contar en «Documentos enviados» cada documento enviado",
     "condicion": {"estado": "ENVIADO"}, "accion": "publicar", "destino": "canal:documentos-enviados", "texto": "Enviado {numero}: «{asunto}»", "activa": True},
    {"de_fabrica": "canal-borradores", "evento": "documento.estado", "nombre": "Contar en «En revisión» lo que pasa a revisión u observado",
     "condicion": {"estado": ["EN_REVISION", "OBSERVADO", "OBSERVADO_ENVIADO"]}, "accion": "publicar", "destino": "canal:borradores", "texto": "{numero} pasó a {estado}: «{asunto}»", "activa": True},
    {"de_fabrica": "canal-seguimiento", "evento": "documento.actuacion", "nombre": "Contar en «Seguimiento de documentos» cada actuación anotada",
     "condicion": {}, "accion": "publicar", "destino": "canal:seguimiento", "texto": "Seguimiento de {numero}: {texto} · {fecha}", "activa": True},
    {"de_fabrica": "canal-pleno", "evento": "evento.creado", "nombre": "Contar en «Pleno» cada sesión del Pleno agendada",
     "condicion": {"tipo": "pleno"}, "accion": "publicar", "destino": "canal:pleno", "texto": "Pleno: {titulo} · {inicio} · {lugar}", "activa": True},
    {"de_fabrica": "canal-noticias", "evento": "prensa.pieza_registrada", "nombre": "Contar en «Noticias» cada noticia registrada en Prensa",
     "condicion": {"clase": "noticia_local"}, "accion": "publicar", "destino": "canal:noticias",
     "texto": "Noticia: {referencia}", "activa": True},
    {"de_fabrica": "canal-seguimiento-estado", "evento": "documento.seguimiento", "nombre": "Contar en «Seguimiento de documentos» el estado del trámite al pegar el seguimiento",
     "condicion": {}, "accion": "publicar", "destino": "canal:seguimiento", "texto": "Estado de {numero}: {estado_propuesto} · {ubicacion}", "activa": True},
    {"de_fabrica": "canal-programacion", "evento": "agenda.programacion_diaria", "nombre": "Publicar cada mañana la programación del día",
     "condicion": {}, "accion": "publicar", "destino": "canal:programacion", "texto": "Programación del día ({n}): {resumen}", "activa": True},
]


# Proyectos de ley recibidos (2026-11-03, Edison: «identificar los datos y compartir a Telegram»): la ficha que la Mesa de
# Partes guarda con el prompt 25 se cuenta en el canal Proyectos de ley y, si el puente tiene token, en el grupo de Telegram.
FABRICA += [
    {"de_fabrica": "canal-proyectos-recibidos", "evento": "entrada.proyecto_ley", "nombre": "Contar en «Proyectos de ley» cada proyecto de ley recibido",
     "condicion": {}, "accion": "publicar", "destino": "canal:analisis-pl", "texto": "Proyecto de ley recibido: {titulo} · {proponente} · pide {pedido} · plazo {plazo}", "activa": True},
    {"de_fabrica": "telegram-proyectos-recibidos", "evento": "entrada.proyecto_ley", "nombre": "Enviar al grupo de Telegram cada proyecto de ley recibido",
     "condicion": {}, "accion": "telegram", "destino": "equipo", "texto": "Proyecto de ley recibido: {titulo} · {proponente} · pide {pedido} · plazo {plazo}",
     # Apagada desde el 2026-11-09: el tema «Proyectos de ley» ya sale a su tema del grupo (se repetía en General).
     "activa": False},
]

# El tablero (2026-11-09, Edison: «los mensajes se van limpiando y pasando al tópico correspondiente»): el Pleno y las
# comisiones, con su aviso y su recordatorio en su tema (no en «Agenda»). Un aviso vivo por cosa lo cuida el chat.
FABRICA += [
    {"de_fabrica": "canal-pleno-recordatorio", "evento": "evento.recordatorio", "nombre": "Recordar en «Pleno» la sesión que se acerca",
     "condicion": {"tipo": "pleno"}, "accion": "publicar", "destino": "canal:pleno", "texto": "Se acerca el Pleno: {titulo} · {inicio} · {lugar}", "activa": True},
    {"de_fabrica": "canal-comisiones", "evento": "evento.creado", "nombre": "Contar en «Comisiones» cada sesión de comisión agendada",
     "condicion": {"tipo": "comision"}, "accion": "publicar", "destino": "canal:comisiones", "texto": "Comisión: {titulo} · {inicio} · {lugar}", "activa": True},
    {"de_fabrica": "canal-comisiones-recordatorio", "evento": "evento.recordatorio", "nombre": "Recordar en «Comisiones» la sesión que se acerca",
     "condicion": {"tipo": "comision"}, "accion": "publicar", "destino": "canal:comisiones", "texto": "Se acerca la comisión: {titulo} · {inicio} · {lugar}", "activa": True},
]
# Lo que se mueve de fecha (2026-11-24, Edison: al mover una tarjeta de la agenda, en Telegram «el antiguo mensaje debe
# eliminarse para quedarnos solo con el reprogramado»): un aviso nuevo en su tema y el anterior de esa actividad se retira
# («un aviso vivo por cosa»). Antes se editaba en silencio y, con varios archivos, la imagen conservaba la hora vieja.
FABRICA += [
    {"de_fabrica": "canal-agenda-reprogramado", "evento": "evento.reprogramado", "nombre": "Contar en el canal Agenda lo reprogramado, en lugar de su aviso anterior",
     "condicion": {"tipo": list(TIPOS_DE_AGENDA), "estado": "confirmado"}, "accion": "publicar", "destino": "canal:agenda", "texto": "Reprogramado: {titulo} · {inicio} · {lugar}", "activa": True},
    {"de_fabrica": "canal-pleno-reprogramado", "evento": "evento.reprogramado", "nombre": "Contar en «Pleno» la sesión reprogramada, en lugar de su aviso anterior",
     "condicion": {"tipo": "pleno", "estado": "confirmado"}, "accion": "publicar", "destino": "canal:pleno", "texto": "Pleno reprogramado: {titulo} · {inicio} · {lugar}", "activa": True},
    {"de_fabrica": "canal-comisiones-reprogramado", "evento": "evento.reprogramado", "nombre": "Contar en «Comisiones» la sesión reprogramada, en lugar de su aviso anterior",
     "condicion": {"tipo": "comision", "estado": "confirmado"}, "accion": "publicar", "destino": "canal:comisiones", "texto": "Comisión reprogramada: {titulo} · {inicio} · {lugar}", "activa": True},
    # Apagada el mismo día (Edison: «cuando lleve de la parte derecha al calendario que no vuelva a mandar el mensaje»): mover
    # algo por confirmar no avisa; su aviso de siempre se pone al día, sin uno nuevo.
    {"de_fabrica": "canal-solicitudes-reprogramado", "evento": "evento.reprogramado", "nombre": "Contar en «Solicitudes de reunión» la solicitud que cambió de fecha, en lugar de la anterior",
     "condicion": {"estado": "propuesto"}, "accion": "publicar", "destino": "canal:solicitudes-reunion", "texto": "Solicitud con nueva fecha: {titulo} · {inicio}", "activa": False},
]
# Lo que cambia de estado (2026-11-24, Edison: «volver a mandar solo cuando se confirma o se cambia de estado, pero cuando es
# descartado no es necesario»): un aviso con su estado, en lugar del anterior. Confirmar una solicitud es `evento.creado`;
# descartar no manda nada (retira el aviso de la actividad: `SALEN_AL_DESCARTAR`).
FABRICA += [
    {"de_fabrica": "canal-agenda-estado", "evento": "evento.estado", "nombre": "Contar en el canal Agenda el cambio de estado, en lugar de su aviso anterior",
     "condicion": {"tipo": list(TIPOS_DE_AGENDA)}, "accion": "publicar", "destino": "canal:agenda", "texto": "{titulo}: {estado} · {inicio}", "activa": True},
    {"de_fabrica": "canal-pleno-estado", "evento": "evento.estado", "nombre": "Contar en «Pleno» el cambio de estado de la sesión, en lugar de su aviso anterior",
     "condicion": {"tipo": "pleno"}, "accion": "publicar", "destino": "canal:pleno", "texto": "Pleno, {titulo}: {estado} · {inicio}", "activa": True},
    {"de_fabrica": "canal-comisiones-estado", "evento": "evento.estado", "nombre": "Contar en «Comisiones» el cambio de estado de la sesión, en lugar de su aviso anterior",
     "condicion": {"tipo": "comision"}, "accion": "publicar", "destino": "canal:comisiones", "texto": "Comisión, {titulo}: {estado} · {inicio}", "activa": True},
]
# Las actividades de la Semana de representación, a su tema (2026-12-11): la reunión que nace de un oficio de la Semana
# se cuenta, se recuerda, se reprograma y cambia de estado en «Semana de representación», no en «Agenda». Lo que aún
# está por confirmar sigue en «Solicitudes de reunión» (ahí se decide); al confirmarse pasa a su tema.
FABRICA += [
    {"de_fabrica": "canal-representacion-agenda", "evento": "evento.creado", "nombre": "Contar en «Semana de representación» cada actividad de la Semana agendada",
     "condicion": {"tipo": TIPO_SEMANA}, "accion": "publicar", "destino": "canal:representacion", "texto": "Semana de representación: {titulo} · {inicio} · {lugar}", "activa": True},
    {"de_fabrica": "canal-representacion-recordatorio", "evento": "evento.recordatorio", "nombre": "Recordar en «Semana de representación» la actividad de la Semana que se acerca",
     "condicion": {"tipo": TIPO_SEMANA}, "accion": "publicar", "destino": "canal:representacion", "texto": "Se acerca en la Semana: {titulo} · {inicio} · {lugar}", "activa": True},
    {"de_fabrica": "canal-representacion-reprogramado", "evento": "evento.reprogramado", "nombre": "Contar en «Semana de representación» la actividad reprogramada, en lugar de su aviso anterior",
     "condicion": {"tipo": TIPO_SEMANA, "estado": "confirmado"}, "accion": "publicar", "destino": "canal:representacion", "texto": "Semana, reprogramada: {titulo} · {inicio} · {lugar}", "activa": True},
    {"de_fabrica": "canal-representacion-estado", "evento": "evento.estado", "nombre": "Contar en «Semana de representación» el cambio de estado de la actividad, en lugar de su aviso anterior",
     "condicion": {"tipo": TIPO_SEMANA}, "accion": "publicar", "destino": "canal:representacion", "texto": "Semana, {titulo}: {estado} · {inicio}", "activa": True},
]
# Lo que el sistema ya contaba y no llegaba a ningún tema (2026-11-09, Edison: «crea todos los topics posibles sin duplicar
# funciones, para todos los casos y todos los módulos»): las tareas que se asignan, a «Tareas del equipo»; el recibido que
# vence sin respuesta, a «Recibidos por atender» (reemplaza su aviso: el mismo recibido, ahora vencido); y lo aprobado u
# observado en un proyecto de ley, a «Proyectos de ley».
FABRICA += [
    {"de_fabrica": "canal-tareas", "evento": "tarea.asignada", "nombre": "Contar en «Tareas del equipo» cada tarea asignada",
     "condicion": {}, "accion": "publicar", "destino": "canal:tareas", "texto": "Tarea: {titulo} · vence {vence}", "activa": True},
    # Apagada de fábrica desde el 2026-11-23: un mensaje por recibido vencido tapaba lo importante en los temas de Recibidos;
    # los vencidos van juntos, en un resumen, a «Notificaciones · Plazos» («canal-notificaciones-vencidos»).
    {"de_fabrica": "canal-recibidos-vencido", "evento": "entrada.vencida", "nombre": "Marcar en «Recibidos por atender» el recibido vencido",
     "condicion": {}, "accion": "publicar", "destino": "canal:{tema_chat}", "texto": "Venció sin respuesta: «{asunto}» (plazo {plazo})", "activa": False},
    {"de_fabrica": "canal-proyectos-partes", "evento": "pl.parte_estado", "nombre": "Contar en «Proyectos de ley» cada parte aprobada u observada",
     "condicion": {}, "accion": "publicar", "destino": "canal:proyectos", "texto": "{proyecto}: «{parte}» quedó {estado}", "activa": True},
    # El estado del proyecto (2026-11-12): un mensaje por cambio, con el número oficial si ya lo tiene (al registrar la
    # presentación llegan los dos hechos; solo este se publica).
    {"de_fabrica": "canal-proyectos-estado", "evento": "proyecto.estado", "nombre": "Contar en «Proyectos de ley» cada cambio de estado de un proyecto",
     "condicion": {}, "accion": "publicar", "destino": "canal:proyectos", "texto": "{proyecto}: {estado_anterior} → {estado}", "activa": True},
]
# El informe de la Semana aprobado, con su PDF, a su tema para revisarlo y corregirlo (2026-11-10, Edison: «solo cuando lo
# ponga en aprobado en Qillqa, no cuando esté como borrador»). Lo emite Qillqasqa al terminar la generación que aprobó.
FABRICA += [
    {"de_fabrica": "canal-representacion-informe", "evento": "sr.informe_aprobado", "nombre": "Contar en «Semana de representación» cada informe aprobado, con su PDF",
     "condicion": {}, "accion": "publicar", "destino": "canal:representacion", "texto": "Informe aprobado {isr} v{version} · {codigo} · {periodo}", "activa": True},
]
# La estructura completa del chat (2026-11-09): lo recibido va al tema que la Mesa de Partes le da (`tema_chat`: por su
# origen, o «Respuestas» si contesta a lo que enviamos; el destino `canal:{tema_chat}` lo resuelve `avisos_chat`); las
# noticias, por su alcance; las entrevistas y la agenda de medios, a su tema de Prensa.
FABRICA += [
    # Lo nacional se juntó con lo internacional (2026-11-14): «noticias-nacionales» quedó archivado.
    {"de_fabrica": "canal-noticias-nacionales", "evento": "prensa.pieza_registrada", "nombre": "Contar en «Noticias · Nacionales e internacionales» cada noticia nacional",
     "condicion": {"clase": "noticia_nacional"}, "accion": "publicar", "destino": "canal:noticias-internacionales", "texto": "Noticia: {referencia}", "activa": True},
    {"de_fabrica": "canal-noticias-internacionales", "evento": "prensa.pieza_registrada", "nombre": "Contar en «Noticias · Internacionales» cada noticia internacional",
     "condicion": {"clase": "noticia_internacional"}, "accion": "publicar", "destino": "canal:noticias-internacionales", "texto": "Noticia: {referencia}", "activa": True},
    {"de_fabrica": "canal-prensa-medios", "evento": "prensa.pieza_registrada", "nombre": "Contar en «Prensa · Entrevistas y agenda de medios» cada entrevista o cita con medios",
     "condicion": {"clase": ["entrevista", "agenda_de_medios"]}, "accion": "publicar", "destino": "canal:prensa-medios", "texto": "{titular} · Fuente: {referencia}", "activa": True},
]
# Los temas que no tenían quién los alimentara (2026-11-09): cada hecho nuevo, a su tema.
FABRICA += [
    {"de_fabrica": "canal-plazos", "evento": "agenda.plazos", "nombre": "Publicar cada mañana lo que vence en los próximos días",
     "condicion": {}, "accion": "publicar", "destino": "canal:plazos", "texto": "Plazos por vencer", "activa": True},
    {"de_fabrica": "canal-solicitudes-reunion", "evento": "evento.solicitado", "nombre": "Contar en «Solicitudes de reunión» cada pedido de reunión",
     "condicion": {}, "accion": "publicar", "destino": "canal:solicitudes-reunion", "texto": "Solicitud de reunión: {titulo}", "activa": True},
    {"de_fabrica": "canal-atendidos-conocimiento", "evento": "entrada.archivada", "nombre": "Contar en «Atendidos · Para conocimiento» lo archivado",
     "condicion": {}, "accion": "publicar", "destino": "canal:atendidos-conocimiento", "texto": "Archivado: {asunto}", "activa": True},
    # Apagada de fábrica desde el 2026-11-23 (Edison: lo agendado, SOLO en «Agenda»): la actividad confirmada ya sale allá con
    # su ficha y el documento recibido que la originó; el tema se volvió «Notificaciones · Plazos».
    {"de_fabrica": "canal-atendidos-agendados", "evento": "entrada.agendada", "nombre": "Contar en «Atendidos · Agendados» lo que pasó a la agenda",
     "condicion": {}, "accion": "publicar", "destino": "canal:atendidos-agendados", "texto": "Agendado: {asunto}", "activa": False},
    {"de_fabrica": "canal-reuniones-actas", "evento": "documento.numerado", "nombre": "Contar en «Reuniones y acuerdos» cada acta numerada",
     "condicion": {"tipo": "acta"}, "accion": "publicar", "destino": "canal:reuniones", "texto": "Acta: {numero} · {asunto}", "activa": True},
    {"de_fabrica": "canal-inteligencia-alertas", "evento": "normas.alerta", "nombre": "Contar en «Inteligencia · Alertas normativas» cada alerta",
     # Apagada de fábrica: Yachay ya publica en ese tema el aviso agrupado por gravedad que Edison pidió el 2026-11-09
     # (yachay/alertas.py::sincronizar); encenderla lo contaría dos veces.
     "condicion": {}, "accion": "publicar", "destino": "canal:inteligencia", "texto": "Alerta normativa: {documento}", "activa": False},
    {"de_fabrica": "canal-normas-del-dia", "evento": "normas.peruano", "nombre": "Contar en «Inteligencia · Normas del día» lo de El Peruano",
     "condicion": {}, "accion": "publicar", "destino": "canal:normas-del-dia", "texto": "El Peruano: {titulo}", "activa": True},
    {"de_fabrica": "canal-congreso-proyectos", "evento": "normas.congreso", "nombre": "Contar en «Inteligencia · Proyectos en el Congreso» cada cambio",
     "condicion": {}, "accion": "publicar", "destino": "canal:congreso-proyectos", "texto": "{numero}: {estado}", "activa": True},
    {"de_fabrica": "canal-cuadernos", "evento": "cuaderno.nota_publicada", "nombre": "Contar en «Cuadernos de investigación» cada nota publicada",
     "condicion": {}, "accion": "publicar", "destino": "canal:cuadernos", "texto": "Cuaderno: {titulo}", "activa": True},
    {"de_fabrica": "canal-fotos-oficiales", "evento": "foto.oficial", "nombre": "Contar en «Fotos y videos · Oficiales» cada foto lista para publicar",
     "condicion": {}, "accion": "publicar", "destino": "canal:fotos-oficiales", "texto": "Foto oficial: {titulo}", "activa": True},
    {"de_fabrica": "canal-general-avisos", "evento": "anuncio.publicado", "nombre": "Contar en «General» cada aviso de la entidad",
     "condicion": {}, "accion": "publicar", "destino": "canal:general", "texto": "Aviso: {texto}", "activa": True},
    {"de_fabrica": "canal-qillqa-novedades", "evento": "qillqa.novedades", "nombre": "Contar en «Qillqa · Novedades» lo nuevo de cada actualización",
     "condicion": {}, "accion": "publicar", "destino": "canal:qillqa-novedades", "texto": "Novedades de Qillqa ({version})", "activa": True},
]
# Los plazos vencidos, juntos (2026-11-23, Edison): un resumen por pasada de la Mesa de Partes, en el tema que antes era
# «Atendidos · Agendados» (la clave sigue, el nombre es «Notificaciones · Plazos»: su tema de Telegram no cambia).
FABRICA += [
    {"de_fabrica": "canal-notificaciones-vencidos", "evento": "entrada.vencidas",
     "nombre": "Juntar en «Notificaciones · Plazos» los recibidos que vencieron sin respuesta", "condicion": {}, "accion": "publicar",
     "destino": "canal:atendidos-agendados", "texto": "Vencieron sin respuesta: {n}", "activa": True},
    # Y cuando son POCOS, cada uno por separado (2026-12-03, Edison: «si son menos de 5 sería bueno que mande por separado
    # con sus documentos adjuntos»): la Mesa de Partes pone `aparte` en «si» y solo entonces esta regla publica, así que
    # las dos nunca cuentan lo mismo dos veces. Va al mismo tema, con la ficha entera del recibido y sus archivos.
    {"de_fabrica": "canal-notificaciones-vencido-solo", "evento": "entrada.vencida",
     "nombre": "Avisar en «Notificaciones · Plazos» cada recibido vencido, cuando son menos de 5", "condicion": {"aparte": "si"},
     "accion": "publicar", "destino": "canal:atendidos-agendados", "texto": "Venció sin respuesta: «{asunto}» (plazo {plazo})",
     "activa": True},
]
# Lo que está POR vencer, cuando son pocos (2026-12-03, Edison: la misma lógica que los vencidos): cada recibido en su
# aviso, en el mismo tema donde sale la lista de la mañana. Lo emite Minka solo cuando son menos de cinco, así que no hace
# falta condición: si el evento existe, es porque va separado.
FABRICA += [
    {"de_fabrica": "canal-plazos-por-vencer-solo", "evento": "entrada.por_vencer",
     "nombre": "Avisar en «Plazos» cada recibido por vencer, cuando son menos de 5", "condicion": {}, "accion": "publicar",
     "destino": "canal:plazos", "texto": "Por vencer: «{asunto}» (plazo {plazo})", "activa": True},
]
# Lo que llega de afuera (prompt 27, esquema `aporte-externo`), al tema de su clase; la solicitud de reunión que ya entró a
# la Agenda la cuenta la Agenda («evento.solicitado»), así que aquí solo la que no traía fecha.
FABRICA += [
    {"de_fabrica": f"canal-aporte-{clase}", "evento": "aporte.registrado", "nombre": f"Contar en «{nombre}» cada aporte de afuera ({clase.replace('_', ' ')})",
     "condicion": {"clase": clase, **({"agendado": "no"} if clase == "solicitud_reunion" else {})}, "accion": "publicar",
     "destino": f"canal:{tema}", "texto": "Aporte: {titulo}", "activa": True}
    for clase, tema, nombre in (
        ("denuncia", "denuncias", "Denuncias y fiscalización"),
        ("pedido_ciudadano", "atencion", "Atención ciudadana"), ("acceso_informacion", "atencion", "Atención ciudadana"),
        ("solicitud_reunion", "solicitudes-reunion", "Solicitudes de reunión"),
        ("pedido_inversion", "inversion-cui", "Inversión pública y CUI"), ("presupuesto", "analisis-presupuestal", "Análisis presupuestal"),
        ("bancada", "bancada", "Bancada"), ("grupo_parlamentario", "grupo-parlamentario", "Grupo parlamentario"))
]
# Las noticias que se pegan en el chat (2026-11-14, prompt 30, esquema `noticia`; Edison: «que el bot ya reconozca a dónde debe
# mandar»): por su `ambito`, a uno de los DOS temas de noticias del grupo. «noticias-internacionales» se llama en el grupo
# «Noticias · Nacionales e internacionales» (lo nacional se juntó ahí; «noticias-nacionales» quedó archivado).
FABRICA += [
    {"de_fabrica": "canal-noticia-nacional-internacional", "evento": "noticia.registrada",
     "nombre": "Contar en «Noticias · Nacionales e internacionales» cada noticia nacional o internacional que se comparte",
     "condicion": {"ambito": ["nacional", "internacional"]}, "accion": "publicar", "destino": "canal:noticias-internacionales",
     "texto": "Noticia: {referencia}", "activa": True},
    {"de_fabrica": "canal-noticia-local-regional", "evento": "noticia.registrada",
     "nombre": "Contar en «Noticias · Locales y regionales» cada noticia local o regional que se comparte",
     "condicion": {"ambito": ["regional", "local"]}, "accion": "publicar", "destino": "canal:noticias",
     "texto": "Noticia: {referencia}", "activa": True},
]
# Los textos de fábrica de antes de la fuente en APA (2026-11-16): las reglas ya sembradas los conservan en la base, y una
# regla con el texto de fábrica de antes sigue siendo «de fábrica» (`avisos_chat.usa_redaccion`: sale con el formato del
# equipo, no con su plantilla).
TEXTOS_ANTERIORES: dict[str, tuple[str, ...]] = {
    "canal-prensa": ("Pieza ({clase}): {titular} · {fuente} · sugerido: {accion_sugerida}",),
    "canal-noticias": ("Noticia: {titular} · {fuente}",),
    "canal-noticias-nacionales": ("Noticia: {titular} · {fuente}",),
    "canal-noticias-internacionales": ("Noticia: {titular} · {fuente}",),
    "canal-prensa-medios": ("{titular} · {fuente}",),
    "canal-noticia-nacional-internacional": ("Noticia: {titular} · {medio}",),
    "canal-noticia-local-regional": ("Noticia: {titular} · {medio}",),
}
# Lo que espera firma o envío, a la campana de quien lo pidió (2026-12-21, avisos por clase): los mismos hechos que mueven el
# tema «Por firmar y enviar». Nadie lo recibe hasta encenderlo en Mi perfil.
FABRICA += [
    {"de_fabrica": "aviso-por-firmar", "evento": "documento.numerado", "nombre": "Avisar cada documento por firmar a quien lo eligió en Mi perfil",
     "condicion": {}, "accion": "notificar", "destino": "piden_firma", "texto": "Por firmar {numero}: «{asunto}».", "activa": True},
    {"de_fabrica": "aviso-por-firmar-de-nuevo", "evento": "documento.estado", "nombre": "Avisar lo que volvió a esperar firma a quien lo eligió en Mi perfil",
     "condicion": {"estado": "APROBADO"}, "accion": "notificar", "destino": "piden_firma", "texto": "Por firmar otra vez {numero}: «{asunto}».", "activa": True},
    {"de_fabrica": "aviso-por-enviar", "evento": "documento.estado", "nombre": "Avisar cada documento firmado por enviar a quien lo eligió en Mi perfil",
     "condicion": {"estado": "FIRMADO"}, "accion": "notificar", "destino": "piden_firma", "texto": "Por enviar {numero}: «{asunto}».", "activa": True},
]
# Lo que SALE del tablero: el documento que vuelve a borrador o se archiva deja de verse en sus temas.
# Una actividad descartada: su aviso deja de verse en estos temas, sin mandar otro (2026-11-24).
SALEN_AL_DESCARTAR = ("agenda", "pleno", "comisiones", "representacion")
# Hechos de la Agenda tras los que Qillqa pone al día los demás mensajes que la nombran, después de publicar o retirar.
PONEN_AL_DIA = ("evento.reprogramado", "evento.estado", "evento.descartado")
SALEN_DEL_TABLERO = {"documento.estado": ("estado", ("BORRADOR", "ARCHIVADO"), "documentos")}


# --- puras ---------------------------------------------------------------------------------


def plantilla(texto: str, datos: dict) -> str:
    """«Nuevo recibido de {remitente}: «{asunto}» · plazo {plazo}» con los campos del evento. Los
    tramos separados por « · » cuyo campo venga vacío se quitan enteros (no queda «· plazo »); en el
    primer tramo un campo vacío deja « de :» limpio («Nuevo recibido: «…»»)."""
    def valor(m: re.Match) -> str:
        v = datos.get(m.group(1))
        return "" if v is None else str(v)

    tramos = []
    for i, tramo in enumerate((texto or "").split(" · ")):
        campos = re.findall(r"\{([a-z_]+)\}", tramo)
        if i > 0 and campos and all(datos.get(c) in (None, "", [], {}) for c in campos):
            continue
        s = re.sub(r"\{([a-z_]+)\}", valor, tramo)
        s = re.sub(r"\s+(de|del|por|para|en)\s*:", ":", s)       # «de :» → «:»
        s = re.sub(r"\s+(de|del|por|para|en)\s*$", "", s)        # «… de» colgando al final
        s = re.sub(r"«\s*»", "", s).replace("()", "")
        s = re.sub(r"\s+([.,;:])", r"\1", s)                     # «Alguien .» → «Alguien.»
        s = re.sub(r"\s{2,}", " ", s).strip()
        if s:
            tramos.append(s)
    return " · ".join(tramos).strip(" ·")


def cumple(condicion: dict | None, datos: dict) -> bool:
    """La condición es un mapa {campo: valor | [valores]}; vacía = siempre. Se compara sin
    tildes ni mayúsculas."""
    from app.servicios.lectura import normalizar

    for campo, esperado in (condicion or {}).items():
        actual = normalizar(str(datos.get(campo) if datos.get(campo) is not None else ""))
        opciones = esperado if isinstance(esperado, list) else [esperado]
        if actual not in {normalizar(str(o)) for o in opciones}:
            return False
    return True


def clave_de(nombre: str, entidad: str, sufijo: str = "") -> str:
    """`entrada:12:registrada` o `documento:95:estado:ENVIADO`."""
    base = f"{entidad}:{nombre.split('.', 1)[1] if '.' in nombre else nombre}"
    return (base + (f":{sufijo}" if sufijo else ""))[:160]


def destino_valido(destino: str) -> bool:
    d = (destino or "").strip()
    return d in DESTINOS_FIJOS or (d.startswith("rol:") and d[4:] in ROLES) or bool(re.match(r"^usuario:\d{1,9}$", d)) or d.startswith("canal:")


# --- destinatarios y acciones ----------------------------------------------------------------


async def destinatarios(sesion: AsyncSession, destino: str, datos: dict, emitido_por: int | None) -> set[int]:
    d = (destino or "").strip()
    ids: set[int] = set()
    if d == "responsable":
        if datos.get("responsable_id"):
            ids.add(int(datos["responsable_id"]))
    elif d == "autor":
        if datos.get("autor_id") or emitido_por:
            ids.add(int(datos.get("autor_id") or emitido_por))
    elif d == "equipo":
        ids |= set((await sesion.execute(select(Usuario.id).where(Usuario.activo.is_(True), Usuario.rol != "invitado"))).scalars().all())
    elif d == "administradores":
        ids |= set((await sesion.execute(select(Usuario.id).where(Usuario.activo.is_(True), Usuario.rol == "administrador"))).scalars().all())
    elif d == "piden_firma":
        from app.servicios import clases_aviso

        ids |= await clases_aviso.quienes_piden(sesion, "firma")
    elif d.startswith("rol:"):
        ids |= set((await sesion.execute(select(Usuario.id).where(Usuario.activo.is_(True), Usuario.rol == d[4:]))).scalars().all())
    elif d.startswith("usuario:"):
        ids.add(int(d[8:]))
    return ids


async def _aplicar(sesion: AsyncSession, regla: ReglaEvento, ev: EventoSistema) -> str:
    from app.servicios import notificaciones

    from app.servicios.redaccion_chat import con_referencia

    # La fuente de prensa, en APA en `referencia` (2026-11-16).
    texto = plantilla(regla.texto, con_referencia(ev.nombre, ev.datos)) or VOCABULARIO.get(ev.nombre, {}).get("que", ev.nombre)
    if regla.accion not in ("telegram", "publicar") and (ev.datos or {}).get("solo_chat"):
        # «Volver a enviar a Telegram» (2026-11-17): solo el aviso del chat; la campana y las tareas ya se hicieron.
        return f"{regla.accion}→(solo el chat)"
    if regla.accion in ("telegram", "publicar") and (ev.datos or {}).get("sin_aviso_chat"):
        # El administrador lo envió sin avisar (2026-11-17, Gestión documental): ni chat ni Telegram; las demás reglas
        # (notificar, tareas) siguen. Gestión documental solo lo acepta de un administrador.
        return f"{regla.accion}→(sin aviso, por el administrador)"
    if regla.accion == "notificar":
        ids = await destinatarios(sesion, regla.destino, ev.datos, ev.emitido_por)
        for uid in ids:
            notificaciones.crear(sesion, uid, texto[:400], "firma" if regla.destino == "piden_firma" else "regla", destino=ev.entidad, evitar=ev.emitido_por)
        return f"notificar→{len(ids)}"
    # Un módulo apagado en Administración (2026-10-18) no recibe nada de las reglas.
    from app.servicios import modulos

    if regla.accion in ("tarea", "publicar"):
        mid = "tareas" if regla.accion == "tarea" else "chat"
        if not await modulos.activo(sesion, mid):
            return f"{regla.accion}→(módulo apagado)"
    if regla.accion == "tarea":
        # Por el contrato de Tareas y Agenda (fase 10.2b): idempotente por su clave, una entrega repetida no duplica.
        from tiqsi.modulo import opcional

        tareas = opcional("tareas.v1")
        if tareas is None:
            return "tarea→(sin Tareas y Agenda)"
        ids = await destinatarios(sesion, regla.destino, ev.datos, ev.emitido_por)
        responsable = next(iter(ids), None) or ev.emitido_por
        tid = await tareas.crear(texto[:300], descripcion=f"Creada por la regla «{regla.nombre}».", responsable_id=responsable,
                                 plazo=str(ev.datos["plazo"])[:10] if ev.datos.get("plazo") else None, origen="regla",
                                 externo_id=f"regla:{regla.id}:{ev.clave}", creado_por=ev.emitido_por,
                                 vinculos=[ev.entidad] if ev.entidad else None)
        return f"tarea→{tid}"
    if regla.accion == "telegram":
        # El puente de Telegram es del chat (Rimay R2): el texto lo compone Qillqa y lo envía el chat por su contrato.
        from tiqsi.modulo import opcional

        from app.servicios import redaccion_chat
        from app.servicios.avisos_chat import usa_redaccion

        conversaciones = opcional("conversaciones.v1")
        if conversaciones is None or not conversaciones.telegram_activo():
            return "telegram→(sin token)"
        if usa_redaccion(regla):  # el mismo mensaje que el chat, como se pegaba en el grupo
            texto = await redaccion_chat.componer(sesion, ev.nombre, ev.entidad, ev.datos) or texto
        ok = await conversaciones.telegram(texto)
        return "telegram→enviado" if ok else "telegram→falló"
    if regla.accion == "publicar":
        # Lo compone Qillqa y lo publica el chat tras el commit, por su contrato (servicios/avisos_chat.py, Rimay R1).
        from app.servicios import avisos_chat

        return await avisos_chat.publicar_por_regla(sesion, regla, ev)
    return "ninguna"


async def emitir(sesion: AsyncSession, nombre: str, entidad: str, datos: dict | None = None,
                 clave: str | None = None, usuario: Usuario | None = None, usuario_id: int | None = None) -> EventoSistema | None:
    """Registra el evento y aplica sus reglas. Sin commit. Devuelve None si la clave ya existía
    (idempotencia) o si el nombre no está en el vocabulario (se anota y no rompe al módulo)."""
    if nombre not in VOCABULARIO:
        log.warning("Evento desconocido «%s» (%s): no se emite.", nombre, entidad)
        return None
    clave = clave or clave_de(nombre, entidad)
    existe = (await sesion.execute(select(EventoSistema.id).where(EventoSistema.clave == clave))).first()
    if existe:
        return None
    ev = EventoSistema(nombre=nombre, entidad=entidad or "", datos=dict(datos or {}), clave=clave,
                       emitido_por=usuario.id if usuario else usuario_id, acciones=[])
    sesion.add(ev)
    await sesion.flush()
    reglas = (await sesion.execute(
        select(ReglaEvento).where(ReglaEvento.evento == nombre, ReglaEvento.activa.is_(True)).order_by(ReglaEvento.id)
    )).scalars().all()
    hechas: list[str] = []
    for r in reglas:
        if not cumple(r.condicion, ev.datos):
            continue
        try:
            hechas.append(f"{r.id}:{await _aplicar(sesion, r, ev)}")
        except Exception as e:  # noqa: BLE001  una regla rota no tumba al módulo
            log.exception("Regla %s sobre %s falló", r.id, clave)
            hechas.append(f"{r.id}:error:{type(e).__name__}")
    sale = SALEN_DEL_TABLERO.get(nombre)
    if sale and str(ev.datos.get(sale[0]) or "") in sale[1] and ev.entidad:
        from app.servicios import avisos_chat

        hechas.append(await avisos_chat.retirar_del_tablero(sesion, ev.entidad, sale[2]))
    ev.acciones = hechas
    ev.procesado_en = datetime.now(timezone.utc)
    return ev


async def emitir_seguro(sesion: AsyncSession, nombre: str, entidad: str, datos: dict | None = None,
                        clave: str | None = None, usuario: Usuario | None = None, usuario_id: int | None = None) -> None:
    """`emitir` en un punto de guardado propio: un fallo se anota y nunca impide la operación del módulo."""
    try:
        async with sesion.begin_nested():
            await emitir(sesion, nombre, entidad, datos, clave, usuario, usuario_id)
    except Exception:  # noqa: BLE001
        log.exception("No se pudo emitir %s para %s", nombre, entidad)
    # Lo vinculado se actualiza con la entidad (2026-10-12, «como en Excel»): las copias que el
    # sistema guarda fuera de lo oficial (el título de un evento detectado) toman el valor vigente.
    if nombre in PROPAGAN:
        from app.servicios import etiquetas

        await etiquetas.propagar(sesion, entidad)


async def desde_bus(evento) -> None:
    """Lo que un módulo aislado cuenta por su bandeja de salida (Tareas y Agenda: «tarea.asignada», «evento.creado»,
    «evento.recordatorio», «agenda.programacion_diaria»; fase 10.2b, 2026-10-20) entra aquí como un evento del sistema
    y se le aplican sus reglas, como cuando el módulo llamaba a `emitir` en su transacción. Lo que Qillqa misma reparte
    (origen «qillqa») ya pasó por aquí: no se repite. La clave hace que una segunda entrega no haga nada; un fallo se
    propaga para que el repartidor lo reintente."""
    if evento.origen == "qillqa":
        return
    from app.db import SesionAsincrona

    d = evento.datos or {}
    async with SesionAsincrona() as sesion:
        ev = await emitir(sesion, evento.tipo, str(d.get("entidad") or ""), d.get("datos") or {},
                          clave=d.get("clave") or None, usuario_id=d.get("usuario_id"))
        if ev is not None:
            # Ya está en el bus (lo puso el módulo): la bandeja de Qillqa no lo reparte otra vez (Punku P1b: Tareas y
            # Agenda escucha «entrada.registrada» y lo recibiría dos veces).
            ev.repartido_en = datetime.now(timezone.utc)
            if evento.tipo == "evento.descartado" and ev.entidad:
                from app.servicios import avisos_chat

                ev.acciones = [*(ev.acciones or []), *[await avisos_chat.retirar_del_tablero(sesion, ev.entidad, f) for f in SALEN_AL_DESCARTAR]]
            if evento.tipo == "evento.creado":
                # Una actividad nueva de hoy entra también a la programación ya publicada (2026-12-16, Edison).
                from app.servicios import avisos_chat

                await avisos_chat.refrescar_programacion(sesion)
            if evento.tipo in PONEN_AL_DIA:
                # Lo demás que la nombra en el chat, al día, DESPUÉS de publicar el aviso nuevo en la misma bandeja: el chat
                # ya retiró el anterior y no lo edita (2026-11-24). Sin regla encendida, el aviso de siempre se edita.
                from app.servicios import etiquetas

                await etiquetas.propagar(sesion, ev.entidad)
        await sesion.commit()


async def desde_qillqasqa(evento) -> None:
    """Lo que Gestión documental, Proyectos de ley y la Semana cuentan por su bandeja (Qillqasqa Q4a, 2026-10-21) entra
    aquí como un evento del sistema: sus reglas y, si cambia lo que se muestra de la entidad (PROPAGAN), los mensajes
    del chat que la presentan. Viaja como los eventos del sistema ({…datos, entidad, emitido_por, clave}). Ya está en
    el bus: la bandeja de Qillqa no lo reparte otra vez. La clave hace que una segunda entrega no haga nada."""
    if evento.origen != "qillqasqa":
        return
    from app.db import SesionAsincrona

    d = dict(evento.datos or {})
    entidad, quien, clave = str(d.pop("entidad", "") or ""), d.pop("emitido_por", None), d.pop("clave", None)
    async with SesionAsincrona() as sesion:
        ev = await emitir(sesion, evento.tipo, entidad, d, clave=clave or None, usuario_id=quien)
        if ev is not None:
            ev.repartido_en = datetime.now(timezone.utc)
            if evento.tipo == "documento.cargo":
                from app.servicios import avisos_chat

                await avisos_chat.republicar_con_el_cargo(sesion, ev)
            if evento.tipo in PROPAGAN:
                from app.servicios import etiquetas

                await etiquetas.propagar(sesion, entidad)
        await sesion.commit()


# Las reglas de «Agenda» que llevaban lo de la Semana (2026-12-11).
REGLAS_DE_AGENDA_CON_SEMANA = ("canal-agenda", "canal-agenda-recordatorio", "canal-agenda-reprogramado", "canal-agenda-estado")
AJUSTE_SEMANA = "reglas_semana_a_su_tema_2026_12_11"


def cambios_de_la_semana(reglas) -> dict[int, dict]:
    """{id de la regla: su condición nueva} de las reglas de «Agenda» que siguen con los tipos de fábrica de antes (con
    la Semana): la misma condición sin ella. Lo que alguien cambió (otros tipos, otro destino, apagada) se respeta. Pura."""
    from app.servicios.lectura import normalizar

    antes = sorted(normalizar(t) for t in TIPOS_DE_AGENDA_CON_SEMANA)
    salida: dict[int, dict] = {}
    for r in reglas:
        condicion = dict(r.condicion or {})
        tipos = condicion.get("tipo")
        if r.de_fabrica not in REGLAS_DE_AGENDA_CON_SEMANA or r.destino != "canal:agenda" or not isinstance(tipos, list):
            continue
        if sorted(normalizar(str(t)) for t in tipos) != antes:
            continue
        salida[r.id] = {**condicion, "tipo": list(TIPOS_DE_AGENDA)}
    return salida


async def reglas_de_la_semana(sesion: AsyncSession) -> int:
    """UNA VEZ (ajuste `reglas_semana_a_su_tema_2026_12_11`): aplica `cambios_de_la_semana`, para que lo de la Semana no
    salga a la vez en «Agenda» y en su tema. Commit propio. → cuántas cambió."""
    if await sesion.get(Ajuste, {"despacho_id": 1, "clave": AJUSTE_SEMANA}):
        return 0
    reglas = list((await sesion.execute(select(ReglaEvento).where(ReglaEvento.de_fabrica.in_(REGLAS_DE_AGENDA_CON_SEMANA)))).scalars())
    cambios = cambios_de_la_semana(reglas)
    for r in reglas:
        if r.id in cambios:
            r.condicion = cambios[r.id]
    sesion.add(Ajuste(despacho_id=1, clave=AJUSTE_SEMANA, valor={"reglas": sorted(r.de_fabrica for r in reglas if r.id in cambios)}))
    await sesion.commit()
    if cambios:
        log.info("Semana de representación: %s reglas de «Agenda» dejan sus actividades a su tema.", len(cambios))
    return len(cambios)


async def sembrar_fabrica(sesion: AsyncSession) -> int:
    """Crea las reglas de fábrica que aún no se sembraron (marca por clave en `ajustes`)."""
    fila = await sesion.get(Ajuste, {"despacho_id": 1, "clave": "reglas_evento_fabrica"})
    sembradas = set((fila.valor or {}).get("claves", [])) if fila else set()
    nuevas = 0
    for r in FABRICA:
        if r["de_fabrica"] in sembradas:
            continue
        sesion.add(ReglaEvento(**r))
        sembradas.add(r["de_fabrica"])
        nuevas += 1
    if nuevas:
        if fila:
            fila.valor = {"claves": sorted(sembradas)}
        else:
            sesion.add(Ajuste(despacho_id=1, clave="reglas_evento_fabrica", valor={"claves": sorted(sembradas)}))
        await sesion.commit()
        log.info("Reglas de fábrica sembradas: %s", nuevas)
    # Una vez (2026-11-24): la regla de la solicitud movida, que nació encendida esa tarde, se apaga.
    if await sesion.get(Ajuste, {"despacho_id": 1, "clave": "reglas_solicitud_movida_2026_11_24"}) is None:
        for r in (await sesion.execute(select(ReglaEvento).where(ReglaEvento.de_fabrica == "canal-solicitudes-reprogramado"))).scalars():
            r.activa = False
        sesion.add(Ajuste(despacho_id=1, clave="reglas_solicitud_movida_2026_11_24", valor={"apagada": True}))
        await sesion.commit()
    # Una vez (2026-12-11): las reglas de «Agenda» ya sembradas dejan lo de la Semana a su tema.
    try:
        await reglas_de_la_semana(sesion)
    except Exception:  # noqa: BLE001  un fallo aquí no impide arrancar
        log.exception("No se pudieron llevar a su tema las reglas de la Semana")
        await sesion.rollback()
    # Una vez (2026-11-23): lo agendado, solo en «Agenda»; los vencidos, en un resumen (avisos_chat.reglas_de_plazos).
    from app.servicios import avisos_chat

    try:
        await avisos_chat.reglas_de_plazos(sesion)
    except Exception:  # noqa: BLE001  un fallo aquí no impide arrancar
        log.exception("No se pudieron ordenar las reglas de los plazos")
        await sesion.rollback()
    return nuevas
