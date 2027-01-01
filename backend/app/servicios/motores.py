"""Los motores que mueven Qillqa (Administración › Motores, 2026-12-25): qué hay instalado, si FUNCIONA y cuánto consume.

Nació de un hallazgo: en producción, tres herramientas de Raphi llevaban semanas sin poder correr (les faltaba un paquete)
y ninguna pantalla lo decía. Por eso aquí nada se declara: `datos/motores.yml` dice qué es cada motor y este servicio lo
busca, le pregunta su versión y, a pedido, lo hace trabajar con una muestra inventada y mide el resultado.

- `sondear()`: está o no y en qué versión (programas, paquetes, otros entornos, modelos, la web y servicios). Solo lee.
- `probar(id)`: una prueba real, de a una, con tiempo y memoria medidos. Nunca toca datos de la entidad.
- `aplicar(valor)`: lo apagado en Raphi y cuántos trabajos a la vez, sin reiniciar. Se guarda en `ajustes` (CLAVE).
- `descargar(id)`: un modelo que falta, desde su dirección fija y solo si su suma SHA-256 coincide.
- `versiones_nuevas()`: pregunta a PyPI, solo a pedido, por versiones y avisos de seguridad. Sale el nombre del paquete
  y nada más. Actualizar no se hace desde aquí: se da la orden para la terminal.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import subprocess
import tempfile
import threading
import time
import urllib.request
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from functools import lru_cache
from importlib import metadata
from pathlib import Path

import yaml

RAIZ = Path(__file__).resolve().parents[3]
CATALOGO = Path(__file__).resolve().parents[1] / "datos" / "motores.yml"
CLAVE = "motores"
VIGENCIA_S = 600                     # la sonda se repite cada 10 minutos o al pedirlo
DISCO_RESERVA = 5 * 1024**3          # una descarga nunca deja menos que esto libre
_VERSION = re.compile(r"\d+(?:\.\d+)+(?:[-.]?(?:rc|a|b|p)?\d+)?|\d{2,}")

_CANDADO_PRUEBA = threading.Lock()
_CANDADO_SONDA = threading.Lock()
_sonda: tuple[float, dict[str, dict]] | None = None
DESCARGAS: dict[str, dict] = {}
fuente_fondo: Callable[[], tuple | None] | None = None      # el intérprete, el guion y el modelo del recorte; None si falta


class ErrorMotor(Exception):
    """Lo que se le dice a quien administra, tal cual."""


# --- el catálogo -------------------------------------------------------------------------------------------------


@lru_cache(maxsize=1)
def catalogo() -> dict:
    return yaml.safe_load(CATALOGO.read_text(encoding="utf-8"))


def ficha(ident: str) -> dict:
    for m in catalogo()["motores"]:
        if m["id"] == ident:
            return m
    raise ErrorMotor("Ese motor no existe.")


def apagables() -> dict[str, str]:
    """{id: requisito de Raphi} de los que se pueden apagar: los que Raphi pide por su nombre y no son esenciales."""
    return {m["id"]: m["requisito"] for m in catalogo()["motores"] if m.get("requisito") and not m.get("esencial")}


# --- lo guardado -------------------------------------------------------------------------------------------------


def tope_trabajos() -> int:
    """Cuántos trabajos a la vez admite esta computadora: la mitad de sus núcleos, hasta 4."""
    return max(1, min(4, (os.cpu_count() or 2) // 2))


def normalizar(valor: dict | None) -> dict:
    """{"apagados": [ids], "trabajos": n o None, "pruebas": {id: resultado}}; lo que no vale se descarta. Pura."""
    v = valor if isinstance(valor, dict) else {}
    apagados = v.get("apagados") if isinstance(v.get("apagados"), list) else []
    n = v.get("trabajos")
    pruebas = v.get("pruebas") if isinstance(v.get("pruebas"), dict) else {}
    conocidos = {m["id"] for m in catalogo()["motores"]}
    return {"apagados": sorted({a for a in apagados if a in apagables()}),
            "trabajos": min(n, tope_trabajos()) if isinstance(n, int) and not isinstance(n, bool) and n >= 1 else None,
            "pruebas": {k: r for k, r in pruebas.items() if k in conocidos and isinstance(r, dict)}}


def aplicar(valor: dict | None) -> dict:
    """Lleva a Raphi lo guardado: lo apagado y los trabajos a la vez. Surte efecto en el siguiente trabajo."""
    from raphi import config as raphi_config
    from raphi.motor import base

    v = normalizar(valor)
    base.apagar(apagables()[a] for a in v["apagados"])
    if v["trabajos"]:
        raphi_config.fijar_concurrencia(v["trabajos"])
    return v


# --- la sonda ----------------------------------------------------------------------------------------------------


def leer_version(texto: str) -> str:
    """La primera versión que aparece en lo que responde un programa («tesseract 5.5.0» → «5.5.0»). Pura."""
    hallada = _VERSION.search(texto or "")
    return hallada.group(0) if hallada else ""


def carpeta_modelos() -> Path:
    from app.config import raiz_fototeca
    return raiz_fototeca() / "modelos"


def _entorno(nombre: str) -> Path | None:
    """La carpeta de un entorno aparte de Python (Whisper, datafw)."""
    if nombre == "whisper":
        from raphi.motor.base import whisper_liviano
        python = whisper_liviano()
        return python.parents[1] if python else None
    ruta = Path(os.environ.get("DATAFW_DIR") or RAIZ.parent / "datafw") / ".venv"
    return ruta if ruta.is_dir() else None


def _mirar(m: dict) -> dict:
    """¿Está? ¿En qué versión? Sin hacerlo trabajar."""
    s = m["sonda"]
    if "programa" in s:
        from raphi.motor.base import carpeta_propia
        propia = carpeta_propia()
        ruta = shutil.which(s["programa"], path=os.pathsep.join(filter(None, [str(propia or ""), os.environ.get("PATH", "")])))
        if not ruta:
            return {"instalado": False}
        try:
            r = subprocess.run([ruta, *s.get("version", ["--version"])], capture_output=True, text=True, errors="replace",
                               timeout=20, stdin=subprocess.DEVNULL)
            return {"instalado": True, "version": leer_version(r.stdout or r.stderr)}
        except (OSError, subprocess.TimeoutExpired):
            return {"instalado": True, "version": "", "aviso": "No respondió al preguntarle su versión."}
    if "entorno" in s:
        carpeta = _entorno(s["entorno"])
        if carpeta is None:
            return {"instalado": False}
        nombre = s["paquete"].replace("-", "_")
        hallado = next(iter(carpeta.glob(f"lib/python*/site-packages/{nombre}-*.dist-info")), None)
        return {"instalado": True, "version": hallado.name.removesuffix(".dist-info").split("-", 1)[1]} if hallado else {"instalado": False}
    if "paquete" in s:
        try:
            return {"instalado": True, "version": metadata.version(s["paquete"])}
        except metadata.PackageNotFoundError:
            return {"instalado": False}
    if "modelo" in s:
        ruta = carpeta_modelos() / s["modelo"]
        return {"instalado": True, "version": "", "bytes": ruta.stat().st_size} if ruta.is_file() else {"instalado": False}
    if "web" in s:
        try:
            j = json.loads((RAIZ / "frontend" / "node_modules" / s["web"] / "package.json").read_text(encoding="utf-8"))
            return {"instalado": True, "version": str(j.get("version", ""))}
        except (OSError, ValueError):
            return {"instalado": False}
    if "puerto" in s:
        from app.servicios.salud import puerto_colab
        import socket
        with socket.socket() as c:
            c.settimeout(0.5)
            vivo = c.connect_ex(("127.0.0.1", puerto_colab())) == 0
        return {"instalado": vivo, "version": ""}
    return {"instalado": True, "version": ""}               # PostgreSQL: si se leyó el ajuste, está; su versión, la API


def enlazar_fondo() -> None:
    """Raphi recorta figuras con el modelo y el entorno que ya tiene el editor de piezas (Ruray): uno para todos. Se llama al
    arrancar y al terminar una descarga: un modelo recién bajado sirve sin reiniciar la API. De dónde salen lo dice el
    anfitrión (`fuente_fondo`, en `app.plataforma`): este servicio no importa a Ruray."""
    piezas = fuente_fondo() if fuente_fondo else None
    if piezas:
        for clave, valor in zip(("PYTHON", "GUION", "MODELO"), piezas, strict=True):
            os.environ.setdefault(f"RAPHI_FONDO_{clave}", str(valor))


def sondear(forzar: bool = False, guardada: bool = False) -> dict[str, dict]:
    """Todos los motores, en paralelo. Se guarda `VIGENCIA_S`; `forzar` vuelve a mirar (también en Raphi) y `guardada` se
    conforma con la última mirada, tenga la edad que tenga: tras una prueba no hay que esperar a los demás."""
    global _sonda
    with _CANDADO_SONDA:
        if not forzar and _sonda and (guardada or time.monotonic() - _sonda[0] < VIGENCIA_S):
            return _sonda[1]
        if forzar:
            from raphi.motor.base import olvidar_disponibles
            olvidar_disponibles()
        motores = catalogo()["motores"]
        with ThreadPoolExecutor(max_workers=4) as grupo:
            _sonda = (time.monotonic(), dict(zip((m["id"] for m in motores), grupo.map(_mirar, motores), strict=True)))
        return _sonda[1]


def herramientas() -> dict[str, list[dict]]:
    """{requisito: [{id, titulo}]}: qué herramientas de Raphi usan cada motor, según ellas mismas lo declaran."""
    from raphi import motor
    salida: dict[str, list[dict]] = {}
    for op in motor.REGISTRO.values():
        for r in op.requiere:
            salida.setdefault(r, []).append({"id": op.id, "titulo": op.titulo})
    return salida


def estado(m: dict, visto: dict, apagado: bool, prueba: dict | None) -> str:
    """`falta` · `apagado` · `fallo` (la última prueba falló) · `ok` (probado) · `sin_probar` · `instalado` (está, y no tiene
    prueba automática). Pura."""
    if not visto.get("instalado"):
        return "falta"
    if apagado:
        return "apagado"
    if prueba:
        antes, ahora = prueba.get("version", ""), visto.get("version", "")
        if not antes or not ahora or antes == ahora:          # una prueba de otra versión ya no dice nada; sin versión a la vista, vale
            return "ok" if prueba.get("ok") else "fallo"
    return "sin_probar" if "prueba" in m else "instalado"


def panorama(valor: dict | None, forzar: bool = False, guardada: bool = False) -> dict:
    """Lo que pinta la pantalla."""
    from raphi import config as raphi_config

    v = normalizar(valor)
    vistos, usos = sondear(forzar, guardada), herramientas()
    lista = []
    for m in catalogo()["motores"]:
        visto, prueba = vistos[m["id"]], v["pruebas"].get(m["id"])
        apagado = m["id"] in v["apagados"]
        lista.append({k: m.get(k) for k in ("id", "nombre", "grupo", "que", "licencia", "sitio", "modulos", "nota", "alternativa")}
                     | {"esencial": bool(m.get("esencial")), "apagable": m["id"] in apagables(), "apagado": apagado,
                        "se_prueba": "prueba" in m, "se_descarga": "descarga" in m,
                        "descarga_bytes": (m.get("descarga") or {}).get("bytes"),
                        "descarga": DESCARGAS.get(m["id"]), "version": visto.get("version", ""), "bytes": visto.get("bytes"),
                        "aviso": visto.get("aviso", ""), "herramientas": usos.get(m.get("requisito", ""), []),
                        "prueba": prueba, "estado": estado(m, visto, apagado, prueba)})
    return {"motores": lista, "pendientes": catalogo()["pendientes"], "equipo": equipo(),
            "trabajos": raphi_config.config.concurrencia, "trabajos_tope": tope_trabajos()}


# --- el equipo y lo que consume una prueba -----------------------------------------------------------------------


def _meminfo() -> dict[str, int]:
    datos = {}
    for linea in Path("/proc/meminfo").read_text().splitlines():
        clave, _, resto = linea.partition(":")
        datos[clave] = int(resto.split()[0]) * 1024
    return datos


def equipo() -> dict:
    """Lo que hay libre ahora en esta computadora."""
    try:
        mem = _meminfo()
    except (OSError, ValueError, IndexError):
        mem = {}
    disco = shutil.disk_usage(RAIZ)
    return {"nucleos": os.cpu_count() or 1, "carga": round(os.getloadavg()[0], 1), "ram": mem.get("MemTotal"),
            "ram_libre": mem.get("MemAvailable"), "disco_libre": disco.free, "disco": disco.total}


def _descendientes(raiz: int) -> set[int]:
    hijos: dict[int, list[int]] = {}
    for p in Path("/proc").iterdir():
        if p.name.isdigit():
            try:
                padre = int((p / "stat").read_text().rsplit(")", 1)[1].split()[1])
            except (OSError, ValueError, IndexError):
                continue
            hijos.setdefault(padre, []).append(int(p.name))
    vistos, cola = set(), list(hijos.get(raiz, []))
    while cola:
        pid = cola.pop()
        if pid not in vistos:
            vistos.add(pid)
            cola += hijos.get(pid, [])
    return vistos


class Medidor:
    """La memoria máxima de los programas que una prueba lanza (los que ya corrían no cuentan)."""

    def __enter__(self):
        self.pico, self._fin = 0, threading.Event()
        self._antes = _descendientes(os.getpid())
        self._hilo = threading.Thread(target=self._mirar, daemon=True)
        self._hilo.start()
        return self

    def _mirar(self) -> None:
        pagina = os.sysconf("SC_PAGE_SIZE")
        while not self._fin.wait(0.1):
            suma = 0
            for pid in _descendientes(os.getpid()) - self._antes:
                try:
                    suma += int(Path(f"/proc/{pid}/statm").read_text().split()[1]) * pagina
                except (OSError, ValueError, IndexError):
                    pass
            self.pico = max(self.pico, suma)

    def __exit__(self, *_):
        self._fin.set()
        self._hilo.join(2)


# --- las pruebas -------------------------------------------------------------------------------------------------


def _muestra(clase: str, d: Path) -> Path:
    """Un archivo inventado de la clase pedida. Nada de la entidad."""
    texto = "Prueba de funcionamiento de Qillqa: acción, número, señal."
    if clase == "pdf":
        import pymupdf
        with pymupdf.open() as doc:
            for i in range(2):
                doc.new_page().insert_text((72, 100), f"{texto} Página {i + 1}.", fontsize=12)
            doc.save(d / "muestra.pdf")
        return d / "muestra.pdf"
    if clase in ("foto", "escaneo", "letras"):
        from PIL import Image, ImageDraw, ImageFont
        if clase == "foto":
            img = Image.new("RGB", (640, 480), "white")
            ImageDraw.Draw(img).ellipse((180, 100, 460, 380), fill=(150, 30, 40))
            img.save(d / "muestra.png")
            return d / "muestra.png"
        img = Image.new("RGB", (1240, 500), "white")
        ImageDraw.Draw(img).text((80, 180), "OFICIO DE PRUEBA 2026", fill="black", font=ImageFont.load_default(size=72))
        img.save(d / "muestra.png", dpi=(150, 150))
        if clase == "letras":
            return d / "muestra.png"
        img.save(d / "muestra.pdf", resolution=150)
        return d / "muestra.pdf"
    if clase == "docx":
        from docx import Document
        doc = Document()
        doc.add_paragraph(texto)
        doc.save(str(d / "muestra.docx"))
        return d / "muestra.docx"
    if clase == "srt":
        (d / "muestra.srt").write_text("1\n00:00:00,000 --> 00:00:06,000\n" + f"{texto} " * 4 + "\n", encoding="utf-8")
        return d / "muestra.srt"
    if clase == "audio":
        import math
        import struct
        import wave
        with wave.open(str(d / "muestra.wav"), "wb") as w:
            w.setnchannels(1), w.setsampwidth(2), w.setframerate(16000)
            w.writeframes(b"".join(struct.pack("<h", int(9000 * math.sin(i / 6))) for i in range(16000)))
        return d / "muestra.wav"
    raise ErrorMotor(f"No hay muestra de «{clase}».")


def _correr(orden: list[str], timeout: int = 90, **mas) -> str:
    r = subprocess.run(orden, capture_output=True, text=True, errors="replace", timeout=timeout, stdin=subprocess.DEVNULL, **mas)
    if r.returncode != 0:
        raise ErrorMotor(" · ".join((r.stderr or r.stdout).strip().splitlines()[-2:])[:300] or f"terminó con código {r.returncode}")
    return r.stdout


def _propia(nombre: str, d: Path) -> str:
    """Las pruebas que no pasan por Raphi. Devuelven lo que se comprobó."""
    if nombre == "latex":
        (d / "p.tex").write_text("\\documentclass{article}\\begin{document}Acción, número, señal.\\end{document}", encoding="utf-8")
        _correr(["lualatex", "-interaction=nonstopmode", "-halt-on-error", "p.tex"], cwd=d)
        if not (d / "p.pdf").is_file():
            raise ErrorMotor("Terminó, pero sin PDF.")
        return "Compuso un PDF"
    if nombre == "tesseract":
        leido = _correr(["tesseract", str(_muestra("letras", d)), "-", "-l", "spa"])
        if "PRUEBA" not in leido.upper():
            raise ErrorMotor("Corrió, pero no reconoció el texto de la muestra.")
        return "Leyó el texto de una imagen"
    if nombre == "fondo":
        from raphi.motor.base import fondo_ia
        motor = fondo_ia()
        if motor is None:
            raise ErrorMotor("Falta el entorno del recorte (ruray/.venv-motores) o su modelo.")
        python, guion, modelo = motor
        _correr([python, "-I", guion, str(_muestra("foto", d)), str(d / "m.png"), "--modelo", modelo], timeout=240)          # 20 s en calma; con el equipo cargado, varias veces más
        from PIL import Image
        with Image.open(d / "m.png") as m:
            m = m.convert("L")
            centro, esquina = m.getpixel((m.width // 2, m.height // 2)), m.getpixel((3, 3))
        if centro < 200 or esquina > 55:
            raise ErrorMotor("Corrió, pero no separó la figura de la muestra.")
        return "Separó una figura de su fondo"
    if nombre == "red":
        import networkx as nx
        g = nx.DiGraph([("a", "c"), ("b", "c"), ("c", "d")])
        if max(nx.degree_centrality(g).items(), key=lambda x: x[1])[0] != "c":
            raise ErrorMotor("La medida de la red no dio lo esperado.")
        return "Midió una red pequeña"
    if nombre == "colab":
        if not _mirar(ficha("colab"))["instalado"]:
            raise ErrorMotor("El servidor de edición simultánea no responde.")
        return "El servidor responde"
    raise ErrorMotor("Este motor no tiene prueba.")


def probar(ident: str) -> dict:
    """Hace trabajar un motor con una muestra y mide. Devuelve {ok, detalle, ms, pico, en, version}."""
    m = ficha(ident)
    if "prueba" not in m:
        raise ErrorMotor("Este motor no tiene prueba automática.")
    if not _CANDADO_PRUEBA.acquire(blocking=False):
        raise ErrorMotor("Ya hay una prueba en marcha. Espere a que termine.")
    try:
        inicio = time.perf_counter()
        with tempfile.TemporaryDirectory(prefix="qillqa-motor-") as tmp, Medidor() as medidor:
            try:
                ok, detalle = True, _trabajar(m, Path(tmp))
            except subprocess.TimeoutExpired:
                ok, detalle = False, "Tardó demasiado y se detuvo."
            except Exception as e:  # noqa: BLE001  el fallo es justamente lo que la prueba informa
                ok, detalle = False, str(e).replace(tmp, "…")[:300] or type(e).__name__
        return {"ok": ok, "detalle": detalle, "ms": round((time.perf_counter() - inicio) * 1000), "pico": medidor.pico,
                "en": datetime.now(timezone.utc).isoformat(), "version": sondear(guardada=True)[ident].get("version", "")}
    finally:
        _CANDADO_PRUEBA.release()


def _trabajar(m: dict, d: Path) -> str:
    p = m["prueba"]
    if "propia" in p:
        return _propia(p["propia"], d)
    from raphi import motor
    informe = motor.ejecutar(p["operacion"], [_muestra(p["muestra"], d)], p.get("params") or {}, destino=d / "salida")
    if not informe.ok:
        raise ErrorMotor(next((e.error for e in informe.elementos if e.error), "La herramienta falló."))
    if any(not a.is_file() or not a.stat().st_size for a in informe.archivos):
        raise ErrorMotor("Terminó, pero el archivo salió vacío.")
    return f"«{motor.obtener(p['operacion']).titulo}» funcionó con una muestra"


# --- los modelos que faltan --------------------------------------------------------------------------------------


def descargar(ident: str) -> None:
    """Baja el modelo de una ficha a la carpeta de modelos. Solo su dirección fija; se queda si la suma coincide."""
    m = ficha(ident)
    d, carpeta = m.get("descarga"), carpeta_modelos()
    if not d:
        raise ErrorMotor("Este motor no se descarga desde aquí.")
    destino = carpeta / m["sonda"]["modelo"]
    if destino.is_file():
        raise ErrorMotor("Ese modelo ya está en la computadora.")
    if DESCARGAS.get(ident, {}).get("estado") == "bajando":
        raise ErrorMotor("Ya se está descargando.")
    if shutil.disk_usage(carpeta.parent).free - d["bytes"] < DISCO_RESERVA:
        raise ErrorMotor("No hay espacio: tras la descarga quedarían menos de 5 GB libres.")
    DESCARGAS[ident] = {"estado": "bajando", "bytes": 0}
    threading.Thread(target=_bajar, args=(ident, d, destino), daemon=True).start()


def _bajar(ident: str, d: dict, destino: Path) -> None:
    global _sonda
    parcial = destino.with_suffix(".parcial")
    try:
        destino.parent.mkdir(parents=True, exist_ok=True)
        suma, llevado = hashlib.sha256(), 0
        with urllib.request.urlopen(d["url"], timeout=30) as r, parcial.open("wb") as f:  # noqa: S310  dirección fija https
            while trozo := r.read(1 << 20):
                llevado += len(trozo)
                if llevado > d["bytes"]:
                    raise ErrorMotor("Pesa más de lo esperado: no es el archivo publicado.")
                suma.update(trozo)
                f.write(trozo)
                DESCARGAS[ident] = {"estado": "bajando", "bytes": llevado}
        if suma.hexdigest() != d["sha256"]:
            raise ErrorMotor("La suma de comprobación no coincide: se descartó.")
        parcial.replace(destino)
        enlazar_fondo()
        DESCARGAS[ident] = {"estado": "listo", "bytes": llevado}
        _sonda = None
    except Exception as e:  # noqa: BLE001
        parcial.unlink(missing_ok=True)
        DESCARGAS[ident] = {"estado": "fallo", "error": str(e)[:200] or type(e).__name__}


# --- versiones nuevas ---------------------------------------------------------------------------------------------


def _orden_version(v: str) -> tuple:
    return tuple(int(x) for x in re.findall(r"\d+", v)[:4])


def _pypi(paquete: str, version: str) -> dict:
    def leer(ruta: str) -> dict:
        with urllib.request.urlopen(f"https://pypi.org/pypi/{ruta}/json", timeout=10) as r:  # noqa: S310
            return json.load(r)
    nueva = leer(paquete)["info"]["version"]
    avisos = [a["id"] for a in leer(f"{paquete}/{version}").get("vulnerabilities", []) if not a.get("withdrawn")]
    return {"nueva": nueva if _orden_version(nueva) > _orden_version(version) else "", "avisos": avisos}


def versiones_nuevas() -> dict[str, dict]:
    """{id: {nueva, avisos}} de los paquetes de Python del catálogo. Lo que no contesta se omite."""
    vistos = sondear(guardada=True)
    pedidos = [(m["id"], m["sonda"]["paquete"], vistos[m["id"]]["version"]) for m in catalogo()["motores"]
               if "paquete" in m["sonda"] and vistos[m["id"]].get("version")]

    def uno(p):
        try:
            return p[0], _pypi(p[1], p[2])
        except (OSError, ValueError, KeyError):
            return p[0], None

    with ThreadPoolExecutor(max_workers=4) as grupo:
        return {i: r for i, r in grupo.map(uno, pedidos) if r}
