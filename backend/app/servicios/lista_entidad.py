"""COMPLETAR UNA ENTIDAD CON AYUDA DE IA (2026-12-25, Edison: «debe darme dos opciones: uno por formulario y otro con ayuda
de IA… copiar el prompt y pegar el resultado en formato yml»).

Es la misma carga de `lista_contactos.py`, abierta desde la ficha de una entidad: el prompt ya lleva su nombre, sus órganos
con su `id`, quién figura hoy en cada uno y lo que falta. El YAML puede traer dos cosas: `entidad:` (los datos de contacto)
y `contactos:` (las personas, cada una en su órgano). Parte pura: aquí no se lee la base.
"""
from __future__ import annotations

import re
from collections.abc import Iterable, Mapping

from app.servicios import lista_contactos as lc
from app.servicios.contactos import plano

QUE = ("funcionarios", "contacto")
_CORREO = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
_URL = re.compile(r"^https?://\S+\.\S+$", re.I)

# campo de la ficha: (rótulo, largo, forma, qué decir si no pasa, ejemplo para el prompt)
CAMPOS: dict[str, tuple[str, int, re.Pattern | None, str, str]] = {
    "url_oficial": ("Portal oficial", 500, _URL, "debe empezar con https://", "su página en gob.pe o su portal .gob.pe"),
    "url_mesa_partes": ("Mesa de partes virtual", 500, _URL, "debe empezar con https://", "el enlace directo de la mesa de partes virtual"),
    "email_mesa_partes": ("Correo de mesa de partes", 200, _CORREO, "no es un correo", "solo si la entidad lo publica para recibir documentos"),
    "email": ("Correo", 200, _CORREO, "no es un correo", "el institucional general"),
    "telefono": ("Teléfono", 80, None, "", "la central, con código de ciudad"),
    "direccion": ("Dirección", 300, None, "", "la de la sede principal"),
    "horario": ("Horario", 200, None, "", "atención de la sede y de su mesa de partes"),
    "ruc": ("RUC", 11, re.compile(r"^\d{11}$"), "tiene que tener 11 dígitos", "11 dígitos, entre comillas"),
}
_SINONIMOS = {"portal": "url_oficial", "web": "url_oficial", "pagina_web": "url_oficial", "mesa_de_partes": "url_mesa_partes",
              "mesa_partes": "url_mesa_partes", "correo_mesa_de_partes": "email_mesa_partes", "correo": "email",
              "central": "telefono", "domicilio": "direccion", "fuentes": "fuente", "url_fuente": "fuente"}


def leer_entidad(datos: object) -> dict | None:
    """El bloque `entidad:` del YAML, saneado, o None si no vino. `fuente` puede ser una URL o un mapa campo → URL."""
    if not isinstance(datos, Mapping):
        return None
    crudo = next((v for k, v in datos.items() if lc.clave_llana(k) == "entidad" and isinstance(v, Mapping)), None)
    if crudo is None:
        return None
    m = {_SINONIMOS.get(lc.clave_llana(k), lc.clave_llana(k)): v for k, v in crudo.items()}
    f = {c: lc.texto(m.get(c))[:largo] for c, (_, largo, *_r) in CAMPOS.items()}
    f["email"], f["email_mesa_partes"] = f["email"].lower(), f["email_mesa_partes"].lower()
    f["ruc"] = re.sub(r"\D", "", f["ruc"])
    fuente = m.get("fuente")
    f["fuentes"] = ({_SINONIMOS.get(lc.clave_llana(k), lc.clave_llana(k)): lc.texto(v)[:500] for k, v in fuente.items()}
                    if isinstance(fuente, Mapping) else {"": lc.texto(fuente)[:500]} if fuente else {})
    f["por_confirmar"] = [_SINONIMOS.get(lc.clave_llana(x), lc.clave_llana(x)) for x in lc.lista_de_textos(m.get("por_confirmar"))][:20]
    return f if any(f[c] for c in CAMPOS) else None


def fuente_de(f: Mapping, campo: str) -> str:
    url = (f.get("fuentes") or {}).get(campo) or (f.get("fuentes") or {}).get("") or ""
    return url if _URL.match(url) else ""


def diferencias(actual: Mapping, f: Mapping) -> list[dict]:
    """Lo que el YAML trae distinto de la ficha. Lo vacío no cuenta (nunca borra) y lo que no tiene la forma del dato se
    devuelve con su `problema` y no se puede elegir."""
    salida = []
    for campo, (rotulo, _, forma, queja, _e) in CAMPOS.items():
        despues, antes = (f.get(campo) or "").strip(), (actual.get(campo) or "").strip()
        if not despues or (plano(antes) == plano(despues) and "url" not in campo) or antes.rstrip("/") == despues.rstrip("/"):
            continue
        salida.append({"campo": campo, "rotulo": rotulo, "antes": antes, "despues": despues, "tipo": "cambia" if antes else "nuevo",
                       "problema": queja if forma and not forma.match(despues) else "", "fuente": fuente_de(f, campo),
                       "confirmar": campo in (f.get("por_confirmar") or []) or not fuente_de(f, campo)})
    return salida


def con_procedencia(previa: Iterable[Mapping], puestos: Iterable[Mapping], hoy: str) -> list[dict]:
    """La procedencia de la ficha con la de los datos que se acaban de guardar (una por campo)."""
    puestos = list(puestos)
    cambian = {d["campo"] for d in puestos}
    return [dict(p) for p in previa if p.get("campo") not in cambian] + [
        {"campo": d["campo"], "url": d["fuente"], "fecha": hoy, "confirmar": bool(d["confirmar"])} for d in puestos]


def _organos(entidad_id: int, dentro: Mapping[int, Mapping], personas: Mapping[int, list[str]], tope: int = 400) -> str:
    hijos: dict[int | None, list[Mapping]] = {}
    for n in dentro.values():
        if n["id"] != entidad_id and n.get("activo", True):
            hijos.setdefault(n.get("parent_id"), []).append(n)
    lineas = [f"- id {entidad_id}: la entidad misma" + _quien(personas.get(entidad_id))]

    def bajar(padre: int, nivel: int) -> None:
        for h in sorted(hijos.get(padre, []), key=lambda x: (x.get("orden") or 0, x["nombre"])):
            # Un adscrito tiene su propia ficha y su propia carga: aquí no se piden sus funcionarios.
            if h.get("categoria") == "adscrito" or len(lineas) >= tope:
                continue
            lineas.append(f"{'  ' * nivel}- id {h['id']}: {h['nombre']}" + _quien(personas.get(h["id"])))
            bajar(h["id"], nivel + 1)

    bajar(entidad_id, 1)
    return "\n".join(lineas)


def _quien(nombres: list[str] | None) -> str:
    return f" (hoy figura: {'; '.join(nombres[:4])})" if nombres else " (sin nadie registrado)"


_CONTACTO = """entidad:
{campos}
  fuente:                  # de qué página oficial salió cada dato
    url_mesa_partes: ""
    email: ""
  por_confirmar: []        # nombres de los campos que no pudo verificar"""

_PERSONAS = """contactos:
  - organo: 0                # el id del órgano, tomado de la lista de abajo; nunca inventado
    tratamiento: ""          # Señor, Señora, Ing., Dr., Dra., Lic., Mg., Abog.; vacío si no se sabe
    nombres: ""              # solo los nombres, con tildes
    apellidos: ""            # los dos apellidos, con tildes
    cargo: ""                # el cargo oficial, sin el nombre de la entidad
    telefono: ""             # el fijo institucional
    anexo: ""
    email: ""                # el institucional
    fuente: ""               # la URL oficial donde figura
    notas: ""                # la resolución de designación y su fecha, si constan
    por_confirmar: []        # nombres de los campos que no pudo verificar"""


def armar(que: str, entidad: Mapping, dentro: Mapping[int, Mapping], personas: Mapping[int, list[str]]) -> str:
    """El prompt de una entidad. `personas`: por órgano, «Nombre, cargo» de quien figura hoy."""
    nombre = entidad["nombre"] + (f" ({entidad['siglas']})" if entidad.get("siglas") else "")
    faltan = [r for c, (r, *_x) in CAMPOS.items() if not (entidad.get(c) or "").strip()]
    tiene = [f"- {r}: {entidad[c]}" for c, (r, *_x) in CAMPOS.items() if (entidad.get(c) or "").strip()]
    campos = "\n".join(f"  {c}: \"\"".ljust(27) + f"# {ej}" for c, (*_x, ej) in CAMPOS.items())
    if que == "contacto":
        pedido = "los datos de contacto y de trámite de la entidad"
        forma, saber = _CONTACTO.format(campos=campos), (
            f"FALTAN: {', '.join(faltan)}.\n" if faltan else "No falta ninguno: compruebe que sigan vigentes.\n"
        ) + ("LO QUE YA ESTÁ (compruébelo; repita solo lo que haya cambiado):\n" + "\n".join(tiene) if tiene else "")
    else:
        pedido = "las personas que hoy están a cargo de la entidad y de sus órganos"
        forma, saber = _PERSONAS, "SUS ÓRGANOS, CON SU id Y QUIÉN FIGURA HOY:\n" + _organos(entidad["id"], dentro, personas)
    return f"""Eres un asistente de un despacho parlamentario del Perú. Necesito {pedido}: {nombre}.
{f"Su portal es {entidad['url_oficial']}." if entidad.get("url_oficial") else ""}

CÓMO TRABAJAR
1. Busca en internet y usa SOLO fuentes oficiales y vigentes: el portal de la propia entidad (gob.pe, .gob.pe), su
   directorio de funcionarios, su portal de transparencia, El Peruano o una resolución de designación. Wikipedia, redes
   sociales, noticias y directorios de terceros NO son fuente.
2. NO inventes nada. El dato que no esté en una fuente oficial va vacío (""). No deduzcas correos por su forma.
3. Cada dato lleva la dirección de la página donde lo leíste. Lo que no pudiste verificar va nombrado en «por_confirmar».
4. No busques ni escribas DNI, celulares personales ni domicilios de las personas.
{'''5. Trae a los que hayan cambiado y a los órganos sin nadie registrado. Si quien figura hoy sigue en el cargo, tráelo igual
   con su fuente: así queda comprobado.
6. Un encargado se escribe con «(e)» al final del cargo.''' if que != "contacto" else ''}
FORMATO DE SALIDA
Devuelve solo un bloque YAML, sin texto antes ni después, con esta forma exacta:

```yaml
{forma}
```

Pon entre comillas todo valor que tenga dos puntos, numeral o empiece con cero.

{saber}

{'LO QUE YO SÉ (puede estar vacío)' if que != "contacto" else 'NOTAS (puede estar vacío)'}
{lc.MARCA_LISTA}
"""


def leer_todo(pegado: str) -> tuple[dict | None, list[dict]]:
    """Lo que trae el YAML pegado desde la ficha de una entidad: sus datos de contacto y sus personas. Con uno basta."""
    datos = lc.abrir(pegado)
    entidad = leer_entidad(datos)
    if entidad is None:
        return None, lc.leer(pegado)
    personas = next((v for k, v in datos.items() if lc.clave_llana(k) in ("contactos", "personas", "lista") and isinstance(v, list)), [])  # type: ignore[union-attr]
    fichas = [lc.leer_ficha(x) for x in personas[: lc.MAX_FILAS] if isinstance(x, dict)]
    return entidad, [f for f in fichas if f["nombre"]]
