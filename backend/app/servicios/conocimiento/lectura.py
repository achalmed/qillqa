"""servicios/conocimiento/lectura.py — lee y valida el YAML de conocimiento institucional (el que devuelve el
asistente a partir de un ROF, un TUPA o un plan, o el que arma otra herramienta). Puro: no mira la base.

Formato «conocimiento-institucional», versión 1 (el prompt de `prompt.py` lo explica con un ejemplo):

    tipo: conocimiento-institucional
    version: 1
    entidad: {id: 12, nombre: …, siglas: …}
    fuente: {clave, tipo, titulo, norma, fecha_publicacion, vigente_desde, url, paginas}
    estructura: [{codigo, nombre, padre, categoria, trazo, banda, dentro}]     # opcional
    organigrama: {documento, trazos: {clase: continua | discontinua}, cabezas: [{a, b, vinculo}], leyenda: […]}   # opcional
    organos:
      - {id | nombre (+ padre), codigo, completo: [clases], hechos: [{clase, clave, titulo, texto, cita, pagina,
         origen_normativo, calidad, datos, destino | destino_id, vigente_desde, vigente_hasta}]}
    observaciones: [ … ]
"""
from __future__ import annotations

import re
from collections import Counter
from dataclasses import dataclass, field
from datetime import date

import yaml

from app.servicios.conocimiento import vocabulario as voc
from app.servicios.organigramas.criterios import CLASES as CATEGORIAS

# Qué puede unir a dos órganos que el oficial dibuja a la misma altura.
VINCULOS_DE_CABEZAS = ("coordinacion", "consultiva", "control", "jerarquica")
TIPO = "conocimiento-institucional"
VERSION = 1
MAX_TEXTO = 4_000_000
MAX_HECHOS = 20_000
MAX_LARGO_TEXTO = 8_000


@dataclass
class Lectura:
    entidad: dict = field(default_factory=dict)
    fuente: dict = field(default_factory=dict)
    estructura: list[dict] = field(default_factory=list)
    # Cómo dibuja el documento su organigrama, con los códigos de `estructura`; None si no lo dice.
    organigrama: dict | None = None
    # Lo que la estructura dice mal de sí misma: se ve antes de cargar, no entre las notas de la lectura.
    incoherencias: list[str] = field(default_factory=list)
    organos: list[dict] = field(default_factory=list)
    observaciones: list[str] = field(default_factory=list)
    avisos: list[str] = field(default_factory=list)

    @property
    def hechos(self) -> int:
        return sum(len(o["hechos"]) for o in self.organos)


def sin_cerca(texto: str) -> str:
    """El YAML sin la cerca ```yaml … ``` ni lo que el asistente escribe antes y después."""
    t = (texto or "").replace("\r\n", "\n").replace("\ufeff", "")
    cercas = re.findall(r"```[a-zA-Z]*\n(.*?)```", t, flags=re.S)
    if cercas:
        return max(cercas, key=len)
    return re.sub(r"^```[a-zA-Z]*\n?|```\s*$", "", t.strip())


def _t(v, largo: int = 400) -> str:
    if v is None:
        return ""
    if isinstance(v, (list, dict)):
        return ""
    return re.sub(r"[ \t]+", " ", str(v)).strip()[:largo]


def _fecha(v) -> date | None:
    """Una fecha AAAA-MM-DD (o solo el año: 1 de enero). Lo demás, nada."""
    if isinstance(v, date):
        return v
    t = _t(v, 20)
    m = re.fullmatch(r"(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?", t)
    if not m:
        m2 = re.fullmatch(r"(\d{1,2})/(\d{1,2})/(\d{4})", t)
        if not m2:
            return None
        m = re.match(r"(\d+)-(\d+)-(\d+)", f"{m2.group(3)}-{m2.group(2)}-{m2.group(1)}")
    try:
        return date(int(m.group(1)), int(m.group(2) or 1), int(m.group(3) or 1))
    except (ValueError, TypeError):
        return None


def _entero(v) -> int | None:
    try:
        return int(str(v).strip()) if v not in (None, "") else None
    except ValueError:
        return None


def _datos(v) -> dict:
    """`datos` de un hecho: un mapa llano de textos, números, listas de textos o listas de mapas llanos."""
    if not isinstance(v, dict):
        return {}
    limpio: dict = {}
    for k, x in list(v.items())[:40]:
        clave = _t(k, 60)
        if not clave or x is None or x == "":
            continue
        if isinstance(x, bool) or isinstance(x, (int, float)):
            limpio[clave] = x
        elif isinstance(x, date):
            limpio[clave] = x.isoformat()
        elif isinstance(x, list):
            items = []
            for i in x[:200]:
                if isinstance(i, dict):
                    items.append({_t(a, 60): (b if isinstance(b, (int, float, bool)) else _t(b, 1000)) for a, b in list(i.items())[:20]})
                elif i is not None:
                    items.append(_t(i, 1000))
            limpio[clave] = items
        elif isinstance(x, dict):
            limpio[clave] = {_t(a, 60): (b if isinstance(b, (int, float, bool)) else _t(b, 1000)) for a, b in list(x.items())[:20]}
        else:
            limpio[clave] = _t(x, 2000)
    return limpio


def leer_hecho(item: dict, orden: int, avisos: list[str], donde: str) -> dict | None:
    """Un hecho saneado, o None si no se entiende (con su aviso)."""
    clase = voc.clase_de(item.get("clase"))
    if not clase:
        avisos.append(f"{donde}: no se reconoce la clase «{_t(item.get('clase'), 40)}»; se deja de lado.")
        return None
    texto = _t(item.get("texto"), MAX_LARGO_TEXTO)
    titulo = _t(item.get("titulo"))
    datos = _datos(item.get("datos"))
    if not (texto or titulo or datos):
        avisos.append(f"{donde}: un hecho de clase «{clase}» llega vacío; se deja de lado.")
        return None
    calidad = voc.calidad_de(item.get("calidad")) if item.get("calidad") else "extraido"
    if not calidad:
        avisos.append(f"{donde}: calidad «{_t(item.get('calidad'), 40)}» desconocida; queda «por verificar».")
        calidad = "por_verificar"
    cita = _t(item.get("cita"), 200)
    if calidad == "extraido" and not cita:
        # Lo que se dice extraído de la fuente lleva su cita; sin ella no se puede comprobar.
        calidad = "por_verificar"
        avisos.append(f"{donde}: «{(titulo or texto)[:60]}» se dice extraído y no trae cita; queda «por verificar».")
    if clase == "relacion":
        tipo = _t(datos.get("tipo"), 30).lower().replace(" ", "_")
        datos["tipo"] = tipo if tipo in voc.RELACIONES else "otro"
        destino = _t(item.get("destino"), 300) or _t(datos.get("destino"), 300)
        if destino:
            datos["destino"] = destino
    return {
        "clase": clase, "clave": _t(item.get("clave"), 120), "orden": orden, "titulo": titulo, "texto": texto,
        "datos": datos, "destino_id": _entero(item.get("destino_id")), "cita": cita,
        "pagina": _t(item.get("pagina"), 20), "origen_normativo": _t(item.get("origen_normativo"), 400),
        "calidad": calidad, "vigente_desde": _fecha(item.get("vigente_desde")),
        "vigente_hasta": _fecha(item.get("vigente_hasta")),
    }


def _ordenar_padres(nodos: list[dict], avisos: list[str]) -> None:
    """Un `padre` que no está o que cierra un círculo dejaba al órgano y a los suyos fuera del árbol sin decirlo, y la carga los
    habría desactivado. Queda sin padre declarado, que es conservar el lugar que ya tiene, y se avisa."""
    repetidos = sorted(c for c, v in Counter(n["codigo"] for n in nodos).items() if v > 1)
    if repetidos:
        avisos.append(f"Hay códigos repetidos en la estructura ({', '.join(repetidos[:8])}): lo que cuelga de ellos puede quedar en el lugar equivocado.")
    mismos = sorted(i for i, v in Counter(n["institucion_id"] for n in nodos if n["institucion_id"]).items() if v > 1)
    if mismos:
        avisos.append(f"Dos órganos de la estructura llevan el mismo id ({', '.join(map(str, mismos[:8]))}): solo uno puede ser ese.")
    por_codigo = {n["codigo"]: n for n in nodos}
    por_nombre: dict[str, list[str]] = {}
    for n in nodos:
        por_nombre.setdefault(voc.normal(n["nombre"]), []).append(n["codigo"])
    for n in nodos:
        if n["padre"][:30] in por_codigo:           # el código se guarda con 30 letras como mucho
            n["padre"] = n["padre"][:30]
        elif n["padre"]:
            suyos = por_nombre.get(voc.normal(n["padre"]), [])
            if len(suyos) != 1:
                avisos.append(f"«{n['nombre']}» dice depender de «{n['padre']}», que no está en la estructura: queda sin superior declarado.")
            n["padre"] = suyos[0] if len(suyos) == 1 else ""
    for n in nodos:
        vistos, x = {n["codigo"]}, n
        while x["padre"]:
            if x["padre"] in vistos:
                avisos.append(f"«{x['nombre']}» y su superior dependen uno del otro: queda sin superior declarado.")
                x["padre"] = ""
                break
            vistos.add(x["padre"])
            x = por_codigo[x["padre"]]


_TRAZOS = {"continua": "continua", "discontinua": "discontinua", "punteada": "discontinua"}


def _leer_organigrama(datos: dict, nodos: list[dict], lec: Lectura) -> dict | None:
    """Cómo traza el documento su organigrama. Lo que no se entiende se deja de lado con su aviso: no cambia ningún órgano."""
    o = datos.get("organigrama") if isinstance(datos.get("organigrama"), dict) else {}
    codigos = {n["codigo"] for n in lec.estructura}
    trazos, bandas, dentro = {}, {}, {}

    def codigo(v, donde: str) -> str:
        c = _t(v, 30)
        if c and c not in codigos:
            lec.avisos.append(f"{donde}: el código «{c}» no está en la estructura; se deja de lado.")
        return c if c in codigos else ""

    def trazo(v, donde: str) -> str:
        t = _t(v, 20).lower()
        if t and t not in _TRAZOS:
            lec.avisos.append(f"{donde}: el trazo «{t}» no se reconoce (continua o discontinua); se deja de lado.")
        return _TRAZOS.get(t, "")

    for clase, v in (o.get("trazos") if isinstance(o.get("trazos"), dict) else {}).items():
        if _t(clase, 40) not in CATEGORIAS:
            lec.avisos.append(f"Organigrama: la clase «{_t(clase, 40)}» no existe; su trazo se deja de lado.")
        elif t := trazo(v, "Organigrama"):
            trazos[_t(clase, 40)] = t
    for n, leido in nodos:
        if t := trazo(n.get("trazo"), leido["nombre"]):
            trazos[f"codigo:{leido['codigo']}"] = t
        if b := _t(n.get("banda"), 120):
            bandas[leido["codigo"]] = b
        if (c := codigo(n.get("dentro"), leido["nombre"])) and c != leido["codigo"]:
            dentro[leido["codigo"]] = c
    cabezas = []
    for c in o.get("cabezas") if isinstance(o.get("cabezas"), list) else []:
        if isinstance(c, dict) and (a := codigo(c.get("a"), "Organigrama")) and (b := codigo(c.get("b"), "Organigrama")) and a != b:
            v = _t(c.get("vinculo"), 20) or "coordinacion"
            if v not in VINCULOS_DE_CABEZAS:
                lec.avisos.append(f"Organigrama: el vínculo «{v}» no se reconoce; queda como coordinación.")
                v = "coordinacion"
            cabezas.append({"a": a, "b": b, "vinculo": v})
    leyenda = [_t(x, 300) for x in (o.get("leyenda") if isinstance(o.get("leyenda"), list) else []) if _t(x, 300)][:12]
    if not (trazos or bandas or dentro or cabezas or leyenda):
        return None
    return {"documento": _t(o.get("documento"), 400) or lec.fuente["norma"] or lec.fuente["titulo"], "trazos": trazos, "bandas": bandas,
            "dentro": dentro, "cabezas": cabezas, "leyenda": leyenda}


def leer(texto: str) -> Lectura:
    """El contenido del YAML, saneado. ValueError con un motivo que la persona entienda si no se puede leer."""
    if len(texto or "") > MAX_TEXTO:
        raise ValueError("El texto es demasiado largo: cárguelo por partes (por capítulos del documento).")
    limpio = sin_cerca(texto)
    if not limpio.strip():
        raise ValueError("No hay nada pegado.")
    try:
        datos = yaml.safe_load(limpio)
    except yaml.YAMLError as e:
        linea = getattr(getattr(e, "problem_mark", None), "line", None)
        donde = f" (línea {linea + 1})" if linea is not None else ""
        raise ValueError(f"El texto no es un YAML válido{donde}: pida al asistente que lo devuelva de nuevo, completo.") from None
    if not isinstance(datos, dict):
        raise ValueError("No se reconoce el formato: debe empezar con «tipo: conocimiento-institucional».")
    if _t(datos.get("tipo")) != TIPO:
        raise ValueError(f"El texto no dice «tipo: {TIPO}»: ¿es la respuesta de otro prompt?")
    if _entero(datos.get("version")) != VERSION:
        raise ValueError(f"El formato es de la versión {_t(datos.get('version'), 10) or '?'} y Qillqa lee la {VERSION}: copie el prompt de nuevo.")

    lec = Lectura()
    ent = datos.get("entidad") if isinstance(datos.get("entidad"), dict) else {}
    lec.entidad = {"id": _entero(ent.get("id")), "nombre": _t(ent.get("nombre"), 300), "siglas": _t(ent.get("siglas"), 60)}
    if not (lec.entidad["id"] or lec.entidad["nombre"] or lec.entidad["siglas"]):
        raise ValueError("Falta «entidad»: el id, el nombre o las siglas de la institución.")

    f = datos.get("fuente") if isinstance(datos.get("fuente"), dict) else {}
    titulo = _t(f.get("titulo"))
    if not titulo:
        raise ValueError("Falta «fuente.titulo»: todo dato lleva el documento del que salió.")
    tipo = _t(f.get("tipo"), 20).lower()
    if tipo not in voc.TIPOS_FUENTE:
        if tipo:
            lec.avisos.append(f"Tipo de fuente «{tipo}» desconocido; queda como «otro».")
        tipo = "otro"
    clave = re.sub(r"[^a-z0-9]+", "-", voc.normal(_t(f.get("clave"), 80))).strip("-")
    desde = _fecha(f.get("vigente_desde"))
    publicada = _fecha(f.get("fecha_publicacion"))
    if not clave:
        clave = re.sub(r"[^a-z0-9]+", "-", voc.normal(f"{tipo} {(desde or publicada or '')} {titulo}"))[:80].strip("-")
    lec.fuente = {
        "clave": clave, "tipo": tipo, "titulo": titulo, "norma": _t(f.get("norma"), 300),
        "norma_clave": _t(f.get("norma_clave"), 120), "fecha_publicacion": publicada, "vigente_desde": desde or publicada,
        "vigente_hasta": _fecha(f.get("vigente_hasta")), "url": _t(f.get("url"), 2000),
        "fecha_consulta": _fecha(f.get("fecha_consulta")), "calibre_id": _entero(f.get("calibre_id")),
        "paginas": _entero(f.get("paginas")), "nota": _t(f.get("nota"), 2000),
    }
    if not lec.fuente["url"] and not lec.fuente["norma"]:
        lec.avisos.append("La fuente no trae ni la norma que la aprueba ni un enlace: conviene completarla.")

    leidos: list[tuple[dict, dict]] = []
    for i, n in enumerate(datos.get("estructura") or []):
        if isinstance(n, dict) and _t(n.get("nombre")):
            nodo = {
                "codigo": _t(n.get("codigo"), 30) or f"n{i + 1}", "nombre": _t(n.get("nombre"), 300),
                "padre": _t(n.get("padre"), 300), "categoria": _t(n.get("categoria"), 40), "siglas": _t(n.get("siglas"), 60),
                "institucion_id": _entero(n.get("id")),
            }
            if nodo["categoria"] and nodo["categoria"] not in CATEGORIAS:
                clase = voc.normal(nodo["categoria"]).replace(" ", "_")
                if clase not in CATEGORIAS:
                    lec.incoherencias.append(f"«{nodo['nombre']}»: la categoría «{nodo['categoria']}» no existe; queda sin clase.")
                nodo["categoria"] = clase if clase in CATEGORIAS else ""
            lec.estructura.append(nodo)
            leidos.append((n, nodo))
    _ordenar_padres(lec.estructura, lec.incoherencias)
    lec.organigrama = _leer_organigrama(datos, leidos, lec)

    total = 0
    for i, o in enumerate(datos.get("organos") or []):
        if not isinstance(o, dict):
            continue
        nombre = _t(o.get("nombre"), 300)
        oid = _entero(o.get("id"))
        if not (nombre or oid):
            lec.avisos.append(f"El órgano n.° {i + 1} no trae nombre ni id; se deja de lado.")
            continue
        donde = nombre or f"órgano {oid}"
        hechos = []
        for j, h in enumerate(o.get("hechos") or []):
            if isinstance(h, dict):
                leido = leer_hecho(h, j + 1, lec.avisos, donde)
                if leido:
                    hechos.append(leido)
        total += len(hechos)
        if total > MAX_HECHOS:
            raise ValueError(f"El texto trae más de {MAX_HECHOS} datos: cárguelo por partes.")
        completo = [c for c in (voc.clase_de(x) for x in (o.get("completo") or []) if isinstance(x, str)) if c]
        lec.organos.append({
            "n": i, "id": oid, "nombre": nombre, "padre": _t(o.get("padre"), 300), "codigo": _t(o.get("codigo"), 30),
            "raiz": bool(o.get("raiz")), "completo": completo, "hechos": hechos,
        })
    # «solo_documento»: se registra el documento con sus fechas (el formulario de la web), sin leer aún lo que dice.
    if not lec.organos and not lec.estructura and datos.get("solo_documento") is not True:
        raise ValueError("El texto no trae ningún órgano con datos ni una estructura.")
    obs = datos.get("observaciones") or []
    lec.observaciones = [_t(x, 1000) for x in (obs if isinstance(obs, list) else [obs]) if _t(x, 1000)][:100]
    return lec
