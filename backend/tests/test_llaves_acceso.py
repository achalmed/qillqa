"""backend/tests/test_llaves_acceso.py — entrar con la huella (WebAuthn, 2026-12-21, fase 13 M1.5): activar, entrar y
los rechazos. El equipo es un autenticador por programa que firma de verdad con una clave P-256: lo que se rechaza lo
rechaza la biblioteca, no un doble. Sin base de datos: la sesión es una lista de filas.
"""
import base64
import hashlib
import json
import os
from datetime import datetime, timezone
from types import SimpleNamespace

import jwt
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

pytest.importorskip("webauthn", reason="falta webauthn (backend/requirements.txt)")

import cbor2  # noqa: E402
from cryptography.hazmat.primitives import hashes  # noqa: E402
from cryptography.hazmat.primitives.asymmetric import ec  # noqa: E402

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from app.api import llaves_acceso as api  # noqa: E402
from app.config import config  # noqa: E402
from app.db import obtener_sesion  # noqa: E402
from app.modelos import Usuario  # noqa: E402
from app.modelos_llaves import LlaveAcceso  # noqa: E402
from app.seguridad import crear_token, hashear_clave, sesion_vigente, usuario_actual, vedado_en_telegram  # noqa: E402
from app.servicios import limites_ingreso as li  # noqa: E402
from app.servicios import llaves_acceso as svc  # noqa: E402

DOMINIO = "qillqa.ejemplo.test"
ORIGEN = f"https://{DOMINIO}"
CLAVE = "una clave larga"


def _b64(datos: bytes) -> str:
    return base64.urlsafe_b64encode(datos).rstrip(b"=").decode()


def _bytes(texto: str) -> bytes:
    return base64.urlsafe_b64decode(texto + "=" * (-len(texto) % 4))


class Equipo:
    """Un teléfono con lector de huella: guarda la clave privada y firma lo que le piden."""

    def __init__(self, credencial_id: bytes = b"llave-del-telefono"):
        self.clave = ec.generate_private_key(ec.SECP256R1())
        self.id, self.persona, self.firmas = credencial_id, b"", 0

    def _cliente(self, tipo: str, desafio: str, origen: str) -> bytes:
        return json.dumps({"type": tipo, "challenge": desafio, "origin": origen, "crossOrigin": False}).encode()

    def _datos(self, dominio: str, verificada: bool, extra: bytes = b"") -> bytes:
        banderas = 0x01 | (0x04 if verificada else 0) | (0x40 if extra else 0)
        return hashlib.sha256(dominio.encode()).digest() + bytes([banderas]) + self.firmas.to_bytes(4, "big") + extra

    def crear(self, opciones: dict, origen: str = ORIGEN, dominio: str = DOMINIO, verificada: bool = True) -> dict:
        self.persona = _bytes(opciones["user"]["id"])
        n = self.clave.public_key().public_numbers()
        cose = cbor2.dumps({1: 2, 3: -7, -1: 1, -2: n.x.to_bytes(32, "big"), -3: n.y.to_bytes(32, "big")})
        extra = bytes(16) + len(self.id).to_bytes(2, "big") + self.id + cose
        atestado = cbor2.dumps({"fmt": "none", "attStmt": {}, "authData": self._datos(dominio, verificada, extra)})
        return {"id": _b64(self.id), "rawId": _b64(self.id), "type": "public-key", "response": {
            "clientDataJSON": _b64(self._cliente("webauthn.create", opciones["challenge"], origen)),
            "attestationObject": _b64(atestado)}}

    def firmar(self, opciones: dict, origen: str = ORIGEN, dominio: str = DOMINIO, verificada: bool = True) -> dict:
        self.firmas += 1
        cliente = self._cliente("webauthn.get", opciones["challenge"], origen)
        datos = self._datos(dominio, verificada)
        firma = self.clave.sign(datos + hashlib.sha256(cliente).digest(), ec.ECDSA(hashes.SHA256()))
        return {"id": _b64(self.id), "rawId": _b64(self.id), "type": "public-key", "response": {
            "clientDataJSON": _b64(cliente), "authenticatorData": _b64(datos), "signature": _b64(firma),
            "userHandle": _b64(self.persona)}}


class Base:
    """Lo justo de AsyncSession: usuarios y llaves en listas. `anotado` junta lo que va a la bitácora."""

    def __init__(self, *usuarios: Usuario):
        self.usuarios, self.llaves, self.commits, self.anotado = {u.id: u for u in usuarios}, [], 0, []

    async def execute(self, consulta):
        p = consulta.compile().params
        filas = [x for x in self.llaves if x.credencial_id == p.get("credencial_id_1", x.credencial_id)
                 and x.usuario_id == p.get("usuario_id_1", x.usuario_id)]
        return SimpleNamespace(scalar_one_or_none=lambda: filas[0] if filas else None,
                               scalars=lambda: SimpleNamespace(all=lambda: filas))

    async def get(self, modelo, i):
        if modelo is Usuario:
            return self.usuarios.get(i)
        return next((x for x in self.llaves if x.id == i), None)

    def add(self, fila):
        fila.id = max([x.id for x in self.llaves], default=0) + 1
        self.llaves.append(fila)

    async def delete(self, fila):
        self.llaves.remove(fila)

    async def flush(self): ...

    async def commit(self):
        self.commits += 1


def _persona(i: int = 7, nombre: str = "rquispe") -> Usuario:
    return Usuario(id=i, nombre_usuario=nombre, nombre_completo=nombre.title(), rol="asesor", activo=True, dni="",
                   clave_hash=hashear_clave(CLAVE), debe_cambiar_clave=False,
                   datos_completos_en=datetime.now(timezone.utc))


@pytest.fixture
def mundo(monkeypatch):
    """La API de las llaves con dos cuentas; `mundo.soy` es quien tiene la sesión abierta en Mi perfil."""
    monkeypatch.setattr(config, "qillqa_llaves_rp_id", DOMINIO)
    monkeypatch.setattr(config, "qillqa_llaves_origenes", "")
    ana, beto = _persona(), _persona(8, "bhuaman")
    base = Base(ana, beto)

    async def bitacora(_sesion, usuario, accion, detalle=""):
        base.anotado.append((usuario.id, detalle))

    async def sin_ajustes(_sesion, _clave):
        return {}

    monkeypatch.setattr(api, "anotar_bitacora", bitacora)
    monkeypatch.setattr("app.servicios.modulos.ajuste_cacheado", sin_ajustes)
    m = SimpleNamespace(ana=ana, beto=beto, base=base, soy=ana)
    app = FastAPI()
    app.include_router(api.router)
    app.dependency_overrides[obtener_sesion] = lambda: base
    app.dependency_overrides[usuario_actual] = lambda: m.soy
    m.web = TestClient(app)
    li.LIMITES.vaciar()
    svc.DESAFIOS.vaciar()
    yield m
    li.LIMITES.vaciar()
    svc.DESAFIOS.vaciar()


def _pedir(m, clave: str = CLAVE):
    return m.web.post("/api/cuenta/llaves/opciones", json={"clave": clave})


def _guardar(m, credencial: dict, nombre: str = "Chrome en Android"):
    return m.web.post("/api/cuenta/llaves", json={"nombre": nombre, "credencial": credencial})


def _activar(m, equipo: Equipo | None = None) -> Equipo:
    equipo = equipo or Equipo()
    r = _guardar(m, equipo.crear(_pedir(m).json()))
    assert r.status_code == 201, r.text
    return equipo


def _desafio(m) -> dict:
    return m.web.post("/api/auth/llaves/opciones").json()


def _entrar(m, credencial: dict):
    return m.web.post("/api/auth/llaves/entrar", json=credencial)


def _rechazado(r):
    assert (r.status_code, r.json()["detail"]) == (401, api.NO_ENTRO)


# --- activar -------------------------------------------------------------------------------------------------------
def test_activar_y_entrar_da_la_misma_sesion_que_la_contrasena(mundo):
    equipo = _activar(mundo)
    r = _entrar(mundo, equipo.firmar(_desafio(mundo)))
    assert r.status_code == 200
    con_huella, con_clave = (jwt.decode(t, config.jwt_secret, algorithms=["HS256"])
                             for t in (r.json()["token"], crear_token(mundo.ana)))
    assert con_huella.keys() == con_clave.keys() and sesion_vigente(con_huella, mundo.ana)
    assert con_huella["exp"] - con_huella["iat"] == con_clave["exp"] - con_clave["iat"]
    assert r.json()["usuario"]["cuenta"] == "rquispe"          # nadie escribió el usuario
    [llave] = mundo.web.get("/api/cuenta/llaves").json()["llaves"]
    assert llave["nombre"] == "Chrome en Android" and llave["vigente"] and llave["ultimo_uso"]
    assert "clave_publica" not in llave
    assert mundo.base.anotado == [(7, "Ingreso con huella activado en «Chrome en Android»")]


def test_lo_que_se_le_pide_al_equipo(mundo):
    o = _pedir(mundo).json()
    s = o["authenticatorSelection"]
    assert (s["userVerification"], s["residentKey"], s["authenticatorAttachment"]) == ("required", "required", "platform")
    assert o["rp"]["id"] == DOMINIO and _bytes(o["user"]["id"]) == svc.identificador(7)
    e = _desafio(mundo)
    assert e["userVerification"] == "required" and not e.get("allowCredentials")     # no dice qué cuentas la usan
    _activar(mundo)
    assert [c["id"] for c in _pedir(mundo).json()["excludeCredentials"]] == [_b64(b"llave-del-telefono")]


def test_sin_la_contrasena_no_hay_desafio_y_los_intentos_tienen_limite(mundo):
    for _ in range(li.FALLOS_POR_USUARIO[0]):
        assert _pedir(mundo, "otra").status_code == 403       # 401 cerraría la sesión en la web
    assert _pedir(mundo).status_code == 429                    # ni con la buena, mientras dura el bloqueo


@pytest.mark.parametrize("cambio", [{"origen": "https://otro.test"}, {"dominio": "otro.test"}, {"verificada": False}])
def test_no_se_activa_desde_otro_sitio_ni_sin_verificar_a_la_persona(mundo, cambio):
    assert _guardar(mundo, Equipo().crear(_pedir(mundo).json(), **cambio)).status_code == 422
    assert mundo.base.llaves == []


def test_el_desafio_de_una_cuenta_no_activa_la_huella_en_otra(mundo):
    opciones = _pedir(mundo).json()
    mundo.soy = mundo.beto
    assert _guardar(mundo, Equipo().crear(opciones)).status_code == 422 and mundo.base.llaves == []


def test_el_desafio_del_ingreso_no_sirve_para_activar(mundo):
    opciones = {**_pedir(mundo).json(), "challenge": _desafio(mundo)["challenge"]}
    assert _guardar(mundo, Equipo().crear(opciones)).status_code == 422 and mundo.base.llaves == []


def test_activar_dos_veces_con_el_mismo_desafio_no_vale(mundo):
    credencial = Equipo().crear(_pedir(mundo).json())
    assert _guardar(mundo, credencial).status_code == 201
    assert _guardar(mundo, credencial).status_code == 422 and len(mundo.base.llaves) == 1


def test_hay_un_tope_de_equipos(mundo, monkeypatch):
    monkeypatch.setattr(svc, "MAX_LLAVES", 1)
    _activar(mundo)
    assert _pedir(mundo).status_code == 409


# --- entrar: los rechazos ------------------------------------------------------------------------------------------
@pytest.mark.parametrize("cambio", [
    {"origen": "https://otro.test"},                  # una página que imita a Qillqa
    {"origen": f"{ORIGEN}:8443"},                     # la instancia de prueba, en el mismo dominio
    {"dominio": "otro.test"},
    {"verificada": False},                            # alguien lo tocó, pero no puso su huella ni su PIN
])
def test_origen_dominio_y_verificacion(mundo, cambio):
    equipo = _activar(mundo)
    _rechazado(_entrar(mundo, equipo.firmar(_desafio(mundo), **cambio)))
    assert mundo.base.llaves[0].ultimo_uso is None


def test_una_firma_ya_usada_no_vuelve_a_entrar(mundo):
    equipo = _activar(mundo)
    firmada = equipo.firmar(_desafio(mundo))
    assert _entrar(mundo, firmada).status_code == 200
    _rechazado(_entrar(mundo, firmada))


def test_un_desafio_vencido_no_vale(mundo, monkeypatch):
    equipo = _activar(mundo)
    firmada = equipo.firmar(_desafio(mundo))
    ahora = svc.time.monotonic()
    monkeypatch.setattr(svc.time, "monotonic", lambda: ahora + svc.SEGUNDOS_DESAFIO + 1)
    _rechazado(_entrar(mundo, firmada))


def test_un_desafio_inventado_no_vale(mundo):
    equipo = _activar(mundo)
    _rechazado(_entrar(mundo, equipo.firmar({"challenge": _b64(b"x" * 32)})))


def test_la_llave_que_dice_ser_de_otra_cuenta_no_entra(mundo):
    equipo = _activar(mundo)
    equipo.persona = svc.identificador(mundo.beto.id)
    _rechazado(_entrar(mundo, equipo.firmar(_desafio(mundo))))


def test_la_firma_de_otro_equipo_con_mi_llave_no_entra(mundo):
    _activar(mundo)
    impostor = Equipo()                                         # mismo id de llave, otra clave privada
    impostor.persona = svc.identificador(mundo.ana.id)
    _rechazado(_entrar(mundo, impostor.firmar(_desafio(mundo))))


def test_una_llave_desconocida_o_quitada_no_entra(mundo):
    equipo = _activar(mundo)
    assert mundo.web.delete("/api/cuenta/llaves/1").json() == {"ok": True}
    _rechazado(_entrar(mundo, equipo.firmar(_desafio(mundo))))


def test_una_copia_del_autenticador_se_nota_en_el_contador(mundo):
    equipo = _activar(mundo)
    equipo.firmas = 5
    assert _entrar(mundo, equipo.firmar(_desafio(mundo))).status_code == 200
    equipo.firmas = 3
    _rechazado(_entrar(mundo, equipo.firmar(_desafio(mundo))))


def test_una_cuenta_desactivada_no_entra(mundo):
    equipo = _activar(mundo)
    mundo.ana.activo = False
    _rechazado(_entrar(mundo, equipo.firmar(_desafio(mundo))))


def test_cambiar_o_restablecer_la_contrasena_deja_sin_valor_la_huella(mundo):
    equipo = _activar(mundo)
    mundo.ana.clave_hash = hashear_clave(CLAVE)                 # hasta la misma clave: el hash es otro
    r = _entrar(mundo, equipo.firmar(_desafio(mundo)))
    assert r.status_code == 403 and "contraseña cambió" in r.json()["detail"]
    [llave] = mundo.web.get("/api/cuenta/llaves").json()["llaves"]
    assert llave["vigente"] is False
    # Volver a activarla la reemplaza: la que dejó de valer no se acumula.
    _activar(mundo, Equipo(b"llave-nueva"))
    assert [x.credencial_id for x in mundo.base.llaves] == [_b64(b"llave-nueva")]


def test_con_clave_temporal_no_se_entra(mundo):
    equipo = _activar(mundo)
    mundo.ana.debe_cambiar_clave = True
    assert _entrar(mundo, equipo.firmar(_desafio(mundo))).status_code == 403


def test_los_fallos_con_una_llave_bloquean_esa_llave_y_no_la_contrasena(mundo):
    equipo = _activar(mundo)
    for _ in range(li.FALLOS_POR_USUARIO[0]):
        _rechazado(_entrar(mundo, equipo.firmar(_desafio(mundo), origen="https://otro.test")))
    assert _entrar(mundo, equipo.firmar(_desafio(mundo))).status_code == 429
    li.antes_de_ingresar("testclient", "rquispe")               # escribir la clave sigue abierto


def test_pedir_desafios_sin_parar_tiene_limite(mundo):
    for _ in range(api.OPCIONES_POR_CONEXION[0]):
        assert mundo.web.post("/api/auth/llaves/opciones").status_code == 200
    assert mundo.web.post("/api/auth/llaves/opciones").status_code == 429


def test_basura_en_la_peticion_no_es_un_500(mundo):
    equipo = _activar(mundo)
    for campo in ("clientDataJSON", "authenticatorData", "signature", "userHandle"):
        credencial = equipo.firmar(_desafio(mundo))
        credencial["response"][campo] = "%%%á"
        assert _entrar(mundo, credencial).status_code in (401, 429)
        li.LIMITES.vaciar()
    credencial = Equipo().crear(_pedir(mundo).json())
    credencial["response"]["attestationObject"] = _b64(b"nada")
    assert _guardar(mundo, credencial).status_code == 422


# --- la lista y la configuración -----------------------------------------------------------------------------------
def test_cada_quien_ve_y_quita_solo_las_suyas(mundo):
    _activar(mundo)
    mundo.soy = mundo.beto
    assert mundo.web.get("/api/cuenta/llaves").json()["llaves"] == []
    assert mundo.web.delete("/api/cuenta/llaves/1").status_code == 404 and len(mundo.base.llaves) == 1


def test_sin_configurar_no_aparece_ni_responde(mundo, monkeypatch):
    assert mundo.web.get("/api/auth/llaves", params={"origen": ORIGEN}).json() == {"disponible": True}
    assert mundo.web.get("/api/auth/llaves", params={"origen": "http://127.0.0.1:5173"}).json() == {"disponible": False}
    monkeypatch.setattr(config, "qillqa_llaves_rp_id", "")
    assert mundo.web.get("/api/auth/llaves", params={"origen": ORIGEN}).json() == {"disponible": False}
    assert mundo.web.post("/api/auth/llaves/opciones").status_code == 409
    assert _pedir(mundo).status_code == 409
    assert mundo.web.get("/api/cuenta/llaves").json()["configurada"] is False


def test_sin_la_biblioteca_queda_apagado_y_no_caido(mundo, monkeypatch):
    monkeypatch.setattr(svc, "webauthn", None)
    assert mundo.web.get("/api/auth/llaves", params={"origen": ORIGEN}).json() == {"disponible": False}
    assert mundo.web.post("/api/auth/llaves/opciones").status_code == 409


def test_solo_cuentan_los_origenes_del_dominio_y_con_https(monkeypatch):
    monkeypatch.setattr(config, "qillqa_llaves_rp_id", DOMINIO)
    monkeypatch.setattr(config, "qillqa_llaves_origenes",
                        f"{ORIGEN}/, {ORIGEN}:8443, http://{DOMINIO}, https://otro.test, https://mal{DOMINIO}")
    assert svc.origenes() == [ORIGEN, f"{ORIGEN}:8443"]
    monkeypatch.setattr(config, "qillqa_llaves_rp_id", "localhost")
    monkeypatch.setattr(config, "qillqa_llaves_origenes", "http://localhost:5215")
    assert svc.origenes() == ["http://localhost:5215"]


def test_la_instancia_de_prueba_no_pisa_en_el_telefono_la_llave_de_produccion(monkeypatch):
    aqui = svc.identificador(7)
    assert aqui == svc.identificador(7) != svc.identificador(8)
    monkeypatch.setattr(config, "jwt_secret", "el de la instancia de prueba")
    assert svc.identificador(7) != aqui


def test_los_desafios_pendientes_no_crecen_sin_fin(monkeypatch):
    monkeypatch.setattr(svc, "MAX_DESAFIOS", 3)
    d = svc.Desafios()
    dados = [d.crear("ingreso") for _ in range(5)]
    assert [d.gastar(x, "ingreso") for x in dados] == [False, False, True, True, True]


def test_una_sesion_de_telegram_no_activa_la_huella():
    assert vedado_en_telegram("/api/cuenta/llaves", "POST") and vedado_en_telegram("/api/cuenta/llaves/opciones", "POST")
