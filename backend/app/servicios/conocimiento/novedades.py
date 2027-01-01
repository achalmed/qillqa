"""servicios/conocimiento/novedades.py: lo que las fuentes oficiales dicen distinto de lo que está en el Directorio
(2026-12-25, Edison: «que la información se actualice automáticamente»).

Parte pura. Dos fuentes que de verdad se pueden consultar:

  gob.pe       cada entidad publica sus funcionarios en `/institucion/<página>/funcionarios` (el cargo) y en el `.json` del
               mismo nombre (desde cuándo, la resolución, el correo). Ese JSON trae además el DNI y una biografía: aquí ni
               se leen.
  El Peruano   las normas que ya lee Inteligencia Legislativa cada día (`normas.v1`): designaciones, ceses y los documentos
               de gestión que se aprueban o se modifican.

Nada de esto cambia una ficha: sale una NOVEDAD por revisar, con su fuente, y se carga por el camino de siempre.
"""
from __future__ import annotations

import html
import re
from collections.abc import Iterable, Mapping
from datetime import date

import yaml

from app.servicios.contactos import plano

_PAGINA = re.compile(r"^https?://(?:www\.)?gob\.pe/(?:institucion/)?([a-z0-9][a-z0-9-]*)(?:/institucional)?/?(?:[?#].*)?$", re.I)


def pagina_de(url_oficial: str) -> str:
    """La página de la entidad en gob.pe («minsa»), o vacío si su portal es otro."""
    m = _PAGINA.match((url_oficial or "").strip())
    return m[1].lower() if m and m[1].lower() not in ("institucion", "estado", "busquedas") else ""


def _limpio(s: object, largo: int = 200) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", str(s or "")))).strip()[:largo]


_TARJETA = re.compile(r"<h3[^>]*>(?P<nombre>[^<]+)</h3>\s*</a>\s*<p[^>]*>(?P<cargo>.*?)</p>", re.S)


def leer_funcionarios(pagina: str, datos: Mapping) -> list[dict]:
    """Quién figura hoy: el cargo sale de la página y lo demás, de sus datos. Una persona con dos cargos sale dos veces, en
    el orden de la página. Sin cargo no hay nada que proponer."""
    por_nombre: dict[str, list[dict]] = {}
    for o in datos.get("officials") or []:
        if not o.get("ended_at"):
            por_nombre.setdefault(plano(_limpio(o.get("name"))), []).append(o)
    salida = []
    for m in _TARJETA.finditer(pagina):
        nombre, cargo = _limpio(m["nombre"]), _limpio(m["cargo"])
        if not nombre or not cargo:
            continue
        cola = por_nombre.get(plano(nombre)) or []
        o = cola.pop(0) if cola else {}
        salida.append({"nombre": nombre, "cargo": cargo, "desde": _limpio(o.get("started_at"), 10), "resolucion": _limpio(o.get("resolution")),
                       "email": _limpio(o.get("email")).lower(), "telefono": _limpio(o.get("phone1"), 80), "anexo": _limpio(o.get("annex1"), 20)})
    return salida


def misma_persona(a: str, b: str) -> bool:
    """«Luis Galarreta Velarde» y «Luis Fernando Galarreta Velarde» son la misma: todas las palabras del nombre más corto
    están en el otro, y son al menos tres (dos solas se repiten demasiado)."""
    x, y = set(plano(a).split()) - {"de", "del", "la"}, set(plano(b).split()) - {"de", "del", "la"}
    corto, largo = sorted((x, y), key=len)
    return corto == largo or (len(corto) >= 3 and corto <= largo)


_SOLO_CARGO = {"de", "del", "la", "el", "las", "los", "y", "e", "general"}


def _palabras(s: str) -> set[str]:
    """Las palabras de un cargo, sin género («Directora» = «Director»)."""
    return {re.sub(r"(?:as|os|a|o)$", "", p) if len(p) > 4 else p for p in re.findall(r"[a-z0-9ñ]+", plano(s))} - _SOLO_CARGO


def cotejar(oficiales: Iterable[Mapping], personas: Iterable[Mapping]) -> dict:
    """`nuevos`: los que figuran en la página y no están en el Directorio de la entidad. `comprobados`: los ids de los que
    siguen ahí. Las personas de la entidad que la página no nombra no se acusan: muchas páginas listan solo a los jefes."""
    personas = list(personas)
    nuevos, comprobados = [], set()
    for o in oficiales:
        iguales = [p for p in personas if misma_persona(o["nombre"], p["nombre"])]
        comprobados |= {p["id"] for p in iguales}
        if not iguales:
            nuevos.append(dict(o))
    return {"nuevos": nuevos, "comprobados": sorted(comprobados)}


def organo_del_cargo(cargo: str, organos: Iterable[Mapping]) -> int | None:
    """El órgano que nombra un cargo: «Jefe de la Oficina General de Administración» → esa oficina. El de nombre más largo;
    si dos distintos empatan, ninguno (no se adivina)."""
    c = f" {plano(cargo)} "
    hallados = [o for o in organos if len(plano(o["nombre"])) >= 8 and f" {plano(o['nombre'])} " in c]
    if not hallados:
        return None
    largo = max(len(plano(o["nombre"])) for o in hallados)
    mejores = [o for o in hallados if len(plano(o["nombre"])) == largo]
    return mejores[0]["id"] if len(mejores) == 1 else None


def yaml_de(nuevos: Iterable[Mapping], organos: Iterable[Mapping], fuente: str, entidad_id: int) -> str:
    """Los nuevos en el mismo YAML que se pega a mano: así pasan por la revisión de siempre (duplicados, relevos…)."""
    organos = list(organos)
    filas = []
    for n in nuevos:
        f = {"organo": organo_del_cargo(n["cargo"], organos) or entidad_id, "nombre": n["nombre"], "cargo": n["cargo"], "telefono": n.get("telefono") or "",
             "anexo": n.get("anexo") or "", "email": n.get("email") or "",
             "notas": " ".join(x for x in (n.get("resolucion") and f"{n['resolucion']}.", n.get("desde") and f"En el cargo desde el {n['desde']}.") if x),
             "fuente": fuente}
        filas.append({k: v for k, v in f.items() if v})
    return yaml.safe_dump({"contactos": filas}, allow_unicode=True, sort_keys=False, width=1000)


# ------------------------------ El Peruano ------------------------------

_DESIGNA = re.compile(r"^(?:\w+ )?(?:designan?|nombran?|encargan?|aceptan? (?:la )?renuncia|dan? por (?:concluid|terminad)[oa]s?|dejan sin efecto (?:la )?designaci|ratifican? (?:la )?designaci)", re.I)
# Actos que no mueven a nadie del Directorio de una entidad.
_NO_ES_CARGO = re.compile(r"\b(?:fiscal(?:es)?|subprefect\w+|prefect\w+|fedatari\w+|representantes?|jue[zc]\w*|notari\w+|miembros?|(?:ejecutor|auxiliar)\w* coactiv\w*|procuradores? p[úu]blicos? ad hoc|inspector\w*|asesor[ae]?s?|"
                          r"embajador\w*|c[óo]nsul\w*|agregad[oa]s? (?:civil|comercial|militar|naval|a[ée]re)\w*|oficiales|vocal(?:es)?|delegad[oa]s?|entidades financieras)\b", re.I)
_APRUEBA = re.compile(r"\b(?:aprueb|aprob|modific|actualiz|adec[úu]a|reform)", re.I)
_AJENO = re.compile(r"barreras? burocr[áa]tica|rectific|comit[ée] de administraci[óo]n|declaran? (?:fundad|infundad|ilegal)", re.I)
_DOCUMENTOS = (
    ("rof", r"reglamento de organizaci[óo]n y funciones|\bROF\b"), ("mop", r"manual de operaciones|\bMOP\b"),
    ("tupa", r"texto [úu]nico de procedimientos administrativos|\bTUPA\b"), ("pesem", r"plan estrat[ée]gico sectorial|\bPESEM\b"),
    ("pei", r"plan estrat[ée]gico institucional|\bPEI\b"), ("poi", r"plan operativo institucional|\bPOI\b"),
    ("cap", r"cuadro (?:para|de) asignaci[óo]n de personal|\bCAP\b"), ("cpe", r"cuadro de puestos de la entidad|\bCPE\b"),
)
DOCUMENTOS = tuple((k, re.compile(p, re.I if p.startswith("\\b") is False else 0)) for k, p in _DOCUMENTOS)


def asunto_de(titulo: str) -> str:
    """Qué dato de una entidad toca una norma: «funcionarios», un tipo de documento, o vacío si ninguno."""
    cuerpo = titulo.split(": ", 1)[-1]
    if _AJENO.search(cuerpo):
        return ""
    if _DESIGNA.match(cuerpo):
        return "" if _NO_ES_CARGO.search(cuerpo) else "funcionarios"
    if not _APRUEBA.search(cuerpo):
        return ""
    hallados = [(m.start(), k) for k, p in DOCUMENTOS if (m := p.search(cuerpo))]
    return min(hallados)[1] if hallados else ""


def solo_numero(s: str) -> str:
    """Un número de norma sin puntos ni espacios, para comparar: «RM N.° 1110-2026/MINSA» → «rmn1110-2026/minsa»."""
    return re.sub(r"[^a-z0-9/-]", "", plano(s))


def numero_de(titulo: str) -> str:
    m = re.search(r"\d+-\d{4}[-/][\w/-]+", titulo.split(": ", 1)[0])
    return solo_numero(m[0]) if m else ""


_GENERICO = re.compile(r"^(?:ministerio (?:de|del)(?: la)? |presidencia del )")


def _llano(s: str) -> str:
    return " ".join(re.findall(r"[a-z0-9ñ]+", plano(s)))


def entidad_de(titulo: str, sector: str, entidades: Iterable[Mapping]) -> int | None:
    """La entidad del Directorio de la que habla una norma. Manda la que nombra el título (por su nombre o por sus siglas,
    que en el número van en mayúsculas: «000137-2026-SANIPES/PE»); si no nombra a ninguna, la del sumario. Un empate entre
    dos no se resuelve: esa norma se deja pasar."""
    entidades = [e for e in entidades if (e.get("nombre") or "").strip()]
    numero, _, cuerpo = titulo.partition(": ")
    texto = f" {_llano(cuerpo or titulo)} "
    por_nombre = [e for e in entidades if len(_llano(e["nombre"])) >= 12 and f" {_llano(e['nombre'])} " in texto]
    if por_nombre:
        largo = max(len(_llano(e["nombre"])) for e in por_nombre)
        ids = {e["id"] for e in por_nombre if len(_llano(e["nombre"])) == largo}
        return ids.pop() if len(ids) == 1 else None
    # Una municipalidad o una universidad que el título nombra y no está: no es la del sector.
    if re.search(r" (?:municipalidad|universidad|gobierno regional) ", texto):
        return None
    for trozo in (cuerpo, numero):
        siglas = {s for s in re.findall(r"[A-ZÑÁÉÍÓÚ]{4,}", trozo)}
        ids = {e["id"] for e in entidades if len(e.get("siglas") or "") >= 4 and (e["siglas"] or "").upper() in siglas}
        if len(ids) == 1:
            return ids.pop()
        if ids:
            return None
    s = _llano(sector)
    if len(s) < 5:
        return None
    ids = {e["id"] for e in entidades if _llano(e["nombre"]) == s or _GENERICO.sub("", _llano(e["nombre"])) == s
           or (_llano(e["nombre"]).startswith(f"{s} ") and len(s) >= 12)}
    return ids.pop() if len(ids) == 1 else None


def de_normas(normas: Iterable[Mapping], entidades: Iterable[Mapping]) -> list[dict]:
    """Las novedades que traen las normas de un día: `{institucion_id, asunto, clave, titulo, url, fecha}`."""
    entidades = list(entidades)
    salida = []
    for n in normas:
        asunto = asunto_de(n.get("titulo") or "")
        inst = entidad_de(n["titulo"], n.get("entidad") or "", entidades) if asunto else None
        if inst:
            salida.append({"institucion_id": inst, "asunto": asunto, "clave": (n.get("enlace") or n["titulo"])[:200], "titulo": n["titulo"][:600],
                           "url": n.get("enlace") or "", "fecha": n.get("fecha") or "", "ruta": n.get("ruta") or ""})
    return salida


def toca_revisar(ultimas: Mapping[int, date | None], hoy: date, cada_dias: int, cuantas: int) -> list[int]:
    """Las entidades cuya página toca mirar ahora: primero las que nunca se miraron y luego las de hace más tiempo."""
    vencidas = [(u or date.min, i) for i, u in ultimas.items() if u is None or (hoy - u).days >= cada_dias]
    return [i for _, i in sorted(vencidas)[:cuantas]]
