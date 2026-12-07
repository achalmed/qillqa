"""backend/tests/test_unidas_directorio.py — unir fichas del Directorio avisa a los módulos (auditoría de integraciones,
pendiente 1; 2026-11-12; app/servicios/unidas.py). Sin base de datos: las partes puras, lo que queda en la bandeja de
salida y quién lo oye en el bus. Los datos son inventados.
"""
import asyncio
import os
from fnmatch import fnmatchcase
from types import SimpleNamespace

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from app import plataforma  # noqa: E402
from app.servicios import eventos_bandeja, unidas  # noqa: E402

# Los módulos que guardan números de fichas del Directorio y deben oír «directorio.unidas»: Qillqasqa («documentos»),
# Minka («tareas») y Punku («recibidos») ya lo oyen (fusionados el 2026-11-12); aquí va uno nuevo mientras llega su oyente.
OYEN_AL_FUSIONAR: set[str] = set()


def test_el_cuerpo_del_aviso_se_limpia():
    assert unidas.datos_unidas("persona", [5, "7", 5, 3, None], 3) == {"clase": "persona", "viejos": [5, 7], "nuevo": 3}
    assert unidas.datos_unidas("persona", [3], 3) is None
    assert unidas.datos_unidas("otra", [5], 3) is None and unidas.datos_unidas("persona", [5], None) is None


def test_el_sobre_de_reapuntar_lleva_las_claves_de_la_clase():
    d = {"clase": "institucion", "viejos": [8, 9], "nuevo": 2}
    assert unidas.sobre_reapuntar(d) == {"entidad": "inst:2", "datos": {"viejos": ["inst:8", "inst:9"], "nuevo": "inst:2"}}
    assert unidas.sobre_reapuntar({"clase": "persona", "viejos": [5], "nuevo": 3})["datos"] == {"viejos": ["persona:5"], "nuevo": "persona:3"}


def test_las_cadenas_de_unido_a_llegan_a_la_vigente():
    unido = {1: 2, 2: 3, 3: None, 4: 4, 5: 6, 6: 5, 7: None}
    assert unidas.vigentes(unido, [1, 2, 3, 7, 99]) == {1: 3, 2: 3, 3: 3, 7: 7, 99: 99}
    assert unidas.vigentes(unido, [4]) == {4: 4}               # unida a sí misma (no debería): queda ella
    assert unidas.vigentes(unido, [5])[5] in (5, 6)            # un ciclo se corta, sin colgarse
    assert unidas.grupos_ya_unidos({1: 2, 2: 3, 3: None, 8: 3, 9: None}) == {3: [1, 2, 8]}


def test_unir_deja_los_dos_avisos_en_la_bandeja(monkeypatch):
    guardado = []

    async def salida(sesion, tipo, datos):
        guardado.append((tipo, datos))

    monkeypatch.setattr(eventos_bandeja, "salida", salida)
    d = asyncio.run(unidas.avisar(object(), "persona", [5, 7], 3))
    assert d == {"clase": "persona", "viejos": [5, 7], "nuevo": 3}
    assert guardado == [("directorio.unidas", d),
                        ("referencias.reapuntar", {"entidad": "persona:3", "datos": {"viejos": ["persona:5", "persona:7"], "nuevo": "persona:3"}})]
    guardado.clear()
    assert asyncio.run(unidas.avisar(object(), "persona", [3], 3)) is None and guardado == []


class _Filas:
    def __init__(self, filas):
        self.filas = filas

    def all(self):
        return self.filas


class _Sesion:
    def __init__(self, filas):
        self.filas, self.confirmado = filas, False

    async def execute(self, _):
        return _Filas(self.filas)

    async def commit(self):
        self.confirmado = True


def test_reavisar_lo_ya_unido_simula_y_despues_avisa(monkeypatch):
    from app.api import directorio as api

    avisos, bitacora = [], []

    async def avisar(sesion, clase, viejos, nuevo):
        avisos.append((clase, list(viejos), nuevo))

    async def anotar(sesion, usuario, accion, detalle=""):
        bitacora.append(detalle)

    monkeypatch.setattr(api.svc_unidas, "avisar", avisar)
    monkeypatch.setattr(api, "anotar_bitacora", anotar)
    sesion = _Sesion([(1, 2), (2, 3), (8, 3)])
    usuario = SimpleNamespace(id=1)
    simulado = asyncio.run(api.reavisar_unidas(api.ReavisarEntrada(), usuario, sesion))
    assert simulado == {"grupos": [{"persona_id": 3, "unidas": [1, 2, 8]}], "simulado": True}
    assert avisos == [] and not sesion.confirmado
    hecho = asyncio.run(api.reavisar_unidas(api.ReavisarEntrada(simular=False), usuario, sesion))
    assert hecho["simulado"] is False and avisos == [("persona", [1, 2, 8], 3)] and sesion.confirmado and len(bitacora) == 1


def test_lo_oyen_la_campana_el_chat_y_los_modulos_que_guardan_numeros():
    suscripciones = plataforma.anfitrion.bus.suscripciones()
    oyen = lambda tipo: {m for p, m in suscripciones if fnmatchcase(tipo, p)}  # noqa: E731
    assert {"nucleo", "chat"} <= oyen("referencias.reapuntar")   # la campana y los mensajes del chat
    faltan = {"documentos", "tareas", "recibidos"} - OYEN_AL_FUSIONAR - oyen("directorio.unidas")
    assert not faltan, f"no oyen «directorio.unidas»: {sorted(faltan)}"
