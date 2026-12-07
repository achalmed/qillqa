#!/usr/bin/env python3
"""Genera `backend/app/datos/ubigeo.csv`, el catálogo de ubigeos (INEI) que usa el Directorio.

Uso:
    python3 scripts/ubigeo_catalogo.py --desde <carpeta con ubigeo_{departamento,provincia,distrito}.csv>
    python3 scripts/ubigeo_catalogo.py            # los descarga de la fuente a una carpeta temporal

Fuente: https://github.com/achalmed/ubigeo-peru (MIT; bifurcación de jmcastagnetto/ubigeo-peru-aumentado, con DOI en
Zenodo), la misma que el conector `datafw/connectors/ubigeo/`. De sus columnas se toman solo el código INEI y los
nombres: el resto (superficie, IDH, pobreza) no es del Directorio.

Los nombres de la fuente van en MAYÚSCULAS y sin tildes («ANDRES AVELINO CACERES DORREGARAY»). El catálogo se escribe
en su forma legible, en este orden de confianza:
  1. los distritos de Ayacucho, con el nombre del catálogo de Qillqasqa (`qillqasqa/catalogos/distritos_ayacucho.csv`,
     revisado a mano, con tildes);
  2. cuando la capital del distrito (o de la provincia) lleva el mismo nombre que él, el nombre acentuado de la
     columna `capital` de la fuente (1534 de los 1893 distritos, 109 de las 196 provincias);
  3. si no, el nombre en mayúscula inicial con las tildes del diccionario `TILDES` (apellidos y topónimos frecuentes:
     «Víctor», «Páucar», «Bongará»); lo que no está ahí queda sin tilde y la web lo encuentra igual, porque compara
     sin tildes.
La columna `capital` se conserva porque sirve de alias al reconocer un lugar escrito («San Francisco» es la capital de
Ayna; «Chiquintirca», la de Anco).
"""

from __future__ import annotations

import argparse
import csv
import io
import os
import re
import sys
import tempfile
import unicodedata
import urllib.request
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
SALIDA = RAIZ / "backend" / "app" / "datos" / "ubigeo.csv"
FUENTE = "https://raw.githubusercontent.com/achalmed/ubigeo-peru/main"
NIVELES = ("departamento", "provincia", "distrito")

# Palabras que van en minúscula dentro de un nombre («Paucar del Sara Sara», «Villa María del Triunfo»).
MINUSCULAS = {"de", "del", "la", "las", "los", "y", "e", "el"}
# Tildes de topónimos y apellidos frecuentes en los nombres del INEI (clave: sin tildes, en minúsculas).
TILDES = {
    "ancash": "Áncash", "apurimac": "Apurímac", "huanuco": "Huánuco", "junin": "Junín", "martin": "Martín",
    "bongara": "Bongará", "rodriguez": "Rodríguez", "asuncion": "Asunción", "fermin": "Fermín", "paucar": "Páucar",
    "victor": "Víctor", "union": "Unión", "convencion": "Convención", "sanchez": "Sánchez", "carrion": "Carrión",
    "julcan": "Julcán", "chimu": "Chimú", "maranon": "Marañón", "concepcion": "Concepción", "canete": "Cañete",
    "huarochiri": "Huarochirí", "oyon": "Oyón", "ramon": "Ramón", "azangaro": "Azángaro", "huancane": "Huancané",
    "roman": "Román", "caceres": "Cáceres", "purus": "Purús", "camana": "Camaná", "caraveli": "Caravelí",
    "celendin": "Celendín", "contumaza": "Contumazá", "jaen": "Jaén", "huaytara": "Huaytará", "huamalies": "Huamalíes",
    "bolivar": "Bolívar", "chepen": "Chepén", "viru": "Virú", "morropon": "Morropón", "jose": "José", "maria": "María",
    "jesus": "Jesús", "andres": "Andrés", "simon": "Simón", "tupac": "Túpac", "huaman": "Huamán", "pucara": "Pucará",
    "rio": "Río", "cristobal": "Cristóbal", "jeronimo": "Jerónimo", "nicolas": "Nicolás", "sebastian": "Sebastián",
    "joaquin": "Joaquín", "ines": "Inés", "agustin": "Agustín", "ramirez": "Ramírez", "chavez": "Chávez",
    "gonzalez": "González", "lopez": "López", "perez": "Pérez", "garcia": "García", "gutierrez": "Gutiérrez",
    "fernandez": "Fernández", "hernandez": "Hernández", "dominguez": "Domínguez", "velasquez": "Velásquez",
    "vasquez": "Vásquez", "quinones": "Quiñones", "leon": "León", "nunez": "Núñez", "hector": "Héctor", "cesar": "César",
    "raul": "Raúl", "ruben": "Rubén", "angel": "Ángel", "lamud": "Lámud", "chiquian": "Chiquián", "llamellin": "Llamellín",
    "santo": "Santo", "tomas": "Tomás", "leoncio": "Leoncio", "ucayali": "Ucayali", "piura": "Piura", "atico": "Atico",
    "chachas": "Chachas", "huaral": "Huaral", "cocachacra": "Cocachacra", "mañazo": "Mañazo", "manazo": "Mañazo",
    "caylloma": "Caylloma", "mollebaya": "Mollebaya", "bolognesi": "Bolognesi", "fitzcarrald": "Fitzcarrald",
    "acari": "Acarí", "yauyos": "Yauyos", "pacaran": "Pacarán", "canta": "Canta", "sayan": "Sayán", "mala": "Mala",
    "maras": "Maras", "lares": "Lares", "yucay": "Yucay", "huaro": "Huaro", "ccatca": "Ccatca", "ccarhuayo": "Ccarhuayo",
    "espinar": "Espinar", "chamaca": "Chamaca", "colquemarca": "Colquemarca", "livitaca": "Livitaca", "llusco": "Llusco",
    "quinota": "Quiñota", "santo tomas": "Santo Tomás", "velille": "Velille", "capacmarca": "Capacmarca",
}


def normal(texto: str) -> str:
    """Sin tildes, en minúsculas y con un solo espacio: la forma en que se comparan los nombres."""
    sin = "".join(c for c in unicodedata.normalize("NFD", texto.casefold()) if unicodedata.category(c) != "Mn")
    return re.sub(r"\s+", " ", sin).strip()


def legible(mayusculas: str) -> str:
    """«PAUCAR DEL SARA SARA» → «Páucar del Sara Sara»: mayúscula inicial, nexos en minúscula y las tildes del diccionario."""
    palabras = re.sub(r"\s+", " ", mayusculas).strip().split(" ")
    salida = []
    for k, p in enumerate(palabras):
        clave = normal(p)
        if clave in TILDES:
            salida.append(TILDES[clave])
        elif k > 0 and clave in MINUSCULAS:
            salida.append(p.lower())
        else:
            salida.append(p.capitalize())
    return " ".join(salida)


def leer(carpeta: Path, nivel: str) -> list[dict]:
    ruta = carpeta / f"ubigeo_{nivel}.csv"
    with ruta.open(encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def descargar(destino: Path) -> None:
    for nivel in NIVELES:
        url = f"{FUENTE}/ubigeo_{nivel}.csv"
        print(f"  descargando {url}")
        with urllib.request.urlopen(url, timeout=60) as r:  # noqa: S310 (fuente fija y pública)
            (destino / f"ubigeo_{nivel}.csv").write_bytes(r.read())


def nombres_ayacucho() -> dict[str, str]:
    """Los distritos de Ayacucho con tildes, del catálogo de Qillqasqa, por su clave sin tildes."""
    base = Path(os.environ.get("QILLQASQA_DIR") or RAIZ.parent / "qillqasqa")
    ruta = base / "qillqasqa" / "catalogos" / "distritos_ayacucho.csv"
    if not ruta.is_file():
        print(f"  (sin {ruta}: los distritos de Ayacucho salen por la regla general)")
        return {}
    salida = {}
    with ruta.open(encoding="utf-8", newline="") as f:
        for fila in csv.DictReader(f):
            nombre = re.sub(r"\s*\(.*\)\s*$", "", fila["distrito"]).strip()
            salida[(normal(fila["provincia"]), normal(nombre))] = nombre
    return salida


def _capital_si_coincide(nombre_mayus: str, capital: str) -> str | None:
    capital = re.sub(r"\s+", " ", capital or "").strip()
    if capital and capital != "NA" and normal(capital) == normal(nombre_mayus):
        return capital
    return None


def generar(carpeta: Path, salida: Path) -> int:
    deps = leer(carpeta, "departamento")
    provs = leer(carpeta, "provincia")
    dists = leer(carpeta, "distrito")
    ayacucho = nombres_ayacucho()

    nombre_dep = {d["inei"][:2]: legible(d["departamento"]) for d in deps}
    nombre_prov = {}
    for p in provs:
        nombre_prov[p["inei"][:4]] = _capital_si_coincide(p["provincia"], p["capital"]) or legible(p["provincia"])

    filas = []
    for d in sorted(dists, key=lambda x: x["inei"]):
        codigo = d["inei"]
        if not re.fullmatch(r"\d{6}", codigo):
            print(f"  omitido (sin código INEI): {d['departamento']} / {d['provincia']} / {d['distrito']}")
            continue
        prov = nombre_prov.get(codigo[:4]) or legible(d["provincia"])
        clave = (normal(prov), normal(d["distrito"]))
        nombre = ayacucho.get(clave) or _capital_si_coincide(d["distrito"], d["capital"]) or legible(d["distrito"])
        capital = re.sub(r"\s+", " ", d["capital"] or "").strip()
        capital = "" if capital == "NA" else capital
        filas.append({"ubigeo": codigo, "departamento": nombre_dep.get(codigo[:2]) or legible(d["departamento"]),
                      "provincia": prov, "distrito": nombre, "capital": capital})

    salida.parent.mkdir(parents=True, exist_ok=True)
    buffer = io.StringIO()
    escritor = csv.DictWriter(buffer, fieldnames=["ubigeo", "departamento", "provincia", "distrito", "capital"], lineterminator="\n")
    escritor.writeheader()
    escritor.writerows(filas)
    salida.write_text(buffer.getvalue(), encoding="utf-8")
    return len(filas)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--desde", type=Path, help="carpeta con los tres CSV de la fuente ya descargados")
    ap.add_argument("--salida", type=Path, default=SALIDA)
    args = ap.parse_args()
    if args.desde:
        n = generar(args.desde, args.salida)
    else:
        with tempfile.TemporaryDirectory() as tmp:
            descargar(Path(tmp))
            n = generar(Path(tmp), args.salida)
    print(f"{args.salida}: {n} distritos")


if __name__ == "__main__":
    sys.exit(main())
