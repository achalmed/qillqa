"""servicios/conocimiento/vigencia.py: qué tan al día está cada dato de una entidad y cuándo toca volver a mirarlo
(2026-12-25, Edison: «cuáles debo actualizar, con qué frecuencia… un indicador visual de sus vencimientos, fechas, fases»).

Parte pura. De cada dato se sabe hasta cuatro fechas: cuándo se publicó, desde y hasta cuándo rige y cuándo se comprobó por
última vez. Con ellas y su frecuencia sale UNA fase, la más urgente que le toque:

  vencido      su periodo ya terminó
  por_vencer   termina pronto (faltan `AVISO_DIAS` o menos)
  por_revisar  pasó su plazo sin que nadie lo compruebe
  sin_fecha    nadie sabe de cuándo es
  al_dia       lo demás

`vigente_hasta` no se inventa: si el documento no lo trae escrito, solo se deduce del PERIODO que dice su propio título
(«2025-2030», «POI 2026») y viaja marcado (`deducido`). Una norma sin plazo no vence: se revisa.
"""
from __future__ import annotations

import calendar
import re
from collections.abc import Iterable, Mapping
from datetime import date, timedelta

VENCIDO, POR_VENCER, POR_REVISAR, SIN_FECHA, AL_DIA, FALTA, REEMPLAZADO = (
    "vencido", "por_vencer", "por_revisar", "sin_fecha", "al_dia", "falta", "reemplazado")
# De lo más a lo menos urgente. `falta` no es la fase de un dato, es que no está: eso lo dice el avance, y va tras lo que envejece.
URGENCIA = (VENCIDO, POR_VENCER, POR_REVISAR, SIN_FECHA, FALTA, AL_DIA, REEMPLAZADO)
FASES = {
    VENCIDO: ("Vencido", "Su periodo ya terminó"), POR_VENCER: ("Por vencer", "Su periodo termina pronto"),
    FALTA: ("Falta", "Le corresponde y no está cargado"), POR_REVISAR: ("Por revisar", "Pasó su plazo sin comprobarse"),
    SIN_FECHA: ("Sin fecha", "No se sabe de cuándo es"), AL_DIA: ("Al día", "Comprobado dentro de su plazo"),
    REEMPLAZADO: ("Reemplazado", "Hay uno más nuevo"),
}
AVISO_DIAS = 60
# Los documentos que tienen periodo: solo de ellos se lee en el título. Un reglamento «de 2017» no vence en 2017.
CON_PERIODO = frozenset({"pei", "poi", "pesem", "presupuesto", "pdrc", "pdlc", "pmi", "pdp", "pac", "pgd", "cmn", "integridad", "pap", "participativo",
                         "plan_empresa", "pmo", "plan_urbano"})
_ANIO = r"(?:19|20)\d\d"
_RANGO = re.compile(rf"(?<![\d-])({_ANIO})\s*(?:-|–|\ba\b|\bal\b)\s*({_ANIO})(?![\d-])")
_HASTA = re.compile(rf"\bal ({_ANIO})\b")
# «N.° 033-2025-EF», «31 de julio de 2025», «31/07/2025»: años que no son el periodo del plan.
_AJENOS = re.compile(rf"\d+-{_ANIO}(?:-[\w/]+)*|\b\d{{1,2}} de \w+ (?:de|del) {_ANIO}|\d{{1,2}}/\d{{1,2}}/{_ANIO}", re.I)


def sumar_meses(d: date, meses: int) -> date:
    n = d.year * 12 + d.month - 1 + meses
    anio, mes = divmod(n, 12)
    return date(anio, mes + 1, min(d.day, calendar.monthrange(anio, mes + 1)[1]))


def periodo_de(tipo: str, titulo: str) -> tuple[date | None, date | None]:
    """El periodo que el propio documento dice en su título, o (None, None). Con dos años sueltos no se elige: no se sabe."""
    if tipo not in CON_PERIODO:
        return None, None
    m = _RANGO.search(titulo)
    if m:
        a, b = int(m[1]), int(m[2])
        return (date(a, 1, 1), date(b, 12, 31)) if 0 <= b - a <= 30 else (None, None)
    limpio = _AJENOS.sub(" ", titulo)
    m = _HASTA.search(limpio)
    if m:
        return None, date(int(m[1]), 12, 31)
    anios = {int(x) for x in re.findall(rf"(?<!\d){_ANIO}(?!\d)", limpio)}
    if len(anios) == 1:
        a = anios.pop()
        return date(a, 1, 1), date(a, 12, 31)
    return None, None


def fase(hoy: date, meses: int | None, *, publicado: date | None = None, desde: date | None = None, hasta: date | None = None,
         revisado: date | None = None, aviso: int = AVISO_DIAS) -> tuple[str, date | None]:
    """(fase, cuándo toca mirarlo). La fecha es la más próxima entre el fin de su periodo y su próxima revisión."""
    proxima = sumar_meses(revisado, meses) if revisado and meses else None
    toca = min((d for d in (hasta, proxima) if d), default=None)
    if hasta and hasta < hoy:
        return VENCIDO, hasta
    if hasta and hasta - hoy <= timedelta(days=aviso):
        return POR_VENCER, hasta
    if not revisado:
        # Se sabe de cuándo es, pero nadie lo ha comprobado: cuenta desde que se publicó.
        base = publicado or desde
        if not base and not hasta:
            return SIN_FECHA, None
        proxima = sumar_meses(base, meses) if base and meses else None
        toca = min((d for d in (hasta, proxima) if d), default=None)
    if proxima and proxima <= hoy:
        return POR_REVISAR, proxima
    return AL_DIA, toca


def _iso(d: date | None) -> str | None:
    return d.isoformat() if d else None


def de_documentos(tipo: str, fuentes: Iterable[Mapping], hoy: date, meses: int | None, a_mano: Mapping | None = None) -> dict:
    """La vigencia de un tipo de documento de una entidad: manda el que rige hoy; si vence y ya está cargado el que sigue,
    no hay nada que hacer. Los anteriores cuentan como reemplazados."""
    a_mano = a_mano or {}
    docs = []
    for f in fuentes:
        p_desde, p_hasta = periodo_de(tipo, f.get("titulo") or "")
        hasta = f.get("vigente_hasta") or p_hasta
        # `vigente_desde` suele traer el día de la norma que lo aprueba; el periodo del plan manda para ordenar.
        docs.append({**f, "desde": p_desde or f.get("vigente_desde") or f.get("fecha_publicacion"), "hasta": hasta,
                     "deducido": bool(hasta and not f.get("vigente_hasta"))})
    if not docs:
        return {"fase": FALTA, "toca": None, "motivo": "No está cargado"}
    piso = date.min
    orden = lambda d: (d["desde"] or piso, d.get("fecha_publicacion") or piso, d["id"])  # noqa: E731
    en_curso = [d for d in docs if (d["desde"] or piso) <= hoy]
    actual = max(en_curso, key=orden) if en_curso else min(docs, key=orden)
    siguiente = max((d for d in docs if (d["desde"] or piso) > hoy and d is not actual), key=orden, default=None)
    revisado = max((d for d in (actual.get("fecha_consulta"), a_mano.get("revisado_en")) if d), default=None)
    hasta = a_mano.get("vence") or actual["hasta"]
    f, toca = fase(hoy, meses, publicado=actual.get("fecha_publicacion"), desde=actual["desde"], hasta=hasta, revisado=revisado)
    motivo = ""
    if siguiente and f in (VENCIDO, POR_VENCER):
        f, toca = fase(hoy, meses, publicado=siguiente.get("fecha_publicacion"), desde=siguiente["desde"], hasta=siguiente["hasta"],
                       revisado=siguiente.get("fecha_consulta") or revisado)
        motivo = f"Ya está cargado el que sigue: {siguiente['titulo']}"
    return {"fase": f, "toca": _iso(toca), "motivo": motivo, "titulo": actual["titulo"], "url": actual.get("url") or "",
            "publicado": _iso(actual.get("fecha_publicacion")), "desde": _iso(actual["desde"]), "hasta": _iso(hasta),
            "deducido": actual["deducido"] and not a_mano.get("vence"), "revisado": _iso(revisado),
            "reemplazados": sum(1 for d in docs if d is not actual and d is not siguiente)}


# «Fuente: https://… (consultado el 14/12/2026).» y «consultado el 2026-12-14»: así anota la carga cuándo se comprobó.
_CONSULTADO = re.compile(r"consultado el (?:(\d{1,2})/(\d{1,2})/(\d{4})|(\d{4})-(\d\d)-(\d\d))", re.I)


def consultado_en(notas: str) -> date | None:
    """La fecha más reciente en que la nota de una ficha dice que se consultó su fuente."""
    fechas = []
    for d, m, a, a2, m2, d2 in _CONSULTADO.findall(notas or ""):
        try:
            fechas.append(date(int(a or a2), int(m or m2), int(d or d2)))
        except ValueError:
            continue
    return max(fechas, default=None)


def de_personas(fechas: Iterable[date | None], hoy: date, meses: int, a_mano: Mapping | None = None) -> dict:
    """Los funcionarios de una entidad: manda la comprobación más VIEJA de los que ya se comprobaron, porque basta un titular
    que cambió para que el directorio esté mal. `fechas`, una por persona (None = nunca se comprobó)."""
    fechas = list(fechas)
    if not fechas:
        return {"fase": FALTA, "toca": None, "motivo": "Nadie registrado"}
    a_mano = a_mano or {}
    marca = a_mano.get("revisado_en")
    efectivas = [max((x for x in (f, marca) if x), default=None) for f in fechas]
    vencidas = [f for f in efectivas if f is None or sumar_meses(f, meses) <= hoy]
    con = [f for f in efectivas if f]
    viejo = min(con, default=None)
    if not con:
        return {"fase": SIN_FECHA, "toca": None, "motivo": "Ninguna ficha dice cuándo se comprobó", "revisado": None, "pasadas": len(vencidas), "total": len(fechas)}
    f = POR_REVISAR if vencidas else AL_DIA
    motivo = f"{len(vencidas)} de {len(fechas)} sin comprobar en su plazo" if vencidas else ""
    return {"fase": f, "toca": _iso(sumar_meses(viejo, meses)), "motivo": motivo, "revisado": _iso(viejo), "pasadas": len(vencidas), "total": len(fechas)}


def de_contacto(entidad: Mapping, completo: bool, hoy: date, meses: int, a_mano: Mapping | None = None) -> dict:
    """Los datos de contacto: la fecha es la del dato comprobado hace más tiempo, según su procedencia."""
    def leer(s: object) -> date | None:
        try:
            return date.fromisoformat(str(s)[:10])
        except ValueError:
            return None
    propias = [d for d in (leer(p.get("fecha")) for p in entidad.get("procedencia") or []) if d]
    marca = (a_mano or {}).get("revisado_en")
    revisado = max((x for x in (min(propias, default=None) or leer(entidad.get("fecha_consulta")), marca) if x), default=None)
    f, toca = fase(hoy, meses, revisado=revisado)
    # Lo que falta lo dice el avance; aquí, si lo que hay sigue comprobado.
    return {"fase": f, "toca": _iso(toca), "motivo": "" if completo else "Le faltan datos", "revisado": _iso(revisado)}


def peor(items: Iterable[Mapping]) -> str:
    """La fase más urgente de un conjunto: la que se pinta en la lista."""
    return min((i["fase"] for i in items), key=URGENCIA.index, default=AL_DIA)
