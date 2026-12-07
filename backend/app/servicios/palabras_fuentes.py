"""servicios/palabras_fuentes.py — VOCABULARIO QUE VIENE DE AFUERA (2026-11-28, pedido de Edison: «quiero que
busquemos una base de datos de diccionario en internet […] en inglés y español, de siglas, terminologías científicas
etc.; descarga de bases de datos libres y estrictamente confiables»).

Una fuente es un vocabulario publicado por una institución, con licencia que permite usarlo, que se descarga, se lee
y deja en el diccionario de la entidad solo las palabras que a Hunspell le faltan. No se copia el vocabulario: se
aprende a escribir sus palabras.

Dos cuidados que costó encontrar al probarlo (2026-11-28, con el tesauro de la UNESCO):

  · **Solo los términos PREFERIDOS.** Un tesauro guarda además variantes de búsqueda (`altLabel`, `hiddenLabel`):
    ahí están las formas sin tilde, las grafías viejas y hasta las erratas. En el de la UNESCO, «Adminstración» (sic)
    es una variante alternativa. Con solo los preferidos, de 4 952 palabras no quedó ninguna a una letra de otra
    conocida; con las variantes, 232.
  · **Lo que es la misma palabra sin tilde no entra**, igual que al sembrar desde el Directorio: si Hunspell propone
    para «Comunicacion» la palabra «Comunicación», no falta una palabra, sobra una errata.

Se simula antes de aplicar y se guarda de dónde vino cada palabra (`origen`), para poder quitar una fuente entera.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modelos import Palabra
from app.servicios import palabras as svc
from app.servicios import palabras_vocabulario

#: Tope de descarga: ninguna de estas fuentes pasa de unas decenas de megabytes.
TOPE_BYTES = 80 * 1024 * 1024
#: Las palabras más cortas de un vocabulario técnico casi siempre son ruido o preposiciones de otra lengua.
MINIMO = 4
ENLACES = {"de", "del", "la", "las", "el", "los", "y", "en", "a", "para", "por", "con", "sin", "una",
           "the", "of", "and", "in", "for", "to", "with", "from", "non", "its"}
TROZO = re.compile(r"[^\W\d_][\w'’-]*", re.UNICODE)
#: La cabecera de una categoría del tesauro («13.11.8 Trabajadores en minas…», «V.07.02  Foreign economic policy»,
#: «A  General descriptors»). NO es terminología, y es donde los tesauros escriben descuidado: en el de la OIT, sus
#: 467 cabeceras traen el español sin tildes («Investigacion», «miscelaneos») y las erratas de verdad
#: («Trafajadores», «Nacións», «Rehabilitacíon»). Dejarlas fuera quitó siete de las once palabras malas que había
#: (2026-11-29).
CABECERA = re.compile(r"^(?:\d[\d.]*|[A-Z](?:\.[\d.]+)?)\s")


@dataclass(frozen=True)
class Fuente:
    id: str
    nombre: str
    institucion: str
    url: str
    licencia: str
    #: Cómo se trae. `skos-ttl`: se descarga el tesauro entero en Turtle y se leen sus términos preferidos.
    #: `sparql`: se le pregunta al vocabulario por sus términos preferidos en una lengua, que es mucho más ligero
    #: (AGROVOC entero son 74 MB comprimidos y 1 GB abiertos; por SPARQL, sus 42 100 términos en español son 4 MB).
    formato: str
    #: Las lenguas que trae, con el ámbito en que entran sus palabras.
    lenguas: tuple[str, ...]
    ambito: str
    que: str
    #: Solo `sparql`: la consulta, con `{lengua}` donde va la lengua. Debe devolver una sola variable con el término.
    consulta: str = ""
    #: Si se descarta lo que falta en TODAS las lenguas de la fuente. En un vocabulario con taxonomía biológica eso
    #: es justo lo que sobra: un nombre científico en latín aparece igual en español y en inglés, y no es palabra de
    #: ninguna de las dos (2026-11-28, con AGROVOC: de 29 312 candidatas, casi todas eran nombres de especies).
    solo_de_una_lengua: bool = False
    #: En qué orden las ofrece la pantalla: primero los temas que el despacho escribe. Lo pidió Edison el 2026-11-29,
    #: al ver que la fuente que más palabras dejó (el agro, 8 492) es la que menos se usa: cuántas palabras trae una
    #: fuente no mide lo que sirve. Una general deja pocas porque el corrector ya sabe casi todo lo general.
    prioridad: int = 50
    #: Un tema que el despacho casi no escribe: se sigue ofreciendo, pero aparte y al final.
    opcional: bool = False


FUENTES: dict[str, Fuente] = {
    "casa": Fuente(
        id="casa",
        nombre="Vocabulario de la casa",
        institucion="Qillqa (escrito y revisado a mano, término por término)",
        url="",
        licencia="Propio: no se copió de ningún vocabulario ajeno",
        formato="propio",
        lenguas=("es",),
        ambito="economia",          # cada término lleva el suyo (palabras_vocabulario.VOCABULARIO)
        que="Economía y econometría, salud pública, estadística y derecho EN ESPAÑOL: los términos que el despacho "
            "escribe y el corrector no conoce. Están aquí porque no hay de dónde traerlos: el tesauro de economía "
            "de referencia está en inglés y el de salud en español exige firmar un acuerdo de licencia.",
        prioridad=10,
    ),
    "stw": Fuente(
        id="stw",
        nombre="Tesauro de Economía (STW)",
        institucion="ZBW — Leibniz-Informationszentrum Wirtschaft (Centro Leibniz de Información Económica)",
        url="https://zbw.eu/beta/sparql/stw/query",
        licencia="CC BY 4.0",
        formato="sparql",
        lenguas=("en",),
        ambito="economia",
        que="El tesauro de referencia de la economía: teoría, política económica, finanzas, empresa, trabajo y "
            "comercio. Solo en inglés (el STW se publica en inglés y alemán), para los documentos y la "
            "investigación en ese idioma.",
        consulta='PREFIX skos: <http://www.w3.org/2004/02/skos/core#> '
                 'SELECT ?l WHERE { ?c a skos:Concept ; skos:prefLabel ?l . FILTER(lang(?l)="{lengua}") }',
        prioridad=20,
    ),
    "oit": Fuente(
        id="oit",
        nombre="Tesauro de la OIT",
        institucion="OIT (Organización Internacional del Trabajo, Naciones Unidas)",
        url="https://metadata.ilo.org/PoolParty/sparql/thesaurus",
        licencia="Tesauro público de la OIT; su sitio no declara licencia. No se copia el vocabulario: solo se "
                 "aprende cómo se escribe cada término.",
        formato="sparql",
        lenguas=("es", "en"),
        ambito="economia",
        que="El que más se parece a lo que escribimos, y en español: política social y seguridad social, desarrollo "
            "económico, derecho y derechos humanos, educación y formación, comercio, financiamiento, trabajo y "
            "empleo, salud y seguridad, población y migración.",
        consulta='PREFIX skos: <http://www.w3.org/2004/02/skos/core#> '
                 'SELECT ?l WHERE { ?c a skos:Concept ; skos:prefLabel ?l . FILTER(lang(?l)="{lengua}") }',
        prioridad=30,
    ),
    "eurovoc": Fuente(
        id="eurovoc",
        nombre="EuroVoc",
        institucion="Oficina de Publicaciones de la Unión Europea",
        url="https://publications.europa.eu/webapi/rdf/sparql",
        licencia="Reutilización libre con atribución (Decisión 2011/833/UE)",
        formato="sparql",
        lenguas=("es", "en"),
        ambito="juridico",
        que="Derecho, política, administración pública, economía, trabajo y relaciones internacionales. El "
            "vocabulario legislativo, en los dos idiomas.",
        consulta='PREFIX skos: <http://www.w3.org/2004/02/skos/core#> '
                 'SELECT ?l WHERE { ?c a skos:Concept ; skos:inScheme <http://eurovoc.europa.eu/100141> ; '
                 'skos:prefLabel ?l . FILTER(lang(?l)="{lengua}") }',
        prioridad=40,
    ),
    "unesco": Fuente(
        id="unesco",
        nombre="Tesauro de la UNESCO",
        institucion="UNESCO",
        url="https://vocabularies.unesco.org/exports/thesaurus/latest/unesco-thesaurus.ttl",
        licencia="CC BY-SA 3.0 IGO",
        formato="skos-ttl",
        lenguas=("es", "en"),
        ambito="cientifico",
        que="Educación, cultura, ciencias naturales, ciencias sociales y humanas, comunicación e información. "
            "Lista controlada de términos de la UNESCO, en los seis idiomas de la casa.",
        prioridad=50,
    ),
    "agrovoc": Fuente(
        id="agrovoc",
        nombre="AGROVOC",
        institucion="FAO (Organización de las Naciones Unidas para la Alimentación y la Agricultura)",
        url="https://agrovoc.fao.org/sparql",
        licencia="CC BY IGO 3.0",
        formato="sparql",
        lenguas=("es", "en"),
        ambito="cientifico",
        que="Agricultura, ganadería, pesca, alimentación, suelos, riego y medio ambiente: el vocabulario de los "
            "pedidos sobre el agro, sin los nombres científicos de las especies. Es la que más palabras deja con "
            "diferencia (8 492) y la de un tema que el despacho casi no escribe: tráela solo si hace falta.",
        # Sin la TAXONOMÍA, por dos caminos: los conceptos con rango taxonómico se excluyen aquí, y lo que aun así
        # se cuela («Aaptosyax grypus» es el mismo nombre en las dos lenguas) lo quita `solo_de_una_lengua`. Un
        # oficio de la entidad no usa nombres latinos de especies, y meter 24 000 haría que el corrector dejara de
        # marcar casi cualquier cosa parecida al latín (2026-11-28, al probarlo).
        consulta=(
            'PREFIX skos: <http://www.w3.org/2004/02/skos/core#> '
            'PREFIX skosxl: <http://www.w3.org/2008/05/skos-xl#> '
            'SELECT ?l WHERE { ?c a skos:Concept ; skosxl:prefLabel ?x . ?x skosxl:literalForm ?l . '
            'FILTER(lang(?l)="{lengua}") '
            'FILTER NOT EXISTS { ?c <http://aims.fao.org/aos/agrontology#hasTaxonomicRank> ?r } }'
        ),
        solo_de_una_lengua=True,
        prioridad=90,
        opcional=True,
    ),
}


def catalogo() -> list[dict]:
    """Las fuentes en el orden en que conviene traerlas: primero los temas que el despacho escribe."""
    return [{"id": f.id, "nombre": f.nombre, "institucion": f.institucion, "licencia": f.licencia,
             "lenguas": list(f.lenguas), "ambito": f.ambito, "que": f.que, "url": f.url,
             "opcional": f.opcional}
            for f in sorted(FUENTES.values(), key=lambda f: (f.prioridad, f.nombre))]


def _carpeta() -> Path:
    """Donde se guarda lo descargado, fuera de todo repositorio y solo para esto."""
    import os
    raiz = os.environ.get("XDG_CACHE_HOME", "").strip()
    carpeta = (Path(raiz) if raiz else Path.home() / ".cache") / "qillqa" / "diccionario-fuentes"
    carpeta.mkdir(parents=True, exist_ok=True)
    return carpeta


async def preguntar(fuente: Fuente, lengua: str) -> list[str]:
    """Los términos de un vocabulario que responde SPARQL. Se piden solo los preferidos y solo en esa lengua."""
    consulta = fuente.consulta.replace("{lengua}", lengua)
    async with httpx.AsyncClient(timeout=300, follow_redirects=True) as cliente:
        respuesta = await cliente.get(
            fuente.url,
            params={"query": consulta, "format": "application/sparql-results+json"},
            headers={"Accept": "application/sparql-results+json"},
        )
        respuesta.raise_for_status()
        datos = respuesta.json()
    salida = []
    for fila in datos.get("results", {}).get("bindings", []):
        for valor in fila.values():
            if isinstance(valor, dict) and isinstance(valor.get("value"), str):
                salida.append(valor["value"])
    return salida


async def descargar(fuente: Fuente, *, forzar: bool = False) -> Path:
    """Trae el archivo de la fuente, si no está ya. Lo que llega es dato, no código: solo se lee como texto."""
    destino = _carpeta() / f"{fuente.id}{Path(fuente.url).suffix or '.dat'}"
    if destino.is_file() and destino.stat().st_size and not forzar:
        return destino
    async with httpx.AsyncClient(timeout=180, follow_redirects=True) as cliente:
        async with cliente.stream("GET", fuente.url) as respuesta:
            respuesta.raise_for_status()
            escritos = 0
            with destino.open("wb") as salida:
                async for trozo in respuesta.aiter_bytes():
                    escritos += len(trozo)
                    if escritos > TOPE_BYTES:
                        salida.close()
                        destino.unlink(missing_ok=True)
                        raise ValueError(f"La fuente pesa más de {TOPE_BYTES // 1024 // 1024} MB: no se descarga.")
                    salida.write(trozo)
    return destino


def terminos(ruta: Path, formato: str, lengua: str) -> list[str]:
    """Los términos de la fuente en esa lengua. Nunca las definiciones: un párrafo no es terminología."""
    if formato != "skos-ttl":
        return []
    patron = re.compile(r'"((?:[^"\\]|\\.){1,120})"@' + re.escape(lengua) + r'\b')
    salida: list[str] = []
    with ruta.open(encoding="utf-8", errors="replace") as archivo:
        for linea in archivo:
            if "prefLabel" in linea:          # solo el término preferido: las variantes traen erratas
                salida += patron.findall(linea)
    return salida


#: En español no hay palabra que termine en «-cion», «-sion» o «-xion» sin tilde: siempre es «-ción», «-sión»,
#: «-xión». Cuando una fuente las trae así (AGROVOC tiene «Abscision», «Abduccion»), no es una palabra que falte: es
#: la suya mal escrita, y el corrector no debe aprenderla (2026-11-28).
_SIN_TILDE_SEGURO = re.compile(r"[csx]ion$", re.IGNORECASE)


#: Lo que un vocabulario trae mal y no se reconoce por la forma. El guardián de las tildes solo atrapa la palabra
#: cuya forma correcta el corrector sí conoce: «fitoecologia» se le escapa porque «fitoecología» tampoco está en su
#: diccionario. Son pocas y se escriben con su motivo, para que nadie las devuelva por descuido (2026-11-29).
ERRATAS_CONOCIDAS: dict[str, str] = {
    "trabajadors": "errata del tesauro de la OIT por «trabajadores»",
    "pequeã": "errata de codificación del tesauro de la OIT («pequeña»)",
    "fitoecologia": "sin tilde: «fitoecología»",
    "excerpta": "latín; no es palabra del español",
}


def es_errata_segura(palabra: str, lengua: str) -> bool:
    """Si la palabra está mal escrita con seguridad, sin preguntarle a nadie: por su forma o por su nombre."""
    # Se compara en minúsculas pero CON tildes: si mañana una fuente trae «fitoecología» bien escrita, entra.
    if palabra.lower() in ERRATAS_CONOCIDAS:
        return True
    return lengua == "es" and len(palabra) > 5 and bool(_SIN_TILDE_SEGURO.search(palabra))


def es_sigla(trozo: str) -> bool:
    """Una palabra entera en mayúsculas es una sigla, no una palabra."""
    return trozo.isupper() and sum(1 for c in trozo if c.isalpha()) >= 2


def palabras_de(etiquetas: list[str]) -> dict[str, str]:
    """Las palabras sueltas de una lista de términos: clave comparable -> palabra tal como se escribe.

    **Un vocabulario ajeno no enseña siglas** (2026-11-29). El tesauro de la OIT trae 336 (ACOPAM, AFPMCW, AILP:
    organismos internacionales, varios ya desaparecidos) y el de economía otras tantas; enseñarlas en bloque hincha
    el diccionario de cosas que el despacho no escribe y hace que el corrector acepte cualquier mayúscula. Las
    siglas de la casa entran por el Directorio o a mano, una por una y CON SU SIGNIFICADO, que es lo que necesita
    la declaración de siglas de un documento: «ALADI» sola no sirve para declarar nada."""
    salida: dict[str, str] = {}
    for etiqueta in etiquetas:
        if CABECERA.match(etiqueta):
            continue
        for trozo in TROZO.findall(etiqueta):
            if (len(trozo) >= MINIMO and trozo.lower() not in ENLACES
                    and not re.search(r"[-'\u2019]", trozo) and not es_sigla(trozo)):
                salida.setdefault(svc.normalizar(trozo), trozo)
    return salida


async def traer(sesion: AsyncSession, fuente_id: str, *, aplicar: bool = False,
                usuario_id: int | None = None) -> dict:
    """Descarga la fuente y propone (o guarda) las palabras que a Hunspell le faltan, por lengua."""
    fuente = FUENTES.get(fuente_id)
    if fuente is None:
        raise KeyError(fuente_id)
    if not svc.hay_corrector():
        return {"fuente": fuente.id, "aviso": "El corrector del sistema no está instalado: no se puede saber qué falta."}

    # Se trae por donde diga la fuente: de casa, preguntando (ligero) o descargando el tesauro entero.
    propios = palabras_vocabulario.terminos() if fuente.formato == "propio" else {}
    ruta = await descargar(fuente) if fuente.formato not in ("sparql", "propio") else None

    # Lo que ya está y no hay que volver a proponer. Lo que se retiró DE ESTA MISMA fuente sí puede volver: pedirla de
    # nuevo es una decisión explícita, al revés que la siembra, donde lo retirado no debe revivir solo (2026-11-28).
    ya_estan = set((await sesion.execute(select(Palabra.clave).where(
        (Palabra.retirada_en.is_(None)) | (Palabra.origen != fuente.id)
    ))).scalars().all())

    # Primero, qué le falta a Hunspell EN CADA LENGUA; después se decide de qué lengua es cada palabra. Una que falta
    # en las dos («Amazonia», «Bambara») vale en cualquiera, y se guarda sin lengua.
    falta_en: dict[str, set[str]] = {}
    forma: dict[str, str] = {}
    ambitos: dict[str, str] = {}
    for lengua in fuente.lenguas:
        if fuente.formato == "propio":
            etiquetas = list(propios)
        elif fuente.formato == "sparql":
            etiquetas = await preguntar(fuente, lengua)
        else:
            etiquetas = terminos(ruta, fuente.formato, lengua)
        candidatas = palabras_de(etiquetas)
        for clave, palabra in candidatas.items():
            if palabra in propios:
                ambitos[clave] = propios[palabra]
        pendientes = [p for clave, p in candidatas.items() if clave not in ya_estan]
        faltan = await svc.desconocidas(pendientes, lengua)

        # Lo que es la misma palabra sin su tilde no es una palabra que falte, es una mal escrita. Se reconoce
        # preguntando por sus formas acentuadas, no pidiendo sugerencias, que cuesta cientos de veces más.
        variantes: list[str] = []
        de_quien: dict[str, str] = {}
        for palabra in (p for p in pendientes if p in faltan):
            for variante in svc.con_tilde(palabra):
                variantes.append(variante)
                de_quien[variante] = palabra
        fallan_tambien = await svc.desconocidas(variantes, lengua) if variantes else set()
        sin_tilde = {de_quien[v] for v in variantes if v not in fallan_tambien}

        nuevas = sorted(p for p in pendientes if p in faltan and p not in sin_tilde
                        and not es_errata_segura(p, lengua))
        falta_en[lengua] = {svc.normalizar(p) for p in nuevas}
        for p in nuevas:
            forma.setdefault(svc.normalizar(p), p)

    if fuente.solo_de_una_lengua and len(fuente.lenguas) > 1:
        en_todas = set.intersection(*falta_en.values())
        for claves in falta_en.values():
            claves -= en_todas
        forma = {c: p for c, p in forma.items() if c not in en_todas}

    por_lengua: dict[str, list[str]] = {l: sorted(forma[c] for c in claves) for l, claves in falta_en.items()}
    agregadas = 0
    if aplicar:
        for clave, palabra in forma.items():
            suyas = [l for l in fuente.lenguas if clave in falta_en[l]]
            idioma = "" if len(suyas) != 1 else suyas[0]
            if await svc.agregar(sesion, palabra, ambito=ambitos.get(clave, fuente.ambito), origen=fuente.id,
                                 usuario_id=usuario_id, idioma=idioma) is not None:
                agregadas += 1
        await sesion.commit()
        svc.olvidar_cache()
    return {
        "fuente": fuente.id, "nombre": fuente.nombre, "licencia": fuente.licencia, "aplicado": aplicar,
        "archivo": str(ruta) if ruta else (fuente.url or "app/servicios/palabras_vocabulario.py"), "agregadas": agregadas,
        "por_lengua": {k: {"nuevas": len(v), "muestra": v[:30]} for k, v in por_lengua.items()},
        "nuevas": len(forma),
    }


async def retirar_fuente(sesion: AsyncSession, fuente_id: str) -> int:
    """Saca del diccionario todo lo que trajo una fuente: si no convence, se va entera."""
    from datetime import datetime, timezone
    filas = (await sesion.execute(
        select(Palabra).where(Palabra.origen == fuente_id, Palabra.retirada_en.is_(None))
    )).scalars().all()
    for fila in filas:
        fila.retirada_en = datetime.now(timezone.utc)
    await sesion.commit()
    svc.olvidar_cache()
    return len(filas)
