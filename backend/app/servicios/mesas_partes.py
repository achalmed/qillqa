"""MESA DE PARTES DEL DESTINATARIO (2026-10-06, pedido de Edison: «que sea fácil acceder desde la
redacción del documento al enlace de la mesa de partes, sin abrir el Directorio»).

El destinatario de un documento se guarda como texto (nombre, cargo, institución), no como un
vínculo al directorio. Aquí se reconoce su institución y se busca su mesa de partes virtual:

1. La PERSONA del directorio con ese nombre (nombre y dos apellidos al menos) → su institución.
2. Si no, la institución nombrada en el texto, con su JERARQUÍA (`nombrada`, 2026-11-10): un nombre que
   llevan varias unidades («Dirección Ejecutiva», «Oficina de Asesoría Jurídica») solo vale si el texto
   nombra también su entidad superior; dos instituciones nombradas sin parentesco entre sí no se
   resuelven a ciegas. Antes se usaba el cruce del membrete de los recibidos (`lectura.cruzar_remitente`,
   gana el nombre más largo): «Dirección Ejecutiva de Salud Ambiental de la DIRESA» salía como la
   Dirección Ejecutiva de PRONABEC y el oficio 0208 abría la mesa de PRONABEC (Edison: «esto no puede
   suceder»). Sin forma segura de saberlo no se adivina: `institucion` vacía y las `candidatas` con
   su ruta, para elegir.
3. Si no, el CARGO de autoridad: «Alcalde Distrital de X» → «Municipalidad Distrital de X»,
   «Gobernador Regional de X» → «Gobierno Regional de X», «Ministro de X» → «Ministerio de X»,
   «Director Regional de Educación de X» → «Dirección Regional de Educación de X».

La mesa de partes es la de la institución o, si una dependencia no tiene la suya, la de la entidad
de la que depende (se sube por `parent_id`): `url_mesa_partes` o un enlace de tipo `mesa_partes`.
Puras salvo `cargar`; probadas en tests/test_mesas_partes.py.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.servicios.lectura import normalizar

@dataclass
class Directorio:
    """Lo que hace falta del directorio, en memoria (unas 2000 instituciones: cabe)."""

    instituciones: dict[int, dict] = field(default_factory=dict)
    personas: list[dict] = field(default_factory=list)
    mesas_por_enlace: dict[int, str] = field(default_factory=dict)
    # La página donde la entidad deja consultar un trámite (enlace de tipo «seguimiento», 2026-10-22).
    seguimiento_por_enlace: dict[int, str] = field(default_factory=dict)
    # Índices por nombre y siglas normalizados, hechos una vez (la lista de las que faltan resuelve cientos de documentos).
    _claves: dict[str, list[int]] | None = field(default=None, repr=False)
    _unicos: dict[str, int] | None = field(default=None, repr=False)


async def cargar(sesion: AsyncSession) -> Directorio:
    from app.modelos import Enlace, Institucion, Persona

    d = Directorio()
    for i in (await sesion.execute(select(Institucion).where(Institucion.activo.is_(True)))).scalars():
        d.instituciones[i.id] = {
            "id": i.id, "nombre": i.nombre, "siglas": i.siglas or "", "parent_id": i.parent_id,
            "url_mesa_partes": i.url_mesa_partes or "", "url_oficial": i.url_oficial or "",
            "recepcion_canal": i.recepcion_canal or "", "recepcion_dato": i.recepcion_dato or "",
            "recepcion_nota": i.recepcion_nota or "",
            "email": i.email or "", "telefono": i.telefono or "",
        }
    for p in (await sesion.execute(select(Persona).where(Persona.activo.is_(True)))).scalars():
        d.personas.append({"id": p.id, "nombre": p.nombre, "cargo": p.cargo or "", "institucion_id": p.institucion_id,
                           "email": p.email or "", "celular": p.celular or "", "telefono": p.telefono or ""})
    for e in (await sesion.execute(select(Enlace).where(Enlace.tipo.in_(("mesa_partes", "seguimiento"))))).scalars():
        (d.mesas_por_enlace if e.tipo == "mesa_partes" else d.seguimiento_por_enlace).setdefault(e.institucion_id, e.url)
    return d


def destinos_de(campos: dict) -> list[dict]:
    """Los destinatarios de un documento: [{nombre, cargo, institucion}]. Varios van en líneas de
    `destinatario_nombre` como «Nombre — Cargo u órgano» (formulario del destinatario)."""
    lineas = [l.strip() for l in (campos.get("destinatario_nombre") or "").splitlines() if l.strip()]
    institucion = (campos.get("destinatario_institucion") or "").strip()
    if len(lineas) > 1:
        salida = []
        for l in lineas:
            nombre, _, cargo = l.partition(" — ")
            salida.append({"nombre": nombre.strip(), "cargo": cargo.strip(), "institucion": ""})
        return salida
    cargo = (campos.get("destinatario_cargo") or "").strip()
    # Dirigido solo al cargo («Director de la Dirección Regional Agraria de…») también hay destinatario (2026-12-11).
    if not lineas and not institucion and not cargo:
        return []
    nombre = lineas[0] if lineas else ""
    if " — " in nombre:
        nombre, _, cargo2 = nombre.partition(" — ")
        cargo = cargo or cargo2
    return [{"nombre": nombre.strip(), "cargo": cargo.strip(), "institucion": institucion}]


# «Alcalde Distrital de Chaclacayo» → «Municipalidad Distrital de Chaclacayo»…
_CARGOS = (
    (re.compile(r"\balcalde(?:sa)?\s+(distrital|provincial)\s+de\s+(.+)", re.I), r"municipalidad \1 de \2"),
    (re.compile(r"\balcalde(?:sa)?\s+de\s+(?:la\s+)?municipalidad\s+(.+)", re.I), r"municipalidad \1"),
    (re.compile(r"\bgobernador(?:a)?\s+regional\s+de\s+(.+)", re.I), r"gobierno regional de \1"),
    (re.compile(r"\bministr[oa]\s+de\s+(.+)", re.I), r"ministerio de \1"),
    (re.compile(r"\bdirector(?:a)?\s+regional\s+de\s+(.+)", re.I), r"dirección regional de \1"),
    (re.compile(r"\badministrador(?:a)?\s+local\s+de\s+agua\s+(.+)", re.I), r"administración local de agua \1"),
)


def _unicos(d: Directorio) -> dict[str, int]:
    """Nombre normalizado → id, solo de los nombres que lleva UNA institución: un homónimo nunca se
    toma por su nombre."""
    if d._unicos is None:
        vistos: dict[str, list[int]] = {}
        for i in d.instituciones.values():
            vistos.setdefault(normalizar(i["nombre"]), []).append(i["id"])
        d._unicos = {n: ids[0] for n, ids in vistos.items() if len(ids) == 1}
    return d._unicos


def _claves(d: Directorio) -> dict[str, list[int]]:
    """Nombre completo (12 letras y dos palabras al menos) o siglas (4 letras al menos, sin espacios),
    normalizados → los ids que los llevan."""
    if d._claves is None:
        d._claves = {}
        for i in d.instituciones.values():
            n, s = normalizar(i["nombre"]), normalizar(i["siglas"])
            for clave in {n if len(n) >= 12 and len(n.split()) >= 2 else "", s if len(s) >= 4 and " " not in s else ""} - {""}:
                d._claves.setdefault(clave, []).append(i["id"])
    return d._claves


def _por_cargo(cargo: str, por_nombre: dict[str, int]) -> int | None:
    cargo = re.sub(r"\([^)]*\)", " ", cargo or "")  # «Ministro de Salud (MINSA)»: las siglas entre paréntesis sobran
    for patron, plantilla in _CARGOS:
        m = patron.search(cargo)
        if m:
            buscado = normalizar(m.expand(plantilla)).strip(" .,")
            if buscado in por_nombre:
                return por_nombre[buscado]
    return None


def ancestros(iid: int, d: Directorio) -> list[int]:
    """Los ids de las entidades superiores, de la inmediata a la raíz (corta en un ciclo)."""
    salida: list[int] = []
    actual = d.instituciones.get(iid)
    while actual and actual["parent_id"] and actual["parent_id"] not in salida and actual["parent_id"] != iid:
        salida.append(actual["parent_id"])
        actual = d.instituciones.get(actual["parent_id"])
    return salida


def ruta(iid: int, d: Directorio) -> str:
    """«Dirección Ejecutiva · Consejo Directivo · PRONABEC»: la unidad y sus superiores, para que un
    homónimo se vea en pantalla."""
    partes = []
    for j in [iid, *ancestros(iid, d)]:
        i = d.instituciones.get(j)
        if i:
            partes.append(i["siglas"] or i["nombre"] if j != iid else i["nombre"])
    return " · ".join(partes)


def _relacionadas(a: int, b: int, d: Directorio) -> bool:
    return a == b or a in ancestros(b, d) or b in ancestros(a, d)


def nombrada(texto: str, d: Directorio) -> tuple[int | None, list[int]]:
    """(id, candidatas) de la institución que nombra el texto del destinatario, respetando la jerarquía.

    Se nombra una institución con su nombre completo (12 letras y dos palabras al menos) o sus siglas
    (4 letras al menos, sin espacios). Un nombre o unas siglas que llevan varias instituciones:
    - si son de una misma familia (una es superior de las otras), vale la de más arriba;
    - si son de entidades distintas («Dirección Ejecutiva» de PRONABEC, del CEC, de una Red de Salud),
      solo vale la que tiene nombrada en el texto, con OTRO nombre o siglas, a una superior suya (saltando las de nombre genérico o repetido).
    Es FIRME lo nombrado que es una entidad raíz o que tiene en el texto a alguna superior suya; una
    dependencia sin su entidad en el texto cede ante lo firme que no es de su familia. Si lo que queda es
    una sola cadena (la unidad y sus superiores), gana la más específica; si son instituciones sin
    parentesco entre sí, no hay respuesta segura: (None, candidatas). Puro."""
    zona = f" {normalizar(texto)} "
    if not zona.strip():
        return None, []
    por_clave = _claves(d)
    # Lo que aparece; un nombre contenido en otro que también aparece («Dirección Regional de Salud»
    # dentro de «Dirección Regional de Salud de Ayacucho») no cuenta.
    vistas = [c for c in por_clave if f" {c} " in zona]
    vistas = [c for c in vistas if not any(c != m and f" {c} " in f" {m} " for m in vistas)]
    claves_de: dict[int, set[str]] = {}
    for c in vistas:
        for iid in por_clave[c]:
            claves_de.setdefault(iid, set()).add(c)

    def nombrada_aparte(iid: int, clave: str) -> bool:
        """¿El texto nombra a `iid` con algo distinto de `clave`?"""
        return bool(claves_de.get(iid, set()) - {clave})

    def nombrada_arriba(iid: int, clave: str) -> bool:
        """Alguna superior nombrada aparte, saltando solo las de nombre genérico o repetido («Despacho Ministerial»):
        una superior con nombre propio que el texto no nombra («Red de Salud Norte») corta."""
        for a in ancestros(iid, d):
            if nombrada_aparte(a, clave):
                return True
            n = normalizar(d.instituciones[a]["nombre"]) if a in d.instituciones else ""
            if len(por_clave.get(n, [])) == 1:
                return False
        return False

    validas: set[int] = set()
    for c in vistas:
        ids = por_clave[c]
        if len(ids) == 1:
            validas.add(ids[0])
        elif all(_relacionadas(a, b, d) for a in ids for b in ids):
            validas.add(min(ids, key=lambda iid: len(ancestros(iid, d))))
        else:
            # Basta una superior nombrada: la inmediata suele ser otro homónimo («Secretaría General · Despacho Ministerial · MEF»).
            validas.update(iid for iid in ids if nombrada_arriba(iid, c))
    candidatas = sorted(claves_de, key=lambda iid: (iid not in validas, ruta(iid, d)))
    if not validas:
        return None, candidatas

    def firme(iid: int) -> bool:
        propias = claves_de.get(iid, set())
        return not d.instituciones[iid]["parent_id"] or any(claves_de.get(a, set()) - propias for a in ancestros(iid, d))

    firmes = {i for i in validas if firme(i)}
    quedan = (firmes | {i for i in validas - firmes if all(_relacionadas(i, f, d) for f in firmes)}) if firmes else validas
    if any(not _relacionadas(a, b, d) for a in quedan for b in quedan):
        return None, candidatas
    # Una sola cadena: la más específica es la que tiene a las demás por superiores.
    return max(quedan, key=lambda iid: len(ancestros(iid, d))), []


def reconocer(destino: dict, d: Directorio) -> tuple[dict | None, dict | None, str]:
    """(institución, persona, cómo se reconoció) de un destinatario."""
    inst, persona, como, _c = reconocer_con_candidatas(destino, d)
    return inst, persona, como


def reconocer_con_candidatas(destino: dict, d: Directorio) -> tuple[dict | None, dict | None, str, list[int]]:
    """Como `reconocer`, y las candidatas cuando el texto nombra instituciones sin forma segura de
    elegir entre ellas (homónimos de otras entidades, entidades sin parentesco)."""
    n = normalizar(destino.get("nombre", ""))
    if len(n.split()) >= 3:
        for p in d.personas:
            if normalizar(p["nombre"]) == n and p["institucion_id"] in d.instituciones:
                return d.instituciones[p["institucion_id"]], p, "persona del directorio", []
    texto = "\n".join(x for x in (destino.get("institucion", ""), destino.get("cargo", ""), destino.get("nombre", "")) if x)
    iid, candidatas = nombrada(texto, d)
    if iid:
        return d.instituciones[iid], None, "institución nombrada", []
    unicos = _unicos(d)
    # El cargo, o el nombre o la institución cuando traen el propio cargo («Director Regional de…», «Ministro de Salud (MINSA)»).
    iid = next((x for x in (_por_cargo(destino.get(k, ""), unicos) for k in ("cargo", "nombre", "institucion")) if x), None)
    # Si el texto nombra instituciones sin forma segura de elegir, el cargo solo decide cuando señala a
    # una de ellas («Ministro de Salud (MINSA)» con varias «MINSA» → el Ministerio de Salud); si no, no se adivina.
    if iid and (not candidatas or iid in candidatas):
        return d.instituciones[iid], None, "cargo de autoridad", []
    return None, None, "", candidatas


def mesa_de(inst: dict, d: Directorio) -> tuple[str, dict | None]:
    """(url, institución que la tiene): la propia o la de la entidad superior más cercana que la tenga
    (toda la cadena: el Fondo Editorial está a cinco niveles del Congreso)."""
    for actual in [inst, *(d.instituciones[a] for a in ancestros(inst["id"], d) if a in d.instituciones)]:
        url = actual["url_mesa_partes"] or d.mesas_por_enlace.get(actual["id"], "")
        if url:
            return url, actual
    return "", None


def seguimiento_de(inst: dict, d: Directorio) -> str:
    """La página de consulta del trámite: la propia o la de una entidad superior."""
    for iid in [inst["id"], *ancestros(inst["id"], d)]:
        if url := d.seguimiento_por_enlace.get(iid, ""):
            return url
    return ""


def de_lista(lista: list[dict] | None) -> list[dict]:
    """Los destinos que da quien llama (2026-11-12, el destinatario y cada copia, cada uno con su mesa de partes): [{nombre,
    cargo, institucion, rol, clave}], con lo que falte vacío. Las copias las lee Gestión documental (su formato es suyo);
    aquí solo se resuelven. Pura."""
    salida = []
    for x in lista or []:
        if not isinstance(x, dict):
            continue
        nombre, cargo, inst = (str(x.get(k) or "").strip() for k in ("nombre", "cargo", "institucion"))
        if nombre or cargo or inst:
            salida.append({"nombre": nombre, "cargo": cargo, "institucion": inst,
                           "rol": "copia" if x.get("rol") == "copia" else "destinatario",
                           "clave": str(x.get("clave") or nombre or cargo or inst).strip()})
    return salida


def resolver(campos: dict, d: Directorio, lista: list[dict] | None = None) -> list[dict]:
    """Por destinatario: su institución, su mesa de partes y los contactos que hay. Con `lista` (de_lista), los destinos
    dados (el destinatario y las copias) en vez de los que se leen de los campos."""
    salida = []
    for destino in (de_lista(lista) if lista is not None else destinos_de(campos)):
        inst, persona, como, candidatas = reconocer_con_candidatas(destino, d)
        url, de = mesa_de(inst, d) if inst else ("", None)
        salida.append({
            "destino": destino,
            "institucion": {k: inst.get(k, "") for k in ("id", "nombre", "siglas", "url_oficial", "email", "telefono", "recepcion_canal", "recepcion_dato", "recepcion_nota")} if inst else None,
            "persona": persona,
            "como": como,
            "mesa_partes": url,
            "seguimiento": seguimiento_de(inst, d) if inst else "",
            # Si la mesa es la de la entidad superior, se dice cuál.
            "mesa_de": de["nombre"] if de and inst and de["id"] != inst["id"] else "",
            # La unidad con sus superiores («Dirección Ejecutiva · Consejo Directivo · PRONABEC»), y, si no se supo cuál
            # es, las que nombra el texto para elegir, cada una con su ruta y su mesa (2026-11-10).
            "ruta": ruta(inst["id"], d) if inst else "",
            "candidatas": [_candidata(iid, d) for iid in candidatas],
        })
    return salida


def _candidata(iid: int, d: Directorio) -> dict:
    i = d.instituciones[iid]
    url, de = mesa_de(i, d)
    return {"id": iid, "nombre": i["nombre"], "siglas": i["siglas"], "ruta": ruta(iid, d), "mesa_partes": url,
            "mesa_de": de["nombre"] if de and de["id"] != iid else ""}
