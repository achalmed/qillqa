"""Quién ve a QINTI, la compañera de Qillqa (2026-11-24, Edison: «que desde Administración pueda activar o desactivar la
mascota para algunos usuarios»). De fábrica, todos; el ajuste guarda solo las cuentas que no. La persona, además, puede
ocultarla para sí en su equipo (frontend/src/qinti.ts): esto manda sobre eso."""

CLAVE = "qinti"


def normalizar(valor: dict | None) -> dict:
    """{"sin": [ids]} sin repetidos ni basura. Pura."""
    sin = (valor or {}).get("sin") if isinstance(valor, dict) else None
    limpios = {int(x) for x in (sin or []) if isinstance(x, int) and not isinstance(x, bool) and x > 0} if isinstance(sin, (list, tuple)) else set()
    return {"sin": sorted(limpios)}


def activa_para(valor: dict | None, usuario_id: int) -> bool:
    return usuario_id not in normalizar(valor)["sin"]


def con(valor: dict | None, usuario_id: int, activa: bool) -> dict:
    """El ajuste con esa cuenta encendida o apagada. Pura."""
    sin = set(normalizar(valor)["sin"])
    sin.discard(usuario_id) if activa else sin.add(usuario_id)
    return {"sin": sorted(sin)}
