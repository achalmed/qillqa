"""backend/app/servicios/organigramas/dibujo.py — qué se dibuja en el organigrama de una entidad (2026-12-25): sus órganos, qué los une y
qué queda fuera, con su motivo. Puro. La pantalla solo reparte cajas y líneas: aquí se decide, con los criterios que usa la
auditoría, qué es parte de la entidad.

`oficial` es lo que declara el organigrama aprobado de esa entidad y no sale de ninguna regla (todo opcional):
`trazos` {clase o id: continua | discontinua}, `bandas` {id: rótulo}, `dentro` {id: id de la caja que lo contiene},
`cabezas` [{a, b, vinculo}] (órganos a la misma altura; `b` es el eje) y `leyenda` [texto]. Y cuando el oficial no dibuja el árbol del
Directorio (2026-12-29): `cuelga` {id: id de la caja de la que sale}, `tambien` {id: [ids]} (a quién más lo une) y `fuera`
{id: anterior | no_dibujado} (la rama que no sale). Es un dato, nunca código."""
from __future__ import annotations

import re
from collections import Counter

from app.servicios.conocimiento import vocabulario as voc
from app.servicios.organigramas import criterios as cri
from app.servicios.organigramas.auditoria import Hallazgo, Mirada, _cita, _clase_de_dependencia

# Desde cuántos hermanos con las mismas dependencias se abren plegados (las direcciones subregionales, las UGEL…).
IGUALES = 4
MOTIVOS = {"ajena": "Tiene vida propia: se relaciona con la entidad, no es parte de ella",
           "oficina": "Es una oficina o unidad de la entidad, o de una adscrita suya; está en el Directorio, no en su estructura cargada",
           "organizacion": "Es una organización gremial o civil, no un órgano",
           "punto": "Es un punto de atención al público, no un órgano",
           "sin_documento": "Se añadió a mano y ningún documento cargado la nombra",
           "anterior": "Es de la estructura anterior, que ya no rige; se conserva por las personas que figuran en ella",
           "no_dibujado": "Tiene su propia norma y el organigrama oficial no lo dibuja"}
# Los que declara una persona con el oficial a la vista; los demás los deduce una regla.
DECLARADOS = ("anterior", "no_dibujado")


def _numeros(d: dict | None) -> dict[int, object]:
    return {int(k): v for k, v in (d or {}).items() if str(k).lstrip("-").isdigit()}


def segun_oficial(raiz_id: int, filas: list[dict], oficial: dict | None) -> tuple[list[dict], list[dict], set[int]]:
    """El árbol del Directorio puesto como lo dibuja el oficial: las filas que quedan, las ramas que salen (con su `motivo`) y los
    órganos cuyo lugar está declarado. El dibujo y la revisión parten de aquí; el Directorio no cambia."""
    o = oficial or {}
    por_id = {f["id"]: f for f in filas}
    cuelga = {i: p for i, p in _numeros(o.get("cuelga")).items() if i in por_id and p in por_id and i != raiz_id}
    puestas = {i: f | {"parent_id": cuelga.get(i, f.get("parent_id"))} for i, f in por_id.items()}
    motivos = {i: m for i, m in _numeros(o.get("fuera")).items() if i in por_id and i != raiz_id}
    hijos: dict[int | None, list[int]] = {}
    for i, f in puestas.items():
        hijos.setdefault(f.get("parent_id"), []).append(i)
    salen, cola = set(), list(motivos)
    while cola:
        i = cola.pop()
        if i not in salen and i != raiz_id:
            salen.add(i)
            cola += hijos.get(i, [])
    ramas = [por_id[i] | {"motivo": m} for i, m in motivos.items()
             if por_id[i].get("activo", True) and puestas[i].get("parent_id") not in salen]
    return ([f for i, f in puestas.items() if i not in salen], sorted(ramas, key=lambda f: (f["motivo"], f["nombre"])),
            salen | set(cuelga) | (_numeros(o.get("tambien")).keys() & por_id.keys()))


def _motivo(n: dict) -> str:
    return "organizacion" if n.get("tipo") == "organizacion" else "punto" if cri.punto_de_atencion(n) else "oficina" if cri.es_oficina(n) else "ajena"


def _sin_documento(m: Mirada) -> set[int]:
    """Lo añadido a mano, sin norma ni relación con cita, donde sí hay un documento contra el cual decirlo; y los puntos de
    atención, lo haya o no. Si de él cuelga algo documentado, se queda: esconderlo rompería la rama."""
    hay = any(n.get("origen") == "organigrama" for n in m.dentro)
    sueltos = {n["id"] for n in m.dentro if n.get("origen") == "manual" and not n.get("norma") and n["id"] not in m.depende
               and (hay or cri.punto_de_atencion(n))}

    def firme(i: int) -> bool:
        return i not in sueltos or any(firme(h["id"]) for h in m.hijos.get(i, []) if h in m.dentro)
    return {i for i in sueltos if not firme(i)}


def _ademas(m: Mirada) -> dict[int, list[dict]]:
    """A quién más responde cada órgano, además de la caja de la que cuelga, según su norma."""
    salida: dict[int, list[dict]] = {}
    ids = {n["id"]: n for n in m.dentro}
    for h in m.hechos:
        n, d = ids.get(h["institucion_id"]), h.get("datos") or {}
        if n is None:
            continue
        funcional = _clase_de_dependencia(h) == "funcional"
        otra = d.get("tipo") == "depende_de" and h.get("destino_id") not in (None, n["parent_id"], m.raiz["id"])
        if not (otra or (d.get("tipo") == "otro" and d.get("condicion") and funcional)):
            continue
        nombre = (m.por_id.get(h.get("destino_id")) or {}).get("nombre") or d.get("destino") or ""
        item = {"id": h.get("destino_id"), "nombre": nombre, "vinculo": "funcional" if funcional else "jerarquica", "cita": _cita(h)}
        if nombre and nombre not in [x["nombre"] for x in salida.get(n["id"], [])]:
            salida.setdefault(n["id"], []).append(item)
    return salida


def _coordina(m: Mirada) -> dict[int, list[int]]:
    ids, salida = {n["id"] for n in m.dentro}, {}
    for h in m.hechos:
        if (h.get("datos") or {}).get("tipo") == "coordina_con" and h["institucion_id"] in ids and h.get("destino_id") in ids:
            salida.setdefault(h["institucion_id"], []).append(h["destino_id"])
    return salida


def _sin_sigla(nombre: str) -> str:
    """«Instituto Geológico (INGEMMET)», «INGEMMET - Instituto Geológico» e «Instituto Geológico» son la misma entidad."""
    return voc.normal(re.sub(r"\([^)]*\)|^[A-ZÑ]{3,}\s*[-–·]\s*|\s+[-–·]\s*[A-ZÑ]{3,}$", " ", nombre)).strip()


def _adscritos(m: Mirada) -> list[dict]:
    """Los que cuelgan de la entidad en el Directorio y los que su norma nombra. Un hecho que apunta a un ministerio dice lo
    contrario (a quién está adscrita ella), y no entra."""
    salida = [{"id": n["id"], "nombre": n["nombre"], "siglas": n.get("siglas") or "", "propio": bool(m.hijos.get(n["id"]))}
              for n in m.fronteras if n.get("categoria") == "adscrito"]
    if m.raiz.get("tipo") != "ministerio":
        return salida
    ids, nombres = {a["id"] for a in salida}, {_sin_sigla(a["nombre"]) for a in salida}
    for h in m.hechos:
        d = h.get("datos") or {}
        if h["institucion_id"] != m.raiz["id"] or d.get("tipo") != "adscrito":
            continue
        ficha = m.por_id.get(h.get("destino_id")) or {}
        nombre = ficha.get("nombre") or d.get("destino") or ""
        if not nombre or voc.normal(nombre).startswith("ministerio") or h.get("destino_id") in ids or _sin_sigla(nombre) in nombres:
            continue
        nombres.add(_sin_sigla(nombre))
        salida.append({"id": h.get("destino_id") or -h["id"], "nombre": nombre, "siglas": ficha.get("siglas") or "",
                       "propio": bool(m.hijos.get(h.get("destino_id")))})
    return salida


def armar(raiz: dict, filas: list[dict], hechos: list[dict] = (), oficial: dict | None = None) -> dict:
    """El organigrama de `raiz` (una entidad o uno de sus órganos) listo para trazar: `cabezas` (árboles), `entre` (qué une a
    las cabezas), `adscritos`, `fuera` y la `leyenda` del oficial. Cada órgano lleva su `vinculo` (lo jurídico) y su `trazo`
    (cómo lo dibuja la entidad); `banda` si va tras una separación, `cerrado` si conviene abrirlo plegado."""
    oficial = oficial or {}
    nombres = {f["id"]: f["nombre"] for f in filas}
    filas, ramas, _ = segun_oficial(raiz["id"], filas, oficial)
    m = Mirada(raiz, filas, list(hechos))
    trazos, bandas, dentro = oficial.get("trazos") or {}, _numeros(oficial.get("bandas")), _numeros(oficial.get("dentro"))
    ocultos, ademas, coordina = _sin_documento(m), _ademas(m), _coordina(m)
    # Lo que el oficial une con otra línea manda sobre lo deducido; una lista vacía dice que no hay otra.
    ademas |= {i: [{"id": q, "nombre": nombres[q], "vinculo": "jerarquica", "cita": "organigrama oficial"} for q in otros if q in nombres]
               for i, otros in _numeros(oficial.get("tambien")).items()}
    ids = {n["id"] for n in m.dentro} - ocultos
    normas = Counter(voc.normal(n.get("norma") or "") for n in m.dentro if n.get("norma"))
    propia = voc.normal(raiz.get("norma") or "") or (normas.most_common(1)[0][0] if normas else "")

    def hijos(i: int) -> list[dict]:
        return sorted((h for h in m.hijos.get(i, []) if h["id"] in ids and dentro.get(h["id"]) not in ids),
                      key=lambda h: (h.get("orden") or 0, h["nombre"]))

    def firma(i: int) -> tuple:
        return tuple(sorted(voc.normal(h["nombre"]) for h in hijos(i)))

    def iguales(hermanos: list[dict]) -> set[str]:
        """Las clases en las que cuatro o más hermanos tienen las mismas dependencias: toda la clase se abre plegada, también
        el hermano que tiene una oficina de más."""
        firmas = Counter((h.get("categoria") or "", firma(h["id"])) for h in hermanos if hijos(h["id"]))
        return {clase for (clase, _), n in firmas.items() if n >= IGUALES}

    def nodo(n: dict, padre: dict, repetidas: set[str]) -> dict:
        clase = n.get("categoria") or cri.clase_por_nombre(n["nombre"])
        clase = clase if clase in cri.CLASES else ""
        v = cri.CLASES[clase].vinculo if clase else "jerarquica"
        suya = voc.normal(n.get("norma") or "")
        otra = bool(suya and suya != propia and voc.normal(padre.get("norma") or "") != suya)
        debajo = hijos(n["id"])
        siguientes = iguales(debajo)
        o = {"id": n["id"], "nombre": n["nombre"], "siglas": n.get("siglas") or "", "clase": clase, "vinculo": v,
             "trazo": trazos.get(str(n["id"])) or trazos.get(clase) or cri.VINCULOS[v][1],
             "dudosa": not n.get("categoria"), "hijos": [nodo(h, n, siguientes) for h in debajo]}
        extra = {"banda": bandas.get(n["id"]), "ademas": ademas.get(n["id"]), "coordina": coordina.get(n["id"]),
                 "otra_norma": n["norma"] if otra else None,
                 "sin_sustento": n.get("origen") == "manual" and not suya and n["id"] not in m.depende,
                 "cerrado": bool(debajo and (otra or n.get("tipo") in cri.AJENOS or (n.get("categoria") or "") in repetidas)),
                 "dentro": [{"id": k, "nombre": m.por_id[k]["nombre"]} for k, q in dentro.items() if q == n["id"] and k in ids]}
        return o | {k: x for k, x in extra.items() if x}

    primeros = hijos(raiz["id"])
    arboles = [nodo(h, raiz, iguales(primeros)) for h in primeros]
    entre = [c for c in oficial.get("cabezas") or [] if {c["a"], c["b"]} <= {a["id"] for a in arboles}]
    es_organo = raiz.get("parent_id") and raiz.get("tipo") not in cri.AJENOS and raiz.get("categoria") != "adscrito"
    if entre and not es_organo:
        # Los órganos que el oficial pone a la misma altura encabezan; lo demás del primer nivel sale del que es el eje.
        arriba = {c[k] for c in entre for k in ("a", "b")}
        eje = next(a for a in arboles if a["id"] == entre[0]["b"])
        eje["hijos"] += [a for a in arboles if a["id"] not in arriba]
        cabezas = [a for a in arboles if a["id"] in arriba]
    elif len(arboles) == 1 and not es_organo:
        cabezas = arboles
    else:
        # Varios órganos dependen de la entidad y ningún documento dice cuál manda: la caja de la entidad los reúne.
        cabezas = [{"id": raiz["id"], "nombre": raiz["nombre"], "siglas": raiz.get("siglas") or "",
                    "clase": (raiz.get("categoria") or "") if es_organo else "entidad", "vinculo": "jerarquica", "trazo": "continua",
                    "dudosa": False, "hijos": arboles}] if arboles else []
        entre = []
    fuera = [{"id": n["id"], "nombre": n["nombre"], "motivo": _motivo(n)}
             for n in m.fronteras if n.get("categoria") != "adscrito"]
    fuera += [{"id": n["id"], "nombre": n["nombre"], "motivo": "punto" if cri.punto_de_atencion(n) else "sin_documento"} for n in m.dentro if n["id"] in ocultos]
    fuera = [{"id": n["id"], "nombre": n["nombre"], "motivo": n["motivo"]} for n in ramas] + fuera
    return {"cabezas": cabezas, "entre": entre, "adscritos": _adscritos(m), "fuera": fuera, "motivos": MOTIVOS,
            "vinculos": {k: v[0] for k, v in cri.VINCULOS.items()}, "leyenda": oficial.get("leyenda") or []}


def recorrer(d: dict):
    """Cada órgano del dibujo con el que tiene encima."""
    cola = [(c, None) for c in d["cabezas"]]
    while cola:
        o, padre = cola.pop()
        yield o, padre
        cola += [(h, o) for h in o["hijos"]]


def pendientes(d: dict, hallazgos: list[Hallazgo]) -> list[Hallazgo]:
    """De lo que la revisión atribuye al dibujo, lo que este dibujo sigue diciendo mal. Se mira el dibujo, no la intención:
    un hallazgo desaparece solo si la caja, el trazo o la nota están como deben."""
    nodos = {o["id"]: (o, padre) for o, padre in recorrer(d)}
    dentro = {x["id"] for o, _ in nodos.values() for x in o.get("dentro", [])}

    def sigue(h: Hallazgo) -> bool:
        o, padre = nodos.get(h.institucion_id, (None, None))
        if h.regla in ("ajena_dentro", "adscrita_bajo_organo", "arrastra_otro_organigrama"):
            return o is not None or h.institucion_id in dentro
        if o is None:
            return False
        if h.regla == "linea_que_no_corresponde":
            return o["vinculo"] == "jerarquica" and o["trazo"] == "continua" and padre is not None
        if h.regla == "doble_dependencia_oculta":
            return not o.get("ademas")
        if h.regla == "separacion_oculta":
            return not o.get("banda")
        return not o.get("otra_norma") if h.regla == "otra_norma" else True
    return [h for h in hallazgos if h.donde != "dibujo" or sigue(h)]
