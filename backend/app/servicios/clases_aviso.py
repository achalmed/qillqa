"""backend/app/servicios/clases_aviso.py — qué avisos le llegan al teléfono a cada persona (M1.4 de
`docs/plataforma/propuesta-app-android.md`, 2026-12-21; decisión en `docs/decisiones.md` §Avisos push por clase).

La campana guarda TODO y no cambia: aquí se decide solo el aviso push. Cada aviso es de una clase (`clase_de`), y cada
persona apaga o enciende clases en Mi perfil → Avisos y sonidos. Se guarda en `ajustes` (clave `avisos_push:<cuenta>`),
y solo lo que la persona cambió: sin elegir nada llega lo mismo de siempre, y una clase nueva toma su valor inicial.

«Por firmar y enviar» nace apagada porque antes no se avisaba a nadie en particular (solo salía en el tema del chat):
las reglas de fábrica `aviso-por-*` (servicios/eventos_sistema.py) avisan a quien la encendió (`quienes_piden`).

Puras: `CLASES`, `clase_de`, `limpiar`, `quiere`, `vista`; probadas en `tests/test_clases_aviso.py`.
"""
from __future__ import annotations

import re

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

PREFIJO = "avisos_push:"

# clave → (nombre, qué trae, si llega sin haber elegido nada). El orden es el de la pantalla.
CLASES: dict[str, tuple[str, str, bool]] = {
    "asignado": ("Lo que me asignan", "Documentos, recibidos, tareas y partes que le encargan o comparten", True),
    "firma": ("Por firmar y enviar", "Cada documento numerado que espera firma o envío", False),
    "plazo": ("Plazos", "Tareas y recibidos que vencen o ya vencieron", True),
    "agenda": ("Agenda", "Recordatorios de actividades e invitaciones", True),
    "recibidos": ("Mesa de Partes", "Recibidos nuevos, respondidos y subsanados", True),
    "seguimiento": ("Documentos y tareas", "Observaciones, conformidades, comentarios y lo que se cierra", True),
    "mensajes": ("Mensajes", "Los del chat y las menciones", True),
    "investigacion": ("Normas y proyectos del Congreso", "Novedades de Investigación y escritura", True),
    "otros": ("Otros", "Sus notas con recordatorio, trabajos terminados y lo demás", True),
}
# Cómo llama el chat a su clase (rimay/chat.py pone `clase="chat"` en la carga y el service worker cuenta por ella).
_ALIAS = {"chat": "mensajes"}

# Lo que dice que algo quedó a cargo de quien recibe el aviso. Se busca solo en la cabeza del texto (`clase_de`): el
# asunto de un recibido o el título de una tarea pueden decir cualquier cosa.
_ENCARGO = re.compile(r"\ble (?:encarg(?:ó|aron)|asignaron|sumaron)\b|\bnueva tarea para usted\b", re.IGNORECASE)
_VENCE = re.compile(r"^(?:Venció|Vence|Por vencer|Sin respuesta)\b")


def clase_de(tipo: str, texto: str = "", destino: str = "", documento_id: int | None = None,
             proyecto_id: int | None = None) -> str:
    """De qué clase es un aviso de la campana. `tipo` y `destino` son los de `notificaciones.crear`; el texto solo
    desempata donde un módulo usa un mismo tipo para varias cosas (la Mesa de Partes, las reglas)."""
    t, d = tipo or "", destino or ""
    if t == "firma":
        return "firma"
    if t in ("chat", "mencion") or d.startswith("chat:"):
        return "mensajes"
    if t == "plazo":
        return "plazo"
    if t == "nota":           # la nota adhesiva lleva como destino a qué está pegada: no es de esa clase
        return "otros"
    if t == "agenda" or d.startswith("evento:"):
        return "agenda"
    if t in ("compartido", "documento", "openproject"):   # el borrador compartido, la moción lista para revisar
        return "asignado"
    cabeza = (texto or "").split("«", 1)[0]
    if t != "proyecto":       # los de un proyecto empiezan por su código: «PL-01: le encargaron la fase…»
        cabeza = cabeza.split(":", 1)[0]
    if _ENCARGO.search(cabeza):
        return "asignado"
    if _VENCE.match(texto or ""):
        return "plazo"
    if t == "entrada" or d.startswith("entrada:"):
        return "recibidos"
    if t == "inteligencia" or d.startswith(("inteligencia:", "norma:")):
        return "investigacion"
    if documento_id or proyecto_id or t == "tarea" or d.startswith(("doc:", "pl:", "tarea:")):
        return "seguimiento"
    return "otros"


def limpiar(valor) -> dict[str, bool]:
    """Lo elegido, solo con clases que existen y valores de sí o no."""
    return {k: v for k, v in (valor if isinstance(valor, dict) else {}).items() if k in CLASES and isinstance(v, bool)}


def quiere(eleccion: dict | None, clase: str) -> bool:
    """¿Le llega al teléfono un aviso de esta clase? Lo que no es una clase (el aviso de prueba) llega siempre."""
    c = _ALIAS.get(clase, clase)
    if c not in CLASES:
        return True
    return limpiar(eleccion).get(c, CLASES[c][2])


def solo_lo_cambiado(eleccion: dict) -> dict[str, bool]:
    return {k: v for k, v in limpiar(eleccion).items() if v != CLASES[k][2]}


def vista(eleccion: dict | None) -> list[dict]:
    """Para Mi perfil: las clases en su orden, con lo que está puesto."""
    return [{"clave": k, "nombre": n, "detalle": d, "activa": quiere(eleccion, k)} for k, (n, d, _) in CLASES.items()]


# --- con la base -------------------------------------------------------------------------------


async def elecciones(sesion: AsyncSession, ids: set[int]) -> dict[int, dict]:
    from app.modelos import Ajuste

    filas = (await sesion.execute(select(Ajuste.clave, Ajuste.valor).where(
        Ajuste.despacho_id == 1, Ajuste.clave.in_([f"{PREFIJO}{i}" for i in ids])))).all()
    return {int(c[len(PREFIJO):]): v for c, v in filas}


async def guardar(sesion: AsyncSession, usuario_id: int, cambios: dict) -> dict:
    """Cambia solo las clases que viajan. Hace commit. → lo elegido."""
    from app.modelos import Ajuste

    clave = f"{PREFIJO}{usuario_id}"
    fila = await sesion.get(Ajuste, {"despacho_id": 1, "clave": clave})
    valor = solo_lo_cambiado({**limpiar(fila.valor if fila else None), **limpiar(cambios)})
    if fila is None:
        sesion.add(Ajuste(despacho_id=1, clave=clave, valor=valor))
    else:
        fila.valor = valor
    await sesion.commit()
    return valor


async def los_que_quieren(sesion: AsyncSession, ids: set[int], clase: str) -> set[int]:
    puestas = await elecciones(sesion, ids)
    return {i for i in ids if quiere(puestas.get(i), clase)}


async def quienes_piden(sesion: AsyncSession, clase: str) -> set[int]:
    """Las cuentas activas del equipo que ENCENDIERON una clase que nace apagada."""
    from app.modelos import Usuario

    ids = set((await sesion.execute(select(Usuario.id).where(Usuario.activo.is_(True), Usuario.rol != "invitado"))).scalars())
    return await los_que_quieren(sesion, ids, clase)
