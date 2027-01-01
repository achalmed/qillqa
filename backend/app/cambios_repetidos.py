"""UN CAMBIO SE HACE UNA SOLA VEZ (2026-12-25; docs/arquitectura.md §31).

Un equipo que trabajó sin servidor sube después su cola. Si el servidor lo atiende y la respuesta se pierde en el camino,
el equipo no lo sabe y lo repite: el mismo mensaje del chat dos veces, la misma tarea dos veces. Cada cambio de la cola
viaja con su nombre (`X-Qillqa-Cambio`); si esa cuenta ya lo hizo, se devuelve la respuesta de la primera vez.

Se recuerda en memoria, los últimos 500: el caso es un enlace que se corta y vuelve a los segundos. Un reinicio de la API
justo entre los dos intentos lo olvida, y entonces vale lo de siempre.
"""
import asyncio
from collections import OrderedDict

import jwt

from app.config import config

TOPE = 500
TOPE_BYTES = 200_000


class CambiosRepetidos:
    """Middleware ASGI. Solo mira las peticiones que traen el nombre; las demás pasan sin tocarse."""

    def __init__(self, app):
        self.app = app
        self.hechos: OrderedDict[tuple, tuple[int, list, bytes]] = OrderedDict()
        self.en_curso: dict[tuple, asyncio.Lock] = {}

    @staticmethod
    def _clave(scope) -> tuple | None:
        if scope["type"] != "http" or scope["method"] not in ("POST", "PUT", "PATCH"):
            return None
        cab = {k: v for k, v in scope["headers"] if k in (b"x-qillqa-cambio", b"authorization")}
        nombre = cab.get(b"x-qillqa-cambio", b"")
        if not nombre or len(nombre) > 200:
            return None
        try:
            # La cuenta sale de un token firmado: nadie recibe la respuesta de otra cuenta inventando un nombre.
            carga = jwt.decode(cab.get(b"authorization", b"").decode("latin-1").removeprefix("Bearer "), config.jwt_secret, algorithms=["HS256"])
        except jwt.InvalidTokenError:
            return None
        return str(carga.get("sub")), scope["method"], scope["path"], nombre

    async def __call__(self, scope, receive, send):
        clave = self._clave(scope)
        if clave is None:
            return await self.app(scope, receive, send)
        candado = self.en_curso.setdefault(clave, asyncio.Lock())
        try:
            async with candado:   # el segundo intento espera al primero si este sigue trabajando
                if clave in self.hechos:
                    estado, cabeceras, cuerpo = self.hechos[clave]
                    await send({"type": "http.response.start", "status": estado, "headers": cabeceras})
                    return await send({"type": "http.response.body", "body": cuerpo})
                inicio: dict = {}
                partes: list[bytes] = []

                async def anotar(mensaje):
                    if mensaje["type"] == "http.response.start":
                        inicio.update(mensaje)
                    elif mensaje["type"] == "http.response.body":
                        partes.append(mensaje.get("body", b""))
                        # Se anota ANTES de enviar: si el enlace ya se cortó, enviar falla y es justo lo que se cuida.
                        cuerpo = b"".join(partes)
                        if not mensaje.get("more_body") and 200 <= inicio.get("status", 500) < 300 and len(cuerpo) <= TOPE_BYTES:
                            self.hechos[clave] = (inicio["status"], list(inicio.get("headers", [])), cuerpo)
                            while len(self.hechos) > TOPE:
                                self.hechos.popitem(last=False)
                    await send(mensaje)

                await self.app(scope, receive, anotar)
        finally:
            if not candado.locked():
                self.en_curso.pop(clave, None)
