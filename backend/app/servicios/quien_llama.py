"""backend/app/servicios/quien_llama.py — el Directorio que la app del teléfono guarda para decir quién llama (2026-12-21,
Fase 13, M2; docs/decisiones.md §Saber quién llama). Lo sirve `GET /api/telefono/directorio` (api/telefono.py).

De cada persona salen el nombre, el cargo, la institución y sus teléfonos en formato internacional; ni correos, ni notas, ni
direcciones. Un teléfono que no se puede leer con certeza no sale: es mejor no decir quién llama que decir otra persona.

LAS DIFERENCIAS. La app manda la `marca` de su última lectura y recibe las fichas que cambiaron y las bajas. Cada ficha lleva
su versión `v`, y la respuesta, la `huella` de todas: si tras aplicar los cambios la suya no coincide, pide la lista entera.
Así una ficha borrada o cambiada sin mover su fecha (una carga por SQL) se corrige sola.
"""
from __future__ import annotations

import hashlib
import json
import re
from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modelos import Institucion, Persona
from app.servicios.contactos import digitos, limpiar_etiquetas, partir_anexo, partir_numeros

# Lo que se retrocede la marca: un cambio lleva la hora en que EMPEZÓ su transacción, y puede confirmarse después de leer.
MARGEN = timedelta(minutes=10)
LARGO_INSTITUCION = 45   # más larga que esto no cabe en la pantalla de una llamada: van las siglas, si las hay
# Los códigos de ciudad del Perú, sin el cero (plan de numeración del MTC): Lima y Callao, 1; los demás, de dos cifras.
CIUDADES = frozenset("41 42 43 44 51 52 53 54 56 61 62 63 64 65 66 67 72 73 74 76 82 83 84".split())
_ANEXO_SUELTO = re.compile(r"(.*\d\D*?)\s+\d{1,5}\s*")
_SEPARADOR = re.compile(r"[/,;|\n]|\s(?:y|o)\s", re.IGNORECASE)


def _internacional(texto: str) -> str:
    """Un solo número a formato internacional («+51987654321»), o vacío si no se lee con certeza."""
    d = digitos(texto)
    if texto.lstrip(" (").startswith("+") or d.startswith("00"):
        d = d[2:] if d.startswith("00") else d
        if not d.startswith("51"):
            return f"+{d}" if 8 <= len(d) <= 15 and d[0] != "0" else ""
        d = d[2:]
    elif d.startswith("51") and (len(d) == 10 or len(d) == 11 and d[2] == "9"):
        d = d[2:]   # el 51 escrito sin su «+»
    d = d.removeprefix("0")
    if len(d) == 7 and d[0] not in "01":
        d = "1" + d   # siete cifras sueltas solo las hay en Lima y Callao
    es_celular = len(d) == 9 and d[0] == "9"
    es_fijo = len(d) == 8 and (d[0] == "1" or d[:2] in CIUDADES)
    return f"+51{d}" if es_celular or es_fijo else ""


def _sin_anexo_suelto(texto: str) -> str:
    """Un fijo con su anexo detrás: al guardar, el Directorio quita las letras («(066) 300000 anexo 12» queda «(066) 300000  12»)."""
    n = _internacional(texto)
    while not n and (m := _ANEXO_SUELTO.fullmatch(texto)):
        texto = m.group(1)
        n = _internacional(texto)
        if n.startswith("+519"):
            return ""   # un celular no tiene anexo: son cifras de más
    return n


def telefonos(*campos: str | None) -> list[str]:
    """Los números de esos campos en formato internacional, sin repetir y en su orden. Separa los que van juntos («987… / 066…»,
    dos celulares pegados) y quita el anexo. Un fijo de seis cifras sin su código de ciudad no sale: no se adivina de dónde es."""
    salida: list[str] = []
    for campo in campos:
        for parte in _SEPARADOR.split(campo or ""):
            sin_anexo, _ = partir_anexo(parte)
            for numero in partir_numeros(sin_anexo) or [sin_anexo]:
                n = _sin_anexo_suelto(numero)
                if n and n not in salida:
                    salida.append(n)
    return salida


def _texto(valor: str | None) -> str:
    return " ".join((valor or "").split())


def _donde(nombre: str | None, siglas: str | None) -> str:
    nombre, siglas = _texto(nombre), _texto(siglas)
    return siglas if siglas and len(nombre) > LARGO_INSTITUCION else nombre or siglas


def correos(*campos: str | None) -> list[str]:
    """Los correos que parecen correos, en minúscula, sin repetir y en su orden. Pura."""
    salida: list[str] = []
    for c in campos:
        for parte in re.split(r"[\s,;/]+", c or ""):
            parte = parte.strip().lower()
            if re.fullmatch(r"[^@\s]+@[^@\s]+\.[a-z]{2,}", parte) and parte not in salida:
                salida.append(parte)
    return salida


def ficha(p, institucion: str | None = "", siglas: str | None = "", completa: bool = False) -> dict | None:
    """Lo mínimo de una persona activa, con su versión; None si no está vigente, no tiene nombre o ningún teléfono sirve. Quien no
    es de una institución va con su organización y el cargo que tiene en ella. Con `completa` (la de los contactos del teléfono,
    2026-12-21, `servicios/contactos_telefono.py`) van además los nombres, los apellidos y los correos, la institución con su
    nombre entero, y basta un correo para salir. Pura."""
    vigente = p.activo and p.unido_a is None
    numeros = telefonos(p.celular, p.celular2, p.telefono) if vigente else []
    mails = correos(p.email, p.email_alterno) if vigente and completa else []
    if not (numeros or mails) or not _texto(p.nombre):
        return None
    if completa:
        donde = _texto(institucion) or _texto(siglas) or _texto(p.organizacion) or _texto(p.organizacion_siglas)
    else:
        donde = _donde(institucion, siglas) or _donde(p.organizacion, p.organizacion_siglas)
    datos = {"nombre": _texto(p.nombre), "cargo": _texto(p.cargo) or _texto(p.organizacion_cargo), "institucion": donde, "telefonos": numeros}
    if completa:
        datos.update(nombres=_texto(p.nombres), apellidos=_texto(p.apellidos), correos=mails)
        # Todo lo que tiene casilla en los contactos del teléfono (2026-12-21, tarde: «todos los datos posibles»): el
        # tratamiento, el área y la oficina, el anexo, la dirección por partes, las notas, las etiquetas y la foto (su
        # nombre, que cambia con ella). Ni la formación ni el DNI: no tienen casilla, y el DNI es un dato personal.
        datos.update({c: _texto(getattr(p, c, "")) for c in EXTRAS_TEXTO})
        datos["localidad"] = localidad(p)
        datos["notas"] = (getattr(p, "notas", "") or "").strip()
        datos["etiquetas"] = sorted(limpiar_etiquetas(getattr(p, "etiquetas", None) or []), key=str.lower)
        datos["foto"] = foto_de(getattr(p, "foto", ""))
    v = hashlib.sha256(json.dumps(datos, ensure_ascii=False, sort_keys=True).encode()).hexdigest()[:12]
    return {"id": p.id, "v": v, **datos}


# Lo de la ficha completa que va como texto de una línea (ver `ficha`).
EXTRAS_TEXTO = ("tratamiento", "area", "oficina", "anexo", "direccion", "centro_poblado")


def localidad(p) -> str:
    """El lugar de una ficha sin la dirección ni el centro poblado, que van aparte: «Departamento, Provincia, Distrito», o el
    lugar escrito si no tiene ubigeo. Es la ciudad de la dirección del teléfono; lo que vuelve se lee como `lugar`. Pura."""
    from app.servicios.ubigeo import lugar_de

    partes = [_texto(getattr(p, c, "")) for c in ("departamento", "provincia", "distrito")]
    return lugar_de(*partes) if any(partes) else _texto(getattr(p, "lugar", ""))


def foto_de(ruta: str | None) -> str:
    """El nombre de la foto de una ficha («p12-1a2b3c4d»), o vacío: cambia cuando cambia la foto. Pura."""
    return (ruta or "").rsplit("/", 1)[-1].removesuffix(".jpg") if ruta else ""


def huella(fichas: list[dict]) -> str:
    """La de la lista entera: los «id:v» en orden, uno por línea. La app la calcula igual sobre su copia."""
    lineas = "\n".join(f"{f['id']}:{f['v']}" for f in sorted(fichas, key=lambda f: f["id"]))
    return hashlib.sha256(lineas.encode()).hexdigest()


def respuesta(filas: list, ahora: datetime, desde: datetime | None = None, completa: bool = False) -> dict:
    """Lo que recibe la app. `filas`: (persona, nombre de la institución, siglas, fecha en que cambió la institución). Sin `desde`, o con
    uno que no puede ser, va todo. Pura."""
    if desde is not None and desde.tzinfo is None:
        desde = desde.replace(tzinfo=timezone.utc)
    completo = desde is None or desde > ahora
    fichas, cambiadas, bajas = [], [], []
    for p, nombre, siglas, cambio_institucion in filas:
        f = ficha(p, nombre, siglas, completa)
        if f is not None:
            fichas.append(f)
        if completo:
            continue
        fechas = [x for x in (p.actualizado_en, cambio_institucion) if x is not None]
        if not fechas or max(fechas) >= desde - MARGEN:
            cambiadas.append(f) if f is not None else bajas.append(p.id)
    return {"marca": ahora.isoformat(), "completo": completo, "total": len(fichas), "huella": huella(fichas),
            "fichas": fichas if completo else cambiadas, "bajas": bajas}


async def leer(sesion: AsyncSession, desde: datetime | None = None, completa: bool = False) -> dict:
    ahora = (await sesion.execute(select(func.now()))).scalar_one()
    columnas = (Persona.id, Persona.nombre, Persona.cargo, Persona.celular, Persona.celular2, Persona.telefono, Persona.activo,
                Persona.unido_a, Persona.organizacion, Persona.organizacion_siglas, Persona.organizacion_cargo, Persona.actualizado_en,
                Persona.nombres, Persona.apellidos, Persona.email, Persona.email_alterno)
    if completa:
        columnas += (Persona.tratamiento, Persona.area, Persona.oficina, Persona.anexo, Persona.direccion, Persona.centro_poblado,
                     Persona.distrito, Persona.provincia, Persona.departamento, Persona.lugar, Persona.notas, Persona.etiquetas,
                     Persona.foto)
    consulta = (select(*columnas, Institucion.nombre.label("inst_nombre"), Institucion.siglas.label("inst_siglas"),
                       Institucion.actualizado_en.label("inst_cambio"))
                .outerjoin(Institucion, Persona.institucion_id == Institucion.id).order_by(Persona.id))
    return respuesta([(f, f.inst_nombre, f.inst_siglas, f.inst_cambio) for f in (await sesion.execute(consulta)).all()], ahora, desde,
                     completa)
