"""servicios/conocimiento/almacen.py — lo único del conocimiento institucional que lee y escribe la base: el árbol
de una entidad, la ficha de un órgano (hoy o en una fecha), la búsqueda, aplicar una carga y revertirla.

Un hecho no se edita ni se borra al actualizar: el que llega lo cierra (`cerrado_por_id`, `vigente_hasta`) y apunta a
él. Solo revertir una carga borra, y borra exactamente lo que esa carga creó.
"""
from __future__ import annotations

from datetime import date, datetime, timezone

from sqlalchemy import String, and_, delete, func, literal_column, or_, select, text, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.modelos import Institucion, Persona
from app.modelos_conocimiento import AvanceAMano, EstructuraVersion, FuenteInstitucional, Hecho, ImportacionConocimiento, OrganigramaOficial, SeguimientoDeDato
from app.servicios.conocimiento import avance as av
from app.servicios.conocimiento import competencia
from app.servicios.conocimiento import estructura as est
from app.servicios.conocimiento import matriz as mz
from app.servicios.conocimiento import plan as planes
from app.servicios.conocimiento import vocabulario as voc
from app.servicios.conocimiento.lectura import Lectura
from app.servicios.directorio import _CON_TILDE, _SIN_TILDE, _plano  # la comparación sin tildes del buscador del Directorio

# El texto de un hecho sin tildes ni mayúsculas, guardado en su propia columna, y su índice de trigramas (2026-12-25). El
# índice da candidatos y PostgreSQL los comprueba uno por uno: sin la columna, a cada uno le quitaba las tildes otra vez, y
# «compra», con toda su familia, tardaba más de un segundo. La columna la calcula PostgreSQL al escribir; no va en el modelo
# (`Hecho`) para no traerla en cada lectura. La primera vez, crearla y su índice toma cerca de un minuto.
TEXTO_PLANO = "conocimiento_hechos.texto_plano"
INDICE_DE_TEXTO = (
    "CREATE EXTENSION IF NOT EXISTS pg_trgm",
    "DROP INDEX IF EXISTS ix_conocimiento_hechos_texto",   # el de antes, sobre la expresión
    "ALTER TABLE conocimiento_hechos ADD COLUMN IF NOT EXISTS texto_plano text GENERATED ALWAYS AS "
    "(lower(translate(titulo || ' ' || texto || ' ' || origen_normativo || ' ' || cita, "
    f"'{_CON_TILDE}', '{_SIN_TILDE}'))) STORED",
    "CREATE INDEX IF NOT EXISTS ix_conocimiento_hechos_texto_plano ON conocimiento_hechos "
    "USING gin (texto_plano gin_trgm_ops) WHERE cerrado_por_id IS NULL",
)

_ARBOL = text("""
    WITH RECURSIVE rama AS (
        SELECT id, parent_id, nombre, siglas, tipo, activo, orden, categoria, origen FROM instituciones WHERE id = :raiz
        UNION ALL
        SELECT i.id, i.parent_id, i.nombre, i.siglas, i.tipo, i.activo, i.orden, i.categoria, i.origen
        FROM instituciones i JOIN rama r ON i.parent_id = r.id
    )
    SELECT id, parent_id, nombre, siglas, tipo, activo, orden, categoria, origen FROM rama
""")


async def arbol_de(sesion: AsyncSession, raiz_id: int) -> list[dict]:
    """La entidad y todo lo que cuelga de ella (activo o no), como dicts."""
    filas = (await sesion.execute(_ARBOL, {"raiz": raiz_id})).mappings().all()
    return [dict(f) for f in filas]


def hecho_a_dict(h: Hecho) -> dict:
    return {
        "id": h.id, "institucion_id": h.institucion_id, "clase": h.clase, "clave": h.clave, "orden": h.orden,
        "titulo": h.titulo, "texto": h.texto, "datos": h.datos or {}, "destino_id": h.destino_id,
        "fuente_id": h.fuente_id, "cita": h.cita, "pagina": h.pagina, "origen_normativo": h.origen_normativo,
        "calidad": h.calidad, "vigente_desde": h.vigente_desde.isoformat() if h.vigente_desde else None,
        "vigente_hasta": h.vigente_hasta.isoformat() if h.vigente_hasta else None, "anterior_id": h.anterior_id,
    }


def fuente_a_dict(f: FuenteInstitucional) -> dict:
    return {
        "id": f.id, "institucion_id": f.institucion_id, "clave": f.clave, "tipo": f.tipo,
        "tipo_nombre": voc.TIPOS_FUENTE.get(f.tipo, f.tipo), "titulo": f.titulo, "norma": f.norma,
        "norma_clave": f.norma_clave, "fecha_publicacion": f.fecha_publicacion.isoformat() if f.fecha_publicacion else None,
        "vigente_desde": f.vigente_desde.isoformat() if f.vigente_desde else None,
        "vigente_hasta": f.vigente_hasta.isoformat() if f.vigente_hasta else None, "url": f.url,
        "fecha_consulta": f.fecha_consulta.isoformat() if f.fecha_consulta else None, "calibre_id": f.calibre_id,
        "paginas": f.paginas, "nota": f.nota,
    }


def _en_fecha(fecha: date | None):
    """La condición de «vigente»: hoy (nadie lo cerró) o en una fecha del pasado."""
    if fecha is None:
        return Hecho.cerrado_por_id.is_(None)
    return and_(or_(Hecho.vigente_desde.is_(None), Hecho.vigente_desde <= fecha),
                or_(Hecho.vigente_hasta.is_(None), Hecho.vigente_hasta > fecha))


def de_activos():
    """Solo lo de órganos que siguen activos: al dar de baja uno, sus hechos no se cierran (si vuelve, vuelve con ellos),
    pero ya no responde por nada. La carga no lo usa: ella sí tiene que ver lo que guarda un órgano de baja."""
    return Hecho.institucion_id.in_(select(Institucion.id).where(Institucion.activo.is_(True)))


async def vigentes_de(sesion: AsyncSession, ids: list[int]) -> list[dict]:
    if not ids:
        return []
    filas = (await sesion.execute(select(Hecho).where(Hecho.institucion_id.in_(ids), _en_fecha(None)))).scalars()
    return [hecho_a_dict(h) for h in filas]


async def _fuentes(sesion: AsyncSession, ids: set[int]) -> dict[int, dict]:
    if not ids:
        return {}
    filas = (await sesion.execute(select(FuenteInstitucional).where(FuenteInstitucional.id.in_(ids)))).scalars()
    return {f.id: fuente_a_dict(f) for f in filas}


async def ficha(sesion: AsyncSession, inst_id: int, fecha: date | None = None) -> dict:
    """Lo que se sabe de un órgano, agrupado como lo lee la ficha: `grupos[grupo][clase] = [hechos]`, las fuentes que
    lo sustentan, quién lo nombra en una relación (`entrantes`) y cuántas versiones anteriores hay."""
    filas = list((await sesion.execute(
        select(Hecho).where(Hecho.institucion_id == inst_id, _en_fecha(fecha)).order_by(Hecho.clase, Hecho.orden, Hecho.id)
    )).scalars())
    quien = [] if fecha else [de_activos()]       # en una fecha pasada, el órgano hoy de baja sí contaba
    entrantes = list((await sesion.execute(
        select(Hecho).where(Hecho.destino_id == inst_id, Hecho.clase == "relacion", _en_fecha(fecha), *quien).order_by(Hecho.id)
    )).scalars())
    extremos = {h.destino_id for h in filas if h.destino_id} | {h.institucion_id for h in entrantes} | {inst_id}
    fichas = {f["id"]: dict(f) for f in (await sesion.execute(
        select(Institucion.id, Institucion.nombre, Institucion.tipo, Institucion.categoria, Institucion.parent_id).where(Institucion.id.in_(extremos)))).mappings()}
    nombres = {i: f["nombre"] for i, f in fichas.items()}

    def con_lectura(h: Hecho) -> dict:
        d = hecho_a_dict(h)
        if h.clase == "relacion":
            otro = fichas.get(h.destino_id) or {"nombre": d["datos"].get("destino")}
            d["relacion"] = voc.leer_relacion(d["datos"], fichas.get(h.institucion_id) or {}, otro)
        return d
    grupos: dict[str, dict[str, list[dict]]] = {}
    cuenta: dict[str, int] = {}
    calidades: dict[str, int] = {}
    for h in filas:
        d = con_lectura(h)
        if h.destino_id:
            d["destino_nombre"] = nombres.get(h.destino_id, "")
        grupos.setdefault(voc.grupo_de(h.clase), {}).setdefault(h.clase, []).append(d)
        cuenta[voc.grupo_de(h.clase)] = cuenta.get(voc.grupo_de(h.clase), 0) + 1
        calidades[h.calidad] = calidades.get(h.calidad, 0) + 1
    llegan = [{**con_lectura(h), "origen_nombre": nombres.get(h.institucion_id, "")} for h in entrantes]
    if llegan:
        cuenta["relaciones"] = cuenta.get("relaciones", 0) + len(llegan)
    anteriores = (await sesion.execute(
        select(func.count()).select_from(Hecho).where(Hecho.institucion_id == inst_id, Hecho.cerrado_por_id.is_not(None))
    )).scalar_one()
    fuentes = await _fuentes(sesion, {h.fuente_id for h in filas + entrantes if h.fuente_id})
    return {
        "institucion_id": inst_id, "fecha": fecha.isoformat() if fecha else None, "grupos": grupos, "cuenta": cuenta,
        "calidades": calidades, "entrantes": llegan, "fuentes": sorted(fuentes.values(), key=lambda f: f["vigente_desde"] or "", reverse=True),
        "anteriores": anteriores, "total": len(filas),
    }


async def historia(sesion: AsyncSession, inst_id: int) -> list[dict]:
    """Lo que dejó de estar vigente en un órgano, de lo más reciente a lo más viejo, con lo que lo reemplazó."""
    cerrados = list((await sesion.execute(
        select(Hecho).where(Hecho.institucion_id == inst_id, Hecho.cerrado_por_id.is_not(None))
        .order_by(Hecho.vigente_hasta.desc().nulls_last(), Hecho.clase, Hecho.orden).limit(600)
    )).scalars())
    if not cerrados:
        return []
    siguientes = {h.anterior_id: h for h in (await sesion.execute(
        select(Hecho).where(Hecho.anterior_id.in_([c.id for c in cerrados]))
    )).scalars()}
    fuentes = await _fuentes(sesion, {h.fuente_id for h in cerrados if h.fuente_id} | {h.fuente_id for h in siguientes.values() if h.fuente_id})
    salida = []
    for c in cerrados:
        s = siguientes.get(c.id)
        salida.append({
            "antes": hecho_a_dict(c), "despues": hecho_a_dict(s) if s else None,
            "fuente_antes": fuentes.get(c.fuente_id), "fuente_despues": fuentes.get(s.fuente_id) if s else None,
            "hasta": c.vigente_hasta.isoformat() if c.vigente_hasta else None,
        })
    return salida


async def cobertura(sesion: AsyncSession, raiz_id: int) -> dict:
    """Cuánto se sabe de cada órgano de una entidad: `{id: {grupo: n}}`, para marcar el organigrama."""
    ids = [n["id"] for n in await arbol_de(sesion, raiz_id)]
    if not ids:
        return {}
    filas = await sesion.execute(
        select(Hecho.institucion_id, Hecho.clase, func.count()).where(Hecho.institucion_id.in_(ids), _en_fecha(None))
        .group_by(Hecho.institucion_id, Hecho.clase)
    )
    salida: dict[int, dict[str, int]] = {}
    for inst, clase, n in filas:
        g = salida.setdefault(inst, {})
        g[voc.grupo_de(clase)] = g.get(voc.grupo_de(clase), 0) + n
    return salida


async def avance(sesion: AsyncSession) -> list[dict]:
    """Qué está implementado y qué falta de cada entidad (servicios/conocimiento/avance.py), de una vez para todas: seis
    consultas agregadas, y no una por entidad."""
    campos = ("id", "nombre", "siglas", "parent_id", "tipo", "categoria", "origen", "activo", "norma", "url_mesa_partes", "email", "direccion", "ruc")
    arbol = [dict(f) for f in (await sesion.execute(
        select(*[getattr(Institucion, c) for c in campos]).where(Institucion.activo.is_(True)))).mappings()]
    hechos: dict[int, dict[str, int]] = {}
    for inst, clase, n in await sesion.execute(
        select(Hecho.institucion_id, Hecho.clase, func.count()).where(_en_fecha(None)).group_by(Hecho.institucion_id, Hecho.clase)
    ):
        hechos.setdefault(inst, {})[clase] = n
    fuentes: dict[int, dict[str, int]] = {}
    for inst, tipo, titulo in await sesion.execute(
        select(FuenteInstitucional.institucion_id, FuenteInstitucional.tipo, FuenteInstitucional.titulo)
    ):
        g = fuentes.setdefault(inst, {})
        # Por su tipo y por el documento que es de verdad: «otro» puede ser su plan de desarrollo.
        documento = mz.documento_de(tipo, titulo)
        for k in {documento} | ({tipo} if tipo not in mz.DOCUMENTOS else set()) - {""}:
            g[k] = g.get(k, 0) + 1
    personas = {i: n for i, n in await sesion.execute(
        select(Persona.institucion_id, func.count()).where(Persona.activo.is_(True), Persona.institucion_id.is_not(None)).group_by(Persona.institucion_id))}
    cotejados = set((await sesion.scalars(select(OrganigramaOficial.institucion_id).where(OrganigramaOficial.completo.is_(True)))).all())
    ajustes: dict[int, dict[str, tuple[str, str]]] = {}
    for a in await sesion.scalars(select(AvanceAMano)):
        ajustes.setdefault(a.institucion_id, {})[a.aspecto] = (a.estado, a.nota)
    tocan: dict[int, dict[str, bool]] = {}
    for inst, clave, si in await sesion.execute(select(SeguimientoDeDato.institucion_id, SeguimientoDeDato.clave, SeguimientoDeDato.corresponde)
                                                .where(SeguimientoDeDato.corresponde.is_not(None))):
        tocan.setdefault(inst, {})[clave] = si

    salida = []
    for e, organos in con_sus_organos(arbol):
        medidos = av.medir(e, organos, hechos, fuentes.get(e["id"], {}), personas, e["id"] in cotejados, mz.le_toca(e, tocan.get(e["id"])))
        salida.append({"id": e["id"], "grupo": av.grupo_de(e), "aspectos": av.con_ajustes(medidos, ajustes.get(e["id"], {}))})
    return salida


def con_sus_organos(arbol: list[dict]) -> list[tuple[dict, list[dict]]]:
    """Cada entidad con avance propio y los órganos de su organigrama, de una lista plana de instituciones activas."""
    hijos: dict[int, list[dict]] = {}
    for n in arbol:
        if n["parent_id"]:
            hijos.setdefault(n["parent_id"], []).append(n)
    salida = []
    for e in filter(av.es_entidad, arbol):
        rama, i = [e], 0
        while i < len(rama):                       # el padre nunca es un descendiente: lo cuida el Directorio al guardar
            rama += hijos.get(rama[i]["id"], [])
            i += 1
        organos = [n for n in est.propios(e["id"], rama) if n["id"] != e["id"] and est.es_parte(n)]
        salida.append((e, organos))
    return salida


async def ajustar_avance(sesion: AsyncSession, inst_id: int, aspecto: str, estado: str, nota: str, usuario_id: int | None) -> None:
    """Marca un aspecto a mano; con `estado` vacío se quita la marca y vuelve a valer lo medido."""
    fila = await sesion.get(AvanceAMano, (inst_id, aspecto))
    if not estado:
        if fila:
            await sesion.delete(fila)
        return
    if fila is None:
        fila = AvanceAMano(institucion_id=inst_id, aspecto=aspecto)
        sesion.add(fila)
    fila.estado, fila.nota, fila.usuario_id = estado, nota.strip(), usuario_id


async def buscar(sesion: AsyncSession, q: str, clases: list[str], raiz_id: int | None, limite: int = 60) -> dict:
    """Los hechos vigentes que dicen todas las palabras de `q` (sin tildes ni mayúsculas), con el órgano y la entidad a
    los que pertenecen: «¿quién ve esto?» y «¿qué se sustenta en esta norma?». Lo más pertinente primero; `total` dice
    cuántos hay cuando no caben todos."""
    # Sin la «s» o «es» del plural: «gastos tributarios» encuentra «gasto tributario».
    palabras = [p for p in voc.partes(q) if len(p) > 1][:8]
    if not palabras:
        return {"resultados": [], "total": 0}
    campo = literal_column(TEXTO_PLANO, String)
    cond = [_en_fecha(None), de_activos(), *[campo.op("~")(competencia.patron(p)) for p in palabras]]
    # Con sinónimos, la expresión regular le saca poco al índice («compra» daba 7 500 candidatos para 1 900 hallazgos): cada
    # pariente por su lado lo aprovecha, y la expresión solo confirma que la palabra empieza ahí.
    cond += [or_(*[campo.like(f"%{r}%") for r in familia]) for familia in map(voc.parientes, palabras) if len(familia) > 1]
    if clases:
        cond.append(Hecho.clase.in_(clases))
    if raiz_id:
        cond.append(Hecho.institucion_id.in_([n["id"] for n in await arbol_de(sesion, raiz_id)]))
    filas = list((await sesion.execute(
        select(Hecho).where(*cond).order_by(Hecho.institucion_id, Hecho.clase, Hecho.orden).limit(3000)
    )).scalars())
    if not filas:
        return {"resultados": [], "total": 0}
    insts = {i.id: i for i in (await sesion.execute(
        select(Institucion).where(Institucion.id.in_({h.institucion_id for h in filas}))
    )).scalars()}
    total = len(filas)
    valor = competencia.pertinencia_de(palabras)
    filas = [x["hecho"] for x in competencia.escoger([
        {"hecho": h, "institucion_id": h.institucion_id,
         "valor": valor(h.clase, f"{h.titulo} {h.texto}", insts[h.institucion_id].nombre)}
        for h in filas if h.institucion_id in insts], limite)]
    insts = {i: insts[i] for i in {h.institucion_id for h in filas}}
    # La entidad de cada órgano: se sube por los padres hasta la que tiene vida propia (lo del INDECOPI no es de la PCM).
    cabeza: dict[int, tuple[int, str]] = {}
    suyos = list(insts.values())
    # Los padres, un nivel por consulta: pedirlos de uno en uno eran casi doscientas para «compra».
    faltan = {i.parent_id for i in suyos if i.parent_id} - set(insts)
    for _ in range(12):
        if not faltan:
            break
        nuevos = list((await sesion.execute(select(Institucion).where(Institucion.id.in_(faltan)))).scalars())
        insts.update({p.id: p for p in nuevos})
        faltan = {p.parent_id for p in nuevos if p.parent_id} - set(insts)
    for i in suyos:
        actual, saltos = i, 0
        while actual.parent_id and saltos < 12 and est.es_parte(
                {"tipo": actual.tipo, "categoria": actual.categoria, "parent_id": actual.parent_id}):
            padre = insts.get(actual.parent_id)
            if padre is None:
                break
            actual, saltos = padre, saltos + 1
        cabeza[i.id] = (actual.id, actual.siglas or actual.nombre)
    fuentes = await _fuentes(sesion, {h.fuente_id for h in filas if h.fuente_id})
    return {"total": total, "resultados": [{
        **hecho_a_dict(h), "institucion": insts[h.institucion_id].nombre, "entidad_id": cabeza[h.institucion_id][0],
        "entidad": cabeza[h.institucion_id][1], "fuente": (fuentes.get(h.fuente_id) or {}).get("norma") or (fuentes.get(h.fuente_id) or {}).get("titulo", ""),
    } for h in filas]}


# ------------------------------ cargar ------------------------------

async def entidad_de(sesion: AsyncSession, lec: Lectura) -> Institucion | None:
    """La institución que nombra el YAML: por id; si no, por su nombre exacto o por sus siglas (`planes.escoger_entidad`)."""
    if lec.entidad.get("id"):
        return await sesion.get(Institucion, lec.entidad["id"])
    nombre, siglas = lec.entidad.get("nombre") or "", lec.entidad.get("siglas") or ""
    cond = []
    if siglas:
        cond.append(func.lower(Institucion.siglas) == siglas.lower())
    if nombre:
        cond.append(_plano(Institucion.nombre) == nombre.translate(str.maketrans(_CON_TILDE, _SIN_TILDE)).lower())
    if not cond:
        return None
    filas = {f.id: f for f in (await sesion.execute(select(Institucion).where(Institucion.activo.is_(True), or_(*cond)))).scalars()}
    elegida = planes.escoger_entidad([{"id": f.id, "parent_id": f.parent_id, "nombre": f.nombre, "tipo": f.tipo or "",
                                       "categoria": f.categoria or ""} for f in filas.values()], nombre)
    return filas.get(elegida)


async def _destinos(sesion: AsyncSession, lec: Lectura, dentro: dict) -> tuple[set[int], list[str]]:
    ids = {h["destino_id"] for o in lec.organos for h in o["hechos"] if h.get("destino_id")} - set(dentro)
    filas = (await sesion.execute(select(Institucion.id, Institucion.nombre).where(Institucion.id.in_(ids), Institucion.activo.is_(True)))) if ids else []
    return planes.completar_destinos(lec, dentro, {i: n for i, n in filas})


async def analizar(sesion: AsyncSession, lec: Lectura) -> dict:
    """El plan de una carga, sin escribir: qué órganos ubica, qué entra, qué cambia y qué sale; en qué difiere la
    estructura del documento del organigrama del Directorio, y si la fuente ya estaba."""
    inst = await entidad_de(sesion, lec)
    if inst is None:
        raise ValueError("No se encontró la institución del YAML en el Directorio: revise «entidad» (mejor con su id).")
    arbol = await arbol_de(sesion, inst.id)
    vigentes = await vigentes_de(sesion, [n["id"] for n in arbol])
    _, sin_destino = await _destinos(sesion, lec, planes.descendientes(inst.id, arbol))
    plan = planes.planear(lec, inst.id, arbol, vigentes, await _fuentes(sesion, {v["fuente_id"] for v in vigentes if v["fuente_id"]}))
    fuente = (await sesion.execute(
        select(FuenteInstitucional).where(FuenteInstitucional.institucion_id == inst.id, FuenteInstitucional.clave == lec.fuente["clave"])
    )).scalar_one_or_none()
    estructura = None
    if lec.estructura:
        # Contra el árbol vivo: es el que decide si un órgano del YAML se puede ubicar. Las fotos fechadas son la historia.
        foto = est.foto_del_arbol(inst.id, arbol, est.reconocidos(inst.id, arbol, lec.estructura))
        comparacion = est.apartar_adscritos(est.comparar(foto, lec.estructura), lec.estructura)
        estructura = {"nodos": len(lec.estructura), "contra": "el organigrama del Directorio",
                      **est.apartar_sin_desarrollar(comparacion, foto, lec.estructura)}
    return {
        "entidad": {"id": inst.id, "nombre": inst.nombre, "siglas": inst.siglas},
        "fuente": {**{k: (v.isoformat() if isinstance(v, date) else v) for k, v in lec.fuente.items()},
                   "tipo_nombre": voc.TIPOS_FUENTE.get(lec.fuente["tipo"], ""), "ya_estaba": fuente is not None},
        "estructura": estructura, "dibujo": lec.organigrama is not None, "incoherencias": lec.incoherencias,
        "avisos": [*lec.avisos, *sin_destino], "observaciones": lec.observaciones, **plan,
    }


async def aplicar(sesion: AsyncSession, lec: Lectura, texto: str, usuario_id: int | None, rechazados: set[str],
                  con_estructura: bool = True) -> dict:
    """Aplica el plan, menos las operaciones rechazadas (por su `ref`). Vuelve a planear con la base de este instante:
    nunca aplica un plan que venga de fuera. No hace commit."""
    inst = await entidad_de(sesion, lec)
    if inst is None:
        raise ValueError("No se encontró la institución del YAML en el Directorio.")
    arbol = await arbol_de(sesion, inst.id)
    vigentes = await vigentes_de(sesion, [n["id"] for n in arbol])
    dentro = planes.descendientes(inst.id, arbol)
    de_fuera, _ = await _destinos(sesion, lec, dentro)
    plan = planes.planear(lec, inst.id, arbol, vigentes, await _fuentes(sesion, {v["fuente_id"] for v in vigentes if v["fuente_id"]}))

    fuente = (await sesion.execute(
        select(FuenteInstitucional).where(FuenteInstitucional.institucion_id == inst.id, FuenteInstitucional.clave == lec.fuente["clave"])
    )).scalar_one_or_none()
    creo_fuente = fuente is None
    if fuente is None:
        fuente = FuenteInstitucional(institucion_id=inst.id, **lec.fuente)
        sesion.add(fuente)
    else:
        for campo, valor in lec.fuente.items():       # se completa lo que faltaba; lo que ya tenía no se pisa con vacío
            if valor not in (None, "") and campo != "clave":
                setattr(fuente, campo, valor)
    await sesion.flush()
    carga = ImportacionConocimiento(institucion_id=inst.id, fuente_id=fuente.id, usuario_id=usuario_id, texto=texto,
                                    creo_fuente=creo_fuente)
    sesion.add(carga)
    await sesion.flush()

    por_n = {o["n"]: o for o in lec.organos}
    desde = fuente.vigente_desde
    hechos = {"alta": 0, "cambio": 0, "baja": 0, "igual": 0, "rechazados": 0}
    for o in plan["organos"]:
        if o["institucion_id"] is None:
            continue
        for op in o["ops"]:
            if op["op"] == "igual":
                hechos["igual"] += 1
                continue
            if op["ref"] in rechazados:
                hechos["rechazados"] += 1
                continue
            anterior_id = (op["anterior"] or {}).get("id")
            if anterior_id:
                await sesion.execute(update(Hecho).where(Hecho.id == anterior_id, Hecho.cerrado_por_id.is_(None))
                                     .values(cerrado_por_id=carga.id, vigente_hasta=desde or date.today()))
            if op["op"] == "baja":
                hechos["baja"] += 1
                continue
            n = por_n[o["n"]]["hechos"][int(op["ref"].split(".")[1])]
            destino = n["destino_id"] if n["destino_id"] in dentro or n["destino_id"] in de_fuera else None
            if destino is None and n["clase"] == "relacion" and n["datos"].get("destino"):
                # El otro extremo, si es un órgano de la misma entidad con ese nombre exacto (y no hay dos).
                clave = voc.normal(n["datos"]["destino"])
                iguales = [x for x in arbol if voc.normal(x["nombre"]) == clave and x.get("activo", True)]
                destino = iguales[0]["id"] if len(iguales) == 1 else None
            sesion.add(Hecho(
                institucion_id=o["institucion_id"], clase=n["clase"], clave=n["clave"], orden=n["orden"], titulo=n["titulo"],
                texto=n["texto"], datos=n["datos"], destino_id=destino, fuente_id=fuente.id, cita=n["cita"],
                pagina=n["pagina"], origen_normativo=n["origen_normativo"], calidad=n["calidad"],
                vigente_desde=n["vigente_desde"] or desde, vigente_hasta=n["vigente_hasta"], anterior_id=anterior_id,
                importacion_id=carga.id,
            ))
            hechos[op["op"]] += 1
    foto = False
    if con_estructura and lec.estructura:
        # Cada nodo de la foto recuerda a qué fila del Directorio corresponde, si hoy se puede saber.
        por_codigo = {o["codigo"]: o["institucion_id"] for o in plan["organos"] if o["codigo"] and o["institucion_id"]}
        nodos = [{**n, "institucion_id": n.get("institucion_id") or por_codigo.get(n["codigo"])} for n in lec.estructura]
        # La misma estructura de la misma fuente no se guarda dos veces (cargar otra vez el mismo ROF).
        previas = (await sesion.execute(
            select(EstructuraVersion).where(EstructuraVersion.institucion_id == inst.id, EstructuraVersion.fuente_id == fuente.id)
        )).scalars()
        if not any(est.misma(e.nodos, nodos) for e in previas):
            sesion.add(EstructuraVersion(institucion_id=inst.id, fuente_id=fuente.id, importacion_id=carga.id,
                                         etiqueta=fuente.norma or fuente.titulo[:200], vigente_desde=desde, nodos=nodos))
            foto = True
    carga.resumen = {**hechos, "organos": plan["resumen"]["organos"], "sin_ubicar": plan["resumen"]["sin_ubicar"],
                     "estructura": foto}
    await sesion.flush()
    return {"importacion_id": carga.id, "fuente_id": fuente.id, "entidad": {"id": inst.id, "nombre": inst.nombre},
            **carga.resumen}


async def revertir(sesion: AsyncSession, carga_id: int, usuario_id: int | None) -> dict:
    """Deshace una carga: borra lo que creó y vuelve a dejar vigente lo que cerró. ValueError si otra carga posterior
    ya se apoyó en ella (hay que revertir primero la posterior). No hace commit."""
    carga = await sesion.get(ImportacionConocimiento, carga_id)
    if carga is None:
        raise LookupError("La carga no existe.")
    if carga.revertida_en is not None:
        raise ValueError("Esa carga ya se revirtió.")
    encima = (await sesion.execute(
        select(func.count()).select_from(Hecho).where(Hecho.importacion_id == carga_id, Hecho.cerrado_por_id.is_not(None))
    )).scalar_one()
    if encima:
        raise ValueError(f"Una carga posterior reemplazó {encima} datos de esta: revierta primero la posterior.")
    borrados = (await sesion.execute(delete(Hecho).where(Hecho.importacion_id == carga_id))).rowcount
    reabiertos = (await sesion.execute(
        update(Hecho).where(Hecho.cerrado_por_id == carga_id).values(cerrado_por_id=None, vigente_hasta=None)
    )).rowcount
    await sesion.execute(delete(EstructuraVersion).where(EstructuraVersion.importacion_id == carga_id))
    if carga.creo_fuente and carga.fuente_id:
        quedan = (await sesion.execute(
            select(func.count()).select_from(Hecho).where(Hecho.fuente_id == carga.fuente_id)
        )).scalar_one()
        if not quedan:
            await sesion.execute(delete(FuenteInstitucional).where(FuenteInstitucional.id == carga.fuente_id))
    carga.revertida_en = datetime.now(timezone.utc)
    carga.revertida_por = usuario_id
    return {"borrados": borrados, "reabiertos": reabiertos}


async def pasar_a(sesion: AsyncSession, de_ids: list[int], a_id: int) -> None:
    """Cuando un órgano se une a otro o es absorbido: lo que se sabía de él pasa al que queda."""
    if not de_ids:
        return
    await sesion.execute(update(Hecho).where(Hecho.institucion_id.in_(de_ids)).values(institucion_id=a_id))
    await sesion.execute(update(Hecho).where(Hecho.destino_id.in_(de_ids)).values(destino_id=a_id))
