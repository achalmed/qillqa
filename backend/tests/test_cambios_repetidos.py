"""Un cambio de la cola del equipo se hace una sola vez (app/cambios_repetidos.py)."""
import asyncio
import os

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:x@127.0.0.1:1/x")
os.environ.setdefault("JWT_SECRET", "prueba-prueba-prueba-prueba-prueba")

import httpx
import jwt
from fastapi import FastAPI, HTTPException

from app.config import config
from app.cambios_repetidos import CambiosRepetidos


def _app():
    app, hechos = FastAPI(), []

    @app.post("/api/tareas")
    async def crear(datos: dict):
        await asyncio.sleep(0.01)
        if datos.get("malo"):
            raise HTTPException(422, "no")
        hechos.append(datos)
        return {"id": len(hechos)}

    app.add_middleware(CambiosRepetidos)
    return app, hechos


def _cab(nombre=None, sub="1"):
    c = {"Authorization": "Bearer " + jwt.encode({"sub": sub}, config.jwt_secret, algorithm="HS256")}
    return {**c, "X-Qillqa-Cambio": nombre} if nombre else c


def test_una_sola_vez():
    app, hechos = _app()

    async def correr():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://x") as c:
            async def ir(cab, datos={"a": 1}):
                r = await c.post("/api/tareas", json=datos, headers=cab)
                return r.status_code, r.json()

            # Repetido, y dos a la vez: una sola tarea.
            assert await asyncio.gather(ir(_cab("x")), ir(_cab("x"))) == [(200, {"id": 1})] * 2
            assert await ir(_cab("x")) == (200, {"id": 1})
            # Otro nombre, otra cuenta o sin nombre: es otro cambio.
            assert (await ir(_cab("y")))[1] == {"id": 2}
            assert (await ir(_cab("x", "2")))[1] == {"id": 3}
            assert (await ir(_cab()))[1] == {"id": 4}
            assert (await ir(_cab()))[1] == {"id": 5}
            # Con un token que no es nuestro no se devuelve nada guardado.
            falso = {"Authorization": "Bearer " + jwt.encode({"sub": "1"}, "otro-secreto-otro-secreto-otro-secreto", algorithm="HS256"), "X-Qillqa-Cambio": "x"}
            assert (await ir(falso))[1] == {"id": 6}
            # Un rechazo no se recuerda.
            assert (await ir(_cab("z"), {"malo": 1}))[0] == 422
            assert (await ir(_cab("z")))[1] == {"id": 7}

    asyncio.run(correr())
    assert len(hechos) == 7
