"""scripts/pieza_observatorio.py — publica una pieza del Observatorio en su tema del chat y en su grupo de Telegram (2026-11-23; datafw decisiones §8.21).

Una pieza es una carpeta que arma Qhawana (`python -m qhawana.piezas armar <carpeta>`): el GIF (MP4 sin sonido) y sus
gráficos, cada uno con su mensaje. Aquí solo se publica, por separado y en su orden: escribe «conversaciones.publicar»
en la bandeja de salida y el servidor, que debe estar en marcha, lo reparte en segundos al chat y a Telegram (como
`scripts/aviso.sh --chat`). La lista de envíos y su entidad (`observatorio:<clave>-<envío>`) son las de
`qhawana.piezas.envios`, las mismas que muestra Datafw Studio.

Uso: `scripts/pieza_observatorio.sh <carpeta>` (carga el .env y la conexión de iniciar.sh); por dentro, desde backend/:
    .venv/bin/python ../scripts/pieza_observatorio.py <carpeta>             # simula: qué saldría; no publica
    .venv/bin/python ../scripts/pieza_observatorio.py <carpeta> --aplicar   # publica
    … --aplicar --con-archivos      # enciende los archivos del bot solo durante el envío y los deja como estaban
    … --aplicar --reemplazar        # antes, retira del chat y de Telegram lo que esta pieza mandó (no toca otros avisos)
No publica una pieza con faltas ni una cuyo armado sea anterior a su pieza.toml o a su datos.json. Vive en scripts/ y no
en app/ porque usa Qhawana y Rimay por dentro, como el resto de las herramientas de operación (tests/test_fronteras.py).
"""
from __future__ import annotations

import argparse
import asyncio
import os
import shutil
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / "backend"))   # app.* (el backend de Qillqa), como vigilante_aviso.py

POR = "Edison (pieza del Observatorio)"
TEMA = "observatorio"
ESPERA_AJUSTE_S = 16          # la copia del ajuste del bot en el servidor dura 15 s (rimay control_bot.VIGENCIA_S)


async def borrar_anteriores(entidades: list[str], aplicar: bool) -> int:
    """Los avisos anteriores de estas entidades: fuera del chat y su copia fuera de Telegram. → cuántos había."""
    from sqlalchemy import select, update

    from rimay import telegram
    from rimay.db import SesionRimay
    from rimay.modelos import Mensaje

    async with SesionRimay() as s:
        viejos = (await s.execute(select(Mensaje).where(Mensaje.entidad.in_(entidades), Mensaje.autor_id.is_(None),
                                                         Mensaje.eliminado_en.is_(None)))).scalars().all()
        print(f"Avisos anteriores de esta pieza: {len(viejos)}" + ("" if aplicar else " (se retirarían)"))
        if not aplicar or not viejos:
            return len(viejos)
        copias = [dict(m.telegram) for m in viejos if (m.telegram or {}).get("id")]
        if copias:
            print(f"  retirados de Telegram: {await telegram.retirar_copias(copias)}")
        await s.execute(update(Mensaje).where(Mensaje.id.in_([m.id for m in viejos]))
                        .values(eliminado_en=datetime.now(timezone.utc), telegram={}))
        await s.commit()
        print("  retirados del chat (recargue la página para dejar de verlos)")
        return len(viejos)


async def archivos_del_bot(encender: bool) -> dict:
    """Enciende o apaga los archivos del bot; → el ajuste de antes."""
    from rimay import contrato, control_bot

    antes = control_bot.sincronizacion(await control_bot.leer(forzar=True))
    await contrato.bot_sincronizacion(antes["sentido"], encender, POR)
    return antes


async def esperar_copias(entidades: list[str], limite: float = 120) -> bool:
    """Espera a que cada aviso tenga su copia en Telegram con su archivo."""
    from sqlalchemy import select

    from rimay.db import SesionRimay
    from rimay.modelos import Mensaje

    fin = time.monotonic() + limite
    while time.monotonic() < fin:
        async with SesionRimay() as s:
            filas = (await s.execute(select(Mensaje).where(Mensaje.entidad.in_(entidades), Mensaje.eliminado_en.is_(None))
                                     )).scalars().all()
        if len(filas) >= len(entidades) and all((m.telegram or {}).get("fuente") for m in filas):
            return True
        await asyncio.sleep(3)
    return False


def preparar(carpeta: Path) -> tuple[list[tuple[str, Path, str]], list[str], list[str]]:
    """([(entidad, archivo, texto)] en el orden de salida, lo que impide publicar, las entidades de todos los envíos)
    según `qhawana.piezas.revisar`."""
    from qhawana import piezas

    inf = piezas.revisar(carpeta)
    impide = list(inf["faltas"])
    if not inf["envios"]:
        impide.append("La pieza no declara envíos ([archivos] en pieza.toml).")
    for e in inf["envios"]:
        if not e["existe"]:
            impide.append(f"Falta {e['nombre']} o su texto: arme la pieza primero.")
        elif not e["al_dia"]:
            impide.append(f"{e['nombre']} es anterior a pieza.toml o a datos.json: vuelva a armar la pieza.")
    for a in inf["avisos"]:
        print(f"Aviso: {a}")
    # las entidades que «--reemplazar» retira: las de ahora y, si la pieza cambió de clave, las de sus claves anteriores
    return ([(e["entidad"], Path(e["archivo"]), e["texto"]) for e in inf["envios"] if e["existe"]], impide,
            inf.get("entidades_reemplazo") or [e["entidad"] for e in inf["envios"]])


async def principal(a: argparse.Namespace) -> int:
    from rimay import contrato

    carpeta = Path(a.carpeta).expanduser().resolve()
    lista, impide, entidades = preparar(carpeta)
    canal = await contrato.canal(TEMA)
    if not canal or canal["archivado"]:
        print("No está el tema «Observatorio» en el chat.")
        return 1
    print(f"Pieza: {carpeta.name}\nTema: {canal['nombre']} (id {canal['id']})")
    for entidad, archivo, texto in lista:
        print(f"\n── {archivo.name}  ({entidad})\n{texto}")
    print()
    for f in impide:
        print(f"No se puede publicar: {f}")
    if a.reemplazar:
        await borrar_anteriores(entidades, a.aplicar and not impide)
    if impide:
        return 2
    if not a.aplicar:
        print("\n(simulación: nada se publicó; para publicar, --aplicar)")
        return 0

    from app.db import SesionAsincrona
    from app.servicios.eventos_bandeja import salida

    destino = Path(os.environ["QHAWANA_DIR"]) / "avisos" / "graficos"
    destino.mkdir(parents=True, exist_ok=True)
    antes = None
    if a.con_archivos:
        antes = await archivos_del_bot(True)
        print("Archivos del bot encendidos; espero a que el servidor lo lea…")
        await asyncio.sleep(ESPERA_AJUSTE_S)
    try:
        async with SesionAsincrona() as s:
            for entidad, archivo, texto in lista:
                shutil.copy2(archivo, destino / archivo.name)
                await salida(s, "conversaciones.publicar", {
                    "canal_id": canal["id"], "entidad": entidad, "texto": texto,
                    "acciones": [{"texto": "Abrir el Observatorio", "ruta": "/observatorio"}],
                    "tarjeta": {"estilo": "mensaje", "firma": "Observatorio"},
                    "adjuntos": [{"nombre": archivo.name, "ruta": str(destino / archivo.name)}]})
            await s.commit()
        print("Enviado: el servidor lo reparte en unos segundos.")
        if a.con_archivos:
            ok = await esperar_copias([e for e, _a, _t in lista])
            print("Salieron a Telegram con sus archivos." if ok else "No vi salir los archivos en 2 minutos: revise el grupo.")
    finally:
        if antes is not None and not antes["archivos"]:
            await archivos_del_bot(False)
            print("Archivos del bot: apagados otra vez, como estaban.")
    return 0


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("carpeta", help="la carpeta de la pieza (con pieza.toml, datos.json y pieza/ ya armada)")
    p.add_argument("--aplicar", action="store_true", help="publicar (sin esto, solo simula)")
    p.add_argument("--con-archivos", action="store_true", help="que el GIF y las imágenes lleguen también a Telegram")
    p.add_argument("--reemplazar", action="store_true", help="retirar antes los avisos anteriores de esta pieza")
    return asyncio.run(principal(p.parse_args()))


if __name__ == "__main__":
    raise SystemExit(main())
