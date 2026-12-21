"""La app de Android que se descarga desde Qillqa (2026-12-21, servicios/app_android.py): solo una versión entera, solo con
sesión y nunca un archivo fuera de su carpeta."""

import json
import os
from types import SimpleNamespace

import pytest

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from fastapi import FastAPI  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app import seguridad as seg  # noqa: E402
from app.api import telefono as api  # noqa: E402
from app.servicios import app_android as svc  # noqa: E402

APK = b"PK\x03\x04" + b"x" * 96


def _publicar(carpeta, **cambios):
    ficha = {"version": "0.10.0", "codigo": 13, "archivo": "chaski-0.10.0.apk", "bytes": len(APK), "sha256": "ab",
             "publicada": "2026-12-21", "android": 11, "novedades": ["Se instala desde Qillqa."]} | cambios
    (carpeta / "chaski-0.10.0.apk").write_bytes(APK)
    (carpeta / "version.json").write_text(json.dumps(ficha), encoding="utf-8")


@pytest.fixture
def carpeta(tmp_path, monkeypatch):
    monkeypatch.setenv("APP_ANDROID_DIR", str(tmp_path))
    return tmp_path


def _cliente(rol: str | None = "asesor") -> TestClient:
    app = FastAPI()
    app.include_router(api.router)
    if rol:
        app.dependency_overrides[seg.usuario_actual] = lambda: SimpleNamespace(id=9, rol=rol)
    return TestClient(app)


def test_sin_publicar_no_hay_nada(carpeta):
    c = _cliente()
    assert c.get("/api/telefono/app").json() == {"app": None}
    assert c.get("/api/telefono/app/apk").status_code == 404


def test_dice_la_version_y_entrega_el_apk(carpeta):
    _publicar(carpeta)
    c = _cliente()
    ficha = c.get("/api/telefono/app").json()["app"]
    assert ficha == {"version": "0.10.0", "codigo": 13, "bytes": 100, "publicada": "2026-12-21", "android": 11,
                     "novedades": ["Se instala desde Qillqa."]}
    r = c.get("/api/telefono/app/apk")
    assert r.status_code == 200 and r.content == APK
    assert r.headers["content-type"] == "application/vnd.android.package-archive"
    assert "Qillqa-0.10.0.apk" in r.headers["content-disposition"]
    assert "private" in r.headers["cache-control"]


@pytest.mark.parametrize("cambios", [
    {"bytes": 99}, {"archivo": "../chaski-0.10.0.apk"}, {"archivo": "/etc/passwd"}, {"archivo": "chaski-9.9.9.apk"},
    {"codigo": "x"}, {"codigo": 0},
])
def test_una_ficha_que_no_cuadra_no_ofrece_nada(carpeta, cambios):
    _publicar(carpeta, **cambios)
    assert svc.publicada() is None


def test_una_ficha_rota_no_tumba_la_pagina(carpeta):
    for texto in ("", "[]", "{", "null"):
        (carpeta / "version.json").write_text(texto, encoding="utf-8")
        assert svc.publicada() is None


def test_la_cuenta_de_invitado_no_la_descarga(carpeta):
    _publicar(carpeta)
    c = _cliente("invitado")
    assert c.get("/api/telefono/app").json() == {"app": None}
    assert c.get("/api/telefono/app/apk").status_code == 403


def test_ningun_token_del_telefono_la_abre():
    for alcance in seg.ALCANCES_STUDIO:
        assert not seg.ruta_del_alcance(alcance, "/api/telefono/app")
        assert not seg.ruta_del_alcance(alcance, "/api/telefono/app/apk")
