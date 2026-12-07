"""servicios/palabras_escritorio.py — UNA SOLA BASE DE DICCIONARIOS (2026-11-28, pedido de Edison: «ese diccionario
debe estar en nuestra base de datos, que debe sincronizarse con el diccionario de KDE, LibreOffice, TeXstudio y LaTeX
Studio […] con el diccionario del navegador y otros»).

El diccionario base ya era común: todos esos programas usan el mismo Hunspell `es_ES` de /usr/share/hunspell. Lo que
estaba separado era el diccionario PERSONAL: cada programa guarda en un archivo propio las palabras que se le
enseñaron, con su formato, y ninguno sabía de los demás. Aquí esos archivos dejan de ser el original y pasan a ser
copia de la tabla `palabras`.

    base de datos  ──exportar──▶  el canónico del ecosistema · KDE · GTK · LibreOffice · TeXstudio ·
                   ◀──importar──  Zen · Zotero · Obsidian · Calibre

Se importa antes de exportar, siempre: así lo que se enseñó en LibreOffice entra a la base, y lo que se retiró en
Qillqa (que queda marcado, no borrado) no vuelve a colarse desde un archivo viejo. Nada se escribe sin simular antes
y sin respaldar lo que había (N 5.10).

**Un programa abierto puede pisar lo que escribamos.** Zen, Zotero y Obsidian leen su diccionario al arrancar y lo
vuelven a escribir entero al cerrar: si se les escribe con la ventana abierta, al cerrarla se pierde lo puesto. Por
eso cada destino declara `cerrado_primero` y la pantalla lo dice.
"""
from __future__ import annotations

import configparser
import hashlib
import json
import os
import re
import shutil
from datetime import datetime
from io import StringIO
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modelos import Palabra
from app.servicios import palabras as svc

CABECERA_LO = "OOoUserDict1"
#: Lo que hay que escapar para que un significado entre en un .tex sin romperlo.
_LATEX = {"\\": r"\textbackslash{}", "&": r"\&", "%": r"\%", "$": r"\$", "#": r"\#", "_": r"\_",
          "{": r"\{", "}": r"\}", "~": r"\textasciitilde{}", "^": r"\textasciicircum{}"}
#: Una sigla declarable: va dentro de un `\csname` y de una lista separada por comas, así que no lleva coma, llave,
#: barra ni ningún otro carácter con significado en LaTeX.
_SIGLA_TEX = re.compile(r"^[^\s,{}\\%#$&^_~]{2,40}$")
_DECLARA = re.compile(r"^\\DeclararSigla\{([^}]+)\}")
_MARCA = "# Lo escribe Qillqa desde su diccionario compartido: no editar a mano (se pierde en la próxima vuelta)."
_MARCA_TEX = ("%% GENERADO por Qillqa desde su diccionario (las siglas con significado); no editar a mano.\n"
              "%% Lo carga el marco documental solo. Sin \\mostrar{siglas=true} no se imprime nada en el documento.")


def _escapar_tex(texto: str) -> str:
    """El significado de una sigla, tal como lo escribió una persona, metido en un .tex sin romperlo."""
    return "".join(_LATEX.get(c, c) for c in texto)


# — dónde vive cada cosa —

def _base(variable: str, por_omision: str) -> Path:
    """Una carpeta del estándar XDG, respetando la variable si está puesta. Nunca la carpeta de inicio como literal."""
    valor = os.environ.get(variable, "").strip()
    return Path(valor) if valor else Path.home() / por_omision


def _config() -> Path:
    return _base("XDG_CONFIG_HOME", ".config")


def _datos() -> Path:
    return _base("XDG_DATA_HOME", ".local/share")


def _perfil_libreoffice() -> Path | None:
    """La carpeta `wordbook` del perfil de LibreOffice (su versión mayor cambia de nombre: 4, 5…)."""
    raiz = _config() / "libreoffice"
    if not raiz.is_dir():
        return None
    for version in sorted((d for d in raiz.iterdir() if d.is_dir()), reverse=True):
        wordbook = version / "user" / "wordbook"
        if wordbook.is_dir():
            return wordbook
    return None


def _ini_de(texto: str) -> configparser.ConfigParser:
    ini = configparser.ConfigParser(interpolation=None)
    ini.optionxform = str
    try:
        ini.read_string(texto)
    except configparser.Error:
        ini = configparser.ConfigParser(interpolation=None)
        ini.optionxform = str
    return ini


def _perfil_mozilla(raiz: Path | None) -> Path | None:
    """El perfil en uso de un programa de Mozilla (Zen, Firefox, Zotero), leído de su `profiles.ini`.

    Manda el `[InstallXXXX] Default=` cuando existe, que es el perfil que abre de verdad esa instalación; si no, el
    `[ProfileN]` marcado `Default=1`; si no, el primero que haya."""
    if raiz is None:
        return None
    ini_ruta = raiz / "profiles.ini"
    if not ini_ruta.is_file():
        return None
    ini = _ini_de(ini_ruta.read_text(encoding="utf-8", errors="replace"))
    for seccion in ini.sections():
        if seccion.startswith("Install") and ini.get(seccion, "Default", fallback=""):
            carpeta = raiz / ini.get(seccion, "Default")
            if carpeta.is_dir():
                return carpeta
    perfiles = [s for s in ini.sections() if s.startswith("Profile")]
    for seccion in sorted(perfiles, key=lambda s: ini.get(s, "Default", fallback="") != "1"):
        ruta = ini.get(seccion, "Path", fallback="")
        if not ruta:
            continue
        carpeta = (raiz / ruta) if ini.get(seccion, "IsRelative", fallback="1") == "1" else Path(ruta)
        if carpeta.is_dir():
            return carpeta
    return None


def _raiz_zen() -> Path | None:
    """Zen, instalado a la manera de siempre o por Flatpak."""
    for raiz in (Path.home() / ".zen", Path.home() / ".var/app/app.zen_browser.zen/.zen"):
        if (raiz / "profiles.ini").is_file():
            return raiz
    return None


# — un destino —

class Destino:
    """El diccionario personal de un programa: dónde está, cómo se lee y cómo se escribe."""

    def __init__(self, id: str, programa: str, ruta: Path | None, formato: str, nota: str = "",
                 cerrado_primero: bool = False, solo_escritura: bool = False):
        self.id, self.programa, self.ruta, self.formato = id, programa, ruta, formato
        self.nota, self.cerrado_primero = nota, cerrado_primero
        #: Un destino que no es un diccionario personal sino algo que Qillqa escribe: no se aprende nada de él.
        self.solo_escritura = solo_escritura

    # — lectura —
    def leer(self) -> list[str]:
        if self.ruta is None or not self.ruta.is_file():
            return []
        texto = self.ruta.read_text(encoding="utf-8", errors="replace")
        if self.formato == "siglas-latex":
            return [m.group(1) for linea in texto.splitlines() if (m := _DECLARA.match(linea))]
        if self.formato == "sonnet":
            crudo = _ini_de(texto).get("Spelling", f"ignore_{svc.IDIOMA}", fallback="")
            return [p.strip() for p in crudo.split(",") if svc.PALABRA.match(p.strip())]
        if self.formato == "calibre":
            try:
                prefs = json.loads(texto)
            except json.JSONDecodeError:
                return []
            salida = []
            for libreta in prefs.get("user_dictionaries", []):
                for entrada in libreta.get("words", []):
                    palabra = entrada[0] if isinstance(entrada, (list, tuple)) and entrada else entrada
                    if isinstance(palabra, str) and svc.PALABRA.match(palabra):
                        salida.append(palabra)
            return salida
        if self.formato == "libreoffice":
            _, _, cuerpo = texto.partition("---\n")
            lineas = cuerpo.splitlines()
        else:                                   # lista, mozilla, electron
            lineas = texto.splitlines()
        palabras = []
        for linea in lineas:
            linea = linea.strip()
            if not linea or linea.startswith("#") or linea.startswith(CABECERA_LO) or linea.startswith("checksum_v1"):
                continue
            linea = re.split(r"[/=]", linea)[0].strip()   # LibreOffice admite «palabra/afijo» y «mal==bien»
            if svc.PALABRA.match(linea):
                palabras.append(linea)
        return palabras

    # — escritura —
    def texto_para(self, palabras: list[str], siglas: list[tuple[str, str]] | None = None) -> str:
        if self.formato == "siglas-latex":
            # Cada sigla con su significado, para que un documento pueda declararlas. El `\providecommand` deja el
            # archivo inofensivo si lo carga un .tex que no es del marco (LaTeX Studio sobre un article suelto).
            lineas = [_MARCA_TEX, "\\providecommand{\\DeclararSigla}[2]{}", ""]
            for sigla, significa in (siglas or []):
                if _SIGLA_TEX.match(sigla):
                    lineas.append("\\DeclararSigla{%s}{%s}" % (sigla, _escapar_tex(significa)))
            return "\n".join(lineas) + "\n"
        if self.formato == "libreoffice":
            return f"{CABECERA_LO}\nlang: <none>\ntype: positive\n---\n" + "".join(f"{p}\n" for p in palabras)
        if self.formato == "sonnet":
            # El corrector de KDE guarda las palabras DENTRO de su configuración: hay que conservar todo lo demás
            # (idioma, opciones) y cambiar solo esa clave.
            ini = _ini_de(self.ruta.read_text(encoding="utf-8", errors="replace")
                          if self.ruta and self.ruta.is_file() else "")
            if not ini.has_section("Spelling"):
                ini.add_section("Spelling")
            ini.set("Spelling", f"ignore_{svc.IDIOMA}", ",".join(palabras))
            buzon = StringIO()
            ini.write(buzon, space_around_delimiters=False)
            return buzon.getvalue()
        if self.formato == "calibre":
            # Calibre guarda varias libretas; se mantiene la nuestra y las suyas se dejan intactas.
            prefs: dict = {}
            if self.ruta and self.ruta.is_file():
                try:
                    prefs = json.loads(self.ruta.read_text(encoding="utf-8", errors="replace"))
                except json.JSONDecodeError:
                    prefs = {}
            libretas = [l for l in prefs.get("user_dictionaries", []) if l.get("name") != "Qillqa"]
            libretas.append({"name": "Qillqa", "is_active": True,
                             "words": [[p, svc.IDIOMA.split("_")[0]] for p in palabras]})
            prefs["user_dictionaries"] = libretas
            return json.dumps(prefs, indent=2, ensure_ascii=False) + "\n"
        if self.formato == "electron":
            # Chromium valida la suma del archivo; si no cuadra, descarta el diccionario entero (no rompe nada, pero
            # tampoco serviría de nada escribirlo mal).
            cuerpo = "".join(f"{p}\n" for p in palabras)
            return cuerpo + f"checksum_v1 = {hashlib.md5(cuerpo.encode('utf-8')).hexdigest()}\n"
        if self.formato == "mozilla":
            # persdict.dat no admite comentarios: cada línea es una palabra, así que no lleva la marca de Qillqa.
            return "".join(f"{p}\n" for p in palabras)
        return f"{_MARCA}\n" + "".join(f"{p}\n" for p in palabras)      # lista: el canónico y los demás

    def dict(self) -> dict:
        return {"id": self.id, "programa": self.programa, "formato": self.formato,
                "ruta": str(self.ruta) if self.ruta else "", "nota": self.nota,
                "cerrado_primero": self.cerrado_primero, "solo_escritura": self.solo_escritura,
                "existe": bool(self.ruta and self.ruta.is_file()),
                "palabras": len(self.leer())}


def _ruta_siglas() -> Path:
    """El archivo de la declaración de siglas. SIGLAS_TEX manda, porque Qillqasqa lee el MISMO archivo para saber
    qué siglas puede declarar un documento (`qillqasqa/config.py::ruta_siglas`); sin ella, el diccionario
    compartido del ecosistema."""
    from app.config import config
    if config.siglas_tex:
        return Path(config.siglas_tex)
    return _datos() / "qillqa" / "diccionario" / "siglas-diccionario.tex"


def destinos() -> list[Destino]:
    """Los archivos que Qillqa mantiene al día. El canónico es el del ecosistema: el que leen nuestros programas."""
    wordbook = _perfil_libreoffice()
    zen = _perfil_mozilla(_raiz_zen())
    zotero = _perfil_mozilla(Path.home() / ".zotero" / "zotero")
    return [
        Destino("canonico", "El ecosistema (LaTeX Studio, Quarto Studio, Ñawinchay)",
                _datos() / "qillqa" / "diccionario" / f"{svc.IDIOMA}.txt", "lista",
                "Una palabra por línea: el archivo que lee cualquier programa nuestro."),
        Destino("sonnet", "KDE (Kate, Okular, LaTeX Studio)",
                _config() / "sonnetrc", "sonnet",
                "Lo que el corrector de KDE (Sonnet) toma como palabras aceptadas, dentro de su propia configuración."),
        Destino("enchant", "Aplicaciones GTK (enchant)",
                _config() / "enchant" / f"{svc.IDIOMA}.dic", "lista",
                "El diccionario personal de enchant: lo usan las aplicaciones GTK y la orden «enchant-2»."),
        Destino("libreoffice", "LibreOffice",
                (wordbook / "standard.dic") if wordbook else None, "libreoffice",
                "Su libreta de palabras («standard.dic»), la que ya está activa en Writer."),
        Destino("texstudio", "TeXstudio",
                _config() / "texstudio" / "qillqa.dic", "lista",
                "Se elige una vez en Opciones → Revisión de idioma → Diccionario del usuario."),
        Destino("zen", "Zen (el navegador)",
                (zen / "persdict.dat") if zen else None, "mozilla",
                "Lo que el navegador acepta al escribir en una página.", cerrado_primero=True),
        Destino("zotero", "Zotero",
                (zotero / "persdict.dat") if zotero else None, "mozilla",
                "Lo que Zotero acepta en sus notas.", cerrado_primero=True),
        Destino("obsidian", "Obsidian",
                _config() / "obsidian" / "Custom Dictionary.txt", "electron",
                "Lo que Obsidian acepta en las notas del vault.", cerrado_primero=True),
        Destino("siglas-latex", "LaTeX: la declaración de siglas",
                _ruta_siglas(), "siglas-latex",
                "Cada sigla con su significado, para que un documento pueda declararlas. No aparece en el documento "
                "salvo que se active («\\mostrar{siglas=true}»).", solo_escritura=True),
        Destino("calibre", "Calibre (editor de libros)",
                _config() / "calibre" / "dictionaries" / "prefs.json", "calibre",
                "Su libreta «Qillqa»; las palabras de sus otras libretas se quedan como están."),
    ]


async def significados(sesion: AsyncSession) -> list[tuple[str, str]]:
    """Las siglas de la entidad que tienen significado, para la declaración de siglas de un documento.

    Una sigla se escribe en mayúsculas: si en la base quedó toda en minúsculas (así las sembraba el Directorio hasta
    el 2026-11-29), se declara en mayúsculas, que es su forma."""
    filas = (await sesion.execute(
        select(Palabra.texto, Palabra.nota).where(
            Palabra.retirada_en.is_(None), Palabra.ambito == "siglas", Palabra.nota != "")
        .order_by(Palabra.texto)
    )).all()
    return [((texto.upper() if texto.islower() else texto), nota.strip()) for texto, nota in filas if nota.strip()]


async def vigentes(sesion: AsyncSession) -> list[str]:
    """Las palabras de la entidad, ordenadas, tal como se escriben."""
    filas = (await sesion.execute(
        select(Palabra.texto).where(Palabra.retirada_en.is_(None)).order_by(Palabra.texto)
    )).scalars().all()
    return sorted(set(filas), key=lambda p: svc.normalizar(p))


def _respaldar(ruta: Path) -> str:
    """Guarda lo que había antes de pisarlo. En la sede de respaldos si está definida; si no, junto al archivo."""
    if not ruta.is_file() or not ruta.stat().st_size:
        return ""
    sello = datetime.now().strftime("%Y%m%d-%H%M%S")
    sede = os.environ.get("RESPALDOS_DIR", "").strip()
    destino = (Path(sede) / "diccionario" / sello / f"{ruta.parent.name}-{ruta.name}") if sede \
        else ruta.with_name(f"{ruta.name}.antes-qillqa-{sello}")
    destino.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(ruta, destino)
    return str(destino)


async def sincronizar(sesion: AsyncSession, *, aplicar: bool = False, usuario_id: int | None = None,
                      solo: set[str] | None = None) -> dict:
    """Pone los archivos al día con la base, y trae a la base lo que se enseñó desde un programa.

    Sin `aplicar` no toca nada: devuelve qué entraría y qué archivo cambiaría, para mirarlo antes. Con `solo` se
    limita a esos destinos, que es como se deja fuera uno que está abierto."""
    # TODAS las que están, sin mirar la lengua. Con `svc.aceptadas` (que filtra por lengua y sin lengua devuelve
    # solo las que valen en cualquiera) la vuelta del 2026-11-29 se «trajo» de los programas 4 784 palabras que ya
    # estaban: les cambiaba el origen a «escritorio» y, al pasar dos veces por `agregar`, LES BORRABA EL IDIOMA.
    # Los archivos de escritorio llevan todas las palabras y no distinguen lengua: aquí se compara contra todas.
    conocidas = set((await sesion.execute(
        select(Palabra.clave).where(Palabra.retirada_en.is_(None))
    )).scalars().all())
    retiradas = set((await sesion.execute(
        select(Palabra.clave).where(Palabra.retirada_en.is_not(None))
    )).scalars().all())
    cuales = [d for d in destinos() if solo is None or d.id in solo]

    # 1) Importar: lo que alguien enseñó en su programa y la base todavía no tiene.
    entrantes: dict[str, str] = {}
    por_destino: dict[str, list[str]] = {}
    for destino in cuales:
        if destino.solo_escritura:            # de la declaración de siglas no se aprende nada: la escribe Qillqa
            continue
        nuevas = []
        for palabra in destino.leer():
            clave = svc.normalizar(palabra)
            if clave in conocidas or clave in retiradas or clave in entrantes:
                continue
            entrantes[clave] = palabra
            nuevas.append(palabra)
        if nuevas:
            por_destino[destino.id] = nuevas

    if aplicar and entrantes:
        for palabra in entrantes.values():
            await svc.agregar(sesion, palabra, origen="escritorio", usuario_id=usuario_id)
        await sesion.commit()
        svc.olvidar_cache()

    # 2) Exportar: los archivos quedan iguales a la base.
    palabras = await vigentes(sesion)
    siglas = await significados(sesion)
    if aplicar:
        palabras = sorted(set(palabras) | set(entrantes.values()), key=svc.normalizar)
    salida = []
    for destino in cuales:
        comun = {"id": destino.id, "programa": destino.programa, "cerrado_primero": destino.cerrado_primero}
        if destino.ruta is None:
            salida.append({**comun, "ruta": "", "estado": "no está instalado", "palabras": 0, "respaldo": ""})
            continue
        contenido = destino.texto_para(palabras, siglas)
        igual = destino.ruta.is_file() and destino.ruta.read_text(encoding="utf-8", errors="replace") == contenido
        respaldo = ""
        if aplicar and not igual:
            destino.ruta.parent.mkdir(parents=True, exist_ok=True)
            respaldo = _respaldar(destino.ruta)
            destino.ruta.write_text(contenido, encoding="utf-8")
        cuantas = len(siglas) if destino.formato == "siglas-latex" else len(palabras)
        salida.append({**comun, "ruta": str(destino.ruta),
                       "estado": "al día" if igual else ("escrito" if aplicar else "por escribir"),
                       "palabras": cuantas, "respaldo": respaldo})
    return {"aplicado": aplicar, "importadas": len(entrantes), "de": por_destino,
            "muestra_importadas": sorted(entrantes.values(), key=svc.normalizar)[:40],
            "exportadas": len(palabras), "destinos": salida}
