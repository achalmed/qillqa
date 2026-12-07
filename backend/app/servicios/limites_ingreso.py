"""Límites de intentos del ingreso y de «¿Olvidaste tu contraseña?» (auditoría AD-01 y AD-02, 2026-11-14).

Los dos son públicos por el enlace de la entidad: sin límite, cualquiera probaba claves sin pausa (la inicial es el
DNI, 10⁸ combinaciones, y el usuario se deduce del nombre) y llenaba el panel del administrador de solicitudes.

- Ingreso: se cuentan solo los FALLOS. Cinco por conexión y usuario en 15 minutos, y treinta por conexión con
  cualquier usuario; pasado el límite, 429 con `Retry-After` antes de mirar la clave (así no se distingue un
  acierto durante el bloqueo). No se cuenta por usuario solo: desde internet, cualquiera dejaría fuera a la
  persona escribiendo su usuario mal adrede.
- Olvidé mi clave: cinco avisos por conexión en una hora.

La conexión es la IP real tras el proxy de la web y el Funnel, con la misma regla que la Mesa de Partes virtual
(`ip_real` de `punku/mesa_virtual.py`; el núcleo no importa de un módulo por dentro, `tests/test_fronteras.py`), y
las ventanas viven en memoria: la API corre en un solo proceso y un reinicio las vacía.
"""

from __future__ import annotations

import ipaddress
import logging
import time
from collections import deque

from fastapi import HTTPException, Request, status

log = logging.getLogger(__name__)


def _ip(texto: str):
    try:
        ip = ipaddress.ip_address((texto or "").strip().strip("[]"))
    except ValueError:
        return None
    return ip.ipv4_mapped or ip if isinstance(ip, ipaddress.IPv6Address) else ip   # «::ffff:1.2.3.4» → 1.2.3.4


def ip_real(par: str, reenviado: str = "") -> str:
    """La API escucha solo en 127.0.0.1: le llega todo por el proxy de la web (que añade `X-Forwarded-For`) y, desde
    internet, también por el Funnel. Solo si el par inmediato es local se cree a la cabecera, leída de DERECHA a
    izquierda saltando los saltos locales: lo que un cliente escriba a la izquierda no sirve para disfrazarse."""
    p = _ip(par)
    if p is None or not p.is_loopback:
        return str(p) if p else (par or "")
    for parte in reversed([x for x in (reenviado or "").split(",") if x.strip()]):
        ip = _ip(parte)
        if ip is None:
            break
        if not ip.is_loopback:
            return str(ip)
    return str(p)


class Ventanas:
    """Ventanas deslizantes en memoria; con demasiadas claves suelta las que llevan un día quietas, y si no basta,
    la mitad más vieja (un atacante con muchas conexiones no agota la memoria)."""

    def __init__(self, maximo_claves: int = 20000):
        self._marcas: dict[str, deque] = {}
        self._maximo = maximo_claves

    def _cola(self, clave: str, ventana: float, t: float) -> deque:
        cola = self._marcas.get(clave)
        if cola is None:
            if len(self._marcas) >= self._maximo:
                self._podar(t)
            cola = self._marcas.setdefault(clave, deque())
        while cola and t - cola[0] > ventana:
            cola.popleft()
        return cola

    def restantes(self, clave: str, maximo: int, ventana: float) -> int:
        return max(0, maximo - len(self._cola(clave, ventana, time.monotonic())))

    def permitir(self, clave: str, maximo: int, ventana: float) -> bool:
        """Cuenta el intento solo si cabe."""
        t = time.monotonic()
        cola = self._cola(clave, ventana, t)
        if len(cola) >= maximo:
            return False
        cola.append(t)
        return True

    def _podar(self, t: float) -> None:
        for k in [k for k, c in self._marcas.items() if not c or t - c[-1] > 86400]:
            del self._marcas[k]
        if len(self._marcas) >= self._maximo:
            for k in sorted(self._marcas, key=lambda k: self._marcas[k][-1] if self._marcas[k] else 0)[: self._maximo // 2]:
                del self._marcas[k]

    def vaciar(self) -> None:
        self._marcas.clear()


LIMITES = Ventanas()
FALLOS_POR_USUARIO = (5, 900.0)      # por conexión y usuario, en 15 minutos
FALLOS_POR_CONEXION = (30, 900.0)    # por conexión, con cualquier usuario
AVISOS_DE_CLAVE = (5, 3600.0)        # «¿Olvidaste tu contraseña?», por conexión y hora
DEMASIADOS = "Demasiados intentos desde esta conexión. Espere unos minutos y vuelva a intentarlo."


def conexion(peticion: Request) -> str:
    return ip_real(peticion.client.host if peticion.client else "", peticion.headers.get("x-forwarded-for", ""))


def _demasiados(segundos: float) -> HTTPException:
    return HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, DEMASIADOS, headers={"Retry-After": str(int(segundos))})


def _claves(ip: str, usuario: str) -> tuple[tuple[str, tuple[int, float]], ...]:
    return ((f"ingreso:{ip}:{usuario[:120]}", FALLOS_POR_USUARIO), (f"ingreso:{ip}", FALLOS_POR_CONEXION))


def antes_de_ingresar(ip: str, usuario: str) -> None:
    """429 si la conexión ya agotó sus fallos (con ese usuario o con todos)."""
    for clave, (maximo, ventana) in _claves(ip, usuario):
        if LIMITES.restantes(clave, maximo, ventana) <= 0:
            log.warning("Ingreso bloqueado por intentos: %s", clave)
            raise _demasiados(ventana)


def ingreso_fallido(ip: str, usuario: str) -> None:
    for clave, (maximo, ventana) in _claves(ip, usuario):
        LIMITES.permitir(clave, maximo, ventana)


def aviso_de_clave(ip: str) -> None:
    """Cuenta un «¿Olvidaste tu contraseña?»; 429 pasado el límite."""
    maximo, ventana = AVISOS_DE_CLAVE
    if not LIMITES.permitir(f"olvide:{ip}", maximo, ventana):
        raise _demasiados(ventana)
