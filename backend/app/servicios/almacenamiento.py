"""backend/app/servicios/almacenamiento.py — DATOS Y ALMACENAMIENTO (2026-11-23, Edison: «cuánto ocupa cada cosa y limpiar
la basura segura»; el disco de la laptop es limitado).

Dos partes, solo para el administrador (`api/almacenamiento.py`):

- **Medir**: el peso de cada base de PostgreSQL (y las tablas más grandes de la de Qillqa) y de cada lugar de archivos: el
  archivo documental por carpeta (oficios, recibidos, chat…), la Mediateca, los cachés, los registros, la papelera de aquí y
  los respaldos del SSD si está montado. Solo lee.
- **Limpiar lo que es seguro**, siempre en dos pasos: `vista_previa` (cuántos archivos, cuánto y una muestra) y `aplicar`,
  que vuelve a reunir los candidatos y actúa. Cada limpieza tiene su lugar y sus reglas, y nunca toca una fuente:

  | limpieza | qué | cómo |
  |---|---|---|
  | `chat_huerfanos` | los archivos del chat que ningún mensaje nombra («conversaciones.v1») | a la papelera, 30 días |
  | `cache_imagenes` | las páginas rasterizadas (se vuelven a hacer al pedirlas) | se borran |
  | `cache_fichas` | las fichas en imagen de la Agenda (Minka las rehace) | se borran |
  | `registros_viejos` | los registros rotados (`*.log.N`) y los de más de 30 días que ya no se escriben | se borran |
  | `latex_intermedios` | lo que deja una compilación (`.aux`, `.log`, `.toc`…) junto a su `.tex` | se borran |
  | `papelera_vencida` | lo que lleva más de 30 días en la papelera de aquí | se borra |

  Un archivo «fuente» (PDF, `.tex`, Word, hoja de cálculo) nunca se borra: solo puede ir a la papelera como huérfano del chat.
  Los documentos numerados, los PDF firmados, el `.tex` de origen framework y los respaldos no son candidatos de ninguna.
  Vaciar un tema del chat es del chat (`/api/chat/canales/{id}/vaciar`, con su vuelta atrás de 30 días).

La papelera vive junto al archivo documental (`.papelera-almacenamiento/<lote>/…`, el mismo disco: mover no copia nada), con
un `manifiesto.json` por lote para restaurarlo. Lo puro se prueba en tests/test_almacenamiento.py.
"""
from __future__ import annotations

import json
import logging
import os
import re
import secrets
import shutil
from datetime import datetime, timedelta, timezone
from pathlib import Path

from sqlalchemy import text

log = logging.getLogger("qillqa.almacenamiento")

PLAZO_PAPELERA_DIAS = 30
DIAS_REGISTRO_VIEJO = 30
PAPELERA = ".papelera-almacenamiento"
# Lo que deja una compilación de LaTeX junto a su .tex (y solo eso: el .tex y el .pdf son la fuente y la salida).
INTERMEDIOS_LATEX = (".run.xml", ".synctex.gz", ".fdb_latexmk", ".aux", ".log", ".toc", ".out", ".bcf", ".fls", ".bbl",
                     ".blg", ".xdv", ".lof", ".lot", ".nav", ".snm", ".vrb")
# Lo que nunca se borra en ninguna limpieza (solo un huérfano del chat puede ir a la papelera).
FUENTES = (".pdf", ".tex", ".docx", ".doc", ".odt", ".xlsx", ".xls", ".ods", ".bib", ".cls", ".sty")
# Los registros que se escriben mientras Qillqa corre: nunca se tocan.
REGISTROS_VIVOS = ("api.log", "web.log", "colab.log", "estudio.log", "arranque.log", "web-build.log")
_ROTADO = re.compile(r"\.log\.\d+$")
MUESTRA = 20
# LO QUE ES CACHÉ, POR LISTA BLANCA (2026-11-23: la primera versión tomaba toda `<Mediateca>/cache`, y ahí vive también
# `cache/prensa`, la de los editores de Prensa, con `banco/creditos.json`, las subidas al editor y la salida de videos que
# aún no entran a la Mediateca: datos y originales, no caché). Solo estas subcarpetas de la caché de la Mediateca, y en
# toda caché solo imágenes derivadas.
SUBCARPETAS_CACHE_MEDIATECA = ("miniatura", "vista", "poster", "exportes", "conversiones")
DERIVADAS = (".jpg", ".jpeg", ".png", ".webp", ".avif", ".gif")


def es_derivada(ruta: Path, raiz: Path, subcarpetas: tuple[str, ...] | None = None) -> bool:
    """¿Es una imagen derivada (regenerable) de una caché? Por su extensión y, si se dan, solo en esas subcarpetas de la
    raíz (pura salvo resolver la ruta)."""
    if ruta.suffix.lower() not in DERIVADAS:
        return False
    if subcarpetas is None:
        return True
    try:
        partes = ruta.resolve().relative_to(raiz.resolve()).parts
    except ValueError:
        return False
    return len(partes) >= 2 and partes[0] in subcarpetas


# --- puras -----------------------------------------------------------------------------------------------------------


def sufijo_intermedio(nombre: str) -> str:
    """El sufijo de compilación de LaTeX del nombre («.run.xml», «.aux»…), o "" (pura)."""
    bajo = nombre.lower()
    return next((s for s in INTERMEDIOS_LATEX if bajo.endswith(s)), "")


def es_intermedio_latex(nombre: str, hermanos: set[str]) -> bool:
    """¿Es lo que dejó la compilación de un .tex que está al lado? (pura) «oficio.aux» con «oficio.tex» sí; un «notas.log»
    suelto, no."""
    s = sufijo_intermedio(nombre)
    return bool(s) and f"{nombre[:-len(s)]}.tex" in hermanos


def es_registro_viejo(nombre: str, modificado: datetime, ahora: datetime, dias: int = DIAS_REGISTRO_VIEJO) -> bool:
    """¿Un registro que ya se puede borrar? Los rotados (`api.log.1`) siempre; un `.log` suelto que nadie escribe hace más
    de `dias` días, también; los que Qillqa escribe mientras corre, nunca (pura)."""
    if nombre in REGISTROS_VIVOS:
        return False
    if _ROTADO.search(nombre):
        return True
    return nombre.endswith(".log") and ahora - modificado > timedelta(days=dias)


def se_puede_borrar(ruta: Path) -> bool:
    """¿Es un archivo que una limpieza puede BORRAR? Nunca una fuente (pura)."""
    return not ruta.name.lower().endswith(FUENTES)


def dentro_de(ruta: Path, raiz: Path) -> bool:
    try:
        ruta.resolve().relative_to(raiz.resolve())
        return True
    except ValueError:
        return False


def lote_vencido(lote: dict, ahora: datetime) -> bool:
    try:
        return datetime.fromisoformat(str(lote.get("vence"))) <= ahora
    except ValueError:
        return False


def legible(n: int) -> str:
    """«1,2 GB», «340 MB», «12 KB» (pura)."""
    valor = float(n)
    for unidad in ("B", "KB", "MB", "GB", "TB"):
        if valor < 1024 or unidad == "TB":
            return (f"{valor:.0f} {unidad}" if unidad in ("B", "KB") or valor >= 100 else f"{valor:.1f} {unidad}").replace(".", ",")
        valor /= 1024
    return f"{n} B"


# --- dónde está cada cosa --------------------------------------------------------------------------------------------


def _raiz_documentos() -> Path:
    from app.config import raiz_documentos

    return raiz_documentos()


def raiz_papelera() -> Path:
    return _raiz_documentos() / PAPELERA


def raiz_registros() -> Path:
    return Path(__file__).resolve().parents[3] / "logs"


def raiz_fichas() -> Path:
    from app.config import config

    base = Path(config.xdg_cache_home) if config.xdg_cache_home else Path.home() / ".cache"
    return Path(os.environ.get("FICHAS_DIR") or base / "qillqa" / "fichas")


def raiz_cache_qillqa() -> Path:
    from app.config import config

    return (Path(config.xdg_cache_home) if config.xdg_cache_home else Path.home() / ".cache") / "qillqa"


def raiz_respaldos() -> Path | None:
    base = os.environ.get("RESPALDOS_DIR") or ""
    ruta = Path(base) / "cliente" / "qillqa" if base else None
    return ruta if ruta is not None and ruta.is_dir() else None


def _peso(ruta: Path | None, excluir: tuple[str, ...] = ()) -> tuple[int, int]:
    """(bytes, archivos) bajo `ruta`, sin seguir enlaces ni entrar en `excluir` (nombres de carpeta)."""
    if ruta is None or not ruta.exists():
        return 0, 0
    if ruta.is_file():
        return ruta.stat().st_size, 1
    total = n = 0
    for actual, dirs, archivos in os.walk(ruta):
        dirs[:] = [d for d in dirs if d not in excluir]
        for nombre in archivos:
            p = os.path.join(actual, nombre)
            try:
                if not os.path.islink(p):
                    total += os.path.getsize(p)
                    n += 1
            except OSError:
                continue
    return total, n


def _lugares() -> list[dict]:
    """Lo que se mide: {clave, nombre, grupo, ruta, excluir}."""
    from app.config import raiz_cache_imagenes, raiz_fototeca

    docs = _raiz_documentos()
    lugares = []
    if docs.is_dir():
        for sub in sorted(p for p in docs.iterdir() if p.is_dir() and not p.name.startswith(".")):
            nombre = {"chat": "Archivos del chat", "recibidos": "Recibidos (Mesa de Partes)", "oficios": "Oficios",
                      "isr": "Informes de la Semana"}.get(sub.name, sub.name.replace("-", " ").capitalize())
            lugares.append({"clave": f"documentos/{sub.name}", "nombre": nombre, "grupo": "Archivo documental", "ruta": sub,
                            "categoria": sub.name if sub.name in ("chat", "recibidos") else "documentos"})
    lugares += [
        {"clave": "mediateca", "nombre": "Mediateca (fotos y videos)", "grupo": "Archivos", "ruta": raiz_fototeca(),
         "excluir": ("cache",), "categoria": "mediateca"},
        {"clave": "cache_mediateca", "nombre": "Miniaturas y vistas de la Mediateca", "grupo": "Cachés y temporales",
         "ruta": raiz_fototeca() / "cache", "excluir": ("prensa",), "categoria": "caches"},
        # La de los editores de Prensa (Ruray): se mide, no se limpia aquí (tiene datos y originales; la limpia Ruray).
        {"clave": "cache_prensa", "nombre": "Trabajo de los editores de Prensa", "grupo": "Cachés y temporales",
         "ruta": raiz_fototeca() / "cache" / "prensa", "categoria": "caches"},
        {"clave": "cache_imagenes", "nombre": "Caché de páginas en imagen", "grupo": "Cachés y temporales", "ruta": raiz_cache_imagenes(),
         "categoria": "caches"},
        {"clave": "cache_fichas", "nombre": "Fichas en imagen de la Agenda", "grupo": "Cachés y temporales", "ruta": raiz_fichas(),
         "categoria": "caches"},
        {"clave": "cache_otros", "nombre": "Otros cachés de Qillqa", "grupo": "Cachés y temporales", "ruta": raiz_cache_qillqa(),
         "excluir": ("imagenes", "fichas"), "categoria": "caches"},
        {"clave": "registros", "nombre": "Registros (logs)", "grupo": "Cachés y temporales", "ruta": raiz_registros(), "categoria": "registros"},
        {"clave": "papelera", "nombre": "Papelera de esta sección", "grupo": "Cachés y temporales", "ruta": raiz_papelera(), "categoria": "papelera"},
        {"clave": "respaldos", "nombre": "Respaldos (SSD externo)", "grupo": "Respaldos", "ruta": raiz_respaldos(), "categoria": "respaldos"},
    ]
    return lugares


async def _bases(sesion) -> dict:
    bases = [{"nombre": r[0], "bytes": int(r[1] or 0)} for r in (await sesion.execute(text(
        "SELECT datname, pg_database_size(datname) FROM pg_database WHERE NOT datistemplate ORDER BY 2 DESC"))).all()]
    tablas = [{"nombre": r[0], "bytes": int(r[1] or 0)} for r in (await sesion.execute(text(
        "SELECT c.relname, pg_total_relation_size(c.oid) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace "
        "WHERE c.relkind = 'r' AND n.nspname = 'public' ORDER BY 2 DESC LIMIT 12"))).all()]
    return {"bases": bases, "tablas": tablas}


async def medir(sesion) -> dict:
    """Cuánto ocupa cada cosa. Solo lee; recorrer la Mediateca puede tardar unos segundos (en un hilo)."""
    import asyncio

    def archivos() -> list[dict]:
        salida = []
        for lugar in _lugares():
            peso, n = _peso(lugar["ruta"], tuple(lugar.get("excluir") or ()) + ((PAPELERA,) if lugar["clave"].startswith("documentos/") else ()))
            salida.append({"clave": lugar["clave"], "nombre": lugar["nombre"], "grupo": lugar["grupo"], "bytes": peso, "archivos": n,
                           "categoria": lugar.get("categoria", ""), "existe": bool(lugar["ruta"] and Path(lugar["ruta"]).exists())})
        return salida

    try:
        base = await _bases(sesion)
    except Exception:  # noqa: BLE001 — sin permiso para medir la base, lo demás sale igual
        log.warning("No se pudo medir la base de datos.", exc_info=True)
        base = {"bases": [], "tablas": []}
    return {"base_de_datos": base, "archivos": await asyncio.to_thread(archivos),
            "medido_en": datetime.now(timezone.utc).isoformat()}


# --- las limpiezas ---------------------------------------------------------------------------------------------------

LIMPIEZAS = {
    "chat_huerfanos": {"nombre": "Archivos del chat que nadie nombra", "modo": "papelera",
                       "detalle": "Subidos al chat y sin ningún mensaje que los nombre (ni eliminado). Van a la papelera 30 días."},
    "cache_imagenes": {"nombre": "Caché de páginas en imagen", "modo": "borrar",
                       "detalle": "Las imágenes de cada página de un PDF; se vuelven a hacer al abrirlo."},
    "cache_fichas": {"nombre": "Fichas en imagen de la Agenda", "modo": "borrar",
                     "detalle": "Las tarjetas de cada actividad; la Agenda las rehace cuando hacen falta."},
    "cache_mediateca": {"nombre": "Miniaturas y vistas de la Mediateca", "modo": "borrar",
                        "detalle": "Miniaturas, vistas, pósters y exportes de cada foto y video; la Mediateca los rehace al mostrarlos. Los originales y el trabajo de los editores de Prensa no se tocan."},
    "registros_viejos": {"nombre": "Registros viejos", "modo": "borrar",
                         "detalle": "Los registros ya rotados y los de más de 30 días que nadie escribe. Los vigentes no se tocan."},
    "latex_intermedios": {"nombre": "Restos de compilación LaTeX", "modo": "borrar",
                          "detalle": "Lo que deja compilar un .tex (.aux, .log, .toc…), solo junto a su .tex. El .tex y el PDF quedan."},
    "papelera_vencida": {"nombre": "Papelera vencida", "modo": "borrar",
                         "detalle": "Lo que lleva más de 30 días en la papelera de esta sección: se borra de verdad."},
}


async def _candidatos(clave: str) -> tuple[Path | None, list[tuple[Path, int]]]:
    """(raíz permitida, [(ruta, bytes)]) de una limpieza. Solo lee."""
    import asyncio

    from app.config import raiz_cache_imagenes

    if clave == "chat_huerfanos":
        from tiqsi.modulo import opcional

        chat = opcional("conversaciones.v1")
        if chat is None or not hasattr(chat, "archivos_huerfanos"):
            return None, []
        r = await chat.archivos_huerfanos()
        raiz = Path(r["raiz"])
        return raiz, [(raiz / x["ruta"], int(x["bytes"])) for x in r.get("huerfanos") or []]

    def todo(raiz: Path | None, filtro) -> list[tuple[Path, int]]:
        if raiz is None or not raiz.is_dir():
            return []
        salida = []
        for actual, dirs, archivos in os.walk(raiz):
            if clave != "papelera_vencida":   # la papelera, solo para vaciarla; lo que llega (chat, recibidos), nunca
                dirs[:] = [d for d in dirs if d != PAPELERA and not (clave == "latex_intermedios" and Path(actual) == raiz
                                                                       and d in ("chat", "recibidos"))]
            for nombre in archivos:
                p = Path(actual) / nombre
                try:
                    if p.is_symlink() or not filtro(p, set(archivos)):
                        continue
                    salida.append((p, p.stat().st_size))
                except OSError:
                    continue
        return salida

    ahora = datetime.now(timezone.utc)
    if clave == "cache_imagenes":
        raiz = raiz_cache_imagenes()
        return raiz, await asyncio.to_thread(todo, raiz, lambda p, _h: es_derivada(p, raiz))
    if clave == "cache_fichas":
        raiz = raiz_fichas()
        return raiz, await asyncio.to_thread(todo, raiz, lambda p, _h: es_derivada(p, raiz))
    if clave == "cache_mediateca":
        from app.config import raiz_fototeca

        raiz = raiz_fototeca() / "cache"
        return raiz, await asyncio.to_thread(todo, raiz, lambda p, _h: es_derivada(p, raiz, SUBCARPETAS_CACHE_MEDIATECA))
    if clave == "registros_viejos":
        raiz = raiz_registros()

        def viejo(p: Path, _h) -> bool:
            return p.parent == raiz and es_registro_viejo(p.name, datetime.fromtimestamp(p.stat().st_mtime, timezone.utc), ahora)
        return raiz, await asyncio.to_thread(todo, raiz, viejo)
    if clave == "latex_intermedios":
        raiz = _raiz_documentos()

        def resto(p: Path, hermanos: set[str]) -> bool:
            # Una compilación en curso no se toca: solo lo que no cambió en la última hora.
            reciente = ahora - datetime.fromtimestamp(p.stat().st_mtime, timezone.utc) < timedelta(hours=1)
            return not reciente and es_intermedio_latex(p.name, hermanos)
        return raiz, await asyncio.to_thread(todo, raiz, resto)
    if clave == "papelera_vencida":
        raiz = raiz_papelera()
        vencidos = {x["id"] for x in lotes_papelera() if lote_vencido(x, ahora)}
        return raiz, await asyncio.to_thread(todo, raiz, lambda p, _h: p.parent != raiz and p.name != "manifiesto.json"
                                             and p.relative_to(raiz).parts[0] in vencidos)
    raise KeyError(clave)


async def vista_previa(clave: str) -> dict:
    """Cuánto y qué liberaría una limpieza, sin tocar nada."""
    if clave not in LIMPIEZAS:
        raise KeyError(clave)
    raiz, lista = await _candidatos(clave)
    muestra = [str(p.relative_to(raiz)) if raiz and dentro_de(p, raiz) else p.name for p, _ in lista[:MUESTRA]]
    return {"clave": clave, **LIMPIEZAS[clave], "archivos": len(lista), "bytes": sum(b for _, b in lista), "muestra": muestra}


async def aplicar(clave: str, por: str) -> dict:
    """La limpieza, con los candidatos de AHORA (no los de la vista previa: algo pudo cambiar). Lo que no está bajo su raíz
    o es una fuente que se iba a borrar se salta. → {archivos, bytes, lote?}."""
    if clave not in LIMPIEZAS:
        raise KeyError(clave)
    raiz, lista = await _candidatos(clave)
    lista = [(p, b) for p, b in lista if raiz is not None and dentro_de(p, raiz)]
    if LIMPIEZAS[clave]["modo"] == "papelera":
        hecho = a_la_papelera(clave, raiz, lista, por) if lista else {"archivos": 0, "bytes": 0}
        log.info("Almacenamiento: %s apartó «%s»: %s archivos (%s) a la papelera.", por, clave, hecho["archivos"], legible(hecho["bytes"]))
        return hecho
    borrados = libres = 0
    for p, b in lista:
        # Una fuente no se borra; en la papelera vencida sí: ya pasó 30 días apartada por una persona.
        if clave != "papelera_vencida" and not se_puede_borrar(p):
            continue
        try:
            p.unlink()
            borrados, libres = borrados + 1, libres + b
        except OSError:
            continue
    if clave == "papelera_vencida":
        _quitar_lotes_vacios()
    log.info("Almacenamiento: %s limpió «%s»: %s archivos (%s).", por, clave, borrados, legible(libres))
    return {"archivos": borrados, "bytes": libres}


# --- la papelera -----------------------------------------------------------------------------------------------------


def a_la_papelera(clave: str, raiz: Path, lista: list[tuple[Path, int]], por: str, nombre: str = "",
                  origen: str = "", extra: dict[Path, dict] | None = None) -> dict:
    """Mueve los archivos (todos bajo `raiz`) a un lote nuevo de la papelera, con su manifiesto. `origen` (chat, mediateca,
    recibidos) va delante de su ruta dentro del lote. → {archivos, bytes, lote}."""
    ahora = datetime.now(timezone.utc)
    lote = f"{ahora:%Y%m%d-%H%M%S}-{secrets.token_hex(3)}"
    base = raiz_papelera() / lote
    movidos = []
    for p, b in lista:
        rel = Path(origen) / p.resolve().relative_to(raiz.resolve()) if origen else p.resolve().relative_to(raiz.resolve())
        destino = base / rel
        try:
            destino.parent.mkdir(parents=True, exist_ok=True)
            shutil.move(str(p), str(destino))
            movidos.append({"origen": str(p), "rel": str(rel), "bytes": int(b), "procedencia": origen or clave, **((extra or {}).get(p) or {})})
        except OSError:
            log.warning("No se pudo apartar %s", p, exc_info=True)
    manifiesto = {"id": lote, "clave": clave, "nombre": nombre or LIMPIEZAS.get(clave, {}).get("nombre", clave), "por": por, "en": ahora.isoformat(),
                  "vence": (ahora + timedelta(days=PLAZO_PAPELERA_DIAS)).isoformat(), "archivos": movidos}
    if movidos:
        (base / "manifiesto.json").write_text(json.dumps(manifiesto, ensure_ascii=False, indent=1), encoding="utf-8")
    return {"archivos": len(movidos), "bytes": sum(m["bytes"] for m in movidos), "lote": lote}


def lotes_papelera() -> list[dict]:
    """Los lotes de la papelera, del más nuevo al más viejo: {id, clave, nombre, por, en, vence, archivos, bytes}."""
    raiz = raiz_papelera()
    if not raiz.is_dir():
        return []
    salida = []
    for d in raiz.iterdir():
        m = d / "manifiesto.json"
        if not m.is_file():
            continue
        try:
            datos = json.loads(m.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        salida.append({**{k: datos.get(k) for k in ("id", "clave", "nombre", "por", "en", "vence")},
                       "archivos": len(datos.get("archivos") or []), "bytes": sum(int(a.get("bytes") or 0) for a in datos.get("archivos") or [])})
    return sorted(salida, key=lambda x: str(x.get("en")), reverse=True)


def restaurar(lote: str) -> dict:
    """Devuelve los archivos de un lote a su lugar (lo que ya tiene otro archivo en su lugar se deja). → {archivos}."""
    if not re.fullmatch(r"[0-9]{8}-[0-9]{6}-[0-9a-f]{6}", lote or ""):
        raise LookupError("Ese lote no existe.")
    base = raiz_papelera() / lote
    m = base / "manifiesto.json"
    if not m.is_file():
        raise LookupError("Ese lote no existe o ya se vació.")
    datos = json.loads(m.read_text(encoding="utf-8"))
    vueltos, quedan = 0, []
    for a in datos.get("archivos") or []:
        desde, hasta = base / a["rel"], Path(a["origen"])
        if desde.is_file() and not hasta.exists():
            hasta.parent.mkdir(parents=True, exist_ok=True)
            shutil.move(str(desde), str(hasta))
            vueltos += 1
        elif desde.is_file():
            quedan.append(a)
    if quedan:
        m.write_text(json.dumps({**datos, "archivos": quedan}, ensure_ascii=False, indent=1), encoding="utf-8")
    else:
        shutil.rmtree(base, ignore_errors=True)
    return {"archivos": vueltos, "quedan": len(quedan)}


def _quitar_lotes_vacios() -> None:
    raiz = raiz_papelera()
    ahora = datetime.now(timezone.utc)
    for x in lotes_papelera():
        if lote_vencido(x, ahora):
            base = raiz / str(x["id"])
            if not any(p.is_file() and p.name != "manifiesto.json" for p in base.rglob("*")):
                shutil.rmtree(base, ignore_errors=True)


# --- archivos sin uso (2026-11-23, Edison: «eliminar archivos sin uso, también fotos y videos que nada usa») ----------
# Cada módulo dice qué de lo suyo no usa nada, con su motivo y su certeza (lo que nombra la base es suyo): el chat
# («conversaciones.v1».archivos_huerfanos), la Mediateca («medios.v2».sin_uso: medios sin uso y archivos sin ficha) y la Mesa
# de Partes («recibidos.v1».archivos_sin_ficha). Certeza «alta» entra en «todo»; «revisar» se elige uno por uno.

IMAGENES = (".jpg", ".jpeg", ".png", ".webp", ".gif", ".heic", ".bmp")
ORIGENES = {"chat": "Archivos del chat", "chat_adjunto": "Adjuntos viejos del chat", "mediateca": "Mediateca", "mediateca_archivo": "Mediateca (archivo sin ficha)",
            "recibidos": "Recibidos (sin ficha)"}


def elemento(origen: str, clave: str, nombre: str, bytes_: int, fecha, motivo: str, certeza: str, miniatura: str | None = None) -> dict:
    """Un archivo sin uso como lo muestra la pantalla (pura)."""
    from urllib.parse import quote

    ident = f"{origen}:{clave}"
    if miniatura is None and Path(nombre).suffix.lower() in IMAGENES:
        miniatura = f"/api/admin/almacenamiento/miniatura?id={quote(ident, safe='')}"
    return {"id": ident, "origen": origen, "origen_nombre": ORIGENES.get(origen, origen), "nombre": nombre, "bytes": int(bytes_ or 0),
            "fecha": fecha, "motivo": motivo, "certeza": certeza if certeza in ("alta", "revisar") else "revisar", "miniatura": miniatura}


async def _modulos_sin_uso() -> tuple[list[dict], dict[str, Path]]:
    """(elementos, {origen: raíz de sus archivos}). Un módulo que no está o falla, sin elementos."""
    from tiqsi.modulo import opcional

    elementos: list[dict] = []
    raices: dict[str, Path] = {}
    chat, medios, recibidos = opcional("conversaciones.v1"), opcional("medios.v2"), opcional("recibidos.v1")
    try:
        if chat is not None and hasattr(chat, "archivos_huerfanos"):
            r = await chat.archivos_huerfanos()
            raices["chat"] = Path(r["raiz"])
            elementos += [elemento("chat", x["ruta"], Path(x["ruta"]).name.split("_", 1)[-1], x["bytes"], x.get("fecha"),
                                   x.get("motivo", "Ningún mensaje lo nombra"), x.get("certeza", "alta")) for x in r.get("huerfanos") or []]
    except Exception:  # noqa: BLE001
        log.warning("Sin uso: el chat no respondió.", exc_info=True)
    try:
        if medios is not None and "sin_uso" in dir(medios):
            r = await medios.sin_uso()
            raices["mediateca_archivo"] = Path(r["raiz"])
            elementos += [elemento("mediateca", str(x["id"]), x["nombre"], x["bytes"], x.get("fecha"), x["motivo"], x["certeza"],
                                   x.get("miniatura")) for x in r.get("medios") or []]
            elementos += [elemento("mediateca_archivo", x["ruta"], Path(x["ruta"]).name, x["bytes"], x.get("fecha"), x["motivo"],
                                   x["certeza"]) for x in r.get("archivos") or []]
    except Exception:  # noqa: BLE001
        log.warning("Sin uso: la Mediateca no respondió.", exc_info=True)
    try:
        if recibidos is not None and "archivos_sin_ficha" in dir(recibidos):
            r = await recibidos.archivos_sin_ficha()
            raices["recibidos"] = Path(r["raiz"])
            elementos += [elemento("recibidos", x["ruta"], Path(x["ruta"]).name, x["bytes"], x.get("fecha"), x["motivo"], "revisar")
                          for x in r.get("archivos") or []]
    except Exception:  # noqa: BLE001
        log.warning("Sin uso: la Mesa de Partes no respondió.", exc_info=True)
    return elementos, raices


async def sin_uso() -> dict:
    """{elementos (de mayor a menor), alta: {archivos, bytes}, revisar: {archivos, bytes}}. Solo lee."""
    elementos, _ = await _modulos_sin_uso()
    elementos.sort(key=lambda x: x["bytes"], reverse=True)
    def suma(c: str) -> dict:
        xs = [x for x in elementos if x["certeza"] == c]
        return {"archivos": len(xs), "bytes": sum(x["bytes"] for x in xs)}
    return {"elementos": elementos, "alta": suma("alta"), "revisar": suma("revisar")}


async def adjuntos_del_chat(dias: int = 90, min_bytes: int = 0) -> list[dict]:
    """Los adjuntos de mensajes que SIGUEN, de hace más de `dias` días y de al menos `min_bytes`: al apartarlos el mensaje
    queda con «archivo eliminado» («conversaciones.v1».adjuntos_viejos)."""
    from tiqsi.modulo import opcional

    chat = opcional("conversaciones.v1")
    if chat is None or not hasattr(chat, "adjuntos_viejos"):
        return []
    r = await chat.adjuntos_viejos(dias, min_bytes)
    return [{**elemento("chat_adjunto", str(x["id"]), x["nombre"], x["bytes"], x.get("fecha"), x["motivo"], "alta"),
             "ruta": x["ruta"], "canal": x.get("canal", "")} for x in r.get("adjuntos") or []]


async def apartar_adjuntos(ids: list[str], por: str, dias: int, min_bytes: int) -> dict:
    """Aparta los adjuntos elegidos (solo los que cumplen hoy el filtro) y marca sus mensajes. → {archivos, bytes}."""
    from tiqsi.modulo import opcional

    vigentes = {x["id"]: x for x in await adjuntos_del_chat(dias, min_bytes)}
    pedidos = [vigentes[i] for i in dict.fromkeys(ids) if i in vigentes]
    chat = opcional("conversaciones.v1")
    if not pedidos or chat is None:
        return {"archivos": 0, "bytes": 0}
    raiz = _raiz_documentos()
    lista, extra = [], {}
    for x in pedidos:
        p = raiz / x["ruta"]
        if dentro_de(p, raiz) and p.is_file() and not p.is_symlink():
            lista.append((p, x["bytes"]))
            extra[p] = {"adjunto_id": int(x["id"].split(":", 1)[1])}
    if not lista:
        return {"archivos": 0, "bytes": 0}
    hecho = a_la_papelera("chat_adjunto", raiz, lista, por, nombre="Adjuntos viejos del chat", origen="chat_adjunto", extra=extra)
    await chat.quitar_adjuntos([e["adjunto_id"] for e in extra.values()], hecho["lote"])
    log.info("Almacenamiento: %s apartó %s adjuntos del chat (%s).", por, hecho["archivos"], legible(hecho["bytes"]))
    return {"archivos": hecho["archivos"], "bytes": hecho["bytes"]}


async def apartar(ids: list[str], por: str) -> dict:
    """Lleva a la papelera lo elegido, SOLO si sigue sin uso ahora (se vuelve a preguntar a cada módulo): los archivos, a
    la de aquí (un lote por origen); los medios de la Mediateca, a la suya. → {archivos, bytes, medios}."""
    from tiqsi.modulo import opcional

    elementos, raices = await _modulos_sin_uso()
    vigentes = {x["id"]: x for x in elementos}
    pedidos = [vigentes[i] for i in dict.fromkeys(ids) if i in vigentes]
    hecho = {"archivos": 0, "bytes": 0, "medios": 0}
    medios = [int(x["id"].split(":", 1)[1]) for x in pedidos if x["origen"] == "mediateca"]
    if medios:
        hecho["medios"] = await opcional("medios.v2").papelera_lote(medios)
        hecho["bytes"] += sum(x["bytes"] for x in pedidos if x["origen"] == "mediateca")
    for origen in ("chat", "mediateca_archivo", "recibidos"):
        raiz = raices.get(origen)
        lista = [(raiz / x["id"].split(":", 1)[1], x["bytes"]) for x in pedidos if x["origen"] == origen] if raiz else []
        lista = [(p, b) for p, b in lista if dentro_de(p, raiz) and p.is_file() and not p.is_symlink()]
        if lista:
            r = a_la_papelera("sin_uso", raiz, lista, por, nombre=ORIGENES[origen], origen=origen)
            hecho["archivos"] += r["archivos"]
            hecho["bytes"] += r["bytes"]
    log.info("Almacenamiento: %s apartó %s archivos y %s medios sin uso (%s).", por, hecho["archivos"], hecho["medios"], legible(hecho["bytes"]))
    return hecho


def ruta_de_miniatura(ident: str) -> Path | None:
    """La ruta de la imagen de un elemento sin uso para su miniatura (solo imágenes, solo bajo su raíz); None si no."""
    origen, _, rel = (ident or "").partition(":")
    if origen not in ("chat", "mediateca_archivo", "recibidos") or Path(rel).suffix.lower() not in IMAGENES or ".." in Path(rel).parts:
        return None
    from app.config import raiz_fototeca

    raiz = raiz_fototeca() if origen == "mediateca_archivo" else _raiz_documentos()
    p = raiz / rel
    return p if dentro_de(p, raiz) and p.is_file() else None


# --- la papelera, elemento por elemento -----------------------------------------------------------------------------


def _manifiestos() -> list[tuple[Path, dict]]:
    raiz = raiz_papelera()
    salida = []
    if raiz.is_dir():
        for d in raiz.iterdir():
            m = d / "manifiesto.json"
            try:
                salida.append((m, json.loads(m.read_text(encoding="utf-8"))))
            except (OSError, ValueError):
                continue
    return salida


async def papelera() -> list[dict]:
    """Todo lo que está en una papelera: lo de aquí (archivo por archivo) y lo de la Mediateca. Sin orden (lo ordena la
    pantalla): {id, origen, nombre, bytes, apartado_en, vence, miniatura}."""
    from datetime import timedelta

    from tiqsi.modulo import opcional

    items = []
    for _m, datos in _manifiestos():
        for i, a in enumerate(datos.get("archivos") or []):
            items.append({"id": f"archivo:{datos['id']}:{i}", "origen": a.get("procedencia") or datos.get("clave", ""),
                          "origen_nombre": datos.get("nombre", ""), "nombre": Path(a["rel"]).name, "bytes": int(a.get("bytes") or 0),
                          "apartado_en": datos.get("en"), "vence": datos.get("vence"), "miniatura": None})
    medios = opcional("medios.v2")
    if medios is not None and "en_papelera" in dir(medios):
        try:
            for f in await medios.en_papelera():
                vence = (datetime.fromisoformat(f["eliminada_en"]) + timedelta(days=PLAZO_PAPELERA_DIAS)).isoformat() if f.get("eliminada_en") else None
                items.append({"id": f"mediateca:{f['id']}", "origen": "mediateca", "origen_nombre": "Mediateca", "nombre": f["nombre"],
                              "bytes": f["bytes"], "apartado_en": f.get("eliminada_en"), "vence": vence, "miniatura": f.get("miniatura")})
        except Exception:  # noqa: BLE001
            log.warning("Papelera: la Mediateca no respondió.", exc_info=True)
    return items


def _por_lote(ids: list[str]) -> dict[str, set[int]]:
    salida: dict[str, set[int]] = {}
    for i in ids:
        partes = i.split(":")
        if len(partes) == 3 and partes[0] == "archivo" and partes[2].isdigit():
            salida.setdefault(partes[1], set()).add(int(partes[2]))
    return salida


def _tocar_lote(lote: str, indices: set[int], restaurar_: bool, vueltos: list | None = None) -> tuple[int, int]:
    """Restaura o borra para siempre los archivos `indices` de un lote; deja en el manifiesto los demás. → (cuántos, bytes)."""
    import re as _re

    if not _re.fullmatch(r"[0-9]{8}-[0-9]{6}-[0-9a-f]{6}", lote):
        return 0, 0
    base = raiz_papelera() / lote
    m = base / "manifiesto.json"
    if not m.is_file():
        return 0, 0
    datos = json.loads(m.read_text(encoding="utf-8"))
    quedan, hechos, libres = [], 0, 0
    for i, a in enumerate(datos.get("archivos") or []):
        desde = base / a["rel"]
        if i not in indices or not desde.is_file() or not dentro_de(desde, base):
            quedan.append(a)
            continue
        if restaurar_:
            hasta = Path(a["origen"])
            if hasta.exists():
                quedan.append(a)
                continue
            hasta.parent.mkdir(parents=True, exist_ok=True)
            shutil.move(str(desde), str(hasta))
            if vueltos is not None:
                vueltos.append(a)
        else:
            desde.unlink()
            libres += int(a.get("bytes") or 0)
        hechos += 1
    if quedan:
        m.write_text(json.dumps({**datos, "archivos": quedan}, ensure_ascii=False, indent=1), encoding="utf-8")
    else:
        shutil.rmtree(base, ignore_errors=True)
    return hechos, libres


async def restaurar_elementos(ids: list[str]) -> dict:
    from tiqsi.modulo import opcional

    vueltos: list[dict] = []
    n = sum(_tocar_lote(lote, ix, True, vueltos)[0] for lote, ix in _por_lote(ids).items())
    adjuntos = [int(a["adjunto_id"]) for a in vueltos if a.get("adjunto_id")]
    chat = opcional("conversaciones.v1")
    if adjuntos and chat is not None and hasattr(chat, "devolver_adjuntos"):
        await chat.devolver_adjuntos(adjuntos)   # el mensaje vuelve a mostrar su archivo
    medios = [int(i.split(":", 1)[1]) for i in ids if i.startswith("mediateca:") and i.split(":", 1)[1].isdigit()]
    if medios and opcional("medios.v2") is not None:
        n += await opcional("medios.v2").restaurar_lote(medios)
    return {"restaurados": n}


async def eliminar_elementos(ids: list[str], por: str) -> dict:
    """Borra PARA SIEMPRE lo elegido de la papelera (los archivos de aquí y los medios de la Mediateca). → {eliminados, bytes}."""
    from tiqsi.modulo import opcional

    n = libres = 0
    for lote, ix in _por_lote(ids).items():
        a, b = _tocar_lote(lote, ix, False)
        n, libres = n + a, libres + b
    medios = [int(i.split(":", 1)[1]) for i in ids if i.startswith("mediateca:") and i.split(":", 1)[1].isdigit()]
    if medios and opcional("medios.v2") is not None:
        r = await opcional("medios.v2").purgar(medios)
        n, libres = n + r["medios"], libres + r["bytes"]
    log.info("Papelera: %s eliminó para siempre %s elementos (%s).", por, n, legible(libres))
    return {"eliminados": n, "bytes": libres}


# --- «optimizar todo lo seguro» y el resumen -----------------------------------------------------------------------

SEGURAS = ("cache_imagenes", "cache_fichas", "cache_mediateca", "registros_viejos", "latex_intermedios")


async def vista_segura() -> dict:
    """La vista previa combinada de las limpiezas seguras (cachés, registros, LaTeX): cada una y el total."""
    partes = [await vista_previa(c) for c in SEGURAS]
    return {"partes": partes, "archivos": sum(p["archivos"] for p in partes), "bytes": sum(p["bytes"] for p in partes)}


async def optimizar_seguro(por: str) -> dict:
    hechos = {c: await aplicar(c, por) for c in SEGURAS}
    return {"partes": hechos, "archivos": sum(h["archivos"] for h in hechos.values()), "bytes": sum(h["bytes"] for h in hechos.values())}


CATEGORIAS = (("documentos", "Documentos"), ("recibidos", "Recibidos"), ("chat", "Chat"), ("mediateca", "Mediateca"),
              ("caches", "Cachés"), ("registros", "Registros"), ("papelera", "Papelera"), ("respaldos", "Respaldos"),
              ("base_de_datos", "Base de datos"))


def por_categoria(archivos: list[dict], bases: list[dict]) -> list[dict]:
    """[{clave, nombre, bytes}] para la barra de uso, en su orden (pura)."""
    suma = {c: 0 for c, _ in CATEGORIAS}
    for a in archivos:
        if a.get("categoria") in suma:
            suma[a["categoria"]] += int(a.get("bytes") or 0)
    suma["base_de_datos"] = sum(int(b.get("bytes") or 0) for b in bases)
    return [{"clave": c, "nombre": n, "bytes": suma[c]} for c, n in CATEGORIAS]


# --- varias limpiezas a la vez (2026-11-23, Edison: «marcar varias tarjetas y limpiar juntas») ------------------------
# Cada parte es una de las tarjetas: las que borran lo regenerable o sobrante y las de archivos sin uso de certeza alta
# (que van a la papelera). La papelera vencida también. Los adjuntos viejos del chat no: piden elegir cuántos días.

PARTES = {
    "cache": {"nombre": "Limpiar caché", "limpiezas": ("cache_imagenes", "cache_fichas", "cache_mediateca")},
    "registros": {"nombre": "Registros viejos", "limpiezas": ("registros_viejos",)},
    "latex": {"nombre": "Restos de LaTeX", "limpiezas": ("latex_intermedios",)},
    "chat_sin_uso": {"nombre": "Archivos del chat sin mensaje", "origenes": ("chat",)},
    "mediateca_sin_uso": {"nombre": "Mediateca sin uso (lo seguro)", "origenes": ("mediateca", "mediateca_archivo")},
    "papelera_vencida": {"nombre": "Papelera vencida", "limpiezas": ("papelera_vencida",)},
}


async def vista_combinada(claves: list[str]) -> dict:
    """La vista previa de varias partes juntas: {partes: [{clave, nombre, archivos, bytes, modo, muestra}], archivos, bytes}."""
    partes = []
    sin = None
    for c in [c for c in PARTES if c in set(claves)]:
        p = PARTES[c]
        if "limpiezas" in p:
            vs = [await vista_previa(x) for x in p["limpiezas"]]
            partes.append({"clave": c, "nombre": p["nombre"], "archivos": sum(v["archivos"] for v in vs), "bytes": sum(v["bytes"] for v in vs),
                           "modo": "borrar", "muestra": [m for v in vs for m in v["muestra"]][:5]})
        else:
            sin = sin or await sin_uso()
            xs = [x for x in sin["elementos"] if x["certeza"] == "alta" and x["origen"] in p["origenes"]]
            partes.append({"clave": c, "nombre": p["nombre"], "archivos": len(xs), "bytes": sum(x["bytes"] for x in xs), "modo": "papelera",
                           "muestra": [x["nombre"] for x in xs[:5]]})
    return {"partes": partes, "archivos": sum(p["archivos"] for p in partes), "bytes": sum(p["bytes"] for p in partes)}


async def aplicar_combinado(claves: list[str], por: str) -> dict:
    hecho = {"archivos": 0, "bytes": 0, "a_la_papelera": 0}
    sin = None
    for c in [c for c in PARTES if c in set(claves)]:
        p = PARTES[c]
        if "limpiezas" in p:
            for x in p["limpiezas"]:
                h = await aplicar(x, por)
                hecho["archivos"] += h["archivos"]
                hecho["bytes"] += h["bytes"]
        else:
            sin = sin or await sin_uso()
            ids = [x["id"] for x in sin["elementos"] if x["certeza"] == "alta" and x["origen"] in p["origenes"]]
            if ids:
                h = await apartar(ids, por)
                hecho["a_la_papelera"] += h["archivos"] + h["medios"]
                hecho["bytes"] += h["bytes"]
    return hecho
