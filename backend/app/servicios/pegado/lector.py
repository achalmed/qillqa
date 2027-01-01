"""Del texto pegado al bloque interpretado (puras).

`interpretar(texto, tipos_admitidos)` devuelve una `Lectura`:

- si el texto trae un bloque YAML con `tipo:` (con cerca ```yaml, con cerca pelada o sin
  cerca, empezando por `tipo:`), se lee con `yaml.safe_load`, se busca su esquema y se
  valida (`validar.validar`);
- si no lo trae, se prueban los lectores de transición por rótulos (hoy, el mensaje de
  recepción 📌/🗓️ que lee `lectura.leer_resumen`, que equivale a `documento-recibido`);
- si nada casa, `errores` dice qué formatos se aceptan y `tipo` queda vacío: el endpoint
  responde 422 y la web no rellena ningún campo.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field

import yaml

from .. import lectura
from .esquemas import Esquema, cargar, formatos
from .validar import validar

_RE_CERCA = re.compile(r"```[ \t]*(?:yaml|yml)?[ \t]*\r?\n(.*?)\r?\n[ \t]*```", re.S | re.I)
_RE_TIPO = re.compile(r"^[ \t]*tipo[ \t]*:[ \t]*([a-z0-9][a-z0-9_-]*)[ \t]*$", re.M | re.I)


@dataclass
class Lectura:
    tipo: str = ""
    version: int | None = None
    esquema: Esquema | None = None
    valores: dict = field(default_factory=dict)        # ya validados y normalizados
    crudo: dict = field(default_factory=dict)          # lo que dio YAML, tal cual
    errores: list[str] = field(default_factory=list)
    avisos: list[str] = field(default_factory=list)
    dudas: dict[str, dict] = field(default_factory=dict)
    fuente: str = ""                                   # 'yaml' | 'rotulos' | ''
    texto: str = ""                                    # lo pegado, íntegro (para `pegados`)
    resto: str = ""                                    # lo que había fuera del bloque (el mensaje)

    @property
    def valido(self) -> bool:
        return bool(self.tipo) and not self.errores

    def como_dict(self) -> dict:
        return {
            "tipo": self.tipo, "version": self.version, "valores": self.valores, "errores": self.errores,
            "avisos": self.avisos, "dudas": self.dudas, "fuente": self.fuente,
            "titulo": self.esquema.titulo if self.esquema else "", "modulo": self.esquema.modulo if self.esquema else "",
        }


def extraer_bloque(texto: str) -> tuple[str, str]:
    """→ (bloque YAML, resto del texto). Primero una cerca ``` que contenga `tipo:`; si no,
    desde la línea `tipo: …` hasta la primera línea en blanco seguida de texto que no
    parece YAML (o el final). ('', texto) si no hay bloque."""
    t = (texto or "").replace("\r\n", "\n")
    for m in _RE_CERCA.finditer(t):
        if _RE_TIPO.search(m.group(1)):
            return m.group(1).strip("\n"), (t[: m.start()] + t[m.end():]).strip()
    m = _RE_TIPO.search(t)
    if not m:
        return "", t
    lineas = t[m.start():].split("\n")
    bloque: list[str] = []
    for i, ln in enumerate(lineas):
        if ln.strip() == "":
            # Una línea en blanco cierra el bloque solo si lo que sigue no es YAML: ni clave, ni lista, ni una línea
            # SANGRADA. La sangría es la continuación de un texto en bloque (`cuerpo: |`): sus párrafos van separados
            # por líneas en blanco. Sin esto, pegado sin cerca ```, el cuerpo se cortaba en el primer párrafo y se
            # perdía lo demás, observaciones incluidas (2026-10-26, los oficios de donación «de un solo párrafo»).
            siguiente = next((x for x in lineas[i + 1:] if x.strip()), "")
            if not re.match(r"^(\s+\S|\s*-\s|\s*[A-Za-z_][\w\-]*\s*:)", siguiente):
                break
            bloque.append(ln)
            continue
        if ln.strip().startswith("```"):
            break
        bloque.append(ln)
    cuerpo = "\n".join(bloque).strip("\n")
    resto = (t[: m.start()] + t[m.start() + len(cuerpo):]).strip()
    return cuerpo, resto


_RE_TIPO_RAIZ = re.compile(r"^tipo[ \t]*:", re.M | re.I)
_RE_SEPARADOR = re.compile(r"^(?:---[ \t]*$\n?|(?=tipo[ \t]*:))", re.M | re.I)


def extraer_bloques(texto: str) -> list[str]:
    """Todos los bloques del pegado, el primero el de `extraer_bloque` (2026-11-09: con dos oficios, la IA suele devolver un
    bloque por documento, con cerca o sin ella, o los dos en una cerca separados por `---`). Un bloque empieza en cada
    `tipo:` de la columna 0; un `tipo:` sangrado es de un sub-bloque (`agenda:`) y no corta (pura)."""
    t = (texto or "").replace("\r\n", "\n")
    crudos = [m.group(1).strip("\n") for m in _RE_CERCA.finditer(t) if _RE_TIPO.search(m.group(1))]
    if not crudos:
        resto = t
        for _ in range(20):
            b, resto = extraer_bloque(resto)
            if not b:
                break
            crudos.append(b)
    salida: list[str] = []
    for b in crudos:
        salida += [p.strip("\n") for p in _RE_SEPARADOR.split(b) if p.strip()]
    return [b for b in salida if _RE_TIPO_RAIZ.search(b)]


# Una línea «clave: valor» con el valor sin comillas (2026-10-31, Edison: «no se reconoce el resultado del prompt»): las
# IA escriben `asunto: Remito información: proyecto de agua` y los dos puntos del valor rompían el bloque entero.
_RE_LINEA = re.compile(r"^(\s*(?:-\s+)?)([A-Za-z_][\w\-]*)(\s*:[ \t]+)(.+?)\s*$")
_ABRE = tuple("\"'[{|>&*!")
_TIPOGRAFICAS = {"“": "”", "«": "»", "‘": "’"}


# Lo mismo en un elemento de lista sin clave (`- "texto"`), y una línea que abre un texto en bloque (`|`, `>`).
_RE_ELEMENTO = re.compile(r"^(\s*-[ \t]+)(.+?)\s*$")
_RE_ABRE_BLOQUE = re.compile(r"(?::|-)[ \t]+[|>][+-]?\d?[+-]?[ \t]*$")
_RE_COMILLA = re.compile(r'(?<!\\)"')


def _comillas_dentro(valor: str) -> str | None:
    """El valor entre comillas dobles que lleva OTRAS comillas rectas dentro («"la Directiva "Atención""»), con las de
    dentro escapadas; None si no es el caso (pura). Un texto que quedó cortado no se da por bueno: sigue siendo un error."""
    if not valor.startswith('"'):
        return None
    try:
        yaml.safe_load(valor)
        return None                                     # la línea se lee bien sola: no se toca
    except yaml.YAMLError:
        pass
    marcas = [m.start() for m in _RE_COMILLA.finditer(valor)]
    if len(marcas) >= 3 and marcas[-1] == len(valor) - 1:
        dentro = valor[1:-1]
    elif len(marcas) >= 2 and len(marcas) % 2 == 0 and not valor[marcas[1] - 1].isspace():
        dentro = valor                                  # `"Directiva" aprobada en 2025`: las comillas son del texto
    else:
        return None
    return '"' + _RE_COMILLA.sub(r'\\"', dentro) + '"'


def reparar_yaml(bloque: str) -> tuple[str, int]:
    """(bloque, cuántas líneas se tocaron): entre comillas el valor de una línea «clave: valor» que lleva «: » o « #»
    dentro, o que viene entre comillas tipográficas; y escapadas las comillas rectas que un valor entre comillas lleva
    dentro, también en una lista (2026-12-28: la cita literal de una norma con el nombre de una directiva entrecomillado
    tumbaba el bloque entero) (pura). No toca bloques de texto (`|`, `>`), listas en línea ni mapas."""
    salida, n = [], 0
    sangria_bloque = -1                                 # la de la línea que abrió un texto en bloque; -1, fuera de uno
    for ln in bloque.split("\n"):
        if sangria_bloque >= 0:
            if not ln.strip() or len(ln) - len(ln.lstrip()) > sangria_bloque:
                salida.append(ln)
                continue
            sangria_bloque = -1
        if _RE_ABRE_BLOQUE.search(ln):
            sangria_bloque = len(ln) - len(ln.lstrip())
            salida.append(ln)
            continue
        m = _RE_LINEA.match(ln)
        if m:
            sangria, clave, sep, valor = m.groups()
            antes = f"{sangria}{clave}{sep}"
            tipograficas = valor[:1] in _TIPOGRAFICAS and valor.endswith(_TIPOGRAFICAS[valor[:1]])
            if tipograficas:
                valor = valor[1:-1]
            if tipograficas or (not valor.startswith(_ABRE) and (": " in valor or " #" in valor)):
                valor = '"' + valor.replace("\\", "\\\\").replace('"', '\\"') + '"'
                ln, n = antes + valor, n + 1
                salida.append(ln)
                continue
        else:
            m = _RE_ELEMENTO.match(ln)
            antes, valor = m.groups() if m else ("", "")
        arreglado = _comillas_dentro(valor) if m else None
        if arreglado is not None:
            ln, n = antes + arreglado, n + 1
        salida.append(ln)
    return "\n".join(salida), n


def _sin_comillas_tipograficas(v):
    """Un valor entre comillas tipográficas («“Ana”») sin ellas, en todo el bloque (pura)."""
    if isinstance(v, str):
        t = v.strip()
        if len(t) >= 2 and t[0] in _TIPOGRAFICAS and t.endswith(_TIPOGRAFICAS[t[0]]):
            return t[1:-1].strip()
        return v
    if isinstance(v, list):
        return [_sin_comillas_tipograficas(x) for x in v]
    if isinstance(v, dict):
        return {k: _sin_comillas_tipograficas(x) for k, x in v.items()}
    return v


def _yaml(bloque: str) -> tuple[object, str]:
    """(lo leído, el error en palabras); el error dice la línea."""
    try:
        return yaml.safe_load(bloque), ""
    except yaml.YAMLError as e:
        marca = getattr(e, "problem_mark", None)
        donde = ""
        if marca is not None:
            lineas = bloque.split("\n")
            linea = " ".join(lineas[marca.line].split()) if marca.line < len(lineas) else ""
            donde = f" (línea {marca.line + 1}" + (f", «{linea[:90]}{'…' if len(linea) > 90 else ''}»" if linea else "") + ")"
        return None, (f"El bloque no es YAML válido{donde}: una clave por línea, «clave: valor»; un valor con dos puntos, "
                      "entre comillas, y dentro de él « » en vez de comillas rectas.")


def _leer_yaml(bloque: str) -> tuple[dict | None, str]:
    datos, error = _yaml(bloque)
    if error:
        # Antes de rendirse, la reparación de las comillas; si con ella se lee, vale (y se avisa: `__reparadas__`).
        reparado, n = reparar_yaml(bloque)
        if n:
            otra, _ = _yaml(reparado)
            if isinstance(otra, dict):
                otra["__reparadas__"] = n
                return otra, ""
        return None, error
    if not isinstance(datos, dict):
        return None, "El bloque no es un mapa de claves (clave: valor)."
    return datos, ""


def _por_rotulos(texto: str, tipos_admitidos: tuple[str, ...] | None) -> Lectura | None:
    """El mensaje de recepción con rótulos (📌 NUEVO DOCUMENTO RECIBIDO / 🗓️ AGENDA): el
    lector de transición. Devuelve una Lectura de `documento-recibido` o None."""
    if tipos_admitidos and "documento-recibido" not in tipos_admitidos:
        return None
    r = lectura.leer_resumen(texto)
    if not r.get("tipo"):
        return None
    esquema = cargar().get("documento-recibido")
    if esquema is None:
        return None
    f = dict(r["ficha"])
    valores = {k: v for k, v in f.items() if k in esquema.campos}
    if r.get("evento"):
        ev = r["evento"]
        valores["agenda"] = {
            "titulo": ev["titulo"], "tipo": ev["tipo"], "inicio": ev.get("inicio", ""),
            "todo_el_dia": ev["todo_el_dia"], "lugar": ev.get("lugar", ""), "modalidad": ev.get("modalidad", ""),
            "descripcion": ev.get("descripcion", ""),
        }
    return Lectura(
        tipo="documento-recibido", version=esquema.version, esquema=esquema, valores=valores, crudo=f,
        avisos=list(r.get("avisos") or []), fuente="rotulos", texto=texto,
    )


def _sumar_bloques(datos: dict, esquema, tipo: str, otros: list[str]) -> int:
    """Pone los bloques de más del mismo `tipo` en la lista `@campos` del esquema (los otros documentos del envío), con
    los documentos que cada uno ya traía; → cuántos se sumaron (0 si el esquema no tiene esa lista)."""
    clave = next((k for k, d in esquema.campos.items() if d.get("tipo") == "lista_bloques" and d.get("esquema") == "@campos"), None)
    if not clave:
        return 0
    lista = [x for x in (datos.get(clave) or []) if isinstance(x, dict)] if isinstance(datos.get(clave), list) else []
    sumados = 0
    for b in otros:
        d, _ = _leer_yaml(b)
        if not isinstance(d, dict) or str(d.get("tipo") or "").strip().lower() != tipo:
            continue
        d = _sin_comillas_tipograficas(d)
        anidados = d.get(clave) if isinstance(d.get(clave), list) else []
        lista.append({k: v for k, v in d.items() if k not in ("tipo", "version", "__reparadas__", clave)})
        lista += [x for x in anidados if isinstance(x, dict)]
        sumados += 1
    if sumados:
        datos[clave] = lista
    return sumados


def interpretar(texto: str, tipos_admitidos: tuple[str, ...] | None = None) -> Lectura:
    """El texto pegado → Lectura. `tipos_admitidos` limita lo que ese endpoint acepta (un
    `agenda-actividades` pegado en Recibidos es un error claro, no un rellenado raro)."""
    texto = texto or ""
    _, resto = extraer_bloque(texto)
    bloques = extraer_bloques(texto)
    bloque = bloques[0] if bloques else ""
    aceptados = [f for f in formatos() if not tipos_admitidos or f["tipo"] in tipos_admitidos]
    nombres = ", ".join(f"{f['tipo']} ({f['titulo']})" for f in aceptados)
    if not bloque:
        por_rotulos = _por_rotulos(texto, tipos_admitidos)
        if por_rotulos:
            return por_rotulos
        return Lectura(texto=texto, errores=[
            "No se reconoció ningún formato: se espera un bloque YAML que empiece por «tipo: …» "
            f"(formatos aceptados aquí: {nombres})."
        ])
    datos, error = _leer_yaml(bloque)
    if datos is None:
        return Lectura(texto=texto, errores=[error], resto=resto)
    reparadas = int(datos.pop("__reparadas__", 0) or 0)
    datos = _sin_comillas_tipograficas(datos)
    otros = len(bloques) - 1
    tipo = str(datos.get("tipo") or "").strip().lower()
    esquema = cargar().get(tipo)
    if esquema is None:
        return Lectura(tipo=tipo, texto=texto, crudo=datos, resto=resto, errores=[
            f"El formato «{tipo}» no existe en el sistema (formatos aceptados aquí: {nombres})."
        ])
    if tipos_admitidos and tipo not in tipos_admitidos:
        return Lectura(tipo=tipo, esquema=esquema, texto=texto, crudo=datos, resto=resto, errores=[
            f"Este formulario no acepta «{tipo}» ({esquema.titulo}); aquí van: {nombres}."
        ])
    # Varios bloques del mismo formato: si el esquema tiene la lista de los otros documentos del envío (`@campos`, el
    # recibido), cada bloque de más es un documento de esa lista (2026-11-09: dos oficios en un registro, un bloque por
    # oficio); si no, se lee el primero y se dice.
    sumados = _sumar_bloques(datos, esquema, tipo, bloques[1:]) if otros > 0 else 0
    r = validar(datos, esquema)
    version = datos.get("version")
    avisos = list(r.avisos)
    if reparadas:
        avisos.insert(0, f"Se pusieron entre comillas {reparadas} valor(es) que traían dos puntos o comillas dentro: revise que se lean bien.")
    if sumados:
        avisos.insert(0, f"Llegaron {otros + 1} bloques: cada uno se lee como un documento del envío, con su ficha.")
    elif otros > 0:
        avisos.insert(0, f"Llegaron {otros + 1} bloques y se leyó el primero: con varios archivos, el prompt debe dar un solo "
                         "resultado (el documento principal y sus anexos).")
    return Lectura(
        tipo=tipo, version=int(version) if str(version or "").isdigit() else None, esquema=esquema,
        valores=r.valores, crudo=datos, errores=r.errores, avisos=avisos, dudas=r.dudas,
        fuente="yaml", texto=texto, resto=resto,
    )
