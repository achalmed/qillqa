"""servicios/conocimiento/plan.py — qué haría una carga de conocimiento institucional antes de hacerla. Puro.

Dos pasos: `ubicar` dice a qué fila del Directorio corresponde cada órgano del YAML (por id, o por nombre dentro del
árbol de la entidad, con el padre para desempatar), y `planear` compara lo que llega con lo vigente de ese órgano:

- igual: ya está, no se escribe nada;
- alta: no estaba;
- cambio: estaba con otro texto; el vigente se cierra y el nuevo lo reemplaza (queda la versión anterior);
- baja: estaba y la fuente, que declara completa esa clase para el órgano (`completo`), ya no lo trae. Solo cierra lo de
  un documento al que reemplaza (`_reemplaza`): volver a cargar el ROF no toca lo que otra resolución dio al órgano.

Entre dos versiones de un reglamento los artículos y los literales se renumeran: por eso primero se empareja por texto
idéntico, luego por clave y al final por parecido, y solo lo que sobra es alta o baja.
"""
from __future__ import annotations

import json
import re
from difflib import SequenceMatcher

from app.servicios.conocimiento import estructura as est
from app.servicios.conocimiento import vocabulario as voc
from app.servicios.conocimiento.lectura import Lectura

PARECIDO = 0.72


def descendientes(raiz_id: int, arbol: list[dict]) -> dict[int, dict]:
    """La raíz y todo lo que cuelga de ella, por id."""
    hijos: dict[int | None, list[dict]] = {}
    por_id = {n["id"]: n for n in arbol}
    for n in arbol:
        hijos.setdefault(n.get("parent_id"), []).append(n)
    dentro: dict[int, dict] = {}
    cola = [raiz_id]
    while cola:
        i = cola.pop()
        if i in dentro or i not in por_id:
            continue
        dentro[i] = por_id[i]
        cola.extend(h["id"] for h in hijos.get(i, []))
    return dentro


def ruta(nodo_id: int, dentro: dict[int, dict], raiz_id: int) -> str:
    """«Secretaría General › Oficina General de Administración»: los padres del órgano, sin la entidad."""
    partes: list[str] = []
    actual = dentro.get(nodo_id)
    while actual and actual["id"] != raiz_id and len(partes) < 12:
        padre = dentro.get(actual.get("parent_id"))
        if padre and padre["id"] != raiz_id:
            partes.append(padre["nombre"])
        actual = padre
    return " › ".join(reversed(partes))


def ubicar(organo: dict, raiz_id: int, dentro: dict[int, dict], propio: set[int] | None = None) -> tuple[int | None, str]:
    """(id del Directorio, motivo si no se pudo). No adivina: dos órganos con el mismo nombre y sin padre que
    desempate quedan sin ubicar. Por nombre solo se busca en el organigrama propio (`propio`, de `estructura.propios`):
    el «Órgano de Control Institucional» de un organismo adscrito no es el de la entidad. Con `id` vale todo lo que
    cuelga de ella, que para eso se declara."""
    raiz = dentro[raiz_id]
    if organo.get("raiz"):
        return raiz_id, ""
    oid = organo.get("id")
    if oid:
        if oid in dentro:
            return oid, ""
        return None, f"el id {oid} no es de esta entidad"
    nombre = voc.normal(organo.get("nombre"))
    if nombre and nombre in (voc.normal(raiz["nombre"]), voc.normal(raiz.get("siglas") or "-")):
        return raiz_id, ""
    candidatos = [n for n in dentro.values() if n["id"] != raiz_id and voc.normal(n["nombre"]) == nombre
                  and (propio is None or n["id"] in propio)]
    activos = [n for n in candidatos if n.get("activo", True)]
    candidatos = activos or candidatos
    if len(candidatos) == 1:
        return candidatos[0]["id"], ""
    if not candidatos:
        return None, "no está en el organigrama del Directorio"
    padre = voc.normal(organo.get("padre"))
    if padre:
        con_padre = [n for n in candidatos if voc.normal((dentro.get(n.get("parent_id")) or {}).get("nombre", "")) == padre]
        if len(con_padre) == 1:
            return con_padre[0]["id"], ""
    return None, f"{len(candidatos)} órganos se llaman así: falta «padre» para saber cuál"


def escoger_entidad(filas: list[dict], nombre: str) -> int | None:
    """De las instituciones que llevan ese nombre o esas siglas, la entidad. Por siglas no sirve una oficina ni una sede,
    que las comparte con su entidad: la que cuelga de otra de la lista, o la que se llama como ella y algo más
    («Superintendencia…, Intendencia Regional de Ayacucho»; MTPE, 2026-12-24). Si queda más de una, ninguna."""
    n = voc.normal(nombre)
    ids = {f["id"] for f in filas}
    exactas = [f for f in filas if n and voc.normal(f["nombre"]) == n]
    buenas = exactas or [f for f in filas if f.get("parent_id") not in ids and not (f.get("parent_id") and est.es_parte(f))
                         and not (n and voc.normal(f["nombre"]).startswith(n + " "))]
    cabezas = [f for f in buenas if f.get("parent_id") is None] or buenas
    return cabezas[0]["id"] if len(cabezas) == 1 else None


def huella(h: dict) -> str:
    """Lo que hace igual a dos hechos: su título, su texto y sus datos (el otro extremo de una relación va ahí, por
    su nombre). La cita no: el mismo texto en otro artículo es el mismo hecho. Tampoco `destino_id`: lo resuelve la
    carga, y lo que llega de nuevo aún no lo trae."""
    datos = json.dumps(h.get("datos") or {}, sort_keys=True, ensure_ascii=False, default=str)
    return "|".join((voc.normal(h.get("titulo")), voc.normal(h.get("texto")), datos))


def _comparable(h: dict) -> str:
    return voc.normal(f"{h.get('titulo') or ''} {h.get('texto') or ''}")


def _propia(clave: str | None) -> bool:
    """¿La clave identifica al dato? «pei-IAEI.01.11.01» o «supervisa-peah», sí; «a», «123.b» o «07.1» dicen en qué lugar
    del documento está, y eso cambia al renumerar un reglamento."""
    return bool(re.search(r"[^\W\d_]{3,}", clave or ""))


def _es_otro(a: dict, b: dict) -> bool:
    """Dos datos que se redactan casi igual y no son versiones del mismo: los dos traen clave propia y es distinta (el
    indicador del PEI y el del PESEM, MINEDU), o son relaciones con distinto destino (MIDAGRI, 2026-12-24)."""
    ca, cb = (voc.normal(x.get("clave") or "") for x in (a, b))
    if _propia(a.get("clave")) and _propia(b.get("clave")) and ca != cb:
        return True
    da, db = (voc.normal((x.get("datos") or {}).get("destino") or "") for x in (a, b))
    return a.get("clase") == "relacion" and bool(da and db and da != db)


# De estos hay uno vigente: el nuevo reemplaza al anterior aunque sea otra resolución. De una ley o una resolución suelta
# puede haber varias a la vez, y cada una responde solo por lo suyo.
DE_UNO_EN_UNO = ("rof", "mop", "tupa", "pei", "poi", "pesem", "cap", "cpe", "pap", "mof", "mcc", "mpp")


def _reemplaza(nueva: dict, vieja: dict | None) -> bool:
    """¿El documento que se carga responde por lo que trajo el otro? Lo que no dice de dónde vino, sí."""
    if not vieja or vieja.get("clave") == nueva.get("clave"):
        return True
    return vieja.get("tipo") == nueva.get("tipo") and nueva.get("tipo") in DE_UNO_EN_UNO


def _cita(h: dict) -> str:
    return voc.normal(h.get("cita"))


def _corrige_cita(nueva: dict, vieja: dict | None, n: dict, v: dict) -> bool:
    """¿El mismo documento, cargado otra vez, da otra cita para lo mismo? Se queda la que llega (el D. Leg. 1438, que pasó
    a citarse por su TUO; MEF, 2026-12-25). Si llega sin cita, no se pierde la que había."""
    return bool(vieja and vieja.get("clave") == nueva.get("clave") and _cita(n) and _cita(n) != _cita(v))


def _pasa_a_citar(nueva: dict, vieja: dict | None) -> bool:
    """¿Lo que no cambió debe citar ya el documento nuevo? Sí, si reemplaza a otro y rige desde después: si no, el dato
    quedaría apoyado en un reglamento derogado (la ATU, del ROF de 2023 al de 2025; 2026-12-25). Sin las dos fechas, o si
    se carga uno anterior, no: hay entidades con varios planes del mismo tipo a la vez."""
    if not vieja or vieja.get("clave") == nueva.get("clave") or not _reemplaza(nueva, vieja):
        return False
    a, b = (str(x.get("vigente_desde") or "")[:10] for x in (vieja, nueva))
    return bool(a and b and b > a)


def _vinculo(h: dict) -> tuple | None:
    """De una relación, su tipo y su destino: con eso basta para saber que es la misma aunque se reescriba."""
    if h.get("clase") != "relacion":
        return None
    datos = h.get("datos") or {}
    destino = voc.normal(datos.get("destino") or "")
    return (datos.get("tipo") or "otro", destino) if destino else None


def emparejar(nuevos: list[dict], vigentes: list[dict], unica: bool = False) -> tuple[list[tuple[dict, dict | None, str]], list[dict]]:
    """([(nuevo, vigente o None, 'igual'|'cambio'|'alta')], vigentes que nadie reclamó)."""
    libres = list(vigentes)
    pares: dict[int, tuple[dict | None, str]] = {}

    def tomar(i: int, v: dict, op: str) -> None:
        pares[i] = (v, op)
        libres.remove(v)

    if unica:
        # De uno en uno, pero por documento: el manual de un órgano no cierra lo que de él dijo el reglamento de su entidad
        # (la naturaleza de la DIRESA en el ROF regional, 2026-12-25).
        for i, n in enumerate(nuevos):
            v = next((x for x in libres if huella(x) == huella(n)), None) or next((x for x in libres if not x.get("ajeno")), None)
            if v:
                tomar(i, v, "igual" if huella(n) == huella(v) else "cambio")
        return [(n, *pares.get(i, (None, "alta"))) for i, n in enumerate(nuevos)], libres
    for misma_cita in (True, False):                                 # 1. el mismo texto; si se repite, el de su misma cita
        for i, n in enumerate(nuevos):
            if i in pares:
                continue
            hn = huella(n)
            v = next((x for x in libres if huella(x) == hn and (not misma_cita or _cita(x) == _cita(n))), None)
            if v:
                tomar(i, v, "igual")
    for i, n in enumerate(nuevos):                                   # 2. la misma clave
        if i in pares or not n.get("clave"):
            continue
        # El literal «a» de otro documento no es este literal «a»; una clave propia sí es la misma en todos.
        v = next((x for x in libres if x.get("clave") == n["clave"] and (_propia(n["clave"]) or not x.get("ajeno"))), None)
        if v:
            tomar(i, v, "cambio")
    for i, n in enumerate(nuevos):                                   # 3. la misma relación, si no hay dos con ese destino
        vin = _vinculo(n)
        if i in pares or not vin or sum(_vinculo(x) == vin for x in nuevos) > 1:
            continue
        iguales = [x for x in vigentes if _vinculo(x) == vin]
        if len(iguales) == 1 and iguales[0] in libres and not iguales[0].get("ajeno") and not _es_otro(n, iguales[0]):
            tomar(i, iguales[0], "cambio")
    candidatos = []                                                  # 4. el más parecido
    for i, n in enumerate(nuevos):
        if i in pares:
            continue
        cn = _comparable(n)
        for v in libres:
            # Dos normas dicen a veces casi lo mismo (el D. Leg. 1437 y el 1441, MEF): cada una conserva lo suyo.
            if v.get("ajeno") or _es_otro(n, v):
                continue
            sm = SequenceMatcher(None, cn, _comparable(v), autojunk=False)
            if sm.real_quick_ratio() >= PARECIDO and sm.quick_ratio() >= PARECIDO:
                r = sm.ratio()
                if r >= PARECIDO:
                    candidatos.append((r, i, v))
    for _, i, v in sorted(candidatos, key=lambda c: -c[0]):
        if i not in pares and v in libres:
            tomar(i, v, "cambio")
    salida = [(n, *pares.get(i, (None, "alta"))) for i, n in enumerate(nuevos)]
    return salida, libres


def _vista(h: dict | None) -> dict | None:
    if h is None:
        return None
    return {k: h.get(k) for k in ("id", "clave", "titulo", "texto", "cita", "calidad", "datos", "fuente_id")}


def completar_destinos(lec: Lectura, dentro: dict | set, nombres: dict[int, str]) -> tuple[set[int], list[str]]:
    """Las relaciones que apuntan por su id a otra entidad (la SUNASS desde una EPS): se quedan con su id y con el nombre
    del destino en `datos`, para que la recarga las reconozca. `nombres`: el de cada id de fuera que existe. Devuelve los
    ids de fuera que valen y los avisos de los que no: antes se perdían sin decirlo (SEDA Ayacucho, 2026-12-25)."""
    valen: set[int] = set()
    avisos: list[str] = []
    for o in lec.organos:
        for h in o["hechos"]:
            i = h.get("destino_id")
            if not i or i in dentro:
                continue
            dicho, donde = (h["datos"] or {}).get("destino") or "", f"{o['nombre'] or 'La entidad'}: «{(h['titulo'] or h['texto'])[:60]}»"
            if i not in nombres:
                avisos.append(f"{donde} apunta al órgano {i}, que no está en el Directorio; queda sin enlace.")
            elif dicho and voc.normal(dicho) != voc.normal(nombres[i]):
                avisos.append(f"{donde} dice «{dicho}» y su id es el de «{nombres[i]}»; queda el nombre, sin enlace.")
                h["destino_id"] = None
            else:
                valen.add(i)
                h["datos"] = {**(h["datos"] or {}), "destino": dicho or nombres[i]}
    return valen, avisos


def planear(lec: Lectura, raiz_id: int, arbol: list[dict], vigentes: list[dict], fuentes: dict[int, dict] | None = None) -> dict:
    """El plan de la carga. `vigentes`: los hechos hoy vigentes de la entidad y sus órganos (dicts con id,
    institucion_id, clase, clave, titulo, texto, datos, destino_id, cita, calidad, fuente_id). `fuentes`: {id: {clave, tipo}} de esos hechos; `otra_fuente` cuenta los que
    este documento no trae y se quedan porque los sustenta otro."""
    dentro = descendientes(raiz_id, arbol)
    if raiz_id not in dentro:
        raise ValueError("La entidad no está en el Directorio.")
    propio = {n["id"] for n in est.propios(raiz_id, arbol, est.reconocidos(raiz_id, arbol, lec.organos))}
    por_org: dict[tuple[int, str], list[dict]] = {}
    for v in vigentes:
        v = {**v, "ajeno": not _reemplaza(lec.fuente, (fuentes or {}).get(v.get("fuente_id")))}
        por_org.setdefault((v["institucion_id"], v["clase"]), []).append(v)

    resumen = {"alta": 0, "cambio": 0, "igual": 0, "baja": 0, "sin_ubicar": 0, "organos": 0}
    organos = []
    otra_fuente = 0
    reclamados: set[tuple[int, str]] = set()
    for o in lec.organos:
        inst_id, motivo = ubicar(o, raiz_id, dentro, propio)
        fila = {
            "n": o["n"], "nombre": o["nombre"] or (dentro[inst_id]["nombre"] if inst_id else ""), "codigo": o["codigo"],
            "institucion_id": inst_id, "motivo": motivo, "ruta": ruta(inst_id, dentro, raiz_id) if inst_id else o["padre"],
            "ops": [],
        }
        if inst_id is None:
            resumen["sin_ubicar"] += 1
            fila["hechos"] = len(o["hechos"])
            organos.append(fila)
            continue
        fila["nombre"] = dentro[inst_id]["nombre"]
        resumen["organos"] += 1
        indices: dict[str, list[int]] = {}
        for k, h in enumerate(o["hechos"]):
            indices.setdefault(h["clase"], []).append(k)
        for clase in sorted(set(indices) | set(o["completo"]), key=list(voc.CLASES).index):
            # Un órgano que el YAML trae dos veces no reclama dos veces lo vigente.
            ya = (inst_id, clase) in reclamados
            reclamados.add((inst_id, clase))
            existentes = [] if ya else por_org.get((inst_id, clase), [])
            nuevos = [o["hechos"][k] for k in indices.get(clase, [])]
            pares, sobran = emparejar(nuevos, existentes, voc.unica(clase))
            for k, (n, v, op) in zip(indices.get(clase, []), pares):
                de = (fuentes or {}).get(v.get("fuente_id")) if v else None
                solo_cita = op == "igual" and (_pasa_a_citar(lec.fuente, de) or _corrige_cita(lec.fuente, de, n, v))
                op = "cambio" if solo_cita else op
                resumen[op] += 1
                fila["ops"].append({
                    "ref": f"{o['n']}.{k}", "op": op, "clase": clase, "clave": n["clave"], "titulo": n["titulo"],
                    "texto": n["texto"], "cita": n["cita"], "calidad": n["calidad"], "datos": n["datos"],
                    "anterior": _vista(v), "solo_cita": solo_cita,
                })
            if clase in o["completo"] and not ya:
                for v in sobran:
                    if v["ajeno"]:
                        otra_fuente += 1
                        continue
                    resumen["baja"] += 1
                    fila["ops"].append({
                        "ref": f"{o['n']}.b{v['id']}", "op": "baja", "clase": clase, "clave": v.get("clave") or "",
                        "titulo": v.get("titulo") or "", "texto": v.get("texto") or "", "cita": v.get("cita") or "",
                        "calidad": v.get("calidad") or "", "datos": v.get("datos") or {}, "anterior": _vista(v),
                    })
        organos.append(fila)
    return {"organos": organos, "resumen": resumen, "otra_fuente": otra_fuente}
