"""Las vistas que cada persona ajusta: qué se admite guardar (servicios/organigramas/mias.py)."""
import pytest
from pydantic import ValidationError

from app.modelos_conocimiento import VistaDeOrganigrama
from app.servicios.organigramas import mias


class Sesion:
    """Lo justo de una sesión para probar las reglas sin base."""
    def __init__(self, filas):
        self.filas = filas

    async def execute(self, _):
        class R:
            def scalars(r):
                return iter(self.filas)
        return R()

    async def get(self, _, i):
        return next((f for f in self.filas if f.id == i), None)

    def add(self, f):
        f.id = len(self.filas) + 1
        self.filas.append(f)

    async def flush(self):
        pass


def fila(i, nombre, usuario=1):
    return VistaDeOrganigrama(id=i, usuario_id=usuario, institucion_id=5, nombre=nombre, ajuste={})


def test_solo_se_guarda_lo_que_se_eligio_mostrar():
    assert mias.VistaMia(nombre="  Planeamiento ", ajuste={"ocultos": [3]}).nombre == "Planeamiento"
    assert mias.VistaMia(nombre="x", ajuste={"sin": ["resolutivos"]}).ajuste.sin == ["resolutivos"]
    for malo in ({"nombre": "  ", "ajuste": {}}, {"nombre": "x", "ajuste": {"sin": ["otra"]}}, {"nombre": "x", "ajuste": {"debajo": "todo"}}):
        with pytest.raises(ValidationError):
            mias.VistaMia.model_validate(malo)


async def _guardar(filas, usuario=1, vista=None, nombre="Mía"):
    return await mias.guardar(Sesion(filas), 5, usuario, mias.VistaMia(nombre=nombre, ajuste={}), vista)


def test_dos_no_se_llaman_igual_y_la_de_otra_persona_no_se_toca():
    import asyncio
    assert asyncio.run(_guardar([fila(1, "Otra")])) == 2
    assert asyncio.run(_guardar([fila(1, "Mía")], vista=1)) == 1
    with pytest.raises(mias.Repetida):
        asyncio.run(_guardar([fila(1, "mía")]))
    with pytest.raises(LookupError):
        asyncio.run(_guardar([fila(1, "Mía", usuario=2)], vista=1))
