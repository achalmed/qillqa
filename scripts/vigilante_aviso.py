"""scripts/vigilante_aviso.py — el aviso push del vigilante (scripts/vigilante.sh) a los administradores.

Va directo a la base y a las suscripciones push (servicios/push.py), sin pasar por la API: tiene que llegar justamente
cuando la API no responde. El entorno lo pone vigilante.sh (entorno.sh y DATABASE_URL, como iniciar.sh). Uso (desde
backend/, con ese entorno):
    .venv/bin/python ../scripts/vigilante_aviso.py "<título>" "<texto>"
"""
from __future__ import annotations

import asyncio
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent


async def principal(titulo: str, texto: str) -> int:
    from sqlalchemy import select

    from app.db import SesionAsincrona
    from app.modelos import Usuario
    from app.servicios import push

    async with SesionAsincrona() as sesion:
        ids = set((await sesion.execute(
            select(Usuario.id).where(Usuario.rol == "administrador", Usuario.activo.is_(True)))).scalars())
    return await push.enviar(ids, push.carga(titulo, texto, "/", "vigilante", clase="aviso"))


if __name__ == "__main__":
    sys.path.insert(0, str(RAIZ / "backend"))
    enviados = asyncio.run(principal(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else ""))
    print(f"aviso push enviado a {enviados} dispositivo(s): {sys.argv[1]}")
