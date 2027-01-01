"""backend/app/servicios/respaldos.py — LOS RESPALDOS, DESDE ADMINISTRACIÓN (2026-11-23, Edison; Datos y almacenamiento).

Los respaldos los hace `respaldar.sh` (las bases de PostgreSQL, cada una en su `.sql`, con `SHA256SUMS`) en el SSD externo,
nunca en la laptop (2026-11-21), y los programa el temporizador de usuario `respaldo-qillqa.timer` (03:00). Aquí:

- **Listar**: cada respaldo de la carpeta con su fecha, si es programado o a mano (su etiqueta), su tamaño, sus archivos,
  dónde está y si se verificó (el resultado se guarda en el ajuste `respaldos_verificados`; el SSD no se escribe).
- **Verificar**: las sumas de `SHA256SUMS` y que cada volcado termine con «PostgreSQL database dump complete» (un volcado
  cortado no lo dice). Solo lee.
- **Descargar** un archivo de un respaldo (por `enviar_archivo`, como todo archivo de la API).
- **Crear uno ahora**: lanza `respaldar.sh` en segundo plano (un proceso aparte con su registro en `logs/`); la API no
  espera. Uno a la vez. «Probar sin escribir» corre `respaldar.sh --simular`.
- **Programa y retención**: la política (`respaldos_retencion.py`, en `$QILLQA_OPERACIONES/respaldos.json`) se aplica al
  temporizador real con dos archivos de reemplazo de systemd (`*.d/qillqa-programa.conf`): la hora o la frecuencia del
  temporizador y la rotación del servicio, que pasa de los días ajustados en Waqaychay a la política. Borrar esos dos archivos
  vuelve a lo de antes. Apagada, el temporizador se detiene.
- **Borrar** un respaldo: con su nombre escrito, y nunca el último válido (el más reciente completo y, si se verificó
  alguno, el más reciente verificado).
- **Restaurar no es un botón** (Edison, 2026-11-23): `pasos_para_restaurar` da los pasos para la instancia de prueba
  (`qillqa_prueba`), para revisar antes de tocar producción.

Lo puro se prueba en tests/test_respaldos.py.
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import os
import shutil
import subprocess
from datetime import datetime, timezone
from pathlib import Path

from app.servicios import respaldos_retencion as ret

log = logging.getLogger("qillqa.respaldos")

RAIZ_REPO = Path(__file__).resolve().parents[3]
UNIDAD = "respaldo-qillqa"
REEMPLAZO = "qillqa-programa.conf"
FIN_DE_VOLCADO = b"PostgreSQL database dump complete"
_TRABAJO: dict = {"estado": "", "inicio": "", "fin": "", "codigo": None, "registro": "", "simular": False, "pid": None}


# --- dónde ---------------------------------------------------------------------------------------------------------


def raiz() -> Path | None:
    """La carpeta de los respaldos (QILLQA_RESPALDOS o RESPALDOS_DIR/cliente/qillqa), o None si no se sabe."""
    base = os.environ.get("QILLQA_RESPALDOS") or (
        str(Path(os.environ["RESPALDOS_DIR"]) / "cliente" / "qillqa") if os.environ.get("RESPALDOS_DIR") else "")
    return Path(base) if base else None


def ruta_politica() -> Path:
    base = os.environ.get("QILLQA_OPERACIONES") or ""
    return Path(base) / "respaldos.json" if base else RAIZ_REPO / "datos" / "respaldos.json"


def dir_unidades() -> Path:
    base = os.environ.get("XDG_CONFIG_HOME") or str(Path.home() / ".config")
    return Path(base) / "systemd" / "user"


def disco() -> dict:
    """{montado, libre, total} del disco de los respaldos."""
    r = raiz()
    if r is None or not r.is_dir():
        return {"montado": False, "libre": 0, "total": 0}
    uso = shutil.disk_usage(r)
    return {"montado": True, "libre": uso.free, "total": uso.total}


# --- la lista --------------------------------------------------------------------------------------------------------


def _peso(p: Path) -> tuple[int, int]:
    if p.is_file():
        return p.stat().st_size, 1
    archivos = [x for x in p.rglob("*") if x.is_file()]
    return sum(x.stat().st_size for x in archivos), len(archivos)


def ficha(p: Path, verificados: dict) -> dict:
    """Lo que la pantalla muestra de un respaldo (sin leer su contenido)."""
    f = ret.fecha_de(p.name)
    peso, n = _peso(p)
    archivos = sorted(x.name for x in p.iterdir() if x.is_file()) if p.is_dir() else [p.name]
    return {"nombre": p.name, "fecha": f.isoformat() if f else None, "etiqueta": ret.etiqueta_de(p.name),
            "clase": "a mano" if ret.etiqueta_de(p.name) else "programado", "tipo": "Bases de datos",
            "bytes": peso, "archivos": archivos, "n_archivos": n, "donde": "SSD externo",
            "completo": p.is_dir() and (p / "SHA256SUMS").is_file(), "verificacion": verificados.get(p.name)}


def listar(verificados: dict) -> list[dict]:
    """Los respaldos, del más nuevo al más viejo (solo lo que tiene fecha en el nombre)."""
    r = raiz()
    if r is None or not r.is_dir():
        return []
    lista = [ficha(p, verificados) for p in r.iterdir() if ret.fecha_de(p.name) is not None]
    return sorted(lista, key=lambda x: x["fecha"] or "", reverse=True)


def ultimo_valido(lista: list[dict]) -> set[str]:
    """Los que nunca se borran (pura): el más reciente completo y el más reciente verificado sin fallas."""
    salida = set()
    completos = [x for x in lista if x.get("completo")]
    if completos:
        salida.add(max(completos, key=lambda x: x["fecha"] or "")["nombre"])
    buenos = [x for x in lista if (x.get("verificacion") or {}).get("ok")]
    if buenos:
        salida.add(max(buenos, key=lambda x: x["fecha"] or "")["nombre"])
    return salida


def _dentro(nombre: str) -> Path:
    """La ruta del respaldo `nombre`, comprobando que es uno de la carpeta (ni `..` ni rutas)."""
    r = raiz()
    if r is None or not nombre or "/" in nombre or nombre.startswith(".") or ret.fecha_de(nombre) is None:
        raise LookupError("Ese respaldo no existe.")
    p = r / nombre
    if not p.exists():
        raise LookupError("Ese respaldo no existe (¿el SSD no está montado?).")
    return p


# --- verificar -------------------------------------------------------------------------------------------------------


def _sha256(p: Path) -> str:
    h = hashlib.sha256()
    with p.open("rb") as f:
        for trozo in iter(lambda: f.read(1 << 20), b""):
            h.update(trozo)
    return h.hexdigest()


def volcado_completo(p: Path) -> bool:
    """¿El `.sql` de pg_dump termina como termina un volcado entero? (lee solo el final)"""
    with p.open("rb") as f:
        f.seek(max(0, p.stat().st_size - 4096))
        return FIN_DE_VOLCADO in f.read()


def verificar(nombre: str) -> dict:
    """{ok, en, detalle: [{archivo, ok, motivo}]}: cada suma de SHA256SUMS y el final de cada volcado. Solo lee."""
    p = _dentro(nombre)
    detalle: list[dict] = []
    if p.is_file():
        detalle.append({"archivo": p.name, "ok": True, "motivo": "archivo suelto: sin sumas que comprobar"})
    else:
        sumas = p / "SHA256SUMS"
        esperadas: dict[str, str] = {}
        if sumas.is_file():
            for linea in sumas.read_text(encoding="utf-8").splitlines():
                partes = linea.split()
                if len(partes) == 2:
                    esperadas[partes[1].removeprefix("./")] = partes[0]
        else:
            detalle.append({"archivo": "SHA256SUMS", "ok": False, "motivo": "falta: el respaldo pudo quedar a medias"})
        for sql in sorted(p.glob("*.sql")):
            if sql.name not in esperadas:
                detalle.append({"archivo": sql.name, "ok": False, "motivo": "no está en SHA256SUMS"})
                continue
            if _sha256(sql) != esperadas[sql.name]:
                detalle.append({"archivo": sql.name, "ok": False, "motivo": "la suma no coincide: el archivo cambió o se dañó"})
            elif not volcado_completo(sql):
                detalle.append({"archivo": sql.name, "ok": False, "motivo": "el volcado no termina: quedó cortado"})
            else:
                detalle.append({"archivo": sql.name, "ok": True, "motivo": ""})
        for falta in sorted(set(esperadas) - {x.name for x in p.glob("*.sql")}):
            detalle.append({"archivo": falta, "ok": False, "motivo": "está en SHA256SUMS y falta en la carpeta"})
    return {"ok": bool(detalle) and all(d["ok"] for d in detalle), "en": datetime.now(timezone.utc).isoformat(), "detalle": detalle}


def archivo(nombre: str, archivo_: str) -> Path:
    """La ruta de un archivo de un respaldo, para descargarlo."""
    p = _dentro(nombre)
    if p.is_file():
        if archivo_ != p.name:
            raise LookupError("Ese archivo no es de este respaldo.")
        return p
    if not archivo_ or "/" in archivo_ or archivo_.startswith("."):
        raise LookupError("Ese archivo no es de este respaldo.")
    f = p / archivo_
    if not f.is_file():
        raise LookupError("Ese archivo no es de este respaldo.")
    return f


def borrar(nombre: str, escrito: str, lista: list[dict]) -> dict:
    """Borra un respaldo si `escrito` es su nombre y no es el último válido. → {nombre, bytes}."""
    if (escrito or "").strip() != nombre:
        raise ValueError("Escriba el nombre exacto del respaldo para borrarlo.")
    if nombre in ultimo_valido(lista):
        raise ValueError("Es el último respaldo válido: no se borra.")
    p = _dentro(nombre)
    peso, _ = _peso(p)
    shutil.rmtree(p) if p.is_dir() else p.unlink()
    log.info("Respaldos: se borró %s (%s bytes).", nombre, peso)
    return {"nombre": nombre, "bytes": peso}


# --- crear uno ahora -------------------------------------------------------------------------------------------------


def trabajo() -> dict:
    """El respaldo en curso o el último lanzado desde aquí, con las últimas líneas de su registro."""
    t = dict(_TRABAJO)
    lineas = []
    if t["registro"] and Path(t["registro"]).is_file():
        lineas = Path(t["registro"]).read_text(encoding="utf-8", errors="replace").splitlines()[-12:]
    return {**{k: v for k, v in t.items() if k != "pid"}, "lineas": lineas}


async def crear(simular: bool = False) -> dict:
    """Lanza `respaldar.sh` (o `--simular`) en segundo plano, con su registro en `logs/`. Uno a la vez. No espera."""
    if _TRABAJO["estado"] == "corriendo":
        raise RuntimeError("Ya hay un respaldo en curso.")
    ahora = datetime.now()
    registro = RAIZ_REPO / "logs" / f"respaldo-{'simulado' if simular else 'manual'}-{ahora:%Y%m%d-%H%M%S}.log"
    registro.parent.mkdir(exist_ok=True)
    salida = registro.open("wb")
    proc = await asyncio.create_subprocess_exec(str(RAIZ_REPO / "respaldar.sh"), *(["--simular"] if simular else []),
                                                cwd=str(RAIZ_REPO), stdout=salida, stderr=subprocess.STDOUT,
                                                stdin=subprocess.DEVNULL, start_new_session=True,
                                                # Desde la pantalla no se espera al SSD: si no está, se dice ya.
                                                env={**os.environ, "RESPALDO_ESPERA_DISCO": "0"})
    salida.close()
    _TRABAJO.update(estado="corriendo", inicio=datetime.now(timezone.utc).isoformat(), fin="", codigo=None,
                    registro=str(registro), simular=simular, pid=proc.pid)
    log.info("Respaldos: se lanzó respaldar.sh%s (pid %s, registro %s).", " --simular" if simular else "", proc.pid, registro.name)

    async def esperar() -> None:
        codigo = await proc.wait()
        _TRABAJO.update(estado="listo" if codigo == 0 else "falló", fin=datetime.now(timezone.utc).isoformat(), codigo=codigo)
        log.info("Respaldos: respaldar.sh terminó con %s.", codigo)

    asyncio.get_running_loop().create_task(esperar())
    return trabajo()


# --- el programa y la retención --------------------------------------------------------------------------------------


def leer_politica() -> dict:
    return ret.leer_politica(ruta_politica())


def reemplazos(politica: dict, python: str, raiz_respaldos: str, ruta_pol: str) -> dict[str, str | None]:
    """{archivo de reemplazo de systemd: contenido (None = se quita)} de la política (pura). El temporizador toma su
    `OnCalendar`; el servicio cambia la rotación de Waqaychay (`rotar`) por la de la política (después de cada respaldo)."""
    cal = ret.calendario(politica)
    timer = None if cal is None else f"[Timer]\n# Lo escribe Qillqa (Administración → Datos y almacenamiento); borrarlo vuelve a lo de antes.\nOnCalendar=\nOnCalendar={cal}\n"
    rotar = (f"{python} {RAIZ_REPO / 'backend/app/servicios/respaldos_retencion.py'} --raiz {raiz_respaldos} "
             f"--politica {ruta_pol} --aplicar")
    servicio = ("[Service]\n# Lo escribe Qillqa (Administración → Datos y almacenamiento): la rotación por la política de "
                "respaldos.json en vez de los días ajustados en Waqaychay. Borrarlo vuelve a lo de antes.\n"
                f"ExecStartPost=\nExecStartPost={rotar}\n")
    return {f"{UNIDAD}.timer.d/{REEMPLAZO}": timer, f"{UNIDAD}.service.d/{REEMPLAZO}": servicio}


def _systemctl(*args: str) -> tuple[int, str]:
    try:
        r = subprocess.run(["systemctl", "--user", *args], capture_output=True, text=True, timeout=20)
        return r.returncode, (r.stdout or r.stderr or "").strip()
    except (OSError, subprocess.TimeoutExpired) as e:
        return 1, str(e)


def programador() -> dict:
    """El temporizador real: activo, próxima y última vez, y cómo terminó el último respaldo programado. Solo lee."""
    def propiedades(unidad: str, props: str) -> dict:
        codigo, texto = _systemctl("show", unidad, "-p", props)
        return dict(linea.split("=", 1) for linea in texto.splitlines() if "=" in linea) if codigo == 0 else {}
    t = propiedades(f"{UNIDAD}.timer", "ActiveState,UnitFileState,NextElapseUSecRealtime,LastTriggerUSec,TimersCalendar")
    s = propiedades(f"{UNIDAD}.service", "ExecMainStatus,ExecMainExitTimestamp")
    aplicada = (dir_unidades() / f"{UNIDAD}.service.d" / REEMPLAZO).is_file()
    return {"disponible": bool(t), "activo": t.get("ActiveState") == "active", "habilitado": t.get("UnitFileState") == "enabled",
            "proxima": t.get("NextElapseUSecRealtime", ""), "ultima": t.get("LastTriggerUSec", ""),
            "ultimo_codigo": s.get("ExecMainStatus", ""), "ultimo_fin": s.get("ExecMainExitTimestamp", ""),
            "politica_aplicada": aplicada}


def guardar_politica(valor: dict, aplicar: bool) -> dict:
    """Guarda la política y, con `aplicar`, la pone en el temporizador real (archivos de reemplazo + daemon-reload;
    apagada, `disable --now`; encendida otra vez, `enable --now`). → {politica, programador, aplicado, mensaje}."""
    pol = ret.politica_limpia(valor)
    ruta = ruta_politica()
    ruta.parent.mkdir(parents=True, exist_ok=True)
    ruta.write_text(json.dumps(pol, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    if not aplicar:
        return {"politica": pol, "programador": programador(), "aplicado": False, "mensaje": "Guardada; aún no rige."}
    r = raiz()
    if r is None or not r.is_dir():
        return {"politica": pol, "programador": programador(), "aplicado": False,
                "mensaje": "Guardada, pero no rige: el SSD de los respaldos no está montado."}
    for rel, contenido in reemplazos(pol, shutil.which("python3") or "/usr/bin/python3", str(r or ""), str(ruta)).items():
        destino = dir_unidades() / rel
        if contenido is None:
            destino.unlink(missing_ok=True)
        else:
            destino.parent.mkdir(parents=True, exist_ok=True)
            destino.write_text(contenido, encoding="utf-8")
    codigo, texto = _systemctl("daemon-reload")
    if codigo == 0:
        codigo, texto = _systemctl(*(["disable", "--now"] if pol["frecuencia"] == "apagada" else ["enable", "--now"]), f"{UNIDAD}.timer")
    log.info("Respaldos: política aplicada al programador (%s; systemctl %s).", pol, codigo)
    return {"politica": pol, "programador": programador(), "aplicado": codigo == 0,
            "mensaje": "Rige en el programador." if codigo == 0 else f"No se pudo aplicar: {texto[:300]}"}


def pasos_para_restaurar(nombre: str) -> list[str]:
    """Los pasos para restaurar un respaldo en la INSTANCIA DE PRUEBA, para revisarlo antes de tocar producción (pura salvo
    la lista de archivos). Restaurar producción no es un botón: se decide y se hace a mano, con la API detenida."""
    p = _dentro(nombre)
    sqls = sorted(x.name for x in p.glob("*.sql")) if p.is_dir() else [p.name]
    pasos = ["cd ~/Documents/qillqa && source entorno.sh && qillqa_cargar_env",
             f"( cd \"{p}\" && sha256sum -c SHA256SUMS )   # que esté entero" if p.is_dir() else f"# {p.name}: archivo suelto, sin sumas"]
    for s in sqls:
        base = "qillqa_prueba" if s in ("base_de_datos.sql",) or s.endswith(".sql.gz") else "qillqa_prueba_" + s.removeprefix("base_de_datos_").removesuffix(".sql")
        lector = f"gunzip -c \"{p}\"" if s.endswith(".gz") else f"cat \"{p / s}\""
        pasos += [f"docker compose exec -T db dropdb -U \"$POSTGRES_USER\" --if-exists {base}   # solo una base de PRUEBA",
                  f"docker compose exec -T db createdb -U \"$POSTGRES_USER\" {base}",
                  f"{lector} | docker compose exec -T db psql -q -U \"$POSTGRES_USER\" {base}"]
    pasos.append("scripts/instancia_prueba.sh   # la API de prueba (8010) sobre qillqa_prueba: revisar ahí")
    return pasos
