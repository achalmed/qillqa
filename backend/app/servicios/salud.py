"""La salud del sistema para el centro de control de Administración (2026-11-14, Edison: «un centro de control de todo
el sistema Qillqa»).

Qué se mide, sin tocar nada: la API (versión, commit, desde cuándo corre), la base (responde, cuánto tarda, tamaño y
conexiones abiertas), el servidor de edición simultánea (el puerto `COLAB_PUERTO`, 8001 en producción y 8011 en la
instancia de prueba) y el disco de la carpeta de Qillqa. Cada pieza lleva su semáforo: `ok`, `aviso` o `fallo`; el
general es el peor de todos. El bot, los módulos, la presencia y el uso ya tienen su API y la pantalla los pide aparte.
"""

from __future__ import annotations

import asyncio
import os
import shutil
import time
from pathlib import Path

ORDEN = {"ok": 0, "aviso": 1, "fallo": 2}

# Umbrales del disco (memoria «Disco limitado»: unos 15 GB libres): aviso por debajo de 10 GB, fallo por debajo de 3.
DISCO_AVISO_GB = 10.0
DISCO_FALLO_GB = 3.0
# Una base que tarda más que esto en contestar `SELECT 1` está trabada (pool agotado, bloqueos).
BASE_LENTA_MS = 500.0


def peor(estados: list[str]) -> str:
    """El semáforo general: el peor de los dados (puro). Sin estados, `ok`."""
    return max(estados, key=lambda e: ORDEN.get(e, 2), default="ok")


def semaforo_disco(libre_gb: float) -> str:
    """`ok`, `aviso` o `fallo` según los GB libres (puro)."""
    if libre_gb < DISCO_FALLO_GB:
        return "fallo"
    return "aviso" if libre_gb < DISCO_AVISO_GB else "ok"


def semaforo_base(responde: bool, ms: float | None) -> str:
    """`fallo` si no responde; `aviso` si tarda más de `BASE_LENTA_MS` (puro)."""
    if not responde:
        return "fallo"
    return "aviso" if ms is not None and ms > BASE_LENTA_MS else "ok"


def puerto_colab(ambiente: dict | None = None) -> int:
    """El puerto del servidor de edición simultánea (puro con `ambiente`)."""
    amb = os.environ if ambiente is None else ambiente
    try:
        return int(str(amb.get("COLAB_PUERTO") or "8001"))
    except ValueError:
        return 8001


async def puerto_abierto(host: str, puerto: int, espera: float = 0.6) -> tuple[bool, float | None]:
    """¿Alguien escucha en host:puerto? Devuelve (sí o no, milisegundos). Solo abre y cierra la conexión."""
    inicio = time.perf_counter()
    try:
        _, escritor = await asyncio.wait_for(asyncio.open_connection(host, puerto), timeout=espera)
    except (OSError, asyncio.TimeoutError):
        return False, None
    ms = (time.perf_counter() - inicio) * 1000
    escritor.close()
    try:
        await escritor.wait_closed()
    except OSError:
        pass
    return True, round(ms, 1)


def disco(ruta: Path) -> dict:
    """Espacio del disco donde vive `ruta`: total, libre (GB) y su semáforo."""
    try:
        uso = shutil.disk_usage(ruta)
    except OSError:
        return {"estado": "aviso", "libre_gb": None, "total_gb": None, "usado_pct": None}
    libre = uso.free / 1024**3
    return {"estado": semaforo_disco(libre), "libre_gb": round(libre, 1), "total_gb": round(uso.total / 1024**3, 1),
            "usado_pct": round(100 * uso.used / uso.total) if uso.total else None}
