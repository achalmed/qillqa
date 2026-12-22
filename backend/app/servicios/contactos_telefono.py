"""backend/app/servicios/contactos_telefono.py — el Directorio en los contactos del teléfono, en los dos sentidos (2026-12-21,
Edison; docs/decisiones.md §Contactos y calendario en el teléfono).

DE QILLQA AL TELÉFONO: todo el Directorio vigente con todo lo que tiene casilla en los contactos del teléfono
(`quien_llama.leer(completa=True)`: nombres, tratamiento, cargo, institución, área y oficina, teléfonos y anexo, correos,
dirección, notas, etiquetas y foto), por diferencias, y los favoritos de quien pregunta. Lo sirve `GET /api/telefono/contactos`.

DEL TELÉFONO A QILLQA (por la tarde, Edison: «cada cambio que haga en la app de contactos del celular debe sincronizarse a
Qillqa»; eligió lo recomendado):

- **Lo agregado o corregido entra directo**, por el camino del chat y de la web (`directorio_contrato._crear_persona` /
  `_editar_persona`), con su validación, su control de duplicados y su bitácora: puede hacerlo quien puede editar el
  Directorio en la web. Queda anotado como propuesta ya aceptada (`PropuestaContacto`), de quién y de qué teléfono. Lo que el
  camino no admite (un duplicado, un teléfono que no lo es) queda POR REVISAR, como antes, con su motivo.
- **Los choques, campo por campo**: el teléfono manda lo que tenía (`antes`) y lo que quedó. Entra lo que cambió en el
  teléfono y nadie cambió en Qillqa; lo que los dos cambiaron, de otro modo, queda como en Qillqa (`choques`).
- **Borrar en el teléfono desactiva en Qillqa** (`bajas`), nunca en duro: la ficha se reactiva desde el Directorio. Como en
  la web, solo un administrador desactiva; de otra cuenta, o más de MAX_BAJAS en una hora, queda por revisar.
- **La estrella es el favorito** de quien la pone (`favorito`) y la foto viaja en los dos sentidos (api/telefono.py).

Los contactos personales del teléfono no suben nunca: la app solo mira su cuenta «Qillqa».
"""
from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modelos import ContactoFavorito, Institucion, Persona, PropuestaContacto, Usuario
from app.servicios import quien_llama
from app.servicios.contactos import limpiar_etiquetas

POR_REVISAR, ACEPTADA, RECHAZADA = "por_revisar", "aceptada", "rechazada"
CLAVES = ("nombres", "apellidos", "nombre", "tratamiento", "cargo", "institucion", "area", "oficina", "telefonos", "anexo", "correos",
          "direccion", "centro_poblado", "localidad", "notas", "etiquetas")
# Lo que va en una línea, con su largo (el de la columna del Directorio).
LINEA = {"nombres": 100, "apellidos": 100, "nombre": 200, "tratamiento": 40, "cargo": 200, "institucion": 200, "area": 200,
         "oficina": 200, "anexo": 20, "direccion": 200, "centro_poblado": 120, "localidad": 120}
NOMBRE = ("nombres", "apellidos", "nombre")
LUGAR = ("direccion", "centro_poblado", "localidad")   # van juntos: la localidad se lee de nuevo y no debe llevarse lo demás
REF = re.compile(r"[A-Za-z0-9-]{1,40}:\d{1,12}")
MAX_POR_REVISAR = 300          # de una misma cuenta: más es un teléfono que sube lo que no debe
DIAS_RESUELTAS = 60            # lo que el teléfono sigue viendo de una propuesta ya resuelta
MAX_BAJAS = 10                 # desactivados desde el teléfono en una hora: más es un borrado en bloque, y espera revisión
MAX_NOTAS = 5000
APLICADA = "Aplicada desde el teléfono."


def _texto(v) -> str:
    return " ".join(str(v or "").split())


def _telefono(t: str) -> str:
    """Un número del teléfono en formato internacional si se lee con certeza; si no, tal como vino (lo verá quien revise)."""
    return quien_llama.telefonos(t)[0] if quien_llama.telefonos(t) else _texto(t)


def _notas(v) -> str:
    return "\n".join(x.rstrip() for x in str(v or "").replace("\r\n", "\n").split("\n")).strip()[:MAX_NOTAS]


def limpiar(d: dict | None) -> dict:
    """Un contacto como lo manda el teléfono, con las claves de siempre, sin espacios de más y sin repetir. Lo que no trae (una
    app anterior) queda vacío, igual en lo que tenía que en lo que quedó: no cuenta como cambio. Pura."""
    d = d or {}
    salida: dict = {k: _texto(d.get(k))[:n] for k, n in LINEA.items()}
    tels = [_telefono(t) for t in (d.get("telefonos") or [])[:10] if _texto(t)]
    salida["telefonos"] = list(dict.fromkeys(t for t in tels if t))
    salida["correos"] = quien_llama.correos(*[str(c) for c in (d.get("correos") or [])[:10]])
    salida["notas"] = _notas(d.get("notas"))
    salida["etiquetas"] = sorted(limpiar_etiquetas(d.get("etiquetas") or []), key=str.lower)
    if not salida["nombre"]:
        salida["nombre"] = _texto(f"{salida['nombres']} {salida['apellidos']}")
    return {k: salida[k] for k in CLAVES}


def _juntos(cambios: dict, ahora: dict) -> dict:
    """El nombre va por nombres y apellidos si el teléfono los separa; la dirección, entera. Pura."""
    if "nombres" in cambios or "apellidos" in cambios:
        cambios.pop("nombre", None)
        cambios.setdefault("nombres", ahora["nombres"])
        cambios.setdefault("apellidos", ahora["apellidos"])
    if "localidad" in cambios:
        for k in LUGAR:
            cambios.setdefault(k, ahora[k])
    return cambios


def cambios_propuestos(antes: dict | None, ahora: dict) -> dict:
    """Lo que la persona cambió: con `antes` (lo que su teléfono tenía de la ficha), solo lo distinto; sin él (un contacto nuevo),
    todo lo que tiene. Pura."""
    ahora = limpiar(ahora)
    if antes is None:
        return {k: v for k, v in ahora.items() if v}
    antes = limpiar(antes)
    return _juntos({k: ahora[k] for k in CLAVES if ahora[k] != antes[k]}, ahora)


def repartir(actual: dict | None, antes: dict, cambios: dict) -> tuple[dict, list[str]]:
    """(lo que entra, los campos en que gana Qillqa). `actual`: la ficha de hoy como la ve el teléfono. Entra lo que el teléfono
    cambió y en Qillqa sigue como el teléfono lo tenía; lo que ya está así en Qillqa no hace falta; lo demás choca. El nombre
    y el lugar van enteros: si una parte choca, chocan todas. Pura."""
    if actual is None:
        return dict(cambios), []
    a, b = limpiar(actual), limpiar(antes)
    entra, choques = {}, []
    for k, v in cambios.items():
        if a[k] == v:
            continue
        if a[k] != b[k]:
            choques.append(k)
        else:
            entra[k] = v
    for grupo in (NOMBRE, LUGAR):
        if any(k in choques for k in grupo):
            choques += [k for k in grupo if k in entra]
            entra = {k: v for k, v in entra.items() if k not in grupo}
    return entra, sorted(set(choques), key=CLAVES.index)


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
    `telefono`; correos a `email` y `email_alterno`; la localidad, como el `lugar` escrito (el Directorio lo lee por ubigeo). Pura."""
    campos: dict = {}
    if "nombres" in cambios or "apellidos" in cambios:
        campos["nombres"], campos["apellidos"] = cambios.get("nombres", ""), cambios.get("apellidos", "")
    elif "nombre" in cambios:
        campos["nombre"] = cambios["nombre"]
    for k in ("tratamiento", "cargo", "area", "oficina", "anexo", "notas", "direccion", "centro_poblado", "etiquetas"):
        if k in cambios:
            campos[k] = cambios[k]
    if "localidad" in cambios:
        campos["lugar"] = cambios["localidad"]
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


def bajas_directas(es_admin: bool, cuantas: int, recientes: int) -> bool:
    """¿Se desactivan ya? Solo un administrador (como en la web) y sin pasar de MAX_BAJAS en una hora. Pura."""
    return es_admin and cuantas + recientes <= MAX_BAJAS


# ---------------------------------------------------------------- con la base


async def leer(sesion: AsyncSession, usuario: Usuario, desde: datetime | None) -> dict:
    """El Directorio completo por diferencias, los favoritos de esta cuenta y, de sus propuestas, en qué quedaron (las por
    revisar y las resueltas hace poco): la app no pisa con lo de Qillqa un contacto cuya propuesta sigue por revisar, y vuelve
    a poner el que borró si no se desactivó."""
    r = await quien_llama.leer(sesion, desde, completa=True)
    hace = datetime.now(timezone.utc) - timedelta(days=DIAS_RESUELTAS)
    filas = (await sesion.execute(
        select(PropuestaContacto.ref, PropuestaContacto.estado, PropuestaContacto.persona_id, PropuestaContacto.cambios)
        .where(PropuestaContacto.usuario_id == usuario.id,
               (PropuestaContacto.estado == POR_REVISAR) | (PropuestaContacto.resuelta_en >= hace))
        .order_by(PropuestaContacto.id)
    )).all()
    r["propuestas"] = [{"ref": ref, "estado": estado, "persona_id": pid, "baja": bool((cambios or {}).get("baja"))}
                       for ref, estado, pid, cambios in filas]
    r["favoritos"] = sorted((await sesion.execute(
        select(ContactoFavorito.persona_id).where(ContactoFavorito.usuario_id == usuario.id))).scalars().all())
    return r


async def _ficha_actual(sesion: AsyncSession, p: Persona) -> dict | None:
    inst = await sesion.get(Institucion, p.institucion_id) if p.institucion_id else None
    return quien_llama.ficha(p, inst.nombre if inst else "", inst.siglas if inst else "", completa=True)


async def _pendiente(sesion: AsyncSession, usuario: Usuario, ref: str) -> PropuestaContacto | None:
    return (await sesion.execute(
        select(PropuestaContacto).where(PropuestaContacto.usuario_id == usuario.id, PropuestaContacto.ref == ref,
                                        PropuestaContacto.estado == POR_REVISAR)
    )).scalars().first()


async def _cupo(sesion: AsyncSession, usuario: Usuario) -> None:
    n = (await sesion.execute(select(func.count()).select_from(PropuestaContacto).where(
        PropuestaContacto.usuario_id == usuario.id, PropuestaContacto.estado == POR_REVISAR))).scalar_one()
    if n >= MAX_POR_REVISAR:
        raise ValueError(f"Ya hay {n} contactos suyos por revisar en el Directorio: espere a que se revisen.")


async def proponer(sesion: AsyncSession, usuario: Usuario, ref: str, persona_id: int | None, antes: dict | None, ahora: dict) -> dict:
    """Lo que la persona guardó o corrigió en la cuenta «Qillqa» de su teléfono: entra al Directorio (`aplicada`, con los
    `choques` en que ganó Qillqa) o, si el camino de siempre no lo admite, queda por revisar con su motivo. ValueError si no es
    válida; LookupError si la ficha ya no está."""
    from app.servicios import directorio_contrato as dc

    if not REF.fullmatch(ref or ""):
        raise ValueError("El contacto del teléfono no viene bien identificado.")
    persona = await sesion.get(Persona, persona_id) if persona_id is not None else None
    if persona_id is not None and (persona is None or not persona.activo or persona.unido_a is not None):
        raise LookupError("Esa ficha ya no está en el Directorio.")
    cambios = cambios_propuestos(antes if persona_id is not None else None, ahora)
    previa = await _pendiente(sesion, usuario, ref)
    if not cambios or (persona_id is None and not limpiar(ahora)["nombre"]):
        if previa is not None:   # lo deshizo en el teléfono: ya no hay nada que revisar
            previa.estado, previa.resuelta_en, previa.motivo = RECHAZADA, func.now(), "Se deshizo en el teléfono."
            await sesion.commit()
        return {"ref": ref, "estado": "sin_cambios", "choques": []}
    entra, choques = repartir(await _ficha_actual(sesion, persona) if persona else None, antes or {}, cambios)
    if not entra:
        if previa is not None:
            previa.estado, previa.resuelta_en, previa.motivo = RECHAZADA, func.now(), "Lo mismo cambió en Qillqa."
            await sesion.commit()
        return {"ref": ref, "estado": "sin_cambios", "choques": choques}
    if previa is None:
        await _cupo(sesion, usuario)
        previa = PropuestaContacto(usuario_id=usuario.id, ref=ref, persona_id=persona_id)
        sesion.add(previa)
    previa.cambios = entra
    previa.antes = limpiar(antes) if persona_id is not None else {}
    campos = a_campos(entra, await _instituciones(sesion))
    try:
        if persona_id is None:
            r = await dc._crear_persona(campos, usuario.id)
        else:
            r = await dc._editar_persona(persona_id, campos, usuario.id)
    except (ValueError, PermissionError) as e:   # un duplicado, un dato que no vale, lo que dicta una cuenta: lo ve alguien
        previa.estado, previa.motivo = POR_REVISAR, str(e)[:300]
        await sesion.commit()
        return {"id": previa.id, "ref": ref, "estado": POR_REVISAR, "motivo": previa.motivo, "choques": choques}
    previa.estado, previa.resuelta_por, previa.resuelta_en, previa.motivo = ACEPTADA, usuario.id, func.now(), APLICADA
    previa.persona_id = r["persona"]["id"]
    await sesion.commit()
    return {"id": previa.id, "ref": ref, "estado": "aplicada", "persona_id": previa.persona_id, "choques": choques}


async def bajas(sesion: AsyncSession, usuario: Usuario, lista: list[tuple[str, int]]) -> dict:
    """Los contactos del Directorio que la persona borró en su teléfono ([(ref, persona_id)]): se desactivan (nunca se borran)
    si es administrador y no pasan de MAX_BAJAS en una hora; si no, quedan por revisar. → {ref: estado}."""
    from app.servicios import directorio as svc_directorio

    hace = datetime.now(timezone.utc) - timedelta(hours=1)
    recientes = (await sesion.execute(select(func.count()).select_from(PropuestaContacto).where(
        PropuestaContacto.usuario_id == usuario.id, PropuestaContacto.cambios["baja"].astext == "true",
        PropuestaContacto.creada_en >= hace))).scalar_one()
    validas = [(ref, pid) for ref, pid in lista if REF.fullmatch(ref or "")]
    directo = bajas_directas(usuario.rol == "administrador", len(validas), recientes)
    estados: dict[str, str] = {}
    for ref, pid in validas:
        p = await sesion.get(Persona, pid)
        if p is None or not p.activo:
            estados[ref] = "ya"
            continue
        previa = await _pendiente(sesion, usuario, ref)
        if previa is None:
            previa = PropuestaContacto(usuario_id=usuario.id, ref=ref, persona_id=pid)
            sesion.add(previa)
        previa.cambios, previa.antes = {"baja": True}, {}
        if directo:
            antes = svc_directorio.resumen_persona(p)
            p.activo = False
            await svc_directorio.anotar_cambios(sesion, usuario, p, antes)
            previa.estado, previa.resuelta_por, previa.resuelta_en, previa.motivo = ACEPTADA, usuario.id, func.now(), APLICADA
            estados[ref] = "aplicada"
        else:
            previa.estado = POR_REVISAR
            previa.motivo = ("Solo un administrador desactiva una ficha." if usuario.rol != "administrador"
                             else f"Más de {MAX_BAJAS} borrados en una hora: se revisan antes de desactivarlos.")
            estados[ref] = POR_REVISAR
    await sesion.commit()
    return {"estados": estados, "directo": directo}


async def favorito(sesion: AsyncSession, usuario: Usuario, persona_id: int, si: bool) -> dict:
    """La estrella del teléfono es el favorito de quien la pone, como en la web."""
    if await sesion.get(Persona, persona_id) is None:
        raise LookupError("Esa ficha ya no está en el Directorio.")
    fila = await sesion.get(ContactoFavorito, {"usuario_id": usuario.id, "persona_id": persona_id})
    if si and fila is None:
        sesion.add(ContactoFavorito(usuario_id=usuario.id, persona_id=persona_id))
    elif not si and fila is not None:
        await sesion.delete(fila)
    await sesion.commit()
    return {"persona_id": persona_id, "favorito": si}


async def _instituciones(sesion: AsyncSession) -> dict[str, int]:
    return mapa_instituciones((await sesion.execute(
        select(Institucion.id, Institucion.nombre, Institucion.siglas).where(Institucion.activo.is_(True)))).all())


async def por_revisar(sesion: AsyncSession) -> list[dict]:
    """Las propuestas por revisar, la más reciente primero, con quién la mandó, la ficha de hoy, lo que se escribiría y, si no
    entró sola, por qué (`motivo`). Una baja es `baja`."""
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
        baja = bool((p.cambios or {}).get("baja"))
        salida.append({
            "id": p.id, "de": nombres.get(p.usuario_id, ""), "cuando": p.actualizada_en.isoformat() if p.actualizada_en else None,
            "persona_id": p.persona_id, "persona": svc_directorio.resumen_persona(persona) if persona else None,
            "baja": baja, "motivo": p.motivo or "",
            "cambios": {} if baja else p.cambios, "antes": p.antes, "campos": {} if baja else a_campos(p.cambios, insts),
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
    por revisar y sale el motivo (ValueError). Una baja desactiva la ficha: solo un administrador (PermissionError)."""
    from app.servicios import directorio as svc_directorio
    from app.servicios import directorio_contrato as dc

    p = await _propuesta(sesion, pid)
    if (p.cambios or {}).get("baja"):
        if usuario.rol != "administrador":
            raise PermissionError("Desactivar una ficha del Directorio es solo para administradores.")
        persona = await sesion.get(Persona, p.persona_id) if p.persona_id else None
        if persona is not None and persona.activo:
            antes = svc_directorio.resumen_persona(persona)
            persona.activo = False
            await svc_directorio.anotar_cambios(sesion, usuario, persona, antes)
        p.estado, p.resuelta_por, p.resuelta_en = ACEPTADA, usuario.id, func.now()
        await sesion.commit()
        return {"id": pid, "estado": ACEPTADA, "persona": svc_directorio.resumen_persona(persona) if persona else None}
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
