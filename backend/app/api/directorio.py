"""Router del directorio institucional: instituciones, personas y enlaces.

Lecturas (buscar/listar/sugerencias) para cualquier usuario autenticado (las
usa el autocompletado del formulario). Crear y editar TAMBIÉN para cualquier
usuario: el flujo pedido es actualizar el dato (p. ej. cambió un ministro)
desde el propio formulario, sin pasar por una sección administrativa; cada
escritura queda en la bitácora. Desactivar (DELETE) e importar siguen siendo
SOLO administrador — la protección real está aquí, no en ocultar la UI.

Un script de carga entra con un TOKEN DE CARGA en vez de usuario y clave (2026-10-28,
seguridad.py::usuario_o_carga): vale solo aquí, con los permisos de quien lo generó.
"""

import time
import hashlib
import re
from contextlib import contextmanager
from typing import Annotated, Literal
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.archivos import enviar_archivo
from app.config import config, raiz_documentos
from app.db import obtener_sesion
from app.modelos import Ajuste, ContactoDestacado, ContactoFavorito, Credencial, Enlace, Institucion, Persona, Usuario, VisitaContacto
from app.seguridad import administrador_o_carga, usuario_o_carga
from app.servicios.eventos_bandeja import anotar_bitacora
from app.servicios import cargo_unico
from app.servicios import contactos as svc_contactos
from app.servicios import lista_contactos as svc_lista
from app.servicios import directorio as svc
from app.servicios import visitas as svc_visitas
from app.servicios import repetidos as svc_repetidos
from app.servicios import unidas as svc_unidas
from app.servicios import ubigeo as svc_ubigeo
from app.servicios import mesas_partes as mp
from app.servicios import contactos_telefono as svc_contactos_telefono

router = APIRouter(prefix="/api/directorio", tags=["directorio"])


# ------------------------------ modelos de entrada -------------------

class ProcedenciaDato(BaseModel):
    """De dónde salió un dato de la institución y cuándo (2026-10-28): `campo` es el nombre del dato (`direccion`,
    `telefono`, `email`, `url_mesa_partes`, `email_mesa_partes`, `horario`, `titular`…), `url` la fuente, `fecha` la de
    la consulta (AAAA-MM-DD) y `confirmar` si falta confirmarlo."""
    campo: str = Field(min_length=1, max_length=40)
    url: str = Field(default="", max_length=1000)
    fecha: str = Field(default="", max_length=20)
    confirmar: bool = False


class PendientesInstitucion(BaseModel):
    """Lo que falta y lo que está por confirmar en la institución (2026-10-28): nombres de campos y una nota."""
    falta: list[str] = Field(default_factory=list, max_length=40)
    confirmar: list[str] = Field(default_factory=list, max_length=40)
    nota: str = Field(default="", max_length=1000)


class InstitucionEntrada(BaseModel):
    nombre: str
    siglas: str = ""
    tipo: str = "otro"
    sector: str = ""
    nivel_gobierno: str = ""
    parent_id: int | None = None
    region: str = ""
    url_oficial: str = ""
    url_mesa_partes: str = ""
    email: str = ""
    telefono: str = ""
    direccion: str = ""
    ruc: str = ""
    activo: bool = True
    notas: str = ""
    categoria: str = ""
    orden: int = 0
    fuente: str = ""
    url_fuente: str = ""
    fecha_consulta: str = ""
    norma: str = ""
    # Lugar por ubigeo (2026-10-27, servicios/ubigeo.py): departamento → provincia → distrito del catálogo INEI y el centro
    # poblado si aplica (la dirección exacta sigue en `direccion`). None = no se tocan: un cliente que no los conoce no los borra.
    departamento: str | None = None
    provincia: str | None = None
    distrito: str | None = None
    centro_poblado: str | None = None
    # El directorio completo de las entidades (2026-10-28). None = no se tocan, como los de lugar: un cliente que no los
    # conoce (la web vieja, una carga anterior) no los borra. `procedencia` reemplaza la lista entera; `pendientes`, el
    # objeto entero ({} los limpia).
    horario: str | None = Field(default=None, max_length=200)
    email_mesa_partes: str | None = Field(default=None, max_length=200)
    procedencia: list[ProcedenciaDato] | None = Field(default=None, max_length=80)
    pendientes: PendientesInstitucion | None = None


# Los campos de lugar de la institución se aplican aparte (`svc_ubigeo.aplicar`), nunca con `model_dump` directo; los
# del directorio completo, por `_aplicar_completos` (solo si vienen).
_LUGAR_INST = {"departamento", "provincia", "distrito", "centro_poblado"}
_COMPLETOS_INST = {"horario", "email_mesa_partes", "procedencia", "pendientes"}


def _aplicar_completos(inst: Institucion, datos: InstitucionEntrada) -> None:
    if datos.horario is not None:
        inst.horario = _limpio(datos.horario, 200)
    if datos.email_mesa_partes is not None:
        inst.email_mesa_partes = _limpio(datos.email_mesa_partes, 200).lower()
    if datos.procedencia is not None:
        inst.procedencia = [{"campo": _limpio(d.campo, 40), "url": d.url.strip(), "fecha": _limpio(d.fecha, 20), "confirmar": d.confirmar}
                            for d in datos.procedencia]
    if datos.pendientes is not None:
        limpios = lambda xs: list(dict.fromkeys(_limpio(x, 40) for x in xs if x and x.strip()))  # noqa: E731
        inst.pendientes = {k: v for k, v in {"falta": limpios(datos.pendientes.falta), "confirmar": limpios(datos.pendientes.confirmar),
                                             "nota": _limpio(datos.pendientes.nota, 1000)}.items() if v}


# La ficha de una persona y su validación viven en el servicio (2026-11-12): la web y «directorio.v1» validan igual.
PersonaEntrada = svc.PersonaEntrada


@contextmanager
def _como_http():
    """Los rechazos del servicio, como respuestas: CargoOcupado → 409 con quiénes lo ocupan, CampoDeCuenta → 409, PermissionError → 403, LookupError → 404,
    ValueError → 422 (con el mismo texto)."""
    try:
        yield
    except svc.CargoOcupado as e:
        raise HTTPException(409, {"codigo": "cargo_ocupado", "mensaje": str(e), "cargo": e.cargo, "ocupantes": e.ocupantes})
    except svc.CampoDeCuenta as e:
        raise HTTPException(409, str(e))
    except PermissionError as e:
        raise HTTPException(403, str(e))
    except LookupError as e:
        raise HTTPException(404, str(e))
    except ValueError as e:
        raise HTTPException(422, str(e))


def _limpio(texto: str | None, largo: int) -> str:
    return re.sub(r"\s+", " ", texto or "").strip()[:largo]


class EnlaceEntrada(BaseModel):
    tipo: str = "otro"
    url: str
    etiqueta: str = ""


# ------------------------------ estado / import ----------------------

@router.get("/estado")
async def estado(
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    """Conteos del directorio (para la cabecera de la página)."""
    n_inst = (await sesion.execute(select(func.count()).select_from(Institucion))).scalar()
    n_pers = (await sesion.execute(select(func.count()).select_from(Persona))).scalar()
    por_tipo = dict(
        (
            await sesion.execute(
                select(Institucion.tipo, func.count())
                .where(Institucion.activo.is_(True))
                .group_by(Institucion.tipo)
            )
        ).all()
    )
    return {"instituciones": n_inst, "personas": n_pers, "por_tipo": por_tipo}


@router.get("/sugerencias")
async def sugerencias(
    q: str = "",
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    """Autocompletado del formulario: personas (con el nombre de su
    institución) + instituciones que casan con `q`, en UNA llamada."""
    personas = await svc.buscar_personas(sesion, q, limite=8)
    inst_ids = {p.institucion_id for p in personas if p.institucion_id}
    nombres: dict[int, str] = {}
    siglas: dict[int, str] = {}
    if inst_ids:
        filas = (
            await sesion.execute(
                select(Institucion.id, Institucion.nombre, Institucion.siglas)
                .where(Institucion.id.in_(inst_ids))
            )
        ).all()
        nombres = {i: n for i, n, _ in filas}
        siglas = {i: s for i, _, s in filas}
    instituciones = await svc.buscar_instituciones(sesion, q, limite=8)
    return {
        "personas": [
            {
                **svc.resumen_persona(p),
                "institucion_nombre": nombres.get(p.institucion_id or 0, ""),
                "institucion_siglas": siglas.get(p.institucion_id or 0, ""),
            }
            for p in personas
        ],
        "instituciones": [svc.resumen_inst(i) for i in instituciones],
    }


@router.post("/importar")
async def importar(
    usuario: Usuario = Depends(administrador_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    """Siembra/actualiza el directorio desde la carpeta de marcadores
    (`config.bookmarks_ruta`). Idempotente. SOLO administrador."""
    res = await svc.importar(sesion, Path(config.bookmarks_ruta))
    await anotar_bitacora(
        sesion, usuario, "directorio",
        f"Importación del directorio desde marcadores: "
        f"+{res['instituciones']} instituciones, {res['actualizadas']} actualizadas, "
        f"+{res['personas']} personas, +{res['enlaces']} enlaces",
    )
    await sesion.commit()
    return res


# ------------------------------ organigramas -------------------------

class NodoOrganigrama(BaseModel):
    """Un órgano/unidad del organigrama oficial, con sus dependencias."""
    nombre: str
    siglas: str = ""
    tipo: str = "organo"
    # alta_direccion | organo_linea | organo_apoyo | organo_asesoramiento |
    # organo_control | organo_resolutivo | organo_desconcentrado |
    # unidad_organica | programa | proyecto | adscrito | comision
    categoria: str = ""
    hijos: list["NodoOrganigrama"] = Field(default_factory=list)


NodoOrganigrama.model_rebuild()


class OrganigramaEntrada(BaseModel):
    """Carga del organigrama OFICIAL de una institución como árbol JSON, con
    su procedencia (fuente/URL/fecha/norma). Idempotente: upsert por nombre
    bajo cada padre; `reemplazar=True` desactiva los sub-órganos previos
    (origen 'organigrama') que ya no figuren — actualización de estructura."""
    fuente: str = ""
    url_fuente: str = ""
    fecha_consulta: str = ""
    norma: str = ""
    reemplazar: bool = False
    nodos: list[NodoOrganigrama] = Field(default_factory=list)


@router.post("/instituciones/{inst_id}/organigrama")
async def cargar_organigrama(
    inst_id: int,
    datos: OrganigramaEntrada,
    usuario: Usuario = Depends(administrador_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    raiz = await sesion.get(Institucion, inst_id)
    if raiz is None:
        raise HTTPException(404, "La institución no existe.")
    res = {"creados": 0, "actualizados": 0, "desactivados": 0}

    async def hijos_activos(padre_id: int) -> list[Institucion]:
        return list(
            (
                await sesion.execute(
                    select(Institucion).where(
                        Institucion.parent_id == padre_id,
                        Institucion.activo.is_(True),
                    )
                )
            ).scalars().all()
        )

    async def desactivar_no_mencionados(padre_id: int, nombres: set[str]) -> None:
        for h in await hijos_activos(padre_id):
            # Solo se desactiva lo que NACIÓ de un organigrama: lo agregado a
            # mano (import/manual) no se toca aunque no figure en el árbol.
            if h.nombre.strip().lower() not in nombres and h.origen == "organigrama":
                h.activo = False
                res["desactivados"] += 1

    async def upsert(nodo: NodoOrganigrama, padre_id: int, orden: int) -> None:
        existente = (
            await sesion.execute(
                select(Institucion).where(
                    Institucion.parent_id == padre_id,
                    func.lower(Institucion.nombre) == nodo.nombre.strip().lower(),
                )
            )
        ).scalars().first()
        if existente is None:
            existente = Institucion(
                nombre=nodo.nombre.strip(),
                parent_id=padre_id,
                origen="organigrama",
                nivel_gobierno=raiz.nivel_gobierno,
                region=raiz.region,
                departamento=raiz.departamento, provincia=raiz.provincia, distrito=raiz.distrito, ubigeo=raiz.ubigeo,
            )
            sesion.add(existente)
            res["creados"] += 1
        else:
            res["actualizados"] += 1
        existente.siglas = nodo.siglas or existente.siglas
        existente.tipo = nodo.tipo or existente.tipo
        existente.categoria = nodo.categoria or existente.categoria
        existente.orden = orden
        existente.activo = True
        existente.fuente = datos.fuente or existente.fuente
        existente.url_fuente = datos.url_fuente or existente.url_fuente
        existente.fecha_consulta = datos.fecha_consulta or existente.fecha_consulta
        existente.norma = datos.norma or existente.norma
        await sesion.flush()
        if datos.reemplazar:
            await desactivar_no_mencionados(
                existente.id, {h.nombre.strip().lower() for h in nodo.hijos}
            )
        for k, h in enumerate(nodo.hijos):
            await upsert(h, existente.id, k)

    if datos.reemplazar:
        await desactivar_no_mencionados(
            raiz.id, {n.nombre.strip().lower() for n in datos.nodos}
        )
    for k, n in enumerate(datos.nodos):
        await upsert(n, raiz.id, k)
    # La procedencia también queda registrada en la raíz.
    raiz.fuente = datos.fuente or raiz.fuente
    raiz.url_fuente = datos.url_fuente or raiz.url_fuente
    raiz.fecha_consulta = datos.fecha_consulta or raiz.fecha_consulta
    raiz.norma = datos.norma or raiz.norma
    await anotar_bitacora(
        sesion, usuario, "directorio",
        f"Organigrama de «{raiz.nombre}»: {res['creados']} nuevos, "
        f"{res['actualizados']} actualizados, {res['desactivados']} desactivados"
        + (f" · fuente: {datos.fuente}" if datos.fuente else ""),
    )
    await sesion.commit()
    return res


# ------------------------------ ubigeos ------------------------------

@router.get("/ubigeos")
async def ubigeos(usuario: Usuario = Depends(usuario_o_carga)) -> Response:
    """El catálogo de ubigeos para los selectores de lugar (2026-10-27): `defecto` (el distrito que se propone) y los
    departamentos con sus provincias y distritos (`codigo`, `nombre`). Es el mismo para todos y pesa ~110 KB: el
    navegador lo guarda un día (`Cache-Control`) y la web lo pide una vez por sesión."""
    cuerpo = svc_ubigeo.arbol_json()
    etiqueta = f'"{hashlib.sha1(cuerpo.encode("utf-8")).hexdigest()[:16]}"'
    return Response(content=cuerpo, media_type="application/json",
                    headers={"Cache-Control": "private, max-age=86400", "ETag": etiqueta})


# Lo más que se lista o se descarga de una vez. Con los directorios del Congreso (2026-12-21) las personas pasan de 5000,
# que era el tope: la página habría dejado de mostrar el final del alfabeto sin avisar.
MAX_LISTADO = 20_000


# ------------------------------ instituciones ------------------------

@router.get("/instituciones")
async def listar_instituciones(
    q: str = "",
    inactivos: bool = False,
    limite: int = 50,
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> list[dict]:
    """`limite` alto (hasta MAX_LISTADO) lo usa la página Directorio para cargar el
    árbol de jerarquía COMPLETO y los selectores de institución padre — con los
    organigramas oficiales el directorio pasa de varios miles de dependencias."""
    filas = await svc.buscar_instituciones(
        sesion, q, incluir_inactivos=inactivos, limite=max(1, min(MAX_LISTADO, limite))
    )
    return [svc.resumen_inst(i) for i in filas]


@router.post("/instituciones")
async def crear_institucion(
    datos: InstitucionEntrada,
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    if not datos.nombre.strip():
        raise HTTPException(422, "El nombre es obligatorio.")
    # Sin duplicados (2026-11-12: tres «MINSA AYACUCHO» y dos SUNARP Ayacucho): el mismo nombre devuelve la que ya está, y
    # una entidad suelta no toma las siglas de otra que no es de su familia (competiría con ella al reconocer remitentes).
    activas = list((await sesion.execute(select(Institucion).where(Institucion.activo.is_(True)))).scalars())
    igual = svc.misma_institucion(datos.nombre, datos.parent_id, [(i.id, i.nombre, i.parent_id) for i in activas])
    if igual is not None:
        return {**svc.resumen_inst(next(i for i in activas if i.id == igual)), "existente": True}
    if datos.siglas and not datos.parent_id and svc.siglas_ajenas(datos.siglas, [(i.id, i.siglas or "") for i in activas]):
        datos.notas = (datos.notas + " " if datos.notas else "") + f"Siglas escritas: {datos.siglas} (son de otra entidad del directorio)."
        datos.siglas = ""
    inst = Institucion(origen="manual", **datos.model_dump(exclude=_LUGAR_INST | _COMPLETOS_INST))
    svc_ubigeo.aplicar(inst, datos)
    _aplicar_completos(inst, datos)
    sesion.add(inst)
    await sesion.flush()
    await anotar_bitacora(
        sesion, usuario, "directorio",
        f"Agregó al directorio la institución «{inst.nombre}»",
    )
    await sesion.commit()
    return svc.resumen_inst(inst)


@router.put("/instituciones/{inst_id}")
async def editar_institucion(
    inst_id: int,
    datos: InstitucionEntrada,
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    inst = await sesion.get(Institucion, inst_id)
    if inst is None:
        raise HTTPException(404, "La institución no existe.")
    for campo, valor in datos.model_dump(exclude=_LUGAR_INST | _COMPLETOS_INST).items():
        setattr(inst, campo, valor)
    svc_ubigeo.aplicar(inst, datos)
    _aplicar_completos(inst, datos)
    await anotar_bitacora(
        sesion, usuario, "directorio",
        f"Actualizó en el directorio la institución «{inst.nombre}»",
    )
    await sesion.commit()
    return svc.resumen_inst(inst)


@router.delete("/instituciones/{inst_id}")
async def desactivar_institucion(
    inst_id: int,
    usuario: Usuario = Depends(administrador_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    """Desactiva (no borra) — deja de sugerirse pero se conserva el histórico."""
    inst = await sesion.get(Institucion, inst_id)
    if inst is None:
        raise HTTPException(404, "La institución no existe.")
    inst.activo = False
    await sesion.commit()
    return {"ok": True}


class UnirInstitucionesEntrada(BaseModel):
    otras: list[int] = Field(min_length=1, max_length=20)
    simular: bool = True


@router.post("/instituciones/{inst_id}/unir")
async def unir_instituciones(
    inst_id: int,
    datos: UnirInstitucionesEntrada,
    usuario: Usuario = Depends(administrador_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    """Une las `otras` (duplicados) a esta institución sin perder un vínculo (2026-11-12, Edison: «fusiónalos sin perder
    vínculos»): le pasa sus personas, sus dependencias, sus enlaces (sin repetir la misma dirección), sus credenciales y los
    recibidos y casos de la Mesa de Partes que las nombran; completa lo que le falta (`fusion_institucion`) y deja las otras
    inactivas con la nota «Unida a …». No borra nada. Con `simular` (por omisión) solo dice qué cambiaría."""
    inst = await sesion.get(Institucion, inst_id)
    if inst is None or not inst.activo:
        raise HTTPException(404, "La institución no existe.")
    # Solo las activas: una ya unida no se vuelve a unir (la segunda pasada no cambia nada).
    otras = [o for o in [await sesion.get(Institucion, i) for i in dict.fromkeys(datos.otras) if i != inst_id] if o is not None and o.activo]
    if not otras:
        raise HTTPException(422, "Elija al menos otra institución activa para unir.")
    ids = [o.id for o in otras]
    superiores = await svc.ancestros_de(sesion, inst_id)
    if any(i in superiores for i in ids):
        raise HTTPException(409, "Una de las otras es superior de esta: una la dependencia a su entidad, no al revés.")
    personas = list((await sesion.execute(select(Persona).where(Persona.institucion_id.in_(ids)))).scalars())
    hijas = list((await sesion.execute(select(Institucion).where(Institucion.parent_id.in_(ids)))).scalars())
    urls = set((await sesion.execute(select(Enlace.url).where(Enlace.institucion_id == inst_id))).scalars())
    enlaces = list((await sesion.execute(select(Enlace).where(Enlace.institucion_id.in_(ids)))).scalars())
    credenciales = list((await sesion.execute(select(Credencial).where(Credencial.institucion_id.in_(ids)))).scalars())
    cambios = svc.fusion_institucion(svc.ficha_institucion(inst), [svc.ficha_institucion(o) for o in otras])
    recibidos = None
    from tiqsi.modulo import opcional
    mesa = opcional("recibidos.v1")
    resumen = {"institucion": svc.resumen_inst(inst), "unidas": ids, "personas": [p.id for p in personas],
               "dependencias": [h.id for h in hijas], "enlaces": len(enlaces), "credenciales": len(credenciales),
               "completado": sorted(cambios), "simulado": datos.simular}
    if datos.simular:
        if mesa is not None and hasattr(mesa, "institucion_unida"):
            resumen["recibidos"] = await mesa.institucion_unida(ids, inst_id, simular=True)
        return resumen
    for p in personas:
        p.institucion_id = inst_id
    for h in hijas:
        h.parent_id = inst_id
    for e in enlaces:
        if e.url in urls:
            await sesion.delete(e)
        else:
            e.institucion_id = inst_id
            urls.add(e.url)
    for c in credenciales:
        c.institucion_id = inst_id
    for campo, valor in cambios.items():
        setattr(inst, campo, valor)
    for o in otras:
        o.activo = False
        o.notas = f"Unida a «{inst.nombre}» (#{inst_id}). " + (o.notas or "")
    await anotar_bitacora(sesion, usuario, "directorio",
                          f"Unió en «{inst.nombre}» (#{inst_id}) las instituciones repetidas {', '.join(f'#{i}' for i in ids)}")
    # Los módulos que guardan el número de una institución lo pasan a esta (2026-11-12, servicios/unidas.py): sale tras el
    # commit y, si un módulo está caído, se le reintenta. La Mesa de Partes, además, se pone al día aquí abajo.
    await svc_unidas.avisar(sesion, "institucion", ids, inst_id)
    await sesion.commit()
    if mesa is not None and hasattr(mesa, "institucion_unida"):
        recibidos = await mesa.institucion_unida(ids, inst_id, simular=False)
    return {**resumen, "institucion": svc.resumen_inst(inst), "recibidos": recibidos}


class OrdenarEntrada(BaseModel):
    simular: bool = True
    # Solo estas (las que la persona dejó marcadas en la simulación); vacío = todas las seguras. Lo dudoso nunca se aplica.
    ids: list[int] = Field(default_factory=list, max_length=200)


@router.post("/instituciones/ordenar")
async def ordenar_instituciones(
    datos: OrdenarEntrada,
    usuario: Usuario = Depends(administrador_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    """Las instituciones sueltas en la raíz, bajo su entidad (2026-11-14, servicios/jerarquia_directorio.py): cuelga cada
    oficina de su entidad reconocida sin duda y une la que ya estaba cargada bajo ella (con `unir_instituciones`, que pasa
    personas, dependencias, enlaces y recibidos sin borrar nada). Con `simular` (por omisión) solo dice qué cambiaría; lo
    dudoso se lista y no se aplica. La propuesta se recalcula aquí: nunca se aplica una lista que mande la web."""
    from app.servicios import jerarquia_directorio as jer

    async def leer() -> list[dict]:
        n_personas = dict((await sesion.execute(
            select(Persona.institucion_id, func.count()).where(Persona.activo.is_(True), Persona.institucion_id.is_not(None))
            .group_by(Persona.institucion_id))).all())
        insts = list((await sesion.execute(select(Institucion))).scalars())
        n_hijas: dict[int, int] = {}
        for i in insts:
            if i.parent_id and i.activo:
                n_hijas[i.parent_id] = n_hijas.get(i.parent_id, 0) + 1
        return [{"id": i.id, "nombre": i.nombre, "siglas": i.siglas or "", "parent_id": i.parent_id, "activo": i.activo,
                 "n_personas": n_personas.get(i.id, 0), "n_hijas": n_hijas.get(i.id, 0)} for i in insts]

    prop = jer.propuesta(await leer())
    elegidas = set(datos.ids)
    if elegidas:
        prop = {**prop, "colgar": [c for c in prop["colgar"] if c["id"] in elegidas],
                "unir": [u for u in prop["unir"] if u["id"] in elegidas]}
        prop["por_cambiar"] = len(prop["colgar"]) + len(prop["unir"])
    if datos.simular:
        return {**prop, "simulado": True}
    for c in prop["colgar"]:
        inst = await sesion.get(Institucion, c["id"])
        if inst is None or not inst.activo or inst.parent_id:
            continue
        inst.parent_id = c["a"]["id"]
        inst.notas = f"Colgada de «{c['a']['nombre']}» (#{c['a']['id']}) al ordenar el Directorio. " + (inst.notas or "")
    if prop["colgar"]:
        await anotar_bitacora(sesion, usuario, "directorio",
                              "Ordenó el Directorio: colgó de su entidad " + ", ".join(f"#{c['id']}" for c in prop["colgar"]))
        await sesion.commit()
    por_destino: dict[int, list[int]] = {}
    for u in prop["unir"]:
        por_destino.setdefault(u["en"]["id"], []).append(u["id"])
    for destino, otras in por_destino.items():
        await unir_instituciones(destino, UnirInstitucionesEntrada(otras=otras, simular=False), usuario, sesion)
    despues = jer.propuesta(await leer())
    return {**prop, "simulado": False, "quedan_por_cambiar": despues["por_cambiar"], "dudosos": despues["dudosos"]}


# ------------------------------ personas -----------------------------

@router.get("/personas")
async def listar_personas(
    q: str = "",
    institucion_id: int | None = None,
    inactivos: bool = False,
    limite: int = 50,
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> list[dict]:
    """`limite` alto (hasta MAX_LISTADO) lo usa la página Directorio para ver a TODAS las
    personas y medir qué datos faltan; el autocompletado sigue con 50."""
    if institucion_id is not None:
        consulta = select(Persona).where(Persona.institucion_id == institucion_id)
        if not inactivos:
            consulta = consulta.where(Persona.activo.is_(True))
        filas = list((await sesion.execute(consulta.order_by(Persona.nombre))).scalars().all())
    else:
        filas = await svc.buscar_personas(sesion, q, incluir_inactivos=inactivos, limite=max(1, min(MAX_LISTADO, limite)))
    return await _con_cuenta_y_favorito(sesion, usuario, [svc.resumen_persona(p) for p in filas])


async def _con_cuenta_y_favorito(sesion: AsyncSession, usuario: Usuario, filas: list[dict]) -> list[dict]:
    """Añade a cada persona `usuario_id` (si tiene cuenta en Qillqa: Mensaje en el chat y su ficha
    se cambia en Mi perfil) y `favorito` (de quien mira)."""
    ids = [f["id"] for f in filas]
    if not ids:
        return filas
    cuentas = dict((await sesion.execute(
        select(Usuario.persona_id, Usuario.id).where(Usuario.persona_id.in_(ids), Usuario.rol != "invitado")
    )).all())
    favoritos = set((await sesion.execute(
        select(ContactoFavorito.persona_id).where(ContactoFavorito.usuario_id == usuario.id, ContactoFavorito.persona_id.in_(ids))
    )).scalars())
    destacados = set((await sesion.execute(
        select(ContactoDestacado.persona_id).where(ContactoDestacado.usuario_id == usuario.id, ContactoDestacado.persona_id.in_(ids))
    )).scalars())
    # Las visitas a la entidad (2026-10-22): cuántas y la última, para el filtro «Visitas» y el orden por visita.
    visitas = {pid: (n, ultima) for pid, n, ultima in (await sesion.execute(
        select(VisitaContacto.persona_id, func.count(), func.max(VisitaContacto.fecha))
        .where(VisitaContacto.persona_id.in_(ids)).group_by(VisitaContacto.persona_id)
    )).all()}
    for f in filas:
        f["usuario_id"] = cuentas.get(f["id"])
        f["favorito"] = f["id"] in favoritos
        f["destacado"] = f["id"] in destacados
        n, ultima = visitas.get(f["id"], (0, ""))
        f["visitas"] = n
        f["ultima_visita"] = ultima
    return filas


@router.post("/personas")
async def crear_persona(
    datos: PersonaEntrada,
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
    releva: Annotated[list[int] | None, Query()] = None,
    otro_puesto: bool = False,
) -> dict:
    """Agrega una persona. Si su cargo ya lo ocupa otra, 409 `cargo_ocupado`: se repite con `releva=<n.º>` (quien estaba
    pasa al historial) o con `otro_puesto=true` (son dos puestos distintos)."""
    with _como_http():
        p = await svc.crear_persona(sesion, datos, usuario, releva=releva, otro_puesto=otro_puesto)
    await sesion.commit()
    await sesion.refresh(p)
    return svc.resumen_persona(p)


@router.put("/personas/{persona_id}")
async def editar_persona(
    persona_id: int,
    datos: PersonaEntrada,
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
    releva: Annotated[list[int] | None, Query()] = None,
    otro_puesto: bool = False,
) -> dict:
    """Reemplaza la ficha entera (lo que no viaja queda vacío; lo opcional en None no se toca). El chat edita en parcial
    por «directorio.v1».editar_persona. Si pasa a un cargo ocupado, 409 `cargo_ocupado`, como al crear."""
    with _como_http():
        p = await svc.editar_persona(sesion, persona_id, datos, usuario, releva=releva, otro_puesto=otro_puesto)
    await sesion.commit()
    await sesion.refresh(p)   # la fecha de actualización la pone la base
    return svc.resumen_persona(p)


@router.post("/personas/{persona_id}/relevo")
async def relevar_persona(
    persona_id: int,
    datos: svc.RelevoEntrada,
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    """Relevo de personal: entra otra persona al puesto (sus datos; los del puesto se heredan) y la ficha anterior
    queda inactiva con su historia. Devuelve la ficha nueva y el número de la anterior."""
    with _como_http():
        nueva, anterior = await svc.relevar(sesion, persona_id, datos, usuario)
    await sesion.commit()
    await sesion.refresh(nueva)
    return {"persona": svc.resumen_persona(nueva), "anterior_id": anterior.id}


@router.delete("/personas/{persona_id}")
async def desactivar_persona(
    persona_id: int,
    usuario: Usuario = Depends(administrador_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    p = await sesion.get(Persona, persona_id)
    if p is None:
        raise HTTPException(404, "La persona no existe.")
    antes = svc.resumen_persona(p)
    p.activo = False
    await svc.anotar_cambios(sesion, usuario, p, antes)
    await sesion.commit()
    return {"ok": True}


# ------------------------------ documentos de una ficha (2026-11-14) ------------------------------
# Edison: «busqué en Contactos y la ficha del contacto no mostraba documentos». Lo enviado es de Gestión documental
# («documentos.v1».de_destinatario: destinatario o copia, por el número de la ficha, el vínculo a mano o el nombre) y lo
# recibido, de la Mesa de Partes («recibidos.v1».todas, por el remitente reconocido). Sin uno de los módulos, su lista
# sale vacía y `modulos` lo dice.

LIMITE_DOCUMENTOS_FICHA = 200


async def _documentos_de_ficha(usuario: Usuario, persona: dict | None = None, institucion: dict | None = None) -> dict:
    from tiqsi.modulo import opcional

    _sin_invitado(usuario)
    documentos, mesa = opcional("documentos.v1"), opcional("recibidos.v1")
    enviados = {"total": 0, "documentos": []}
    if documentos is not None and hasattr(documentos, "de_destinatario"):
        enviados = await documentos.de_destinatario(persona=persona, institucion=institucion, usuario_id=usuario.id,
                                                    limite=LIMITE_DOCUMENTOS_FICHA)
    recibidos: list[dict] = []
    if mesa is not None:
        recibidos = svc.recibidos_de(await mesa.todas(), persona_id=(persona or {}).get("id"),
                                     institucion_id=(institucion or {}).get("id"))
    return {"enviados": enviados, "recibidos": {"total": len(recibidos), "documentos": recibidos[:LIMITE_DOCUMENTOS_FICHA]},
            "modulos": {"documentos": documentos is not None, "recibidos": mesa is not None}}


@router.get("/personas/{persona_id}/cambios")
async def cambios_de_persona(
    persona_id: int,
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    """El historial de cambios de la ficha, del más nuevo al más viejo: {creado_en, actualizado_en, cambios: [{en, por,
    campos: [{campo, etiqueta, antes, despues}]}]}. La institución va por su nombre."""
    from app.modelos import PersonaCambio

    _sin_invitado(usuario)
    p = await _persona(sesion, persona_id)
    filas = (await sesion.execute(select(PersonaCambio).where(PersonaCambio.persona_id == p.id)
                                  .order_by(PersonaCambio.en.desc(), PersonaCambio.id.desc()).limit(200))).scalars().all()
    ids = {v for f in filas for v in (f.cambios or {}).get("institucion_id", []) if isinstance(v, int)}
    nombres = dict((await sesion.execute(select(Institucion.id, Institucion.nombre).where(Institucion.id.in_(ids)))).all()) if ids else {}

    def valor(campo: str, v):
        if campo == "institucion_id":
            return nombres.get(v, "") if v else ""
        if campo == "activo":
            return "Sí" if v else "No"
        if isinstance(v, list):
            return ", ".join(str(x) for x in v)
        return "" if v is None else str(v)

    return {
        "creado_en": p.creado_en.isoformat() if p.creado_en else None,
        "actualizado_en": p.actualizado_en.isoformat() if p.actualizado_en else None,
        "cambios": [{"en": f.en.isoformat() if f.en else None, "por": f.por_nombre or "",
                     "campos": [{"campo": c, "etiqueta": svc.CAMPOS_HISTORIAL.get(c, c), "antes": valor(c, a), "despues": valor(c, d)}
                                for c, (a, d) in (f.cambios or {}).items()]} for f in filas],
    }


_TRATO_RECIENTE: dict[int, tuple[float, dict]] = {}


@router.get("/trato")
async def trato_de_contactos(
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    """Con qué contactos hay documentos (2026-12-13, el indicador de la lista): {"enviados": {persona_id: n},
    "recibidos": {persona_id: n}, "detalle": {persona_id: {n, por_enviar, enviados, respondidos, medios}}}, solo los que
    tienen alguno. Sin el módulo que los guarda, vacío."""
    from tiqsi.modulo import opcional

    _sin_invitado(usuario)
    # Lo mismo para la misma cuenta durante medio minuto: la lista lo pide cada vez que se abre.
    ahora = time.monotonic()
    guardado = _TRATO_RECIENTE.get(usuario.id)
    if guardado and ahora - guardado[0] < 30:
        return guardado[1]
    documentos, mesa = opcional("documentos.v1"), opcional("recibidos.v1")
    enviados: dict = {}
    detalle: dict = {}
    if documentos is not None and hasattr(documentos, "trato_por_persona"):
        personas = [{"id": i, "nombre": n} for i, n in (await sesion.execute(select(Persona.id, Persona.nombre))).all()]
        # De cada contacto: cuántos documentos, cuántos faltan enviar, cuántos tienen respuesta y por qué medios salieron.
        detalle = await documentos.trato_por_persona(personas, usuario_id=usuario.id)
        enviados = {i: r["n"] for i, r in detalle.items()}
    recibidos: dict[int, int] = {}
    if mesa is not None:
        for f in await mesa.todas():
            pid = f.get("remitente_persona_id")
            if pid:
                recibidos[pid] = recibidos.get(pid, 0) + 1
    respuesta = {"enviados": enviados, "recibidos": recibidos, "detalle": detalle}
    _TRATO_RECIENTE[usuario.id] = (ahora, respuesta)
    return respuesta


@router.get("/personas/{persona_id}/documentos")
async def documentos_de_persona(
    persona_id: int,
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    """Lo enviado a este contacto (destinatario o copia) y lo recibido de él: {enviados, recibidos, modulos}."""
    p = await _persona(sesion, persona_id)
    return await _documentos_de_ficha(usuario, persona={"id": p.id, "nombre": p.nombre})


@router.get("/instituciones/{inst_id}/documentos")
async def documentos_de_institucion(
    inst_id: int,
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    """Lo enviado a esta institución (su entidad, el cargo de un destinatario o una copia) y lo recibido de ella."""
    inst = await sesion.get(Institucion, inst_id)
    if inst is None:
        raise HTTPException(404, "La institución no existe.")
    return await _documentos_de_ficha(usuario, institucion={"id": inst.id, "nombre": inst.nombre, "siglas": inst.siglas or ""})


class RellenoEntrada(BaseModel):
    aplicar: bool = False


@router.post("/documentos/rellenar-vinculos")
async def rellenar_vinculos(
    datos: RellenoEntrada,
    usuario: Usuario = Depends(administrador_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    """El número de la ficha del Directorio en los documentos escritos antes de que el formulario lo guardara
    (2026-11-14; «documentos.v1».rellenar_vinculos): solo donde el texto dice sin duda a quién va. SIMULA por omisión
    ({"aplicar": false}); solo el administrador. No cambia el texto, la versión ni la fecha de los documentos."""
    from tiqsi.modulo import opcional

    documentos = opcional("documentos.v1")
    if documentos is None or not hasattr(documentos, "rellenar_vinculos"):
        raise HTTPException(503, "Gestión documental no está activa.")
    personas = [{"id": i, "nombre": n} for i, n in (await sesion.execute(
        select(Persona.id, Persona.nombre).where(Persona.activo.is_(True)))).all()]
    instituciones = [{"id": i, "nombre": n, "siglas": s or ""} for i, n, s in (await sesion.execute(
        select(Institucion.id, Institucion.nombre, Institucion.siglas).where(Institucion.activo.is_(True)))).all()]
    r = await documentos.rellenar_vinculos(personas, instituciones, aplicar=datos.aplicar)
    if datos.aplicar and r.get("documentos"):
        await anotar_bitacora(sesion, usuario, "directorio",
                              f"Puso el número de su ficha del Directorio al destinatario de {r['documentos']} documento(s)")
        await sesion.commit()
    return r


# ------------------------------ enlaces ------------------------------

@router.get("/instituciones/{inst_id}/enlaces")
async def listar_enlaces(
    inst_id: int,
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> list[dict]:
    filas = list(
        (
            await sesion.execute(
                select(Enlace).where(Enlace.institucion_id == inst_id).order_by(Enlace.tipo)
            )
        ).scalars().all()
    )
    return [
        {"id": e.id, "tipo": e.tipo, "url": e.url, "etiqueta": e.etiqueta}
        for e in filas
    ]


@router.post("/instituciones/{inst_id}/enlaces")
async def crear_enlace(
    inst_id: int,
    datos: EnlaceEntrada,
    usuario: Usuario = Depends(administrador_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    if await sesion.get(Institucion, inst_id) is None:
        raise HTTPException(404, "La institución no existe.")
    if not datos.url.strip():
        raise HTTPException(422, "La URL es obligatoria.")
    e = Enlace(institucion_id=inst_id, **datos.model_dump())
    sesion.add(e)
    await sesion.commit()
    return {"id": e.id, "tipo": e.tipo, "url": e.url, "etiqueta": e.etiqueta}


@router.delete("/enlaces/{enlace_id}")
async def eliminar_enlace(
    enlace_id: int,
    usuario: Usuario = Depends(administrador_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    e = await sesion.get(Enlace, enlace_id)
    if e is None:
        raise HTTPException(404, "El enlace no existe.")
    await sesion.delete(e)
    await sesion.commit()
    return {"ok": True}


# ------------------------- mesa de partes del destinatario -------------------------
# (2026-10-06) Desde la redacción: la mesa de partes de cada destinatario a un clic, y
# añadirla ahí mismo si falta; y la lista de las que faltan en todos los documentos.

class DestinosEntrada(BaseModel):
    campos: dict = Field(default_factory=dict)
    # Los destinos ya leídos (2026-11-12): el destinatario y cada copia, [{nombre, cargo, institucion, rol, clave}].
    destinos: list[dict] | None = None


@router.post("/destinos")
async def destinos(
    datos: DestinosEntrada,
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> list[dict]:
    """Los destinatarios de los campos de un documento con su institución y su mesa de partes; con `destinos`, esos (el
    destinatario y cada copia, 2026-11-12)."""
    claves = ("destinatario_nombre", "destinatario_cargo", "destinatario_institucion")
    campos = {k: str(datos.campos.get(k) or "") for k in claves}
    return mp.resolver(campos, await mp.cargar(sesion), datos.destinos)


class MesaEntrada(BaseModel):
    url: str = Field(max_length=1000)


@router.put("/instituciones/{inst_id}/mesa-partes")
async def poner_mesa_partes(
    inst_id: int,
    datos: MesaEntrada,
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    """Solo el enlace de la mesa de partes (sin reenviar la ficha entera)."""
    if usuario.rol == "invitado":
        raise HTTPException(403, "La cuenta de invitado solo puede consultar.")
    url = datos.url.strip()
    if url and not re.match(r"^https?://\S+$", url):
        raise HTTPException(422, "El enlace debe empezar con http:// o https://.")
    inst = await sesion.get(Institucion, inst_id)
    if inst is None:
        raise HTTPException(404, "La institución no existe.")
    inst.url_mesa_partes = url
    await anotar_bitacora(
        sesion, usuario, "directorio",
        f"Puso la mesa de partes de «{inst.nombre}»" if url else f"Quitó la mesa de partes de «{inst.nombre}»",
    )
    await sesion.commit()
    return svc.resumen_inst(inst)


CANALES_RECEPCION = ("", "virtual", "correo", "whatsapp", "presencial", "otro")


class RecepcionEntrada(BaseModel):
    canal: str = ""
    dato: str = Field(default="", max_length=300)
    nota: str = Field(default="", max_length=2000)
    # Con canal «virtual», el enlace de la mesa.
    url: str = Field(default="", max_length=1000)
    # Para registrar de paso una institución que no estaba en el directorio.
    nombre_nuevo: str = Field(default="", max_length=300)


@router.put("/instituciones/{inst_id}/recepcion")
async def poner_recepcion(
    inst_id: int,
    datos: RecepcionEntrada,
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    """Cómo recibe documentos la entidad (mesa virtual, correo, WhatsApp, presencial…), desde
    la ventana de mesa de partes del documento (2026-10-10). `inst_id` 0 + `nombre_nuevo`
    crea la institución."""
    if usuario.rol == "invitado":
        raise HTTPException(403, "La cuenta de invitado solo puede consultar.")
    if datos.canal not in CANALES_RECEPCION:
        raise HTTPException(422, "Canal desconocido.")
    url = datos.url.strip()
    if url and not re.match(r"^https?://\S+$", url):
        raise HTTPException(422, "El enlace debe empezar con http:// o https://.")
    if inst_id == 0:
        if not datos.nombre_nuevo.strip():
            raise HTTPException(422, "Falta el nombre de la institución.")
        inst = Institucion(nombre=datos.nombre_nuevo.strip(), origen="manual")
        sesion.add(inst)
        await sesion.flush()
        await anotar_bitacora(sesion, usuario, "directorio", f"Creó la institución «{inst.nombre}» desde la mesa de partes")
    else:
        inst = await sesion.get(Institucion, inst_id)
        if inst is None:
            raise HTTPException(404, "La institución no existe.")
    inst.recepcion_canal = datos.canal
    inst.recepcion_dato = datos.dato.strip()
    inst.recepcion_nota = datos.nota.strip()
    if datos.canal == "virtual" or url:
        inst.url_mesa_partes = url
    await anotar_bitacora(sesion, usuario, "directorio", f"Puso cómo recibe documentos «{inst.nombre}»: {datos.canal or 'sin dato'}")
    await sesion.commit()
    return svc.resumen_inst(inst)


@router.get("/mesas-faltantes")
async def mesas_faltantes(
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    """De los documentos EXTERNOS (lo interno va por el STD): las instituciones destinatarias SIN
    mesa de partes (con los documentos que van a ellas) y los destinatarios que no se reconocen."""
    from tiqsi.modulo import opcional

    d = await mp.cargar(sesion)
    sin_mesa: dict[int, dict] = {}
    sin_reconocer: dict[str, dict] = {}
    # Los documentos que van fuera del Congreso (lo interno va por el STD, no por mesa de partes; Edison 2026-10-06)
    # son de Gestión documental: por «documentos.v1» (Qillqasqa Q3b, 2026-10-21).
    documentos = opcional("documentos.v1")
    for doc in await documentos.externos() if documentos is not None else ():
        numero = doc["numero"]
        for r in mp.resolver(doc["campos"], d):
            if r["institucion"] is None:
                texto = " · ".join(x for x in (r["destino"]["nombre"], r["destino"]["cargo"], r["destino"]["institucion"]) if x)
                if texto:
                    sin_reconocer.setdefault(texto, {"destino": texto, "documentos": []})["documentos"].append(numero)
            elif not r["mesa_partes"]:
                i = r["institucion"]
                sin_mesa.setdefault(i["id"], {**i, "ruta": r["ruta"], "documentos": []})["documentos"].append(numero)
    orden = lambda x: (-len(x["documentos"]), x.get("nombre") or x.get("destino"))  # noqa: E731
    return {
        "sin_mesa": sorted(sin_mesa.values(), key=orden),
        "sin_reconocer": sorted(sin_reconocer.values(), key=orden),
    }


# ------------------------- contactos, como Google Contacts (2026-10-13) -------------------------
# Edison (2026-10-12): el directorio «como Google Contacts y mucho mejor todavía»: favoritos de cada
# cuenta, foto, etiquetas o grupos para filtrar, importar el .vcf del celular o el .csv de Google con
# los duplicados a la vista, y exportar a .vcf. Lo puro vive en servicios/contactos.py.

CARPETA_FOTOS_DIRECTORIO = Path("directorio") / "fotos"
MAX_IMPORTAR_BYTES = 5 * 1024 * 1024


def _sin_invitado(usuario: Usuario) -> None:
    if usuario.rol == "invitado":
        raise HTTPException(403, "La cuenta de invitado solo puede consultar.")


async def _persona(sesion: AsyncSession, persona_id: int) -> Persona:
    p = await sesion.get(Persona, persona_id)
    if p is None:
        raise HTTPException(404, "La persona no existe.")
    return p


class FavoritoEntrada(BaseModel):
    favorito: bool


@router.put("/personas/{persona_id}/favorito")
async def poner_favorito(
    persona_id: int,
    datos: FavoritoEntrada,
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    """La estrella: cada cuenta tiene sus favoritos (salen arriba de la lista)."""
    await _persona(sesion, persona_id)
    fila = await sesion.get(ContactoFavorito, {"usuario_id": usuario.id, "persona_id": persona_id})
    if datos.favorito and fila is None:
        sesion.add(ContactoFavorito(usuario_id=usuario.id, persona_id=persona_id))
    elif not datos.favorito and fila is not None:
        await sesion.delete(fila)
    await sesion.commit()
    return {"favorito": datos.favorito}


class CambioMasivo(BaseModel):
    """La edición en masa (2026-10-28): los ids elegidos y lo que se cambia en todos; lo que no viene (None) no se toca.
    `simular` (de fábrica) solo cuenta; con `simular: false` se escribe."""
    ids: list[int] = Field(default_factory=list, max_length=3000)
    institucion: dict | None = None
    cargo: str | None = Field(default=None, max_length=200)
    organizacion_cargo: str | None = Field(default=None, max_length=120)
    # La organización y sus siglas (2026-10-30): mover contactos a su sindicato o frente desde la matriz de seguimiento.
    organizacion: str | None = Field(default=None, max_length=200)
    organizacion_siglas: str | None = Field(default=None, max_length=40)
    departamento: str | None = None
    provincia: str | None = None
    distrito: str | None = None
    agregar_etiquetas: list[str] = Field(default_factory=list, max_length=20)
    quitar_etiquetas: list[str] = Field(default_factory=list, max_length=20)
    destacar: bool | None = None
    simular: bool = True


@router.post("/personas/masivo")
async def editar_en_masa(
    datos: CambioMasivo,
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    """Cambia lo mismo en varias fichas (2026-10-28, Edison: «editarlos en masa; que simule primero y muestre cuántos
    cambia»). Simula de fábrica: devuelve cuántas fichas cambian, por campo, y una muestra; con `simular: false` escribe
    y lo anota en la bitácora. El cargo de quien tiene cuenta no se cambia aquí (lo dicta la cuenta) y se avisa."""
    _sin_invitado(usuario)
    ids = list(dict.fromkeys(datos.ids))
    if not ids:
        raise HTTPException(422, "No hay contactos elegidos.")
    if datos.institucion and datos.institucion.get("id") and await sesion.get(Institucion, int(datos.institucion["id"])) is None:
        raise HTTPException(422, "La institución no existe.")
    personas = list((await sesion.execute(select(Persona).where(Persona.id.in_(ids)))).scalars())
    cuentas_ids = set((await sesion.execute(select(Usuario.persona_id).where(Usuario.persona_id.in_(ids), Usuario.rol != "invitado"))).scalars())
    destacados = set((await sesion.execute(select(ContactoDestacado.persona_id).where(
        ContactoDestacado.usuario_id == usuario.id, ContactoDestacado.persona_id.in_(ids)))).scalars())
    lugar_nuevo = None
    if datos.departamento is not None:
        r = svc_ubigeo.resolver(datos.departamento or "", datos.provincia or "", datos.distrito or "")
        lugar_nuevo = {"departamento": r.departamento, "provincia": r.provincia, "distrito": r.distrito, "ubigeo": r.ubigeo}
    cambio = datos.model_dump(exclude={"ids", "simular"})
    por_campo: dict[str, int] = {}
    muestra: list[dict] = []
    cuenta_sin_cargo: list[str] = []
    cambian = 0
    for p in personas:
        f = svc.resumen_persona(p)
        nuevos = svc_contactos.cambios_en_masa(f, cambio, p.id in destacados, p.id in cuentas_ids, lugar_nuevo)
        if p.id in cuentas_ids and datos.cargo is not None and (datos.cargo or "") != (p.cargo or ""):
            cuenta_sin_cargo.append(p.nombre)
        if not nuevos:
            continue
        cambian += 1
        # Lo que cambia, por el nombre con que se pidió (el lugar son cuatro columnas; la institución, su id).
        claves = sorted({"lugar" if c in ("departamento", "provincia", "distrito", "ubigeo") else "institucion" if c == "institucion_id" else c
                         for c in nuevos})
        for clave in claves:
            por_campo[clave] = por_campo.get(clave, 0) + 1
        if len(muestra) < 12:
            muestra.append({"id": p.id, "nombre": p.nombre, "campos": claves})
        if not datos.simular:
            for campo, valor in nuevos.items():
                if campo == "destacado":
                    fila = await sesion.get(ContactoDestacado, {"usuario_id": usuario.id, "persona_id": p.id})
                    if valor and fila is None:
                        sesion.add(ContactoDestacado(usuario_id=usuario.id, persona_id=p.id))
                    elif not valor and fila is not None:
                        await sesion.delete(fila)
                elif campo == "etiquetas":
                    p.etiquetas = svc_contactos.limpiar_etiquetas(valor)
                else:
                    setattr(p, campo, valor)
            if any(c in nuevos for c in ("departamento", "provincia", "distrito")):
                p.lugar = svc_ubigeo.lugar_de(p.departamento, p.provincia, p.distrito, p.centro_poblado or "", p.direccion or "")[:120]
            if "cargo" in nuevos or "organizacion_cargo" in nuevos:
                p.cargo = svc_contactos.cargo_sin_lugar(p.cargo or "", p)
                p.organizacion_cargo = svc_contactos.cargo_sin_lugar(p.organizacion_cargo or "", p)
    if not datos.simular and cambian:
        resumen = ", ".join(f"{k} {v}" for k, v in sorted(por_campo.items()))
        await anotar_bitacora(sesion, usuario, "directorio", f"Editó en masa {cambian} contacto(s) del directorio ({resumen})")
        await sesion.commit()
    return {"total": len(personas), "cambian": cambian, "por_campo": por_campo, "muestra": muestra,
            "con_cuenta": cuenta_sin_cargo, "aplicado": not datos.simular}


class DestacadoEntrada(BaseModel):
    destacado: bool


@router.put("/personas/{persona_id}/destacado")
async def poner_destacado(
    persona_id: int,
    datos: DestacadoEntrada,
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    """El destacado (2026-10-27): resalta dentro de su grupo sin subir a Favoritos; cada cuenta tiene los suyos."""
    await _persona(sesion, persona_id)
    fila = await sesion.get(ContactoDestacado, {"usuario_id": usuario.id, "persona_id": persona_id})
    if datos.destacado and fila is None:
        sesion.add(ContactoDestacado(usuario_id=usuario.id, persona_id=persona_id))
    elif not datos.destacado and fila is not None:
        await sesion.delete(fila)
    await sesion.commit()
    return {"destacado": datos.destacado}


def _ruta_foto(relativa: str) -> Path | None:
    """La foto de una persona, solo si está dentro de su carpeta y existe."""
    if not relativa:
        return None
    raiz = raiz_documentos()
    base = (raiz / CARPETA_FOTOS_DIRECTORIO).resolve()
    ruta = (raiz / relativa).resolve()
    return ruta if base in ruta.parents and ruta.is_file() else None


@router.post("/personas/{persona_id}/foto")
async def subir_foto(
    persona_id: int,
    archivo: UploadFile = File(...),
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    """La foto del contacto: cuadrada, 512 px, JPEG (la misma receta que la foto de perfil)."""
    from app.servicios import perfil as svc_perfil

    _sin_invitado(usuario)
    p = await _persona(sesion, persona_id)
    contenido = await archivo.read(svc_perfil.MAX_FOTO_BYTES + 1)
    if len(contenido) > svc_perfil.MAX_FOTO_BYTES:
        raise HTTPException(413, "La foto pesa más de 15 MB.")
    try:
        jpeg = svc_perfil.recortar_foto(contenido)
    except svc_perfil.DatoInvalido as e:
        raise HTTPException(422, str(e)) from None
    relativa = CARPETA_FOTOS_DIRECTORIO / f"p{p.id}-{hashlib.sha256(jpeg).hexdigest()[:8]}.jpg"
    destino = raiz_documentos() / relativa
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_bytes(jpeg)
    anterior = _ruta_foto(p.foto or "")
    p.foto = str(relativa)
    await anotar_bitacora(sesion, usuario, "directorio", f"Puso la foto de «{p.nombre}» en el directorio")
    await sesion.commit()
    if anterior is not None and anterior != destino.resolve():
        anterior.unlink(missing_ok=True)
    return (await _con_cuenta_y_favorito(sesion, usuario, [svc.resumen_persona(p)]))[0]


@router.delete("/personas/{persona_id}/foto")
async def quitar_foto(
    persona_id: int,
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    _sin_invitado(usuario)
    p = await _persona(sesion, persona_id)
    anterior = _ruta_foto(p.foto or "")
    p.foto = ""
    await sesion.commit()
    if anterior is not None:
        anterior.unlink(missing_ok=True)
    return (await _con_cuenta_y_favorito(sesion, usuario, [svc.resumen_persona(p)]))[0]


@router.get("/personas/{persona_id}/foto")
async def ver_foto(
    persona_id: int,
    peticion: Request,
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> Response:
    p = await _persona(sesion, persona_id)
    ruta = _ruta_foto(p.foto or "")
    if ruta is None:
        raise HTTPException(404, "Sin foto.")
    return enviar_archivo(ruta, f"contacto-{persona_id}.jpg", "image/jpeg", peticion)


@router.get("/etiquetas")
async def etiquetas(
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> list[dict]:
    """Las etiquetas (grupos) en uso, con cuántas personas activas tiene cada una."""
    conteo: dict[str, dict] = {}
    for lista in (await sesion.execute(select(Persona.etiquetas).where(Persona.activo.is_(True)))).scalars():
        for e in lista or []:
            k = svc_contactos.plano(e)
            conteo.setdefault(k, {"nombre": e, "n": 0})["n"] += 1
    return sorted(conteo.values(), key=lambda x: svc_contactos.plano(x["nombre"]))


class RenombrarEtiqueta(BaseModel):
    de: str = Field(max_length=60)
    a: str = Field(default="", max_length=60)


@router.post("/etiquetas/renombrar")
async def renombrar_etiqueta(
    datos: RenombrarEtiqueta,
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    """Renombra una etiqueta en todas las personas que la llevan; con `a` vacío, la quita."""
    _sin_invitado(usuario)
    de = svc_contactos.plano(datos.de)
    if not de:
        raise HTTPException(422, "Falta la etiqueta.")
    nueva = svc_contactos.limpiar_etiquetas([datos.a])
    n = 0
    for p in (await sesion.execute(select(Persona))).scalars():
        actuales = list(p.etiquetas or [])
        if not any(svc_contactos.plano(e) == de for e in actuales):
            continue
        p.etiquetas = svc_contactos.limpiar_etiquetas([*(x if svc_contactos.plano(x) != de else (nueva[0] if nueva else "") for x in actuales)])
        n += 1
    await anotar_bitacora(sesion, usuario, "directorio",
                          f"Renombró la etiqueta «{datos.de}» a «{nueva[0]}» ({n} personas)" if nueva else f"Quitó la etiqueta «{datos.de}» ({n} personas)")
    await sesion.commit()
    return {"personas": n}


async def _personas_para_cruzar(sesion: AsyncSession) -> list[dict]:
    filas = (await sesion.execute(select(Persona))).scalars().all()
    return [svc.resumen_persona(p) for p in filas]


async def _instituciones_para_cruzar(sesion: AsyncSession) -> list[dict]:
    filas = (await sesion.execute(select(Institucion.id, Institucion.nombre, Institucion.siglas, Institucion.activo))).all()
    return [{"id": i, "nombre": n, "siglas": s, "activo": a} for i, n, s, a in filas]


@router.post("/contactos/previa")
async def previa_importar(
    archivo: UploadFile = File(...),
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    """Lee el `.vcf` o el `.csv` y devuelve cada contacto con su duplicado en el directorio (mismo
    celular, correo o nombre) y la acción propuesta. No guarda nada."""
    _sin_invitado(usuario)
    contenido = await archivo.read(MAX_IMPORTAR_BYTES + 1)
    if len(contenido) > MAX_IMPORTAR_BYTES:
        raise HTTPException(413, "El archivo pasa de 5 MB: expórtelo por partes (por etiqueta).")
    try:
        leidos = svc_contactos.leer_archivo(archivo.filename or "", contenido)
    except ValueError as e:
        raise HTTPException(422, str(e)) from None
    filas = svc_contactos.previa(leidos, await _personas_para_cruzar(sesion))
    instituciones = await _instituciones_para_cruzar(sesion)
    for f in filas:
        inst = svc_contactos.institucion_por_nombre(f["institucion"], instituciones)
        f["institucion_id"] = inst["id"] if inst else None
        ocupan = await svc.ocupantes_del_cargo(sesion, f) if f["accion"] == "crear" else []
        f["ocupantes"] = [{"id": x["id"], "nombre": x["nombre"]} for x in ocupan]
        if ocupan:
            f["accion"] = "omitir"
    return {
        "contactos": filas,
        "total": len(filas),
        "duplicados": sum(1 for f in filas if f["duplicado"]),
        "repetidos": sum(1 for f in filas if f["repetido_de"] is not None),
    }


class ContactoImportar(BaseModel):
    nombre: str = Field(max_length=200)
    celular: str = Field(default="", max_length=80)
    telefono: str = Field(default="", max_length=80)
    email: str = Field(default="", max_length=200)
    email_alterno: str = Field(default="", max_length=200)
    institucion: str = Field(default="", max_length=300)
    institucion_id: int | None = None
    cargo: str = Field(default="", max_length=200)
    area: str = Field(default="", max_length=200)
    notas: str = Field(default="", max_length=4000)
    etiquetas: list[str] = Field(default_factory=list)
    favorito: bool = False
    accion: str = "crear"  # crear | fusionar | omitir
    persona_id: int | None = None
    releva: list[int] = Field(default_factory=list)
    otro_puesto: bool = False


class ImportarEntrada(BaseModel):
    contactos: list[ContactoImportar] = Field(default_factory=list, max_length=svc_contactos.MAX_CONTACTOS)
    # Etiqueta para todo lo importado (p. ej. «Importados 2026-10-13»), opcional.
    etiqueta: str = Field(default="", max_length=60)


@router.post("/contactos/importar")
async def importar_contactos(
    datos: ImportarEntrada,
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    """Guarda lo que la persona confirmó en la vista previa: crea, fusiona (solo rellena lo vacío;
    lo que dicta una cuenta no se toca) u omite. Una sola transacción."""
    from app.servicios import cuentas

    _sin_invitado(usuario)
    res: dict = {"creados": 0, "fusionados": 0, "omitidos": 0, "errores": []}
    extra = svc_contactos.limpiar_etiquetas([datos.etiqueta])
    instituciones = {i["id"] for i in await _instituciones_para_cruzar(sesion)}
    for c in datos.contactos:
        if c.accion == "omitir" or not c.nombre.strip():
            res["omitidos"] += 1
            continue
        etiquetas = svc_contactos.limpiar_etiquetas([*c.etiquetas, *extra])
        inst_id = c.institucion_id if c.institucion_id in instituciones else None
        notas = c.notas.strip()
        if c.institucion and inst_id is None:
            # La organización que no está en el directorio queda en la nota (no se crean
            # instituciones a ciegas: el directorio del Estado tiene su propia procedencia).
            notas = "\n".join(x for x in (f"Organización: {c.institucion}", notas) if x)
        celular = svc_contactos.normalizar_celular(c.celular)
        telefono = svc_contactos.normalizar_celular(c.telefono)
        if c.accion == "fusionar" and c.persona_id:
            p = await sesion.get(Persona, c.persona_id)
            if p is None:
                res["omitidos"] += 1
                continue
            cuenta = (await sesion.execute(select(Usuario).where(Usuario.persona_id == p.id, Usuario.rol != "invitado"))).scalars().first()
            protegidos = set(cuentas.dictado_por_cuenta(cuenta)) if cuenta is not None else set()
            cambios = svc_contactos.fusionar(svc.resumen_persona(p), {
                "celular": celular, "telefono": telefono, "email": c.email.strip().lower(), "email_alterno": c.email_alterno.strip().lower(),
                "cargo": c.cargo, "area": c.area, "notas": notas, "etiquetas": etiquetas,
            }, protegidos)
            if inst_id and not p.institucion_id:
                cambios["institucion_id"] = inst_id
            for k, v in cambios.items():
                setattr(p, k, v)
            res["fusionados"] += 1
        else:
            p = Persona(origen="importado", nombre=c.nombre.strip(), celular=celular, telefono=telefono,
                        email=c.email.strip().lower(), email_alterno=c.email_alterno.strip().lower(), cargo=c.cargo.strip(),
                        area=c.area.strip(), notas=notas, institucion_id=inst_id, etiquetas=etiquetas)
            try:
                salen = await svc.revisar_cargo(sesion, svc.resumen_persona(p), None, c.releva, c.otro_puesto)
            except ValueError as e:   # el cargo ya lo ocupa alguien: no entra a ciegas
                res["errores"].append({"nombre": p.nombre, "motivo": str(e)})
                continue
            sesion.add(p)
            await sesion.flush()
            for anterior in salen:
                await svc.sale_del_puesto(sesion, anterior, p, usuario)
            res["creados"] += 1
        if c.favorito and await sesion.get(ContactoFavorito, {"usuario_id": usuario.id, "persona_id": p.id}) is None:
            sesion.add(ContactoFavorito(usuario_id=usuario.id, persona_id=p.id))
    await anotar_bitacora(sesion, usuario, "directorio",
                          f"Importó contactos: {res['creados']} nuevos, {res['fusionados']} fusionados, {res['omitidos']} omitidos")
    await sesion.commit()
    return res


# --- Cargar contactos desde una lista pegada (2026-12-14): servicios/lista_contactos.py ----------------------------

class ListaTexto(BaseModel):
    texto: str = Field(default="", max_length=svc_lista.MAX_TEXTO)


class FilaLista(BaseModel):
    datos: dict
    accion: Literal["crear", "actualizar", "omitir"] = "crear"
    persona_id: int | None = None
    modo: Literal["completar", "reemplazar"] = "completar"
    # Si el cargo ya lo ocupa alguien: a quiénes releva, o si es otro puesto. Sin ninguno, la fila vuelve en `errores`.
    releva: list[int] = Field(default_factory=list)
    otro_puesto: bool = False


class ListaAplicar(BaseModel):
    contactos: list[FilaLista] = Field(default_factory=list, max_length=svc_lista.MAX_FILAS)
    etiqueta: str = Field(default="", max_length=60)


def _ficha_de_lista(f: dict, instituciones: list[dict]) -> tuple[dict, dict | None]:
    """La ficha del contrato del Directorio que sale de una fila de la lista, y su institución si ya está registrada.
    La entidad que no está en el directorio queda como organización de la ficha (no se crean instituciones a ciegas)."""
    inst = svc_contactos.institucion_por_nombre(f.get("institucion", ""), instituciones) \
        or svc_contactos.institucion_por_nombre(f.get("institucion_siglas", ""), instituciones)
    d = {c: f.get(c, "") for c in ("tratamiento", "nombres", "apellidos", "cargo", "area", "departamento", "provincia", "distrito",
                                    "direccion", "celular", "celular2", "telefono", "anexo", "email", "email_alterno", "organizacion",
                                    "organizacion_siglas", "organizacion_cargo", "formacion", "dni")}
    if inst is None and f.get("institucion") and not d["organizacion"]:
        d["organizacion"], d["organizacion_siglas"] = f["institucion"][:200], f.get("institucion_siglas", "")
    d = {k: v for k, v in d.items() if v}
    d["nombre"] = f.get("nombre", "")
    d["etiquetas"] = list(f.get("etiquetas") or [])
    d["notas"] = svc_lista.nota_de(f)
    if inst is not None:
        d["institucion_id"] = inst["id"]
    return d, inst


async def _armar_de_lista(sesion: AsyncSession, usuario: Usuario, f: dict, instituciones: list[dict]) -> tuple[dict, dict | None, dict]:
    """(ficha del contrato, institución hallada, ficha ya validada como quedaría). ValueError con el motivo si un dato
    no pasa (un teléfono que no lo es, sin nombre)."""
    d, inst = _ficha_de_lista(f, instituciones)
    p = await svc.crear_persona(sesion, svc.entrada_nueva(dict(d)), usuario, guardar=False)
    return d, inst, svc.resumen_persona(p)


@router.get("/lista/prompt")
async def prompt_de_lista(usuario: Usuario = Depends(usuario_o_carga)) -> dict:
    """El prompt para el asistente, con la marca donde la web pone la lista de la persona."""
    return {"prompt": svc_lista.prompt(), "marca": svc_lista.MARCA_LISTA}


@router.post("/lista/analizar")
async def analizar_lista(
    datos: ListaTexto,
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    """Lee el YAML pegado y devuelve cada contacto como quedaría, con su duplicado en el directorio, lo que cambia en
    esa ficha y la acción propuesta (crear, actualizar u omitir). No guarda nada."""
    _sin_invitado(usuario)
    try:
        leidos = svc_lista.leer(datos.texto)
    except ValueError as e:
        raise HTTPException(422, str(e)) from None
    instituciones = await _instituciones_para_cruzar(sesion)
    nombre_inst = {i["id"]: i["nombre"] for i in instituciones}
    activas = [svc.resumen_persona(x) for x in (await sesion.execute(select(Persona).where(Persona.activo.is_(True)))).scalars()]
    directorio, enlista = svc_contactos.Indice(activas), svc_contactos.Indice([])
    filas = []
    for i, f in enumerate(leidos):
        item: dict = {"fila": i, "datos": f, "ficha": None, "institucion": None, "institucion_fuera": "", "avisos": [], "problema": "",
                      "duplicado": None, "ocupantes": [], "diferencias": [], "repetido_de": None, "accion": "crear"}
        try:
            _, inst, ficha = await _armar_de_lista(sesion, usuario, f, instituciones)
        except (ValueError, PermissionError) as e:
            item["problema"], item["accion"] = str(e), "omitir"
            item["ficha"] = {"nombre": f.get("nombre", ""), "cargo": f.get("cargo", "")}
            filas.append(item)
            continue
        item["ficha"] = ficha
        if inst is not None:
            item["institucion"] = {"id": inst["id"], "nombre": inst["nombre"]}
        elif f.get("institucion"):
            item["institucion_fuera"] = f["institucion"]
            item["avisos"].append("La entidad no está en el directorio: queda como organización de la ficha.")
        if f.get("departamento") and not ficha.get("ubigeo"):
            item["avisos"].append("El lugar no se reconoce en el catálogo: revise departamento, provincia y distrito.")
        if f.get("por_confirmar"):
            item["avisos"].append("Por confirmar: " + ", ".join(f["por_confirmar"]) + ".")
        hallado = directorio.buscar(ficha)
        if hallado:
            actual = directorio.personas[hallado[0]]
            difs = svc_lista.diferencias(actual, ficha)
            if inst is not None and actual.get("institucion_id") != inst["id"]:
                antes = nombre_inst.get(actual.get("institucion_id"), "")
                difs.insert(0, {"campo": "institucion_id", "rotulo": "Institución", "antes": antes, "despues": inst["nombre"],
                                "tipo": "cambia" if antes else "nuevo"})
            item["duplicado"] = {"persona_id": actual["id"], "nombre": actual.get("nombre", ""), "cargo": actual.get("cargo", ""),
                                 "motivo": svc_contactos.MOTIVO[hallado[1]]}
            item["diferencias"] = difs
            item["accion"] = "actualizar" if difs else "omitir"
        elif (rep := enlista.buscar(ficha)):
            item["repetido_de"], item["accion"] = rep[0], "omitir"
        if not hallado and item["accion"] == "crear" and (ocupan := cargo_unico.ocupantes(ficha, activas)):
            # El cargo ya lo ocupa alguien: la persona elige si es un relevo; de entrada no se guarda.
            item["ocupantes"] = [{"id": x["id"], "nombre": x["nombre"]} for x in ocupan]
            item["accion"] = "omitir"
        enlista.agregar(ficha, i)
        filas.append(item)
    return {"contactos": filas, "total": len(filas),
            "nuevos": sum(1 for x in filas if x["accion"] == "crear"),
            "con_cambios": sum(1 for x in filas if x["accion"] == "actualizar"),
            "iguales": sum(1 for x in filas if x["duplicado"] and not x["diferencias"]),
            "con_problema": sum(1 for x in filas if x["problema"])}


@router.post("/lista/aplicar")
async def aplicar_lista(
    datos: ListaAplicar,
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    """Guarda lo que la persona confirmó: crea las fichas nuevas y actualiza las que ya estaban (`completar` solo
    rellena lo vacío; `reemplazar` también cambia lo distinto). Cada ficha pasa por la validación de siempre; la que
    no pasa se devuelve en `errores` y las demás se guardan. Una sola transacción."""
    _sin_invitado(usuario)
    res: dict = {"creados": 0, "actualizados": 0, "omitidos": 0, "errores": []}
    extra = svc_contactos.limpiar_etiquetas([datos.etiqueta])
    instituciones = await _instituciones_para_cruzar(sesion)
    for c in datos.contactos:
        if c.accion == "omitir":
            res["omitidos"] += 1
            continue
        nombre = str(c.datos.get("nombre", ""))[:200]
        try:
            f = svc_lista.leer_ficha(c.datos)
            f["etiquetas"] = svc_contactos.limpiar_etiquetas([*f["etiquetas"], *extra])
            d, inst, ficha = await _armar_de_lista(sesion, usuario, f, instituciones)
            if c.accion == "actualizar" and c.persona_id:
                p = await sesion.get(Persona, c.persona_id)
                if p is None:
                    raise LookupError("La ficha ya no existe.")
                actual = svc.resumen_persona(p)
                camb = svc_lista.cambios(actual, {**ficha, "notas": d["notas"], "etiquetas": d["etiquetas"]}, c.modo)
                if inst is not None and p.institucion_id != inst["id"] and (c.modo == "reemplazar" or not p.institucion_id):
                    camb["institucion_id"] = inst["id"]
                if not camb:
                    res["omitidos"] += 1
                    continue
                await svc.editar_persona(sesion, p.id, svc.entrada_parcial(p, camb), usuario, releva=c.releva, otro_puesto=c.otro_puesto)
                res["actualizados"] += 1
            else:
                p = await svc.crear_persona(sesion, svc.entrada_nueva(dict(d)), usuario, releva=c.releva, otro_puesto=c.otro_puesto)
                p.origen = "importado"
                res["creados"] += 1
        except (ValueError, PermissionError, LookupError) as e:
            res["errores"].append({"nombre": nombre, "motivo": str(e)})
    await sesion.commit()
    return res


@router.get("/contactos/exportar")
async def exportar_contactos(
    ids: str = "",
    etiqueta: str = "",
    favoritos: bool = False,
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> Response:
    """Las personas activas como `.vcf` (vCard 3.0, lo que importan Google Contacts y el celular).
    Filtros: `ids` (lista separada por comas), `etiqueta` o `favoritos`; sin filtros, todas."""
    consulta = select(Persona).where(Persona.activo.is_(True)).order_by(Persona.nombre)
    lista_ids = [int(x) for x in ids.split(",") if x.strip().isdigit()][:MAX_LISTADO]
    if lista_ids:
        consulta = consulta.where(Persona.id.in_(lista_ids))
    if favoritos:
        consulta = consulta.where(Persona.id.in_(select(ContactoFavorito.persona_id).where(ContactoFavorito.usuario_id == usuario.id)))
    if usuario.rol == "invitado":
        raise HTTPException(403, "La cuenta de invitado solo puede consultar.")
    personas = list((await sesion.execute(consulta)).scalars())
    if etiqueta.strip():
        k = svc_contactos.plano(etiqueta)
        personas = [p for p in personas if any(svc_contactos.plano(e) == k for e in (p.etiquetas or []))]
    nombres = dict((await sesion.execute(select(Institucion.id, Institucion.nombre))).all())
    filas = [{**svc.resumen_persona(p), "institucion_nombre": nombres.get(p.institucion_id or 0, "") or p.organizacion or ""} for p in personas]
    nombre = "contactos" + (f"-{re.sub(r'[^a-z0-9]+', '-', svc_contactos.plano(etiqueta)).strip('-')}" if etiqueta.strip() else "") + ".vcf"
    return Response(svc_contactos.a_vcard(filas), media_type="text/vcard; charset=utf-8", headers={
        "Content-Disposition": f'attachment; filename="{nombre}"', "Cache-Control": "no-store"})


class GrupoDescarga(BaseModel):
    titulo: str = Field(default="", max_length=200)
    ids: list[int] = Field(default_factory=list)
    subgrupos: list["GrupoDescarga"] = Field(default_factory=list)


class ColumnaDescarga(BaseModel):
    clave: Literal["numero", "institucion", "organizacion", "nombre", "cargo", "cargo_institucion", "cargo_organizacion", "lugar",
                   "telefono", "correo", "notas"]
    rotulo: str = Field(default="", max_length=60)
    siglas: bool = False


class DescargaEntrada(BaseModel):
    """Lo que se descarga (2026-10-27, Edison: «que me deje elegir antes: todo, por departamento, institución,
    organización, solo destacados… y que el .md salga bien ordenado para compartir»): la web filtra y agrupa como
    en la lista y manda los grupos con los ids en su orden; aquí se arma el archivo."""
    # «cuadro» (2026-12-21): no es un archivo, es la tabla ya resuelta que la web dibuja como imagen o PDF.
    formato: Literal["xlsx", "md", "vcf", "cuadro"] = "xlsx"
    titulo: str = Field(default="Contactos", max_length=200)
    descripcion: str = Field(default="", max_length=300)
    grupos: list[GrupoDescarga] = Field(default_factory=list)
    con_notas: bool = False
    # Los modos de los títulos (Agrupar y Luego por): lo que ya dicen no se repite en cada contacto del .md.
    agrupar: list[str] = Field(default_factory=list, max_length=2)
    # Si se pidió «solo destacados», el .md no marca «(destacado)» en cada uno: ya lo son todos.
    solo_destacados: bool = False
    # El .md en lista (un ítem por contacto) o en tabla (una por grupo; 2026-10-28).
    estilo: Literal["lista", "tabla"] = "lista"
    # La tabla o las fichas a medida (2026-10-28, Edison): qué datos, en qué orden, con qué rótulo y cuáles en siglas;
    # todos seguidos o por grupo; hasta dónde el título ya dice el lugar (no se repite en Lugar); cuántos en cada título;
    # la leyenda de siglas y una nota al final.
    columnas: list[ColumnaDescarga] = Field(default_factory=list, max_length=12)
    seguido: bool = False
    lugar_comun: Literal["", "departamento", "provincia", "distrito"] = ""
    conteo_titulos: bool = True
    abreviaturas: bool = True
    nota: str = Field(default="", max_length=1500)


@router.post("/contactos/descargar")
async def descargar_contactos(
    datos: DescargaEntrada,
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> Response:
    """El archivo con los contactos elegidos: Excel (una fila por contacto con su grupo), Markdown (secciones por grupo,
    listo para pegar o compartir en un chat) o vCard. Solo personas activas; los ids que no existen se omiten."""
    _sin_invitado(usuario)

    def ids_de(gs: list[GrupoDescarga]) -> list[int]:
        salida: list[int] = []
        for g in gs:
            salida += g.ids + ids_de(g.subgrupos)
        return salida

    todos = list(dict.fromkeys(ids_de(datos.grupos)))[:MAX_LISTADO]
    if not todos:
        raise HTTPException(422, "No hay contactos que descargar.")
    personas = {p.id: p for p in (await sesion.execute(select(Persona).where(Persona.id.in_(todos), Persona.activo.is_(True)))).scalars()}
    insts = {i.id: i for i in (await sesion.execute(select(Institucion))).scalars().all()}
    filas = {}
    for pid, p in personas.items():
        i = insts.get(p.institucion_id) if p.institucion_id else None
        filas[pid] = {**svc.resumen_persona(p), "institucion_nombre": (i.nombre if i else "") or p.organizacion or "",
                      "institucion_siglas": i.siglas if i else "", "organizacion_siglas": p.organizacion_siglas or ""}
    marcas = await _con_cuenta_y_favorito(sesion, usuario, list(filas.values()))
    filas = {f["id"]: f for f in marcas}
    grupos = [g.model_dump() for g in datos.grupos]
    base = re.sub(r"[^a-z0-9ñ]+", "-", svc_contactos.plano(datos.titulo)).strip("-") or "contactos"
    cabecera = {"Cache-Control": "no-store"}
    if datos.formato == "vcf":
        orden = [filas[i] for i in todos if i in filas]
        return Response(svc_contactos.a_vcard(orden), media_type="text/vcard; charset=utf-8",
                        headers={**cabecera, "Content-Disposition": f'attachment; filename="{base}.vcf"'})
    if datos.formato == "cuadro":
        return JSONResponse(svc_contactos.a_cuadro(grupos, filas, datos.titulo, datos.descripcion, agrupar=datos.agrupar,
                                                   marcar_destacados=not datos.solo_destacados,
                                                   columnas=[c.model_dump() for c in datos.columnas], seguido=datos.seguido,
                                                   lugar_comun=datos.lugar_comun, conteo_titulos=datos.conteo_titulos,
                                                   abreviaturas=datos.abreviaturas, nota=datos.nota), headers=cabecera)
    if datos.formato == "md":
        texto = svc_contactos.a_markdown(grupos, filas, datos.titulo, datos.descripcion, con_notas=datos.con_notas,
                                         agrupar=datos.agrupar, marcar_destacados=not datos.solo_destacados, estilo=datos.estilo,
                                         columnas=[c.model_dump() for c in datos.columnas], seguido=datos.seguido,
                                         lugar_comun=datos.lugar_comun, conteo_titulos=datos.conteo_titulos,
                                         abreviaturas=datos.abreviaturas, nota=datos.nota)
        return Response(texto, media_type="text/markdown; charset=utf-8",
                        headers={**cabecera, "Content-Disposition": f'attachment; filename="{base}.md"'})
    return Response(svc_contactos.a_excel(grupos, filas, datos.titulo, con_notas=datos.con_notas),
                    media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={**cabecera, "Content-Disposition": f'attachment; filename="{base}.xlsx"'})


# ------------------------------ registro de visitas -------------------
# 2026-10-22, la secretaria: «un registro de visitas donde ponga el nombre, su número y otros datos; registrar
# rápido esos contactos y sus fechas de visita», y el Excel que le pidieron. Lo puro, en servicios/visitas.py.

class VisitaEntrada(BaseModel):
    fecha: str
    motivo: str = Field(default="", max_length=2000)
    donde: str = Field(default="", max_length=120)


def _ficha_visita(v: VisitaContacto, p: Persona | None, nombres: dict[int, str], instituciones: dict[int, str]) -> dict:
    return {
        "id": v.id, "persona_id": v.persona_id, "fecha": v.fecha, "motivo": v.motivo, "donde": v.donde,
        "registro": nombres.get(v.registrado_por or 0, ""), "registrado_por": v.registrado_por,
        "nombre": p.nombre if p else "", "celular": p.celular if p else "", "cargo": p.cargo if p else "",
        "organizacion": (p.organizacion or instituciones.get(p.institucion_id or 0, "")) if p else "",
        "lugar": p.lugar if p else "", "etiquetas": list(p.etiquetas or []) if p else [],
    }


async def _visitas(sesion: AsyncSession, consulta) -> list[dict]:
    filas = (await sesion.execute(consulta)).all()
    nombres = {u.id: u.nombre_completo for u in (await sesion.execute(select(Usuario))).scalars()}
    inst_ids = {p.institucion_id for _, p in filas if p.institucion_id}
    instituciones = dict((await sesion.execute(
        select(Institucion.id, Institucion.siglas.op("||")(" ").op("||")(Institucion.nombre)).where(Institucion.id.in_(inst_ids))
    )).all()) if inst_ids else {}
    return [_ficha_visita(v, p, nombres, {k: t.strip() for k, t in instituciones.items()}) for v, p in filas]


def _consulta_visitas(desde: str, hasta: str):
    c = select(VisitaContacto, Persona).join(Persona, Persona.id == VisitaContacto.persona_id)
    if desde:
        c = c.where(VisitaContacto.fecha >= desde)
    if hasta:
        c = c.where(VisitaContacto.fecha <= hasta)
    return c.order_by(VisitaContacto.fecha.desc(), VisitaContacto.id.desc()).limit(5000)


@router.get("/visitas")
async def listar_visitas(
    desde: str = "",
    hasta: str = "",
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> list[dict]:
    """El registro de visitas, de la más reciente a la más antigua (con `desde` y `hasta`, AAAA-MM-DD)."""
    return await _visitas(sesion, _consulta_visitas(desde, hasta))


@router.get("/visitas/exportar")
async def exportar_visitas(
    desde: str = "",
    hasta: str = "",
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> Response:
    """El registro de visitas en Excel (.xlsx)."""
    _sin_invitado(usuario)
    filas = await _visitas(sesion, _consulta_visitas(desde, hasta))
    rango = f"-{desde or 'inicio'}-a-{hasta or 'hoy'}" if desde or hasta else ""
    return Response(svc_visitas.a_excel(filas), media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": f'attachment; filename="visitas{rango}.xlsx"', "Cache-Control": "no-store"})


@router.get("/personas/{persona_id}/visitas")
async def visitas_de_persona(
    persona_id: int,
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> list[dict]:
    await _persona(sesion, persona_id)
    c = (select(VisitaContacto, Persona).join(Persona, Persona.id == VisitaContacto.persona_id)
         .where(VisitaContacto.persona_id == persona_id).order_by(VisitaContacto.fecha.desc(), VisitaContacto.id.desc()))
    return await _visitas(sesion, c)


@router.post("/personas/{persona_id}/visitas")
async def registrar_visita(
    persona_id: int,
    datos: VisitaEntrada,
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    _sin_invitado(usuario)
    p = await _persona(sesion, persona_id)
    try:
        fecha = svc_visitas.fecha_valida(datos.fecha)
    except ValueError as e:
        raise HTTPException(422, str(e))
    v = VisitaContacto(persona_id=p.id, fecha=fecha, motivo=datos.motivo.strip(), donde=_limpio(datos.donde, 120),
                       registrado_por=usuario.id)
    sesion.add(v)
    await sesion.flush()
    await anotar_bitacora(sesion, usuario, "directorio", f"Registró la visita de «{p.nombre}» del {svc_visitas.fecha_peruana(fecha)}")
    await sesion.commit()
    return (await _visitas(sesion, select(VisitaContacto, Persona).join(Persona, Persona.id == VisitaContacto.persona_id)
                           .where(VisitaContacto.id == v.id)))[0]


@router.delete("/visitas/{visita_id}")
async def quitar_visita(
    visita_id: int,
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    """Quita una visita anotada por error: quien la anotó o el administrador."""
    v = await sesion.get(VisitaContacto, visita_id)
    if v is None:
        raise HTTPException(404, "La visita no existe.")
    if usuario.rol != "administrador" and v.registrado_por != usuario.id:
        raise HTTPException(403, "La quita quien la anotó o el administrador.")
    p = await sesion.get(Persona, v.persona_id)
    await sesion.delete(v)
    await anotar_bitacora(sesion, usuario, "directorio", f"Quitó la visita de «{p.nombre if p else '?'}» del {svc_visitas.fecha_peruana(v.fecha)}")
    await sesion.commit()
    return {"ok": True}


# ------------------------------ contactos repetidos -------------------
# 2026-10-23, Edison: «hay duplicados; no debe haber duplicados». La regla y la fusión, en servicios/repetidos.py.

CLAVE_NO_REPETIDOS = "directorio_no_repetidos"


def _ficha_cruda(p: Persona) -> dict:
    """La ficha con sus valores guardados (la foto como ruta), para comparar y completar."""
    return {"id": p.id, "nombre": p.nombre, "etiquetas": list(p.etiquetas or []), "notas": p.notas or "",
            **{c: getattr(p, c) for c in svc_repetidos.COMPLETAR}}


async def _no_repetidos(sesion: AsyncSession) -> tuple[Ajuste | None, set[frozenset]]:
    a = await sesion.get(Ajuste, {"despacho_id": 1, "clave": CLAVE_NO_REPETIDOS})
    pares = {frozenset(x) for x in ((a.valor or {}).get("pares") or [])} if a else set()
    return a, pares


@router.get("/repetidos")
async def listar_repetidos(
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> list[dict]:
    """Los grupos de fichas activas que parecen la misma persona, con la que se sugiere conservar."""
    personas = list((await sesion.execute(select(Persona).where(Persona.activo.is_(True)))).scalars())
    _, pares = await _no_repetidos(sesion)
    por_id = {p.id: p for p in personas}
    cuentas = dict((await sesion.execute(
        select(Usuario.persona_id, Usuario.id).where(Usuario.persona_id.is_not(None), Usuario.rol != "invitado"))).all())
    salida = []
    for ids in svc_repetidos.grupos([{**_ficha_cruda(p), "email": p.email, "celular": p.celular} for p in personas], pares):
        fichas = [{**svc.resumen_persona(por_id[i]), "usuario_id": cuentas.get(i)} for i in ids]
        crudas = [{**_ficha_cruda(por_id[i]), "usuario_id": cuentas.get(i)} for i in ids]
        salida.append({"ids": ids, "principal": svc_repetidos.principal_sugerida(crudas), "fichas": fichas})
    return salida


class UnirEntrada(BaseModel):
    otros: list[int] = Field(min_length=1, max_length=20)


@router.post("/personas/{persona_id}/unir")
async def unir_personas(
    persona_id: int,
    datos: UnirEntrada,
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    """Une las `otros` a esta ficha: la completa con lo que le falta (sin pisar lo que dicta su cuenta), suma etiquetas y
    notas, le pasa las visitas y los favoritos, y deja las otras inactivas con `unido_a`. No borra nada."""
    _sin_invitado(usuario)
    from app.servicios import cuentas as svc_cuentas

    p = await _persona(sesion, persona_id)
    otros = [await _persona(sesion, i) for i in dict.fromkeys(datos.otros) if i != persona_id]
    if not otros:
        raise HTTPException(422, "Elija al menos otra ficha para unir.")
    con_cuenta = {u.persona_id: u for u in (await sesion.execute(
        select(Usuario).where(Usuario.persona_id.in_([p.id, *(o.id for o in otros)]), Usuario.rol != "invitado"))).scalars()}
    if any(o.id in con_cuenta for o in otros):
        raise HTTPException(409, "Una de las otras fichas es de una cuenta de Qillqa: quédese con esa y una las demás a ella.")
    dictado = set(svc_cuentas.dictado_por_cuenta(con_cuenta[p.id])) if p.id in con_cuenta else set()
    cambios = svc_repetidos.fusion(_ficha_cruda(p), [_ficha_cruda(o) for o in otros], dictado)
    for campo, valor in cambios.items():
        setattr(p, campo, valor)
    ids_otros = [o.id for o in otros]
    for v in (await sesion.execute(select(VisitaContacto).where(VisitaContacto.persona_id.in_(ids_otros)))).scalars():
        v.persona_id = p.id
    ya = set((await sesion.execute(select(ContactoFavorito.usuario_id).where(ContactoFavorito.persona_id == p.id))).scalars())
    for f in (await sesion.execute(select(ContactoFavorito).where(ContactoFavorito.persona_id.in_(ids_otros)))).scalars():
        if f.usuario_id not in ya:
            sesion.add(ContactoFavorito(usuario_id=f.usuario_id, persona_id=p.id))
            ya.add(f.usuario_id)
        await sesion.delete(f)
    for o in otros:
        o.activo = False
        o.unido_a = p.id
    # Las que antes se habían unido a una de estas pasan directo a la que queda (sin cadenas que seguir).
    ya_unidas = list((await sesion.execute(select(Persona).where(Persona.unido_a.in_(ids_otros)))).scalars())
    for o in ya_unidas:
        o.unido_a = p.id
    await anotar_bitacora(sesion, usuario, "directorio",
                          f"Unió en «{p.nombre}» (#{p.id}) las fichas repetidas {', '.join(f'#{i}' for i in ids_otros)}")
    # La Agenda, Gestión documental, la Mesa de Partes, la campana y el chat pasan sus números y sus claves de las otras a
    # esta (2026-11-12, servicios/unidas.py): sale tras el commit y se reintenta si un módulo está caído.
    await svc_unidas.avisar(sesion, "persona", [*ids_otros, *(o.id for o in ya_unidas)], p.id)
    await sesion.commit()
    return {**svc.resumen_persona(p), "unidas": ids_otros, "completado": sorted(cambios)}


class ReavisarEntrada(BaseModel):
    simular: bool = True


@router.post("/repetidos/reavisar")
async def reavisar_unidas(
    datos: ReavisarEntrada,
    usuario: Usuario = Depends(administrador_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    """Las personas unidas ANTES de que la unión avisara a los módulos (2026-11-12): les cuenta otra vez cada unión
    («directorio.unidas» y «referencias.reapuntar»), para que dejen de apuntar a la ficha desactivada. Cada módulo lo aplica
    sin repetir: avisar dos veces no cambia nada. Con `simular` (por omisión) solo dice qué grupos avisaría."""
    grupos = svc_unidas.grupos_ya_unidos(await svc_unidas.unido_de_personas(sesion))
    salida = {"grupos": [{"persona_id": k, "unidas": v} for k, v in grupos.items()], "simulado": datos.simular}
    if datos.simular or not grupos:
        return salida
    for nuevo, viejos in grupos.items():
        await svc_unidas.avisar(sesion, "persona", viejos, nuevo)
    await anotar_bitacora(sesion, usuario, "directorio", f"Avisó a los módulos {len(grupos)} unión(es) de fichas ya hechas")
    await sesion.commit()
    return salida


class NoRepetidosEntrada(BaseModel):
    ids: list[int] = Field(min_length=2, max_length=20)


@router.post("/repetidos/no-son")
async def marcar_no_repetidos(
    datos: NoRepetidosEntrada,
    usuario: Usuario = Depends(usuario_o_carga),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    """«No son la misma persona»: ese grupo ya no se propone."""
    _sin_invitado(usuario)
    a, pares = await _no_repetidos(sesion)
    pares |= {frozenset((x, y)) for x in datos.ids for y in datos.ids if x < y}
    valor = {"pares": sorted(sorted(par) for par in pares)}
    if a is None:
        sesion.add(Ajuste(despacho_id=1, clave=CLAVE_NO_REPETIDOS, valor=valor))
    else:
        a.valor = valor
    await sesion.commit()
    return {"ok": True}


# --- lo que propone el teléfono (2026-12-21, servicios/contactos_telefono.py; docs/decisiones.md §Contactos y calendario en el
# teléfono): un contacto nuevo o una corrección guardados en la cuenta «Qillqa» de los contactos de alguien del equipo. Nada entra
# al Directorio hasta que alguien lo acepta aquí.


class RechazoEntrada(BaseModel):
    motivo: str = Field(default="", max_length=300)


@router.get("/propuestas")
async def propuestas(usuario: Usuario = Depends(usuario_o_carga), sesion: AsyncSession = Depends(obtener_sesion)) -> list[dict]:
    """Las por revisar, la más reciente primero: quién la mandó, la ficha de hoy, lo que cambia y lo que se escribiría."""
    with _como_http():
        svc.sin_invitado(usuario)
    return await svc_contactos_telefono.por_revisar(sesion)


@router.get("/propuestas/cuantas")
async def cuantas_propuestas(usuario: Usuario = Depends(usuario_o_carga), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    return {"n": 0 if usuario.rol == "invitado" else await svc_contactos_telefono.cuantas(sesion)}


@router.post("/propuestas/{pid}/aceptar")
async def aceptar_propuesta(pid: int, usuario: Usuario = Depends(usuario_o_carga), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """La lleva al Directorio (crea la ficha o corrige solo lo propuesto), con la validación y la bitácora de siempre. Un
    duplicado o un teléfono que no lo es: 422 con el motivo, y sigue por revisar."""
    with _como_http():
        svc.sin_invitado(usuario)
        return await svc_contactos_telefono.aceptar(sesion, pid, usuario)


@router.post("/propuestas/{pid}/rechazar")
async def rechazar_propuesta(pid: int, datos: RechazoEntrada, usuario: Usuario = Depends(usuario_o_carga),
                             sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    with _como_http():
        svc.sin_invitado(usuario)
        return await svc_contactos_telefono.rechazar(sesion, pid, usuario, datos.motivo)
