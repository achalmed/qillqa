"""EL MOTOR DE CONSOLIDADOS del anfitrión (2026-11-08; `GET/POST /api/consolidados/*`, api/consolidados.py).

Edison: «generación automática de consolidados… un motor universal de consolidación: recuperar, filtrar, agrupar, cruzar y
presentar la información ya sistematizada (recibidos, fichas de caso, análisis, documentos propios, Semana de
representación, proyectos de ley, normas) como tablas, gráficos, indicadores e informes, copiables y exportables, sin
duplicar módulos ni mecanismos de exportación».

Como el catálogo de prompts: NINGÚN módulo importa a otro. Cada capacidad que ofrece `fuentes()` y `consolidado(clave,
filtros)` aporta sus registros (la Mesa de Partes: recibidos, casos, acciones, análisis, enviados; Gestión documental:
documentos; Proyectos de ley; la Semana: actividades y pedidos; Inteligencia Legislativa: normas y proyectos del
Congreso) y Qillqa las reúne, ejecuta la configuración con el motor puro de Tiqsi (`tiqsi/consolidados.py`), resuelve los
nombres de las cuentas (campos de tipo `usuario`), guarda las configuraciones con nombre (tabla `consolidados`) y sirve
los predefinidos (`esquemas/consolidados.yml`), el expediente de un asunto (todas las fuentes que hablan de un CUI, una
entidad, un distrito), las sugerencias deterministas y el informe (Markdown y PDF con PyMuPDF, sin dependencias nuevas).

Qillqa no llama a ningún modelo: las sugerencias salen de los datos (`tiqsi.consolidados.sugerir`) y, si alguien quiere
más ideas de una IA externa, copia el contexto (`contexto_para_ia`) y lo pega en su chat. Lo puro (`informe_markdown`,
`contexto_para_ia`, `bloques_de_resultado`; el PDF, `servicios/informe_pdf.py`) se prueba en tests/test_consolidados.py.
"""
from __future__ import annotations

import re
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path

import yaml
from tiqsi import consolidados as motor
from tiqsi.consolidados import Fuente

ARCHIVO_PREDEFINIDOS = Path(__file__).resolve().parents[1] / "esquemas" / "consolidados.yml"
# Qué identificadores de enlace sirven para un expediente consolidado y cómo se llaman.
ASUNTOS = {"cui": "Proyecto de inversión (CUI)", "pl": "Proyecto de ley", "entidad": "Entidad", "distrito": "Distrito", "provincia": "Provincia",
           # Por departamento (2026-11-12, auditoría de integraciones, pendiente 12): las cifras del Observatorio, que son por
           # departamento, con los recibidos, los casos y las inversiones del territorio.
           "departamento": "Departamento",
           "oficio": "Oficio de la entidad", "norma": "Norma"}


class FuenteDesconocida(LookupError):
    """Ninguna capacidad montada ofrece esa fuente."""


# --- las fuentes de todas las capacidades -----------------------------------------------------------------------------


async def reunir(capacidades) -> list[tuple[str, Fuente]]:
    """[(capacidad, Fuente)] de todo lo que los módulos montados aportan. Una capacidad rota o sin `fuentes()` no tumba el
    motor: se omite. Las fuentes mal declaradas (`errores()`) también."""
    salida: list[tuple[str, Fuente]] = []
    if capacidades is None:
        return salida
    for nombre in capacidades.ofrecidas():
        cap = capacidades.opcional(nombre)
        try:
            fn = getattr(cap, "fuentes")
        except AttributeError:
            continue
        try:
            lista = await fn()
        except Exception:  # noqa: BLE001 — un módulo roto no tumba el motor
            continue
        for d in lista or []:
            try:
                f = Fuente.desde_dict(d)
            except (KeyError, TypeError):
                continue
            if not f.errores():
                salida.append((nombre, f))
    return salida


async def fuentes(capacidades) -> list[dict]:
    return [{**f.como_dict(), "capacidad": cap} for cap, f in await reunir(capacidades)]


async def fuente(capacidades, clave: str) -> tuple[str, Fuente]:
    for cap, f in await reunir(capacidades):
        if f.clave == clave:
            return cap, f
    raise FuenteDesconocida(f"Ninguna fuente se llama «{clave}» en este anfitrión.")


async def filas_de(capacidades, cap: str, f: Fuente, filtros: list[dict]) -> list[dict]:
    c = capacidades.opcional(cap)
    if c is None:
        raise FuenteDesconocida(f"La capacidad «{cap}» ya no está montada.")
    filas = await c.consolidado(f.clave, filtros)
    return await _resolver_usuarios(f, list(filas or []))


async def _resolver_usuarios(f: Fuente, filas: list[dict]) -> list[dict]:
    """Los campos de tipo `usuario` traen el id de la cuenta: aquí pasan a ser su nombre (solo el anfitrión conoce las cuentas)."""
    campos = [c.clave for c in f.campos if c.tipo == "usuario"]
    if not campos or not filas:
        return filas
    ids = {int(x[c]) for x in filas for c in campos if isinstance(x.get(c), int) or (isinstance(x.get(c), str) and str(x.get(c)).isdigit())}
    if not ids:
        return filas
    from sqlalchemy import select

    from app.db import SesionAsincrona
    from app.modelos import Usuario

    async with SesionAsincrona() as sesion:
        nombres = dict((await sesion.execute(select(Usuario.id, Usuario.nombre_completo).where(Usuario.id.in_(ids)))).all())
    for x in filas:
        for c in campos:
            v = x.get(c)
            if v is not None and str(v).isdigit():
                x[c] = nombres.get(int(v)) or f"cuenta {v}"
    return filas


async def ejecutar(capacidades, configuracion: dict) -> dict:
    """La configuración, ejecutada con datos frescos: {fuente: {...}, resultado: {...}}."""
    clave = str((configuracion or {}).get("fuente") or "")
    cap, f = await fuente(capacidades, clave)
    cfg = motor.normalizar_config(configuracion, f)
    # Con agregados a mano, el módulo entrega todas sus filas: los filtros que pudiera usar para leer menos los dejarían fuera.
    # Las quitadas a mano desde un documento (2026-11-12; el Generador de un consolidado vinculado, servicios/consolidados_documento.py).
    excluidos = {str(x) for x in (configuracion or {}).get("excluidos") or []}
    filas = await filas_de(capacidades, cap, f, [] if (cfg.get("agregados") or excluidos) else cfg["filtros"])
    if excluidos:
        filas = [x for x in filas if motor.id_de(x) not in excluidos]
    resultado = motor.ejecutar(f, filas, cfg)
    if resultado.get("cruce"):
        # El título y los totales del cuadro, calculados en un solo lugar (2026-11-19): la pantalla los muestra tal cual y el
        # PDF los usa igual (`bloques_de_resultado`).
        cr, ccfg = resultado["cruce"], (resultado.get("configuracion") or {}).get("cruce") or {}
        con_col, con_fila = totales_del_cruce(ccfg, bool(cr.get("cifras")))
        unidad = _unidad(resultado)
        cr["titulo_cuadro"] = titulo_del_cruce(cr, ccfg, con_col or con_fila, nombres_cortos(resultado)) + (f" ({unidad})" if unidad else "")
        cr["totales_cuadro"] = [con_col, con_fila]
    # Las referencias APA de lo que quedó (2026-11-18): las notas de cada tabla y figura del PDF las citan completas, aunque la
    # columna de la fuente no se muestre.
    resultado["fuentes_apa"] = fuentes_apa_de(motor.filtrar(filas, cfg["filtros"], f)) or [referencia_qillqa(f)]
    return {"fuente": {**f.como_dict(), "capacidad": cap}, "resultado": resultado}


def referencia_qillqa(f: Fuente, cuando: datetime | None = None) -> str:
    """La referencia APA 7 de lo registrado en Qillqa (sin `fuente_apa` en sus filas): «Qillqa. (2026). *Fichas de caso*
    [Registros del módulo recibidos]. Consulta del 18/11/2026.»"""
    cuando = cuando or datetime.now()
    return f"Qillqa. ({cuando.year}). *{f.nombre}* [Registros del módulo {f.modulo or 'Qillqa'}]. Consulta del {cuando.strftime('%d/%m/%Y')}."


def fuentes_apa_de(filas: list[dict]) -> list[str]:
    """Las referencias APA distintas de un conjunto de filas (su campo `fuente_apa`), en orden de aparición (puro)."""
    return [x for x in dict.fromkeys(str(r.get("fuente_apa") or "").strip() for r in filas) if x]


async def agregar(capacidades, clave: str, texto: str, confirmar: bool, extra: dict, usuario_id: int | None) -> dict:
    """El código escrito a mano, resuelto por el módulo dueño de la fuente (su `agregar`; tiqsi/consolidados.py)."""
    cap, f = await fuente(capacidades, clave)
    c = capacidades.opcional(cap)
    fn = getattr(c, "agregar", None) if c is not None and f.agregar else None
    if fn is None:
        return {"estado": "error", "mensaje": f"En «{f.nombre}» no se agrega a mano."}
    r = dict(await fn(clave, texto, confirmar, extra, usuario_id) or {})
    r.setdefault("estado", "error")
    r.setdefault("mensaje", "")
    if r.get("id") is not None:
        r["id"] = str(r["id"])
    return r


async def expediente(capacidades, campo: str, valor: str, limite: int = 300) -> dict:
    """El EXPEDIENTE CONSOLIDADO de un asunto: todas las fuentes que hablan de él por ese identificador (`campo`, uno de
    ASUNTOS: cui, pl, entidad, distrito, provincia, oficio, norma), cada una filtrada por igualdad, en su orden. Nada se
    cruza por parecido: solo por el identificador declarado en `enlaces`."""
    if campo not in ASUNTOS:
        raise ValueError(f"Un expediente se arma por {', '.join(ASUNTOS)}; no por «{campo}».")
    secciones = []
    for cap, f in await reunir(capacidades):
        campos = [k for k, ident in f.enlaces.items() if ident == campo]
        if not campos:
            continue
        filas = await filas_de(capacidades, cap, f, [])
        hallado: list[dict] = []
        vistos: set = set()
        for k in campos:
            for x in motor.filtrar(filas, [motor.filtro_de_enlace(f, k, valor)], f):
                if id(x) not in vistos:
                    vistos.add(id(x))
                    hallado.append(x)
        if not hallado:
            continue
        cfg = motor.normalizar_config({"fuente": f.clave, "limite": limite}, f)
        secciones.append({"fuente": {**f.como_dict(), "capacidad": cap}, "resultado": motor.ejecutar(f, hallado, cfg)})
    return {"campo": campo, "asunto": ASUNTOS[campo], "valor": valor, "secciones": secciones,
            "total": sum(s["resultado"]["total"] for s in secciones)}


# --- predefinidos y sugerencias ---------------------------------------------------------------------------------------


@lru_cache(maxsize=None)
def _predefinidos_yml() -> list[dict]:
    with ARCHIVO_PREDEFINIDOS.open(encoding="utf-8") as fh:
        d = yaml.safe_load(fh) or {}
    salida = []
    for clave, p in (d.get("predefinidos") or {}).items():
        salida.append({"clave": clave, "nombre": p.get("nombre", clave), "descripcion": p.get("descripcion", ""), "caso": p.get("caso", ""),
                       "configuracion": {"fuente": p.get("fuente"), **(p.get("configuracion") or {})}, "presentacion": p.get("presentacion", "tabla")})
    return salida


def predefinidos(disponibles: set[str] | None = None) -> list[dict]:
    """Los consolidados predefinidos (`esquemas/consolidados.yml`), con `disponible` según las fuentes montadas (puro)."""
    salida = []
    for p in _predefinidos_yml():
        salida.append({**p, "disponible": disponibles is None or p["configuracion"].get("fuente") in disponibles})
    return salida


async def sugerencias(capacidades, maximo: int = 12) -> dict:
    """Consolidados que los datos ya permiten (determinista) y el contexto para pedir más ideas a una IA externa."""
    pares = []
    for cap, f in await reunir(capacidades):
        try:
            filas = await filas_de(capacidades, cap, f, [])
        except Exception:  # noqa: BLE001
            filas = []
        pares.append((f, filas))
    return {"sugerencias": motor.sugerir(pares, maximo), "contexto": contexto_para_ia(pares)}


def contexto_para_ia(pares: list[tuple[Fuente, list[dict]]]) -> str:
    """Lo que una persona pega en su IA para pedir ideas de consolidados: las fuentes, sus campos con tipo y cuántos
    registros tiene cada una. Ningún dato individual sale: solo la estructura y los conteos (puro)."""
    lineas = ["# Fuentes de información sistematizada en Qillqa", "",
              "Propón consolidados (tablas, cuadros por dimensión, cruces de dos dimensiones, series en el tiempo, indicadores) que se puedan",
              "armar SOLO con estos campos. Para cada propuesta: nombre, fuente, columnas, filtros, agrupación y para qué le sirve a la entidad.",
              "No inventes campos ni datos: lo que no está aquí no existe.", ""]
    for f, filas in pares:
        lineas.append(f"## {f.nombre} (`{f.clave}`, módulo {f.modulo}) — {len(filas)} {f.objeto}(s)")
        if f.descripcion:
            lineas.append(f.descripcion)
        lineas.append("")
        lineas.append("| campo | etiqueta | tipo | se agrupa | con dato |")
        lineas.append("|---|---|---|---|---|")
        for c in f.campos:
            con = sum(1 for x in filas if not motor.vacio(x.get(c.clave)))
            lineas.append(f"| `{c.clave}` | {c.etiqueta} | {c.tipo} | {'sí' if c.agrupable else 'no'} | {con} |")
        if f.enlaces:
            lineas.append("")
            lineas.append("Se cruza con otras fuentes por: " + ", ".join(f"`{k}` ({v})" for k, v in f.enlaces.items()) + ".")
        lineas.append("")
    return "\n".join(lineas)


# --- el informe: Markdown y PDF ----------------------------------------------------------------------------------------


def en_frase(t: str) -> str:
    """Un rótulo dentro de una frase: la primera letra en minúscula, salvo si es una sigla («PIM del año fiscal»)."""
    return t[0].lower() + t[1:] if re.match(r"^[A-ZÁÉÍÓÚÑ][a-záéíóúñ]", t or "") else (t or "")


def _celda(v) -> str:
    if v is None:
        return "—"
    if isinstance(v, bool):
        return "Sí" if v else "No"
    if isinstance(v, float):
        return f"{v:,.2f}" if v != int(v) else f"{int(v):,}"
    return str(v)


def informe_markdown(fuente: dict, resultado: dict, titulo: str = "", nota: str = "", cuando: datetime | None = None) -> str:
    """El informe de un consolidado en Markdown (puro): título, alcance, indicadores con faltantes, grupos, cruce y la
    tabla; al pie, la procedencia de los datos. Lo que falta se escribe como «—», nunca se rellena."""
    cuando = cuando or datetime.now(timezone.utc)
    columnas = resultado.get("columnas") or []
    cfg = resultado.get("configuracion") or {}
    ind = resultado.get("indicadores") or {}
    l = [f"# {titulo or fuente.get('nombre', 'Consolidado')}", ""]
    l.append(f"Fuente: **{fuente.get('nombre', '')}** ({fuente.get('modulo', '')}). Generado el {cuando.strftime('%Y-%m-%d %H:%M')} UTC por Qillqa, "
             f"solo con lo registrado.")
    if resultado.get("filtros_texto"):
        l.append(f"Filtros: {resultado['filtros_texto']}.")
    if nota:
        l.append(nota)
    l += ["", "## Indicadores", "", f"- Registros: **{resultado.get('total', 0)}**" + (" (la tabla muestra los primeros)" if resultado.get("recortado") else "")]
    for k, n in (ind.get("numericos") or {}).items():
        et = con_periodo(next((c["etiqueta"] for c in columnas if c["clave"] == k), k), n.get("periodo"))
        otro = f"; {n['de_otro_periodo']} de otro periodo, sin sumar" if n.get("de_otro_periodo") else ""
        l.append(f"- {et}: suma {_celda(n['suma'])}, promedio {_celda(n['promedio'])}, mínimo {_celda(n['minimo'])}, máximo {_celda(n['maximo'])} "
                 f"({n['con_dato']} con dato{otro})")
    if ind.get("faltantes"):
        l.append("- Sin dato: " + ", ".join(f"{next((c['etiqueta'] for c in columnas if c['clave'] == k), k)} en {n}" for k, n in ind["faltantes"].items()))
    if resultado.get("grupos"):
        g = resultado["grupos"]
        l += ["", f"## Por {g['etiqueta'].lower()}", ""]
        sumar = g.get("sumar") or []
        et_sumar = [con_periodo(next((c["etiqueta"] for c in columnas if c["clave"] == s), s), (g.get("periodos") or {}).get(s)) for s in sumar]
        l.append("| " + " | ".join([g["etiqueta"], "Registros", *[f"Suma de {e}" for e in et_sumar]]) + " |")
        l.append("|" + "---|" * (2 + len(sumar)))
        for it in g["items"]:
            l.append("| " + " | ".join([it["etiqueta"], str(it["total"]), *[_celda(it["sumas"].get(s)) for s in sumar]]) + " |")
    if resultado.get("cruce"):
        cr = resultado["cruce"]
        cols = [c["valor"] for c in cr["columnas"]]
        # Con `sumar` (2026-11-10, fase 3), cada celda es la suma del monto; sin él, cuántos registros.
        ccfg = (resultado.get("configuracion") or {}).get("cruce") or {}
        con_col, _ = totales_del_cruce(ccfg, bool(cr.get("cifras")))
        corto = nombres_cortos(resultado)
        cols = en_orden_de_nombres(cols, resultado)
        celdas_, tot_f = (cr["sumas"], cr["totales_sumas_filas"]) if cr.get("sumas") is not None else (cr["celdas"], cr["totales_filas"])
        l += ["", f"## {titulo_del_cruce(cr, ccfg, con_col, corto)}", ""]
        l.append("| " + " | ".join([cr["etiqueta_filas"], *[corto.get(c, c) for c in cols], *(["Total"] if con_col else [])]) + " |")
        l.append("|" + "---|" * (1 + len(cols) + (1 if con_col else 0)))
        for fila in cr["filas"]:
            celdas = celdas_.get(fila["valor"], {})
            nombre = f"**{fila['valor']}**" if fila.get("referencia") else fila["valor"]
            l.append("| " + " | ".join([nombre, *[_celda(celdas.get(c)) if c in celdas else "" for c in cols],
                                        *([_celda(tot_f.get(fila["valor"], 0))] if con_col else [])]) + " |")
        if cr.get("sin_dato"):
            l += ["", f"{cr['sin_dato']} registro(s) sin {en_frase(cr.get('etiqueta_sumar', ''))}: no entran en la suma."]
    if columnas:
        l += ["", "## Tabla", ""]
        l.append("| " + " | ".join(c["etiqueta"] for c in columnas) + " |")
        l.append("|" + "---|" * len(columnas))
        for fila in resultado.get("filas") or []:
            l.append("| " + " | ".join(_celda(v).replace("|", "\\|").replace("\n", " ") for v in fila) + " |")
    proc = ind.get("procedencias") or {}
    if proc:
        l += ["", "## Procedencia de los datos", ""]
        for k, n in list(proc.items())[:30]:
            l.append(f"- {k}: {n}")
        if len(proc) > 30:
            l.append(f"- … y {len(proc) - 30} procedencias más")
    return "\n".join(l) + "\n"


def con_periodo(etiqueta: str, periodo: str | None) -> str:
    """El rótulo de un monto de un periodo con el periodo que se suma (puro): «PIM del año (según el MEF)» y «2026» →
    «PIM del año 2026 (según el MEF)». Los de otros periodos no entran en la suma (tiqsi `Campo.periodo`)."""
    if not periodo:
        return etiqueta
    base, _, resto = etiqueta.partition(" (")
    return f"{base} {periodo}" + (f" ({resto}" if resto else "")


def totales_del_cruce(cruce_cfg: dict | None, cifras: bool = False) -> tuple[bool, bool]:
    """(columna Total por fila, fila Total por columna) según `cruce.totales` de la configuración (2026-11-18): «ambos»,
    los dos; «filas», solo la columna Total; «columnas», solo la fila Total; «ninguno», ninguno (sumar años o variables
    distintas no dice nada). Sin decirlo, «ambos», salvo que cada celda sea una cifra que no se suma (`cifras`, 2026-11-19:
    un cuadro de porcentajes por departamento no lleva totales)."""
    t = str((cruce_cfg or {}).get("totales") or ("ninguno" if cifras else "ambos"))
    return t in ("ambos", "filas"), t in ("ambos", "columnas")


def titulo_del_cruce(cr: dict, cruce_cfg: dict | None, con_totales: bool, corto: dict[str, str] | None = None) -> str:
    """El título del cuadro (puro): el que se escribió; si no, el de las cifras que muestra (2026-11-19: «Anemia, Pobreza y
    Extrema, por territorio», nunca «Suma de cifra: Territorio × Variable»); si suma registros, «Suma de …: filas × columnas»."""
    if (cruce_cfg or {}).get("titulo"):
        return str(cruce_cfg["titulo"])
    suma = cr.get("sumas") is not None
    if cr.get("cifras") or (suma and not con_totales):
        corto = corto or {}
        cols = [corto.get(str(c["valor"]), str(c["valor"])) for c in cr.get("columnas") or []]
        if cols and all(re.match(r"^\d{4}", c) for c in cols):        # las columnas son años: el rango
            rango = cols[0] if len(cols) == 1 else f"{min(cols)}-{max(cols)}"
            return f"{cr.get('etiqueta_sumar') or 'Cifras'} por {cr['etiqueta_filas'].lower()}, {rango}"
        if 1 <= len(cols) <= 3:
            lista = cols[0] if len(cols) == 1 else ", ".join(cols[:-1]) + " y " + cols[-1]
            return f"{lista}, por {cr['etiqueta_filas'].lower()}"
        return f"{cr.get('etiqueta_sumar') or 'Cifras'} por {cr['etiqueta_filas'].lower()} y {cr['etiqueta_columnas'].lower()}"
    if suma:
        return f"Suma de {en_frase(con_periodo(cr.get('etiqueta_sumar', ''), cr.get('periodo')))}: {cr['etiqueta_filas']} × {cr['etiqueta_columnas']}"
    return f"{cr['etiqueta_filas']} × {cr['etiqueta_columnas']}"


def _unidad(resultado: dict) -> str:
    """La unidad de lo graficado (puro): la que el cuadro declara (`cruce.unidad`, 2026-11-19), o la de la tabla si la trae y
    es una sola."""
    declarada = str(((resultado.get("configuracion") or {}).get("cruce") or {}).get("unidad") or "").strip()
    if declarada:
        return declarada
    claves = [c["clave"] for c in resultado.get("columnas") or []]
    if "unidad" not in claves:
        return ""
    i = claves.index("unidad")
    us = {str(f[i]) for f in resultado.get("filas") or [] if i < len(f) and f[i]}
    return next(iter(us)) if len(us) == 1 else ""


def _decimales(cruce_cfg: dict | None) -> int | None:
    """Los decimales que el cuadro declara (`cruce.decimales`, 0 a 4), o None: los decide cada columna (puro)."""
    v = (cruce_cfg or {}).get("decimales")
    if v in (None, "") or isinstance(v, bool):
        return None
    try:
        return max(0, min(int(v), 4))
    except (TypeError, ValueError):
        return None


def nombres_cortos(resultado: dict) -> dict[str, str]:
    """Los nombres cortos de las filas y columnas del cruce (`cruce.nombres`, 2026-11-18): «PIA» por «Presupuesto
    institucional de apertura (PIA) de la función Educación», en la tabla y en el gráfico (puro)."""
    n = ((resultado.get("configuracion") or {}).get("cruce") or {}).get("nombres") or {}
    return {str(k): str(v) for k, v in n.items() if str(v).strip()} if isinstance(n, dict) else {}


def en_orden_de_nombres(valores: list[str], resultado: dict) -> list[str]:
    """Los valores en el orden del cuadro (puro): el de `cruce.orden_columnas` y, si no lo trae, los que tienen nombre corto en
    el orden en que se escribieron (PIA, PIM, Devengado); el resto, detrás. La lista manda (2026-11-19): un consolidado
    GUARDADO vuelve de la base (JSONB) con las claves de `nombres` reordenadas, así que el orden de un diccionario no
    sobrevive al guardado."""
    ccfg = (resultado.get("configuracion") or {}).get("cruce") or {}
    lista = ccfg.get("orden_columnas")
    orden = [str(x) for x in lista] if isinstance(lista, list) and lista else list(nombres_cortos(resultado))
    return sorted(valores, key=lambda v: (orden.index(v) if v in orden else len(orden)))


def especificaciones(resultado: dict) -> list[dict]:
    """Los gráficos que pide la configuración (`grafico` y sus `mas`, 2026-11-18; o el `cruce.graficar` anterior), o el de la
    agrupación si no pide ninguno: [{tipo, desde, eje, series, excluir, segundo_eje, referencias, titulo, unidad}] (puro)."""
    cfg = resultado.get("configuracion") or {}
    g = cfg.get("grafico")
    if g:
        return [{k: v for k, v in g.items() if k != "mas"}, *[x for x in g.get("mas") or [] if isinstance(x, dict) and x.get("tipo")]]
    cr = resultado.get("cruce") or {}
    viejo = ((cfg.get("cruce") or {}).get("graficar")) or []
    if viejo and cr:
        filas = {f["valor"] for f in cr.get("filas") or []}
        # Una fila nombrada se dibuja a lo largo de las columnas; una columna, a lo largo de las filas sin las filas que ya
        # tienen su gráfico (el Perú).
        return [{"tipo": "barras", "desde": "cruce", "eje": "filas", "series": [str(n)]} if str(n) in filas else
                {"tipo": "barras", "desde": "cruce", "eje": "columnas", "series": [str(n)],
                 "excluir": [str(x) for x in viejo if str(x) in filas]} for n in viejo]
    if resultado.get("grupos") and resultado["grupos"].get("items"):
        gr = resultado["grupos"]
        temporal = bool(gr.get("granularidad")) or all(str(i["valor"])[:4].isdigit() for i in gr["items"])
        return [{"tipo": "barras" if temporal or len(gr["items"]) <= 8 else "barras_h", "desde": "grupos"}]
    return []


def grafico_de(resultado: dict, spec: dict) -> dict | None:
    """El gráfico (la forma de `servicios/graficos.py`) de una especificación sobre el resultado ejecutado (puro). Del cruce: las
    series son sus columnas (eje «columnas»: cada columna, a lo largo de las filas) o sus filas (eje «filas»); de la agrupación,
    una serie (la suma pedida o los registros). Lo que no está, se omite; sin nada que dibujar, None."""
    from app.servicios import graficos

    # Las clases de figura de datafw (el idioma de Data Studio); los nombres anteriores se leen como sus clases.
    tipo = graficos.clase(spec.get("tipo")) if graficos.clase(spec.get("tipo")) in graficos.TIPOS else "barras"
    excluir = {str(x) for x in spec.get("excluir") or []}
    cr = resultado.get("cruce")
    desde = spec.get("desde") or ("cruce" if cr else "grupos")
    series: list[dict] = []
    if desde == "cruce" and cr:
        matriz = cr.get("sumas") if cr.get("sumas") is not None else cr.get("celdas") or {}
        filas = [str(f["valor"]) for f in cr.get("filas") or []]
        cols = en_orden_de_nombres([str(c["valor"]) for c in cr.get("columnas") or []], resultado)
        eje = spec.get("eje") or "columnas"
        if eje == "filas":
            categorias = [c for c in cols if c not in excluir]
            candidatas, dim = filas, cr.get("etiqueta_columnas", "")
            valor = lambda s, c: (matriz.get(s) or {}).get(c)  # noqa: E731
        else:
            categorias = [f for f in filas if f not in excluir]
            candidatas, dim = cols, cr.get("etiqueta_filas", "")
            valor = lambda s, c: (matriz.get(c) or {}).get(s)  # noqa: E731
        # Las series nombradas que existen; si nombró y ninguna está, no hay gráfico (no se inventa otro).
        pedidas = [str(s) for s in spec.get("series") or []]
        nombres = [s for s in pedidas if s in candidatas] if pedidas else [s for s in candidatas if s not in excluir][:8]
        segundo = {str(x) for x in spec.get("segundo_eje") or []}
        corto = nombres_cortos(resultado)
        series = [{"nombre": corto.get(s, s), "valores": [valor(s, c) for c in categorias], "eje": 2 if s in segundo else 1} for s in nombres]
        categorias = [corto.get(c, c) for c in categorias]
        etiqueta = cr.get("etiqueta_sumar") or "Registros"
    elif resultado.get("grupos"):
        gr = resultado["grupos"]
        items = [i for i in gr.get("items") or [] if str(i["etiqueta"]) not in excluir]
        sumar = (gr.get("sumar") or [None])[0]
        categorias = [str(i["etiqueta"]) for i in items]
        etiqueta = "Registros" if not sumar else next((c["etiqueta"] for c in resultado.get("columnas") or [] if c["clave"] == sumar), sumar)
        series = [{"nombre": etiqueta, "valores": [(i["sumas"] or {}).get(sumar) if sumar else i["total"] for i in items], "eje": 1}]
        dim = gr.get("etiqueta", "")
    else:
        return None
    if not series or not categorias:
        return None
    titulo = spec.get("titulo") or (f"{series[0]['nombre']}, por {dim.lower()}" if len(series) == 1 else f"{etiqueta}, por {dim.lower()}")
    salida = {"tipo": tipo, "titulo": titulo, "categorias": categorias, "series": series,
              "unidad": spec.get("unidad") or _unidad(resultado), "unidad2": spec.get("unidad2") or "",
              "referencias": [r for r in spec.get("referencias") or [] if isinstance(r, dict) and r.get("valor") not in (None, "")],
              "etiquetas": spec.get("etiquetas", True)}
    decimales = _decimales((resultado.get("configuracion") or {}).get("cruce")) if desde == "cruce" else None
    if decimales is not None:
        salida["decimales"] = decimales
    return salida if graficos.valido(salida) else None


def graficos_del_resultado(resultado: dict) -> list[dict]:
    return [g for g in (grafico_de(resultado, s) for s in especificaciones(resultado)) if g]


def graficos_del_cruce(cr: dict, cruce_cfg: dict | None, unidad: str = "") -> list[dict]:
    """(La forma anterior, 2026-11-18 a. m.) Los bloques de una serie que pide `cruce.graficar`; hoy, `graficos_del_resultado`."""
    if not cr or cr.get("sumas") is None:
        return []
    r = {"cruce": cr, "configuracion": {"cruce": cruce_cfg or {}}, "columnas": [], "filas": []}
    salida = []
    for g in graficos_del_resultado(r):
        salida.append({"tipo": "grafico", "titulo": g["titulo"], "etiquetas": g["categorias"], "valores": g["series"][0]["valores"],
                       "unidad": unidad})
    return salida


def bloques_de_resultado(fuente: dict, resultado: dict, seleccion: bool = True) -> list[dict]:
    """Los bloques del PDF de un consolidado ejecutado (puro; 2026-11-18, la calidad del informe de la educación pública): las
    cifras (solo si hay sumas que digan algo), los gráficos, la agrupación y el cruce como tablas numeradas con su nota y sus
    fuentes APA, y los registros: como la tabla misma si no hay agrupación ni cruce, o como anexo si se pide (`anexo`)."""
    columnas = resultado.get("columnas") or []
    etiqueta = {c["clave"]: c["etiqueta"] for c in columnas}
    cfg = resultado.get("configuracion") or {}
    ind = resultado.get("indicadores") or {}
    fuentes = list(resultado.get("fuentes_apa") or [])
    # Los filtros, en la nota de cada cuadro; si el consolidado trae su descripción (lo que contiene, para quien lee), sobran.
    seleccion = f"Selección: {resultado['filtros_texto']}." if seleccion and resultado.get("filtros_texto") else ""
    bloques: list[dict] = []
    numericos = ind.get("numericos") or {}
    if numericos:
        items = [{"etiqueta": "Registros", "valor": resultado.get("total", 0)}]
        for k, n in numericos.items():
            items.append({"etiqueta": f"Suma de {con_periodo(etiqueta.get(k, k), n.get('periodo'))}", "valor": n["suma"]})
        bloques.append({"tipo": "indicadores", "items": items})
    for g in graficos_del_resultado(resultado):
        bloques.append({"tipo": "grafico", "spec": g, "numerar": True, "fuentes": fuentes})
    if resultado.get("grupos"):
        g = resultado["grupos"]
        sumar = g.get("sumar") or []
        bloques.append({"tipo": "tabla", "numerar": True, "titulo": f"{fuente.get('nombre', 'Registros')} por {g['etiqueta'].lower()}",
                        "cabecera": [g["etiqueta"], "Registros", *[f"Suma de {con_periodo(etiqueta.get(s, s), (g.get('periodos') or {}).get(s))}" for s in sumar]],
                        "filas": [[it["etiqueta"], it["total"], *[it["sumas"].get(s) for s in sumar]] for it in g["items"]],
                        "nota": seleccion, "fuentes": fuentes})
    if resultado.get("cruce"):
        cr = resultado["cruce"]
        ccfg = cfg.get("cruce") or {}
        cols = en_orden_de_nombres([c["valor"] for c in cr["columnas"]], resultado)
        suma = cr.get("sumas") is not None
        celdas_, tot_f = (cr["sumas"], cr["totales_sumas_filas"]) if suma else (cr["celdas"], cr["totales_filas"])
        tot_c = cr.get("totales_sumas_columnas") if suma else cr.get("totales_columnas")
        con_col, con_fila = totales_del_cruce(ccfg, bool(cr.get("cifras")))
        corto = nombres_cortos(resultado)
        titulo = titulo_del_cruce(cr, ccfg, con_col or con_fila, corto)
        # Una columna calculada no tiene total por columna (sumar diferencias o cocientes no dice nada).
        calculadas = {str(c["valor"]) for c in cr["columnas"] if c.get("calculada")}
        filas_t = [[corto.get(f["valor"], f["valor"]), *[celdas_.get(f["valor"], {}).get(c) for c in cols], *([tot_f.get(f["valor"], 0)] if con_col else [])] for f in cr["filas"]]
        if con_fila and tot_c is not None:
            filas_t.append(["Total", *[None if c in calculadas else tot_c.get(c, 0) for c in cols], *([sum(tot_f.values())] if con_col else [])])
        unidad = _unidad(resultado)
        # La nota del cuadro (2026-11-19): la que se escribió y, después, la selección.
        nota = " ".join(x for x in (str(ccfg.get("nota") or "").strip(), seleccion) if x)
        bloque = {"tipo": "tabla", "numerar": True, "titulo": titulo + (f" ({unidad})" if unidad else ""),
                  "cabecera": [cr["etiqueta_filas"], *[corto.get(c, c) for c in cols], *(["Total"] if con_col else [])], "filas": filas_t,
                  "nota": nota, "fuentes": fuentes,
                  # La fila de referencia (el Perú) se destaca como la del total.
                  "destacar": [i for i, f in enumerate(cr["filas"]) if f.get("referencia")]}
        decimales = _decimales(ccfg)
        if decimales is not None:
            bloque["decimales"] = decimales
        bloques.append(bloque)
    if columnas and (cfg.get("anexo") or not (resultado.get("grupos") or resultado.get("cruce"))):
        anexo = bool(resultado.get("grupos") or resultado.get("cruce"))
        bloques.append({"tipo": "tabla", "numerar": not anexo,
                        "titulo": (f"Anexo. Registros ({resultado.get('total', 0)})" if anexo else fuente.get("nombre", "Tabla")),
                        "cabecera": [c["etiqueta"] for c in columnas], "filas": resultado.get("filas") or [],
                        "nota": "" if anexo else seleccion, "fuentes": [] if anexo else fuentes})
    return bloques


# --- el puente con Data Studio (2026-11-18) ------------------------------------------------------------------------------
#
# Edison: «todas las tablas y gráficos… deben poder verse, manipularse, actualizarse y mejorarse en Data Studio». Un
# consolidado sale en el FORMATO DE DATAFW: sus gráficos como especificaciones de figura (las clases y campos de
# `datafw/resultados/esquema.py`, los mismos que dibuja Data Studio con `lab.figura_del_paquete`), su cuadro y sus registros
# como tablas, con sus fuentes APA y su procedencia. El conector `connectors/qillqa` de datafw lo guarda en data/raw.


def figura_datafw(g: dict, i: int, fuentes: list[str], procesamiento: str) -> dict:
    """Un gráfico de Qillqa (`grafico_de`) como especificación de figura de datafw (puro)."""
    series = [{"nombre": s["nombre"], "datos": [[c, v] for c, v in zip(g["categorias"], s["valores"]) if v is not None]}
              for s in g["series"]]
    spec = {"id": f"qillqa_{i}", "clase": g["tipo"], "titulo": g["titulo"], "unidad": g.get("unidad") or "", "series": series,
            "fuente": " ".join(fuentes) or "Qillqa", "atribucion": "Qillqa (consolidado)", "procesamiento": procesamiento,
            "etiquetas_valor": bool(g.get("etiquetas", True))}
    if g.get("referencias"):
        spec["limites"] = [{"valor": r.get("valor"), "etiqueta": r.get("etiqueta") or ""} for r in g["referencias"]]
    if g["tipo"] == "combinado":                    # en datafw: las barras y las líneas por separado, con su eje
        spec["series_barras"] = series[:1]
        spec["series_linea"] = series[1:]
        if g.get("unidad2"):
            spec["eje2_unidad"] = g["unidad2"]
    if g["tipo"] == "barras_h":
        spec["ordenar"] = "desc"
    return spec


def a_datafw(fuente: dict, resultado: dict, titulo: str = "", descripcion: str = "", cuando: datetime | None = None,
             quien: str = "") -> dict:
    """Un consolidado ejecutado en el formato de datafw (puro): {titulo, descripcion, consultado, quien, fuente,
    configuracion, fuentes_apa, figuras, cuadro, registros}. `cuadro` es la tabla del cruce (o de la agrupación) como la ve
    el PDF; `registros`, las filas con sus columnas."""
    cuando = cuando or datetime.now(timezone.utc)
    fuentes = list(resultado.get("fuentes_apa") or [])
    procesamiento = f"Consolidado de Qillqa «{titulo or fuente.get('nombre', '')}»" + (f"; {resultado['filtros_texto']}" if resultado.get("filtros_texto") else "") + "."
    figuras = [figura_datafw(g, i + 1, fuentes, procesamiento) for i, g in enumerate(graficos_del_resultado(resultado))]
    tablas = [b for b in bloques_de_resultado(fuente, resultado, seleccion=False) if b["tipo"] == "tabla"]
    cuadro = next((t for t in tablas if not str(t.get("titulo", "")).startswith("Anexo")), None)
    columnas = resultado.get("columnas") or []
    return {
        "formato": "qillqa-consolidado/1", "titulo": titulo or fuente.get("nombre", ""), "descripcion": descripcion,
        "consultado": cuando.isoformat(timespec="seconds"), "quien": quien,
        "fuente": {"clave": fuente.get("clave"), "nombre": fuente.get("nombre"), "modulo": fuente.get("modulo")},
        "configuracion": resultado.get("configuracion") or {}, "fuentes_apa": fuentes, "figuras": figuras,
        "cuadro": {"titulo": cuadro["titulo"], "columnas": cuadro["cabecera"], "filas": cuadro["filas"]} if cuadro else None,
        "registros": {"columnas": [c["clave"] for c in columnas], "etiquetas": [c["etiqueta"] for c in columnas],
                      "filas": resultado.get("filas") or [], "total": resultado.get("total", 0)},
    }
