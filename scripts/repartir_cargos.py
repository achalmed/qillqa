#!/usr/bin/env python3
"""Reparte el cargo de cada contacto entre la institución y la organización (2026-10-27).

Uso (con DATABASE_URL en el entorno, como la API; `source entorno.sh && qillqa_cargar_env` lo pone):
    backend/.venv/bin/python scripts/repartir_cargos.py              # simula: muestra cada cambio, no escribe
    backend/.venv/bin/python scripts/repartir_cargos.py --aplicar    # escribe y deja el registro para deshacer
    backend/.venv/bin/python scripts/repartir_cargos.py --deshacer <registro.json>

Qué hace (Edison: «en la institución puede tener un cargo y en la organización otro; cada cargo donde debe estar»):
hasta hoy había un solo `cargo`, y en quien tiene organización solía ser el del sindicato o el frente. Cada persona con
organización escrita y sin cargo en la organización todavía:
  · sin institución, o con una institución que es la misma organización (tipo «organizacion», o el mismo nombre o
    siglas): el cargo pasa entero a la organización, sea el que sea;
  · con una institución distinta (la DIRESA de un sindicato de la DIRESA): el cargo pasa a la organización solo si es
    claramente de ella (`ROL_DE_ORGANIZACION`: secretario, presidente, tesorero, vocal, delegado, dirigente,
    representante, suplente…); si no, se queda como cargo en la institución y se lista para mirarlo.
Idempotente (quien ya tiene cargo en la organización no se toca). Antes de aplicar en producción: `./respaldar.sh` y la
simulación leída. El registro para deshacer va a `$RESPALDOS_DIR/qillqa/` si existe la variable, si no a
`XDG_STATE_HOME/qillqa`, nunca dentro del repo (N 3.13).
"""

from __future__ import annotations

import asyncio
import json
import os
import re
import sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

from sqlalchemy import select  # noqa: E402

from app.db import SesionAsincrona  # noqa: E402
from app.modelos import Institucion, Persona  # noqa: E402
from app.servicios.contactos import plano  # noqa: E402

CAMPOS = ("cargo", "organizacion_cargo")
# Un cargo que solo existe en una organización (sindicato, frente, gremio, consejo estudiantil, junta vecinal).
ROL_DE_ORGANIZACION = re.compile(
    r"^(sub)?secretari[oa]s?\b|^vice ?president|^president[ea]\b|^tesorer[oa]\b|^vocal\b|^fiscal\b|^delegad[oa]\b"
    r"|^dirigente\b|^representante\b|^suplente\b|^miembro\b|^integrante\b|^afiliad[oa]\b|^coordinador[a]? general\b"
)


def en_oracion(cargo: str) -> str:
    """«Secretario General» → «Secretario general», como el resto de los cargos (mayúscula solo al inicio)."""
    return re.sub(r"(?<=\S )General\b", "general", (cargo or "").strip())


def carpeta_registro() -> Path:
    base = os.environ.get("RESPALDOS_DIR")
    carpeta = Path(base) / "qillqa" if base else Path(os.environ.get("XDG_STATE_HOME") or Path.home() / ".local/state") / "qillqa"
    carpeta.mkdir(parents=True, exist_ok=True)
    return carpeta


def es_la_misma(p: Persona, i: Institucion | None) -> bool:
    """¿La institución de la persona es su propia organización?"""
    if i is None:
        return False
    org, siglas = plano(p.organizacion or ""), plano(p.organizacion_siglas or "")
    return i.tipo == "organizacion" or plano(i.nombre) == org or bool(siglas and plano(i.siglas or "") == siglas)


def destino(p: Persona, i: Institucion | None) -> str:
    """«organizacion» si el cargo es de la organización, «institucion» si se queda, «» si no hay nada que decidir."""
    if not (p.organizacion or "").strip() or not (p.cargo or "").strip() or (p.organizacion_cargo or "").strip():
        return ""
    if i is None or es_la_misma(p, i):
        return "organizacion"
    return "organizacion" if ROL_DE_ORGANIZACION.search(plano(p.cargo)) else "institucion"


async def correr(aplicar: bool) -> int:
    print(f"== Cargos en la institución y en la organización {'(APLICA)' if aplicar else '(simulación)'} ==")
    deshacer: list[dict] = []
    movidos = 0
    quedan: list[str] = []
    async with SesionAsincrona() as sesion:
        insts = {i.id: i for i in (await sesion.execute(select(Institucion))).scalars().all()}
        personas = (await sesion.execute(select(Persona).order_by(Persona.id))).scalars().all()
        for p in personas:
            i = insts.get(p.institucion_id) if p.institucion_id else None
            d = destino(p, i)
            if d == "institucion":
                quedan.append(f"{p.nombre} (id {p.id}): «{p.cargo}» en {i.siglas or i.nombre} · organización {p.organizacion}")
            if d != "organizacion":
                continue
            movidos += 1
            donde = "sin institución" if i is None else "institución = organización" if es_la_misma(p, i) else f"institución {i.siglas or i.nombre}"
            print(f"  ~ {p.nombre} (id {p.id}): «{p.cargo}» → «{en_oracion(p.cargo)}», cargo en {p.organizacion_siglas or p.organizacion} ({donde})")
            if aplicar:
                deshacer.append({"id": p.id, **{c: getattr(p, c) or "" for c in CAMPOS}})
                p.organizacion_cargo, p.cargo = en_oracion(p.cargo), ""
        if aplicar and deshacer:
            registro = carpeta_registro() / f"deshacer-cargos-{datetime.now():%Y%m%d-%H%M%S}.json"
            registro.write_text(json.dumps(deshacer, ensure_ascii=False, indent=1), encoding="utf-8")
            await sesion.commit()
            print(f"\nRegistro para deshacer: {registro}")
    for q in quedan:
        print(f"  = se queda en la institución: {q}")
    print(f"\n== {'Hecho' if aplicar else 'Plan'}: {len(personas)} personas revisadas, {movidos} con el cargo pasado a la "
          f"organización, {len(quedan)} con el cargo en la institución. ==")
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
