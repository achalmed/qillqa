"""API del MOTOR DE CONSOLIDADOS (2026-11-08; servicios/consolidados.py; la página «Consolidados» del menú Inicio).

    GET    /api/consolidados/fuentes                 las fuentes que aportan los módulos montados, con sus campos
    POST   /api/consolidados/ejecutar                una configuración → el consolidado con datos frescos (tabla, grupos, cruce, indicadores)
    GET    /api/consolidados/predefinidos            los consolidados predefinidos (esquemas/consolidados.yml) y si su fuente está
    GET    /api/consolidados/expediente              el expediente consolidado de un asunto: ?campo=cui&valor=2519492 (o pl, entidad, distrito…)
    GET    /api/consolidados/sugerencias             consolidados que los datos ya permiten (determinista) y el contexto para una IA externa
    GET    /api/consolidados/guardados               las configuraciones guardadas que ve la cuenta (las suyas y las compartidas)
    POST   /api/consolidados/guardados               guarda una con nombre · PUT /{id} la cambia · DELETE /{id} la quita
    POST   /api/consolidados/informe                 una configuración → el informe en Markdown (?formato=md) o PDF (?formato=pdf)
    POST   /api/consolidados/pdf                     el PDF de lo que la pantalla muestra (tablas, indicadores y texto), sin recalcular
    POST   /api/consolidados/agregar                 un código escrito a mano (un CUI) → el registro que se agrega a la tabla, por su módulo

Permisos: toda cuenta con sesión consulta y ejecuta (cada módulo entrega solo lo que su contrato ya muestra a todos);
la cuenta de invitado no guarda; una configuración la cambia o quita quien la guardó o un administrador.
"""
from __future__ import annotations

import io
import json
import logging
import re
from datetime import datetime, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from fastapi.responses import Response, StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import obtener_sesion
from app.modelos import Consolidado, Usuario
from app.seguridad import usuario_actual, usuario_o_studio
from app.servicios import consolidados as svc
from app.servicios import informe_pdf

router = APIRouter(prefix="/api/consolidados", tags=["consolidados"])
log = logging.getLogger("qillqa.consolidados")


def _capacidades():
    from app.plataforma import anfitrion

    return anfitrion.capacidades


def _puede_escribir(u: Usuario) -> None:
    if u.rol == "invitado":
        raise HTTPException(403, "La cuenta de invitado solo puede consultar.")


class Configuracion(BaseModel):
    fuente: str = Field(min_length=1, max_length=60)
    columnas: list[str] = Field(default_factory=list, max_length=80)
    filtros: list[dict] = Field(default_factory=list, max_length=40)
    orden: list[dict] = Field(default_factory=list, max_length=8)
    agrupar: dict | None = None
    cruce: dict | None = None
    limite: int = Field(500, ge=1, le=5000)
    presentacion: str = Field("tabla", max_length=20)
    # Lo agregado a mano y el orden a mano (2026-11-10; tiqsi/consolidados.py): ids de fila; se guardan con la configuración.
    agregados: list[str] = Field(default_factory=list, max_length=500)
    orden_manual: list[str] = Field(default_factory=list, max_length=5000)
    # Lo elegido en el panel común de filtros (2026-11-10, fase 3; tiqsi/facetas.py) y si sus conteos son sobre todo.
    facetas: dict[str, dict] = Field(default_factory=dict, max_length=80)
    facetas_universo: bool = False
    # Las filas quitadas a mano desde un documento (2026-11-12; solo los consolidados vinculados: el Generador con `&d=`).
    excluidos: list[str] = Field(default_factory=list, max_length=5000)
    # La presentación (2026-11-18): el gráfico que se dibuja (tipo, series, ejes, referencias; servicios/graficos.py) y si los
    # registros van como anexo del PDF.
    grafico: dict | None = None
    anexo: bool = False


@router.get("/fuentes")
async def fuentes(_: Usuario = Depends(usuario_actual)) -> dict:
    lista = await svc.fuentes(_capacidades())
    return {"fuentes": lista, "asuntos": svc.ASUNTOS, "operadores": list(svc.motor.OPERADORES), "etiqueta_operador": svc.motor.ETIQUETA_OPERADOR,
            "granularidades": [g for g in svc.motor.GRANULARIDADES if g]}


@router.post("/ejecutar")
async def ejecutar(cfg: Configuracion, _: Usuario = Depends(usuario_actual)) -> dict:
    try:
        return await svc.ejecutar(_capacidades(), cfg.model_dump())
    except svc.FuenteDesconocida as e:
        raise HTTPException(404, str(e)) from e


class Agregar(BaseModel):
    fuente: str = Field(min_length=1, max_length=60)
    texto: str = Field(min_length=1, max_length=120)
    confirmar: bool = False
    extra: dict[str, str] = Field(default_factory=dict, max_length=10)


@router.post("/agregar")
async def agregar(datos: Agregar, usuario: Usuario = Depends(usuario_actual)) -> dict:
    """AGREGAR A MANO un registro a la tabla escribiendo su código (2026-11-10; un asesor: «con solo poner el código del CUI
    se agrega a la tabla con todos sus datos»). Lo resuelve el módulo dueño de la fuente (`agregar` de su capacidad): sin
    `confirmar` no escribe nada y dice qué hará; con `confirmar` puede crear la ficha o marcarla. → {estado: listo |
    confirmar | error, id, mensaje, pedir}. El id que vuelve se suma a `agregados` de la configuración (lo hace la página)."""
    if datos.confirmar:
        _puede_escribir(usuario)
    try:
        return await svc.agregar(_capacidades(), datos.fuente, datos.texto.strip(), datos.confirmar,
                                 {k[:40]: str(v)[:200] for k, v in datos.extra.items()}, usuario.id)
    except svc.FuenteDesconocida as e:
        raise HTTPException(404, str(e)) from e


@router.get("/predefinidos")
async def predefinidos(_: Usuario = Depends(usuario_actual)) -> dict:
    disponibles = {f["clave"] for f in await svc.fuentes(_capacidades())}
    return {"predefinidos": svc.predefinidos(disponibles)}


@router.get("/expediente")
async def expediente(campo: str = Query(..., max_length=20), valor: str = Query(..., min_length=1, max_length=300),
                     limite: int = Query(300, ge=1, le=2000), _: Usuario = Depends(usuario_actual)) -> dict:
    try:
        return await svc.expediente(_capacidades(), campo, valor.strip(), limite)
    except ValueError as e:
        raise HTTPException(422, str(e)) from e


@router.get("/sugerencias")
async def sugerencias(_: Usuario = Depends(usuario_actual)) -> dict:
    return await svc.sugerencias(_capacidades())


# --- configuraciones guardadas ----------------------------------------------------------------------------------------


class Guardado(BaseModel):
    nombre: str = Field(min_length=1, max_length=200)
    descripcion: str = Field("", max_length=4000)
    configuracion: Configuracion
    predefinido: str = Field("", max_length=60)
    compartido: bool = True


def _dict(c: Consolidado, nombres: dict[int, str], usuario: Usuario | None = None) -> dict:
    # `puede_cambiar`: «Guardar» actualiza el abierto solo si es de quien lo abre (o es administrador); si no, se guarda otro.
    return {"puede_cambiar": usuario is not None and (c.creado_por == usuario.id or usuario.rol == "administrador"),"id": c.id, "nombre": c.nombre, "descripcion": c.descripcion, "configuracion": c.configuracion, "predefinido": c.predefinido,
            "compartido": c.compartido, "creado_por": c.creado_por, "creado_por_nombre": nombres.get(c.creado_por or 0, ""),
            "creado_en": c.creado_en.isoformat() if c.creado_en else None, "actualizado_en": c.actualizado_en.isoformat() if c.actualizado_en else None}


async def _nombres(sesion: AsyncSession, ids) -> dict[int, str]:
    ids = {i for i in ids if i}
    return dict((await sesion.execute(select(Usuario.id, Usuario.nombre_completo).where(Usuario.id.in_(ids)))).all()) if ids else {}


@router.get("/guardados")
async def guardados(usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    filas = (await sesion.execute(select(Consolidado).where(or_(Consolidado.compartido.is_(True), Consolidado.creado_por == usuario.id))
                                  .order_by(Consolidado.nombre))).scalars().all()
    nombres = await _nombres(sesion, [c.creado_por for c in filas])
    return {"guardados": [_dict(c, nombres, usuario) for c in filas]}


@router.post("/guardados", status_code=201)
async def guardar(datos: Guardado, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    _puede_escribir(usuario)
    c = Consolidado(nombre=datos.nombre.strip(), descripcion=datos.descripcion.strip(), configuracion=datos.configuracion.model_dump(),
                    predefinido=datos.predefinido, compartido=datos.compartido, creado_por=usuario.id)
    sesion.add(c)
    await sesion.commit()
    await sesion.refresh(c)
    return _dict(c, {usuario.id: usuario.nombre_completo or ""}, usuario)


async def _propio(sesion: AsyncSession, cid: int, usuario: Usuario) -> Consolidado:
    c = await sesion.get(Consolidado, cid)
    if c is None:
        raise HTTPException(404, "La configuración no existe.")
    if c.creado_por != usuario.id and usuario.rol != "administrador":
        raise HTTPException(403, "Solo quien la guardó (o un administrador) puede cambiarla.")
    return c


@router.put("/guardados/{cid}")
async def cambiar(cid: int, datos: Guardado, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    _puede_escribir(usuario)
    c = await _propio(sesion, cid, usuario)
    c.nombre, c.descripcion, c.configuracion = datos.nombre.strip(), datos.descripcion.strip(), datos.configuracion.model_dump()
    c.predefinido, c.compartido = datos.predefinido, datos.compartido
    await sesion.commit()
    await sesion.refresh(c)
    return _dict(c, await _nombres(sesion, [c.creado_por]), usuario)


@router.delete("/guardados/{cid}")
async def quitar(cid: int, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    _puede_escribir(usuario)
    c = await _propio(sesion, cid, usuario)
    await sesion.delete(c)
    await sesion.commit()
    return {"ok": True}


# --- el informe y el PDF -------------------------------------------------------------------------------------------------


def _nombre_archivo(nombre: str, ext: str) -> str:
    limpio = re.sub(r"[^\w\-. ]+", "", nombre, flags=re.UNICODE).strip().replace(" ", "-") or "consolidado"
    return f"{limpio[:100]}.{ext}"


class PedidoInforme(BaseModel):
    configuracion: Configuracion
    titulo: str = Field("", max_length=300)
    nota: str = Field("", max_length=2000)


@router.post("/informe")
async def informe(pedido: PedidoInforme, formato: str = Query("md", max_length=4), usuario: Usuario = Depends(usuario_actual)):
    """La configuración ejecutada y presentada como informe: Markdown (para pegar) o PDF (apaisado si la tabla es ancha)."""
    try:
        r = await svc.ejecutar(_capacidades(), pedido.configuracion.model_dump())
    except svc.FuenteDesconocida as e:
        raise HTTPException(404, str(e)) from e
    titulo = pedido.titulo or r["fuente"]["nombre"]
    cuando = datetime.now(timezone.utc)
    if formato == "pdf":
        bloques = svc.bloques_de_resultado(r["fuente"], r["resultado"], seleccion=not pedido.nota.strip())
        # Apaisado si la tabla o el cruce son anchos (un cruce por año tiene veinte columnas).
        apaisado = len(r["resultado"].get("columnas") or []) > 6 or len((r["resultado"].get("cruce") or {}).get("columnas") or []) > 6
        # La nota de arriba es la descripción del consolidado (lo que la pantalla manda); los filtros van en la nota de cada cuadro.
        datos = informe_pdf.pdf_informe(titulo, bloques, pedido.nota, cuando, usuario.nombre_completo or "", apaisado)
        return StreamingResponse(io.BytesIO(datos), media_type="application/pdf",
                                 headers={"Content-Disposition": f'attachment; filename="{_nombre_archivo(titulo, "pdf")}"', "Cache-Control": "no-store"})
    md = svc.informe_markdown(r["fuente"], r["resultado"], titulo, pedido.nota, cuando)
    return {"titulo": titulo, "markdown": md, "nombre": _nombre_archivo(titulo, "md"), "total": r["resultado"]["total"]}


class PedidoGrafico(BaseModel):
    configuracion: Configuracion
    ancho: int = Field(720, ge=300, le=1600)


@router.post("/grafico")
async def grafico(pedido: PedidoGrafico, usuario: Usuario = Depends(usuario_actual)):
    """Los gráficos de una configuración, en SVG (2026-11-18): el MISMO dibujo que el PDF (servicios/graficos.py), para que lo
    que se ve en la pantalla sea lo que se imprime."""
    from app.servicios import graficos as gr

    try:
        r = await svc.ejecutar(_capacidades(), pedido.configuracion.model_dump())
    except svc.FuenteDesconocida as e:
        raise HTTPException(404, str(e)) from e
    # Con su ESPECIFICACIÓN (2026-12-07): «Llevar a Hojas» la vuelve una figura que se edita con sus datos, no una imagen.
    return {"graficos": [{"titulo": g["titulo"], "svg": gr.svg(g, float(pedido.ancho)), "especificacion": g}
                         for g in svc.graficos_del_resultado(r["resultado"])]}


# --- el puente con Data Studio (2026-11-18) ---------------------------------------------------------------------------------
# Solo LECTURA, por GET: lo lee el conector de datafw (`connectors/qillqa`) con el token de los studios (seguridad.py,
# ALCANCES_STUDIO) o la web con su sesión. La configuración viaja como en la URL de la pantalla (`?c=`, JSON).


@router.get("/datafw/lista")
async def datafw_lista(usuario: Usuario = Depends(usuario_o_studio), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Los consolidados que Data Studio puede traer: los predefinidos y los guardados que esta persona ve."""
    filas = (await sesion.execute(select(Consolidado).where(or_(Consolidado.compartido.is_(True), Consolidado.creado_por == usuario.id))
                                  .order_by(Consolidado.nombre))).scalars().all()
    return {"predefinidos": [{"clave": p["clave"], "nombre": p["nombre"], "descripcion": p["descripcion"], "configuracion": p["configuracion"]}
                             for p in svc.predefinidos()],
            "guardados": [{"id": g.id, "nombre": g.nombre, "descripcion": g.descripcion or "", "configuracion": g.configuracion} for g in filas]}


@router.get("/datafw")
async def datafw(c: str = Query(..., max_length=60000), n: str = Query("", max_length=300), d: str = Query("", max_length=2000),
                 usuario: Usuario = Depends(usuario_o_studio)) -> dict:
    """Un consolidado en el formato de datafw (servicios/consolidados.py, `a_datafw`): figuras, cuadro y registros."""
    try:
        cfg = Configuracion.model_validate(json.loads(c))
    except (ValueError, TypeError) as e:
        raise HTTPException(422, "La configuración no se pudo leer.") from e
    try:
        r = await svc.ejecutar(_capacidades(), cfg.model_dump())
    except svc.FuenteDesconocida as e:
        raise HTTPException(404, str(e)) from e
    return svc.a_datafw(r["fuente"], r["resultado"], n, d, datetime.now(timezone.utc), usuario.nombre_completo or "")


class TablaPdf(BaseModel):
    titulo: str = Field("", max_length=300)
    cabecera: list[str] = Field(min_length=1, max_length=80)
    filas: list[list[str | int | float | bool | None]] = Field(default_factory=list, max_length=20000)


class GraficoPdf(BaseModel):
    """Un gráfico de barras de lo que la pantalla muestra (2026-11-18): una etiqueta y una cifra por barra."""

    titulo: str = Field("", max_length=300)
    etiquetas: list[str] = Field(default_factory=list, max_length=200)
    valores: list[float | int | None] = Field(default_factory=list, max_length=200)
    unidad: str = Field("", max_length=120)


class PedidoPdf(BaseModel):
    """Lo que la pantalla muestra, tal cual: nada se recalcula en el servidor."""

    nombre: str = Field("consolidado", max_length=120)
    titulo: str = Field("", max_length=300)
    nota: str = Field("", max_length=2000)
    indicadores: list[dict] = Field(default_factory=list, max_length=40)
    texto: str = Field("", max_length=20000)
    tablas: list[TablaPdf] = Field(default_factory=list, max_length=30)
    graficos: list[GraficoPdf] = Field(default_factory=list, max_length=12)
    apaisado: bool | None = None


@router.post("/pdf")
async def pdf(pedido: PedidoPdf, usuario: Usuario = Depends(usuario_actual)) -> Response:
    bloques: list[dict] = []
    if pedido.indicadores:
        bloques.append({"tipo": "indicadores", "items": pedido.indicadores})
    if pedido.texto:
        bloques.append({"tipo": "texto", "texto": pedido.texto})
    # Los gráficos antes de las tablas: la figura y después su cuadro.
    for g in pedido.graficos:
        bloques.append({"tipo": "grafico", **g.model_dump()})
    for t in pedido.tablas:
        bloques.append({"tipo": "tabla", "titulo": t.titulo, "cabecera": t.cabecera, "filas": t.filas})
    apaisado = pedido.apaisado if pedido.apaisado is not None else any(len(t.cabecera) > 6 for t in pedido.tablas)
    datos = informe_pdf.pdf_informe(pedido.titulo or pedido.nombre, bloques, pedido.nota, datetime.now(timezone.utc), usuario.nombre_completo or "", apaisado)
    return Response(datos, media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="{_nombre_archivo(pedido.nombre, "pdf")}"', "Cache-Control": "no-store"})


# --- los consolidados VINCULADOS A UN DOCUMENTO (2026-11-12; servicios/consolidados_documento.py) -------------------------
#
#   GET    /api/consolidados/documentos?documento=doc:12&tema=1   los de un documento o de un tema (el laboratorio)
#   POST   /api/consolidados/documentos                           uno nuevo, copiado de una plantilla → {consolidado, nodo}
#   GET    /api/consolidados/documentos/{id}                      su estado, las filas (id y rótulo) y la tabla del documento
#   PUT    /api/consolidados/documentos/{id}                      la configuración entera (desde Consolidados; con version_base)
#   POST   /api/consolidados/documentos/{id}/operar               una operación desde el documento (agregar, quitar, mover…)
#   DELETE /api/consolidados/documentos/{id}                      desvincular: la tabla del documento queda como foto

from app.modelos import ConsolidadoDocumento  # noqa: E402
from app.servicios import consolidados_documento as vinc  # noqa: E402

_ESTADOS_ESCRITURA = {"actualizado": "La tabla del documento ya está al día.", "al_dia": "La tabla del documento ya estaba al día.",
                      "en_edicion": "El documento está abierto: su editor pondrá la tabla al día.",
                      "congelado": "El documento ya se firmó: su tabla no cambia.", "sin_tabla": "La tabla ya no está en el documento.",
                      "no_editable": "El documento no lo redacta el sistema: su tabla no se toca.", "no_existe": "El documento ya no existe.",
                      "sin_modulo": "Gestión documental no está montada: la tabla se pondrá al día al abrir el documento.",
                      "en_curso": "La tabla del documento se pone al día en unos segundos.",
                      "al_abrir": "La hoja pondrá su tabla al día al abrirla."}


# Una HOJA (módulo Hojas, «hoja:N») también lleva tablas vinculadas desde el 2026-12-07 (Edison: «el mejor lugar para el
# formato de tablas y figuras, del Observatorio y de Consolidados, va a ser el módulo Hojas»). La hoja no tiene trámite ni
# PDF firmado: no se congela, y su tabla la pone al día su editor al abrirla (useTablasVinculadas), no el servidor.
RE_REFERENCIA = r"^(doc|hoja):\d+$"


def _es_hoja(ref: str) -> bool:
    return bool(re.fullmatch(r"hoja:\d+", ref or ""))


def _doc_id(ref: str) -> int | None:
    m = re.fullmatch(r"doc:(\d+)", ref or "")
    return int(m.group(1)) if m else None


async def _ejecutar_vinculado(c: ConsolidadoDocumento) -> tuple[dict, dict, list[dict]]:
    """(fuente, resultado, filas del panel) de un consolidado de documento con datos frescos. Las filas quitadas no entran;
    `filas` trae id y rótulo de lo que se ve y de lo quitado (para devolverlo)."""
    caps = _capacidades()
    cap, f = await svc.fuente(caps, str((c.configuracion or {}).get("fuente") or ""))
    cfg = svc.motor.normalizar_config(c.configuracion or {}, f)
    todas = await svc.filas_de(caps, cap, f, [] if (cfg.get("agregados") or c.excluidos) else cfg["filtros"])
    resultado = svc.motor.ejecutar(f, vinc.filas_sin_excluidos(todas, c.excluidos or []), cfg)
    textos = [k for k in cfg["columnas"] if (f.campo(k) is not None and f.campo(k).tipo in ("texto", "lista"))][:2] or cfg["columnas"][:1]
    por_id = {svc.motor.id_de(x): x for x in todas}

    def rotulo(x: dict) -> str:
        return " · ".join(svc.motor.texto_de(x.get(k)) for k in textos if not svc.motor.vacio(x.get(k))) or svc.motor.id_de(x)

    filas = [{"id": i, "rotulo": rotulo(por_id[i]) if i in por_id else i, "quitada": False} for i in resultado.get("ids") or []]
    filas += [{"id": i, "rotulo": rotulo(por_id[i]), "quitada": True} for i in c.excluidos or [] if i in por_id]
    return {**f.como_dict(), "capacidad": cap}, resultado, filas


async def _vinculado(sesion: AsyncSession, cid: int) -> ConsolidadoDocumento:
    c = await sesion.get(ConsolidadoDocumento, cid)
    if c is None:
        raise HTTPException(404, "Ese consolidado ya no está vinculado a un documento.")
    return c


async def _congelar_si_firmado(sesion: AsyncSession, c: ConsolidadoDocumento) -> None:
    from tiqsi.modulo import opcional

    doc_id = _doc_id(c.documento)
    docs = opcional("documentos.v1") if doc_id and not c.congelado else None
    if docs is None:
        return
    d = (await docs.descripciones([doc_id])).get(doc_id)
    if d and d.get("estado") in ("FIRMADO", "ENVIADO", "OBSERVADO_ENVIADO", "ARCHIVADO"):
        c.congelado = True
        await sesion.commit()


def _abierto_por_alguien(doc_id: int) -> bool:
    """¿Alguien tiene el documento abierto ahora (latido de presencia)? Entonces lo pone al día su editor, no el servidor."""
    from app.servicios import presencia

    return any(l.documento_id == doc_id for l in presencia._registro.values())


async def _empujar(cid: int, documento: str, nodo: dict, usuario_id: int) -> str:
    """La tabla nueva al documento, si nadie lo edita (Gestión documental la reemplaza por su camino del guardado, que
    compila el PDF: tarda segundos, así que corre DESPUÉS de responder; ver `_poner_al_dia`)."""
    from tiqsi.modulo import opcional

    doc_id = _doc_id(documento)
    if doc_id is None:
        return "no_existe"
    if _abierto_por_alguien(doc_id):
        return "en_edicion"
    docs = opcional("documentos.v1")
    if docs is None:
        return "sin_modulo"
    try:
        r = await docs.tabla_vinculada(doc_id, nodo, usuario_id)
    except Exception:  # noqa: BLE001 — la tabla del documento se pone al día al abrirlo; el cambio ya quedó guardado
        log.exception("No se pudo poner al día la tabla del consolidado %s en %s", cid, documento)
        return "sin_modulo"
    estado = str((r or {}).get("estado") or "sin_modulo")
    if estado == "congelado":
        from app.db import SesionAsincrona

        async with SesionAsincrona() as s:
            c = await s.get(ConsolidadoDocumento, cid)
            if c is not None:
                c.congelado = True
                await s.commit()
    return estado


async def _respuesta(c: ConsolidadoDocumento, usuario: Usuario, tareas: BackgroundTasks | None = None) -> dict:
    """El consolidado, sus filas y la tabla del documento. Con `tareas`, la tabla nueva va al documento después de responder."""
    fuente, resultado, filas = await _ejecutar_vinculado(c)
    nodo = vinc.nodo_tabla(c.id, c.version, resultado, c.tabla, svc.motor.Fuente.desde_dict(fuente))
    salida = {"consolidado": vinc.resumen(c, resultado), "nodo": nodo, "filas": filas,
              "fuente": {"clave": fuente["clave"], "nombre": fuente["nombre"], "campos": [{"clave": x["clave"], "etiqueta": x["etiqueta"], "tipo": x["tipo"]} for x in fuente["campos"]],
                         "agregar": fuente.get("agregar")}}
    if tareas is not None:
        doc_id = _doc_id(c.documento)
        if _es_hoja(c.documento):
            estado = "al_abrir"
        elif c.congelado:
            estado = "congelado"
        elif doc_id is not None and _abierto_por_alguien(doc_id):
            estado = "en_edicion"
        else:
            estado = "en_curso"
            tareas.add_task(_empujar, c.id, c.documento, nodo, usuario.id)
        salida["documento"] = {"estado": estado, "mensaje": _ESTADOS_ESCRITURA.get(estado, "")}
    return salida


@router.get("/documentos")
async def vinculados(documento: str = Query("", max_length=40), tema: str = Query("", max_length=20),
                     _: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Los consolidados de un documento (para su editor: id y versión) o de un tema (para el laboratorio, con el número y
    el asunto del documento)."""
    from tiqsi.modulo import opcional

    q = select(ConsolidadoDocumento).order_by(ConsolidadoDocumento.actualizado_en.desc())
    if documento:
        q = q.where(ConsolidadoDocumento.documento == documento)
    filas = list((await sesion.execute(q.limit(300))).scalars().all())
    # El tema lo dice la PLANTILLA de origen (su `caso` en consolidados.yml), no el guardado al vincular: si una plantilla
    # cambia de tema (2026-11-12, «Artículos pedidos para el Presupuesto 2027» pasó de inversión a proyectos de ley), sus
    # consolidados de documento la siguen sin tocar la base. El guardado queda para lo que no nace de una plantilla.
    derivados: dict[str, str] = {}
    for c in filas:
        if c.origen not in derivados:
            derivados[c.origen] = await _tema_de_origen(sesion, c.origen)
    tema_de = {c.id: derivados.get(c.origen, "") or c.tema for c in filas}
    if tema:
        filas = [c for c in filas if tema_de[c.id] == tema]
    docs = opcional("documentos.v1")
    ids = {i for i in (_doc_id(c.documento) for c in filas) if i}
    descr = await docs.descripciones(ids) if docs is not None and ids else {}
    nombres = await _nombres(sesion, [c.actualizado_por or c.creado_por for c in filas])
    salida = []
    for c in filas:
        d = descr.get(_doc_id(c.documento) or 0) or {}
        congelado = c.congelado or d.get("estado") in ("FIRMADO", "ENVIADO", "OBSERVADO_ENVIADO", "ARCHIVADO")
        hoja = _es_hoja(c.documento)
        salida.append({**vinc.resumen(c), "tema": tema_de[c.id], "congelado": congelado, "actualizado_por_nombre": nombres.get(c.actualizado_por or c.creado_por or 0, ""),
                       "documento_numero": d.get("vigente") or (f"Hoja {c.documento.split(':')[1]}" if hoja else ""),
                       "documento_asunto": d.get("asunto") or "", "documento_estado": d.get("estado") or "",
                       "documento_existe": bool(d) or docs is None or hoja})
    return {"consolidados": salida}


class NuevoVinculado(BaseModel):
    documento: str = Field(pattern=RE_REFERENCIA, max_length=40)
    nombre: str = Field(min_length=1, max_length=200)
    configuracion: Configuracion
    tabla: dict = Field(default_factory=dict)
    origen: str = Field("", max_length=80)
    tema: str = Field("", max_length=20)
    # Las filas de la plantilla que no van (el oficio con varios CUI: las que se desmarcaron o filtraron en su ventana).
    excluidos: list[str] = Field(default_factory=list, max_length=5000)
    # El documento ya trae el cuadro como foto (el oficio con varios CUI): la primera tabla sin vínculo pasa a ser esta.
    adoptar: bool = False


async def _tema_de_origen(sesion: AsyncSession, origen: str) -> str:
    """El tema (el `caso` del YAML) de un consolidado de documento que nace de un predefinido o de un guardado que nació de
    uno: así se ve en el laboratorio de su tema. Sin eso, vacío."""
    clave = ""
    if origen.startswith("predefinido:"):
        clave = origen.split(":", 1)[1]
    elif origen.startswith("guardado:") and origen.split(":", 1)[1].isdigit():
        g = await sesion.get(Consolidado, int(origen.split(":", 1)[1]))
        clave = g.predefinido if g is not None else ""
    return next((str(p["caso"]) for p in svc.predefinidos() if p["clave"] == clave), "") if clave else ""


@router.post("/documentos", status_code=201)
async def vincular(datos: NuevoVinculado, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """UN CONSOLIDADO NUEVO PARA UNA TABLA DE UN DOCUMENTO, copiado de su plantilla. Devuelve la tabla (`nodo`) para que el
    editor la inserte; con `adoptar`, Gestión documental cambia la primera tabla sin vínculo del documento por esta."""
    _puede_escribir(usuario)
    try:
        await svc.fuente(_capacidades(), datos.configuracion.fuente)
    except svc.FuenteDesconocida as e:
        raise HTTPException(404, str(e)) from e
    cfg = datos.configuracion.model_dump()
    cfg.pop("excluidos", None)
    tema = await _tema_de_origen(sesion, datos.origen) or datos.tema
    c = ConsolidadoDocumento(documento=datos.documento, nombre=datos.nombre.strip(), configuracion=cfg,
                             tabla=vinc.tabla_por_defecto(datos.tabla), excluidos=list(dict.fromkeys(str(x) for x in datos.excluidos if str(x).strip())), origen=datos.origen, tema=tema, version=1,
                             creado_por=usuario.id, actualizado_por=usuario.id)
    sesion.add(c)
    await sesion.commit()
    await sesion.refresh(c)
    salida = await _respuesta(c, usuario)
    if datos.adoptar and not _es_hoja(c.documento):
        from tiqsi.modulo import opcional

        docs = opcional("documentos.v1")
        estado = "sin_modulo"
        if docs is not None:
            try:
                estado = str((await docs.tabla_vinculada(_doc_id(c.documento), salida["nodo"], usuario.id, adoptar=True) or {}).get("estado") or "")
            except Exception:  # noqa: BLE001
                estado = "sin_modulo"
        salida["documento"] = {"estado": estado, "mensaje": _ESTADOS_ESCRITURA.get(estado, "")}
    return salida


@router.get("/documentos/{cid}")
async def vinculado(cid: int, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    c = await _vinculado(sesion, cid)
    await _congelar_si_firmado(sesion, c)
    try:
        return await _respuesta(c, usuario)
    except svc.FuenteDesconocida as e:
        raise HTTPException(404, str(e)) from e


class CambioVinculado(BaseModel):
    nombre: str = Field("", max_length=200)
    configuracion: Configuracion
    tabla: dict | None = None
    version_base: int = Field(ge=1)


@router.put("/documentos/{cid}")
async def cambiar_vinculado(cid: int, datos: CambioVinculado, tareas: BackgroundTasks, usuario: Usuario = Depends(usuario_actual),
                            sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """La configuración entera (el Generador con `&d=<id>`). Con `version_base`: si otro la cambió desde que se abrió (desde
    Consolidados o desde el documento), 409 con la versión de ahora, para no pisarlo."""
    _puede_escribir(usuario)
    c = (await sesion.execute(select(ConsolidadoDocumento).where(ConsolidadoDocumento.id == cid).with_for_update())).scalar_one_or_none()
    if c is None:
        raise HTTPException(404, "Ese consolidado ya no está vinculado a un documento.")
    await _congelar_si_firmado(sesion, c)
    if c.congelado:
        raise HTTPException(409, {"codigo": "congelado", "mensaje": "El documento ya se firmó: su tabla no cambia."})
    if c.version != datos.version_base:
        raise HTTPException(409, {"codigo": "consolidado_modificado", "version": c.version,
                                  "mensaje": "Alguien cambió este consolidado (aquí o desde su documento) mientras lo tenía abierto: vuelva a abrirlo."})
    if datos.configuracion.fuente != (c.configuracion or {}).get("fuente"):
        raise HTTPException(422, "La tabla de un documento no cambia de fuente: arme otra.")
    cfg = datos.configuracion.model_dump()
    c.excluidos = list(dict.fromkeys(str(x) for x in cfg.pop("excluidos", []) or [] if str(x).strip()))
    c.configuracion = cfg
    if datos.nombre.strip():
        c.nombre = datos.nombre.strip()
    if datos.tabla is not None:
        c.tabla = vinc.tabla_por_defecto(datos.tabla)
    c.version += 1
    c.actualizado_por = usuario.id
    await sesion.commit()
    await sesion.refresh(c)
    return await _respuesta(c, usuario, tareas)


class Operacion(BaseModel):
    op: str = Field(max_length=20)
    id: str = Field("", max_length=120)
    a: int | None = Field(None, ge=0, le=5000)
    columnas: list[str] = Field(default_factory=list, max_length=40)
    ids: list[str] = Field(default_factory=list, max_length=5000)
    campo: str = Field("", max_length=80)
    texto: str = Field("", max_length=120)
    valor: bool = False
    # Con `empujar` el servidor pone al día el documento si nadie lo edita; el editor que la manda la inserta él mismo.
    empujar: bool = False


@router.post("/documentos/{cid}/operar")
async def operar(cid: int, datos: Operacion, tareas: BackgroundTasks, usuario: Usuario = Depends(usuario_actual),
                 sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """UNA OPERACIÓN DESDE EL DOCUMENTO, sobre la última versión (no pide `version_base`: agregar, quitar o mover una fila
    no choca con lo que otro cambió en otro detalle). → la tabla nueva y la versión."""
    _puede_escribir(usuario)
    c = (await sesion.execute(select(ConsolidadoDocumento).where(ConsolidadoDocumento.id == cid).with_for_update())).scalar_one_or_none()
    if c is None:
        raise HTTPException(404, "Ese consolidado ya no está vinculado a un documento.")
    await _congelar_si_firmado(sesion, c)
    if c.congelado:
        raise HTTPException(409, {"codigo": "congelado", "mensaje": "El documento ya se firmó: su tabla no cambia."})
    try:
        _, f = await svc.fuente(_capacidades(), str((c.configuracion or {}).get("fuente") or ""))
        ids = []
        if datos.op in ("mover", "orden"):
            _, resultado, _ = await _ejecutar_vinculado(c)
            ids = resultado.get("ids") or []
        cfg, tabla, excluidos = vinc.aplicar(datos.model_dump(), c.configuracion or {}, c.tabla or {}, c.excluidos or [], ids,
                                             {x.clave for x in f.campos})
    except svc.FuenteDesconocida as e:
        raise HTTPException(404, str(e)) from e
    except vinc.OperacionInvalida as e:
        raise HTTPException(422, str(e)) from e
    c.configuracion, c.tabla, c.excluidos = cfg, tabla, excluidos
    c.version += 1
    c.actualizado_por = usuario.id
    await sesion.commit()
    await sesion.refresh(c)
    return await _respuesta(c, usuario, tareas if datos.empujar else None)


@router.delete("/documentos/{cid}")
async def desvincular(cid: int, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """DESVINCULAR: la tabla del documento queda como está (una foto) y ya no se pone al día."""
    _puede_escribir(usuario)
    c = await _vinculado(sesion, cid)
    await sesion.delete(c)
    await sesion.commit()
    return {"ok": True}
