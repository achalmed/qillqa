"""backend/app/api/reuniones.py — grabar una reunión en trozos y leer su transcripción (2026-12-21, Fase 13, M1 paso 6;
servicios/reuniones.py explica el recorrido y las reglas).

La subida está pensada para una red que se corta: la clave la pone el teléfono, así que crear, mandar un trozo y terminar
se pueden repetir sin que nada se duplique, y el servidor contesta siempre qué trozos le faltan. Es la misma puerta para la
web y para la grabadora nativa de chaski (su token, de alcance «grabadora», entra por el marcador `usuario_actual` de Tiqsi).
"""
from __future__ import annotations

import asyncio
import hashlib
import os
import shutil
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from tiqsi.puertos import usuario_actual as usuario_que_graba

from app.api.archivos import enviar_archivo
from app.db import obtener_sesion
from app.modelos import Usuario
from app.modelos_reuniones import Reunion, TrozoReunion
from app.seguridad import usuario_actual
from app.servicios import reuniones as svc
from app.servicios import reuniones_union as union
from app.servicios import reuniones_vivo as vivo

router = APIRouter(prefix="/api/reuniones", tags=["reuniones"])


class DatosReunion(BaseModel):
    titulo: str = Field("", max_length=200)
    inicio_en: datetime
    # «Avisé a los presentes y están de acuerdo»: sin esto no se graba (decisión de Edison, 2026-12-21).
    aviso_confirmado: bool = False
    aviso_confirmado_en: datetime
    aviso_texto: str = Field("", max_length=1000)


class DatosCorte(BaseModel):
    desde: datetime
    hasta: datetime
    en_ms: int = Field(0, ge=0, le=7 * 24 * 3_600_000)


class DatosMarca(BaseModel):
    en_ms: int = Field(ge=0, le=7 * 24 * 3_600_000)
    nota: str = Field("", max_length=200)


class DatosLatido(BaseModel):
    """Cómo va la grabación en el equipo que graba; `hecha`: la última orden de otro equipo que ya cumplió."""
    fase: str = Field(max_length=12)
    ms: int = Field(0, ge=0, le=7 * 24 * 3_600_000)
    nivel: float = Field(0, ge=0, le=1)
    saturado: bool = False
    callado: bool = False
    pendientes: int = Field(0, ge=0, le=svc.TOPE_TROZOS)
    marcas: int = Field(0, ge=0, le=500)
    problema: str = Field("", max_length=300)
    equipo: str = Field("", max_length=40)
    microfono: str = Field("", max_length=120)
    hecha: int = Field(0, ge=0)


class DatosOrden(BaseModel):
    orden: str = Field(max_length=12)
    nota: str = Field("", max_length=200)


class DatosFin(BaseModel):
    trozos: int = Field(ge=1, le=svc.TOPE_TROZOS)
    duracion_ms: int = Field(ge=0, le=7 * 24 * 3_600_000)
    # Los ratos en que el teléfono detuvo la grabación: quien lea el texto tiene que saber que ahí falta algo.
    cortes: list[DatosCorte] = Field(default_factory=list, max_length=100)
    marcas: list[DatosMarca] = Field(default_factory=list, max_length=500)


class DatosTitulo(BaseModel):
    titulo: str = Field(min_length=1, max_length=200)


class DatosSegmento(BaseModel):
    d: float = Field(ge=0, le=7 * 24 * 3600)
    h: float = Field(ge=0, le=7 * 24 * 3600)
    t: str = Field("", max_length=20_000)


class DatosTexto(BaseModel):
    segmentos: list[DatosSegmento] = Field(max_length=20_000)


def _equipo(u: Usuario) -> None:
    if not svc.del_equipo(u):
        raise HTTPException(403, "Las reuniones grabadas son del equipo de la entidad.")


def _clave(clave: str) -> str:
    clave = clave.lower()
    if not svc.CLAVE.match(clave):
        raise HTTPException(422, "La clave de la reunión no es válida.")
    return clave


async def _abierta(sesion: AsyncSession, clave: str, u: Usuario) -> Reunion:
    """La reunión, si la cuenta es del equipo y no se borró (410: el teléfono deja de insistir)."""
    _equipo(u)
    r = await svc.buscar(sesion, _clave(clave))
    if r is None:
        raise HTTPException(404, "Esa reunión no existe.")
    if r.borrada_en is not None:
        raise HTTPException(410, "Esa reunión se borró.")
    return r


async def _suya(sesion: AsyncSession, clave: str, u: Usuario) -> Reunion:
    r = await _abierta(sesion, clave, u)
    if not svc.es_suya(r, u):
        raise HTTPException(403, "Solo quien grabó la reunión puede hacer esto.")
    return r


def _con_zona(d: datetime) -> datetime:
    return d if d.tzinfo else d.replace(tzinfo=timezone.utc)


async def _nombre(sesion: AsyncSession, r: Reunion) -> str:
    u = await sesion.get(Usuario, r.usuario_id) if r.usuario_id else None
    return (u.nombre_completo or u.nombre_usuario) if u else "Una cuenta que ya no existe"


# --- grabar --------------------------------------------------------------------------------------------------------


@router.get("/aviso")
async def aviso(usuario: Usuario = Depends(usuario_que_graba)) -> dict:
    """La frase que se lee a los presentes. La pide la app del teléfono; vuelve con la reunión en `aviso_texto`."""
    _equipo(usuario)
    return {"texto": svc.FRASE_AVISO}


@router.put("/{clave}")
async def crear(clave: str, datos: DatosReunion, usuario: Usuario = Depends(usuario_que_graba),
                sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Abre la reunión (o contesta la que ya está: el teléfono la manda otra vez cuando vuelve la señal)."""
    _equipo(usuario)
    clave = _clave(clave)
    if not datos.aviso_confirmado:
        raise HTTPException(422, "Antes de grabar hay que avisar a los presentes y confirmarlo.")
    r = await svc.buscar(sesion, clave)
    if r is None:
        inicio = _con_zona(datos.inicio_en)
        if inicio > svc.ahora() + timedelta(minutes=5):       # el reloj del teléfono, adelantado
            inicio = svc.ahora()
        sesion.add(Reunion(clave=clave, usuario_id=usuario.id, titulo=" ".join(datos.titulo.split()) or "Reunión",
                           inicio_en=inicio, aviso_texto=datos.aviso_texto.strip(),
                           aviso_confirmado_en=_con_zona(datos.aviso_confirmado_en)))
        try:
            await sesion.commit()
        except IntegrityError:                                # dos pestañas a la vez: gana la primera
            await sesion.rollback()
    r = await _suya(sesion, clave, usuario)
    return {"clave": r.clave, "estado": r.estado, "llegaron": sorted(await svc.llegaron(sesion, r))}


@router.put("/{clave}/trozos/{n}")
async def recibir_trozo(clave: str, n: int, peticion: Request, desde_ms: int = 0, duracion_ms: int = 0,
                        usuario: Usuario = Depends(usuario_que_graba), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Un trozo, tal cual, en el cuerpo. `X-Huella`: su SHA-256, para no guardar uno que llegó cortado. Mandarlo dos
    veces no lo duplica; otro contenido con el mismo número se rechaza (409): lo que ya se guardó no se pisa."""
    _equipo(usuario)
    if not 1 <= n <= svc.TOPE_TROZOS:
        raise HTTPException(422, "El número del trozo no es válido.")
    tipo = (peticion.headers.get("content-type") or "").split(";")[0].strip().lower()
    if tipo not in union.FORMATOS:
        raise HTTPException(415, "Ese formato de audio no se admite.")
    datos = bytearray()
    async for parte in peticion.stream():                     # antes de abrir la base: una red lenta no la retiene
        datos += parte
        if len(datos) > svc.TOPE_TROZO:
            raise HTTPException(413, "El trozo es demasiado grande.")
    if not datos:
        raise HTTPException(422, "El trozo llegó vacío.")
    huella = hashlib.sha256(datos).hexdigest()
    if (peticion.headers.get("x-huella") or "").lower() != huella:
        raise HTTPException(422, "El trozo llegó incompleto: mándelo de nuevo.")

    r = await _suya(sesion, clave, usuario)
    if r.audio_borrado_en is not None:
        raise HTTPException(410, "El audio de esta reunión ya cumplió su plazo.")

    async def el_que_esta() -> TrozoReunion | None:
        return (await sesion.execute(select(TrozoReunion).where(TrozoReunion.reunion_id == r.id, TrozoReunion.n == n))).scalar_one_or_none()

    previo = await el_que_esta()
    if previo is None:
        archivo = await asyncio.to_thread(svc.guardar_trozo, r, n, union.FORMATOS[tipo][0], huella, bytes(datos))
        sesion.add(TrozoReunion(reunion_id=r.id, n=n, archivo=archivo, huella=huella, bytes=len(datos),
                                desde_ms=max(0, desde_ms), duracion_ms=max(0, min(duracion_ms, union.SILENCIO_MAXIMO_MS))))
        r.ultimo_trozo_en = svc.ahora()
        try:
            await sesion.flush()
            svc.ampliar(r, n)
            r.estado = svc.revisar_estado(r, await svc.llegaron(sesion, r))
            await sesion.commit()
        except IntegrityError:                                # el mismo trozo por dos caminos a la vez
            await sesion.rollback()
            r = await _suya(sesion, clave, usuario)
            previo = await el_que_esta()
    if previo is not None and previo.huella != huella:
        raise HTTPException(409, "Ya hay otro audio con ese número en esta reunión.")
    if r.estado == "por_unir":
        svc.avisar_trabajo()
    return {"n": n, "repetido": previo is not None, "estado": r.estado}


@router.post("/{clave}/fin")
async def terminar(clave: str, datos: DatosFin, usuario: Usuario = Depends(usuario_que_graba),
                   sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """El teléfono dice cuántos trozos hizo. Contesta los que faltan; con todos, empieza a unirla."""
    r = await _suya(sesion, clave, usuario)
    recibidos = await svc.llegaron(sesion, r)
    if datos.cortes:
        r.cortes = [c.model_dump(mode="json") for c in datos.cortes]
    if datos.marcas:
        r.marcas = svc.limpiar_marcas([m.model_dump() for m in datos.marcas])
    vivo.olvidar(r.clave)
    if r.audio_borrado_en is None and not r.audio:
        r.trozos_total, r.duracion_ms = max(datos.trozos, max(recibidos, default=0)), datos.duracion_ms
        r.estado = svc.revisar_estado(r, recibidos)
        await sesion.commit()
        svc.avisar_trabajo()
    elif r.audio_borrado_en is None:                          # se había cerrado sola y el teléfono traía más
        svc.ampliar(r, datos.trozos)
    await sesion.commit()
    return {"estado": r.estado, "faltan": union.faltan(recibidos, r.trozos_total or datos.trozos)}


@router.post("/{clave}/cerrar")
async def cerrar(clave: str, usuario: Usuario = Depends(usuario_que_graba), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Terminarla con lo que llegó (el teléfono se perdió, se apagó o se borraron sus datos)."""
    r = await _suya(sesion, clave, usuario)
    if r.estado not in svc.SIN_CERRAR:
        raise HTTPException(409, "Esa reunión ya está terminada.")
    recibidos = await svc.llegaron(sesion, r)
    if not recibidos:
        raise HTTPException(409, "Todavía no llegó nada de audio.")
    r.cerrada = True
    r.estado = svc.revisar_estado(r, recibidos)
    await sesion.commit()
    svc.avisar_trabajo()
    return {"estado": r.estado, "faltan": union.faltan(recibidos, r.trozos_total or 0)}


# --- verla y manejarla desde otro equipo mientras se graba (2026-12-24) ---------------------------------------------


@router.post("/{clave}/latido")
async def latir(clave: str, datos: DatosLatido, usuario: Usuario = Depends(usuario_actual),
                sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """El equipo que graba dice cómo va y recibe las órdenes que le dejaron desde otro equipo."""
    r = await _suya(sesion, clave, usuario)
    if r.estado not in svc.SIN_CERRAR or datos.fase not in vivo.FASES:
        vivo.olvidar(r.clave)
        return {"ordenes": []}
    return {"ordenes": vivo.latido(r.clave, datos.model_dump(exclude={"hecha"}), datos.hecha)}


@router.post("/{clave}/orden")
async def ordenar(clave: str, datos: DatosOrden, usuario: Usuario = Depends(usuario_actual),
                  sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Pausar, seguir, marcar un momento o terminar la grabación que corre en otro equipo de la misma cuenta."""
    r = await _suya(sesion, clave, usuario)
    if datos.orden not in vivo.ORDENES:
        raise HTTPException(422, "Esa orden no existe.")
    numero = vivo.ordenar(r.clave, datos.orden, " ".join(datos.nota.split()))
    if numero is None:
        raise HTTPException(409, "El equipo que graba no responde ahora: puede estar sin señal o con la pantalla apagada.")
    return {"orden": numero}


# --- subir un audio ya grabado -------------------------------------------------------------------------------------


@router.post("/{clave}/archivo")
async def subir(clave: str, peticion: Request, nombre: str = "", titulo: str = "", inicio_en: datetime | None = None,
                confirmado: bool = False, usuario: Usuario = Depends(usuario_actual),
                sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Un audio (o un video) grabado con otra cosa, entero en el cuerpo (2026-12-24). Se pasa al mismo audio que una
    reunión grabada aquí y se transcribe igual. `confirmado`: la regla del aviso vale también para lo que se sube."""
    _equipo(usuario)
    clave = _clave(clave)
    if not confirmado:
        raise HTTPException(422, "Antes de subirlo, confirme que quienes se oyen sabían que se grababa.")
    extension = nombre.rsplit(".", 1)[-1].lower() if "." in nombre else ""
    if extension not in union.DE_ARCHIVO:
        raise HTTPException(415, "Ese archivo no se admite. Suba un audio o un video: " + ", ".join(sorted(union.DE_ARCHIVO)) + ".")
    anunciado = int(peticion.headers.get("content-length") or 0)
    if anunciado > svc.TOPE_ARCHIVO:
        raise HTTPException(413, "El archivo pasa de 1 GB.")
    raiz = svc.raiz()
    raiz.mkdir(parents=True, exist_ok=True, mode=0o700)
    if shutil.disk_usage(raiz).free < anunciado + svc.MARGEN_DISCO:
        raise HTTPException(507, "No queda espacio en el disco del servidor para ese archivo.")
    if await svc.buscar(sesion, clave) is not None:
        raise HTTPException(409, "Ese audio ya se subió.")
    await sesion.commit()                                     # la conexión vuelve al pool: subir puede tardar minutos

    base = raiz / clave
    base.mkdir(mode=0o700, exist_ok=True)
    parcial, total = base / ".original.parcial", 0
    try:
        with parcial.open("wb") as f:
            async for parte in peticion.stream():
                total += len(parte)
                if total > svc.TOPE_ARCHIVO:
                    raise HTTPException(413, "El archivo pasa de 1 GB.")
                await asyncio.to_thread(f.write, parte)
        if not total:
            raise HTTPException(422, "El archivo llegó vacío.")
        os.replace(parcial, base / f"original.{extension}")
        inicio = _con_zona(inicio_en) if inicio_en else svc.ahora()
        propio = " ".join((titulo or nombre.rsplit(".", 1)[0]).split())[:200]
        sesion.add(Reunion(clave=clave, usuario_id=usuario.id, titulo=propio or "Audio subido", estado="por_unir",
                           inicio_en=min(inicio, svc.ahora()), aviso_texto=svc.FRASE_SUBIDA, aviso_confirmado_en=svc.ahora(),
                           trozos_total=1, cerrada=True, ultimo_trozo_en=svc.ahora()))
        await sesion.commit()
    except IntegrityError:                                    # la misma subida por dos caminos: queda la primera
        await sesion.rollback()
        raise HTTPException(409, "Ese audio ya se subió.")
    except BaseException:                                     # se cortó o no sirve: no queda nada a medias
        shutil.rmtree(base, ignore_errors=True)
        raise
    svc.avisar_trabajo()
    return {"clave": clave, "estado": "por_unir", "bytes": total}


# --- leer ----------------------------------------------------------------------------------------------------------


@router.get("")
async def listar(q: str = "", usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Las reuniones, de la más reciente a la más vieja; `q` busca en el título y en lo dicho."""
    _equipo(usuario)
    consulta = (select(Reunion, Usuario.nombre_completo, Usuario.nombre_usuario).outerjoin(Usuario, Usuario.id == Reunion.usuario_id)
                .where(Reunion.borrada_en.is_(None)).order_by(Reunion.inicio_en.desc()).limit(300))
    if q.strip():
        consulta = consulta.where(or_(Reunion.titulo.icontains(q.strip(), autoescape=True),
                                      Reunion.texto.icontains(q.strip(), autoescape=True)))
    filas = (await sesion.execute(consulta)).all()
    abiertas = [r.id for r, _, _ in filas if r.estado in svc.SIN_CERRAR]
    cuantos: dict[int, int] = {}
    if abiertas:
        for rid in (await sesion.execute(select(TrozoReunion.reunion_id).where(TrozoReunion.reunion_id.in_(abiertas)))).scalars():
            cuantos[rid] = cuantos.get(rid, 0) + 1
    return {"reuniones": [svc.ficha(r, nombre or cuenta or "Una cuenta que ya no existe", usuario, llegaron=cuantos.get(r.id, 0))
                          for r, nombre, cuenta in filas],
            "transcribe": await svc.raphi_transcribe(), "dias_audio": svc.DIAS_AUDIO}


@router.get("/{clave}")
async def ver(clave: str, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    r = await _abierta(sesion, clave, usuario)
    return svc.ficha(r, await _nombre(sesion, r), usuario, llegaron=len(await svc.llegaron(sesion, r)), completa=True)


@router.get("/{clave}/audio")
async def oir(clave: str, peticion: Request, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)):
    r = await _abierta(sesion, clave, usuario)
    ruta = svc.carpeta(r) / r.audio if r.audio else None
    if ruta is None or not ruta.is_file():
        raise HTTPException(404, "El audio ya no está." if r.audio_borrado_en else "El audio todavía no está listo.")
    return enviar_archivo(ruta, f"reunion-{r.inicio_en:%Y-%m-%d}.m4a", "audio/mp4", peticion, rangos=True)


# --- cambiar -------------------------------------------------------------------------------------------------------


@router.patch("/{clave}")
async def renombrar(clave: str, datos: DatosTitulo, usuario: Usuario = Depends(usuario_actual),
                    sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    r = await _suya(sesion, clave, usuario)
    r.titulo = " ".join(datos.titulo.split()) or r.titulo
    await sesion.commit()
    return {"titulo": r.titulo}


@router.put("/{clave}/texto")
async def corregir(clave: str, datos: DatosTexto, usuario: Usuario = Depends(usuario_actual),
                   sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """El texto, corregido a mano por quien grabó (nombres, cifras). Volver a transcribirla lo reemplaza."""
    r = await _suya(sesion, clave, usuario)
    if r.estado != "lista":
        raise HTTPException(409, "Todavía no hay un texto que corregir.")
    r.segmentos = svc.limpiar_segmentos([s.model_dump() for s in datos.segmentos])
    r.texto = "\n".join(s["t"] for s in r.segmentos)
    await sesion.commit()
    return {"segmentos": r.segmentos}


@router.post("/{clave}/transcribir")
async def transcribir(clave: str, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Volver a transcribirla (la primera vez falló)."""
    r = await _abierta(sesion, clave, usuario)
    if r.estado not in ("fallida", "lista") or r.audio_borrado_en is not None:
        raise HTTPException(409, "No se puede transcribir ahora.")
    r.estado, r.error = ("por_transcribir" if r.audio else "por_unir"), ""
    await sesion.commit()
    svc.avisar_trabajo()
    return {"estado": r.estado}


@router.delete("/{clave}")
async def borrar(clave: str, solo_audio: bool = False, usuario: Usuario = Depends(usuario_actual),
                 sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Borra la reunión entera, o solo su audio antes de que cumpla el plazo. No hay papelera: borrar es borrar."""
    r = await _abierta(sesion, clave, usuario)
    if not svc.puede_borrar(r, usuario):
        raise HTTPException(403, "Solo quien grabó la reunión puede borrarla.")
    if solo_audio:
        if r.estado != "lista":
            raise HTTPException(409, "Todavía no está transcrita: si borra el audio, no quedaría nada.")
        svc.borrar_audio_en_disco(r)
        r.audio_borrado_en, r.audio, r.audio_bytes = svc.ahora(), "", 0
    else:
        svc.vaciar(r)
    await sesion.commit()
    return {"borrada": not solo_audio}
