"""backend/app/servicios/registro_chat.py — LO QUE EL CHAT REGISTRA EN QILLQA (fase 10.2b, Rimay R1b, 2026-10-20).

El chat (proyecto Rimay) guarda los mensajes y sus archivos; QUÉ se reconoce en ellos y DÓNDE entra es de Qillqa:
los formatos de los prompts pegados (`servicios/pegado`), las rutas de sus módulos, Mesa de Partes, la Mediateca, la
Agenda, Prensa y el seguimiento. El chat lo pide por «registro.v1»:

- `reconocer_mensaje(texto, mensaje_id, con_pdf)`: si el texto trae un bloque `tipo: …`, la contestación del sistema
  {texto, acciones} («Reconocí un formato…» y sus botones «Registrar» / «Abrir y revisar»); None si no trae;
- `bloque_recibido(texto)`: ¿trae un bloque `documento-recibido` válido? (sus imágenes son el documento);
- `ofrecer_archivo(nombre, con_bloque_recibido)`: qué ofrecer con un archivo subido (Mesa de Partes o la Mediateca);
- `registrar(...)`: «Registrar» el bloque de un mensaje en su módulo (con su constancia y el evento «chat.reconocido»);
- `actualizar_recibido(texto, usuario_id, confirmar)`: un bloque `documento-recibido` que dice a qué recibido YA
  REGISTRADO corrige (clave `recibido`) lo ACTUALIZA en su sitio en vez de crear otro (2026-12-07): sin `confirmar`
  devuelve el antes y el después campo por campo y no escribe nada; con `confirmar` lo aplica y lo deja anotado;
- `archivo(...)`: un archivo del chat entra por la puerta que le toca (Recibidos o la Mediateca);
- `clasificar(nombre, como_foto)` y `de_telegram(...)`: lo que trae el puente de Telegram del chat (Rimay R2).

Las dos últimas trabajan en su propia sesión y hacen commit; el chat cuenta después lo hecho en el canal.
Las reglas puras se prueban en tests/test_chat.py y test_chat_encuestas.py.
"""
from __future__ import annotations

import shutil
import tempfile
from pathlib import Path

from urllib.parse import quote

from app.servicios.contratos_plataforma import Superficie
from app.servicios.pegado import actualizar

# --- el chat reconoce un resultado de prompt pegado (2026-10-12, fase 9.3) ----------------------

RUTA_MODULO = {
    "documento-recibido": ("Mesa de Partes", "/recibidos?subir=1&pegar={mid}"),
    "agenda-actividades": ("Agenda", "/agenda?pegar={mid}"),
    "seguimiento-documento": ("Seguimiento", "/documentos?pegar={mid}"),
    "registro-representacion": ("Semana de representación", "/informes?pegar={mid}"),
    "proyecto-de-ley": ("Proyectos de ley", "/proyectos?pegar={mid}"),
    # La revisión con IA de un proyecto de ley (2026-12-21, prompt 36): se pega en «Revisar con IA» del proyecto; desde
    # aquí solo se lleva a la lista de proyectos para abrirlo.
    "revision-proyecto-de-ley": ("Proyectos de ley", "/proyectos"),
    # La del informe de la Semana (2026-12-28, prompt 38): se pega en «Revisar con IA» del informe.
    "revision-informe-semana": ("Semana de representación", "/informes"),
    "documento-administrativo": ("Nuevo documento", "/documentos?nuevo=1&pegar={mid}"),
    # La moción de orden del día (2026-10-26, prompt 21): la Bandeja crea el borrador del tipo `mocion` con el bloque.
    "mocion": ("Nueva moción", "/documentos?nuevo=1&pegar={mid}"),
    "pieza-de-prensa": ("Prensa", "/prensa?ver=noticias&pegar={mid}"),   # «Noticias» desde el 2026-12-16
    "plan-de-tareas": ("Tareas", "/tareas?pegar={mid}"),
    # Rendición de cuentas (2026-10-18): los comprobantes leídos de las fotos van a la rendición abierta.
    "comprobantes-gasto": ("Rendición de cuentas", "/rendiciones?pegar={mid}"),
    # La movilidad se pega dentro de la rendición (Movilidad → «Con ayuda de la IA»): el chat solo lleva a la lista.
    "movilidad-rendicion": ("Rendición de cuentas", "/rendiciones"),
    # Inteligencia Legislativa (Yachay Y3, 2026-10-28): lo que el asesor trae de su chat va a un cuaderno, con su verificador.
    "ayuda-memoria": ("Yachay", "/inteligencia/temas?pegar={mid}"),
    "analisis-proyecto-de-ley": ("Yachay", "/inteligencia/temas?pegar={mid}"),
    # Los estudios normativos (2026-10-29): las treinta y una miradas comparten el bloque `estudio-normativo`.
    "estudio-normativo": ("Yachay", "/inteligencia/temas?pegar={mid}"),
    # El estudio de un documento que no es norma (2026-11-03, prompts de 06 legislativo/documentos): como el normativo.
    "estudio-documental": ("Yachay", "/inteligencia/temas?pegar={mid}"),
    "estudio-de-obra": ("Yachay", "/inteligencia/temas?pegar={mid}"),   # el estudio de una obra por partes (2026-11-16)
    # La idea de ley (2026-11-15, prompt 31): Ideas de ley abre «Nueva idea» en el paso de pegar con el mensaje.
    "idea-de-ley": ("Yachay › Diagnósticos", "/inteligencia/ideas?pegar={mid}"),
    "piezas-del-taller": ("Yachay › Taller", "/inteligencia/taller"),
    # El mapa de conocimiento (2026-12-31): lo estudiado en un cuaderno de fuentes; la pantalla lo abre ya leído.
    "mapa-de-conocimiento": ("Yachay › Mapas", "/inteligencia/conocimiento?pegar={mid}"),
    # Un escrito entero (2026-12-21, prompt 08 de 03 escritura): se pega en el Taller, «Nuevo trabajo» → un escrito → «Con
    # ayuda de la IA»; desde aquí solo se lleva a «Nuevo trabajo».
    "escrito": ("Yachay › Taller", "/inteligencia/taller?nuevo=1"),
    # El texto de una norma corregido del OCR (2026-11-15, prompt 32): se pega en la ficha de su norma («Corregir el
    # texto»); desde aquí solo se lleva a Normas para abrirla.
    "texto-de-norma": ("Yachay › Normas", "/inteligencia/normas"),
    # Las láminas de una presentación (2026-11-16, prompt 08 de 04 presentaciones): se pegan en la presentación de su escrito
    # («Desde el documento» de una sección); desde aquí solo se lleva a los escritos.
    "laminas": ("Yachay › Escritos", "/inteligencia/informes"),
    # La revisión académica de un escrito (2026-11-15, prompt 02 de escritura): se pega en «Revisar y entregar» del escrito;
    # desde aquí solo se lleva a la lista de los escritos para abrirlo.
    "revision-de-escrito": ("Yachay › Escritos", "/inteligencia/informes"),
    # El mensaje de envío (2026-10-31, prompt 24): se pega en la ventana «Enviar» del documento, no en el chat; desde
    # aquí solo se lleva a la Bandeja para abrir el documento.
    "mensaje-envio": ("Gestión documental › Enviar", "/documentos"),
    # El proyecto de ley recibido (2026-11-03, prompt 25): se pega en el recibido que lo trae («Proyecto de ley» de su
    # ficha); desde aquí solo se lleva a la Mesa de Partes para abrirlo.
    "proyecto-ley-recibido": ("Mesa de Partes › Proyecto de ley", "/recibidos"),
    # El seguimiento de un recibido (2026-11-13, prompt 29): se pega en la pestaña Seguimiento del recibido; desde aquí
    # solo se lleva a la Mesa de Partes para abrirlo.
    "seguimiento-recibido": ("Mesa de Partes › Seguimiento", "/recibidos"),
    # El análisis documental especializado (2026-11-07, prompt 26): se pega en «Análisis» del recibido que analiza; desde
    # aquí, a los casos de la Mesa de Partes.
    "analisis-documental": ("Mesa de Partes › Análisis", "/recibidos?vista=casos"),
    # Lo que llega de afuera sin ser documento ni prensa (2026-11-09, prompt 27): se registra aquí mismo, en el chat.
    "aporte-externo": ("Chat", "/chat"),
    # La noticia o el comunicado que se comparte (2026-11-14, prompt 30): se registra aquí mismo y va al tema de su ámbito.
    "noticia": ("Noticias", "/chat"),
}
# Adónde lleva un bloque que CORRIGE un recibido ya registrado (2026-12-07): a su ficha de la Mesa de Partes, con el
# mensaje para pegar y el recibido que el bloque nombra.
RUTA_CORREGIR = "/recibidos?pegar={mid}&corrige={ident}"

# Lo que el chat puede registrar solo (sin abrir el módulo), con un toque en «Registrar».
REGISTRABLES = ("agenda-actividades", "pieza-de-prensa", "seguimiento-documento", "documento-recibido", "aporte-externo", "noticia")
# Lo que se registra revisándolo en un diálogo DENTRO del chat (fase 9.6): el plan de tareas pide casar
# responsables y plazos antes de crear, así que «Registrar en Tareas» abre «Pegar tareas» con el texto
# del mensaje (`componentes/tareas/DialogoPegarTareas.tsx`) en vez de crear a ciegas.
EN_EL_CHAT = {"plan-de-tareas": "pegar_tareas"}


def reconocer(texto: str):
    """La Lectura si el texto trae un bloque `tipo: …` válido; None si no hay bloque. Un bloque
    con errores devuelve la Lectura con `errores` (para decirlo en el chat)."""
    from app.servicios import pegado

    bloque, _ = pegado.extraer_bloque(texto)
    if not bloque:
        return None
    return pegado.interpretar(texto)


def respuesta_reconocido(lectura, mensaje_id: int, con_pdf: bool) -> tuple[str, list[dict]]:
    """Texto y acciones del mensaje del sistema que contesta a un bloque pegado."""
    if not lectura.valido:
        return ("No pude leer el bloque: " + (lectura.errores[0] if lectura.errores else "formato desconocido"), [])
    modulo, ruta = RUTA_MODULO.get(lectura.tipo, (lectura.esquema.titulo if lectura.esquema else lectura.tipo, ""))
    v = lectura.valores
    resumen = ""
    if lectura.tipo == "agenda-actividades":
        n = len(v.get("actividades") or [])
        resumen = f"{n} actividad(es): " + "; ".join(str(a.get("titulo") or "")[:50] for a in (v.get("actividades") or [])[:3])
    elif lectura.tipo == "registro-representacion":
        resumen = f"{len(v.get('actividades') or [])} actividad(es) y {len(v.get('pedidos') or [])} pedido(s)"
    elif lectura.tipo == "plan-de-tareas":
        tareas = v.get("tareas") or []
        resumen = f"{len(tareas)} tarea(s): " + "; ".join(str(t.get("titulo") or "")[:50] for t in tareas[:3]) if tareas else ""
    else:
        resumen = str(v.get("titular") or v.get("asunto") or v.get("titulo") or v.get("documento") or "")[:90]
    texto = f"Reconocí un formato «{lectura.esquema.titulo if lectura.esquema else lectura.tipo}»" + (f": {resumen}." if resumen else ".")
    acciones: list[dict] = []
    if lectura.tipo in EN_EL_CHAT:
        # Una sola acción: revisar y registrar en el mismo chat (no además «Abrir en … y revisar»).
        return texto, [{"texto": f"Registrar en {modulo}", "accion": EN_EL_CHAT[lectura.tipo], "mensaje_id": mensaje_id}]
    # Un resultado que CORRIGE un recibido ya registrado (2026-12-07, clave `recibido`): no se registra desde el chat,
    # porque no hay nada que crear. Se dice a cuál corrige y se lleva a su ficha, donde se ve el antes y el después y
    # una persona lo confirma; el número de registro, el trámite y los vínculos no se tocan nunca.
    corrige = actualizar.identificador(v, lectura.tipo)
    if corrige:
        texto = (f"Reconocí un formato «{lectura.esquema.titulo if lectura.esquema else lectura.tipo}» que CORRIGE"
                 f" el recibido {corrige}" + (f": {resumen}." if resumen else ".")
                 + " No voy a registrarlo otra vez: ábralo para ver qué cambiaría y confirmarlo.")
        return texto, [{"texto": f"Revisar el cambio en {corrige}", "ruta": RUTA_CORREGIR.format(mid=mensaje_id, ident=quote(corrige))}]
    if lectura.tipo in REGISTRABLES and (lectura.tipo != "documento-recibido" or con_pdf):
        acciones.append({"texto": f"Registrar en {modulo}", "accion": "registrar", "mensaje_id": mensaje_id})
    elif lectura.tipo == "documento-recibido":
        texto += " Adjunte el PDF o la foto del documento en este mismo mensaje para registrarlo desde aquí."
    if ruta:
        acciones.append({"texto": f"Abrir en {modulo} y revisar", "ruta": ruta.format(mid=mensaje_id)})
    return texto, acciones


def trae_bloque_recibido(texto: str | None) -> bool:
    """¿El texto del mensaje trae un bloque `documento-recibido` válido? (sus imágenes son el documento)."""
    le = reconocer(texto or "")
    return bool(le is not None and le.valido and le.tipo == "documento-recibido")


def ofrecer_archivo(nombre: str, con_bloque_recibido: bool = False) -> list[dict]:
    """Qué ofrece el sistema con un archivo subido: registrarlo en Recibidos (documento) o en la Mediateca (foto o
    video). Una IMAGEN del chat es conversación (2026-10-18, Edison: «al enviar una imagen el chat dice que debe
    registrarse en Mesa de Partes»): se ofrece guardarla en la Mediateca, como cualquier foto. Solo cuenta como
    documento recibido cuando el mensaje trae el bloque `documento-recibido`: ahí la foto ES el documento escaneado.
    Un PDF o un Word siempre son documento. (La nota de voz se queda en el chat: la descarta el chat.)"""
    from app.servicios.ingreso import clasificar

    clase = clasificar(nombre, como_foto=not con_bloque_recibido)
    if clase == "" and not con_bloque_recibido:
        clase = clasificar(nombre, como_foto=False)   # .pdf, .docx…: documento aunque la imagen no lo sea
        if clase == "foto":
            clase = ""
    if clase == "recibido":
        return [{"texto": "Registrar en Mesa de Partes", "accion": "archivo_a_recibidos"}]
    if clase == "foto":
        return [{"texto": "Guardar en la Mediateca", "accion": "archivo_a_mediateca"}]
    return []


def reconocer_mensaje(texto: str, mensaje_id: int, con_pdf: bool) -> dict | None:
    """La contestación del sistema a un bloque pegado: {texto, acciones}; None si el texto no trae bloque."""
    le = reconocer(texto or "")
    if le is None:
        return None
    respuesta, acciones = respuesta_reconocido(le, mensaje_id, con_pdf)
    return {"texto": respuesta, "acciones": acciones}


def _copia(ruta: str, nombre: str) -> Path:
    copia = Path(tempfile.mkdtemp(prefix="qillqa-chat-")) / nombre
    shutil.copy(ruta, copia)
    return copia


async def registrar(texto_mensaje: str, archivos: list[dict], usuario_id: int, mensaje_id: int, canal: str) -> dict:
    """Registra en el módulo lo que el bloque del mensaje trae (los tipos REGISTRABLES), con la constancia del pegado y
    el evento «chat.reconocido». `archivos`: los del mensaje, [{nombre, ruta}] (ruta None si ya no está). → {texto
    para el chat, entidad creada}. Lanza ValueError con el motivo si no se puede. Su propia sesión; hace commit."""
    from app.db import SesionAsincrona
    from app.modelos import Pegado, Usuario
    from app.servicios import eventos_sistema

    le = reconocer(texto_mensaje)
    if le is None or not le.valido:
        raise ValueError("El mensaje no trae un bloque válido.")
    if le.tipo not in REGISTRABLES:
        raise ValueError("Ese formato se registra desde su módulo («Abrir y revisar»).")
    async with SesionAsincrona() as sesion:
        usuario = await sesion.get(Usuario, usuario_id)
        if usuario is None:
            raise ValueError("La cuenta no existe.")
        pegado = Pegado(usuario_id=usuario.id, tipo=le.tipo, version=le.version or 1, fuente=le.fuente, texto=texto_mensaje,
                        campos_propuestos=le.valores, campos_aplicados={}, rechazados=[], entidad="")
        sesion.add(pegado)
        await sesion.flush()
        v = le.valores
        texto, entidad = "", ""
        if le.tipo == "agenda-actividades":
            # Las agenda Tareas y Agenda, por su contrato (fase 10.2b): lo ya agendado no se repite y lo nuevo se cuenta en el
            # tema «Agenda» como lo agendado desde la Agenda.
            from tiqsi.modulo import opcional

            agenda = opcional("agenda.v1")
            if agenda is None:
                raise ValueError("La Agenda no está disponible.")
            hecho = await agenda.registrar_actividades(v.get("actividades") or [], usuario.id)
            creados, existentes = hecho["creados"], hecho["existentes"]
            entidad = f"evento:{creados[0]['id']}" if creados else ""
            pendientes = sum(1 for e in creados if e["estado"] == "propuesto")
            texto = (f"Agendé {len(creados)} actividad(es)" if creados else "No agendé nada") + (f" ({pendientes} por confirmar)" if pendientes else "") \
                + (f"; {len(existentes)} ya estaba(n): {', '.join(existentes)[:120]}" if existentes else "") \
                + texto_cambios_agenda(hecho) + "."
            actualizados = [a["id"] for a in hecho.get("actualizados") or []]
            entidad = entidad or (f"evento:{actualizados[0]}" if actualizados else "")
            pegado.campos_aplicados = {"eventos": [e["id"] for e in creados], **({"actualizados": actualizados} if actualizados else {})}
        elif le.tipo == "pieza-de-prensa":
            # Las piezas de prensa son del editor de piezas (Awana E4b): por «piezas.v1», que la cuenta a las reglas
            # («prensa.pieza_registrada») por su bandeja.
            from tiqsi.modulo import opcional

            piezas = opcional("piezas.v1")
            if piezas is None:
                raise ValueError("Las piezas de prensa no están disponibles.")
            campos = {k: val for k, val in v.items() if k not in ("observaciones", "documento")}
            pieza = await piezas.registrar(campos, usuario.id, origen="chat", pegado_id=pegado.id)
            entidad = f"pieza:{pieza['id']}"
            texto = f"Registré la pieza de prensa «{pieza['titular'][:80]}» ({pieza['clase'].replace('_', ' ')})."
            pegado.campos_aplicados = campos
        elif le.tipo == "seguimiento-documento":
            # El seguimiento es de Gestión documental: por «documentos.v1» (Qillqasqa Q3d), con su propia sesión.
            from tiqsi.modulo import opcional

            documentos = opcional("documentos.v1")
            if documentos is None:
                raise ValueError("La Gestión documental no está disponible.")
            hecho = await documentos.seguimiento_pegado(texto_mensaje, v.get("documento") or "", usuario.id)
            entidad = hecho["entidad"]
            texto = f"Seguimiento de {hecho['numero']}: {hecho['actuaciones']} actuación(es) por confirmar, {hecho['vinculadas']} respuesta(s) vinculada(s)" + (", tarea de revisión creada" if hecho.get("tarea_id") else "") + "."
            pegado.campos_aplicados = hecho["aplicados"]
        elif le.tipo == "aporte-externo":
            # Lo que llega de afuera (2026-11-09, prompt 27): consta como el pegado y su evento «aporte.registrado», que las
            # reglas publican en el tema de su clase; una solicitud de reunión con fecha entra además a la Agenda por confirmar.
            from tiqsi.modulo import opcional

            datos = {k: val for k, val in v.items() if val not in (None, "", [], {})}
            agendado = ""
            if datos.get("clase") == "solicitud_reunion" and datos.get("fecha_propuesta"):
                agenda = opcional("agenda.v1")
                inicio = str(datos["fecha_propuesta"]).strip().replace(" ", "T")
                if agenda is not None and len(inicio) >= 10:
                    hecho = await agenda.registrar_actividades([{
                        "titulo": str(datos.get("titulo") or "Solicitud de reunión"), "inicio": inicio, "tipo": "externa",
                        "descripcion": " ".join(str(datos.get(k) or "") for k in ("resumen", "pedido")).strip(),
                        "confirmacion": "por confirmar"}], usuario.id)
                    if hecho["creados"]:
                        entidad, agendado = f"evento:{hecho['creados'][0]['id']}", "si"
            datos["agendado"] = agendado or "no"
            entidad = entidad or f"pegado:{pegado.id}"
            await eventos_sistema.emitir_seguro(sesion, "aporte.registrado", entidad, datos, clave=f"aporte:{pegado.id}", usuario=usuario)
            texto = f"Registré el aporte «{str(datos.get('titulo') or '')[:80]}» ({str(datos.get('clase') or '').replace('_', ' ')})" \
                + (" y lo dejé en la Agenda por confirmar." if agendado else ".")
            pegado.campos_aplicados = datos
        elif le.tipo == "noticia":
            # Una noticia o un comunicado que se comparte (2026-11-14, prompt 30): consta como el pegado y su evento
            # «noticia.registrada», que las reglas publican en el tema de noticias de su `ambito`. El mismo enlace dos veces
            # no se publica dos veces (la clave del evento es la del enlace).
            from sqlalchemy import select

            from app.modelos import EventoSistema

            datos = datos_noticia(v)
            if datos.get("ambito") not in AMBITOS_NOTICIA:   # una opción desconocida llega como null: sin ella no hay tema
                raise ValueError("La noticia no dice su ámbito (internacional, nacional, regional o local): no sé a qué tema mandarla.")
            clave = clave_noticia(datos, pegado.id)
            if (await sesion.execute(select(EventoSistema.id).where(EventoSistema.clave == clave))).first():
                raise ValueError("Esa noticia ya se compartió (el mismo enlace).")
            entidad = f"pegado:{pegado.id}"
            await eventos_sistema.emitir_seguro(sesion, "noticia.registrada", entidad, datos, clave=clave, usuario=usuario)
            texto = f"Compartí la noticia «{str(datos.get('titular') or '')[:80]}» en su tema ({datos.get('ambito', '')})."
            pegado.campos_aplicados = datos
        elif le.tipo == "documento-recibido":
            from app.servicios import ingreso
            from app.servicios import pegado as svc_pegado
            from app.servicios.pegado.asignar import con_anexos

            pdf = next((a for a in archivos if ingreso.clasificar(a["nombre"]) == "recibido"), None)
            if pdf is None:
                raise ValueError("Adjunte el PDF o la foto del documento en el mensaje para registrarlo desde aquí.")
            if not pdf.get("ruta"):
                raise ValueError("El archivo del mensaje ya no está en el archivo documental.")
            copia = _copia(pdf["ruta"], pdf["nombre"])
            campos, anexos, _ = svc_pegado.asignar(le)
            campos = con_anexos(campos, anexos)
            eid, texto = await ingreso.a_recibidos(sesion, copia, pdf["nombre"], usuario, f"Llegó por el chat ({usuario.nombre_completo}).", campos)
            if eid is None:
                raise ValueError(texto)
            entidad = f"entrada:{eid}"
            pegado.campos_aplicados = campos
            # Lo que el documento cambia en una actividad que ya está en la Agenda (2026-11-11): se aplica si se sabe cuál es;
            # si dos pueden ser, se dice y se elige en la Mesa de Partes. Lo nuevo lo propone la Agenda como siempre.
            texto += await _cambio_de_agenda(v.get("agenda"), entidad, usuario.id)
        pegado.entidad = entidad
        await eventos_sistema.emitir_seguro(sesion, "chat.reconocido", entidad or f"mensaje:{mensaje_id}",
                                            {"tipo": le.tipo, "entidad": entidad, "canal": canal, "usuario_id": usuario.id},
                                            clave=f"chat:{mensaje_id}:registrado", usuario=usuario)
        await sesion.commit()
    return {"texto": texto, "entidad": entidad}


# --- un bloque que CORRIGE un recibido ya registrado (2026-12-07) -------------------------------------------------

async def actualizar_recibido(texto_mensaje: str, usuario_id: int, confirmar: bool = False,
                              de_donde: str = "un resultado de prompt pegado") -> dict:
    """Un bloque `documento-recibido` que dice a qué recibido YA REGISTRADO corrige (clave `recibido`) actualiza ESE
    recibido en vez de crear otro (2026-12-07, Edison: «actualizar la información de documentos recibidos con prompts
    para no eliminar un registro y subir de nuevo»). Dos pasos, y el primero no escribe nada:

    - sin `confirmar`: → {recibido, titulo, cambios (el antes y el después campo por campo), texto, sin_cambios,
      aplicado: False}. Nada se toca: es lo que la persona mira antes de decidir;
    - con `confirmar`: lo aplica por «recibidos.v1».`actualizar_por_pegado` (la misma puerta de la web al volver a
      pegar), deja la constancia en `pegados` y el evento «recibido.corregido_por_pegado». → lo mismo con
      `aplicado: True`.

    Lo que asignó el sistema (el número de registro, la serie, el estado del trámite, el expediente, los vínculos) no se
    toca nunca: si el bloque lo contradice se rechaza ENTERO con el motivo, sin aplicar nada a medias
    (`pegado/actualizar.INTOCABLES`). Un bloque que no cambia nada lo dice y no escribe.
    `ValueError` con el motivo en español si no se puede. Su propia sesión; hace commit solo al confirmar."""
    from app.db import SesionAsincrona
    from app.modelos import Pegado, Usuario
    from app.servicios import eventos_sistema
    from app.servicios import pegado as svc_pegado
    from app.servicios.pegado.asignar import con_anexos
    from tiqsi.modulo import opcional

    le = reconocer(texto_mensaje)
    if le is None or not le.valido:
        raise ValueError("El mensaje no trae un bloque válido.")
    if le.tipo != "documento-recibido":
        raise ValueError("Solo un resultado «documento recibido» corrige un recibido ya registrado.")
    ident = actualizar.identificador(le.valores, le.tipo)
    if not ident:
        raise ValueError("El bloque no dice a qué recibido corrige: añada la clave «recibido» con su número de registro "
                         "(REC-AAAA-NNNNN) o registre el documento como nuevo.")
    recibidos = opcional("recibidos.v1")
    if recibidos is None or "actualizar_por_pegado" not in dir(recibidos):
        raise ValueError("La Mesa de Partes de esta versión no sabe actualizar un recibido desde un resultado pegado.")
    como_registro = actualizar.como_registro(ident)
    hallada = await recibidos.buscar(registro=ident) if como_registro else await recibidos.buscar(documento=ident)
    if not hallada:
        raise ValueError(f"No encontré «{ident}» en la Mesa de Partes: revise el número o registre el documento como nuevo.")
    ficha = await recibidos.ficha_completa(hallada["id"])
    if not ficha:
        raise ValueError(f"No pude leer la ficha de «{ident}».")
    campos, anexos, _ = svc_pegado.asignar(le)
    campos = con_anexos(campos, anexos, ficha)
    plan = actualizar.plan(campos, ficha, le.esquema, ident, f"entrada:{ficha['id']}",
                           ficha.get("registro") or ident)
    if plan.conflictos:
        raise ValueError(actualizar.texto_plan(plan))
    salida = {"recibido": ficha["id"], "registro": ficha.get("registro") or "", "titulo": plan.titulo,
              "entidad": plan.entidad, "cambios": plan.filas, "sin_cambios": plan.sin_cambios,
              "aplicado": False, "texto": actualizar.texto_plan(plan)}
    if plan.sin_cambios or not confirmar:
        return salida
    await recibidos.actualizar_por_pegado(ficha["id"], plan.campos, usuario_id, pegado=None, de_donde=de_donde)
    async with SesionAsincrona() as sesion:
        usuario = await sesion.get(Usuario, usuario_id)
        if usuario is None:
            raise ValueError("La cuenta no existe.")
        constancia = Pegado(usuario_id=usuario.id, tipo=le.tipo, version=le.version or 1, fuente=le.fuente,
                            texto=texto_mensaje, campos_propuestos=campos, campos_aplicados=plan.campos,
                            rechazados=[], entidad=plan.entidad)
        sesion.add(constancia)
        await sesion.flush()
        await eventos_sistema.emitir_seguro(
            sesion, "recibido.corregido_por_pegado", plan.entidad,
            {"registro": salida["registro"], "campos": sorted(plan.campos), "de_donde": de_donde,
             "usuario_id": usuario.id},
            clave=f"recibido:{ficha['id']}:pegado:{constancia.id}", usuario=usuario)
        await sesion.commit()
    return {**salida, "aplicado": True, "texto": actualizar.texto_plan(plan, confirmado=True)}


AMBITOS_NOTICIA = ("internacional", "nacional", "regional", "local")


def datos_noticia(valores: dict) -> dict:
    """Lo que viaja en «noticia.registrada»: los valores del bloque `noticia` sin las dudas del modelo ni lo vacío. Pura."""
    return {k: val for k, val in (valores or {}).items() if k != "observaciones" and val not in (None, "", [], {})}


def clave_noticia(datos: dict, pegado_id: int) -> str:
    """La clave del evento de una noticia: la de su enlace (sin «www.», el esquema, la barra final ni lo que va tras «?» o
    «#», salvo en Facebook, donde «?story_fbid=…» es la nota), para que la misma no salga dos veces; sin enlace, la del
    pegado. Pura."""
    import hashlib
    import re

    enlace = str(datos.get("enlace") or "").strip().lower()
    if not enlace:
        return f"noticia:pegado:{pegado_id}"
    enlace = re.sub(r"^[a-z]+://", "", enlace)
    enlace = re.sub(r"^(www\.|m\.)", "", enlace)
    if "facebook.com" not in enlace:
        enlace = re.split(r"[?#]", enlace, maxsplit=1)[0]
    enlace = enlace.split("#", 1)[0].rstrip("/")
    return "noticia:" + hashlib.sha1(enlace.encode("utf-8")).hexdigest()[:20]


def texto_cambios_agenda(hecho: dict) -> str:
    """Lo que un bloque de actividades cambió en la Agenda (registrar_actividades, 2026-11-11), para el mensaje del chat:
    «; actualicé 1: Sesión… (Fecha: …)», «; 1 por elegir en la Agenda: …», «; 1 sin actividad que coincida: …». Pura."""
    partes = []
    actualizados = hecho.get("actualizados") or []
    if actualizados:
        partes.append(f"; actualicé {len(actualizados)}: " + ", ".join(
            f"{a['titulo'][:60]}" + (f" ({'; '.join(a.get('cambios') or [])[:90]})" if a.get("cambios") else "") for a in actualizados))
    if hecho.get("por_elegir"):
        partes.append(f"; {len(hecho['por_elegir'])} puede(n) ser más de una actividad, elíjala en la Agenda: {', '.join(hecho['por_elegir'])[:120]}")
    if hecho.get("sin_actividad"):
        partes.append(f"; {len(hecho['sin_actividad'])} sin actividad que coincida en la Agenda: {', '.join(hecho['sin_actividad'])[:120]}")
    return "".join(partes)


async def _cambio_de_agenda(actividad: dict | None, destino: str, usuario_id: int) -> str:
    """El bloque `agenda` de un recibido registrado desde el chat, aplicado a la actividad que ya está (por «agenda.v1»):
    → lo que hay que añadir al mensaje («» si no cambia nada que ya esté o si la Agenda no está). Un fallo no impide el
    registro: se dice."""
    from tiqsi.modulo import opcional

    agenda = opcional("agenda.v1")
    if not actividad or agenda is None or "aplicar_cambio" not in dir(agenda):
        return ""
    try:
        hecho = await agenda.aplicar_cambio(actividad, destino, usuario_id)
    except Exception as e:  # noqa: BLE001 — el recibido ya quedó; la Agenda se corrige desde la Mesa de Partes
        return f" No pude actualizar la Agenda ({str(e)[:120]}): hágalo desde la Mesa de Partes."
    return mensaje_cambio_agenda(hecho, str(actividad.get("titulo") or ""))


def mensaje_cambio_agenda(hecho: dict, titulo: str) -> str:
    """La frase del chat por lo que `aplicar_cambio` hizo con el bloque `agenda` de un recibido. Pura."""
    accion = hecho.get("accion")
    if accion == "actualizado":
        return f" Actualicé en la Agenda «{titulo[:80]}»: {'; '.join(hecho.get('cambios') or [])[:160]}."
    if accion == "vinculado":
        return f" Lo vinculé a «{titulo[:80]}», que ya estaba en la Agenda."
    if accion == "elegir":
        return " Más de una actividad de la Agenda puede ser la que cambia: elíjala en la Mesa de Partes."
    if accion == "sin_actividad":
        return " No hay en la Agenda una actividad que coincida con la que suspende o cancela."
    return ""


async def archivo(ruta: str, nombre: str, usuario_id: int, texto_mensaje: str, ofrecida: str | None) -> dict:
    """Un archivo subido al chat entra por la puerta que le toca: documento → Recibidos (ficha automática, con el
    bloque `documento-recibido` del mensaje si lo trae), foto o video → Mediateca (álbum «Chat de la entidad»). La
    puerta la dice la acción que el mensaje ofreció para ESTE archivo; sin acción, la extensión. → {texto, entidad}.
    ValueError si no es un documento ni una foto. Su propia sesión; hace commit."""
    from app.db import SesionAsincrona
    from app.modelos import Usuario
    from app.servicios import ingreso

    clase = {"archivo_a_recibidos": "recibido", "archivo_a_mediateca": "foto"}.get(ofrecida or "") \
        or ingreso.clasificar(nombre, como_foto=not trae_bloque_recibido(texto_mensaje)) or ingreso.clasificar(nombre)
    if clase not in ("recibido", "foto"):
        raise ValueError("Ese archivo no es un documento ni una foto.")
    copia = _copia(ruta, nombre)
    async with SesionAsincrona() as sesion:
        usuario = await sesion.get(Usuario, usuario_id)
        if usuario is None:
            raise ValueError("La cuenta no existe.")
        if clase == "recibido":
            le = reconocer(texto_mensaje)
            campos = {}
            if le and le.valido and le.tipo == "documento-recibido":
                from app.servicios import pegado as svc_pegado
                from app.servicios.pegado.asignar import con_anexos

                cs, anexos, _ = svc_pegado.asignar(le)
                campos = con_anexos(cs, anexos)
            ident, texto = await ingreso.a_recibidos(sesion, copia, nombre, usuario, f"Llegó por el chat ({usuario.nombre_completo}).", campos)
            entidad = f"entrada:{ident}" if ident else ""
        else:
            ident, texto = await ingreso.a_fototeca(sesion, copia, nombre, usuario, "Chat de la entidad", "Fotos y videos compartidos en el chat de Qillqa.")
            entidad = f"foto:{ident}" if ident else ""
        await sesion.commit()
    return {"texto": texto, "entidad": entidad}


def clasificar(nombre: str, como_foto: bool = False) -> str:
    """«recibido», «foto» o "" por el nombre del archivo (la misma regla de Recibidos y la Mediateca)."""
    from app.servicios.ingreso import clasificar as _c

    return _c(nombre, como_foto)


async def de_telegram(ruta: str, nombre: str, clase: str, usuario_id: int, remitente: str) -> str:
    """Lo que llegó por el grupo de Telegram (el puente es del chat, Rimay R2) entra por la puerta de siempre: un
    documento a Recibidos, una foto o un video a la Mediateca (álbum «Grupo de Telegram»). → el texto para el grupo."""
    from app.db import SesionAsincrona
    from app.modelos import Usuario
    from app.servicios import ingreso

    async with SesionAsincrona() as sesion:
        usuario = await sesion.get(Usuario, usuario_id)
        if usuario is None:
            raise ValueError("La cuenta no existe.")
        if clase == "recibido":
            return (await ingreso.a_recibidos(sesion, Path(ruta), nombre, usuario, f"Llegó por el grupo de Telegram ({remitente}).",
                                              {"via": "telegram"}))[1]
        return (await ingreso.a_fototeca(sesion, Path(ruta), nombre, usuario, "Grupo de Telegram",
                                         "Fotos y videos que el equipo compartió en el grupo (puente automático)."))[1]


REGISTRO_V1 = Superficie("registro.v1", {
    "reconocer_mensaje": lambda: reconocer_mensaje, "bloque_recibido": lambda: trae_bloque_recibido,
    "ofrecer_archivo": lambda: ofrecer_archivo, "registrar": lambda: registrar, "archivo": lambda: archivo,
    "clasificar": lambda: clasificar, "de_telegram": lambda: de_telegram,
    # Un bloque que CORRIGE un recibido ya registrado (2026-12-07): el antes y el después, y su aplicación al confirmar.
    "actualizar_recibido": lambda: actualizar_recibido,
})
