#!/usr/bin/env python3
"""Completa el lugar de quien solo tiene el departamento cuando sus colegas de la misma institución dicen dónde
(2026-10-28).

Uso (con DATABASE_URL en el entorno, como la API; `source entorno.sh && qillqa_cargar_env` lo pone):
    backend/.venv/bin/python scripts/completar_lugar.py              # simula: muestra cada cambio, no escribe
    backend/.venv/bin/python scripts/completar_lugar.py --aplicar    # escribe y deja el registro para deshacer
    backend/.venv/bin/python scripts/completar_lugar.py --deshacer <registro.json>

Por qué: la lista agrupa por lugar, y quien tiene solo «Ayacucho» cae en un grupo distinto de sus colegas con
«Ayacucho, Huamanga, Ayacucho» (Edison, 2026-10-28: el «Despacho del Diputado…» salía en dos grupos de cuatro). La
regla: una persona activa con departamento y sin provincia, en una institución cuyas demás personas con lugar completo
dentro de ESE departamento están TODAS en el mismo distrito, toma ese distrito; si sus colegas están en varios, no se
toca (se lista). El centro poblado y la dirección no se tocan. Idempotente. El registro para deshacer va a
`$RESPALDOS_DIR/qillqa/` si existe la variable, si no a `XDG_STATE_HOME/qillqa` (N 3.13).
"""

from __future__ import annotations

import asyncio
import json
import os
import sys
from collections import defaultdict
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

from sqlalchemy import select  # noqa: E402

from app.db import SesionAsincrona  # noqa: E402
from app.modelos import Institucion, Persona  # noqa: E402
from app.servicios import ubigeo  # noqa: E402

CAMPOS = ("departamento", "provincia", "distrito", "ubigeo", "lugar")


def carpeta_registro() -> Path:
    base = os.environ.get("RESPALDOS_DIR")
    carpeta = Path(base) / "qillqa" if base else Path(os.environ.get("XDG_STATE_HOME") or Path.home() / ".local/state") / "qillqa"
    carpeta.mkdir(parents=True, exist_ok=True)
    return carpeta


def propuesta(p: Persona, colegas: list[Persona]) -> tuple[str, str, str] | None | str:
    """El (departamento, provincia, distrito) que toma `p`, None si no hay nada que hacer, o un texto si hay duda."""
    if not (p.departamento or "").strip() or (p.provincia or "").strip():
        return None
    dentro = {(c.departamento, c.provincia, c.distrito) for c in colegas
              if c.id != p.id and (c.distrito or "").strip() and ubigeo.normal(c.departamento) == ubigeo.normal(p.departamento)}
    if not dentro:
        return None
    if len(dentro) > 1:
        return "sus colegas están en " + "; ".join(sorted(", ".join(x) for x in dentro))
    return next(iter(dentro))


async def correr(aplicar: bool) -> int:
    print(f"== Lugar completado por la institución {'(APLICA)' if aplicar else '(simulación)'} ==")
    deshacer: list[dict] = []
    dudas: list[str] = []
    completadas = 0
    async with SesionAsincrona() as sesion:
        insts = {i.id: i for i in (await sesion.execute(select(Institucion))).scalars().all()}
        personas = (await sesion.execute(select(Persona).where(Persona.activo.is_(True)).order_by(Persona.id))).scalars().all()
        por_inst: dict[int, list[Persona]] = defaultdict(list)
        for p in personas:
            if p.institucion_id:
                por_inst[p.institucion_id].append(p)
        for iid, grupo in por_inst.items():
            for p in grupo:
                r = propuesta(p, grupo)
                if r is None:
                    continue
                nombre_inst = insts[iid].siglas or insts[iid].nombre if iid in insts else str(iid)
                if isinstance(r, str):
                    dudas.append(f"{p.nombre} (#{p.id}, {nombre_inst}): solo «{p.departamento}»; {r}")
                    continue
                lugar = ubigeo.resolver(*r)
                completadas += 1
                print(f"  ~ {p.nombre} (#{p.id}, {nombre_inst}): «{p.lugar}» → «{lugar.texto}»")
                if aplicar:
                    deshacer.append({"id": p.id, **{c: getattr(p, c) or "" for c in CAMPOS}})
                    p.departamento, p.provincia, p.distrito, p.ubigeo = lugar.departamento, lugar.provincia, lugar.distrito, lugar.ubigeo
                    p.lugar = ubigeo.lugar_de(lugar.departamento, lugar.provincia, lugar.distrito, p.centro_poblado or "", p.direccion or "")[:120]
        if aplicar and deshacer:
            registro = carpeta_registro() / f"deshacer-completar-lugar-{datetime.now():%Y%m%d-%H%M%S}.json"
            registro.write_text(json.dumps(deshacer, ensure_ascii=False, indent=1), encoding="utf-8")
            await sesion.commit()
            print(f"\nRegistro para deshacer: {registro}")
    for d in dudas:
        print(f"  ? a mano: {d}")
    print(f"\n== {'Hecho' if aplicar else 'Plan'}: {len(personas)} personas revisadas, {completadas} {'completadas' if aplicar else 'por completar'}, "
          f"{len(dudas)} con dudas. ==")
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
