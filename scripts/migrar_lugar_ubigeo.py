#!/usr/bin/env python3
"""Lleva el `lugar` escrito de las personas (y la `region` de las instituciones) a los campos por ubigeo.

Uso (con DATABASE_URL en el entorno, como la API; `source entorno.sh && qillqa_cargar_env` lo pone):
    backend/.venv/bin/python scripts/migrar_lugar_ubigeo.py              # simula: muestra cada cambio, no escribe
    backend/.venv/bin/python scripts/migrar_lugar_ubigeo.py --aplicar    # escribe y deja el registro para deshacer
    backend/.venv/bin/python scripts/migrar_lugar_ubigeo.py --deshacer <registro.json>   # vuelve atrás con él

Qué hace (2026-10-27, servicios/ubigeo.py): en cada persona con `lugar` y sin departamento, reconoce el texto con la
misma regla con que el despacho lo normalizó («Departamento, Provincia, Distrito[, Centro poblado][, dirección]»):
pone departamento, provincia, distrito, centro poblado, dirección y código, y reescribe `lugar` con el texto derivado.
Lo que no reconoce lo lista y NO lo toca (queda como texto, sin lugar estructurado). En cada institución con `region`
y sin departamento, si la región es un departamento del catálogo, lo pone solo a ese nivel (código `XX0000`): la
provincia y el distrito no se adivinan.

Idempotente: lo ya migrado (con departamento) se salta. Antes de aplicar en producción: `./respaldar.sh` y la simulación
leída. El registro para deshacer (valores anteriores por fila) va a `$RESPALDOS_DIR/qillqa/` si existe la variable,
si no a la carpeta de estado de la API (`XDG_STATE_HOME/qillqa`), nunca dentro del repo (N 3.13).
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
from app.modelos import Institucion, Persona  # noqa: E402
from app.servicios import ubigeo  # noqa: E402

CAMPOS_P = ("lugar", "departamento", "provincia", "distrito", "centro_poblado", "direccion", "ubigeo")
CAMPOS_I = ("region", "departamento", "provincia", "distrito", "centro_poblado", "ubigeo")


def carpeta_registro() -> Path:
    base = os.environ.get("RESPALDOS_DIR")
    carpeta = Path(base) / "qillqa" if base else Path(os.environ.get("XDG_STATE_HOME") or Path.home() / ".local/state") / "qillqa"
    carpeta.mkdir(parents=True, exist_ok=True)
    return carpeta


async def migrar(aplicar: bool) -> int:
    print(f"== Lugar por ubigeo {'(APLICA)' if aplicar else '(simulación)'} ==")
    deshacer: dict[str, list[dict]] = {"personas": [], "instituciones": []}
    desconocidos: dict[str, list[str]] = {}
    async with SesionAsincrona() as sesion:
        personas = (await sesion.execute(select(Persona).where(Persona.lugar != "", Persona.departamento == "").order_by(Persona.id))).scalars().all()
        por_cambio: dict[tuple[str, str], int] = {}
        for p in personas:
            r = ubigeo.parsear(p.lugar)
            if r is None:
                desconocidos.setdefault(p.lugar, []).append(p.nombre)
                continue
            antes = {c: getattr(p, c) or "" for c in CAMPOS_P}
            texto = r.texto[:120]
            por_cambio[(p.lugar, texto)] = por_cambio.get((p.lugar, texto), 0) + 1
            if aplicar:
                p.departamento, p.provincia, p.distrito, p.ubigeo = r.departamento, r.provincia, r.distrito, r.ubigeo
                p.centro_poblado, p.direccion, p.lugar = r.centro_poblado, r.direccion, texto
                deshacer["personas"].append({"id": p.id, **antes})
        for (viejo, nuevo), n in sorted(por_cambio.items(), key=lambda kv: -kv[1]):
            print(f"  {'=' if viejo == nuevo else '~'} «{viejo}»" + (f" → «{nuevo}»" if viejo != nuevo else "") + f": {n} persona(s)")
        for viejo, nombres in desconocidos.items():
            print(f"  ? no reconocido, se deja: «{viejo}» ({len(nombres)}: {', '.join(nombres[:3])}{'…' if len(nombres) > 3 else ''})")

        instituciones = (await sesion.execute(select(Institucion).where(Institucion.region != "", Institucion.departamento == "").order_by(Institucion.id))).scalars().all()
        por_region: dict[str, int] = {}
        sin_catalogo: dict[str, int] = {}
        for i in instituciones:
            r = ubigeo.resolver(i.region)
            if not r.ubigeo:
                sin_catalogo[i.region] = sin_catalogo.get(i.region, 0) + 1
                continue
            por_region[i.region] = por_region.get(i.region, 0) + 1
            if aplicar:
                deshacer["instituciones"].append({"id": i.id, **{c: getattr(i, c) or "" for c in CAMPOS_I}})
                i.departamento, i.ubigeo, i.region = r.departamento, r.ubigeo, r.departamento
        for region, n in sorted(por_region.items(), key=lambda kv: -kv[1]):
            print(f"  ~ región «{region}» → departamento: {n} institución(es)")
        for region, n in sin_catalogo.items():
            print(f"  ? región que no es un departamento, se deja: «{region}» ({n})")

        total = sum(por_cambio.values()) + sum(por_region.values())
        if aplicar and total:
            registro = carpeta_registro() / f"deshacer-lugar-ubigeo-{datetime.now():%Y%m%d-%H%M%S}.json"
            registro.write_text(json.dumps(deshacer, ensure_ascii=False, indent=1), encoding="utf-8")
            await sesion.commit()
            print(f"\nRegistro para deshacer: {registro}")
    print(f"\n== {'Hecho' if aplicar else 'Plan'}: {len(personas)} personas y {len(instituciones)} instituciones revisadas, "
          f"{sum(por_cambio.values())} personas y {sum(por_region.values())} instituciones por cambiar, "
          f"{len(desconocidos)} lugares y {len(sin_catalogo)} regiones no reconocidos. ==")
    return 0


async def deshacer(registro: Path) -> int:
    datos = json.loads(registro.read_text(encoding="utf-8"))
    n = 0
    async with SesionAsincrona() as sesion:
        for fila in datos.get("personas", []):
            p = await sesion.get(Persona, fila["id"])
            if p is not None:
                for c in CAMPOS_P:
                    setattr(p, c, fila.get(c, ""))
                n += 1
        for fila in datos.get("instituciones", []):
            i = await sesion.get(Institucion, fila["id"])
            if i is not None:
                for c in CAMPOS_I:
                    setattr(i, c, fila.get(c, ""))
                n += 1
        await sesion.commit()
    print(f"Deshecho: {n} fila(s) restauradas desde {registro}")
    return 0


if __name__ == "__main__":
    if "--deshacer" in sys.argv:
        sys.exit(asyncio.run(deshacer(Path(sys.argv[sys.argv.index("--deshacer") + 1]))))
    sys.exit(asyncio.run(migrar("--aplicar" in sys.argv)))
