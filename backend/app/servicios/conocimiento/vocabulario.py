"""servicios/conocimiento/vocabulario.py — las palabras del conocimiento institucional: las clases de un hecho, cómo
se agrupan en la ficha, las calidades de un dato y los tipos de fuente y de relación. Puro."""
from __future__ import annotations

import re
import unicodedata
from collections.abc import Mapping
from functools import lru_cache

# clase → (grupo de la ficha, etiqueta, si hay una sola por órgano)
CLASES: dict[str, tuple[str, str, bool]] = {
    "naturaleza": ("identidad", "Naturaleza", True),
    "finalidad": ("identidad", "Finalidad", True),
    "mision": ("identidad", "Misión", True),
    "vision": ("identidad", "Visión", True),
    "ambito": ("identidad", "Ámbito", False),
    "objetivo": ("identidad", "Objetivos", False),
    "funcion": ("funciones", "Funciones", False),
    "competencia": ("funciones", "Competencias", False),
    "atribucion": ("funciones", "Atribuciones y facultades", False),
    "sistema": ("funciones", "Sistemas administrativos y funcionales", False),
    "servicio": ("procedimientos", "Servicios", False),
    "procedimiento": ("procedimientos", "Procedimientos administrativos", False),
    "proceso": ("procedimientos", "Procesos", False),
    "documento": ("procedimientos", "Documentos que emite o aprueba", False),
    "norma": ("normas", "Base legal", False),
    "relacion": ("relaciones", "Relaciones", False),
    "presupuesto": ("recursos", "Presupuesto", False),
    "personal": ("recursos", "Personal", False),
    "meta": ("recursos", "Metas", False),
    "indicador": ("recursos", "Indicadores", False),
    "hito": ("historia", "Hitos", False),
}

GRUPOS = ["identidad", "funciones", "normas", "procedimientos", "relaciones", "recursos", "historia"]

CALIDADES = {"extraido": "Extraído de la fuente", "inferido": "Inferido", "por_verificar": "Por verificar"}

TIPOS_FUENTE = {
    "rof": "Reglamento de Organización y Funciones", "mop": "Manual de Operaciones",
    "mof": "Manual de Organización y Funciones", "ley": "Ley de creación u organización", "reglamento": "Reglamento",
    "tupa": "Texto Único de Procedimientos Administrativos", "pei": "Plan Estratégico Institucional",
    "poi": "Plan Operativo Institucional", "pesem": "Plan Estratégico Sectorial Multianual",
    "cap": "Cuadro para Asignación de Personal", "cpe": "Cuadro de Puestos de la Entidad",
    "pap": "Presupuesto Analítico de Personal", "mcc": "Manual de Clasificador de Cargos",
    "mpp": "Manual de Perfiles de Puestos", "mapro": "Manual de procedimientos y mapa de procesos",
    "memoria": "Memoria o informe de gestión", "presupuesto": "Documento presupuestario",
    # Los demás de la matriz de documentos de gestión (2026-12-25, servicios/conocimiento/matriz.py): mismas claves.
    "mapa_procesos": "Mapa de procesos", "tusne": "Texto Único de Servicios No Exclusivos", "carta_servicios": "Carta de servicios",
    "pdrc": "Plan de Desarrollo Regional Concertado", "pdlc": "Plan de Desarrollo Local Concertado", "politica_nacional": "Política nacional",
    "pmi": "Programa Multianual de Inversiones", "pac": "Plan Anual de Contrataciones", "cmn": "Cuadro Multianual de Necesidades",
    "estados_financieros": "Estados financieros", "rendicion": "Rendición de cuentas del titular", "pgd": "Plan de Gobierno Digital",
    "pdp": "Plan de Desarrollo de las Personas", "ris": "Reglamento interno de servidores o de trabajo", "integridad": "Programa de integridad",
    "control_interno": "Sistema de Control Interno", "participativo": "Presupuesto participativo", "audiencias": "Audiencias públicas de rendición de cuentas",
    "plan_empresa": "Plan estratégico y operativo de empresa", "buen_gobierno_eps": "Código de Buen Gobierno Corporativo", "pmo": "Plan Maestro Optimizado",
    "plan_urbano": "Plan de desarrollo urbano o acondicionamiento territorial", "otro": "Otro documento oficial",
}

# tipo de relación → cómo se lee desde el órgano
RELACIONES = {
    "depende_de": "depende de", "coordina_con": "coordina con", "supervisa": "supervisa a", "regula": "regula a",
    "fiscaliza": "fiscaliza a", "rectoria": "ejerce rectoría sobre", "adscrito": "tiene adscrito a",
    "vinculada": "está vinculada con", "integra": "integra", "preside": "preside", "asesora": "asesora a",
    "apoya": "apoya a", "delega": "delega en", "transfiere": "transfirió funciones a", "otro": "se relaciona con",
}


def tiene_adscrita(origen: Mapping, destino: Mapping) -> bool:
    """¿`origen` tiene adscrita a `destino`, o es al revés? La norma lo dice de los dos lados (el ROF del ministerio nombra a sus
    organismos y el de cada organismo, a su ministerio) y el dato solo guarda «adscrito»: lo dice quién habla (2026-12-27)."""
    if origen.get("tipo") == "ministerio":
        return True
    if destino.get("tipo") == "ministerio" or normal(destino.get("nombre") or "").startswith(("ministerio", "presidencia del consejo de ministros")):
        return False
    if origen.get("id") and destino.get("parent_id") == origen["id"]:
        return True
    return destino.get("categoria") == "adscrito" and origen.get("categoria") != "adscrito"


def lo_integra(datos: Mapping, destino: Mapping) -> bool:
    """¿Es el destino quien integra al origen? El reglamento de un consejo nombra a sus miembros: la carga lo marca con
    `sentido: la integra`. Sin la marca se sabe si el destino es un ministerio, porque nadie «integra» un ministerio."""
    return datos.get("sentido") == "la integra" or (datos.get("tipo") == "integra" and destino.get("tipo") == "ministerio")


def leer_relacion(datos: Mapping, origen: Mapping, destino: Mapping) -> str:
    """La relación, leída desde quien la declara: «tiene adscrito a», «coordina con». Vacía si el tipo no se conoce."""
    tipo = datos.get("tipo") or ""
    if tipo == "integra" and lo_integra(datos, destino):
        return "tiene como integrante a"
    if tipo == "adscrito" and not tiene_adscrita(origen, destino):
        return "es entidad adscrita a"
    return RELACIONES.get(tipo, "")

SINONIMOS_CLASE = {
    "funciones": "funcion", "función": "funcion", "competencias": "competencia", "atribuciones": "atribucion",
    "atribución": "atribucion", "facultad": "atribucion", "misión": "mision", "visión": "vision", "ámbito": "ambito",
    "objetivos": "objetivo", "base_legal": "norma", "normas": "norma", "relaciones": "relacion", "relación": "relacion",
    "servicios": "servicio", "procedimientos": "procedimiento", "procesos": "proceso", "sistemas": "sistema",
    "rectoria": "sistema", "metas": "meta", "indicadores": "indicador", "hitos": "hito", "documentos": "documento",
}
SINONIMOS_CALIDAD = {
    "extraído": "extraido", "extraida": "extraido", "literal": "extraido", "fuente": "extraido", "oficial": "extraido",
    "inferida": "inferido", "inferencia": "inferido", "analisis": "inferido", "pendiente": "por_verificar",
    "por verificar": "por_verificar", "verificar": "por_verificar", "duda": "por_verificar",
}


def normal(texto: str) -> str:
    """minúsculas, sin tildes ni signos, espacios simples."""
    return _normal(str(texto or ""))


@lru_cache(maxsize=20_000)
def _normal(texto: str) -> str:
    # Revisar todos los organigramas pregunta más de 70 000 veces por los mismos miles de nombres.
    sin = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode()
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9 ]", " ", sin.lower())).strip()


def clase_de(valor: str) -> str:
    v = str(valor or "").strip().lower().replace(" ", "_")
    v = SINONIMOS_CLASE.get(v, v)
    return v if v in CLASES else ""


def calidad_de(valor: str) -> str:
    v = str(valor or "").strip().lower()
    v = SINONIMOS_CALIDAD.get(v, v.replace(" ", "_"))
    return v if v in CALIDADES else ""


def grupo_de(clase: str) -> str:
    return CLASES.get(clase, ("identidad", "", False))[0]


def unica(clase: str) -> bool:
    return CLASES.get(clase, ("", "", False))[2]


# Cómo dice el reglamento lo que la gente busca con otra palabra. La clave es el comienzo de lo buscado; el valor, los
# comienzos que también sirven. Va en un solo sentido: quien busca «inspección» quiere también lo que «fiscaliza», y quien
# busca «fiscalización» (tributaria, ambiental) no quiere inspecciones. «Trabajo» a secas no entra por «laboral»: traería
# cada «grupo de trabajo». Una familia nueva se añade cuando un tema real no halla lo que está cargado.
FAMILIAS: dict[str, tuple[str, ...]] = {
    "sindicat": ("sindica",),
    "sindical": ("sindica",),
    "laboral": ("sociolaboral", "del trabajo", "en el trabajo", "trabajador"),
    "inspeccion": ("inspectiv", "fiscaliza"),
    "titulacion": ("saneamiento fisico legal", "formalizacion de la propiedad", "formalizacion y titulacion"),
    "exonera": ("gasto tributario", "gastos tributarios", "beneficio tributario", "beneficios tributarios"),
    "canon": ("indice de distribucion", "indices de distribucion"),
    "carcel": ("penitenciari", "privada de libertad", "privadas de libertad", "privado de libertad", "privados de libertad",
               "privadas de su libertad", "privados de su libertad"),
    "ambulancia": ("atencion movil de urgencia", "transporte asistido"),
    # «Contratación» a secas no entra: traería la del personal.
    "compra": ("adquisici", "abastec", "contratacion de bienes", "contrataciones de bienes"),
    "adquisici": ("compra", "abastec", "contratacion de bienes", "contrataciones de bienes"),
    # EsSalud y el CENARES no dicen «medicamentos»: su norma los llama bienes o recursos estratégicos.
    "medicament": ("producto farmaceutico", "productos farmaceuticos", "bienes estrategicos", "recursos estrategicos"),
}


# Lo que se busca con varias palabras y vale solo junto: «tipo» y «cambio» sueltos traen catastro e INDECOPI, y el Banco
# Central no lo dice así, sino «mercado cambiario» (2026-12-25).
FRASES: dict[str, tuple[str, ...]] = {
    "tipo de cambio": ("tipos de cambio", "cambiari"),
}


def partes(busqueda: str) -> list[str]:
    """Las palabras de lo buscado, normalizadas; una frase de `FRASES` cuenta como una sola."""
    ps, salida, i = normal(busqueda).split(), [], 0
    while i < len(ps):
        frase = next((f for f in FRASES if ps[i:i + len(f.split())] == f.split()), None)
        salida.append(frase or ps[i])
        i += len(frase.split()) if frase else 1
    return salida


def parientes(palabra: str) -> list[str]:
    """La raíz de la palabra y las que dicen lo mismo en un reglamento, la suya primero."""
    if palabra in FRASES:
        return [palabra, *FRASES[palabra]]
    propia = raiz(palabra)
    return list(dict.fromkeys([propia, *(p for k, ps in FAMILIAS.items() if propia.startswith(k) for p in ps)]))


def raiz(palabra: str) -> str:
    """La palabra sin su plural, para buscar: «tributarios» → «tributario», «funciones» → «funcion»."""
    if len(palabra) > 5 and palabra.endswith("es") and palabra[-3] not in "aeiou":
        return palabra[:-2]
    return palabra[:-1] if len(palabra) > 4 and palabra.endswith("s") else palabra
