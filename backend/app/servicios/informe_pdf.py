"""El PDF de un consolidado, dibujado con PyMuPDF (2026-11-09; reemplaza el HTML maquetado por `pymupdf.Story`).

Edison, ante el PDF de «Todos los proyectos de inversión»: «el encabezado debería estar en cada página; la información
centrada entre arriba y abajo de la celda; esas barras horizontales… parece que se movieron y están encima de la
información; un espacio en blanco que no se está utilizando». Story no repetía la cabecera de las tablas, alineaba las
celdas arriba, partía mal la fila de cabecera (las barras granate sobre las filas) y empujaba bloques enteros a la página
siguiente. Aquí cada cosa se mide y se dibuja:

- **En cada página**: el encabezado (el título del informe a la izquierda; Qillqa, la fecha y quien lo pidió a la derecha)
  y el pie («Pág. n de N»). Una tabla que sigue en otra página repite su fila de cabecera.
- **Celdas centradas en vertical**, el texto partido por palabras; los números a la derecha. Una celda muy larga se corta
  en `MAX_LINEAS` con «…» (el texto entero está en el Excel y el Markdown).
- **Sin huecos**: el contenido corre seguido; solo el título de una tabla no se queda solo al pie (va con su cabecera y su
  primera fila). Las cifras van en una rejilla compacta que ocupa el ancho.
- **Anchos por contenido**: cada columna según el largo medio de su texto (potencia 0.8), sin bajar de su palabra más larga ni de un mínimo.

- **Gráficos** (2026-11-18, el consolidado de la educación pública: «tablas en PDF y gráficos»): el bloque `grafico` dibuja
  en vectores las barras de una serie (un periodo o un territorio por barra) con su cifra encima, en el granate de la marca.
- **La firma de Qillqa** (2026-11-18, Edison: «que resalte pero de manera elegante»): el sello de la marca y «Qillqa» en
  granate en el encabezado de cada página, con la fecha y quien lo pidió en gris; nunca sobre los datos.

- **El formato único** (2026-12-02, datafw §8.49): toda tabla y todo gráfico estadístico de la entidad se entrega por
  aquí, nazca el dato en datafw o en Consolidados; el papel con membrete del Marco Documental queda para los documentos
  administrativos. Como no hay segundo formato, lo que se pule aquí alcanza a todo cuadro. De ese día: margen lateral de
  2,54 cm (`MARGEN_X`), el pie firma «Qillqa» a secas, la referencia de la fuente sin sangría francesa, sin recuadro de
  cierre —el pie de cada página ya firma— y el encabezado sin hora, que robaba el ancho con el que el título se truncaba.

Lo puro (partir, anchos, numérico, escala) se prueba en tests/test_consolidados.py.
"""
from __future__ import annotations

from collections.abc import Callable
from datetime import datetime, timezone
from pathlib import Path

# Los colores de la paleta de Qillqa (frontend/src/paleta.ts, el estilo macOS desde el 2026-10-19; 2026-11-18, Edison: «ese
# color está horrible… cambia con el color de Qillqa»): la tinta como único acento, neutros y líneas finas. El granate y el
# dorado eran de la identidad antigua y ya no van en lo que genera el sistema.
TINTA = (0x1D / 255, 0x1D / 255, 0x1F / 255)            # texto y títulos (PALETA.texto)
GRANATE = TINTA                  # (nombre anterior: los títulos van en tinta)
GRIS = (0x66 / 255, 0x66 / 255, 0x6B / 255)             # textoTenue
GRIS_CLARO = (0xE5 / 255, 0xE5 / 255, 0xEA / 255)       # borde (hairline)
BORDE_FUERTE = (0xD1 / 255, 0xD1 / 255, 0xD6 / 255)     # bordeFuerte
FONDO_PAR = (0xFA / 255, 0xFA / 255, 0xFA / 255)        # superficieTenue
FONDO_CABECERA = (0xEF / 255, 0xEF / 255, 0xF1 / 255)   # superficieMedia: la cabecera de la tabla, sin relleno oscuro ni texto blanco
MARGEN = 34.0                      # arriba y abajo
MARGEN_X = 72.0                    # a los lados: 2,54 cm (Edison, 2026-12-02; antes 34 pt,
                                   # «el margen derecho está muy cortito»)
ALTO_ENCABEZADO = 34.0
ALTO_PIE = 22.0
MAX_LINEAS = 8
ALTO_TRAS_ENCABEZADO = 140.0       # lo que un encabezado de texto necesita debajo (su párrafo y el comienzo de lo que sigue)
PAD_X, PAD_Y = 4.0, 3.0

# Fuentes: Noto Sans o DejaVu Sans del sistema; si no están, las de base de PDF (Helvetica), que cubren el español.
_FUENTES = [
    ("/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf", "/usr/share/fonts/truetype/noto/NotoSans-SemiBold.ttf",
     "/usr/share/fonts/truetype/noto/NotoSans-Italic.ttf"),
    ("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
     "/usr/share/fonts/truetype/dejavu/DejaVuSans-Oblique.ttf"),
]
CREMA = (0xF5 / 255, 0xF5 / 255, 0xF7 / 255)             # el fondo de la ventana: la fila del total y el sello

Medir = Callable[[str, float, bool], float]
DORADO = BORDE_FUERTE             # (nombre anterior: las líneas de énfasis son grises finas)
GRANATE_SUAVE = FONDO_CABECERA
# El sello de la marca (el mismo dibujo que el icono de la web); si falta, el encabezado sale sin él.
LOGO = Path(__file__).resolve().parents[3] / "frontend" / "public" / "iconos" / "icono-monocromo.svg"


# --- lo puro -------------------------------------------------------------------------------------------------------------

def texto_de(valor, decimales: int | None = None) -> str:
    """Cómo se escribe una celda: «—» lo que falta; las cifras a la peruana (espacio fino de miles, coma decimal; 2026-11-18),
    con los `decimales` de su columna o los suyos; Sí/No."""
    from app.servicios.graficos import miles

    if valor is None or valor == "":
        return "—"
    if isinstance(valor, bool):
        return "Sí" if valor else "No"
    if isinstance(valor, (int, float)):
        if decimales is None:
            decimales = 0 if float(valor).is_integer() else 2
        return miles(valor, decimales)
    if isinstance(valor, list):
        return "; ".join(texto_de(v) for v in valor)
    return " ".join(str(valor).split())


def es_numerica(valores: list) -> bool:
    """Una columna es numérica si todo lo que tiene dato es número (se alinea a la derecha)."""
    con_dato = [v for v in valores if v not in (None, "")]
    return bool(con_dato) and all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in con_dato)


def _es_cifra(palabra: str) -> bool:
    """Si la palabra es un número tal como lo escribe `miles`: dígitos, el espacio fino de millar,
    la coma decimal, el signo y el porcentaje. Esas no se parten nunca."""
    limpio = palabra.strip("()%").replace("\u2009", "").replace(",", "").replace(".", "")
    limpio = limpio.lstrip("-\u2212+")
    return bool(limpio) and limpio.isdigit()


def partir(texto: str, ancho: float, medir: Medir, tamano: float, negrita: bool = False, max_lineas: int = MAX_LINEAS) -> list[str]:
    """El texto en líneas que caben en `ancho` (por palabras; una palabra más ancha se corta), hasta `max_lineas`; si
    sobra, la última termina en «…»."""
    lineas: list[str] = []
    for parrafo in (texto or "").split("\n"):
        actual = ""
        for palabra in parrafo.split(" "):
            prueba = f"{actual} {palabra}".strip() if actual else palabra
            if medir(prueba, tamano, negrita) <= ancho:
                actual = prueba
                continue
            if actual:
                lineas.append(actual)
            # Una palabra sola más ancha que la columna se corta por letras... salvo que sea una
            # CIFRA (2026-12-02): «103 753» salía como «103 75 / 3» en una columna estrecha, que no
            # se puede leer y que además engaña, porque parecen dos números. Una cifra se deja
            # entera y la columna se aprieta; si de verdad no cabe, el cuadro va apaisado.
            if not _es_cifra(palabra):
                while medir(palabra, tamano, negrita) > ancho and len(palabra) > 1:
                    corte = len(palabra)
                    while corte > 1 and medir(palabra[:corte], tamano, negrita) > ancho:
                        corte -= 1
                    lineas.append(palabra[:corte])
                    palabra = palabra[corte:]
            actual = palabra
        lineas.append(actual)
    if len(lineas) > max_lineas:
        ultima = lineas[max_lineas - 1]
        while ultima and medir(ultima + "…", tamano, negrita) > ancho:
            ultima = ultima[:-1]
        lineas = lineas[: max_lineas - 1] + [ultima.rstrip() + "…"]
    return lineas or [""]


def _tam_tabla(n: int) -> float:
    """El cuerpo de letra de una tabla según cuántas columnas tiene."""
    return 6.8 if n > 10 else 7.6 if n > 6 else 8.4


def ancho_minimo_tabla(cabecera: list[str], filas: list[list], medir: Medir, decimales=None) -> float:
    """Lo que esa tabla necesita de ancho para que ninguna celda se apriete: la suma de los pisos de
    sus columnas. Si supera el ancho útil de la página, el cuadro pide ir apaisado."""
    from app.servicios.graficos import decimales_de

    n = len(cabecera)
    if not n:
        return 0.0
    tam = _tam_tabla(n)
    numericas = [es_numerica([f[j] if j < len(f) else None for f in filas]) for j in range(n)]
    decs = [(decimales if decimales is not None else decimales_de([f[j] for f in filas if j < len(f)]))
            if numericas[j] else None for j in range(n)]
    textos = [[texto_de(v, decs[j]) for j, v in enumerate((list(f) + [None] * n)[:n])] for f in filas]
    total = 0.0
    for j in range(n):
        celdas = [f[j] for f in textos]
        anchos = []
        for c in celdas:
            if _es_cifra(c):
                anchos.append(medir(c, tam, False))
            else:
                anchos += [medir(w, tam, False) for w in c.split()]
        anchos += [medir(w, tam, True) for w in cabecera[j].split()]
        total += max(anchos + [28.0]) + 2 * PAD_X + 1
    return total


def anchos_columnas(cabecera: list[str], filas: list[list[str]], total: float, medir: Medir, tamano: float) -> list[float]:
    """El ancho de cada columna (suman `total`): por el largo medio del texto (potencia 0.8, para que una columna con el triple
    de texto no se lleve el triple de ancho), sin bajar de lo que pide su palabra más larga (hasta un tope) ni de
    un mínimo. Exponente 0.8: el título largo gana ancho sin aplastar lo corto. Las cabeceras parten en dos a cuatro
    líneas: su palabra más larga cuenta, su largo total no."""
    n = len(cabecera)
    if not n:
        return []
    minimo = max(28.0, min(60.0, total / (n * 2.2)))
    pesos, pisos = [], []
    for j in range(n):
        celdas = [f[j] for f in filas if j < len(f)]
        medio = sum(len(c) for c in celdas) / len(celdas) if celdas else 8
        # La palabra más larga del contenido y de la cabecera (en negrita, como se dibuja) no se
        # parte. Una CIFRA cuenta entera (2026-12-02): `str.split()` divide por cualquier espacio
        # Unicode, el fino de millar incluido, así que «103 753» medía como «103» y la columna
        # recibía la mitad del ancho que necesita.
        anchos_celda = []
        for c in celdas:
            if _es_cifra(c):
                anchos_celda.append(medir(c, tamano, False))
            else:
                anchos_celda += [medir(w, tamano, False) for w in c.split()]
        larga = max(anchos_celda + [medir(w, tamano, True) for w in cabecera[j].split()] + [0])
        pisos.append(max(minimo, min(larga + 2 * PAD_X + 1, total * 0.28)))
        pesos.append(max(medio, 4) ** 0.8)
    libre = total - sum(pisos)
    if libre <= 0:
        return [p * total / sum(pisos) for p in pisos]
    suma = sum(pesos)
    return [pisos[j] + libre * pesos[j] / suma for j in range(n)]


# --- el dibujo -----------------------------------------------------------------------------------------------------------

class _Lienzo:
    """Las páginas del informe: el encabezado y el pie en cada una y un cursor `y` que baja."""

    def __init__(self, titulo: str, sello: str, apaisado: bool) -> None:
        import pymupdf

        self.pymupdf = pymupdf
        self.doc = pymupdf.open()
        self.rect = pymupdf.paper_rect("a4-l" if apaisado else "a4")
        self.titulo, self.sello = titulo, sello
        self.pie = "Qillqa"
        self.fuentes = self._fuentes()
        self.logo = self._logo()
        self.izq, self.der = MARGEN_X, self.rect.width - MARGEN_X
        self.ancho = self.der - self.izq
        self.abajo = self.rect.height - MARGEN - ALTO_PIE
        self.pagina = None
        self.y = 0.0
        self.nueva_pagina()

    def _fuentes(self) -> dict:
        for normal, negrita, cursiva in _FUENTES:
            if Path(normal).is_file() and Path(negrita).is_file():
                c = cursiva if Path(cursiva).is_file() else normal
                return {False: ("qnormal", normal, self.pymupdf.Font(fontfile=normal)),
                        True: ("qnegrita", negrita, self.pymupdf.Font(fontfile=negrita)),
                        "i": ("qcursiva", c, self.pymupdf.Font(fontfile=c))}
        return {False: ("helv", None, self.pymupdf.Font("helv")), True: ("hebo", None, self.pymupdf.Font("hebo")),
                "i": ("heit", None, self.pymupdf.Font("heit"))}

    def _logo(self):
        try:
            # La silueta del icono (versión monocroma, blanca) en tinta: el sello sin el granate de la identidad antigua.
            svg = self.pymupdf.open("svg", LOGO.read_bytes().replace(b'fill="#FFFFFF"', b'fill="#1D1D1F"'))
            return self.pymupdf.open("pdf", svg.convert_to_pdf())
        except Exception:  # noqa: BLE001 — sin el sello, la firma va solo en texto
            return None

    def medir(self, texto: str, tamano: float, negrita: bool | str = False) -> float:
        return self.fuentes[negrita][2].text_length(texto, fontsize=tamano)

    def escribir(self, x: float, y: float, texto: str, tamano: float, negrita: bool | str = False, color=TINTA) -> None:
        """Escribe una línea con su LÍNEA BASE en `y`."""
        nombre, archivo, _ = self.fuentes[negrita]
        self.pagina.insert_text((x, y), texto, fontsize=tamano, fontname=nombre, fontfile=archivo, color=color)

    def nueva_pagina(self) -> None:
        self.pagina = self.doc.new_page(width=self.rect.width, height=self.rect.height)
        arriba = MARGEN
        # El encabezado de cada página: el título a la izquierda; a la derecha, la firma (el sello y «Qillqa» en granate, la
        # fecha y quien lo pidió en gris); una línea fina debajo con un trazo dorado bajo la firma.
        marca, resto = (self.sello.split(" · ", 1) + [""])[:2] if self.sello.startswith("Qillqa") else ("", self.sello)
        resto = f" · {resto}" if marca and resto else resto
        ancho_marca = self.medir(marca, 8.5, True) if marca else 0
        ancho_resto = self.medir(resto, 7.5)
        lado = 10.0 if marca and self.logo is not None else 0.0
        firma = lado + (3 if lado else 0) + ancho_marca + ancho_resto
        titulo = partir(self.titulo, self.ancho - firma - 16, self.medir, 9.5, True, 1)[0]
        self.escribir(self.izq, arriba + 10, titulo, 9.5, True, GRANATE)
        x = self.der - firma
        if lado:
            self.pagina.show_pdf_page(self.pymupdf.Rect(x, arriba + 1.6, x + lado, arriba + 1.6 + lado), self.logo, 0)
            x += lado + 3
        if marca:
            self.escribir(x, arriba + 10, marca, 8.5, True, GRANATE)
            x += ancho_marca
        self.escribir(x, arriba + 10, resto, 7.5, False, GRIS)
        self.pagina.draw_line((self.izq, arriba + 16), (self.der, arriba + 16), color=GRIS_CLARO, width=0.6)
        self.y = arriba + ALTO_ENCABEZADO

    def cabe(self, alto: float) -> bool:
        return self.y + alto <= self.abajo

    def asegurar(self, alto: float) -> None:
        if not self.cabe(alto):
            self.nueva_pagina()

    def pies(self) -> None:
        n = self.doc.page_count
        for i, pagina in enumerate(self.doc):
            self.pagina = pagina
            texto = f"Pág. {i + 1} de {n}"
            base = self.rect.height - MARGEN
            self.pagina.draw_line((self.izq, base - 11), (self.der, base - 11), color=GRIS_CLARO, width=0.4)
            # La firma también al pie (2026-11-18, como el informe de la educación pública): en granate, discreta.
            self.escribir(self.izq, base, self.pie, 6.6, True, GRANATE)
            self.escribir(self.der - self.medir(texto, 6.5), base, texto, 6.5, False, GRIS)


def _parrafo(l: _Lienzo, texto: str, tamano: float = 8.5, negrita: bool = False, color=TINTA, antes: float = 0, sangria: float = 0) -> None:
    lineas = partir(texto, l.ancho - sangria, l.medir, tamano, negrita, 200)
    alto = tamano * 1.35
    l.y += antes
    for ln in lineas:
        l.asegurar(alto)
        l.escribir(l.izq + sangria, l.y + tamano, ln, tamano, negrita, color)
        l.y += alto


def _indicadores(l: _Lienzo, items: list[dict]) -> None:
    """Las cifras en una rejilla que ocupa el ancho: el valor arriba en negrita, su etiqueta debajo en gris (hasta tres
    líneas). Cada fila de la rejilla mide lo que su celda más alta, no más."""
    if not items:
        return
    por_fila = max(1, int(l.ancho // 118))
    ancho = l.ancho / por_fila
    for i in range(0, len(items), por_fila):
        fila = items[i: i + por_fila]
        celdas = [(partir(texto_de(x.get("valor")), ancho - 8, l.medir, 10.5, True, 2),
                   partir(str(x.get("etiqueta", "")), ancho - 8, l.medir, 7, False, 3)) for x in fila]
        alto = max(len(v) * 13 + len(e) * 9 for v, e in celdas) + 6
        l.asegurar(alto)
        for k, (valores, etiquetas) in enumerate(celdas):
            x = l.izq + k * ancho
            if k:
                l.pagina.draw_line((x - 4, l.y + 1), (x - 4, l.y + alto - 5), color=GRIS_CLARO, width=0.5)
            yy = l.y
            for v in valores:
                l.escribir(x, yy + 10.5, v, 10.5, True)
                yy += 13
            for e in etiquetas:
                l.escribir(x, yy + 7, e, 7, False, GRIS)
                yy += 9
        l.y += alto + 2


def _nota(l: _Lienzo, nota: str = "", fuentes: list[str] | tuple = ()) -> None:
    """La nota APA bajo una tabla o figura: «Nota.» en cursiva y el texto; después la fuente o fuentes, cada una en su línea con
    sangría francesa (APA 7; Edison, 2026-11-16: «estrictamente en sistema APA»)."""
    fuentes = [f for f in dict.fromkeys(str(x).strip() for x in fuentes or []) if f]
    if not nota and not fuentes:
        return
    tam = 7.0
    cuerpo = nota.strip()
    if fuentes:
        cuerpo = (cuerpo + " " if cuerpo else "") + ("Fuente:" if len(fuentes) == 1 else "Fuentes:")
    l.y += 2
    lineas = partir(cuerpo, l.ancho - l.medir("Nota. ", tam, "i"), l.medir, tam, False, 200)
    for k, ln in enumerate(lineas):
        l.asegurar(tam * 1.4)
        x = l.izq
        if k == 0:
            l.escribir(x, l.y + tam, "Nota.", tam, "i", GRIS)
            x += l.medir("Nota. ", tam, "i")
        l.escribir(x, l.y + tam, ln, tam, False, GRIS)
        l.y += tam * 1.4
    for f in fuentes:
        for ln in partir(_sin_cursiva(f), l.ancho, l.medir, tam, False, 20):
            l.asegurar(tam * 1.4)
            l.escribir(l.izq, l.y + tam, ln, tam, False, GRIS)
            l.y += tam * 1.4
    l.y += 4


def _sin_cursiva(t: str) -> str:
    """La referencia sin las marcas de cursiva de Markdown (*Título*): en el PDF va como texto llano."""
    return t.replace("*", "")


def _rotulo(l: _Lienzo, tipo: str, numero: int | None, titulo: str) -> None:
    """«Tabla 3» o «Figura 2» en negrita y el título en cursiva debajo (APA 7); sin número, solo el título en negrita."""
    if numero is None:
        if titulo:
            _parrafo(l, titulo, 10.5, True, GRANATE, antes=4)
            l.y += 2
        return
    l.y += 6
    l.escribir(l.izq, l.y + 9, f"{tipo} {numero}", 9, True, GRANATE)
    l.y += 13
    for ln in partir(titulo, l.ancho, l.medir, 9, False, 4):
        l.escribir(l.izq, l.y + 9, ln, 9, "i", TINTA)
        l.y += 12.2
    l.y += 3


def _figura(l: _Lienzo, spec: dict, numero: int | None = None, nota: str = "", fuentes: list[str] | tuple = ()) -> None:
    """Un gráfico de `servicios/graficos.py` (el mismo que se ve en pantalla) con su rótulo y su nota."""
    from app.servicios import graficos

    if not graficos.valido(spec):
        return
    # Nunca más alto que una página (un horizontal de 25 departamentos en apaisado): si no, deja una página en blanco.
    disponible = l.abajo - (MARGEN + ALTO_ENCABEZADO) - 70
    alto = min(graficos.alto_sugerido(spec, l.ancho), disponible)
    queda = l.abajo - l.y - 70
    if alto > queda >= 220:                        # cabe apretado en lo que queda de la página: mejor que una hoja vacía
        alto = queda
    l.asegurar(34 + alto + 20)
    _rotulo(l, "Figura", numero, str(spec.get("titulo") or ""))
    graficos.dibujar(l.pagina, l.pymupdf.Rect(l.izq, l.y, l.der, l.y + alto), spec, l.pymupdf)
    l.y += alto + 2
    _nota(l, nota, fuentes)


def _tabla(l: _Lienzo, titulo: str, cabecera: list[str], filas: list[list], numero: int | None = None, nota: str = "",
           fuentes: list[str] | tuple = (), decimales: int | None = None, destacar: list[int] | tuple = ()) -> None:
    from app.servicios.graficos import decimales_de

    n = len(cabecera)
    if not n:
        return
    tam = _tam_tabla(n)
    numericas = [es_numerica([f[j] if j < len(f) else None for f in filas]) for j in range(n)]
    # Los decimales de cada columna de cifras, los mismos en todas sus filas (46 031,2 · 3,44 · 69 244).
    # Los que el cuadro declara (2026-11-19, `cruce.decimales`), iguales en todas sus columnas de cifras.
    decs = [(decimales if decimales is not None else decimales_de([f[j] for f in filas if j < len(f)])) if numericas[j] else None
            for j in range(n)]
    textos = [[texto_de(v, decs[j]) for j, v in enumerate((list(f) + [None] * n)[:n])] for f in filas]
    totales = {i for i, f in enumerate(filas) if f and str(f[0]).strip().lower() in ("total", "perú", "total departamentos")}
    totales |= {int(i) for i in destacar if isinstance(i, int) and 0 <= i < len(filas)}
    anchos = anchos_columnas([str(c) for c in cabecera], textos, l.ancho, l.medir, tam)
    xs = [l.izq + sum(anchos[:j]) for j in range(n)]
    interlinea = tam * 1.28

    def alto_de(lineas_por_celda: list[list[str]]) -> float:
        return max(len(ls) for ls in lineas_por_celda) * interlinea + 2 * PAD_Y

    cab_lineas = [partir(str(c), anchos[j] - 2 * PAD_X, l.medir, tam, True, 7) for j, c in enumerate(cabecera)]
    alto_cab = alto_de(cab_lineas)

    def fila(lineas_por_celda: list[list[str]], alto: float, encabezado: bool, par: bool, total: bool = False) -> None:
        y0 = l.y
        if encabezado:
            # La cabecera, clara (gris de superficie) con el texto en tinta y una línea fina debajo: nada de relleno oscuro.
            l.pagina.draw_rect(l.pymupdf.Rect(l.izq, y0, l.der, y0 + alto), color=None, fill=FONDO_CABECERA)
            l.pagina.draw_line((l.izq, y0 + alto), (l.der, y0 + alto), color=BORDE_FUERTE, width=0.6)
        elif total:
            # La fila del total (o del Perú): fondo de ventana, en negrita, con una línea fina arriba.
            l.pagina.draw_rect(l.pymupdf.Rect(l.izq, y0, l.der, y0 + alto), color=None, fill=CREMA)
            l.pagina.draw_line((l.izq, y0), (l.der, y0), color=BORDE_FUERTE, width=0.6)
        elif par:
            l.pagina.draw_rect(l.pymupdf.Rect(l.izq, y0, l.der, y0 + alto), color=None, fill=FONDO_PAR)
        for j, lineas in enumerate(lineas_por_celda):
            # Centrado en vertical: el bloque de líneas en medio del alto de la fila.
            bloque = len(lineas) * interlinea
            yy = y0 + (alto - bloque) / 2 + tam * 0.98
            for ln in lineas:
                x = xs[j] + PAD_X
                # Los números y su título, a la derecha (2026-11-16, Edison: «alinear verticalmente»): el título de una
                # columna de cifras queda sobre ellas, no corrido a la izquierda.
                if numericas[j]:
                    x = xs[j] + anchos[j] - PAD_X - l.medir(ln, tam, encabezado)
                l.escribir(x, yy, ln, tam, encabezado or total, TINTA)
                yy += interlinea
        if not encabezado:
            l.pagina.draw_line((l.izq, y0 + alto), (l.der, y0 + alto), color=GRIS_CLARO, width=0.4)
        l.y = y0 + alto

    cuerpo = [[partir(t, anchos[j] - 2 * PAD_X, l.medir, tam) for j, t in enumerate(f)] for f in textos]
    altos = [alto_de(c) for c in cuerpo]
    # El título no se queda solo al pie: va con la cabecera y la primera fila.
    primera = altos[0] if altos else interlinea + 2 * PAD_Y
    l.asegurar((34 if numero else 18 if titulo else 0) + alto_cab + primera * min(len(cuerpo), 4))
    _rotulo(l, "Tabla", numero, titulo)
    fila(cab_lineas, alto_cab, True, False)
    if not cuerpo:
        _parrafo(l, "Sin registros con estos filtros.", 8, False, GRIS, antes=2)
    for i, (celdas, alto) in enumerate(zip(cuerpo, altos)):
        if not l.cabe(alto):
            l.nueva_pagina()
            fila(cab_lineas, alto_cab, True, False)     # la cabecera se repite en cada página
        fila(celdas, alto, False, i % 2 == 1, i in totales)
    l.y += 2
    _nota(l, nota, fuentes)
    l.y += 6


def _pide_apaisado(bloques: list[dict], medir: Medir, ancho_vertical: float) -> list[str]:
    """Los títulos de las tablas que NO caben a lo ancho de una página vertical.

    Que el formato se decida midiendo y no a ojo (Edison, 2026-12-02: «tú tienes que decidir el
    formato más adecuado; no es que a todos vamos a poner vertical u horizontal»). Un cuadro de
    pocas columnas se lee mejor vertical —más filas por página y menos papel—; uno de muchas pide
    el apaisado. Lo que no vale es elegirlo por costumbre."""
    aprietan = []
    for b in bloques:
        if b.get("tipo") != "tabla":
            continue
        cab = [str(c) for c in b.get("cabecera") or []]
        if not cab:
            continue
        if ancho_minimo_tabla(cab, b.get("filas") or [], medir, b.get("decimales")) > ancho_vertical:
            aprietan.append(str(b.get("titulo") or "(sin título)"))
    return aprietan


def pdf_informe(titulo: str, bloques: list[dict], nota: str = "", cuando: datetime | None = None, quien: str = "",
                apaisado: bool | str = False) -> bytes:
    """El PDF de un informe: `bloques` son {tipo: 'indicadores'|'tabla'|'grafico'|'texto', …}

    `apaisado` admite True, False o "auto": con "auto" se mide lo que piden las tablas y se apaisa
    solo si alguna no cabe a lo ancho de una página vertical (nunca por costumbre). (los de `bloques_de_resultado` o los
    que manda la pantalla). Las tablas y los gráficos con `numerar` llevan «Tabla n»/«Figura n» (APA) y su `nota` con sus
    `fuentes`. Texto: Markdown ligero (encabezados con #, viñetas con «- »)."""
    cuando = cuando or datetime.now(timezone.utc)
    local = cuando.astimezone()
    sello = f"Qillqa · {local.strftime('%d/%m/%Y')}" + (f" · {quien}" if quien else "")
    if apaisado == "auto":
        # Se mide con un lienzo vertical y, si alguna tabla no cabe, se rehace apaisado. El lienzo
        # vacío es barato: abre un documento sin páginas y carga las fuentes.
        prueba = _Lienzo(titulo, sello, False)
        aprietan = _pide_apaisado(bloques, prueba.medir, prueba.ancho)
        prueba.doc.close()
        apaisado = bool(aprietan)
    l = _Lienzo(titulo, sello, apaisado)
    l.pie = f"Qillqa · {local.strftime('%d/%m/%Y')}" + (f" · {quien}" if quien else "")
    _parrafo(l, titulo, 15, True, GRANATE)
    if nota:
        _parrafo(l, nota, 8, False, GRIS, antes=1)
    l.y += 6
    n_tabla = n_figura = 0
    for b in bloques:
        tipo = b.get("tipo")
        if tipo == "indicadores":
            _indicadores(l, b.get("items") or [])
        elif tipo == "tabla":
            numero = None
            if b.get("numerar"):
                n_tabla += 1
                numero = n_tabla
            _tabla(l, str(b.get("titulo") or ""), [str(c) for c in b.get("cabecera") or []], b.get("filas") or [], numero,
                   str(b.get("nota") or ""), b.get("fuentes") or (), b.get("decimales"), b.get("destacar") or ())
        elif tipo == "grafico":
            spec = dict(b.get("spec") or b)
            if not spec.get("categorias") and spec.get("etiquetas"):       # la forma de una serie (la pantalla, 2026-11-18)
                spec = {"tipo": "barras", "titulo": spec.get("titulo", ""), "categorias": list(spec["etiquetas"]),
                        "unidad": spec.get("unidad", ""), "series": [{"nombre": spec.get("titulo", ""), "valores": list(spec.get("valores") or [])}]}
            numero = None
            if b.get("numerar", True):
                n_figura += 1
                numero = n_figura
            _figura(l, spec, numero, str(b.get("nota") or ""), b.get("fuentes") or ())
        else:
            for ln in str(b.get("texto") or "").splitlines():
                if ln.startswith("#"):
                    # Un encabezado no queda solo al pie de la página (2026-11-19): con él, su párrafo y el comienzo de lo
                    # que sigue, o pasa a la página siguiente.
                    l.asegurar(ALTO_TRAS_ENCABEZADO)
                    _parrafo(l, ln.lstrip("#").strip(), 10.5, True, GRANATE, antes=4)
                elif ln.startswith("- "):
                    _parrafo(l, "• " + ln[2:], 8.5, sangria=8)
                elif ln.strip():
                    _parrafo(l, ln, 8.5)
            l.y += 4
    l.pies()
    datos = l.doc.tobytes(garbage=3, deflate=True)
    l.doc.close()
    return datos
