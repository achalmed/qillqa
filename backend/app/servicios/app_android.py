"""backend/app/servicios/app_android.py — la versión de la app de Android (chaski) que el equipo descarga desde Qillqa
(2026-12-21, docs/decisiones.md §Instalar la app desde Qillqa). La sirven `GET /api/telefono/app` y `GET /api/telefono/app/apk`.

`chaski/scripts/publicar.sh` deja en la carpeta el APK firmado y, al final, `version.json`:
  {"version": "0.10.0", "codigo": 13, "archivo": "chaski-0.10.0.apk", "bytes": 1500000, "sha256": "…", "publicada": "2026-12-21",
   "android": 11, "novedades": ["…"]}
Qillqa solo la lee: publicar una versión no pide reiniciar ni tocar la base. Sin carpeta, o con un archivo que no cuadra con su
ficha (una copia a medias), no hay nada que descargar.
"""
from __future__ import annotations

import json
import os
import re
from pathlib import Path

TIPO = "application/vnd.android.package-archive"
_ARCHIVO = re.compile(r"chaski-[0-9]+(\.[0-9]+){1,3}\.apk")


def raiz() -> Path:
    """Dónde vive: APP_ANDROID_DIR o $XDG_DATA_HOME/qillqa/app-android (por omisión, ~/.local/share)."""
    propia = os.environ.get("APP_ANDROID_DIR")
    if propia:
        return Path(propia).expanduser()
    return Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local" / "share") / "qillqa" / "app-android"


def publicada() -> tuple[dict, Path] | None:
    """La ficha para la web y el APK, o None si no hay una versión entera que ofrecer."""
    try:
        f = json.loads((raiz() / "version.json").read_text(encoding="utf-8"))
        archivo, codigo, tamano = str(f["archivo"]), int(f["codigo"]), int(f["bytes"])
        if not _ARCHIVO.fullmatch(archivo) or codigo < 1:   # el nombre es parte de la ruta: nunca otra cosa
            return None
        apk = raiz() / archivo
        if apk.stat().st_size != tamano:
            return None
        ficha = {"version": str(f["version"]), "codigo": codigo, "bytes": tamano, "publicada": str(f.get("publicada") or ""),
                 "android": int(f.get("android") or 0), "novedades": [str(x) for x in f.get("novedades") or []][:12]}
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return None
    return ficha, apk
