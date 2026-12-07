"""EL FONDO DE QILLQA (2026-11-25, Edison: «los diferentes tipos de fondo debemos activar desde Administración»). Qué fondo se
eligió y si lo ven todos. En prueba: solo lo elige su dueño (`ve_generador_prompts`) y, mientras `todos` esté apagado, solo él lo
ve; para las demás cuentas la respuesta es «ninguno». Los fondos los define la web (frontend/src/fondo.ts)."""
import re

CLAVE = "fondo"
DE_FABRICA = "piedra"
_ID = re.compile(r"^[a-z]{3,20}$")


def normalizar(valor: dict | None) -> dict:
    """{"fondo": id, "todos": bool}; lo que no vale vuelve a lo de fábrica. Pura."""
    v = valor if isinstance(valor, dict) else {}
    f = v.get("fondo")
    return {"fondo": f if isinstance(f, str) and _ID.match(f) else DE_FABRICA, "todos": v.get("todos") is True}


def para(valor: dict | None, es_dueno: bool) -> str:
    """El fondo de una cuenta. Pura."""
    v = normalizar(valor)
    return v["fondo"] if es_dueno or v["todos"] else "ninguno"
