"""backend/app/servicios/organigramas/vistas.py — las vistas que no son la línea de mando (2026-12-25): la funcional (qué encarga la norma a cada
órgano y con quién coordina), la interinstitucional (la entidad entre las demás) y la histórica (una estructura guardada y qué cambió). Puro.

Las tres leen lo mismo que la oficial, el árbol y las relaciones con cita. Nada se redacta: el encargo es una frase de la norma,
y una relación lleva su artículo y dice si alguien la dedujo o si falta comprobarla."""
from __future__ import annotations

import re
from collections import Counter

from app.servicios.conocimiento import estructura as est
from app.servicios.conocimiento import vocabulario as voc
from app.servicios.organigramas import criterios as cri
from app.servicios.organigramas.auditoria import Mirada, _cita, _clase_de_dependencia
from app.servicios.organigramas.dibujo import _adscritos, _sin_sigla, armar

LARGO = 120

_ENCARGO = re.compile(r"\b(?:encargad[oa]s?|responsables?)\s+de(l?)\s+(.+)", re.S | re.I)
# El punto que cierra la frase, no el de «S.A.». El punto y coma sigue: lo que viene también es su encargo.
_FIN = re.compile(r"(?<=[\w)]{2})\.(?=\s|$)")

# (tipo, la entidad es quien la ejerce) → su grupo. Lo que no está va a «otras».
_GRUPO = {("adscrito", True): "adscritos", ("adscrito", False): "adscrita_a", ("depende_de", True): "depende",
          ("vinculada", True): "vinculadas", ("vinculada", False): "vinculadas",
          ("rectoria", True): "rige", ("regula", True): "rige", ("rectoria", False): "la_rigen", ("regula", False): "la_rigen",
          ("supervisa", True): "supervisa", ("supervisa", False): "la_supervisan",
          ("fiscaliza", True): "fiscaliza", ("fiscaliza", False): "la_fiscalizan",
          ("coordina_con", True): "coordina", ("coordina_con", False): "coordina",
          ("integra", True): "integra", ("preside", True): "integra", ("integra", False): "la_integran", ("preside", False): "la_integran",
          ("asesora", True): "asesora", ("apoya", True): "asesora", ("asesora", False): "la_asesoran", ("apoya", False): "la_asesoran",
          ("delega", True): "delega", ("transfiere", True): "delega", ("delega", False): "le_delegan", ("transfiere", False): "le_delegan"}
GRUPOS = {
    "adscrita_a": "Está adscrita a", "depende": "De quién más dependen sus órganos", "la_rigen": "La rigen o la regulan",
    "la_supervisan": "La supervisan", "la_fiscalizan": "La fiscalizan", "adscritos": "Tiene adscritos a", "vinculadas": "Está vinculada con",
    "rige": "Ejerce rectoría o regula a", "supervisa": "Supervisa a", "fiscaliza": "Fiscaliza a",
    "coordina": "Coordina con", "integra": "Integra o preside", "la_integran": "La integran o la presiden", "asesora": "Asesora o apoya a",
    "la_asesoran": "La asesoran o la apoyan", "delega": "Delega o transfirió funciones a", "le_delegan": "Le delegan o transfirieron funciones",
    "otras": "Otras relaciones"}


def _corto(texto: str) -> str:
    """Hasta `LARGO` letras, sin partir una palabra. Entero queda en la ficha del órgano."""
    if len(texto) <= LARGO:
        return texto
    return texto[:LARGO + 1].rsplit(" ", 1)[0].rstrip(" ,;:") + "…"


def encargo(hechos: list[dict]) -> dict | None:
    """Lo primero que la norma encarga a un órgano: la frase «encargado de…» con que lo define y, si no la hay, su primera
    función. Con su cita."""
    def orden(h: dict) -> tuple:
        return h.get("orden") or 0, h.get("id") or 0
    for h in sorted((h for h in hechos if h["clase"] == "naturaleza"), key=orden):
        x = _ENCARGO.search(h["texto"])
        if x:
            frase = ("el " if x[1] else "") + " ".join(_FIN.split(x[2])[0].split())
            return {"texto": _corto(frase[0].upper() + frase[1:]), "cita": h.get("cita") or ""}
    f = min((h for h in hechos if h["clase"] == "funcion" and h["texto"].strip()), key=orden, default=None)
    return {"texto": _corto(" ".join(f["texto"].split()).rstrip(".;")), "cita": f.get("cita") or ""} if f else None


def _entidad_de(n: dict, por_id: dict[int, dict]) -> dict:
    vistos: set[int] = set()
    while n.get("parent_id") in por_id and n["id"] not in vistos and n.get("tipo") not in cri.AJENOS and n.get("categoria") != "adscrito":
        vistos.add(n["id"])
        n = por_id[n["parent_id"]]
    return n


def relaciones(raiz: dict, filas: list[dict], hechos: list[dict]) -> dict:
    """Las relaciones de una entidad, separadas en las que tiene por dentro y las que tiene con otras. `filas`: el Directorio
    entero; `hechos`: las relaciones suyas y las que otros declaran con ella.

    Quien la norma nombra se busca por su id y, si no lo tiene, por su nombre exacto: primero entre los órganos de la
    entidad y luego entre las demás entidades. Lo que no se encuentra se muestra con el nombre que da la norma y sin ficha."""
    m = Mirada(raiz, filas, hechos)
    suyos = {raiz["id"]: raiz} | {n["id"]: n for n in m.dentro}
    por_nombre: dict[str, int] = {}
    for n in suyos.values():
        por_nombre.setdefault(voc.normal(n["nombre"]), n["id"])
    veces = Counter(_sin_sigla(n["nombre"]) for n in m.por_id.values() if n.get("tipo") in cri.AJENOS)
    entidades = {_sin_sigla(n["nombre"]): n["id"] for n in m.por_id.values() if n.get("tipo") in cri.AJENOS and veces[_sin_sigla(n["nombre"])] == 1}
    internas: list[dict] = []
    cajas: dict[tuple[str, object], dict] = {}

    def anotar(grupo: str, otro: dict | None, nombre: str, detalle: dict | None) -> None:
        clave = (grupo, otro["id"] if otro else _sin_sigla(nombre))
        de = _entidad_de(otro, m.por_id) if otro else None
        c = cajas.setdefault(clave, {"id": otro["id"] if otro else -(len(cajas) + 1), "titulo": GRUPOS[grupo], "nombre": otro["nombre"] if otro else nombre,
                                     "siglas": (otro.get("siglas") or "") if otro else "", "con_ficha": otro is not None,
                                     "de": de["nombre"] if de and de["id"] != otro["id"] else "", "relaciones": []})
        if detalle and detalle not in c["relaciones"]:
            c["relaciones"].append(detalle)

    for h in hechos:
        d, tipo = h.get("datos") or {}, (h.get("datos") or {}).get("tipo") or "otro"
        de_id, a_id = h["institucion_id"], h.get("destino_id")
        sale = de_id in suyos
        texto = " ".join((d.get("destino") or "").split()).rstrip(".")
        if sale and a_id not in m.por_id:
            a_id = por_nombre.get(voc.normal(texto)) or entidades.get(_sin_sigla(texto)) if texto else None
        if sale and a_id in suyos:
            if tipo != "depende_de" and a_id != de_id:
                internas.append({"de": de_id, "a": a_id, "tipo": tipo, "inversa": d.get("sentido") == "la integra", "cita": _cita(h), "calidad": h.get("calidad") or ""})
            continue
        otro = m.por_id.get(a_id if sale else de_id)
        if otro is None and not texto:
            continue
        ejerce = sale != voc.lo_integra(d, (otro or {}) if sale else raiz)
        if tipo == "adscrito":
            # La norma lo dice de los dos lados: quién tiene a quién se lee igual aquí y en la ficha.
            ella = otro or {"nombre": texto}
            ejerce = voc.tiene_adscrita(raiz, ella) if sale else not voc.tiene_adscrita(ella, raiz)
        grupo = _GRUPO.get((tipo, ejerce), "otras")
        # A un cargo o a un órgano que solo se conoce por su nombre no se le da caja de entidad.
        if tipo == "depende_de" and (not sale or otro is None or otro["id"] == raiz.get("parent_id")):
            continue
        if tipo == "otro" and sale and d.get("condicion") and _clase_de_dependencia(h) == "funcional":
            grupo = "depende"
        organo = suyos.get(de_id if sale else h.get("destino_id"), raiz)
        anotar(grupo, otro, texto, {
            "tipo": tipo, "organo_id": organo["id"], "organo": "" if organo["id"] == raiz["id"] else organo["nombre"],
            "dice": " ".join((h.get("texto") or "").split()), "condicion": d.get("condicion") or "", "cita": _cita(h), "calidad": h.get("calidad") or ""})
    for a in _adscritos(m):
        # Donde una norma dice qué la une a la entidad, no manda la carpeta en la que está guardada en el Directorio.
        ya = any(g in ("adscritos", "vinculadas") and (c["id"] == a["id"] or _sin_sigla(c["nombre"]) == _sin_sigla(a["nombre"])) for (g, _), c in cajas.items())
        if not ya:
            anotar("adscritos", m.por_id.get(a["id"]), a["nombre"], None)
    padre = m.por_id.get(raiz.get("parent_id"))
    if padre and raiz.get("categoria") == "adscrito" and not {("adscrita_a", padre["id"]), ("vinculadas", padre["id"])} & cajas.keys():
        anotar("adscrita_a", padre, padre["nombre"], None)
    grupos = [{"clave": g, "titulo": t, "entidades": sorted((c for (k, _), c in cajas.items() if k == g), key=lambda c: (not c["con_ficha"], voc.normal(c["nombre"])))}
              for g, t in GRUPOS.items()]
    return {"internas": internas, "grupos": [g for g in grupos if g["entidades"]]}


# ------------------------------------------------------------------ la histórica
def sin_lo_ajeno(nodos: list[dict]) -> list[dict]:
    """Una estructura sin lo que cuelga de un organismo adscrito: tiene su propio organigrama, y no se dibuja ni se compara aquí."""
    por_codigo = {n["codigo"]: n for n in nodos}

    def ajeno(n: dict) -> bool:
        vistos: set[str] = set()
        while (n := por_codigo.get(n.get("padre") or "")) and n["codigo"] not in vistos:
            if n.get("categoria") == "adscrito":
                return True
            vistos.add(n["codigo"])
        return False
    return [n for n in nodos if not ajeno(n)]


def de_foto(raiz: dict, nodos: list[dict]) -> tuple[dict, dict[str, int]]:
    """Una estructura guardada, dibujada con el mismo motor que la de hoy, y el id con que quedó cada código. Un órgano que
    hoy no está en el Directorio lleva un id negativo: tiene caja y no tiene ficha."""
    veces = Counter(n.get("institucion_id") for n in nodos)
    ids: dict[str, int] = {}
    for i, n in enumerate(nodos, 1):
        propio = n.get("institucion_id")
        ids[n["codigo"]] = propio if propio and propio != raiz["id"] and veces[propio] == 1 else -i
    filas = [{"id": raiz["id"], "parent_id": None, "nombre": raiz["nombre"], "siglas": raiz.get("siglas") or "", "tipo": raiz.get("tipo") or "",
              "activo": True, "orden": 0, "categoria": "", "origen": "", "norma": ""}]
    filas += [{"id": ids[n["codigo"]], "parent_id": ids.get(n.get("padre") or "", raiz["id"]), "nombre": n["nombre"], "siglas": n.get("siglas") or "",
               "tipo": est.tipo_por_nombre(n["nombre"]), "activo": True, "orden": i, "categoria": n.get("categoria") or "", "origen": "organigrama", "norma": ""}
              for i, n in enumerate(nodos)]
    return armar(filas[0], filas), ids


# Cómo se dice un cambio en la caja, según si la otra estructura es anterior, posterior o no se sabe.
_DICE = {
    "antes": {"alta": "Nuevo", "renombrado": "Antes: {}", "movido": "Antes dependía de {}", "faltan": "Ya no están"},
    "despues": {"alta": "Después ya no está", "renombrado": "Después: {}", "movido": "Después depende de {}", "faltan": "Se crearon después"},
    "": {"alta": "Solo está en esta", "renombrado": "En la otra: {}", "movido": "En la otra depende de {}", "faltan": "Solo están en la otra"},
}


def cambios(dibujada: list[dict], otra: list[dict], ids: dict[str, int], cuando: str) -> dict:
    """Qué dice la estructura dibujada que la otra no, caja por caja, y los órganos que solo tiene la otra. `cuando`: si la otra
    es de `antes`, de `despues` o no se sabe («»)."""
    dice = _DICE[cuando]
    pares, faltan = est.emparejar(otra, dibujada)
    # Donde un documento no dice de quién depende un órgano, no se sabe si se movió; `emparejar` solo lo mira en el nuevo.
    pares = [(n, v, "igual" if como == "movido" and not v["padre_nombre"] else como) for n, v, como in pares]
    notas: dict[int, dict] = {}
    for n, v, como in pares:
        if como == "igual":
            continue
        valor = {"alta": "", "renombrado": (v or {}).get("nombre", ""), "movido": (v or {}).get("padre_nombre", "")}[como]
        notas[ids[n["codigo"]]] = {"tipo": como, "texto": dice[como].format(valor)}
    menos, mas = sorted((len(dibujada), len(otra)))
    return {"notas": notas, "iguales": sum(c == "igual" for *_, c in pares), "titulo_faltan": dice["faltan"],
            "faltan": [{"nombre": v["nombre"], "bajo": v["padre_nombre"], "institucion_id": v.get("institucion_id")} for v in faltan],
            # Una norma que modifica un reglamento nombra solo lo que toca: su silencio no suprime nada.
            "parcial": menos * 2 < mas}
