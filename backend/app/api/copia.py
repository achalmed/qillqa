"""
La copia del equipo: muchas lecturas en un solo viaje (2026-12-25, docs/arquitectura.md §31).

Para trabajar sin servidor, cada equipo guarda por adelantado lo que sus pantallas piden (frontend/src/copiaEquipo.ts).
Un documento abre unas ocho lecturas: pedirlas de una en una son miles de idas y vueltas por el enlace. Aquí viajan juntas.

`POST /api/copia/lote` recibe rutas GET de esta misma API y las ejecuta contra la propia aplicación, con la sesión de
quien pide: los permisos, los módulos apagados y el emisor son los de cada ruta, sin repetir ninguna regla. Con la
`huella` de lo que el equipo ya tiene, lo que no cambió vuelve como `igual`, sin sus datos.

Van en serie, y un lote a la vez en todo el servidor: la API es un solo proceso y su pool de conexiones es corto (el
incidente del 2026-10-24). Lo que no cabe en el tiempo o el tamaño del lote vuelve en `pendientes` y se pide después.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import re
import time

import httpx
from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, Field

from app.modelos import Usuario
from app.seguridad import usuario_actual

router = APIRouter(prefix="/api/copia", tags=["copia del equipo"])

MAX_RUTAS = 80
TOPE_SEGUNDOS = 4.0
TOPE_BYTES = 3_000_000

# Lo que un equipo nunca guarda (la misma idea que NUNCA en cachelecturas.ts) y lo que no es una lectura de datos.
_NUNCA = re.compile(
    r"^/api/(publico|auth|contrasenas|reuniones|presencia|health|copia|personal|admin)(/|\?|$)"
    r"|(^|/)(token|tokens|sesion|acceso|accesos|clave|claves|secreto|enlace-video)(/|\?|$)"
    r"|solicitudes-clave|\.ics(\?|$)|/pdf(/|\?|$)"
)
_CABECERAS = ("authorization", "x-qillqa-emisor")

_turno = asyncio.Semaphore(1)


def admitida(ruta: str) -> bool:
    """¿Es una lectura de esta API que un equipo puede guardar? Pura."""
    return ruta.startswith("/api/") and ".." not in ruta and "#" not in ruta and "\\" not in ruta and not _NUNCA.search(ruta)


def huella(cuerpo: bytes) -> str:
    return hashlib.sha1(cuerpo, usedforsecurity=False).hexdigest()[:16]


class Lectura(BaseModel):
    ruta: str = Field(max_length=600)
    huella: str = Field(default="", max_length=40)


class Lote(BaseModel):
    lecturas: list[Lectura] = Field(max_length=MAX_RUTAS)


def _parte(ruta: str, estado: int, **resto) -> bytes:
    return json.dumps({"ruta": ruta, "estado": estado, **resto}, ensure_ascii=False).encode()


@router.post("/lote")
async def lote(datos: Lote, peticion: Request, _: Usuario = Depends(usuario_actual)) -> Response:
    cabeceras = {c: peticion.headers[c] for c in _CABECERAS if c in peticion.headers} | {"accept-encoding": "identity"}
    partes: list[bytes] = []
    pendientes: list[str] = []
    async with _turno:
        inicio, bytes_ = time.monotonic(), 0
        transporte = httpx.ASGITransport(app=peticion.app, raise_app_exceptions=False)
        async with httpx.AsyncClient(transport=transporte, base_url="http://copia.interna", headers=cabeceras) as cliente:
            for lectura in datos.lecturas:
                # Siempre se atiende al menos una: un lote nunca vuelve vacío con todo pendiente.
                if partes and (time.monotonic() - inicio > TOPE_SEGUNDOS or bytes_ > TOPE_BYTES):
                    pendientes.append(lectura.ruta)
                    continue
                if not admitida(lectura.ruta):
                    partes.append(_parte(lectura.ruta, 400))
                    continue
                empezo = time.monotonic()
                r = await cliente.get(lectura.ruta)
                # Un respiro de la mitad de lo que costó: varios equipos copiando no deben demorar a quien está trabajando.
                await asyncio.sleep(min(0.25, (time.monotonic() - empezo) / 2))
                if r.status_code != 200 or "application/json" not in r.headers.get("content-type", ""):
                    partes.append(_parte(lectura.ruta, r.status_code if r.status_code != 200 else 415))
                    continue
                h = huella(r.content)
                if h == lectura.huella:
                    partes.append(_parte(lectura.ruta, 200, huella=h, igual=True))
                    continue
                # El cuerpo ya es JSON: se incrusta tal cual, sin leerlo y volverlo a escribir.
                partes.append(_parte(lectura.ruta, 200, huella=h)[:-1] + b', "datos": ' + r.content + b"}")
                bytes_ += len(r.content)
    cuerpo = b'{"respuestas": [' + b", ".join(partes) + b'], "pendientes": ' + json.dumps(pendientes).encode() + b"}"
    return Response(cuerpo, media_type="application/json")
