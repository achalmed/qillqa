"""backend/app/api/bot.py — API del CENTRO DE CONTROL DEL BOT de Telegram (2026-11-14; servicios/centro_bot.py).

Todo es del administrador: cada ruta exige `solo_administrador` (403 a los demás; lo vigila tests/test_centro_bot.py).
Los interruptores de los avisos son los de las reglas (`PATCH /api/reglas/{id}`); aquí se leen agrupados y con su vista
previa. Lo que vive en el chat (estado, pausa, sincronización, permisos de las órdenes, cuentas y temas) va por «conversaciones.v1»; la
ventana de la mañana, por «agenda.v1». Si el módulo no lo ofrece todavía, la sección responde `disponible: false`.
"""
from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from tiqsi.modulo import opcional

from app.db import obtener_sesion
from app.modelos import EventoSistema, ReglaEvento, Usuario
from app.seguridad import solo_administrador
from app.servicios import centro_bot as cb
from app.servicios import eventos_sistema as ev

log = logging.getLogger("qillqa.bot")
router = APIRouter(prefix="/api/admin/bot", tags=["bot"])


def _chat(funcion: str):
    """La función del chat («conversaciones.v1») o None si el chat no está o es de antes."""
    c = opcional("conversaciones.v1")
    return getattr(c, funcion, None) if c is not None else None


def _observatorio(funcion: str):
    o = opcional("observatorio.v1")
    return getattr(o, funcion, None) if o is not None else None


def _agenda(funcion: str):
    a = opcional("agenda.v1")
    return getattr(a, funcion, None) if a is not None else None


async def _ultimos(sesion: AsyncSession, nombres: set[str]) -> dict[str, str]:
    """evento → ISO del último emitido."""
    if not nombres:
        return {}
    filas = await sesion.execute(select(EventoSistema.nombre, func.max(EventoSistema.creado_en))
                                 .where(EventoSistema.nombre.in_(sorted(nombres))).group_by(EventoSistema.nombre))
    return {n: f.isoformat() for n, f in filas if f}


async def _reglas_del_bot(sesion: AsyncSession) -> list[ReglaEvento]:
    q = select(ReglaEvento).where(ReglaEvento.accion.in_(("publicar", "telegram"))).order_by(ReglaEvento.evento, ReglaEvento.id)
    return list((await sesion.execute(q)).scalars())


async def _nombres_de_temas() -> dict[str, str]:
    temas = _chat("temas")
    try:
        return {t["clave"]: t["nombre"] for t in await temas()} if temas else {}
    except Exception:  # noqa: BLE001 — sin nombres, se ven las claves
        log.warning("Centro del bot: no se pudieron leer los temas.", exc_info=True)
        return {}


# --- Estado -------------------------------------------------------------------------------------------------------------


@router.get("")
async def estado(_: Usuario = Depends(solo_administrador)) -> dict:
    """El bot ahora (sin llamar a Telegram) y las variables del entorno que lo gobiernan (solo si están puestas)."""
    leer = _chat("bot_estado")
    datos = None
    if leer:
        try:
            datos = await leer()
        except Exception:  # noqa: BLE001
            log.warning("Centro del bot: no se pudo leer el estado.", exc_info=True)
    return {"disponible": datos is not None, "estado": datos, "entorno": cb.entorno(),
            "motivo": "" if datos is not None else (cb.LLEGA_DESPUES if opcional("conversaciones.v1") else "El chat no está montado.")}


@router.get("/comprobar")
async def comprobar(_: Usuario = Depends(solo_administrador)) -> dict:
    """Pregunta a Telegram por el bot, el webhook y el grupo (solo lectura) → {codigo, lineas}."""
    probar = _chat("bot_comprobar")
    if probar is None:
        raise HTTPException(409, cb.LLEGA_DESPUES)
    return await probar()


class Pausa(BaseModel):
    pausado: bool


@router.post("/pausa")
async def pausar(datos: Pausa, usuario: Usuario = Depends(solo_administrador)) -> dict:
    """Pone o quita el modo silencio: con él, el bot no escribe en el grupo (sigue leyendo)."""
    fijar = _chat("bot_pausar")
    if fijar is None:
        raise HTTPException(409, cb.LLEGA_DESPUES)
    control = await fijar(datos.pausado, usuario.nombre_usuario)
    log.info("Centro del bot: %s %s el bot.", usuario.nombre_usuario, "pausó" if datos.pausado else "reanudó")
    return {"pausado": control["pausado"], "pausado_por": control["pausado_por"], "pausado_en": control["pausado_en"]}


class Sincronizacion(BaseModel):
    sentido: str = Field(max_length=20)
    archivos: bool = False
    # Si sale al grupo, tal cual, lo que se pega con el resultado de un prompt (2026-11-23); sin darlo, se conserva.
    pegados: bool | None = None
    # Si borrar, vaciar o archivar en Qillqa borra también en el grupo (2026-11-23); sin darlo, se conserva.
    borrar: bool | None = None


@router.put("/sincronizacion")
async def sincronizar(datos: Sincronizacion, usuario: Usuario = Depends(solo_administrador)) -> dict:
    """En qué sentido viaja el chat con el grupo («ninguno», «salida», «entrada», «ambos») y si viajan los archivos
    (2026-11-21, Edison: el PDF de un recibido salía a Telegram y volvía al chat, y el disco se llena)."""
    fijar = _chat("bot_sincronizacion")
    if fijar is None:
        raise HTTPException(409, cb.LLEGA_DESPUES)
    try:
        extra = {k: v for k, v in (("pegados", datos.pegados), ("borrar", datos.borrar)) if v is not None}   # un Rimay de antes no los conoce
        s = await fijar(datos.sentido, datos.archivos, usuario.nombre_usuario, **extra)
    except ValueError as e:
        raise HTTPException(422, str(e)) from e
    log.info("Centro del bot: %s puso la sincronización con Telegram en %s (%s).", usuario.nombre_usuario, s["sentido"],
             "con archivos" if s["archivos"] else "solo mensajes")
    return s


# --- Avisos -------------------------------------------------------------------------------------------------------------


@router.get("/avisos")
async def avisos(_: Usuario = Depends(solo_administrador), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Cada aviso que el bot cuenta (reglas `publicar` y `telegram`) con su tema, su interruptor y su último evento."""
    reglas = await _reglas_del_bot(sesion)
    ultimos = await _ultimos(sesion, {r.evento for r in reglas})
    temas = await _nombres_de_temas()
    filas = cb.ordenar_avisos([cb.fila_de_aviso(r, temas, ultimos) for r in reglas])
    return {"secciones": [s for s in cb.ORDEN_SECCIONES if any(f["seccion"] == s for f in filas)], "avisos": filas}


@router.get("/avisos/{rid}/vista")
async def vista(rid: int, _: Usuario = Depends(solo_administrador), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """El texto que saldría, con el último evento real de ese tipo que la regla publicaría. Sin evento, la plantilla."""
    from app.servicios import avisos_chat, redaccion_chat

    r = await sesion.get(ReglaEvento, rid)
    if r is None:
        raise HTTPException(404, "La regla no existe.")
    recientes = list((await sesion.execute(select(EventoSistema).where(EventoSistema.nombre == r.evento)
                                           .order_by(EventoSistema.id.desc()).limit(50))).scalars())
    e = cb.ultimo_que_cumple(recientes, r.condicion)
    if e is None:
        campos = ev.VOCABULARIO.get(r.evento, {}).get("campos", [])
        return {"muestra": False, "texto": cb.vista_de_plantilla(r.texto, campos), "tarjeta": {}, "cuando": None}
    que = ev.VOCABULARIO.get(r.evento, {}).get("que", r.evento)
    texto = ""
    if avisos_chat.usa_redaccion(r):
        try:
            texto = await redaccion_chat.componer(sesion, e.nombre, e.entidad or "", e.datos)
        except Exception:  # noqa: BLE001 — la vista nunca falla: queda la plantilla rellena
            log.warning("Centro del bot: no se pudo componer la vista de la regla %s.", rid, exc_info=True)
    texto = texto or avisos_chat.texto_automatico(que, e.datos or {}, r.texto)
    return {"muestra": True, "texto": texto, "tarjeta": avisos_chat.tarjeta_de(e.nombre, e.datos, texto),
            "cuando": e.creado_en.isoformat() if e.creado_en else None}


# --- Programación -------------------------------------------------------------------------------------------------------


@router.get("/programacion")
async def programacion(_: Usuario = Depends(solo_administrador), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Lo que sale solo a una hora, con sus reglas, y la ventana de la mañana (si Minka la ofrece)."""
    reglas = await _reglas_del_bot(sesion)
    ultimos = await _ultimos(sesion, {p[0] for p in cb.PROGRAMADOS} | {k for k, v in ev.VOCABULARIO.items() if v.get("programado")})
    leer = _agenda("ventana_programacion")
    ventana = None
    if leer:
        try:
            ventana = await leer()
        except Exception:  # noqa: BLE001
            log.warning("Centro del bot: no se pudo leer la ventana de la programación.", exc_info=True)
    ajuste = None
    leer_ajuste = _observatorio("coyuntura_ajuste")
    if leer_ajuste:
        try:
            ajuste = await leer_ajuste()
        except Exception:  # noqa: BLE001
            log.warning("Centro del bot: no se pudo leer el interruptor del Observatorio.", exc_info=True)
    envios = cb.con_observatorio(cb.programados(ev.VOCABULARIO, reglas, ultimos), ajuste)
    return {"envios": envios, "ventana": ventana,
            "ventana_editable": _agenda("fijar_ventana_programacion") is not None}


class Ventana(BaseModel):
    desde: int | None = Field(None, ge=0, le=23)
    hasta: int | None = Field(None, ge=1, le=24)


@router.put("/programacion/ventana")
async def fijar_ventana(datos: Ventana, usuario: Usuario = Depends(solo_administrador)) -> dict:
    """Fija la ventana de la mañana (desde y hasta, horas locales); los dos vacíos vuelven a la del entorno."""
    fijar = _agenda("fijar_ventana_programacion")
    if fijar is None:
        raise HTTPException(409, cb.LLEGA_DESPUES)
    if (datos.desde is None) != (datos.hasta is None):
        raise HTTPException(422, "Diga las dos horas, o ninguna para volver a la del entorno.")
    try:
        ventana = await fijar(datos.desde, datos.hasta)
    except ValueError as e:
        raise HTTPException(422, str(e)) from e
    log.info("Centro del bot: %s fijó la ventana de la programación en %s a %s.", usuario.nombre_usuario, ventana["desde"], ventana["hasta"])
    return ventana


@router.post("/programacion/reenviar")
async def reenviar_programacion(usuario: Usuario = Depends(solo_administrador), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """«Volver a enviar la de hoy» (2026-12-16): la programación del día, al día con la Agenda, otra vez en el grupo."""
    from app.servicios import avisos_chat

    r = await avisos_chat.reenviar_programacion(sesion)
    await sesion.commit()
    log.info("Centro del bot: %s volvió a enviar la programación del día (%s).", usuario.nombre_usuario, r["motivo"])
    return r


class Interruptor(BaseModel):
    enviar: bool


@router.put("/programacion/observatorio")
async def fijar_observatorio(datos: Interruptor, usuario: Usuario = Depends(solo_administrador)) -> dict:
    """Enciende o apaga el envío diario de la coyuntura del Observatorio al tema «Observatorio» (2026-11-14)."""
    encender = _observatorio("coyuntura_encender")
    if encender is None:
        raise HTTPException(409, cb.LLEGA_DESPUES)
    try:
        ajuste = await encender(datos.enviar, usuario.nombre_usuario)
    except ValueError as e:
        raise HTTPException(422, str(e)) from e
    log.info("Centro del bot: %s %s el envío diario del Observatorio.", usuario.nombre_usuario,
             "encendió" if datos.enviar else "apagó")
    return ajuste


# --- Permisos -----------------------------------------------------------------------------------------------------------


@router.get("/permisos")
async def permisos(_: Usuario = Depends(solo_administrador), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Las órdenes del bot con quién puede usarlas, las cuentas de Telegram vinculadas y las cuentas de Qillqa."""
    leer, cuentas = _chat("bot_ordenes"), _chat("bot_cuentas")
    usuarios = (await sesion.execute(select(Usuario).where(Usuario.activo.is_(True)).order_by(Usuario.nombre_completo))).scalars()
    lista = [{"usuario": u.nombre_usuario, "nombre": u.nombre_completo, "rol": u.rol} for u in usuarios]
    if leer is None:
        return {"disponible": False, "motivo": cb.LLEGA_DESPUES, "ordenes": [], "cuentas": [], "usuarios": lista}
    vinculadas = await cuentas() if cuentas else []
    return {"disponible": True, "motivo": "", "ordenes": await leer(), "cuentas": vinculadas, "usuarios": lista}


class Permiso(BaseModel):
    nivel: str = Field("", max_length=20)
    permitidos: list[str] = Field(default_factory=list, max_length=100)
    negados: list[str] = Field(default_factory=list, max_length=100)


@router.put("/permisos/{orden}")
async def fijar_permiso(orden: str, datos: Permiso, usuario: Usuario = Depends(solo_administrador),
                        sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Sube, apaga o vuelve a su nivel una orden, y da o quita permiso a cuentas de Qillqa."""
    fijar = _chat("bot_fijar_orden")
    if fijar is None:
        raise HTTPException(409, cb.LLEGA_DESPUES)
    nombres = {*datos.permitidos, *datos.negados}
    if nombres:
        existen = set((await sesion.execute(select(Usuario.nombre_usuario).where(Usuario.nombre_usuario.in_(sorted(nombres))))).scalars())
        if faltan := sorted(nombres - existen):
            raise HTTPException(422, f"No hay cuentas con ese usuario: {', '.join(faltan)}.")
    try:
        fila = await fijar(orden, datos.nivel, datos.permitidos, datos.negados)
    except KeyError as e:
        raise HTTPException(404, "Esa orden no existe.") from e
    except ValueError as e:
        raise HTTPException(422, str(e)) from e
    log.info("Centro del bot: %s ajustó /%s (%s).", usuario.nombre_usuario, orden, fila["nivel"])
    return fila


# --- Temas --------------------------------------------------------------------------------------------------------------


@router.get("/temas")
async def temas(_: Usuario = Depends(solo_administrador), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Los temas del grupo con su sección, su propósito, su tema en Telegram y si están en uso."""
    leer = _chat("bot_temas")
    if leer is None:
        return {"disponible": False, "motivo": cb.LLEGA_DESPUES, "temas": [], "personas": []}
    # A quién puede citar un tema (2026-12-31): las cuentas activas del equipo; sin su Telegram vinculado, la cita no sale.
    cuentas = _chat("bot_cuentas")
    con_telegram = {c.get("usuario") for c in (await cuentas() if cuentas else [])}
    filas = (await sesion.execute(select(Usuario).where(Usuario.activo.is_(True), Usuario.rol != "invitado").order_by(Usuario.nombre_completo))).scalars()
    personas = [{"usuario": u.nombre_usuario, "nombre": u.nombre_completo, "con_telegram": u.nombre_usuario in con_telegram} for u in filas]
    return {"disponible": True, "motivo": "", "temas": cb.uso_de_temas(await leer(), await _reglas_del_bot(sesion)),
            "personas": personas, "puede_citar": _chat("bot_fijar_citas") is not None}


class Citas(BaseModel):
    usuarios: list[str] = Field(default_factory=list, max_length=20)


@router.put("/temas/{clave}/citas")
async def fijar_citas(clave: str, datos: Citas, usuario: Usuario = Depends(solo_administrador),
                      sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """A quién cita en Telegram el aviso de un tema; sin nadie, el aviso sale sin citar (2026-12-31, Edison: seguía citada
    una persona que ya no trabaja en el despacho, y solo se cambiaba en el .env). Vale desde el aviso siguiente."""
    fijar = _chat("bot_fijar_citas")
    if fijar is None:
        raise HTTPException(409, cb.LLEGA_DESPUES)
    pedidos = list(dict.fromkeys(datos.usuarios))
    por_usuario = {}
    if pedidos:
        filas = (await sesion.execute(select(Usuario).where(Usuario.nombre_usuario.in_(pedidos), Usuario.activo.is_(True)))).scalars()
        por_usuario = {u.nombre_usuario: u for u in filas}
        if faltan := [u for u in pedidos if u not in por_usuario]:
            raise HTTPException(422, f"No hay cuentas activas con ese usuario: {', '.join(faltan)}.")
    try:
        citas = await fijar(clave, [{"usuario": u, "nombre": cb.nombre_de_pila(por_usuario[u])} for u in pedidos])
    except KeyError as e:
        raise HTTPException(404, "Ese tema no existe.") from e
    except ValueError as e:
        raise HTTPException(422, str(e)) from e
    log.info("Centro del bot: %s cambió a quién cita el tema %s (%s).", usuario.nombre_usuario, clave, ", ".join(pedidos) or "nadie")
    return {"citas": citas}


# --- Acciones -----------------------------------------------------------------------------------------------------------


class Prueba(BaseModel):
    tema: str = Field(min_length=1, max_length=80)
    simular: bool = False


@router.post("/prueba")
async def prueba(datos: Prueba, usuario: Usuario = Depends(solo_administrador), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Un mensaje de prueba en UN tema (la muestra de siempre, con su dato real más reciente; se retira con
    `DELETE /api/reglas/muestras?temas=<tema>`). Con `simular`, solo dice qué saldría."""
    from app.servicios import muestras_chat

    r = await muestras_chat.enviar(sesion, [datos.tema], simular=datos.simular)
    if not datos.simular:
        log.info("Centro del bot: %s mandó una prueba al tema %s.", usuario.nombre_usuario, datos.tema)
    return r
