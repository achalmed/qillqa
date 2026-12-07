"""backend/app/api/almacenamiento.py — Administración → Datos y almacenamiento (2026-11-23; servicios/almacenamiento.py).

Todo es del administrador (`solo_administrador`). Medir solo lee; cada limpieza se pide dos veces: `GET` da la vista previa
(cuánto y qué) y `POST` con `confirmar: true` la aplica. Lo apartado va a una papelera con 30 días y se puede restaurar.
"""
from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import obtener_sesion
from app.modelos import Usuario
from app.seguridad import solo_administrador
from app.servicios import almacenamiento as alm
from app.servicios import respaldos as resp

log = logging.getLogger("qillqa.almacenamiento")
router = APIRouter(prefix="/api/admin/almacenamiento", tags=["almacenamiento"])


@router.get("")
async def medir(_: Usuario = Depends(solo_administrador), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Cuánto ocupa cada base y cada lugar de archivos, las limpiezas que hay y la papelera."""
    return {**await alm.medir(sesion), "limpiezas": [{"clave": k, **v} for k, v in alm.LIMPIEZAS.items()],
            "papelera": alm.lotes_papelera(), "plazo_dias": alm.PLAZO_PAPELERA_DIAS}


@router.get("/limpiezas/{clave}")
async def vista_previa(clave: str, _: Usuario = Depends(solo_administrador)) -> dict:
    try:
        return await alm.vista_previa(clave)
    except KeyError:
        raise HTTPException(404, "Esa limpieza no existe.") from None


class Confirmacion(BaseModel):
    confirmar: bool = False


@router.post("/limpiezas/{clave}")
async def aplicar(clave: str, datos: Confirmacion, usuario: Usuario = Depends(solo_administrador)) -> dict:
    if not datos.confirmar:
        raise HTTPException(422, "Primero mire la vista previa y confirme.")
    try:
        return await alm.aplicar(clave, usuario.nombre_usuario)
    except KeyError:
        raise HTTPException(404, "Esa limpieza no existe.") from None


@router.post("/papelera/{lote}/restaurar")
async def restaurar(lote: str, usuario: Usuario = Depends(solo_administrador)) -> dict:
    try:
        hecho = alm.restaurar(lote)
    except LookupError as e:
        raise HTTPException(404, str(e)) from None
    log.info("Almacenamiento: %s restauró el lote %s (%s archivos).", usuario.nombre_usuario, lote, hecho["archivos"])
    return hecho


# --- los respaldos (2026-11-23; servicios/respaldos.py) -------------------------------------------------------------

AJUSTE_VERIFICADOS = "respaldos_verificados"


async def _verificados(sesion: AsyncSession) -> dict:
    from app.modelos import Ajuste

    fila = await sesion.get(Ajuste, {"despacho_id": 1, "clave": AJUSTE_VERIFICADOS})
    return dict(fila.valor or {}) if fila else {}


@router.get("/respaldos")
async def respaldos(_: Usuario = Depends(solo_administrador), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """La lista, el disco, el programador, la política, el respaldo en curso y lo que la política dejaría de guardar."""
    import asyncio

    from app.servicios import respaldos_retencion as ret

    lista = await asyncio.to_thread(resp.listar, await _verificados(sesion))
    politica = resp.leer_politica()
    validos = resp.ultimo_valido(lista)
    sobran = ret.sobran([x["nombre"] for x in lista], politica, validos)
    return {"respaldos": lista, "disco": resp.disco(), "programador": await asyncio.to_thread(resp.programador),
            "politica": politica, "frecuencias": list(ret.FRECUENCIAS), "trabajo": resp.trabajo(),
            "ultimo_valido": sorted(validos), "sobran": sobran}


@router.post("/respaldos/{nombre}/verificar")
async def verificar(nombre: str, usuario: Usuario = Depends(solo_administrador), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    import asyncio

    from app.modelos import Ajuste

    try:
        r = await asyncio.to_thread(resp.verificar, nombre)
    except LookupError as e:
        raise HTTPException(404, str(e)) from None
    fila = await sesion.get(Ajuste, {"despacho_id": 1, "clave": AJUSTE_VERIFICADOS})
    valor = {**(dict(fila.valor or {}) if fila else {}), nombre: {"ok": r["ok"], "en": r["en"], "por": usuario.nombre_usuario}}
    if fila:
        fila.valor = valor
    else:
        sesion.add(Ajuste(despacho_id=1, clave=AJUSTE_VERIFICADOS, valor=valor))
    await sesion.commit()
    return r


@router.get("/respaldos/{nombre}/archivos/{archivo}")
async def descargar(nombre: str, archivo: str, peticion: Request, usuario: Usuario = Depends(solo_administrador)):
    from app.api.archivos import enviar_archivo

    try:
        ruta = resp.archivo(nombre, archivo)
    except LookupError as e:
        raise HTTPException(404, str(e)) from None
    log.info("Respaldos: %s descargó %s/%s.", usuario.nombre_usuario, nombre, archivo)
    return enviar_archivo(ruta, ruta.name, "application/sql" if ruta.suffix == ".sql" else "application/octet-stream", peticion)


@router.get("/respaldos/{nombre}/restaurar")
async def pasos_para_restaurar(nombre: str, _: Usuario = Depends(solo_administrador)) -> dict:
    """Los pasos para restaurarlo en la instancia de prueba. Restaurar producción no es un botón."""
    try:
        return {"pasos": resp.pasos_para_restaurar(nombre)}
    except LookupError as e:
        raise HTTPException(404, str(e)) from None


class Borrado(BaseModel):
    escrito: str = Field(max_length=200)


@router.post("/respaldos/{nombre}/borrar")
async def borrar(nombre: str, datos: Borrado, usuario: Usuario = Depends(solo_administrador),
                 sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    import asyncio

    lista = await asyncio.to_thread(resp.listar, await _verificados(sesion))
    try:
        hecho = await asyncio.to_thread(resp.borrar, nombre, datos.escrito, lista)
    except LookupError as e:
        raise HTTPException(404, str(e)) from None
    except ValueError as e:
        raise HTTPException(422, str(e)) from None
    log.info("Respaldos: %s borró %s.", usuario.nombre_usuario, nombre)
    return hecho


class Creacion(BaseModel):
    simular: bool = False


@router.post("/respaldos")
async def crear(datos: Creacion, usuario: Usuario = Depends(solo_administrador)) -> dict:
    try:
        t = await resp.crear(datos.simular)
    except RuntimeError as e:
        raise HTTPException(409, str(e)) from None
    log.info("Respaldos: %s lanzó un respaldo%s.", usuario.nombre_usuario, " simulado" if datos.simular else "")
    return t


@router.get("/respaldos-trabajo")
async def trabajo(_: Usuario = Depends(solo_administrador)) -> dict:
    return resp.trabajo()


class Politica(BaseModel):
    hora: str = Field(max_length=5)
    frecuencia: str = Field(max_length=20)
    diarios: int = Field(ge=0, le=90)
    semanales: int = Field(ge=0, le=52)
    mensuales: int = Field(ge=0, le=36)
    aplicar: bool = False


@router.put("/respaldos-politica")
async def politica(datos: Politica, usuario: Usuario = Depends(solo_administrador)) -> dict:
    import asyncio

    r = await asyncio.to_thread(resp.guardar_politica, datos.model_dump(exclude={"aplicar"}), datos.aplicar)
    log.info("Respaldos: %s guardó la política %s (aplicada: %s).", usuario.nombre_usuario, r["politica"], r["aplicado"])
    return r


# --- el centro de optimización (2026-11-23): resumen, archivos sin uso, papelera y «optimizar lo seguro» -------------


@router.get("/resumen")
async def resumen(_: Usuario = Depends(solo_administrador), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Arriba de la sección: cuánto se usa (por categoría), cuánto se puede liberar sin riesgo y el último respaldo."""
    import asyncio

    m = await alm.medir(sesion)
    categorias = alm.por_categoria(m["archivos"], m["base_de_datos"]["bases"])
    segura = await alm.vista_segura()
    sin = await alm.sin_uso()
    papelera_ = await alm.papelera()
    lista = await asyncio.to_thread(resp.listar, await _verificados(sesion))
    completos = [x for x in lista if x["completo"]]
    prog = await asyncio.to_thread(resp.programador)
    return {"categorias": categorias, "total": sum(c["bytes"] for c in categorias if c["clave"] != "respaldos"),
            "respaldos_bytes": next((c["bytes"] for c in categorias if c["clave"] == "respaldos"), 0),
            "liberable": {"seguro": segura["bytes"], "sin_uso": sin["alta"]["bytes"], "revisar": sin["revisar"]["bytes"],
                          "papelera": sum(x["bytes"] for x in papelera_)},
            "tarjetas": {"cache": sum(p["bytes"] for p in segura["partes"] if p["clave"].startswith("cache_")),
                         "registros": next(p["bytes"] for p in segura["partes"] if p["clave"] == "registros_viejos"),
                         "latex": next(p["bytes"] for p in segura["partes"] if p["clave"] == "latex_intermedios"),
                         "sin_uso": sin["alta"]["bytes"], "sin_uso_revisar": sin["revisar"]["bytes"],
                         # Por tarjeta (2026-11-23): el chat, la Mediateca (lo seguro y lo de revisar) y recibidos.
                         "chat_sin_uso": sum(x["bytes"] for x in sin["elementos"] if x["origen"] == "chat"),
                         # Lo que ocupan los adjuntos de mensajes de más de 90 días (2026-11-23: «Libera 1,5 MB» confundía
                         # con los 533 MB del chat).
                         "chat_adjuntos_90": sum(x["bytes"] for x in await alm.adjuntos_del_chat(90, 0)),
                         "mediateca_sin_uso": sum(x["bytes"] for x in sin["elementos"] if x["origen"].startswith("mediateca") and x["certeza"] == "alta"),
                         "mediateca_revisar": sum(x["bytes"] for x in sin["elementos"] if x["origen"].startswith("mediateca") and x["certeza"] == "revisar"),
                         "recibidos_sin_ficha": sum(x["bytes"] for x in sin["elementos"] if x["origen"] == "recibidos"),
                         "papelera_vencida": (await alm.vista_previa("papelera_vencida"))["bytes"],
                         "papelera": sum(x["bytes"] for x in papelera_), "papelera_elementos": len(papelera_)},
            "respaldo": {"ultimo": completos[0] if completos else None, "disco": resp.disco(), "programador": prog},
            "medido_en": m["medido_en"]}


@router.get("/sin-uso")
async def sin_uso(_: Usuario = Depends(solo_administrador)) -> dict:
    return await alm.sin_uso()


class Elegidos(BaseModel):
    ids: list[str] = Field(default_factory=list, max_length=5000)
    confirmar: bool = False


@router.post("/sin-uso/apartar")
async def apartar(datos: Elegidos, usuario: Usuario = Depends(solo_administrador)) -> dict:
    if not datos.confirmar or not datos.ids:
        raise HTTPException(422, "Elija qué apartar y confirme.")
    return await alm.apartar(datos.ids, usuario.nombre_usuario)


@router.get("/miniatura")
async def miniatura(id: str, peticion: Request, _: Usuario = Depends(solo_administrador)):
    from app.api.archivos import enviar_archivo

    ruta = alm.ruta_de_miniatura(id)
    if ruta is None:
        raise HTTPException(404, "Sin vista previa.")
    tipo = {".png": "image/png", ".webp": "image/webp", ".gif": "image/gif"}.get(ruta.suffix.lower(), "image/jpeg")
    return enviar_archivo(ruta, ruta.name, tipo, peticion)


@router.get("/papelera-elementos")
async def papelera_elementos(_: Usuario = Depends(solo_administrador)) -> dict:
    return {"elementos": await alm.papelera(), "plazo_dias": alm.PLAZO_PAPELERA_DIAS}


@router.post("/papelera-elementos/restaurar")
async def restaurar_elementos(datos: Elegidos, usuario: Usuario = Depends(solo_administrador)) -> dict:
    hecho = await alm.restaurar_elementos(datos.ids)
    log.info("Papelera: %s restauró %s elementos.", usuario.nombre_usuario, hecho["restaurados"])
    return hecho


@router.post("/papelera-elementos/eliminar")
async def eliminar_elementos(datos: Elegidos, usuario: Usuario = Depends(solo_administrador)) -> dict:
    if not datos.confirmar or not datos.ids:
        raise HTTPException(422, "Elija qué eliminar para siempre y confirme.")
    return await alm.eliminar_elementos(datos.ids, usuario.nombre_usuario)


@router.post("/papelera-elementos/vaciar")
async def vaciar_papelera(datos: Elegidos, usuario: Usuario = Depends(solo_administrador)) -> dict:
    """Todo lo de la papelera, para siempre (de aquí y de la Mediateca)."""
    if not datos.confirmar:
        raise HTTPException(422, "Confirme que quiere vaciar la papelera.")
    return await alm.eliminar_elementos([x["id"] for x in await alm.papelera()], usuario.nombre_usuario)


@router.get("/optimizar")
async def optimizar_vista(_: Usuario = Depends(solo_administrador)) -> dict:
    return await alm.vista_segura()


@router.post("/optimizar")
async def optimizar(datos: Confirmacion, usuario: Usuario = Depends(solo_administrador)) -> dict:
    if not datos.confirmar:
        raise HTTPException(422, "Primero mire lo que se libera y confirme.")
    return await alm.optimizar_seguro(usuario.nombre_usuario)



# --- los archivos del chat y las limpiezas juntas (2026-11-23) --------------------------------------------------------


@router.get("/chat")
async def archivos_del_chat(dias: int = 90, mb: float = 0, _: Usuario = Depends(solo_administrador)) -> dict:
    """Los archivos del chat: los que ningún mensaje nombra y los adjuntos viejos o pesados de mensajes que siguen."""
    sin = await alm.sin_uso()
    return {"huerfanos": [x for x in sin["elementos"] if x["origen"] == "chat"],
            "adjuntos": await alm.adjuntos_del_chat(max(0, dias), int(max(0.0, mb) * 1024 * 1024))}


class AdjuntosElegidos(Elegidos):
    dias: int = Field(90, ge=0, le=3650)
    mb: float = Field(0, ge=0, le=10000)


@router.post("/chat/adjuntos/apartar")
async def apartar_adjuntos(datos: AdjuntosElegidos, usuario: Usuario = Depends(solo_administrador)) -> dict:
    """A la papelera (30 días) los adjuntos elegidos; sus mensajes quedan con «archivo eliminado». Telegram no se toca."""
    if not datos.confirmar or not datos.ids:
        raise HTTPException(422, "Elija qué adjuntos apartar y confirme.")
    return await alm.apartar_adjuntos(datos.ids, usuario.nombre_usuario, datos.dias, int(datos.mb * 1024 * 1024))


class Partes(BaseModel):
    claves: list[str] = Field(default_factory=list, max_length=10)
    confirmar: bool = False


@router.post("/combinado/vista")
async def combinado_vista(datos: Partes, _: Usuario = Depends(solo_administrador)) -> dict:
    return await alm.vista_combinada(datos.claves)


@router.post("/combinado")
async def combinado(datos: Partes, usuario: Usuario = Depends(solo_administrador)) -> dict:
    if not datos.confirmar or not datos.claves:
        raise HTTPException(422, "Elija qué limpiar, mire la vista previa y confirme.")
    return await alm.aplicar_combinado(datos.claves, usuario.nombre_usuario)
