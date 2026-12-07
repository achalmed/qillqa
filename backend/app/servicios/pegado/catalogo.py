"""El catálogo de prompts de Qillqa (2026-11-07; `esquemas/catalogo.yml`, `GET /api/pegar/catalogo`).

Edison: «necesitamos un sistema que permita identificar los prompts existentes, reutilizar los legislativos, crear
nuevos, organizarlos por categorías, identificar su finalidad, el tipo de documento que analizan, qué información
necesitan, incorporar el contexto de la ficha, copiar el prompt completo, mantener versiones y evitar duplicaciones».

Una sola lista, armada de cuatro fuentes sin repetirlas:

1. los esquemas de pegado del anfitrión (`esquemas/pegado/*.yml`): un formato = un prompt base + sus variantes;
2. lo que cada módulo APORTA por su capacidad (`catalogo.yml → formatos.<tipo>.aporta`): si la capacidad ofrece
   `prompts()`, sus entradas reemplazan a las del esquema (la Mesa de Partes trae sus perfiles desde su tipología;
   Inteligencia Legislativa, sus miradas desde su catálogo). Sin el módulo, valen las variantes del esquema;
3. la versión y la disponibilidad de cada prompt, leídas del archivo del repositorio de prompts (frontmatter);
4. los prompts DEL EQUIPO (2026-11-10; tabla `prompts_propios`): los que alguien agregó desde la pantalla, con su texto en
   la base de Qillqa y no en el repositorio (Edison eligió así); clave `propio:<id>`, módulo `equipo`. Antes de guardar uno,
   `parecidos` avisa si ya hay uno que se le parece, para no duplicar.

Qillqa no llama a ningún modelo: el catálogo dice qué prompt hay, para qué sirve y qué necesita; el texto lo sirve
`GET /api/pegar/prompt/{tipo}?variante=`, y el contexto lo arma el módulo dueño. Lo puro (`fusionar`, `filtrar`,
`recomendar`, `version_de`, `entrada_propia`, `parecidos`) se prueba en tests/test_catalogo_prompts.py.
"""
from __future__ import annotations

import os
import re
from functools import lru_cache
from pathlib import Path

import yaml

from .esquemas import CARPETA, cargar

ARCHIVO = CARPETA.parent / "catalogo.yml"   # fuera de pegado/: esa carpeta son solo esquemas y `cargar` los lee todos
# Qué código recomienda qué categoría (además de lo que dice el tipo documental): un CUI, inversión; un proyecto de
# ley o una norma citada, Inteligencia Legislativa; un expediente judicial, fiscalización.
POR_IDENTIFICADOR = {"cui": ("inversion",), "snip": ("inversion",), "pl": ("legislativo",), "norma": ("legislativo",),
                     "expediente": ("fiscalizacion", "pedidos")}
# La clave de una entrada: el formato y, si es una variante o un perfil, «:variante» («analisis-documental:pedido_informacion»).
_RE_CLAVE = re.compile(r"^[a-z0-9][a-z0-9_.-]{0,59}(:[a-z0-9][a-z0-9_.-]{0,59})?$")
_RE_VERSION = re.compile(r"^version:\s*['\"]?([0-9][^'\"\n]*)['\"]?\s*$", re.M)
_RE_ESTADO = re.compile(r"^estado:\s*['\"]?([a-z_]+)['\"]?\s*$", re.M)


@lru_cache(maxsize=None)
def definicion() -> dict:
    with ARCHIVO.open(encoding="utf-8") as f:
        d = yaml.safe_load(f) or {}
    return {"categorias": d.get("categorias") or {}, "formatos": d.get("formatos") or {}}


def clave_valida(clave: str) -> bool:
    """¿Tiene la forma de la clave de una entrada del catálogo? (para los favoritos; cabe en `prompts_favoritos.clave`)."""
    return bool(_RE_CLAVE.match(clave or ""))


def raiz_prompts() -> Path:
    """La carpeta del repositorio de prompts: `PROMPTS_DIR` o la hermana de qillqa en ~/Documents."""
    padres = Path(__file__).resolve().parents
    return Path(os.environ.get("PROMPTS_DIR") or (padres[5] if len(padres) > 5 else padres[-1]) / "prompts")


def ruta_local(ruta_rel: str) -> Path:
    sin_prefijo = ruta_rel.split("/", 1)[1] if ruta_rel.startswith("prompts/") else ruta_rel
    return raiz_prompts() / sin_prefijo


@lru_cache(maxsize=512)
def _frontmatter(ruta: str, mtime: float) -> tuple[str, str]:
    """(version, estado) del frontmatter de un prompt; el `mtime` invalida la caché cuando el archivo cambia."""
    try:
        cabeza = Path(ruta).read_text(encoding="utf-8")[:3000]
    except OSError:
        return "", ""
    v, e = _RE_VERSION.search(cabeza), _RE_ESTADO.search(cabeza)
    return (v.group(1).strip() if v else ""), (e.group(1) if e else "")


def version_de(ruta_rel: str) -> dict:
    """{version, estado, disponible} del prompt que vive en `ruta_rel` (relativa al espacio de trabajo)."""
    p = ruta_local(ruta_rel)
    if not p.is_file():
        return {"version": "", "estado": "", "disponible": False}
    v, e = _frontmatter(str(p), p.stat().st_mtime)
    return {"version": v, "estado": e, "disponible": True}


def _entrada_base(tipo: str, esquema, f: dict) -> dict:
    return {"clave": tipo, "nombre": f.get("nombre") or esquema.titulo, "categoria": f.get("categoria") or "recepcion",
            "finalidad": f.get("finalidad") or "", "objeto": f.get("objeto") or "", "tipos_documentales": list(f.get("tipos_documentales") or []),
            "necesita": list(f.get("necesita") or []), "ficha": f.get("ficha") or "", "formato": tipo, "variante": "",
            "prompt": esquema.prompt, "modulo": esquema.modulo, "fuente": "anfitrion", "ruta": ""}


def entradas_del_anfitrion(esquemas: dict | None = None, formatos: dict | None = None) -> list[dict]:
    """Las entradas que salen de los esquemas: el prompt base de cada formato y sus variantes (puro)."""
    esquemas = esquemas if esquemas is not None else cargar()
    formatos = formatos if formatos is not None else definicion()["formatos"]
    salida = []
    for tipo, esquema in esquemas.items():
        f = formatos.get(tipo) or {}
        base = _entrada_base(tipo, esquema, f)
        salida.append(base)
        declaradas = f.get("variantes") or {}
        for variante, ruta in esquema.variantes.items():
            d = declaradas.get(variante) or {}
            salida.append({**base, "clave": f"{tipo}:{variante}", "nombre": d.get("nombre") or variante.replace("_", " ").capitalize(),
                           "finalidad": d.get("finalidad") or base["finalidad"], "variante": variante, "prompt": ruta})
    return salida


def fusionar(del_anfitrion: list[dict], aportadas: dict[str, list[dict]]) -> list[dict]:
    """Las entradas del anfitrión, reemplazadas formato a formato por las que aporta un módulo (puro). Lo que un módulo
    aporta de un formato manda; si no aporta nada de un formato, quedan las del esquema."""
    salida = []
    for e in del_anfitrion:
        if e["formato"] in aportadas:
            continue
        salida.append(e)
    for formato, lista in aportadas.items():
        for x in lista:
            salida.append({"tipos_documentales": [], "necesita": [], "ficha": "", "variante": "", "objeto": "", "ruta": "",
                           "fuente": "modulo", **x, "formato": x.get("formato") or formato})
    return salida


def filtrar(entradas: list[dict], objeto: str = "", categoria: str = "", tipo_documental: str = "", q: str = "",
            formato: str = "") -> list[dict]:
    """Las entradas que cumplen los filtros (puro). `tipo_documental` deja las que lo nombran y las que no nombran
    ninguno (valen para cualquier documento); `q` busca en nombre y finalidad sin tildes."""
    def plano(t: str) -> str:
        import unicodedata

        return unicodedata.normalize("NFKD", (t or "").lower()).encode("ascii", "ignore").decode()

    qq = plano(q)
    salida = []
    for e in entradas:
        if objeto and e.get("objeto") and e["objeto"] != objeto:
            continue
        if categoria and e.get("categoria") != categoria:
            continue
        if formato and e.get("formato") != formato:
            continue
        if tipo_documental and e.get("tipos_documentales") and tipo_documental not in e["tipos_documentales"]:
            continue
        if qq and qq not in plano(f"{e.get('nombre', '')} {e.get('finalidad', '')} {e.get('clave', '')}"):
            continue
        salida.append(e)
    return salida


def recomendar(entradas: list[dict], tipo_documental: str = "", identificadores: tuple[str, ...] | list[str] = (),
               perfil_sugerido: str = "") -> list[str]:
    """Las claves recomendadas para un documento (puro), en orden: el perfil sugerido por su tipo, las entradas que
    nombran su tipo documental y las categorías que sus códigos piden (un CUI → inversión; un proyecto de ley o una norma
    citada → Inteligencia Legislativa). Nunca vacío si hay entradas: al menos el motor del análisis."""
    salida: list[str] = []
    for e in entradas:
        if perfil_sugerido and e.get("variante") == perfil_sugerido and e.get("formato") == "analisis-documental":
            salida.append(e["clave"])
    for e in entradas:
        if tipo_documental and tipo_documental in (e.get("tipos_documentales") or []) and e["clave"] not in salida:
            salida.append(e["clave"])
    categorias = {c for i in identificadores for c in POR_IDENTIFICADOR.get(i, ())}
    for e in entradas:
        if e.get("categoria") in categorias and e.get("recomendable", True) and e["clave"] not in salida and not e.get("variante", "").startswith("doc_"):
            salida.append(e["clave"])
    return salida


async def _aportadas(capacidades, formatos: dict) -> dict[str, list[dict]]:
    """Lo que cada módulo aporta: `prompts()` de la capacidad declarada en `aporta` (si está montada y lo ofrece)."""
    salida: dict[str, list[dict]] = {}
    if capacidades is None:
        return salida
    for tipo, f in formatos.items():
        nombre = f.get("aporta")
        if not nombre:
            continue
        cap = capacidades.opcional(nombre)
        if cap is None:
            continue
        try:
            fn = getattr(cap, "prompts")
        except AttributeError:
            continue
        try:
            lista = await fn()
        except Exception:  # noqa: BLE001 — un módulo roto no tumba el catálogo: quedan las variantes del esquema
            continue
        # Una capacidad puede aportar varios formatos de una vez (Inteligencia Legislativa: normas y documentos): a cada
        # formato, solo sus entradas; las que no declaran formato son del formato que las pidió.
        salida[tipo] = [dict(x) for x in (lista or []) if not x.get("formato") or x.get("formato") == tipo]
    return salida


def para_ia_externa(texto: str, raiz: Path) -> str:
    """El prompt listo para pegarlo en una IA externa (ChatGPT, DeepSeek…) que no ve nuestras carpetas (2026-11-16, Edison:
    «esos prompts van a ser usados en IAs externas … que no tienen acceso a nuestras carpetas ni nada»): sin frontmatter,
    cada referencia a otro prompt o a un skill por su nombre, las rutas fuera y lo esencial de cada norma citada como anexo.
    Lo traduce `scripts/para_ia_externa.py` del repositorio de prompts, cargado por su ruta (es el que sabe qué significa
    cada referencia); sin él, al menos sin el frontmatter."""
    try:
        m = _traductor(raiz)
        if m is not None:
            return m.para_ia_externa(texto, raiz)
    except Exception:  # noqa: BLE001 — un traductor roto no deja sin prompt: va sin frontmatter
        pass
    return re.sub(r"\A---\n.*?\n---\n", "", texto or "", count=1, flags=re.S).lstrip()


def _traductor(raiz: Path):
    """`scripts/para_ia_externa.py` del repositorio de prompts, cargado por su ruta una vez; None si no está."""
    import importlib.util
    import sys

    ruta = raiz / "scripts" / "para_ia_externa.py"
    if not ruta.is_file():
        return None
    clave = f"para_ia_externa:{ruta}"
    if clave not in sys.modules:
        spec = importlib.util.spec_from_file_location(clave, ruta)
        modulo = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(modulo)
        sys.modules[clave] = modulo
    return sys.modules[clave]


def aviso_sensible(texto: str, raiz: Path) -> str:
    """Lo que se dice ANTES de copiar un prompt que declara `datos_sensibles` en su frontmatter (control C12.3 del flujo de
    conocimiento; Comisión Europea, 2025; NIST, 2023): el mismo «AVISO (C12.3)» que el traductor imprime en la terminal
    (`aviso_sensible` de `scripts/para_ia_externa.py`). '' si no lo declara, sin el traductor o con uno anterior que no lo
    sabe dar. Los módulos lo muestran junto a «Copiar» con «Copiar de todos modos» y «No copiar» (2026-11-18)."""
    try:
        m = _traductor(raiz)
        return (m.aviso_sensible(texto) or "") if m is not None and hasattr(m, "aviso_sensible") else ""
    except Exception:  # noqa: BLE001 — un traductor roto no deja sin prompt
        return ""


def archivo_de_prompt(raiz: Path, ruta_rel: str) -> Path | None:
    """El archivo de un prompt dentro de la carpeta de prompts (puro): «prompts/03 escritura/x.md» → <raiz>/03 escritura/x.md.
    None si no es un `.md` o si la ruta sale de la carpeta (`..`, absoluta): una ruta aportada por un módulo nunca lee
    otra cosa (2026-11-16)."""
    sin_prefijo = ruta_rel.split("/", 1)[1] if ruta_rel.startswith("prompts/") else ruta_rel
    archivo = (raiz / sin_prefijo).resolve()
    if archivo.suffix != ".md" or not archivo.is_relative_to(raiz.resolve()):
        return None
    return archivo


async def ruta_aportada(capacidades, tipo: str, variante: str) -> str | None:
    """La ruta del prompt que un módulo aporta como variante de un formato (2026-11-16, `parte-de-escrito`: Yachay aporta
    un prompt por cada parte de un escrito y el esquema no copia esa lista). La variante que llega en la petición solo
    ELIGE en la lista que devuelve `prompts()` del módulo: la ruta es la que el módulo declara, nunca una armada con la
    petición. None si el módulo no está o no la aporta."""
    f = definicion()["formatos"].get(tipo) or {}
    if not f.get("aporta") or not variante:
        return None
    lista = (await _aportadas(capacidades, {tipo: f})).get(tipo) or []
    return next((str(x.get("prompt") or "") for x in lista if x.get("variante") == variante and x.get("prompt")), None)


def _con_version(e: dict) -> dict:
    if e.get("fuente") == "propio":   # su versión es la de la base; está siempre en este equipo
        return e
    return {**e, **version_de(e.get("prompt") or "")}


MODULO_EQUIPO = "equipo"


def entrada_propia(p: dict) -> dict:
    """Un prompt del equipo (una fila de `prompts_propios` como dict) como entrada del catálogo (puro). Sin el texto: se sirve
    aparte (`GET /api/pegar/propios/{id}`)."""
    return {"clave": f"propio:{p['id']}", "nombre": p.get("nombre") or "", "categoria": p.get("categoria") or "",
            "finalidad": p.get("finalidad") or "", "objeto": "", "tipos_documentales": [], "necesita": [], "ficha": "",
            "formato": "propio", "variante": "", "prompt": "", "modulo": MODULO_EQUIPO, "fuente": "propio",
            "ruta": p.get("ruta") or "", "version": str(p.get("version") or 1), "estado": "", "disponible": True,
            "propio_id": p["id"], "autor": p.get("autor") or "", "puede_cambiar": bool(p.get("puede_cambiar"))}


# Las palabras que no distinguen un prompt de otro (para comparar nombres y finalidades).
_VACIAS = frozenset("""a al ante con de del desde el en entre la las lo los o para por que se sin sobre su sus u un una uno unos
unas y e es son como mas muy este esta estos estas ese esa eso cual cada otro otra prompt prompts""".split())


def _plano(t: str) -> str:
    import unicodedata

    return unicodedata.normalize("NFKD", (t or "").lower()).encode("ascii", "ignore").decode()


def _palabras(t: str) -> set[str]:
    """Las palabras con sentido (sin tildes, de tres letras o más, sin las vacías y sin el plural en -s)."""
    salida = set()
    for p in re.findall(r"[a-z0-9]+", _plano(t)):
        if len(p) < 3 or p in _VACIAS:
            continue
        salida.add(p[:-1] if len(p) > 4 and p.endswith("s") else p)
    return salida


def _tejas(t: str, n: int = 5) -> set[str]:
    """Los grupos de `n` palabras seguidas del texto (para saber si dos textos son casi el mismo)."""
    ps = re.findall(r"[a-z0-9]+", _plano(t))
    return {" ".join(ps[i:i + n]) for i in range(max(len(ps) - n + 1, 0))}


def _jaccard(a: set, b: set) -> float:
    return len(a & b) / len(a | b) if a and b else 0.0


def parecidos(borrador: dict, entradas: list[dict], textos: dict[str, str] | None = None, excepto: str = "",
              limite: int = 5) -> list[dict]:
    """Las entradas que se parecen a un prompt que se quiere agregar (puro), de la más parecida a la menos, para avisar
    antes de duplicar. Se parece si: el nombre es el mismo (sin tildes ni mayúsculas); los nombres comparten el 60 % de sus
    palabras con sentido o el nombre nuevo (de dos palabras o más) está dentro del otro («Pedido de información» en
    «Respuesta a un pedido de información»); nombre y finalidad comparten la mitad de sus palabras o más; o el texto repite
    al menos el 60 % de sus grupos de cinco palabras (solo contra los textos dados en `textos`, clave → texto: los del
    equipo). `excepto`: la clave del que se está editando.
    Cada resultado: {clave, nombre, categoria, modulo, motivo, parecido (0 a 1)}."""
    nombre = _plano(" ".join((borrador.get("nombre") or "").split()))
    mi_nombre = _palabras(borrador.get("nombre") or "")
    mias = _palabras(f"{borrador.get('nombre', '')} {borrador.get('finalidad', '')}")
    tejas = _tejas(borrador.get("texto") or "")
    salida = []
    for e in entradas:
        if e.get("clave") == excepto:
            continue
        motivos, valor = [], 0.0
        if nombre and _plano(" ".join((e.get("nombre") or "").split())) == nombre:
            motivos.append("el mismo nombre")
            valor = 1.0
        else:
            su_nombre = _palabras(e.get("nombre") or "")
            jn = _jaccard(mi_nombre, su_nombre)
            dentro = len(mi_nombre) >= 2 and mi_nombre <= su_nombre
            if jn >= 0.6 or dentro:
                motivos.append("nombre parecido")
                valor = max(valor, jn, 0.75 if dentro else 0.0)
        j = _jaccard(mias, _palabras(f"{e.get('nombre', '')} {e.get('finalidad', '')}"))
        if j >= 0.5:
            motivos.append("nombre y finalidad parecidos")
            valor = max(valor, j)
        texto = (textos or {}).get(e.get("clave", ""))
        if texto and tejas:
            jt = _jaccard(tejas, _tejas(texto))
            if jt >= 0.6:
                motivos.append("casi el mismo texto")
                valor = max(valor, jt)
        if motivos:
            salida.append({"clave": e["clave"], "nombre": e.get("nombre", ""), "categoria": e.get("categoria", ""),
                           "modulo": e.get("modulo", ""), "motivo": " y ".join(motivos), "parecido": round(valor, 2)})
    salida.sort(key=lambda x: -x["parecido"])
    return salida[:limite]


async def catalogo(capacidades=None, objeto: str = "", categoria: str = "", tipo_documental: str = "", q: str = "",
                   formato: str = "", identificadores: tuple[str, ...] = (), perfil_sugerido: str = "",
                   propias: list[dict] | None = None) -> dict:
    """El catálogo entero o filtrado: {categorias: [{clave, nombre, descripcion, entradas}], total, recomendadas}.
    `propias`: los prompts del equipo ya como entradas (`entrada_propia`), que van al final de su categoría."""
    d = definicion()
    todas = fusionar(entradas_del_anfitrion(cargar(), d["formatos"]), await _aportadas(capacidades, d["formatos"])) + list(propias or [])
    todas = [_con_version(e) for e in todas]
    # El tipo documental y los códigos RECOMIENDAN, no recortan: un pedido de información con un CUI también admite los
    # análisis de inversión (Edison: «tampoco quiero que el sistema limite artificialmente los documentos a una sola categoría»).
    elegidas = filtrar(todas, objeto, categoria, "", q, formato)
    recomendadas = recomendar(elegidas, tipo_documental, identificadores, perfil_sugerido)
    cats = sorted(d["categorias"].items(), key=lambda kv: kv[1].get("orden", 99))
    salida = []
    for clave, c in cats:
        entradas = [e for e in elegidas if e.get("categoria") == clave]
        if entradas or not (objeto or categoria or tipo_documental or q or formato):
            salida.append({"clave": clave, "nombre": c.get("nombre", clave), "descripcion": c.get("descripcion", ""), "entradas": entradas})
    sin_categoria = [e for e in elegidas if e.get("categoria") not in d["categorias"]]
    if sin_categoria:
        salida.append({"clave": "otros", "nombre": "Otros", "descripcion": "", "entradas": sin_categoria})
    return {"categorias": salida, "total": len(elegidas), "recomendadas": recomendadas,
            "modulos": sorted({e.get("modulo") or "" for e in elegidas} - {""})}
