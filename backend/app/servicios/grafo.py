"""MAPA DE RELACIONES (2026-10-05): el grafo de todo lo que Qillqa sabe que
está conectado, para la vista tipo «graph view» de Obsidian (página /mapa).

Nodos: documentos del sistema y externos, proyectos, semanas de
representación, personas e instituciones del directorio y, aparte, el equipo.
Cada arista dice de dónde sale (`tipo`) y si es **fiable** (una relación
guardada en la base: respuesta, proyecto, semana, responsable) o **inferida**
del texto (destinatario o copia que coincide con una persona del directorio,
«Oficio N° …» de la referencia que coincide con un documento). Hoy casi todo
lo que une a los documentos está en el texto: sin lo inferido el mapa estaría
vacío; la web lo dibuja punteado y se puede ocultar.

ARCHIVOS (Edison 2026-10-06: «considerar las relaciones locales como
documentos relacionados como doc de recepción, adjuntos, doc firmado»): en el
mapa LOCAL (`foco`) se suman los archivos de cada documento —firmado, cargos
de recepción, adjuntos, archivos de las respuestas externas y el expediente—
como nodos `archivo` que se abren desde el mapa. En el mapa completo no: serían
miles de puntos sin relación con nada más.

Nada aquí escribe en la base; solo lee y une. Las funciones de coincidencia
son puras (pruebas en tests/test_grafo.py).

Las normas con sus relaciones y los proyectos del Congreso son de Inteligencia Legislativa: llegan por «normas.v1»
(Yachay Y2, 2026-10-28). Los documentos, los proyectos y las semanas son de Qillqasqa: llegan por «documentos.v1», «proyectos.v1» y
«semanas.v1» (`mapa()`, Qillqasqa Q3c, 2026-10-21); sin uno de ellos, el mapa no tiene esos nodos. El Mapa es del
anfitrión: une lo de cada módulo con el directorio, las relaciones genéricas y el equipo.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field
from types import SimpleNamespace

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from tiqsi.modulo import opcional

from app.modelos import Institucion, Persona, Usuario

# Cómo se lee cada relación genérica en el mapa (antes en servicios/referencias.py).
ETIQUETA_RELACION = {
    "referencia_normativa": "cita la norma",
    "cita": "cita",
    "menciona": "menciona",
    "presenta_informe": "presenta el informe",
    "responde": "responde a",
}

# --- coincidencias de texto (puras) ----------------------------------------

_GRADOS = re.compile(
    r"^(dr|dra|ing|lic|mg|abog|prof|arq|econ|cpc|sr|sra|srta|general de brigada|brigadier general|"
    r"gral|crnl|coronel|cbp|ep|fap|pnp|ap|mag)\.?\s+",
)


def normalizar(texto: str) -> str:
    """minúsculas, sin tildes ni signos, espacios simples: «Óscar  de Jesús» → «oscar de jesus»."""
    sin_tildes = unicodedata.normalize("NFKD", texto or "").encode("ascii", "ignore").decode()
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9 ]", " ", sin_tildes.lower())).strip()


def nombre_de_persona(texto: str) -> str:
    """El nombre comparable de una línea de destinatario: sin «— Cargo» detrás
    ni grados o títulos delante («General de Brigada EP Luis …» → «luis …»)."""
    nombre = re.split(r"\s+[—–-]\s+|,", texto or "", maxsplit=1)[0]
    n = normalizar(nombre)
    anterior = None
    while anterior != n:
        anterior = n
        n = _GRADOS.sub("", n)
    return n


def clave_numero(texto: str) -> str:
    """Forma comparable de un número de documento: mayúsculas, sin espacios
    ni «N.°/Nº/N°»: «Oficio N° 0095-2026-2027-ABC-CD/CRP» → «OFICIO0095-2026-2027-ABC-CD/CRP»."""
    # «º» (ordinal) antes de NFKC, que lo volvería una «o».
    t = unicodedata.normalize("NFKC", (texto or "").replace("º", "°")).upper()
    t = re.sub(r"N\s*\.?\s*[°º]\s*", "", t)
    return re.sub(r"\s+", "", t)


def _etiqueta_norma(texto: str) -> str:
    """El rótulo corto de una norma en el mapa: «Ley N° 27795» (sin su nombre largo)."""
    return (texto or "Norma").split(",", 1)[0].strip()[:60]


def lineas_destinatario(campo: str) -> list[str]:
    return [linea.strip() for linea in (campo or "").splitlines() if linea.strip()]


# --- el grafo ---------------------------------------------------------------


@dataclass
class Grafo:
    nodos: dict[str, dict] = field(default_factory=dict)
    aristas: dict[tuple[str, str, str], dict] = field(default_factory=dict)

    def nodo(self, nid: str, **datos) -> None:
        self.nodos.setdefault(nid, {"id": nid, **datos})

    def arista(self, origen: str, destino: str, tipo: str, fiable: bool, etiqueta: str = "") -> None:
        if origen == destino or origen not in self.nodos or destino not in self.nodos:
            return
        clave = (origen, destino, tipo)
        if clave not in self.aristas:
            self.aristas[clave] = {"source": origen, "target": destino, "tipo": tipo, "fiable": fiable, "etiqueta": etiqueta}

    def salida(self) -> dict:
        # Grado de cada nodo (el tamaño del punto en el mapa).
        grado: dict[str, int] = {}
        for a in self.aristas.values():
            grado[a["source"]] = grado.get(a["source"], 0) + 1
            grado[a["target"]] = grado.get(a["target"], 0) + 1
        nodos = [{**n, "grado": grado.get(n["id"], 0)} for n in self.nodos.values()]
        # Personas e instituciones solo si se conectan con algo: el directorio
        # entero (2 000 entidades) no es un mapa, es una nube.
        nodos = [n for n in nodos if n["grado"] or n["tipo"] not in ("persona", "institucion")]
        return {"nodos": nodos, "aristas": list(self.aristas.values())}


MAX_PROYECTOS_AL_CONGRESO = 60   # cuántos proyectos con número oficial se buscan en Inteligencia Legislativa por mapa


async def unir_con_el_congreso(g: Grafo, proyectos: list[dict], buscar=None) -> int:
    """El proyecto de la entidad («pl:N») y el mismo en el Congreso («congreso:<número>»), unidos por «presentado como»
    (auditoría de integraciones, pendiente 3; 2026-11-12). Se reconocen por la forma canónica del número
    (`tiqsi.consolidados.numero_pl`): «Proyecto de Ley N.º 1234/2025-CR» y «01234/2025-CR» son el mismo. Si el del
    Congreso no está aún en el mapa (solo están los que tocan una norma o alguien sigue), se pide a `buscar`
    («normas.v1».proyecto) y se agrega. → cuántos unió."""
    try:
        from tiqsi.consolidados import numero_pl
    except ImportError:   # un Tiqsi anterior al 2026-11-12: el mapa sale igual, sin esta unión
        return 0

    del_congreso = {numero_pl(nid[len("congreso:"):]): nid for nid, n in g.nodos.items() if n.get("tipo") == "congreso"}
    unidos = consultas = 0
    for p in proyectos:
        canon = numero_pl(p.get("numero_oficial"))
        if not canon or f"pl:{p['id']}" not in g.nodos:
            continue
        nid = del_congreso.get(canon)
        if nid is None and buscar is not None and consultas < MAX_PROYECTOS_AL_CONGRESO:
            consultas += 1
            try:
                r = await buscar(str(p["numero_oficial"]))
            except Exception:  # noqa: BLE001: Inteligencia Legislativa caída no deja sin mapa
                r = None
            if r and numero_pl(r.get("numero")) == canon:
                nid = f"congreso:{r['numero']}"
                g.nodo(nid, tipo="congreso", subtipo="Proyecto del Congreso", etiqueta=f"PL {r['numero']}", titulo=r.get("titulo") or "",
                       estado=r.get("estado") or "", ruta=r.get("ruta") or "")
                del_congreso[canon] = nid
        if nid is not None:
            g.arista(f"pl:{p['id']}", nid, "presentado", True, "presentado como")
            unidos += 1
    return unidos


def unir_tareas_y_eventos(g: Grafo, de_minka: dict) -> int:
    """Las tareas y los eventos de la Agenda que vinculan algo YA dibujado (un documento, un proyecto, un recibido…), con
    su arista «vinculada a» (2026-11-12, auditoría de integraciones, pendiente 11; el pendiente del 2026-10-06). Lo que
    solo vincula a lo que no está en el mapa no se dibuja. → cuántas aristas."""
    propios = {f"tarea:{t['id']}": ("tarea", "Tarea", t, f"/tareas?abrir={t['id']}") for t in de_minka.get("tareas", [])}
    propios |= {f"evento:{e['id']}": ("evento", "Evento de la Agenda", e, f"/agenda?abrir={e['id']}") for e in de_minka.get("eventos", [])}
    n = 0
    for v in de_minka.get("vinculos", []):
        o, d = v.get("origen", ""), v.get("destino", "")
        if o not in propios or d not in g.nodos:
            continue
        tipo, subtipo, x, ruta = propios[o]
        g.nodo(o, tipo=tipo, subtipo=subtipo, etiqueta=(x.get("titulo") or "")[:60], titulo=x.get("titulo") or "",
               estado=x.get("estado") or "", ruta=ruta)
        g.arista(o, d, "vinculo", True, "vinculada a" if tipo == "tarea" else "vinculado a")
        n += 1
    return n


def unir_casos(g: Grafo, de_casos: dict) -> int:
    """LAS FICHAS DE CASO de la Mesa de Partes (2026-11-14, los tipos de caso para los próximos cinco años; «recibidos.v1»
    `mapa_casos`): cada caso de cualquier tipo que reúne algo YA dibujado (un recibido, un documento propio), unido a ello
    («en el caso») y a su clave si es un nodo dibujado (su norma, su proyecto). Un tipo nuevo de la tipología entra solo.
    → cuántas aristas."""
    propios = {n["id"]: n for n in de_casos.get("nodos", []) if str(n.get("id", "")).startswith("caso:")}
    aristas = de_casos.get("aristas", [])
    unidos = {a["destino"] for a in aristas if a.get("destino") in propios and a.get("origen") in g.nodos}
    n = 0
    for cid in unidos:
        c = propios[cid]
        etiqueta = f"{c.get('tipo_etiqueta') or 'Caso'} {c.get('clave') or ''}".strip() if c.get("clave") else (c.get("titulo") or c.get("tipo_etiqueta") or "Caso")
        g.nodo(cid, tipo="caso", subtipo=c.get("tipo_etiqueta") or "Caso", etiqueta=etiqueta[:60], titulo=c.get("titulo") or "",
               estado=c.get("estado") or "", ruta=c.get("ruta") or "")
    for a in aristas:
        o, d = a.get("origen", ""), a.get("destino", "")
        if a.get("tipo") == "en_caso" and d in unidos and o in g.nodos:
            g.arista(o, d, "en_caso", True, "en el caso")
            n += 1
        elif a.get("tipo") == "clave_caso" and o in unidos and d in g.nodos:
            g.arista(o, d, "clave_caso", True, "trata de")
            n += 1
    return n


async def _parte(capacidad: str, *args) -> dict:
    """Lo que un módulo da para el mapa (`mapa()` de su contrato); {} si no está."""
    modulo = opcional(capacidad)
    return await modulo.mapa(*args) if modulo is not None else {}


async def construir(sesion: AsyncSession, *, ver_ocultos: bool, ver_autoria: bool) -> dict:
    g = Grafo()

    # Documentos del sistema (de Gestión documental, por su contrato).
    de_documentos = await _parte("documentos.v1", ver_ocultos)
    docs = de_documentos.get("documentos", [])
    por_numero: dict[str, str] = {}
    for d in docs:
        nid = f"doc:{d['id']}"
        g.nodo(
            nid, tipo="documento", subtipo=d["subtipo"], etiqueta=d["etiqueta"],
            titulo=d["titulo"], estado=d["estado"], fecha=d["fecha"],
            ruta=f"/documentos/{d['id']}",
        )
        if d["numerado"]:
            por_numero[clave_numero(d["etiqueta"])] = nid

    # Directorio: personas por nombre comparable; instituciones por nombre y siglas.
    personas = (await sesion.execute(select(Persona))).scalars().all()
    instituciones = {i.id: i for i in (await sesion.execute(select(Institucion))).scalars().all()}
    persona_por_nombre: dict[str, Persona] = {}
    for p in personas:
        persona_por_nombre.setdefault(nombre_de_persona(p.nombre), p)
    inst_por_nombre: dict[str, Institucion] = {}
    for i in instituciones.values():
        inst_por_nombre.setdefault(normalizar(i.nombre), i)
        if i.siglas:
            inst_por_nombre.setdefault(normalizar(i.siglas), i)

    def nodo_persona(p: Persona) -> str:
        nid = f"persona:{p.id}"
        g.nodo(nid, tipo="persona", subtipo="Persona", etiqueta=p.nombre, titulo=p.cargo or p.organizacion_cargo or "", ruta=f"/directorio?contacto={p.id}")
        if p.institucion_id and p.institucion_id in instituciones:
            g.arista(nid, nodo_institucion(instituciones[p.institucion_id]), "trabaja_en", True, "trabaja en")
        return nid

    def nodo_institucion(i: Institucion) -> str:
        nid = f"inst:{i.id}"
        g.nodo(nid, tipo="institucion", subtipo=(i.tipo or "institución").capitalize(), etiqueta=i.siglas or i.nombre,
               titulo=i.nombre, ruta=f"/directorio?pestana=instituciones&ver={i.id}")
        return nid

    for d in docs:
        nid = f"doc:{d['id']}"
        # Destinatario(s): una línea por destinatario («Nombre — Cargo»).
        for linea in lineas_destinatario(d["destinatario_nombre"]):
            p = persona_por_nombre.get(nombre_de_persona(linea))
            if p:
                g.arista(nid, nodo_persona(p), "destinatario", False, "dirigido a")
                # Lo dirigido a una persona del directorio también cuenta para SU institución
                # (2026-10-19, Edison: «a MINEDU solo 3 documentos pero al ministro 15»): el campo
                # «institución» del oficio muchas veces va vacío o lleva otra cosa (el cargo, una
                # dirección), y el mapa contaba solo los que lo escribían igual que el directorio.
                if p.institucion_id and p.institucion_id in instituciones:
                    g.arista(nid, nodo_institucion(instituciones[p.institucion_id]), "destinatario", False, "dirigido a")
        inst = inst_por_nombre.get(normalizar(d["destinatario_institucion"]))
        if inst:
            g.arista(nid, nodo_institucion(inst), "destinatario", False, "dirigido a")
        # Copias (c.c.).
        for copia in d["copias"]:
            p = persona_por_nombre.get(nombre_de_persona(copia))
            if p:
                g.arista(nid, nodo_persona(p), "copia", False, "con copia a")
        # Referencia: «Oficio N° …» que es un documento del sistema.
        ref = clave_numero(d["referencia"])
        if ref:
            for clave, otro in por_numero.items():
                if clave and clave in ref:
                    g.arista(nid, otro, "referencia", False, "hace referencia a")

    # Relaciones guardadas entre documentos (y con documentos externos).
    for r in de_documentos.get("relaciones", []):
        origen = f"doc:{r['origen_id']}"
        if r["destino_id"]:
            g.arista(origen, f"doc:{r['destino_id']}", r["tipo"], True, "responde a" if r["tipo"] == "responde" else "relacionado con")
            continue
        eid = f"ext:{r['id']}"
        g.nodo(eid, tipo="externo", subtipo=r["externo_tipo"] or "Documento externo",
               etiqueta=r["externo_numero"] or "Documento externo", titulo=r["externo_asunto"] or "",
               fecha=r["externo_fecha"] or "", institucion=r["externo_institucion"] or "")
        etiqueta = {"respondido": "respondido por", "responde": "responde a"}.get(r["tipo"], "relacionado con")
        g.arista(origen, eid, r["tipo"], True, etiqueta)
        inst = inst_por_nombre.get(normalizar(r["externo_institucion"]))
        if inst:
            g.arista(eid, nodo_institucion(inst), "emitido_por", False, "emitido por")

    # Proyectos de ley y sus documentos (de Proyectos de ley, por su contrato).
    de_proyectos = await _parte("proyectos.v1")
    proyectos = de_proyectos.get("proyectos", [])
    for p in proyectos:
        g.nodo(f"pl:{p['id']}", tipo="proyecto", subtipo="Proyecto de ley", etiqueta=p["codigo"], titulo=p["titulo"],
               estado=p["estado"], ruta=f"/proyectos/{p['id']}")
    for pd in de_proyectos.get("documentos", []):
        g.arista(f"pl:{pd['proyecto_id']}", f"doc:{pd['documento_id']}", "proyecto", True, pd["rol"] or "documento del proyecto")
    # Fuentes del proyecto que son documentos del sistema (`qillqa:doc:N`).
    for f in de_proyectos.get("fuentes", []):
        m = re.fullmatch(r"qillqa:doc:(\d+)", (f["clave_externa"] or "").strip())
        if m:
            g.arista(f"pl:{f['proyecto_id']}", f"doc:{m.group(1)}", "fuente", True, "fuente")
    # La idea de ley de la que nació cada proyecto (2026-11-15): la fuente `inteligencia:idea:N`, con su título por
    # «cuadernos.v1» (sin Inteligencia Legislativa, la idea no se dibuja). Es del equipo: el invitado no la ve (2026-12-27).
    if ver_autoria:
        await unir_ideas(g, de_proyectos.get("fuentes", []))

    # Semanas de representación: su informe y los oficios de sus pedidos (de la Semana, por su contrato).
    de_semanas = await _parte("semanas.v1")
    for s in de_semanas.get("semanas", []):
        sid = f"sr:{s['id']}"
        g.nodo(sid, tipo="semana", subtipo="Semana de representación", etiqueta=s["codigo"], titulo=s["tema"],
               estado=s["estado"], ruta=f"/informes/{s['id']}")
        if s["documento_id"]:
            g.arista(sid, f"doc:{s['documento_id']}", "informe", True, "su informe")
    pedidos = {pe["id"]: pe for pe in de_semanas.get("pedidos", [])}
    for pe in pedidos.values():
        if pe["documento_id"] is not None:
            g.arista(f"sr:{pe['semana_id']}", f"doc:{pe['documento_id']}", "pedido", True, "oficio del pedido")

    # Documentos RECIBIDOS (bandeja de entrada, 2026-10-06; servicios/entradas.py): cada
    # entrada es un nodo, unido a su remitente del directorio; el oficio que la responde
    # llega por las relaciones genéricas de abajo (`doc:N` → `entrada:M`). Son de la Mesa de Partes: por
    # «recibidos.v1» (Punku P2); sin ella, el mapa no los muestra.
    recibidos = opcional("recibidos.v1")
    for e in await recibidos.todas() if recibidos is not None else ():
        eid = f"entrada:{e['id']}"
        g.nodo(eid, tipo="entrada", subtipo="Documento recibido",
               etiqueta=e["documento"] or (f"STD {e['std_numero']}" if e["std_numero"] else "Recibido"),
               titulo=e["asunto"] or "", estado=e["estado"], fecha=e["fecha_documento"] or e["fecha_recepcion"] or "",
               institucion=e["remitente"] or "", atencion=e.get("atencion") or "",
               ruta=f"/recibidos?ver={e['id']}")
        # Lo que une lo recibido con NUESTROS oficios (2026-12-08): el que lo responde y aquel al que responde. La
        # Mesa de Partes los guarda (`respuesta_documento_id`, `responde_a_documento_id`) y hasta hoy solo llegaban
        # al mapa si alguien además los citaba en el texto: sin esto, la ficha de una institución no podía decir qué
        # le falta responder a la entidad.
        if e.get("respuesta_documento_id"):
            g.arista(f"doc:{e['respuesta_documento_id']}", eid, "responde", True, "responde a")
        if e.get("responde_a_documento_id"):
            g.arista(eid, f"doc:{e['responde_a_documento_id']}", "responde", True, "responde a")
        if e["remitente_persona_id"]:
            p = next((x for x in personas if x.id == e["remitente_persona_id"]), None)
            if p is not None:
                g.arista(eid, nodo_persona(p), "remitente", True, "enviado por")
        if e["remitente_institucion_id"] and e["remitente_institucion_id"] in instituciones:
            g.arista(eid, nodo_institucion(instituciones[e["remitente_institucion_id"]]), "emitido_por", True, "emitido por")

    # Relaciones genéricas (2026-10-06): lo que cita o menciona cada texto (nodos
    # `referencia` del editor, citas en los textos del informe SR) y lo que el sistema
    # asoció solo (el oficio que presenta un informe). Son fiables: alguien eligió la
    # cita, o el sistema la dedujo sin ambigüedad. Normas, libros y pedidos aparecen
    # como nodos propios solo si algo los cita.
    persona_por_id = {p.id: p for p in personas}
    for r in (SimpleNamespace(**x) for x in de_documentos.get("genericas", [])):
        destino = r.destino
        pref, _, ident = destino.partition(":")
        datos = r.datos or {}
        if datos.get("destino_eliminado"):
            continue  # cita a algo que se eliminó (servicios/eliminacion.limpiar_relaciones)
        if pref == "norma":
            g.nodo(destino, tipo="norma", subtipo="Norma", etiqueta=_etiqueta_norma(r.texto), titulo=r.texto,
                   url=datos.get("url", ""))
        elif pref == "libro":
            g.nodo(destino, tipo="libro", subtipo="Libro (biblioteca)", etiqueta=r.texto or f"calibre:{ident}",
                   titulo=datos.get("cita", "") or r.texto, cita=datos.get("cita", ""))
        elif pref == "zotero":   # obra citada desde Zotero (2026-10-06); se dibuja como un libro
            g.nodo(destino, tipo="libro", subtipo="Obra (Zotero)", etiqueta=r.texto or f"zotero:{ident}",
                   titulo=datos.get("cita", "") or r.texto, cita=datos.get("cita", ""))
        elif pref == "persona" and ident.isdigit():
            p = persona_por_id.get(int(ident))
            if p is not None:
                nodo_persona(p)
        elif pref == "inst" and ident.isdigit() and int(ident) in instituciones:
            nodo_institucion(instituciones[int(ident)])
        elif pref == "pedido" and ident.isdigit():
            pe = pedidos.get(int(ident))
            if pe is not None:
                g.nodo(destino, tipo="pedido", subtipo="Pedido", etiqueta=pe["codigo"],
                       titulo=pe["pedido"], ruta=f"/informes/{pe['semana_id']}")
                g.arista(f"sr:{pe['semana_id']}", destino, "pedido", True, "pedido de la semana")
        g.arista(r.origen, destino, r.tipo, True, ETIQUETA_RELACION.get(r.tipo, "relacionado con"))

    # Inteligencia Legislativa (Yachay Y2, 2026-10-28): las normas con sus relaciones (modifica, deroga, reglamenta…) y
    # los proyectos del Congreso que tocan una norma de la colección o que alguien sigue, por «normas.v1». Sus ids son
    # los del Mapa (`norma:ley-27444`): se unen con las normas que ya citan los documentos. Lo confirmado por un asesor
    # es fiable; lo propuesto por las reglas, punteado.
    de_normas = await _parte("normas.v1")
    for n in de_normas.get("normas", []):
        g.nodo(n["id"], tipo="norma", subtipo="Norma de la colección" if n.get("en_coleccion") else "Norma",
               etiqueta=n["etiqueta"], titulo=n["titulo"], estado=n.get("estado", ""), ruta=n["ruta"])
    for p in de_normas.get("proyectos", []):
        g.nodo(p["id"], tipo="congreso", subtipo="Proyecto del Congreso", etiqueta=p["etiqueta"], titulo=p["titulo"],
               estado=p["estado"], ruta=p["ruta"])
    # Los temas de los cuadernos (Y4), unidos a las normas que estudian.
    for t in de_normas.get("temas", []):
        g.nodo(t["id"], tipo="tema", subtipo="Tema de los cuadernos", etiqueta=t["etiqueta"], titulo=t["titulo"], ruta=t["ruta"])
    for r in de_normas.get("relaciones", []):
        g.arista(r["origen"], r["destino"], r["tipo"], r["fiable"], r["etiqueta"])
    # Las tareas y los eventos que vinculan algo de lo dibujado (2026-11-12): «tareas.v1».mapa (un Minka anterior no lo da).
    minka = opcional("tareas.v1")
    del_mapa = getattr(minka, "mapa", None) if minka is not None else None
    if del_mapa is not None:
        unir_tareas_y_eventos(g, await del_mapa())
    # Las fichas de caso de la Mesa de Partes (2026-11-14): «recibidos.v1».mapa_casos (una Punku anterior no lo da).
    casos_del_mapa = getattr(recibidos, "mapa_casos", None) if recibidos is not None else None
    if casos_del_mapa is not None:
        unir_casos(g, await casos_del_mapa())
    # El proyecto de la entidad y el mismo en el Congreso, por su número oficial (2026-11-12).
    normas = opcional("normas.v1")
    await unir_con_el_congreso(g, proyectos, getattr(normas, "proyecto", None) if normas is not None else None)

    # El equipo: quién creó cada documento y quién está en cada proyecto. Es
    # dato interno (como la autoría de las versiones): no lo ve el invitado.
    if ver_autoria:
        usuarios = {u.id: u for u in (await sesion.execute(select(Usuario))).scalars().all()}

        def nodo_usuario(uid: int | None) -> str | None:
            u = usuarios.get(uid) if uid else None
            if not u:
                return None
            nid = f"usuario:{u.id}"
            g.nodo(nid, tipo="usuario", subtipo="Equipo", etiqueta=u.nombre_completo, titulo=u.cargo or "")
            return nid

        for d in docs:
            if (u := nodo_usuario(d["responsable_id"] or d["creado_por"])):
                g.arista(u, f"doc:{d['id']}", "equipo", True, "a cargo de" if d["responsable_id"] else "elaboró")
        for p in proyectos:
            if (u := nodo_usuario(p["responsable_id"])):
                g.arista(u, f"pl:{p['id']}", "equipo", True, "responsable de")
        for m in de_proyectos.get("miembros", []):
            if (u := nodo_usuario(m["usuario_id"])):
                g.arista(u, f"pl:{m['proyecto_id']}", "equipo", True, "integra")

    return unir_respuestas_duplicadas(g.salida())


RE_IDEA = re.compile(r"inteligencia:idea:(\d+)")


def ideas_de_fuentes(fuentes: list[dict]) -> list[tuple[int, int]]:
    """[(proyecto, idea)] de las fuentes `inteligencia:idea:N` de los proyectos, sin repetir (pura)."""
    pares: list[tuple[int, int]] = []
    for f in fuentes:
        m = RE_IDEA.fullmatch((f.get("clave_externa") or "").strip())
        if m and (par := (int(f["proyecto_id"]), int(m.group(1)))) not in pares:
            pares.append(par)
    return pares


async def unir_ideas(g: Grafo, fuentes: list[dict], pedir=None) -> int:
    """Suma al mapa cada idea de ley de la que nació un proyecto (nodo `idea:N`, unido «viene de la idea»); el título lo
    da «cuadernos.v1».ideas_por_id (o `pedir`, en las pruebas). → cuántas ideas dibujó."""
    pares = ideas_de_fuentes(fuentes)
    if not pares:
        return 0
    if pedir is None:
        cap = opcional("cuadernos.v1")
        pedir = getattr(cap, "ideas_por_id", None) if cap is not None else None
    if pedir is None:
        return 0
    try:
        ideas = {int(k): v for k, v in (await pedir(sorted({i for _, i in pares}))).items()}
    except Exception:  # noqa: BLE001 (sin la base de Inteligencia Legislativa, el mapa sigue sin las ideas)
        return 0
    for pid, iid in pares:
        idea = ideas.get(iid)
        if idea is None:
            continue
        g.nodo(f"idea:{iid}", tipo="idea", subtipo="Idea de ley", etiqueta=(idea.get("titulo") or "Idea de ley")[:60],
               titulo=idea.get("titulo") or "", estado=idea.get("estado") or "", ruta=idea.get("ruta") or f"/inteligencia/idea/{iid}")
        g.arista(f"pl:{pid}", f"idea:{iid}", "idea", True, "viene de la idea")
    return len({i for _, i in pares if i in ideas})


def _codigo(etiqueta: str) -> str:
    """«Oficio N° 000821-2026-GRA/DREA-UGELPSS-D» y «000821-2026-GRA/DREA-UGELPSS-D» → la misma clave: desde la primera
    cifra (o letra seguida de cifra), sin ceros a la izquierda ni signos (pura)."""
    t = unicodedata.normalize("NFKC", (etiqueta or "").replace("º", "°")).upper()
    partes = re.split(r"\bN\s*\.?\s*[°º]|\bNRO\.?", t, maxsplit=1)
    resto = partes[1] if len(partes) > 1 else t
    m = re.search(r"[A-Z]?\d[\w\-/.]*", resto.replace(" ", ""))
    return re.sub(r"[^0-9A-Z]", "", m.group(0)).lstrip("0") if m else ""


def unir_respuestas_duplicadas(mapa: dict) -> dict:
    """Una respuesta registrada DOS veces —como respuesta externa en Gestión documental y como recibido en la Mesa de
    Partes— es un solo punto (2026-11-08, Edison: «¿en qué se diferencia el punto 11 de los demás?»): el recibido se queda
    con las relaciones y los archivos de la respuesta externa, que deja de dibujarse. Se reconocen por responder al mismo
    documento con el mismo número (pura)."""
    nodos = {n["id"]: n for n in mapa["nodos"]}
    responde: dict[str, set[str]] = {}
    for a in mapa["aristas"]:
        s, t = a["source"], a["target"]
        if s.startswith("entrada:") and t.startswith("doc:"):
            responde.setdefault(s, set()).add(t)
        elif s.startswith("doc:") and t.startswith("entrada:"):
            responde.setdefault(t, set()).add(s)
    por_clave: dict[tuple[str, str], str] = {}
    for eid, docs in responde.items():
        c = _codigo(nodos.get(eid, {}).get("etiqueta", ""))
        if c:
            for d in docs:
                por_clave[(d, c)] = eid
    reemplazo: dict[str, str] = {}
    for a in mapa["aristas"]:
        s, t = a["source"], a["target"]
        if s.startswith("doc:") and t.startswith("ext:"):
            e = por_clave.get((s, _codigo(nodos.get(t, {}).get("etiqueta", ""))))
            if e:
                reemplazo[t] = e
    if not reemplazo:
        return mapa
    ya_responde = {(e, d) for e, docs in responde.items() for d in docs}
    aristas, vistas = [], set()
    for a in mapa["aristas"]:
        s, t = reemplazo.get(a["source"], a["source"]), reemplazo.get(a["target"], a["target"])
        clave = (s, t, a["tipo"])
        # «doc respondido por ext» pasa a ser «doc respondido por el recibido», que ya está como «responde a».
        if s == t or clave in vistas or (a["source"] in reemplazo or a["target"] in reemplazo) and (t, s) in ya_responde:
            continue
        vistas.add(clave)
        aristas.append({**a, "source": s, "target": t})
    for ext, e in reemplazo.items():
        if e in nodos and ext in nodos:
            nodos[e] = {**nodos[e], "tambien_externo": nodos[ext].get("etiqueta", ""), "unido_de": [*nodos[e].get("unido_de", []), ext]}
    return {**mapa, "nodos": [n for nid, n in nodos.items() if nid not in reemplazo], "aristas": aristas}


def completar_cadenas(completo: dict, sub: dict) -> dict:
    """La vecindad con la persona y la institución de cada recibido o respuesta que tiene (2026-11-08, Edison: «estos
    documentos no tienen personas ni instituciones»): a dos saltos del foco, el remitente de otra respuesta quedaba fuera
    del alcance; así cada cadena llega completa (pura)."""
    ids = {n["id"] for n in sub["nodos"]}
    respuestas = {i for i in ids if i.startswith(("entrada:", "ext:"))}
    nuevos = set()
    aristas = list(sub["aristas"])
    for a in completo["aristas"]:
        s, t = a["source"], a["target"]
        if s in respuestas and t.startswith(("persona:", "inst:")) or t in respuestas and s.startswith(("persona:", "inst:")):
            otro = t if s in respuestas else s
            if otro not in ids:
                nuevos.add(otro)
            if a not in aristas:
                aristas.append(a)
    if not nuevos and len(aristas) == len(sub["aristas"]):
        return sub
    todos = ids | nuevos
    # Entre lo nuevo, también la persona → su institución.
    for a in completo["aristas"]:
        if a["source"] in nuevos and a["target"] in todos and a not in aristas or a["target"] in nuevos and a["source"] in todos and a not in aristas:
            if a["tipo"] in ("trabaja_en",):
                aristas.append(a)
    return {**sub, "nodos": sub["nodos"] + [n for n in completo["nodos"] if n["id"] in nuevos], "aristas": aristas}


def vecindad(grafo: dict, foco: str, saltos: int = 1, excluir: frozenset[str] = frozenset({"copia", "equipo"})) -> dict:
    """Solo `foco` y lo que está a `saltos` de él (el «mapa local» de la
    ventanita de un documento o proyecto). Sin copias de rutina ni equipo:
    unirían el documento con casi todo."""
    aristas = [a for a in grafo["aristas"] if a["tipo"] not in excluir]
    cerca = {foco}
    frontera = {foco}
    for _ in range(max(1, min(saltos, 2))):
        nueva = set()
        for a in aristas:
            if a["source"] in frontera and a["target"] not in cerca:
                nueva.add(a["target"])
            if a["target"] in frontera and a["source"] not in cerca:
                nueva.add(a["source"])
        cerca |= nueva
        frontera = nueva
    return {
        "nodos": [n for n in grafo["nodos"] if n["id"] in cerca],
        "aristas": [a for a in aristas if a["source"] in cerca and a["target"] in cerca],
    }


# --- correspondencia: quién respondió lo enviado (puras) ---------------------
# Estadísticas y el Mapa leen lo MISMO (Edison 2026-10-19: «que estadísticas y el módulo de
# relaciones trabajen de manera colaborativa»): las cifras de respuesta salen de las aristas
# de este grafo, y el mapa las muestra en la ficha de cada institución, persona y oficio.

ESTADOS_ENVIADOS = {"ENVIADO", "OBSERVADO_ENVIADO"}


def _dia(texto: str | None):
    from datetime import date

    try:
        return date.fromisoformat(str(texto or "")[:10])
    except ValueError:
        return None


def respuestas(mapa: dict) -> dict[str, list[dict]]:
    """`doc:N` → los nodos que lo responden: el externo registrado como «respondido por»,
    otro documento del sistema que «responde a» él, o un recibido que lo contesta
    (`entrada:M` → `doc:N`, servicios/entradas.py). Lo que NUESTRO oficio responde no cuenta."""
    nodos = {n["id"]: n for n in mapa["nodos"]}
    salida: dict[str, list[dict]] = {}
    for a in mapa["aristas"]:
        origen, destino, tipo = a["source"], a["target"], a["tipo"]
        if tipo == "respondido" and origen.startswith("doc:"):
            doc, resp = origen, destino
        elif tipo == "responde" and destino.startswith("doc:"):
            doc, resp = destino, origen
        else:
            continue
        if resp in nodos:
            salida.setdefault(doc, []).append(nodos[resp])
    return salida


def _promedio(dias: list[int]) -> int | None:
    return round(sum(dias) / len(dias)) if dias else None


def _de_quien(mapa: dict, nodos: dict) -> tuple[dict[str, set[str]], dict[str, set[str]]]:
    """(quién envía cada respuesta, a qué institución pertenece cada persona): las aristas «enviado por» y «emitido
    por» de los recibidos y externos, y «trabaja en» del directorio. Sirven para atribuir una respuesta a UNO de los
    destinatarios de un oficio múltiple (2026-10-28)."""
    remite: dict[str, set[str]] = {}
    trabaja: dict[str, set[str]] = {}
    for a in mapa["aristas"]:
        if a["tipo"] in ("remitente", "emitido_por") and a["target"] in nodos:
            remite.setdefault(a["source"], set()).add(a["target"])
        elif a["tipo"] == "trabaja_en":
            trabaja.setdefault(a["source"], set()).add(a["target"])
    return remite, trabaja


def respondidos_por_destino(destinos: list[str], respuestas_doc: list[dict], nodos: dict,
                            remite: dict[str, set[str]], trabaja: dict[str, set[str]]) -> dict[str, list[dict]]:
    """{destinatario: las respuestas que le corresponden} (pura). Con un solo destinatario (una persona, con o sin su
    institución), toda respuesta es suya. Con varios (el oficio múltiple), solo la que envía esa persona, su institución
    o alguien de ella: antes una sola respuesta daba por respondidos a todos (2026-10-28, Edison: «llevar quién ya
    respondió y quién falta»)."""
    personas = [d for d in destinos if nodos.get(d, {}).get("tipo") == "persona"]
    if len(personas) <= 1 and (personas or len([d for d in destinos if nodos.get(d, {}).get("tipo") == "institucion"]) <= 1):
        return {d: list(respuestas_doc) for d in destinos}
    salida: dict[str, list[dict]] = {d: [] for d in destinos}
    for r in respuestas_doc:
        de = set(remite.get(r["id"], set()))
        for x in list(de):
            de |= trabaja.get(x, set())
        for d in destinos:
            if de & ({d} | trabaja.get(d, set())):
                salida[d].append(r)
    return salida


def correspondencia(mapa: dict, hoy) -> dict:
    """De los oficios enviados: cuántos tienen respuesta, en cuántos días (de la fecha del
    oficio a la de la respuesta) y, por institución y persona destinataria (las aristas
    «dirigido a» del mapa), lo mismo. `pendientes`: los enviados sin respuesta, del más
    antiguo al más reciente. `por_nodo` alimenta las fichas del mapa."""
    nodos = {n["id"]: n for n in mapa["nodos"]}
    resp = respuestas(mapa)
    destinos: dict[str, list[str]] = {}
    for a in mapa["aristas"]:
        if a["tipo"] == "destinatario" and a["source"].startswith("doc:") and a["target"] in nodos:
            if nodos[a["target"]]["tipo"] in ("institucion", "persona"):
                destinos.setdefault(a["source"], []).append(a["target"])
    por_doc: dict[str, dict] = {}
    for n in mapa["nodos"]:
        if n.get("tipo") != "documento" or n.get("estado") not in ESTADOS_ENVIADOS:
            continue
        emitido = _dia(n.get("fecha"))
        fechas = sorted(f for f in (_dia(r.get("fecha")) for r in resp.get(n["id"], [])) if f)
        dias = (fechas[0] - emitido).days if emitido and fechas and fechas[0] >= emitido else None
        por_doc[n["id"]] = {
            "respondido": n["id"] in resp, "dias": dias,
            "espera": (hoy - emitido).days if emitido and n["id"] not in resp else None,
        }
    remite, trabaja = _de_quien(mapa, nodos)
    por_nodo: dict[str, dict] = {}
    for doc, d in por_doc.items():
        lista = list(dict.fromkeys(destinos.get(doc, [])))
        suyas = respondidos_por_destino(lista, resp.get(doc, []), nodos, remite, trabaja)
        emitido = _dia(nodos[doc].get("fecha"))
        faltan = []
        for destino in lista:
            fila = por_nodo.setdefault(destino, {"enviados": 0, "respondidos": 0, "_dias": []})
            fila["enviados"] += 1
            if suyas[destino]:
                fila["respondidos"] += 1
                fechas = sorted(f for f in (_dia(r.get("fecha")) for r in suyas[destino]) if f)
                if emitido and fechas and fechas[0] >= emitido:
                    fila["_dias"].append((fechas[0] - emitido).days)
            else:
                faltan.append(destino)
        d["faltan"] = faltan
    for fila in por_nodo.values():
        fila["sin_respuesta"] = fila["enviados"] - fila["respondidos"]
        fila["dias_promedio"] = _promedio(fila.pop("_dias"))
    instituciones = sorted(
        ({"foco": nid, "nombre": nodos[nid].get("titulo") or nodos[nid].get("etiqueta") or "", **fila}
         for nid, fila in por_nodo.items() if nodos[nid]["tipo"] == "institucion"),
        key=lambda f: (-f["enviados"], f["nombre"]),
    )
    pendientes = sorted(
        ({"foco": doc, "numero": nodos[doc].get("etiqueta") or "", "asunto": nodos[doc].get("titulo") or "",
          "fecha": nodos[doc].get("fecha") or "", "espera": d["espera"],
          "destino": ", ".join(nodos[x].get("etiqueta") or "" for x in dict.fromkeys(destinos.get(doc, []))
                               if nodos[x]["tipo"] == "institucion")}
         for doc, d in por_doc.items() if not d["respondido"]),
        key=lambda f: (-(f["espera"] or -1), f["numero"]),
    )
    dias = [d["dias"] for d in por_doc.values() if d["dias"] is not None]
    respondidos = sum(1 for d in por_doc.values() if d["respondido"])
    return {
        "enviados": len(por_doc), "respondidos": respondidos, "sin_respuesta": len(por_doc) - respondidos,
        "dias_promedio": _promedio(dias),
        # Enteras (2026-10-22, Edison: «en estadísticas solo muestra los últimos o relevantes; que pueda mostrar
        # todo»): quien las muestra decide cuántas (Estadísticas: 12 y 10, o todas con «Ver todo»).
        "por_institucion": instituciones,
        "pendientes": pendientes,
        "por_nodo": por_nodo, "por_doc": por_doc,
    }


# Un recibido PIDE respuesta salvo que la Mesa de Partes lo haya marcado de conocimiento (punku/modelos.py,
# `atencion`: responder | agendar | emitir_opinion | interceder | conocimiento).
SOLO_CONOCIMIENTO = {"", "conocimiento"}


def atencion_de_recibidos(mapa: dict, hoy) -> dict:
    """La OTRA MITAD de la correspondencia (2026-12-08, Edison: «contabilidad exacta de ambas partes»): de lo que nos
    mandaron, qué se respondió y qué falta. Un recibido está respondido si un oficio nuestro lo responde
    (`doc:N` → `entrada:M`) o si la Mesa de Partes lo dejó en «respondida»; `dias` va de su fecha a la del oficio y
    `espera`, de su fecha a hoy. `requiere` distingue lo que pide respuesta de lo que llegó solo de conocimiento.
    `por_nodo` suma lo de cada remitente (institución o persona) para su ficha del mapa. Pura."""
    nodos = {n["id"]: n for n in mapa["nodos"]}
    responde: dict[str, list[dict]] = {}
    remitentes: dict[str, list[str]] = {}
    for a in mapa["aristas"]:
        if a["tipo"] == "responde" and a["target"].startswith("entrada:") and a["source"] in nodos:
            responde.setdefault(a["target"], []).append(nodos[a["source"]])
        elif a["tipo"] in ("remitente", "emitido_por") and a["source"].startswith("entrada:"):
            if nodos.get(a["target"], {}).get("tipo") in ("institucion", "persona"):
                remitentes.setdefault(a["source"], []).append(a["target"])
    por_entrada: dict[str, dict] = {}
    for n in mapa["nodos"]:
        if n.get("tipo") != "entrada" or n.get("estado") == "archivada":
            continue
        llego = _dia(n.get("fecha"))
        fechas = sorted(f for f in (_dia(r.get("fecha")) for r in responde.get(n["id"], [])) if f)
        respondido = bool(responde.get(n["id"])) or n.get("estado") == "respondida"
        por_entrada[n["id"]] = {
            "respondido": respondido,
            "dias": (fechas[0] - llego).days if llego and fechas and fechas[0] >= llego else None,
            "espera": (hoy - llego).days if llego and not respondido else None,
            "requiere": n.get("atencion", "") not in SOLO_CONOCIMIENTO,
        }
    por_nodo: dict[str, dict] = {}
    for eid, d in por_entrada.items():
        for destino in dict.fromkeys(remitentes.get(eid, [])):
            fila = por_nodo.setdefault(destino, {"recibidos": 0, "respondidos": 0, "por_responder": 0, "_dias": []})
            fila["recibidos"] += 1
            if d["respondido"]:
                fila["respondidos"] += 1
                if d["dias"] is not None:
                    fila["_dias"].append(d["dias"])
            elif d["requiere"]:
                fila["por_responder"] += 1
    for fila in por_nodo.values():
        fila["dias_promedio"] = _promedio(fila.pop("_dias"))
    return {"por_entrada": por_entrada, "por_nodo": por_nodo}


def anotar_correspondencia(mapa: dict, hoy) -> dict:
    """El mapa con la correspondencia en sus nodos: `correspondencia` (lo que se le envió) y `recibidos` (lo que
    mandó) en cada institución y persona, y `respuesta` en cada oficio enviado y en cada recibido: las dos
    direcciones, para que la ficha del mapa agrupe sus conexiones y cuadre las cuentas."""
    c = correspondencia(mapa, hoy)
    r = atencion_de_recibidos(mapa, hoy)
    nodos = []
    for n in mapa["nodos"]:
        extra = {}
        if n["id"] in c["por_nodo"]:
            extra["correspondencia"] = c["por_nodo"][n["id"]]
        if n["id"] in r["por_nodo"]:
            extra["recibidos"] = r["por_nodo"][n["id"]]
        if n["id"] in c["por_doc"]:
            extra["respuesta"] = c["por_doc"][n["id"]]
        elif n["id"] in r["por_entrada"]:
            extra["respuesta"] = r["por_entrada"][n["id"]]
        nodos.append({**n, **extra} if extra else n)
    return {**mapa, "nodos": nodos}


# --- los archivos de cada documento (solo en el mapa local) -----------------

# Qué es cada archivo según su categoría (las de `Adjunto.categoria`; los
# prefijos de nombre correspondientes, en servicios/nombres.py).
ARCHIVO = {
    "firmado": ("Documento firmado", "firmado", "su versión firmada"),
    "recepcion": ("Cargo de recepción", "recepcion", "su cargo de recepción"),
    # El cargo de una persona con copia (2026-11-08): la misma forma; su respuesta sale de él como la del destinatario.
    "recepcion_copia": ("Cargo de recepción de una copia", "recepcion", "el cargo de una copia"),
    "respuesta": ("Archivo de la respuesta", "respuesta", "archivo de la respuesta"),
    "": ("Adjunto", "adjunto", "adjunto"),
}


def agregar_archivos(sub: dict, adjuntos: list, foco: str, expediente: str | None = None) -> dict:
    """Suma a la vecindad `sub` los archivos de sus documentos: los del foco y
    los de los documentos a un salto de él (más lejos, el mapa se llenaría de
    papeles ajenos). El archivo de una respuesta externa cuelga de esa
    respuesta si está a la vista; si no, de su documento. `expediente` es el
    nombre del expediente del foco, si existe. Pura: recibe los adjuntos ya
    leídos (cualquier objeto con los campos de `Adjunto`)."""
    ids = {n["id"] for n in sub["nodos"]}
    cerca = {foco}
    for a in sub["aristas"]:
        if a["source"] == foco:
            cerca.add(a["target"])
        elif a["target"] == foco:
            cerca.add(a["source"])
    docs = {nid for nid in cerca if nid.startswith("doc:")}
    por_id = {n["id"]: n for n in sub["nodos"]}
    # Una respuesta externa unida a su recibido (unir_respuestas_duplicadas): sus archivos cuelgan del recibido.
    alias = {ext: n["id"] for n in sub["nodos"] for ext in n.get("unido_de", [])}

    def unir(origen: str, nodo: dict, tipo: str, etiqueta: str) -> None:
        sub["nodos"].append({**nodo, "grado": 1})
        sub["aristas"].append({"source": origen, "target": nodo["id"], "tipo": tipo, "fiable": True, "etiqueta": etiqueta})
        if origen in por_id:
            por_id[origen]["grado"] = por_id[origen].get("grado", 0) + 1

    for adj in adjuntos:
        doc = f"doc:{adj.documento_id}"
        if doc not in docs:
            continue
        subtipo, tipo, etiqueta = ARCHIVO.get(adj.categoria or "", ARCHIVO[""])
        externo = f"ext:{adj.relacion_id}" if adj.relacion_id else ""
        origen = externo if externo in ids else alias.get(externo) or doc
        fecha = adj.subido_en.date().isoformat() if getattr(adj, "subido_en", None) else ""
        unir(origen, {
            "id": f"archivo:{adj.id}", "tipo": "archivo", "subtipo": subtipo, "categoria": tipo,
            "etiqueta": adj.etiqueta or adj.nombre_original, "titulo": adj.nombre_original, "fecha": fecha,
            "archivo": f"/api/documentos/{adj.documento_id}/adjuntos/{adj.id}", "nombre": adj.nombre_original,
            "documento": adj.documento_id,
            # El cargo dice de qué destinatario es SOLO por su etiqueta: sin ella, el rótulo es el nombre del archivo
            # (el asunto del oficio, igual en todos los cargos de un múltiple) y no sirve para emparejar respuestas.
            **({"destinatario": (adj.etiqueta or "").strip()} if tipo == "recepcion" else {}),
        }, tipo, etiqueta)
    if expediente and foco.startswith("doc:") and foco in ids:
        did = int(foco.split(":", 1)[1])
        unir(foco, {
            "id": f"expediente:{did}", "tipo": "archivo", "subtipo": "Expediente", "categoria": "expediente",
            "etiqueta": "Expediente", "titulo": expediente, "archivo": f"/api/documentos/{did}/expediente",
            "nombre": expediente, "documento": did,
        }, "expediente", "su expediente")
    return sub


async def con_archivos(sesion: AsyncSession, sub: dict, foco: str) -> dict:
    """La vecindad de `foco` con los archivos de sus documentos (sus adjuntos y, si el foco es un documento, su
    expediente en disco), por «documentos.v1»."""
    from types import SimpleNamespace

    docs = [int(n["id"].split(":", 1)[1]) for n in sub["nodos"] if n["id"].startswith("doc:")]
    documentos = opcional("documentos.v1")
    if docs and documentos is not None:
        foco_doc = int(foco.split(":", 1)[1]) if foco.startswith("doc:") and foco.split(":", 1)[1].isdigit() else None
        a = await documentos.archivos(docs, foco_doc)
        sub = agregar_archivos(sub, [SimpleNamespace(**x) for x in a["adjuntos"]], foco, a["expediente"])
    # De qué destinatario es cada respuesta y los anexos de cada recibido, por «recibidos.v1» (2026-11-08).
    recibidos = opcional("recibidos.v1")
    if recibidos is not None:
        entradas = [int(n["id"].split(":", 1)[1]) for n in sub["nodos"] if n["id"].startswith("entrada:")]
        try:
            por_dest = await recibidos.respuestas_por_destinatario(docs) if entradas and docs else {}
            anexos = await recibidos.anexos(entradas) if entradas else {}
        except AttributeError:   # una Mesa de Partes de antes: sin esto, el mapa como antes
            por_dest, anexos = {}, {}
        sub = agregar_respuestas_por_cargo(sub, por_dest)
        sub = agregar_anexos_de_recibidos(sub, anexos)
    return sub


def _cargo_de(cargos: list[tuple[str, str]], destinatario: str) -> str | None:
    """El cargo de recepción de `destinatario` entre los `cargos` [(id, destinatario normalizado)] de un documento, o None
    si no se sabe con certeza (pura). Primero el mismo nombre; si no, el único cargo cuyo destinatario contiene al de la
    respuesta, o al revés, palabra por palabra («UGEL Sucre» ⊂ «Director de la UGEL Sucre»). Un cargo sin destinatario
    no se elige nunca, y entre dos cargos posibles no se elige ninguno: antes se tomaba el primero y en el OM-0013
    (2026-11-08) las respuestas de la UGEL Sucre y de la UGEL Huanta colgaban del mismo cargo."""
    clave = normalizar(destinatario)
    if not clave:
        return None
    exactos = [c for c, rot in cargos if rot == clave]
    if exactos:
        return exactos[0]
    palabras = set(clave.split())
    parecidos = {rot: c for c, rot in cargos if rot and (set(rot.split()) <= palabras or palabras <= set(rot.split()))}
    return next(iter(parecidos.values())) if len(parecidos) == 1 else None


def agregar_respuestas_por_cargo(sub: dict, por_destinatario: dict) -> dict:
    """Une cada CARGO de recepción de un documento con la respuesta de ese destinatario (2026-11-08, Edison: «del cargo de
    recepción recién salen los recibidos»; un cargo puede tener varias respuestas, de varias personas). El destinatario de
    cada respuesta lo dice la Mesa de Partes (el control «quién respondió y quién falta»); el del cargo, su etiqueta
    (`destinatario` del nodo, `_cargo_de`). Un cargo que no dice de quién es no recibe respuestas (pura)."""
    ids = {n["id"] for n in sub["nodos"]}
    cargos: dict[int, list[tuple[str, str]]] = {}
    for n in sub["nodos"]:
        if n.get("tipo") == "archivo" and n.get("categoria") == "recepcion" and n.get("documento"):
            rot = n["destinatario"] if "destinatario" in n else n.get("etiqueta", "")
            cargos.setdefault(int(n["documento"]), []).append((n["id"], normalizar(rot or "")))
    for did, respuestas in (por_destinatario or {}).items():
        for eid, destinatario in respuestas.items():
            entrada = f"entrada:{eid}"
            cargo = _cargo_de(cargos.get(int(did), []), destinatario)
            if cargo and entrada in ids:
                sub["aristas"].append({"source": cargo, "target": entrada, "tipo": "respuesta_destinatario", "fiable": True,
                                       "etiqueta": "respuesta de este destinatario"})
    return sub


def agregar_anexos_de_recibidos(sub: dict, anexos: dict) -> dict:
    """Los anexos de cada recibido, como archivos que cuelgan de él (2026-11-08: «el documento respuesta puede venir con
    varios documentos adjuntos») (pura)."""
    ids = {n["id"] for n in sub["nodos"]}
    for eid, lista in (anexos or {}).items():
        origen = f"entrada:{eid}"
        if origen not in ids:
            continue
        for x in lista:
            nid = f"anexo_rec:{x['id']}"
            if nid in ids:
                continue
            ids.add(nid)
            sub["nodos"].append({"id": nid, "tipo": "archivo", "subtipo": "Anexo del recibido", "categoria": "anexo",
                                 "etiqueta": x.get("titulo") or x.get("nombre") or "Anexo", "titulo": x.get("nombre") or "",
                                 "fecha": x.get("fecha") or "", "archivo": x.get("ruta"), "nombre": x.get("nombre") or "", "grado": 1})
            sub["aristas"].append({"source": origen, "target": nid, "tipo": "anexo", "fiable": True, "etiqueta": "su anexo"})
    return sub


# --- rendiciones de cuentas (2026-10-18) -------------------------------------
#
# Edison: «Vínculos al modo Obsidian, como en otros módulos». Una rendición (`rend:N`) se une a su Semana
# de representación, al memorando que pidió los viáticos, a su comisionado y a la otra rendición de su
# comisión; en el mapa local, además, sus comprobantes (un punto que lleva a la lista), sus otros sustentos
# y el PDF de los Anexos 3 y 4. Solo las rendiciones que la cuenta puede ver (las suyas, las que hizo como
# encargado y, para Administración, todas): el mapa no revela las de otros.


def _desde(grafo: dict) -> Grafo:
    g = Grafo()
    for n in grafo["nodos"]:
        g.nodos[n["id"]] = {k: v for k, v in n.items() if k != "grado"}
    for a in grafo["aristas"]:
        g.aristas[(a["source"], a["target"], a["tipo"])] = a
    return g


def unir_rendiciones(grafo: dict, rendiciones: list[dict]) -> dict:
    """Suma al grafo las rendiciones visibles. `rendiciones`: [{id, codigo, comisionado, corto, usuario_id,
    semana_id, documento_id, comision_id, estado, titulo}]. Las aristas a la semana y al memorando solo si
    esos nodos están (un documento oculto no aparece); el comisionado entra como nodo del equipo. Pura."""
    if not rendiciones:
        return grafo
    g = _desde(grafo)
    for r in rendiciones:
        rid = f"rend:{r['id']}"
        g.nodo(rid, tipo="rendicion", subtipo="Rendición de cuentas", etiqueta=f"{r['codigo']} · {r['corto'] or r['comisionado']}",
               titulo=r.get("titulo") or "", estado=r.get("estado") or "", ruta=f"/rendiciones/{r['id']}")
        if r.get("semana_id"):
            g.arista(rid, f"sr:{r['semana_id']}", "rendicion_semana", True, "de la semana")
        if r.get("documento_id"):
            g.arista(rid, f"doc:{r['documento_id']}", "rendicion_memorando", True, "memorando de viáticos")
        if r.get("usuario_id"):
            uid = f"usuario:{r['usuario_id']}"
            g.nodo(uid, tipo="usuario", subtipo="Equipo", etiqueta=r["comisionado"], titulo="")
            g.arista(uid, rid, "comisionado", True, "comisionado")
    por_comision: dict[int, list[str]] = {}
    for r in rendiciones:
        if r.get("comision_id"):
            por_comision.setdefault(r["comision_id"], []).append(f"rend:{r['id']}")
    for ids in por_comision.values():
        for i, a in enumerate(ids):
            for b in ids[i + 1:]:
                g.arista(a, b, "comision", True, "misma comisión")
    return g.salida()


def agregar_sustentos(sub: dict, rid: int, comprobantes: int, anexos: list[dict], pdf: str = "") -> dict:
    """En el mapa LOCAL de una rendición: un punto con sus comprobantes (lleva a la lista; serían decenas de
    puntos), cada otro sustento (boleta aérea, recibo de devolución) y el PDF de los Anexos 3 y 4, que se
    abren desde el mapa. `anexos`: [{id, descripcion, archivo}]. Pura."""
    foco = f"rend:{rid}"
    if foco not in {n["id"] for n in sub["nodos"]}:
        return sub

    def unir(nodo: dict, etiqueta: str) -> None:
        sub["nodos"].append({**nodo, "tipo": "archivo", "grado": 1})
        sub["aristas"].append({"source": foco, "target": nodo["id"], "tipo": nodo["categoria"], "fiable": True, "etiqueta": etiqueta})

    if comprobantes:
        unir({"id": f"comprobantes:{rid}", "subtipo": "Comprobantes", "categoria": "comprobantes",
              "etiqueta": f"{comprobantes} comprobante{'s' if comprobantes != 1 else ''}", "titulo": "Boletas, facturas y tickets de la rendición",
              "ruta": f"/rendiciones/{rid}?ver=comprobantes"}, "sus comprobantes")
    for a in anexos:
        unir({"id": f"anexo_rendicion:{a['id']}", "subtipo": "Otro sustento", "categoria": "anexo",
              "etiqueta": a.get("descripcion") or "Sustento", "titulo": a.get("descripcion") or "",
              "archivo": f"/api/rendiciones/{rid}/anexos/{a['id']}/archivo", "nombre": str(a.get("archivo") or "").split("/")[-1]},
             "otro sustento")
    if pdf:
        unir({"id": f"anexos_pdf:{rid}", "subtipo": "Anexos 3 y 4", "categoria": "documento", "etiqueta": "Anexos 3 y 4",
              "titulo": pdf, "archivo": f"/api/rendiciones/{rid}/documento.pdf", "nombre": pdf}, "su documento")
    return sub


# --- «mapa.v1»: el mapa para quien lo aprovecha (las Estadísticas de Gestión documental; Qillqasqa Q3c) -------------


async def _construir(ver_ocultos: bool, ver_autoria: bool) -> dict:
    from app.db import SesionAsincrona

    async with SesionAsincrona() as sesion:
        return await construir(sesion, ver_ocultos=ver_ocultos, ver_autoria=ver_autoria)


def _mapa_v1():
    from tiqsi import Superficie

    return Superficie("mapa.v1", {"construir": lambda: _construir, "nombre_de_persona": lambda: nombre_de_persona,
                                  "correspondencia": lambda: correspondencia},
                      donde="servicios/grafo.py")


MAPA_V1 = _mapa_v1()
