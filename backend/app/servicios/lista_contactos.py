"""CARGAR CONTACTOS DESDE UNA LISTA (2026-12-14, Edison: «quiero poder subir contactos con prompt: una lista de
contactos, convertirla a YAML y subirla con sus datos correctos… los nombres de instituciones deben buscarse en
internet… al pegar tiene que identificar duplicidades, actualizar información»).

El camino: la persona escribe su lista como le salga, copia el PROMPT (que la lleva dentro) a un asistente con
búsqueda web, y pega aquí el YAML que le devuelven. Este módulo es la parte pura: el prompt, la lectura del YAML
(tolerante: cercas de código, claves con tilde, números sin comillas) y la comparación con la ficha que ya existe.
Guardar pasa por `servicios/directorio.py` (la misma validación que la web: teléfonos, ubigeo, lo que dicta una cuenta).
"""
from __future__ import annotations

import re
from datetime import date

import yaml

from app.servicios.contactos import clave_telefono, limpiar_etiquetas, plano

MAX_TEXTO = 400_000
MAX_FILAS = 500
MARCA_LISTA = "{{LISTA}}"

# Los campos de una ficha que la lista puede traer, con el nombre que el asistente debe usar.
# `organo`: el id que el prompt de una entidad le dio al asistente (servicios/lista_entidad.py); fuera de ese camino no se usa.
CAMPOS = ("organo", "tratamiento", "nombres", "apellidos", "cargo", "institucion", "institucion_siglas", "area", "departamento",
          "provincia", "distrito", "direccion", "celular", "celular2", "telefono", "anexo", "email", "email_alterno",
          "organizacion", "organizacion_siglas", "organizacion_cargo", "formacion", "dni", "notas", "fuente")
# Otras formas de escribir la misma clave (sin tildes ni mayúsculas, con «_»).
SINONIMOS = {
    "nombre": "nombre", "nombre_completo": "nombre", "apellido": "apellidos", "trato": "tratamiento", "titulo": "tratamiento",
    "puesto": "cargo", "entidad": "institucion", "institucion_nombre": "institucion", "siglas": "institucion_siglas",
    "sigla": "institucion_siglas", "dependencia": "area", "oficina": "area", "unidad": "area", "region": "departamento",
    "domicilio": "direccion", "movil": "celular", "whatsapp": "celular", "otro_celular": "celular2", "celular_2": "celular2",
    "fijo": "telefono", "telefono_fijo": "telefono", "correo": "email", "correo_electronico": "email", "e_mail": "email",
    "correo_alterno": "email_alterno", "otro_correo": "email_alterno", "gremio": "organizacion",
    "siglas_organizacion": "organizacion_siglas", "cargo_organizacion": "organizacion_cargo", "profesion": "formacion",
    "carrera": "formacion", "documento": "dni", "documento_de_identidad": "dni", "nota": "notas", "observaciones": "notas", "fuentes": "fuente", "url": "fuente",
    "organo_id": "organo", "id_organo": "organo", "etiqueta": "etiquetas", "grupos": "etiquetas", "confirmar": "por_confirmar", "pendiente": "por_confirmar",
}
LARGOS = {"organo": 12, "tratamiento": 40, "nombres": 100, "apellidos": 100, "nombre": 200, "cargo": 200, "institucion": 300,
          "institucion_siglas": 40, "area": 200, "departamento": 60, "provincia": 60, "distrito": 80, "direccion": 200,
          "celular": 80, "celular2": 80, "telefono": 80, "anexo": 20, "email": 200, "email_alterno": 200,
          "organizacion": 200, "organizacion_siglas": 40, "organizacion_cargo": 120, "formacion": 200, "dni": 12, "notas": 2000,
          "fuente": 400}

# Lo que se compara con la ficha que ya existe, con su rótulo. La institución se compara aparte (por su número).
COMPARABLES = (("tratamiento", "Tratamiento"), ("nombres", "Nombres"), ("apellidos", "Apellidos"), ("cargo", "Cargo"),
               ("area", "Área"), ("departamento", "Departamento"), ("provincia", "Provincia"), ("distrito", "Distrito"),
               ("direccion", "Dirección"), ("celular", "Celular"), ("celular2", "Otro celular"), ("telefono", "Teléfono"),
               ("anexo", "Anexo"), ("email", "Correo"), ("email_alterno", "Otro correo"), ("organizacion", "Organización"),
               ("organizacion_siglas", "Siglas de la organización"), ("organizacion_cargo", "Cargo en la organización"),
               ("formacion", "Formación"), ("dni", "DNI"))
TELEFONOS = {"celular", "celular2", "telefono"}

PROMPT = f"""Eres un asistente de un despacho parlamentario del Perú. Te doy una lista de contactos escrita a mano, con
nombres de personas e instituciones incompletos o abreviados. Tu tarea es devolverla como YAML, con cada dato
verificado, para cargarla en el directorio de la entidad.

CÓMO TRABAJAR
1. Busca en internet cada institución y cada persona. Usa SOLO fuentes oficiales y vigentes: el portal de la propia
   entidad (gob.pe, .gob.pe, .edu.pe), su portal de transparencia, El Peruano o una resolución de designación.
   Wikipedia, redes sociales, noticias y directorios de terceros NO son fuente.
2. Escribe el nombre OFICIAL y completo de la institución, con su sigla aparte. Si es una dependencia de otra (una
   dirección regional, una UGEL, una unidad zonal), pon la entidad con su nombre propio completo y la oficina o
   unidad interna en «area».
3. Confirma que la persona ocupa HOY ese cargo en esa entidad. Si la fuente oficial nombra a otra persona, no la
   reemplaces: deja lo que yo escribí y anótalo en «por_confirmar».
4. NO inventes nada. El dato que no encuentres en una fuente oficial va vacío (""). Los celulares y correos
   personales que yo escribí se copian tal cual; no busques ni completes los que no te di.
5. Todo dato que no pudiste verificar va nombrado en «por_confirmar».

FORMATO DE SALIDA
Devuelve solo un bloque YAML, sin texto antes ni después, con esta forma exacta (una entrada por persona):

```yaml
contactos:
  - tratamiento: ""          # Señor, Señora, Ing., Dr., Dra., Lic., Mg., Prof., Abog., CPC, Econ.; vacío si no se sabe
    nombres: ""              # solo los nombres, con tildes
    apellidos: ""            # los dos apellidos, con tildes
    cargo: ""                # el cargo oficial, sin el nombre de la entidad ni el lugar
    institucion: ""          # nombre oficial y completo de la entidad
    institucion_siglas: ""   # su sigla oficial, si tiene
    area: ""                 # oficina, dirección o unidad dentro de la entidad
    departamento: ""         # donde trabaja la persona
    provincia: ""
    distrito: ""
    direccion: ""            # la de la sede, si es oficial
    celular: ""              # 9 dígitos, sin espacios ni +51
    celular2: ""
    telefono: ""             # fijo de la entidad, con código de ciudad: (066) 312345
    anexo: ""
    email: ""                # el institucional
    email_alterno: ""
    organizacion: ""         # solo si además representa a un gremio, sindicato o asociación
    organizacion_siglas: ""
    organizacion_cargo: ""
    formacion: ""            # profesión, si consta
    dni: ""                  # 8 dígitos, solo si yo lo escribí; nunca lo busques
    etiquetas: []            # palabras para agrupar, si las escribí en mi lista
    notas: ""                # lo que escribí y no cabe en otro campo
    fuente: ""               # la URL oficial de donde salió el dato
    por_confirmar: []        # nombres de los campos que no pudiste verificar
```

Escribe los nombres propios con mayúsculas y minúsculas normales (no todo en mayúsculas). Pon entre comillas todo
valor que tenga dos puntos, numeral o empiece con cero.

MI LISTA
{MARCA_LISTA}
"""


def prompt(lista: str = "") -> str:
    """El prompt con la lista dentro (o con la marca, para que la web la ponga)."""
    return PROMPT.replace(MARCA_LISTA, lista.strip()) if lista.strip() else PROMPT


def clave_llana(k: object) -> str:
    return re.sub(r"[^a-z0-9]+", "_", plano(str(k))).strip("_")


def _clave(k: object) -> str:
    c = clave_llana(k)
    return SINONIMOS.get(c, c)


def texto(v: object) -> str:
    if v is None or isinstance(v, bool):
        return ""
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    if isinstance(v, (list, tuple)):
        return ", ".join(x for x in (texto(i) for i in v) if x)
    if isinstance(v, dict):
        return ", ".join(f"{k}: {texto(x)}" for k, x in v.items() if texto(x))
    return re.sub(r"[ \t]+", " ", str(v)).strip()


def lista_de_textos(v: object) -> list[str]:
    if v is None or v == "":
        return []
    if isinstance(v, str):
        return [x.strip() for x in re.split(r"[,;\n]", v) if x.strip()]
    if isinstance(v, (list, tuple)):
        return [x for x in (texto(i) for i in v) if x]
    return [texto(v)]


def sin_cerca(pegado: str) -> str:
    """El YAML sin lo que el asistente le pone alrededor: la cerca ```yaml … ``` y el texto de antes y después."""
    t = (pegado or "").replace("\r\n", "\n").replace("﻿", "")
    cercas = re.findall(r"```[a-zA-Z]*\n(.*?)```", t, flags=re.S)
    if cercas:
        return max(cercas, key=len)
    return re.sub(r"^```[a-zA-Z]*\n?|```\s*$", "", t.strip())


def abrir(pegado: str) -> object:
    """El YAML pegado, ya abierto. ValueError con un motivo que la persona entienda."""
    if len(pegado or "") > MAX_TEXTO:
        raise ValueError("El texto es demasiado largo: pegue la lista por partes.")
    limpio = sin_cerca(pegado)
    if not limpio.strip():
        raise ValueError("No hay nada pegado.")
    try:
        datos: object = yaml.safe_load(limpio)
    except yaml.YAMLError as e:
        linea = getattr(getattr(e, "problem_mark", None), "line", None)
        donde = f" (línea {linea + 1})" if linea is not None else ""
        raise ValueError(f"El texto no es un YAML válido{donde}: pida al asistente que lo devuelva de nuevo, completo.") from None
    return datos


def leer(pegado: str) -> list[dict]:
    """Las fichas que trae el texto pegado. ValueError si no es YAML, si no trae una lista o si pasa del tope. Pura: no
    valida teléfonos ni lugares, eso lo hace el servicio del Directorio."""
    datos = abrir(pegado)
    if isinstance(datos, dict):
        lista = next((v for k, v in datos.items() if isinstance(v, list) and _clave(k) in ("contactos", "personas", "lista")), None)
        if lista is None:
            lista = next((v for v in datos.values() if isinstance(v, list)), None)
        # Una sola ficha suelta, sin «contactos:».
        datos = lista if lista is not None else [datos]
    if not isinstance(datos, list):
        raise ValueError("No se reconoce una lista de contactos: debe empezar con «contactos:».")
    if len(datos) > MAX_FILAS:
        raise ValueError(f"La lista trae {len(datos)} contactos y el tope es {MAX_FILAS}: péguela por partes.")
    salida = []
    for item in datos:
        if not isinstance(item, dict):
            continue
        f = leer_ficha(item)
        if f["nombre"] or f["institucion"] or f["email"] or f["celular"]:
            salida.append(f)
    if not salida:
        raise ValueError("La lista no trae ningún contacto con nombre.")
    return salida


def leer_ficha(item: dict) -> dict:
    """Una fila de la lista, saneada: claves reconocidas (con sus sinónimos), todo como texto y con su largo. Vale para
    lo que trae el YAML y para lo que la web devuelve al guardar (nunca se confía en lo que vuelve)."""
    crudo = {_clave(k): v for k, v in item.items()}
    f = {c: texto(crudo.get(c))[: LARGOS[c]] for c in CAMPOS}
    nombre = texto(crudo.get("nombre"))[:200]
    # Con solo «nombre», nombres y apellidos quedan vacíos (no se adivina dónde se parte): el formulario los propone.
    f["nombre"] = " ".join(x for x in (f["nombres"], f["apellidos"]) if x) or nombre
    f["email"], f["email_alterno"] = f["email"].lower(), f["email_alterno"].lower()
    f["institucion_siglas"] = f["institucion_siglas"].upper()
    f["organizacion_siglas"] = f["organizacion_siglas"].upper()
    f["etiquetas"] = limpiar_etiquetas(lista_de_textos(crudo.get("etiquetas")))
    f["por_confirmar"] = lista_de_textos(crudo.get("por_confirmar"))[:20]
    return f


def nota_de(f: dict, hoy: date | None = None) -> str:
    """La nota de la ficha: lo que vino en «notas», lo que falta confirmar y la fuente con su fecha de consulta."""
    hoy = hoy or date.today()
    partes = [f.get("notas", "").strip()]
    if f.get("por_confirmar"):
        partes.append("Por confirmar: " + ", ".join(f["por_confirmar"]) + ".")
    if f.get("fuente"):
        partes.append(f"Fuente: {f['fuente']} (consultado el {hoy.day}/{hoy.month}/{hoy.year}).")
    return "\n".join(x for x in partes if x)[:4000]


def _igual(campo: str, a: str, b: str) -> bool:
    if campo in TELEFONOS:
        return clave_telefono(a) == clave_telefono(b)
    return plano(a) == plano(b)


def diferencias(persona: dict, nueva: dict) -> list[dict]:
    """Lo que la lista trae distinto de la ficha: `[{campo, rotulo, antes, despues, tipo}]`, con `tipo` «nuevo» (la
    ficha lo tenía vacío) o «cambia». Lo que la lista trae vacío no cuenta: una lista nunca borra un dato."""
    salida = []
    for campo, rotulo in COMPARABLES:
        despues = (nueva.get(campo) or "").strip()
        if not despues:
            continue
        antes = (persona.get(campo) or "").strip()
        if _igual(campo, antes, despues):
            continue
        salida.append({"campo": campo, "rotulo": rotulo, "antes": antes, "despues": despues, "tipo": "cambia" if antes else "nuevo"})
    return salida


def cambios(persona: dict, nueva: dict, modo: str) -> dict:
    """Los campos a escribir en la ficha que ya existe. `completar`: solo lo que tenía vacío. `reemplazar`: también lo
    que cambia. Las etiquetas se suman y la nota se añade si no estaba; nunca se borra nada."""
    salida = {d["campo"]: d["despues"] for d in diferencias(persona, nueva) if modo == "reemplazar" or d["tipo"] == "nuevo"}
    etiquetas = limpiar_etiquetas([*(persona.get("etiquetas") or []), *(nueva.get("etiquetas") or [])])
    if [plano(e) for e in etiquetas] != [plano(e) for e in (persona.get("etiquetas") or [])]:
        salida["etiquetas"] = etiquetas
    nota = (nueva.get("notas") or "").strip()
    if nota and plano(nota) not in plano(persona.get("notas") or ""):
        previas = (persona.get("notas") or "").strip()
        salida["notas"] = (f"{previas}\n{nota}" if previas else nota)[:4000]
    return salida
