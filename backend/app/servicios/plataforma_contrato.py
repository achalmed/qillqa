"""backend/app/servicios/plataforma_contrato.py — «plataforma.v1»: lo que Qillqa cuenta de sí misma a sus módulos (2026-11-10).

El chat responde órdenes sobre la plataforma («/avisos», «/novedades», «/version», «/tutorial») sin importar a Qillqa:
pide esto con `tiqsi.modulo.opcional("plataforma.v1")`. Todas son corrutinas (se esperan con `await`); las que tocan
la base abren su propia sesión.

- `anuncios()`: los avisos a todos que están vigentes → [{id, texto, accion, creado_en, vence_en}] (hoy hay uno a la
  vez: lista de cero o uno);
- `publicar_anuncio(texto, usuario_id, accion="entendido", horas=24, chat=False)`: publica el aviso a todos con el
  mismo servicio que la web y la terminal (`servicios/anuncios.publicar`). Valida dentro: `PermissionError` si la
  cuenta no existe, no está activa o no administra; `ValueError` si el texto falta, pasa de 300 caracteres o la acción
  no es del vocabulario. `chat=False` (por omisión) NO lo manda al chat; con `chat=True` va además a «General».
  → {anuncio: {id, texto, accion, creado_en, vence_en}, chat};
- `novedades()`: lo nuevo de la primera sección del CHANGELOG → {version, items}; {version: "", items: []} si no hay;
- `version()`: → {version, commit, fecha_commit, arranque} (la versión declarada y el código con que arrancó la API);
- `manual(tema, limite=5)`: las secciones de `docs/manual-de-uso.md` que casan con el tema → [{titulo, texto, ancla,
  parte}] (`servicios/manual_de_uso.py`); lista vacía si nada casa o el manual no está.
"""
from __future__ import annotations

from app.servicios.contratos_plataforma import Superficie

SOLO_ADMINISTRA = "Solo quien administra puede publicar un aviso a todos."


def exigir_administrador(cuenta: dict | None) -> None:
    """`PermissionError` si la cuenta no puede publicar un aviso a todos (puro): no existe, no está activa o su rol no
    es el de administrador. `cuenta`: {rol, activo} o None."""
    if not cuenta or not cuenta.get("activo") or cuenta.get("rol") != "administrador":
        raise PermissionError(SOLO_ADMINISTRA)


def ficha_de_anuncio(a) -> dict | None:
    """El aviso como lo ve quien lo pide por contrato: lo de `anuncios.a_dict` más cuándo vence."""
    from app.servicios import anuncios

    base = anuncios.a_dict(a)
    if base is None:
        return None
    return {**base, "vence_en": a.vence_en.isoformat() if getattr(a, "vence_en", None) else None}


async def _anuncios() -> list[dict]:
    from app.db import SesionAsincrona
    from app.servicios import anuncios

    async with SesionAsincrona() as sesion:
        vigente = await anuncios.vigente(sesion)
        return [ficha_de_anuncio(vigente)] if vigente is not None else []


async def _publicar_anuncio(texto: str, usuario_id: int, accion: str = "entendido", horas: int = 24, chat: bool = False) -> dict:
    from app.db import SesionAsincrona
    from app.modelos import Usuario
    from app.servicios import anuncios

    # El texto se valida antes de abrir la base: el mensaje para la persona no depende de ella.
    anuncios.normalizar(texto, accion)
    async with SesionAsincrona() as sesion:
        u = await sesion.get(Usuario, int(usuario_id)) if usuario_id else None
        exigir_administrador({"rol": u.rol, "activo": bool(u.activo)} if u is not None else None)
        a = await anuncios.publicar(sesion, texto, accion, u.id, int(horas), chat=bool(chat))
        return {"anuncio": ficha_de_anuncio(a), "chat": bool(chat)}


async def _novedades(version: str = "") -> dict:
    """{version, items}: lo nuevo de la versión actual o, con `version` («0.2.0», 2026-11-12), de esa; vacío si no existe."""
    from app.servicios import muestras_chat

    n = muestras_chat._novedades(str(version or ""))
    return {"version": str(n.get("version") or ""), "items": list(n.get("items") or [])}


async def _version() -> dict:
    from app.servicios import acerca

    return {"version": acerca.VERSION, "commit": acerca.CODIGO["commit"], "fecha_commit": acerca.CODIGO["fecha"],
            "arranque": acerca.ARRANQUE}


async def _manual(tema: str, limite: int = 5) -> list[dict]:
    from app.servicios import manual_de_uso

    try:
        cuantas = int(limite)
    except (TypeError, ValueError):
        cuantas = manual_de_uso.LIMITE
    return manual_de_uso.buscar(manual_de_uso.leer(), tema, cuantas)


PLATAFORMA_V1 = Superficie("plataforma.v1", {
    "anuncios": lambda: _anuncios, "publicar_anuncio": lambda: _publicar_anuncio,
    "novedades": lambda: _novedades, "version": lambda: _version, "manual": lambda: _manual,
})
