"""backend/tests/test_motores.py — Administración › Motores (servicios/motores.py), 2026-12-25. Sin base de datos ni red.

Uso: cd backend && .venv/bin/python -m pytest -q tests/test_motores.py
"""
import hashlib
import os
import time

import pytest

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from app.servicios import motores  # noqa: E402

FICHAS = motores.catalogo()["motores"]


@pytest.fixture(autouse=True)
def _raphi_como_estaba():
    from raphi import config as raphi_config
    from raphi.motor import base
    n = raphi_config.config.concurrencia
    yield
    base.apagar(())
    raphi_config.fijar_concurrencia(n)


def test_el_catalogo_esta_completo_y_raphi_lo_conoce():
    """Cada ficha tiene lo que la pantalla pinta, y sus pruebas y requisitos existen de verdad en Raphi."""
    from raphi import motor
    pedidos = {r for op in motor.REGISTRO.values() for r in op.requiere} | {"fondo-ia"}
    assert len({m["id"] for m in FICHAS}) == len(FICHAS)
    for m in FICHAS:
        assert all(m.get(k) for k in ("nombre", "grupo", "que", "licencia", "sitio", "modulos", "sonda")), m["id"]
        assert m["sitio"].startswith("https://") and "—" not in m["que"]
        if "requisito" in m:
            assert m["requisito"] in pedidos, m["id"]
        p = m.get("prueba", {})
        assert not p or "propia" in p or p["operacion"] in motor.REGISTRO, m["id"]
        if "descarga" in m:
            assert m["descarga"]["url"].startswith("https://") and len(m["descarga"]["sha256"]) == 64


def test_lo_guardado_se_limpia():
    v = motores.normalizar({"apagados": ["vtracer", "lualatex", "inventado"], "trabajos": 99, "pruebas": {"x": {}, "vtracer": {"ok": True}}})
    assert v["apagados"] == ["vtracer"]                          # lo esencial y lo desconocido no se apagan
    assert v["trabajos"] == motores.tope_trabajos() and list(v["pruebas"]) == ["vtracer"]
    for malo in (None, 3, {"apagados": "vtracer", "trabajos": True, "pruebas": []}):
        assert motores.normalizar(malo) == {"apagados": [], "trabajos": None, "pruebas": {}}


def test_apagar_surte_efecto_en_raphi():
    from raphi import config as raphi_config
    from raphi import motor
    motores.aplicar({"apagados": ["vtracer"], "trabajos": 2})
    assert motor.obtener("vectorizar").faltan() == ["py:vtracer"] and raphi_config.config.concurrencia == 2
    motores.aplicar({"apagados": []})
    assert "py:vtracer" not in motores.normalizar(None)["apagados"] and not motor.obtener("vectorizar").faltan()


def test_versiones():
    assert motores.leer_version("tesseract 5.5.0\n leptonica-1.84.1") == "5.5.0"
    assert motores.leer_version("ffmpeg version 8.0.1-3ubuntu2 Copyright") == "8.0.1-3"
    assert motores.leer_version("LibreOffice 25.8.3.2 580(Build:2)") == "25.8.3.2"
    assert motores.leer_version("13.44") == "13.44" and motores.leer_version("") == ""


def test_el_estado_no_se_declara_se_comprueba():
    esta = {"instalado": True, "version": "2.0"}
    con = {"prueba": {}}
    assert motores.estado({}, esta, False, None) == "instalado"                              # sin prueba automática, no se promete más
    assert motores.estado(con, {"instalado": True, "version": ""}, False, {"ok": True, "version": "2.0"}) == "ok"      # no se leyó la versión
    assert motores.estado({}, {"instalado": False}, False, {"ok": True}) == "falta"
    assert motores.estado(con, esta, True, None) == "apagado"
    assert motores.estado(con, esta, False, None) == "sin_probar"
    assert motores.estado(con, esta, False, {"ok": True, "version": "2.0"}) == "ok"
    assert motores.estado(con, esta, False, {"ok": False, "version": "2.0"}) == "fallo"
    assert motores.estado(con, esta, False, {"ok": True, "version": "1.9"}) == "sin_probar"   # se actualizó: hay que volver a probar


def test_una_prueba_trabaja_de_verdad_y_dice_por_que_falla(monkeypatch):
    r = motores.probar("pikepdf")
    assert r["ok"] and r["ms"] > 0 and "muestra" in r["detalle"]
    from raphi.motor import base
    base.apagar({"py:vtracer"})
    r = motores.probar("vtracer")
    assert not r["ok"] and "vtracer" in r["detalle"]
    with pytest.raises(motores.ErrorMotor):
        motores.probar("tiptap")
    motores._CANDADO_PRUEBA.acquire()
    try:
        with pytest.raises(motores.ErrorMotor, match="en marcha"):
            motores.probar("pikepdf")
    finally:
        motores._CANDADO_PRUEBA.release()


def test_una_descarga_solo_se_queda_si_la_suma_coincide(tmp_path, monkeypatch):
    dato = b"modelo de mentira"
    (tmp_path / "origen").write_bytes(dato)
    base = {"id": "m", "sonda": {"modelo": "m.onnx"}}
    monkeypatch.setattr(motores, "carpeta_modelos", lambda: tmp_path / "modelos")
    monkeypatch.setattr(motores, "DISCO_RESERVA", 0)

    def bajar(suma, tope=len(dato)):
        motores.DESCARGAS.clear()
        monkeypatch.setattr(motores, "ficha", lambda _: base | {"descarga": {"url": (tmp_path / "origen").as_uri(), "sha256": suma, "bytes": tope}})
        motores.descargar("m")
        fin = time.monotonic() + 5
        while motores.DESCARGAS["m"]["estado"] == "bajando" and time.monotonic() < fin:
            time.sleep(0.01)
        return motores.DESCARGAS["m"]

    assert bajar("0" * 64)["estado"] == "fallo" and bajar(hashlib.sha256(dato).hexdigest(), 5)["estado"] == "fallo"
    assert not list((tmp_path / "modelos").iterdir())            # ni el archivo ni su parcial
    assert bajar(hashlib.sha256(dato).hexdigest())["estado"] == "listo"
    assert (tmp_path / "modelos" / "m.onnx").read_bytes() == dato
    with pytest.raises(motores.ErrorMotor, match="ya está"):
        motores.descargar("m")
    monkeypatch.setattr(motores, "DISCO_RESERVA", 1 << 60)
    (tmp_path / "modelos" / "m.onnx").unlink()
    with pytest.raises(motores.ErrorMotor, match="espacio"):
        motores.descargar("m")


def test_un_modelo_recien_bajado_sirve_sin_reiniciar(monkeypatch, tmp_path):
    """El recorte de Raphi se enlaza al terminar la descarga, no solo al arrancar (2026-12-25)."""
    monkeypatch.setattr(os, "environ", {})
    monkeypatch.setattr(motores, "fuente_fondo", lambda: None)
    motores.enlazar_fondo()
    assert "RAPHI_FONDO_MODELO" not in os.environ
    monkeypatch.setattr(motores, "fuente_fondo", lambda: ("python3", tmp_path / "quitar_fondo.py", tmp_path / "m.onnx"))
    motores.enlazar_fondo()
    assert os.environ["RAPHI_FONDO_MODELO"].endswith("m.onnx")


def test_tras_una_prueba_no_se_vuelve_a_mirar_todo(monkeypatch):
    monkeypatch.setattr(motores, "_sonda", (-1e9, {"x": {}}))
    monkeypatch.setattr(motores, "_mirar", lambda m: pytest.fail("volvió a mirar"))
    assert motores.sondear(guardada=True) == {"x": {}}
