"""backend/app/servicios/reuniones.py — GRABAR UNA REUNIÓN Y TRANSCRIBIRLA (2026-12-21, Fase 13, M1 paso 6).

Las reglas las fijó Edison el 2026-12-21 (docs/decisiones.md §Grabar reuniones):
- graba cualquiera del equipo, después de avisar a los presentes y confirmarlo en pantalla;
- el audio y el texto viven solo en la laptop y los ve todo el equipo (la cuenta de invitado, no);
- el audio se borra solo a los 30 días, con aviso tres días antes; el texto queda hasta que quien grabó lo borre.

El recorrido: el teléfono manda trozos de cerca de un minuto (en cualquier orden, repetidos si hace falta) → `fin` dice
cuántos eran → con todos, o al cerrarla con lo que haya, se unen (`reuniones_union`) → Raphi transcribe por «pdf.v1» →
queda el texto con sus minutos y un aviso en la campana. Unir y transcribir los hace `bucle`, de a una reunión y en
segundo plano; lo que quedó a medias al apagarse la API se retoma.

Un audio ya grabado con otra cosa (2026-12-24) entra entero, como `original.<ext>` en su carpeta, y sigue el mismo
recorrido: «unir» lo pasa al mismo .m4a y borra el original.

El audio va en `raiz()`, FUERA de los respaldos (waqaychay no copia esa carpeta): si no, borrarlo a los 30 días sería
mentira. El texto va en la base y sí se respalda. La misma ruta de subida sirve a la grabadora nativa de chaski, con su
token de alcance «grabadora» (app/seguridad.py, ALCANCES_STUDIO).
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import re
import shutil
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.modelos import Usuario
from app.modelos_reuniones import Reunion, TrozoReunion
from app.servicios import reuniones_union as union
from app.servicios import reuniones_vivo as vivo

registro = logging.getLogger("qillqa.reuniones")

DIAS_AUDIO = 30
DIAS_AVISO = 3
# Lo que se lee en voz alta antes de grabar. La app del teléfono lo pide aquí (GET /api/reuniones/aviso) y lo guarda; la web
# lleva su copia en reuniones/puro.ts, para poder grabar sin señal, y una prueba comprueba que digan lo mismo.
FRASE_AVISO = ("Vamos a grabar esta reunión para transcribirla. El audio se queda en la computadora de la entidad y se borra "
               f"a los {DIAS_AUDIO} días. ¿Están de acuerdo?")
# Lo que queda como constancia en una reunión subida desde un archivo: la regla del aviso vale igual para ella.
FRASE_SUBIDA = ("Audio subido desde un archivo. Quien lo subió confirmó que las personas que se oyen sabían que se "
                "grababa y estuvieron de acuerdo.")
TOPE_ARCHIVO = 1024 ** 3           # un audio o un video ya grabado: hasta 1 GB
MARGEN_DISCO = 2 * 1024 ** 3       # lo que debe quedar libre en el disco después de recibirlo
HORAS_ABIERTA = 24                 # sin trozos nuevos en este tiempo, se cierra con lo que llegó
TOPE_TROZO = 12 * 1024 * 1024      # un minuto pesa cerca de 250 KB; el tope es holgado y evita llenar el disco
TOPE_TROZOS = 24 * 60              # un día de grabación
CLAVE = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
SIN_CERRAR = ("grabando", "incompleta")

_despertar: asyncio.Event | None = None
_avance: dict[int, float] = {}     # la reunión que se transcribe ahora → fracción hecha (en memoria: es solo para mirar)


def ahora() -> datetime:
    return datetime.now(timezone.utc)


def raiz() -> Path:
    """Dónde vive el audio: REUNIONES_DIR o $XDG_DATA_HOME/qillqa/reuniones (por omisión, ~/.local/share)."""
    propia = os.environ.get("REUNIONES_DIR")
    if propia:
        return Path(propia).expanduser()
    return Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local" / "share") / "qillqa" / "reuniones"


def carpeta(r: Reunion) -> Path:
    if not CLAVE.match(r.clave):   # la clave es parte de la ruta: nunca otra cosa que un UUID
        raise ValueError("clave de reunión no válida")
    return raiz() / r.clave


# --- quién puede qué (puro) ----------------------------------------------------------------------------------------


def del_equipo(u: Usuario) -> bool:
    """Ver, oír y grabar: todo el equipo, menos la cuenta de invitado."""
    return u.rol != "invitado"


def es_suya(r: Reunion, u: Usuario) -> bool:
    return r.usuario_id is not None and r.usuario_id == u.id


def puede_borrar(r: Reunion, u: Usuario) -> bool:
    """Quien grabó. Si su cuenta ya no existe, un administrador: alguien tiene que poder."""
    return es_suya(r, u) or (r.usuario_id is None and u.rol == "administrador")


# --- lo que se ve --------------------------------------------------------------------------------------------------


def vence_en(r: Reunion) -> datetime:
    """Cuándo se borra el audio. Cuenta desde que la reunión llegó al servidor, no desde el reloj del teléfono."""
    return r.creada_en + timedelta(days=DIAS_AUDIO)


def ficha(r: Reunion, quien: str, u: Usuario, *, llegaron: int = 0, completa: bool = False) -> dict:
    d = {"clave": r.clave, "titulo": r.titulo, "estado": r.estado, "grabada_por": quien, "es_mia": es_suya(r, u),
         "origen": "archivo" if r.aviso_texto == FRASE_SUBIDA else "grabada",
         "puede_borrar": puede_borrar(r, u), "inicio_en": r.inicio_en.isoformat(), "duracion_ms": r.duracion_ms,
         "trozos_total": r.trozos_total, "trozos_llegaron": llegaron, "faltantes": list(r.faltantes or []), "cortes": list(r.cortes or []),
         "marcas": list(r.marcas or []), "vivo": vivo.en_vivo(r.clave) if r.estado in SIN_CERRAR else None,
         "audio": bool(r.audio) and r.audio_borrado_en is None, "audio_bytes": r.audio_bytes,
         "audio_vence_en": vence_en(r).isoformat() if r.audio_borrado_en is None else None,
         "audio_borrado_en": r.audio_borrado_en.isoformat() if r.audio_borrado_en else None,
         "tiene_texto": bool(r.texto), "error": r.error,
         "avance": round(_avance.get(r.id, 0.0), 3) if r.estado == "transcribiendo" else None}
    if completa:
        d |= {"texto": r.texto, "segmentos": list(r.segmentos or []), "aviso_texto": r.aviso_texto,
              "aviso_confirmado_en": r.aviso_confirmado_en.isoformat()}
    return d


async def buscar(sesion: AsyncSession, clave: str) -> Reunion | None:
    return (await sesion.execute(select(Reunion).where(Reunion.clave == clave))).scalar_one_or_none()


async def llegaron(sesion: AsyncSession, r: Reunion) -> set[int]:
    return set((await sesion.execute(select(TrozoReunion.n).where(TrozoReunion.reunion_id == r.id))).scalars())


# --- recibir -------------------------------------------------------------------------------------------------------


def revisar_estado(r: Reunion, recibidos: set[int]) -> str:
    """El estado que toca después de un trozo, del fin o del cierre. Pura (no toca nada).

    - sin `fin` ni cierre, sigue grabando;
    - con todos los trozos, o cerrada con lo que haya, pasa a unirse;
    - una reunión ya unida con huecos vuelve a unirse si llega uno de los que faltaban."""
    if r.audio_borrado_en is not None:
        return r.estado
    if r.trozos_total is None and not r.cerrada:
        return "grabando"
    pendientes = union.faltan(recibidos, r.trozos_total or 0)
    if r.estado in SIN_CERRAR:
        return "por_unir" if recibidos and (not pendientes or r.cerrada) else "incompleta"
    recuperado = set(r.faltantes or []) - set(pendientes)
    return "por_unir" if recuperado & recibidos else r.estado


def ampliar(r: Reunion, hasta: int) -> None:
    """La reunión resultó más larga de lo que se creía: el teléfono volvió con más audio cuando ya se había cerrado sola.
    Los números nuevos cuentan como faltantes hasta que lleguen, y `revisar_estado` la vuelve a unir con ellos."""
    if r.audio and r.trozos_total is not None and hasta > r.trozos_total:
        r.faltantes = sorted({*(r.faltantes or []), *range(r.trozos_total + 1, hasta + 1)})
        r.trozos_total = hasta


def guardar_trozo(r: Reunion, n: int, extension: str, huella: str, datos: bytes) -> str:
    """Escribe el trozo de golpe (parcial y renombrar): un corte nunca deja un archivo a medias con su nombre final."""
    destino = carpeta(r) / "trozos"
    destino.mkdir(parents=True, exist_ok=True, mode=0o700)
    nombre = f"{n:05d}-{huella[:12]}.{extension}"
    with tempfile.NamedTemporaryFile(dir=destino, prefix=".", delete=False) as t:
        try:
            t.write(datos)
            t.flush()
            os.fsync(t.fileno())
            os.replace(t.name, destino / nombre)
        except BaseException:
            Path(t.name).unlink(missing_ok=True)
            raise
    return nombre


def original(r: Reunion) -> Path | None:
    """El archivo que se subió ya grabado y todavía no se pasó al audio de la reunión."""
    return next((p for p in sorted(carpeta(r).glob("original.*")) if p.suffix.lstrip(".") in union.DE_ARCHIVO), None)


def limpiar_segmentos(segmentos: list[dict]) -> list[dict]:
    """El texto corregido a mano, a lo que se guarda: en orden, sin vacíos y con espacios simples. Pura."""
    limpios = [{"d": round(float(s["d"]), 1), "h": round(max(float(s["h"]), float(s["d"])), 1), "t": " ".join(str(s["t"]).split())}
               for s in segmentos]
    return sorted((s for s in limpios if s["t"]), key=lambda s: s["d"])


def limpiar_marcas(marcas: list[dict]) -> list[dict]:
    """Los momentos marcados, a lo que se guarda: en orden, sin repetir el mismo instante. Pura."""
    vistos: dict[int, str] = {}
    for m in marcas:
        en = max(0, int(m["en_ms"]))
        vistos[en] = " ".join(str(m.get("nota") or "").split())[:200] or vistos.get(en, "")
    return [{"en_ms": en, "nota": nota} for en, nota in sorted(vistos.items())]


def avisar_trabajo() -> None:
    if _despertar is not None:
        _despertar.set()


def borrar_audio_en_disco(r: Reunion) -> None:
    shutil.rmtree(carpeta(r), ignore_errors=True)


def vaciar(r: Reunion) -> None:
    """Lo que queda de una reunión borrada: su clave y la fecha, para contestarle a un teléfono rezagado."""
    borrar_audio_en_disco(r)
    r.titulo = r.texto = r.aviso_texto = r.error = r.audio = ""
    r.segmentos, r.faltantes, r.cortes, r.marcas = [], [], [], []
    vivo.olvidar(r.clave)
    r.audio_bytes = r.duracion_ms = 0
    r.borrada_en = r.audio_borrado_en = ahora()
    r.estado = "borrada"


# --- unir y transcribir (en segundo plano) -------------------------------------------------------------------------


def _avisar(sesion: AsyncSession, r: Reunion, texto: str) -> None:
    from app.servicios import notificaciones

    notificaciones.crear(sesion, r.usuario_id, texto, "reunion", destino=f"reunion:{r.clave}")


async def _unir(sesion: AsyncSession, r: Reunion) -> None:
    filas = (await sesion.execute(select(TrozoReunion).where(TrozoReunion.reunion_id == r.id))).scalars().all()
    base = carpeta(r)
    trozos = [union.Trozo(f.n, base / "trozos" / f.archivo, f.desde_ms, f.duracion_ms) for f in filas]
    subido = original(r)
    if subido is not None:                             # un archivo ya grabado: es el único trozo
        trozos = [union.Trozo(1, subido)]
    total = max(r.trozos_total or 0, max((t.n for t in trozos), default=0))
    pasos = union.plan(trozos, total, r.duracion_ms)
    ident = r.id
    await sesion.commit()                              # la conexión vuelve al pool: unir una hora tarda
    try:
        ms, ilegibles = await asyncio.to_thread(union.unir, pasos, base / "reunion.m4a")
    except (RuntimeError, OSError) as e:
        registro.exception("La reunión %s no se pudo unir", ident)
        if subido is not None:                         # no era audio: no se guarda un archivo que no sirve
            subido.unlink(missing_ok=True)
            e = RuntimeError("El archivo no trae audio que se pueda leer.")
        await sesion.execute(update(Reunion).where(Reunion.id == ident, Reunion.borrada_en.is_(None))
                             .values(estado="fallida", error=str(e)[:500]))
        r = await sesion.get(Reunion, ident, populate_existing=True)
        if subido is not None and r is not None and r.borrada_en is None:
            _avisar(sesion, r, f"No se pudo leer el audio de «{r.titulo}»: el archivo no trae audio.")
        await sesion.commit()
        return
    r = await sesion.get(Reunion, ident, populate_existing=True)
    if r is None or r.borrada_en is not None:
        shutil.rmtree(base, ignore_errors=True)
        return
    r.audio, r.audio_bytes = "reunion.m4a", (base / "reunion.m4a").stat().st_size
    r.duracion_ms = ms
    ahora_hay = await llegaron(sesion, r)
    r.trozos_total = max(total, r.trozos_total or 0, max(ahora_hay, default=0))
    r.faltantes = sorted({*union.faltan({t.n for t in trozos}, r.trozos_total), *ilegibles})
    r.estado, r.error = "por_transcribir", ""
    # Un trozo que llegó mientras se unía la deja otra vez por unir.
    if set(r.faltantes) & ahora_hay - set(ilegibles):
        r.estado = "por_unir"
    await sesion.commit()
    if not r.faltantes:                                # completa: los trozos ya están dentro del audio
        shutil.rmtree(base / "trozos", ignore_errors=True)
    if subido is not None:
        subido.unlink(missing_ok=True)


async def raphi_transcribe() -> bool:
    """Si Raphi está montada y tiene con qué transcribir (Whisper instalado en la laptop)."""
    from tiqsi.modulo import opcional

    pdf = opcional("pdf.v1")
    if pdf is None:
        return False
    return any(o["id"] == "transcribir" for o in await pdf.operaciones())


def segmentos_de(crudo: dict) -> list[dict]:
    """Los segmentos de Whisper, a lo que se guarda: desde, hasta (segundos) y texto; sin los vacíos. Pura."""
    return [{"d": round(float(s["start"]), 1), "h": round(float(s["end"]), 1), "t": str(s["text"]).strip()}
            for s in crudo.get("segments") or [] if str(s.get("text") or "").strip()]


async def _transcribir(sesion: AsyncSession, r: Reunion) -> None:
    from tiqsi.modulo import opcional

    pdf = opcional("pdf.v1")
    ident, base, titulo = r.id, carpeta(r), r.titulo
    r.estado, r.error = "transcribiendo", ""
    await sesion.commit()
    detener = False

    def progreso(fraccion: float, _mensaje: str) -> None:
        _avance[ident] = fraccion

    salida = Path(tempfile.mkdtemp(dir=base, prefix="texto-"))
    segmentos, error = None, ""
    try:
        informe = await pdf.ejecutar("transcribir", [base / r.audio], {"idioma": "es", "modelo": "small", "formato": "all",
                                                                       "cortos": False},
                                     destino=salida, progreso=progreso, cancelado=lambda: detener)
        if informe["ok"]:
            segmentos = segmentos_de(json.loads(next(salida.rglob("*.json")).read_text(encoding="utf-8")))
        else:
            error = next((e["error"] for e in informe["elementos"] if e.get("error")), "Raphi no pudo transcribirla.")
    except asyncio.CancelledError:
        detener = True                                 # la API se apaga: Whisper se detiene y al volver se retoma
        raise
    except Exception as e:  # noqa: BLE001  un fallo de una reunión no detiene la cola
        registro.exception("La reunión %s no se pudo transcribir", ident)
        error = f"{type(e).__name__}: {e}"
    finally:
        _avance.pop(ident, None)
        shutil.rmtree(salida, ignore_errors=True)
    r = await sesion.get(Reunion, ident, populate_existing=True)
    if r is None or r.borrada_en is not None or r.estado != "transcribiendo":
        return                                         # se borró, o llegó un trozo que faltaba y hay que unirla de nuevo
    if segmentos is None:
        registro.error("La reunión %s no se pudo transcribir: %s", ident, error)
        r.estado, r.error = "fallida", error[:500]
        _avisar(sesion, r, f"No se pudo transcribir «{titulo}». El audio está guardado: puede volver a intentarlo.")
    else:
        r.segmentos, r.texto = segmentos, "\n".join(s["t"] for s in segmentos)
        r.estado, r.transcrita_en = "lista", ahora()
        _avisar(sesion, r, f"Ya está la transcripción de «{titulo}»." if segmentos
                else f"En «{titulo}» no se reconoció ninguna voz.")
    await sesion.commit()


# --- los plazos ----------------------------------------------------------------------------------------------------


def toca_cerrar(r: Reunion, momento: datetime) -> bool:
    """Quedó abierta (el teléfono no volvió) y pasó el plazo sin trozos nuevos. Pura."""
    return r.estado in SIN_CERRAR and r.ultimo_trozo_en is not None and momento - r.ultimo_trozo_en > timedelta(hours=HORAS_ABIERTA)


def plazo_del_audio(r: Reunion, momento: datetime) -> str:
    """«borrar», «avisar» o vacío. Pura."""
    if r.audio_borrado_en is not None or r.borrada_en is not None:
        return ""
    if momento >= vence_en(r):
        return "borrar"
    if r.avisado_vence_en is None and momento >= vence_en(r) - timedelta(days=DIAS_AVISO):
        return "avisar"
    return ""


async def revisar_plazos(sesion: AsyncSession, momento: datetime | None = None) -> dict:
    """Una vuelta: cierra lo que quedó abierto, avisa lo que vence y borra el audio vencido."""
    momento = momento or ahora()
    hecho = {"cerradas": 0, "avisadas": 0, "borradas": 0}
    filas = (await sesion.execute(select(Reunion).where(Reunion.audio_borrado_en.is_(None), Reunion.borrada_en.is_(None)))).scalars().all()
    for r in filas:
        que = plazo_del_audio(r, momento)
        if que == "borrar":
            if r.estado == "transcribiendo":
                continue                               # se borra en la vuelta siguiente, con el texto ya guardado
            borrar_audio_en_disco(r)
            r.audio_borrado_en, r.audio, r.audio_bytes = momento, "", 0
            if r.estado != "lista":
                r.estado, r.error = "fallida", "El audio cumplió su plazo sin transcribirse."
            hecho["borradas"] += 1
        elif que == "avisar":
            r.avisado_vence_en = momento
            _avisar(sesion, r, f"El audio de «{r.titulo}» se borra en {DIAS_AVISO} días. "
                    + ("La transcripción se queda." if r.texto else "Todavía no tiene transcripción."))
            hecho["avisadas"] += 1
        if que != "borrar" and toca_cerrar(r, momento):
            r.cerrada = True
            r.estado = revisar_estado(r, await llegaron(sesion, r))
            _avisar(sesion, r, f"«{r.titulo}» quedó abierta y se cerró con lo que llegó.")
            hecho["cerradas"] += 1
    await sesion.commit()
    return hecho


async def _una(estado: str) -> bool:
    """Atiende la reunión más antigua en ese estado. Devuelve si había una."""
    from app.db import SesionAsincrona

    async with SesionAsincrona() as sesion:
        r = (await sesion.execute(select(Reunion).where(Reunion.estado == estado, Reunion.borrada_en.is_(None))
                                  .order_by(Reunion.creada_en).limit(1))).scalar_one_or_none()
        if r is None:
            return False
        if estado == "por_unir":
            await _unir(sesion, r)
        elif await raphi_transcribe():
            await _transcribir(sesion, r)
        else:
            return False                               # sin Whisper, espera: la ficha dice «por transcribir»
        return True


async def bucle(_anfitrion=None, cada: float = 30.0) -> None:
    """La tarea de fondo del módulo. Nunca tumba la API. De a una: transcribir ocupa media laptop."""
    global _despertar
    from app.db import SesionAsincrona

    _despertar = asyncio.Event()
    async with SesionAsincrona() as sesion:            # lo que quedó a medias al apagarse
        await sesion.execute(update(Reunion).where(Reunion.estado == "transcribiendo").values(estado="por_transcribir"))
        await sesion.commit()
    proxima = 0.0
    reloj = asyncio.get_running_loop().time
    while True:
        try:
            if reloj() >= proxima:
                proxima = reloj() + 3600
                async with SesionAsincrona() as sesion:
                    await revisar_plazos(sesion)
            while await _una("por_unir") or await _una("por_transcribir"):
                pass
        except Exception:  # noqa: BLE001
            registro.exception("Reuniones: la vuelta falló; se reintenta")
        try:
            await asyncio.wait_for(_despertar.wait(), timeout=cada)
        except asyncio.TimeoutError:
            pass
        _despertar.clear()
