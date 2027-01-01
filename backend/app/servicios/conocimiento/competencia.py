"""servicios/conocimiento/competencia.py — ¿a quién le toca este asunto? (2026-12-24; Edison: «verificar si la entidad
destinataria tiene efectivamente competencia sobre el asunto solicitado y, de ser necesario, sugerir la dependencia
correspondiente, mostrando el sustento normativo»).

Compara el asunto de un documento con las funciones, competencias, atribuciones y sistemas vigentes del Directorio y
devuelve las que hablan de él, con su artículo. Es una comparación de palabras, no un juicio jurídico, y NO da veredicto:
medida el 2026-12-24 con 59 oficios reales y los reglamentos de cuatro ministerios, la entidad mejor puntuada coincidía
con el destinatario en 22, difería en 25 (varias, porque el asunto les toca a dos a la vez) y en 12 no había nada. Un
aviso de «destinatario equivocado» con esa precisión se dejaría de leer; el artículo a la vista, no.

Por lo mismo dice lo que no sabe: de una entidad sin reglamento cargado no se afirma nada (`sin_datos`).

Lo puro va arriba (el índice y la puntuación); abajo, la lectura de la base y «conocimiento.v1», el contrato con los
módulos.
"""
from __future__ import annotations

import asyncio
import math
import re
from collections import Counter, defaultdict
from collections.abc import Callable

from app.servicios.conocimiento import planes
from app.servicios.conocimiento import vocabulario as voc
from app.servicios.conocimiento.estructura import es_parte
from app.servicios.contratos_plataforma import Superficie

CLASES = ("funcion", "competencia", "atribucion", "sistema")

# Lo que dice cualquier oficio o cualquier reglamento y no nombra un tema.
_VACIAS = frozenset(voc.normal("""
a al ante bajo cada como con contra cual cuales cuando de del desde dicha dicho donde durante e el ella ellos en entre es
esa ese esta estan este esto estos fue ha han hasta la las le les lo los mas me mediante no nos o para pero por que
respecto se sea segun ser si sin sobre su sus tal tambien toda todas todo todos traves u un una uno y ya

solicito solicita solicitar solicitud pide pedir pedido pedidos requiere requerir reitera reitero reiterar remite remito
remitir invita invito invitacion convoca convocar participar participacion reunion reuniones audiencia mesa visita agenda
informe informes informacion informar documentada documentado oficio oficios carta documento documentos referencia
atencion atender atienda inmediata inmediato urgente urgencia detallado detallada situacion estado actual tema temas
abordar marco conforme favor senor senora presente despacho congresista diputado diputados congreso republica semana
representacion facilidades ambiente acciones ejecutadas cumplimiento implementacion

funcion funciones encargado encargada responsable competencia competencias materia ambito demas asi correspondiente
correspondientes corresponda correspondan normativa vigente vigentes norma normas ley leyes decreto supremo resolucion
articulo numeral literal formular proponer elaborar emitir conducir coordinar dirigir supervisar evaluar aprobar brindar
realizar gestionar promover participar asesorar opinar opinion proyectos proyecto propuestas propuesta asignadas asignen
sean otras otros direccion general oficina unidad organo organos entidad entidades sector ministerio nacional

ano anos dia dias mes fecha enero febrero marzo abril mayo junio julio agosto setiembre septiembre octubre noviembre
diciembre numero nro region regional departamento provincia distrito

trabajo trabajos tecnico tecnica tecnicos tecnicas general generales servicio servicios proceso procesos publico publica
publicos publicas institucional institucionales administrativo administrativa administrativos administrativas peru nuevo
nueva linea lineas mejora mejoramiento desarrollo ejecucion programada programadas presentada presentado problematica
interinstitucional representante representantes ministro ministra viceministro presidente gobernador alcalde comision
municipalidad municipal gobierno gobiernos local locales nivel plazo garantizar garantiza dispuesto dispuestas efectivo
efectiva propuesta aprobacion evaluacion elaboracion formulacion reglamentacion reglamento creacion caracter relacion
relacionada relacionadas relacionado relacionados diversas diversos principales parte partes favor beneficio beneficios
respuesta respuestas competente competentes complementaria complementarias final disposicion brindan formulado formulados
formulada formuladas suscrito suscrita demanda demandas ciudadano ciudadana ciudadanos organizacion organizaciones
supervision asistencia articulacion intergubernamental ejecutar organizadora conformacion encargados
intervencion intervenciones integral ley atencion prioritaria tomar decision decisiones conocimiento hechos pendiente
pendientes sostenida acuerdo acuerdos compromisos compromiso formalizacion inclusion articulados
""").split())

_COLAS = ("amientos", "imientos", "amiento", "imiento", "aciones", "iciones", "acion", "icion", "ativas", "ativos", "ativa",
          "ativo", "arias", "arios", "aria", "ario", "iones", "ales", "eras", "eros", "ion", "era", "ero", "al", "os", "as",
          "es", "o", "a", "e", "s")

PARES = 1.6          # dos palabras seguidas del asunto que el reglamento dice igual valen más que sueltas
INTERNO = 0.6        # un órgano de apoyo, asesoramiento o control ve lo de su propia casa, no el tema hacia afuera
AJENA = 0.4          # una palabra del asunto que ninguna función dice (una sigla, un gremio) pesa menos que las demás
SOLA = 0.5           # una sola palabra en común basta si es la mitad del tema: «canon» en «transferencia del canon»
SUELO = 0.2          # por debajo, la coincidencia es casual y no se muestra
DE_NOMBRE = 0.6      # cuánto suma, entre los órganos de una entidad, llamarse como el tema: la Gerencia de Fiscalización, para
                     # una fiscalización. Entre entidades no cuenta: medido, empeoraba (el nombre de una ajena casa por casualidad)
POR_ENTIDAD = 3      # órganos del destinatario que se muestran
OTRAS = 3            # otras entidades que también tratan el asunto, con su mejor función
DE_LA_CASA = ("organo_apoyo", "organo_asesoramiento", "organo_control", "organo_defensa")


def raiz(palabra: str) -> str:
    """Una raíz corta: «presupuestal», «presupuestaria» y «presupuesto» son lo mismo; quedan al menos cuatro letras."""
    if palabra.startswith("sindica"):          # «sindicato» y «sindical»: las colas no los juntan
        return "sindic"
    if palabra.startswith("impuest"):          # el oficio dice «impuestos»; el reglamento, «tributos»
        return "tribut"
    for cola in _COLAS:
        if palabra.endswith(cola) and len(palabra) - len(cola) >= 4:
            return palabra[: -len(cola)]
    return palabra


def terminos(texto: str, sobran: frozenset[str] = frozenset()) -> list[str]:
    """Las raíces que nombran un tema, en su orden. `sobran`: nombres de lugar u otros que no lo nombran."""
    return [raiz(p) for p in voc.normal(texto).split()
            if len(p) > 2 and not re.match(r"\d", p) and p not in _VACIAS and p not in sobran]


# «Las demás funciones que le encomiende la Gerencia de…»: no dice ningún tema, aunque nombre a quien encomienda.
_RESIDUAL = re.compile(r"^(?:cumplir |realizar |ejercer |desarrollar |ejecutar |efectuar |y )*(?:con )?(?:las |los |otras |otros |aquellas )*"
                       r"(?:demas|otras|otros)\b.*\b(?:funciones|que)\b.*\b(?:asign|encomiend|encomend|confier|confer|atribuy|encargu|encarg|deleg|correspond|dispon|establez)\w*")
_DE_ORGANO = frozenset("""superintendencia intendencia gerencia subgerencia direccion subdireccion division seccion oficina
unidad despacho secretaria subsecretaria procuraduria departamento""".split())


def es_residual(texto: str) -> bool:
    return bool(_RESIDUAL.match(voc.normal(texto)))


def sin_organos(texto: str, nombres: frozenset[str], largo: int = 16) -> str:
    """El texto sin los nombres de otros órganos: «comunicar a la Gerencia de Fiscalización los indicios» habla de los
    indicios, no de fiscalizar. Pura."""
    ps, salida, i = voc.normal(texto).split(), [], 0
    while i < len(ps):
        fin = next((j for j in range(min(len(ps), i + largo), i + 1, -1) if " ".join(ps[i:j]) in nombres), 0) if ps[i] in _DE_ORGANO else 0
        if fin:
            i = fin
        else:
            salida.append(ps[i])
            i += 1
    return " ".join(salida)


def _pares(ts: list[str]) -> set[tuple[str, str]]:
    return {(a, b) for a, b in zip(ts, ts[1:]) if a != b}


def equivalentes(asunto: str) -> dict[str, set[tuple[str, str]]]:
    """Por cada raíz del asunto, los pares de palabras con que el reglamento dice lo mismo (`voc.FAMILIAS`): «canon», los
    «índices de distribución»; «exoneraciones», el «gasto tributario». Una sola palabra no entra: diría demasiado."""
    salida: dict[str, set[tuple[str, str]]] = defaultdict(set)
    for p in voc.normal(asunto).split():
        for frase in voc.parientes(p)[1:]:
            ts = terminos(frase)
            if len(ts) == 2:
                salida[raiz(p)].add((ts[0], ts[1]))
    return salida


class Indice:
    """Los hechos por palabra. `hechos`: dicts con `institucion_id`, `entidad_id`, `interno`, `titulo`, `texto` y lo que
    se quiera devolver con ellos; `organo`, su nombre. `nombres`: los de los órganos, normalizados (`sin_organos`)."""

    def __init__(self, hechos: list[dict], nombres: frozenset[str] = frozenset()):
        self.hechos = hechos
        self.terminos: list[set[str]] = []
        self.pares: list[set[tuple[str, str]]] = []
        self.por_termino: dict[str, list[int]] = defaultdict(list)
        self.entidades: Counter = Counter()
        self.del_nombre: dict[int, set[str]] = {}
        self.primero: dict[int, int] = {}            # la primera función con tema de cada órgano
        for i, h in enumerate(hechos):
            texto = f"{h.get('titulo') or ''} {h.get('texto') or ''}"
            ts = [] if es_residual(texto) else terminos(sin_organos(texto, nombres) if nombres else texto)
            if h["institucion_id"] not in self.del_nombre:
                self.del_nombre[h["institucion_id"]] = set(terminos(h.get("organo") or ""))
            if ts:
                self.primero.setdefault(h["institucion_id"], i)
            self.terminos.append(set(ts))
            self.pares.append(_pares(ts))
            self.entidades[h["entidad_id"]] += 1
            for t in set(ts):
                self.por_termino[t].append(i)

    def peso(self, termino: str) -> float:
        n = len(self.por_termino.get(termino, ()))
        tope = math.log(1 + len(self.hechos))
        return math.log(1 + len(self.hechos) / n) if n else tope * AJENA


def ordenar(indice: Indice, asunto: str, sobran: frozenset[str] = frozenset()) -> tuple[list[dict], list[str]]:
    """La mejor función de cada órgano que habla del asunto, la más cercana primero, y las palabras del tema. Una sola
    palabra en común no basta, salvo que sea la mitad del tema (`SOLA`)."""
    ts = terminos(asunto, sobran)
    unicos = list(dict.fromkeys(ts))
    if not unicos:
        return [], []
    pesos = {t: indice.peso(t) for t in unicos}
    total = sum(pesos.values())
    pares = _pares(ts)
    comunes: dict[int, list[str]] = defaultdict(list)
    for t in unicos:
        for i in indice.por_termino.get(t, ()):
            comunes[i].append(t)
    for t, frases in equivalentes(asunto).items():
        for i in {i for a, b in frases for i in indice.por_termino.get(a, ()) if (a, b) in indice.pares[i]} if t in pesos else ():
            if t not in comunes[i]:
                comunes[i].append(t)
    mejores: dict[int, dict] = {}
    for i, dice in comunes.items():
        if len(dice) == 1 and pesos[dice[0]] < total * SOLA:
            continue
        juntas = pares & indice.pares[i]
        suma = sum(pesos[t] for t in dice) + sum((pesos[a] + pesos[b]) / 2 * (PARES - 1) for a, b in juntas)
        h = indice.hechos[i]
        valor = suma / total / (1 + 0.04 * math.sqrt(len(indice.terminos[i]))) * (INTERNO if h.get("interno") else 1)
        actual = mejores.get(h["institucion_id"])
        if actual is None or valor > actual["valor"]:
            mejores[h["institucion_id"]] = {"hecho": h, "valor": valor, "dice": dice, "juntas": len(juntas)}
    for inst, nombre in indice.del_nombre.items():
        suyo = sum(pesos[t] for t in unicos if t in nombre) / total
        if inst not in mejores and suyo >= SOLA and inst in indice.primero:
            # Se llama como el tema y ninguna función suya lo repite: la Gerencia de Prevención del Contrabando.
            mejores[inst] = {"hecho": indice.hechos[indice.primero[inst]], "valor": suyo * SOLA, "dice": [], "juntas": 0}
        if inst in mejores:
            mejores[inst]["cerca"] = mejores[inst]["valor"] + DE_NOMBRE * suyo
    return sorted(mejores.values(), key=lambda x: (-x["valor"], x["hecho"]["institucion_id"])), unicos


def lugares_en(asunto: str, nombres: frozenset[str]) -> frozenset[str]:
    """Las palabras del asunto que son un lugar: van con mayúscula y están entre los nombres del ubigeo. «Huanta» lo es;
    «unión», escrita en minúscula, no."""
    con_mayuscula = {voc.normal(p) for p in re.findall(r"\b[A-ZÁÉÍÓÚÑ][\wáéíóúñ]+", asunto or "")}
    return frozenset(p for p in con_mayuscula if p in nombres)


def entidad_con_datos(inst_id: int | None, arbol: dict[int, dict], con_datos) -> int | None:
    """La entidad cargada a la que pertenece una institución: ella misma o, si es un órgano, la de más arriba. No cruza a
    otra entidad: la SUNAT está adscrita al MEF, pero el reglamento del MEF no habla por ella."""
    vistos: set[int] = set()
    while inst_id and inst_id not in vistos and inst_id in arbol:
        if inst_id in con_datos:
            return inst_id
        vistos.add(inst_id)
        if not es_parte(arbol[inst_id]):
            return None
        inst_id = arbol[inst_id]["parent_id"]
    return None


def es_interno(inst_id: int, arbol: dict[int, dict]) -> bool:
    """Un órgano de apoyo, asesoramiento, control o defensa, o una unidad que cuelga de uno."""
    vistos: set[int] = set()
    while inst_id in arbol and inst_id not in vistos:
        n = arbol[inst_id]
        if n["categoria"] in DE_LA_CASA:
            return True
        if not es_parte(n) or n["categoria"] == "organo_linea":
            return False
        vistos.add(inst_id)
        inst_id = n["parent_id"]
    return False


def repartir(filas: list[dict], entidad_id: int | None, organo_id: int | None = None) -> tuple[list[dict], list[dict]]:
    """(lo del destinatario, lo de otras entidades: la mejor función de cada una). Si el oficio va a un órgano concreto y
    ese órgano habla del asunto, va primero."""
    buenas = [f for f in filas if f["valor"] >= SUELO]
    suyas = [f for f in buenas if f["hecho"]["entidad_id"] == entidad_id] if entidad_id else []
    suyas.sort(key=lambda f: (f["hecho"]["institucion_id"] != organo_id, -f.get("cerca", f["valor"])))
    otras: dict[int, dict] = {}
    for f in buenas:
        if f["hecho"]["entidad_id"] != entidad_id:
            otras.setdefault(f["hecho"]["entidad_id"], f)
    return suyas[:POR_ENTIDAD], list(otras.values())[:OTRAS]


def _alguna(palabra: str) -> str:
    raices = [re.escape(p).replace(r"\ ", " ") for p in voc.parientes(palabra)]
    return raices[0] if len(raices) == 1 else f"(?:{'|'.join(raices)})"


def patron(palabra: str) -> str:
    """La palabra desde su comienzo, o una de su familia: «mental» encuentra «mental» y «mentales», no «gubernamental»;
    «sindicatos», también «sindical»."""
    return rf"\m{_alguna(palabra)}"


def pertinencia_de(palabras: list[str]) -> Callable[[str, str, str], float]:
    """`pertinencia` para una búsqueda: los patrones se arman una vez y sirven para sus miles de hallazgos."""
    raices = [_alguna(p) for p in palabras]
    seguidas = re.compile(r"\b" + r"\w*(?: \w{1,3})* ".join(raices))
    sueltas = [re.compile(rf"\b{r}") for r in raices]
    propias = [re.compile(rf"\b{re.escape(voc.raiz(p))}") for p in palabras]

    def valor(clase: str, texto: str, organo: str) -> float:
        nombre, t = voc.normal(organo), voc.normal(texto)
        en_nombre = 3 if seguidas.search(nombre) else 1 if all(r.search(nombre) for r in sueltas) else 0
        literal = all(r.search(f"{nombre} {t}") for r in propias)
        return (en_nombre + (2 if seguidas.search(t) else 0) + (1 if clase in CLASES else 0) + (0.5 if literal else 0)
                + 1 / (1 + len(t) / 200))

    return valor


def pertinencia(palabras: list[str], clase: str, texto: str, organo: str) -> float:
    """Cuánto responde un hecho a lo buscado: la frase seguida en el nombre del órgano o en el texto, que sea algo que el
    órgano hace, que lo diga con las mismas palabras y no con las de su familia, y a igualdad lo más breve. Las palabras
    sueltas en un nombre valen poco: «Conflictos Laborales y Responsabilidad Social» no es «conflictos sociales»."""
    return pertinencia_de(palabras)(clase, texto, organo)


def escoger(hechos: list[dict], limite: int) -> list[dict]:
    """Los hallazgos (con `institucion_id` y `valor`) por órgano, el más pertinente primero. Si no caben todos, cada órgano
    cede los suyos menos pertinentes antes que quedar fuera uno entero."""
    por_organo: dict[int, list[dict]] = defaultdict(list)
    for h in sorted(hechos, key=lambda h: -h["valor"]):
        por_organo[h["institucion_id"]].append(h)
    por_turnos = sorted((k, i, o) for i, (o, hs) in enumerate(por_organo.items()) for k in range(len(hs)))[:limite]
    cuantos = Counter(o for _, _, o in por_turnos)
    return [h for o, hs in por_organo.items() for h in hs[:cuantos[o]]]


# --- la base -----------------------------------------------------------------------------------------------------------

_GUARDADO: dict = {"sello": None, "indice": None, "arbol": {}}
_CANDADO = asyncio.Lock()


async def _indice(sesion) -> tuple[Indice, dict[int, dict]]:
    """El índice de lo vigente, armado una vez y rehecho cuando entra o se revierte una carga o cambia el organigrama."""
    from sqlalchemy import func, select

    from app.modelos import Institucion
    from app.modelos_conocimiento import FuenteInstitucional, Hecho, ImportacionConocimiento

    # Un órgano de baja no responde por nada, aunque sus hechos sigan guardados.
    cond = (Hecho.cerrado_por_id.is_(None), Hecho.clase.in_(CLASES),
            Hecho.institucion_id.in_(select(Institucion.id).where(Institucion.activo.is_(True))))
    async with _CANDADO:
        sello = tuple((await sesion.execute(select(func.count(), func.max(Hecho.id), func.sum(Hecho.id)).where(*cond))).one())
        sello += tuple((await sesion.execute(select(func.max(Institucion.actualizado_en)))).one())
        if _GUARDADO["sello"] == sello:
            return _GUARDADO["indice"], _GUARDADO["arbol"]
        arbol = {i: {"id": i, "parent_id": p, "nombre": n, "siglas": s or "", "tipo": t or "", "categoria": c or ""}
                 for i, p, n, s, t, c in await sesion.execute(select(
                     Institucion.id, Institucion.parent_id, Institucion.nombre, Institucion.siglas, Institucion.tipo,
                     Institucion.categoria))}
        filas = (await sesion.execute(
            select(Hecho, ImportacionConocimiento.institucion_id, FuenteInstitucional.titulo, FuenteInstitucional.norma,
                   FuenteInstitucional.url)
            .join(ImportacionConocimiento, ImportacionConocimiento.id == Hecho.importacion_id)
            .outerjoin(FuenteInstitucional, FuenteInstitucional.id == Hecho.fuente_id).where(*cond).order_by(Hecho.id))).all()
        hechos = [{"id": h.id, "institucion_id": h.institucion_id, "entidad_id": ent, "titulo": h.titulo, "texto": h.texto,
                   "cita": h.cita, "pagina": h.pagina, "calidad": h.calidad, "fuente": titulo or "", "norma": norma or "",
                   "url": url or "", "interno": es_interno(h.institucion_id, arbol),
                   # La entidad no se premia por su nombre: «Ministerio de Salud» casaría con todo lo de salud.
                   "organo": arbol[h.institucion_id]["nombre"] if h.institucion_id != ent else ""}
                  for h, ent, titulo, norma, url in filas if h.institucion_id in arbol]
        indice = await asyncio.to_thread(Indice, hechos, frozenset(voc.normal(n["nombre"]) for n in arbol.values()))
        _GUARDADO.update(sello=sello, indice=indice, arbol=arbol)
        return indice, arbol


def _nombres_de_lugar() -> frozenset[str]:
    from app.servicios import ubigeo

    return ubigeo.palabras_de_lugar()


def _fila(f: dict, arbol: dict[int, dict]) -> dict:
    h = f["hecho"]
    ent = arbol.get(h["entidad_id"]) or {}
    return {**{k: h[k] for k in ("id", "institucion_id", "entidad_id", "titulo", "texto", "cita", "pagina", "calidad",
                                 "fuente", "norma", "url")},
            "organo": arbol[h["institucion_id"]]["nombre"], "entidad": ent.get("nombre", ""),
            "entidad_siglas": ent.get("siglas", ""), "ruta": f"/directorio?pestana=instituciones&ver={h['institucion_id']}"}


async def _quien_ve(asunto: str, institucion_id: int | None = None) -> dict:
    from app.db import SesionAsincrona

    async with SesionAsincrona() as sesion:
        indice, arbol = await _indice(sesion)
    asunto = str(asunto or "")[:2000]
    filas, tema = ordenar(indice, asunto, lugares_en(asunto, _nombres_de_lugar()))
    entidad = entidad_con_datos(institucion_id, arbol, indice.entidades)
    suyas, otras = repartir(filas, entidad, institucion_id)
    inst = arbol.get(entidad or institucion_id or 0)
    estado = ("sin_tema" if not tema else "sin_destinatario" if inst is None else "sin_datos" if entidad is None
              else "con_funcion" if suyas else "sin_funcion")
    return {"estado": estado, "destinatario": {k: inst[k] for k in ("id", "nombre", "siglas")} if inst else None,
            "suyas": [_fila(f, arbol) for f in suyas], "otras": [_fila(f, arbol) for f in otras],
            "entidades": len(indice.entidades)}


CONOCIMIENTO_V1 = Superficie("conocimiento.v1", {
    "quien_ve": lambda: _quien_ve,
    # Los PEI y los PESEM, armados con los hechos de cada órgano (2026-12-27, servicios/conocimiento/planes.py).
    "planes": lambda: planes._planes, "plan": lambda: planes._plan, "buscar_planes": lambda: planes._buscar})
