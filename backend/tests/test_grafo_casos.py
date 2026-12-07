"""Las fichas de caso de la Mesa de Partes en el Mapa (2026-11-14; servicios/grafo.py `unir_casos`, «recibidos.v1»
`mapa_casos`): entran las que reúnen algo ya dibujado, de cualquier tipo, unidas a su clave si está dibujada."""
from app.servicios.grafo import Grafo, unir_casos


def test_los_casos_entran_al_mapa_unidos_a_lo_que_reunen_y_a_su_clave():
    g = Grafo()
    g.nodo("entrada:7", tipo="entrada", etiqueta="Oficio 1")
    g.nodo("norma:ley-30001", tipo="norma", etiqueta="Ley 30001")
    de_casos = {
        "nodos": [{"id": "caso:1", "tipo": "implementacion_norma", "tipo_etiqueta": "Ley en implementación", "clave": "LEY 30001",
                   "titulo": "Reglamento de la Ley 30001", "estado": "abierto", "ruta": "/recibidos?vista=casos&caso=1"},
                  {"id": "caso:2", "tipo": "demanda_laboral", "tipo_etiqueta": "Demanda laboral o gremial", "clave": "",
                   "titulo": "Pase de régimen del gremio", "estado": "abierto", "ruta": "/recibidos?vista=casos&caso=2"},
                  {"id": "caso:3", "tipo": "emergencia", "tipo_etiqueta": "Emergencia o desastre", "clave": "", "titulo": "Sin nada dibujado"}],
        "aristas": [{"origen": "entrada:7", "destino": "caso:1", "tipo": "en_caso"},
                    {"origen": "entrada:7", "destino": "caso:2", "tipo": "en_caso"},
                    {"origen": "entrada:999", "destino": "caso:3", "tipo": "en_caso"},
                    {"origen": "caso:1", "destino": "norma:ley-30001", "tipo": "clave_caso"},
                    {"origen": "caso:2", "destino": "cui:2345678", "tipo": "clave_caso"}],
    }
    assert unir_casos(g, de_casos) == 3
    assert g.nodos["caso:1"]["tipo"] == "caso" and g.nodos["caso:1"]["etiqueta"] == "Ley en implementación LEY 30001"
    assert g.nodos["caso:2"]["etiqueta"] == "Pase de régimen del gremio" and g.nodos["caso:2"]["subtipo"] == "Demanda laboral o gremial"
    assert "caso:3" not in g.nodos
    assert ("caso:1", "norma:ley-30001", "clave_caso") in g.aristas and ("entrada:7", "caso:2", "en_caso") in g.aristas
