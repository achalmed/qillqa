"""Subir accesos a Contraseñas desde un YAML (2026-12-29, Edison: «implementa la subida con ayuda de IA en ese módulo»).

Llegan mensajes sueltos con usuarios y claves; el prompt los vuelve un YAML, y aquí se lee y se decide qué haría cada
fila con lo guardado. También hay una plantilla con las cuentas que ya están y la clave por llenar, sin pasar por una IA.

- Se abre con BaseLoader: todo es texto. Con `safe_load`, la clave «0123» llegaría como 83 y «on» como True.
- La clave va en un bloque literal (`|-`), donde «#», las comillas o «%» no significan nada.
- Ningún motivo de error cita lo pegado: puede ser una clave.

Todo es puro: descifrar, cifrar y guardar son de api/contrasenas.py.
"""

import re
from collections.abc import Iterable
from urllib.parse import urlparse

import yaml

from app.servicios.lista_contactos import clave_llana, sin_cerca

MAX_TEXTO = 100_000
MAX_FILAS = 300
MARCA_MENSAJES = "<<<MENSAJES>>>"
MARCA_CUENTAS = "<<<CUENTAS>>>"
POR_LLENAR = "ESCRIBA_AQUI_LA_CLAVE"

CAMPOS = ("id", "nombre", "url", "usuario", "clave", "categoria", "notas")
SINONIMOS = {
    "contrasena": "clave", "password": "clave", "pass": "clave", "contra": "clave", "user": "usuario", "username": "usuario",
    "login": "usuario", "sitio": "url", "enlace": "url", "direccion": "url", "link": "url", "web": "url", "titulo": "nombre",
    "entidad": "nombre", "institucion": "nombre", "nota": "notas", "observaciones": "notas", "grupo": "categoria", "cuenta": "id",
}

PROMPT = f"""Ordena en un YAML los accesos (sitio, usuario y contraseña) que aparecen en los mensajes del final.

REGLAS
1. Copia cada contraseña EXACTAMENTE como está: mayúsculas, signos, comillas y puntos incluidos. No la corrijas, no la
   traduzcas y no le quites ni agregues nada.
2. No inventes. Si falta el usuario, la contraseña o la dirección, deja el campo vacío y nómbralo en «por_confirmar».
   Si no está claro a qué sitio pertenece una contraseña, dilo en «notas» y pon "nombre" en «por_confirmar».
3. Un acceso repetido con los mismos datos va una sola vez. Dos usuarios del mismo sitio son dos entradas.
4. Si el acceso corresponde a una de las CUENTAS YA GUARDADAS, copia su «id» y su nombre. Si no, deja el «id» vacío.
5. Si un mensaje dice «DNI» o «el número de DNI» como usuario, pon el número solo si aparece en los mensajes.
6. Las indicaciones de uso (qué opción elegir, a quién llamar) van en «notas». Lo que no sea un acceso, se omite.

FORMATO DE SALIDA
Devuelve solo un bloque YAML, sin texto antes ni después. La contraseña va SIEMPRE en su propia línea, debajo de
«clave: |-» y con seis espacios de sangría, sin comillas añadidas:

```yaml
accesos:
  - id: ""
    nombre: "Entidad de ejemplo (SIGLA)"
    url: "https://mesa.ejemplo.gob.pe"
    usuario: "12345678"
    clave: |-
      la contraseña tal cual
    categoria: "Mesas de partes"
    notas: ""
    por_confirmar: []
```

CUENTAS YA GUARDADAS (id, nombre y sitio)
{MARCA_CUENTAS}

MENSAJES
{MARCA_MENSAJES}
"""


# --- el sitio de una dirección -------------------------------------------------------------------

def host_de(url: str) -> str:
    """«https://www.mesa.gob.pe/ingreso» → «mesa.gob.pe» (sin www, en minúsculas). Pura."""
    try:
        h = (urlparse(url if "//" in url else f"//{url}").hostname or "").lower()
    except ValueError:
        return ""
    return h[4:] if h.startswith("www.") else h


def mismo_sitio(a: str, b: str) -> bool:
    """El mismo dominio o uno es subdominio del otro (sso.mesa.gob.pe ~ mesa.gob.pe). Pura."""
    a, b = host_de(a) or a, host_de(b) or b
    return bool(a and b) and (a == b or a.endswith(f".{b}") or b.endswith(f".{a}"))


# --- el prompt y la plantilla --------------------------------------------------------------------

def _linea(texto: object) -> str:
    return re.sub(r"\s+", " ", str(texto or "")).strip()


def prompt(cuentas: Iterable[dict]) -> str:
    """El prompt con las cuentas que ya están (id, nombre y sitio; nunca usuarios ni claves) y la marca de los mensajes."""
    filas = [f"- {c['id']}: {_linea(c['nombre'])}" + (f" · {host_de(c['url'])}" if host_de(c.get("url") or "") else "") for c in cuentas]
    return PROMPT.replace(MARCA_CUENTAS, "\n".join(filas) or "(ninguna)")


def _entre_comillas(texto: object) -> str:
    return '"' + _linea(texto).replace("\\", "\\\\").replace('"', '\\"') + '"'


def plantilla(cuentas: Iterable[dict]) -> str:
    """El YAML de las formas de ingreso que aún no tienen clave, para llenarlo a mano."""
    lineas = [
        "# Accesos sin clave de Contraseñas. Cambie cada " + POR_LLENAR + " por la clave, en la misma línea y sin comillas.",
        "# Lo que deje sin cambiar no se sube. Borre este archivo al terminar: queda con las claves sin cifrar.",
        "accesos:",
    ]
    for c in cuentas:
        for i in c["ingresos"]:
            if i.get("tiene_clave"):
                continue
            lineas += [f"  - id: {_entre_comillas(c['id'])}", f"    nombre: {_entre_comillas(c['nombre'])}",
                       f"    usuario: {_entre_comillas(i.get('usuario'))}", "    clave: |-", f"      {POR_LLENAR}"]
    return "\n".join(lineas if len(lineas) > 3 else [*lineas[:2], "accesos: []"]) + "\n"


# --- leer lo pegado ------------------------------------------------------------------------------

def leer(pegado: str) -> list[dict]:
    """Las filas del YAML: {id, nombre, url, usuario, clave, categoria, notas, por_confirmar}, todo texto. ValueError con
    un motivo que la persona entienda y que nunca cita lo pegado."""
    if len(pegado or "") > MAX_TEXTO:
        raise ValueError("El texto es demasiado largo: súbalo por partes.")
    # La clave puede llevar ``` dentro: solo se busca la cerca si el texto no empieza ya por el YAML.
    crudo = (pegado or "").replace("\r\n", "\n").replace("\ufeff", "")
    limpio = crudo if re.match(r"\s*(#[^\n]*\n\s*)*accesos\s*:", crudo) else sin_cerca(crudo)
    if not limpio.strip():
        raise ValueError("No hay nada pegado.")
    try:
        datos = yaml.load(limpio, Loader=yaml.BaseLoader)  # noqa: S506 (BaseLoader solo arma textos, listas y diccionarios)
    except yaml.YAMLError as e:
        linea = getattr(getattr(e, "problem_mark", None), "line", None)
        donde = f" en la línea {linea + 1}" if linea is not None else ""
        raise ValueError(f"El YAML tiene un error{donde}. Revise que cada clave esté debajo de «clave: |-», con sangría.") from None
    if isinstance(datos, dict):
        lista = next((v for k, v in datos.items() if isinstance(v, list) and clave_llana(k) in ("accesos", "cuentas", "contrasenas")), None)
        datos = lista if lista is not None else ([] if datos.get("accesos") == "" else [datos])
    if not isinstance(datos, list) or any(not isinstance(f, dict) for f in datos):
        raise ValueError("No se reconoce una lista de accesos: debe empezar con «accesos:».")
    if len(datos) > MAX_FILAS:
        raise ValueError(f"Son más de {MAX_FILAS} accesos: súbalos por partes.")
    filas = [_fila(f) for f in datos]
    filas = [f for f in filas if any(f[c] for c in CAMPOS)]
    if not filas:
        raise ValueError("No hay ningún acceso en el texto.")
    return filas


def _fila(cruda: dict) -> dict:
    fila: dict = {c: "" for c in CAMPOS}
    fila["por_confirmar"] = []
    for k, v in cruda.items():
        nombre = clave_llana(k)
        nombre = SINONIMOS.get(nombre, nombre)
        if nombre == "por_confirmar":
            fila[nombre] = [_linea(x) for x in (v if isinstance(v, list) else re.split(r"[,;]", str(v))) if _linea(x)]
        elif nombre in CAMPOS and isinstance(v, str) and v.strip():
            fila[nombre] = v.strip() if nombre in ("clave", "notas") else _linea(v)
    if fila["clave"] == POR_LLENAR:
        fila["clave"] = ""
    return fila


# --- qué haría cada fila -------------------------------------------------------------------------

def _siglas(nombre: str) -> set[str]:
    """Lo que va entre paréntesis y el nombre sin eso, llanos: «Instituto X (INIA)» → {inia, instituto_x}."""
    dentro = re.findall(r"\(([^)]+)\)", nombre)
    return {x for x in (clave_llana(t) for t in (*dentro, re.sub(r"\([^)]*\)", " ", nombre))) if x}


def _cuenta_de(fila: dict, url: str, cuentas: list[dict]) -> tuple[dict | None, str]:
    """La cuenta a la que va la fila: por su id, por el sitio o por el nombre. (None, motivo) si no se puede decidir."""
    if fila["id"]:
        propia = next((c for c in cuentas if str(c["ref"]) == fila["id"]), None)
        if propia is not None:
            return propia, ""
    if url:
        exactas = [c for c in cuentas if host_de(c["url"]) == host_de(url)]
        if (hallada := next(iter(exactas), None) or next((c for c in cuentas if mismo_sitio(c["url"], url)), None)) is not None:
            return hallada, ""
    parecidas = [c for c in cuentas if _siglas(c["nombre"]) & _siglas(fila["nombre"])] if fila["nombre"] else []
    # Mismo nombre y otro dominio: es otro sitio de la misma entidad.
    if url:
        parecidas = [c for c in parecidas if not host_de(c["url"])]
    if len(parecidas) > 1:
        return None, "Hay varias cuentas con ese nombre: escriba el «id» o la «url» de la que corresponde."
    return (parecidas[0] if parecidas else None), ""


def planear(filas: list[dict], cuentas: list[dict]) -> list[dict]:
    """Qué haría cada fila, en orden y contando con las anteriores. `cuentas`: [{ref, nombre, url, ingresos: [{id, usuario,
    clave}]}] con la clave en claro ("" si no tiene, None si no se pudo descifrar). Cada resultado: {fila, accion, ref,
    ingreso, nombre, sitio, url, usuario, avisos, problema}. NUNCA lleva la clave.

    Acciones: crear (cuenta nueva), agregar (otra forma de ingreso), poner (la que estaba sin clave), reemplazar (tenía
    otra clave), igual, sin_clave, problema."""
    cuentas = [{**c, "ingresos": [dict(i) for i in c["ingresos"]]} for c in cuentas]
    tocadas: dict[tuple[str, str], str] = {}
    salida = []
    for n, f in enumerate(filas):
        r: dict = {"fila": n, "accion": "problema", "ref": None, "ingreso": None, "nombre": f["nombre"], "sitio": host_de(f["url"]),
                   "url": "", "usuario": f["usuario"], "avisos": [], "problema": ""}
        salida.append(r)
        if f["por_confirmar"]:
            r["avisos"].append("Por confirmar: " + ", ".join(f["por_confirmar"]) + ".")
        url = f["url"]
        if url and not re.match(r"https?://", url, re.I):
            url = "" if re.match(r"[a-z][a-z0-9+.-]*:(?!\d)", url, re.I) else f"https://{url}"
        if f["url"] and not host_de(url):
            r["problema"] = "La dirección del sitio no es válida."
            continue
        r["url"] = url
        if not f["clave"]:
            r["accion"] = "sin_clave"
            continue
        cuenta, motivo = _cuenta_de(f, url, cuentas)
        if motivo:
            r["problema"] = motivo
            continue
        if cuenta is None:
            if not (f["nombre"] or url):
                r["problema"] = "Falta el nombre o la dirección del sitio."
                continue
            if not f["usuario"]:
                r["avisos"].append("Sin usuario.")
            ref = f"n{n}"
            cuentas.append({"ref": ref, "nombre": f["nombre"] or host_de(url), "url": url,
                            "ingresos": [{"id": ref, "usuario": f["usuario"], "clave": f["clave"]}]})
            r.update(accion="crear", ref=ref, ingreso=ref, nombre=f["nombre"] or host_de(url))
            tocadas[(ref, ref)] = f["clave"]
            continue
        ref = str(cuenta["ref"])
        r.update(ref=ref, nombre=cuenta["nombre"], sitio=host_de(cuenta["url"]) or r["sitio"])
        if url and host_de(cuenta["url"]) and not mismo_sitio(cuenta["url"], url):
            r["avisos"].append(f"El YAML dice {host_de(url)}: compruebe que sea esta cuenta.")
        if f["usuario"]:
            ingreso = next((i for i in cuenta["ingresos"] if i["usuario"].strip().lower() == f["usuario"].lower()), None)
        elif len(cuenta["ingresos"]) == 1:
            ingreso = cuenta["ingresos"][0]
            r["usuario"] = ingreso["usuario"]
            r["avisos"].append("El YAML no trae usuario: se usa el guardado.")
        elif cuenta["ingresos"]:
            r["problema"] = "Falta el usuario y la cuenta tiene varios."
            continue
        else:
            ingreso = None
        if ingreso is None:
            nuevo = f"n{n}"
            cuenta["ingresos"].append({"id": nuevo, "usuario": f["usuario"], "clave": f["clave"]})
            r.update(accion="agregar", ingreso=nuevo)
            tocadas[(ref, nuevo)] = f["clave"]
            continue
        r["ingreso"] = ingreso["id"]
        previa = tocadas.get((ref, ingreso["id"]))
        if previa is not None and previa != f["clave"]:
            r["problema"] = "El mismo usuario aparece antes con otra clave: deje solo la correcta."
            continue
        r["accion"] = "igual" if ingreso["clave"] == f["clave"] else "poner" if ingreso["clave"] == "" else "reemplazar"
        ingreso["clave"] = tocadas[(ref, ingreso["id"])] = f["clave"]
    return salida
