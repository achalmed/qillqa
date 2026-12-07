"""servicios/palabras_siembra.py — EL DICCIONARIO NO EMPIEZA DE CERO (2026-11-28, pedido de Edison: «o algo para no
comenzar de cero, con palabras científicas, siglas, etc.»).

No hace falta buscar listas afuera: el despacho ya escribió las palabras que le faltan al corrector. Están en el
Directorio (las siglas de las instituciones y los apellidos de las autoridades) y en el catálogo de ubigeos (los 1 893
distritos del Perú con sus provincias, departamentos y capitales). De ahí sale lo que a Hunspell le falta para dejar
de subrayar un oficio de la entidad.

El filtro es el propio Hunspell: de cada nombre se sacan sus palabras y se le preguntan todas; se guardan solo las que
no conoce. Así «Municipalidad Provincial de Huamanga» deja «Huamanga», y «San Juan Bautista» no deja nada, porque esas
tres ya las sabe. Sembrar es idempotente: lo que ya está no se duplica, y lo que alguien retiró a propósito no vuelve.
"""
from __future__ import annotations

import re

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modelos import Institucion, Palabra, Persona
from app.servicios import palabras as svc
from app.servicios import ubigeo

#: Las palabras que unen un nombre y nunca son el dato («Municipalidad DE Huamanga»). Hunspell las conoce, pero se
#: descartan antes para no preguntar por ellas 4 000 veces.
ENLACES = {"de", "del", "la", "las", "el", "los", "y", "en", "san", "santa", "santo"}
#: Qué es una palabra dentro de un nombre: letras, con guion o apóstrofo adentro. Sin dígitos ni puntos.
TROZO = re.compile(r"[^\W\d_][\w'’-]*", re.UNICODE)
#: Por debajo de esto no vale la pena: casi siempre son preposiciones o restos de una sigla con puntos.
MINIMO = 3


def _trozos(texto: str | None) -> list[str]:
    """Las palabras de un nombre que pueden faltarle al diccionario."""
    if not texto:
        return []
    return [t for t in TROZO.findall(texto)
            if len(t) >= MINIMO and t.lower() not in ENLACES]


async def _candidatos(sesion: AsyncSession) -> dict[str, tuple[str, str, str]]:
    """Todo lo que el sistema ya sabe escribir: clave normalizada -> (cómo se escribe, ámbito, qué significa).

    Se guarda **cómo se escribe**, no la clave: la clave va en minúsculas y sin tildes, y una sigla sembrada así
    entraba al diccionario como «sunat» (2026-11-29). Y de una sigla se guarda su significado, que el Directorio
    tiene en la misma fila: es lo que después declara un documento en LaTeX («UGEL: Unidad de Gestión Educativa
    Local»). Sin el significado, una sigla no sirve para declarar nada."""
    propuesta: dict[str, tuple[str, str, str]] = {}

    def guardar(texto: str, ambito: str, significa: str = "") -> None:
        propuesta.setdefault(svc.normalizar(texto), (texto, ambito, significa))

    # Lugares del Perú: departamento, provincia, distrito y capital de cada ubigeo.
    for d in ubigeo.catalogo().distritos:
        for nombre in (d.departamento, d.provincia, d.distrito, d.capital):
            for trozo in _trozos(nombre):
                guardar(trozo, "lugares")

    # Siglas y nombres de las instituciones del Directorio: «UGEL», «MINEDU», «Huamanga».
    for siglas, nombre in (await sesion.execute(select(Institucion.siglas, Institucion.nombre))).all():
        for trozo in _trozos(siglas):
            guardar(trozo, "siglas", (nombre or "").strip())
        for trozo in _trozos(nombre):
            guardar(trozo, "general")

    # Apellidos y nombres de las autoridades con las que se escribe.
    for (nombre,) in (await sesion.execute(select(Persona.nombre))).all():
        for trozo in _trozos(nombre):
            guardar(trozo, "nombres")
    return propuesta


async def sembrar(sesion: AsyncSession, *, aplicar: bool = False, usuario_id: int | None = None) -> dict:
    """Propone (o guarda) las palabras que el sistema ya usa y Hunspell no conoce.

    Sin `aplicar` solo simula y devuelve la cuenta y una muestra: así se mira antes de escribir (N 5.10)."""
    propuesta = await _candidatos(sesion)
    if not svc.hay_corrector():
        return {"revisadas": len(propuesta), "nuevas": 0, "agregadas": 0, "muestra": [],
                "aviso": "El corrector del sistema (enchant-2) no está instalado: no se puede saber qué palabras faltan."}

    ya_estan = set((await sesion.execute(select(Palabra.clave))).scalars().all())
    pendientes = {clave: dato for clave, dato in propuesta.items() if clave not in ya_estan}

    # Se le pregunta a Hunspell en bloques: lo que conoce no entra al diccionario de la entidad.
    lista = [dato[0] for dato in pendientes.values()]           # la forma escrita, con sus tildes y mayúsculas
    faltantes: dict[str, list[str]] = {}
    for i in range(0, len(lista), 1000):
        faltantes.update(await svc.consultar(lista[i:i + 1000]))

    # La trampa de sembrar desde los datos: el Directorio guarda muchos nombres SIN TILDE («administracion»,
    # «economia», «pedagogico»), y meterlos aquí enseñaría al corrector a dar por buenas faltas de verdad. Se
    # reconocen porque Hunspell propone para ellas la MISMA palabra bien escrita: si alguna sugerencia es la misma
    # palabra salvo la tilde, no es una palabra que falte, es una mal escrita, y se descarta (2026-11-28, al probar
    # la siembra sobre la base de prueba: de 35 candidatas, 9 eran esto).
    def es_la_misma_sin_tilde(palabra: str, sugerencias: list[str]) -> bool:
        return any(svc.normalizar(s) == svc.normalizar(palabra) for s in sugerencias)

    nuevas = sorted(p for p in lista if p in faltantes and not es_la_misma_sin_tilde(p, faltantes[p]))
    agregadas = 0
    if aplicar:
        for palabra in nuevas:
            _, ambito, significa = pendientes[svc.normalizar(palabra)]
            fila = await svc.agregar(sesion, palabra, ambito=ambito, nota=significa,
                                     origen="lote", usuario_id=usuario_id)
            agregadas += 1 if fila is not None else 0
        await sesion.commit()
        svc.olvidar_cache()
    return {"revisadas": len(propuesta), "nuevas": len(nuevas), "agregadas": agregadas,
            "muestra": nuevas[:40], "aplicado": aplicar}
