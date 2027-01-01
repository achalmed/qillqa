"""backend/app/servicios/organigramas/revision.py — la revisión que hacen las personas sobre un organigrama (2026-12-25): cotejar con
el oficial, anotar lo que la regla no ve y dar por buena una observación. Puro. Cada acto es un paso que se añade y nunca se
edita; el estado de hoy se deduce de los pasos y de lo que el dibujo dice ahora."""
from __future__ import annotations

from dataclasses import asdict

from app.servicios.conocimiento import vocabulario as voc
from app.servicios.organigramas import auditoria, criterios, dibujo
from app.servicios.organigramas.auditoria import Hallazgo

PASOS = {"cotejo": "Cotejó con el oficial", "observacion": "Anotó una observación", "conforme": "Dio por buena una observación",
         "reabrir": "Volvió a abrir una observación", "declaracion": "Declaró cómo dibuja el oficial"}


def clave(h: Hallazgo) -> str:
    """Lo que identifica una observación entre una revisión y la siguiente. Lo omitido no tiene ficha: va por su nombre."""
    return f"{h.regla}:{h.institucion_id}" + (f":{voc.normal(h.nombre)}" if h.regla == "omitido" else "")


def foto(d: dict) -> dict[str, list]:
    """Lo que ve quien coteja, caja por caja: superior, nombre, clase, vínculo y trazo."""
    cajas = {str(o["id"]): [padre["id"] if padre else None, o["nombre"], o["clase"], o["vinculo"], o["trazo"]]
             for o, padre in dibujo.recorrer(d)}
    return cajas | {str(a["id"]): [None, a["nombre"], "adscrito", "adscripcion", "ninguna"] for a in d["adscritos"]}


def cambios(antes: dict[str, list], ahora: dict[str, list]) -> list[str]:
    """Qué dejó de ser como cuando se cotejó, en frases."""
    def nombre(i) -> str:
        return (ahora.get(str(i)) or antes.get(str(i)) or [None, "la entidad"])[1]

    salida = [f"Se añadió «{x[1]}»." for i, x in ahora.items() if i not in antes]
    salida += [f"Ya no está «{x[1]}»." for i, x in antes.items() if i not in ahora]
    for i in antes.keys() & ahora.keys():
        a, b = antes[i], ahora[i]
        if a[1] != b[1]:
            salida.append(f"«{a[1]}» ahora se llama «{b[1]}».")
        if a[0] != b[0]:
            salida.append(f"«{b[1]}» pasó a depender de «{nombre(b[0])}».")
        if a[2] != b[2]:
            salida.append(f"«{b[1]}» cambió de clase.")
        elif a[3:] != b[3:]:
            salida.append(f"«{b[1]}» cambió de línea.")
    return sorted(salida)


def _observaciones(pasos: list[dict], vivos: set[int]) -> list[dict]:
    """Lo anotado por una persona, como un hallazgo más. Si el órgano ya no está, la observación se va con él."""
    return [{"regla": f"observacion-{p['id']}", "donde": "dato",
             **{k: p["datos"][k] for k in ("gravedad", "institucion_id", "nombre", "dice", "sustento", "correccion")}}
            for p in pasos if p["tipo"] == "observacion" and p["datos"]["institucion_id"] in vivos]


def _decisiones(pasos: list[dict]) -> dict[str, dict]:
    ultima: dict[str, dict] = {}
    for p in pasos:
        if p["tipo"] in ("conforme", "reabrir"):
            ultima[p["datos"]["clave"]] = p
    return {k: p for k, p in ultima.items() if p["tipo"] == "conforme"}


def mirar(raiz: dict, filas: list[dict], hechos: list[dict], oficial: dict | None = None, foto_norma: dict | None = None,
          pasos: list[dict] = ()) -> dict:
    """El dibujo y su revisión. `oficial`: `{documento, datos}`, lo declarado; `foto_norma`: `{etiqueta, nodos}`, la última estructura
    tomada de un documento; `pasos`: `{id, tipo, datos}`, del más viejo al más nuevo."""
    datos = (oficial or {}).get("datos") or {}
    d = dibujo.armar(raiz, filas, hechos, datos)
    arbol, _, declarados = dibujo.segun_oficial(raiz["id"], filas, datos)
    vista, decididas = foto(d), _decisiones(pasos)
    ultimo = next((p for p in reversed(pasos) if p["tipo"] == "cotejo"), None)
    cambio = cambios(ultimo["datos"]["foto"], vista) if ultimo else []
    suyo = ultimo["datos"] if ultimo else {"documento": (oficial or {}).get("documento")}
    cotejo = {"documento": suyo["documento"], "completo": suyo.get("completo", False), "asistido": suyo.get("asistido", False),
              "cambios": len(cambio)} if suyo.get("documento") else None
    observadas = _observaciones(pasos, {f["id"] for f in filas if f.get("activo", True)})

    def buena(h: Hallazgo) -> dict | None:
        """La decisión vale para lo que se leyó: si la regla dice ahora otra cosa, la observación vuelve."""
        p = decididas.get(clave(h))
        return p if p and p["datos"]["dice"] == h.dice else None

    r = auditoria.revisar(raiz, filas, hechos, foto_norma, trazos=datos.get("trazos"), cotejo=cotejo, arbol=arbol, declarados=declarados,
                          observadas=observadas,
                          aceptada=lambda h: buena(h) is not None)
    quedan = [(h, buena(h)) for h in dibujo.pendientes(d, r.hallazgos)]
    # Lo que quedó fuera por no tener documento, o por ser un punto de atención, no es un órgano del organigrama, ni pide su
    # artículo. Lo que tiene ficha de entidad ya no se había contado.
    entidades = {f["id"] for f in filas if criterios.es_entidad(f)}
    organos = r.organos - sum(f["motivo"] in ("sin_documento", "punto") and f["id"] not in entidades for f in d["fuera"])
    return {"dibujo": d, "foto": vista, "estado": r.estado, "por_que": r.por_que, "organos": organos, "sin_cita": organos - r.con_cita,
            "cotejo": ultimo, "mirado": cotejo is not None, "cambios": cambio,
            "observaciones": [{"clave": clave(h), **asdict(h)} for h, p in quedan if p is None],
            "conformes": [{"clave": clave(h), **asdict(h), "motivo": p["datos"]["motivo"]} for h, p in quedan if p]}
