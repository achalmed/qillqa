"""backend/app/servicios/muestras_chat.py — AVISOS DE MUESTRA en cada tema del chat y de su grupo de Telegram (2026-11-09,
Edison: «genera los temas en el chat de Qillqa y en el grupo de prueba de Telegram y luego manda mensajes de prueba a cada
tema con datos reales, para ver y ajustar los detalles»).

Cada tema recibe el aviso que el sistema escribiría con lo más reciente que le toca, con su redacción, sus botones y sus
archivos: el último recibido de cada origen y de cada clase de respuesta, el último documento en revisión, por firmar y
enviado, la próxima actividad de la Agenda, del Pleno y de las comisiones, la tarea abierta más urgente. Un tema sin un
hecho propio todavía (Herramientas, Directorio…) recibe una línea que dice para qué es.

Una muestra es el aviso tal cual (sin rótulo: el grupo de prueba entero es de prueba), no lleva la entidad (no reemplaza ni retira el aviso verdadero de esa cosa: solo el
botón «Abrir» la nombra) y se marca en la tarjeta (`muestra`), para retirarlas todas de una vez, aquí y en Telegram
(«conversaciones.v1».retirar_muestras). Van una cada pocos segundos: Telegram admite unos 20 mensajes por minuto en un
grupo, y crear cada tema allá también cuenta.

Solo a pedido expreso (2026-11-10): enviar o retirar exige decir a qué temas o pedir «todos» (`alcance`; sin eso no
se hace nada: una llamada sin parámetros llenó de muestras el grupo de la entidad), y `simular=True` devuelve lo que se
enviaría sin enviarlo. Nada de este módulo corre al arrancar.
"""
from __future__ import annotations

import asyncio
import logging
from datetime import date, timedelta

from tiqsi.modulo import opcional

log = logging.getLogger("qillqa.chat")

MARCA = "prueba-estructura"
PAUSA = 4.0   # segundos entre muestras (~15 por minuto)
_PENDIENTES: set[asyncio.Task] = set()

# Los temas de documentos y los estados que cada uno muestra.
DOCUMENTOS = (("borradores", ("EN_REVISION", "OBSERVADO")), ("documentos-listos", ("FIRMADO", "APROBADO")),
              ("documentos-enviados", ("ENVIADO",)))


SIN_ALCANCE = ("Diga a qué temas (temas=agenda,pleno) o pida todos de forma expresa (todos=true): sin eso no se "
               "envía ni se retira ninguna muestra.")
ALCANCE_DOBLE = "Diga los temas o todos=true, no las dos cosas: así no queda duda de a dónde va."


def alcance(temas: str | list[str] | None, todos: bool = False) -> list[str] | None:
    """A qué temas alcanza un envío o un retiro de muestras (puro) → la lista de claves, o None si son TODOS.
    `ValueError` (con el mensaje para la persona) si no se dice ni lo uno ni lo otro, o si se dicen los dos."""
    partes = temas.split(",") if isinstance(temas, str) else list(temas or [])
    claves: list[str] = []
    for parte in partes:
        clave = str(parte or "").strip()
        if clave and clave not in claves:
            claves.append(clave)
    if claves and todos:
        raise ValueError(ALCANCE_DOBLE)
    if not claves and not todos:
        raise ValueError(SIN_ALCANCE)
    return claves or None


async def temas_de_la_estructura() -> list[dict]:
    """Las claves de los temas abiertos, en el orden del chat («conversaciones.v1».temas)."""
    conversaciones = opcional("conversaciones.v1")
    if conversaciones is None or not hasattr(conversaciones, "temas"):
        return []
    return [t for t in await conversaciones.temas() if t["clave"]]


# Los temas de conversación o de órdenes, que ningún módulo alimenta: su muestra es su guía (para qué y cómo se usa).
GUIAS = {
    "coordinacion": ["Lo del día: quién hace qué, turnos y pedidos rápidos.", "Lo que debe hacerse con plazo, como tarea (Tareas)."],
    "bancada": ["Acuerdos, posiciones, votaciones y comunicados de la bancada.", "Un comunicado o un acta pegados aquí quedan para todo el equipo."],
    "grupo-parlamentario": ["Convocatorias, agenda, vocerías y decisiones del grupo.", "Una convocatoria con fecha, a la Agenda."],
    "radio": ["Temas de la semana, invitados, guion y transmisión del programa.", "El guion final, como archivo en este tema."],
    "prensa-transmisiones": ["El aviso de cada transmisión en vivo: rótulos y pantallas del kit de transmisiones.",
                             "El kit se arma en Qillqa → Prensa → Transmisiones."],
    "herramientas-pdf": ["Mande uno o varios PDF (o Word, Excel, imágenes) y escriba qué hacer: comprimir, ocr, word, texto, unir o pdf.",
                         "Sin palabra, el bot pregunta con botones; el resultado vuelve aquí."],
    "herramientas-descargas": ["Pegue el enlace de Facebook, YouTube o TikTok; «audio» para solo el audio.", "El archivo vuelve aquí."],
    "herramientas-transcribir": ["Mande el audio, la nota de voz o el video (hasta 20 MB por Telegram).", "Vuelve la transcripción con sus tiempos."],
    "herramientas-imagenes": ["Mande la imagen y escriba qué hacer: redes, comprimir, png, jpg o webp.", "El resultado vuelve aquí."],
    # Los que se alimentan solos pero aún no tienen nada de su clase registrado (2026-11-09): cómo se llenan.
    "respuestas-congreso": ["Llega solo cuando una oficina del Congreso responde un documento de la entidad y la Mesa de Partes lo registra."],
    "reuniones": ["Cada acta numerada en Gestión documental llega aquí; sus acuerdos, como tareas (prompt 18)."],
    "proyectos": ["Cada parte aprobada u observada de un proyecto de ley de la entidad (Qillqa → Proyectos de ley)."],
    "analisis-pl": ["Un proyecto que llega para firma, adhesión u opinión: se registra en la Mesa de Partes con su ficha (prompt 25)."],
    "noticias": ["Pase la noticia o la publicación por el prompt 16 y pegue el bloque aquí o en Prensa: «Registrar» la publica en su tema."],
    "noticias-nacionales": ["Pase la noticia por el prompt 16 y pegue el bloque: si es nacional, sale aquí."],
    "noticias-internacionales": ["Pase la noticia por el prompt 16 y pegue el bloque: si es internacional, sale aquí."],
    "prensa": ["La nota de prensa o el comunicado de la entidad, por el prompt 16: «Registrar» lo publica aquí."],
    "prensa-medios": ["La entrevista pedida o hecha y la cita con medios, por el prompt 16."],
    "prensa-disenos": ["Comparta aquí la pieza terminada en el editor de piezas (Qillqa → Prensa)."],
    "prensa-videos": ["Comparta aquí el video terminado en el editor de video (Qillqa → Prensa)."],
    "fotos": ["Mande aquí las fotos de la actividad; desde el mensaje se guardan en la Mediateca."],
    "observatorio": ["Lo publica el Observatorio cuando se actualizan los datos, con su gráfico."],
    "consultas": ["Las órdenes del bot: /pendientes, /vencimientos, /hoy, /porconfirmar, /mistareas, /esperanrespuesta, /proyectos,",
                  "/elperuano, /alertas, /cuadernos, /contacto, /cui y /buscar."],
}


def _texto(tema: str, texto: str, firma: str, entidad: str = "", adjuntos: list[dict] | None = None, ruta: str = "") -> dict:
    """Un paso ya redactado (los temas que no salen de un evento)."""
    accion = {"texto": "Abrir", "ruta": ruta} if ruta else ({"texto": "Abrir", "entidad": entidad} if entidad else None)
    return {"tema": tema, "evento": "", "entidad": entidad, "datos": {}, "texto": texto, "firma": firma,
            "acciones": [accion] if accion else [], "adjuntos": list(adjuntos or [])}


async def _de_eventos(temas: set[str]) -> dict[str, dict]:
    """{tema: paso} con el ÚLTIMO hecho real que una regla «publicar» activa manda a cada tema (2026-11-09: las reglas
    vigentes, con su condición y su destino resuelto con los datos del evento, como las aplica avisos_chat)."""
    from sqlalchemy import select

    from app.db import SesionAsincrona
    from app.modelos import EventoSistema, ReglaEvento
    from app.servicios.avisos_chat import _destino
    from app.servicios.eventos_sistema import cumple

    hechos: dict[str, dict] = {}
    async with SesionAsincrona() as s:
        reglas = (await s.execute(select(ReglaEvento).where(ReglaEvento.accion == "publicar", ReglaEvento.activa.is_(True)))).scalars().all()
        por_evento: dict[str, list] = {}
        for r in reglas:
            por_evento.setdefault(r.evento, []).append(r)
        for nombre, rs in por_evento.items():
            eventos = (await s.execute(select(EventoSistema).where(EventoSistema.nombre == nombre)
                                       .order_by(EventoSistema.id.desc()).limit(300))).scalars().all()
            for ev in eventos:
                for r in rs:
                    tema = _destino(r, ev.datos or {}) if cumple(r.condicion, ev.datos or {}) else ""
                    if tema in temas and tema not in hechos:
                        hechos[tema] = {"evento": ev.nombre, "entidad": ev.entidad or "", "datos": dict(ev.datos or {})}
    return hechos


def leer_novedades(texto: str, hoy: date | None = None, version: str = "") -> dict:
    """La versión y lo nuevo de la primera sección del CHANGELOG, en frases que se leen solas (puro): cada viñeta de primer
    nivel con sus líneas de continuación, sin negritas, sin la fecha ni la cita entre paréntesis y sin los dos puntos con
    que abre sus subviñetas (2026-11-09: salían cortadas a media línea). «Unreleased» es la actualización de hoy. Con
    `version` (2026-11-12, «0.2.0»), la de esa sección; {} si no existe."""
    import re

    cabeza = rf"\[?{re.escape(version.strip())}\]?(?=[\s\]—-]|$)" if (version or "").strip() else r"\[?([^\]\n]+)\]?"
    if (version or "").strip():
        cabeza = f"({cabeza})"
    m = re.search(rf"^## {cabeza}[^\n]*\n(.*?)(?=^## |\Z)", texto or "", re.M | re.S)
    if not m:
        return {}
    items: list[str] = []
    for linea in m.group(2).splitlines():
        if linea.startswith("- "):
            items.append(linea[2:].strip())
        elif items and linea.startswith("  ") and not linea.lstrip().startswith("- ") and linea.strip():
            items[-1] += " " + linea.strip()
    limpias = []
    for x in items:
        x = re.sub(r"[`*]", "", x)
        x = re.sub(r"\s*\(\d{4}-\d{2}-\d{2}[^()]*(\([^()]*\)[^()]*)*\)", "", x)   # «(2026-11-09; Edison: «…»)»
        x = re.sub(r"\s+", " ", x).strip().rstrip(":").strip()
        if x:
            limpias.append(x if len(x) <= 180 else x[:177].rsplit(" ", 1)[0] + "…")
    version = m.group(1).strip().strip("[]")
    if version.lower() == "unreleased":
        version = f"actualización del {(hoy or date.today()).strftime('%d/%m/%Y')}"
    return {"version": version, "items": limpias}


def _novedades(version: str = "") -> dict:
    """La versión y lo nuevo de Qillqa, del CHANGELOG del repositorio (con `version`, los de esa versión)."""
    from pathlib import Path

    try:
        return leer_novedades((Path(__file__).resolve().parents[3] / "CHANGELOG.md").read_text(encoding="utf-8"),
                              version=version)
    except OSError:
        return {}


async def _directos(temas: set[str]) -> dict[str, dict]:
    """Los temas que tenían dato real pero no evento: su aviso, armado aquí con el formato nuevo de cada uno."""
    from sqlalchemy import select

    from app.db import SesionAsincrona
    from app.servicios import redaccion_chat as rc

    hoy = date.today()
    pasos: dict[str, dict] = {}

    async def probar(tema: str, hacer) -> None:
        if tema in temas and tema not in pasos:
            try:
                paso = await hacer()
                if paso:
                    pasos[tema] = paso
            except Exception:  # noqa: BLE001 — un módulo que falta o falla no detiene las demás muestras
                log.warning("Muestra del tema %s: sin dato", tema, exc_info=True)

    agenda, tareas, recibidos = opcional("agenda.v1"), opcional("tareas.v1"), opcional("recibidos.v1")
    normas, cuadernos, medios, documentos = opcional("normas.v1"), opcional("cuadernos.v1"), opcional("medios.v2"), opcional("documentos.v1")

    async def solicitudes():
        lista = await agenda.por_confirmar() if agenda is not None else []
        if not lista:
            return None
        e = lista[0]
        ficha = await agenda.evento(e["id"]) if hasattr(agenda, "evento") else None
        d = {**e, **({"descripcion": ficha.get("descripcion", ""), "todo_el_dia": ficha.get("todo_el_dia")} if ficha else {})}
        return _texto("solicitudes-reunion", rc.solicitud_reunion(d), "Agenda", f"evento:{e['id']}")

    async def vencen():
        filas = [f for f in (await recibidos.todas() if recibidos is not None else []) if f.get("plazo") and f.get("estado") not in ("respondida", "archivada")]
        limite = hoy + timedelta(days=7)
        prox = sorted((f for f in filas if date.fromisoformat(str(f["plazo"])[:10]) <= limite), key=lambda f: str(f["plazo"]))[:5]
        abiertas = [t for t in (await tareas.tareas_de(None, 30) if tareas is not None else []) if t.get("vence_en")][:5]
        async with SesionAsincrona() as s:
            datos = {"recibidos": [{"documento": f.get("documento", ""), "remitente": f.get("remitente", ""), "plazo": f["plazo"]} for f in prox],
                     "tareas": [{"titulo": t["titulo"], "vence": t["vence_en"], "responsable": await rc._nombre(s, t.get("responsable_id"))} for t in abiertas]}
        return _texto("plazos", rc.plazos(datos, hoy), "Plazos")

    async def directorio():
        from app.modelos import Institucion, Persona

        async with SesionAsincrona() as s:
            # Un contacto completo: con celular, cargo e institución.
            p = (await s.execute(select(Persona).where(Persona.activo.is_(True), Persona.celular != "", Persona.cargo != "",
                                                       Persona.institucion_id.is_not(None)).order_by(Persona.id.desc()).limit(1))).scalar_one_or_none()
            if p is None:
                return None
            inst = await s.get(Institucion, p.institucion_id) if p.institucion_id else None
        d = {"nombre": p.nombre, "cargo": p.cargo, "institucion": getattr(inst, "nombre", "") if inst else "", "celular": p.celular,
             "telefono": p.telefono, "email": p.email}
        return _texto("directorio", rc.contacto(d), "Directorio", ruta=f"/directorio?ver={p.institucion_id}" if inst else "/directorio")

    async def hoy_inteligencia():
        return await normas.resumen_hoy() if normas is not None and hasattr(normas, "resumen_hoy") else {}

    async def alerta():
        r = await hoy_inteligencia()
        a = (r.get("alertas") or [None])[0]
        return _texto("inteligencia", rc.alerta_normativa(a), "Yachay", ruta=a.get("ruta", "")) if a else None

    async def peruano():
        r = await hoy_inteligencia()
        n = (r.get("peruano") or [None])[0]
        return _texto("normas-del-dia", rc.norma_del_dia(n), "Yachay", ruta=n.get("ruta", "")) if n else None

    async def congreso():
        r = await hoy_inteligencia()
        n = (r.get("congreso") or [None])[0]
        return _texto("congreso-proyectos", rc.proyecto_congreso(n), "Yachay", ruta=n.get("ruta", "")) if n else None

    async def cuaderno():
        if cuadernos is None:
            return None
        for t in await cuadernos.temas():
            notas = await cuadernos.notas_de_tema(t["id"])
            if notas:
                n = await cuadernos.nota(notas[0]["id"]) or {}
                return _texto("cuadernos", rc.cuaderno({**n, "tema": t["titulo"]}), "Yachay", ruta=t.get("ruta", ""))
        return None

    async def foto_oficial():
        fotos = await medios.fotos_para_editor(limite=1) if medios is not None else []
        if not fotos:
            return None
        f = fotos[0]
        ruta = str(medios.ruta_original(f["archivo"]))
        from pathlib import Path

        titulo = f.get("titulo") or f.get("descripcion") or Path(f.get("nombre_original") or "").stem.replace("_", " ")
        return _texto("fotos-oficiales", rc.material({**f, "titulo": titulo, "fecha": f.get("tomada_en")}, "oficial"), "Mediateca",
                      adjuntos=[{"nombre": f.get("nombre_original") or f"foto-{f['id']}.jpg", "ruta": ruta}])

    semanas = opcional("semanas.v1")

    async def seguimiento():
        lista = await documentos.esperan_respuesta(20) if documentos is not None and hasattr(documentos, "esperan_respuesta") else []
        if not lista:
            return None
        d = lista[0]
        async with SesionAsincrona() as s:
            doc = await rc._datos_documento(s, d.get("id"))
        datos = {"numero": doc.get("numero", ""), "asunto": doc.get("asunto", ""), "destino": doc.get("institucion", ""),
                 "estado_propuesto": "sin_respuesta", "plazo_legal": {"vence": d.get("vence")}}
        return _texto("seguimiento", rc.seguimiento(datos, hoy), "Seguimiento", f"doc:{d['id']}")

    async def representacion():
        if semanas is None:
            return None
        for sem in reversed(await semanas.periodos((hoy - timedelta(days=150)).isoformat(), (hoy + timedelta(days=30)).isoformat())):
            acts = [a for a in await semanas.actividades(sem["id"]) if a.get("titulo")]
            if acts:
                a = acts[-1]
                return _texto("representacion", rc.representacion({"titulo": a["titulo"], "distrito": a.get("distrito") or a.get("localidad") or "",
                                                                   "fecha": a.get("fecha")}, "sr.actividad_registrada"), "Semana de representación")
        return None

    async def acta():
        actas = await documentos.recientes("acta", 1) if documentos is not None else []
        if not actas:
            return None
        return {"tema": "reuniones", "evento": "documento.estado", "entidad": f"doc:{actas[0]['id']}", "datos": {"estado": "ACTA"}}

    async def anuncio():
        from app.modelos import Anuncio

        async with SesionAsincrona() as s:
            a = (await s.execute(select(Anuncio).order_by(Anuncio.id.desc()).limit(1))).scalar_one_or_none()
        return _texto("general", rc.aviso_despacho({"texto": a.texto, "fecha": a.creado_en.date().isoformat() if getattr(a, "creado_en", None) else ""}),
                      "Qillqa · Avisos") if a else None

    async def novedades():
        n = _novedades()
        return _texto("qillqa-novedades", rc.novedades(n), "Qillqa · Novedades") if n.get("items") else None

    async def consulta():
        r = await recibidos.resumen() if recibidos is not None else None
        return _texto("consultas", rc.pendientes(r), "Consultas") if r else None

    for tema, hacer in (("seguimiento", seguimiento), ("representacion", representacion), ("solicitudes-reunion", solicitudes), ("plazos", vencen), ("directorio", directorio), ("inteligencia", alerta),
                        ("normas-del-dia", peruano), ("congreso-proyectos", congreso), ("cuadernos", cuaderno),
                        ("fotos-oficiales", foto_oficial), ("reuniones", acta), ("general", anuncio),
                        ("qillqa-novedades", novedades), ("consultas", consulta)):
        await probar(tema, hacer)
    return pasos


async def plan() -> list[dict]:
    """[{tema, evento, entidad, datos} o {tema, texto, …}] con datos reales para cada tema de la estructura (2026-11-09,
    Edison: «yo pedí que mande chats con datos reales; si no tuviera formato, generemos su formato»), en este orden: lo que
    da el módulo dueño (recibidos, documentos, agenda, tareas), el último hecho real que una regla manda al tema, lo que se
    arma aquí para los temas que tenían dato y no evento; los de conversación u órdenes, con su guía."""
    estructura = await temas_de_la_estructura()
    temas = {t["clave"] for t in estructura}
    hechos: dict[str, dict] = {}
    recibidos = opcional("recibidos.v1")
    if recibidos is not None and hasattr(recibidos, "muestras_chat"):
        for tema, eid in (await recibidos.muestras_chat()).items():
            if tema == "atendidos-agendados":
                continue   # desde el 2026-11-23 es «Notificaciones · Plazos»: su muestra es el último resumen de vencidos
            evento = {"recibidos-atendidos": "entrada.respondida", "atendidos-conocimiento": "entrada.archivada"}.get(tema, "entrada.registrada")
            hechos.setdefault(tema, {"evento": evento, "entidad": f"entrada:{eid}", "datos": {}})
    documentos = opcional("documentos.v1")
    if documentos is not None:
        for tema, estados in DOCUMENTOS:
            r = await documentos.por_estado(list(estados), 1)
            if r.get("documentos"):
                d = r["documentos"][0]
                hechos[tema] = {"evento": "documento.estado", "entidad": f"doc:{d['id']}", "datos": {"estado": d["estado"]}}
    agenda = opcional("agenda.v1")
    if agenda is not None:
        hoy = date.today()
        for e in await agenda.agenda_entre(hoy.isoformat(), (hoy + timedelta(days=45)).isoformat()):
            tema = {"pleno": "pleno", "comision": "comisiones"}.get(e["tipo"], "agenda")
            hechos.setdefault(tema, {"evento": "evento.creado", "entidad": f"evento:{e['id']}", "datos": {}})
    tareas = opcional("tareas.v1")
    if tareas is not None:
        abiertas = await tareas.tareas_de(None, 5)
        if abiertas:
            t = abiertas[0]
            hechos["tareas"] = {"evento": "tarea.asignada", "entidad": f"tarea:{t['id']}",
                                "datos": {"titulo": t["titulo"], "responsable_id": t["responsable_id"], "vence": t.get("vence_en") or ""}}
    try:
        for tema, paso in (await _de_eventos(temas - set(hechos))).items():
            hechos.setdefault(tema, paso)
    except Exception:  # noqa: BLE001 — sin los hechos, siguen los demás datos y las guías
        log.warning("Muestras: no se pudieron leer los últimos hechos", exc_info=True)
    for tema, paso in (await _directos(temas - set(hechos))).items():
        hechos.setdefault(tema, paso)
    salida = []
    for t in estructura:
        clave = t["clave"]
        if clave.startswith("comision:") and clave not in hechos:
            continue   # las comisiones con tema propio, solo si tienen un hecho (son muchas y la mayoría no tiene nada aún)
        paso = hechos.get(clave)
        if paso is None and clave in GUIAS:
            from app.servicios import redaccion_chat as rc

            paso = _texto(clave, rc.guia_tema(t["nombre"], t.get("descripcion", ""), GUIAS[clave]), "")
        salida.append({"tema": clave, "descripcion": t.get("descripcion", ""), **(paso or {"evento": "", "entidad": "", "datos": {}})})
    return salida


async def _componer(sesion, paso: dict, nombre_tema: str, con_archivos: bool = True) -> tuple[str, dict, list[dict], list[dict]]:
    """(texto, tarjeta, acciones, adjuntos) de una muestra. `con_archivos=False` no reúne los archivos del aviso (la
    simulación: armar la ficha de una actividad escribe en disco)."""
    from app.servicios import avisos_chat, redaccion_chat

    tarjeta = {"estilo": "mensaje", "muestra": MARCA}
    if paso.get("texto"):
        tarjeta["firma"] = paso.get("firma", "")
        return paso["texto"], tarjeta, list(paso.get("acciones") or []), list(paso.get("adjuntos") or [])
    if paso["evento"]:
        texto = await redaccion_chat.componer(sesion, paso["evento"], paso["entidad"], paso["datos"])
        if texto:
            adjuntos = await avisos_chat.adjuntos_de(paso["evento"], paso["entidad"], paso["datos"]) if con_archivos else []
            tarjeta["firma"] = redaccion_chat.firma_de(paso["evento"])
            # Sin rótulo de «muestra» (2026-11-09, Edison: «todo el grupo es de prueba: no es necesario»): el aviso tal cual; la
            # marca queda solo en la tarjeta, para retirarlas.
            return texto, tarjeta, [{"texto": "Abrir", "entidad": paso["entidad"]}], adjuntos
    tarjeta["firma"] = ""
    descripcion = paso.get("descripcion") or "Aquí llegará lo que le corresponde."
    return f"🗂️ *{nombre_tema.upper()}*\n\n{descripcion}", tarjeta, [], []


def _resumen(pasos: list[dict]) -> dict:
    """{temas, con_datos, plan}: cuántos temas alcanza el plan, cuántos traen un dato real y qué saldría en cada uno."""
    return {"temas": len(pasos), "con_datos": sum(1 for p in pasos if p["evento"] or p.get("texto")),
            "plan": [{"tema": p["tema"], "evento": p["evento"], "entidad": p["entidad"]} for p in pasos]}


async def _simular(sesion, conversaciones, pasos: list[dict]) -> dict:
    """Lo que se enviaría, sin enviarlo: de cada paso, a qué tema iría (o por qué no saldría) y el texto ya compuesto.
    Solo lee: no publica, no crea temas y no reúne los archivos de cada aviso."""
    salida = _resumen(pasos)
    for paso, fila in zip(pasos, salida["plan"]):
        fila.update({"canal": "", "se_envia": False, "motivo": "", "texto": ""})
        try:
            canal = await conversaciones.canal(paso["tema"])
            if canal is None or canal["archivado"]:
                fila["motivo"] = "el tema no existe o está archivado"
                continue
            texto, _, _, _ = await _componer(sesion, paso, canal["nombre"], con_archivos=False)
            fila.update({"canal": canal["nombre"], "se_envia": True, "texto": texto})
        except Exception:  # noqa: BLE001 — una muestra que no se puede componer no impide ver las demás
            log.exception("Simulación de la muestra del tema %s", paso["tema"])
            fila["motivo"] = "no se pudo componer"
    salida["simulado"] = True
    salida["se_enviarian"] = sum(1 for f in salida["plan"] if f["se_envia"])
    return salida


async def enviar(sesion, temas: list[str] | None = None, simular: bool = False) -> dict:
    """Arma el plan (de `temas`, o de todos si es None: lo decide `alcance`, que exige pedirlo de forma expresa) y lo
    envía en segundo plano, una muestra cada `PAUSA` segundos → {temas, con_datos, plan, simulado}. Con `simular`, no
    envía nada: devuelve además, de cada paso, el tema al que iría y el texto que saldría (`_simular`)."""
    conversaciones = opcional("conversaciones.v1")
    if conversaciones is None:
        return {"temas": 0, "con_datos": 0, "plan": [], "simulado": bool(simular)}
    pasos = [p for p in await plan() if not temas or p["tema"] in temas]
    if simular:
        return await _simular(sesion, conversaciones, pasos)

    async def mandar():
        from app.db import SesionAsincrona

        enviadas = 0
        for paso in pasos:
            adjuntos: list[dict] = []
            try:
                canal = await conversaciones.canal(paso["tema"])
                if canal is None or canal["archivado"]:
                    continue
                async with SesionAsincrona() as s:
                    texto, tarjeta, acciones, adjuntos = await _componer(s, paso, canal["nombre"])
                await conversaciones.publicar_sistema({"canal_id": canal["id"], "texto": texto, "entidad": "", "acciones": acciones,
                                                       "tarjeta": tarjeta, "adjuntos": adjuntos})
                enviadas += 1
            except Exception:  # noqa: BLE001 — una muestra rota no detiene las demás
                log.exception("Muestra del tema %s", paso["tema"])
            await asyncio.sleep(PAUSA + 2 * len(adjuntos))   # cada archivo es otro mensaje en Telegram
        log.info("Muestras del chat: %s enviadas.", enviadas)

    tarea = asyncio.get_running_loop().create_task(mandar())
    _PENDIENTES.add(tarea)
    tarea.add_done_callback(_PENDIENTES.discard)
    return {**_resumen(pasos), "simulado": False}


async def retirar(temas: list[str] | None = None, simular: bool = False) -> dict:
    """Retira las muestras (de `temas`, o de todos si es None) → {retiradas, temas, simulado}. Con `simular` no retira
    nada y `retiradas` dice cuántas retiraría (2026-11-12, «conversaciones.v1».contar_muestras); con un Rimay anterior,
    que no las cuenta, va en None y se devuelve el alcance (`temas`: las claves, o None si son todos)."""
    conversaciones = opcional("conversaciones.v1")
    if simular:
        contar = getattr(conversaciones, "contar_muestras", None) if conversaciones is not None else None
        try:
            cuantas = (await (contar(MARCA, temas) if temas else contar(MARCA))) if contar is not None else None
        except AttributeError:   # una superficie cerrada que no la ofrece
            cuantas = None
        return {"retiradas": cuantas, "temas": temas, "simulado": True}
    if conversaciones is None:
        return {"retiradas": 0, "temas": temas, "simulado": False}
    retiradas = await (conversaciones.retirar_muestras(MARCA, temas) if temas else conversaciones.retirar_muestras(MARCA))
    return {"retiradas": retiradas, "temas": temas, "simulado": False}
