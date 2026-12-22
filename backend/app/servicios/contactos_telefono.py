"""backend/app/servicios/contactos_telefono.py — el Directorio en los contactos del teléfono, en los dos sentidos (2026-12-21,
Edison; docs/decisiones.md §Contactos y calendario en el teléfono).

DE QILLQA AL TELÉFONO: todo el Directorio vigente, con nombres, apellidos, cargo, institución, teléfonos y correos
(`quien_llama.leer(completa=True)`), por diferencias. Lo sirve `GET /api/telefono/contactos`.

DEL TELÉFONO A QILLQA: lo que la persona guarda o corrige en la cuenta «Qillqa» de sus contactos sube como PROPUESTA y queda
por revisar (`PropuestaContacto`). El Directorio admite solo fuentes oficiales y es de todo el equipo: nada entra sin que alguien
lo acepte, y entonces entra por el camino del chat y de la web (`directorio_contrato._crear_persona` / `_editar_persona`), con su
validación, su control de duplicados y su bitácora. Los contactos personales del teléfono no suben nunca: la app solo mira su cuenta.

En un choque gana Qillqa: la propuesta lleva solo lo que la persona cambió respecto de lo que su teléfono tenía (`antes`), así que
aceptarla no deshace lo que otra persona corrigió en Qillqa entre medio.
"""
from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modelos import Institucion, Persona, PropuestaContacto, Usuario
from app.servicios import quien_llama

POR_REVISAR, ACEPTADA, RECHAZADA = "por_revisar", "aceptada", "rechazada"
CLAVES = ("nombres", "apellidos", "nombre", "cargo", "institucion", "telefonos", "correos")
REF = re.compile(r"[A-Za-z0-9-]{1,40}:\d{1,12}")
MAX_POR_REVISAR = 300          # de una misma cuenta: más es un teléfono que sube lo que no debe
DIAS_RESUELTAS = 60            # lo que el teléfono sigue viendo de una propuesta ya resuelta


def _texto(v) -> str:
    return " ".join(str(v or "").split())


def _telefono(t: str) -> str:
    """Un número del teléfono en formato internacional si se lee con certeza; si no, tal como vino (lo verá quien revise)."""
    return quien_llama.telefonos(t)[0] if quien_llama.telefonos(t) else _texto(t)


def limpiar(d: dict | None) -> dict:
    """Un contacto como lo manda el teléfono, con las claves de siempre, sin espacios de más y sin repetir. Pura."""
    d = d or {}
    salida = {k: _texto(d.get(k))[:200] for k in ("nombres", "apellidos", "nombre", "cargo", "institucion")}
    tels = [_telefono(t) for t in (d.get("telefonos") or [])[:10] if _texto(t)]
    salida["telefonos"] = list(dict.fromkeys(t for t in tels if t))
    salida["correos"] = quien_llama.correos(*[str(c) for c in (d.get("correos") or [])[:10]])
    if not salida["nombre"]:
        salida["nombre"] = _texto(f"{salida['nombres']} {salida['apellidos']}")
    return salida


def cambios_propuestos(antes: dict | None, ahora: dict) -> dict:
    """Lo que la persona cambió: con `antes` (lo que su teléfono tenía de la ficha), solo lo distinto; sin él (un contacto nuevo),
    todo lo que tiene. El nombre va por nombres y apellidos si el teléfono los separa. Pura."""
    ahora = limpiar(ahora)
    if antes is None:
        return {k: v for k, v in ahora.items() if v}
    antes = limpiar(antes)
    cambios = {k: ahora[k] for k in CLAVES if ahora[k] != antes[k]}
    if "nombres" in cambios or "apellidos" in cambios:
        cambios.pop("nombre", None)
        cambios.setdefault("nombres", ahora["nombres"])
        cambios.setdefault("apellidos", ahora["apellidos"])
    return cambios


def _nacional(n: str) -> str:
    """«+51987654321» → «987654321»; «+5166300000» → «066300000»; otro país, como vino. Pura."""
    if n.startswith("+519") and len(n) == 12:
        return n[3:]
    if n.startswith("+51"):
        return "0" + n[3:]
    return n


def a_campos(cambios: dict, instituciones: dict[str, int]) -> dict:
    """Los campos de la ficha del Directorio (`PersonaEntrada`) que escribe aceptar. `instituciones`: nombre y siglas en minúscula
    → id. La institución que no está en el Directorio va como organización. Celulares a `celular` y `celular2`, el primer fijo a
    `telefono`; correos a `email` y `email_alterno`. Pura."""
    campos: dict = {}
    if "nombres" in cambios or "apellidos" in cambios:
        campos["nombres"], campos["apellidos"] = cambios.get("nombres", ""), cambios.get("apellidos", "")
    elif "nombre" in cambios:
        campos["nombre"] = cambios["nombre"]
    if "cargo" in cambios:
        campos["cargo"] = cambios["cargo"]
    if "institucion" in cambios:
        inst = instituciones.get(cambios["institucion"].lower())
        campos["institucion_id"] = inst
        campos["organizacion"] = "" if inst or not cambios["institucion"] else cambios["institucion"]
    if "telefonos" in cambios:
        celulares = [_nacional(t) for t in cambios["telefonos"] if t.startswith("+519")]
        fijos = [_nacional(t) for t in cambios["telefonos"] if not t.startswith("+519")]
        campos["celular"] = celulares[0] if celulares else ""
        campos["celular2"] = celulares[1] if len(celulares) > 1 else ""
        campos["telefono"] = fijos[0] if fijos else ""
    if "correos" in cambios:
        campos["email"] = cambios["correos"][0] if cambios["correos"] else ""
        campos["email_alterno"] = cambios["correos"][1] if len(cambios["correos"]) > 1 else ""
    return campos


def mapa_instituciones(filas) -> dict[str, int]:
    """(id, nombre, siglas) → {nombre y siglas en minúscula: id}; una sigla de dos instituciones no vale. Pura."""
    mapa: dict[str, int] = {}
    dudosas: set[str] = set()
    for iid, nombre, siglas in filas:
        for clave in {_texto(nombre).lower(), _texto(siglas).lower()} - {""}:
            if clave in mapa and mapa[clave] != iid:
                dudosas.add(clave)
            mapa.setdefault(clave, iid)
    return {k: v for k, v in mapa.items() if k not in dudosas}


# ---------------------------------------------------------------- con la base


async def leer(sesion: AsyncSession, usuario: Usuario, desde: datetime | None) -> dict:
    """El Directorio completo por diferencias y, de las propuestas de esta cuenta, en qué quedaron (las por revisar y las resueltas
    hace poco): la app no pisa con lo de Qillqa un contacto cuya propuesta sigue por revisar."""
    r = await quien_llama.leer(sesion, desde, completa=True)
    hace = datetime.now(timezone.utc) - timedelta(days=DIAS_RESUELTAS)
    filas = (await sesion.execute(
        select(PropuestaContacto.ref, PropuestaContacto.estado, PropuestaContacto.persona_id)
        .where(PropuestaContacto.usuario_id == usuario.id,
               (PropuestaContacto.estado == POR_REVISAR) | (PropuestaContacto.resuelta_en >= hace))
        .order_by(PropuestaContacto.id)
    )).all()
    r["propuestas"] = [{"ref": ref, "estado": estado, "persona_id": pid} for ref, estado, pid in filas]
    return r


async def proponer(sesion: AsyncSession, usuario: Usuario, ref: str, persona_id: int | None, antes: dict | None, ahora: dict) -> dict:
    """Guarda (o pone al día, si sigue por revisar) la propuesta de ese contacto del teléfono. ValueError si no es válida."""
    if not REF.fullmatch(ref or ""):
        raise ValueError("El contacto del teléfono no viene bien identificado.")
    if persona_id is not None and await sesion.get(Persona, persona_id) is None:
        raise LookupError("Esa ficha ya no está en el Directorio.")
    cambios = cambios_propuestos(antes if persona_id is not None else None, ahora)
    previa = (await sesion.execute(
        select(PropuestaContacto).where(PropuestaContacto.usuario_id == usuario.id, PropuestaContacto.ref == ref,
                                        PropuestaContacto.estado == POR_REVISAR)
    )).scalars().first()
    if not cambios or (persona_id is None and not limpiar(ahora)["nombre"]):
        if previa is not None:   # lo deshizo en el teléfono: ya no hay nada que revisar
            previa.estado, previa.resuelta_en, previa.motivo = RECHAZADA, func.now(), "Se deshizo en el teléfono."
            await sesion.commit()
        return {"ref": ref, "estado": "sin_cambios"}
    if previa is None:
        n = (await sesion.execute(select(func.count()).select_from(PropuestaContacto).where(
            PropuestaContacto.usuario_id == usuario.id, PropuestaContacto.estado == POR_REVISAR))).scalar_one()
        if n >= MAX_POR_REVISAR:
            raise ValueError(f"Ya hay {n} contactos suyos por revisar en el Directorio: espere a que se revisen.")
        previa = PropuestaContacto(usuario_id=usuario.id, ref=ref, persona_id=persona_id)
        sesion.add(previa)
    previa.cambios = cambios
    previa.antes = limpiar(antes) if persona_id is not None else {}
    await sesion.commit()
    return {"id": previa.id, "ref": ref, "estado": POR_REVISAR}


async def _instituciones(sesion: AsyncSession) -> dict[str, int]:
    return mapa_instituciones((await sesion.execute(
        select(Institucion.id, Institucion.nombre, Institucion.siglas).where(Institucion.activo.is_(True)))).all())


async def por_revisar(sesion: AsyncSession) -> list[dict]:
    """Las propuestas por revisar, la más reciente primero, con quién la mandó, la ficha de hoy y lo que se escribiría."""
    from app.servicios import directorio as svc_directorio

    props = (await sesion.execute(
        select(PropuestaContacto).where(PropuestaContacto.estado == POR_REVISAR).order_by(PropuestaContacto.actualizada_en.desc())
    )).scalars().all()
    if not props:
        return []
    insts = await _instituciones(sesion)
    nombres = dict((await sesion.execute(select(Usuario.id, Usuario.nombre_completo).where(
        Usuario.id.in_({p.usuario_id for p in props})))).all())
    salida = []
    for p in props:
        persona = await sesion.get(Persona, p.persona_id) if p.persona_id else None
        salida.append({
            "id": p.id, "de": nombres.get(p.usuario_id, ""), "cuando": p.actualizada_en.isoformat() if p.actualizada_en else None,
            "persona_id": p.persona_id, "persona": svc_directorio.resumen_persona(persona) if persona else None,
            "cambios": p.cambios, "antes": p.antes, "campos": a_campos(p.cambios, insts),
        })
    return salida


async def cuantas(sesion: AsyncSession) -> int:
    return (await sesion.execute(select(func.count()).select_from(PropuestaContacto)
                                 .where(PropuestaContacto.estado == POR_REVISAR))).scalar_one()


async def _propuesta(sesion: AsyncSession, pid: int) -> PropuestaContacto:
    p = await sesion.get(PropuestaContacto, pid, with_for_update=True)
    if p is None or p.estado != POR_REVISAR:
        raise LookupError("Esa propuesta ya se revisó o no existe.")
    return p


async def aceptar(sesion: AsyncSession, pid: int, usuario: Usuario) -> dict:
    """La lleva al Directorio por el camino del chat y de la web; si no se puede (un duplicado, un teléfono que no lo es), queda
    por revisar y sale el motivo (ValueError)."""
    from app.servicios import directorio_contrato as dc

    p = await _propuesta(sesion, pid)
    campos = a_campos(p.cambios, await _instituciones(sesion))
    if p.persona_id is None:
        r = await dc._crear_persona(campos, usuario.id)
    else:
        r = await dc._editar_persona(p.persona_id, campos, usuario.id)
    p.estado, p.resuelta_por, p.resuelta_en = ACEPTADA, usuario.id, func.now()
    p.persona_id = r["persona"]["id"]
    await sesion.commit()
    return {"id": pid, "estado": ACEPTADA, "persona": r["persona"]}


async def rechazar(sesion: AsyncSession, pid: int, usuario: Usuario, motivo: str = "") -> dict:
    p = await _propuesta(sesion, pid)
    p.estado, p.resuelta_por, p.resuelta_en, p.motivo = RECHAZADA, usuario.id, func.now(), _texto(motivo)[:300]
    await sesion.commit()
    return {"id": pid, "estado": RECHAZADA}
