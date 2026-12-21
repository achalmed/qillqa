"""backend/app/api/telefono.py — lo que lee la app del teléfono (chaski; Fase 13, M2): lo del día en pocas cifras, para el
widget «Hoy», y quién llama (2026-12-21, docs/decisiones.md §El widget «Hoy» y §Saber quién llama).

`GET /api/telefono/hoy`: lo que espera firma y envío, las actividades de hoy y los recibidos a cargo de quien pregunta.
Nada se calcula aquí: cada cifra la da el módulo dueño por su contrato de Tiqsi, con la misma regla de su pantalla.

La pantalla de inicio la ve cualquiera que mire el teléfono, así que la respuesta no trae lo que no debe estar ahí, y no
que la app lo esconda: de los documentos y los recibidos, solo cuántos (ni número, ni asunto, ni remitente); de la agenda,
la hora y el título de lo confirmado y publicado, sin lugar ni participantes. Lo reservado no viaja ni se cuenta, tampoco
para su dueño.

`GET /api/telefono/directorio?desde=<marca>`: nombre, cargo, institución y teléfonos de las personas vigentes del Directorio, por
diferencias y con las bajas (`servicios/quien_llama.py`). La cuenta de invitado no lo lee: consulta el Directorio en pantalla, pero
no se lleva una copia.

Cada una vale con una sesión o con el token de su alcance («hoy», «llamadas»), que no abre ninguna otra ruta (`ALCANCES_STUDIO`).

`GET /api/telefono/app` y `/app/apk`: la versión publicada de la app y su APK, para instalarla o actualizarla desde Qillqa
(`servicios/app_android.py`). Solo con sesión: ningún token del teléfono la descarga.
"""
from __future__ import annotations

from datetime import datetime
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import Response
from sqlalchemy.ext.asyncio import AsyncSession
from tiqsi.modulo import opcional

from app.api.archivos import enviar_archivo
from app.config import config
from app.db import obtener_sesion
from app.modelos import Usuario
from app.seguridad import usuario_actual, usuario_o_studio
from app.servicios import app_android as svc_app
from app.servicios import modulos as svc_modulos
from app.servicios import quien_llama as svc_quien_llama

router = APIRouter(prefix="/api/telefono", tags=["telefono"])

POR_FIRMAR, POR_ENVIAR = "APROBADO", "FIRMADO"   # los estados de «Por firmar» y «Por enviar» de la Bandeja
MAX_RECIBIDOS = 5000                             # el tope del contrato: aquí se cuentan, no se listan


async def _documentos() -> dict | None:
    docs = opcional("documentos.v1")
    if docs is None:
        return None
    cuantos = await docs.cuantos_por_estado()
    return {"por_firmar": cuantos.get(POR_FIRMAR, 0), "por_enviar": cuantos.get(POR_ENVIAR, 0)}


async def _agenda(sesion: AsyncSession, fecha: str) -> dict | None:
    agenda = opcional("agenda.v1")
    if agenda is None or not await svc_modulos.activo(sesion, "tareas"):
        return None
    dia = await agenda.programacion_del_dia(fecha)
    return {"n": dia["n"], "actividades": [{"hora": a["hora"], "titulo": a["titulo"]} for a in dia["actividades"]]}


async def _recibidos(sesion: AsyncSession, usuario: Usuario) -> dict | None:
    recibidos = opcional("recibidos.v1")
    if recibidos is None or not await svc_modulos.activo(sesion, "recibidos"):
        return None
    lista = await recibidos.listar({"responsable": str(usuario.id), "estado": "abiertas"}, limite=MAX_RECIBIDOS)
    return {"asignados": lista["total"], "vencidos": sum(1 for x in lista["items"] if x.get("vencida")),
            "por_vencer": sum(1 for x in lista["items"] if x.get("por_vencer"))}


@router.get("/hoy")
async def hoy(usuario: Usuario = Depends(usuario_o_studio), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Lo del día de quien pregunta. Un módulo apagado o sin montar va en `null` (la app no pinta su línea). Si uno falla,
    falla la respuesta entera: la app se queda con lo último que leyó y su hora, mejor que con un cero que no es cierto."""
    ahora = datetime.now(ZoneInfo(config.zona_horaria or "America/Lima"))
    fecha = ahora.date().isoformat()
    return {"fecha": fecha, "generado": ahora.isoformat(timespec="seconds"), "documentos": await _documentos(),
            "agenda": await _agenda(sesion, fecha), "recibidos": await _recibidos(sesion, usuario)}


@router.get("/directorio")
async def directorio(desde: datetime | None = Query(default=None), usuario: Usuario = Depends(usuario_o_studio),
                     sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Quién es cada teléfono del Directorio. Con `desde` (la `marca` de la lectura anterior), solo lo que cambió y las bajas."""
    if usuario.rol == "invitado":
        raise HTTPException(403, "La cuenta de invitado no puede llevar el Directorio al teléfono.")
    return await svc_quien_llama.leer(sesion, desde)


@router.get("/app")
async def app_publicada(usuario: Usuario = Depends(usuario_actual)) -> dict:
    """La versión de la app que se puede instalar; `null` si no hay ninguna publicada o la cuenta es de invitado."""
    hay = svc_app.publicada() if usuario.rol != "invitado" else None
    return {"app": hay[0] if hay else None}


@router.get("/app/apk")
async def app_apk(peticion: Request, usuario: Usuario = Depends(usuario_actual)) -> Response:
    if usuario.rol == "invitado":
        raise HTTPException(403, "La app es para el equipo.")
    hay = svc_app.publicada()
    if hay is None:
        raise HTTPException(404, "Todavía no hay una versión de la app para descargar.")
    return enviar_archivo(hay[1], f"Qillqa-{hay[0]['version']}.apk", svc_app.TIPO, peticion)
