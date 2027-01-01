"""EL CESE DE UNA PERSONA (2026-12-24, Edison: «va a salir personal de la entidad; debemos estar preparados para dejar de
dar acceso a una persona cesada»). Desactivar una cuenta solo la suspendía: su contraseña, sus huellas, sus tokens y los
avisos a su celular seguían ahí, y todo revivía al reactivarla. El cese CIERRA:

  · la cuenta queda inactiva y su contraseña, inservible: con ella caen las sesiones abiertas, las llaves de acceso y los
    tokens emitidos con esa clave (seguridad.huella_clave), y no reviven si un día se reactiva la cuenta;
  · se borran sus suscripciones de avisos (push) y sus llaves de acceso (huella), y se revocan sus tokens;
  · queda escrito quién lo hizo, cuándo y por qué (bitácora y el ajuste `ceses`).

Antes de cesar, `pendientes` dice lo que la persona deja a su nombre, para reasignarlo, y las claves compartidas que vio,
para cambiarlas. Lo que Qillqa no gobierna (el grupo de Telegram, OpenProject, el correo) se lista para hacerlo a mano.
Si la persona vuelve, reactivar la cuenta y restablecer su contraseña le abre de nuevo; pasa otra vez por la bienvenida."""

from __future__ import annotations

import logging
import secrets
from datetime import date, datetime, timezone

from sqlalchemy import delete, func, select, update

log = logging.getLogger(__name__)

CLAVE = "ceses"
MAX_MOTIVO = 200

# Lo que se cierra fuera de Qillqa: nadie más lo hará por el sistema.
A_MANO = (
    "Sacarla del grupo de Telegram de la entidad.",
    "Quitar su cuenta de OpenProject, si tiene.",
    "Pedir la baja de su correo institucional y de sus accesos del Congreso.",
    "Recoger credencial, llaves y equipos.",
)


def normalizar(valor: dict | None) -> dict:
    """{"<id>": {"en", "por", "motivo"}} sin basura. Pura."""
    v = valor if isinstance(valor, dict) else {}
    return {str(k): {"en": str(d.get("en") or ""), "por": str(d.get("por") or ""), "motivo": str(d.get("motivo") or "")[:MAX_MOTIVO]}
            for k, d in v.items() if str(k).isdigit() and isinstance(d, dict)}


def de(valor: dict | None, usuario_id: int) -> dict | None:
    """El cese vigente de esa cuenta, o None. Pura."""
    return normalizar(valor).get(str(usuario_id))


def con(valor: dict | None, usuario_id: int, dato: dict | None) -> dict:
    """El ajuste con el cese de esa cuenta puesto (o quitado, con None). Pura."""
    v = normalizar(valor)
    v.pop(str(usuario_id), None)
    if dato:
        v.update(normalizar({str(usuario_id): dato}))
    return v


def contar_abiertos(tareas: list[dict] | None, recibidos: list[dict] | None, usuario_id: int, hoy: date) -> dict:
    """Lo abierto a nombre de una persona, de lo que dan los contratos `tareas.v1` y `recibidos.v1`. None: el módulo no
    está. Pura."""
    salida: dict = {"tareas": None, "tareas_vencidas": 0, "recibidos": None, "recibidos_vencidos": 0}
    if tareas is not None:
        suyas = [t for t in tareas if t.get("responsable_id") == usuario_id]
        salida["tareas"] = len(suyas)
        salida["tareas_vencidas"] = sum(1 for t in suyas if t.get("vencida"))
    if recibidos is not None:
        suyos = [r for r in recibidos if r.get("abierta") and r.get("responsable_id") == usuario_id]
        salida["recibidos"] = len(suyos)
        for r in suyos:
            try:
                plazo = str(r.get("plazo") or "")[:10]
                salida["recibidos_vencidos"] += 1 if plazo and date.fromisoformat(plazo) < hoy else 0
            except ValueError:
                pass
    return salida


async def _parte(nombre: str, llamada):
    try:
        return await llamada()
    except Exception:  # noqa: BLE001: un módulo ausente o roto no deja sin resumen
        log.info("Cese: no se pudo leer %s", nombre)
        return None


async def pendientes(sesion, usuario_id: int) -> dict:
    """Lo que la persona deja: trabajo abierto, claves compartidas que vio y por dónde entra hoy."""
    from tiqsi.modulo import opcional

    from app.modelos import AccesoCredencial, Credencial, TokenCarga, TokenStudio
    from app.modelos_llaves import LlaveAcceso
    from app.modelos_push import SuscripcionPush

    tareas = opcional("tareas.v1")
    recibidos = opcional("recibidos.v1")
    abiertos = contar_abiertos(
        await _parte("las Tareas", lambda: tareas.tareas_de(None, 2000)) if tareas else None,
        await _parte("la Mesa de Partes", lambda: recibidos.todas()) if recibidos else None,
        usuario_id, datetime.now().date(),
    )
    claves = (await sesion.execute(
        select(Credencial.id, Credencial.nombre, func.max(AccesoCredencial.en))
        .join(AccesoCredencial, AccesoCredencial.credencial_id == Credencial.id)
        # Las «Solo para mí» no son de la entidad: ni se cambian al cesar ni se nombran.
        .where(AccesoCredencial.usuario_id == usuario_id, Credencial.privada_de.is_(None))
        .group_by(Credencial.id, Credencial.nombre).order_by(func.max(AccesoCredencial.en).desc())
    )).all()
    ahora = datetime.now(timezone.utc)

    async def cuantos(consulta) -> int:
        return int((await sesion.execute(consulta)).scalar_one() or 0)

    return {
        **abiertos,
        "claves_vistas": [{"id": i, "nombre": n or "(sin nombre)", "en": e.isoformat() if e else None} for i, n, e in claves],
        "equipos_con_avisos": await cuantos(select(func.count()).select_from(SuscripcionPush).where(SuscripcionPush.usuario_id == usuario_id)),
        "llaves": await cuantos(select(func.count()).select_from(LlaveAcceso).where(LlaveAcceso.usuario_id == usuario_id)),
        "tokens": await cuantos(select(func.count()).select_from(TokenStudio).where(
            TokenStudio.usuario_id == usuario_id, TokenStudio.revocado_en.is_(None), TokenStudio.vence_en > ahora))
        + await cuantos(select(func.count()).select_from(TokenCarga).where(
            TokenCarga.usuario_id == usuario_id, TokenCarga.revocado_en.is_(None), TokenCarga.vence_en > ahora)),
        "a_mano": list(A_MANO),
    }


async def aplicar(sesion, u, admin, motivo: str) -> dict:
    """Cierra la cuenta `u` (sin commit). Devuelve el registro del cese."""
    from app.modelos import Ajuste, TokenCarga, TokenStudio
    from app.modelos_llaves import LlaveAcceso
    from app.modelos_push import SuscripcionPush
    from app.seguridad import hashear_clave

    ahora = datetime.now(timezone.utc)
    u.activo = False
    # Una contraseña que nadie conoce: cambia la huella de la clave y, con ella, mueren sesiones, llaves y tokens.
    u.clave_hash = hashear_clave(secrets.token_urlsafe(32))
    u.debe_cambiar_clave = True
    await sesion.execute(delete(SuscripcionPush).where(SuscripcionPush.usuario_id == u.id))
    await sesion.execute(delete(LlaveAcceso).where(LlaveAcceso.usuario_id == u.id))
    await sesion.execute(update(TokenStudio).where(TokenStudio.usuario_id == u.id, TokenStudio.revocado_en.is_(None)).values(revocado_en=ahora))
    await sesion.execute(update(TokenCarga).where(TokenCarga.usuario_id == u.id, TokenCarga.revocado_en.is_(None))
                         .values(revocado_en=ahora, revocado_por=admin.id))
    dato = {"en": ahora.isoformat(timespec="seconds"), "por": admin.nombre_completo or admin.nombre_usuario, "motivo": " ".join(motivo.split())[:MAX_MOTIVO]}
    fila = await sesion.get(Ajuste, {"despacho_id": 1, "clave": CLAVE}, with_for_update=True)
    valor = con(fila.valor if fila else {}, u.id, dato)
    if fila is None:
        sesion.add(Ajuste(despacho_id=1, clave=CLAVE, valor=valor))
    else:
        fila.valor = valor
    return dato


def cortar_en_vivo(usuario_id: int) -> int:
    """Pide al chat que vuelva a mirar YA la sesión de cada pestaña abierta de esa cuenta, después del commit (2026-12-27).
    El chat cierra la que ya no vale; la edición simultánea lo comprueba sola cada 20 segundos (colab/vigilancia.ts)."""
    from app.servicios import difusor

    return difusor.publicar([usuario_id], {"tipo": "revisar_sesion"})


async def levantar(sesion, usuario_id: int) -> None:
    """La persona vuelve: se quita la marca de cese (sin commit). La contraseña la restablece quien administra."""
    from app.modelos import Ajuste

    fila = await sesion.get(Ajuste, {"despacho_id": 1, "clave": CLAVE}, with_for_update=True)
    if fila is not None and de(fila.valor, usuario_id):
        fila.valor = con(fila.valor, usuario_id, None)
