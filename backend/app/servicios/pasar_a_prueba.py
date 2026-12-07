"""Copiar un documento de producción al entorno de prueba (2026-11-28, Edison: «que cualquier documento de Qillqa pueda
pasar a entorno de prueba; esa opción debe ser solo para mí, ya que voy a hacer pruebas con datos reales y mejorar
funcionalidades»).

COPIA, nunca mueve: de producción solo se LEE (transacción de solo lectura en su base; su carpeta, con `copytree`). Lo
copiado va a la instancia de `scripts/instancia_prueba.sh`: la base documental de prueba (`qillqa_prueba_qillqasqa`, o
`qillqa_prueba` si producción no separó la de Qillqasqa) y su archivo (`$ESTADO/docs`, `$ESTADO/personal`). Se lleva el
documento con su número, su contenido, sus versiones, sus adjuntos (la carpeta entera) y sus observaciones.

Lo que no viaja, y por qué:
  - las cuentas: la prueba tiene las suyas. Quien creó, subió u observó pasa a la cuenta de prueba con su mismo usuario
    si existe; si no, a «prueba». Un responsable sin cuenta en la prueba queda sin responsable.
  - el borrador vivo y el estado de edición simultánea: la copia nace con una generación nueva (como `reiniciar` de
    servicios/colab.py), o un estado Yjs viejo se uniría al texto copiado y lo DUPLICARÍA.
  - los vínculos con otros documentos y las respuestas externas (`relacion_id`): apuntarían a filas de producción.
  - etiquetas y emisor: se buscan en la prueba por su nombre o su código; si faltan, se crean allí.

Copiar otra vez el mismo documento REEMPLAZA su copia anterior (la reconoce por el evento `copia_de_produccion`): es la
forma de traer lo último de producción. Lo que se hizo sobre ella en la prueba se pierde, y la web lo advierte antes.
Un número que en la prueba ya usa OTRO documento (nacido allí) no se pisa: 409 con el motivo.

El contador de la serie en la prueba sube hasta el número copiado (nunca baja): sin eso, numerar en la prueba daría el
mismo número y chocaría con la copia. Es la base de prueba; la de producción no se toca (CLAUDE.md, «numerar nunca a mano»).
"""
from __future__ import annotations

import asyncio
import os
import shutil
from pathlib import Path

from sqlalchemy import MetaData, Table, and_, delete, func, insert, inspect, null, select, text, update
from sqlalchemy.exc import DBAPIError, IntegrityError
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

from app.config import config, raiz_documentos

ACCION = "copia_de_produccion"
BASE_PRUEBA = "qillqa_prueba"
CUENTA_PRUEBA = "prueba"   # ADMIN_USUARIO de scripts/instancia_prueba.sh
WEB_PRUEBA = "http://localhost:5198"
TABLAS = ("documentos", "versiones_documento", "adjuntos", "comentarios", "eventos", "contadores",
          "qillqasqa_emisores", "qillqasqa_etiquetas", "colab_estado")


class ErrorCopia(Exception):
    def __init__(self, estado: int, mensaje: str):
        super().__init__(mensaje)
        self.estado = estado
        self.mensaje = mensaje


# ----------------------------------------------------------------- dónde está cada cosa (puras)

def _nombre_base(url: str) -> str:
    return url.rpartition("/")[2].split("?")[0]


def _con_base(url: str, nombre: str) -> str:
    cabeza, _, cola = url.rpartition("/")
    consulta = cola.partition("?")[2]
    return f"{cabeza}/{nombre}" + (f"?{consulta}" if consulta else "")


def urls(entorno: dict | None = None, plataforma: str | None = None) -> dict[str, str]:
    """Las cuatro bases: la documental y la de cuentas, de producción (origen) y de prueba (destino). El destino sigue
    la regla de instancia_prueba.sh: DATABASE_URL → qillqa_prueba; <MÓDULO>_DATABASE_URL → qillqa_prueba_<módulo>."""
    entorno = os.environ if entorno is None else entorno
    plataforma = plataforma or config.database_url
    propia = (entorno.get("QILLQASQA_DATABASE_URL") or "").strip()
    documental = propia or plataforma
    return {
        "origen": documental,
        "destino": _con_base(documental, f"{BASE_PRUEBA}_qillqasqa" if propia else BASE_PRUEBA),
        "cuentas_origen": plataforma,
        "cuentas_destino": _con_base(plataforma, BASE_PRUEBA),
    }


def comprobar_urls(u: dict[str, str]) -> None:
    """Alto si el origen ya es la prueba (esto corre en la instancia de prueba) o si el destino no lo es."""
    if _nombre_base(u["origen"]).startswith(BASE_PRUEBA) or _nombre_base(u["cuentas_origen"]).startswith(BASE_PRUEBA):
        raise ErrorCopia(409, "Esto ya es Qillqa de prueba: los documentos se copian desde producción.")
    for clave in ("destino", "cuentas_destino"):
        if not _nombre_base(u[clave]).startswith(BASE_PRUEBA) or u[clave] == u[clave.replace("destino", "origen")]:
            raise ErrorCopia(500, "La base de destino no es la de prueba; no se copia nada.")


def estado_prueba(entorno: dict | None = None) -> Path:
    """$ESTADO de instancia_prueba.sh: ${XDG_STATE_HOME:-~/.local/state}/qillqa-prueba."""
    entorno = os.environ if entorno is None else entorno
    base = (entorno.get("XDG_STATE_HOME") or "").strip()
    return (Path(base) if base else Path.home() / ".local" / "state") / "qillqa-prueba"


def raiz_personal_produccion(entorno: dict | None = None) -> Path | None:
    entorno = os.environ if entorno is None else entorno
    ruta = (entorno.get("QILLQA_PERSONAL_DIR") or entorno.get("PERSONAL_DIR") or "").strip()
    return Path(ruta).expanduser() if ruta else None


def _relativa(ruta: Path, raiz: Path | None) -> Path | None:
    if raiz is None:
        return None
    try:
        return ruta.relative_to(raiz)
    except ValueError:
        return None


def carpeta_origen(ruta_original: str | None, raiz: Path) -> Path | None:
    """La carpeta del documento en producción; si la guardada ya no existe, re-anclada sobre su raíz desde el último
    segmento «documentos» (como `reanclar` de qillqasqa/servicios/carpetas.py). None si no tiene o no está."""
    if not ruta_original:
        return None
    ruta = Path(ruta_original)
    if ruta.is_dir():
        return ruta
    if "documentos" in ruta.parts:
        i = len(ruta.parts) - 1 - ruta.parts[::-1].index("documentos")
        candidata = raiz.joinpath(*ruta.parts[i + 1:])
        if candidata.is_dir():
            return candidata
    return None


def carpeta_destino(origen: Path, personal: bool, raiz_prod: Path, raiz_personal: Path | None, estado: Path) -> Path:
    """Dónde queda la copia: el mismo camino relativo, bajo $ESTADO/docs (o $ESTADO/personal si es personal)."""
    destino = estado / ("personal" if personal else "docs")
    rel = _relativa(origen, raiz_personal if personal else raiz_prod)
    if rel is None and "documentos" in origen.parts:
        i = len(origen.parts) - 1 - origen.parts[::-1].index("documentos")
        rel = Path(*origen.parts[i + 1:]) if i + 1 < len(origen.parts) else None
    final = destino / (rel if rel and rel.parts else Path("otros") / origen.name)
    # Nunca fuera de la carpeta de prueba (un «..» en una ruta guardada no la saca de ahí).
    if not final.resolve().is_relative_to(destino.resolve()):
        raise ErrorCopia(500, "La carpeta de destino quedaba fuera del entorno de prueba; no se copia nada.")
    return final


# Las columnas que guardan una cuenta, por tabla: (obligatorias → «prueba» si no hay par; opcionales → NULL).
CUENTAS = {
    "documentos": (("creado_por",), ("responsable_id", "std_registrado_por", "borrador_por")),
    "versiones_documento": (("creado_por",), ()),
    "adjuntos": (("subido_por",), ()),
    "comentarios": (("usuario_id",), ("dirigido_a", "resuelto_por")),
}


def adaptar(tabla: str, fila: dict, columnas: set[str], cuentas: dict[int, int], respaldo: int, **fijas) -> dict:
    """Una fila de producción lista para la tabla de prueba: sin su id, solo las columnas que la prueba tiene, con las
    cuentas traducidas y lo de `fijas` encima. Pura."""
    salida = {k: v for k, v in fila.items() if k in columnas and k != "id"}
    obligatorias, opcionales = CUENTAS.get(tabla, ((), ()))
    for col in obligatorias:
        if col in salida:
            salida[col] = cuentas.get(salida[col], respaldo)
    for col in opcionales:
        if col in salida and salida[col] is not None:
            salida[col] = cuentas.get(salida[col])
    salida.update({k: v for k, v in fijas.items() if k in columnas})
    return salida


def detalle_evento(doc_id: int) -> str:
    return f"produccion:{doc_id}"


def nace_en_la_prueba(previa: int | None, gen_previa: int, ahora) -> dict:
    """Lo que la copia no trae de producción. Su «fecha de cambio» es la de la copia (2026-11-28: Edison no la halló en la
    bandeja; por número quedaba tras los borradores de la prueba, en la página 2, y por fecha de cambio, con la de
    producción): así «Fecha de cambio» la pone arriba. El borrador vivo, NULL de SQL (no el `null` de JSON); la edición
    simultánea, con una generación nueva si ya había copia."""
    return {"actualizado_en": ahora, "colab_gen": gen_previa + 1 if previa is not None else 0,
            "borrador": null(), "borrador_en": None, "borrador_por": None}


def enlace(doc_id: int, personal: bool) -> str:
    return f"{WEB_PRUEBA}{'/personal' if personal else ''}/documentos/{doc_id}"


# ----------------------------------------------------------------- bases

def _motor(url: str) -> AsyncEngine:
    return create_async_engine(url, pool_size=1, max_overflow=0)


async def _tablas(conn, nombres) -> dict[str, Table]:
    def reflejar(c):
        insp, md = inspect(c), MetaData()
        return {n: Table(n, md, autoload_with=c) for n in nombres if insp.has_table(n)}
    return await conn.run_sync(reflejar)


async def _base_lista(motor: AsyncEngine):
    try:
        conn = await motor.connect()
    except (OSError, DBAPIError) as exc:
        raise ErrorCopia(409, "La base de prueba no existe todavía: inicia una vez Qillqa de prueba y vuelve a copiar.") from exc
    return conn


async def _cuentas(ids: set[int], u: dict[str, str]) -> tuple[dict[int, int], int]:
    """{id en producción: id en prueba} por nombre de usuario, y la cuenta «prueba» (o el primer administrador)."""
    o, d = _motor(u["cuentas_origen"]), _motor(u["cuentas_destino"])
    try:
        async with o.connect() as c:
            await c.execute(text("SET TRANSACTION READ ONLY"))
            nombres = {r.id: (r.nombre_usuario or "").strip().lower() for r in (await c.execute(
                text("SELECT id, nombre_usuario FROM usuarios WHERE id = ANY(:ids)"), {"ids": sorted(ids)})).all()}
        conn = await _base_lista(d)
        try:
            filas = (await conn.execute(text(
                "SELECT id, lower(trim(nombre_usuario)) AS n, rol FROM usuarios WHERE activo ORDER BY id"))).all()
        finally:
            await conn.close()
    finally:
        await o.dispose()
        await d.dispose()
    en_prueba = {r.n: r.id for r in filas}
    respaldo = en_prueba.get(CUENTA_PRUEBA) or next((r.id for r in filas if r.rol == "administrador"), None)
    if respaldo is None:
        raise ErrorCopia(409, "Qillqa de prueba no tiene la cuenta «prueba»: inícialo una vez y vuelve a copiar.")
    return {i: en_prueba[n] for i, n in nombres.items() if n in en_prueba}, respaldo


# ----------------------------------------------------------------- lo que ve la web

async def buscar(q: str = "", limite: int = 25) -> list[dict]:
    """Los documentos de producción (también los personales y los ocultos: solo lo usa su dueño), lo más reciente
    primero; `copia` es el id de su copia en la prueba, si la hay."""
    u = urls()
    comprobar_urls(u)
    q = (q or "").strip()
    filtro, params = "", {"limite": max(1, min(limite, 100))}
    if q:
        filtro = ("WHERE (campos->>'asunto') ILIKE :patron OR coalesce(numero_impreso, '') ILIKE :patron "
                  "OR serie ILIKE :patron")
        params["patron"] = f"%{q}%"
        if q.isdigit():
            filtro += " OR id = :n OR numero = :n"
            params["n"] = int(q)
    o = _motor(u["origen"])
    try:
        async with o.connect() as c:
            await c.execute(text("SET TRANSACTION READ ONLY"))
            filas = (await c.execute(text(
                "SELECT id, tipo, serie, numero, periodo, estado, numero_impreso, personal, actualizado_en, "
                f"coalesce(campos->>'asunto', '') AS asunto FROM documentos {filtro} "
                "ORDER BY actualizado_en DESC NULLS LAST, id DESC LIMIT :limite"), params)).mappings().all()
    finally:
        await o.dispose()
    copias = await _copias([f["id"] for f in filas], u)
    return [{**dict(f), "actualizado_en": f["actualizado_en"].isoformat() if f["actualizado_en"] else None,
             "copia": copias.get(f["id"])} for f in filas]


async def _copias(ids: list[int], u: dict[str, str]) -> dict[int, int]:
    if not ids:
        return {}
    d = _motor(u["destino"])
    try:
        async with d.connect() as c:
            filas = (await c.execute(text(
                "SELECT DISTINCT ON (e.detalle) e.detalle, e.documento_id FROM eventos e "
                "JOIN documentos d ON d.id = e.documento_id WHERE e.accion = :a AND e.detalle = ANY(:det) "
                "ORDER BY e.detalle, e.id DESC"), {"a": ACCION, "det": [detalle_evento(i) for i in ids]})).all()
    except (OSError, DBAPIError):
        return {}   # sin base de prueba todavía: nada copiado
    finally:
        await d.dispose()
    return {int(r.detalle.split(":")[1]): r.documento_id for r in filas}


# ----------------------------------------------------------------- copiar

async def copiar(doc_id: int) -> dict:
    u = urls()
    comprobar_urls(u)
    estado = estado_prueba()
    raiz_prod, raiz_pers = raiz_documentos(), raiz_personal_produccion()

    # 1) Leer de producción, en una transacción de solo lectura.
    o = _motor(u["origen"])
    try:
        async with o.connect() as c:
            await c.execute(text("SET TRANSACTION READ ONLY"))
            t = await _tablas(c, TABLAS)
            doc = (await c.execute(select(t["documentos"]).where(t["documentos"].c.id == doc_id))).mappings().first()
            if doc is None:
                raise ErrorCopia(404, "Ese documento no existe en producción.")
            doc = dict(doc)

            async def hijas(nombre: str) -> list[dict]:
                if nombre not in t:
                    return []
                tb = t[nombre]
                return [dict(f) for f in (await c.execute(
                    select(tb).where(tb.c.documento_id == doc_id).order_by(tb.c.id))).mappings().all()]

            versiones, adjuntos, comentarios = await hijas("versiones_documento"), await hijas("adjuntos"), await hijas("comentarios")
            emisor = None
            if doc.get("emisor_id") and "qillqasqa_emisores" in t:
                tb = t["qillqasqa_emisores"]
                emisor = (await c.execute(select(tb).where(tb.c.id == doc["emisor_id"]))).mappings().first()
            etiquetas = []
            if doc.get("etiquetas") and "qillqasqa_etiquetas" in t:
                tb = t["qillqasqa_etiquetas"]
                ids = [i for i in doc["etiquetas"] if isinstance(i, int)]
                por_id = {f["id"]: dict(f) for f in (await c.execute(select(tb).where(tb.c.id.in_(ids)))).mappings().all()}
                etiquetas = [por_id[i] for i in ids if i in por_id]
    finally:
        await o.dispose()

    personal = bool(doc.get("personal"))
    origen_dir = carpeta_origen(doc.get("ruta_original"), raiz_pers if personal and raiz_pers else raiz_prod)
    destino_dir = (carpeta_destino(origen_dir, personal, raiz_prod, raiz_pers, estado) if origen_dir else None)

    ids_cuenta = {v for fila in [doc, *versiones, *adjuntos, *comentarios] for col in
                  ("creado_por", "responsable_id", "std_registrado_por", "borrador_por", "subido_por", "usuario_id",
                   "dirigido_a", "resuelto_por") if isinstance(v := fila.get(col), int)}
    cuentas, respaldo = await _cuentas(ids_cuenta, u)

    # 2) Escribir en la prueba, todo en una transacción; la carpeta se copia dentro de ella (si falla, nada queda).
    d = _motor(u["destino"])
    copiados = 0
    try:
        conn = await _base_lista(d)
        try:
            async with conn.begin():
                t = await _tablas(conn, TABLAS)
                if "documentos" not in t or "eventos" not in t:
                    raise ErrorCopia(409, "La base de prueba está vacía: inicia una vez Qillqa de prueba y vuelve a copiar.")
                td, te = t["documentos"], t["eventos"]
                cols = {nombre: {c.name for c in tb.c} for nombre, tb in t.items()}

                previa = (await conn.execute(
                    select(te.c.documento_id).join(td, td.c.id == te.c.documento_id)
                    .where(te.c.accion == ACCION, te.c.detalle == detalle_evento(doc_id))
                    .order_by(te.c.id.desc()).limit(1))).scalar()
                gen_previa = 0
                if previa is not None:
                    gen_previa = (await conn.execute(select(td.c.colab_gen).where(td.c.id == previa))).scalar() or 0

                emisor_id = await _emisor(conn, t, emisor) if emisor else None
                etiqueta_ids = [await _etiqueta(conn, t["qillqasqa_etiquetas"], e) for e in etiquetas]

                fila = adaptar("documentos", doc, cols["documentos"], cuentas, respaldo,
                               ruta_original=str(destino_dir) if destino_dir else None,
                               emisor_id=emisor_id, etiquetas=etiqueta_ids,
                               **nace_en_la_prueba(previa, gen_previa, func.now()))
                try:
                    async with conn.begin_nested():
                        if previa is None:
                            nuevo = (await conn.execute(insert(td).values(**fila).returning(td.c.id))).scalar_one()
                        else:
                            nuevo = previa
                            await conn.execute(update(td).where(td.c.id == nuevo).values(**fila))
                except IntegrityError as exc:
                    numero = doc.get("numero_impreso") or f"{doc.get('serie')} {doc.get('numero')}-{doc.get('periodo')}"
                    raise ErrorCopia(409, f"En la prueba ya hay otro documento con el número {numero} (nacido allí). "
                                          "Elimínalo en la prueba y vuelve a copiar.") from exc

                if previa is not None:
                    for nombre in ("versiones_documento", "adjuntos", "comentarios"):
                        if nombre in t:
                            await conn.execute(delete(t[nombre]).where(t[nombre].c.documento_id == nuevo))
                if "colab_estado" in t:
                    await conn.execute(delete(t["colab_estado"]).where(t["colab_estado"].c.documento.like(f"doc:{nuevo}:%")))

                for nombre, filas, extra in (("versiones_documento", versiones, {}),
                                             ("adjuntos", adjuntos, {"relacion_id": None}),
                                             ("comentarios", comentarios, {})):
                    if nombre in t and filas:
                        await conn.execute(insert(t[nombre]), [
                            adaptar(nombre, f, cols[nombre], cuentas, respaldo, documento_id=nuevo, **extra) for f in filas])

                if doc.get("numero") is not None and "contadores" in t:
                    await _subir_contador(conn, t["contadores"], doc)

                await conn.execute(insert(te).values(**{k: v for k, v in {
                    "documento_id": nuevo, "usuario_id": respaldo, "accion": ACCION, "detalle": detalle_evento(doc_id),
                    "personal": personal}.items() if k in cols["eventos"]}))

                if destino_dir is not None:
                    copiados = await asyncio.to_thread(_copiar_carpeta, origen_dir, destino_dir, estado)
        finally:
            await conn.close()
    finally:
        await d.dispose()

    return {"id": nuevo, "reemplazada": previa is not None, "archivos": copiados,
            "sin_carpeta": bool(doc.get("ruta_original")) and origen_dir is None,
            "personal": personal, "url": enlace(nuevo, personal)}


async def _emisor(conn, t: dict[str, Table], emisor) -> int | None:
    tb = t.get("qillqasqa_emisores")
    if tb is None:
        return None
    condicion = tb.c.principal.is_(True) if emisor.get("principal") else tb.c.codigo == emisor.get("codigo", "")
    existente = (await conn.execute(select(tb.c.id).where(condicion).limit(1))).scalar()
    if existente is not None:
        return existente
    cols = {c.name for c in tb.c}
    return (await conn.execute(insert(tb).values(**{k: v for k, v in dict(emisor).items() if k in cols and k != "id"})
                               .returning(tb.c.id))).scalar_one()


async def _etiqueta(conn, tb: Table, etiqueta: dict) -> int:
    existente = (await conn.execute(select(tb.c.id).where(tb.c.nombre == etiqueta["nombre"]))).scalar()
    if existente is not None:
        return existente
    cols = {c.name for c in tb.c}
    return (await conn.execute(insert(tb).values(**{k: v for k, v in etiqueta.items() if k in cols and k != "id"})
                               .returning(tb.c.id))).scalar_one()


async def _subir_contador(conn, tb: Table, doc: dict) -> None:
    clave = and_(tb.c.despacho_id == doc.get("despacho_id", 1), tb.c.serie == doc["serie"], tb.c.periodo == doc["periodo"])
    actual = (await conn.execute(select(tb.c.ultimo).where(clave).with_for_update())).scalar()
    if actual is None:
        await conn.execute(insert(tb).values(despacho_id=doc.get("despacho_id", 1), serie=doc["serie"],
                                             periodo=doc["periodo"], ultimo=doc["numero"]))
    elif actual < doc["numero"]:
        await conn.execute(update(tb).where(clave).values(ultimo=func.greatest(tb.c.ultimo, doc["numero"])))


def _copiar_carpeta(origen: Path, destino: Path, estado: Path) -> int:
    """Copia la carpeta de producción (solo se lee) sobre la de prueba, reemplazando lo que hubiera de una copia
    anterior. El borrado previo solo procede dentro de $ESTADO."""
    if not destino.resolve().is_relative_to(estado.resolve()):
        raise ErrorCopia(500, "La carpeta de destino quedaba fuera del entorno de prueba; no se copia nada.")
    if destino.exists():
        shutil.rmtree(destino)
    destino.parent.mkdir(parents=True, exist_ok=True)
    shutil.copytree(origen, destino, symlinks=False)
    return sum(1 for p in destino.rglob("*") if p.is_file())
