"""tests/test_pieza_observatorio.py — el envío de una pieza del Observatorio (`scripts/pieza_observatorio.py`) no publica una pieza
sin armar ni una armada antes de su último cambio, y manda los envíos en el orden de `qhawana.piezas` (sin base)."""
import importlib.util
import json
import os
import time
from pathlib import Path

_RUTA = Path(__file__).resolve().parents[2] / "scripts" / "pieza_observatorio.py"
_spec = importlib.util.spec_from_file_location("pieza_observatorio", _RUTA)
po = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(po)

TOML = '''
[general]
clave = "prueba"
escenas = ["lista"]
[fuente]
texto = "Instituto. (2026). _Encuesta_ [Conjunto de datos]."
[lista]
tipo = "ranking"
titulo = "El ranking"
[mensajes]
lista = "El ranking: {referencia}"
[archivos]
lista = "prueba-lista.png"
'''
DATOS = {"lista": {"tipo": "ranking", "referencia": {"nombre": "Total", "valor": 21.0},
                   "filas": [{"nombre": "Alfa", "valor": 18.0}, {"nombre": "Beta", "valor": 25.0}]}}


def _pieza(tmp_path):
    (tmp_path / "pieza.toml").write_text(TOML, encoding="utf-8")
    (tmp_path / "datos.json").write_text(json.dumps(DATOS), encoding="utf-8")
    return tmp_path


def test_sin_armar_no_se_publica(tmp_path):
    lista, impide, entidades = po.preparar(_pieza(tmp_path))
    assert lista == [] and entidades == ["observatorio:prueba-lista"]
    assert any("arme la pieza" in f for f in impide)


def test_armada_y_luego_cambiada(tmp_path):
    from qhawana import piezas

    carpeta = _pieza(tmp_path)
    piezas.armar(carpeta, sin_gif=True, avisar=lambda _t: None)
    lista, impide, _ = po.preparar(carpeta)
    assert impide == [] and [e for e, _a, _t in lista] == ["observatorio:prueba-lista"]
    assert lista[0][2].startswith("El ranking: 21.0 %")
    futuro = time.time() + 5
    os.utime(carpeta / "pieza.toml", (futuro, futuro))
    _, impide, _ = po.preparar(carpeta)
    assert any("vuelva a armar" in f for f in impide)
