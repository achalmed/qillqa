"""backend/tests/test_directorio_persona.py — crear y editar una persona del Directorio (2026-11-12).

Las rutas `POST /api/directorio/personas` y `PUT /api/directorio/personas/{id}` y las funciones `crear_persona` y
`editar_persona` de «directorio.v1» validan con la misma lógica (`servicios/directorio.py`). Sin base de datos: una sesión
falsa responde lo que cada prueba necesita y la bitácora se anota en una lista. Los datos son inventados.
"""
import asyncio
import os
from types import SimpleNamespace

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

import pytest  # noqa: E402
from fastapi import HTTPException  # noqa: E402

from app.api import directorio as api  # noqa: E402
from app.modelos import Institucion, Persona, Usuario  # noqa: E402
from app.servicios import directorio as svc  # noqa: E402

ASESORA = SimpleNamespace(id=7, rol="asesor")
INVITADO = SimpleNamespace(id=8, rol="invitado")


class _Resultado:
    def __init__(self, filas):
        self.filas = list(filas)

    def scalars(self):
        return self

    def first(self):
        return self.filas[0] if self.filas else None

    def all(self):
        return list(self.filas)

    def __iter__(self):
        return iter(self.filas)


class SesionFalsa:
    """Lo justo de una AsyncSession: `get` de personas, instituciones y usuarios; `execute` responde la cuenta de la
    ficha (consulta de Usuario) o las personas (consulta de Persona); `add`, `flush` (da número) y `commit` se cuentan."""

    def __init__(self, personas=(), instituciones=(), cuenta=None, usuarios=()):
        self.personas = {p.id: p for p in personas}
        self.instituciones = {i.id: i for i in instituciones}
        self.usuarios = {u.id: u for u in usuarios}
        self.cuenta = cuenta
        self.agregados: list = []
        self.commits = 0

    async def get(self, modelo, ident):
        return {Persona: self.personas, Institucion: self.instituciones, Usuario: self.usuarios}.get(modelo, {}).get(ident)

    async def execute(self, consulta):
        entidad = consulta.column_descriptions[0].get("entity")
        if entidad is Usuario:
            return _Resultado([self.cuenta] if self.cuenta is not None else [])
        if entidad is Persona:
            return _Resultado(p for p in self.personas.values() if p.activo)
        return _Resultado([])

    def add(self, obj):
        self.agregados.append(obj)

    async def refresh(self, obj):
        return None

    async def flush(self):
        for o in self.agregados:
            if getattr(o, "id", None) is None:
                o.id = 100 + len(self.personas) + self.agregados.index(o)
                if isinstance(o, Persona):
                    self.personas[o.id] = o

    async def commit(self):
        self.commits += 1

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_):
        return False


@pytest.fixture
def bitacora(monkeypatch):
    anotadas: list[str] = []

    async def anotar(sesion, usuario, accion, detalle=""):
        anotadas.append(detalle)

    from app.servicios import eventos_bandeja

    for modulo in (api, eventos_bandeja):
        monkeypatch.setattr(modulo, "anotar_bitacora", anotar)

    async def salida(sesion, tipo, datos):   # «directorio.relevo» al cambiar el nombre (test_relevo_directorio.py)
        return None

    monkeypatch.setattr(eventos_bandeja, "salida", salida)
    return anotadas


def persona(**campos) -> Persona:
    base = dict(id=5, nombre="Rosa Elena Quispe Huamán", cargo="Jefa de área", tratamiento="", institucion_id=None,
                email="rosa@ejemplo.pe", email_alterno="", telefono="", celular="987654321", anexo="", oficina="",
                area="Logística", activo=True, notas="Nota de prueba", origen="manual", foto="", etiquetas=["Prensa"],
                lugar="", organizacion="", departamento="", provincia="", distrito="", centro_poblado="", direccion="",
                ubigeo="", nombres="Rosa Elena", apellidos="Quispe Huamán", celular2="", formacion="",
                organizacion_siglas="", organizacion_cargo="", unido_a=None)
    base.update(campos)
    return Persona(**base)


def correr(coro):
    return asyncio.run(coro)


# ------------------------------ la ruta de crear (antes y después) ------------------------------

def test_crear_arma_el_nombre_con_nombres_y_apellidos_y_anota_la_bitacora(bitacora):
    sesion = SesionFalsa()
    datos = api.PersonaEntrada(nombre="", nombres="  Juan   Carlos ", apellidos="Pérez Rojas", cargo="Asesor",
                               celular="987 654 321", organizacion="frente de prueba", organizacion_siglas="fdp",
                               etiquetas=["Prensa", "prensa", " Aliados "])
    ficha = correr(api.crear_persona(datos, ASESORA, sesion))
    assert ficha["nombre"] == "Juan Carlos Pérez Rojas"
    assert ficha["nombres"] == "Juan Carlos" and ficha["apellidos"] == "Pérez Rojas"
    assert ficha["celular"] == "987654321"
    assert ficha["organizacion_siglas"] == "FDP"
    assert ficha["etiquetas"] == ["Prensa", "Aliados"]
    assert ficha["origen"] == "manual" and ficha["id"] is not None
    assert sesion.commits == 1
    assert bitacora == ["Agregó al directorio a «Juan Carlos Pérez Rojas» (Asesor)"]


def test_crear_sin_nombre_es_422_y_va_antes_que_el_invitado(bitacora):
    with pytest.raises(HTTPException) as e:
        correr(api.crear_persona(api.PersonaEntrada(nombre="   "), INVITADO, SesionFalsa()))
    assert e.value.status_code == 422 and e.value.detail == "El nombre es obligatorio."


def test_el_invitado_no_crea(bitacora):
    with pytest.raises(HTTPException) as e:
        correr(api.crear_persona(api.PersonaEntrada(nombre="Ana Prueba"), INVITADO, SesionFalsa()))
    assert e.value.status_code == 403 and "invitado" in e.value.detail
    assert bitacora == []


def test_un_celular_pegado_no_entra(bitacora):
    sesion = SesionFalsa()
    with pytest.raises(HTTPException) as e:
        correr(api.crear_persona(api.PersonaEntrada(nombre="Ana Prueba", celular="987654321 966111222"), ASESORA, sesion))
    assert e.value.status_code == 422 and "pegados" in e.value.detail
    with pytest.raises(HTTPException) as e:
        correr(api.crear_persona(api.PersonaEntrada(nombre="Ana Prueba", telefono="123"), ASESORA, sesion))
    assert e.value.status_code == 422 and "teléfono" in e.value.detail
    assert sesion.commits == 0 and bitacora == []


def test_crear_quita_del_cargo_el_lugar_de_la_ficha(bitacora):
    datos = api.PersonaEntrada(nombre="Ana Prueba", cargo="Secretaria general de Ayacucho", departamento="Ayacucho")
    ficha = correr(api.crear_persona(datos, ASESORA, SesionFalsa()))
    assert ficha["departamento"] == "Ayacucho"
    assert ficha["cargo"] == "Secretaria general"


# ------------------------------ la ruta de editar (antes y después) ------------------------------

def test_editar_lo_que_no_existe_es_404(bitacora):
    with pytest.raises(HTTPException) as e:
        correr(api.editar_persona(99, api.PersonaEntrada(nombre="Ana Prueba"), ASESORA, SesionFalsa()))
    assert e.value.status_code == 404 and e.value.detail == "La persona no existe."


def test_editar_reemplaza_la_ficha_entera(bitacora):
    p = persona()
    sesion = SesionFalsa([p])
    datos = api.PersonaEntrada(nombre="Rosa Elena Quispe Huamán", cargo="Directora")
    ficha = correr(api.editar_persona(5, datos, ASESORA, sesion))
    # El PUT de la web reemplaza: lo que no viaja (correo, celular, área, notas) queda vacío.
    assert ficha["cargo"] == "Directora"
    assert ficha["email"] == "" and ficha["celular"] == "" and ficha["area"] == "" and ficha["notas"] == ""
    # Lo opcional que no viaja (None) no se toca.
    assert ficha["etiquetas"] == ["Prensa"] and ficha["nombres"] == "Rosa Elena"
    assert sesion.commits == 1
    assert bitacora == ["Actualizó en el directorio: Rosa Elena Quispe Huamán (Jefa de área) → «Rosa Elena Quispe Huamán» (Directora)"]


def test_cambiar_solo_el_nombre_completo_vacia_nombres_y_apellidos(bitacora):
    sesion = SesionFalsa([persona()])
    ficha = correr(api.editar_persona(5, api.PersonaEntrada(nombre="Rosa Quispe"), ASESORA, sesion))
    assert ficha["nombre"] == "Rosa Quispe" and ficha["nombres"] == "" and ficha["apellidos"] == ""


def test_lo_que_dicta_la_cuenta_no_se_cambia_aqui(bitacora):
    cuenta = SimpleNamespace(nombre_completo="Rosa Elena Quispe Huamán", activo=True, cargo="Jefa de área", rol="asesor",
                             email="rosa@ejemplo.pe", telefono="987654321")
    sesion = SesionFalsa([persona()], cuenta=cuenta)
    datos = api.PersonaEntrada(nombre="Rosa Elena Quispe Huamán", cargo="Directora", email="rosa@ejemplo.pe", celular="987654321")
    with pytest.raises(HTTPException) as e:
        correr(api.editar_persona(5, datos, ASESORA, sesion))
    assert e.value.status_code == 409
    assert e.value.detail.startswith("Rosa Elena Quispe Huamán tiene cuenta en Qillqa: su cargo se cambia en Mi perfil")
    assert sesion.commits == 0 and bitacora == []
    # Lo que no choca con la cuenta sí se guarda (el área no la dicta la cuenta).
    datos = api.PersonaEntrada(nombre="Rosa Elena Quispe Huamán", cargo="Jefa de área", email="rosa@ejemplo.pe",
                               celular="987654321", area="Abastecimiento")
    assert correr(api.editar_persona(5, datos, ASESORA, sesion))["area"] == "Abastecimiento"


def test_editar_con_un_telefono_que_no_lo_es_es_422(bitacora):
    sesion = SesionFalsa([persona()])
    with pytest.raises(HTTPException) as e:
        correr(api.editar_persona(5, api.PersonaEntrada(nombre="Rosa Quispe", celular2="12"), ASESORA, sesion))
    assert e.value.status_code == 422 and "otro celular" in e.value.detail
    assert sesion.commits == 0


# ------------------------------ «directorio.v1»: crear_persona y editar_persona ------------------------------

from app.servicios import directorio_contrato as contrato  # noqa: E402

CUENTA_ASESORA = SimpleNamespace(id=7, rol="asesor", activo=True)
CUENTA_INVITADA = SimpleNamespace(id=8, rol="invitado", activo=True)


@pytest.fixture
def base(monkeypatch, bitacora):
    """Una sesión falsa que el contrato abre con `SesionAsincrona()`; la prueba la llena."""
    sesion = SesionFalsa(usuarios=[CUENTA_ASESORA, CUENTA_INVITADA])
    import app.db

    monkeypatch.setattr(app.db, "SesionAsincrona", lambda: sesion)
    return sesion


def test_la_superficie_ofrece_crear_y_editar_sin_quitar_actualizar():
    import tiqsi.modulo

    directorio = tiqsi.modulo.opcional("directorio.v1")
    assert directorio.crear_persona is contrato._crear_persona
    assert directorio.editar_persona is contrato._editar_persona
    assert directorio.actualizar_persona is contrato._actualizar_persona


def test_crear_por_el_contrato_valida_como_la_web_y_guarda(base, bitacora):
    r = correr(contrato._crear_persona({"nombres": "Luis", "apellidos": "Mendoza Ccori", "cargo": "Regidor",
                                        "celular": "+51 966 111 222"}, 7))
    assert r["simulado"] is False
    assert r["persona"]["nombre"] == "Luis Mendoza Ccori" and r["persona"]["id"] is not None
    assert base.commits == 1 and bitacora == ["Agregó al directorio a «Luis Mendoza Ccori» (Regidor)"]


def test_crear_simulado_no_escribe(base, bitacora):
    r = correr(contrato._crear_persona({"nombre": "Luis Mendoza Ccori"}, 7, simular=True))
    assert r["simulado"] is True and r["persona"]["nombre"] == "Luis Mendoza Ccori" and r["persona"]["id"] is None
    assert base.commits == 0 and base.agregados == [] and bitacora == []


def test_crear_no_duplica_por_celular_correo_ni_nombre(base, bitacora):
    base.personas[5] = persona()
    for datos, motivo in (({"nombre": "Otra Persona", "celular": "987-654-321"}, "mismo celular"),
                          ({"nombre": "Otra Persona", "email": "ROSA@ejemplo.pe"}, "mismo correo"),
                          ({"nombre": "Quispe Huamán, Rosa Elena"}, "mismo nombre")):
        with pytest.raises(ValueError) as e:
            correr(contrato._crear_persona(datos, 7))
        assert str(e.value).startswith(f"Ya está en el directorio: «Rosa Elena Quispe Huamán» (n.º 5, {motivo})")
    # Una ficha dada de baja no cuenta.
    base.personas[5].activo = False
    assert correr(contrato._crear_persona({"nombre": "Otra Persona", "celular": "987654321"}, 7))["persona"]["celular"] == "987654321"
    assert base.commits == 1


def test_crear_rechaza_con_texto_para_la_persona(base, bitacora):
    casos = [
        ({"nombre": "  "}, ValueError, "El nombre es obligatorio."),
        ({"nombre": "Ana Prueba", "activo": False}, ValueError, "Esto no se cambia por aquí: activo."),
        ({"nombre": "Ana Prueba", "apodo": "x"}, ValueError, "Esto no se cambia por aquí: apodo."),
        ({"nombre": "Ana Prueba", "institucion_id": "una"}, ValueError, "No tiene la forma esperada: institucion_id."),
        ({"nombre": "Ana Prueba", "institucion_id": 40}, ValueError, "La institución n.º 40 no existe o está inactiva en el directorio."),
        ({"nombre": "Ana Prueba", "celular": "12345"}, ValueError, "El celular tiene menos de 6 dígitos."),
    ]
    for datos, error, texto in casos:
        with pytest.raises(error) as e:
            correr(contrato._crear_persona(datos, 7))
        assert str(e.value) == texto
    with pytest.raises(ValueError):
        correr(contrato._crear_persona(["no", "es", "un", "dict"], 7))
    with pytest.raises(PermissionError, match="invitado"):
        correr(contrato._crear_persona({"nombre": "Ana Prueba"}, 8))
    with pytest.raises(PermissionError, match="no está activa"):
        correr(contrato._crear_persona({"nombre": "Ana Prueba"}, 99))
    assert base.commits == 0 and bitacora == []


def test_crear_con_una_institucion_vigente(base, bitacora):
    base.instituciones[3] = Institucion(id=3, nombre="Institución de Prueba", activo=True)
    assert correr(contrato._crear_persona({"nombre": "Ana Prueba", "institucion_id": 3}, 7))["persona"]["institucion_id"] == 3


def test_editar_por_el_contrato_es_parcial(base, bitacora):
    base.personas[5] = persona()
    r = correr(contrato._editar_persona(5, {"cargo": "Directora"}, 7))
    f = r["persona"]
    assert r["cambiados"] == ["cargo"] and r["simulado"] is False
    # Lo que no viaja se queda (en la web, el PUT lo vaciaría).
    assert f["email"] == "rosa@ejemplo.pe" and f["celular"] == "987654321" and f["area"] == "Logística"
    assert f["notas"] == "Nota de prueba" and f["etiquetas"] == ["Prensa"] and f["nombres"] == "Rosa Elena"
    assert base.commits == 1
    assert bitacora == ["Actualizó en el directorio: Rosa Elena Quispe Huamán (Jefa de área) → «Rosa Elena Quispe Huamán» (Directora)"]


def test_cambiar_los_apellidos_no_pierde_los_nombres(base, bitacora):
    base.personas[5] = persona()
    f = correr(contrato._editar_persona(5, {"apellidos": "Quispe Rojas"}, 7))["persona"]
    assert f["nombre"] == "Rosa Elena Quispe Rojas" and f["nombres"] == "Rosa Elena" and f["apellidos"] == "Quispe Rojas"


def test_editar_sin_cambio_real_o_simulado_no_escribe(base, bitacora):
    base.personas[5] = persona()
    r = correr(contrato._editar_persona(5, {"cargo": "Jefa de área"}, 7))
    assert r["cambiados"] == [] and base.commits == 0 and bitacora == []
    r = correr(contrato._editar_persona(5, {"area": "Abastecimiento"}, 7, simular=True))
    assert r["cambiados"] == ["area"] and r["simulado"] is True and r["persona"]["area"] == "Abastecimiento"
    assert base.commits == 0 and bitacora == []


def test_editar_lo_que_dicta_la_cuenta_no_pasa(base, bitacora):
    base.personas[5] = persona()
    base.cuenta = SimpleNamespace(nombre_completo="Rosa Elena Quispe Huamán", activo=True, cargo="Jefa de área", rol="asesor",
                                  email="rosa@ejemplo.pe", telefono="987654321")
    with pytest.raises(svc.CampoDeCuenta) as e:
        correr(contrato._editar_persona(5, {"celular": "966111222"}, 7))
    assert isinstance(e.value, PermissionError)
    assert str(e.value).startswith("Rosa Elena Quispe Huamán tiene cuenta en Qillqa: su celular se cambia en Mi perfil")
    # Lo que la cuenta no dicta, sí.
    assert correr(contrato._editar_persona(5, {"anexo": "2040"}, 7))["cambiados"] == ["anexo"]


def test_editar_no_pone_el_celular_de_otra_persona(base, bitacora):
    base.personas[5] = persona()
    base.personas[6] = persona(id=6, nombre="Mario Pérez Soto", nombres="Mario", apellidos="Pérez Soto", celular="966111222",
                               email="mario@ejemplo.pe")
    with pytest.raises(ValueError, match=r"Ese dato ya es de «Mario Pérez Soto» \(n.º 6, mismo celular\)"):
        correr(contrato._editar_persona(5, {"celular": "966 111 222"}, 7))
    # Su propio celular, reescrito con espacios, no es un duplicado (la sesión falsa no deshace lo aplicado al rechazar,
    # una real sí al cerrarse sin commit: se repone la ficha).
    base.personas[5] = persona()
    assert correr(contrato._editar_persona(5, {"celular": "987 654 321"}, 7))["cambiados"] == []
    assert base.commits == 0


def test_editar_rechaza_con_texto_para_la_persona(base, bitacora):
    base.personas[5] = persona()
    base.personas[9] = persona(id=9, activo=False)
    with pytest.raises(LookupError, match="no existe en el directorio o está dada de baja"):
        correr(contrato._editar_persona(99, {"cargo": "x"}, 7))
    with pytest.raises(LookupError):
        correr(contrato._editar_persona(9, {"cargo": "x"}, 7))
    with pytest.raises(ValueError, match="No hay nada que cambiar."):
        correr(contrato._editar_persona(5, {}, 7))
    with pytest.raises(ValueError, match="Esto no se cambia por aquí: activo."):
        correr(contrato._editar_persona(5, {"activo": False}, 7))
    with pytest.raises(ValueError, match="La institución n.º 40"):
        correr(contrato._editar_persona(5, {"institucion_id": 40}, 7))
    with pytest.raises(ValueError, match="El nombre es obligatorio."):
        correr(contrato._editar_persona(5, {"nombre": " ", "nombres": "", "apellidos": ""}, 7))
    with pytest.raises(PermissionError, match="invitado"):
        correr(contrato._editar_persona(5, {"cargo": "x"}, 8))
    assert base.commits == 0 and bitacora == []


def test_la_entrada_parcial_parte_de_la_ficha():
    p = persona()
    e = svc.entrada_parcial(p, {"oficina": "Sede central"})
    assert e.oficina == "Sede central" and e.email == "rosa@ejemplo.pe" and e.activo is True
    assert e.etiquetas is None and e.nombres is None and e.lugar is None
    e = svc.entrada_parcial(p, {"nombres": "Rosa"})
    assert e.nombres == "Rosa" and e.apellidos == "Quispe Huamán"
