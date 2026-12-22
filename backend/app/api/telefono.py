"""backend/app/api/telefono.py — lo que lee la app del teléfono (chaski; Fase 13, M2): lo del día en pocas cifras, para el
widget «Hoy», y quién llama (2026-12-21, docs/decisiones.md §El widget «Hoy» y §Saber quién llama).

`GET /api/telefono/hoy`: lo que espera firma y envío, las actividades de hoy y los recibidos a cargo de quien pregunta; desde
el 2026-12-21, también la agenda de los siete días que empiezan hoy, las tareas a su cargo y la Semana de Representación
vigente, para los demás widgets de la app (docs/decisiones.md §Los widgets del teléfono). Una sola lectura los alimenta a
todos con el mismo token. Nada se calcula aquí: cada cifra la da el módulo dueño por su contrato de Tiqsi, con la misma
regla de su pantalla.

La pantalla de inicio la ve cualquiera que mire el teléfono, así que la respuesta no trae lo que no debe estar ahí, y no
que la app lo esconda: de los documentos y los recibidos, solo cuántos (ni número, ni asunto, ni remitente); de la agenda,
la hora y el título de lo confirmado y publicado, sin lugar ni participantes; de las tareas, solo cuántas (sin las que se
crean solas por un documento o un recibido, que ya se cuentan aparte); de la Semana, su código y en qué día va. Lo
reservado no viaja ni se cuenta, tampoco para su dueño.

`GET /api/telefono/directorio?desde=<marca>`: nombre, cargo, institución y teléfonos de las personas vigentes del Directorio, por
diferencias y con las bajas (`servicios/quien_llama.py`). La cuenta de invitado no lo lee: consulta el Directorio en pantalla, pero
no se lleva una copia.

`GET /api/telefono/contactos?desde=<marca>` y `POST /api/telefono/contactos/propuestas` (2026-12-21, §Contactos y calendario en el
teléfono): todo el Directorio para la cuenta «Qillqa» de los contactos del teléfono, con nombres, apellidos y correos, y lo que la
persona guarda o corrige allí, que sube POR REVISAR (`servicios/contactos_telefono.py`). Tampoco para la cuenta de invitado.

Cada una vale con una sesión o con el token de su alcance («hoy», «llamadas», «contactos»), que no abre ninguna otra ruta
(`ALCANCES_STUDIO`).

`GET /api/telefono/app` y `/app/apk`: la versión publicada de la app y su APK, para instalarla o actualizarla desde Qillqa
(`servicios/app_android.py`). Solo con sesión: ningún token del teléfono la descarga.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession
from tiqsi.modulo import opcional

from app.api.archivos import enviar_archivo
from app.config import config
from app.db import obtener_sesion
from app.modelos import Usuario
from app.seguridad import usuario_actual, usuario_o_studio
from app.servicios import app_android as svc_app
from app.servicios import modulos as svc_modulos
from app.servicios import contactos_telefono as svc_contactos
from app.servicios import quien_llama as svc_quien_llama

router = APIRouter(prefix="/api/telefono", tags=["telefono"])

POR_FIRMAR, POR_ENVIAR = "APROBADO", "FIRMADO"   # los estados de «Por firmar» y «Por enviar» de la Bandeja
MAX_RECIBIDOS = 5000                             # el tope del contrato: aquí se cuentan, no se listan
DIAS_SEMANA = 7                                  # la agenda del widget «Semana»: hoy y los seis días siguientes
MAX_TAREAS = 5000                                # como los recibidos: se cuentan, no se listan


async def _documentos() -> dict | None:
    docs = opcional("documentos.v1")
    if docs is None:
        return None
    cuantos = await docs.cuantos_por_estado()
    return {"por_firmar": cuantos.get(POR_FIRMAR, 0), "por_enviar": cuantos.get(POR_ENVIAR, 0)}


def _solo_hora_y_titulo(dia: dict) -> dict:
    return {"n": dia["n"], "actividades": [{"hora": a["hora"], "titulo": a["titulo"]} for a in dia["actividades"]]}


async def _agenda(sesion: AsyncSession, fecha: date) -> tuple[dict | None, dict | None]:
    """(lo de hoy, los siete días). Cada día sale de la misma programación que la de hoy, con su regla de lo publicado."""
    agenda = opcional("agenda.v1")
    if agenda is None or not await svc_modulos.activo(sesion, "tareas"):
        return None, None
    dias = []
    for i in range(DIAS_SEMANA):
        f = (fecha + timedelta(days=i)).isoformat()
        dias.append({"fecha": f, **_solo_hora_y_titulo(await agenda.programacion_del_dia(f))})
    hoy = {k: v for k, v in dias[0].items() if k != "fecha"}
    return hoy, {"dias": dias}


async def _tareas(sesion: AsyncSession, usuario: Usuario, ahora: datetime) -> dict | None:
    """Las abiertas a cargo de quien pregunta, escritas por alguien: las que se crean solas (firmar, atender un recibido)
    ya están en su contador. `hoy`: las que vencen hoy y aún no vencieron."""
    tareas = opcional("tareas.v1")
    if tareas is None or not await svc_modulos.activo(sesion, "tareas"):
        return None
    mias = [t for t in await tareas.tareas_de(usuario.id, limite=MAX_TAREAS) if not t.get("automatica")]

    def vence_hoy(t: dict) -> bool:
        return bool(t.get("vence_en")) and not t.get("vencida") and \
            datetime.fromisoformat(t["vence_en"]).astimezone(ahora.tzinfo).date() == ahora.date()

    return {"abiertas": len(mias), "vencidas": sum(1 for t in mias if t.get("vencida")), "hoy": sum(1 for t in mias if vence_hoy(t))}


async def _representacion(sesion: AsyncSession, fecha: date) -> dict | None:
    """La Semana de Representación vigente hoy: su código y en qué día va. Sin semana, `{"vigente": null}`; con el módulo
    apagado o sin montar, `null` (el widget no se ofrece a medias)."""
    semanas = opcional("semanas.v1")
    if semanas is None or not await svc_modulos.activo(sesion, "representacion"):
        return None
    hoy = fecha.isoformat()
    vigentes = await semanas.periodos(hoy, hoy)
    if not vigentes:
        return {"vigente": None}
    s = vigentes[0]
    inicio, fin = date.fromisoformat(s["inicio"][:10]), date.fromisoformat(s["fin"][:10])
    return {"vigente": {"codigo": s["codigo"], "inicio": inicio.isoformat(), "fin": fin.isoformat(),
                        "dia": (fecha - inicio).days + 1, "dias": (fin - inicio).days + 1}}


async def _recibidos(sesion: AsyncSession, usuario: Usuario) -> dict | None:
    recibidos = opcional("recibidos.v1")
    if recibidos is None or not await svc_modulos.activo(sesion, "recibidos"):
        return None
    lista = await recibidos.listar({"responsable": str(usuario.id), "estado": "abiertas"}, limite=MAX_RECIBIDOS)
    return {"asignados": lista["total"], "vencidos": sum(1 for x in lista["items"] if x.get("vencida")),
            "por_vencer": sum(1 for x in lista["items"] if x.get("por_vencer"))}


@router.get("/hoy")
async def hoy(usuario: Usuario = Depends(usuario_o_studio), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Lo del día (y de la semana) de quien pregunta. Un módulo apagado o sin montar va en `null` (la app no pinta su línea). Si uno falla,
    falla la respuesta entera: la app se queda con lo último que leyó y su hora, mejor que con un cero que no es cierto."""
    ahora = datetime.now(ZoneInfo(config.zona_horaria or "America/Lima"))
    hoy_, semana = await _agenda(sesion, ahora.date())
    return {"fecha": ahora.date().isoformat(), "generado": ahora.isoformat(timespec="seconds"), "documentos": await _documentos(),
            "agenda": hoy_, "recibidos": await _recibidos(sesion, usuario), "semana": semana,
            "tareas": await _tareas(sesion, usuario, ahora), "representacion": await _representacion(sesion, ahora.date())}


@router.get("/directorio")
async def directorio(desde: datetime | None = Query(default=None), usuario: Usuario = Depends(usuario_o_studio),
                     sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Quién es cada teléfono del Directorio. Con `desde` (la `marca` de la lectura anterior), solo lo que cambió y las bajas."""
    if usuario.rol == "invitado":
        raise HTTPException(403, "La cuenta de invitado no puede llevar el Directorio al teléfono.")
    return await svc_quien_llama.leer(sesion, desde)


def _sin_invitado(usuario: Usuario) -> None:
    if usuario.rol == "invitado":
        raise HTTPException(403, "La cuenta de invitado no puede llevar el Directorio al teléfono.")


@router.get("/contactos")
async def contactos(desde: datetime | None = Query(default=None), usuario: Usuario = Depends(usuario_o_studio),
                    sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Todo el Directorio vigente para los contactos del teléfono, por diferencias como `/directorio`, y en qué quedaron las
    propuestas de esta cuenta (`propuestas`: las por revisar y las resueltas hace poco)."""
    _sin_invitado(usuario)
    return await svc_contactos.leer(sesion, usuario, desde)


class PropuestaEntrada(BaseModel):
    ref: str = Field(max_length=60)          # el contacto en el teléfono: «<teléfono>:<id>»
    persona_id: int | None = None            # la ficha que corrige; None: un contacto nuevo
    antes: dict | None = None                # lo que el teléfono tenía de esa ficha
    ahora: dict                              # como quedó en el teléfono


@router.post("/contactos/propuestas")
async def proponer(datos: PropuestaEntrada, usuario: Usuario = Depends(usuario_o_studio),
                   sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Lo que la persona guardó o corrigió en la cuenta «Qillqa» de sus contactos: queda por revisar en el Directorio."""
    _sin_invitado(usuario)
    try:
        return await svc_contactos.proponer(sesion, usuario, datos.ref, datos.persona_id, datos.antes, datos.ahora)
    except LookupError as e:
        raise HTTPException(404, str(e)) from None
    except ValueError as e:
        raise HTTPException(422, str(e)) from None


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
