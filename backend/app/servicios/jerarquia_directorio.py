"""ORDEN DEL DIRECTORIO: las instituciones sueltas, bajo su entidad (2026-11-14).

Edison, ante la lista del Directorio con subgerencias y oficinas sueltas: «moverlas a su respectiva institución y buscar
casos similares en todo el directorio». Las subgerencias del organigrama ya cuelgan de su gerencia; lo que la lista
mostraba suelto era la agrupación (la web agrupa ahora por la ENTIDAD, `contactos.ts::entidadDe`). Lo que sí está suelto en
los datos son las OFICINAS DESCONCENTRADAS cargadas a mano en la raíz («SUNAT, Oficina Zonal Ayacucho») cuando la misma
oficina ya existía bajo su entidad, y alguna institución repetida en la raíz. Esta función las ordena:

- COLGAR: una institución de la raíz cuyo nombre es «<entidad>, <oficina>» y cuya entidad se reconoce SIN DUDA (una sola
  institución activa con ese nombre o esas siglas) pasa a colgar de ella, si la oficina no existía ya.
- UNIR: si la misma oficina ya existe bajo su entidad (las mismas palabras propias: «Jefatura Regional 7 Ayacucho» y
  «Oficina Regional 7 Ayacucho» dan {7, ayacucho}), o si hay en la raíz otra con el mismo nombre, se une a ella con el
  «unir instituciones» de siempre (api/directorio.py: pasa personas, dependencias, enlaces y recibidos; no borra nada).
- DUDOSO: todo lo demás que parece suelto (la entidad no está en el Directorio, o hay más de una candidata, o solo se parece)
  se lista para que una persona decida. Nada dudoso se aplica.

Idempotente: lo colgado ya no está en la raíz y lo unido queda inactivo, así que una segunda pasada propone 0 cambios
(memoria del 2026-10-27: tras aplicar, la simulación debe dar «0 por cambiar»). Todo PURO: lo prueba
tests/test_jerarquia_directorio.py; la ruta (`POST /api/directorio/instituciones/ordenar`) lee, simula y aplica.
"""
from __future__ import annotations

from app.servicios.lectura import normalizar

# Palabras que nombran la CLASE de oficina, no cuál es: «Jefatura Regional 7 Ayacucho» y «Oficina Regional 7 Ayacucho»
# son la misma (quedan {7, ayacucho}).
GENERICAS = frozenset(
    "oficina oficinas jefatura sede centro atencion zonal regional departamental desconcentrada desconcentrado direccion "
    "unidad negocios modulo agencia servicios de del la las los el en y e a al para sa s".split())
# Al pie de una institución de la raíz, palabras que dicen que es una UNIDAD de otra entidad (sin coma no se sabe cuál).
UNIDADES = ("sub gerencia", "subgerencia", "gerencia", "oficina", "direccion", "subdireccion", "unidad", "division",
            "jefatura", "area", "departamento de", "coordinacion", "secretaria")
# Tras la coma, lo que dice que es una oficina de la entidad («SUNAT, Oficina Zonal…»); «Cámara de Comercio, Industria y
# Turismo» o «Ministerio de Vivienda, Construcción y Saneamiento» llevan la coma en su propio nombre.
OFICINAS = ("oficina", "jefatura", "centro de atencion", "unidad", "direccion", "establecimiento", "sede", "modulo", "agencia",
            "filial", "zonal", "intendencia", "gerencia", "subgerencia")


def _clave(texto: str) -> str:
    return normalizar(texto or "").strip(" .")


def palabras_propias(texto: str) -> frozenset[str]:
    """Las palabras que distinguen una oficina («Oficina Zonal Ayacucho» → {ayacucho}). Pura."""
    return frozenset(p for p in _clave(texto).split() if p not in GENERICAS)


def partes(nombre: str) -> tuple[str, str]:
    """«SUNAT, Oficina Zonal Ayacucho» → («SUNAT», «Oficina Zonal Ayacucho»); sin coma, (nombre, «»). Pura."""
    cabeza, _, resto = (nombre or "").partition(",")
    return (cabeza.strip(), resto.strip()) if resto.strip() else ((nombre or "").strip(), "")


def _breve(i: dict) -> dict:
    return {"id": i["id"], "nombre": i["nombre"]}


def _entidades(prefijo: str, insts: list[dict], sin: int) -> list[dict]:
    """Las instituciones activas que se llaman como el prefijo (por nombre o siglas), sin las que ya son «X, oficina»."""
    k = _clave(prefijo)
    if not k:
        return []
    return [i for i in insts if i["id"] != sin and i.get("activo", True) and not partes(i["nombre"])[1]
            and (k == _clave(i["nombre"]) or k == _clave(i.get("siglas") or ""))]


def _descendientes(raiz: int, hijos: dict[int, list[dict]]) -> list[dict]:
    salida, pila, vistos = [], [raiz], {raiz}
    while pila:
        for h in hijos.get(pila.pop(), []):
            if h["id"] not in vistos:
                vistos.add(h["id"])
                salida.append(h)
                pila.append(h["id"])
    return salida


def _destino_union(grupo: list[dict]) -> dict:
    """De varias repetidas, la que queda: la que más personas y dependencias tiene; a igualdad, la más antigua."""
    return sorted(grupo, key=lambda i: (-(i.get("n_personas", 0) + i.get("n_hijas", 0)), i["id"]))[0]


def propuesta(insts: list[dict]) -> dict:
    """{colgar, unir, dudosos} sobre las instituciones (dicts con id, nombre, siglas, parent_id, activo, n_personas,
    n_hijas). Solo mira las activas de la RAÍZ; cada una cae en a lo sumo una lista. Pura."""
    activas = [i for i in insts if i.get("activo", True)]
    hijos: dict[int, list[dict]] = {}
    for i in activas:
        if i.get("parent_id"):
            hijos.setdefault(i["parent_id"], []).append(i)
    raiz = [i for i in activas if not i.get("parent_id")]
    colgar, unir, dudosos = [], [], []
    ya: set[int] = set()

    # 1. Repetidas en la raíz con el mismo nombre: se unen en la que más tiene.
    por_nombre: dict[str, list[dict]] = {}
    for i in raiz:
        por_nombre.setdefault(_clave(i["nombre"]), []).append(i)
    for k, grupo in sorted(por_nombre.items()):
        if k and len(grupo) > 1:
            destino = _destino_union(grupo)
            for o in sorted(grupo, key=lambda x: x["id"]):
                if o["id"] != destino["id"]:
                    unir.append({**_breve(o), "en": _breve(destino), "motivo": "el mismo nombre, también en la raíz"})
                    ya.add(o["id"])
            ya.add(destino["id"])

    colocadas = [i for i in activas if i.get("parent_id")]
    for i in sorted(raiz, key=lambda x: x["id"]):
        if i["id"] in ya:
            continue
        cabeza, oficina = partes(i["nombre"])
        # 2. El mismo nombre ya está bajo una entidad: es esa misma oficina, cargada dos veces. Solo con un nombre que
        # distingue («Presidencia» se repite en cien organigramas sin ser la misma).
        if oficina or len(palabras_propias(i["nombre"])) >= 3:
            gemelas = [c for c in colocadas if _clave(c["nombre"]) == _clave(i["nombre"])]
            if len(gemelas) == 1:
                unir.append({**_breve(i), "en": _breve(gemelas[0]), "motivo": "la misma oficina ya está bajo su entidad"})
                continue
            if len(gemelas) > 1:
                dudosos.append({**_breve(i), "motivo": "el mismo nombre está varias veces bajo otras entidades",
                                "candidatos": [_breve(c) for c in gemelas]})
                continue
        if oficina:
            entidades = _entidades(cabeza, activas, i["id"])
            entidad = entidades[0] if len(entidades) == 1 else None
            propias = palabras_propias(oficina)
            debajo = {c["id"] for c in _descendientes(entidad["id"], hijos)} if entidad else set()
            # La misma oficina ya cargada: la que cuelga de la entidad o la que lleva su nombre o sus siglas delante.
            k = _clave(cabeza)
            iguales = [c for c in colocadas if partes(c["nombre"])[1] and propias
                       and palabras_propias(partes(c["nombre"])[1]) == propias
                       and (c["id"] in debajo or k in (_clave(partes(c["nombre"])[0]), _clave(c.get("siglas") or ""))
                            or (entidad is not None and entidad in _entidades(partes(c["nombre"])[0], activas, c["id"])))]
            if len(iguales) == 1 and (entidad is None or iguales[0]["id"] in debajo):
                unir.append({**_breve(i), "en": _breve(iguales[0]), "motivo": "la misma oficina ya está bajo su entidad"})
            elif iguales:
                dudosos.append({**_breve(i), "motivo": "la misma oficina está bajo otra entidad o más de una vez",
                                "candidatos": [_breve(c) for c in iguales] + ([_breve(entidad)] if entidad else [])})
            elif entidad is not None:
                colgar.append({**_breve(i), "a": _breve(entidad), "motivo": f"es una oficina de {entidad['nombre']}"})
            elif _clave(oficina).startswith(OFICINAS):
                motivo = f"«{cabeza}» puede ser más de una entidad" if entidades else f"«{cabeza}» no está en el Directorio como entidad"
                dudosos.append({**_breve(i), "motivo": motivo, "candidatos": [_breve(e) for e in entidades]})
            continue
        # 3. Sin coma: solo se lista lo que parece unidad u oficina de otra.
        propias = palabras_propias(i["nombre"])
        parecidas = [c for c in colocadas if partes(c["nombre"])[1] and len(propias) >= 2
                     and propias < palabras_propias(partes(c["nombre"])[1])]
        if parecidas:
            dudosos.append({**_breve(i), "motivo": "se parece a una oficina que ya está bajo su entidad",
                            "candidatos": [_breve(c) for c in parecidas[:5]]})
        elif _clave(i["nombre"]).startswith(UNIDADES) and not (i.get("siglas") or "").strip():
            # Con siglas propias es una entidad que se llama así («Oficina de Normalización Previsional», ONP).
            dudosos.append({**_breve(i), "motivo": "parece una unidad de otra entidad; no dice de cuál", "candidatos": []})
    return {"colgar": colgar, "unir": unir, "dudosos": dudosos,
            "por_cambiar": len(colgar) + len(unir)}


def aplicada(insts: list[dict], prop: dict) -> list[dict]:
    """Las instituciones como quedan tras aplicar la propuesta (para probar la idempotencia sin base). Pura."""
    por_id = {i["id"]: dict(i) for i in insts}
    for c in prop["colgar"]:
        por_id[c["id"]]["parent_id"] = c["a"]["id"]
    for u in prop["unir"]:
        por_id[u["id"]]["activo"] = False
        por_id[u["en"]["id"]]["n_personas"] = por_id[u["en"]["id"]].get("n_personas", 0) + por_id[u["id"]].get("n_personas", 0)
    return list(por_id.values())
