"""LOS CONSOLIDADOS VINCULADOS A UN DOCUMENTO (2026-11-12; tabla `consolidados_documento`, `/api/consolidados/documentos/*`).

Edison: «los documentos que usan consolidados quedan vinculados al consolidado que los generó: si en el consolidado cambian
columnas, filtros o CUI, la tabla del documento se actualiza sola; y desde el documento también se puede agregar filas por
CUI, reordenar, quitar y agregar columnas (en los dos sentidos, complementarios)».

El diseño (docs/decisiones.md §Consolidados vinculados a un documento):
- UNO POR TABLA: el consolidado de un documento nace copiado de una plantilla (un predefinido o un guardado) y desde
  entonces es solo suyo; cambiarlo no toca a otro documento.
- UNA SOLA VERDAD: su CONFIGURACIÓN (la del motor de Tiqsi) más lo que se decide desde el documento: las filas quitadas
  (`excluidos`) y la presentación (`tabla`: rótulos, total, numeración). La tabla del documento es la SALIDA: un nodo
  `table` del editor con `consolidado` = id y `consolidado_version`.
- LOS DOS LADOS: Consolidados cambia la configuración entera (con `version_base`, 409 si otro guardó); el documento manda
  OPERACIONES pequeñas que se aplican sobre la última versión (agregar, quitar, mover, columnas, rótulo), así que no chocan
  con lo que otro cambió en otro detalle.
- CÓMO LLEGA AL DOCUMENTO: el editor abierto compara versiones y reemplaza su nodo (pasa por Yjs); sin nadie editando,
  Gestión documental lo reemplaza por su camino del guardado (`documentos.v1.tabla_vinculada`). Firmado, se congela.

Lo puro (`nodo_tabla`, `aplicar`, `filas_sin_excluidos`) se prueba en tests/test_consolidados_documento.py.
"""
from __future__ import annotations

from tiqsi import consolidados as motor
from tiqsi.consolidados import Fuente

# Los rótulos del cuadro de un oficio con varios CUI (los de siempre de la Mesa de Partes, punku/oficios_cui.py).
# `monto_oficio`, `entidad_oficio` y `proyecto_oficio`: la regla del cuadro (punku/consolidados.py `columnas_oficio`, 2026-11-12).
ROTULOS_CUI = {"clave": "Código único de inversión", "proyecto_oficio": "Proyecto de inversión", "distrito": "Distrito", "provincia": "Provincia",
               "monto_oficio": "Monto (S/)", "entidad_oficio": "Entidad o unidad ejecutora"}
COLUMNAS_OFICIO_CUI = ["distrito", "proyecto_oficio", "clave", "monto_oficio"]
OPERACIONES = ("agregar", "quitar", "devolver", "mover", "orden", "columnas", "rotulo", "total", "numerar")


class OperacionInvalida(ValueError):
    """La operación pedida desde el documento no se entiende o no procede."""


def tabla_por_defecto(tabla: dict | None) -> dict:
    t = dict(tabla or {})
    return {"rotulos": {str(k): str(v) for k, v in (t.get("rotulos") or {}).items() if str(v).strip()},
            "total": t.get("total", True) is not False, "numerar": t.get("numerar", True) is not False,
            "titulo": str(t.get("titulo") or ""), "fuente": str(t.get("fuente") or "")}


def filas_sin_excluidos(filas: list[dict], excluidos: list[str]) -> list[dict]:
    """Las filas del módulo sin las quitadas a mano desde el documento (puro)."""
    fuera = {str(x) for x in excluidos or []}
    return [f for f in filas if motor.id_de(f) not in fuera] if fuera else filas


def _texto(v, tipo: str) -> str:
    if v is None or v == "" or v == []:
        return "—"
    if isinstance(v, bool) or tipo == "booleano":
        return "Sí" if v else "No"
    if tipo == "monto":
        n = motor.numero_de(v)
        return f"{n:,.2f}" if n is not None else motor.texto_de(v)
    if tipo == "numero":
        n = motor.numero_de(v)
        if n is None:
            return motor.texto_de(v)
        return f"{int(n):,}" if n == int(n) else f"{n:,.2f}"
    if isinstance(v, (list, tuple)):
        return ", ".join(motor.texto_de(x) for x in v if not motor.vacio(x)) or "—"
    if tipo == "fecha":
        return motor.texto_de(v)[:10]
    return motor.texto_de(v).strip() or "—"


def _celda(texto: str, cabecera: bool = False, align: str = "left", negrita: bool = False, vacia: bool = False, **extra) -> dict:
    """Una celda en el formato del editor. `extra`: los atributos de la hoja de cálculo de Gestión documental (2026-11-12,
    `formato` y `sumar` en la primera fila; ver `nodo_tabla`), que un editor sin ellos descarta sin daño."""
    nodo = {"type": "text", "text": texto or "—"}
    if negrita:
        nodo["marks"] = [{"type": "bold"}]
    return {"type": "tableHeader" if cabecera else "tableCell", "attrs": {"colspan": 1, "rowspan": 1, "colwidth": None, "align": align, **extra},
            "content": [{"type": "paragraph"} if vacia else {"type": "paragraph", "content": [nodo]}]}


def _alineacion(col: dict, fuente: Fuente | None) -> str:
    if col.get("tipo") in ("monto", "numero"):
        return "right"
    if fuente is not None and fuente.enlaces.get(col["clave"]) in ("cui", "pl"):
        return "center"
    return "left"


# El formato de cada tipo de campo en la hoja de cálculo del editor (`formato` de la primera fila) y si la fila del total lo
# suma: solo los montos; un número (un porcentaje de avance, un conteo) no se suma.
_FORMATO = {"monto": "moneda", "numero": "numero", "fecha": "fecha"}


def nodo_tabla(cid: int, version: int, resultado: dict, tabla: dict | None = None, fuente: Fuente | None = None) -> dict:
    """La TABLA DEL DOCUMENTO de un consolidado ejecutado (un nodo `table` del editor, puro): N° (si se numera), las columnas
    de la configuración con sus rótulos (los del documento, si los cambió) y la fila del total de los montos. El total de un
    monto de un periodo es el del motor (solo el periodo más reciente; tiqsi `Campo.periodo`); si no, la suma de lo que se ve.
    Lleva `consolidado` y `consolidado_version`: con ellos el editor sabe de dónde sale y si está al día.

    Sigue el formato de la HOJA DE CÁLCULO de Gestión documental (2026-11-12, `qillqasqa/latex/hoja.py`): `numerar` en la tabla,
    `tipo: "total"` en la fila del total, `formato` y `sumar` en la cabecera. Las cifras van ya escritas: un editor anterior a la
    hoja las muestra igual, y la hoja las recalcula con lo mismo. Una celda por columna (sin `colspan`): «Total» va en la
    columna anterior al primer monto."""
    t = tabla_por_defecto(tabla)
    columnas = resultado.get("columnas") or []
    numericos = (resultado.get("indicadores") or {}).get("numericos") or {}
    tipos = [c.get("tipo", "texto") for c in columnas]
    # `campo` en cada encabezado (2026-11-12): con él, quitar la columna en el documento la quita de la configuración.
    cab = ([_celda("N°", True, "center", formato="texto", sumar="no")] if t["numerar"] else []) + [
        _celda(t["rotulos"].get(c["clave"]) or c.get("etiqueta") or c["clave"], True, _alineacion(c, fuente),
               formato=_FORMATO.get(tipo, "texto"), sumar="si" if tipo == "monto" and t["total"] else "no", campo=c["clave"])
        for c, tipo in zip(columnas, tipos)]
    filas = [{"type": "tableRow", "content": cab}]
    sumas = {i: 0.0 for i, tipo in enumerate(tipos) if tipo == "monto"} if t["total"] else {}
    ids = resultado.get("ids") or []
    for n, fila in enumerate(resultado.get("filas") or [], start=1):
        celdas = [_celda(str(n), align="center")] if t["numerar"] else []
        for i, (c, v) in enumerate(zip(columnas, fila)):
            if i in sumas:
                sumas[i] += motor.numero_de(v) or 0
            celdas.append(_celda(_texto(v, tipos[i]), align=_alineacion(c, fuente)))
        # El id del registro en la fila (2026-11-12): con él, mover, ordenar o quitar la fila en el documento llega aquí.
        filas.append({"type": "tableRow", "attrs": {"registro": str(ids[n - 1])} if n - 1 < len(ids) else {}, "content": celdas})
    if sumas and resultado.get("filas"):
        primera = min(sumas)
        total = [_celda("", vacia=True)] if t["numerar"] else []
        for i, c in enumerate(columnas):
            if i in sumas:
                n = numericos.get(c["clave"], {})
                valor = n.get("suma") if n.get("periodo") and n.get("suma") is not None else sumas[i]
                cifra = f"{valor:,.2f}"
                total.append(_celda(cifra if i or t["numerar"] else f"Total: {cifra}", align="right", negrita=True))
            else:
                total.append(_celda("Total", negrita=True) if i == primera - 1 else _celda("", vacia=True))
        if primera == 0 and t["numerar"]:
            total[0] = _celda("Total", negrita=True)
        filas.append({"type": "tableRow", "attrs": {"tipo": "total"}, "content": total})
    if len(filas) == 1:
        # Sin registros: una fila que lo dice (una tabla sin cuerpo no la acepta el editor ni el PDF).
        filas.append({"type": "tableRow", "content": [_celda("Sin registros con estos filtros.")] + [_celda("", vacia=True) for _ in cab[1:]]})
    return {"type": "table", "attrs": {"titulo": t["titulo"], "fuente": t["fuente"], "anchos": "contenido", "numerar": t["numerar"],
                                       "consolidado": str(cid), "consolidado_version": str(version)}, "content": filas}


def aplicar(op: dict, configuracion: dict, tabla: dict, excluidos: list[str], ids_actuales: list[str],
            campos_validos: set[str] | None = None) -> tuple[dict, dict, list[str]]:
    """UNA OPERACIÓN DESDE EL DOCUMENTO sobre la última versión (pura) → (configuración, tabla, excluidos) nuevos.

    - agregar {id}: la fila entra aunque los filtros la dejen fuera (`agregados` del motor) y deja de estar quitada;
    - quitar {id}: sale de la tabla (y de los agregados); devolver {id}: vuelve;
    - mover {id, a}: el orden a mano (`orden_manual`) es el que se ve con esa fila en el puesto `a` (desde 0);
    - orden {ids}: el orden a mano es el de esa lista (las filas que no trae, al final);
    - columnas {columnas}: las de la tabla, en su orden (solo campos de la fuente);
    - rotulo {campo, texto}: el rótulo de una columna en este documento (vacío, el de la fuente);
    - total {valor}, numerar {valor}: la fila del total y la columna N°."""
    tipo = str(op.get("op") or "")
    if tipo not in OPERACIONES:
        raise OperacionInvalida(f"Operación desconocida: «{tipo}».")
    cfg = dict(configuracion or {})
    t = tabla_por_defecto(tabla)
    fuera = [str(x) for x in excluidos or []]
    ident = str(op.get("id") or "").strip()
    if tipo in ("agregar", "quitar", "devolver", "mover") and not ident:
        raise OperacionInvalida("Falta la fila.")
    agregados = [str(x) for x in cfg.get("agregados") or []]
    if tipo == "agregar":
        if ident not in agregados:
            agregados.append(ident)
        fuera = [x for x in fuera if x != ident]
    elif tipo == "quitar":
        agregados = [x for x in agregados if x != ident]
        if ident not in fuera:
            fuera.append(ident)
        cfg["orden_manual"] = [x for x in cfg.get("orden_manual") or [] if str(x) != ident]
    elif tipo == "devolver":
        fuera = [x for x in fuera if x != ident]
    elif tipo == "mover":
        if ident not in ids_actuales:
            raise OperacionInvalida("Esa fila ya no está en la tabla.")
        try:
            a = int(op.get("a"))
        except (TypeError, ValueError):
            raise OperacionInvalida("Falta el puesto.") from None
        orden = [x for x in ids_actuales if x != ident]
        orden.insert(max(0, min(a, len(orden))), ident)
        cfg["orden_manual"] = orden
    elif tipo == "orden":
        # Todas las filas en el orden que quedaron en el documento (2026-11-12: ordenar o mover varias de una vez). Las que
        # el documento no trae siguen al final, en su orden.
        pedidas = [str(x) for x in op.get("ids") or [] if str(x) in ids_actuales]
        cfg["orden_manual"] = list(dict.fromkeys(pedidas)) + [x for x in ids_actuales if x not in pedidas]
    elif tipo == "columnas":
        cols = [str(c) for c in op.get("columnas") or [] if isinstance(c, str)]
        cols = [c for i, c in enumerate(cols) if c not in cols[:i] and (campos_validos is None or c in campos_validos)]
        if not cols:
            raise OperacionInvalida("La tabla necesita al menos una columna.")
        cfg["columnas"] = cols
    elif tipo == "rotulo":
        campo, texto = str(op.get("campo") or ""), str(op.get("texto") or "").strip()
        if not campo:
            raise OperacionInvalida("Falta la columna.")
        rot = dict(t["rotulos"])
        if texto:
            rot[campo] = texto[:120]
        else:
            rot.pop(campo, None)
        t["rotulos"] = rot
    elif tipo in ("total", "numerar"):
        t[tipo] = bool(op.get("valor"))
    cfg["agregados"] = agregados
    return cfg, t, fuera


def resumen(c, resultado: dict | None = None) -> dict:
    """Lo que la web y el editor necesitan de un consolidado de documento (sin la tabla)."""
    salida = {"id": c.id, "documento": c.documento, "nombre": c.nombre, "configuracion": c.configuracion, "tabla": tabla_por_defecto(c.tabla),
              "excluidos": list(c.excluidos or []), "origen": c.origen, "tema": c.tema, "version": c.version, "congelado": c.congelado,
              "creado_por": c.creado_por, "actualizado_por": c.actualizado_por,
              "creado_en": c.creado_en.isoformat() if c.creado_en else None, "actualizado_en": c.actualizado_en.isoformat() if c.actualizado_en else None}
    if resultado is not None:
        salida["ids"] = resultado.get("ids") or []
        salida["total"] = resultado.get("total", 0)
        salida["columnas"] = resultado.get("columnas") or []
    return salida
