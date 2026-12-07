"""backend/tests/test_pegado_aplicado.py — la constancia de un pegado aplicado cuenta «pegado.aplicado» para las reglas
(pendiente 7 de la auditoría de integraciones, 2026-11-12). Sin base: una sesión que anota y `emitir_seguro` de
mentira. Datos inventados."""
import asyncio
import os
from types import SimpleNamespace

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from app.api import pegar  # noqa: E402
from app.servicios import eventos_sistema  # noqa: E402


class _Sesion:
    def __init__(self):
        self.agregado, self.confirmado = [], False

    def add(self, x):
        self.agregado.append(x)

    async def flush(self):
        for x in self.agregado:
            x.id = 41

    async def commit(self):
        self.confirmado = True


def test_interpretar_solicitud_personal_ofrece_los_campos_visibles(monkeypatch):
    monkeypatch.setattr(pegar, "_espacio_personal", lambda *_: True)
    peticion = pegar.Request({"type": "http", "headers": []})
    usuario = SimpleNamespace(rol="admin")
    datos = pegar.Texto(texto="""tipo: documento-administrativo
tipo_documental: solicitud
asunto: Revisión de tarifa
destinatario_institucion: Centro de estudios
fecha: 2026-11-27
cuerpo: |
  **SEÑOR DIRECTOR**

  Presentamos el pedido.
""")
    resultado = asyncio.run(pegar.interpretar(datos, peticion, usuario))
    assert resultado["campos"] == {
        "sumilla_solicito": "SOLICITO: Revisión de tarifa",
        "destinatario_cargo": "SEÑOR DIRECTOR",
        "destinatario_institucion": "Centro de estudios",
        "fecha": "2026-11-27",
        "cuerpo": "Presentamos el pedido.",
    }
    assert {d["clave"] for d in resultado["diferencias"] if d["aceptar"]} == set(resultado["campos"])


def test_registrar_un_pegado_lo_cuenta_a_las_reglas(monkeypatch):
    emitidos = []

    async def emitir_seguro(sesion, nombre, entidad, datos=None, clave=None, usuario=None, usuario_id=None):
        emitidos.append((nombre, entidad, datos, clave, usuario.id))

    monkeypatch.setattr(eventos_sistema, "emitir_seguro", emitir_seguro)
    tipo = next(iter(pegar.svc.cargar()))
    usuario = SimpleNamespace(id=3, rol="asesor", activo=True)
    sesion = _Sesion()
    peticion = pegar.Request({"type": "http", "headers": []})
    r = asyncio.run(pegar.registrar(pegar.Registro(tipo=tipo, texto="tipo: x", entidad="entrada:12"), peticion, usuario, sesion))
    assert r == {"id": 41} and sesion.confirmado
    assert emitidos == [("pegado.aplicado", "entrada:12", {"tipo": tipo, "entidad": "entrada:12", "usuario_id": 3}, "pegado:41", 3)]
    assert "pegado.aplicado" in eventos_sistema.VOCABULARIO
