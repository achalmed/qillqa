"""servicios/conocimiento/reglamento.py — un reglamento en texto, partido en artículos y literales con su página
(2026-12-24, al pasar del MEF a las demás entidades).

Es la parte igual en todo ROF, MOP o reglamento: el texto de `pdftotext -layout` entra y sale cada artículo con su
párrafo, sus literales y la nota «(Texto según…)». A qué órgano pertenece cada artículo depende del documento y lo
decide quien arma el YAML. Puro: no lee archivos ni escribe. Nada se corrige ni se completa: el texto sale como está.

    from app.servicios.conocimiento import reglamento
    arts = reglamento.articulos(texto, basura=[r"FAU \\d{11}", r"Motivo: Doy V"])
    for a in arts: print(a["n"], a["titulo"], a["pagina"], len(a["literales"]))
"""

from __future__ import annotations

import re

_ARTICULO = re.compile(r"^\s*Art[ií]culo\s+(\d+)\s*(?:\.\s*[-–—]?|[-–—]|°\.?\s*[-–—]?|º\.?\s*[-–—]?)\s*(.*)$", re.I)
_CORTE = re.compile(r"^\s*(TÍTULO|CAPÍTULO|SUBCAPÍTULO|SECCIÓN|ANEXO|DISPOSICION(?:ES)?)\b")
_LITERAL = re.compile(r"^\s*([a-zñ]{1,2}|\d{1,2}(?:\.\d{1,2})*)[).]\s+(\S.*)$")
_CIERRE = re.compile(r"^(El|La|Los|Las|En|Para|Cuando) ")


def _junto(trozos: list[str]) -> str:
    return re.sub(r"\s+", " ", " ".join(trozos)).strip()


def _cuerpo(lineas: list[tuple[int, str]]) -> tuple[str, list[dict], str, str]:
    """(párrafo inicial, literales, nota de procedencia, párrafo de cierre)."""
    intro: list[str] = []
    cierre: list[str] = []
    nota: list[str] = []
    literales: list[dict] = []
    en_nota = hueco = False
    for pagina, linea in lineas:
        s = linea.strip()
        if not s:
            hueco = True
            continue
        if en_nota or s.startswith("(Texto según"):
            nota.append(s)
            en_nota = not s.endswith(")")
            if not en_nota:
                break                                   # la nota cierra el artículo: lo que sigue no es suyo
            continue
        m = _LITERAL.match(linea)
        if m:
            literales.append({"literal": m.group(1), "trozos": [m.group(2).strip()], "pagina": pagina})
            cierre = []
        elif cierre:
            cierre.append(s)
        elif literales and hueco and _CIERRE.match(s) and len(linea) - len(linea.lstrip()) <= 1:
            cierre.append(s)                            # un párrafo aparte y a margen no es del último literal
        elif literales:
            literales[-1]["trozos"].append(s)
        else:
            intro.append(s)
        hueco = False
    salida = []
    for x in literales:
        t = re.sub(r"[;,]?\s+y$", "", _junto(x["trozos"])).rstrip(";").strip()
        salida.append({"literal": x["literal"], "texto": t, "pagina": x["pagina"]})
    n = re.sub(r"^Texto según (el|la) ", "", _junto(nota).strip("() "))
    return _junto(intro), salida, n[:1].upper() + n[1:], _junto(cierre)


def articulos(texto: str, basura: list[str] | None = None) -> list[dict]:
    """Cada artículo: `n`, `titulo` (su primera línea; puede seguir en `parrafo`), `pagina`, `parrafo`, `literales`
    ([{literal, texto, pagina}]), `nota` y `cierre`. Las páginas son las del PDF (saltos de `pdftotext`), no el folio.
    `basura`: patrones de sellos de firma y pies que se intercalan en el texto; su línea se descarta."""
    sobra = [re.compile(b) for b in basura or []]
    salida: list[dict] = []
    actual: list[tuple[int, str]] | None = None
    for pagina, hoja in enumerate(texto.split("\f"), 1):
        for linea in hoja.split("\n"):
            linea = linea.rstrip()
            if re.fullmatch(r"\s*\d{1,3}\s*", linea) or any(b.search(linea) for b in sobra):
                continue
            m = _ARTICULO.match(linea)
            if m:
                actual = []
                salida.append({"n": int(m.group(1)), "titulo": m.group(2).strip(), "pagina": pagina, "_lineas": actual})
            elif _CORTE.match(linea):
                actual = None                           # rótulos hasta el próximo artículo
            elif actual is not None:
                actual.append((pagina, linea))
    for a in salida:
        a["parrafo"], a["literales"], a["nota"], a["cierre"] = _cuerpo(a.pop("_lineas"))
    return salida


def revisar(arts: list[dict]) -> list[str]:
    """Lo que hay que mirar en el PDF antes de confiar: artículos que faltan o se repiten y literales salteados."""
    avisos: list[str] = []
    numeros = [a["n"] for a in arts]
    if numeros:
        faltan = sorted(set(range(min(numeros), max(numeros) + 1)) - set(numeros))
        if faltan:
            avisos.append("Faltan los artículos " + ", ".join(map(str, faltan)) + ".")
    repetidos = sorted({n for n in numeros if numeros.count(n) > 1})
    if repetidos:
        avisos.append("Se repiten los artículos " + ", ".join(map(str, repetidos)) + ".")
    for a in arts:
        letras = [x["literal"] for x in a["literales"]]
        dobles = sorted({x for x in letras if letras.count(x) > 1})
        if dobles:
            avisos.append(f"Artículo {a['n']}: literal repetido {', '.join(dobles)}.")
        unas = [x for x in letras if len(x) == 1 and x.isalpha() and x != "ñ"]
        if unas and unas[0] == "a":
            hueco = sorted(set(map(chr, range(97, ord(max(unas)) + 1))) - set(unas))
            if hueco:
                avisos.append(f"Artículo {a['n']}: falta el literal {', '.join(hueco)}.")
    return avisos
