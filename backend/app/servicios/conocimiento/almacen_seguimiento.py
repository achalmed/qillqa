"""servicios/conocimiento/almacen_seguimiento.py: las vigencias y las novedades contra la base (2026-12-25). La cuenta, en
`seguimiento.py`; aquí, las consultas (una por tabla para todas las entidades), el ajuste a mano y la búsqueda diaria."""
from __future__ import annotations

import asyncio
import hashlib
import logging
from datetime import date, datetime, timedelta

import httpx
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modelos import Ajuste, Institucion, Persona
from app.modelos_conocimiento import FuenteInstitucional, NovedadOficial, SeguimientoDeDato
from app.servicios.conocimiento import almacen, avance as av, estructura as est, matriz as mz, novedades as nv, propuestas_organos, seguimiento as sg, vigencia as vg
from app.servicios.contactos import plano

registro = logging.getLogger(__name__)
CLAVE_AJUSTE = "directorio_seguimiento"
# `elperuano` y `gobpe`, si se buscan novedades ahí; `frecuencias`, lo cambiado a mano; el resto lo escribe la búsqueda.
DE_FABRICA = {"elperuano": True, "gobpe": True, "frecuencias": {}, "leido_hasta": "", "ultima": "", "resultado": ""}
_CAMPOS = ("id", "nombre", "siglas", "parent_id", "tipo", "categoria", "origen", "activo", "norma", "url_oficial", "url_mesa_partes", "email", "direccion",
           "ruc", "procedencia", "fecha_consulta")


async def leer_ajuste(sesion: AsyncSession) -> dict:
    fila = await sesion.get(Ajuste, {"despacho_id": 1, "clave": CLAVE_AJUSTE})
    return {**DE_FABRICA, **(fila.valor if fila else {})}


async def guardar_ajuste(sesion: AsyncSession, cambios: dict) -> dict:
    fila = await sesion.get(Ajuste, {"despacho_id": 1, "clave": CLAVE_AJUSTE}, with_for_update=True)
    nuevo = {**DE_FABRICA, **(fila.valor if fila else {}), **cambios}
    if fila is None:
        sesion.add(Ajuste(despacho_id=1, clave=CLAVE_AJUSTE, valor=nuevo))
    else:
        fila.valor = nuevo
    return nuevo


def _a_mano(s: SeguimientoDeDato) -> dict:
    return {"corresponde": s.corresponde, "revisado_en": s.revisado_en, "cada_meses": s.cada_meses, "vence": s.vence, "nota": s.nota}


async def _todo(sesion: AsyncSession, solo: int | None = None) -> list[tuple[dict, list[dict]]]:
    """(entidad, sus ítems) de todas, o de una."""
    hoy = date.today()
    arbol = [dict(f) for f in (await sesion.execute(
        select(*[getattr(Institucion, c) for c in _CAMPOS]).where(Institucion.activo.is_(True)))).mappings()]
    pares = [(e, organos) for e, organos in almacen.con_sus_organos(arbol) if solo is None or e["id"] == solo]
    if not pares:
        return []
    una = {i for e, organos in pares for i in (e["id"], *(o["id"] for o in organos))} if solo else None

    documentos: dict[int, dict[str, list[dict]]] = {}
    f = FuenteInstitucional
    q = select(f.id, f.institucion_id, f.tipo, f.titulo, f.url, f.fecha_publicacion, f.vigente_desde, f.vigente_hasta, f.fecha_consulta)
    for d in (await sesion.execute(q.where(f.institucion_id == solo) if solo else q)).mappings():
        clave = mz.documento_de(d["tipo"], d["titulo"])
        if clave:
            documentos.setdefault(d["institucion_id"], {}).setdefault(clave, []).append(dict(d))

    marcas: dict[int, dict[str, dict]] = {}
    leidas: dict[int, dict] = {}
    q = select(SeguimientoDeDato)
    for s in await sesion.scalars(q.where(SeguimientoDeDato.institucion_id == solo) if solo else q):
        if s.clave == "gobpe":
            leidas[s.institucion_id] = {"fecha": s.revisado_en, "ids": set((s.datos or {}).get("comprobados") or [])}
        else:
            marcas.setdefault(s.institucion_id, {})[s.clave] = _a_mano(s)

    personas: dict[int, list[tuple[int, date | None]]] = {}
    q = select(Persona.id, Persona.institucion_id, Persona.notas).where(Persona.activo.is_(True), Persona.institucion_id.is_not(None))
    for pid, inst, notas in await sesion.execute(q.where(Persona.institucion_id.in_(una)) if una else q):
        personas.setdefault(inst, []).append((pid, vg.consultado_en(notas)))

    avisos: dict[int, dict[str, int]] = {}
    for inst, asunto, n in await sesion.execute(
        select(NovedadOficial.institucion_id, NovedadOficial.asunto, func.count()).where(NovedadOficial.estado == "nuevo")
        .group_by(NovedadOficial.institucion_id, NovedadOficial.asunto)):
        avisos.setdefault(inst, {})[asunto] = n

    meses = {x["clave"]: x["meses"] for x in sg.frecuencias((await leer_ajuste(sesion))["frecuencias"])}
    salida = []
    for e, organos in pares:
        leida = leidas.get(e["id"]) or {"fecha": None, "ids": set()}
        suyas = [p for i in (e["id"], *(o["id"] for o in organos)) for p in personas.get(i, [])]
        # Quien sigue en la página oficial de la entidad quedó comprobado ese día, sin tocar su ficha.
        fechas = [max((x for x in (d, leida["fecha"] if pid in leida["ids"] else None) if x), default=None) for pid, d in suyas]
        salida.append((e, sg.de_entidad(e, documentos.get(e["id"], {}), fechas, not av.falta_contacto(e), marcas.get(e["id"], {}), meses,
                                        avisos.get(e["id"], {}), hoy)))
    return salida


async def vigencias(sesion: AsyncSession) -> dict:
    ajuste = await leer_ajuste(sesion)
    return {"fases": [{"clave": k, "nombre": n, "que": q} for k, (n, q) in vg.FASES.items()],
            "frecuencias": sg.frecuencias(ajuste["frecuencias"]), "automatica": {k: ajuste[k] for k in ("elperuano", "gobpe", "ultima", "resultado")},
            "entidades": [{"id": e["id"], **sg.resumen(items)} for e, items in await _todo(sesion)]}


async def de_una(sesion: AsyncSession, inst_id: int) -> dict:
    pares = await _todo(sesion, inst_id)
    if not pares:
        return {"clase": "", "items": [], "novedades": []}
    e, items = pares[0]
    return {"clase": mz.CLASES_DE_ENTIDAD[mz.clase_de(e)], "items": items, "novedades": await novedades(sesion, inst_id)}


async def ajustar(sesion: AsyncSession, inst_id: int, clave: str, cambios: dict, usuario_id: int | None) -> None:
    """Lo que alguien dice de un dato; una fila sin nada dicho se borra y vuelve a valer lo calculado."""
    fila = await sesion.get(SeguimientoDeDato, (inst_id, clave))
    if fila is None:
        fila = SeguimientoDeDato(institucion_id=inst_id, clave=clave, nota="")
        sesion.add(fila)
    for k, v in cambios.items():
        setattr(fila, k, v)
    fila.usuario_id = usuario_id
    if not any((fila.corresponde is not None, fila.revisado_en, fila.cada_meses, fila.vence, fila.nota)):
        await (sesion.delete(fila) if fila in sesion and fila not in sesion.new else _soltar(sesion, fila))


async def _soltar(sesion: AsyncSession, fila: SeguimientoDeDato) -> None:
    sesion.expunge(fila)


# ------------------------------ novedades ------------------------------

async def novedades(sesion: AsyncSession, inst_id: int | None = None, limite: int = 300) -> list[dict]:
    q = select(NovedadOficial).where(NovedadOficial.estado == "nuevo")
    if inst_id:
        q = q.where(NovedadOficial.institucion_id == inst_id)
    filas = await sesion.scalars(q.order_by(NovedadOficial.fecha.desc().nulls_last(), NovedadOficial.id.desc()).limit(limite))
    return await propuestas_organos.al_dia(sesion, [{"id": n.id, "institucion_id": n.institucion_id, "asunto": n.asunto, "origen": n.origen, "titulo": n.titulo, "pegado": n.pegado,
             "url": n.url, "fecha": n.fecha.isoformat() if n.fecha else None} for n in filas])


def _huella(*partes: str) -> str:
    return hashlib.sha256("\n".join(partes).encode()).hexdigest()


async def _proponer(sesion: AsyncSession, inst_id: int, asunto: str, origen: str, huella: str, **campos) -> bool:
    if await sesion.scalar(select(NovedadOficial.id).where(NovedadOficial.institucion_id == inst_id, NovedadOficial.huella == huella)):
        return False
    sesion.add(NovedadOficial(institucion_id=inst_id, asunto=asunto, origen=origen, huella=huella, **campos))
    await sesion.flush()
    return True


async def buscar_en_el_peruano(sesion: AsyncSession, desde: date, hasta: date) -> int:
    """Las normas de esos días que tocan a una entidad del Directorio y no están ya cargadas. Las lee de Inteligencia Legislativa."""
    from tiqsi.modulo import opcional

    normas = opcional("normas.v1")
    leer = getattr(normas, "peruano", None) if normas is not None else None
    if leer is None:
        return 0
    entidades = [dict(x) for x in (await sesion.execute(
        select(Institucion.id, Institucion.nombre, Institucion.siglas, Institucion.parent_id, Institucion.tipo, Institucion.categoria)
        .where(Institucion.activo.is_(True)))).mappings() if av.es_entidad(x)]
    cargadas: dict[int, str] = {}
    for inst, norma, titulo, url in await sesion.execute(
        select(FuenteInstitucional.institucion_id, FuenteInstitucional.norma, FuenteInstitucional.titulo, FuenteInstitucional.url)):
        cargadas[inst] = cargadas.get(inst, "") + f" {nv.solo_numero(norma)} {nv.solo_numero(titulo)} {url}"
    nuevas, dia = 0, desde
    while dia <= hasta:
        r = await leer("", dia.isoformat(), dia.isoformat(), 200)
        for x in nv.de_normas(r.get("normas") or [], entidades):
            numero = nv.numero_de(x["titulo"])
            if numero and numero in cargadas.get(x["institucion_id"], ""):
                continue
            nuevas += await _proponer(sesion, x["institucion_id"], x["asunto"], "elperuano", _huella("elperuano", x["clave"]), titulo=x["titulo"],
                                      url=x["url"] or x["ruta"], fecha=date.fromisoformat(x["fecha"]) if x["fecha"] else None)
        dia += timedelta(days=1)
    return nuevas


async def _pagina(cliente: httpx.AsyncClient, pagina: str) -> list[dict]:
    base = f"https://www.gob.pe/institucion/{pagina}/funcionarios"
    vista = await cliente.get(base)
    vista.raise_for_status()
    await asyncio.sleep(2)
    datos = await cliente.get(f"{base}.json")
    datos.raise_for_status()
    return nv.leer_funcionarios(vista.text, datos.json())


async def buscar_en_gobpe(sesion: AsyncSession, inst: Institucion, cliente: httpx.AsyncClient) -> dict:
    """Los funcionarios que la entidad publica en gob.pe contra los del Directorio: los nuevos se proponen y los que siguen
    quedan comprobados hoy. No cambia ninguna ficha."""
    pagina = nv.pagina_de(inst.url_oficial)
    if not pagina:
        return {"pagina": "", "nuevos": 0, "comprobados": 0}
    fuente = f"https://www.gob.pe/institucion/{pagina}/funcionarios"
    oficiales = await _pagina(cliente, pagina)
    arbol = est.propios(inst.id, await almacen.arbol_de(sesion, inst.id))
    ids = [n["id"] for n in arbol]
    gente = [{"id": i, "nombre": n} for i, n in await sesion.execute(
        select(Persona.id, Persona.nombre).where(Persona.activo.is_(True), Persona.institucion_id.in_(ids)))]
    r = nv.cotejar(oficiales, gente)
    fila = await sesion.get(SeguimientoDeDato, (inst.id, "gobpe"))
    if fila is None:
        fila = SeguimientoDeDato(institucion_id=inst.id, clave="gobpe")
        sesion.add(fila)
    fila.revisado_en, fila.datos = date.today(), {"comprobados": r["comprobados"], "publicados": len(oficiales)}
    for vieja in await sesion.scalars(select(NovedadOficial).where(NovedadOficial.institucion_id == inst.id, NovedadOficial.origen == "gobpe",
                                                                  NovedadOficial.estado == "nuevo")):
        vieja.estado = "atendido"      # la de hoy la reemplaza
    if r["nuevos"]:
        n = len(r["nuevos"])
        huella = _huella("gobpe", *sorted(plano(f"{x['nombre']}|{x['cargo']}") for x in r["nuevos"]))
        ya = await sesion.scalar(select(NovedadOficial).where(NovedadOficial.institucion_id == inst.id, NovedadOficial.huella == huella))
        if ya is None:
            sesion.add(NovedadOficial(
                institucion_id=inst.id, asunto="funcionarios", origen="gobpe", huella=huella, url=fuente, fecha=date.today(),
                titulo=f"{n} {'persona publicada' if n == 1 else 'personas publicadas'} en gob.pe que no {'está' if n == 1 else 'están'} en el Directorio",
                pegado=nv.yaml_de(r["nuevos"], [x for x in arbol if x["id"] != inst.id], fuente, inst.id)))
        elif ya.estado != "descartado":
            ya.estado = "nuevo"
    await sesion.flush()
    return {"pagina": fuente, "publicados": len(oficiales), "nuevos": len(r["nuevos"]), "comprobados": len(r["comprobados"])}


def cliente_web() -> httpx.AsyncClient:
    return httpx.AsyncClient(timeout=30, follow_redirects=True, headers={"User-Agent": "Mozilla/5.0 (compatible; directorio-institucional)"})


CADA_DIAS, POR_VEZ, PAUSA = 14, 10, 20      # ~110 páginas: diez al día, cada una cada dos semanas


async def buscar_novedades(sesion: AsyncSession, por_vez: int = POR_VEZ, pausa: float = PAUSA) -> str:
    """La vuelta del día, en las fuentes encendidas. Devuelve qué encontró, en una frase."""
    ajuste, hoy, partes = await leer_ajuste(sesion), date.today(), []
    leido = ajuste["leido_hasta"]
    if ajuste["elperuano"]:
        # La primera vez, un mes atrás; el último día se relee por si llegó otra edición.
        desde = date.fromisoformat(leido) if leido else hoy - timedelta(days=30)
        n = await buscar_en_el_peruano(sesion, max(desde, hoy - timedelta(days=90)), hoy)
        partes.append(f"El Peruano: {n} {'nueva' if n == 1 else 'nuevas'}")
        leido = hoy.isoformat()
        await sesion.commit()
    if ajuste["gobpe"]:
        vistas = {i: d for i, d in await sesion.execute(
            select(SeguimientoDeDato.institucion_id, SeguimientoDeDato.revisado_en).where(SeguimientoDeDato.clave == "gobpe"))}
        con_pagina = {i.id: vistas.get(i.id) for i in await sesion.scalars(
            select(Institucion).where(Institucion.activo.is_(True), Institucion.url_oficial.ilike("%gob.pe/%")))
            if av.es_entidad({"tipo": i.tipo, "parent_id": i.parent_id, "categoria": i.categoria}) and nv.pagina_de(i.url_oficial)}
        nuevos = fallas = leidas = 0
        async with cliente_web() as cliente:
            for k, inst_id in enumerate(nv.toca_revisar(con_pagina, hoy, CADA_DIAS, por_vez)):
                if k:
                    await asyncio.sleep(pausa)
                try:
                    inst = await sesion.get(Institucion, inst_id)
                    nuevos += (await buscar_en_gobpe(sesion, inst, cliente))["nuevos"]
                    await sesion.commit()
                    leidas += 1
                except (httpx.HTTPError, ValueError):
                    await sesion.rollback()
                    fallas += 1
                    if fallas >= 3:      # el portal no quiere o está caído: mañana será
                        break
        partes.append(f"gob.pe: {leidas} páginas, {nuevos} {'persona nueva' if nuevos == 1 else 'personas nuevas'}" + (f", {fallas} sin respuesta" if fallas else ""))
    frase = ". ".join(partes) or "Las dos fuentes están apagadas"
    await guardar_ajuste(sesion, {"leido_hasta": leido, "ultima": datetime.now().isoformat(timespec="minutes"), "resultado": frase})
    await sesion.commit()
    return frase


async def bucle() -> None:
    """Una vez al día, desde las siete (El Peruano ya salió y Yachay ya lo leyó). Un fallo no detiene la vuelta ni la API."""
    from app.db import SesionAsincrona

    while True:
        await asyncio.sleep(1800)
        ahora = datetime.now()
        if ahora.hour < 7:
            continue
        try:
            async with SesionAsincrona() as sesion:
                ajuste = await leer_ajuste(sesion)
                if ajuste["ultima"][:10] == ahora.date().isoformat() or not (ajuste["elperuano"] or ajuste["gobpe"]):
                    continue
                registro.info("Novedades del Directorio: %s", await buscar_novedades(sesion))
        except Exception:  # noqa: BLE001
            registro.exception("Novedades del Directorio")


