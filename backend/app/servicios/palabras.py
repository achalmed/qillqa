"""servicios/palabras.py — EL DICCIONARIO COMPARTIDO Y EL CORRECTOR (2026-11-28, pedido de Edison sobre el editor).

Hasta hoy la ortografía del editor era la del navegador: subrayaba en rojo y no se le podía preguntar nada (ni qué
palabras marcó, ni qué sugiere, ni enseñarle una). Su «Agregar al diccionario» quedaba en el perfil de Chrome de cada
persona. Aquí vive el reemplazo: Hunspell del sistema por `enchant-2` (el mismo motor y el mismo `es_ES` que usan KDE,
LibreOffice y TeXstudio) más la tabla `palabras`, que es lo que el despacho ha enseñado.

Cómo trabaja, para que el editor no tenga que mandar el documento:
    el cliente saca las palabras del texto, descarta las que ya sabe y manda solo las nuevas, sueltas y sin contexto;
    aquí se quitan las que están en la base y a Hunspell va lo que queda. Vuelven solo las desconocidas con sus
    sugerencias. Una palabra viaja una vez por sesión.

El conjunto de palabras aceptadas se guarda en memoria y se rehace cuando alguien agrega o quita (`olvidar_cache`):
son unas pocas miles de filas y se consultan en cada revisión.
"""
from __future__ import annotations

import asyncio
import os
import re
import shutil
import unicodedata
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modelos import Palabra

# El idioma del corrector. `es_PE` es un enlace a `es_ES` en /usr/share/hunspell: el mismo diccionario que ya usan los
# programas de escritorio, de modo que Qillqa y LibreOffice nunca opinen distinto sobre la misma palabra.
IDIOMA = os.environ.get("QILLQA_CORRECTOR_IDIOMA", "es_PE")
#: Las lenguas en que se puede revisar: la de la entidad y el inglés, que es la otra en que se lee y se escribe.
#: La clave es lo que manda el editor («es», «en»); el valor, el diccionario de Hunspell que le corresponde.
IDIOMAS: dict[str, str] = {"es": IDIOMA, "en": os.environ.get("QILLQA_CORRECTOR_INGLES", "en_US")}


def diccionario_de(lengua: str) -> str:
    """El diccionario de Hunspell de esa lengua; el de la entidad si no se reconoce."""
    return IDIOMAS.get((lengua or "")[:2].lower(), IDIOMA)
ORDEN = "enchant-2"
#: Tope por petición: un documento largo de la entidad tiene ~4 000 palabras distintas y el cliente ya filtra lo sabido.
MAXIMO = 3000
#: Lo que se acepta como palabra. Sin dígitos: «2026» o «D.S.» no son faltas de ortografía.
PALABRA = re.compile(r"^[^\W\d_][\w'’-]{0,79}$", re.UNICODE)

AMBITOS = ("general", "siglas", "nombres", "lugares", "cientifico", "economia", "salud", "juridico",
           "despacho")

_cache: dict[str, set[str]] | None = None


def normalizar(texto: str) -> str:
    """La forma comparable de una palabra: minúsculas y sin tilde aguda, conservando la eñe y la diéresis.

    Así «Déficit», «deficit» y «DÉFICIT» son la misma entrada y nadie la agrega tres veces. La eñe se conserva a
    propósito: «año» y «ano» son dos palabras, no una."""
    descompuesta = unicodedata.normalize("NFD", texto.strip().lower())
    sin_agudo = "".join(c for c in descompuesta if c != "́")
    return unicodedata.normalize("NFC", sin_agudo)


def hay_corrector() -> bool:
    """Si el sistema tiene el corrector instalado. Sin él, Qillqa no marca nada (no inventa faltas)."""
    return shutil.which(ORDEN) is not None


def olvidar_cache() -> None:
    """Al agregar, quitar o sembrar: la próxima revisión vuelve a leer la base."""
    global _cache
    _cache = None


async def aceptadas(sesion: AsyncSession, lengua: str = "") -> set[str]:
    """Las claves que el despacho enseñó y siguen vigentes, para esa lengua.

    Una palabra sin lengua («UGEL», «Ayacucho», un apellido) vale en cualquier documento; una con lengua solo en los
    suyos, para que «Agroforestry» no se dé por buena en un oficio en español."""
    global _cache
    if _cache is None:
        filas = (await sesion.execute(
            select(Palabra.clave, Palabra.idioma).where(Palabra.retirada_en.is_(None))
        )).all()
        _cache = {}
        for clave, idioma in filas:
            _cache.setdefault((idioma or "")[:2].lower(), set()).add(clave)
    corta = (lengua or "")[:2].lower() or "es"
    return _cache.get("", set()) | _cache.get(corta, set())


async def consultar(palabras: list[str], lengua: str = "") -> dict[str, list[str]]:
    """Lo que Hunspell no reconoce, con sus sugerencias.

    Se habla por el modo ispell (`-a`), que lee de la entrada estándar y responde una línea por palabra. Cada palabra
    va con `^` delante, que en ese modo obliga a tratar la línea como texto y no como una orden suya; además nunca se
    arma una orden de shell, así que lo que escribe una persona no puede convertirse en otra cosa."""
    if not palabras:
        return {}
    entrada = "".join(f"^{p}\n" for p in palabras).encode("utf-8")
    try:
        proceso = await asyncio.create_subprocess_exec(
            ORDEN, "-d", diccionario_de(lengua), "-a",
            stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL,
        )
        salida, _ = await asyncio.wait_for(proceso.communicate(entrada), timeout=20)
    except (FileNotFoundError, asyncio.TimeoutError, OSError):
        return {}

    desconocidas: dict[str, list[str]] = {}
    for linea in salida.decode("utf-8", "replace").splitlines():
        if linea.startswith("&"):           # «& palabra n desplazamiento: sug1, sug2»
            cabeza, _, cola = linea.partition(":")
            partes = cabeza.split()
            if len(partes) >= 2:
                desconocidas[partes[1]] = [s.strip() for s in cola.split(",") if s.strip()][:8]
        elif linea.startswith("#"):         # «# palabra desplazamiento»: desconocida y sin ninguna sugerencia
            partes = linea.split()
            if len(partes) >= 2:
                desconocidas[partes[1]] = []
    return desconocidas


#: Las vocales que pueden llevar tilde aguda, para reconocer una palabra escrita sin ella.
_TILDES = {"a": "á", "e": "é", "i": "í", "o": "ó", "u": "ú"}


def con_tilde(palabra: str) -> list[str]:
    """Las formas de esa palabra con UNA tilde puesta, una por vocal. Vacío si ya lleva tilde.

    Sirve para reconocer «Comunicacion» como la versión sin tildar de «Comunicación» sin pedirle sugerencias a
    Hunspell, que es lo caro: listar lo desconocido cuesta 0,08 s por cada 2 000 palabras y pedir sugerencias, 35 s
    (2026-11-28, midiendo con AGROVOC)."""
    if any(c in "áéíóúÁÉÍÓÚ" for c in palabra):
        return []
    salida = []
    for i, letra in enumerate(palabra):
        baja = letra.lower()
        if baja in _TILDES:
            acentuada = _TILDES[baja].upper() if letra.isupper() else _TILDES[baja]
            salida.append(palabra[:i] + acentuada + palabra[i + 1:])
    return salida


async def desconocidas(palabras: list[str], lengua: str = "") -> set[str]:
    """Cuáles de esas palabras no están en el diccionario, SIN pedir sugerencias.

    Es la vía rápida, la que usan las importaciones grandes: Hunspell tarda lo mismo en decir que una palabra no
    existe que en listar mil, pero cientos de veces más en proponer cómo se escribiría."""
    if not palabras or not hay_corrector():
        return set()
    entrada = "\n".join(palabras).encode("utf-8") + b"\n"
    try:
        proceso = await asyncio.create_subprocess_exec(
            ORDEN, "-d", diccionario_de(lengua), "-l",
            stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL,
        )
        salida, _ = await asyncio.wait_for(proceso.communicate(entrada), timeout=120)
    except (FileNotFoundError, asyncio.TimeoutError, OSError):
        return set()
    return {linea.strip() for linea in salida.decode("utf-8", "replace").splitlines() if linea.strip()}


async def revisar(sesion: AsyncSession, palabras: list[str], lengua: str = "") -> dict[str, list[str]]:
    """Qué palabras de la lista están mal escritas, y cómo se escribirían bien.

    Devuelve solo las desconocidas: lo que no sale aquí está bien y el cliente lo guarda para no volver a preguntar."""
    if not hay_corrector():
        return {}
    vistas: dict[str, str] = {}          # clave -> palabra tal como llegó (la primera gana)
    for bruta in palabras[:MAXIMO]:
        palabra = (bruta or "").strip()
        if not PALABRA.match(palabra):
            continue
        vistas.setdefault(normalizar(palabra), palabra)
    conocidas = await aceptadas(sesion, lengua)
    pendientes = [p for clave, p in vistas.items() if clave not in conocidas]
    return await consultar(pendientes, lengua)


async def agregar(sesion: AsyncSession, texto: str, *, ambito: str = "general", nota: str = "",
                  origen: str = "persona", usuario_id: int | None = None, idioma: str = "") -> Palabra | None:
    """Enseña una palabra. Si ya estaba retirada, vuelve; si ya estaba vigente, no se duplica."""
    texto = (texto or "").strip()
    if not PALABRA.match(texto):
        return None
    clave = normalizar(texto)
    fila = (await sesion.execute(select(Palabra).where(Palabra.clave == clave))).scalar_one_or_none()
    if fila is None:
        fila = Palabra(texto=texto, clave=clave, ambito=ambito if ambito in AMBITOS else "general",
                       nota=nota[:300], origen=origen, agregada_por=usuario_id,
                       idioma=(idioma or "")[:2].lower())
        sesion.add(fila)
    elif fila.retirada_en is not None:
        fila.retirada_en, fila.origen, fila.agregada_por = None, origen, usuario_id
        fila.idioma = (idioma or "")[:2].lower()
    elif fila.idioma and fila.idioma != (idioma or "")[:2].lower():
        # La misma palabra en dos lenguas («Amazonia», «Bambara») vale en cualquiera de las dos: se queda sin lengua
        # (2026-11-28, al traer el tesauro, que la propone en español y en inglés).
        fila.idioma = ""
    olvidar_cache()
    return fila


async def anotar(sesion: AsyncSession, palabra_id: int, *, nota: str, ambito: str = "") -> Palabra | None:
    """Pone (o corrige) el significado de una palabra, y su ámbito si se indica.

    Existe por la declaración de siglas (2026-11-29): «UGEL» ya estaba en el diccionario desde el primer día, pero
    sin su significado no se puede declarar en un documento, y `agregar` solo escribe la nota al crear la fila."""
    fila = (await sesion.execute(select(Palabra).where(Palabra.id == palabra_id))).scalar_one_or_none()
    if fila is None or fila.retirada_en is not None:
        return None
    fila.nota = (nota or "").strip()[:300]
    if ambito and ambito in AMBITOS:
        fila.ambito = ambito
    olvidar_cache()
    return fila


async def retirar(sesion: AsyncSession, palabra_id: int) -> bool:
    """Quita una palabra del diccionario. No se borra la fila: queda marcada para que la próxima vuelta desde los
    programas de escritorio no la reviva."""
    fila = (await sesion.execute(select(Palabra).where(Palabra.id == palabra_id))).scalar_one_or_none()
    if fila is None:
        return False
    fila.retirada_en = datetime.now(timezone.utc)
    olvidar_cache()
    return True
