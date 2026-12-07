#!/usr/bin/env python3
"""Repara los teléfonos del Directorio que entraron pegados o que no son un número (2026-10-27).

Uso (con DATABASE_URL en el entorno, como la API; `source entorno.sh && qillqa_cargar_env` lo pone):
    backend/.venv/bin/python scripts/reparar_celulares.py              # simula: muestra cada cambio, no escribe
    backend/.venv/bin/python scripts/reparar_celulares.py --aplicar    # escribe y deja el registro para deshacer
    backend/.venv/bin/python scripts/reparar_celulares.py --deshacer <registro.json>

Qué hace: en cada persona, los tres teléfonos (`celular`, `celular2`, `telefono`). Un anexo escrito dentro del teléfono
(«(01) 311-7777 anexo 7400, 7401», «anexo 3702») pasa al campo `anexo`. Uno con más de 15 dígitos que se
parte limpio en celulares peruanos (`contactos.partir_numeros`: «987111222955444333» → 987111222 y 955444333) se
reparte: el primero se queda en su campo y los demás van a los campos que estén vacíos (otro celular, teléfono); lo
que no cabe se anota en `notas` («Otros números: …») para no perder nada. Lo que no se parte limpio, o tiene menos de
6 dígitos, se lista y NO se toca: se corrige a mano desde la ficha (el formulario ya no deja guardar un número así).
Idempotente. Antes de aplicar en producción: `./respaldar.sh` y la simulación leída. El registro para deshacer va a
`$RESPALDOS_DIR/qillqa/` si existe la variable, si no a `XDG_STATE_HOME/qillqa`, nunca dentro del repo (N 3.13).
"""

from __future__ import annotations

import asyncio
import json
import os
import sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

from sqlalchemy import select  # noqa: E402

from app.db import SesionAsincrona  # noqa: E402
from app.modelos import Persona  # noqa: E402
from app.servicios import contactos  # noqa: E402

CAMPOS = ("celular", "celular2", "telefono", "anexo", "notas")


def carpeta_registro() -> Path:
    base = os.environ.get("RESPALDOS_DIR")
    carpeta = Path(base) / "qillqa" if base else Path(os.environ.get("XDG_STATE_HOME") or Path.home() / ".local/state") / "qillqa"
    carpeta.mkdir(parents=True, exist_ok=True)
    return carpeta


def reparar(p: Persona) -> dict | None:
    """Los valores nuevos de la persona, o None si no hay nada que cambiar. Lo que no se puede reparar queda igual."""
    nuevos = {c: getattr(p, c) or "" for c in CAMPOS}
    sueltos: list[str] = []
    # Un anexo escrito dentro del teléfono («(01) 311-7777 anexo 7400», «anexo 3702») va a su campo.
    telefono, anexo = contactos.partir_anexo(nuevos["telefono"])
    if anexo:
        nuevos["telefono"] = telefono
        nuevos["anexo"] = nuevos["anexo"] or anexo[:20]
        if nuevos["anexo"] != anexo[:20] and nuevos["anexo"] != anexo:
            sueltos.append(f"anexo {anexo}")
    for campo in ("celular", "celular2", "telefono"):
        valor = nuevos[campo]
        if len(contactos.digitos(valor)) <= 15:
            continue
        partes = contactos.partir_numeros(valor)
        if not partes:
            continue
        nuevos[campo] = partes[0]
        sueltos.extend(partes[1:])
    for n in list(sueltos):
        destino = next((c for c in ("celular2", "telefono") if not nuevos[c]), None)
        if destino is None:
            break
        nuevos[destino] = n
        sueltos.remove(n)
    if sueltos:
        aviso = f"Otros números: {', '.join(sueltos)}"
        if aviso not in nuevos["notas"]:
            nuevos["notas"] = f"{nuevos['notas']}\n{aviso}".strip()
    return nuevos if any(nuevos[c] != (getattr(p, c) or "") for c in CAMPOS) else None


def irreparable(valores: dict) -> list[str]:
    """Los teléfonos que, aun después de repartir, no son un número (se corrigen a mano)."""
    malos = []
    for campo in ("celular", "celular2", "telefono"):
        try:
            contactos.validar_telefono(valores.get(campo) or "", campo)
        except ValueError as e:
            malos.append(f"{campo}: {e}")
    return malos


async def correr(aplicar: bool) -> int:
    print(f"== Teléfonos del Directorio {'(APLICA)' if aplicar else '(simulación)'} ==")
    deshacer: list[dict] = []
    reparados = 0
    pendientes: list[str] = []
    async with SesionAsincrona() as sesion:
        personas = (await sesion.execute(select(Persona).order_by(Persona.id))).scalars().all()
        for p in personas:
            nuevos = reparar(p)
            if nuevos:
                reparados += 1
                print(f"  ~ {p.nombre} (id {p.id}): " + " · ".join(f"{c} «{getattr(p, c) or ''}» → «{nuevos[c]}»" for c in CAMPOS if nuevos[c] != (getattr(p, c) or "")))
                if aplicar:
                    deshacer.append({"id": p.id, **{c: getattr(p, c) or "" for c in CAMPOS}})
                    for c in CAMPOS:
                        setattr(p, c, nuevos[c])
            for m in irreparable(nuevos or {c: getattr(p, c) or "" for c in CAMPOS}):
                pendientes.append(f"{p.nombre} (id {p.id}) · {m}")
        if aplicar and deshacer:
            registro = carpeta_registro() / f"deshacer-celulares-{datetime.now():%Y%m%d-%H%M%S}.json"
            registro.write_text(json.dumps(deshacer, ensure_ascii=False, indent=1), encoding="utf-8")
            await sesion.commit()
            print(f"\nRegistro para deshacer: {registro}")
    for m in pendientes:
        print(f"  ? a mano: {m}")
    print(f"\n== {'Hecho' if aplicar else 'Plan'}: {len(personas)} personas revisadas, {reparados} reparadas, {len(pendientes)} para corregir a mano. ==")
    return 0


async def deshacer(registro: Path) -> int:
    n = 0
    async with SesionAsincrona() as sesion:
        for fila in json.loads(registro.read_text(encoding="utf-8")):
            p = await sesion.get(Persona, fila["id"])
            if p is not None:
                for c in CAMPOS:
                    setattr(p, c, fila.get(c, ""))
                n += 1
        await sesion.commit()
    print(f"Deshecho: {n} fila(s) restauradas desde {registro}")
    return 0


if __name__ == "__main__":
    if "--deshacer" in sys.argv:
        sys.exit(asyncio.run(deshacer(Path(sys.argv[sys.argv.index("--deshacer") + 1]))))
    sys.exit(asyncio.run(correr("--aplicar" in sys.argv)))
