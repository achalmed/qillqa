"""backend/app/servicios/organigramas/almacen.py — lo único de los organigramas que toca la base: junta el árbol, las relaciones con cita,
lo que declara el organigrama oficial y los pasos de su revisión, y guarda estos dos últimos."""
from __future__ import annotations

import asyncio
import hashlib
from collections import Counter
from dataclasses import dataclass, field
from typing import Annotated, Literal

from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modelos import Institucion, Usuario
from app.modelos_conocimiento import (
    EstructuraVersion, FuenteInstitucional, Hecho, ImportacionConocimiento, OrganigramaOficial, PasoOrganigrama,
)
from app.servicios.conocimiento import almacen as conocimiento
from app.servicios.conocimiento import estructura
from app.servicios.conocimiento.lectura import Lectura
from app.servicios.organigramas import auditoria, carga, criterios, revision, vistas

_CAMPOS = ("id", "parent_id", "nombre", "siglas", "tipo", "activo", "orden", "categoria", "origen", "norma", "fuente", "url_fuente", "fecha_consulta")


class Cabezas(BaseModel):
    a: int
    b: int
    vinculo: str = "coordinacion"


class Oficial(BaseModel):
    """Lo que declara el organigrama aprobado. Las llaves de `trazos` son una clase o el id de un órgano."""
    documento: str = Field(max_length=400)
    trazos: dict[str, Literal["continua", "discontinua"]] = Field(default_factory=dict)
    bandas: dict[int, str] = Field(default_factory=dict)
    dentro: dict[int, int] = Field(default_factory=dict)
    # Donde el oficial no dibuja el árbol del Directorio: de qué caja sale un órgano, a quién más lo une y qué rama no dibuja.
    cuelga: dict[int, int] = Field(default_factory=dict)
    tambien: dict[int, list[int]] = Field(default_factory=dict)
    fuera: dict[int, Literal["anterior", "no_dibujado"]] = Field(default_factory=dict)
    cabezas: list[Cabezas] = Field(default_factory=list)
    leyenda: list[str] = Field(default_factory=list, max_length=12)


class Cotejo(BaseModel):
    """Alguien miró el dibujo contra el oficial. Solo el `completo` y hecho por una persona lo deja verificado."""
    tipo: Literal["cotejo"]
    documento: str = Field(min_length=3, max_length=400)
    url: str = Field("", max_length=600, pattern=r"^(https?://\S+)?$")
    completo: bool = False
    asistido: bool = False
    nota: str = Field("", max_length=1000)


class Observacion(BaseModel):
    """Lo que alguien vio en el oficial y ninguna regla dice. Sin sustento no se guarda."""
    tipo: Literal["observacion"]
    institucion_id: int
    gravedad: Literal["grave", "media", "leve"]
    dice: str = Field(min_length=5, max_length=600)
    sustento: str = Field(min_length=3, max_length=400)
    correccion: str = Field("", max_length=600)
    asistido: bool = False


class Decision(BaseModel):
    tipo: Literal["conforme", "reabrir"]
    clave: str = Field(max_length=500)
    motivo: str = Field(min_length=5, max_length=600)
    asistido: bool = False


Paso = Annotated[Cotejo | Observacion | Decision, Field(discriminator="tipo")]


async def _filas(sesion: AsyncSession, raiz_id: int) -> list[dict]:
    ids = [n["id"] for n in await conocimiento.arbol_de(sesion, raiz_id)]
    return await _de(sesion, ids)


async def _de(sesion: AsyncSession, ids: list[int]) -> list[dict]:
    filas = (await sesion.execute(select(*(getattr(Institucion, c) for c in _CAMPOS)).where(Institucion.id.in_(ids)))).mappings()
    return [dict(f) for f in filas]


async def _entidad(sesion: AsyncSession, inst: dict) -> int:
    """La entidad de la que es parte un órgano: lo que declara su organigrama se guarda ahí."""
    vistos = set()
    while inst["parent_id"] and inst["id"] not in vistos and inst["tipo"] not in criterios.AJENOS and inst["categoria"] != "adscrito":
        vistos.add(inst["id"])
        inst = (await _de(sesion, [inst["parent_id"]]))[0]
    return inst["id"]


@dataclass
class Juego:
    """Todo lo que hace falta para dibujar y revisar una entidad o un órgano suyo."""
    raiz: dict
    entidad: int
    filas: list[dict]
    hechos: list[dict]
    oficial: OrganigramaOficial | None = None
    version: tuple[EstructuraVersion, FuenteInstitucional] | None = None
    pasos: list[PasoOrganigrama] = field(default_factory=list)

    def entrada(self) -> tuple:
        """Todo lo que entra en la revisión, y nada más: con la misma entrada sale siempre lo mismo."""
        propio = self.entidad == self.raiz["id"]
        return (self.raiz, self.filas, self.hechos,
                {"documento": self.oficial.documento if propio else "", "datos": self.oficial.datos} if self.oficial else None,
                {"nodos": self.version[0].nodos, "etiqueta": self.version[0].etiqueta} if self.version else None,
                [{"id": p.id, "tipo": p.tipo, "datos": p.datos} for p in self.pasos])

    def mirar(self) -> dict:
        return revision.mirar(*self.entrada())


_resumenes: dict[int, tuple[bytes, dict]] = {}


def _resumen(j: Juego) -> dict:
    """El renglón de una entidad en la lista. Se guarda con la huella de su entrada: si algo suyo cambia, se vuelve a calcular."""
    huella = hashlib.blake2b(repr(j.entrada()).encode(), digest_size=16).digest()
    guardado = _resumenes.get(j.entidad)
    if guardado is None or guardado[0] != huella:
        r = j.mirar()
        cuenta = Counter(o["gravedad"] for o in r["observaciones"])
        guardado = _resumenes[j.entidad] = (huella, {
            "id": j.entidad, "nombre": j.raiz["nombre"], "siglas": j.raiz.get("siglas") or "", "tipo": j.raiz["tipo"], "estado": r["estado"],
            "por_que": r["por_que"], "organos": r["organos"], **{g: cuenta[g] for g in auditoria.GRAVEDADES}})
    return guardado[1]


_RELACIONES = select(Hecho).where(Hecho.clase == "relacion", Hecho.cerrado_por_id.is_(None)).order_by(Hecho.id)
_VERSIONES = (select(EstructuraVersion, FuenteInstitucional).join(FuenteInstitucional, FuenteInstitucional.id == EstructuraVersion.fuente_id)
              .where(FuenteInstitucional.tipo.in_(("rof", "mop", "ley", "reglamento", "otro")))   # «otro»: una estructura que junta varias normas
              .order_by(EstructuraVersion.vigente_desde.desc().nulls_last(), EstructuraVersion.id.desc()))
_PASOS = select(PasoOrganigrama).order_by(PasoOrganigrama.id)


async def _juego(sesion: AsyncSession, raiz_id: int) -> Juego:
    filas = await _filas(sesion, raiz_id)
    raiz = next(f for f in filas if f["id"] == raiz_id)
    ids = [f["id"] for f in filas]
    hechos = [conocimiento.hecho_a_dict(h) for h in (await sesion.execute(_RELACIONES.where(Hecho.institucion_id.in_(ids)))).scalars()]
    # Las relaciones apuntan a entidades que no cuelgan de esta: solo hace falta su nombre, así que van sin superior.
    ajenos = {h["destino_id"] for h in hechos if h["destino_id"]} - set(ids)
    filas += [f | {"parent_id": None} for f in await _de(sesion, list(ajenos))]
    j = Juego(raiz, await _entidad(sesion, raiz), filas, hechos)
    j.oficial = await sesion.get(OrganigramaOficial, j.entidad)
    if j.entidad == raiz_id:
        fila = (await sesion.execute(_VERSIONES.where(EstructuraVersion.institucion_id == raiz_id).limit(1))).first()
        j.version = tuple(fila) if fila else None
        j.pasos = list((await sesion.execute(_PASOS.where(PasoOrganigrama.institucion_id == raiz_id))).scalars())
    return j


async def organigrama(sesion: AsyncSession, raiz_id: int) -> dict:
    j = await _juego(sesion, raiz_id)
    return _vista(j, j.mirar())


def _vista(j: Juego, r: dict) -> dict:
    return r["dibujo"] | {"entidad": j.entidad, "organos": r["organos"], "estado": r["estado"], "estado_nombre": auditoria.ESTADOS[r["estado"]], "por_que": r["por_que"],
                          "por_revisar": sum(o["gravedad"] == "grave" for o in r["observaciones"])}


async def relaciones(sesion: AsyncSession, raiz_id: int) -> dict:
    """Lo que piden la vista funcional y la interinstitucional: el encargo de cada órgano y las relaciones, por dentro y con
    otras entidades. Entran también las que otra entidad declara con esta."""
    filas = [dict(f) for f in (await sesion.execute(select(*(getattr(Institucion, c) for c in _CAMPOS)).order_by(Institucion.id))).mappings()]
    raiz = next(f for f in filas if f["id"] == raiz_id)
    ids = [f["id"] for f in await _filas(sesion, raiz_id)]
    suyos = [conocimiento.hecho_a_dict(h) for h in (await sesion.execute(_RELACIONES.where(Hecho.institucion_id.in_(ids)))).scalars()]
    propios = [raiz_id, *(n["id"] for n in auditoria.Mirada(raiz, filas, []).dentro)]
    dentro = set(propios)
    # Lo de una adscrita que cuelga de ella en el Directorio es de la adscrita: cuenta solo si apunta a esta entidad.
    hechos = [h for h in suyos if h["institucion_id"] in dentro]
    hechos += [conocimiento.hecho_a_dict(h) for h in (await sesion.execute(
        _RELACIONES.where(Hecho.destino_id.in_(propios), Hecho.institucion_id.not_in(propios)))).scalars()]
    encargos: dict[int, list[dict]] = {}
    for f in (await sesion.execute(select(Hecho.id, Hecho.institucion_id, Hecho.clase, Hecho.texto, Hecho.orden, Hecho.cita)
                                   .where(Hecho.institucion_id.in_(propios), Hecho.clase.in_(("naturaleza", "funcion")), Hecho.cerrado_por_id.is_(None)))).mappings():
        encargos.setdefault(f["institucion_id"], []).append(dict(f))
    r = await asyncio.to_thread(vistas.relaciones, raiz, filas, hechos)
    return r | {"encargos": {i: e for i, hs in encargos.items() if (e := vistas.encargo(hs))}}


async def versiones(sesion: AsyncSession, raiz_id: int) -> list[dict]:
    """Las estructuras guardadas de una entidad, de la más reciente a la más antigua; al final, las que no dicen desde cuándo rigen."""
    filas = (await sesion.execute(select(EstructuraVersion, FuenteInstitucional).outerjoin(FuenteInstitucional, FuenteInstitucional.id == EstructuraVersion.fuente_id)
                                  .where(EstructuraVersion.institucion_id == raiz_id)
                                  .order_by(EstructuraVersion.vigente_desde.desc().nulls_last(), EstructuraVersion.id.desc()))).all()
    salida, vistas_ya = [], []
    for v, f in filas:
        # La misma estructura del mismo documento, cargada dos veces, es una sola: queda la que dice su fecha.
        if any(v.etiqueta == u.etiqueta and estructura.misma(v.nodos, u.nodos) for u in vistas_ya):
            continue
        vistas_ya.append(v)
        salida.append({"id": v.id, "etiqueta": v.etiqueta, "organos": len(v.nodos or []), "documento": f.titulo if f else "",
                       "vigente_desde": v.vigente_desde.isoformat() if v.vigente_desde else None})
    return salida


async def historica(sesion: AsyncSession, raiz_id: int, cual: int, contra: int | None) -> dict:
    """La estructura `cual` lista para trazar y, con `contra`, qué cambió respecto de esa otra. 0 es la de hoy."""
    arbol = await conocimiento.arbol_de(sesion, raiz_id)

    async def de(i: int) -> tuple[list[dict], str, str]:
        if not i:
            return estructura.foto_del_arbol(raiz_id, arbol), "Hoy", "9999-12-31"
        v = await sesion.get(EstructuraVersion, i)
        if v is None or v.institucion_id != raiz_id:
            raise LookupError("Esa estructura no existe o es de otra entidad.")
        return vistas.sin_lo_ajeno(v.nodos or []), v.etiqueta, v.vigente_desde.isoformat() if v.vigente_desde else ""

    raiz = next(n for n in arbol if n["id"] == raiz_id)
    nodos, etiqueta, desde = await de(cual)
    dibujo, ids = vistas.de_foto(raiz, nodos)
    salida = {"dibujo": dibujo, "etiqueta": etiqueta, "organos": len(nodos), "cambios": None}
    if contra is not None and contra != cual:
        otra, su_etiqueta, su_desde = await de(contra)
        cuando = "" if not desde or not su_desde or desde == su_desde else "antes" if su_desde < desde else "despues"
        salida["cambios"] = vistas.cambios(nodos, otra, ids, cuando) | {"contra": su_etiqueta}
    return salida


def _referencia(j: Juego, cotejo: dict | None) -> dict:
    """De qué documento y con qué norma: lo que dice la estructura cargada y, si no hay, lo que más se repite en sus órganos."""
    # Solo los suyos: de una provincia cuelgan en el Directorio sus distritos, cada uno con su propio reglamento.
    organos = auditoria.Mirada(j.raiz, j.filas, []).dentro

    def comun(campo: str) -> str:
        veces = Counter(str(f[campo]) for f in organos if f[campo])
        return veces.most_common(1)[0][0] if veces else ""

    f = j.version[1] if j.version else None
    fecha = (lambda x: x.isoformat() if x else "")
    return {"documento": (cotejo or {}).get("documento") or (j.oficial.documento if j.oficial else "") or (f.titulo if f else "") or comun("fuente"),
            "norma": (f.norma if f else "") or comun("norma"), "url": (cotejo or {}).get("url") or (f.url if f else "") or comun("url_fuente"),
            "aprobado": fecha(f.fecha_publicacion) if f else "", "desde": fecha(f.vigente_desde) if f else "", "hasta": fecha(f.vigente_hasta) if f else "",
            "consultado": (fecha(f.fecha_consulta) if f else "") or comun("fecha_consulta")}


def _pendientes(r: dict, ref: dict) -> list[str]:
    """Lo que falta para que el organigrama quede verificado, en orden de importancia."""
    c = (r["cotejo"] or {}).get("datos")
    sin_cita = r["sin_cita"]
    graves = sum(o["gravedad"] == "grave" for o in r["observaciones"])
    return [x for x in (
        ("Se miró en parte con el oficial: falta el cotejo completo." if r["mirado"] else "Nadie lo ha cotejado con el organigrama oficial.") if not c else
        "Cambió después del último cotejo." if r["cambios"] else
        "Lo cotejó un asistente: falta que lo confirme una persona." if c["asistido"] else
        "Se cotejó solo una parte." if not c["completo"] else "",
        f"{graves} {'observación grave' if graves == 1 else 'observaciones graves'} por resolver." if graves else "",
        "" if ref["norma"] else "No dice qué norma lo aprueba.",
        "" if ref["aprobado"] else "Falta la fecha en que se aprobó.",
        f"{sin_cita} de {r['organos']} órganos no citan el artículo que dice de quién dependen." if sin_cita else "") if x]


async def _historial(sesion: AsyncSession, j: Juego) -> list[dict]:
    cargas = list((await sesion.execute(
        select(ImportacionConocimiento, FuenteInstitucional).outerjoin(FuenteInstitucional, FuenteInstitucional.id == ImportacionConocimiento.fuente_id)
        .where(ImportacionConocimiento.institucion_id == j.raiz["id"]).order_by(ImportacionConocimiento.id.desc()).limit(50))).all())
    quienes = {p.usuario_id for p in j.pasos} | {c.usuario_id for c, _ in cargas}
    nombres = dict((await sesion.execute(select(Usuario.id, Usuario.nombre_completo).where(Usuario.id.in_(quienes - {None})))).all())
    observadas = {f"observacion-{p.id}:{p.datos['institucion_id']}": p.datos["dice"] for p in j.pasos if p.tipo == "observacion"}

    def detalle(p: PasoOrganigrama) -> str:
        d = p.datos
        if p.tipo in ("cotejo", "declaracion"):
            alcance = "" if p.tipo == "declaracion" else ". Completo" if d["completo"] else ". En parte"
            return f"{d['documento']}{alcance}" + (f". {d['nota']}" if d.get("nota") else "")
        return ". ".join(x.rstrip(".") for x in (d.get("dice") or observadas.get(d.get("clave", ""), ""), d.get("motivo") or "") if x)

    salida = [{"cuando": p.creado_en, "que": revision.PASOS[p.tipo], "quien": nombres.get(p.usuario_id, ""),
               "asistido": bool(p.datos.get("asistido")), "detalle": detalle(p)} for p in j.pasos]
    salida += [{"cuando": c.creada_en, "que": "Cargó un documento" if not c.revertida_en else "Cargó un documento y se deshizo",
                "quien": nombres.get(c.usuario_id, ""), "asistido": False, "detalle": (f.norma or f.titulo) if f else ""} for c, f in cargas]
    salida.sort(key=lambda x: x["cuando"], reverse=True)
    return [x | {"cuando": x["cuando"].isoformat()} for x in salida]


async def revisar(sesion: AsyncSession, inst_id: int) -> dict:
    """La revisión de la entidad de `inst_id`: contra qué se mira, en qué estado está, qué se observa, qué falta y quién hizo qué."""
    j = await _juego(sesion, inst_id)
    if j.entidad != inst_id:
        j = await _juego(sesion, j.entidad)
    r, historial = j.mirar(), await _historial(sesion, j)
    c = (r["cotejo"] or {}).get("datos")
    ref = _referencia(j, c)
    return {"entidad": j.entidad, "nombre": j.raiz["nombre"], "estado": r["estado"], "estado_nombre": auditoria.ESTADOS[r["estado"]],
            "por_que": r["por_que"], "organos": r["organos"], "referencia": ref, "pendientes": _pendientes(r, ref), "cambios": r["cambios"],
            "observaciones": r["observaciones"], "conformes": r["conformes"], "historial": historial}


async def panorama(sesion: AsyncSession) -> list[dict]:
    """Todas las entidades con organigrama y en qué estado está cada una. Una lectura de cada tabla; el cálculo, fuera del bucle de la API."""
    filas = [dict(f) for f in (await sesion.execute(select(*(getattr(Institucion, c) for c in _CAMPOS)).order_by(Institucion.id))).mappings()]
    hechos = [conocimiento.hecho_a_dict(h) for h in (await sesion.execute(_RELACIONES)).scalars()]
    oficiales = {o.institucion_id: o for o in (await sesion.execute(select(OrganigramaOficial))).scalars()}
    versiones: dict[int, tuple] = {}
    for v, f in (await sesion.execute(_VERSIONES)).all():
        versiones.setdefault(v.institucion_id, (v, f))
    pasos: dict[int, list] = {}
    for p in (await sesion.execute(_PASOS)).scalars():
        pasos.setdefault(p.institucion_id, []).append(p)

    def calcular() -> list[dict]:
        por_id, hijos, de = {f["id"]: f for f in filas}, {}, {}
        for f in filas:
            hijos.setdefault(f["parent_id"], []).append(f)
        for h in hechos:
            de.setdefault(h["institucion_id"], []).append(h)
        salida = []
        for e in auditoria.entidades(filas):
            rama, cola = {e["id"]: e}, [e["id"]]
            while cola:
                for h in hijos.get(cola.pop(), []):
                    if h["id"] not in rama:
                        rama[h["id"]] = h
                        cola.append(h["id"])
            suyos = sorted((h for i in rama for h in de.get(i, [])), key=lambda h: h["id"])
            ajenos = {h["destino_id"] for h in suyos if h["destino_id"] in por_id} - rama.keys()
            salida.append(_resumen(Juego(e, e["id"], [*rama.values(), *(por_id[i] | {"parent_id": None} for i in sorted(ajenos))], suyos,
                                         oficiales.get(e["id"]), versiones.get(e["id"]), pasos.get(e["id"], []))))
        return sorted(salida, key=lambda x: (-x["grave"], -x["media"], x["nombre"]))
    return await asyncio.to_thread(calcular)


async def anotar(sesion: AsyncSession, inst_id: int, a: Cotejo | Observacion | Decision, usuario_id: int | None) -> None:
    """Añade un paso a la revisión de una entidad. Lo que no corresponde se rechaza con su motivo."""
    j = await _juego(sesion, inst_id)
    if j.entidad != inst_id:
        raise ValueError("Se revisa el organigrama de la entidad, no el de uno de sus órganos.")
    r, datos = j.mirar(), a.model_dump(exclude={"tipo"})
    if isinstance(a, Cotejo):
        if not r["organos"]:
            raise ValueError("Todavía no tiene órganos que cotejar.")
        datos["foto"] = r["foto"]
    elif isinstance(a, Observacion):
        suyo = next((f for f in j.filas if f["id"] == a.institucion_id and f["activo"]), None)
        if suyo is None:
            raise ValueError("Ese órgano no es de esta entidad o ya no está.")
        datos["nombre"] = suyo["nombre"]
    else:
        lista = r["observaciones"] if a.tipo == "conforme" else r["conformes"]
        h = next((h for h in lista if h["clave"] == a.clave), None)
        if h is None:
            raise ValueError("Esa observación ya no está así: alguien la decidió antes o el organigrama cambió.")
        datos["dice"] = h["dice"]
    sesion.add(PasoOrganigrama(institucion_id=inst_id, tipo=a.tipo, datos=datos, usuario_id=usuario_id))
    await sesion.flush()


async def declarar(sesion: AsyncSession, inst_id: int, o: Oficial, usuario_id: int | None, carga_id: int | None = None) -> None:
    """Guarda lo que declara el oficial, si todo lo que nombra es de la entidad. `carga_id`: la carga que lo trajo, para que
    deshacerla devuelva lo que había."""
    vivos = {f["id"] for f in await _filas(sesion, inst_id) if f["activo"]}
    ids = {int(k) for k in o.trazos if k.isdigit()} | set(o.bandas) | set(o.dentro) | set(o.dentro.values()) \
        | {i for c in o.cabezas for i in (c.a, c.b)} | set(o.cuelga) | set(o.cuelga.values()) | set(o.fuera) \
        | set(o.tambien) | {i for otros in o.tambien.values() for i in otros}
    clases = {k for k in o.trazos if not k.isdigit()} - set(criterios.CLASES)
    if clases or not ids <= vivos:
        raise ValueError("No son de esta entidad o no existen: " + ", ".join(map(str, sorted(clases) + sorted(ids - vivos))) + ".")
    padres = {f["id"]: f["parent_id"] for f in await _filas(sesion, inst_id)} | o.cuelga
    for i in o.cuelga:
        vistos, x = set(), i
        while x in padres and x != inst_id and x not in vistos:
            vistos.add(x)
            x = padres[x]
        if x in vistos:
            raise ValueError(f"El órgano {i} acabaría dependiendo de sí mismo.")
    if any(c.vinculo not in criterios.VINCULOS for c in o.cabezas):
        raise ValueError("El vínculo entre las cabezas no está en el catálogo.")
    fila = await sesion.get(OrganigramaOficial, inst_id)
    antes = {"documento": fila.documento, "datos": fila.datos} if fila else None
    fila = fila or OrganigramaOficial(institucion_id=inst_id)
    fila.documento, fila.usuario_id = o.documento, usuario_id
    fila.datos = o.model_dump(mode="json", exclude={"documento"})
    sesion.add(fila)
    sesion.add(PasoOrganigrama(institucion_id=inst_id, tipo="declaracion", usuario_id=usuario_id,
                                datos={"documento": o.documento} | ({"carga": carga_id, "antes": antes} if carga_id else {})))
    await sesion.flush()


async def declarar_de(sesion: AsyncSession, inst_id: int, lec: Lectura, usuario_id: int | None, carga_id: int) -> bool:
    """Lo que el YAML dice de cómo se dibuja, con cada código ya convertido en su órgano del Directorio. Se llama después de
    cargar la estructura: un órgano nuevo no tiene id hasta entonces. Lo que no se ubica no se declara."""
    if not lec.organigrama:
        return False
    arbol = await conocimiento.arbol_de(sesion, inst_id)
    foto = estructura.foto_del_arbol(inst_id, arbol, estructura.reconocidos(inst_id, arbol, lec.estructura))
    ids = {n["codigo"]: v["institucion_id"] for n, v, _ in estructura.emparejar(foto, lec.estructura)[0] if v}
    d = lec.organigrama
    nuevo = Oficial(
        documento=d["documento"], leyenda=d["leyenda"],
        trazos={str(ids[k[7:]]) if k.startswith("codigo:") else k: v for k, v in d["trazos"].items() if not k.startswith("codigo:") or k[7:] in ids},
        bandas={ids[k]: v for k, v in d["bandas"].items() if k in ids},
        dentro={ids[k]: ids[v] for k, v in d["dentro"].items() if k in ids and v in ids},
        cabezas=[Cabezas(a=ids[c["a"]], b=ids[c["b"]], vinculo=c["vinculo"]) for c in d["cabezas"] if c["a"] in ids and c["b"] in ids])
    fila = await sesion.get(OrganigramaOficial, inst_id)
    if fila:            # el YAML todavía no trae esto: lo declarado por una persona no se pierde al cargar un documento
        nuevo = nuevo.model_copy(update={k: getattr(Oficial(documento="", **fila.datos), k) for k in ("cuelga", "tambien", "fuera")})
    if fila and fila.documento == nuevo.documento and fila.datos == nuevo.model_dump(mode="json", exclude={"documento"}):
        return False
    await declarar(sesion, inst_id, nuevo, usuario_id, carga_id)
    return True


async def deshacer_declaracion(sesion: AsyncSession, carga_id: int, usuario_id: int | None) -> None:
    """Al deshacer una carga, vuelve la declaración que había, salvo que alguien declarara otra después."""
    paso = (await sesion.execute(select(PasoOrganigrama).where(
        PasoOrganigrama.tipo == "declaracion", PasoOrganigrama.datos["carga"].as_integer() == carga_id))).scalar_one_or_none()
    if paso is None:
        return
    ultimo = (await sesion.execute(select(PasoOrganigrama.id).where(
        PasoOrganigrama.tipo == "declaracion", PasoOrganigrama.institucion_id == paso.institucion_id).order_by(PasoOrganigrama.id.desc()).limit(1))).scalar_one()
    fila = await sesion.get(OrganigramaOficial, paso.institucion_id)
    if ultimo != paso.id or fila is None:
        return
    antes = paso.datos["antes"]
    if antes:
        fila.documento, fila.datos, fila.usuario_id = antes["documento"], antes["datos"], usuario_id
    else:
        await sesion.delete(fila)
    sesion.add(PasoOrganigrama(institucion_id=paso.institucion_id, tipo="declaracion", usuario_id=usuario_id,
                               datos={"documento": antes["documento"] if antes else "Ninguno: se deshizo la carga que lo decía"}))


async def ensayar(sesion: AsyncSession, inst: Institucion, lec: Lectura, texto: str, sobre: dict, usuario_id: int | None) -> dict:
    """Cómo quedaría el organigrama tras cargar este YAML: lo carga de verdad, lo mira y lo deshace SIEMPRE. Así el ensayo dice lo
    mismo que la carga, porque es la carga. `nuevas` son las observaciones que hoy no están; `resueltas`, cuántas se van."""
    inst_id = inst.id
    antes = {o["clave"] for o in (await _juego(sesion, inst_id)).mirar()["observaciones"]}
    try:
        plan = await carga.cargar(sesion, inst, carga.OrganigramaEntrada(**sobre))
        hecho = await conocimiento.aplicar(sesion, lec, texto, usuario_id, set())
        await declarar_de(sesion, inst_id, lec, usuario_id, hecho["importacion_id"])
        sesion.expire_all()
        j = await _juego(sesion, inst_id)
        r = await asyncio.to_thread(j.mirar)
        vista = _vista(j, r)
    finally:
        await sesion.rollback()
    ahora = {o["clave"] for o in r["observaciones"]}
    return {"plan": plan, "organigrama": vista, "nuevas": [o for o in r["observaciones"] if o["clave"] not in antes],
            "quedan": len(ahora & antes), "resueltas": len(antes - ahora)}
