"""La lectura por lotes de la copia del equipo (api/copia.py): qué admite, la huella, los topes y que cada ruta
decide con la sesión de quien pide. Sin base de datos: una aplicación mínima con el mismo router."""
import json
import os

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from fastapi import FastAPI, HTTPException, Request  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.api import copia  # noqa: E402
from app.seguridad import usuario_actual  # noqa: E402


def _cliente() -> TestClient:
    app = FastAPI()
    app.include_router(copia.router)
    app.dependency_overrides[usuario_actual] = lambda: object()

    @app.get("/api/eco")
    async def eco(r: Request, q: str = ""):
        return {"q": q, "sesion": r.headers.get("authorization"), "emisor": r.headers.get("x-qillqa-emisor")}

    @app.get("/api/prohibida")
    async def prohibida():
        raise HTTPException(403, "no")

    @app.get("/api/falla")
    async def falla():
        raise RuntimeError("x")

    @app.get("/api/grande")
    async def grande(n: int = 0):
        return {"n": n, "x": "a" * 2000}

    return TestClient(app)


def _pedir(cliente, *lecturas):
    r = cliente.post("/api/copia/lote", json={"lecturas": list(lecturas)},
                     headers={"Authorization": "Bearer T", "X-Qillqa-Emisor": "despacho"})
    assert r.status_code == 200, r.text
    return r.json()


def test_admite_lecturas_y_no_lo_que_nunca_se_guarda():
    for si in ("/api/documentos", "/api/documentos/3/adjuntos", "/api/tareas?vista=mias", "/api/chat/canales/4/mensajes?limite=50"):
        assert copia.admitida(si), si
    for no in ("/api/auth/login", "/api/contrasenas/3", "/api/reuniones", "/api/personal/visible", "/api/copia/lote", "/api/publico/x",
               "/api/agenda/token", "/api/agenda.ics?token=x", "/api/documentos/3/pdf", "/api/admin/salud", "/otra",
               "http://afuera/api/x", "/api/../etc", "/api/x#y"):
        assert not copia.admitida(no), no


def test_pasa_la_sesion_y_el_emisor_y_conserva_las_tildes():
    r = _pedir(_cliente(), {"ruta": "/api/eco?q=año"})
    assert r["respuestas"][0]["datos"] == {"q": "año", "sesion": "Bearer T", "emisor": "despacho"}


def test_lo_que_no_cambio_vuelve_sin_datos():
    c = _cliente()
    primera = _pedir(c, {"ruta": "/api/eco?q=1"})["respuestas"][0]
    segunda = _pedir(c, {"ruta": "/api/eco?q=1", "huella": primera["huella"]})["respuestas"][0]
    assert segunda["igual"] is True and "datos" not in segunda


def test_un_rechazo_o_una_falla_no_tumban_el_lote():
    r = _pedir(_cliente(), {"ruta": "/api/prohibida"}, {"ruta": "/api/falla"}, {"ruta": "/api/nada"},
               {"ruta": "/api/auth/login"}, {"ruta": "/api/eco"})
    assert [x["estado"] for x in r["respuestas"]] == [403, 500, 404, 400, 200]
    assert all("datos" not in x for x in r["respuestas"][:4])


def test_lo_que_no_cabe_queda_pendiente_y_siempre_avanza(monkeypatch):
    monkeypatch.setattr(copia, "TOPE_BYTES", 10)
    r = _pedir(_cliente(), {"ruta": "/api/grande?n=1"}, {"ruta": "/api/grande?n=2"})
    assert len(r["respuestas"]) == 1 and r["pendientes"] == ["/api/grande?n=2"]
    assert json.dumps(r)
