"""Avisos a todos que piden una acción (2026-10-05).

Un aviso vigente a la vez: publicar uno retira el anterior; vence solo (24 h por
omisión). Lo usan la API (`app/api/anuncios.py`), la terminal (`python -m
app.anuncio`), que lo manda tras un despliegue sin pasar por la web, y el chat por
«plataforma.v1» (`servicios/plataforma_contrato.py`).

El aviso sale en la pantalla de cada persona y NO va al chat salvo que se pida (`chat=True`;
2026-11-10: cada despliegue dejaba dos mensajes en el chat y en el grupo de Telegram). Cuando se
pide, el aviso queda en «General» y, si es una actualización («recargar»), lo nuevo en
«Qillqa · Novedades»: solo las viñetas del CHANGELOG que aún no se anunciaron (`por_anunciar`), nunca la lista
entera otra vez. La versión declarada no sirve de llave: mientras el CHANGELOG diga «Unreleased» no cambia entre
despliegues, y una errata o una viñeta nueva arriba volvía a sacar todo lo ya anunciado.
"""
from __future__ import annotations

import hashlib
from datetime import datetime, timedelta, timezone

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.modelos import Anuncio, EventoSistema

ACCIONES = ("recargar", "entendido")
LARGO_MAXIMO = 300


def normalizar(texto: str, accion: str) -> tuple[str, str]:
    """Texto en una línea, sin espacios de sobra; acción del vocabulario cerrado."""
    limpio = " ".join((texto or "").split())
    if not limpio:
        raise ValueError("El aviso necesita un texto.")
    if len(limpio) > LARGO_MAXIMO:
        raise ValueError(f"El aviso es breve: como mucho {LARGO_MAXIMO} caracteres.")
    if accion not in ACCIONES:
        raise ValueError(f"Acción desconocida: {accion} (use {' o '.join(ACCIONES)}).")
    return limpio, accion


def huella_de_item(item: str) -> str:
    """La identidad de una viñeta de las novedades (puro): su título, lo de antes de los primeros dos puntos, en
    minúsculas y sin espacios de sobra. Corregir el cuerpo de una viñeta ya anunciada no la vuelve nueva."""
    titulo = str(item or "").split(":", 1)[0]
    return " ".join(titulo.lower().split())


def por_anunciar(novedades: dict, anunciadas) -> dict:
    """Lo que falta anunciar (puro): {version, items} con las viñetas cuya huella no salió en ninguna novedad anterior
    (`anunciadas`: los ítems ya publicados), en su orden y sin repetirse; {} si no queda ninguna."""
    vistas = {huella_de_item(x) for x in anunciadas or []}
    nuevas = []
    for x in (novedades or {}).get("items") or []:
        h = huella_de_item(x)
        if h and h not in vistas:
            vistas.add(h)
            nuevas.append(x)
    return {**novedades, "items": nuevas} if nuevas else {}


def clave_de_novedades(novedades: dict, version: str) -> str:
    """La clave del evento de novedades (puro): la versión y la huella de las viñetas que lleva. Ya filtradas por
    `por_anunciar`, la clave solo evita que dos avisos simultáneos con lo mismo salgan los dos."""
    items = "\n".join(huella_de_item(x) for x in (novedades or {}).get("items") or [])
    return f"qillqa.novedades:{version}:{hashlib.sha256(items.encode('utf-8')).hexdigest()[:12]}"


def eventos_del_chat(texto: str, accion: str, chat: bool, novedades: dict, version: str, fecha: str) -> list[dict]:
    """Lo que un aviso publica en el chat (puro) → [{nombre, datos, clave}]. Sin `chat`, nada. Con él: el aviso a
    «General» y, si es una actualización («recargar») y hay algo nuevo que contar (`novedades` ya pasadas por
    `por_anunciar`), esas novedades con su clave."""
    if not chat:
        return []
    eventos = [{"nombre": "anuncio.publicado", "datos": {"texto": texto, "fecha": fecha}, "clave": None}]
    if accion == "recargar" and (novedades or {}).get("items"):
        eventos.append({"nombre": "qillqa.novedades", "datos": novedades, "clave": clave_de_novedades(novedades, version)})
    return eventos


async def _anunciadas(sesion: AsyncSession) -> list[str]:
    """Las viñetas que ya salieron en «Qillqa · Novedades»: los ítems de todo evento `qillqa.novedades` guardado."""
    filas = await sesion.execute(select(EventoSistema.datos).where(EventoSistema.nombre == "qillqa.novedades"))
    return [str(x) for (datos,) in filas.all() for x in (datos or {}).get("items") or []]


async def publicar(sesion: AsyncSession, texto: str, accion: str, autor_id: int | None, horas: int = 24,
                   chat: bool = False) -> Anuncio:
    """Publica el aviso (retira el anterior). `chat=True` lo manda además al chat: ver la cabecera."""
    texto, accion = normalizar(texto, accion)
    await sesion.execute(update(Anuncio).where(Anuncio.activo.is_(True)).values(activo=False))
    anuncio = Anuncio(texto=texto, accion=accion, autor_id=autor_id,
                      vence_en=datetime.now(timezone.utc) + timedelta(hours=max(1, min(horas, 168))))
    sesion.add(anuncio)
    await sesion.flush()
    if chat:
        from app.servicios.acerca import VERSION
        from app.servicios.eventos_sistema import emitir_seguro
        from app.servicios.muestras_chat import _novedades

        novedades = por_anunciar(_novedades(), await _anunciadas(sesion)) if accion == "recargar" else {}
        for e in eventos_del_chat(texto, accion, True, novedades, VERSION, datetime.now(timezone.utc).date().isoformat()):
            await emitir_seguro(sesion, e["nombre"], f"anuncio:{anuncio.id}", e["datos"], clave=e["clave"], usuario_id=autor_id)
    await sesion.commit()
    await sesion.refresh(anuncio)
    return anuncio


async def vigente(sesion: AsyncSession) -> Anuncio | None:
    ahora = datetime.now(timezone.utc)
    r = await sesion.execute(
        select(Anuncio).where(Anuncio.activo.is_(True), Anuncio.vence_en > ahora).order_by(Anuncio.id.desc()).limit(1)
    )
    return r.scalar_one_or_none()


async def retirar(sesion: AsyncSession) -> int:
    r = await sesion.execute(update(Anuncio).where(Anuncio.activo.is_(True)).values(activo=False))
    await sesion.commit()
    return r.rowcount or 0


def a_dict(a: Anuncio | None) -> dict | None:
    if a is None:
        return None
    return {"id": a.id, "texto": a.texto, "accion": a.accion, "creado_en": a.creado_en.isoformat() if a.creado_en else None}
