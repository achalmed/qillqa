"""servicios/conocimiento/prompt.py — el prompt con que una persona le pide a su asistente (ChatGPT, Claude, Gemini…)
que lea un documento oficial de una institución y devuelva el YAML que Qillqa carga. Puro.

Qillqa no llama a ningún modelo: arma el prompt con lo que ya sabe de la entidad (su id y la lista de sus órganos
con sus ids, para que el asistente los nombre sin ambigüedad), la persona lo usa con el PDF y pega la respuesta. Un
prompt por tipo de documento: cada uno dice qué buscar; el formato de salida es el mismo para todos.
"""
from __future__ import annotations

from app.servicios.conocimiento import vocabulario as voc
from app.servicios.conocimiento.lectura import CATEGORIAS, TIPO, VERSION
from app.servicios.conocimiento.lectura import VINCULOS_DE_CABEZAS as _CABEZAS

# documento → (qué es, qué extraer)
DOCUMENTOS: dict[str, tuple[str, str]] = {
    "rof": (
        "el Reglamento de Organización y Funciones (ROF), el Manual de Operaciones (MOP) o la ley de organización y funciones",
        """- `estructura`: la estructura orgánica completa, con el código que le da el documento (01.1, 07.2.1). En `padre` va el
  código del órgano del que DEPENDE según el documento («Depende de la Secretaría General»), que no siempre es el del
  rótulo bajo el que aparece listado («07 Órganos de asesoramiento» es una clasificación, no un padre). Si el
  documento no dice de quién depende, deje `padre` vacío. Las siglas, aparte, en `siglas`. Si el órgano está en la lista
  del Directorio, aunque haya cambiado de nombre o de lugar, ponga su `id`.
- `organigrama`: solo si el documento trae el DIBUJO del organigrama. Diga lo que el dibujo hace, no lo que debería hacer: en
  `trazos`, si une a una clase de órganos con línea continua o discontinua; en `cabezas`, los pares de órganos sin superior que
  pone a la misma altura (`b` es el del eje); en `leyenda`, su leyenda literal. En cada órgano de `estructura`, solo si el dibujo lo
  distingue: `trazo` (su propia línea), `banda` (el rótulo del grupo aparte en que lo pone) y `dentro` (el código del órgano en
  cuya caja está). El dibujo no decide de quién depende un órgano: si contradice al texto, `padre` sigue al texto y la
  diferencia va a `observaciones`.
- De la entidad (`raiz: true`): `naturaleza`, `finalidad`, `ambito`, cada `competencia` (una por materia), cada `funcion`
  general, cada `norma` de la base legal y cada `sistema` administrativo o funcional sobre el que ejerce rectoría.
- De cada órgano y unidad orgánica: `naturaleza` (el párrafo que lo define), todas sus `funcion` (una por literal, sin
  resumir ni fusionar), sus `atribucion` (lo que puede aprobar, resolver, autorizar o delegar) y sus `relacion`
  (de quién depende, con quién coordina, a quién supervisa, qué órganos colegiados, organismos adscritos o empresas
  vinculadas tiene la entidad).
- En `completo` ponga `[funcion]` en cada órgano cuyas funciones lista entero el documento.""",
    ),
    "tupa": (
        "el Texto Único de Procedimientos Administrativos (TUPA) o el de servicios no exclusivos (TUSNE)",
        """- Un `procedimiento` (o `servicio`) por cada uno, en el órgano que lo atiende, con `titulo` (su denominación), `texto`
  (qué es) y en `datos`: `codigo`, `requisitos` (lista), `plazo`, `costo`, `calificacion` (aprobación automática,
  silencio positivo o negativo), `canal`, `inicia_en`, `resuelve`, `reconsideracion`, `apelacion` y `base_legal` (lista).
- Si el documento no dice qué órgano lo atiende, póngalo en la entidad (`raiz: true`) con calidad `por_verificar`.""",
    ),
    "planes": (
        "un plan (PESEM, PEI o POI) o una memoria institucional",
        """- De la entidad: `mision`, `vision`, cada `objetivo` estratégico (con su código en `clave`), cada `indicador` (en `datos`:
  `unidad`, `linea_base`, `anio_base`, `metas` como lista de `{anio, valor}` y `responsable`) y cada `meta`.
- De cada órgano responsable de una acción estratégica o actividad operativa: su `objetivo` o `meta`, con el código del plan.
- Los `proceso` del mapa de procesos, si los trae, con `datos.tipo`: estrategico, misional o soporte.""",
    ),
    "personal": (
        "el Cuadro para Asignación de Personal (CAP o CAP Provisional), el Cuadro de Puestos de la Entidad (CPE), el Presupuesto Analítico de Personal (PAP) o un manual de cargos o de perfiles de puestos",
        """- Un hecho `personal` por órgano, con en `datos`: `cargos` (lista de `{cargo, clasificacion, total, ocupados, previstos}`) y
  `total`. No copie nombres de personas: solo cargos y cantidades.
- De un manual de perfiles: un `personal` por puesto, con `titulo` (el puesto) y `datos.requisitos`, `datos.funciones`.""",
    ),
    "norma": (
        "una ley, un decreto o una resolución que crea, modifica o reorganiza la entidad o alguno de sus órganos",
        """- Un `hito` por cada cambio que la norma produce (creación, cambio de denominación, fusión, absorción, transferencia de
  funciones, adscripción, extinción), en el órgano afectado, con `datos.tipo` y `datos.fecha`.
- Las `funcion`, `competencia` y `atribucion` que la norma asigna, en el órgano que las recibe.
- La norma misma, como `norma` de la entidad, con `datos.tipo`, `datos.numero`, `datos.fecha` y `datos.estado`
  (vigente, modificada o derogada).""",
    ),
    "general": (
        "un documento oficial de la entidad",
        """- Todo lo que el documento afirme sobre la entidad y sus órganos y quepa en alguna de las clases de abajo. Lo que no
  quepa, a `observaciones`.""",
    ),
}

VINCULOS_DE_CABEZAS = " | ".join(_CABEZAS)
_CLASES = "\n".join(f"  - `{c}`: {etq.lower()}" for c, (_, etq, _u) in voc.CLASES.items())
_RELACIONES = ", ".join(f"`{k}`" for k in voc.RELACIONES)


def lista_de_organos(raiz_id: int, dentro: dict[int, dict], tope: int = 700) -> str:
    """Los órganos que el Directorio ya tiene de la entidad, sangrados por nivel y con su id."""
    hijos: dict[int | None, list[dict]] = {}
    for n in dentro.values():
        if n["id"] != raiz_id and n.get("activo", True):
            hijos.setdefault(n.get("parent_id"), []).append(n)
    lineas: list[str] = []

    def bajar(padre: int, nivel: int) -> None:
        for h in sorted(hijos.get(padre, []), key=lambda x: (x.get("orden") or 0, x["nombre"])):
            if len(lineas) < tope:
                lineas.append(f"{'  ' * nivel}- id {h['id']}: {h['nombre']}")
            bajar(h["id"], nivel + 1)

    bajar(raiz_id, 0)
    return "\n".join(lineas)


def armar(documento: str, entidad: dict, organos: str) -> str:
    """El prompt completo para un tipo de documento y una entidad."""
    que_es, que_extraer = DOCUMENTOS.get(documento, DOCUMENTOS["general"])
    nombre = entidad["nombre"] + (f" ({entidad['siglas']})" if entidad.get("siglas") else "")
    conocidos = (
        f"""Estos son los órganos que el sistema ya tiene registrados de la entidad. Cuando el documento hable de uno de ellos,
identifíquelo con su `id` y copie además su `nombre` tal como lo escribe el documento. Si el documento trae un órgano
que no está en la lista, escríbalo solo con `nombre` y `padre` (el nombre del órgano del que depende): el sistema lo
mostrará como «no ubicado» y no inventará nada.

{organos}"""
        if organos else
        "El sistema aún no tiene el organigrama de esta entidad: identifique cada órgano con `nombre` y `padre`, y traiga `estructura`."
    )
    return f"""# Extracción de conocimiento institucional: {nombre}

Va a leer {que_es} de **{nombre}**, que adjunto completo, y a devolver su contenido estructurado en YAML para cargarlo
en un sistema de gestión documental. No es un resumen: es una transcripción ordenada, dato por dato, con su cita.

## Reglas

1. **Solo lo que el documento dice.** No complete con lo que sabe de la entidad, de otras normas o de versiones
   anteriores. Si algo no está en el documento, no va.
2. **Texto literal.** Copie cada función, competencia o requisito con las palabras del documento, completo, sin
   resumir, sin fusionar dos literales en uno y sin partir uno en dos. Quite solo los saltos de línea y los números de
   página que el PDF deja en medio.
3. **Toda afirmación lleva su cita** (`cita`: «art. 48, lit. a», «num. 5.2», «anexo 1») y, si se ve, su `pagina`. Si el
   documento anota de qué norma viene un texto («Texto según el artículo 24 del Decreto Supremo N.° …»), cópielo en
   `origen_normativo`.
4. **Diga la calidad de cada dato** en `calidad`:
   - `extraido`: está en el documento, con esas palabras, en la cita que indica. Es el valor normal.
   - `inferido`: no está dicho así; usted lo deduce de lo que el documento dice (por ejemplo, una relación de
     supervisión que se desprende de una función). Explique en `texto` de dónde lo deduce.
   - `por_verificar`: el documento es ambiguo, ilegible o se contradice en ese punto.
5. **No deje órganos fuera.** Recorra el documento de principio a fin. Si es largo y no alcanza en una respuesta,
   deténgase al terminar un órgano, diga hasta cuál llegó y continúe en la siguiente con el mismo encabezado
   (`tipo`, `version`, `entidad`, `fuente`): cada parte se carga por separado.
6. Lo que le genere duda, lo que parezca un error del documento y lo que no cupo en ninguna clase va a `observaciones`.

## Qué extraer de este documento

{que_extraer}

## Los órganos de la entidad

{conocidos}

## Formato de salida

Un solo bloque ```yaml, sin texto antes ni después. Fechas `AAAA-MM-DD`. Lo que no se sabe se omite (no escriba
«no especificado»).

```yaml
tipo: {TIPO}
version: {VERSION}
entidad: {{id: {entidad['id']}, nombre: "{entidad['nombre']}", siglas: "{entidad.get('siglas') or ''}"}}
fuente:
  clave: rof-2026                 # corta y estable: tipo y año
  tipo: rof                       # {' | '.join(voc.TIPOS_FUENTE)}
  titulo: "Texto Integrado del Reglamento de Organización y Funciones de …"
  norma: "Resolución Ministerial N.° 000-2026-XX"      # la que lo aprueba
  fecha_publicacion: 2026-07-10
  vigente_desde: 2026-07-11
  url: "https://…"                # de dónde se bajó, si lo sabe
  paginas: 153
estructura:                       # solo si el documento trae la estructura orgánica
  - {{codigo: "01.1", nombre: "Despacho Ministerial", padre: "", categoria: alta_direccion}}
  - {{codigo: "07.1", nombre: "Oficina General de Planeamiento y Presupuesto", padre: "", categoria: organo_asesoramiento}}
  - {{codigo: "07.1.1", nombre: "Oficina de Planeamiento y Modernización", padre: "07.1", categoria: unidad_organica}}
organigrama:                      # solo si el documento trae el dibujo; todo es opcional
  documento: "Organigrama, Anexo 1 del ROF"
  trazos: {{organo_control: discontinua, organo_defensa: continua}}     # continua | discontinua
  cabezas: [{{a: "01.2", b: "01.1", vinculo: coordinacion}}]            # {VINCULOS_DE_CABEZAS}
  leyenda: ["Línea continua: dependencia jerárquica"]
organos:
  - raiz: true                    # la entidad misma
    nombre: "{entidad['nombre']}"
    hechos:
      - clase: naturaleza
        texto: "… es un organismo del Poder Ejecutivo …"
        cita: "art. 1"
        pagina: "2"
      - clase: norma
        titulo: "Decreto Legislativo N.° 183, Ley Orgánica del Ministerio de …"
        cita: "art. 4, lit. b"
        datos: {{tipo: "Decreto Legislativo", numero: "183", estado: vigente}}
  - id: 1234                      # un órgano que el sistema ya tiene
    nombre: "Oficina General de Planeamiento y Presupuesto"
    codigo: "07.1"
    completo: [funcion]           # el documento lista TODAS sus funciones
    hechos:
      - clase: naturaleza
        texto: "… es el órgano de asesoramiento encargado de …"
        cita: "art. 47"
        origen_normativo: "Artículo 24 de la Sección Primera del ROF aprobado por el Decreto Supremo N.° 256-2019-EF"
      - clase: funcion
        clave: a                  # el literal o numeral
        texto: "Asesorar y brindar asistencia técnica en la formulación de políticas, planes y programas, a nivel sectorial e institucional"
        cita: "art. 48, lit. a"
        pagina: "32"
      - clase: relacion
        texto: "Depende de la Secretaría General."
        cita: "art. 47"
        destino: "Secretaría General"
        datos: {{tipo: depende_de}}
  - nombre: "Oficina de Nombre Nuevo"     # uno que no está en la lista
    padre: "Oficina General de Planeamiento y Presupuesto"
    hechos: []
observaciones:
  - "El artículo 52 remite a un anexo que no está en el PDF."
```

Clases (`clase`):
{_CLASES}

Tipos de relación (`datos.tipo` de una `relacion`; el otro extremo va en `destino`): {_RELACIONES}.

Categorías de `estructura`: {', '.join(CATEGORIAS)}. `organo_defensa` es solo para las procuradurías; `organo_especializado`, solo si el
reglamento llama así al órgano.
"""
