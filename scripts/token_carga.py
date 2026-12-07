#!/usr/bin/env python3
"""El TOKEN PARA CARGAS de los scripts del Directorio (2026-10-28; docs/manual-de-uso.md §Token para cargas).

Un administrador lo genera en Administración → Integraciones y lo guarda UNA vez con este script; desde ahí,
cada cargador lo lee solo y no pide usuario ni clave hasta que vence (8 horas por omisión, 24 como mucho).

    python3 scripts/token_carga.py guardar    # pega el token (no se ve ni queda en el historial) → archivo 600
    python3 scripts/token_carga.py estado     # cuánto le queda y si la API lo acepta
    python3 scripts/token_carga.py olvidar    # borra el archivo

Dónde se busca, en orden: la variable `QILLQA_TOKEN`; el archivo `QILLQA_TOKEN_ARCHIVO`, o por omisión
`$QILLQA_OPERACIONES/token-carga` (core/env.py; fuera de todo repo). Si nada de eso hay y está `QILLQA_CLAVE`,
inicia sesión como antes. Un archivo vencido se borra solo; uno con permisos abiertos se rechaza.

En un cargador (de este repo o del despacho):

    sys.path.insert(0, "<raíz de qillqa>/scripts"); import token_carga
    tok = token_carga.token(BASE)     # cabecera: Authorization: Bearer <tok>
"""
from __future__ import annotations

import base64
import getpass
import importlib.util
import json
import os
import stat
import sys
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

AUDIENCIA = "qillqa-carga"   # la de backend/app/seguridad.py::AUDIENCIA_CARGA


def _core_env():
    d = Path(__file__).resolve().parent
    while d != d.parent and not (d / "core" / "env.py").exists():
        d = d.parent
    if not (d / "core" / "env.py").exists():
        return None
    spec = importlib.util.spec_from_file_location("core_env", d / "core" / "env.py")
    modulo = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modulo)
    return modulo


def archivo() -> Path:
    if os.environ.get("QILLQA_TOKEN_ARCHIVO"):
        return Path(os.environ["QILLQA_TOKEN_ARCHIVO"])
    operaciones = os.environ.get("QILLQA_OPERACIONES") or getattr(_core_env(), "QILLQA_OPERACIONES", None)
    if not operaciones:
        raise SystemExit("No sé dónde guardar el token: defina QILLQA_OPERACIONES o QILLQA_TOKEN_ARCHIVO.")
    return Path(operaciones) / "token-carga"


def carga(token: str) -> dict:
    """Lo que dice el token, SIN verificar la firma (eso lo hace la API): para saber cuándo vence."""
    try:
        medio = token.split(".")[1]
        return json.loads(base64.urlsafe_b64decode(medio + "=" * (-len(medio) % 4)))
    except (IndexError, ValueError):
        raise SystemExit("Eso no es un token de carga: cópielo otra vez de Administración → Integraciones.")


def vence(token: str) -> datetime:
    return datetime.fromtimestamp(int(carga(token).get("exp", 0)), timezone.utc)


def _del_archivo(ruta: Path) -> str | None:
    if not ruta.exists():
        return None
    modo = ruta.stat()
    if modo.st_uid != os.getuid() or stat.S_IMODE(modo.st_mode) & 0o077:
        raise SystemExit(f"{ruta} lo pueden leer otros: chmod 600 o bórrelo y guárdelo otra vez.")
    token = ruta.read_text().strip()
    if vence(token) <= datetime.now(timezone.utc):
        ruta.unlink()
        raise SystemExit("El token de carga venció (se borró). Genere otro en Administración → Integraciones "
                         "y guárdelo con: python3 scripts/token_carga.py guardar")
    return token


def _pedir(base: str, metodo: str, ruta: str, cuerpo: dict | None = None, token: str = "") -> dict:
    peticion = urllib.request.Request(base + ruta, method=metodo,
                                      data=json.dumps(cuerpo).encode() if cuerpo is not None else None)
    peticion.add_header("Content-Type", "application/json")
    if token:
        peticion.add_header("Authorization", f"Bearer {token}")
    with urllib.request.urlopen(peticion, timeout=30) as r:
        return json.load(r)


def token(base: str = "") -> str:
    """El token con que el cargador llama a /api/directorio. Si no hay token de carga pero sí `QILLQA_CLAVE`,
    el de una sesión (el camino de antes, para no romper a nadie)."""
    if os.environ.get("QILLQA_TOKEN"):
        return os.environ["QILLQA_TOKEN"].strip()
    guardado = _del_archivo(archivo())
    if guardado:
        return guardado
    if os.environ.get("QILLQA_CLAVE"):
        base = base or os.environ.get("QILLQA_BASE", "http://127.0.0.1:8000")
        return _pedir(base, "POST", "/api/auth/login",
                      {"usuario": os.environ.get("QILLQA_USUARIO", "admin"), "clave": os.environ["QILLQA_CLAVE"]})["token"]
    raise SystemExit("Falta el token de carga: genérelo en Administración → Integraciones → Token para cargas "
                     "y guárdelo con: python3 scripts/token_carga.py guardar")


def guardar() -> None:
    valor = getpass.getpass("Pegue el token (no se ve): ").strip()
    if carga(valor).get("aud") != AUDIENCIA:
        raise SystemExit("Eso no es un token de carga (¿copió el de su sesión?).")
    if vence(valor) <= datetime.now(timezone.utc):
        raise SystemExit("Ese token ya venció: genere otro.")
    ruta = archivo()
    ruta.parent.mkdir(parents=True, exist_ok=True)
    if ruta.exists():
        ruta.unlink()
    descriptor = os.open(ruta, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(descriptor, "w") as f:
        f.write(valor + "\n")
    print(f"Guardado en {ruta} (600). Vence {vence(valor).astimezone():%d/%m %H:%M}.")


def estado(base: str) -> None:
    ruta = archivo()
    valor = os.environ.get("QILLQA_TOKEN", "").strip() or _del_archivo(ruta)
    if not valor:
        print(f"No hay token guardado ({ruta}).")
        return
    queda = vence(valor) - datetime.now(timezone.utc)
    print(f"Vence {vence(valor).astimezone():%d/%m %H:%M} (quedan {queda.seconds // 3600} h {queda.seconds % 3600 // 60} min).")
    try:
        _pedir(base, "GET", "/api/directorio/estado", token=valor)
        print("La API lo acepta.")
    except urllib.error.HTTPError as e:
        print(f"La API lo rechaza ({e.code}): {json.load(e).get('detail', '')}")
    except urllib.error.URLError as e:
        print(f"No se pudo preguntar a la API ({base}): {e.reason}")


def main(argv: list[str]) -> None:
    orden = argv[1] if len(argv) > 1 else "estado"
    base = os.environ.get("QILLQA_BASE", "http://127.0.0.1:8000")
    if orden == "guardar":
        guardar()
    elif orden == "estado":
        estado(base)
    elif orden == "olvidar":
        ruta = archivo()
        ruta.unlink(missing_ok=True)
        print(f"Borrado {ruta}.")
    else:
        raise SystemExit(__doc__)


if __name__ == "__main__":
    main(sys.argv)
