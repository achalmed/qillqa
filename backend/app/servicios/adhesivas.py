"""backend/app/servicios/adhesivas.py — las reglas de las NOTAS ADHESIVAS (2026-12-13; api/adhesivas.py,
docs/arquitectura.md §44).

Una nota adhesiva es un apunte breve pegado a un registro por su clave del mapa («persona:5», «entrada:7», «doc:12»,
«hoja:3»…). Aquí está lo que no depende de la pantalla ni de la base: qué claves valen, cómo queda el texto, quién ve y
quién cambia una nota, en qué orden se muestran y qué dice el recordatorio. Lo puro se prueba en tests/test_adhesivas.py.

Lo que se decidió (docs/decisiones.md §Notas adhesivas):
- una nota nace privada; la compartida la ve todo el despacho menos la cuenta de invitado, que no ve ninguna;
- el administrador NO ve las privadas de otra persona;
- la cambia solo quien la escribió; una compartida también la puede quitar un administrador;
- el recordatorio es solo para quien la escribió y sale por la campana.
"""
from __future__ import annotations

import asyncio
import logging
import re
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from app.servicios.etiquetas import partir

registro = logging.getLogger("qillqa.adhesivas")

COLORES = ("amarillo", "verde", "azul", "rosa", "lila", "gris")
# A qué se le puede pegar una nota: los registros del mapa («tipo:id») y las hojas de escritura libre.
TIPOS = ("doc", "entrada", "persona", "inst", "pl", "sr", "tarea", "evento", "hoja", "pedido", "rend", "pieza", "foto")
MAX_TEXTO = 2000
MAX_CLAVES = 500          # cuántas claves acepta un pedido de conteos (una lista en pantalla)
CADA = 300                # segundos entre dos vueltas del recordatorio
_ANCLA = re.compile(r"^[A-Za-z0-9_.:-]{0,120}$")
_LIMA = ZoneInfo("America/Lima")


def clave_canonica(entidad: str) -> str:
    """«institucion:4» → «inst:4»; lo que no es una clave del mapa de un tipo admitido, ValueError. Pura."""
    p = partir(entidad)
    if p is None or p[0] not in TIPOS or p[1] <= 0:
        raise ValueError("La nota necesita la clave de un registro («persona:5», «entrada:7»).")
    return f"{p[0]}:{p[1]}"


def limpiar_texto(texto: str) -> str:
    """El texto como se guarda: texto plano, sin espacios al final de cada línea, con dos saltos seguidos como mucho.
    Vacío o más largo que `MAX_TEXTO`, ValueError. Pura."""
    t = (texto or "").replace("\r\n", "\n").replace("\r", "\n")
    t = "\n".join(linea.rstrip() for linea in t.split("\n"))
    t = re.sub(r"\n{3,}", "\n\n", t).strip()
    if not t:
        raise ValueError("La nota está vacía.")
    if len(t) > MAX_TEXTO:
        raise ValueError(f"La nota no puede pasar de {MAX_TEXTO} caracteres.")
    return t


def color_valido(color: str) -> str:
    if color not in COLORES:
        raise ValueError("El color es uno de: " + ", ".join(COLORES) + ".")
    return color


def ancla_valida(ancla: str) -> str:
    if not _ANCLA.match(ancla or ""):
        raise ValueError("El ancla es un identificador corto.")
    return ancla or ""


def con_zona(momento: datetime | None) -> datetime | None:
    """Un recordatorio sin zona horaria se entiende en la hora del Perú."""
    if momento is None:
        return None
    return momento if momento.tzinfo else momento.replace(tzinfo=_LIMA)


def lee(rol: str) -> bool:
    """La cuenta de invitado no ve notas adhesivas, ni las compartidas."""
    return rol != "invitado"


def visible(compartida: bool, autor_id: int | None, usuario_id: int, rol: str) -> bool:
    """Quién ve una nota: su autor siempre; los demás, solo si está compartida. Ni el administrador ve las privadas
    ajenas, ni el invitado ve ninguna."""
    return lee(rol) and (autor_id == usuario_id or bool(compartida))


def puede_cambiar(autor_id: int | None, usuario_id: int, rol: str) -> bool:
    return lee(rol) and autor_id == usuario_id


def puede_quitar(compartida: bool, autor_id: int | None, usuario_id: int, rol: str) -> bool:
    """Archivar, devolver o eliminar: su autor; una compartida, también un administrador (pone orden en lo de todos)."""
    return lee(rol) and (autor_id == usuario_id or (bool(compartida) and rol == "administrador"))


def clave_de_orden(fijada: bool, actualizada_en: datetime | None) -> tuple[int, float]:
    """Primero las fijadas; dentro de cada grupo, la más reciente arriba. Para `sorted`."""
    return (0 if fijada else 1, -(actualizada_en.timestamp() if actualizada_en else 0.0))


def texto_recordatorio(texto: str, etiqueta: str = "") -> str:
    """Lo que dice la campana: la nota (recortada) y a qué está pegada."""
    primera = " ".join((texto or "").split())
    if len(primera) > 160:
        primera = primera[:157].rstrip() + "…"
    return f"Recordatorio de tu nota: «{primera}»" + (f" ({etiqueta[:120]})" if etiqueta else "")


def reapuntadas(viejos, nuevo: str) -> tuple[list[str], str] | None:
    """Las claves que pasan a otra al unir fichas, canónicas; None si no hay nada que mover. Pura."""
    try:
        destino = clave_canonica(nuevo)
    except ValueError:
        return None
    origen: list[str] = []
    for v in viejos or ():
        try:
            c = clave_canonica(str(v))
        except ValueError:
            continue
        if c != destino and c not in origen:
            origen.append(c)
    return (origen, destino) if origen else None


# --- con la base ------------------------------------------------------------------------------------------


async def reapuntar(sesion, viejos, nuevo: str) -> int:
    """Al unir fichas repetidas («referencias.reapuntar»), sus notas pasan a la ficha que queda. Sin commit."""
    from sqlalchemy import update

    from app.modelos import NotaAdhesiva

    r = reapuntadas(viejos, nuevo)
    if r is None:
        return 0
    resultado = await sesion.execute(update(NotaAdhesiva).where(NotaAdhesiva.entidad.in_(r[0])).values(entidad=r[1]))
    return getattr(resultado, "rowcount", 0) or 0


async def avisar_vencidas(ahora: datetime | None = None) -> int:
    """Los recordatorios que ya llegaron salen a la campana de su autor, una sola vez. Devuelve cuántos."""
    from sqlalchemy import select

    from app.db import SesionAsincrona
    from app.modelos import NotaAdhesiva
    from app.servicios import etiquetas, notificaciones

    ahora = ahora or datetime.now(timezone.utc)
    async with SesionAsincrona() as sesion:
        notas = (await sesion.execute(
            select(NotaAdhesiva).where(NotaAdhesiva.aviso_en.is_not(None), NotaAdhesiva.aviso_en <= ahora,
                                       NotaAdhesiva.avisada_en.is_(None), NotaAdhesiva.archivada_en.is_(None),
                                       NotaAdhesiva.eliminada_en.is_(None)).limit(200))).scalars().all()
        if not notas:
            return 0
        nombres = await etiquetas.etiquetas_de(sesion, {n.entidad for n in notas})
        for n in notas:
            notificaciones.crear(sesion, n.autor_id, texto_recordatorio(n.texto, nombres.get(n.entidad) or n.rotulo),
                                 tipo="nota", destino=n.entidad)
            n.avisada_en = ahora
        await sesion.commit()
        return len(notas)


async def bucle(_anfitrion=None) -> None:
    """La vuelta periódica de los recordatorios (tarea del núcleo, app/plataforma.py). Nunca tumba la API."""
    while True:
        await asyncio.sleep(CADA)
        try:
            await avisar_vencidas()
        except Exception:  # noqa: BLE001: un fallo no detiene la vuelta
            registro.exception("Recordatorios de las notas adhesivas")
