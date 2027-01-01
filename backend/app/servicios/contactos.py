"""CONTACTOS del directorio (2026-10-13): importar y exportar como Google Contacts y el celular.

Edison (2026-10-12, con capturas de Google Contacts): el directorio «como Google Contacts y mucho
mejor todavía»; subir el `.vcf` que exporta el celular o el `.csv` de Google, ver los duplicados
antes de guardar (mismo celular, correo o nombre) y exportar a `.vcf`. Todo PURO: aquí no se toca
la base ni el disco (probado en tests/test_contactos.py). La API (api/directorio.py) lee el archivo,
cruza con las personas del directorio y guarda lo que la persona del equipo confirma.

Un contacto normalizado es un dict con: nombre, celular, telefono, email, email_alterno,
institucion (el texto de la organización), cargo, area, notas, etiquetas (lista) y favorito.

La misma detección de duplicados la usa la mesa de partes virtual para proponer al remitente
como contacto (api/mesa_virtual.py, `GET /entradas/{id}/contacto`): una sola regla.
"""

from __future__ import annotations

import csv
import io
from datetime import date
import quopri
import re
import unicodedata
from functools import lru_cache

CAMPOS = ("nombre", "celular", "telefono", "email", "email_alterno", "institucion", "cargo", "area", "notas")
MAX_CONTACTOS = 3000
MAX_ETIQUETA = 40
# Etiquetas del sistema de Google que no son grupos de la persona.
ETIQUETAS_SISTEMA = {"mycontacts", "my contacts", "starred", "mis contactos", "destacados", "otros contactos", "other contacts"}


# --- textos ---------------------------------------------------------------------------------------


# Recuerda lo ya normalizado (2026-12-21): cruzar una lista de 200 contactos con las 3 295 instituciones repetía este
# cálculo por fila, y la API, que es un solo proceso, dejaba de responder a todos hasta 30 segundos.
@lru_cache(maxsize=65_536)
def plano(texto: str) -> str:
    """Sin tildes, en minúsculas y con un solo espacio: «  José  PÉREZ » → «jose perez»."""
    t = unicodedata.normalize("NFKD", texto or "")
    t = "".join(c for c in t if not unicodedata.combining(c))
    return " ".join(t.lower().split())


def clave_nombre(nombre: str) -> str:
    """El nombre como conjunto de palabras ordenadas: «Pérez Quispe, Juan» y «Juan Pérez Quispe»
    dan la misma clave. Vacío si tiene una sola palabra (un nombre suelto no basta para decir que
    dos fichas son la misma persona). Es el criterio común de la plataforma (`tiqsi.nombres_de_persona`, 2026-11-12):
    la Mesa de Partes, la Agenda y la Semana comparan con él."""
    try:
        from tiqsi.nombres_de_persona import clave_nombre as comun
    except ImportError:   # un Tiqsi anterior al 2026-11-12: la regla de siempre (la misma)
        palabras = sorted(re.findall(r"[a-zñ0-9]+", plano(nombre)))
        return " ".join(palabras) if len(palabras) >= 2 else ""
    return comun(nombre)


def digitos(texto: str) -> str:
    return re.sub(r"\D", "", texto or "")


def clave_telefono(texto: str) -> str:
    """Para comparar números: los últimos 9 dígitos (así «+51 987 654 321», «0051987654321» y
    «987654321» son el mismo). Vacío si tiene menos de 6 dígitos."""
    d = digitos(texto)
    return d[-9:] if len(d) >= 6 else ""


def normalizar_celular(texto: str) -> str:
    """Un celular peruano queda como «987654321»; otro número, tal como vino pero limpio
    («+1 555 123 4567»). Vacío si no hay dígitos."""
    t = (texto or "").strip()
    d = digitos(t)
    if not d:
        return ""
    if d.startswith("0051"):
        d = d[2:]
    if len(d) == 11 and d.startswith("51") and d[2] == "9":
        d = d[2:]
    if len(d) == 9 and d.startswith("9"):
        return d
    return re.sub(r"[^\d+()\- ]", "", t).strip()[:40]


def es_celular_peruano(texto: str) -> bool:
    return bool(re.fullmatch(r"9\d{8}", normalizar_celular(texto)))


def partir_numeros(texto: str) -> list[str]:
    """Varios celulares peruanos PEGADOS en un solo campo («987111222955444333») → cada uno («987111222»,
    «955444333»); el prefijo 51 o 0051 delante de cada uno se quita. Vacío si el texto no se parte limpio en
    celulares de nueve dígitos que empiezan con 9 (entonces no se adivina). Un solo número no se parte."""
    d = digitos(texto)
    if d.startswith("0051"):
        d = d[2:]
    numeros: list[str] = []
    while d:
        if d.startswith("51") and len(d) >= 11 and d[2] == "9":
            d = d[2:]
        if len(d) >= 9 and d[0] == "9":
            numeros.append(d[:9])
            d = d[9:]
        else:
            return []
    return numeros if len(numeros) > 1 else []


# Títulos y tratamientos escritos delante del nombre (2026-10-27, Edison: «Mg., Doctor… deben estar en el tratamiento, no en el nombre»).
TITULOS = {
    "dr": "Doctor:", "dra": "Doctora:", "mg": "Magíster:", "mgtr": "Magíster:", "mag": "Magíster:", "mtr": "Magíster:",
    "ing": "Ingeniero:", "lic": "Licenciado:", "prof": "Profesor:", "abog": "Abogado:", "abg": "Abogado:", "arq": "Arquitecto:",
    "econ": "Economista:", "cpc": "Contador:", "sr": "Señor:", "sra": "Señora:", "srta": "Señorita:",
    "señor": "Señor:", "señora": "Señora:", "señorita": "Señorita:", "señores": "Señores:", "señoras": "Señoras:",
    "doctor": "Doctor:", "doctora": "Doctora:", "magister": "Magíster:", "ingeniero": "Ingeniero:", "ingeniera": "Ingeniera:",
    "licenciado": "Licenciado:", "licenciada": "Licenciada:", "profesor": "Profesor:", "profesora": "Profesora:",
}


def separar_titulo(nombre: str) -> tuple[str, str]:
    """«Mg. Emiliana Meza» → («Magíster:», «Emiliana Meza»); «Dra. Lourdes Vigil» → («Doctora:», …); sin título delante,
    («», el nombre tal cual). Solo la primera palabra, con o sin punto."""
    t = (nombre or "").strip()
    m = re.match(r"^([A-Za-zÁÉÍÓÚÑáéíóúñ]+)\.?\s+(.+)$", t)
    if not m:
        return "", t
    clave = plano(m.group(1))
    resto = m.group(2).strip()
    if clave in TITULOS and resto[:1].isupper() and plano(resto.split()[0]) not in ("de", "del", "la", "el"):
        return TITULOS[clave], resto
    return "", t


def recortar_cargo(cargo: str, entidades: list[str]) -> str:
    """Quita del cargo la entidad que ya está en su campo («Secretario General del SOMPH» → «Secretario General»;
    «Representante del SITRAOBREMUN en la comisión negociadora» → «Representante en la comisión negociadora»;
    «Dirigente del comité provincial del SUTEP Huanta» → «Dirigente del comité provincial»): el nexo («del», «de la»,
    «de los», «de las», «de», «en la», «en el») seguido de las palabras de una de las entidades (sin tildes ni
    mayúsculas). Nada más se toca."""
    palabras = (cargo or "").split()
    alias = [plano(e).split() for e in entidades if e and e.strip()]
    alias = [a for a in alias if a]
    if not palabras or not alias:
        return (cargo or "").strip()
    nexos = {"del", "de", "en"}
    articulos = {"la", "los", "las", "el"}
    i = 0
    salida: list[str] = []
    while i < len(palabras):
        if palabras[i].lower() in nexos:
            j = i + 1
            if j < len(palabras) and palabras[j].lower() in articulos:
                j += 1
            quitado = False
            for a in sorted(alias, key=len, reverse=True):
                if [plano(w) for w in palabras[j:j + len(a)]] == a:
                    i = j + len(a)
                    quitado = True
                    break
            if quitado:
                continue
        salida.append(palabras[i])
        i += 1
    return " ".join(salida).strip(" ,")


def partir_anexo(texto: str) -> tuple[str, str]:
    """Un teléfono escrito con su anexo dentro («(01) 311-7777 anexo 7400, 7401», «anexo 3702») → el teléfono y el
    anexo por separado («(01) 311-7777», «7400, 7401»; «», «3702»). Sin «anexo» en el texto, vuelve tal cual y vacío."""
    m = re.search(r"\b(anexos?|anx\.?|ext\.?)\s*:?\s*(.+)$", texto or "", flags=re.IGNORECASE)
    if not m:
        return (texto or "").strip(), ""
    anexo = re.sub(r"\s+", " ", m.group(2)).strip(" ,;")
    return (texto[: m.start()] or "").strip(" ,;-"), anexo


# Un teléfono real tiene entre 6 dígitos (un fijo corto) y 15 (el máximo internacional, E.164).
def validar_telefono(texto: str, rotulo: str = "celular") -> str:
    """El número limpio (`normalizar_celular`), o ValueError con el motivo (2026-10-27, Edison al ver celulares de
    18 y 36 dígitos en las fichas: «no puede ser que nuestra base de datos esté aceptando esos errores»): más de
    15 dígitos son varios números pegados, y menos de 6 no es un teléfono."""
    d = digitos(texto)
    if not d:
        return ""
    if len(d) > 15:
        varios = partir_numeros(texto)
        pista = f": parecen {len(varios)} celulares pegados ({', '.join(varios)}); va uno por campo" if varios else " (más de 15 dígitos)"
        raise ValueError(f"El {rotulo} no es un número válido{pista}.")
    if len(d) < 6:
        raise ValueError(f"El {rotulo} tiene menos de 6 dígitos.")
    return normalizar_celular(texto)


def validar_dni(texto: str) -> str:
    """El DNI limpio (8 dígitos, sin espacios ni puntos), vacío si no vino, o ValueError con el motivo (2026-12-21)."""
    d = digitos(texto)
    if not d:
        return ""
    if len(d) != 8:
        raise ValueError(f"El DNI tiene {len(d)} dígitos: deben ser 8.")
    return d


def limpiar_etiquetas(etiquetas) -> list[str]:
    """Sin repetidas (sin distinguir tildes ni mayúsculas), recortadas, sin las de sistema."""
    salida: list[str] = []
    vistas: set[str] = set()
    for e in etiquetas or []:
        t = re.sub(r"\s+", " ", str(e or "")).strip().lstrip("*").strip()[:MAX_ETIQUETA]
        k = plano(t)
        if t and k not in vistas and k not in ETIQUETAS_SISTEMA:
            vistas.add(k)
            salida.append(t)
    return salida


def contacto_vacio() -> dict:
    return {**{c: "" for c in CAMPOS}, "etiquetas": [], "favorito": False}


def _completar(c: dict) -> dict | None:
    """Ordena teléfonos y correos en sus campos y descarta lo que no tiene nombre ni contacto."""
    c["nombre"] = re.sub(r"\s+", " ", c.get("nombre") or "").strip()[:200]
    for k in ("cargo", "area", "institucion"):
        c[k] = re.sub(r"\s+", " ", c.get(k) or "").strip()[:200]
    c["notas"] = (c.get("notas") or "").strip()[:4000]
    c["etiquetas"] = limpiar_etiquetas(c.get("etiquetas"))
    if not c["nombre"]:
        c["nombre"] = c["institucion"] or c["email"] or c["celular"] or c["telefono"]
    if not c["nombre"]:
        return None
    return c


# --- vCard ----------------------------------------------------------------------------------------


def _desplegar(texto: str) -> list[str]:
    """Las líneas lógicas de un vCard: une las plegadas (empiezan con espacio o tabulación) y las
    de quoted-printable que terminan en «=» (vCard 2.1 de Android)."""
    lineas: list[str] = []
    for cruda in texto.replace("\r\n", "\n").replace("\r", "\n").split("\n"):
        if cruda[:1] in (" ", "\t") and lineas:
            lineas[-1] += cruda[1:]
        elif lineas and lineas[-1].endswith("=") and "QUOTED-PRINTABLE" in lineas[-1].split(":", 1)[0].upper():
            lineas[-1] = lineas[-1][:-1] + cruda
        else:
            lineas.append(cruda)
    return [x for x in lineas if x.strip()]


def _desescapar(v: str) -> str:
    return re.sub(r"\\([\\,;nN])", lambda m: "\n" if m.group(1) in "nN" else m.group(1), v)


def _partir(v: str, sep: str) -> list[str]:
    """Parte por `sep` sin cortar los escapados (`\\;`)."""
    partes, actual, i = [], "", 0
    while i < len(v):
        ch = v[i]
        if ch == "\\" and i + 1 < len(v):
            actual += v[i:i + 2]
            i += 2
            continue
        if ch == sep:
            partes.append(actual)
            actual = ""
        else:
            actual += ch
        i += 1
    partes.append(actual)
    return partes


def _propiedad(linea: str) -> tuple[str, dict[str, list[str]], str] | None:
    if ":" not in linea:
        return None
    cabeza, valor = linea.split(":", 1)
    trozos = cabeza.split(";")
    nombre = trozos[0].split(".")[-1].upper()  # «item1.TEL» → TEL
    params: dict[str, list[str]] = {}
    for p in trozos[1:]:
        if "=" in p:
            k, v = p.split("=", 1)
            params.setdefault(k.upper(), []).extend(x.strip('"').upper() for x in v.split(","))
        else:  # vCard 2.1: «TEL;CELL;PREF:…»
            params.setdefault("TYPE", []).append(p.upper())
    if "QUOTED-PRINTABLE" in params.get("ENCODING", []):
        juego = (params.get("CHARSET") or ["UTF-8"])[0]
        try:
            valor = quopri.decodestring(valor.encode("latin-1", "replace")).decode(juego.lower(), "replace")
        except LookupError:
            valor = quopri.decodestring(valor.encode("latin-1", "replace")).decode("utf-8", "replace")
    return nombre, params, valor


def leer_vcard(texto: str) -> list[dict]:
    """Los contactos de un `.vcf` (vCard 2.1, 3.0 o 4.0; Google, Android, iPhone, Outlook)."""
    contactos: list[dict] = []
    actual: dict | None = None
    telefonos: list[tuple[list[str], str]] = []
    correos: list[str] = []
    n_partes: list[str] = []
    for linea in _desplegar(texto):
        prop = _propiedad(linea)
        if prop is None:
            continue
        nombre, params, valor = prop
        if nombre == "BEGIN" and valor.strip().upper() == "VCARD":
            actual, telefonos, correos, n_partes = contacto_vacio(), [], [], []
            continue
        if actual is None:
            continue
        if nombre == "END":
            if not actual["nombre"] and n_partes:
                # N: Apellidos;Nombres;Otros;Prefijo;Sufijo → «Nombres Otros Apellidos».
                apellidos, nombres, otros = (n_partes + ["", "", ""])[:3]
                actual["nombre"] = " ".join(x for x in (nombres, otros, apellidos) if x.strip())
            _repartir_telefonos(actual, telefonos)
            if correos:
                actual["email"] = correos[0]
                actual["email_alterno"] = next((x for x in correos[1:] if x != correos[0]), "")
            c = _completar(actual)
            if c:
                contactos.append(c)
            actual = None
            if len(contactos) >= MAX_CONTACTOS:
                break
            continue
        if nombre == "FN":
            actual["nombre"] = _desescapar(valor)
        elif nombre == "N":
            n_partes = [_desescapar(x).strip() for x in _partir(valor, ";")]
        elif nombre == "TEL":
            telefonos.append((params.get("TYPE", []), _desescapar(valor).replace("tel:", "")))
        elif nombre == "EMAIL":
            v = _desescapar(valor).strip().lower()
            if v and v not in correos:
                correos.append(v)
        elif nombre == "ORG":
            partes = [_desescapar(x).strip() for x in _partir(valor, ";")]
            actual["institucion"] = partes[0] if partes else ""
            if len(partes) > 1 and partes[1]:
                actual["area"] = partes[1]
        elif nombre == "TITLE":
            actual["cargo"] = _desescapar(valor)
        elif nombre == "ROLE" and not actual["cargo"]:
            actual["cargo"] = _desescapar(valor)
        elif nombre == "NOTE":
            actual["notas"] = _desescapar(valor)
        elif nombre == "CATEGORIES":
            actual["etiquetas"] += [_desescapar(x) for x in _partir(valor, ",")]
        elif nombre == "X-STARRED" or (nombre == "X-ANDROID-CUSTOM" and "starred" in valor.lower()):
            actual["favorito"] = valor.strip().lower() in ("1", "true", "yes")
    return contactos


def _repartir_telefonos(c: dict, telefonos: list[tuple[list[str], str]]) -> None:
    """El primer celular (TYPE=CELL o un número peruano de 9 dígitos que empieza con 9) va a
    `celular`; el primer otro número, a `telefono`."""
    celular = telefono = ""
    for tipos, numero in telefonos:
        n = normalizar_celular(numero)
        if not n:
            continue
        movil = "CELL" in tipos or "MOBILE" in tipos or es_celular_peruano(n)
        if movil and not celular:
            celular = n
        elif not telefono and n != celular:
            telefono = n
    c["celular"], c["telefono"] = celular, telefono


# --- CSV (Google Contacts, Outlook) ---------------------------------------------------------------


def _col(fila: dict, *nombres: str) -> str:
    for n in nombres:
        v = fila.get(n)
        if v and str(v).strip():
            return str(v).strip()
    return ""


def _valores(texto: str) -> list[str]:
    """Google junta varios valores en una celda con « ::: »."""
    return [x.strip() for x in (texto or "").split(":::") if x.strip()]


def leer_csv(texto: str) -> list[dict]:
    """Los contactos del `.csv` de Google Contacts (formato nuevo y antiguo) o de Outlook."""
    muestra = texto[:4096]
    try:
        dialecto = csv.Sniffer().sniff(muestra, delimiters=",;\t")
    except csv.Error:
        dialecto = csv.excel
    lector = csv.DictReader(io.StringIO(texto), dialect=dialecto)
    lector.fieldnames = [(f or "").strip().lstrip("﻿") for f in (lector.fieldnames or [])]
    contactos: list[dict] = []
    for fila in lector:
        c = contacto_vacio()
        nombres = " ".join(x for x in (_col(fila, "First Name", "Given Name", "Nombre"), _col(fila, "Middle Name", "Additional Name", "Segundo nombre"),
                                       _col(fila, "Last Name", "Family Name", "Apellido", "Apellidos")) if x)
        c["nombre"] = _col(fila, "Name", "Nombre completo", "Display Name", "File As") or nombres
        c["institucion"] = _col(fila, "Organization Name", "Organization 1 - Name", "Company", "Empresa", "Organización")
        c["cargo"] = _col(fila, "Organization Title", "Organization 1 - Title", "Job Title", "Cargo", "Puesto")
        c["area"] = _col(fila, "Organization Department", "Organization 1 - Department", "Department", "Departamento")
        c["notas"] = _col(fila, "Notes", "Notas")
        # Teléfonos: «Phone 1 - Label/Type» + «Phone 1 - Value»; Outlook: «Mobile Phone», «Business Phone».
        telefonos: list[tuple[list[str], str]] = []
        correos: list[str] = []
        for k in range(1, 10):
            tipo = _col(fila, f"Phone {k} - Label", f"Phone {k} - Type").upper()
            for v in _valores(_col(fila, f"Phone {k} - Value")):
                telefonos.append((["CELL"] if "MOBILE" in tipo or "CELL" in tipo or "MÓVIL" in tipo or "MOVIL" in tipo else [tipo], v))
            for v in _valores(_col(fila, f"E-mail {k} - Value")):
                if v.lower() not in correos:
                    correos.append(v.lower())
        for clave, tipo in (("Mobile Phone", "CELL"), ("Celular", "CELL"), ("Business Phone", "WORK"), ("Home Phone", "HOME"),
                            ("Primary Phone", "VOICE"), ("Teléfono", "VOICE"), ("Phone", "VOICE")):
            if (v := _col(fila, clave)):
                telefonos.append(([tipo], v))
        for clave in ("E-mail Address", "E-mail 2 Address", "Email", "Correo", "Correo electrónico"):
            if (v := _col(fila, clave).lower()) and v not in correos:
                correos.append(v)
        _repartir_telefonos(c, telefonos)
        if correos:
            c["email"] = correos[0]
            c["email_alterno"] = correos[1] if len(correos) > 1 else ""
        grupos = _valores(_col(fila, "Labels", "Group Membership", "Categories", "Etiquetas"))
        c["favorito"] = any(plano(g).lstrip("* ") == "starred" for g in grupos)
        c["etiquetas"] = grupos
        hecho = _completar(c)
        if hecho:
            contactos.append(hecho)
        if len(contactos) >= MAX_CONTACTOS:
            break
    return contactos


def decodificar(contenido: bytes) -> str:
    for juego in ("utf-8-sig", "utf-16") if contenido[:2] in (b"\xff\xfe", b"\xfe\xff") else ("utf-8-sig",):
        try:
            return contenido.decode(juego)
        except UnicodeDecodeError:
            pass
    return contenido.decode("latin-1")


def leer_archivo(nombre: str, contenido: bytes) -> list[dict]:
    """Lee un `.vcf` o un `.csv` por su contenido (el nombre solo desempata). `ValueError` si no es
    ninguno de los dos o no trae contactos."""
    texto = decodificar(contenido)
    if "BEGIN:VCARD" in texto[:20000].upper():
        contactos = leer_vcard(texto)
    elif (nombre or "").lower().endswith((".csv", ".txt")) or "," in texto.split("\n", 1)[0] or ";" in texto.split("\n", 1)[0]:
        contactos = leer_csv(texto)
    else:
        raise ValueError("El archivo no es un .vcf ni un .csv de contactos.")
    if not contactos:
        raise ValueError("El archivo no trae contactos con nombre, celular o correo.")
    return contactos


# --- duplicados -----------------------------------------------------------------------------------


def _claves(p: dict) -> dict[str, set[str]]:
    dni = digitos(p.get("dni", "") or "")
    return {
        # El DNI primero: es el único dato que no comparten dos personas (2026-12-21).
        "dni": {dni} if len(dni) == 8 else set(),
        # «Teléfono» cuenta solo si trae un celular: la central de una entidad la comparten todos sus funcionarios (2026-12-26:
        # los 16 de un ministerio salían «repetidos», y uno nuevo pasaba por la ficha de otro).
        "celular": {k for k in (clave_telefono(p.get("celular", "")), clave_telefono(p.get("telefono", ""))) if k and (len(k) == 9 and k[0] == "9" or k == clave_telefono(p.get("celular", "")))},
        "correo": {x for x in (plano(p.get("email", "")), plano(p.get("email_alterno", ""))) if x},
        "nombre": {k for k in (clave_nombre(p.get("nombre", "")),) if k},
    }


MOTIVO = {"dni": "mismo DNI", "celular": "mismo celular", "correo": "mismo correo", "nombre": "mismo nombre"}


class Indice:
    """Índice de las personas del directorio para hallar duplicados al importar o al proponer el
    remitente de la mesa virtual. Orden de la prueba: DNI, celular, correo, nombre."""

    def __init__(self, personas: list[dict]):
        self.por: dict[str, dict[str, int]] = {"dni": {}, "celular": {}, "correo": {}, "nombre": {}}
        self.personas = {p["id"]: p for p in personas}
        for p in personas:
            for tipo, claves in _claves(p).items():
                for k in claves:
                    self.por[tipo].setdefault(k, p["id"])

    def buscar(self, contacto: dict) -> tuple[int, str] | None:
        claves = _claves(contacto)
        for tipo in ("dni", "celular", "correo", "nombre"):
            for k in claves[tipo]:
                if k in self.por[tipo]:
                    return self.por[tipo][k], tipo
        return None

    def agregar(self, contacto: dict, ref: int) -> None:
        for tipo, claves in _claves(contacto).items():
            for k in claves:
                self.por[tipo].setdefault(k, ref)


def previa(contactos: list[dict], personas: list[dict]) -> list[dict]:
    """Cada contacto con su duplicado en el directorio (`duplicado`: id, nombre y motivo) o,
    si no, con el contacto anterior del MISMO archivo que repite (`repetido_de`: su número de
    fila). La acción propuesta: fusionar con el duplicado, omitir el repetido, crear lo nuevo."""
    directorio = Indice(personas)
    archivo = Indice([])
    salida = []
    for i, c in enumerate(contactos):
        item = {**c, "fila": i, "duplicado": None, "repetido_de": None}
        hallado = directorio.buscar(c)
        if hallado:
            pid, motivo = hallado
            p = directorio.personas[pid]
            item["duplicado"] = {"persona_id": pid, "nombre": p.get("nombre", ""), "cargo": p.get("cargo", ""), "motivo": MOTIVO[motivo]}
            item["accion"] = "fusionar"
        elif (rep := archivo.buscar(c)):
            item["repetido_de"] = rep[0]
            item["motivo"] = MOTIVO[rep[1]]
            item["accion"] = "omitir"
        else:
            item["accion"] = "crear"
        archivo.agregar(c, i)
        salida.append(item)
    return salida


def fusionar(persona: dict, contacto: dict, protegidos: set[str] = frozenset()) -> dict:
    """Los cambios que el contacto aporta a una persona ya registrada: SOLO rellena lo vacío
    (nunca pisa un dato), pone el segundo correo o número en su campo alterno, suma etiquetas y
    añade la nota si no estaba. `protegidos`: campos que no se tocan (los que dicta una cuenta)."""
    cambios: dict = {}

    def poner(campo: str, valor: str) -> None:
        if valor and campo not in protegidos and not (persona.get(campo) or "").strip() and campo not in cambios:
            cambios[campo] = valor

    for campo in ("cargo", "area", "telefono"):
        poner(campo, contacto.get(campo, ""))
    # Celular: si ya tiene otro, el nuevo va a teléfono (si está libre).
    cel = contacto.get("celular", "")
    if cel:
        if not (persona.get("celular") or "").strip():
            poner("celular", cel)
        elif clave_telefono(cel) != clave_telefono(persona.get("celular", "")) and clave_telefono(cel) != clave_telefono(persona.get("telefono", "")):
            poner("telefono", cel)
    # Correos: el que no tenga, en el primero libre.
    tiene = {plano(persona.get("email", "")), plano(persona.get("email_alterno", ""))}
    for correo in (contacto.get("email", ""), contacto.get("email_alterno", "")):
        if correo and plano(correo) not in tiene:
            if not (persona.get("email") or "").strip() and "email" not in cambios:
                poner("email", correo)
            else:
                poner("email_alterno", correo)
            tiene.add(plano(correo))
    nota = (contacto.get("notas") or "").strip()
    if nota and "notas" not in protegidos and plano(nota) not in plano(persona.get("notas", "")):
        previas = (persona.get("notas") or "").strip()
        cambios["notas"] = f"{previas}\n{nota}" if previas else nota
    etiquetas = limpiar_etiquetas([*(persona.get("etiquetas") or []), *(contacto.get("etiquetas") or [])])
    if [plano(e) for e in etiquetas] != [plano(e) for e in (persona.get("etiquetas") or [])]:
        cambios["etiquetas"] = etiquetas
    return cambios


def institucion_por_nombre(texto: str, instituciones: list[dict]) -> dict | None:
    """La institución del directorio cuyo nombre o siglas es exactamente ese texto (sin tildes ni
    mayúsculas). Si hay varias con el mismo nombre, no se adivina; si varias comparten las siglas porque unas son oficinas
    de otra («SUNAT» y su Intendencia de Ayacucho), es la entidad."""
    t = plano(texto)
    if not t:
        return None
    hallados = [i for i in instituciones if t in (plano(i.get("nombre", "")), plano(i.get("siglas", "")))]
    activos = [i for i in hallados if i.get("activo", True)] or hallados
    if len(activos) > 1:
        padres = {i["id"]: i.get("parent_id") for i in instituciones}

        def cuelga_de(i: int, de: int) -> bool:
            vistos: set[int] = set()
            while (i := padres.get(i)) and i not in vistos:
                if i == de:
                    return True
                vistos.add(i)
            return False

        arriba = [a for a in activos if all(b is a or cuelga_de(b["id"], a["id"]) for b in activos)]
        return arriba[0] if arriba else None
    return activos[0] if activos else None


# --- exportar a vCard 3.0 -------------------------------------------------------------------------


def _escapar(v: str) -> str:
    return (v or "").replace("\\", "\\\\").replace("\n", "\\n").replace(",", "\\,").replace(";", "\\;")


def _plegar(linea: str) -> str:
    """Líneas de 75 octetos como mucho (RFC 6350 §3.2), sin cortar un carácter UTF-8."""
    salida, actual, largo = [], "", 0
    for ch in linea:
        n = len(ch.encode("utf-8"))
        if largo + n > (75 if not salida else 74):
            salida.append(actual)
            actual, largo = "", 0
        actual += ch
        largo += n
    salida.append(actual)
    return "\r\n ".join(salida)


def _tel_internacional(numero: str) -> str:
    n = normalizar_celular(numero)
    return f"+51{n}" if re.fullmatch(r"9\d{8}", n) else n


def a_vcard(personas: list[dict]) -> str:
    """Las personas (con `institucion_nombre`) como un `.vcf` que importan Google Contacts, Android
    e iPhone. Persona: nombre, cargo, institucion_nombre, area, celular, telefono, anexo, email,
    email_alterno, oficina, notas, etiquetas."""
    tarjetas = []
    for p in personas:
        nombre = (p.get("nombre") or "").strip()
        if not nombre:
            continue
        # Con nombres y apellidos aparte (2026-10-23), el N: los lleva en su sitio (apellidos;nombres).
        if p.get("apellidos") or p.get("nombres"):
            n = f"N:{_escapar(p.get('apellidos') or '')};{_escapar(p.get('nombres') or '')};;;"
        else:
            n = f"N:;{_escapar(nombre)};;;"
        lineas = ["BEGIN:VCARD", "VERSION:3.0", f"FN:{_escapar(nombre)}", n]
        if p.get("institucion_nombre") or p.get("area"):
            lineas.append(f"ORG:{_escapar(p.get('institucion_nombre', ''))}" + (f";{_escapar(p['area'])}" if p.get("area") else ""))
        titulo = p.get("cargo") or p.get("organizacion_cargo") or ""
        if titulo:
            lineas.append(f"TITLE:{_escapar(titulo)}")
        if p.get("celular"):
            lineas.append(f"TEL;TYPE=CELL:{_tel_internacional(p['celular'])}")
        if p.get("celular2"):
            lineas.append(f"TEL;TYPE=CELL:{_tel_internacional(p['celular2'])}")
        if p.get("telefono"):
            fijo = p["telefono"] + (f" anexo {p['anexo']}" if p.get("anexo") else "")
            lineas.append(f"TEL;TYPE=WORK:{_escapar(fijo)}")
        elif p.get("anexo"):
            lineas.append(f"TEL;TYPE=WORK:{_escapar('anexo ' + p['anexo'])}")
        if p.get("email"):
            lineas.append(f"EMAIL;TYPE=WORK:{_escapar(p['email'])}")
        if p.get("email_alterno"):
            lineas.append(f"EMAIL;TYPE=HOME:{_escapar(p['email_alterno'])}")
        if p.get("oficina"):
            lineas.append(f"ADR;TYPE=WORK:;;{_escapar(p['oficina'])};;;;")
        if p.get("etiquetas"):
            lineas.append("CATEGORIES:" + ",".join(_escapar(e) for e in p["etiquetas"]))
        if p.get("notas"):
            lineas.append(f"NOTE:{_escapar(p['notas'])}")
        lineas.append("END:VCARD")
        tarjetas.append("\r\n".join(_plegar(x) for x in lineas))
    return "\r\n".join(tarjetas) + ("\r\n" if tarjetas else "")


# --- el remitente de la mesa de partes virtual como contacto --------------------------------------

ETIQUETA_MESA = "Mesa de Partes"


def propuesta_remitente(r: dict) -> dict:
    """Lo que la mesa virtual propone llevar al directorio del remitente de un trámite (Edison
    2026-10-12: «eso de datos personales podemos usarlo para el directorio, para tener contacto»).
    Solo lo necesario para el contacto: nombre, cargo, celular y correo de la persona; razón social,
    RUC, correo, teléfono y dirección de la entidad. El documento de identidad de una persona no
    pasa al directorio (Ley 29733: lo mínimo para la finalidad)."""
    celular = normalizar_celular(r.get("telefono", ""))
    correo = (r.get("correo") or "").strip().lower()
    if r.get("tipo_persona") == "juridica":
        institucion = {"nombre": (r.get("nombre") or "").strip(), "ruc": digitos(r.get("doc_numero", "")), "email": correo,
                       "telefono": celular, "direccion": (r.get("direccion") or "").strip()}
        persona = None
        if (r.get("representante") or "").strip():
            persona = {"nombre": r["representante"].strip(), "cargo": (r.get("cargo") or "").strip(), "celular": celular, "email": correo,
                       "etiquetas": [ETIQUETA_MESA]}
        return {"persona": persona, "institucion": institucion}
    # El cargo de quien firma, cuando lo pide el registro de la Mesa de Partes (2026-11-15, `con_cargo`: el contacto se crea con
    # los datos del documento); en la mesa virtual, una persona natural sigue sin cargo.
    return {"persona": {"nombre": (r.get("nombre") or "").strip(), "cargo": (r.get("cargo") or "").strip() if r.get("con_cargo") else "",
                        "celular": celular, "email": correo, "etiquetas": [ETIQUETA_MESA]}, "institucion": None}

def cargo_sin_lugar(cargo: str, ficha) -> str:
    """Quita del cargo el lugar que ya está en los campos de la ficha (2026-10-27, Edison: «Secretario general de Ayacucho:
    ese lugar no va en el cargo; el lugar tiene su sitio»): el nexo («de», «del», «en», con o sin artículo) seguido,
    si lo hay, de «región», «provincia de», «distrito de», «departamento de» o «ciudad de», y de las palabras del
    departamento, la provincia, el distrito o el centro poblado de la ficha. Un lugar que NO es el de la ficha se queda
    («Regidor de Huanta» en alguien de Lima no se toca: no sabemos si sobra). Nada más se toca."""
    propios = [getattr(ficha, c, "") or "" for c in ("departamento", "provincia", "distrito", "centro_poblado")]
    alias: list[str] = []
    for lugar in propios:
        if not lugar.strip():
            continue
        alias += [lugar, f"región {lugar}", f"región de {lugar}", f"departamento de {lugar}", f"provincia de {lugar}",
                  f"distrito de {lugar}", f"ciudad de {lugar}"]
    return recortar_cargo(cargo, alias)

# --- la descarga con alcance (2026-10-27) -----------------------------------------------------------------------
# Edison: «antes de descargar, elegir: todo, por departamento, por institución u organización, solo los destacados…;
# y el .md bien organizado visualmente para compartir en grupos de Telegram o por chat». La web filtra y agrupa como en
# la lista y manda los grupos con los ids en su orden; aquí solo se da forma. Sin emojis (paneles limpios).

COLUMNAS_EXCEL = [
    ("Grupo", 28), ("Subgrupo", 28), ("Nombre", 32), ("Tratamiento", 12), ("Cargo en la institución", 28), ("Institución", 36),
    ("Siglas", 12), ("Organización", 32), ("Siglas org.", 12), ("Cargo en la organización", 26), ("Celular", 14), ("Otro celular", 14), ("Teléfono", 14),
    ("Anexo", 8), ("Correo", 30), ("Departamento", 14), ("Provincia", 14), ("Distrito", 18), ("Centro poblado", 18),
    ("Dirección", 24), ("Etiquetas", 24), ("Favorito", 9), ("Destacado", 10),
]


def _contar(grupo: dict, filas: dict) -> int:
    return len({i for i in grupo.get("ids", []) if i in filas} | {i for s in grupo.get("subgrupos", []) for i in s.get("ids", []) if i in filas})


def _legible(numero: str) -> str:
    """«987654321» → «987 654 321»; otro número, tal cual."""
    n = normalizar_celular(numero)
    return f"{n[:3]} {n[3:6]} {n[6:]}" if re.fullmatch(r"9\d{8}", n) else (numero or "").strip()


def _entidad_md(f: dict, cubiertos: tuple[str, ...]) -> str:
    """La entidad en el .md, sin lo que ya dicen los títulos (2026-10-27, Edison: «el nombre del sindicato y el lugar se
    repiten»): la organización sale si no se agrupó por organización; la institución, si no se agrupó por ella ni por
    organización (bajo el título de su organización, el empleador sobra; quien no tiene organización sí lo lleva), no es
    la misma organización y su nombre no está dentro del de la organización. Con sus siglas entre paréntesis."""
    inst = (f.get("institucion_nombre") or "").strip()
    org = (f.get("organizacion") or "").strip()
    porg, pinst = plano(org), plano(inst)
    partes = []
    ver_inst = (inst and "institucion" not in cubiertos and "organizacion" not in cubiertos
                and pinst != porg and not (porg and pinst and pinst in porg))
    if ver_inst:
        partes.append(inst + (f" ({f['institucion_siglas']})" if f.get("institucion_siglas") else ""))
    if org and "organizacion" not in cubiertos:
        partes.append(org + (f" ({f['organizacion_siglas']})" if f.get("organizacion_siglas") else ""))
    return " · ".join(partes)


def _lugar_md(f: dict, cubiertos: tuple[str, ...]) -> str:
    """El lugar en el .md, sin lo que ya dice el título del grupo: agrupado por lugar o distrito, solo el centro poblado;
    por departamento, provincia y distrito; por provincia, el distrito; sin agrupar por lugar, el lugar entero."""
    niveles = [(f.get(c) or "").strip() for c in ("departamento", "provincia", "distrito")]
    cp = (f.get("centro_poblado") or "").strip()
    if not niveles[0]:
        return "" if "lugar" in cubiertos else (f.get("lugar") or "").strip()
    if "lugar" in cubiertos or "distrito" in cubiertos:
        return cp
    if "provincia" in cubiertos:
        return ", ".join(x for x in (niveles[2], cp) if x)
    if "departamento" in cubiertos:
        return ", ".join(x for x in (niveles[1], niveles[2], cp) if x)
    return ", ".join(x for x in (*niveles, cp) if x)


def _campos_md(f: dict, con_notas: bool, cubiertos: tuple[str, ...] = (), marcar_destacados: bool = True) -> dict[str, str]:
    """Lo que el .md dice de un contacto, en lista o en tabla (2026-10-27/28, Edison: «más ordenado, sin abrumar»): el
    nombre («(destacado)» solo si se baja todo), los dos cargos sin repetir, la entidad y el lugar si los títulos no los
    dicen, los teléfonos, los correos y las notas si se piden. Nada de etiquetas (son del sistema)."""
    nombre = f["nombre"].strip() + (" (destacado)" if marcar_destacados and f.get("destacado") else "")
    cargos = list(dict.fromkeys(x for x in ((f.get("organizacion_cargo") or "").strip(), (f.get("cargo") or "").strip()) if x))
    telefonos = []
    for campo in ("celular", "celular2", "telefono"):
        v = (f.get(campo) or "").strip()
        if v:
            rotulo = "Tel." if campo == "telefono" and not es_celular_peruano(v) else "Cel."
            telefonos.append(f"{rotulo} {_legible(v)}" + (f" anexo {f['anexo']}" if campo == "telefono" and f.get("anexo") else ""))
    correos = [x for x in ((f.get("email") or "").strip(), (f.get("email_alterno") or "").strip()) if x]
    notas = " ".join((f.get("notas") or "").split()) if con_notas else ""
    return {"nombre": nombre, "cargo": " · ".join(cargos), "entidad": _entidad_md(f, cubiertos), "lugar": _lugar_md(f, cubiertos),
            "telefono": " · ".join(telefonos), "correo": " · ".join(correos), "notas": notas}


def _ficha_md(f: dict, con_notas: bool, cubiertos: tuple[str, ...] = (), marcar_destacados: bool = True) -> list[str]:
    """Un contacto como ítem de lista: el nombre en negrita y el cargo; debajo, una línea por dato que haya."""
    d = _campos_md(f, con_notas, cubiertos, marcar_destacados)
    base = f["nombre"].strip()
    primera = f"**{base}**" + d["nombre"][len(base):] + (f" · {d['cargo']}" if d["cargo"] else "")
    lineas = [f"- {primera}"]
    for linea in (d["entidad"], d["lugar"], " · ".join(x for x in (d["telefono"], d["correo"]) if x), f"Notas: {d['notas']}" if d["notas"] else ""):
        if linea:
            lineas.append(f"  {linea}")
    return lineas


# Las columnas de la tabla (2026-10-28, Edison: «que me dé la opción de tablas; unos la quieren en lista, otros en tabla»):
# Nombre, Cargo y Teléfono siempre; Entidad, Lugar, Correo y Notas solo si alguno de la tabla los tiene.
COLUMNAS_MD = (("nombre", "Nombre"), ("cargo", "Cargo"), ("entidad", "Entidad"), ("lugar", "Lugar"), ("telefono", "Teléfono"),
               ("correo", "Correo"), ("notas", "Notas"))
SIEMPRE_MD = {"nombre", "cargo", "telefono"}


def _celda(texto: str) -> str:
    return " ".join((texto or "").split()).replace("|", "\\|")


def _tabla_md(ids: list[int], filas: dict, con_notas: bool, cubiertos: tuple[str, ...], marcar_destacados: bool) -> list[str]:
    datos = [_campos_md(filas[i], con_notas, cubiertos, marcar_destacados) for i in ids if i in filas]
    cols = [(k, r) for k, r in COLUMNAS_MD if k in SIEMPRE_MD or any(d[k] for d in datos)]
    salida = ["| " + " | ".join(r for _, r in cols) + " |", "|" + "|".join(" --- " for _ in cols) + "|"]
    for d in datos:
        celdas = [f"**{_celda(d['nombre'])}**" if k == "nombre" else _celda(d[k]) for k, _ in cols]
        salida.append("| " + " | ".join(celdas) + " |")
    return salida


# Las columnas que se eligen (2026-10-28, Edison: «que pueda generar tablas como esta, en varias combinaciones»: N.º,
# Municipalidad, Gremio o sindicato, Nombre, Cargo, Lugar, Teléfono y las abreviaturas al pie). Cada una con su título
# propio y, la institución y la organización, en siglas si se pide.
ELEGIBLES_MD = {"numero": "N.º", "institucion": "Institución", "organizacion": "Organización", "nombre": "Nombre", "cargo": "Cargo",
                "cargo_institucion": "Cargo en la institución", "cargo_organizacion": "Cargo en la organización", "lugar": "Lugar",
                "telefono": "Teléfono", "correo": "Correo", "notas": "Notas"}


def _institucion_tabla(f: dict, cubiertos: tuple[str, ...]) -> tuple[str, str]:
    """(nombre, siglas) de la institución para su columna, con la regla de `_entidad_md`: no sale si los títulos la dicen
    o si es la misma organización (o está dentro de su nombre)."""
    inst, org = (f.get("institucion_nombre") or "").strip(), (f.get("organizacion") or "").strip()
    pinst, porg = plano(inst), plano(org)
    if not inst or "institucion" in cubiertos or "organizacion" in cubiertos or pinst == porg or (porg and pinst in porg):
        return "", ""
    return inst, (f.get("institucion_siglas") or "").strip()


def _celdas_elegidas(f: dict, columnas: list[dict], con_notas: bool, cubiertos: tuple[str, ...], marcar_destacados: bool,
                     leyenda: dict[str, str]) -> dict[str, str]:
    """Lo de cada columna elegida para un contacto; las siglas usadas van a `leyenda` (siglas → nombre)."""
    d = _campos_md(f, con_notas, cubiertos, marcar_destacados)
    siglas_en = {c["clave"] for c in columnas if c.get("siglas")}

    def entidad(nombre: str, siglas: str, clave: str) -> str:
        if clave in siglas_en and siglas and plano(siglas) != plano(nombre):
            leyenda.setdefault(siglas, nombre)
            return siglas
        return nombre

    org = (f.get("organizacion") or "").strip() if "organizacion" not in cubiertos else ""
    return {**d, "institucion": entidad(*_institucion_tabla(f, cubiertos), "institucion"),
            "organizacion": entidad(org, (f.get("organizacion_siglas") or "").strip(), "organizacion") if org else "",
            "cargo_institucion": (f.get("cargo") or "").strip(), "cargo_organizacion": (f.get("organizacion_cargo") or "").strip()}


def _tabla_elegida(ids: list[int], filas: dict, columnas: list[dict], con_notas: bool, cubiertos: tuple[str, ...],
                   marcar_destacados: bool, leyenda: dict[str, str], desde: int) -> list[str]:
    """Una tabla con las columnas elegidas, en su orden y con sus títulos; una columna que nadie llena no sale (salvo N.º y
    Nombre). `desde`: el N.º de la primera fila (la numeración sigue de una tabla a la siguiente)."""
    datos = [_celdas_elegidas(filas[i], columnas, con_notas, cubiertos, marcar_destacados, leyenda) for i in ids if i in filas]
    cols = [c for c in columnas if c["clave"] in ("numero", "nombre") or any(d.get(c["clave"]) for d in datos)]
    salida = ["| " + " | ".join(_celda(c.get("rotulo") or ELEGIBLES_MD[c["clave"]]) for c in cols) + " |",
              "|" + "|".join(" --- " for _ in cols) + "|"]
    for n, d in enumerate(datos, start=desde):
        celdas = [str(n) if c["clave"] == "numero" else f"**{_celda(d['nombre'])}**" if c["clave"] == "nombre" else _celda(d[c["clave"]])
                  for c in cols]
        salida.append("| " + " | ".join(celdas) + " |")
    return salida


def _ficha_elegida(f: dict, columnas: list[dict], con_notas: bool, cubiertos: tuple[str, ...], marcar_destacados: bool,
                   leyenda: dict[str, str], numero: int) -> list[str]:
    """Un contacto como ficha a medida (2026-10-28, Edison: «para formato lista, varias variedades similares»): «1. **Nombre**»
    (con N.º elegido; si no, «- **Nombre**») y debajo una línea «Rótulo: valor» por cada dato elegido que tenga, en el orden
    elegido. La sangría de cuatro espacios mantiene los datos dentro del ítem aunque el número tenga dos cifras."""
    d = _celdas_elegidas(f, columnas, con_notas, cubiertos, marcar_destacados, leyenda)
    base = f["nombre"].strip()
    numerar = any(c["clave"] == "numero" for c in columnas)
    salida = [f"{f'{numero}.' if numerar else '-'} **{base}**{d['nombre'][len(base):]}"]
    sangria = "    " if numerar else "  "
    for c in columnas:
        valor = d.get(c["clave"], "") if c["clave"] not in ("numero", "nombre") else ""
        if valor:
            salida.append(f"{sangria}- {c.get('rotulo') or ELEGIBLES_MD[c['clave']]}: {' '.join(valor.split())}")
    return salida


def a_markdown(grupos: list[dict], filas: dict, titulo: str, descripcion: str = "", con_notas: bool = False, hoy: date | None = None,
               agrupar: list[str] | tuple[str, ...] = (), marcar_destacados: bool = True, estilo: str = "lista",
               columnas: list[dict] | None = None, seguido: bool = False, lugar_comun: str = "", conteo_titulos: bool = True,
               abreviaturas: bool = True, nota: str = "") -> str:
    """Los contactos como `.md` para compartir: título, fecha y conteo; un `##` por grupo y un `###` por subgrupo, cada
    uno con cuántos trae. En `estilo` «lista», cada contacto es un ítem con el nombre en negrita y su cargo y, debajo, solo
    lo que los títulos no dicen (`agrupar`: los modos de los títulos), los teléfonos y el correo; en «tabla», una tabla por
    grupo con esas mismas cosas en columnas. Los ids que no están en `filas` se omiten.

    `columnas` ([{clave, rotulo, siglas}], claves de `ELEGIBLES_MD`) fija qué datos salen, en qué orden y con qué rótulo:
    en tabla, como columnas; en lista, como fichas («1. Nombre» y debajo «Rótulo: valor»). Con siglas, la institución o la
    organización salen abreviadas y, con `abreviaturas`, explicadas al pie. `seguido`: todos sin títulos de grupo, en el
    orden de los grupos, en una tabla o una lista (lo que los títulos decían vuelve a los datos); la numeración sigue de
    un grupo al siguiente. `lugar_comun` («departamento», «provincia» o «distrito»): hasta dónde el título ya dice el
    lugar. `conteo_titulos`: cuántos trae cada título. `nota`: un párrafo al final, tal como se escribe."""
    hoy = hoy or date.today()
    tabla = estilo == "tabla"
    elegidas = [c for c in (columnas or []) if c.get("clave") in ELEGIBLES_MD]
    sola = seguido
    con_notas = con_notas or any(c["clave"] == "notas" for c in elegidas)
    cubiertos = tuple(a for a in ((() if sola else tuple(agrupar)) + ((lugar_comun,) if lugar_comun else ())) if a)
    total = len({i for g in grupos for i in (g.get("ids", []) + [j for s in g.get("subgrupos", []) for j in s.get("ids", [])]) if i in filas})
    conteo = f"{total} contacto{'s' if total != 1 else ''}" + ("" if marcar_destacados else f" destacado{'s' if total != 1 else ''}")
    salida = [f"# {titulo.strip() or 'Contactos'}", "", f"{hoy.strftime('%d/%m/%Y')} · {conteo}"
              + (f" · {descripcion.strip()}" if descripcion.strip() else "")]
    leyenda: dict[str, str] = {}
    numero = [1]

    def bloque(ids: list[int]) -> list[str]:
        if elegidas and tabla:
            hechos = _tabla_elegida(ids, filas, elegidas, con_notas, cubiertos, marcar_destacados, leyenda, numero[0])
            numero[0] += len(hechos) - 2
            return [""] + hechos
        if elegidas:
            salida_fichas = []
            for i in ids:
                salida_fichas += [""] + _ficha_elegida(filas[i], elegidas, con_notas, cubiertos, marcar_destacados, leyenda, numero[0])
                numero[0] += 1
            return salida_fichas
        if tabla:
            return [""] + _tabla_md(ids, filas, con_notas, cubiertos, marcar_destacados)
        return [linea for i in ids for linea in [""] + _ficha_md(filas[i], con_notas, cubiertos, marcar_destacados)]

    for paso in _recorrido(grupos, filas, sola, conteo_titulos):
        if paso[0] == "titulo":
            salida += ["", "#" * paso[1] + " " + paso[2]]
        else:
            salida += bloque(paso[1])
    if leyenda and abreviaturas:
        salida += ["", _abreviaturas(leyenda)]
    if nota.strip():
        salida += ["", nota.strip()]
    return "\n".join(salida) + "\n"


def _abreviaturas(leyenda: dict[str, str]) -> str:
    return "Abreviaturas: " + "; ".join(f"{s}: {n}" for s, n in sorted(leyenda.items(), key=lambda x: plano(x[0]))) + "."


def _recorrido(grupos: list[dict], filas: dict, sola: bool, conteo_titulos: bool):
    """El orden del archivo, el mismo para el .md y el cuadro: ("titulo", 2|3, texto) por grupo y subgrupo que traiga a
    alguien (con cuántos, si se pide) y ("ids", [ids]) por cada tanda de contactos. `sola`: una sola tanda con todos, en
    el orden de los grupos y sin títulos."""
    if sola:
        vistos: dict[int, None] = {}
        for g in grupos:
            for i in g.get("ids", []) + [j for s in g.get("subgrupos", []) for j in s.get("ids", [])]:
                if i in filas:
                    vistos.setdefault(i)
        yield ("ids", list(vistos))
        return
    for g in grupos:
        n = _contar(g, filas)
        if not n:
            continue
        if g.get("titulo"):
            yield ("titulo", 2, f"{g['titulo']}" + (f" ({n})" if conteo_titulos else ""))
        propios = [i for i in g.get("ids", []) if i in filas]
        if propios:
            yield ("ids", propios)
        for s in g.get("subgrupos", []):
            ids = [i for i in s.get("ids", []) if i in filas]
            if ids:
                yield ("titulo", 3, f"{s.get('titulo') or 'Otros'}" + (f" ({len(ids)})" if conteo_titulos else ""))
                yield ("ids", ids)


# El cuadro sin columnas elegidas: lo de cada día, quién es, qué hace, dónde y cómo ubicarlo.
COLUMNAS_CUADRO = [{"clave": c, "rotulo": "", "siglas": c == "institucion"}
                   for c in ("numero", "nombre", "cargo", "institucion", "organizacion", "telefono")]


def a_cuadro(grupos: list[dict], filas: dict, titulo: str, descripcion: str = "", hoy: date | None = None,
             agrupar: list[str] | tuple[str, ...] = (), marcar_destacados: bool = True, columnas: list[dict] | None = None,
             seguido: bool = False, lugar_comun: str = "", conteo_titulos: bool = True, abreviaturas: bool = True,
             nota: str = "") -> dict:
    """El directorio como cuadro para dibujar (2026-12-21, Edison: «generar imagen y pdf desde directorio, similar a lo
    que hace la Agenda»): la tabla a medida del .md (`a_markdown` con `estilo="tabla"`) ya resuelta en celdas, para que la
    web la dibuje en un lienzo (PNG) o en páginas A4 (PDF) sin repetir aquí ni allá cómo se escribe cada dato.

    Devuelve {titulo, subtitulo, columnas: [{clave, rotulo}], bloques, abreviaturas, nota}; cada bloque es
    {"titulo", "nivel"} (el de un grupo o subgrupo) o {"filas": [[celda, …]]}. Las columnas son las mismas en todo el
    cuadro, para que las tablas de los grupos se lean alineadas: una que nadie llena no sale (salvo N.º y Nombre). La
    numeración sigue de un grupo al siguiente. El DNI no es una columna elegible: no sale nunca."""
    hoy = hoy or date.today()
    elegidas = [c for c in (columnas or []) if c.get("clave") in ELEGIBLES_MD] or COLUMNAS_CUADRO
    con_notas = any(c["clave"] == "notas" for c in elegidas)
    cubiertos = tuple(a for a in ((() if seguido else tuple(agrupar)) + ((lugar_comun,) if lugar_comun else ())) if a)
    leyenda: dict[str, str] = {}
    bloques: list[dict] = []
    for paso in _recorrido(grupos, filas, seguido, conteo_titulos):
        if paso[0] == "titulo":
            bloques.append({"titulo": paso[2], "nivel": paso[1]})
        else:
            bloques.append({"datos": [_celdas_elegidas(filas[i], elegidas, con_notas, cubiertos, marcar_destacados, leyenda)
                                      for i in paso[1]]})
    todos = [d for b in bloques for d in b.get("datos", [])]
    cols = [c for c in elegidas if c["clave"] in ("numero", "nombre") or any(d.get(c["clave"]) for d in todos)]
    numero = 1
    for b in bloques:
        if "datos" in b:
            b["filas"] = []
            for d in b.pop("datos"):
                b["filas"].append([str(numero) if c["clave"] == "numero" else " ".join((d.get(c["clave"]) or "").split()) for c in cols])
                numero += 1
    total = len(todos)
    conteo = f"{total} contacto{'s' if total != 1 else ''}" + ("" if marcar_destacados else f" destacado{'s' if total != 1 else ''}")
    # Las siglas que de verdad salen: las de una columna que quedó en el cuadro.
    usadas = {celda for b in bloques for f in b.get("filas", []) for celda in f}
    leyenda = {s: n for s, n in leyenda.items() if s in usadas}
    return {
        "titulo": titulo.strip() or "Contactos",
        "subtitulo": f"{hoy.strftime('%d/%m/%Y')} · {conteo}" + (f" · {descripcion.strip()}" if descripcion.strip() else ""),
        "columnas": [{"clave": c["clave"], "rotulo": (c.get("rotulo") or "").strip() or ELEGIBLES_MD[c["clave"]]} for c in cols],
        "bloques": [b for b in bloques if "titulo" in b or b["filas"]],
        "abreviaturas": _abreviaturas(leyenda) if abreviaturas and leyenda else "",
        "nota": nota.strip(),
    }


def a_excel(grupos: list[dict], filas: dict, titulo: str = "Contactos", con_notas: bool = False) -> bytes:
    """Los contactos como `.xlsx`: una fila por contacto con su grupo y subgrupo, encabezado fijo, filtros y anchos
    legibles (como el registro de visitas); las notas, en la última columna solo si se piden."""
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill

    columnas = COLUMNAS_EXCEL + ([("Notas", 40)] if con_notas else [])
    libro = Workbook()
    hoja = libro.active
    hoja.title = (titulo or "Contactos")[:31].replace("/", "-")
    hoja.append([c for c, _ in columnas])
    for celda in hoja[1]:
        celda.font = Font(bold=True)
        celda.fill = PatternFill("solid", fgColor="EDEDED")

    def fila_de(f: dict, grupo: str, subgrupo: str) -> list:
        valores = [grupo, subgrupo, f.get("nombre", ""), f.get("tratamiento", ""), f.get("cargo", ""), f.get("institucion_nombre", ""),
                   f.get("institucion_siglas", ""), f.get("organizacion", ""), f.get("organizacion_siglas", ""), f.get("organizacion_cargo", ""), f.get("celular", ""),
                   f.get("celular2", ""), f.get("telefono", ""), f.get("anexo", ""),
                   " · ".join(x for x in (f.get("email", ""), f.get("email_alterno", "")) if x), f.get("departamento", ""),
                   f.get("provincia", ""), f.get("distrito", ""), f.get("centro_poblado", ""), f.get("direccion", ""),
                   ", ".join(f.get("etiquetas") or []), "Sí" if f.get("favorito") else "", "Sí" if f.get("destacado") else ""]
        return valores + ([f.get("notas", "")] if con_notas else [])

    for g in grupos:
        for i in g.get("ids", []):
            if i in filas:
                hoja.append(fila_de(filas[i], g.get("titulo", ""), ""))
        for s in g.get("subgrupos", []):
            for i in s.get("ids", []):
                if i in filas:
                    hoja.append(fila_de(filas[i], g.get("titulo", ""), s.get("titulo", "")))
    for i, (_, ancho) in enumerate(columnas, start=1):
        hoja.column_dimensions[hoja.cell(row=1, column=i).column_letter].width = ancho
    for fila in hoja.iter_rows(min_row=2):
        for celda in fila:
            celda.alignment = Alignment(vertical="top", wrap_text=True)
    hoja.freeze_panes = "C2"
    hoja.auto_filter.ref = hoja.dimensions
    salida = io.BytesIO()
    libro.save(salida)
    return salida.getvalue()


# --- la edición en masa (2026-10-28) ----------------------------------------------------------------------------
# Edison: «marcar varios contactos, o todos los de un grupo, y editarlos en masa: institución, cargo, lugar, etiquetas y
# destacados; que simule primero y muestre cuántos cambia». Aquí, puro: qué cambiaría en una ficha.

def cambios_en_masa(f: dict, cambio: dict, destacada: bool, con_cuenta: bool, lugar_nuevo: dict | None) -> dict:
    """Los campos que cambian en la ficha `f` (un dict como `resumen_persona`) con `cambio` (lo pedido: `institucion`
    como {"id": …} o {"id": None} para quitarla; `cargo`, `organizacion_cargo`, `organizacion` y `organizacion_siglas` como texto; `agregar_etiquetas`,
    `quitar_etiquetas` como listas; `destacar` True o False). `lugar_nuevo` es el lugar ya resuelto
    ({departamento, provincia, distrito, ubigeo}) o None si no se cambia. El cargo de quien tiene cuenta no se toca
    (lo dicta la cuenta: se cambia en Mi perfil o en Administración). Devuelve {campo: valor nuevo}."""
    salida: dict = {}
    inst = cambio.get("institucion")
    if inst is not None and (inst.get("id") or None) != (f.get("institucion_id") or None):
        salida["institucion_id"] = inst.get("id") or None
    for campo, largo in (("cargo", 200), ("organizacion_cargo", 120), ("organizacion", 200), ("organizacion_siglas", 40)):
        v = cambio.get(campo)
        if v is None or (campo == "cargo" and con_cuenta):
            continue
        v = " ".join(str(v).split())[:largo]
        if v != (f.get(campo) or ""):
            salida[campo] = v
    if lugar_nuevo is not None:
        for campo in ("departamento", "provincia", "distrito"):
            if (lugar_nuevo.get(campo) or "") != (f.get(campo) or ""):
                salida.update({k: lugar_nuevo.get(k, "") for k in ("departamento", "provincia", "distrito", "ubigeo")})
                break
    agregar = limpiar_etiquetas(cambio.get("agregar_etiquetas") or [])
    quitar = {plano(e) for e in cambio.get("quitar_etiquetas") or []}
    if agregar or quitar:
        actuales = list(f.get("etiquetas") or [])
        nuevas = [e for e in actuales if plano(e) not in quitar]
        for e in agregar:
            if plano(e) not in {plano(x) for x in nuevas}:
                nuevas.append(e)
        if nuevas != actuales:
            salida["etiquetas"] = nuevas
    if cambio.get("destacar") is not None and bool(cambio["destacar"]) != destacada:
        salida["destacado"] = bool(cambio["destacar"])
    return salida
