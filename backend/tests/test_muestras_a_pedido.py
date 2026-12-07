"""backend/tests/test_muestras_a_pedido.py — las muestras del chat salen solo a pedido expreso (2026-11-10): el envío
y el retiro exigen decir a qué temas o `todos=true`, y `simular=true` devuelve el plan sin enviar ni retirar nada.
Sin base ni red: «conversaciones.v1» se reemplaza por una de mentira que anota lo que se le pide.
"""
import asyncio
import inspect
import os

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

import pytest  # noqa: E402
from fastapi import HTTPException  # noqa: E402

from app.api import reglas as api  # noqa: E402
from app.servicios import muestras_chat as svc  # noqa: E402


class Conversaciones:
    """Una «conversaciones.v1» de mentira: conoce dos temas (uno archivado) y anota todo lo que escribe."""

    CANALES = {"agenda": {"id": 1, "nombre": "Agenda", "archivado": False},
               "pleno": {"id": 2, "nombre": "Pleno", "archivado": True}}

    def __init__(self):
        self.publicados: list[dict] = []
        self.retiros: list[tuple] = []

    async def canal(self, clave: str):
        return self.CANALES.get(clave)

    async def publicar_sistema(self, mensaje: dict):
        self.publicados.append(mensaje)

    async def retirar_muestras(self, *args):
        self.retiros.append(args)
        return 4


def _paso(tema: str, texto: str = "") -> dict:
    return {"tema": tema, "evento": "", "entidad": "", "datos": {}, "texto": texto, "descripcion": "Lo que llega aquí."}


# --- el alcance ---------------------------------------------------------------------------------------------------

def test_sin_temas_ni_todos_no_hay_alcance():
    for temas in ("", "  ", ",, ,", None, []):
        with pytest.raises(ValueError) as error:
            svc.alcance(temas)
        assert str(error.value) == svc.SIN_ALCANCE
    assert "todos=true" in svc.SIN_ALCANCE and "temas=" in svc.SIN_ALCANCE


def test_los_temas_se_leen_sin_espacios_ni_repetidos():
    assert svc.alcance("agenda") == ["agenda"]
    assert svc.alcance(" agenda , pleno,agenda,, ") == ["agenda", "pleno"]
    assert svc.alcance(["pleno", " agenda ", "pleno"]) == ["pleno", "agenda"]


def test_todos_hay_que_pedirlo_de_forma_expresa_y_no_junto_con_temas():
    assert svc.alcance("", todos=True) is None
    assert svc.alcance(None, todos=True) is None
    with pytest.raises(ValueError) as error:
        svc.alcance("agenda", todos=True)
    assert str(error.value) == svc.ALCANCE_DOBLE


# --- la API -------------------------------------------------------------------------------------------------------

def test_la_api_responde_422_con_el_mensaje_si_no_se_dice_a_que_temas():
    with pytest.raises(HTTPException) as error:
        api._alcance_de_muestras("", False)
    assert error.value.status_code == 422 and error.value.detail == svc.SIN_ALCANCE
    with pytest.raises(HTTPException) as error:
        api._alcance_de_muestras("agenda", True)
    assert error.value.status_code == 422 and error.value.detail == svc.ALCANCE_DOBLE
    assert api._alcance_de_muestras("agenda,pleno", False) == ["agenda", "pleno"]
    assert api._alcance_de_muestras("", True) is None


def test_las_dos_rutas_de_muestras_piden_temas_todos_y_simular():
    for ruta in (api.enviar_muestras, api.retirar_muestras):
        parametros = inspect.signature(ruta).parameters
        assert {"temas", "todos", "simular"} <= set(parametros), ruta.__name__
        assert parametros["todos"].default.default is False       # por omisión, no son todos
        assert parametros["simular"].default.default is False
        assert parametros["temas"].default.default == ""


def test_la_ruta_no_llega_a_enviar_ni_a_retirar_sin_alcance(monkeypatch):
    conversaciones = Conversaciones()
    monkeypatch.setattr(svc, "opcional", lambda nombre: conversaciones)
    with pytest.raises(HTTPException):
        asyncio.run(api.enviar_muestras(temas="", todos=False, simular=False, _=None, sesion=None))
    with pytest.raises(HTTPException):
        asyncio.run(api.retirar_muestras(temas="", todos=False, simular=False, _=None))
    assert conversaciones.publicados == [] and conversaciones.retiros == []


# --- simular ------------------------------------------------------------------------------------------------------

def test_simular_el_envio_devuelve_el_plan_con_su_texto_y_no_publica():
    conversaciones = Conversaciones()
    pasos = [_paso("agenda", "Mañana hay sesión."), _paso("pleno", "Texto del pleno."), _paso("no_existe"), _paso("agenda")]
    r = asyncio.run(svc._simular(None, conversaciones, pasos))
    assert r["simulado"] is True and r["temas"] == 4 and r["se_enviarian"] == 2
    agenda, pleno, sin_tema, guia = r["plan"]
    assert agenda["se_envia"] is True and agenda["canal"] == "Agenda" and agenda["texto"] == "Mañana hay sesión."
    assert pleno["se_envia"] is False and pleno["motivo"] == "el tema no existe o está archivado" and pleno["texto"] == ""
    assert sin_tema["se_envia"] is False and sin_tema["motivo"] == "el tema no existe o está archivado"
    assert guia["se_envia"] is True and "Lo que llega aquí." in guia["texto"]      # sin dato real: la guía del tema
    assert conversaciones.publicados == []


def test_simular_el_envio_por_la_puerta_de_siempre_no_publica(monkeypatch):
    conversaciones = Conversaciones()

    async def plan():
        return [_paso("agenda", "Mañana hay sesión."), _paso("pleno", "Texto del pleno.")]

    monkeypatch.setattr(svc, "opcional", lambda nombre: conversaciones)
    monkeypatch.setattr(svc, "plan", plan)
    r = asyncio.run(svc.enviar(None, ["agenda"], simular=True))
    assert r["simulado"] is True and [f["tema"] for f in r["plan"]] == ["agenda"] and r["se_enviarian"] == 1
    assert conversaciones.publicados == []


def test_simular_el_retiro_devuelve_el_alcance_y_no_retira(monkeypatch):
    conversaciones = Conversaciones()
    monkeypatch.setattr(svc, "opcional", lambda nombre: conversaciones)
    assert asyncio.run(svc.retirar(["agenda"], simular=True)) == {"retiradas": None, "temas": ["agenda"], "simulado": True}
    assert asyncio.run(svc.retirar(None, simular=True)) == {"retiradas": None, "temas": None, "simulado": True}
    assert conversaciones.retiros == []


def test_simular_el_retiro_cuenta_si_rimay_sabe_contar(monkeypatch):
    """Con «conversaciones.v1».contar_muestras (2026-11-12) la simulación dice cuántas retiraría, sin retirar."""
    conversaciones = Conversaciones()
    contadas = []

    async def contar(marca, claves=None):
        contadas.append((marca, claves))
        return 3

    conversaciones.contar_muestras = contar
    monkeypatch.setattr(svc, "opcional", lambda nombre: conversaciones)
    assert asyncio.run(svc.retirar(["agenda"], simular=True)) == {"retiradas": 3, "temas": ["agenda"], "simulado": True}
    assert contadas == [(svc.MARCA, ["agenda"])] and conversaciones.retiros == []


def test_las_novedades_de_una_version():
    """`leer_novedades(version=)` (2026-11-12): la sección de esa versión, no solo la primera."""
    texto = "# Cambios\n\n## [Unreleased]\n\n- Lo de hoy.\n\n## 0.2.0 — 2026-10-01\n\n- Lo de la 0.2.\n\n## 0.1.0 — 2026-08-06\n\n- Lo primero.\n"
    assert svc.leer_novedades(texto, version="0.2.0") == {"version": "0.2.0", "items": ["Lo de la 0.2."]}
    assert svc.leer_novedades(texto, version="0.1.0")["items"] == ["Lo primero."]
    assert svc.leer_novedades(texto, version="0.2") == {} and svc.leer_novedades(texto, version="9.9.9") == {}
    assert svc.leer_novedades(texto)["items"] == ["Lo de hoy."]


def test_el_retiro_de_verdad_va_solo_a_los_temas_pedidos(monkeypatch):
    conversaciones = Conversaciones()
    monkeypatch.setattr(svc, "opcional", lambda nombre: conversaciones)
    assert asyncio.run(svc.retirar(["agenda"])) == {"retiradas": 4, "temas": ["agenda"], "simulado": False}
    assert conversaciones.retiros == [(svc.MARCA, ["agenda"])]


def test_sin_chat_no_hay_nada_que_enviar_ni_que_retirar(monkeypatch):
    monkeypatch.setattr(svc, "opcional", lambda nombre: None)
    assert asyncio.run(svc.enviar(None, ["agenda"], simular=True)) == {"temas": 0, "con_datos": 0, "plan": [], "simulado": True}
    assert asyncio.run(svc.retirar(["agenda"])) == {"retiradas": 0, "temas": ["agenda"], "simulado": False}
