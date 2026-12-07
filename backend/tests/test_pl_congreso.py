"""backend/tests/test_pl_congreso.py — el proyecto de ley de la entidad y el mismo en el Congreso, unidos en el Mapa por
la forma canónica de su número (pendiente 3 de la auditoría de integraciones, 2026-11-12). Sin base; datos inventados."""
import asyncio
import os

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

import pytest  # noqa: E402
import tiqsi.consolidados  # noqa: E402

from app.servicios.grafo import Grafo, unir_con_el_congreso  # noqa: E402

if not hasattr(tiqsi.consolidados, "numero_pl"):
    pytest.skip("Tiqsi sin numero_pl (rama wip/2026-11-12-pl-congreso sin fusionar)", allow_module_level=True)


def _grafo():
    g = Grafo()
    g.nodo("pl:1", tipo="proyecto", etiqueta="PL-2025-001")
    g.nodo("pl:2", tipo="proyecto", etiqueta="PL-2025-002")
    g.nodo("pl:3", tipo="proyecto", etiqueta="PL-2025-003")
    g.nodo("congreso:01234/2025-CR", tipo="congreso", etiqueta="PL 01234/2025-CR")
    return g


PROYECTOS = [{"id": 1, "numero_oficial": "Proyecto de Ley N.º 1234/2025-CR"},
             {"id": 2, "numero_oficial": "5678/2025-CR"},
             {"id": 3, "numero_oficial": ""}]


def test_une_con_el_que_ya_esta_en_el_mapa_y_pide_el_que_falta():
    pedidos = []

    async def buscar(numero):
        pedidos.append(numero)
        return {"numero": "05678/2025-CR", "titulo": "Ley de prueba", "estado": "Presentado", "ruta": "/inteligencia/congreso/05678~2025-CR"}

    g = _grafo()
    assert asyncio.run(unir_con_el_congreso(g, PROYECTOS, buscar)) == 2
    assert ("pl:1", "congreso:01234/2025-CR", "presentado") in g.aristas
    assert ("pl:2", "congreso:05678/2025-CR", "presentado") in g.aristas
    assert g.nodos["congreso:05678/2025-CR"]["ruta"] == "/inteligencia/congreso/05678~2025-CR"
    assert pedidos == ["5678/2025-CR"]          # el que ya estaba no se pide; el sin número, tampoco


def test_sin_inteligencia_o_con_otro_numero_no_inventa_aristas():
    async def otro(numero):
        return {"numero": "9999/2025-CR"}

    async def roto(numero):
        raise RuntimeError("caída")

    for buscar in (None, otro, roto):
        g = _grafo()
        assert asyncio.run(unir_con_el_congreso(g, PROYECTOS, buscar)) == 1   # solo el que ya estaba en el mapa
        assert not any(k[0] == "pl:2" for k in g.aristas)


def test_las_tareas_y_eventos_entran_al_mapa_solo_si_vinculan_algo_dibujado():
    from app.servicios.grafo import unir_tareas_y_eventos

    g = _grafo()
    g.nodo("doc:12", tipo="documento", etiqueta="OF-0012")
    de_minka = {"tareas": [{"id": 1, "titulo": "Responder a la UGEL", "estado": "Por hacer"}, {"id": 2, "titulo": "Otra", "estado": "Hecha"}],
                "eventos": [{"id": 5, "titulo": "Sesión de la Comisión", "estado": "Confirmado"}],
                "vinculos": [{"origen": "tarea:1", "destino": "doc:12"}, {"origen": "tarea:2", "destino": "doc:999"},
                             {"origen": "evento:5", "destino": "pl:1"}]}
    assert unir_tareas_y_eventos(g, de_minka) == 2
    assert ("tarea:1", "doc:12", "vinculo") in g.aristas and ("evento:5", "pl:1", "vinculo") in g.aristas
    assert "tarea:2" not in g.nodos and g.nodos["tarea:1"]["ruta"] == "/tareas?abrir=1" and g.nodos["evento:5"]["tipo"] == "evento"
