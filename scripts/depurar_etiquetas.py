#!/usr/bin/env python3
"""Depura las etiquetas de los contactos que repiten lo que ya dicen el lugar, el sector o el tipo de la institución.

Uso (con DATABASE_URL en el entorno, como la API; `source entorno.sh && qillqa_cargar_env` lo pone):
    backend/.venv/bin/python scripts/depurar_etiquetas.py              # simula: muestra cada cambio y el inventario
    backend/.venv/bin/python scripts/depurar_etiquetas.py --aplicar    # escribe y deja el registro para deshacer
    backend/.venv/bin/python scripts/depurar_etiquetas.py --deshacer <registro.json>

Qué hace (2026-10-27, Edison: «etiquetas como Distrito Carmen Alto o Provincia Huamanga ya no sirven: eso lo cumple el
formulario de lugar; agrupando y filtrando ordeno fácil; las etiquetas deben ser otras, las más relevantes»):
  · «Distrito X», «Provincia X», «Departamento X» o «Región X»: si la persona no tiene lugar, se le pone el que dice la
    etiqueta (el distrito entero; la provincia o el departamento, solo hasta ese nivel) y la etiqueta se quita; si ya
    tiene lugar, la etiqueta se quita y se anota si no coincide;
  · una etiqueta igual al sector o al tipo de la institución de la persona («Educación» en alguien de una UGEL con
    sector Educación; «Universidad» en alguien de una universidad) se quita: lo dice la institución;
  · todo lo demás se conserva y sale en el INVENTARIO final con cuántas personas lleva cada una, para decidir a mano
    (renombrar o quitar en Directorio › ⋮ › Etiquetas).
Idempotente. Antes de aplicar en producción: `./respaldar.sh` y la simulación leída. El registro para deshacer va a
`$RESPALDOS_DIR/qillqa/` si existe la variable, si no a `XDG_STATE_HOME/qillqa`, nunca dentro del repo (N 3.13).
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
from app.servicios import ubigeo  # noqa: E402
from app.servicios.contactos import plano  # noqa: E402

CAMPOS = ("etiquetas", "departamento", "provincia", "distrito", "centro_poblado", "ubigeo", "lugar")
# Los tipos de institución como los lee la web (frontend/src/directorio.ts, TIPO_INST), para reconocer la etiqueta.
TIPOS = {"poder": "Poder del Estado", "autonomo": "Organismo autónomo", "ministerio": "Ministerio", "organismo": "Organismo público",
         "regulador": "Regulador", "region": "Gobierno regional", "municipalidad": "Municipalidad", "universidad": "Universidad",
         "empresa": "Empresa pública", "organo": "Órgano", "direccion": "Dirección", "oficina": "Oficina", "unidad": "Unidad orgánica",
         "programa": "Programa", "proyecto": "Proyecto"}
RE_LUGAR = re.compile(r"^(distrito|provincia|departamento|region)\s+(.+)$")


def carpeta_registro() -> Path:
    base = os.environ.get("RESPALDOS_DIR")
    carpeta = Path(base) / "qillqa" if base else Path(os.environ.get("XDG_STATE_HOME") or Path.home() / ".local/state") / "qillqa"
    carpeta.mkdir(parents=True, exist_ok=True)
    return carpeta


def lugar_de_etiqueta(etiqueta: str) -> ubigeo.Lugar | None:
    m = RE_LUGAR.match(plano(etiqueta))
    if not m:
        return None
    nivel, nombre = m.group(1), m.group(2).strip()
    cat = ubigeo.catalogo()
    if nivel == "distrito":
        return ubigeo.parsear(nombre)
    if nivel == "provincia":
        provs = cat.provincias_llamadas(nombre)
        if not provs:
            return None
        cod = next((c for c in provs if c.startswith((os.environ.get("UBIGEO_DEFECTO") or "05")[:2])), provs[0])
        return ubigeo.resolver(cat.departamentos[cod[:2]], cat.provincias[cod])
    cod_dep = cat.departamento(nombre)
    return ubigeo.resolver(cat.departamentos[cod_dep]) if cod_dep else None


async def correr(aplicar: bool) -> int:
    print(f"== Etiquetas del Directorio {'(APLICA)' if aplicar else '(simulación)'} ==")
    deshacer: list[dict] = []
    inventario: dict[str, int] = {}
    avisos: list[str] = []
    cambiadas = 0
    async with SesionAsincrona() as sesion:
        insts = {i.id: i for i in (await sesion.execute(select(Institucion))).scalars().all()}
        personas = (await sesion.execute(select(Persona).order_by(Persona.id))).scalars().all()
        for p in personas:
            etiquetas = list(p.etiquetas or [])
            if not etiquetas:
                continue
            inst = insts.get(p.institucion_id) if p.institucion_id else None
            redundantes = {plano(inst.sector), plano(TIPOS.get(inst.tipo, ""))} - {""} if inst else set()
            quedan: list[str] = []
            nuevos = {c: getattr(p, c) or "" for c in CAMPOS if c != "etiquetas"}
            motivos: list[str] = []
            for e in etiquetas:
                lugar = lugar_de_etiqueta(e)
                if RE_LUGAR.match(plano(e)):
                    if lugar is None:
                        motivos.append(f"«{e}» no se reconoce en el catálogo: se quita igual")
                    elif not nuevos["departamento"]:
                        nuevos.update(departamento=lugar.departamento, provincia=lugar.provincia, distrito=lugar.distrito, ubigeo=lugar.ubigeo,
                                      lugar=lugar.texto[:120])
                        motivos.append(f"«{e}» → lugar «{lugar.texto}»")
                    elif plano(lugar.distrito or lugar.provincia or lugar.departamento) not in plano(nuevos["lugar"]):
                        motivos.append(f"«{e}» se quita; OJO: su lugar es «{nuevos['lugar']}»")
                    else:
                        motivos.append(f"«{e}» se quita (ya está en su lugar)")
                    continue
                if plano(e) in redundantes:
                    motivos.append(f"«{e}» se quita (lo dice su institución, {inst.siglas or inst.nombre})")
                    continue
                quedan.append(e)
                inventario[e] = inventario.get(e, 0) + 1
            if motivos:
                cambiadas += 1
                print(f"  ~ {p.nombre} (id {p.id}): " + " · ".join(motivos))
                if aplicar:
                    deshacer.append({"id": p.id, "etiquetas": etiquetas, **{c: getattr(p, c) or "" for c in CAMPOS if c != "etiquetas"}})
                    p.etiquetas = quedan
                    for c, v in nuevos.items():
                        setattr(p, c, v)
            avisos.extend(m for m in motivos if "OJO" in m)
        if aplicar and deshacer:
            registro = carpeta_registro() / f"deshacer-etiquetas-{datetime.now():%Y%m%d-%H%M%S}.json"
            registro.write_text(json.dumps(deshacer, ensure_ascii=False, indent=1), encoding="utf-8")
            await sesion.commit()
            print(f"\nRegistro para deshacer: {registro}")
    print("\n== Inventario de las etiquetas que quedan (decidir a mano en Directorio › ⋮ › Etiquetas) ==")
    for e, n in sorted(inventario.items(), key=lambda kv: (-kv[1], plano(kv[0]))):
        print(f"  {n:4d}  {e}")
    print(f"\n== {'Hecho' if aplicar else 'Plan'}: {len(personas)} personas revisadas, {cambiadas} con etiquetas por quitar, "
          f"{len(inventario)} etiquetas quedan, {len(avisos)} con un lugar distinto al de su etiqueta. ==")
    return 0


async def deshacer(registro: Path) -> int:
    n = 0
    async with SesionAsincrona() as sesion:
        for fila in json.loads(registro.read_text(encoding="utf-8")):
            p = await sesion.get(Persona, fila["id"])
            if p is not None:
                for c in CAMPOS:
                    setattr(p, c, fila.get(c, [] if c == "etiquetas" else ""))
                n += 1
        await sesion.commit()
    print(f"Deshecho: {n} fila(s) restauradas desde {registro}")
    return 0


if __name__ == "__main__":
    if "--deshacer" in sys.argv:
        sys.exit(asyncio.run(deshacer(Path(sys.argv[sys.argv.index("--deshacer") + 1]))))
    sys.exit(asyncio.run(correr("--aplicar" in sys.argv)))
