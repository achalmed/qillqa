"""backend/app/servicios/mini_app.py — la MINI APP de Qillqa dentro de Telegram (2026-12-09,
`docs/plataforma/propuesta-mini-app-telegram.md`).

Lo puro de la Mini App, para poder probarlo sin base ni red (`tests/test_mini_app.py`). Quién abrió la Mini App lo
resuelve el puente, que es el dueño del token del bot («conversaciones.v1».`ingreso_telegram`); aquí solo se traduce
a dónde quiere ir.
"""
from __future__ import annotations

# El enlace directo de Telegram solo admite letras, cifras, «_» y «-» en su `startapp`, así que la entidad viaja con
# «_» donde lleva «:»: `t.me/<bot>/<app>?startapp=entrada_32` → `entrada:32`. Del otro lado, la web la pasa por
# `/ir?a=<entidad>`, que es la página que ya existe y la única autoridad sobre a qué ruta corresponde (`rutaVinculo`):
# lo que no reconozca lleva a la portada, así que aquí no hace falta una lista de tipos que se quedaría vieja.
def entidad_de_start_param(start_param: str) -> str:
    """La entidad que el `startapp` del enlace directo pedía: `entrada_32` → `entrada:32` (pura).

    Cadena vacía si no viene nada o si no tiene la forma `<tipo>_<resto>` con solo letras, cifras, «_» y «-»: la Mini
    App abre entonces la portada. Solo se traduce el PRIMER «_», porque el resto puede ser parte del identificador.
    """
    limpio = (start_param or "").strip()
    if not limpio or len(limpio) > 100 or not limpio.replace("_", "").replace("-", "").isalnum():
        return ""
    tipo, separador, resto = limpio.partition("_")
    if not separador or not tipo or not resto:
        return ""
    return f"{tipo}:{resto}"
