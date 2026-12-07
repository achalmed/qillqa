"""backend/app/servicios/unidas.py — lo que el Directorio cuenta a los módulos al unir fichas repetidas (auditoría de
integraciones, pendiente 1; 2026-11-12; docs/arquitectura.md §15).

Unir personas o instituciones deja las otras inactivas (las personas, con `unido_a`); los módulos que guardan el número
de una ficha (los participantes de la Agenda, las reglas de copia y los envíos de Gestión documental, el remitente de un
recibido) se quedaban apuntando a la desactivada. Ahora la unión deja en la bandeja de salida de Qillqa, en la misma
transacción, dos eventos que salen tras el commit:

- «directorio.unidas» {clase: "persona" | "institucion", viejos: [ids], nuevo: id}: cada módulo pasa sus números de los
  viejos al nuevo (Qillqasqa, Minka y Punku lo oyen en su manifiesto). Idempotente: una segunda entrega no cambia nada;
- «referencias.reapuntar» con las claves («persona:5» → «persona:3», «inst:8» → «inst:2»), el mismo sobre que usa la
  Agenda al fusionar eventos: la campana (plataforma._al_reapuntar), los mensajes del chat (Rimay) y lo que ya lo oiga.

Lo unido ANTES de este aviso se pone al día con `POST /api/directorio/repetidos/reavisar` (`grupos_ya_unidos`).
"""
from __future__ import annotations

CLASES = {"persona": "persona", "institucion": "inst"}   # clase → prefijo de su clave («persona:3», «inst:7»)


def datos_unidas(clase: str, viejos, nuevo) -> dict | None:
    """El cuerpo de «directorio.unidas», limpio (números, sin el nuevo, sin repetir, en orden); None si no hay qué avisar."""
    if clase not in CLASES or not nuevo:
        return None
    nuevo = int(nuevo)
    lista = [int(v) for v in dict.fromkeys(int(x) for x in viejos or () if x) if int(v) != nuevo]
    return {"clase": clase, "viejos": lista, "nuevo": nuevo} if lista else None


def sobre_reapuntar(d: dict) -> dict:
    """El sobre de «referencias.reapuntar» ({entidad, datos: {viejos, nuevo}}, como `minka_eventos.emitir`) con las claves
    de la clase."""
    p = CLASES[d["clase"]]
    nuevo = f"{p}:{d['nuevo']}"
    return {"entidad": nuevo, "datos": {"viejos": [f"{p}:{v}" for v in d["viejos"]], "nuevo": nuevo}}


async def avisar(sesion, clase: str, viejos, nuevo) -> dict | None:
    """Deja los dos eventos en la bandeja de salida (sin commit: salen con el de quien une)."""
    from app.servicios.eventos_bandeja import salida

    d = datos_unidas(clase, viejos, nuevo)
    if d is None:
        return None
    await salida(sesion, "directorio.unidas", d)
    await salida(sesion, "referencias.reapuntar", sobre_reapuntar(d))
    return d


def vigentes(unido: dict[int, int | None], ids) -> dict[int, int]:
    """Cada id → la ficha que la reemplaza, siguiendo `unido_a` (a → b → c da c); la que no se unió, a sí misma. Un ciclo
    (no debería haberlo) se corta en la última ficha antes de repetirse."""
    salida: dict[int, int] = {}
    for i in ids:
        actual, vistos = int(i), {int(i)}
        while unido.get(actual) and int(unido[actual]) not in vistos:
            actual = int(unido[actual])
            vistos.add(actual)
        salida[int(i)] = actual
    return salida


def grupos_ya_unidos(unido: dict[int, int | None]) -> dict[int, list[int]]:
    """{vigente: [las que se le unieron, también las de una cadena]} de todas las fichas con `unido_a`."""
    con = [i for i, a in unido.items() if a]
    grupos: dict[int, list[int]] = {}
    for viejo, nuevo in vigentes(unido, con).items():
        if viejo != nuevo:
            grupos.setdefault(nuevo, []).append(viejo)
    return {k: sorted(v) for k, v in sorted(grupos.items())}


async def unido_de_personas(sesion, ids=None) -> dict[int, int | None]:
    """{id: unido_a} de las personas (todas, o las de `ids` y las de su cadena)."""
    from sqlalchemy import select

    from app.modelos import Persona

    if ids is None:
        filas = (await sesion.execute(select(Persona.id, Persona.unido_a).where(Persona.unido_a.is_not(None)))).all()
        return {int(i): (int(a) if a else None) for i, a in filas}
    unido: dict[int, int | None] = {}
    pendientes = {int(i) for i in ids if i}
    while pendientes:
        filas = (await sesion.execute(select(Persona.id, Persona.unido_a).where(Persona.id.in_(pendientes)))).all()
        for i, a in filas:
            unido[int(i)] = int(a) if a else None
        pendientes = {a for a in unido.values() if a and a not in unido}
    return unido
