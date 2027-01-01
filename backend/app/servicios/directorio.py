"""Directorio institucional: siembra desde ~/Documents/bookmarks y consultas
para el autocompletado.

El proyecto de marcadores es la fuente: `directorio-rapido.md` (`DIRECTORIO_RAPIDO.md`, su nombre anterior; tablas de
ministerios, poderes, autónomos y reguladores con su Mesa de Partes Virtual)
y `instituciones/regiones/README.md` (los 25 GORE + Callao, con gobernador).
El importador es IDEMPOTENTE (upsert por siglas/nombre) y solo rellena campos
VACÍOS al reimportar, para no pisar lo que el usuario haya editado a mano.
"""

from __future__ import annotations

import re
from pathlib import Path

from fastapi import HTTPException
from pydantic import BaseModel, ValidationError
from sqlalchemy import and_, case, func, func as safunc, or_, select
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modelos import Enlace, Institucion, Persona
from app.servicios import ubigeo

# Nombre oficial de los ministerios (las tablas solo traen la sigla). Datos
# estables; el resto de entidades usa el rótulo de la tabla como nombre.
NOMBRES = {
    "PCM": "Presidencia del Consejo de Ministros",
    "RREE": "Ministerio de Relaciones Exteriores",
    "MINDEF": "Ministerio de Defensa",
    "MEF": "Ministerio de Economía y Finanzas",
    "MININTER": "Ministerio del Interior",
    "MINJUSDH": "Ministerio de Justicia y Derechos Humanos",
    "MINEDU": "Ministerio de Educación",
    "MINSA": "Ministerio de Salud",
    "MIDAGRI": "Ministerio de Desarrollo Agrario y Riego",
    "MTPE": "Ministerio de Trabajo y Promoción del Empleo",
    "PRODUCE": "Ministerio de la Producción",
    "MINCETUR": "Ministerio de Comercio Exterior y Turismo",
    "MINEM": "Ministerio de Energía y Minas",
    "MTC": "Ministerio de Transportes y Comunicaciones",
    "MVCS": "Ministerio de Vivienda, Construcción y Saneamiento",
    "MIMP": "Ministerio de la Mujer y Poblaciones Vulnerables",
    "MINAM": "Ministerio del Ambiente",
    "MINCUL": "Ministerio de Cultura",
    "MIDIS": "Ministerio de Desarrollo e Inclusión Social",
}

# Título de sección (en minúsculas, por subcadena) -> tipo de institución.
_TIPO_SECCION = [
    ("ministerio", "ministerio"),
    ("poderes del estado", "poder"),
    ("organismos autónomos", "autonomo"),
    ("reguladores", "regulador"),
]

# Palabra clave del encabezado de columna -> (tipo de enlace, ¿es url principal?)
_COLS = [
    ("mesa de partes", "mesa_partes"),
    ("ficha", "oficial"),
    ("portal", "oficial"),
    ("gob.pe", "oficial"),
    ("seguimiento", "seguimiento"),
    ("transp", "transparencia"),
    ("func", "funcionarios"),
    ("autoridad", "funcionarios"),
    ("datos", "datos"),
    ("repositorio", "datos"),
    ("admis", "servicio"),
    ("servicio", "servicio"),
    ("pte", "transparencia"),
]


# --------------------------- primitivas markdown -------------------------

def _celdas(linea: str) -> list[str]:
    return [c.strip() for c in linea.strip().strip("|").split("|")]


def _es_separador(linea: str) -> bool:
    s = linea.strip()
    return s.startswith("|") and set(s) <= set("|-: ")


def _tablas(texto: str) -> list[tuple[list[str], list[list[str]]]]:
    """Cada tabla markdown como (encabezados, filas)."""
    out: list[tuple[list[str], list[list[str]]]] = []
    lineas = texto.splitlines()
    i = 0
    while i < len(lineas):
        if (
            lineas[i].strip().startswith("|")
            and i + 1 < len(lineas)
            and _es_separador(lineas[i + 1])
        ):
            enc = _celdas(lineas[i])
            filas = []
            j = i + 2
            while j < len(lineas) and lineas[j].strip().startswith("|"):
                filas.append(_celdas(lineas[j]))
                j += 1
            out.append((enc, filas))
            i = j
        else:
            i += 1
    return out


def _secciones(texto: str) -> list[tuple[str, str]]:
    """[(titulo, cuerpo)] por cada encabezado '## '."""
    partes = re.split(r"^##\s+(.+)$", texto, flags=re.M)
    return [
        (partes[k].strip(), partes[k + 1] if k + 1 < len(partes) else "")
        for k in range(1, len(partes), 2)
    ]


_RE_ENLACE = re.compile(r"\[([^\]]*)\]\(([^)]+)\)")
_RE_SIMBOLOS = re.compile(r"[⭐✅❌⚠️🏛️📂👤🗓️📊📥✉️🎓🏢🧭•·]")


def _primer_url(celda: str) -> str:
    m = _RE_ENLACE.search(celda or "")
    if m:
        u = m.group(2).strip()
        return u if u.lower().startswith(("http://", "https://")) else ""
    return ""


def _texto_plano(celda: str) -> str:
    s = _RE_ENLACE.sub(r"\1", celda or "")
    s = s.replace("**", "").replace("`", "")
    s = _RE_SIMBOLOS.sub("", s)
    return s.strip(" *—-").strip()


def _es_sigla(t: str) -> bool:
    return bool(t) and " " not in t and len(t) <= 10 and t.upper() == t


# ------------------------------ upsert helpers ---------------------------

async def _buscar_inst(sesion: AsyncSession, siglas: str, nombre: str) -> Institucion | None:
    if siglas:
        q = select(Institucion).where(safunc.lower(Institucion.siglas) == siglas.lower())
    else:
        q = select(Institucion).where(safunc.lower(Institucion.nombre) == nombre.lower())
    return (await sesion.execute(q)).scalars().first()


async def _upsert_inst(
    sesion: AsyncSession,
    res: dict,
    *,
    nombre: str,
    siglas: str = "",
    tipo: str = "otro",
    url_oficial: str = "",
    url_mesa_partes: str = "",
    region: str = "",
    nivel_gobierno: str = "",
) -> Institucion | None:
    if not nombre:
        return None
    inst = await _buscar_inst(sesion, siglas, nombre)
    if inst is None:
        inst = Institucion(
            nombre=nombre, siglas=siglas, tipo=tipo, region=region,
            nivel_gobierno=nivel_gobierno, url_oficial=url_oficial,
            url_mesa_partes=url_mesa_partes, origen="import",
        )
        sesion.add(inst)
        await sesion.flush()
        res["instituciones"] += 1
        return inst
    # Existente: rellenar SOLO lo que esté vacío (no pisar ediciones a mano).
    cambiado = False
    for campo, valor in (
        ("url_oficial", url_oficial),
        ("url_mesa_partes", url_mesa_partes),
        ("region", region),
        ("nivel_gobierno", nivel_gobierno),
    ):
        if valor and not getattr(inst, campo):
            setattr(inst, campo, valor)
            cambiado = True
    if cambiado:
        res["actualizadas"] += 1
    return inst


async def _agregar_enlace(
    sesion: AsyncSession, res: dict, inst: Institucion, tipo: str, url: str, etiqueta: str = ""
) -> None:
    if not url:
        return
    ya = (
        await sesion.execute(
            select(Enlace.id).where(Enlace.institucion_id == inst.id, Enlace.url == url)
        )
    ).first()
    if ya:
        return
    sesion.add(Enlace(institucion_id=inst.id, tipo=tipo, url=url, etiqueta=etiqueta))
    res["enlaces"] += 1


async def _agregar_persona(
    sesion: AsyncSession, res: dict, inst: Institucion, nombre: str, cargo: str
) -> None:
    if not nombre:
        return
    ya = (
        await sesion.execute(
            select(Persona.id).where(
                Persona.institucion_id == inst.id,
                safunc.lower(Persona.nombre) == nombre.lower(),
            )
        )
    ).first()
    if ya:
        return
    sesion.add(Persona(nombre=nombre, cargo=cargo, institucion_id=inst.id, origen="import"))
    res["personas"] += 1


# ------------------------------ parsers por fuente -----------------------

async def _importar_directorio_rapido(sesion: AsyncSession, texto: str, res: dict) -> None:
    for titulo, cuerpo in _secciones(texto):
        t = titulo.lower()
        tipo = next((v for clave, v in _TIPO_SECCION if clave in t), None)
        if tipo is None:
            continue
        for enc, filas in _tablas(cuerpo):
            encl = [c.lower() for c in enc]
            for celdas in filas:
                try:
                    if not celdas or not celdas[0].strip():
                        continue
                    rotulo = _texto_plano(celdas[0])
                    if not rotulo:
                        continue
                    if _es_sigla(rotulo):
                        siglas, nombre = rotulo, NOMBRES.get(rotulo, rotulo)
                    else:
                        siglas, nombre = "", rotulo
                    # Recolectar urls por columna
                    url_oficial = url_mp = ""
                    enlaces: list[tuple[str, str]] = []
                    for k in range(1, min(len(celdas), len(encl))):
                        url = _primer_url(celdas[k])
                        if not url:
                            continue
                        cab = encl[k]
                        tipo_enl = next((v for clave, v in _COLS if clave in cab), "otro")
                        if tipo_enl == "mesa_partes" and not url_mp:
                            url_mp = url
                        if tipo_enl == "oficial" and not url_oficial:
                            url_oficial = url
                        enlaces.append((tipo_enl, url))
                    inst = await _upsert_inst(
                        sesion, res, nombre=nombre, siglas=siglas, tipo=tipo,
                        url_oficial=url_oficial, url_mesa_partes=url_mp,
                        nivel_gobierno="nacional",
                    )
                    if inst is None:
                        continue
                    for tipo_enl, url in enlaces:
                        await _agregar_enlace(sesion, res, inst, tipo_enl, url)
                except Exception:
                    continue  # una fila mal formada nunca tumba el import


async def _importar_regiones(sesion: AsyncSession, texto: str, res: dict) -> None:
    for enc, filas in _tablas(texto):
        encl = [c.lower() for c in enc]
        # La tabla de regiones tiene "Región" en la 1.ª columna.
        if not encl or "regi" not in encl[0]:
            continue
        for celdas in filas:
            try:
                region = _texto_plano(celdas[0]) if celdas else ""
                if not region:
                    continue
                nombre = f"Gobierno Regional de {region}"
                url_oficial = _primer_url(celdas[1]) if len(celdas) > 1 else ""
                url_mp = _primer_url(celdas[2]) if len(celdas) > 2 else ""
                inst = await _upsert_inst(
                    sesion, res, nombre=nombre, siglas="", tipo="region",
                    url_oficial=url_oficial, url_mesa_partes=url_mp,
                    region=region, nivel_gobierno="regional",
                )
                if inst is None:
                    continue
                # PTE (transparencia)
                if len(celdas) > 3:
                    await _agregar_enlace(sesion, res, inst, "transparencia", _primer_url(celdas[3]))
                # Gobernador + enlace de funcionarios (última columna)
                if len(celdas) > 4:
                    gob = _texto_plano(celdas[4])
                    await _agregar_enlace(sesion, res, inst, "funcionarios", _primer_url(celdas[4]))
                    if gob and "directorio" not in gob.lower() and "ver " not in gob.lower():
                        await _agregar_persona(sesion, res, inst, gob, "Gobernador Regional")
            except Exception:
                continue


async def _importar_consolidado(
    sesion: AsyncSession,
    texto: str,
    res: dict,
    *,
    tipo: str,
    primera_col: str,
    transformar=None,
    nivel: str = "",
) -> None:
    """Importa un README consolidado (universidades / municipalidades /
    empresas públicas): tablas markdown cuya PRIMERA columna (encabezado que
    contiene `primera_col`) es la entidad y las demás son URLs clasificadas
    por su encabezado (_COLS). Las tablas de otro tipo (p. ej. «Directorios
    nacionales», Recurso|URL) se saltan solas por el encabezado."""
    for enc, filas in _tablas(texto):
        encl = [c.lower() for c in enc]
        if not encl or primera_col not in encl[0]:
            continue
        for celdas in filas:
            try:
                rotulo = _texto_plano(celdas[0]) if celdas else ""
                if not rotulo:
                    continue
                nombre = transformar(rotulo) if transformar else rotulo
                url_oficial = url_mp = ""
                enlaces: list[tuple[str, str]] = []
                for k in range(1, min(len(celdas), len(encl))):
                    url = _primer_url(celdas[k])
                    if not url:
                        continue
                    tipo_enl = next((v for clave, v in _COLS if clave in encl[k]), "otro")
                    if tipo_enl == "mesa_partes" and not url_mp:
                        url_mp = url
                    if tipo_enl == "oficial" and not url_oficial:
                        url_oficial = url
                    enlaces.append((tipo_enl, url))
                inst = await _upsert_inst(
                    sesion, res, nombre=nombre, tipo=tipo,
                    url_oficial=url_oficial, url_mesa_partes=url_mp,
                    nivel_gobierno=nivel,
                )
                if inst is None:
                    continue
                for tipo_enl, url in enlaces:
                    await _agregar_enlace(sesion, res, inst, tipo_enl, url)
            except Exception:
                continue


_RE_PARENTESIS = re.compile(r"\s*\([^)]*\)\s*$")


def _nombre_universidad(rotulo: str) -> str:
    """«UN Mayor de San Marcos» -> «Universidad Nacional Mayor de San Marcos»."""
    r = rotulo.strip()
    return f"Universidad Nacional {r[3:]}" if r.startswith("UN ") else r


_MUNIS_ESPECIALES = {
    "Lima Metropolitana": "Municipalidad Metropolitana de Lima",
    "Callao": "Municipalidad Provincial del Callao",
    "Cusco": "Municipalidad Provincial del Cusco",
}


def _nombre_municipalidad(rotulo: str) -> str:
    """«Maynas (Iquitos)» -> «Municipalidad Provincial de Maynas»."""
    r = _RE_PARENTESIS.sub("", rotulo).strip()
    return _MUNIS_ESPECIALES.get(r, f"Municipalidad Provincial de {r}")


def _nombre_empresa(rotulo: str) -> str:
    """«FONAFE (holding)» -> «FONAFE»."""
    return _RE_PARENTESIS.sub("", rotulo).strip()


# Nombre del directorio rápido en la carpeta de marcadores: el actual (kebab-case, 2026-09-15) y el anterior.
DIRECTORIO_RAPIDO = ("directorio-rapido.md", "DIRECTORIO_RAPIDO.md")


def archivo_directorio_rapido(ruta: Path) -> Path | None:
    return next((ruta / n for n in DIRECTORIO_RAPIDO if (ruta / n).is_file()), None)


async def importar(sesion: AsyncSession, ruta: Path) -> dict:
    """Siembra el directorio desde la carpeta de marcadores. Idempotente."""
    if not ruta or not ruta.is_dir():
        raise HTTPException(400, f"No se encontró la carpeta de marcadores: {ruta}")
    res = {"instituciones": 0, "actualizadas": 0, "personas": 0, "enlaces": 0, "avisos": []}
    dr = archivo_directorio_rapido(ruta)
    if dr:
        await _importar_directorio_rapido(sesion, dr.read_text(encoding="utf-8"), res)
    else:
        # Antes se omitía en silencio: el 2026-09-15 el archivo pasó a kebab-case y el directorio dejó de importarse.
        res["avisos"].append(f"No está el directorio rápido ({' ni '.join(DIRECTORIO_RAPIDO)}) en {ruta}: "
                             "ministerios, poderes, autónomos y reguladores no se importaron.")
    reg = ruta / "instituciones" / "regiones" / "README.md"
    if reg.is_file():
        await _importar_regiones(sesion, reg.read_text(encoding="utf-8"), res)
    # Consolidados: universidades, municipalidades y empresas públicas.
    base_inst = ruta / "instituciones"
    consolidados = [
        (base_inst / "universidades" / "README.md",
         dict(tipo="universidad", primera_col="universidad",
              transformar=_nombre_universidad, nivel="nacional")),
        (base_inst / "municipalidades" / "README.md",
         dict(tipo="municipalidad", primera_col="municipalidad",
              transformar=_nombre_municipalidad, nivel="local")),
        (base_inst / "empresas-publicas" / "README.md",
         dict(tipo="empresa", primera_col="empresa",
              transformar=_nombre_empresa, nivel="nacional")),
    ]
    for archivo, kwargs in consolidados:
        if archivo.is_file():
            await _importar_consolidado(
                sesion, archivo.read_text(encoding="utf-8"), res, **kwargs
            )
    # El llamador (endpoint) hace commit + registra en bitácora.
    return res


# ------------------------------ consultas (API) --------------------------

def resumen_inst(i: Institucion) -> dict:
    return {
        "id": i.id, "nombre": i.nombre, "siglas": i.siglas, "tipo": i.tipo,
        "sector": i.sector, "nivel_gobierno": i.nivel_gobierno,
        "parent_id": i.parent_id, "region": i.region,
        # Lugar por ubigeo (2026-10-27); `lugar` es el texto derivado sin la dirección (que va aparte).
        "departamento": i.departamento or "", "provincia": i.provincia or "", "distrito": i.distrito or "",
        "centro_poblado": i.centro_poblado or "", "ubigeo": i.ubigeo or "",
        "lugar": ubigeo.lugar_de(i.departamento or "", i.provincia or "", i.distrito or "", i.centro_poblado or ""),
        "url_oficial": i.url_oficial, "url_mesa_partes": i.url_mesa_partes,
        # El directorio completo de las entidades (2026-10-28).
        "horario": i.horario or "", "email_mesa_partes": i.email_mesa_partes or "",
        "procedencia": list(i.procedencia or []), "pendientes": dict(i.pendientes or {}),
        "recepcion_canal": i.recepcion_canal, "recepcion_dato": i.recepcion_dato, "recepcion_nota": i.recepcion_nota,
        "email": i.email, "telefono": i.telefono, "direccion": i.direccion,
        "ruc": i.ruc,
        "activo": i.activo, "notas": i.notas, "origen": i.origen,
        "categoria": i.categoria, "clase": i.clase or "", "orden": i.orden, "fuente": i.fuente,
        "url_fuente": i.url_fuente, "fecha_consulta": i.fecha_consulta,
        "norma": i.norma,
    }


def resumen_persona(p: Persona) -> dict:
    return {
        "id": p.id, "nombre": p.nombre, "cargo": p.cargo,
        "tratamiento": p.tratamiento, "institucion_id": p.institucion_id,
        "email": p.email, "email_alterno": p.email_alterno,
        "telefono": p.telefono, "celular": p.celular, "anexo": p.anexo,
        "oficina": p.oficina, "area": p.area, "activo": p.activo,
        "notas": p.notas, "origen": p.origen,
        # Contactos (2026-10-13): la versión de la foto (cambia con cada subida; vacía = sin foto) y
        # las etiquetas o grupos.
        "foto": Path(p.foto).stem if p.foto else "",
        "etiquetas": list(p.etiquetas or []),
        "lugar": p.lugar or "", "organizacion": p.organizacion or "",
        # Lugar por ubigeo (2026-10-27): los campos de verdad detrás de `lugar`.
        "departamento": p.departamento or "", "provincia": p.provincia or "", "distrito": p.distrito or "",
        "centro_poblado": p.centro_poblado or "", "direccion": p.direccion or "", "ubigeo": p.ubigeo or "",
        "nombres": p.nombres or "", "apellidos": p.apellidos or "", "celular2": p.celular2 or "", "formacion": p.formacion or "",
        "dni": p.dni or "",
        "organizacion_siglas": p.organizacion_siglas or "",
        "organizacion_cargo": p.organizacion_cargo or "",
        "unido_a": p.unido_a,
        # Cuándo se agregó y cuándo cambió por última vez (2026-12-13); None en una ficha aún sin guardar.
        # Se leen sin ir a la base: tras guardar, la fecha que pone el servidor aún no está cargada (y aquí no se espera).
        "creado_en": _fecha_cargada(p, "creado_en"),
        "actualizado_en": _fecha_cargada(p, "actualizado_en"),
    }


def _fecha_cargada(p: Persona, campo: str) -> str | None:
    valor = p.__dict__.get(campo)
    return valor.isoformat() if valor else None


# EL HISTORIAL DE CAMBIOS de una ficha (2026-12-13): los campos que se comparan y cómo se llaman en pantalla.
CAMPOS_HISTORIAL = {
    "nombre": "Nombre", "tratamiento": "Tratamiento", "cargo": "Cargo", "institucion_id": "Institución", "area": "Área",
    "oficina": "Oficina", "celular": "Celular", "celular2": "Segundo celular", "telefono": "Teléfono", "anexo": "Anexo",
    "email": "Correo", "email_alterno": "Correo alterno", "lugar": "Lugar", "direccion": "Dirección",
    "organizacion": "Organización", "organizacion_siglas": "Siglas de la organización",
    "organizacion_cargo": "Cargo en la organización", "formacion": "Formación", "dni": "DNI", "etiquetas": "Etiquetas",
    "notas": "Notas", "activo": "Activo", "relevo": "Relevo",
}


def diferencias(antes: dict, despues: dict) -> dict:
    """{campo: [antes, después]} de lo que cambió entre dos `resumen_persona`, solo en `CAMPOS_HISTORIAL`. Vacío y None
    son lo mismo; las etiquetas se comparan sin mirar el orden. Pura."""
    def llano(v):
        if isinstance(v, list):
            return sorted(str(x) for x in v)
        return "" if v is None else v

    return {c: [antes.get(c), despues.get(c)] for c in CAMPOS_HISTORIAL if llano(antes.get(c)) != llano(despues.get(c))}


async def anotar_cambios(sesion: AsyncSession, usuario, p: Persona, antes: dict) -> dict:
    """Anota en el historial de la ficha lo que cambió respecto de `antes` (su `resumen_persona` de antes de tocarla).
    Devuelve las diferencias; sin ninguna, no anota."""
    from app.modelos import PersonaCambio

    cambios = diferencias(antes, resumen_persona(p))
    if cambios and p.id is not None:
        sesion.add(PersonaCambio(persona_id=p.id, por=getattr(usuario, "id", None),
                                 por_nombre=str(getattr(usuario, "nombre_completo", "") or getattr(usuario, "nombre_usuario", "") or ""),
                                 cambios=cambios))
    return cambios


# --------------------------------------------------------------------------
# BÚSQUEDA FLEXIBLE (Edison 2026-09-05): «que encuentre a la persona se escriba
# como se escriba el apellido» — completo, parcial, con coma, nombre y
# apellido, y también por su institución («MEF», «Educ»). Reglas:
#   · la consulta se parte en PALABRAS (la coma y los espacios separan);
#   · cada palabra debe aparecer en ALGÚN campo (nombre, cargo, institución,
#     siglas, contacto…); todas las palabras deben cumplirse (AND);
#   · sin tildes ni mayúsculas en los dos lados («Jose» encuentra «José»).
# La comparación sin tildes se hace en SQL con translate(), que no necesita
# la extensión unaccent.
# --------------------------------------------------------------------------
_CON_TILDE = "áéíóúüñÁÉÍÓÚÜÑ"
_SIN_TILDE = "aeiouunAEIOUUN"


def _plano(col):
    return func.lower(func.translate(col, _CON_TILDE, _SIN_TILDE))


def _palabras(q: str) -> list[str]:
    import re
    limpio = (q or "").translate(str.maketrans(_CON_TILDE, _SIN_TILDE)).lower()
    return [w for w in re.split(r"[\s,;]+", limpio) if len(w) >= 1]


def _condicion_palabras(q: str, columnas) -> object | None:
    """AND de palabras; cada palabra, OR sobre las columnas dadas."""
    palabras = _palabras(q)
    if not palabras:
        return None
    return and_(*[
        or_(*[_plano(c).like(f"%{w}%") for c in columnas]) for w in palabras
    ])


async def buscar_instituciones(
    sesion: AsyncSession, q: str, incluir_inactivos: bool = False, limite: int = 20
) -> list[Institucion]:
    consulta = select(Institucion)
    if not incluir_inactivos:
        consulta = consulta.where(Institucion.activo.is_(True))
    cond = _condicion_palabras(q, [
        Institucion.nombre, Institucion.siglas, Institucion.region, Institucion.ruc,
    ])
    if cond is not None:
        consulta = consulta.where(cond)
    # Las siglas que EMPIEZAN por lo escrito («MIN» → MINEDU, MININTER) van
    # primero; luego el resto por nombre.
    palabras = _palabras(q)
    if palabras:
        consulta = consulta.order_by(
            case((_plano(Institucion.siglas).like(f"{palabras[0]}%"), 0), else_=1),
            Institucion.nombre,
        )
    else:
        consulta = consulta.order_by(Institucion.nombre)
    consulta = consulta.limit(limite)
    return list((await sesion.execute(consulta)).scalars().all())


async def buscar_personas(
    sesion: AsyncSession, q: str, incluir_inactivos: bool = False, limite: int = 20
) -> list[Persona]:
    # outerjoin con la institución para poder buscar por «MEF» o por parte
    # del nombre de la entidad.
    consulta = select(Persona).outerjoin(Institucion, Persona.institucion_id == Institucion.id)
    if not incluir_inactivos:
        consulta = consulta.where(Persona.activo.is_(True))
    # Se busca también por los DATOS DE CONTACTO: en el despacho se pregunta
    # «¿de quién es este número?» tanto como «¿cuál es el número de fulano?».
    cond = _condicion_palabras(q, [
        Persona.nombre, Persona.cargo, Persona.email, Persona.email_alterno,
        Persona.celular, Persona.telefono, Persona.anexo, Persona.area,
        Persona.oficina, Persona.lugar, Persona.organizacion, Persona.celular2, Persona.formacion, Persona.dni,
        Institucion.nombre, Institucion.siglas,
    ])
    if cond is not None:
        consulta = consulta.where(cond)
    consulta = consulta.order_by(Persona.nombre).limit(limite)
    return list((await sesion.execute(consulta)).scalars().all())


# Campos de texto que la institución que queda toma de las que se le unen cuando los tiene vacíos (2026-11-12).
CAMPOS_UNIBLES_INST = ("siglas", "tipo", "sector", "nivel_gobierno", "region", "url_oficial", "url_mesa_partes", "email",
                       "telefono", "direccion", "ruc", "departamento", "provincia", "distrito", "centro_poblado", "ubigeo",
                       "horario", "email_mesa_partes", "recepcion_canal", "recepcion_dato", "recepcion_nota")
# La fuente, la norma y la fecha de consulta son de cada ficha (de dónde salió ESE dato): no pasan a la que queda.


def fusion_institucion(principal: dict, otras: list[dict]) -> dict:
    """Lo que cambia en la institución que queda al unirle las `otras` (duplicados, 2026-11-12): cada campo vacío toma el
    primero que lo tiene (el tipo «otro» cuenta como vacío) y las notas se suman con de dónde vienen. Nada se pisa. Pura."""
    cambios: dict = {}
    for campo in CAMPOS_UNIBLES_INST:
        actual = (principal.get(campo) or "").strip()
        if actual and not (campo == "tipo" and actual == "otro"):
            continue
        valor = next(((o.get(campo) or "").strip() for o in otras
                      if (o.get(campo) or "").strip() and not (campo == "tipo" and o.get(campo) == "otro")), "")
        if valor:
            cambios[campo] = valor
    notas = [n for n in [(principal.get("notas") or "").strip()] if n]
    for o in otras:
        if (o.get("notas") or "").strip() and o["notas"].strip() not in " ".join(notas):
            notas.append(f"De «{o['nombre']}» (#{o['id']}): {o['notas'].strip()}")
    if "\n".join(notas) != (principal.get("notas") or "").strip():
        cambios["notas"] = "\n".join(notas)
    return cambios


def ficha_institucion(i: Institucion) -> dict:
    """Los campos de una institución que cuenta `fusion_institucion`, más id, nombre y notas."""
    return {"id": i.id, "nombre": i.nombre, "notas": i.notas or "",
            **{c: getattr(i, c) or "" for c in CAMPOS_UNIBLES_INST}}


async def ancestros_de(sesion, inst_id: int) -> list[int]:
    """Las entidades superiores de una institución, de la inmediata a la raíz (corta en un ciclo)."""
    salida: list[int] = []
    actual = await sesion.get(Institucion, inst_id)
    while actual is not None and actual.parent_id and actual.parent_id not in salida and actual.parent_id != inst_id:
        salida.append(actual.parent_id)
        actual = await sesion.get(Institucion, actual.parent_id)
    return salida


def _clave_nombre(nombre: str) -> str:
    from app.servicios.lectura import normalizar
    return normalizar(nombre or "").strip(" .")


def misma_institucion(nombre: str, parent_id: int | None, activas: list[tuple[int, str, int | None]]) -> int | None:
    """La institución activa con el mismo nombre (sin tildes ni mayúsculas) y la misma entidad superior, o None. Pura."""
    clave = _clave_nombre(nombre)
    return next((iid for iid, n, padre in activas if clave and _clave_nombre(n) == clave and padre == parent_id), None)


def siglas_ajenas(siglas: str, activas: list[tuple[int, str]]) -> bool:
    """¿Otra institución activa ya lleva estas siglas? Pura."""
    clave = _clave_nombre(siglas)
    return bool(clave) and any(_clave_nombre(s) == clave for _i, s in activas)


# --------------------------------------------------------------------------
# CREAR Y EDITAR UNA PERSONA (2026-11-12): la lógica de las rutas POST y PUT /api/directorio/personas vive aquí para
# que la web y «directorio.v1» (el chat) validen igual. Los rechazos son excepciones con texto para la persona, que la
# ruta traduce: ValueError → 422, PermissionError → 403, CampoDeCuenta → 409, LookupError → 404. Nada hace commit: lo
# hace quien llama, con la bitácora en la misma transacción.
# --------------------------------------------------------------------------

class PersonaEntrada(BaseModel):
    """Ficha de contacto de una autoridad o funcionario. Ampliada el
    2026-09-04 a pedido de Edison: además del correo institucional, el
    CELULAR (el dato que más se usa), el ANEXO (vía interna del Congreso),
    la oficina/sede y el área. Todos opcionales."""
    nombre: str
    cargo: str = ""
    tratamiento: str = ""
    institucion_id: int | None = None
    email: str = ""
    email_alterno: str = ""
    telefono: str = ""
    celular: str = ""
    anexo: str = ""
    oficina: str = ""
    area: str = ""
    activo: bool = True
    notas: str = ""
    # Contactos (2026-10-13): las etiquetas o grupos. None = no se tocan (quien edita sin ellas,
    # como el formulario de un documento, no las borra).
    etiquetas: list[str] | None = None
    # Registro de visitas y gremios (2026-10-22): de dónde es y su organización fuera del directorio. None = no se
    # tocan (el formulario de un documento no los conoce y no debe borrarlos).
    lugar: str | None = None
    organizacion: str | None = None
    # Ficha más fina (2026-10-23): nombres y apellidos aparte (con ellos se arma `nombre`), otro celular y la formación.
    nombres: str | None = None
    apellidos: str | None = None
    celular2: str | None = None
    formacion: str | None = None
    # El DNI (2026-12-21): 8 dígitos o vacío. None = no se toca.
    dni: str | None = None
    # Las siglas de la organización aparte de su nombre (2026-10-27).
    organizacion_siglas: str | None = None
    # El cargo en la organización, aparte del de la institución (2026-10-27).
    organizacion_cargo: str | None = None
    # Lugar por ubigeo (2026-10-27, servicios/ubigeo.py): departamento → provincia → distrito del catálogo INEI, el centro
    # poblado y la dirección exacta si aplican. Si llegan, `lugar` se deriva de ellos; si llega solo `lugar` (un cliente viejo
    # o una carga por API), se parsea. None = no se toca.
    departamento: str | None = None
    provincia: str | None = None
    distrito: str | None = None
    centro_poblado: str | None = None
    direccion: str | None = None


# Lo que PersonaEntrada trae aparte de las columnas de siempre (se aplica solo si viene), con su largo.
OPCIONALES_LARGO = {"organizacion": 200, "organizacion_siglas": 40, "organizacion_cargo": 120, "nombres": 100, "apellidos": 100, "celular2": 80, "formacion": 200, "dni": 8}
# El lugar (texto y campos por ubigeo) lo aplica `ubigeo.aplicar`.
LUGAR_PERSONA = {"lugar", "departamento", "provincia", "distrito", "centro_poblado", "direccion"}
OPCIONALES_PERSONA = {"etiquetas", *OPCIONALES_LARGO, *LUGAR_PERSONA}
# Las columnas de siempre: el PUT de la web las reemplaza todas (lo que no viaja queda en su valor por defecto).
COLUMNAS_PERSONA = tuple(c for c in PersonaEntrada.model_fields if c not in OPCIONALES_PERSONA)
# Lo que «directorio.v1» deja escribir: todo menos `activo` (dar de baja es del administrador, DELETE /personas).
CAMPOS_DEL_CONTRATO = frozenset(c for c in PersonaEntrada.model_fields if c != "activo")


class CampoDeCuenta(PermissionError):
    """El cambio toca lo que dicta la cuenta de Qillqa de esa persona (se cambia en Mi perfil o en Administración)."""


class CargoOcupado(ValueError):
    """El puesto ya lo ocupa otra persona activa (`servicios/cargo_unico.py`): o entra como relevo, o es otro puesto."""

    def __init__(self, ficha: dict, ocupantes: list[dict]):
        self.cargo = ficha.get("cargo") or ""
        self.ocupantes = [{"id": x["id"], "nombre": x["nombre"], "cargo": x["cargo"]} for x in ocupantes]
        quienes = " y ".join(f"«{x['nombre']}» (n.º {x['id']})" for x in self.ocupantes)
        super().__init__(f"El cargo «{self.cargo}» ya lo ocupa {quienes}. Si es un cambio de personal, regístrelo como relevo "
                         "en la ficha de quien sale, desde Contactos.")


def limpio(texto: str | None, largo: int) -> str:
    return re.sub(r"\s+", " ", texto or "").strip()[:largo]


def nombre_de(datos: PersonaEntrada) -> str:
    """El nombre completo: «Nombres Apellidos» si llegan por separado; si no, el `nombre` que vino."""
    partes = [limpio(datos.nombres, 100), limpio(datos.apellidos, 100)]
    return " ".join(x for x in partes if x) or datos.nombre.strip()


def aplicar_opcionales(p: Persona, datos: PersonaEntrada) -> None:
    for campo, largo in OPCIONALES_LARGO.items():
        valor = getattr(datos, campo)
        if valor is not None:
            setattr(p, campo, limpio(valor, largo))
    # Las siglas, en mayúsculas, como se escriben (SUTEP, FEDIPA).
    if datos.organizacion_siglas is not None:
        p.organizacion_siglas = p.organizacion_siglas.upper()


def telefonos_validos(datos: PersonaEntrada) -> None:
    """Ningún teléfono entra pegado ni truncado (2026-10-27): celular, otro celular y fijo se validan y se limpian
    antes de guardar; un número que no lo es da ValueError con el motivo."""
    from app.servicios import contactos

    for campo, rotulo in (("celular", "celular"), ("celular2", "otro celular"), ("telefono", "teléfono")):
        valor = getattr(datos, campo)
        if valor is not None:
            setattr(datos, campo, contactos.validar_telefono(valor, rotulo))
    # El DNI va con los teléfonos: un número que no lo es no entra (2026-12-21).
    if datos.dni is not None:
        datos.dni = contactos.validar_dni(datos.dni)


def sin_invitado(usuario) -> None:
    if getattr(usuario, "rol", "") == "invitado":
        raise PermissionError("La cuenta de invitado solo puede consultar.")


def _cargos_sin_lugar(p: Persona) -> None:
    # El cargo es solo el cargo: el lugar ya está en sus campos (2026-10-27).
    from app.servicios import contactos

    p.cargo = contactos.cargo_sin_lugar(p.cargo, p)
    p.organizacion_cargo = contactos.cargo_sin_lugar(p.organizacion_cargo or "", p)


async def crear_persona(sesion: AsyncSession, datos: PersonaEntrada, usuario, guardar: bool = True,
                        releva: list[int] | None = None, otro_puesto: bool = False) -> Persona:
    """La ficha nueva, validada. Con `guardar` (de fábrica) se agrega a la sesión, toma número y se anota en la
    bitácora; sin él, solo se arma (una simulación, o para mirar antes si ya existe). ValueError si falta el nombre o un
    teléfono no lo es; PermissionError si es la cuenta de invitado; CargoOcupado si el puesto ya tiene a alguien
    (`releva` y `otro_puesto`, en `revisar_cargo`)."""
    from app.servicios import contactos

    datos.nombre = nombre_de(datos)
    if not datos.nombre:
        raise ValueError("El nombre es obligatorio.")
    sin_invitado(usuario)
    telefonos_validos(datos)
    p = Persona(origen="manual", **datos.model_dump(exclude=OPCIONALES_PERSONA),
                etiquetas=contactos.limpiar_etiquetas(datos.etiquetas or []))
    aplicar_opcionales(p, datos)
    ubigeo.aplicar(p, datos)
    _cargos_sin_lugar(p)
    if guardar:
        await guardar_persona_nueva(sesion, p, usuario, releva, otro_puesto)
    return p


async def ocupantes_del_cargo(sesion: AsyncSession, ficha: dict, sin: int | None = None) -> list[dict]:
    """Quiénes ocupan ya el puesto de `ficha` ([] si su cargo no es de una sola persona)."""
    from app.servicios import cargo_unico

    if cargo_unico.puesto(ficha) is None:
        return []
    activas = (await sesion.execute(select(Persona).where(
        Persona.activo.is_(True), Persona.institucion_id == ficha["institucion_id"]))).scalars()
    return cargo_unico.ocupantes(ficha, [resumen_persona(x) for x in activas], sin)


async def revisar_cargo(sesion: AsyncSession, ficha: dict, sin: int | None = None, releva: list[int] | None = None,
                        otro_puesto: bool = False) -> list[Persona]:
    """UN CARGO, UNA PERSONA (2026-12-22): quienes salen del puesto porque entra `ficha`. CargoOcupado si lo ocupa alguien
    que no viene en `releva` (los números que la persona vio y confirmó); con `otro_puesto`, dijo que son dos puestos
    distintos y no se mira. ValueError si quien sale tiene cuenta de Qillqa. No escribe nada."""
    if otro_puesto:
        return []
    ocupan = await ocupantes_del_cargo(sesion, ficha, sin)
    if any(x["id"] not in (releva or []) for x in ocupan):
        raise CargoOcupado(ficha, ocupan)
    salen = [await sesion.get(Persona, x["id"]) for x in ocupan]
    for p in salen:
        if await cuenta_de(sesion, p.id) is not None:
            raise ValueError(f"«{p.nombre}» tiene cuenta en Qillqa: su relevo se hace en Administración.")
    return salen


async def guardar_persona_nueva(sesion: AsyncSession, p: Persona, usuario, releva: list[int] | None = None,
                                otro_puesto: bool = False) -> None:
    from app.servicios.eventos_bandeja import anotar_bitacora

    salen = await revisar_cargo(sesion, resumen_persona(p), None, releva, otro_puesto)
    sesion.add(p)
    await sesion.flush()
    await anotar_bitacora(sesion, usuario, "directorio", f"Agregó al directorio a «{p.nombre}» ({p.cargo or 'sin cargo'})")
    for anterior in salen:
        await sale_del_puesto(sesion, anterior, p, usuario)


# EL RELEVO DE PERSONAL (2026-12-13, Edison: «digamos que a este señor lo despiden: al directorio debe entrar el nuevo,
# su nombre, número y correo; los demás datos de la institución se mantienen y el funcionario antiguo queda en el
# historial. Ahora hay cambio de funcionarios [enero de 2027] y debemos estar preparados»). Lo que es del PUESTO pasa a
# la ficha nueva; lo que es de la PERSONA (nombre, tratamiento, celulares, correos, foto, notas, formación) no. La ficha
# anterior queda inactiva, con sus documentos y su historia, y las dos anotan quién relevó a quién.
DEL_PUESTO = ("cargo", "institucion_id", "telefono", "anexo", "oficina", "area", "etiquetas", "organizacion",
              "organizacion_siglas", "organizacion_cargo", "departamento", "provincia", "distrito", "centro_poblado",
              "direccion")


class RelevoEntrada(BaseModel):
    """Quien entra al puesto: solo lo suyo. El cargo viaja por si cambió de nombre con el relevo (vacío = el mismo)."""
    nombre: str = ""
    nombres: str | None = None
    apellidos: str | None = None
    tratamiento: str = ""
    celular: str = ""
    email: str = ""
    cargo: str = ""


def ficha_del_relevo(anterior: dict, datos: RelevoEntrada) -> PersonaEntrada:
    """La ficha de quien entra: el puesto de `anterior` (su `resumen_persona`) con los datos propios de `datos`. Pura."""
    puesto = {c: anterior.get(c) for c in DEL_PUESTO if anterior.get(c) not in (None, "")}
    if not anterior.get("departamento") and anterior.get("lugar"):
        puesto["lugar"] = anterior["lugar"]   # un lugar escrito a mano, sin ubigeo
    propio = datos.model_dump()
    if not propio["cargo"].strip():
        propio.pop("cargo")
    return PersonaEntrada(**{**puesto, **propio})


async def avisar_relevo(sesion: AsyncSession, sale: dict, entra: Persona, usuario) -> None:
    """«directorio.relevo» (2026-12-29): quién dejó un puesto y quién lo ocupa. Gestión documental pasa a quien entra las
    reglas de copia y los documentos sin numerar (qillqasqa/servicios/relevo.py). Sin commit: sale con el de quien llama."""
    from app.servicios.eventos_bandeja import salida

    await salida(sesion, "directorio.relevo", {
        "sale": {c: sale.get(c) for c in ("id", "nombre", "cargo")},
        "entra": {"id": entra.id, "nombre": entra.nombre, "cargo": entra.cargo or "", "tratamiento": entra.tratamiento or ""},
        "por": getattr(usuario, "id", None)})


async def sale_del_puesto(sesion: AsyncSession, anterior: Persona, nueva: Persona, usuario) -> None:
    """`anterior` pasa al historial porque `nueva` ocupa su puesto: inactiva, y las dos anotan quién relevó a quién."""
    from app.modelos import PersonaCambio
    from app.servicios.eventos_bandeja import anotar_bitacora

    anterior.activo = False
    quien = {"por": getattr(usuario, "id", None),
             "por_nombre": str(getattr(usuario, "nombre_completo", "") or getattr(usuario, "nombre_usuario", "") or "")}
    sesion.add(PersonaCambio(persona_id=anterior.id, **quien,
                             cambios={"relevo": [anterior.nombre, nueva.nombre], "activo": [True, False]}))
    sesion.add(PersonaCambio(persona_id=nueva.id, **quien, cambios={"relevo": [anterior.nombre, nueva.nombre]}))
    await anotar_bitacora(sesion, usuario, "directorio",
                          f"Relevo en «{nueva.cargo or 'sin cargo'}»: entra «{nueva.nombre}», sale «{anterior.nombre}»")
    await avisar_relevo(sesion, {"id": anterior.id, "nombre": anterior.nombre, "cargo": anterior.cargo}, nueva, usuario)


async def relevar(sesion: AsyncSession, persona_id: int, datos: RelevoEntrada, usuario) -> tuple[Persona, Persona]:
    """Entra otra persona al puesto de la ficha `persona_id`: (la nueva, la anterior). LookupError si no existe;
    ValueError si falta el nombre, si ya estaba inactiva o si es la ficha de una cuenta de Qillqa."""
    sin_invitado(usuario)
    anterior = await sesion.get(Persona, persona_id)
    if anterior is None:
        raise LookupError("La persona no existe.")
    if not anterior.activo:
        raise ValueError("Esa ficha ya está inactiva: el relevo se hace sobre quien ocupa el puesto.")
    if await cuenta_de(sesion, persona_id) is not None:
        raise ValueError("Es la ficha de una cuenta de Qillqa: su relevo se hace en Administración.")
    nueva = await crear_persona(sesion, ficha_del_relevo(resumen_persona(anterior), datos), usuario, otro_puesto=True)
    await sale_del_puesto(sesion, anterior, nueva, usuario)
    return nueva, anterior


async def cuenta_de(sesion: AsyncSession, persona_id: int):
    """La cuenta de Qillqa (no invitada) cuya ficha es esta persona, o None."""
    from app.modelos import Usuario

    return (await sesion.execute(select(Usuario).where(Usuario.persona_id == persona_id, Usuario.rol != "invitado"))).scalars().first()


def choques_con_cuenta(p: Persona, datos: PersonaEntrada, cuenta) -> None:
    """Si es la ficha de una cuenta de Qillqa, lo que dicta la cuenta se cambia en Mi perfil o en Administración
    (servicios/cuentas.py; un solo lugar de verdad, 2026-10-12): CampoDeCuenta si `datos` lo cambiaría."""
    from app.servicios import cuentas

    if cuenta is None:
        return
    cambiados = {k: v for k, v in datos.model_dump(exclude=OPCIONALES_PERSONA).items() if getattr(p, k, None) != v}
    choques = cuentas.conflictos_con_cuenta(cambiados, cuentas.dictado_por_cuenta(cuenta))
    if choques:
        raise CampoDeCuenta(f"{cuenta.nombre_completo} tiene cuenta en Qillqa: su "
                            f"{', '.join(cuentas.ROTULOS_CUENTA[c] for c in choques)} se cambia en Mi perfil "
                            "o en Administración, y el directorio lo toma de ahí.")


def ficha_en_texto(p: Persona) -> str:
    return f"{p.nombre} ({p.cargo or 'sin cargo'})"


async def anotar_edicion(sesion: AsyncSession, usuario, anterior: str, p: Persona) -> None:
    from app.servicios.eventos_bandeja import anotar_bitacora

    await anotar_bitacora(sesion, usuario, "directorio", f"Actualizó en el directorio: {anterior} → «{p.nombre}» ({p.cargo or 'sin cargo'})")


async def editar_persona(sesion: AsyncSession, persona_id: int, datos: PersonaEntrada, usuario, anotar: bool = True,
                         releva: list[int] | None = None, otro_puesto: bool = False) -> Persona:
    """Reemplaza la ficha con `datos` (las columnas de siempre se reemplazan todas; lo opcional que viene en None no se
    toca), como el PUT de la web. Para cambiar solo algunos campos, `entrada_parcial`. LookupError si no existe;
    ValueError si falta el nombre o un teléfono no lo es; CampoDeCuenta si toca lo que dicta su cuenta. Con `anotar`
    (de fábrica), la bitácora."""
    from app.servicios import cargo_unico, contactos

    p = await sesion.get(Persona, persona_id)
    if p is None:
        raise LookupError("La persona no existe.")
    anterior = ficha_en_texto(p)
    antes = resumen_persona(p)
    datos.nombre = nombre_de(datos)
    if not datos.nombre:
        raise ValueError("El nombre es obligatorio.")
    telefonos_validos(datos)
    choques_con_cuenta(p, datos, await cuenta_de(sesion, p.id))
    salen = await _salen_por_edicion(sesion, antes, datos, releva, otro_puesto)
    # Quien cambia solo el nombre completo (el formulario de un documento) deja viejos los nombres y apellidos: se vacían
    # y el formulario del Directorio los vuelve a proponer.
    if datos.nombres is None and datos.apellidos is None and datos.nombre != p.nombre:
        p.nombres, p.apellidos = "", ""
    for campo, valor in datos.model_dump(exclude=OPCIONALES_PERSONA).items():
        setattr(p, campo, valor)
    if datos.etiquetas is not None:
        p.etiquetas = contactos.limpiar_etiquetas(datos.etiquetas)
    aplicar_opcionales(p, datos)
    ubigeo.aplicar(p, datos)
    _cargos_sin_lugar(p)
    await anotar_cambios(sesion, usuario, p, antes)
    if anotar:
        await anotar_edicion(sesion, usuario, anterior, p)
    for otra in salen:
        await sale_del_puesto(sesion, otra, p, usuario)
    # Quien escribe el nombre nuevo encima del anterior, sin usar «Relevo», también lo cambió (tildes y mayúsculas, no).
    if antes["activo"] and p.activo and cargo_unico.plano(antes["nombre"]) != cargo_unico.plano(p.nombre):
        await avisar_relevo(sesion, antes, p, usuario)
    return p


async def _salen_por_edicion(sesion: AsyncSession, antes: dict, datos: PersonaEntrada, releva: list[int] | None,
                             otro_puesto: bool) -> list[Persona]:
    """Lo de `revisar_cargo` para una ficha que ya existe, solo si la edición la lleva a OTRO puesto (o la reactiva):
    corregir un celular no pregunta nada. Se mira antes de tocar la ficha."""
    from types import SimpleNamespace

    from app.servicios import cargo_unico, contactos

    if not datos.activo:
        return []
    despues = {**antes, **{k: v for k, v in datos.model_dump().items() if v is not None}}
    despues["cargo"] = contactos.cargo_sin_lugar(despues["cargo"], SimpleNamespace(**despues))
    if antes["activo"] and cargo_unico.puesto(despues) == cargo_unico.puesto(antes):
        return []
    return await revisar_cargo(sesion, despues, antes["id"], releva, otro_puesto)


def _motivo_de_forma(e: ValidationError) -> str:
    campos = sorted({str(err["loc"][0]) for err in e.errors() if err.get("loc")})
    return f"No tiene la forma esperada: {', '.join(campos)}." if campos else "Un dato no tiene la forma esperada."


def _campos_conocidos(datos: dict) -> dict:
    """`datos` como dict, sin claves que el contrato no escribe (ValueError si trae alguna). Pura."""
    if not isinstance(datos, dict):
        raise ValueError("Los datos de la persona van como un diccionario.")
    ajenos = sorted(set(datos) - CAMPOS_DEL_CONTRATO)
    if ajenos:
        raise ValueError(f"Esto no se cambia por aquí: {', '.join(ajenos)}.")
    return dict(datos)


def entrada_nueva(datos: dict) -> PersonaEntrada:
    """La entrada de una persona nueva desde un dict (el chat). ValueError si trae un campo que no se escribe por aquí
    o uno con la forma equivocada. Pura."""
    datos = _campos_conocidos(datos)
    try:
        return PersonaEntrada(**{"nombre": "", **datos})
    except ValidationError as e:
        raise ValueError(_motivo_de_forma(e)) from None


def entrada_parcial(p: Persona, cambios: dict) -> PersonaEntrada:
    """La edición PARCIAL (2026-11-12): una entrada que deja la ficha como está salvo en `cambios`. El PUT de la web
    reemplaza la ficha entera; desde el chat eso no debe pasar. Las columnas de siempre salen de la ficha; lo opcional
    queda en None (no se toca) salvo lo que cambia. Si cambian los nombres o los apellidos, el otro sale de la ficha
    (para que el nombre completo no pierda la mitad); si cambia solo `nombre`, nombres y apellidos se vacían, como en
    la web. ValueError si `cambios` está vacío o trae un campo que no se escribe por aquí. Pura."""
    cambios = _campos_conocidos(cambios)
    if not cambios:
        raise ValueError("No hay nada que cambiar.")
    base: dict = {c: getattr(p, c) for c in COLUMNAS_PERSONA}
    for c in COLUMNAS_PERSONA:
        if c not in ("institucion_id", "activo") and base[c] is None:
            base[c] = ""
    if "nombres" in cambios or "apellidos" in cambios:
        base["nombres"], base["apellidos"] = p.nombres or "", p.apellidos or ""
    base.update(cambios)
    try:
        return PersonaEntrada(**base)
    except ValidationError as e:
        raise ValueError(_motivo_de_forma(e)) from None


async def posible_duplicado(sesion: AsyncSession, ficha: dict, sin: int | None = None) -> dict | None:
    """La persona activa que ya parece ser esta (mismo celular, correo o nombre: la regla de `contactos.Indice`, la de
    importar y la de la mesa virtual), {id, nombre, cargo, motivo}, o None. `sin`: una que no cuenta (ella misma)."""
    from app.servicios import contactos

    activas = [resumen_persona(x) for x in (await sesion.execute(select(Persona).where(Persona.activo.is_(True)))).scalars()
               if x.id != sin]
    hallado = contactos.Indice(activas).buscar(ficha)
    if not hallado:
        return None
    otra = next(x for x in activas if x["id"] == hallado[0])
    return {"id": otra["id"], "nombre": otra["nombre"], "cargo": otra["cargo"], "motivo": contactos.MOTIVO[hallado[1]]}


def recibidos_de(fichas: list[dict], persona_id: int | None = None, institucion_id: int | None = None) -> list[dict]:
    """Lo recibido de una persona o de una institución del Directorio (2026-11-14, la sección «Documentos» de su ficha):
    las fichas de «recibidos.v1» cuyo `remitente_persona_id` o `remitente_institucion_id` es ese número (la Mesa de Partes
    los guarda al reconocer al remitente), del más nuevo al más viejo, como {id, numero, fecha, asunto, estado}. Pura."""
    salida = []
    for f in fichas or []:
        if persona_id is not None and f.get("remitente_persona_id") != persona_id:
            continue
        if institucion_id is not None and f.get("remitente_institucion_id") != institucion_id:
            continue
        if persona_id is None and institucion_id is None:
            continue
        salida.append({"id": f["id"], "numero": f.get("documento") or f.get("nombre_original") or f"Recibido {f['id']}",
                       "fecha": str(f.get("fecha") or "")[:10], "asunto": " ".join(str(f.get("asunto") or "").split()),
                       "estado": f.get("estado") or ""})
    salida.sort(key=lambda x: (x["fecha"], x["id"]), reverse=True)
    return salida

