#!/usr/bin/env python3
"""Vincula cada cuenta de Qillqa con su ficha del Directorio, sin tocar ningún otro dato (2026-10-28).

Uso (con DATABASE_URL en el entorno, como la API; `source entorno.sh && qillqa_cargar_env` lo pone):
    backend/.venv/bin/python scripts/vincular_cuentas.py              # simula: muestra cada vínculo, no escribe
    backend/.venv/bin/python scripts/vincular_cuentas.py --aplicar    # escribe y deja el registro para deshacer
    backend/.venv/bin/python scripts/vincular_cuentas.py --deshacer <registro.json>

Por qué: el Directorio muestra la foto de perfil, el «Mensaje» del chat y lo que dicta la cuenta solo si la ficha está
vinculada a ella (`usuarios.persona_id`). El vínculo lo crea `cuentas.sincronizar_persona` al guardar la cuenta en
Administración o Mi perfil, y las cuentas que nunca pasaron por ahí quedaron sueltas (Edison, 2026-10-28: «Roxana se
puso foto y en el Directorio sale la inicial»). Aquí se busca la ficha con la misma regla que `sincronizar_persona`
(nombre sin tildes ni orden, correo o celular; entre las fichas activas que no tienen otra cuenta) y SOLO se escribe el
vínculo: ni el nombre, ni el cargo, ni el correo de la ficha cambian (eso lo hará la cuenta la próxima vez que se guarde).
Una cuenta con más de una ficha posible no se vincula: se lista para decidir a mano. Idempotente. El registro para
deshacer va a `$RESPALDOS_DIR/qillqa/` si existe la variable, si no a `XDG_STATE_HOME/qillqa` (N 3.13).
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
from app.modelos import Persona, Usuario  # noqa: E402
from app.servicios.repetidos import claves  # noqa: E402


def carpeta_registro() -> Path:
    base = os.environ.get("RESPALDOS_DIR")
    carpeta = Path(base) / "qillqa" if base else Path(os.environ.get("XDG_STATE_HOME") or Path.home() / ".local/state") / "qillqa"
    carpeta.mkdir(parents=True, exist_ok=True)
    return carpeta


def candidatas(u: Usuario, personas: list[Persona], ocupadas: set[int]) -> list[Persona]:
    mias = claves({"nombre": u.nombre_completo or "", "email": u.email or "", "celular": getattr(u, "telefono", "") or ""})
    return [p for p in personas if p.id not in ocupadas and mias & claves({
        "nombre": p.nombre, "email": p.email, "email_alterno": p.email_alterno, "celular": p.celular, "celular2": p.celular2})]


async def correr(aplicar: bool) -> int:
    print(f"== Cuentas y fichas del Directorio {'(APLICA)' if aplicar else '(simulación)'} ==")
    deshacer: list[dict] = []
    dudas: list[str] = []
    sin_ficha: list[str] = []
    vinculos = 0
    async with SesionAsincrona() as sesion:
        usuarios = (await sesion.execute(select(Usuario).order_by(Usuario.id))).scalars().all()
        personas = (await sesion.execute(select(Persona).where(Persona.activo.is_(True)).order_by(Persona.id))).scalars().all()
        ocupadas = {u.persona_id for u in usuarios if u.persona_id}
        for u in usuarios:
            if u.persona_id or not u.nombre_completo or u.rol == "invitado":
                continue
            c = candidatas(u, personas, ocupadas)
            if not c:
                sin_ficha.append(f"{u.nombre_completo} (cuenta {u.id})")
                continue
            if len(c) > 1:
                dudas.append(f"{u.nombre_completo} (cuenta {u.id}): " + ", ".join(f"#{p.id} {p.nombre}" for p in c))
                continue
            p = c[0]
            vinculos += 1
            print(f"  ~ cuenta {u.id} «{u.nombre_completo}» → ficha #{p.id} «{p.nombre}»" + (" (con foto de perfil)" if getattr(u, "foto", "") else ""))
            ocupadas.add(p.id)
            if aplicar:
                deshacer.append({"usuario_id": u.id, "persona_id": None})
                u.persona_id = p.id
        if aplicar and deshacer:
            registro = carpeta_registro() / f"deshacer-cuentas-{datetime.now():%Y%m%d-%H%M%S}.json"
            registro.write_text(json.dumps(deshacer, ensure_ascii=False, indent=1), encoding="utf-8")
            await sesion.commit()
            print(f"\nRegistro para deshacer: {registro}")
    for d in dudas:
        print(f"  ? más de una ficha posible, a mano: {d}")
    for s in sin_ficha:
        print(f"  = sin ficha en el Directorio (se crea al guardar la cuenta): {s}")
    print(f"\n== {'Hecho' if aplicar else 'Plan'}: {vinculos} vínculo(s) {'escritos' if aplicar else 'por escribir'} · "
          f"{len(dudas)} con dudas · {len(sin_ficha)} sin ficha. ==")
    return 0


async def deshacer(registro: Path) -> int:
    n = 0
    async with SesionAsincrona() as sesion:
        for fila in json.loads(registro.read_text(encoding="utf-8")):
            u = await sesion.get(Usuario, fila["usuario_id"])
            if u is not None:
                u.persona_id = fila.get("persona_id")
                n += 1
        await sesion.commit()
    print(f"Deshecho: {n} cuenta(s) restauradas desde {registro}")
    return 0


if __name__ == "__main__":
    if "--deshacer" in sys.argv:
        sys.exit(asyncio.run(deshacer(Path(sys.argv[sys.argv.index("--deshacer") + 1]))))
    sys.exit(asyncio.run(correr("--aplicar" in sys.argv)))
