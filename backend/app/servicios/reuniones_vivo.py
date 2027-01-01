"""backend/app/servicios/reuniones_vivo.py — LA GRABACIÓN EN CURSO, vista y manejada desde otro equipo (2026-12-24).

El equipo que graba (un teléfono en la mesa, una laptop con su micrófono) manda un latido cada pocos segundos con cómo va:
si graba o está en pausa, cuánto lleva, cuánto se oye. Otro equipo de la misma cuenta lo ve y le deja órdenes (pausar,
seguir, marcar, terminar), que viajan en la respuesta del latido siguiente.

Todo vive en la memoria de la API y no en la base: es un estado de segundos, y si la API se reinicia el que graba vuelve
a latir y nada se pierde (el audio no pasa por aquí). Una orden no se da por entregada hasta que el que graba dice el
número de la última que cumplió: una respuesta perdida en la red no se la lleva.
"""
from __future__ import annotations

import time

ORDENES = ("pausar", "seguir", "marcar", "terminar")
VIVE_S = 15            # sin latido en este tiempo, ya no se sabe nada de él
ORDEN_VALE_S = 20      # una orden que nadie recogió en este tiempo ya no se cumple: llegaría a destiempo
OLVIDO_S = 3600        # y pasado este, se quita de la memoria
TOPE_ORDENES = 50
FASES = ("abriendo", "grabando", "pausa", "cerrando")

_vivas: dict[str, dict] = {}
reloj = time.monotonic


def _limpiar() -> None:
    ahora = reloj()
    for clave in [c for c, v in _vivas.items() if ahora - v["visto"] > OLVIDO_S]:
        del _vivas[clave]


def latido(clave: str, estado: dict, hecha: int) -> list[dict]:
    """Anota cómo va la grabación y devuelve las órdenes que el equipo todavía no cumplió."""
    _limpiar()
    v = _vivas.setdefault(clave, {"ordenes": [], "ultima": 0})
    v["visto"], v["estado"] = reloj(), estado
    v["ordenes"] = [o for o in v["ordenes"] if o["id"] > hecha and reloj() - o["cuando"] <= ORDEN_VALE_S]
    return [{k: o[k] for k in ("id", "orden", "nota")} for o in v["ordenes"]]


def en_vivo(clave: str) -> dict | None:
    """Cómo va, si su último latido es reciente; `hace_ms` dice de cuándo es el dato."""
    v = _vivas.get(clave)
    if v is None or "estado" not in v or reloj() - v["visto"] > VIVE_S:
        return None
    return v["estado"] | {"hace_ms": int((reloj() - v["visto"]) * 1000), "ordenes_pendientes": len(v["ordenes"])}


def ordenar(clave: str, orden: str, nota: str = "") -> int | None:
    """Deja una orden para el equipo que graba. None: no hay nadie grabándola ahora."""
    v = _vivas.get(clave)
    if en_vivo(clave) is None or v is None:
        return None
    if len(v["ordenes"]) >= TOPE_ORDENES:
        v["ordenes"] = v["ordenes"][-TOPE_ORDENES + 1:]
    # El número sale del reloj: tras un reinicio de la API no vuelve a empezar por debajo de lo que el equipo ya cumplió.
    v["ultima"] = max(v["ultima"] + 1, int(time.time() * 1000))
    v["ordenes"].append({"id": v["ultima"], "orden": orden, "nota": nota, "cuando": reloj()})
    return v["ultima"]


def olvidar(clave: str) -> None:
    _vivas.pop(clave, None)
