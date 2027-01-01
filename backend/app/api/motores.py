"""backend/app/api/motores.py — Administración › Motores (2026-12-25; servicios/motores.py). Todo es del administrador.

Lo que hace esperar (sondear, probar, preguntar a PyPI) corre en un hilo: la API sigue atendiendo."""
from __future__ import annotations

import asyncio
import logging

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from raphi import trabajos
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import obtener_sesion
from app.modelos import Ajuste, Usuario
from app.seguridad import solo_administrador
from app.servicios import motores
from app.servicios.eventos_bandeja import anotar_bitacora

registro = logging.getLogger(__name__)
router = APIRouter(prefix="/api/admin/motores", tags=["motores"])


async def _guardado(sesion: AsyncSession) -> dict:
    fila = await sesion.get(Ajuste, {"despacho_id": 1, "clave": motores.CLAVE})
    return motores.normalizar(fila.valor if fila else None)


async def _guardar(sesion: AsyncSession, cambiar) -> dict:
    """Pasa lo guardado por `cambiar` con la fila tomada: dos cambios a la vez no se pisan."""
    fila = await sesion.get(Ajuste, {"despacho_id": 1, "clave": motores.CLAVE}, with_for_update=True, populate_existing=True)
    valor = motores.normalizar(cambiar(motores.normalizar(fila.valor if fila else None)))
    if fila is None:
        sesion.add(Ajuste(despacho_id=1, clave=motores.CLAVE, valor=valor))
    else:
        fila.valor = valor
    return valor


async def _panorama(sesion: AsyncSession, forzar: bool = False, guardada: bool = False) -> dict:
    guardado = await _guardado(sesion)
    version = str((await sesion.execute(text("SHOW server_version"))).scalar_one()).split(" ")[0]
    p = await asyncio.to_thread(motores.panorama, guardado, forzar, guardada)
    for m in p["motores"]:
        if m["id"] == "postgres":
            m["version"], m["estado"] = version, "ok"            # acaba de contestar
    try:
        p["errores"] = await trabajos.fallos()
    except Exception:                                            # Raphi apagado o su base sin preparar: la pantalla abre igual
        registro.warning("Motores: no se pudieron leer los trabajos fallidos de Raphi.", exc_info=True)
        p["errores"] = []
    return p


@router.get("")
async def ver(actualizar: bool = False, _: Usuario = Depends(solo_administrador), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Cada motor con su versión, su estado, quién lo usa y su última prueba; y lo que hay libre en la computadora."""
    return await _panorama(sesion, actualizar)


class Cambio(BaseModel):
    motor: str | None = None
    encendido: bool | None = None
    trabajos: int | None = None


@router.put("")
async def cambiar(datos: Cambio, quien: Usuario = Depends(solo_administrador), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Encender o apagar un motor opcional en Raphi, o cambiar cuántos trabajos corren a la vez."""
    mover = datos.motor is not None and datos.encendido is not None
    if not mover and datos.trabajos is None:
        raise HTTPException(422, "No hay nada que cambiar.")
    if mover and datos.motor not in motores.apagables():
        raise HTTPException(422, "Ese motor no se puede apagar.")
    if datos.trabajos is not None and not 1 <= datos.trabajos <= motores.tope_trabajos():
        raise HTTPException(422, f"Entre 1 y {motores.tope_trabajos()} trabajos a la vez.")

    def aplicar(v: dict) -> dict:
        if mover:
            v["apagados"] = [a for a in v["apagados"] if a != datos.motor] + ([] if datos.encendido else [datos.motor])
        if datos.trabajos is not None:
            v["trabajos"] = datos.trabajos
        return v

    valor = await _guardar(sesion, aplicar)
    if mover:
        await anotar_bitacora(sesion, quien, "motor_encendido" if datos.encendido else "motor_apagado", motores.ficha(datos.motor)["nombre"])
    if datos.trabajos is not None:
        await anotar_bitacora(sesion, quien, "motores_trabajos", f"{datos.trabajos} a la vez")
    await sesion.commit()
    motores.aplicar(valor)
    return await _panorama(sesion, guardada=True)


@router.post("/{ident}/probar")
async def probar(ident: str, _: Usuario = Depends(solo_administrador), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Lo hace trabajar con una muestra inventada y guarda el resultado, el tiempo y la memoria."""
    if ident == "postgres":
        return {"ok": True, "detalle": "Acaba de contestar", "ms": 0, "pico": 0}
    try:
        resultado = await asyncio.to_thread(motores.probar, ident)
    except motores.ErrorMotor as e:
        raise HTTPException(409, str(e)) from None
    await _guardar(sesion, lambda v: {**v, "pruebas": {**v["pruebas"], ident: resultado}})
    await sesion.commit()
    return resultado


@router.post("/{ident}/descargar", status_code=202)
async def descargar(ident: str, _: Usuario = Depends(solo_administrador)) -> dict:
    """Empieza a bajar el modelo que falta; el avance se ve en `GET`."""
    try:
        motores.descargar(ident)
    except motores.ErrorMotor as e:
        raise HTTPException(409, str(e)) from None
    return {"estado": "bajando"}


@router.get("/versiones")
async def versiones(_: Usuario = Depends(solo_administrador)) -> dict[str, dict]:
    """Versiones nuevas y avisos de seguridad, según PyPI. Solo cuando se pide: sale a internet."""
    return await asyncio.to_thread(motores.versiones_nuevas)
