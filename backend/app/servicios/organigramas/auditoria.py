"""backend/app/servicios/organigramas/auditoria.py — la revisión de un organigrama con reglas generales (2026-12-24): qué dice mal,
qué tan grave es, con qué sustento y cómo se corrige. Puro. No corrige nada ni declara correcto lo que no pudo cotejar:
sin un documento oficial contra el cual mirar, el organigrama queda «sin verificar»."""
from __future__ import annotations

import re
from collections import Counter
from collections.abc import Callable
from dataclasses import asdict, dataclass, field

from app.servicios.conocimiento import estructura as est
from app.servicios.conocimiento import vocabulario as voc
from app.servicios.organigramas import criterios as cri

GRAVEDADES = ("grave", "media", "leve")      # grave = cambia el significado; media = lo vuelve dudoso; leve = le falta un dato
ESTADOS = {"verificado": "Verificado", "parcial": "Parcialmente verificado", "sin_verificar": "Sin verificar",
           "construccion": "En construcción"}
_VACIAS = frozenset("de del la las el los y en para".split())


@dataclass(frozen=True)
class Hallazgo:
    regla: str
    gravedad: str
    institucion_id: int
    nombre: str
    dice: str
    sustento: str
    correccion: str
    donde: str = "dato"           # dato = se corrige en el Directorio; dibujo = se corrige en el motor


@dataclass
class Revision:
    raiz_id: int
    nombre: str
    organos: int
    estado: str
    por_que: str
    con_cita: int                 # órganos cuya dependencia tiene una cita literal
    hallazgos: list[Hallazgo] = field(default_factory=list)

    def como_dict(self) -> dict:
        return {**asdict(self), "cuenta": dict(Counter(h.gravedad for h in self.hallazgos))}


def _es_entidad(n: dict) -> bool:
    return cri.es_entidad(n)


def _depende(hechos: list[dict]) -> dict[int, list[dict]]:
    salida: dict[int, list[dict]] = {}
    for h in hechos:
        if (h.get("datos") or {}).get("tipo") == "depende_de" and h.get("destino_id"):
            salida.setdefault(h["institucion_id"], []).append(h)
    return salida


def _clase_de_dependencia(h: dict) -> str:
    """`administrativa`, `funcional` o «» (la dependencia a secas): lo que dice el texto de la relación."""
    # La condición es lo que se anotó de ESTA relación; el texto del artículo suele nombrar las dos dependencias.
    condicion = (h.get("datos") or {}).get("condicion")
    t = voc.normal(condicion or " ".join(str(x or "") for x in (h.get("texto"), h.get("titulo"))))
    funcional = bool(re.search(r"\b(funcional|tecnic\w*|normativ\w*)", t))
    administrativa = bool(re.search(r"\b(administrativ\w*|jerarquic\w*|presupuest\w*)", t))
    return "" if funcional == administrativa else "funcional" if funcional else "administrativa"


def _cita(h: dict) -> str:
    return h.get("cita") or "relación cargada, sin artículo"


class Mirada:
    """El árbol de una entidad con lo que hace falta para preguntarle."""

    def __init__(self, raiz: dict, filas: list[dict], hechos: list[dict]):
        self.raiz = raiz
        self.por_id = {n["id"]: n for n in filas if n.get("activo", True)}
        self.hijos: dict[int, list[dict]] = {}
        for n in self.por_id.values():
            if n.get("parent_id"):
                self.hijos.setdefault(n["parent_id"], []).append(n)
        self.hechos = hechos
        self.depende = _depende(hechos)
        self.dentro: list[dict] = []        # los órganos de la entidad, sin entrar a lo que tiene vida propia
        self.fronteras: list[dict] = []     # lo ajeno y lo adscrito que cuelga de ella
        cola, vistos = [raiz["id"]], {raiz["id"]}
        while cola:
            for h in self.hijos.get(cola.pop(0), []):
                if h["id"] in vistos:
                    continue
                vistos.add(h["id"])
                if _es_entidad(h):
                    self.fronteras.append(h)
                else:
                    self.dentro.append(h)
                    cola.append(h["id"])


def _fronteras(m: Mirada) -> list[Hallazgo]:
    salida = []
    for n in m.fronteras:
        padre = m.por_id[n["parent_id"]]
        if n.get("tipo") == "organizacion":
            salida.append(Hallazgo("ajena_dentro", "grave", n["id"], n["nombre"],
                                   f"Es una organización gremial o civil y aparece como dependencia de {padre['nombre']}.",
                                   f"{cri.LOE}, glosario: el organigrama muestra las unidades de organización de la entidad",
                                   "Sacarla del organigrama y dejarla como organización relacionada.", "dibujo"))
        elif cri.es_ajena(n):
            salida.append(Hallazgo("ajena_dentro", "grave", n["id"], n["nombre"],
                                   f"Es una entidad u oficina con vida propia y aparece como dependencia de {padre['nombre']}.",
                                   f"{cri.LOE}, glosario y art. 36", "Sacarla de la vista oficial y mostrarla en la interinstitucional.",
                                   "dibujo"))
        elif padre["id"] != m.raiz["id"]:
            salida.append(Hallazgo("adscrita_bajo_organo", "grave", n["id"], n["nombre"],
                                   f"Está adscrita y cuelga de un órgano interno, {padre['nombre']}.",
                                   f"{cri.LOE}, art. 36" + ("; Ley 29158, art. 28: la adscripción es al ministerio"
                                                             if m.raiz.get("tipo") == "ministerio" else ""),
                                   "Unirla a la entidad, en una banda aparte y sin línea jerárquica.", "dibujo"))
        cuantos = len(m.hijos.get(n["id"], []))
        if cuantos and n.get("tipo") != "organizacion":
            salida.append(Hallazgo("arrastra_otro_organigrama", "media", n["id"], n["nombre"],
                                   f"Trae sus propias dependencias ({cuantos} en el primer nivel) al organigrama de {m.raiz['nombre']}.",
                                   f"{cri.LOE}, art. 7.2: cada ROF desarrolla la estructura de su entidad",
                                   "Dibujar solo su caja, con un enlace a su propio organigrama.", "dibujo"))
    return salida


def _vinculos(m: Mirada, trazos: dict | None) -> list[Hallazgo]:
    salida = []
    for n in m.dentro:
        v = cri.vinculo(n)
        clase = n.get("categoria") or cri.clase_por_nombre(n["nombre"])
        if v in ("consultiva", "coordinacion", "control", "defensa"):
            declarado = clase in (trazos or {})
            leve = v in ("control", "defensa") and not declarado
            salida.append(Hallazgo("linea_que_no_corresponde", "media" if leve else "grave", n["id"], n["nombre"],
                                   f"Se dibuja con la línea de mando y su vínculo es otro: {cri.VINCULOS[v][0].lower()}.",
                                   "Su organigrama oficial lo dibuja aparte" if declarado else cri.CLASES[clase].sustento,
                                   "Dibujar el vínculo con su propio trazo" + (", salvo que el organigrama oficial use la línea continua."
                                                                               if leve else "."), "dibujo"))
    return salida


def _cumplida(m: Mirada, n: dict, h: dict) -> bool:
    """¿La dependencia que dice la norma ya se cumple por encima de la caja que lo sostiene? Se sube solo por dos cajas que no
    mandan por su cuenta: la que reúne a varios (el mismo artículo dice de ella y de sus miembros de quién dependen) y la
    cabeza del propio destino, cuando este no es un órgano de dirección sino una dependencia con su dirección dentro."""
    destino = m.por_id.get(h["destino_id"])
    caja, vistos = m.por_id.get(n["parent_id"]), {n["id"]}
    while destino and caja and caja["id"] not in vistos:
        if caja["id"] == destino["id"]:
            return True
        vistos.add(caja["id"])
        reune = h.get("cita") and any(x["destino_id"] == destino["id"] and x.get("cita") == h["cita"] for x in m.depende.get(caja["id"], []))
        cabeza = (caja.get("categoria") == "alta_direccion" and caja["parent_id"] == destino["id"]
                  and destino.get("categoria") != "alta_direccion")
        if not (reune or cabeza):
            return False
        caja = m.por_id.get(caja["parent_id"])
    return False


def _dependencias(m: Mirada) -> list[Hallazgo]:
    salida = []
    for n in m.dentro:
        hs = m.depende.get(n["id"], [])
        if not hs:
            continue
        mandan = [h for h in hs if _clase_de_dependencia(h) != "funcional"]
        if cri.vinculo(n) in ("control", "defensa"):
            # Depender de la Contraloría o de la Procuraduría General es su sistema, no otra caja de la que deba colgar aquí.
            mandan = [h for h in mandan if h["destino_id"] in m.por_id and (h["destino_id"] == m.raiz["id"] or m.por_id[h["destino_id"]] in m.dentro)]
        destinos = {h["destino_id"] for h in mandan}
        padre = m.por_id[n["parent_id"]]
        firme = [h for h in mandan if h.get("calidad") == "extraido"]
        if destinos and n["parent_id"] not in destinos:
            h = (firme or mandan)[0]
            if h["destino_id"] == m.raiz["id"]:
                salida.append(Hallazgo("depende_de_la_entidad", "leve", n["id"], n["nombre"],
                                       f"Cuelga de {padre['nombre']} y su norma dice que depende de la entidad, sin nombrar al órgano.",
                                       _cita(h), "Confirmar con el organigrama oficial de qué caja sale."))
                destinos = set()
        if destinos and n["parent_id"] not in destinos and not any(_cumplida(m, n, x) for x in firme or mandan):
            otro = (m.por_id.get(h["destino_id"]) or {}).get("nombre") or (h.get("datos") or {}).get("destino") or "otro órgano"
            salida.append(Hallazgo("depende_de_otro", "grave" if firme else "media", n["id"], n["nombre"],
                                   f"Cuelga de {padre['nombre']} y su norma dice que depende de {otro}.", _cita(h),
                                   f"Revisar el artículo y, si se confirma, moverlo bajo {otro}."))
        otras = [h for h in hs if h["destino_id"] not in (n["parent_id"], m.raiz["id"])]
        if otras and len({h["destino_id"] for h in hs}) > 1:
            salida.append(Hallazgo("doble_dependencia_oculta", "grave", n["id"], n["nombre"],
                                   "Su norma le da más de una dependencia y el dibujo muestra una sola.",
                                   "; ".join(sorted({_cita(h) for h in hs})), "Mostrar la segunda con su propio trazo.", "dibujo"))
    for h in m.hechos:
        n = m.por_id.get(h["institucion_id"])
        d = h.get("datos") or {}
        if n in m.dentro and d.get("tipo") == "otro" and d.get("condicion") and _clase_de_dependencia(h) == "funcional":
            salida.append(Hallazgo("doble_dependencia_oculta", "grave", n["id"], n["nombre"],
                                   f"Depende también, en lo técnico y normativo, de {d.get('destino') or 'otra entidad'}, y el dibujo no lo dice.",
                                   _cita(h), "Mostrarla con el trazo de la dependencia técnica.", "dibujo"))
    return salida


def _de_la_foto(foto: dict | None) -> tuple[set[tuple[str, str]], Counter]:
    """Lo que el documento cargado ya responde: qué clase da a cada nombre y cuántos órganos se llaman igual."""
    nodos = (foto or {}).get("nodos") or []
    return ({(voc.normal(x.get("nombre") or ""), x.get("categoria") or "") for x in nodos},
            Counter(_clave(x.get("nombre") or "") for x in nodos))


def _clases(m: Mirada, foto: dict | None = None) -> list[Hallazgo]:
    salida = []
    dichas, _ = _de_la_foto(foto)
    for n in m.dentro:
        clase, nombre = n.get("categoria") or "", n["nombre"]
        sugerida = cri.clase_por_nombre(nombre)
        padre = m.por_id[n["parent_id"]]
        if not clase and (cri.no_se_grafica(nombre) or cri.punto_de_atencion(n)):
            pass            # una unidad funcional o un punto de atención no es órgano ni unidad orgánica: no le falta clase
        elif not clase:
            salida.append(Hallazgo("sin_clase", "media", n["id"], nombre, "No dice qué clase de órgano es.", f"{cri.LOE}, art. 9 a 15",
                                   f"Ponerle «{cri.CLASES[sugerida].etiqueta}», previa lectura del ROF." if sugerida
                                   else "Tomarla del ROF."))
        elif clase not in cri.CLASES:
            salida.append(Hallazgo("clase_desconocida", "media", n["id"], nombre, f"Su clase, «{clase}», no existe en el sistema.",
                                   f"{cri.LOE}, art. 9 a 15", "Elegir una clase del catálogo."))
        elif (voc.normal(nombre), clase) in dichas and not (clase == "organo_defensa" and not sugerida):
            pass            # su nombre haría dudar, y su reglamento ya dice que es de esa clase
        elif sugerida and not cri.equivalen(clase, sugerida) and clase not in ("unidad_organica", "organo_desconcentrado"):
            salida.append(Hallazgo("clase_dudosa", "media", n["id"], nombre,
                                   f"Está como «{cri.CLASES[clase].etiqueta}» y por su nombre suele ser «{cri.CLASES[sugerida].etiqueta}».",
                                   cri.CLASES[sugerida].sustento, "Comprobarlo en el ROF, que es el que decide."))
        elif clase == "organo_defensa" and not sugerida:
            salida.append(Hallazgo("clase_dudosa", "media", n["id"], nombre,
                                   "Está como órgano de defensa jurídica y no es una procuraduría pública.", cri.CLASES[clase].sustento,
                                   "Comprobarlo en el ROF: una defensoría atiende a los usuarios, no defiende al Estado en juicio. Si la "
                                   "llama «órgano especializado», esa es su clase."))
        if clase in cri.CLASES and cri.CLASES[clase].nivel in (1, 2) and padre.get("categoria") == "unidad_organica":
            salida.append(Hallazgo("nivel_incoherente", "grave", n["id"], nombre,
                                   f"Es un órgano y cuelga de una unidad orgánica, {padre['nombre']}.", f"{cri.LOE}, art. 9",
                                   "Revisar en el ROF su clase o su dependencia."))
        if cri.persona_propia(nombre) and clase != "adscrito":
            # Lo dice el nombre, no un documento: alcanza para dudar, no para afirmar que está mal.
            salida.append(Hallazgo("persona_propia_dentro", "media", n["id"], nombre,
                                   "Por su nombre suele tener persona jurídica propia y aparece como órgano de la entidad.", f"{cri.LOE}, art. 14 y 36",
                                   "Leer su reglamento o su norma de creación: si la tiene, pasarlo a una banda aparte; si no, dar por buena esta observación."))
        que = cri.no_se_grafica(nombre)
        if que:
            salida.append(Hallazgo("no_se_grafica", "leve", n["id"], nombre, f"Es {que[0]}, que la pauta recomienda no graficar.", que[1],
                                   "Ocultarla de la vista oficial, salvo que el organigrama aprobado la dibuje.", "dibujo"))
    return salida


def _clave(nombre: str) -> tuple[str, ...]:
    """Las palabras que pesan, sin orden ni plurales: «Oficina de Tesorería» y «Oficina Tesorería» son la misma."""
    return tuple(sorted({voc.raiz(p) for p in voc.normal(nombre).split() if p not in _VACIAS}))


def _duplicados(m: Mirada, foto: dict | None = None) -> list[Hallazgo]:
    """Dos fichas del mismo órgano: hermanas, o en cualquier rama si una se añadió a mano. Dos «Dirección de Normatividad»
    de una carga, cada una en su dirección general, son dos órganos; y si el documento nombra tantos como fichas hay, también
    (la Comisión de Justicia de cada cámara)."""
    _, cuantos = _de_la_foto(foto)
    grupos: dict[tuple, list[dict]] = {}
    for n in m.dentro:
        grupos.setdefault(_clave(n["nombre"]), []).append(n)
    salida = []
    for iguales in grupos.values():
        if len({n["parent_id"] for n in iguales}) == len(iguales) <= cuantos[_clave(iguales[0]["nombre"])]:
            continue
        a, *otros = sorted(iguales, key=lambda n: (n.get("origen") == "manual", n["id"]))
        for b in otros:
            if b["parent_id"] == a["parent_id"] or "manual" in (a.get("origen"), b.get("origen")):
                salida.append(Hallazgo("duplicado", "media", b["id"], b["nombre"],
                                       f"Parece el mismo órgano que «{a['nombre']}» (n.º {a['id']}).", "Comparación de nombres",
                                       "Confirmar y unir las dos fichas."))
    return salida


def _mezcla(m: Mirada) -> list[Hallazgo]:
    normas = Counter(voc.normal(n.get("norma") or "") for n in m.dentro if n.get("norma"))
    if not normas:
        return []
    propia = voc.normal(m.raiz.get("norma") or "") or normas.most_common(1)[0][0]
    salida = []
    for n in m.dentro:
        suya, padre = voc.normal(n.get("norma") or ""), m.por_id[n["parent_id"]]
        if suya and suya != propia and voc.normal(padre.get("norma") or "") != suya:
            salida.append(Hallazgo("otra_norma", "leve", n["id"], n["nombre"],
                                   f"Viene de otra norma ({n['norma']}) y se dibuja como parte del mismo organigrama.",
                                   f"{cri.LOE}, art. 7.2", "Marcar en el dibujo de qué norma sale esa rama.", "dibujo"))
    a_mano = [n for n in m.dentro if (n.get("origen") or "organigrama") == "manual"]
    salida += [Hallazgo("anadido_a_mano", "media", n["id"], n["nombre"],
                        "Se añadió a mano y no consta en ningún organigrama cargado.", "Sin documento",
                        "Buscar su norma; hasta entonces, fuera de la vista oficial.")
               for n in a_mano if not n.get("norma") and n["id"] not in m.depende and not cri.punto_de_atencion(n)]
    return salida


def _con_manual_propio(m: Mirada, inst_id: int | None) -> bool:
    """Un programa o proyecto cuya dependencia sale de un documento, y lo que cuelga de él: los crea su propia norma y los
    desarrolla su manual de operaciones, así que no constar en el ROF de la entidad no es una omisión (LOE, art. 17 y 18)."""
    n, vistos = m.por_id.get(inst_id), set()
    while n and n["id"] not in vistos:
        if n.get("categoria") in ("programa", "proyecto") and any(
                h["institucion_id"] == n["id"] and h.get("calidad") == "extraido" and (h.get("datos") or {}).get("tipo") == "depende_de"
                for h in m.hechos):
            return True
        vistos.add(n["id"])
        n = m.por_id.get(n["parent_id"])
    return False


def _omisiones(m: Mirada, filas: list[dict], foto: dict | None) -> list[Hallazgo]:
    if not foto:
        return []
    nodos = foto["nodos"]
    viva = est.foto_del_arbol(m.raiz["id"], filas, est.reconocidos(m.raiz["id"], filas, nodos))
    c = est.apartar_sin_desarrollar(est.apartar_adscritos(est.comparar(viva, nodos), nodos), viva, nodos)
    donde = foto.get("etiqueta") or "la estructura cargada"
    faltan = [Hallazgo("omitido", "grave", m.raiz["id"], a["nombre"], f"Está en {donde} y falta en el organigrama.", donde,
                       "Crearlo bajo " + (a["bajo"] or "la entidad") + ".") for a in c["altas"]]
    sobran = [Hallazgo("no_consta", "media", b["institucion_id"], b["nombre"], f"Está en el organigrama y no en {donde}.", donde,
                       "Confirmar si se suprimió o si lo creó otra norma.") for b in c["bajas"] if not _con_manual_propio(m, b["institucion_id"])]
    movidos = [Hallazgo("depende_de_otro", "grave", x["institucion_id"], x["nombre"],
                        f"Cuelga de {x['de'] or 'la entidad'} y en {donde} depende de {x['a'] or 'la entidad'}.", donde,
                        f"Moverlo bajo {x['a'] or 'la entidad'}.") for x in c["movidos"]]
    return faltan + sobran + movidos


def _estado(m: Mirada, foto: dict | None, cotejo: dict | None, hallazgos: list[Hallazgo]) -> tuple[str, str]:
    """El estado sale de contra qué se miró. «Verificado» lo da una persona que cotejó con el oficial, nunca el sistema
    solo: que el árbol coincida con la estructura que se cargó dice que se guardó bien, no que se leyó bien. Y vale
    mientras el dibujo siga siendo el que esa persona vio."""
    if not m.dentro:
        return "construccion", "Todavía no tiene órganos cargados."
    if cotejo:
        cambios = cotejo.get("cambios", 0)
        falta = ("cambió después" if cambios else
                 "con diferencias graves por resolver" if any(h.gravedad == "grave" and h.donde == "dato" for h in hallazgos) else
                 "en parte" if not cotejo.get("completo") else
                 "por un asistente; falta que lo confirme una persona" if cotejo.get("asistido") else "")
        return ("parcial" if falta else "verificado"), f"Cotejado con {cotejo['documento']}" + (f", {falta}." if falta else ".")
    if foto:
        return "parcial", f"Se puede comparar con la estructura cargada de {foto.get('etiqueta') or 'su norma'}; falta el cotejo de una persona."
    if any(n.get("norma") for n in m.dentro):
        return "sin_verificar", "Nombra su norma y nadie lo ha cotejado con ella dentro del sistema."
    return "construccion", "No dice de qué documento salió."


# Las reglas que preguntan de quién cuelga un órgano o si debe salir: lo que declara el organigrama oficial las responde.
_DE_SU_LUGAR = frozenset(("no_consta", "depende_de_otro", "depende_de_la_entidad", "doble_dependencia_oculta", "no_se_grafica"))


def revisar(raiz: dict, filas: list[dict], hechos: list[dict] = (), foto: dict | None = None, *, trazos: dict | None = None,
            cotejo: dict | None = None, arbol: list[dict] | None = None, declarados: set[int] = frozenset(),
            observadas: list[dict] = (), aceptada: Callable[[Hallazgo], bool] = lambda h: False) -> Revision:
    """La revisión de una entidad. `filas` son las instituciones del Directorio; `hechos`, las relaciones vigentes; `foto`,
    la última estructura tomada de un documento; `trazos`, cómo une cada clase su organigrama oficial (continua | discontinua);
    `cotejo`, contra qué documento se miró: `{documento, completo, asistido, cambios}`; `observadas`, lo que anotó una persona;
    `arbol`, las filas puestas como las dibuja el oficial, y `declarados`, los órganos cuyo lugar dice él: de esos no se duda;
    `aceptada`, si alguien ya dio por buena una observación (se lista, pero no pesa en el estado)."""
    m = Mirada(raiz, filas if arbol is None else arbol, list(hechos))
    hs = (_fronteras(m) + _vinculos(m, trazos) + _dependencias(m) + _clases(m, foto) + _duplicados(m, foto) + _mezcla(m)
          + _omisiones(m, filas, foto))
    hs = [h for h in hs if h.institucion_id not in declarados or h.regla not in _DE_SU_LUGAR] + [Hallazgo(**h) for h in observadas]
    unicos = {(h.regla, h.institucion_id, h.nombre): h for h in reversed(hs)}
    hs = sorted(unicos.values(), key=lambda h: (GRAVEDADES.index(h.gravedad), h.regla, h.nombre))
    estado, por_que = _estado(m, foto, cotejo, [h for h in hs if not aceptada(h)])
    return Revision(raiz["id"], raiz["nombre"], len(m.dentro), estado, por_que, sum(1 for n in m.dentro if n["id"] in m.depende), hs)


def entidades(filas: list[dict]) -> list[dict]:
    """Las que tienen organigrama que revisar: las raíces y las entidades con vida propia que tienen órganos."""
    vivas = {n["id"]: n for n in filas if n.get("activo", True)}
    con_hijos = {n["parent_id"] for n in vivas.values() if n.get("parent_id")}
    return [n for i, n in vivas.items() if i in con_hijos and (n.get("parent_id") not in vivas or _es_entidad(n))]
