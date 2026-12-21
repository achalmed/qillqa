"""Avisos personales del sistema (Edison 2026-09-05).

Tres momentos del circuito observación → subsanación → conformidad:
  1. Alguien OBSERVA un documento → aviso al responsable (o a quien lo redactó).
  2. El responsable SUBSANA (levanta la observación) → aviso a quien observó:
     «revise la nueva versión».
  3. Quien observó da CONFORMIDAD o la reabre → aviso a quien subsanó.

`crear` solo agrega a la sesión: el llamador hace el commit junto con el
cambio que provoca el aviso, para que nunca haya aviso sin hecho ni hecho
sin aviso.
"""

import logging

from sqlalchemy import func, inspect, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modelos import Notificacion

registro = logging.getLogger("qillqa.notificaciones")
# Lo que ya se anotó como aviso (2026-11-12, auditoría de integraciones, pendiente 13): el aviso en vivo y el push nunca
# impiden crear el aviso, pero su fallo ya no se traga en silencio. La primera vez de cada clase va como aviso en el
# registro; las siguientes, en depuración (un push sin configurar no llena el registro).
_ANOTADOS: set[str] = set()


def anotar_fallo(clase: str, usuario_id: int | None) -> None:
    """Anota el fallo de la excepción en curso (llamar dentro de un `except`)."""
    nivel = logging.DEBUG if clase in _ANOTADOS else logging.WARNING
    _ANOTADOS.add(clase)
    registro.log(nivel, "No salió el aviso %s a la cuenta %s (el de la campana sí quedó).", clase, usuario_id, exc_info=True)


def _firma_del_visto(n: Notificacion, usuario_id: int) -> dict | None:
    """Lo que hace falta para el botón «Marcar visto» del aviso push, cuando `n` ya se guardó y tiene id. `inspect` lee la
    identidad sin tocar la base (la sesión de quien avisó ya se cerró); si la transacción falló o aún no acaba, None."""
    from app.servicios import push

    identidad = inspect(n).identity
    return {"u": usuario_id, "a": identidad[0], "f": push.firma_visto(usuario_id, identidad[0])} if identidad else None


def crear(
    sesion: AsyncSession,
    usuario_id: int | None,
    texto: str,
    tipo: str = "",
    documento_id: int | None = None,
    evitar: int | None = None,
    proyecto_id: int | None = None,
    destino: str = "",
) -> Notificacion | None:
    """Aviso a `usuario_id`. Nadie se avisa a sí mismo (`evitar`). `destino`:
    el lugar exacto del trabajo dentro del proyecto (parte, tarea, fase…)."""
    if not usuario_id or usuario_id == evitar:
        return None
    n = Notificacion(
        usuario_id=usuario_id, documento_id=documento_id, proyecto_id=proyecto_id,
        tipo=tipo, texto=texto[:500], destino=destino[:80],
    )
    sesion.add(n)
    # En vivo (2026-10-12, fase 8.5): la pestaña conectada al socket del chat se entera al instante y
    # recarga la campana; sin socket, el sondeo de siempre. El aviso ya está en la sesión: si el
    # commit falla, la campana no lo encontrará y no pasa nada.
    try:
        from app.servicios import difusor

        difusor.publicar({usuario_id}, {"tipo": "aviso", "texto": texto[:200], "clase": tipo, "destino": destino[:80]})
    except Exception:  # noqa: BLE001  nunca por un aviso en vivo
        anotar_fallo("en vivo", usuario_id)
    # Aviso push al celular (2026-10-13, servicios/push.py) si la persona no tiene Qillqa a la vista y no apagó su clase.
    # Los del chat (directo, mención) los manda el chat (`chat.avisar`), con su acuse y su etiqueta.
    if tipo not in ("chat", "mencion"):
        try:
            from app.servicios import clases_aviso, push

            if push.sin_la_app_a_la_vista({usuario_id}):
                aviso = push.carga("Qillqa", texto, push.ruta_aviso(documento_id, proyecto_id, destino),
                                   push.etiqueta_aviso(documento_id, proyecto_id, destino, tipo),
                                   clase=clases_aviso.clase_de(tipo, texto, destino, documento_id, proyecto_id))
                push.programar({usuario_id}, lambda: {**aviso, "visto": _firma_del_visto(n, usuario_id)}, retraso=1.0)
        except Exception:  # noqa: BLE001  nunca por un aviso push
            anotar_fallo("push", usuario_id)
    return n


async def desde_bus(evento) -> None:
    """Un aviso que un módulo aislado deja por su bandeja de salida («aviso.nuevo»: Tareas y Agenda; fase 10.2b,
    2026-10-20; Gestión documental y Proyectos de ley, con su documento o su proyecto, desde Qillqasqa Q4a) entra a la
    campana, en vivo y al celular como cualquier otro."""
    from app.db import SesionAsincrona

    d = evento.datos or {}
    async with SesionAsincrona() as sesion:
        crear(sesion, d.get("usuario_id"), str(d.get("texto") or ""), str(d.get("tipo") or ""),
              documento_id=d.get("documento_id"), evitar=d.get("evitar"), proyecto_id=d.get("proyecto_id"),
              destino=str(d.get("destino") or ""))
        await sesion.commit()


async def destinos_recientes(tipo: str, horas: int) -> set[str]:
    """«avisos.v1».destinos_recientes: lo avisado con `tipo` en las últimas `horas` (para no avisarlo dos veces)."""
    from datetime import datetime, timedelta, timezone

    from app.db import SesionAsincrona

    desde = datetime.now(timezone.utc) - timedelta(hours=horas)
    async with SesionAsincrona() as sesion:
        return set((await sesion.execute(select(Notificacion.destino).where(
            Notificacion.tipo == tipo, Notificacion.creado_en >= desde))).scalars().all()) - {""}


async def pendientes(sesion: AsyncSession, usuario_id: int) -> int:
    return (
        await sesion.execute(
            select(func.count()).select_from(Notificacion).where(
                Notificacion.usuario_id == usuario_id, Notificacion.leida.is_(False)
            )
        )
    ).scalar_one()
