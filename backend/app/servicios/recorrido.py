"""EL RECORRIDO DE QILLQA (2026-12-24, Edison: «dar la bienvenida a uno nuevo de forma interactiva, enseñando las
funcionalidades, tipo tutorial… ese tour que pueda hacerlo en cualquier momento, pero como es la primera vez debe ser
obligatorio»). Lo conduce Qinti en la web (frontend/src/recorrido.ts); aquí solo se guarda quién lo debe y quién ya lo vio.

Un solo ajuste (`recorrido`): {"debe": [ids], "visto": {"<id>": "<fecha ISO>"}}.
  · `debe`: las cuentas que lo pasan sí o sí al entrar. Entran al crearse la cuenta y cuando quien administra lo vuelve a
    pedir; salen al terminarlo. Una cuenta anterior a esto no está: a ella Qinti solo se lo ofrece.
  · `visto`: cuándo lo terminó cada una (la última vez).
A quien tiene un cargo exceptuado del paso de bienvenida (servicios/perfil.py) tampoco se le obliga."""

from __future__ import annotations

CLAVE = "recorrido"


def normalizar(valor: dict | None) -> dict:
    """El ajuste sin repetidos ni basura. Pura."""
    v = valor if isinstance(valor, dict) else {}
    debe = v.get("debe")
    visto = v.get("visto")
    ids = {int(x) for x in debe if isinstance(x, int) and not isinstance(x, bool) and x > 0} if isinstance(debe, (list, tuple)) else set()
    fechas = {str(k): str(f) for k, f in visto.items() if str(k).isdigit() and isinstance(f, str) and f} if isinstance(visto, dict) else {}
    return {"debe": sorted(ids), "visto": fechas}


def estado(valor: dict | None, usuario_id: int, exceptuado: bool = False) -> dict:
    """Lo que la web necesita saber de una cuenta: si ya lo vio y si le toca pasarlo ahora. Pura."""
    v = normalizar(valor)
    return {"visto_en": v["visto"].get(str(usuario_id)), "obligatorio": usuario_id in v["debe"] and not exceptuado}


def con_deuda(valor: dict | None, usuario_id: int, debe: bool) -> dict:
    """El ajuste con esa cuenta debiendo (o ya no) el recorrido. Pura."""
    v = normalizar(valor)
    ids = set(v["debe"])
    ids.add(usuario_id) if debe else ids.discard(usuario_id)
    return {"debe": sorted(ids), "visto": v["visto"]}


def al_terminar(valor: dict | None, usuario_id: int, cuando: str) -> dict:
    """El ajuste con el recorrido de esa cuenta hecho: deja de deberlo y queda la fecha. Pura."""
    v = con_deuda(valor, usuario_id, False)
    return {"debe": v["debe"], "visto": {**v["visto"], str(usuario_id): cuando}}


async def escribir(sesion, cambio) -> dict:
    """Aplica `cambio(valor) -> valor` sobre el ajuste con la fila tomada: dos personas que terminan a la vez no se pisan.
    Sin commit; quien llama confirma e invalida el caché de ajustes."""
    from app.modelos import Ajuste

    fila = await sesion.get(Ajuste, {"despacho_id": 1, "clave": CLAVE}, with_for_update=True)
    nuevo = cambio(fila.valor if fila else {})
    if fila is None:
        sesion.add(Ajuste(despacho_id=1, clave=CLAVE, valor=nuevo))
    else:
        fila.valor = nuevo
    return nuevo
