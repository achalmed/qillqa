"""servicios/conocimiento/estructura.py — la estructura orgánica como foto fechada y la comparación entre dos fotos.
Puro. Una foto es una lista plana de nodos `{codigo, nombre, padre, categoria, institucion_id}`; `padre` es el código
del padre («» en el primer nivel)."""
from __future__ import annotations

from collections import Counter
from difflib import SequenceMatcher

from app.servicios.conocimiento import vocabulario as voc

PARECIDO = 0.6

# El tipo de un órgano nuevo sale de cómo se llama; el de uno que ya está no se toca.
_TIPOS = (("sub gerencia", "subgerencia"), ("subgerencia", "subgerencia"), ("gerencia", "gerencia"),
          ("sub direccion", "subdireccion"), ("subdireccion", "subdireccion"), ("direccion", "direccion"),
          ("oficina", "oficina"), ("unidad", "unidad"), ("departamento", "departamento"), ("division", "division"),
          ("intendencia", "intendencia"), ("programa", "programa"), ("proyecto", "proyecto"), ("hospital", "hospital"),
          ("red de salud", "red"))


def tipo_por_nombre(nombre: str) -> str:
    n = voc.normal(nombre)
    return next((t for inicio, t in _TIPOS if n == inicio or n.startswith(inicio + " ")), "organo")


# Los tipos que son parte de una entidad. Un organismo, una empresa o una municipalidad tienen vida propia aunque cuelguen
# de otra; un tipo que no esté aquí se toma por ajeno, que es callar y no afirmar de más.
_DE_ADENTRO = frozenset(("organo", "oficina", "direccion", "subdireccion", "gerencia", "subgerencia", "unidad", "departamento",
                         "division", "intendencia", "secretaria", "subsecretaria", "programa", "proyecto", "red", "hospital"))


def es_parte(n: dict) -> bool:
    if (n.get("tipo") or "") == "poder":            # una cámara es órgano de su Congreso; un poder suelto no lo es de nadie
        return bool(n.get("parent_id")) and n.get("categoria") not in (None, "", "adscrito")
    return (n.get("tipo") or "") in _DE_ADENTRO and n.get("categoria") != "adscrito"


def reconocidos(raiz_id: int, arbol: list[dict], nodos: list[dict]) -> frozenset[int]:
    """Los órganos que un documento nombra y que no están en el organigrama por haberse añadido a mano: por su id, o por
    su nombre exacto si solo uno se llama así (el Proyecto Especial Sierra Centro Sur del MIDAGRI, 2026-12-24). Por nombre
    no se entra a una entidad con vida propia ni a lo que cuelga de ella."""
    por_id = {n["id"]: n for n in arbol}
    ids = {n.get("institucion_id") or n.get("id") for n in nodos} - {None}
    nombres = {voc.normal(n.get("nombre") or "") for n in nodos if n.get("categoria") != "adscrito"} - {""}
    suyos = {n["id"] for n in propios(raiz_id, arbol)}
    ya = {voc.normal(por_id[i]["nombre"]) for i in suyos}

    def de_la_casa(n: dict | None) -> bool:
        vistos: set[int] = set()
        while n and n["id"] not in vistos:
            if n["id"] in suyos:
                return True
            if n.get("origen") != "manual" or not es_parte(n) or not n.get("activo", True):
                return False
            vistos.add(n["id"])
            n = por_id.get(n.get("parent_id"))
        return False

    a_mano = [n for n in arbol if n["id"] not in suyos and voc.normal(n["nombre"]) in nombres - ya and de_la_casa(n)]
    veces = Counter(voc.normal(n["nombre"]) for n in a_mano)
    return frozenset(ids | {n["id"] for n in a_mano if veces[voc.normal(n["nombre"])] == 1})


def propios(raiz_id: int, arbol: list[dict], tambien: frozenset[int] = frozenset()) -> list[dict]:
    """La entidad y los órganos de SU organigrama (2026-12-24, al cargar el MEF en producción): de un ministerio cuelgan
    también entidades con vida propia (SUNAT, el Banco de la Nación, cada una con su organigrama) y oficinas añadidas a
    mano (una agencia, una oficina zonal). Nada de eso es estructura de la entidad: tratarlo como tal emparejó a la
    SUNAT del reglamento con su oficina zonal de Ayacucho y dio de baja el Directorio del banco. El organigrama propio
    es lo que llegó por una carga de organigrama (`origen`), sin cruzar nada que venga de otra parte. Un árbol sin
    `origen` (una foto guardada) se toma entero. `tambien`: los que el documento nombra por su id, que entran aunque
    se añadieran a mano (el GORE Ayacucho, 2026-12-24: doce órganos suyos salían como nuevos), con lo que los une a la raíz.
    Un adscrito que trae el organigrama del ministerio se queda como hoja: lo que cuelga de él llegó con el suyo (la ONP
    y la SMV del MEF, 2026-12-25: su «Procuraduría Pública» competía con la del ministerio, y su Jefatura salía de baja)."""
    hijos: dict[int | None, list[dict]] = {}
    por_id = {n["id"]: n for n in arbol}
    entran: set[int] = set()
    for i in tambien:
        while i in por_id and i not in entran and i != raiz_id:
            entran.add(i)
            i = por_id[i].get("parent_id")
    for n in arbol:
        hijos.setdefault(n.get("parent_id"), []).append(n)
    salida = [por_id[raiz_id]] if raiz_id in por_id else []
    cola, vistos = [raiz_id], {raiz_id}
    while cola:
        padre = cola.pop()
        hoja = padre != raiz_id and por_id[padre].get("categoria") == "adscrito" and bool(por_id[padre].get("origen"))
        for h in hijos.get(padre, []):
            if h["id"] not in vistos and (h["id"] in entran or (not hoja and (h.get("origen") or "organigrama") == "organigrama")):
                vistos.add(h["id"])
                salida.append(h)
                cola.append(h["id"])
    return salida


def foto_del_arbol(raiz_id: int, arbol: list[dict], tambien: frozenset[int] = frozenset()) -> list[dict]:
    """La foto del árbol vivo del Directorio (solo lo activo y solo lo propio), con el id de cada órgano como código."""
    hijos: dict[int | None, list[dict]] = {}
    for n in propios(raiz_id, arbol, tambien):
        if n.get("activo", True):
            hijos.setdefault(n.get("parent_id"), []).append(n)
    nodos: list[dict] = []

    def bajar(padre_id: int, codigo_padre: str) -> None:
        for h in sorted(hijos.get(padre_id, []), key=lambda x: (x.get("orden") or 0, x["nombre"])):
            codigo = f"i{h['id']}"
            nodos.append({"codigo": codigo, "nombre": h["nombre"], "padre": codigo_padre,
                          "categoria": h.get("categoria") or "", "institucion_id": h["id"]})
            bajar(h["id"], codigo)

    bajar(raiz_id, "")
    return nodos


def _con_padre(nodos: list[dict]) -> list[dict]:
    por_codigo = {n["codigo"]: n for n in nodos}
    return [{**n, "padre_nombre": (por_codigo.get(n.get("padre") or "") or {}).get("nombre", "")} for n in nodos]


_CON_MANUAL_PROPIO = frozenset(("organo_desconcentrado", "adscrito"))


def emparejar(antes: list[dict], despues: list[dict]) -> tuple[list[tuple[dict, dict | None, str]], list[dict]]:
    """Cada nodo nuevo con el viejo que le corresponde y cómo: `igual`, `movido` (mismo nombre, otro padre),
    `renombrado` (mismo padre, nombre parecido) o `alta`; y los viejos que nadie reclamó. Un nodo nuevo SIN padre
    declarado no se da por movido: la fuente no dijo de quién depende, así que conserva su lugar. El `institucion_id` del
    nodo manda sobre el nombre: lo parecido solo se busca entre lo que nadie reclamó por su id."""
    a, d = _con_padre(antes), _con_padre(despues)
    libres = list(a)
    veces_a, veces_d = Counter(voc.normal(x["nombre"]) for x in a), Counter(voc.normal(x["nombre"]) for x in d)
    pares: dict[int, tuple[dict, str]] = {}
    de_codigo = {n["codigo"]: n.get("institucion_id") for n in d if n.get("codigo")}
    for i, n in enumerate(d):
        v = next((x for x in libres if x.get("institucion_id") == n["institucion_id"]), None) if n.get("institucion_id") else None
        if v is None:
            continue
        libres.remove(v)
        padre_id = de_codigo.get(n.get("padre") or "")
        mismo_padre = (not n.get("padre") or (padre_id is not None and v.get("padre") == f"i{padre_id}")
                       or voc.normal(v["padre_nombre"]) == voc.normal(n["padre_nombre"]))
        pares[i] = (v, "renombrado" if voc.normal(v["nombre"]) != voc.normal(n["nombre"]) else "igual" if mismo_padre else "movido")
    for i, n in enumerate(d):
        if i in pares:
            continue
        clave = (voc.normal(n["nombre"]), voc.normal(n["padre_nombre"]))
        v = next((x for x in libres if (voc.normal(x["nombre"]), voc.normal(x["padre_nombre"])) == clave), None)
        if v:
            libres.remove(v)
            pares[i] = (v, "igual")
    for i, n in enumerate(d):
        if i in pares:
            continue
        mismos = [x for x in libres if voc.normal(x["nombre"]) == voc.normal(n["nombre"])]
        # Un nombre que llevan varios órganos («Dirección de Normatividad») no dice cuál se movió: queda alta y baja.
        if len(mismos) == 1 and veces_a[voc.normal(n["nombre"])] == 1 and veces_d[voc.normal(n["nombre"])] == 1:
            libres.remove(mismos[0])
            pares[i] = (mismos[0], "movido" if n.get("padre") else "igual")
    # Una red de salud o un organismo adscrito tiene su propio manual: si el documento lo nombra y no lo abre, sus oficinas
    # siguen siendo suyas y por parecido no se las lleva nadie (la «Dirección Ejecutiva» de la Red San Francisco no es la
    # «Dirección Ejecutiva de Salud Ambiental» de la DIRESA, 2026-12-25). Las de una secretaría sí pueden cambiar de nombre.
    con_hijos = {n.get("padre") for n in d if n.get("padre")}
    cerrados = {v["codigo"] for i, (v, _t) in pares.items() if con_hijos and d[i].get("codigo") not in con_hijos
                and {v.get("categoria"), d[i].get("categoria")} & _CON_MANUAL_PROPIO}
    padre_de = {v["codigo"]: v.get("padre") or "" for v in a}

    def guardado(v: dict) -> bool:
        p, vistos = v.get("padre") or "", set()
        while p and p not in vistos:
            if p in cerrados:
                return True
            vistos.add(p)
            p = padre_de.get(p, "")
        return False

    disponibles = [v for v in libres if not guardado(v)]
    candidatos = []
    for i, n in enumerate(d):
        if i in pares:
            continue
        for v in disponibles:
            if n.get("padre") and voc.normal(v["padre_nombre"]) != voc.normal(n["padre_nombre"]):
                continue
            r = SequenceMatcher(None, voc.normal(n["nombre"]), voc.normal(v["nombre"]), autojunk=False).ratio()
            if r >= PARECIDO:
                candidatos.append((r, i, v))
    for _, i, v in sorted(candidatos, key=lambda c: -c[0]):
        if i not in pares and v in libres:
            libres.remove(v)
            pares[i] = (v, "renombrado")
    return [(n, *pares.get(i, (None, "alta"))) for i, n in enumerate(d)], libres


def comparar(antes: list[dict], despues: list[dict]) -> dict:
    """Qué cambió de una estructura a otra: `iguales` (cuántos), `movidos`, `renombrados`, `altas` y `bajas`. Lo que no
    encuentra pareja es alta o baja: no adivina fusiones."""
    pares, libres = emparejar(antes, despues)
    salida: dict = {"iguales": 0, "movidos": [], "renombrados": [], "altas": [], "bajas": []}
    for n, v, tipo in pares:
        if tipo == "igual":
            salida["iguales"] += 1
        elif tipo == "movido":
            salida["movidos"].append({"nombre": n["nombre"], "de": v["padre_nombre"], "a": n["padre_nombre"],
                                      "institucion_id": v.get("institucion_id")})
        elif tipo == "renombrado":
            salida["renombrados"].append({"antes": v["nombre"], "ahora": n["nombre"], "bajo": n["padre_nombre"] or v["padre_nombre"],
                                          "institucion_id": v.get("institucion_id")})
        else:
            salida["altas"].append({"nombre": n["nombre"], "bajo": n["padre_nombre"], "codigo": n.get("codigo", "")})
    salida["bajas"] = [{"nombre": v["nombre"], "bajo": v["padre_nombre"], "institucion_id": v.get("institucion_id")} for v in libres]
    return salida


def misma(a: list[dict], b: list[dict]) -> bool:
    """¿Dos fotos dicen la misma estructura? Mismos órganos bajo los mismos padres, sin mirar ids ni orden."""
    def firma(nodos: list[dict]) -> list[tuple[str, str]]:
        return sorted((voc.normal(n.get("nombre") or ""), str(n.get("padre") or "")) for n in nodos)
    return firma(a) == firma(b)


def apartar_adscritos(comparacion: dict, nuevos: list[dict]) -> dict:
    """Los organismos adscritos que el documento nombra y que no cuelgan de la entidad no son órganos «nuevos»: suelen
    existir como entidad propia del Directorio (`sobre_organigrama` tampoco los crea). Salen de `altas` y van a `fuera`,
    para que la estructura no parezca distinta solo por ellos."""
    adscritos = {n["nombre"] for n in nuevos if n.get("categoria") == "adscrito"}
    return {**comparacion, "altas": [a for a in comparacion["altas"] if a["nombre"] not in adscritos],
            "fuera": [a["nombre"] for a in comparacion["altas"] if a["nombre"] in adscritos]}


def sin_desarrollar(foto: list[dict], nuevos: list[dict]) -> dict[str, str]:
    """Lo que cuelga hoy de un órgano que el documento nombra pero no abre: el código de cada dependencia y el nombre de
    ese órgano. El ROF de un gobierno regional nombra a la Dirección Regional de Salud y no a sus redes, que tienen su
    propio manual: que no las traiga no dice que ya no existan (2026-12-24)."""
    con_hijos = {n.get("padre") for n in nuevos if n.get("padre")}
    pares, libres = emparejar(foto, nuevos)
    cerrados = {v["codigo"]: v["nombre"] for n, v, _t in pares if v is not None and n["codigo"] not in con_hijos}
    padre_de = {v["codigo"]: v["padre"] for v in foto}
    salida: dict[str, str] = {}
    for v in libres:
        p, vistos = v["padre"], set()
        while p and p not in vistos:
            if p in cerrados:
                salida[v["codigo"]] = cerrados[p]
                break
            vistos.add(p)
            p = padre_de.get(p, "")
    return salida


def apartar_sin_desarrollar(comparacion: dict, foto: list[dict], nuevos: list[dict]) -> dict:
    """Saca de `bajas` lo que el documento no desarrolla y lo cuenta por órgano en `conservados`."""
    quedan = sin_desarrollar(foto, nuevos)
    ids = {v["institucion_id"] for v in foto if v["codigo"] in quedan}
    return {**comparacion, "bajas": [b for b in comparacion["bajas"] if b["institucion_id"] not in ids],
            "conservados": [{"organo": o, "cuantos": c} for o, c in Counter(quedan.values()).items()]}


def sobre_organigrama(raiz_id: int, arbol: list[dict], nuevos: list[dict]) -> tuple[list[dict], list[str]]:
    """La estructura nueva como el árbol de nodos que recibe la carga de organigramas del Directorio
    (`POST /instituciones/{id}/organigrama`), y lo que se dejó fuera. Cada órgano que cambió de nombre o de lugar lleva
    en `antes` el nombre que tiene hoy, para que conserve su id, sus personas y lo que se sabe de él. Un nodo sin padre
    declarado se queda bajo el padre que tiene hoy. Un organismo adscrito que no cuelga hoy de la entidad NO se crea:
    suele existir ya como entidad propia del Directorio y se vincula a mano. Lo que ya está lleva su `id` y conserva su
    tipo; un órgano que el documento no desarrolla `conserva` sus dependencias. Es una propuesta: se simula antes."""
    foto = foto_del_arbol(raiz_id, arbol, reconocidos(raiz_id, arbol, nuevos))
    con_hijos = {n.get("padre") for n in nuevos if n.get("padre")}
    tipo_de = {x["id"]: x.get("tipo") or "" for x in arbol}
    pares, _ = emparejar(foto, nuevos)
    codigo_de_inst = {v["institucion_id"]: n["codigo"] for n, v, _t in pares if v is not None}
    padre_vivo = {x["id"]: x.get("parent_id") for x in arbol}
    hijos: dict[str, list[dict]] = {}
    fuera: list[str] = []
    for n, v, tipo in pares:
        if v is None and n.get("categoria") == "adscrito":
            fuera.append(n["nombre"])
            continue
        padre = n.get("padre") or ""
        if not padre and v is not None:                       # se queda donde está
            padre = codigo_de_inst.get(padre_vivo.get(v["institucion_id"]), "")
        nodo = {"nombre": n["nombre"], "siglas": n.get("siglas") or "", "categoria": n.get("categoria") or "",
                "id": v["institucion_id"] if v else None,
                "tipo": tipo_de.get(v["institucion_id"], "") if v else tipo_por_nombre(n["nombre"]),
                "conserva": v is not None and n["codigo"] not in con_hijos,
                "hijos": [], "antes": [v["nombre"]] if tipo in ("movido", "renombrado") else [], "_codigo": n["codigo"]}
        hijos.setdefault(padre, []).append(nodo)

    def colgar(codigo: str, vistos: frozenset) -> list[dict]:
        salida = []
        for nodo in hijos.get(codigo, []):
            c = nodo.pop("_codigo")
            nodo["hijos"] = colgar(c, vistos | {c}) if c not in vistos else []
            salida.append(nodo)
        return salida

    return colgar("", frozenset()), fuera
