"""LA CLASE DE CADA ENTIDAD, SEGÚN SU NORMA (2026-12-25, Edison: «¿solo tenemos una reguladora?», «¿hay cuatro poderes?»).

El catálogo de abajo dice qué es cada entidad del Poder Ejecutivo y de los organismos autónomos, con la norma que lo dispone:
  - los organismos públicos son EJECUTORES o ESPECIALIZADOS (Ley 29158, arts. 28 a 33) y los especializados, a su vez,
    REGULADORES o TÉCNICOS ESPECIALIZADOS;
  - los reguladores son cuatro (Ley 27332, art. 1). «Superintendencia» es un nombre, no una clase: SUNASS regula, la SUNAT es
    técnica especializada, la SBN es ejecutora y la SBS es autónoma por la Constitución;
  - los poderes son tres (Constitución, art. 43).

La relación es la del Decreto Supremo N.° 097-2021-PCM con los cambios posteriores de cada entidad. Aquí no se escribe nada:
`proponer` compara las fichas con el catálogo y dice qué cambiaría; aplicarlo lo decide un administrador, ficha por ficha.
"""
from __future__ import annotations

import re
from collections.abc import Iterable, Mapping
from dataclasses import dataclass

from app.servicios.contactos import plano

CLASES = {
    "legislativo": "Poder Legislativo", "ejecutivo": "Poder Ejecutivo", "judicial": "Poder Judicial",
    "ejecutor": "Organismo público ejecutor", "tecnico": "Organismo técnico especializado",
}
RELACION = "https://cdn.www.gob.pe/uploads/document/file/2785477/DS%20097-2021-PCM.pdf.pdf"
_REL = "Decreto Supremo N.° 097-2021-PCM, relación de organismos públicos, n.° {}"
_CONST = "Constitución Política del Perú, art. {}"
_PORTAL_RELACION = "https://www.gob.pe/estado"


@dataclass(frozen=True)
class Entrada:
    siglas: str
    nombre: str
    tipo: str
    clase: str = ""
    norma: str = ""
    url: str = RELACION
    # Las siglas del ministerio (o PCM) al que está adscrita; vacío: no se propone moverla.
    adscrita: str = ""
    # Por qué no se marca de entrada: la fuente no es unánime.
    duda: str = ""


def _o(siglas: str, nombre: str, clase: str, n: int | str, adscrita: str, duda: str = "", url: str = RELACION) -> Entrada:
    return Entrada(siglas, nombre, "organismo", clase, _REL.format(n) if isinstance(n, int) else n, url, adscrita, duda)


def _r(siglas: str, nombre: str, inciso: str) -> Entrada:
    return Entrada(siglas, nombre, "regulador", "", f"Ley N.° 27332, art. 1, inciso {inciso}, y Ley N.° 29158, art. 32", RELACION, "PCM")


def _a(siglas: str, nombre: str, norma: str) -> Entrada:
    return Entrada(siglas, nombre, "autonomo", "", norma, _PORTAL_RELACION)


CATALOGO: tuple[Entrada, ...] = (
    Entrada("CR", "Congreso de la República", "poder", "legislativo", _CONST.format("90"), _PORTAL_RELACION),
    Entrada("PJ", "Poder Judicial", "poder", "judicial", _CONST.format("138"), _PORTAL_RELACION),
    Entrada("", "Presidencia de la República", "poder", "ejecutivo", _CONST.format("110") + ", y Ley N.° 29158, art. 2", "https://www.gob.pe/presidencia"),
    _r("OSIPTEL", "Organismo Supervisor de la Inversión Privada en Telecomunicaciones", "a"),
    _r("OSINERGMIN", "Organismo Supervisor de la Inversión en Energía y Minería", "b"),
    _r("OSITRAN", "Organismo Supervisor de la Inversión en Infraestructura de Transporte de Uso Público", "c"),
    _r("SUNASS", "Superintendencia Nacional de Servicios de Saneamiento", "d"),
    _a("BCRP", "Banco Central de Reserva del Perú", _CONST.format("84")), _a("CGR", "Contraloría General de la República", _CONST.format("82")),
    _a("DP", "Defensoría del Pueblo", _CONST.format("161")), _a("MPFN", "Ministerio Público", _CONST.format("158")),
    _a("JNE", "Jurado Nacional de Elecciones", _CONST.format("177")), _a("ONPE", "Oficina Nacional de Procesos Electorales", _CONST.format("177 y 182")),
    _a("RENIEC", "Registro Nacional de Identificación y Estado Civil", _CONST.format("177 y 183")),
    _a("TC", "Tribunal Constitucional", _CONST.format("201")), _a("JNJ", "Junta Nacional de Justicia", _CONST.format("150")),
    _a("SBS", "Superintendencia de Banca, Seguros y Administradoras Privadas de Fondos de Pensiones", _CONST.format("87") + ", y Ley N.° 26702, art. 345"),
    # Organismos técnicos especializados.
    _o("SERVIR", "Autoridad Nacional del Servicio Civil", "tecnico", 45, "PCM"), _o("CEPLAN", "Centro Nacional de Planeamiento Estratégico", "tecnico", 46, "PCM"),
    _o("INDECOPI", "Instituto Nacional de Defensa de la Competencia y de la Protección de la Propiedad Intelectual", "tecnico", 47, "PCM"),
    _o("INEI", "Instituto Nacional de Estadística e Informática", "tecnico", 48, "PCM"),
    _o("SUNAT", "Superintendencia Nacional de Aduanas y de Administración Tributaria", "tecnico", 23, "MEF"),
    _o("SMV", "Superintendencia del Mercado de Valores", "tecnico", 24, "MEF"),
    _o("OECE", "Organismo Especializado para las Contrataciones Públicas Eficientes", "tecnico", "Ley N.° 32069, art. 11", "MEF"),
    _o("OEFA", "Organismo de Evaluación y Fiscalización Ambiental", "tecnico", 7, "MINAM"),
    _o("SENACE", "Servicio Nacional de Certificación Ambiental para las Inversiones Sostenibles", "tecnico", 9, "MINAM"),
    _o("SUNARP", "Superintendencia Nacional de los Registros Públicos", "tecnico", 37, "MINJUSDH"),
    _o("PGE", "Procuraduría General del Estado", "tecnico", 38, "MINJUSDH"),
    _o("SUSALUD", "Superintendencia Nacional de Salud", "tecnico", 60, "MINSA"), _o("APN", "Autoridad Portuaria Nacional", "tecnico", 64, "MTC"),
    _o("ATU", "Autoridad de Transporte Urbano para Lima y Callao", "tecnico", 65, "MTC"),
    _o("SUNAFIL", "Superintendencia Nacional de Fiscalización Laboral", "tecnico", 67, "MTPE"),
    _o("SUCAMEC", "Superintendencia Nacional de Control de Servicios de Seguridad, Armas, Municiones y Explosivos de Uso Civil", "tecnico", 34, "MININTER"),
    _o("MIGRACIONES", "Superintendencia Nacional de Migraciones", "tecnico", 35, "MININTER"),
    _o("ANA", "Autoridad Nacional del Agua", "tecnico", 2, "MIDAGRI"), _o("SERFOR", "Servicio Nacional Forestal y de Fauna Silvestre", "tecnico", 4, "MIDAGRI"),
    _o("SINEACE", "Consejo Superior del Sistema Nacional de Evaluación, Acreditación y Certificación de la Calidad Educativa", "tecnico", 28, "MINEDU"),
    _o("SUNEDU", "Superintendencia Nacional de Educación Superior Universitaria", "tecnico", 29, "MINEDU",
       "La Ley N.° 31520 la llama «ente autónomo»; la relación de gob.pe la mantiene como organismo técnico especializado del MINEDU"),
    *(_o(s, "", "tecnico", _REL.split(", n.°")[0], a) for s, a in (
        ("SENASA", "MIDAGRI"), ("INIA", "MIDAGRI"), ("SERNANP", "MINAM"), ("IIAP", "MINAM"), ("INAIGEM", "MINAM"), ("PROMPERU", "MINCETUR"),
        ("PROINVERSIÓN", "MEF"), ("ONP", "MEF"), ("INGEMMET", "MINEM"), ("CONCYTEC", "PCM"), ("IMARPE", "PRODUCE"), ("ITP", "PRODUCE"),
        ("SANIPES", "PRODUCE"), ("INACAL", "PRODUCE"), ("OTASS", "MVCS"))),
    _o("INS", "", "tecnico", _REL.split(", n.°")[0], "MINSA", "La relación de 2021 y su reglamento dicen técnico especializado; gob.pe, ejecutor"),
    _o("OFIS", "", "tecnico", "Su reglamento de organización y funciones, art. 1", "MIDIS", url=_PORTAL_RELACION),
    # Organismos públicos ejecutores.
    _o("DINI", "Dirección Nacional de Inteligencia", "ejecutor", 52, "PCM"),
    _o("OSINFOR", "Organismo de Supervisión de los Recursos Forestales y de Fauna Silvestre", "ejecutor", 53, "PCM"),
    _o("SUTRAN", "Superintendencia de Transporte Terrestre de Personas, Carga y Mercancías", "ejecutor", 66, "MTC"),
    _o("SBN", "Superintendencia Nacional de Bienes Estatales", "ejecutor", 69, "MVCS"),
    _o("INDECI", "Instituto Nacional de Defensa Civil", "ejecutor", 20, "MINDEF"),
    _o("CENEPRED", "Centro Nacional de Estimación, Prevención y Reducción del Riesgo de Desastres", "ejecutor", 21, "MINDEF"),
    _o("INPE", "Instituto Nacional Penitenciario", "ejecutor", 39, "MINJUSDH"), _o("AGN", "Archivo General de la Nación", "ejecutor", 15, "MINCUL"),
    *(_o(s, "", "ejecutor", _REL.split(", n.°")[0], a) for s, a in (
        ("IGP", "MINAM"), ("SENAMHI", "MINAM"), ("BNP", "MINCUL"), ("IRTP", "MINCUL"), ("PERÚ COMPRAS", "MEF"), ("IPD", ""), ("IPEN", "MINEM"),
        ("INBP", "MININTER"), ("CONADIS", "MIMP"), ("DEVIDA", "PCM"), ("FONDEPES", "PRODUCE"), ("APCI", ""), ("INEN", "MINSA"), ("SIS", "MINSA"),
        ("COFOPRI", "MVCS"), ("CENFOTUR", "MINCETUR"), ("SENCICO", "MVCS"))),
    _o("AGROMERCADO", "", "ejecutor", "Ley N.° 28890, modificada por la Ley N.° 31872", "MIDAGRI", url=_PORTAL_RELACION),
    *(_o(s, "", "ejecutor", "Su reglamento de organización y funciones", "PCM", url=_PORTAL_RELACION) for s in ("ANIN", "OEDI", "SEDENA")),
    # Lo que no es ni organismo público ni poder.
    Entrada("PRONABEC", "Programa Nacional de Becas y Crédito Educativo", "programa", "", "Ley N.° 29837, y Resolución Ministerial N.° 119-2024-MINEDU, art. 2",
            "https://cdn.www.gob.pe/uploads/document/file/6060978/5368684-rm_n-_119-2024-minedu.pdf"),
    Entrada("ENACO", "Empresa Nacional de la Coca S.A.", "empresa", "", "Portal de transparencia de la empresa", "https://transparencia.enaco.com.pe/informacion-institucional/"),
    Entrada("SIMA", "Servicios Industriales de la Marina S.A.", "empresa", "", "Plan estratégico de la empresa",
            "https://files.sima.com.pe/Transparencia/mapafonafesp/2220_SimaPeru_Plan_Estrategico_SP_2022-2026.pdf"),
)
_POR_SIGLAS = {e.siglas: e for e in CATALOGO if e.siglas}
# Los que tienen por nombre unas siglas que también usa otra entidad: solo se reconocen por su nombre.
_AMBIGUAS = {"DP", "CR", "PJ", "TC"}


def es_solo_sigla(nombre: str) -> bool:
    """«JNE», «PGE», «AMUCEP-PERÚ»: un nombre que nadie de fuera entiende."""
    n = (nombre or "").strip()
    return bool(re.fullmatch(r"[A-ZÁÉÍÓÚÑ]{2,}(?:[- ][A-ZÁÉÍÓÚÑ]{2,})?", n))


def entrada_de(f: Mapping) -> Entrada | None:
    """La entidad del catálogo que es esta ficha: por su nombre, o por sus siglas si su nombre no dice otra cosa."""
    nombre, siglas = plano(f.get("nombre") or ""), (f.get("siglas") or "").strip().upper()
    for e in CATALOGO:
        if e.nombre and plano(e.nombre) == nombre:
            return e
    if nombre == "presidencia" and f.get("tipo") == "poder":
        return next(e for e in CATALOGO if e.nombre == "Presidencia de la República")
    e = _POR_SIGLAS.get(siglas)
    if e is None:
        return None
    if es_solo_sigla(f["nombre"]):
        return e
    # Con un nombre completo distinto del oficial, las siglas no bastan si las comparten dos («DP», «TC»).
    return e if siglas not in _AMBIGUAS and not e.nombre else None


def _es_ministerio(f: Mapping, siglas: str) -> bool:
    if siglas == "PCM":
        return (f.get("siglas") or "").upper() == "PCM"
    return f.get("tipo") == "ministerio" and (f.get("siglas") or "").upper() == siglas


def proponer(fichas: Iterable[Mapping]) -> dict:
    """`{cambios: [...], sin_nombre: [...]}` de las fichas activas. Cada cambio dice, campo por campo, qué hay y qué quedaría,
    con su norma; `duda` si la fuente no es unánime (la web no lo marca de entrada). `sin_nombre`: las que solo tienen una
    sigla y el catálogo no conoce."""
    fichas = [f for f in fichas if f.get("activo", True)]
    por_id = {f["id"]: f for f in fichas}
    cambios, sin_nombre = [], []
    for f in fichas:
        entidad = f.get("parent_id") is None or f.get("categoria") in ("adscrito", "programa")
        if f.get("tipo") == "poder" and f.get("parent_id") is not None:
            cambios.append(_cambio(f, {"tipo": "organo"}, por_id, "Es una cámara del Congreso, que es el poder", _CONST.format("90"), _PORTAL_RELACION, ""))
            continue
        e = entrada_de(f) if entidad else None
        if e is None:
            if entidad and es_solo_sigla(f["nombre"]):
                sin_nombre.append({"id": f["id"], "nombre": f["nombre"]})
            continue
        nuevo: dict = {}
        if e.nombre and plano(e.nombre) != plano(f["nombre"]):
            nuevo["nombre"] = e.nombre
        if e.tipo != f.get("tipo"):
            nuevo["tipo"] = e.tipo
        if e.clase != (f.get("clase") or ""):
            nuevo["clase"] = e.clase
        if e.adscrita and f.get("parent_id") is None:
            padre = next((x for x in fichas if _es_ministerio(x, e.adscrita)), None)
            if padre:
                nuevo["parent_id"], nuevo["categoria"] = padre["id"], "adscrito"
        if nuevo:
            cambios.append(_cambio(f, nuevo, por_id, "", e.norma, e.url, e.duda))
    return {"cambios": cambios, "sin_nombre": sin_nombre}


def _cambio(f: Mapping, nuevo: dict, por_id: Mapping[int, Mapping], motivo: str, norma: str, url: str, duda: str) -> dict:
    detalle = []
    if "nombre" in nuevo:
        detalle.append({"campo": "Nombre", "antes": f["nombre"], "despues": nuevo["nombre"]})
    if "tipo" in nuevo:
        detalle.append({"campo": "Tipo", "antes": f.get("tipo") or "", "despues": nuevo["tipo"]})
    if nuevo.get("clase"):
        detalle.append({"campo": "Clase", "antes": CLASES.get(f.get("clase") or "", ""), "despues": CLASES[nuevo["clase"]]})
    if "parent_id" in nuevo:
        detalle.append({"campo": "Adscrita a", "antes": "", "despues": por_id[nuevo["parent_id"]]["nombre"]})
    return {"id": f["id"], "nombre": f["nombre"], "siglas": f.get("siglas") or "", "nuevo": nuevo, "detalle": detalle, "motivo": motivo,
            "norma": norma, "url": url, "duda": duda}
