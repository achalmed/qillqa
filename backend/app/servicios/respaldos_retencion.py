"""backend/app/servicios/respaldos_retencion.py — QUÉ RESPALDOS SE GUARDAN (2026-11-23, Edison: «cuántos diarios, semanales y
mensuales»). Solo la biblioteca estándar: lo corre también el programador (`respaldo-qillqa.service`, con `python3` del
sistema y sin el entorno de la API) después de cada respaldo, si la política se aplicó desde Administración.

La política vive en `$QILLQA_OPERACIONES/respaldos.json` (junto al .env, nada de la entidad en el repo):

    {"hora": "03:00", "frecuencia": "diaria" | "cada_12_horas" | "semanal" | "apagada",
     "diarios": 14, "semanales": 8, "mensuales": 6}

Se guarda, de los respaldos de la carpeta (`AAAA-MM-DD_HHMM[_etiqueta]` o un archivo suelto con esa fecha):
- el más reciente, siempre (y el más reciente VERIFICADO, si se sabe cuál);
- el último de cada uno de los `diarios` días más recientes que tienen respaldo;
- el último de cada una de las `semanales` semanas (ISO) más recientes;
- el último de cada uno de los `mensuales` meses más recientes;
- los guardados a mano con su etiqueta («_antes-…»), mientras estén dentro de los `diarios` días.
Lo demás es lo que «sobra». Lo que no tiene fecha en el nombre no se toca nunca.

    python3 respaldos_retencion.py --raiz <carpeta> --politica <respaldos.json>            # simula: lista lo que sobra
    python3 respaldos_retencion.py --raiz <carpeta> --politica <respaldos.json> --aplicar  # lo borra
"""
from __future__ import annotations

import argparse
import json
import re
import shutil
import sys
from datetime import datetime
from pathlib import Path

POLITICA_DE_FABRICA = {"hora": "03:00", "frecuencia": "diaria", "diarios": 14, "semanales": 8, "mensuales": 6}
FRECUENCIAS = ("diaria", "cada_12_horas", "semanal", "apagada")
_NOMBRE = re.compile(r"^(\d{4})-(\d{2})-(\d{2})(?:_(\d{2})(\d{2}))?(?:[_-](.+?))?(?:\.sql\.gz|\.sql)?$")


def fecha_de(nombre: str) -> datetime | None:
    """La fecha de un respaldo por su nombre («2026-11-21_0746», «2026-11-12_antes-retirar-externos», «2026-10-28_1239_x.sql.gz»)
    o None (pura). Sin hora, las 00:00."""
    m = _NOMBRE.match(nombre)
    if not m:
        return None
    a, mes, d, h, mi = m.group(1, 2, 3, 4, 5)
    try:
        return datetime(int(a), int(mes), int(d), int(h or 0), int(mi or 0))
    except ValueError:
        return None


def etiqueta_de(nombre: str) -> str:
    """«antes-retirar-externos» de «2026-11-12_antes-retirar-externos»; "" si es uno programado (pura)."""
    m = _NOMBRE.match(nombre)
    return (m.group(6) or "") if m else ""


def politica_limpia(valor: dict | None) -> dict:
    """La política con su forma completa y en rango (pura): lo que falta o no vale, el de fábrica."""
    v = dict(valor or {}) if isinstance(valor, dict) else {}
    hora = str(v.get("hora") or "")
    if not re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", hora):
        hora = POLITICA_DE_FABRICA["hora"]
    frecuencia = v.get("frecuencia") if v.get("frecuencia") in FRECUENCIAS else POLITICA_DE_FABRICA["frecuencia"]

    def numero(clave: str, maximo: int) -> int:
        try:
            return max(0, min(maximo, int(v.get(clave, POLITICA_DE_FABRICA[clave]))))
        except (TypeError, ValueError):
            return POLITICA_DE_FABRICA[clave]
    return {"hora": hora, "frecuencia": frecuencia, "diarios": numero("diarios", 90), "semanales": numero("semanales", 52),
            "mensuales": numero("mensuales", 36)}


def a_conservar(nombres: list[str], politica: dict, verificados: set[str] | None = None) -> set[str]:
    """Los nombres que la política guarda (pura). El más reciente y el más reciente verificado, siempre."""
    p = politica_limpia(politica)
    con_fecha = sorted(((f, n) for n in nombres if (f := fecha_de(n)) is not None), reverse=True)
    if not con_fecha:
        return set()
    guardar = {con_fecha[0][1]}
    ok = [n for _f, n in con_fecha if n in (verificados or set())]
    if ok:
        guardar.add(ok[0])
    # Lo que alguien guardó a mano antes de un cambio («antes-…») se queda mientras está dentro de los días que se guardan.
    from datetime import timedelta

    limite = con_fecha[0][0] - timedelta(days=p["diarios"])
    guardar |= {n for f, n in con_fecha if etiqueta_de(n) and f > limite}
    for clave, cuantos in ((lambda f: f.date(), p["diarios"]), (lambda f: tuple(f.isocalendar())[:2], p["semanales"]),
                           (lambda f: (f.year, f.month), p["mensuales"])):
        vistos: list = []
        for f, n in con_fecha:   # del más nuevo al más viejo: el primero de cada periodo es su último respaldo
            k = clave(f)
            if k in vistos:
                continue
            if len(vistos) >= cuantos:
                break
            vistos.append(k)
            guardar.add(n)
    return guardar


def sobran(nombres: list[str], politica: dict, verificados: set[str] | None = None) -> list[str]:
    """Los que la política no guarda, del más viejo al más nuevo (pura). Lo que no tiene fecha nunca sobra."""
    guardar = a_conservar(nombres, politica, verificados)
    return sorted((n for n in nombres if fecha_de(n) is not None and n not in guardar), key=lambda n: fecha_de(n))


def calendario(politica: dict) -> str | None:
    """El `OnCalendar` de systemd de la política, o None si está apagada (pura)."""
    p = politica_limpia(politica)
    h, m = p["hora"].split(":")
    if p["frecuencia"] == "apagada":
        return None
    if p["frecuencia"] == "cada_12_horas":
        return f"*-*-* {int(h) % 12:02d},{int(h) % 12 + 12:02d}:{m}:00"
    if p["frecuencia"] == "semanal":
        return f"Sun *-*-* {h}:{m}:00"
    return f"*-*-* {h}:{m}:00"


def leer_politica(ruta: Path) -> dict:
    try:
        return politica_limpia(json.loads(ruta.read_text(encoding="utf-8")))
    except (OSError, ValueError):
        return politica_limpia({})


def _principal(argv: list[str]) -> int:
    a = argparse.ArgumentParser(description="Rotación de los respaldos de Qillqa por su política.")
    a.add_argument("--raiz", required=True)
    a.add_argument("--politica", required=True)
    a.add_argument("--aplicar", action="store_true")
    o = a.parse_args(argv)
    raiz = Path(o.raiz)
    if not raiz.is_dir():
        print(f"[error] {raiz} no existe (¿el SSD no está montado?): no se rota nada.", file=sys.stderr)
        return 1
    nombres = [p.name for p in raiz.iterdir()]
    # El más reciente COMPLETO (con sus sumas) se guarda siempre, aunque después haya uno a medias.
    completos = [n for n in nombres if fecha_de(n) and (raiz / n / "SHA256SUMS").is_file()]
    ultimo = max(completos, key=lambda n: fecha_de(n)) if completos else None
    lista = sobran(nombres, leer_politica(Path(o.politica)), {ultimo} if ultimo else set())
    for n in lista:
        print(("Borrado: " if o.aplicar else "Sobra: ") + n)
        if o.aplicar:
            p = raiz / n
            shutil.rmtree(p) if p.is_dir() else p.unlink()
    print(f"{len(lista)} respaldo(s) {'borrados' if o.aplicar else 'sobran (simulación: nada se borró)'}.")
    return 0


if __name__ == "__main__":
    sys.exit(_principal(sys.argv[1:]))
