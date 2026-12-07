"""Estado del sistema: el "latido" que consulta la interfaz web y, para quien administra, la salud completa
(`GET /api/admin/salud`, el centro de control de Administración, 2026-11-14; servicios/salud.py)."""

import time

from fastapi import APIRouter, Depends
from sqlalchemy import text

from app.db import engine
from app.seguridad import solo_administrador
from app.servicios import acerca, salud

router = APIRouter(tags=["sistema"])


@router.get("/api/health")
async def estado_del_sistema() -> dict[str, str]:
    """El estado de la API y de la base, y QUÉ Qillqa es este: «prueba» o «produccion» (2026-11-28). El latido lo
    consulta cualquiera, sin sesión, así que la web sabe desde la pantalla de ingreso en qué instancia está."""
    try:
        async with engine.connect() as conexion:
            await conexion.execute(text("SELECT 1"))
        base_de_datos = "ok"
    except Exception:
        base_de_datos = "error"
    return {"api": "ok", "base_de_datos": base_de_datos, "entorno": acerca.entorno()}


@router.get("/api/admin/salud")
async def salud_del_sistema(_=Depends(solo_administrador)) -> dict:
    """La API, la base, la edición simultánea y el disco, cada uno con su semáforo. Solo lee."""
    base: dict = {"responde": False, "ms": None, "tamano_mb": None, "conexiones": None, "postgres": None}
    try:
        inicio = time.perf_counter()
        async with engine.connect() as conexion:
            await conexion.execute(text("SELECT 1"))
            base["ms"] = round((time.perf_counter() - inicio) * 1000, 1)
            base["responde"] = True
            fila = (await conexion.execute(text(
                "SELECT pg_database_size(current_database()), "
                "(SELECT count(*) FROM pg_stat_activity WHERE datname = current_database()), "
                "current_setting('server_version')"
            ))).one()
            base["tamano_mb"] = round(fila[0] / 1024**2)
            base["conexiones"] = int(fila[1])
            base["postgres"] = str(fila[2]).split(" ")[0]
    except Exception:  # noqa: BLE001 — la salud nunca falla: dice que la base no responde
        pass
    base["estado"] = salud.semaforo_base(base["responde"], base["ms"])

    puerto = salud.puerto_colab()
    abierto, ms = await salud.puerto_abierto("127.0.0.1", puerto)
    colab = {"estado": "ok" if abierto else "fallo", "puerto": puerto, "ms": ms}

    api = {"estado": "ok", "version": acerca.VERSION, "commit": acerca.CODIGO.get("commit"), "arranque": acerca.ARRANQUE}
    disco = salud.disco(acerca.RAIZ)
    return {"estado": salud.peor([api["estado"], base["estado"], colab["estado"], disco["estado"]]),
            "api": api, "base": base, "colab": colab, "disco": disco}
