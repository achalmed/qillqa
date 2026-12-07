"""Los GRÁFICOS de Qillqa (2026-11-18): un solo motor para la pantalla y el PDF de un consolidado.

Edison, ante el informe de la educación pública que se armó fuera de Qillqa con matplotlib: «que el consolidado tenga esas
capacidades… y mejor todavía». Aquí se dibuja en vectores con PyMuPDF (ya en el entorno: no hay dependencia nueva) y el
mismo dibujo sale en el PDF (`dibujar` sobre su página) y en la pantalla (`svg`): lo que se ve es lo que se imprime.

La especificación (pura, la arma `servicios/consolidados.py::grafico_de` con la configuración `grafico`):

    {"tipo": "barras" | "barras_agrupadas" | "barras_apiladas" | "linea" | "combinado" | "barras_h",
     "titulo": str, "categorias": [str], "unidad": str, "unidad2": str,
     "series": [{"nombre": str, "valores": [número o None], "eje": 1 | 2}],
     "referencias": [{"valor": número, "etiqueta": str}], "etiquetas": bool, "decimales": int (opcional; si no, los de la serie)}

- Cada barra o punto lleva su cifra (salvo `etiquetas: false`); lo que falta (None) no se dibuja: nunca un cero inventado.
- Los tipos son las CLASES DE FIGURA de datafw (`datafw/resultados/esquema.py:CLASES_FIGURA`; 2026-11-18, Edison: Data Studio
  manda en el idioma de los gráficos): lo que se dibuja aquí lo entiende Data Studio y vuelve. Los nombres anteriores
  (`apiladas`, `lineas`, `barras_linea`, `horizontal`) se leen como sus clases (`ALIAS`).
- En `combinado` la primera serie va en barras y las demás en líneas; las de `eje: 2`, contra el eje derecho.
- `barras_h` ordena de mayor a menor (la de arriba es la mayor), con la cifra al final de cada barra.
- Las cifras, a la peruana: espacio fino de miles y coma decimal (`miles`).
- Los colores son los de la paleta de Qillqa (`frontend/src/paleta.ts`): el azul de acento y tonos apagados; sin el granate
  ni el dorado de la identidad antigua.
"""
from __future__ import annotations

import math
from pathlib import Path

# Los colores de la paleta de Qillqa (frontend/src/paleta.ts; 2026-11-18, Edison: «cambia con el color de Qillqa»): el azul
# de acento para la serie principal y tonos apagados para las demás, todos con contraste ≥ 3:1 sobre blanco (como lo prueba
# pruebas/diseno.test.ts para la web); la tinta y los grises para texto, ejes y rejilla. Sin el granate ni el dorado antiguos.
def _hex(x: str) -> tuple:
    return tuple(int(x[i:i + 2], 16) / 255 for i in (0, 2, 4))


TINTA = _hex("1D1D1F")
GRANATE = TINTA                                   # (nombre anterior)
GRIS = _hex("66666B")
GRIS_CLARO = _hex("E5E5EA")
PALETA = [_hex(x) for x in ("0061D0", "88888C", "346F70", "4A5C7A", "377245", "AD4146", "48484A", "46679A")]
REFERENCIA = _hex("515154")                       # la línea de referencia: gris oscuro, discontinua; se lee sobre las barras
TIPOS = ("barras", "barras_agrupadas", "barras_apiladas", "linea", "combinado", "barras_h")
ALIAS = {"apiladas": "barras_apiladas", "lineas": "linea", "barras_linea": "combinado", "horizontal": "barras_h"}


def clase(tipo: str | None) -> str | None:
    """La clase de datafw de un tipo (el nombre anterior también vale)."""
    return ALIAS.get(str(tipo), tipo)
_FUENTES = [
    ("/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf", "/usr/share/fonts/truetype/noto/NotoSans-SemiBold.ttf"),
    ("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"),
]


# --- lo puro ---------------------------------------------------------------------------------------------------------

def miles(v: float | None, decimales: int = 0) -> str:
    """Una cifra a la peruana: «46 031,2» (espacio fino de miles, coma decimal); lo que falta, «—»."""
    if v is None:
        return "—"
    v = round(float(v), decimales)
    if v == 0:
        v = 0.0                                   # nunca «-0»
    t = f"{v:,.{decimales}f}"
    return t.replace(",", " ").replace(".", ",")


def decimales_de(valores: list) -> int:
    """Cuántos decimales pide una serie: 0 si son enteros o pasan de mil; 1 si alguno tiene decimales; 2 si son pequeños."""
    nums = [abs(float(v)) for v in valores if isinstance(v, (int, float)) and not isinstance(v, bool)]
    if not nums or all(float(n).is_integer() for n in nums):
        return 0
    m = max(nums)
    return 0 if m >= 1000 else 1 if m >= 10 else 2


def escala(maximo: float, minimo: float = 0.0, marcas: int = 4) -> list[float]:
    """Las marcas del eje: de min(0, mínimo) a un tope «redondo» (1, 2, 2,5 o 5 por potencia de diez) que cubre el máximo."""
    bajo = min(0.0, minimo)
    alto = max(maximo, 0.0)
    if alto - bajo <= 0:
        return [0.0, 1.0]
    paso = (alto - bajo) / marcas
    base = 10 ** math.floor(math.log10(paso))
    paso = next(m * base for m in (1, 2, 2.5, 5, 10) if m * base >= paso)
    inicio = math.floor(bajo / paso) * paso
    return [round(inicio + paso * i, 10) for i in range(int(math.ceil((alto - inicio) / paso - 1e-9)) + 1)]


def valido(spec: dict) -> bool:
    return bool(spec and clase(spec.get("tipo")) in TIPOS and spec.get("categorias") and spec.get("series"))


def _num(v):
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(float(v)) else None


# --- el dibujo -------------------------------------------------------------------------------------------------------

class Pluma:
    """Escribe y mide con las fuentes de Qillqa sobre una página de PyMuPDF."""

    def __init__(self, pagina, pymupdf):
        self.p, self.mu = pagina, pymupdf
        for normal, negrita in _FUENTES:
            if Path(normal).is_file() and Path(negrita).is_file():
                self.f = {False: ("gnormal", normal, pymupdf.Font(fontfile=normal)), True: ("gnegrita", negrita, pymupdf.Font(fontfile=negrita))}
                break
        else:
            self.f = {False: ("helv", None, pymupdf.Font("helv")), True: ("hebo", None, pymupdf.Font("hebo"))}

    def medir(self, t: str, tam: float, negrita: bool = False) -> float:
        return self.f[negrita][2].text_length(t, fontsize=tam)

    def texto(self, x: float, y: float, t: str, tam: float, negrita: bool = False, color=TINTA, rotar: int = 0) -> None:
        nombre, archivo, _ = self.f[negrita]
        self.p.insert_text((x, y), t, fontsize=tam, fontname=nombre, fontfile=archivo, color=color, rotate=rotar)

    def linea(self, a, b, color=GRIS_CLARO, ancho: float = 0.5, guiones: str | None = None) -> None:
        self.p.draw_line(a, b, color=color, width=ancho, dashes=guiones)

    def caja(self, x0, y0, x1, y1, relleno) -> None:
        if x1 - x0 > 0.05 and y1 - y0 > 0.05:
            self.p.draw_rect(self.mu.Rect(x0, y0, x1, y1), color=None, fill=relleno)


def _leyenda(pl: Pluma, x: float, y: float, ancho: float, items: list[tuple[str, tuple, str]]) -> float:
    """La leyenda arriba, en una o más líneas: cuadrito (barra) o trazo (línea) y el nombre. Devuelve el alto usado."""
    tam, alto_linea = 7.0, 11.0
    cx, cy = x, y
    for nombre, color, forma in items:
        w = 12 + pl.medir(nombre, tam) + 14
        if cx + w > x + ancho and cx > x:
            cx, cy = x, cy + alto_linea
        if forma == "linea":
            pl.linea((cx, cy - 2.5), (cx + 9, cy - 2.5), color=color, ancho=1.6)
        else:
            pl.caja(cx, cy - 6.5, cx + 8, cy + 0.5, color)
        pl.texto(cx + 12, cy, nombre, tam, False, GRIS)
        cx += w
    return cy - y + alto_linea + 2


def dibujar(pagina, rect, spec: dict, pymupdf=None) -> None:
    """Dibuja el gráfico `spec` dentro de `rect` (pymupdf.Rect) de la página."""
    if pymupdf is None:
        import pymupdf
    pl = Pluma(pagina, pymupdf)
    tipo = clase(spec.get("tipo"))
    if tipo == "barras_agrupadas":
        tipo = "barras"                            # varias series lado a lado: lo mismo que barras con más de una
    cats = [str(c) for c in spec.get("categorias") or []]
    series = [{**s, "valores": [_num(v) for v in (s.get("valores") or [])][: len(cats)] + [None] * max(0, len(cats) - len(s.get("valores") or []))}
              for s in spec.get("series") or []]
    if not cats or not series:
        return
    etiquetas = spec.get("etiquetas", True)
    x0, y0, x1, y1 = rect.x0, rect.y0, rect.x1, rect.y1
    # La leyenda: con más de una serie o apiladas.
    items = []
    for i, s in enumerate(series):
        forma = "linea" if tipo == "linea" or (tipo == "combinado" and i > 0) else "barra"
        items.append((str(s.get("nombre", "")) + (" (eje derecho)" if s.get("eje") == 2 else ""), PALETA[i % len(PALETA)], forma))
    if len(items) > 1:
        y0 += _leyenda(pl, x0, y0 + 8, x1 - x0, items)
    if tipo == "barras_h":
        return _horizontal(pl, (x0, y0, x1, y1), cats, series[0], spec, etiquetas)
    eje1 = [s for i, s in enumerate(series) if s.get("eje") != 2]
    eje2 = [s for s in series if s.get("eje") == 2]
    if tipo == "barras_apiladas":
        tops = [sum(v for v in (s["valores"][j] for s in eje1) if v and v > 0) for j in range(len(cats))]
        bajos = [sum(v for v in (s["valores"][j] for s in eje1) if v and v < 0) for j in range(len(cats))]
        m1 = escala(max(tops + [0]), min(bajos + [0]))
    else:
        v1 = [v for s in eje1 for v in s["valores"] if v is not None] + [_num(r.get("valor")) or 0 for r in spec.get("referencias") or []]
        m1 = escala(max(v1 + [0]), min(v1 + [0]))
    v2 = [v for s in eje2 for v in s["valores"] if v is not None]
    m2 = escala(max(v2 + [0]), min(v2 + [0])) if eje2 else []
    dec1 = spec["decimales"] if isinstance(spec.get("decimales"), int) else decimales_de([v for s in eje1 for v in s["valores"]])
    dec2 = decimales_de(v2)
    tam_eje = 6.6
    izq = x0 + max(pl.medir(miles(m, dec1 if m % 1 else 0), tam_eje) for m in m1) + 8
    if spec.get("unidad"):
        izq = max(izq, x0 + 12)
    der = x1 - (max(pl.medir(miles(m, dec2 if m % 1 else 0), tam_eje) for m in m2) + 8 if m2 else 4)
    if tipo in ("linea", "combinado") and not m2:
        der -= 22                                  # sitio para la última cifra de cada línea
    # Girar o no, por el ANCHO que de verdad hay, no por cuántas letras tiene la etiqueta
    # (2026-12-02): con la regla anterior —más de 7 caracteres— «Secundaria» salía en vertical
    # aunque las tres categorías tuvieran 150 pt cada una. Se gira cuando la etiqueta más larga no
    # cabe en el ancho de su categoría, con un poco de aire entre vecinas.
    ancho_cat = (der - izq) / max(1, len(cats))
    girar = len(cats) > 12 or max(pl.medir(c, tam_eje) for c in cats) > ancho_cat - 6
    alto_etq = min(62.0, 8 + max(pl.medir(c, tam_eje) for c in cats)) if girar else 13.0
    base_y, tope_y = y1 - alto_etq, y0 + 14
    if spec.get("unidad"):
        pl.texto(x0, y0 + 6, str(spec["unidad"]), 6.6, False, GRIS)
    if spec.get("unidad2") and eje2:
        t = str(spec["unidad2"])
        pl.texto(x1 - pl.medir(t, 6.6), y0 + 6, t, 6.6, False, GRIS)

    def y_de(v: float, marcas: list[float]) -> float:
        a, b = marcas[0], marcas[-1]
        return base_y - (base_y - tope_y) * (v - a) / ((b - a) or 1)

    for m in m1:
        y = y_de(m, m1)
        pl.linea((izq, y), (der, y), color=GRIS_CLARO if m else GRIS, ancho=0.4 if m else 0.7)
        t = miles(m, dec1 if m % 1 else 0)
        pl.texto(izq - 4 - pl.medir(t, tam_eje), y + 2.3, t, tam_eje, False, GRIS)
    for m in m2:
        t = miles(m, dec2 if m % 1 else 0)
        pl.texto(der + 4, y_de(m, m2) + 2.3, t, tam_eje, False, GRIS)
    paso = (der - izq) / len(cats)
    for j, c in enumerate(cats):
        cx = izq + paso * (j + 0.5)
        if girar:
            pl.texto(cx + 2.4, base_y + 5 + pl.medir(c, tam_eje), c, tam_eje, False, GRIS, rotar=90)
        else:
            pl.texto(cx - pl.medir(c, tam_eje) / 2, base_y + 10, c, tam_eje, False, GRIS)
    cero1 = y_de(0, m1)
    tam_cifra = 6.2 if len(cats) <= 16 else 5.4
    vertical = len(cats) > 14

    def cifra(cx: float, y: float, v: float, dec: int, color=TINTA, dentro: bool = False) -> None:
        if not etiquetas:
            return
        t = miles(v, dec)
        if vertical:
            pl.texto(cx + 2.1, (y + 3 + pl.medir(t, tam_cifra)) if dentro else (y - 3), t, tam_cifra, False, color, rotar=90)
        else:
            pl.texto(cx - pl.medir(t, tam_cifra) / 2, (y + 8) if dentro else (y - 3), t, tam_cifra, False, color)

    if tipo in ("barras", "combinado"):
        en_barras = eje1 if tipo == "barras" else eje1[:1]
        n = max(1, len(en_barras))
        ancho = paso * 0.72 / n
        for k, s in enumerate(en_barras):
            color = PALETA[series.index(s) % len(PALETA)]
            for j, v in enumerate(s["valores"]):
                if v is None:
                    continue
                bx = izq + paso * j + paso * 0.14 + ancho * k
                y = y_de(v, m1)
                pl.caja(bx, min(y, cero1), bx + ancho, max(y, cero1), color)
                # Junto a una línea, la cifra va dentro de la barra (en blanco) si cabe: la línea no la cruza.
                dentro = tipo == "combinado" and abs(cero1 - y) > pl.medir(miles(v, dec1), tam_cifra) + 8
                cifra(bx + ancho / 2, min(y, cero1), v, dec1, (1, 1, 1) if dentro else TINTA, dentro)
        lineas = [s for s in series if s not in en_barras]
    elif tipo == "barras_apiladas":
        ancho = paso * 0.66
        acum = [0.0] * len(cats)
        for s in eje1:
            color = PALETA[series.index(s) % len(PALETA)]
            for j, v in enumerate(s["valores"]):
                if v is None or v <= 0:
                    continue
                bx = izq + paso * j + paso * 0.17
                ya, yb = y_de(acum[j], m1), y_de(acum[j] + v, m1)
                pl.caja(bx, yb, bx + ancho, ya, color)
                if etiquetas and ya - yb > 14 and not vertical:
                    t = miles(v, dec1)
                    if pl.medir(t, 5.6) < ancho - 2:
                        pl.texto(bx + ancho / 2 - pl.medir(t, 5.6) / 2, (ya + yb) / 2 + 2, t, 5.6, False, (1, 1, 1))
                acum[j] += v
        for j, tot in enumerate(acum):
            if tot:
                cifra(izq + paso * (j + 0.5), y_de(tot, m1), tot, dec1)
        lineas = eje2
    else:
        lineas = series
    # Las líneas (cada punto con su cifra, sin amontonar: con muchas categorías, una sí y otra no y la última).
    for s in lineas:
        i = series.index(s)
        color = PALETA[i % len(PALETA)]
        marcas = m2 if s.get("eje") == 2 and m2 else m1
        dec = dec2 if s.get("eje") == 2 and m2 else dec1
        tramo = []
        puntos = []
        for j, v in enumerate(s["valores"]):
            if v is None:
                if len(tramo) > 1:
                    pagina.draw_polyline(tramo, color=color, width=1.5)
                tramo = []
                continue
            p = (izq + paso * (j + 0.5), y_de(v, marcas))
            tramo.append(p)
            puntos.append((j, p, v))
        if len(tramo) > 1:
            pagina.draw_polyline(tramo, color=color, width=1.5)
        # Sin amontonar: la primera línea lleva sus cifras (una sí y otra no si son muchas) y las demás solo la última;
        # junto a barras, la línea solo su última cifra (las barras ya llevan las suyas).
        salto = 1 if len(cats) <= 12 else 2
        primera = s is lineas[0] and tipo == "linea"
        for j, p, v in puntos:
            pagina.draw_circle(p, 1.7, color=color, fill=color)
            ultima = j == puntos[-1][0]
            if etiquetas and ((primera and (j % salto == 0 or ultima)) or (not primera and ultima)):
                t = miles(v, dec)
                if not primera and ultima:
                    pl.texto(p[0] + 3, p[1] + 2.2, t, 5.8, True, color)
                else:
                    pl.texto(p[0] - pl.medir(t, 5.8) / 2, p[1] - 4, t, 5.8, False, color)
    for r in spec.get("referencias") or []:
        v = _num(r.get("valor"))
        if v is None:
            continue
        y = y_de(v, m1)
        pl.linea((izq, y), (der, y), color=REFERENCIA, ancho=1.2, guiones="[3 2] 0")
        if r.get("etiqueta"):
            t = str(r["etiqueta"])
            pl.texto(der - pl.medir(t, 6.4, True), y - 3 if y - tope_y > 10 else y + 8, t, 6.4, True, REFERENCIA)


def _horizontal(pl: Pluma, caja: tuple, cats: list[str], serie: dict, spec: dict, etiquetas: bool) -> None:
    x0, y0, x1, y1 = caja
    pares = sorted([(c, v) for c, v in zip(cats, serie["valores"]) if v is not None], key=lambda x: x[1], reverse=True)
    if not pares:
        return
    tam = 6.8
    dec = spec["decimales"] if isinstance(spec.get("decimales"), int) else decimales_de([v for _, v in pares])
    izq = x0 + max(pl.medir(c, tam) for c, _ in pares) + 8
    der = x1 - max(pl.medir(miles(v, dec), 6.4) for _, v in pares) - 8
    if spec.get("unidad"):
        pl.texto(izq, y0 + 6, str(spec["unidad"]), 6.6, False, GRIS)
        y0 += 10
    if spec.get("referencias"):
        y0 += 10                                   # la etiqueta de la referencia va arriba, sin tapar barras
    marcas = escala(max(v for _, v in pares), min(0, min(v for _, v in pares)))
    alto = (y1 - y0) / len(pares)

    def x_de(v):
        return izq + (der - izq) * (v - marcas[0]) / ((marcas[-1] - marcas[0]) or 1)

    for m in marcas:
        x = x_de(m)
        pl.linea((x, y0), (x, y1), color=GRIS_CLARO if m else GRIS, ancho=0.4 if m else 0.7)
    for i, (c, v) in enumerate(pares):
        cy = y0 + alto * (i + 0.5)
        pl.texto(izq - 4 - pl.medir(c, tam), cy + 2.4, c, tam, False, TINTA)
        a, b = sorted((x_de(0), x_de(v)))
        pl.caja(a, cy - alto * 0.32, b, cy + alto * 0.32, PALETA[0])
        if etiquetas:
            pl.texto(b + 3, cy + 2.2, miles(v, dec), 6.4, False, TINTA)
    for r in spec.get("referencias") or []:
        v = _num(r.get("valor"))
        if v is not None:
            x = x_de(v)
            pl.linea((x, y0 - 4), (x, y1), color=REFERENCIA, ancho=1.2, guiones="[3 2] 0")
            if r.get("etiqueta"):
                pl.texto(x + 3, y0 - 4, str(r["etiqueta"]), 6.4, True, REFERENCIA)


def alto_sugerido(spec: dict, ancho: float = 520.0) -> float:
    """El alto que pide un gráfico: los horizontales crecen con sus barras; los demás, una proporción del ancho."""
    if clase(spec.get("tipo")) == "barras_h":
        n = sum(1 for v in (spec.get("series") or [{}])[0].get("valores") or [] if v is not None)
        return max(140.0, 14.0 * n + 30)
    return max(170.0, ancho * 0.42)


def svg(spec: dict, ancho: float = 640.0, alto: float | None = None) -> str:
    """El mismo gráfico como SVG, para la pantalla (el texto en trazos: se ve igual sin las fuentes)."""
    import pymupdf

    alto = alto or alto_sugerido(spec, ancho)
    doc = pymupdf.open()
    pagina = doc.new_page(width=ancho, height=alto)
    dibujar(pagina, pymupdf.Rect(6, 4, ancho - 6, alto - 4), spec, pymupdf)
    salida = pagina.get_svg_image(text_as_path=True)
    doc.close()
    return salida
