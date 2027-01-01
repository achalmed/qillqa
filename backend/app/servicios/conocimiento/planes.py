"""servicios/conocimiento/planes.py — los planes estratégicos (PEI y PESEM) armados con los hechos del Directorio
(2026-12-27, fase 17.4). El Directorio guarda cada objetivo y cada indicador en el órgano que responde por él; aquí se
juntan por documento y vuelven a su árbol: objetivo, acción estratégica, indicador, con su página y su responsable.

No infiere: el lugar de cada pieza sale del código que trae el propio plan («AEI.02.05», «Indicador 8.3.2»). La que no
trae código queda en `sin_ubicar`; el objetivo que falta se dice que falta. Lo puro va arriba; abajo, la lectura de la
base y lo que `conocimiento.v1` ofrece a los módulos: `planes`, `plan` y `buscar_planes`.
"""
from __future__ import annotations

import asyncio
import re
from collections.abc import Iterable, Mapping

from app.servicios.conocimiento import vocabulario as voc

TIPOS = ("pei", "pesem")
CLASES = ("objetivo", "indicador", "mision", "vision", "meta")
_PREFIJO = {"pei": ("OEI", "AEI"), "pesem": ("OES", "AES")}

_CON_SIGLA = re.compile(r"\bI?(?:OEI|AEI|OES|AES|OE|AE)\s*\.?\s*(\d{1,2})(?:\s*\.\s*(\d{1,2}))?(?:\s*\.\s*(\d{1,2}))?", re.I)
_SUELTO = re.compile(r"(?<![\d.])(\d{1,2})(?:\.(\d{1,2}))?(?:\.(\d{1,2}))?(?![\d.]*\d)")
_INFORME = re.compile(r"\b(reporte|informe|seguimiento|evaluacion)\b")
_INVERSIONES = re.compile(r"\b(listado|lista|cartera)\b.*\binversiones\b")
_CIFRAS = re.compile(r"[.;,]?\s+(?:(?:Sin )?l[ií]neas? de base|Valor base|Metas?\b|Responsables?\b|Unidad (?:org[aá]nica )?responsable)", re.I)

_CONTRIBUYE = re.compile(r"\s+Contribuye al? (?:OEI|OES|objetivos?)\b.*?\.(?=\s+[A-ZÁÉÍÓÚ]|$)", re.I)

Codigo = tuple[int, ...]


def codigo_en(texto: object) -> Codigo:
    """El primer código con sigla que aparezca: «AEI.02.05» → (2, 5); «OES01» → (1,). Vacío si no hay."""
    m = _CON_SIGLA.search(str(texto or ""))
    return tuple(int(x) for x in m.groups() if x) if m else ()


def codigo_de_objetivo(h: Mapping) -> Codigo:
    """El código propio de un objetivo o de una acción. Un «Objetivo estratégico 3» sin sigla también lo dice."""
    d = h["datos"]
    for v in (h["titulo"], d.get("codigo")):
        if c := codigo_en(v):
            return c[:2]
    m = _SUELTO.search(h["titulo"])
    if m and (clase := re.search(r"objetivo|acci[oó]n", h["titulo"], re.I)):
        c = tuple(int(x) for x in m.groups() if x)[:2]
        if len(c) == 1 and clase.group(0).lower().startswith("acci"):
            # Una acción con numeración corrida («Acción estratégica 14») no es el objetivo 14: cuelga del que declara.
            de = codigo_en(d.get("objetivo_del_plan")) or codigo_en(d.get("objetivo"))
            if not de and (o := re.search(r"objetivos? estrat[eé]gicos? (\d{1,2})", h["texto"], re.I)):
                de = (int(o.group(1)),)
            return (de[0], c[0]) if de else ()
        return c
    return codigo_en(h["cita"])[:2]


def escrito(tipo: str, h: Mapping, c: Codigo) -> str:
    """El código como lo dice el plan: con su sigla si la usa; si no («Acción estratégica 14 del PEI»), «Acción 14»."""
    if any(re.search(r"(?:OEI|AEI|OES|AES)\s*\.?\s*\d", str(v or ""), re.I) for v in (h["titulo"], h["datos"].get("codigo"), h["cita"])):
        return dicho(tipo, c)
    m = _SUELTO.search(h["titulo"])
    return f"{'Objetivo' if len(c) == 1 else 'Acción'} {m.group(0) if m else '.'.join(map(str, c))}"


def lugar_de_indicador(h: Mapping) -> Codigo:
    """De qué objetivo o acción es un indicador. Primero lo que la carga declaró; luego el código de su título."""
    d = h["datos"]
    for k in ("accion", "mide", "objetivo", "objetivo_del_plan"):
        if (c := codigo_en(d.get(k))) and k != "objetivo_del_plan":
            return c[:2]
    t = h["titulo"]
    m = re.search(r"\bI(OEI|AEI|OES|AES)\s*\.?\s*(\d{1,2})(?:\.(\d{1,2}))?(?:\.(\d{1,2}))?", t, re.I)
    if m:  # IAEI.01.04.05: el quinto de la acción 1.4; IOEI.01.01: el primero del objetivo 1
        c = tuple(int(x) for x in m.groups()[1:] if x)
        return c[:2] if m.group(1).upper().startswith("A") else c[:1]
    if c := codigo_en(t):
        return c[:2]
    m = _SUELTO.search(t)
    if m and m.group(2):  # «Indicador 8.3.2»: de la acción 8.3; «Indicador 4.2»: del objetivo 4
        c = tuple(int(x) for x in m.groups() if x)
        return c[:-1]
    return codigo_en(h["cita"])[:2] or codigo_en(d.get("objetivo_del_plan"))[:2]


def dicho(tipo: str, c: Codigo) -> str:
    """El código escrito de una sola forma: (2,) → «OEI.02»; (2, 5) → «AEI.02.05»."""
    return ".".join([_PREFIJO[tipo][len(c) > 1], *(f"{n:02d}" for n in c)]) if c else ""


def valor(v: object) -> str:
    return "" if v is None else str(v).strip()


def metas_de(datos: Mapping) -> list[dict]:
    """Las metas por año, en orden, vengan como lista o como {año: valor}. El valor queda literal."""
    m = datos.get("metas") or []
    pares = m.items() if isinstance(m, dict) else ((x.get("anio"), x.get("valor")) for x in m if isinstance(x, dict))
    return sorted(({"anio": int(str(a)), "valor": valor(v)} for a, v in pares if re.fullmatch(r"20\d\d", str(a)) and valor(v)), key=lambda x: x["anio"])


def base_de(datos: Mapping) -> dict | None:
    b, anio = datos.get("linea_base"), datos.get("anio_base")
    if isinstance(b, dict):
        b, anio = b.get("valor"), b.get("anio") or anio
    elif b is None and datos.get("linea_base_2023") is not None:
        b, anio = datos["linea_base_2023"], 2023
    return {"anio": int(str(anio)) if re.fullmatch(r"\d{4}", str(anio)) else None, "valor": valor(b)} if valor(b) else None


def nombre_de_indicador(texto: str) -> str:
    """El nombre sin las cifras que la carga repite detrás («… Línea de base de 2022: 33. Metas: …»)."""
    m = _CIFRAS.search(texto)
    return texto[:m.start()].strip(" .") if m and m.start() > 12 else texto.strip(" .")


def periodo(titulo: str) -> tuple[str, str]:
    if m := re.search(r"\b(20\d\d)\s*(?:-|a|al)\s*(20\d\d)\b", titulo):
        return m.group(1), m.group(2)
    m = re.search(r"\bal (20\d\d)\b", titulo)
    return ("", m.group(1)) if m else (lambda x: (x, x))(next(iter(re.findall(r"\b20\d\d\b", titulo)), ""))


def que_es(titulo: str) -> str:
    """Un documento de tipo PEI o PESEM puede ser el plan, su listado de inversiones o un informe sobre él."""
    t = voc.normal(titulo)
    return "inversiones" if _INVERSIONES.search(t) else "informe" if _INFORME.search(t) else "plan"


def ministerio_de(i: int | None, arbol: Mapping[int, Mapping]) -> int | None:
    vistos: set[int] = set()
    while i and i in arbol and i not in vistos:
        if arbol[i]["tipo"] == "ministerio":
            return i
        vistos.add(i)
        i = arbol[i]["parent_id"]
    return None


def _responsable(h: Mapping, entidad: int, arbol: Mapping[int, Mapping]) -> dict | None:
    """Quién responde: el órgano donde está el dato y, si el plan lo nombra de otro modo, cómo lo nombra."""
    segun, propio = valor(h["datos"].get("responsable")), h["institucion_id"]
    if propio == entidad:
        return {"id": None, "nombre": segun, "plan": ""} if segun else None
    nombre = arbol[propio]["nombre"]
    return {"id": propio, "nombre": nombre, "plan": segun if segun and voc.normal(segun) != voc.normal(nombre) else ""}


def _sumar(lista: list[dict], r: dict | None) -> None:
    if r and not any(x["id"] == r["id"] and voc.normal(x["nombre"]) == voc.normal(r["nombre"]) for x in lista):
        lista.append(r)


def _nodo(tipo: str, c: Codigo) -> dict:
    return {"codigo": dicho(tipo, c), "texto": "", "pagina": "", "cita": "", "por_verificar": False, "responsables": [], "indicadores": []}


def armar(tipo: str, entidad: int, hechos: Iterable[Mapping], arbol: Mapping[int, Mapping]) -> dict:
    """El árbol de un plan con los hechos de su documento. Un dato repetido en dos órganos es uno solo, con dos responsables."""
    nodos: dict[Codigo, dict] = {}
    medidas: dict[tuple, dict] = {}
    sueltos: list[dict] = []
    fijos: dict[str, dict] = {}
    for h in sorted(hechos, key=lambda h: (h["orden"], h["id"])):
        cita = {"pagina": h["pagina"], "cita": h["cita"], "por_verificar": h["calidad"] != "extraido"}
        if h["clase"] in ("mision", "vision"):
            # La del plan es la de la entidad; la de un programa suyo no la reemplaza.
            if h["clase"] not in fijos or h["institucion_id"] == entidad:
                fijos[h["clase"]] = {"texto": h["texto"], **cita}
        elif h["clase"] == "objetivo":
            c = codigo_de_objetivo(h)
            if not c:
                sueltos.append({"codigo": h["titulo"], "texto": h["texto"], **cita, "responsables": [r] if (r := _responsable(h, entidad, arbol)) else [], "indicadores": []})
                continue
            n = nodos.setdefault(c, _nodo(tipo, c))
            if not n["texto"]:
                # «Contribuye al OEI.08…» lo añadió la carga para leer la acción suelta: en el árbol ya se ve.
                n.update(codigo=escrito(tipo, h, c), texto=_CONTRIBUYE.sub("", h["texto"]).strip(), **cita)
            _sumar(n["responsables"], _responsable(h, entidad, arbol))
        elif h["clase"] == "indicador":
            c, nombre = lugar_de_indicador(h), nombre_de_indicador(h["texto"])
            llave, metas = (c, voc.normal(nombre)), metas_de(h["datos"])
            antes = {m["anio"]: m["valor"] for m in medidas[llave]["metas"]} if llave in medidas else {}
            if any(antes.get(m["anio"], m["valor"]) != m["valor"] for m in metas):
                llave = (*llave, h["id"])  # el mismo nombre con otra meta para el mismo año: son dos, no se elige uno
            elif antes:  # el mismo indicador, partido en dos tramos de años
                medidas[llave]["metas"] = sorted([{"anio": a, "valor": v} for a, v in {**antes, **{m["anio"]: m["valor"] for m in metas}}.items()], key=lambda m: m["anio"])
            if llave not in medidas:
                d = h["datos"]
                medidas[llave] = {"nombre": nombre, "base": base_de(d), "metas": metas, "unidad": valor(d.get("unidad")), "nota": valor(d.get("nota")),
                                  # Sin cifras en `datos`, el texto entero: ahí las dice la fuente.
                                  "texto": "" if metas else h["texto"], **cita, "responsables": []}
                (nodos.setdefault(c, _nodo(tipo, c))["indicadores"] if c else sueltos).append(medidas[llave])
            _sumar(medidas[llave]["responsables"], _responsable(h, entidad, arbol))
    objetivos = []
    for a in sorted({c[0] for c in nodos}):
        o = nodos.get((a,)) or _nodo(tipo, (a,))
        objetivos.append({**o, "acciones": [nodos[c] for c in sorted(nodos) if len(c) == 2 and c[0] == a]})
    return {"mision": fijos.get("mision"), "vision": fijos.get("vision"), "objetivos": objetivos, "sin_ubicar": sueltos}


def inversiones_de(hechos: Iterable[Mapping], arbol: Mapping[int, Mapping]) -> list[dict]:
    """Las inversiones estratégicas del PESEM: lo que publica su listado, con el código único cuando lo trae."""
    salida: dict[str, dict] = {}
    for h in hechos:
        if h["clase"] != "meta":
            continue
        d = h["datos"]
        cui = m.group(1) if (m := re.search(r"\b(\d{7})\b", f"{d.get('codigo') or ''} {h['titulo']} {h['texto']}")) else ""
        nombre = re.split(r"\.\s+(?:Departamentos?:|Costo|Se busca|C[oó]digo [uú]nico|Inicio:|[AÁ]mbito:|Estado|Proyecto de inversi[oó]n en)", h["texto"])[0].strip(" .")
        # Con su moneda, como lo dice el texto; sin ella, el monto que traiga el dato.
        costo = m.group(0) if (m := re.search(r"S/ ?\d[\d.,]* millones", h["texto"])) else valor(d.get("monto"))
        salida.setdefault(cui or voc.normal(nombre), {
            "cui": cui, "nombre": nombre, "costo": costo, "inicio": valor(d.get("inicio")), "fin": valor(d.get("fin")), "estado": valor(d.get("estado")),
            "accion": dicho("pesem", codigo_en(d.get("accion"))[:2]), "departamentos": valor(d.get("departamentos")), "pagina": h["pagina"], "cita": h["cita"],
            "responsable": valor(d.get("responsable")) or arbol[h["institucion_id"]]["nombre"]})
    return list(salida.values())


def _fuente(f: Mapping) -> dict:
    return {k: f[k] for k in ("titulo", "norma", "norma_clave", "url", "fecha", "consulta", "calibre_id")}


def juntar(fuentes: Iterable[Mapping], hechos: Iterable[Mapping], arbol: Mapping[int, Mapping]) -> dict[str, dict]:
    """Los planes vigentes, por su clave («7.pei-2025-2030»). El mismo documento cargado en dos entidades es un solo plan: el
    del ministerio, si lo tiene. El listado de inversiones se une al PESEM de su ministerio; un informe no es un plan."""
    por_fuente: dict[int, list[Mapping]] = {}
    for h in hechos:
        if h["institucion_id"] in arbol:
            por_fuente.setdefault(h["fuente_id"], []).append(h)
    grupos: dict[tuple[str, str], list[Mapping]] = {}
    for f in fuentes:
        if f["id"] in por_fuente and f["institucion_id"] in arbol:
            grupos.setdefault((f["tipo"], voc.normal(f["titulo"])), []).append(f)
    planes: dict[str, dict] = {}
    listados: list[tuple[int, dict]] = []
    for (tipo, _), grupo in grupos.items():
        propia = min(grupo, key=lambda f: (arbol[f["institucion_id"]]["tipo"] != "ministerio", -len(por_fuente[f["id"]]), f["id"]))
        ent, clase, suyos = propia["institucion_id"], que_es(propia["titulo"]), [h for f in grupo for h in por_fuente[f["id"]]]
        if clase == "inversiones":
            listados.append((ent, {**_fuente(propia), "filas": inversiones_de(suyos, arbol)}))
            continue
        if clase == "informe":
            continue
        cuerpo = armar(tipo, ent, suyos, arbol)
        nodos = [n for o in cuerpo["objetivos"] for n in (o, *o["acciones"])]
        desde, hasta = periodo(propia["titulo"])
        sector = ministerio_de(ent, arbol)
        planes[f"{ent}.{propia['clave']}"] = {
            "clave": f"{ent}.{propia['clave']}", "tipo": tipo, "titulo": propia["titulo"], "desde": desde, "hasta": hasta,
            "entidad": {k: arbol[ent][k] for k in ("id", "nombre", "siglas", "tipo")},
            "sector": {k: arbol[sector][k] for k in ("id", "nombre", "siglas")} if sector else None,
            "fuente": _fuente(propia), "inversiones": None, **cuerpo,
            "cuenta": {"objetivos": len(cuerpo["objetivos"]), "acciones": sum(len(o["acciones"]) for o in cuerpo["objetivos"]),
                       "indicadores": sum(len(n["indicadores"]) for n in nodos) + sum("metas" in x for x in cuerpo["sin_ubicar"])}}
    for ent, listado in listados:
        plan = next((p for p in planes.values() if p["tipo"] == "pesem" and p["entidad"]["id"] == ent), None)
        if plan:
            plan["inversiones"] = listado
    return planes


def cabecera(p: Mapping) -> dict:
    return {**{k: p[k] for k in ("clave", "tipo", "titulo", "desde", "hasta", "entidad", "sector", "cuenta")}, "norma": p["fuente"]["norma"],
            "inversiones": len(p["inversiones"]["filas"]) if p["inversiones"] else 0}


def pasajes(p: Mapping) -> Iterable[dict]:
    """Cada texto de un plan con su responsable: lo que se busca. El de un indicador, si no dice otro, es el de su acción."""
    def fila(clase: str, n: Mapping, texto: str, codigo: str, heredados: list) -> dict:
        return {"plan": p["clave"], "clase": clase, "codigo": codigo, "texto": texto, "pagina": n["pagina"], "responsables": n["responsables"] or heredados}
    for o in p["objetivos"]:
        for clase, n in (("objetivo", o), *(("accion", a) for a in o["acciones"])):
            if n["texto"]:
                yield fila(clase, n, n["texto"], n["codigo"], [])
            for i in n["indicadores"]:
                yield fila("indicador", i, i["nombre"], n["codigo"], n["responsables"])
    for x in p["sin_ubicar"]:
        yield fila("indicador" if "metas" in x else "objetivo", x, x.get("nombre") or x["texto"], x.get("codigo", ""), [])


def hallar(planes: Mapping[str, dict], q: str, limite: int = 60) -> dict:
    """Los pasajes que dicen TODO lo buscado (con los sinónimos del Directorio), por plan. Son palabras, no un juicio."""
    palabras = [voc.parientes(x) for x in voc.partes(q) if len(x) > 2]
    if not palabras:
        return {"total": 0, "planes": []}
    grupos, total = [], 0
    for p in planes.values():
        suyos = [f for f in pasajes(p) if all(any(re.search(rf"\b{re.escape(r)}", t) for r in rs) for t in (voc.normal(f["texto"]),) for rs in palabras)]
        if suyos:
            total += len(suyos)
            grupos.append({"plan": cabecera(p), "total": len(suyos), "pasajes": suyos})
    grupos.sort(key=lambda g: -g["total"])
    queda = max(1, min(int(limite), 200))
    for g in grupos:  # los primeros de cada plan: que un plan largo no tape a los demás
        g["pasajes"] = g["pasajes"][:max(2, queda // len(grupos))]
    return {"total": total, "planes": grupos}


# --- la lectura de la base ---------------------------------------------------------------------------------------------

_GUARDADO: dict = {"sello": None, "planes": {}}
_CANDADO = asyncio.Lock()


async def vigentes(sesion) -> dict[str, dict]:
    """Los planes armados una vez y rehechos cuando entra o se revierte una carga, o cambia el organigrama."""
    from sqlalchemy import func, select

    from app.modelos import Institucion
    from app.modelos_conocimiento import FuenteInstitucional as F
    from app.modelos_conocimiento import Hecho

    de_planes = select(F.id).where(F.tipo.in_(TIPOS))
    cond = (Hecho.cerrado_por_id.is_(None), Hecho.clase.in_(CLASES), Hecho.fuente_id.in_(de_planes),
            Hecho.institucion_id.in_(select(Institucion.id).where(Institucion.activo.is_(True))))
    async with _CANDADO:
        sello = tuple((await sesion.execute(select(func.count(), func.max(Hecho.id), func.sum(Hecho.id)).where(*cond))).one())
        sello += tuple((await sesion.execute(select(func.max(Institucion.actualizado_en)))).one())
        if _GUARDADO["sello"] == sello:
            return _GUARDADO["planes"]
        arbol = {i: {"id": i, "parent_id": p, "nombre": n, "siglas": s or "", "tipo": t or ""} for i, p, n, s, t in await sesion.execute(
            select(Institucion.id, Institucion.parent_id, Institucion.nombre, Institucion.siglas, Institucion.tipo))}
        fuentes = [{"id": f.id, "institucion_id": f.institucion_id, "clave": f.clave, "tipo": f.tipo, "titulo": f.titulo, "norma": f.norma, "norma_clave": f.norma_clave,
                    "url": f.url, "fecha": (f.fecha_publicacion or f.vigente_desde).isoformat() if f.fecha_publicacion or f.vigente_desde else "",
                    "consulta": f.fecha_consulta.isoformat() if f.fecha_consulta else "", "calibre_id": f.calibre_id}
                   for f in (await sesion.execute(select(F).where(F.tipo.in_(TIPOS)).order_by(F.id))).scalars()]
        campos = ("id", "institucion_id", "clase", "orden", "titulo", "texto", "datos", "fuente_id", "cita", "pagina", "calidad")
        hechos = [dict(zip(campos, x)) for x in await sesion.execute(select(*(getattr(Hecho, c) for c in campos)).where(*cond))]
        planes = await asyncio.to_thread(juntar, fuentes, hechos, arbol)
        _GUARDADO.update(sello=sello, planes=planes)
        return planes


async def _leer() -> dict[str, dict]:
    from app.db import SesionAsincrona

    async with SesionAsincrona() as sesion:
        return await vigentes(sesion)


async def _planes() -> list[dict]:
    """Los PEI y PESEM vigentes, sin su contenido: entidad, sector, período, norma y cuántos objetivos, acciones e indicadores."""
    return [cabecera(p) for p in (await _leer()).values()]


async def _plan(clave: str) -> dict | None:
    """Un plan entero. None si no existe o ya no rige."""
    return (await _leer()).get(clave)


async def _buscar(q: str, limite: int = 60) -> dict:
    planes = await _leer()
    return await asyncio.to_thread(hallar, planes, str(q or "")[:200], limite)
