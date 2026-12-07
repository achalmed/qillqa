"""backend/app/api/palabras.py — API DEL DICCIONARIO COMPARTIDO (2026-11-28).

Lo que el editor usa mientras se escribe:
    `GET  /aceptadas`  las palabras que el despacho enseñó (el cliente las guarda y no vuelve a preguntar por ellas);
    `POST /revisar`    una lista de palabras sueltas → las que están mal, con sugerencias.
Lo que usa la pantalla del diccionario: listar, agregar, retirar, sembrar y sincronizar con los programas de escritorio.

Agregar una palabra es de todo el equipo (quien escribe es quien sabe si «NEXUS» va o no). Sembrar y escribir en los
programas de escritorio, solo del administrador: tocan la máquina entera.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import obtener_sesion
from app.modelos import Palabra, Usuario
from app.seguridad import solo_administrador, usuario_actual
from app.servicios import palabras as svc
from app.servicios import palabras_escritorio as escritorio
from app.servicios import palabras_fuentes as fuentes
from app.servicios import palabras_siembra as siembra

router = APIRouter(prefix="/api/palabras", tags=["palabras"])


def _dict(p: Palabra) -> dict:
    return {"id": p.id, "texto": p.texto, "ambito": p.ambito, "nota": p.nota, "origen": p.origen,
            "idioma": p.idioma, "creado_en": p.creado_en.isoformat() if p.creado_en else "",
            "agregada_por": p.agregada_por}


@router.get("/aceptadas")
async def aceptadas(lengua: str = Query("es", max_length=5), _: Usuario = Depends(usuario_actual),
                    sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Las palabras vigentes que valen en esa lengua, para que el editor las tenga a mano.

    Una palabra sin lengua («UGEL», un apellido) vale en cualquier documento; una con lengua, solo en los suyos.
    `version` cambia cuando alguien agrega o retira: el cliente guarda la lista y la pide de nuevo si no coincide."""
    corta = (lengua or "")[:2].lower() or "es"
    filas = (await sesion.execute(
        select(Palabra.texto, Palabra.id).where(
            Palabra.retirada_en.is_(None),
            Palabra.idioma.in_(("", corta)),
        ).order_by(Palabra.id)
    )).all()
    ultimo = filas[-1][1] if filas else 0
    return {"palabras": [t for t, _id in filas], "version": f"{corta}-{len(filas)}-{ultimo}",
            "corrector": svc.hay_corrector(), "idioma": svc.diccionario_de(corta), "lengua": corta}


class Revision(BaseModel):
    palabras: list[str] = Field(default_factory=list, max_length=svc.MAXIMO)
    lengua: str = Field(default="es", max_length=5)


@router.post("/revisar")
async def revisar(datos: Revision, _: Usuario = Depends(usuario_actual),
                  sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Qué palabras de la lista están mal escritas y cómo se escribirían bien. Solo viajan palabras sueltas: el
    documento no sale del editor."""
    return {"desconocidas": await svc.revisar(sesion, datos.palabras, datos.lengua),
            "corrector": svc.hay_corrector()}


@router.get("")
async def listar(q: str = Query("", max_length=80), ambito: str = Query("", max_length=20),
                 _: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    consulta = select(Palabra).where(Palabra.retirada_en.is_(None))
    if q.strip():
        consulta = consulta.where(Palabra.clave.contains(svc.normalizar(q)))
    if ambito.strip():
        consulta = consulta.where(Palabra.ambito == ambito.strip())
    total = (await sesion.execute(select(func.count()).select_from(consulta.subquery()))).scalar_one()
    filas = (await sesion.execute(consulta.order_by(Palabra.clave).limit(500))).scalars().all()
    por_ambito = dict((await sesion.execute(
        select(Palabra.ambito, func.count()).where(Palabra.retirada_en.is_(None)).group_by(Palabra.ambito)
    )).all())
    return {"palabras": [_dict(p) for p in filas], "total": total, "por_ambito": por_ambito,
            "ambitos": list(svc.AMBITOS)}


class Nueva(BaseModel):
    texto: str = Field(min_length=1, max_length=120)
    ambito: str = Field(default="general", max_length=20)
    nota: str = Field(default="", max_length=300)
    #: Vacío (lo normal) = vale en cualquier lengua; «en» = solo en documentos en inglés.
    idioma: str = Field(default="", max_length=5)


@router.post("")
async def agregar(datos: Nueva, usuario: Usuario = Depends(usuario_actual),
                  sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Enseña una palabra. Desde el editor es un clic: la ve todo el equipo al instante."""
    fila = await svc.agregar(sesion, datos.texto, ambito=datos.ambito, nota=datos.nota,
                             usuario_id=usuario.id, idioma=datos.idioma)
    if fila is None:
        raise HTTPException(422, "Eso no es una palabra: solo letras, sin números ni espacios.")
    await sesion.commit()
    await sesion.refresh(fila)
    return {"palabra": _dict(fila)}


class Anotacion(BaseModel):
    """El significado de una sigla: «UGEL» -> «Unidad de Gestión Educativa Local»."""
    nota: str = Field(default="", max_length=300)
    ambito: str = Field(default="", max_length=20)


@router.put("/{palabra_id}")
async def anotar(palabra_id: int, datos: Anotacion, usuario: Usuario = Depends(usuario_actual),
                 sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Escribe qué significa una palabra. Es lo que necesita la declaración de siglas de un documento."""
    fila = await svc.anotar(sesion, palabra_id, nota=datos.nota, ambito=datos.ambito)
    if fila is None:
        raise HTTPException(404, "Esa palabra ya no está en el diccionario.")
    await sesion.commit()
    await sesion.refresh(fila)
    return {"palabra": _dict(fila)}


@router.delete("/{palabra_id}")
async def retirar(palabra_id: int, usuario: Usuario = Depends(usuario_actual),
                  sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    fila = (await sesion.execute(select(Palabra).where(Palabra.id == palabra_id))).scalar_one_or_none()
    if fila is None or fila.retirada_en is not None:
        raise HTTPException(404, "Esa palabra ya no está en el diccionario.")
    if usuario.rol != "administrador" and fila.agregada_por not in (None, usuario.id):
        raise HTTPException(403, "La agregó otra persona: pídale a ella o al administrador que la quite.")
    await svc.retirar(sesion, palabra_id)
    await sesion.commit()
    return {"retirada": True}


@router.get("/estado")
async def estado(_: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Si el corrector está instalado, cuántas palabras hay y cómo están los programas de escritorio."""
    total = (await sesion.execute(
        select(func.count()).select_from(Palabra).where(Palabra.retirada_en.is_(None))
    )).scalar_one()
    return {"corrector": svc.hay_corrector(), "idioma": svc.IDIOMA, "total": total,
            "destinos": [d.dict() for d in escritorio.destinos()]}


@router.post("/sembrar")
async def sembrar(aplicar: bool = Query(False), usuario: Usuario = Depends(solo_administrador),
                  sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Trae al diccionario lo que el sistema ya sabe escribir y a Hunspell le falta: las siglas y los nombres del
    Directorio y los lugares del Perú. Sin `aplicar` solo dice qué entraría."""
    return await siembra.sembrar(sesion, aplicar=aplicar, usuario_id=usuario.id)


@router.post("/escritorio")
async def sincronizar(aplicar: bool = Query(False), usuario: Usuario = Depends(solo_administrador),
                      sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Pone al día los diccionarios de KDE, LibreOffice y TeXstudio con esta base, y trae lo que se enseñó desde
    ellos. Sin `aplicar` no escribe nada: dice qué archivo cambiaría y qué palabras entrarían."""
    return await escritorio.sincronizar(sesion, aplicar=aplicar, usuario_id=usuario.id)


@router.get("/fuentes")
async def listar_fuentes(_: Usuario = Depends(usuario_actual)) -> dict:
    """Los vocabularios publicados que se pueden traer, con su institución y su licencia."""
    return {"fuentes": fuentes.catalogo()}


@router.post("/fuentes/{fuente_id}")
async def traer_fuente(fuente_id: str, aplicar: bool = Query(False),
                       usuario: Usuario = Depends(solo_administrador),
                       sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Descarga un vocabulario y deja en el diccionario solo las palabras que a Hunspell le faltan. Sin `aplicar`
    dice cuáles serían."""
    try:
        return await fuentes.traer(sesion, fuente_id, aplicar=aplicar, usuario_id=usuario.id)
    except KeyError:
        raise HTTPException(404, "No conozco ese vocabulario.")
    except Exception as error:                       # red caída, fuente que cambió de sitio, archivo enorme
        raise HTTPException(502, f"No se pudo traer el vocabulario: {error}")


@router.delete("/fuentes/{fuente_id}")
async def retirar_fuente(fuente_id: str, _: Usuario = Depends(solo_administrador),
                         sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Saca del diccionario todo lo que trajo esa fuente."""
    return {"retiradas": await fuentes.retirar_fuente(sesion, fuente_id)}
