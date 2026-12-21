"""backend/app/servicios/llaves_acceso.py — entrar con la huella: llaves de acceso WebAuthn (2026-12-21, fase 13 M1.5).

La criptografía es de la biblioteca `webauthn` (Duo Labs); aquí viven la configuración, los desafíos y qué se exige.

- El dominio (`rp_id`) y los orígenes salen del entorno (QILLQA_LLAVES_RP_ID, QILLQA_LLAVES_ORIGENES). Sin dominio, o
  sin la biblioteca instalada, todo esto queda apagado y Qillqa funciona igual: la contraseña no depende de ello.
- Un desafío sirve UNA vez y caduca. Vive en memoria, como los límites del ingreso (la API corre en un solo proceso):
  un reinicio solo obliga a tocar el botón otra vez.
- Se exige que el equipo haya verificado a la persona (huella, rostro o su PIN), no solo que alguien lo tocara.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import logging
import secrets
import time
from dataclasses import dataclass
from urllib.parse import urlsplit

from app.config import config
from app.modelos import Usuario
from app.modelos_llaves import LlaveAcceso
from app.seguridad import huella_clave

try:
    import webauthn
    from webauthn.helpers import base64url_to_bytes, bytes_to_base64url, options_to_json, parse_client_data_json
    from webauthn.helpers.exceptions import WebAuthnException
    from webauthn.helpers.structs import (AuthenticatorAttachment, AuthenticatorSelectionCriteria,
                                          PublicKeyCredentialDescriptor, ResidentKeyRequirement,
                                          UserVerificationRequirement)
except ImportError:      # el entorno de producción aún sin `pip install -r requirements.txt`: apagado, no caído
    webauthn = None

log = logging.getLogger("qillqa.llaves")

SEGUNDOS_DESAFIO = 180           # de tocar el botón a poner el dedo
MAX_DESAFIOS = 5000              # pendientes a la vez: con más, se suelta el más viejo
MAX_LLAVES = 10                  # por persona


class LlaveRechazada(Exception):
    """La respuesta del equipo no vale. Su texto es para el registro, nunca para la pantalla del ingreso."""


# --- configuración -------------------------------------------------------------------------------------------------
def rp_id() -> str:
    return config.qillqa_llaves_rp_id.strip().lower()


def origenes() -> list[str]:
    """Las direcciones desde las que se acepta una llave. Sin QILLQA_LLAVES_ORIGENES, la https del dominio. Las que no
    son del dominio, o no son https (salvo `localhost`, para las pruebas), no cuentan: el navegador tampoco las admite."""
    dominio = rp_id()
    if not dominio:
        return []
    validos = []
    for origen in (config.qillqa_llaves_origenes or f"https://{dominio}").split(","):
        partes = urlsplit(origen.strip().rstrip("/").lower())
        host = partes.hostname or ""
        if (host == dominio or host.endswith(f".{dominio}")) and (partes.scheme == "https" or host == "localhost"):
            validos.append(f"{partes.scheme}://{partes.netloc}")
    return validos


def configurada() -> bool:
    return webauthn is not None and bool(origenes())


def disponible_en(origen: str) -> bool:
    return configurada() and origen.strip().lower() in origenes()


# --- desafíos ------------------------------------------------------------------------------------------------------
class Desafios:
    """Los desafíos pendientes: para qué se dio cada uno («registro» o «ingreso»), a quién y hasta cuándo."""

    def __init__(self) -> None:
        self._pendientes: dict[bytes, tuple[str, int | None, float]] = {}

    def crear(self, para: str, usuario_id: int | None = None) -> bytes:
        ahora = time.monotonic()
        # El diccionario guarda el orden de llegada y todos duran lo mismo: los vencidos están al principio.
        while self._pendientes:
            primero = next(iter(self._pendientes))
            if self._pendientes[primero][2] > ahora and len(self._pendientes) < MAX_DESAFIOS:
                break
            del self._pendientes[primero]
        desafio = secrets.token_bytes(32)
        self._pendientes[desafio] = (para, usuario_id, ahora + SEGUNDOS_DESAFIO)
        return desafio

    def gastar(self, desafio: bytes, para: str, usuario_id: int | None = None) -> bool:
        """Si el desafío vale para eso y para esa persona. Acierte o no, deja de existir."""
        dado = self._pendientes.pop(desafio, None)
        return dado is not None and dado[:2] == (para, usuario_id) and dado[2] > time.monotonic()

    def vaciar(self) -> None:
        self._pendientes.clear()


DESAFIOS = Desafios()


def _desafio_de(credencial: dict) -> bytes:
    """El desafío que firmó el equipo (viaja dentro de `clientDataJSON`)."""
    try:
        return parse_client_data_json(base64url_to_bytes(credencial["response"]["clientDataJSON"])).challenge
    except (WebAuthnException, ValueError, KeyError, TypeError) as e:
        raise LlaveRechazada(f"clientDataJSON ilegible: {e}") from e


# --- de quién es ---------------------------------------------------------------------------------------------------
def identificador(usuario_id: int) -> bytes:
    """El identificador de la persona que se guarda en su equipo. Opaco (la norma pide que no diga quién es) y distinto
    en cada instancia: la de prueba comparte dominio con producción y, con el mismo, activar la huella allá pisaría en
    el teléfono la de aquí."""
    return hmac.new(config.jwt_secret.encode(), f"llave:{usuario_id}".encode(), hashlib.sha256).digest()


def vigente(llave: LlaveAcceso, usuario: Usuario) -> bool:
    """Si la llave se activó con la contraseña que la cuenta tiene hoy."""
    return hmac.compare_digest(llave.cv, huella_clave(usuario))


# --- registro ------------------------------------------------------------------------------------------------------
@dataclass
class LlaveNueva:
    credencial_id: str
    clave_publica: bytes
    firmas: int
    respaldada: bool


def opciones_de_registro(usuario: Usuario, ya_activas: list[str]) -> dict:
    """Lo que el navegador necesita para crear una llave en ESTE equipo, que se encuentre sola al entrar (sin escribir
    el usuario). `ya_activas`: las suyas vigentes, para no crear dos en el mismo equipo."""
    return json.loads(options_to_json(webauthn.generate_registration_options(
        rp_id=rp_id(), rp_name=config.nombre_sistema,
        user_id=identificador(usuario.id), user_name=usuario.nombre_usuario, user_display_name=usuario.nombre_completo,
        challenge=DESAFIOS.crear("registro", usuario.id), timeout=SEGUNDOS_DESAFIO * 1000,
        authenticator_selection=AuthenticatorSelectionCriteria(
            authenticator_attachment=AuthenticatorAttachment.PLATFORM,
            resident_key=ResidentKeyRequirement.REQUIRED,
            user_verification=UserVerificationRequirement.REQUIRED),
        exclude_credentials=[PublicKeyCredentialDescriptor(id=base64url_to_bytes(c)) for c in ya_activas],
    )))


def comprobar_registro(usuario: Usuario, credencial: dict) -> LlaveNueva:
    desafio = _desafio_de(credencial)
    if not DESAFIOS.gastar(desafio, "registro", usuario.id):
        raise LlaveRechazada("el desafío venció, ya se usó o es de otra cuenta")
    try:
        v = webauthn.verify_registration_response(
            credential=credencial, expected_challenge=desafio, expected_rp_id=rp_id(), expected_origin=origenes(),
            require_user_verification=True)
    except (WebAuthnException, ValueError, KeyError, TypeError) as e:
        raise LlaveRechazada(str(e)) from e
    return LlaveNueva(credencial_id=bytes_to_base64url(v.credential_id), clave_publica=v.credential_public_key,
                      firmas=v.sign_count, respaldada=v.credential_backed_up)


# --- ingreso -------------------------------------------------------------------------------------------------------
def opciones_de_ingreso() -> dict:
    """Sin lista de llaves: el equipo ofrece las que tiene, y nadie averigua qué cuentas la usan."""
    return json.loads(options_to_json(webauthn.generate_authentication_options(
        rp_id=rp_id(), challenge=DESAFIOS.crear("ingreso"), timeout=SEGUNDOS_DESAFIO * 1000,
        user_verification=UserVerificationRequirement.REQUIRED)))


def gastar_desafio_de_ingreso(credencial: dict) -> bytes:
    """Aparte de `comprobar_ingreso` para gastarlo también cuando la llave no existe."""
    desafio = _desafio_de(credencial)
    if not DESAFIOS.gastar(desafio, "ingreso"):
        raise LlaveRechazada("el desafío venció o ya se usó")
    return desafio


def comprobar_ingreso(llave: LlaveAcceso, credencial: dict, desafio: bytes) -> None:
    """Comprueba la firma y pone al día el contador de `llave`; `LlaveRechazada` si algo no cuadra."""
    try:
        quien = base64url_to_bytes(credencial["response"].get("userHandle") or "")
        if not hmac.compare_digest(quien, identificador(llave.usuario_id)):
            raise LlaveRechazada("la llave dice ser de otra cuenta")
        v = webauthn.verify_authentication_response(
            credential=credencial, expected_challenge=desafio, expected_rp_id=rp_id(), expected_origin=origenes(),
            credential_public_key=llave.clave_publica, credential_current_sign_count=llave.firmas,
            require_user_verification=True)
    except (WebAuthnException, ValueError, KeyError, TypeError) as e:
        raise LlaveRechazada(str(e)) from e
    llave.firmas, llave.respaldada = v.new_sign_count, v.credential_backed_up
