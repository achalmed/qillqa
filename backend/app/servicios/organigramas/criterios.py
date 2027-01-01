"""backend/app/servicios/organigramas/criterios.py — los criterios técnicos y jurídicos de un organigrama del Estado (2026-12-24): la
clase de cada órgano, su nivel, dónde se dibuja y qué lo une a su superior. Puro. Lo usan la auditoría y el dibujo, para
que lo que se revisa sea lo que se pinta.

Dos fuentes mandan: el D.S. 054-2018-PCM (con sus cambios de 2018 y 2021), que obliga, y los Lineamientos 02-2020-SGP,
que recomiendan. Donde un organigrama oficial usa otra convención, manda la suya y entra como dato, no aquí."""
from __future__ import annotations

import re
from dataclasses import dataclass

from app.servicios.conocimiento import vocabulario as voc

LOE = "D.S. 054-2018-PCM"
LIN = "Lineamientos 02-2020-SGP"

# Qué une a dos cajas → (cómo se lee, el trazo con que se recomienda dibujarlo)
VINCULOS = {
    "jerarquica": ("Depende jerárquicamente", "continua"),
    "control": ("Control gubernamental, sin subordinación", "discontinua"),
    "defensa": ("Defensa jurídica del Estado", "discontinua"),
    "consultiva": ("Consulta, sin línea de autoridad", "discontinua"),
    "coordinacion": ("Coordinación", "discontinua"),
    "funcional": ("Dependencia técnica o normativa", "discontinua"),
    "adscripcion": ("Adscripción, sin subordinación", "separada"),
    "ajena": ("No es parte de la entidad", "ninguna"),
}


@dataclass(frozen=True)
class Clase:
    etiqueta: str
    nivel: int          # el primer nivel que admite: 1 órgano de alta dirección … 3 unidad orgánica; 0 = no fija nivel
    lugar: str          # arriba | izquierda | derecha | abajo | aparte
    vinculo: str
    sustento: str


CLASES = {
    "alta_direccion": Clase("Alta dirección", 1, "eje", "jerarquica", f"{LOE}, art. 10"),
    "organo_control": Clase("Órgano de control institucional", 1, "arriba", "control",
                            f"{LOE}, art. 11; {LIN}, p. 28 y 72"),
    "organo_defensa": Clase("Órgano de defensa jurídica", 1, "arriba", "defensa",
                            f"{LOE}, art. 11; D. Leg. 1326, art. 24; {LIN}, p. 29"),
    "organo_resolutivo": Clase("Órgano resolutivo", 1, "arriba", "jerarquica", f"{LOE}, art. 15"),
    # La norma general no la nombra: es la clase de los órganos que el ROF llama así (MININTER, art. 145; MEF, art. 44).
    "organo_especializado": Clase("Órgano especializado", 1, "arriba", "jerarquica", "El ROF de la entidad, que lo llama así"),
    "organo_consultivo": Clase("Órgano consultivo", 1, "arriba", "consultiva", f"{LOE}, art. 15; {LIN}, p. 72"),
    "organo_coordinacion": Clase("Órgano de coordinación", 1, "arriba", "coordinacion", f"{LIN}, p. 30"),
    "comision": Clase("Comisión, consejo o comité", 0, "arriba", "coordinacion", f"{LIN}, p. 30 y 73"),
    "organo_apoyo": Clase("Órgano de apoyo", 2, "izquierda", "jerarquica", f"{LOE}, art. 12; {LIN}, p. 41"),
    "organo_asesoramiento": Clase("Órgano de asesoramiento", 2, "derecha", "jerarquica", f"{LOE}, art. 12; {LIN}, p. 41"),
    "organo_linea": Clase("Órgano de línea", 2, "abajo", "jerarquica", f"{LOE}, art. 13"),
    "organo_desconcentrado": Clase("Órgano desconcentrado", 0, "abajo", "jerarquica", f"{LOE}, art. 14"),
    "unidad_organica": Clase("Unidad orgánica", 3, "abajo", "jerarquica", f"{LOE}, art. 9"),
    "programa": Clase("Programa", 0, "aparte", "jerarquica", f"{LOE}, art. 17; {LIN}, p. 72"),
    "proyecto": Clase("Proyecto especial", 0, "aparte", "jerarquica", f"{LOE}, art. 18; {LIN}, p. 72"),
    "adscrito": Clase("Organismo adscrito", 0, "aparte", "adscripcion", f"{LOE}, art. 36"),
}

# Los tipos del Directorio que son entidades con vida propia o ni siquiera son del Estado.
AJENOS = frozenset(("ministerio", "municipalidad", "region", "poder", "autonomo", "regulador", "universidad", "empresa",
                    "organismo", "organizacion"))
# Cómo se llama una oficina o unidad de alguien: nunca tiene vida propia, diga lo que diga el tipo de su ficha.
_OFICINA = (r"\b(agencia|sede|oficina|unidad|jefatura|intendencia|prefectura|brigada|comando|red asistencial|estacion experimental"
            r"|distrito fiscal|fiscalia|corte superior|macro region|administracion local|centro (emergencia|de atencion)|cedif"
            r"|direccion (desconcentrada|ejecutiva|regional|zonal))\b")

# Cómo se llama un órgano → la clase que le corresponde, solo donde el nombre no deja duda.
_POR_NOMBRE = (
    (r"^(organo|oficina) de (control institucional|auditoria interna)\b|^organo regional de control", "organo_control"),
    (r"^procuraduria\b|^(organo|oficina) de defensa (juridica|judicial)\b", "organo_defensa"),
    (r"^consejos? de coordinacion (local|regional)|^junta de delegados", "organo_coordinacion"),
    (r"^consejos? consultivos?\b|^comite consultivo\b", "organo_consultivo"),
    (r"^(oficina|gerencia|direccion)( general| regional| nacional| sub regional)* de (asesoria (juridica|legal)|planeamiento|planificacion)",
     "organo_asesoramiento"),
    (r"^(oficina|gerencia|direccion)( general| regional)* de (administracion( y finanzas)?$|(gestion de )?recursos humanos\b"
     r"|tecnologias? de (la )?informacion\b)", "organo_apoyo"),
)
# Las clases que dicen lo mismo a estos efectos: un consejo de coordinación guardado como comisión no es un error.
_EQUIVALEN = ({"organo_coordinacion", "organo_consultivo", "comision"},)

# Lo que la pauta pide no graficar (p. 71 a 73 y D.S. 064-2021-PCM, décima disposición): qué patrón y qué es.
_NO_SE_GRAFICA = (
    (r"^gabinete de asesores|^asesores\b", "un gabinete de asesores, que no es órgano", f"{LOE}, art. 10.4; {LIN}, p. 73"),
    (r"^unidad funcional\b", "una unidad funcional", "D.S. 064-2021-PCM, Décima Disposición Complementaria Final"),
    (r"^(equipo|grupo) (de trabajo|funcional|tecnico)\b", "un equipo o grupo de trabajo", f"{LIN}, p. 73"),
    (r"^comites? |^comision(es)? (de|multisectorial)", "una comisión o un comité", f"{LIN}, p. 73"),
)

# Cómo se llama un local donde se presta un servicio: tiene puerta, horario y responsable, y ningún reglamento lo cuenta entre
# los órganos (los módulos del Centro MAC, los Centros Emergencia Mujer, las bibliotecas de la Biblioteca Nacional).
_PUNTO = (r"^centro (de )?emergencia mujer\b|\bmodulo (de atencion|del centro)\b|\bcentro (mac|de mejor atencion)\b|\bagencia de atencion\b"
          r"|\bcentro de (atencion|servicios)\b|\bconectamef [a-z]|^(gran )?biblioteca (publica|intercultural)\b|^estacion de biblioteca\b")

# Nombres de entidades municipales y regionales que suelen tener persona jurídica propia.
_PERSONA_PROPIA = r"^seda\b|^sat\b|^servicio de administracion tributaria|^instituto (vial|de vialidad)|\bbeneficencia\b" \
                  r"|^caja municipal|\bs a c?\b$|^empresa "


def clase_por_nombre(nombre: str) -> str:
    n = voc.normal(nombre)
    return next((c for patron, c in _POR_NOMBRE if re.search(patron, n)), "")


def equivalen(a: str, b: str) -> bool:
    return a == b or any(a in g and b in g for g in _EQUIVALEN)


def no_se_grafica(nombre: str) -> tuple[str, str] | None:
    n = voc.normal(nombre)
    return next(((que, sustento) for patron, que, sustento in _NO_SE_GRAFICA if re.search(patron, n)), None)


def punto_de_atencion(nodo: dict) -> bool:
    """¿Es un local que atiende al público, no un órgano? Manda el documento: con clase, con norma o venido de un organigrama
    cargado, es lo que su reglamento diga."""
    return (not nodo.get("categoria") and not nodo.get("norma") and nodo.get("origen") != "organigrama"
            and bool(re.search(_PUNTO, voc.normal(nodo.get("nombre") or ""))))


def persona_propia(nombre: str) -> bool:
    return bool(re.search(_PERSONA_PROPIA, voc.normal(nombre)))


def es_oficina(nodo: dict) -> bool:
    """¿Su nombre dice que es una oficina o unidad de otra? («OSIPTEL, Oficina Desconcentrada de Ayacucho»)."""
    return nodo.get("tipo") in ("organismo", "empresa") and bool(re.search(_OFICINA, voc.normal(nodo.get("nombre") or "")))


def es_entidad(nodo: dict) -> bool:
    """¿Es una entidad distinta de aquella de la que cuelga en el Directorio, adscrita o ajena?"""
    clase = nodo.get("categoria") or ""
    # La clase declarada manda sobre el tipo: un programa, una cámara o un desconcentrado es parte aunque su ficha diga
    # «organismo» o «poder».
    return clase == "adscrito" or (clase not in CLASES and (nodo.get("tipo") or "") in AJENOS)


def es_ajena(nodo: dict) -> bool:
    """¿Tiene vida propia y solo está colgada de otra en el Directorio? Un organismo adscrito no es ajeno: se adscribe."""
    return es_entidad(nodo) and nodo.get("categoria") != "adscrito" and nodo.get("origen") != "organigrama"


def vinculo(nodo: dict) -> str:
    """Qué une al órgano con el que tiene encima, por lo que es. Cómo lo DIBUJA su organigrama oficial es otro dato (el
    trazo): una línea continua no vuelve subordinado al órgano de control."""
    if es_ajena(nodo):
        return "ajena"
    clase = nodo.get("categoria") or clase_por_nombre(nodo.get("nombre") or "")
    return CLASES[clase].vinculo if clase in CLASES else "jerarquica"
