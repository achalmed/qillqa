"""EL PLAN DE UNA CARGA DE ORGANIGRAMA (2026-12-22, Edison: «prepara el traslado» del Congreso a su estructura de 2026).

Una institución cambia de estructura y el Directorio ya tiene la anterior, con personas en sus órganos. Cargar la
nueva encima empareja por nombre bajo cada padre: lo que cambió de nombre o de lugar se crearía otra vez y sus personas
quedarían en el órgano viejo. Por eso un nodo del sobre puede declarar de dónde viene:

- `antes`: el nombre que tenía. Si el órgano no está ya bajo su padre nuevo, se busca el viejo en toda la institución y
  ES ese el que se renombra y se mueve: conserva su id, sus personas y todo lo que apunta a él.
- `id`: el órgano del Directorio que es, sin buscarlo por nombre (2026-12-24). Nadie más del sobre lo toma.
- `conserva`: sus dependencias de hoy se quedan aunque el sobre no las traiga y vaya con `reemplazar`.
- `absorbe`: órganos que desaparecen dentro de este. Sus personas y sus dependencias pasan aquí y el viejo se desactiva.

Lo que no se puede resolver sin adivinar (un nombre viejo que tienen dos órganos, un traslado que metería a un órgano
dentro de sí mismo) no se hace: queda en `dudas`. Sin `antes` ni `absorbe` el plan es el de siempre.

Todo aquí es puro: recibe el árbol que hay y el sobre, y devuelve las operaciones en orden. Las aplica
`organigramas/carga.py`, que también sabe simular.
"""

from __future__ import annotations

from typing import Any


def _clave(nombre: str) -> str:
    return (nombre or "").strip().lower()


def planear(raiz_id: int, existentes: list[dict], nodos: list[Any], reemplazar: bool = False) -> dict:
    """`existentes`: todo lo que cuelga de la raíz, cada uno con `id`, `parent_id`, `nombre`, `activo`,
    `origen` y `categoria`.
    `nodos`: el árbol del sobre (objetos con `nombre`, `siglas`, `tipo`, `categoria`, `hijos`, `antes`, `absorbe`).

    Devuelve `{"ops": [...], "dudas": [...]}`. Cada operación lleva `op`:
    - `poner`: `id` (o `nuevo`, un número negativo, si se crea), `nombre`, `parent` (id o número negativo), `siglas`,
      `tipo`, `categoria`, `orden`, y si es un traslado, `de_nombre` y `de_parent`.
    - `absorber`: `id` (el que desaparece) y `en` (quien lo recibe).
    - `desactivar`: `id`.
    """
    arbol = {e["id"]: dict(e) for e in existentes}
    usados: set[int] = set()            # lo que ya emparejó el sobre: no se vuelve a tomar como «viejo»
    ops: list[dict] = []
    dudas: list[str] = []
    siguiente = [-1]
    declarados: set[int] = set()        # los que el sobre nombra por su id: no se toman por nombre

    def juntar(lista: list[Any]) -> None:
        for n in lista:
            if getattr(n, "id", None):
                declarados.add(n.id)
            juntar(n.hijos)
    juntar(nodos)

    def bajo(padre: int, nombre: str) -> dict | None:
        iguales = [e for e in arbol.values() if e["parent_id"] == padre and e["id"] not in declarados and _clave(e["nombre"]) == _clave(nombre)]
        iguales.sort(key=lambda e: (not e["activo"], e["id"] < 0, abs(e["id"])))
        return iguales[0] if iguales else None

    def dentro_de(nodo: int, ancestro: int) -> bool:
        """¿`nodo` es `ancestro` o cuelga de él?"""
        vistos = set()
        while nodo is not None and nodo not in vistos:
            if nodo == ancestro:
                return True
            vistos.add(nodo)
            nodo = arbol[nodo]["parent_id"] if nodo in arbol else None
        return False

    def viejo(nombre: str, para: str) -> dict | None:
        candidatos = [e for e in arbol.values()
                      if e["activo"] and e["id"] not in usados and e["id"] not in declarados and e["id"] > 0 and _clave(e["nombre"]) == _clave(nombre)]
        if len(candidatos) > 1:
            dudas.append(f"«{nombre}» lo llevan {len(candidatos)} órganos: no se sabe cuál pasa a «{para}».")
            return None
        return candidatos[0] if candidatos else None

    def desactivar_sobrantes(padre: int) -> None:
        for e in sorted(arbol.values(), key=lambda e: e["id"]):
            if e["parent_id"] == padre and e["activo"] and e["id"] not in usados and e["origen"] == "organigrama":
                e["activo"] = False
                ops.append({"op": "desactivar", "id": e["id"], "nombre": e["nombre"], "parent": padre})
                bajar_rama(e)

    def bajar_rama(padre: dict) -> None:
        """Lo que cuelga de un órgano que sale, sale con él (la 1164 del Banco de la Nación seguía activa bajo la 1163,
        ya de baja; MEF, 2026-12-25). Lo puesto a mano y las entidades adscritas no: se avisa para decidir su lugar."""
        for e in sorted(arbol.values(), key=lambda e: e["id"]):
            if e["parent_id"] != padre["id"] or not e["activo"] or e["id"] in usados:
                continue
            if e["origen"] != "organigrama" or e.get("categoria") == "adscrito":
                dudas.append(f"«{e['nombre']}» cuelga de «{padre['nombre']}», que sale: falta decir a dónde pasa.")
                continue
            e["activo"] = False
            ops.append({"op": "desactivar", "id": e["id"], "nombre": e["nombre"], "parent": padre["id"]})
            bajar_rama(e)

    def poner(nodo: Any, padre: int, orden: int) -> None:
        nombre = nodo.nombre.strip()
        e = arbol.get(getattr(nodo, "id", None) or 0)
        if getattr(nodo, "id", None) and (e is None or e["id"] in usados):
            dudas.append(f"«{nombre}» trae el id {nodo.id}, que " + ("ya usó otro órgano." if e else "no cuelga de la institución."))
            e = None
        elif e is not None and dentro_de(padre, e["id"]):
            dudas.append(f"«{e['nombre']}» no puede pasar a «{nombre}»: quedaría dentro de sí mismo.")
            e = None
        mudado = e is not None and (e["parent_id"] != padre or _clave(e["nombre"]) != _clave(nombre))
        antes_de = (e["nombre"], e["parent_id"]) if mudado else None
        if mudado:
            e["nombre"], e["parent_id"] = nombre, padre
        e = e or bajo(padre, nombre)
        op: dict = {"op": "poner", "nombre": nombre, "parent": padre, "siglas": nodo.siglas, "tipo": nodo.tipo,
                    "categoria": nodo.categoria, "orden": orden}
        if antes_de:
            op.update(de_nombre=antes_de[0], de_parent=antes_de[1])
        if e is None:
            for anterior in getattr(nodo, "antes", None) or []:
                c = viejo(anterior, nombre)
                if c is None:
                    continue
                if dentro_de(padre, c["id"]):
                    dudas.append(f"«{anterior}» no puede pasar a «{nombre}»: quedaría dentro de sí mismo.")
                    continue
                e = c
                op.update(de_nombre=c["nombre"], de_parent=c["parent_id"])
                e["nombre"], e["parent_id"] = nombre, padre
                break
        if e is None:
            e = {"id": siguiente[0], "parent_id": padre, "nombre": nombre, "activo": True, "origen": "organigrama"}
            siguiente[0] -= 1
            arbol[e["id"]] = e
            op["nuevo"] = e["id"]
        else:
            op["id"] = e["id"]
        e["activo"] = True
        usados.add(e["id"])
        ops.append(op)
        for anterior in getattr(nodo, "absorbe", None) or []:
            c = viejo(anterior, nombre)
            if c is None:
                continue
            if dentro_de(e["id"], c["id"]):
                dudas.append(f"«{nombre}» no puede absorber a «{anterior}»: está dentro de él.")
                continue
            for h in arbol.values():
                if h["parent_id"] == c["id"]:
                    h["parent_id"] = e["id"]
            c["activo"] = False
            ops.append({"op": "absorber", "id": c["id"], "nombre": c["nombre"], "en": e["id"], "en_nombre": nombre})
        for k, h in enumerate(nodo.hijos):
            poner(h, e["id"], k)
        if not getattr(nodo, "conserva", False):
            revisar.append(e["id"])

    # Lo que sobra se desactiva al final, con todo el sobre ya puesto (2026-12-24): un órgano que pasa a otra rama lo
    # reclama (`antes`) un nodo que puede venir después de su padre viejo; desactivarlo al cerrar ese padre lo daba de
    # baja y el traslado creaba uno nuevo, sin su id ni sus personas.
    revisar: list[int] = []
    for k, n in enumerate(nodos):
        poner(n, raiz_id, k)
    if reemplazar:
        for padre in [*revisar, raiz_id]:
            desactivar_sobrantes(padre)
    return {"ops": ops, "dudas": dudas}


def resumen(ops: list[dict], personas: dict[int, int], nombres: dict[int, str]) -> list[dict]:
    """Lo que el plan mueve, para leerlo antes de aplicar: traslados, absorciones y bajas con sus personas."""
    filas = []
    ahora = dict(nombres)               # los nombres después del plan: el padre nuevo puede ser un órgano recién creado
    for o in ops:
        if o["op"] == "poner":
            ahora[o.get("id", o.get("nuevo"))] = o["nombre"]
    for o in ops:
        if o["op"] == "poner" and "de_nombre" in o:
            filas.append({"accion": "trasladar", "id": o["id"], "de": o["de_nombre"], "a": o["nombre"],
                          "padre_antes": nombres.get(o["de_parent"], ""), "padre": ahora.get(o["parent"], ""),
                          "personas": personas.get(o["id"], 0)})
        elif o["op"] == "absorber":
            filas.append({"accion": "absorber", "id": o["id"], "de": o["nombre"], "a": o["en_nombre"],
                          "personas": personas.get(o["id"], 0)})
        elif o["op"] == "desactivar":
            filas.append({"accion": "desactivar", "id": o["id"], "de": o["nombre"], "padre": ahora.get(o["parent"], ""), "personas": personas.get(o["id"], 0)})
        elif o["op"] == "poner" and "nuevo" in o:
            filas.append({"accion": "crear", "a": o["nombre"], "padre": ahora.get(o["parent"], "")})
    return filas
