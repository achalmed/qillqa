"""backend/app/servicios/registro_seguro.py — el registro de la API NO guarda el token de sesión (2026-11-10).

El chat abre su WebSocket con la sesión en la dirección (`/api/chat/ws?token=…`: un navegador no deja poner cabeceras
en un WebSocket) y uvicorn anota cada conexión con su ruta completa, así que el token quedaba legible en `api.log`.
Aquí se tapa el valor de todo `token=` antes de escribir, en el mensaje y en sus argumentos (sin cambiarles la forma:
el formateador de acceso de uvicorn los desempaqueta). El molde es `proteger_registro` de `rimay/telegram.py`, que hace
lo mismo con el token del Bot API.

- `ocultar_token(texto)`: el texto con el valor de cada `token=` tapado (puro);
- `proteger_registro()`: pone el filtro en los registradores de uvicorn y en los manejadores por donde se escribe
  (idempotente). Lo llama `app/main.py` al cargar y otra vez al arrancar.
"""
from __future__ import annotations

import logging
import re

TAPADO = "<oculto>"
# También `access_token=`; el valor acaba en «&», un espacio o una comilla (uvicorn escribe la ruta entre comillas).
_TOKEN_EN_URL = re.compile(r"(token=)[^&\s\"']+", re.IGNORECASE)
_REGISTRADORES = ("uvicorn", "uvicorn.access", "uvicorn.error", "uvicorn.asgi")
_CON_MANEJADORES = ("", "uvicorn", "uvicorn.access", "uvicorn.error")   # "" es el raíz


def ocultar_token(texto: str) -> str:
    """El texto con el valor de cada `token=` tapado (puro)."""
    return _TOKEN_EN_URL.sub(rf"\1{TAPADO}", texto or "")


def _tapar(valor):
    """Un argumento del registro: si al escribirse llevaría un token, su texto ya tapado; si no, tal cual."""
    if isinstance(valor, (int, float, bool)) or valor is None:
        return valor
    try:
        texto = valor if isinstance(valor, str) else str(valor)
    except Exception:  # noqa: BLE001 — un objeto que no se deja escribir no es asunto de este filtro
        return valor
    return ocultar_token(texto) if _TOKEN_EN_URL.search(texto) else valor


class _FiltroToken(logging.Filter):
    def filter(self, registro: logging.LogRecord) -> bool:
        if isinstance(registro.msg, str) and _TOKEN_EN_URL.search(registro.msg):
            registro.msg = ocultar_token(registro.msg)
        if isinstance(registro.args, tuple):
            registro.args = tuple(_tapar(a) for a in registro.args)
        elif isinstance(registro.args, dict):
            registro.args = {k: _tapar(v) for k, v in registro.args.items()}
        return True


def _poner(donde) -> None:
    if not any(isinstance(f, _FiltroToken) for f in donde.filters):
        donde.addFilter(_FiltroToken())


def proteger_registro() -> None:
    """Pone el filtro en los registradores de uvicorn y en los manejadores por donde se escribe (idempotente). Va en
    los dos sitios porque el filtro de un registrador no alcanza a lo que le llega de sus hijos, y el de un manejador
    se pierde si alguien reemplaza el manejador."""
    for nombre in _REGISTRADORES:
        _poner(logging.getLogger(nombre))
    for nombre in _CON_MANEJADORES:
        for manejador in logging.getLogger(nombre).handlers:
            _poner(manejador)
