"""backend/tests/test_salud.py — la salud del centro de control de Administración (servicios/salud.py), 2026-11-14.
Sin base de datos. Uso: cd backend && .venv/bin/python -m pytest -q tests/test_salud.py
"""
import asyncio
import os
import socket

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from app.servicios import salud  # noqa: E402


def test_el_general_es_el_peor():
    assert salud.peor(["ok", "ok"]) == "ok"
    assert salud.peor(["ok", "aviso", "ok"]) == "aviso"
    assert salud.peor(["aviso", "fallo", "ok"]) == "fallo"
    assert salud.peor([]) == "ok"


def test_semaforos_del_disco_y_la_base():
    assert salud.semaforo_disco(40) == "ok"
    assert salud.semaforo_disco(8) == "aviso"
    assert salud.semaforo_disco(1.5) == "fallo"
    assert salud.semaforo_base(False, None) == "fallo"
    assert salud.semaforo_base(True, 12.0) == "ok"
    assert salud.semaforo_base(True, 900.0) == "aviso"


def test_puerto_del_colab_por_entorno():
    assert salud.puerto_colab({}) == 8001
    assert salud.puerto_colab({"COLAB_PUERTO": "8011"}) == 8011
    assert salud.puerto_colab({"COLAB_PUERTO": "nada"}) == 8001


def test_puerto_abierto_y_cerrado():
    servidor = socket.socket()
    servidor.bind(("127.0.0.1", 0))
    servidor.listen(1)
    puerto = servidor.getsockname()[1]
    try:
        abierto, ms = asyncio.run(salud.puerto_abierto("127.0.0.1", puerto))
        assert abierto and ms is not None
    finally:
        servidor.close()
    cerrado, ms = asyncio.run(salud.puerto_abierto("127.0.0.1", puerto))
    assert not cerrado and ms is None


def test_disco_de_una_carpeta_real_y_de_una_que_no_existe(tmp_path):
    d = salud.disco(tmp_path)
    assert d["estado"] in {"ok", "aviso", "fallo"} and d["libre_gb"] is not None
    assert salud.disco(tmp_path / "no" / "existe")["estado"] == "aviso"
