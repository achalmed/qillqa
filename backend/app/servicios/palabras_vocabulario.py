"""servicios/palabras_vocabulario.py — EL VOCABULARIO DE LA CASA (2026-11-29, pedido de Edison: «también nos falta
de salud y de economía […] solo temas que más usamos»).

Los tesauros publicados resuelven lo general, no lo que el despacho escribe. Medido el 2026-11-29 con el corrector
del sistema: de 55 términos corrientes de economía en español le faltaban 33, y de 58 de salud, 26. Y no hay de
dónde traerlos: el tesauro de economía de referencia (ZBW) está en inglés y alemán, y el de salud en español (DeCS)
exige firmar un acuerdo de licencia. Lo que queda es escribirlos a mano, una vez, bien.

Esta lista NO es una fuente de autoridad: es el vocabulario que la casa declara que usa. Por eso pasa por los mismos
dos filtros que un tesauro de la UNESCO (`palabras_fuentes.traer`):

  · solo entra lo que al corrector le falta, de modo que una palabra que ya conoce no se duplica;
  · no entra lo que es otra palabra sin su tilde, de modo que un dedazo mío («economia») se queda fuera.

Se trae y se retira entera, como cualquier fuente, desde la misma pantalla. Nada de aquí es de la entidad: son
términos de economía, salud, estadística y derecho que están en cualquier libro de la materia.
"""
from __future__ import annotations

#: Ámbito -> los términos. El ámbito es el de `palabras.AMBITOS`, y es el que la pantalla muestra en cada palabra.
VOCABULARIO: dict[str, tuple[str, ...]] = {
    "economia": (
        # Estructuras de mercado y teoría
        "estanflación", "estanflacionario", "monopsonio", "monopsónico", "oligopsonio", "oligopolio",
        "oligopólico", "monopólico", "externalidad", "internalizar", "excedente", "asignativo",
        "marginalista", "keynesiano", "neokeynesiano", "poskeynesiano", "monetarista", "neoinstitucional",
        "inelástico", "inelástica",
        # Econometría y series de tiempo
        "econometría", "econométrico", "econométrica", "heterocedasticidad", "homocedasticidad",
        "cointegración", "autocorrelación", "multicolinealidad", "colinealidad", "endogeneidad",
        "exogeneidad", "estacionariedad", "estacionalidad", "desestacionalizar", "desestacionalizado",
        "deflactor", "deflactar", "indexación", "indexar", "rezago",
        # Dinero, banca y finanzas
        "dolarización", "desdolarización", "dolarizar", "bancarización", "bancarizar", "titulización",
        "desintermediación", "criptoactivo", "criptomoneda", "macroprudencial", "apalancamiento",
        "desapalancamiento", "fideicomiso", "contracíclico", "procíclico", "anticíclico",
        # Comercio y precios
        "arancelario", "paraarancelario", "subvaluación", "sobrevaluación", "dumping", "stock",
        # Empleo e informalidad
        "subempleo", "subocupación", "informalidad", "formalización", "mipyme", "mype",
        # Presupuesto público (el vocabulario de un informe de gasto)
        "presupuestal", "multianual", "plurianual", "devengado", "devengo", "girado", "sobrecanon",
        "focalización", "progresividad", "regresividad", "redistributivo", "sostenibilidad",
        "competitividad", "productividad",
    ),
    "salud": (
        # Salud pública y servicios
        "farmacovigilancia", "tecnovigilancia", "inmunización", "inmunizar", "inmunoprevenible",
        "prevenible", "teleconsulta", "telesalud", "telemedicina", "tamizaje", "triaje", "resolutividad",
        "contrarreferencia", "aseguramiento", "interculturalidad", "desabastecimiento", "trazabilidad",
        "micronutriente", "suplementación", "nutricional",
        # Epidemiología
        "epidemiológico", "epidemiológica", "letalidad", "comorbilidad", "morbimortalidad", "prevalencia",
        "nosocomial", "iatrogénico", "insalubridad",
        # Enfermedades y tratamientos que aparecen en los pedidos
        "zika", "chikunguña", "leishmaniasis", "bartonelosis", "bronquiolitis", "multidrogorresistente",
        "antirretroviral", "antibioticorresistencia", "pentavalente", "rotavirus", "neumococo",
        "hemodiálisis", "oncológico", "paliativo", "biosimilar", "bioequivalencia",
        # Materno e infantil
        "perinatal", "puerperal", "neonatología", "prematuridad", "ginecológica", "obstétrica",
    ),
    "cientifico": (
        "bayesiano", "frecuentista", "ergódico", "remuestreo", "submuestra", "sobremuestreo", "muestral",
        "contrafactual", "cuasiexperimental", "desagregación", "desagregado", "georreferenciado",
        "georreferenciación", "operacionalización", "operacionalizar", "replicabilidad", "reproducibilidad",
        "interoperabilidad", "interoperable", "metadato", "microdato", "quintil", "decil", "percentil",
        "cuantil",
    ),
    "juridico": (
        "predictibilidad", "ejecutabilidad", "intangibilidad", "inembargabilidad", "convencionalidad",
    ),
}


def terminos() -> dict[str, str]:
    """Palabra -> ámbito. Si una palabra apareciera en dos ámbitos, manda el primero."""
    salida: dict[str, str] = {}
    for ambito, palabras in VOCABULARIO.items():
        for palabra in palabras:
            salida.setdefault(palabra, ambito)
    return salida
