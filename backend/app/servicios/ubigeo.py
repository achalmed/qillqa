"""UBIGEO (2026-10-27): el lugar del Directorio por código INEI, en vez del texto libre `lugar`.

El 2026-10-27 la bandeja de personas agrupaba tres veces el mismo distrito («Andrés Avelino Cáceres, Huamanga»,
«Andrés Avelino Cáceres Dorregaray, Huamanga», «Ayacucho, Huamanga, Andrés Avelino Cáceres»). Edison pidió un
formulario exacto: departamento, provincia, distrito, centro poblado si aplica y dirección si aplica. Aquí vive:

  · el CATÁLOGO (`app/datos/ubigeo.csv`, 1892 distritos con su código INEI; `scripts/ubigeo_catalogo.py` lo regenera),
    en memoria y en la forma de árbol que piden los selectores de la web (`arbol`);
  · `resolver`: los tres nombres que eligió el formulario → nombres canónicos y código (el código es del nivel que se
    conoce: `050000` solo departamento, `050100` hasta la provincia, `050101` el distrito);
  · `parsear`: un lugar ESCRITO («Ayacucho, Huamanga, Andrés Avelino Cáceres, Jr. Lima 123») → sus partes, con la
    misma regla con que el despacho normalizó sus textos el 2026-10-27: manda el token más específico (distrito >
    provincia > departamento), un nombre que es capital de un distrito lo nombra («San Francisco» es la capital de
    Ayna) y queda como centro poblado, lo que no se reconoce es centro poblado (lo primero) o dirección (si trae
    número o empieza como una vía: Av., Jr., Mz., Lt.…). Una provincia sola resuelve a su capital (código `XXYY01`)
    y un departamento solo, a la suya (`XX0101`). Ante un nombre repetido en varios departamentos («San Juan
    Bautista» hay tres), gana el del departamento por defecto (`config.ubigeo_defecto`, `UBIGEO_DEFECTO` en el .env);
  · `lugar_de`: el texto derivado «Departamento, Provincia, Distrito[, Centro poblado][, dirección]» que conservan
    `personas.lugar`, la bandeja, los filtros y las exportaciones (nadie lo escribe ya a mano: se recalcula al guardar);
  · `aplicar`: lo que hace el endpoint con una ficha que llega: si trae los campos nuevos, se resuelven; si trae solo
    `lugar` (un cliente viejo o una carga por API), se parsea; lo que no se reconoce se conserva como texto.
Sin base de datos: puro, con pruebas en `tests/test_ubigeo.py`.
"""

from __future__ import annotations

import csv
import json
import re
import unicodedata
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

from app.config import config

RUTA = Path(__file__).resolve().parents[1] / "datos" / "ubigeo.csv"
LARGOS = {"departamento": 60, "provincia": 60, "distrito": 80, "centro_poblado": 120, "direccion": 200}
CAMPOS = ("departamento", "provincia", "distrito", "centro_poblado", "direccion")
# Cómo empieza una dirección (y no un centro poblado): una vía, una manzana, un número.
_VIA = re.compile(
    r"^(av\.?|avenida|jr\.?|jiron|calle|ca\.?|psje\.?|pasaje|pje\.?|mz\.?|manzana|lt\.?|lote|urb\.?|urbanizacion|"
    r"carretera|km\.?|prolongacion|prolg?\.?|alameda|plaza|plazuela|parque|s/n|int\.?|piso|oficina|of\.?|"
    r"edificio|edif\.?|block|bloque|dpto\.?|departamento|asoc\.?|asociacion|coop\.?|cooperativa|aa\.?\s*hh\.?|"
    r"a\.?\s*h\.?|pp\.?\s*jj\.?|cuadra|cdra\.?|ref\.?|referencia|frente|altura|esquina|esq\.?|costado)(\s|$)"
)


def normal(texto: str | None) -> str:
    """Sin tildes, en minúsculas y con un solo espacio: así se comparan los nombres (la ñ se compara como n)."""
    sin = "".join(c for c in unicodedata.normalize("NFD", (texto or "").casefold()) if unicodedata.category(c) != "Mn")
    return re.sub(r"\s+", " ", sin).strip()


def limpio(texto: str | None, largo: int = 200) -> str:
    return re.sub(r"\s+", " ", texto or "").strip()[:largo]


@dataclass(frozen=True)
class Distrito:
    ubigeo: str
    departamento: str
    provincia: str
    distrito: str
    capital: str

    @property
    def cod_dep(self) -> str:
        return self.ubigeo[:2]

    @property
    def cod_prov(self) -> str:
        return self.ubigeo[:4]


@dataclass
class Lugar:
    """Un lugar resuelto. `ubigeo` es del nivel conocido («» si el departamento no está en el catálogo)."""
    departamento: str = ""
    provincia: str = ""
    distrito: str = ""
    centro_poblado: str = ""
    direccion: str = ""
    ubigeo: str = ""
    # Lo que `parsear` no pudo ubicar y descartó (nombres de otro departamento o provincia, en conflicto).
    descartado: list[str] = field(default_factory=list)

    @property
    def texto(self) -> str:
        return lugar_de(self.departamento, self.provincia, self.distrito, self.centro_poblado, self.direccion)


class Catalogo:
    def __init__(self, distritos: list[Distrito]):
        self.distritos = distritos
        self.por_codigo = {d.ubigeo: d for d in distritos}
        self.departamentos: dict[str, str] = {}
        self.provincias: dict[str, str] = {}
        self._dep_por_nombre: dict[str, str] = {}
        self._prov_por_nombre: dict[str, list[str]] = {}
        self._dist_por_nombre: dict[str, list[Distrito]] = {}
        self._capital_por_nombre: dict[str, list[Distrito]] = {}
        for d in distritos:
            self.departamentos.setdefault(d.cod_dep, d.departamento)
            self.provincias.setdefault(d.cod_prov, d.provincia)
            self._dep_por_nombre.setdefault(normal(d.departamento), d.cod_dep)
            provs = self._prov_por_nombre.setdefault(normal(d.provincia), [])
            if d.cod_prov not in provs:
                provs.append(d.cod_prov)
            self._dist_por_nombre.setdefault(normal(d.distrito), []).append(d)
            if d.capital and normal(d.capital) != normal(d.distrito):
                self._capital_por_nombre.setdefault(normal(d.capital), []).append(d)

    # --- consultas ---------------------------------------------------------------------------

    def departamento(self, nombre: str) -> str | None:
        return self._dep_por_nombre.get(normal(nombre))

    def provincias_llamadas(self, nombre: str) -> list[str]:
        return list(self._prov_por_nombre.get(normal(nombre), []))

    def distritos_llamados(self, nombre: str, dentro: str = "") -> list[Distrito]:
        """Los distritos con ese nombre exacto o, si no hay, el único cuyo nombre EMPIEZA así («Andrés Avelino
        Cáceres» → «… Dorregaray»); `dentro` acota a un código de departamento o provincia."""
        k = normal(nombre)
        exactos = [d for d in self._dist_por_nombre.get(k, []) if d.ubigeo.startswith(dentro)]
        if exactos or len(k) < 4:
            return exactos
        prefijo = [d for d in self.distritos if d.ubigeo.startswith(dentro) and normal(d.distrito).startswith(k + " ")]
        return prefijo if len(prefijo) == 1 else []

    def capitales_llamadas(self, nombre: str, dentro: str = "") -> list[Distrito]:
        return [d for d in self._capital_por_nombre.get(normal(nombre), []) if d.ubigeo.startswith(dentro)]

    def capital_de(self, codigo: str) -> Distrito | None:
        """El distrito capital de una provincia (`XXYY` → `XXYY01`) o de un departamento (`XX` → `XX0101`)."""
        codigo = codigo[:4] if len(codigo) >= 4 else codigo[:2] + "01"
        d = self.por_codigo.get(codigo + "01")
        if d is None:
            d = next((x for x in self.distritos if x.ubigeo.startswith(codigo)), None)
        return d

    def arbol(self) -> list[dict]:
        salida: dict[str, dict] = {}
        for d in self.distritos:
            dep = salida.setdefault(d.cod_dep, {"codigo": d.cod_dep, "nombre": d.departamento, "provincias": {}})
            prov = dep["provincias"].setdefault(d.cod_prov, {"codigo": d.cod_prov, "nombre": d.provincia, "distritos": []})
            prov["distritos"].append({"codigo": d.ubigeo, "nombre": d.distrito})
        return [{**dep, "provincias": list(dep["provincias"].values())} for dep in salida.values()]


@lru_cache(maxsize=1)
def catalogo() -> Catalogo:
    with RUTA.open(encoding="utf-8", newline="") as f:
        # El INEI escribe algunas capitales con un guion («Pampa - Cangallo», la de Los Morochucos); aquí van con espacio,
        # que es como la gente las escribe y como se guardan en el centro poblado (2026-10-27).
        filas = [Distrito(r["ubigeo"], r["departamento"], r["provincia"], r["distrito"], re.sub(r"\s*-\s*", " ", r.get("capital") or ""))
                 for r in csv.DictReader(f)]
    return Catalogo(sorted(filas, key=lambda d: d.ubigeo))


@lru_cache(maxsize=1)
def palabras_de_lugar() -> frozenset[str]:
    """Las palabras (sin tildes, de tres letras o más) de los nombres de departamentos, provincias y distritos: para no
    tomar un lugar por el tema de un asunto (servicios/conocimiento/competencia.py, 2026-12-24)."""
    return frozenset(p for d in catalogo().distritos for n in (d.departamento, d.provincia, d.distrito)
                     for p in normal(n).split() if len(p) > 2)


def departamento_del_despacho() -> str:
    """El nombre del departamento de la entidad: DEPARTAMENTO_DESPACHO tal como está en el catálogo (sin distinguir tildes
    ni mayúsculas) o escrito, si no está; sin él, el de UBIGEO_DEFECTO; sin ninguno, vacío. Nada de la entidad en el código."""
    cat = catalogo()
    escrito = (config.departamento_despacho or "").strip()
    if escrito:
        codigo = cat.departamento(escrito)
        return cat.departamentos.get(codigo, escrito) if codigo else escrito
    return cat.departamentos.get((config.ubigeo_defecto or "")[:2], "")


@lru_cache(maxsize=1)
def arbol_json() -> str:
    """El catálogo para la web, serializado una vez (es el mismo para todos y no cambia hasta reiniciar). `despacho`: el
    departamento de la entidad, el lugar con que abre Contactos (2026-11-14)."""
    return json.dumps({"defecto": config.ubigeo_defecto, "despacho": departamento_del_despacho(),
                       "departamentos": catalogo().arbol()}, ensure_ascii=False)


def lugar_de(departamento: str = "", provincia: str = "", distrito: str = "", centro_poblado: str = "", direccion: str = "") -> str:
    """«Departamento, Provincia, Distrito[, Centro poblado][, dirección]»."""
    return ", ".join(x for x in (departamento, provincia, distrito, centro_poblado, direccion) if x and x.strip())


def resolver(departamento: str, provincia: str = "", distrito: str = "") -> Lugar:
    """Los nombres elegidos (o escritos) → nombres canónicos y código. Un nombre que no está en el catálogo se conserva
    tal cual, y el código se queda en el último nivel conocido."""
    cat = catalogo()
    r = Lugar(departamento=limpio(departamento, 60), provincia=limpio(provincia, 60), distrito=limpio(distrito, 80))
    if not r.departamento:
        r.provincia, r.distrito = "", ""
        return r
    cod_dep = cat.departamento(r.departamento)
    if cod_dep is None:
        return r
    r.departamento, r.ubigeo = cat.departamentos[cod_dep], cod_dep + "0000"
    if not r.provincia:
        r.distrito = ""
        return r
    provs = [c for c in cat.provincias_llamadas(r.provincia) if c.startswith(cod_dep)]
    if not provs:
        return r
    r.provincia, r.ubigeo = cat.provincias[provs[0]], provs[0] + "00"
    if not r.distrito:
        return r
    dists = cat.distritos_llamados(r.distrito, provs[0])
    if dists:
        r.distrito, r.ubigeo = dists[0].distrito, dists[0].ubigeo
    return r


def parece_direccion(texto: str) -> bool:
    k = normal(texto)
    return bool(re.search(r"\d", k)) or bool(_VIA.match(k))


def parsear(texto: str | None) -> Lugar | None:
    """Un lugar escrito → `Lugar`, o None si no se reconoce ningún departamento, provincia ni distrito."""
    partes = [limpio(p) for p in re.split(r"[,;]", texto or "") if limpio(p)]
    if not partes:
        return None
    cat = catalogo()
    defecto = (config.ubigeo_defecto or "")[:2]
    # «Lima Metropolitana» es la provincia de Lima (1501), no el departamento.
    metropolitana = [i for i, p in enumerate(partes) if normal(p) in ("lima metropolitana", "lima provincia")]
    partes = ["Lima" if i in metropolitana else p for i, p in enumerate(partes)]
    deps = {i: cat.departamento(p) for i, p in enumerate(partes) if cat.departamento(p) and i not in metropolitana}
    # Un nombre que es un departamento nombra al departamento («San Martín», «La Libertad», «Ucayali»), no al distrito o la
    # provincia homónimos de otro lado; solo deja de ser departamento si otra parte lo sitúa en otro («Ucayali» en Loreto).
    def es_otro_lugar(i: int) -> bool:
        return i in deps and not any(j != i and (deps.get(j) not in (None, deps[i]) or any(not c.startswith(deps[i]) for c in cat.provincias_llamadas(partes[j]))) for j in range(len(partes)))
    provs = {i: cat.provincias_llamadas(p) for i, p in enumerate(partes) if cat.provincias_llamadas(p) and not es_otro_lugar(i)}
    for i in metropolitana:
        provs[i] = ["1501"]

    # Los distritos que nombra cada parte (por su nombre o por su capital). Gana el que más evidencia tiene en las demás
    # partes (su provincia vale 2, su departamento 1); a igual evidencia, el del departamento por defecto; después, el de la
    # provincia capital del departamento dicho; después, el que es capital de su provincia («Sancos» es la capital de
    # Huanca Sancos, no el de Lucanas); después, el nombre propio del distrito sobre el de una capital; y por
    # último, la parte más a la derecha (el formato pone el distrito al final). Si aun así empatan dos distritos de una
    # misma parte, no se adivina (ver abajo).
    candidatos: list[tuple[tuple[int, bool, bool, bool, bool, int], Distrito, str, int]] = []
    for i, p in enumerate(partes):
        if es_otro_lugar(i) or i in metropolitana:
            continue
        opciones = [(d, "") for d in cat.distritos_llamados(p)] + [(d, d.capital) for d in cat.capitales_llamadas(p)]
        for d, cp in opciones:
            evidencia, en_su_capital = 0, False
            for j in range(len(partes)):
                if j == i:
                    continue
                if d.cod_prov in provs.get(j, []):
                    evidencia += 2
                if deps.get(j) == d.cod_dep:
                    evidencia += 1
                    # Un departamento dicho apunta a su provincia capital, como la regla de la entidad: «Miraflores, Lima»
                    # es el de la provincia de Lima, no el de Yauyos.
                    en_su_capital = d.cod_prov == d.cod_dep + "01"
            candidatos.append(((evidencia, d.cod_dep == defecto, en_su_capital, d.ubigeo.endswith("01"), not cp, i), d, cp, i))
    r = Lugar()
    usados: set[int] = set()
    if candidatos:
        # Un nombre que llevan varios distritos sin nada más que los distinga («Miraflores» está en Lima, Arequipa, Huánuco y
        # Yauyos) no se adivina: el primero del catálogo ponía Arequipa al «Miraflores» de la ciudad de un teléfono
        # (2026-12-22). Se queda como texto escrito, sin ubigeo; con su provincia o departamento dicho, sí se resuelve.
        mejor = max(c[0] for c in candidatos)
        if len({c[1].ubigeo for c in candidatos if c[0] == mejor}) > 1:
            return None
        _, d, cp, i = max(candidatos, key=lambda c: c[0])
        usados.add(i)
        r.centro_poblado = cp if normal(cp) != normal(d.distrito) else ""
    else:
        # Sin distrito: la provincia o el departamento se quedan en su nivel (no se inventa una capital), salvo el
        # departamento o la provincia POR DEFECTO, que resuelven al distrito por defecto (la regla de la entidad:
        # «Ayacucho» o «Huamanga» solos son la ciudad de Ayacucho).
        codigo = ""
        for i, codigos in provs.items():
            coherentes = [c for c in codigos if any(c.startswith(dep) for dep in deps.values())] or codigos
            codigo = next((c for c in coherentes if c.startswith(defecto)), coherentes[0])
            break
        if not codigo and deps:
            codigo = next(iter(deps.values()))
        if not codigo:
            return None
        por_defecto = config.ubigeo_defecto or ""
        if por_defecto.startswith(codigo) and por_defecto in cat.por_codigo:
            d = cat.por_codigo[por_defecto]
        else:
            r.departamento = cat.departamentos[codigo[:2]]
            r.provincia = cat.provincias[codigo] if len(codigo) == 4 else ""
            r.ubigeo = codigo + "00" if len(codigo) == 4 else codigo + "0000"
            d = None
    if d is not None:
        r.departamento, r.provincia, r.distrito, r.ubigeo = d.departamento, d.provincia, d.distrito, d.ubigeo
    # Lo demás: lo que ya nombra el lugar elegido se omite; su capital es el centro poblado; otro departamento u otra
    # provincia es un conflicto y se descarta; lo que queda es el centro poblado (lo primero) o la dirección.
    sueltos: list[str] = []
    cod_dep, cod_prov = r.ubigeo[:2], r.ubigeo[:4]
    for i, p in enumerate(partes):
        if i in usados:
            continue
        k = normal(p)
        if (d is not None and k == normal(d.distrito)) or deps.get(i) == cod_dep or (r.provincia and cod_prov in provs.get(i, [])):
            continue
        if d is not None and d.capital and k == normal(d.capital):
            r.centro_poblado = r.centro_poblado or d.capital
            continue
        if deps.get(i) or provs.get(i):
            r.descartado.append(p)
            continue
        sueltos.append(p)
    direccion: list[str] = []
    for p in sueltos:
        if not r.centro_poblado and not parece_direccion(p) and not direccion:
            r.centro_poblado = p[:LARGOS["centro_poblado"]]
        else:
            direccion.append(p)
    r.direccion = ", ".join(direccion)[:LARGOS["direccion"]]
    return r


def aplicar(obj, datos) -> None:
    """Pone en `obj` (una Persona o una Institución) el lugar que trae `datos` (la entrada del endpoint; los campos que
    no vienen son None y no tocan nada). Con los campos nuevos, se resuelven; con solo `lugar`, se parsea; y
    `obj.lugar`, si existe, queda como el texto derivado."""
    estructurados = {c: getattr(datos, c, None) for c in ("departamento", "provincia", "distrito")}
    cp, direccion, lugar = getattr(datos, "centro_poblado", None), getattr(datos, "direccion", None), getattr(datos, "lugar", None)
    tiene_lugar = hasattr(obj, "lugar")
    if any(v is not None for v in estructurados.values()):
        r = resolver(estructurados["departamento"] or "", estructurados["provincia"] or "", estructurados["distrito"] or "")
        obj.departamento, obj.provincia, obj.distrito, obj.ubigeo = r.departamento, r.provincia, r.distrito, r.ubigeo
    elif tiene_lugar and lugar is not None and limpio(lugar, 120) != (obj.lugar or ""):
        r = parsear(lugar)
        if r is None:
            # Texto que no se reconoce: se conserva tal cual, sin lugar estructurado.
            obj.departamento = obj.provincia = obj.distrito = obj.ubigeo = ""
            if cp is None:
                obj.centro_poblado = ""
            if direccion is None and hasattr(obj, "direccion"):
                obj.direccion = ""
            obj.lugar = limpio(lugar, 120)
            _aplicar_cp_direccion(obj, cp, direccion)
            return
        obj.departamento, obj.provincia, obj.distrito, obj.ubigeo = r.departamento, r.provincia, r.distrito, r.ubigeo
        if cp is None:
            obj.centro_poblado = r.centro_poblado
        if direccion is None and hasattr(obj, "direccion"):
            obj.direccion = r.direccion
    _aplicar_cp_direccion(obj, cp, direccion)
    if tiene_lugar and (any(v is not None for v in estructurados.values()) or lugar is not None or cp is not None or direccion is not None):
        obj.lugar = lugar_de(obj.departamento, obj.provincia, obj.distrito, obj.centro_poblado,
                             getattr(obj, "direccion", "") if hasattr(obj, "direccion") else "")[:120]
    if hasattr(obj, "region") and obj.departamento:
        obj.region = obj.departamento


def _aplicar_cp_direccion(obj, cp: str | None, direccion: str | None) -> None:
    if cp is not None:
        obj.centro_poblado = limpio(cp, LARGOS["centro_poblado"])
    if direccion is not None and hasattr(obj, "direccion"):
        obj.direccion = limpio(direccion, LARGOS["direccion"])
