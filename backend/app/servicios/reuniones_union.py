"""backend/app/servicios/reuniones_union.py — UNIR LOS TROZOS de una reunión grabada (2026-12-21, Fase 13, M1 paso 6).

Cada trozo es un archivo de audio completo, con su propia cabecera: el teléfono abre una grabadora nueva por minuto. Por
eso se pueden recibir en cualquier orden, un trozo dañado no estropea los demás y uno que falta cuesta un minuto, no la
reunión entera. Aquí se decide el orden (`plan`, pura) y se arma el audio (`unir`, con ffmpeg):

- cada trozo se decodifica por su lado y pasa, en orden, a un solo codificador: memoria constante y sin copias en disco;
- lo que falta o no se puede leer se vuelve SILENCIO de la misma duración: los minutos de la transcripción siguen
  coincidiendo con los de la reunión, y la ficha dice qué falta.
"""
from __future__ import annotations

import os
import subprocess
from dataclasses import dataclass
from pathlib import Path

MUESTRAS = 24_000                 # Hz, mono: de sobra para voz
BYTES_POR_MS = MUESTRAS * 2 // 1000
SILENCIO_MAXIMO_MS = 3_600_000    # por si un reloj de teléfono dice un disparate
POR_TROZO_MS = 60_000             # lo que dura un trozo si no hay con qué estimarlo

# Tipo que manda el teléfono → (extensión, lector de ffmpeg). El lector se fuerza: así un archivo que diga ser audio y
# sea una lista de reproducción no puede hacer que ffmpeg abra otras rutas o direcciones.
FORMATOS = {
    "audio/webm": ("webm", "matroska"),
    "audio/ogg": ("ogg", "ogg"),
    "audio/mp4": ("m4a", "mov"),
    "audio/aac": ("aac", "aac"),
}
# Un audio (o un video) que se sube ya grabado (2026-12-24): su extensión → lector, igual de forzado. Lo que no esté
# aquí no se recibe.
DE_ARCHIVO = {"mp3": "mp3", "m4a": "mov", "mp4": "mov", "mov": "mov", "3gp": "mov", "aac": "aac", "wav": "wav",
              "ogg": "ogg", "oga": "ogg", "opus": "ogg", "webm": "matroska", "mkv": "matroska", "flac": "flac",
              "amr": "amr", "wma": "asf"}
LECTOR = DE_ARCHIVO | {ext: lector for ext, lector in FORMATOS.values()}


@dataclass(frozen=True)
class Trozo:
    n: int
    ruta: Path
    desde_ms: int = 0
    duracion_ms: int = 0


@dataclass(frozen=True)
class Paso:
    """Un trozo que se oye, o un silencio (`trozo` None) en el lugar de los que faltan."""
    trozo: Trozo | None
    silencio_ms: int = 0


def faltan(llegaron: set[int], total: int) -> list[int]:
    """Los números que faltan de 1 a `total`. Pura."""
    return [n for n in range(1, total + 1) if n not in llegaron]


def plan(trozos: list[Trozo], total: int = 0, duracion_ms: int = 0) -> list[Paso]:
    """En qué orden suenan. Ordena por número, deja uno solo de los repetidos y pone en cada hueco un silencio del
    tamaño de lo que falta: el que dejan los vecinos (dónde acaba el anterior y dónde empieza el siguiente) o, si no se
    sabe, un minuto por trozo. Pura."""
    por_n: dict[int, Trozo] = {}
    for t in trozos:
        por_n.setdefault(t.n, t)
    ultimo = max(total, max(por_n, default=0))
    pasos: list[Paso] = []
    fin_previo, hueco = 0, 0

    def silencio(hasta_ms: int) -> None:
        ms = hasta_ms - fin_previo
        if ms <= 0:
            ms = hueco * POR_TROZO_MS
        pasos.append(Paso(None, min(ms, SILENCIO_MAXIMO_MS)))

    for n in range(1, ultimo + 1):
        t = por_n.get(n)
        if t is None:
            hueco += 1
            continue
        if hueco:
            silencio(t.desde_ms)
            hueco = 0
        pasos.append(Paso(t))
        fin_previo = t.desde_ms + t.duracion_ms
    if hueco and por_n:
        silencio(duracion_ms)
    return pasos


def _decodificar(trozo: Trozo, salida) -> int:
    """Pasa un trozo a muestras crudas; devuelve cuántos bytes salieron (0: no se pudo leer nada)."""
    lector = LECTOR.get(trozo.ruta.suffix.lstrip("."))
    if lector is None or not trozo.ruta.is_file():
        return 0
    # El +genpts y err_detect perdonan un trozo cortado a la mitad (la pestaña se cerró mientras se escribía).
    p = subprocess.Popen(
        ["ffmpeg", "-nostdin", "-loglevel", "error", "-protocol_whitelist", "file", "-err_detect", "ignore_err",
         "-fflags", "+genpts+discardcorrupt", "-f", lector, "-i", str(trozo.ruta), "-map", "0:a:0", "-ac", "1",
         "-ar", str(MUESTRAS), "-f", "s16le", "-protocol_whitelist", "pipe", "pipe:1"],
        stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    escritos = 0
    try:
        while parte := p.stdout.read(256 * 1024):
            salida.write(parte)
            escritos += len(parte)
    finally:
        p.stdout.close()
        if p.wait() and not escritos:
            escritos = 0
    if escritos % 2:                       # media muestra correría todo lo que sigue
        salida.write(b"\0")
        escritos += 1
    return escritos


def _callar(ms: int, salida) -> None:
    cero = b"\0" * (BYTES_POR_MS * 1000)
    while ms > 0:
        salida.write(cero[: BYTES_POR_MS * min(ms, 1000)])
        ms -= 1000


def unir(pasos: list[Paso], destino: Path) -> tuple[int, list[int]]:
    """Escribe `destino` (.m4a: suena igual en Android, en iPhone y en la computadora). Devuelve la duración en ms y
    los trozos que no se pudieron leer. Lanza RuntimeError si no quedó nada que oír."""
    parcial = destino.with_name(f".{destino.name}.parcial")
    codificador = subprocess.Popen(
        ["ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-f", "s16le", "-ar", str(MUESTRAS), "-ac", "1", "-i", "pipe:0",
         "-c:a", "aac", "-b:a", "40k", "-movflags", "+faststart", "-f", "ipod", str(parcial)],
        stdin=subprocess.PIPE, stderr=subprocess.PIPE)
    ms, oidos, ilegibles = 0, 0, []
    try:
        for paso in pasos:
            if paso.trozo is None:
                _callar(paso.silencio_ms, codificador.stdin)
                ms += paso.silencio_ms
                continue
            bytes_ = _decodificar(paso.trozo, codificador.stdin)
            if bytes_:
                oidos += 1
                ms += bytes_ // BYTES_POR_MS
            else:
                ilegibles.append(paso.trozo.n)
                callado = min(paso.trozo.duracion_ms or POR_TROZO_MS, SILENCIO_MAXIMO_MS)
                _callar(callado, codificador.stdin)
                ms += callado
        codificador.stdin.close()
        detalle = codificador.stderr.read().decode(errors="replace").strip()
        if codificador.wait():
            raise RuntimeError(f"ffmpeg no pudo escribir el audio: {detalle[-300:]}")
        if not oidos:
            raise RuntimeError("Ningún trozo de la grabación se puede oír.")
        os.replace(parcial, destino)
    finally:
        if codificador.poll() is None:
            codificador.kill()
            codificador.wait()
        parcial.unlink(missing_ok=True)
    return ms, ilegibles
