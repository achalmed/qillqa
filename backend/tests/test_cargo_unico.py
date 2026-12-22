"""Un cargo, una persona (servicios/cargo_unico.py y directorio.revisar_cargo, 2026-12-22). Datos inventados, sin base."""
import asyncio

import pytest
from fastapi import HTTPException

from test_directorio_persona import ASESORA, SesionFalsa, bitacora  # noqa: F401

from app.api import directorio as api
from app.modelos import Persona, PersonaCambio
from app.servicios import cargo_unico as cu
from app.servicios import directorio as svc


def ficha(**c):
    return {"id": 1, "activo": True, "institucion_id": 4, "cargo": "Director", **c}


@pytest.mark.parametrize("cargo", ["Ministra", "Viceministro de Trabajo", "Jefa", "Director(a) General", "Alcaldesa distrital",
                                   "Secretario General", "Subgerente de Obras", "Presidenta Ejecutiva", "Primer Vicepresidente"])
def test_de_una_sola_persona(cargo):
    assert cu.es_de_titular(cargo)


@pytest.mark.parametrize("cargo", ["", "Asesor II", "Regidora", "Coordinador parlamentario", "Técnico", "Secretario técnico",
                                   "Diputado de la República", "Secretaría", "Administrador de edificios", "Director adjunto",
                                   "Presidencia", "Especialista de la Dirección General"])
def test_los_que_son_varios_no_se_miran(cargo):
    assert not cu.es_de_titular(cargo)


@pytest.mark.parametrize("a, b", [
    ({"cargo": "Viceministro de Minas"}, {"cargo": "Viceministra de Minas"}),
    ({"cargo": "Jefa de la Unidad de Control"}, {"cargo": "Jefe", "area": "Unidad de Control"}),
    ({"cargo": "Director General de Presupuesto"}, {"cargo": "Director de la Dirección General de Presupuesto"}),
    ({"departamento": "Lima"}, {}),                       # uno sin lugar no lo hace otro puesto
])
def test_mismo_puesto(a, b):
    assert [x["id"] for x in cu.ocupantes(ficha(id=2, **b), [ficha(**a)])] == [1]


@pytest.mark.parametrize("otro", [
    {"institucion_id": 5}, {"area": "Oficina de Prensa"}, {"organizacion": "Sindicato de Obreros"}, {"distrito": "Socos"},
    {"cargo": "Director de Planeamiento"}, {"activo": False},
])
def test_otro_puesto(otro):
    assert cu.ocupantes(ficha(id=2, distrito="Quinua"), [ficha(**otro)]) == []


def _persona(pid, nombre, **c):
    return Persona(**{"id": pid, "nombre": nombre, "cargo": "Viceministro de Minas", "institucion_id": 4, "activo": True, **c})


def _nueva(**c):
    return svc.PersonaEntrada(**{"nombre": "Ana Rojas", "cargo": "Viceministra de Minas", "institucion_id": 4, **c})


def test_crear_en_un_cargo_ocupado_pregunta_y_no_escribe(bitacora):  # noqa: F811
    s = SesionFalsa([_persona(1, "Luis Paz")])
    with pytest.raises(HTTPException) as e:
        asyncio.run(api.crear_persona(_nueva(), ASESORA, s))
    assert e.value.status_code == 409 and e.value.detail["codigo"] == "cargo_ocupado"
    assert [x["id"] for x in e.value.detail["ocupantes"]] == [1]
    assert not s.agregados and not s.commits and s.personas[1].activo


def test_crear_como_relevo_deja_uno_solo(bitacora):  # noqa: F811
    s = SesionFalsa([_persona(1, "Luis Paz")])
    nueva = asyncio.run(api.crear_persona(_nueva(), ASESORA, s, [1]))
    assert nueva["activo"] and not s.personas[1].activo
    cambios = [x for x in s.agregados if isinstance(x, PersonaCambio)]
    assert {c.persona_id for c in cambios} == {1, nueva["id"]} and all(c.cambios["relevo"] == ["Luis Paz", "Ana Rojas"] for c in cambios)


def test_relevar_a_otra_que_la_que_se_vio_vuelve_a_preguntar(bitacora):  # noqa: F811
    s = SesionFalsa([_persona(1, "Luis Paz")])
    with pytest.raises(svc.CargoOcupado):
        asyncio.run(svc.crear_persona(s, _nueva(), ASESORA, releva=[99]))


def test_otro_puesto_y_cargos_de_varios_se_crean(bitacora):  # noqa: F811
    s = SesionFalsa([_persona(1, "Luis Paz"), _persona(2, "Eva Sosa", cargo="Asesor")])
    asyncio.run(svc.crear_persona(s, _nueva(), ASESORA, otro_puesto=True))
    asyncio.run(svc.crear_persona(s, _nueva(cargo="Asesora"), ASESORA))
    assert s.personas[1].activo and s.personas[2].activo


def test_quien_tiene_cuenta_no_se_releva_desde_aqui(bitacora):  # noqa: F811
    s = SesionFalsa([_persona(1, "Luis Paz")], cuenta=ASESORA)
    with pytest.raises(ValueError, match="Administración"):
        asyncio.run(svc.crear_persona(s, _nueva(), ASESORA, releva=[1]))
    assert s.personas[1].activo


def test_editar_pregunta_solo_si_cambia_de_puesto(bitacora):  # noqa: F811
    s = SesionFalsa([_persona(1, "Luis Paz"), _persona(2, "Ana Rojas", cargo="Asesora"), _persona(3, "Otro Igual")])
    asyncio.run(svc.editar_persona(s, 3, _nueva(nombre="Otro Igual", celular="987654321"), ASESORA))   # ya estaba así
    with pytest.raises(svc.CargoOcupado):
        asyncio.run(svc.editar_persona(s, 2, _nueva(), ASESORA))
    assert s.personas[2].cargo == "Asesora"
    asyncio.run(svc.editar_persona(s, 2, _nueva(), ASESORA, releva=[1, 3]))
    assert [p.id for p in s.personas.values() if p.activo] == [2]


def test_reactivar_a_quien_ya_salio_tambien_pregunta(bitacora):  # noqa: F811
    s = SesionFalsa([_persona(1, "Luis Paz"), _persona(2, "Ana Rojas", activo=False)])
    with pytest.raises(svc.CargoOcupado):
        asyncio.run(svc.editar_persona(s, 2, _nueva(), ASESORA))
