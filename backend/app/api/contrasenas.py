"""Módulo Contraseñas (2026-10-08, Edison: «gestionar los usuarios y contraseñas de todas las
mesas de partes a las que entra el diputado… como un módulo nuevo, similar a Google Contraseñas
o KeePassXC, que permita incluso autocompletar el acceso»).

- La clave va cifrada (servicios/boveda.py) y solo se descifra a pedido: cada «ver», «copiar» o
  «autocompletar» queda en `accesos_credencial` y actualiza `ultimo_uso`.
- `GET /sitio?host=` da las cuentas de un sitio para que la extensión ofrezca autocompletar el
  ingreso en cualquier mesa de partes guardada (extension/).
- `POST /importar` toma el CSV que exportan Google Contraseñas o KeePassXC.
- `/yaml/*` (2026-12-29): el prompt para una IA, la plantilla por llenar, y revisar y subir el YAML
  (servicios/contrasenas_yaml.py).

Permisos: todo el equipo menos el invitado ve, copia, usa, agrega y edita (2026-10-22, Edison: «que la
contraseña se pueda agregar por cualquier usuario»; antes, decisión del 2026-10-08, solo el administrador
agregaba y editaba). Solo el administrador borra, importa el CSV y ve quién usó cada cuenta.

«Solo para mí» (2026-12-29, Edison: «se están registrando mis cuentas personales»): una cuenta con `privada_de` solo
existe para esa persona; para los demás, administradores incluidos, responde 404. Lo que ve la extensión se le enseña al
equipo solo si el sitio ya tiene una cuenta del equipo, salvo que quien ingresó diga otra cosa (`observada_del_equipo`).
"""

import copy
import csv
import io
import re
import uuid
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm.attributes import flag_modified
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import obtener_sesion
from app.modelos import AccesoCredencial, Credencial, Institucion, Usuario
from app.seguridad import usuario_actual
from app.servicios import boveda, contrasenas_yaml
from app.servicios.contrasenas_yaml import host_de, mismo_sitio

router = APIRouter(prefix="/api/contrasenas", tags=["contraseñas"])

ACCIONES = {"ver", "copiar", "autocompletar"}


def no_invitado(usuario: Usuario) -> None:
    if usuario.rol == "invitado":
        raise HTTPException(403, "Las contraseñas no están disponibles para invitados.")


def solo_admin(usuario: Usuario) -> None:
    if usuario.rol != "administrador":
        raise HTTPException(403, "Solo el administrador puede cambiar las contraseñas guardadas.")


# --- quién ve cada cuenta ---------------------------------------------------------------------
def la_ve(c: Credencial, usuario: Usuario | None) -> bool:
    """Las del equipo, todos; una «Solo para mí», su dueño y nadie más. Pura."""
    return c.privada_de is None or (usuario is not None and c.privada_de == usuario.id)


def la_gobierna(c: Credencial, usuario: Usuario) -> bool:
    """Borrarla y ver quién la usó: el administrador o el dueño de una «Solo para mí»."""
    return la_ve(c, usuario) and (usuario.rol == "administrador" or c.privada_de == usuario.id)


def cambia_visibilidad(c: Credencial, usuario: Usuario) -> bool:
    """Quitarle una cuenta al equipo: solo el administrador, su dueño o quien la agregó."""
    return la_ve(c, usuario) and (usuario.rol == "administrador" or usuario.id in (c.privada_de, c.creado_por))


async def _visibles(sesion: AsyncSession, usuario: Usuario | None) -> list[Credencial]:
    """Las que ve esa persona; sin persona, solo las del equipo."""
    return [c for c in (await sesion.execute(select(Credencial).order_by(Credencial.id))).scalars() if la_ve(c, usuario)]


# --- formas de ingreso ------------------------------------------------------------------------
TIPOS = ("DNI", "Correo", "Usuario", "RUC", "Código", "Otro")


def tipo_de(usuario: str) -> str:
    """Tipo probable de un identificador de ingreso. Pura."""
    u = (usuario or "").strip()
    if "@" in u:
        return "Correo"
    if re.fullmatch(r"\d{8}", u):
        return "DNI"
    if re.fullmatch(r"\d{11}", u):
        return "RUC"
    return "Usuario"


def ingresos_de(c: Credencial) -> list[dict]:
    """Las formas de ingreso; una cuenta anterior a la lista se lee de usuario y clave_cifrada."""
    # COPIA PROFUNDA: con una copia superficial los dict interiores eran los mismos que los del
    # JSONB cargado; al editarlos «en sitio» y reasignar, SQLAlchemy comparaba viejo == nuevo y
    # no escribía nada (aceptar una observada o importar sobre una cuenta existente devolvían
    # 200 sin persistir; auditoría 2026-10-10, CT-01).
    lista = copy.deepcopy(list(c.ingresos or []))
    if not lista and (c.usuario or c.clave_cifrada):
        lista = [{"id": "1", "tipo": tipo_de(c.usuario), "usuario": c.usuario, "cifrada": c.clave_cifrada}]
    return lista


def sincronizar(c: Credencial, lista: list[dict]) -> None:
    """Guarda la lista (asignándola: JSONB no ve cambios hechos dentro) y copia la primera."""
    c.ingresos = [dict(i) for i in lista]
    flag_modified(c, "ingresos")
    c.usuario = lista[0]["usuario"][:200] if lista else ""
    c.clave_cifrada = lista[0]["cifrada"] if lista else ""


def nuevo_id() -> str:
    return uuid.uuid4().hex[:8]


def resumen(c: Credencial, institucion: str = "", quien: str = "", usuario: Usuario | None = None) -> dict:
    return {
        "id": c.id, "nombre": c.nombre, "url": c.url, "host": host_de(c.url), "usuario": c.usuario,
        "tiene_clave": any(i.get("cifrada") for i in ingresos_de(c)), "notas": c.notas, "categoria": c.categoria or "",
        "ingresos": [{"id": i["id"], "tipo": i.get("tipo") or tipo_de(i.get("usuario", "")), "usuario": i.get("usuario", ""),
                      "tiene_clave": bool(i.get("cifrada"))} for i in ingresos_de(c)],
        "favorita": bool(c.favorita), "institucion_id": c.institucion_id, "institucion": institucion,
        "actualizado_en": c.actualizado_en.isoformat() if c.actualizado_en else None, "actualizado_por": quien,
        "ultimo_uso": c.ultimo_uso.isoformat() if c.ultimo_uso else None,
        "solo_yo": c.privada_de is not None, "cambia_visibilidad": usuario is not None and cambia_visibilidad(c, usuario),
    }


async def _todas(sesion: AsyncSession, usuario: Usuario | None = None) -> list[dict]:
    filas = (await sesion.execute(
        select(Credencial, Institucion.nombre, Usuario.nombres, Usuario.apellidos)
        .outerjoin(Institucion, Institucion.id == Credencial.institucion_id)
        .outerjoin(Usuario, Usuario.id == Credencial.actualizado_por)
        .order_by(Credencial.favorita.desc(), func.lower(Credencial.nombre))
    )).all()
    return [resumen(c, inst or "", f"{n or ''} {a or ''}".strip(), usuario) for c, inst, n, a in filas if la_ve(c, usuario)]


async def para_sitio(sesion: AsyncSession, url_o_host: str, institucion_ids: list[int] | None = None,
                     usuario: Usuario | None = None) -> list[dict]:
    """Las cuentas de un sitio (o de esas instituciones): la extensión y la ventana de apoyo. Sin `usuario`, las del equipo."""
    ids = institucion_ids or []
    salida = []
    for c in await _visibles(sesion, usuario):
        if (c.institucion_id in ids) or (url_o_host and c.url and mismo_sitio(c.url, url_o_host)):
            salida.append(resumen(c))
    return salida


async def _para_sitio(url_o_host: str, institucion_ids: list[int] | None = None) -> list[dict]:
    from app.db import SesionAsincrona

    async with SesionAsincrona() as sesion:
        return await para_sitio(sesion, url_o_host, institucion_ids)


def _credenciales_v1():
    from tiqsi import Superficie

    return Superficie("credenciales.v1", {"para_sitio": lambda: _para_sitio}, donde="api/contrasenas.py")


# «credenciales.v1»: las cuentas de un sitio, para la mesa de partes de Gestión documental (Qillqasqa Q4c, 2026-10-21).
CREDENCIALES_V1 = _credenciales_v1()


@router.get("")
async def listar(usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> list[dict]:
    no_invitado(usuario)
    return await _todas(sesion, usuario)


@router.get("/sitio")
async def de_un_sitio(host: str, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> list[dict]:
    no_invitado(usuario)
    return await para_sitio(sesion, host, usuario=usuario)


class Ingreso(BaseModel):
    id: str | None = None
    tipo: str = ""
    usuario: str = ""
    # Vacía o None al editar = se conserva la clave guardada de ESA forma de ingreso.
    clave: str | None = None


class DatosCredencial(BaseModel):
    institucion_id: int | None = None
    nombre: str = ""
    url: str = ""
    ingresos: list[Ingreso] = []
    # Clientes de antes de las formas de ingreso: una sola.
    usuario: str = ""
    clave: str | None = None
    notas: str = ""
    categoria: str = ""
    favorita: bool = False
    # Solo al crear; después se cambia con PATCH /{cid}/visibilidad.
    solo_yo: bool = False


def _aplicar(c: Credencial, d: DatosCredencial, usuario: Usuario) -> None:
    url = d.url.strip()
    if url and not url.startswith(("http://", "https://")):
        raise HTTPException(422, "La dirección debe empezar por http:// o https://.")
    c.institucion_id = d.institucion_id
    c.nombre = (d.nombre.strip() or host_de(url))[:200]
    c.url = url[:500]
    c.notas = d.notas.strip()
    c.categoria = d.categoria.strip()[:60]
    c.favorita = d.favorita
    entradas = d.ingresos or ([Ingreso(id=None, usuario=d.usuario, clave=d.clave)] if (d.usuario or d.clave) else [])
    previas = {i["id"]: i for i in ingresos_de(c)}
    if not d.ingresos and previas and (d.usuario or d.clave):
        # Cliente antiguo editando: la primera forma de ingreso conserva su id.
        entradas[0].id = next(iter(previas))
    lista = []
    for e in entradas:
        previa = previas.get(e.id or "")
        if not (e.usuario.strip() or e.clave or (previa and previa.get("cifrada"))):
            continue
        lista.append({
            "id": previa["id"] if previa else nuevo_id(),
            "tipo": (e.tipo.strip() or tipo_de(e.usuario))[:20],
            "usuario": e.usuario.strip()[:200],
            "cifrada": boveda.cifrar(e.clave) if e.clave else (previa or {}).get("cifrada", ""),
        })
    sincronizar(c, lista)
    c.actualizado_por = usuario.id


@router.post("")
async def crear(d: DatosCredencial, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    no_invitado(usuario)
    if not (d.nombre.strip() or d.url.strip()):
        raise HTTPException(422, "Ponga al menos un nombre o la dirección del sitio.")
    c = Credencial(creado_por=usuario.id, privada_de=usuario.id if d.solo_yo else None)
    _aplicar(c, d, usuario)
    sesion.add(c)
    await sesion.commit()
    await sesion.refresh(c)
    return resumen(c, usuario=usuario)


async def _cargar(sesion: AsyncSession, cid: int, usuario: Usuario) -> Credencial:
    c = await sesion.get(Credencial, cid)
    if c is None or not la_ve(c, usuario):
        raise HTTPException(404, "Esa cuenta no existe.")
    return c


@router.put("/{cid}")
async def editar(cid: int, d: DatosCredencial, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    no_invitado(usuario)
    c = await _cargar(sesion, cid, usuario)
    _aplicar(c, d, usuario)
    await sesion.commit()
    # La base recalcula actualizado_en (onupdate): se relee antes de responder (si no, leerlo
    # aquí dispara una consulta fuera de su contexto asíncrono: MissingGreenlet).
    await sesion.refresh(c)
    return resumen(c, usuario=usuario)


@router.delete("/{cid}")
async def borrar(cid: int, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    no_invitado(usuario)
    c = await _cargar(sesion, cid, usuario)
    if not la_gobierna(c, usuario):
        solo_admin(usuario)
    await sesion.delete(c)
    await sesion.commit()
    return {"ok": True}


@router.post("/{cid}/revelar")
async def revelar(
    cid: int, accion: str = "copiar", ingreso: str = "",
    usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    """La clave en claro de una forma de ingreso (la primera si no se dice cuál): ver, copiar o
    autocompletar. Cada vez queda registrada."""
    no_invitado(usuario)
    c = await _cargar(sesion, cid, usuario)
    lista = ingresos_de(c)
    elegido = next((i for i in lista if i["id"] == ingreso), lista[0] if lista else None)
    if elegido is None:
        raise HTTPException(404, "Esa cuenta no tiene formas de ingreso.")
    try:
        clave = boveda.descifrar(elegido.get("cifrada", ""))
    except ValueError as error:
        raise HTTPException(409, str(error))
    sesion.add(AccesoCredencial(credencial_id=c.id, usuario_id=usuario.id, accion=accion if accion in ACCIONES else "copiar"))
    c.ultimo_uso = func.now()
    await sesion.commit()
    return {"clave": clave}


@router.get("/{cid}/accesos")
async def accesos(cid: int, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> list[dict]:
    no_invitado(usuario)
    if not la_gobierna(await _cargar(sesion, cid, usuario), usuario):
        solo_admin(usuario)
    filas = (await sesion.execute(
        select(AccesoCredencial, Usuario.nombres, Usuario.apellidos)
        .join(Usuario, Usuario.id == AccesoCredencial.usuario_id)
        .where(AccesoCredencial.credencial_id == cid).order_by(AccesoCredencial.id.desc()).limit(100)
    )).all()
    return [{"en": a.en.isoformat(), "accion": a.accion, "quien": f"{n} {ap}".strip()} for a, n, ap in filas]


# --- importar ------------------------------------------------------------------------------

# Encabezados de los CSV que exportan Google Contraseñas (name,url,username,password,note) y
# KeePassXC ("Group","Title","Username","Password","URL","Notes",…); también Bitwarden y Firefox.
_COLUMNAS = {
    "nombre": ("name", "title", "nombre"),
    "url": ("url", "login_uri", "sitio", "website"),
    "usuario": ("username", "login_username", "usuario", "user"),
    "clave": ("password", "login_password", "contraseña", "clave"),
    "notas": ("note", "notes", "notas", "comments"),
    "categoria": ("group", "folder", "categoria", "grupo"),
}


def leer_csv(texto: str) -> list[dict]:
    """Filas normalizadas {nombre, url, usuario, clave, notas, categoria}. Pura."""
    lector = csv.DictReader(io.StringIO(texto.lstrip("﻿")))
    campos = {(h or "").strip().lower(): h for h in (lector.fieldnames or [])}
    mapa = {k: next((campos[a] for a in alias if a in campos), None) for k, alias in _COLUMNAS.items()}
    if not mapa["clave"] or not (mapa["usuario"] or mapa["url"]):
        raise ValueError("No es un CSV de contraseñas: faltan las columnas de usuario o URL y de contraseña.")
    filas = []
    for r in lector:
        fila = {k: (r.get(col) or "").strip() if col else "" for k, col in mapa.items()}
        if fila["categoria"].lower() in ("root", "raíz", "raiz"):
            fila["categoria"] = ""
        if fila["clave"] and (fila["usuario"] or fila["url"]):
            filas.append(fila)
    return filas


@router.post("/importar")
async def importar(
    archivo: UploadFile,
    simular: bool = True,
    usuario: Usuario = Depends(usuario_actual),
    sesion: AsyncSession = Depends(obtener_sesion),
) -> dict:
    """Importa un CSV. Con `simular` (por defecto) solo cuenta lo que haría. Un sitio que ya
    existe se ACTUALIZA (su clave si es el mismo usuario; si no, una forma de ingreso más)."""
    solo_admin(usuario)
    try:
        filas = leer_csv((await archivo.read()).decode("utf-8", "replace"))
    except (ValueError, csv.Error) as error:
        raise HTTPException(422, str(error))
    existentes = await _visibles(sesion, None)   # se importa para el equipo: no toca las «Solo para mí»
    creadas = actualizadas = 0
    for f in filas:
        url = f["url"] if f["url"].startswith(("http://", "https://")) else (f"https://{f['url']}" if f["url"] else "")
        # El MISMO sitio es una sola cuenta: el mismo usuario actualiza su clave; otro usuario se
        # suma como otra forma de ingreso.
        sitio = next((c for c in existentes if mismo_sitio(c.url, url)), None) if url else None
        if sitio:
            actualizadas += 1
            if not simular:
                lista = ingresos_de(sitio)
                igual = next((i for i in lista if i.get("usuario") == f["usuario"]), None)
                if igual:
                    igual["cifrada"] = boveda.cifrar(f["clave"])
                else:
                    lista.append({"id": nuevo_id(), "tipo": tipo_de(f["usuario"]), "usuario": f["usuario"][:200], "cifrada": boveda.cifrar(f["clave"])})
                sincronizar(sitio, lista)
                sitio.notas = sitio.notas or f["notas"]
                sitio.actualizado_por = usuario.id
        else:
            creadas += 1
            if not simular:
                c = Credencial(
                    nombre=(f["nombre"] or host_de(url))[:200], url=url[:500], notas=f["notas"],
                    categoria=f["categoria"][:60], actualizado_por=usuario.id, creado_por=usuario.id,
                )
                sincronizar(c, [{"id": nuevo_id(), "tipo": tipo_de(f["usuario"]), "usuario": f["usuario"][:200], "cifrada": boveda.cifrar(f["clave"])}])
                sesion.add(c)
                existentes.append(c)
    if not simular:
        await sesion.commit()
    return {"simulado": simular, "leidas": len(filas), "creadas": creadas, "actualizadas": actualizadas}


# --- subir un YAML, con ayuda de IA o llenando la plantilla (2026-12-29): servicios/contrasenas_yaml.py ---------------

ACCIONES_YAML = ("crear", "agregar", "poner", "reemplazar")


class YamlTexto(BaseModel):
    # Sin tope aquí: el 422 de pydantic devolvería lo pegado, con las claves. Lo pone `contrasenas_yaml.leer`.
    texto: str = ""


class FilaElegida(BaseModel):
    fila: int
    # Lo que la persona vio al revisar: una clave solo se reemplaza si se le avisó que se reemplazaba.
    accion: Literal["crear", "agregar", "poner", "reemplazar"]


class YamlAplicar(YamlTexto):
    elegidas: list[FilaElegida] = Field(default_factory=list, max_length=contrasenas_yaml.MAX_FILAS)


def _en_claro(cifrada: str) -> str | None:
    try:
        return boveda.descifrar(cifrada or "")
    except ValueError:
        return None


async def _para_planear(sesion: AsyncSession, bloquear: bool = False) -> tuple[dict[str, Credencial], list[dict]]:
    # Solo las del equipo: el prompt se pega en una IA y lo subido es para todos.
    consulta = select(Credencial).where(Credencial.privada_de.is_(None)).order_by(Credencial.id)
    filas = {str(c.id): c for c in (await sesion.execute(consulta.with_for_update() if bloquear else consulta)).scalars()}
    return filas, [{"ref": ref, "nombre": c.nombre, "url": c.url, "ingresos": [
        {"id": i["id"], "usuario": i.get("usuario") or "", "clave": _en_claro(i.get("cifrada", ""))} for i in ingresos_de(c)]}
        for ref, c in filas.items()]


def _leer_yaml(texto: str) -> list[dict]:
    try:
        return contrasenas_yaml.leer(texto)
    except ValueError as error:
        raise HTTPException(422, str(error)) from None


@router.get("/yaml/prompt")
async def prompt_yaml(usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """El prompt para la IA, con las cuentas que ya están (sin usuarios ni claves), y la plantilla de lo que falta."""
    solo_admin(usuario)
    cuentas = await _todas(sesion)
    return {"prompt": contrasenas_yaml.prompt(cuentas), "marca": contrasenas_yaml.MARCA_MENSAJES,
            "plantilla": contrasenas_yaml.plantilla(cuentas),
            "sin_clave": sum(1 for c in cuentas for i in c["ingresos"] if not i["tiene_clave"])}


@router.post("/yaml/analizar")
async def analizar_yaml(d: YamlTexto, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Qué haría cada fila con lo guardado. No guarda nada y no devuelve ninguna clave."""
    solo_admin(usuario)
    filas = _leer_yaml(d.texto)
    _, cuentas = await _para_planear(sesion)
    return {"filas": contrasenas_yaml.planear(filas, cuentas)}


@router.post("/yaml/aplicar")
async def aplicar_yaml(d: YamlAplicar, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Guarda las filas elegidas, todas o ninguna. Si lo guardado cambió desde la revisión, 409."""
    solo_admin(usuario)
    filas = _leer_yaml(d.texto)
    elegidas = {e.fila: e.accion for e in d.elegidas}
    if not elegidas or any(n < 0 or n >= len(filas) for n in elegidas):
        raise HTTPException(422, "Elija al menos un acceso de la revisión.")
    orden = sorted(elegidas)
    objetos, cuentas = await _para_planear(sesion, bloquear=True)
    plan = contrasenas_yaml.planear([filas[n] for n in orden], cuentas)
    if any(p["accion"] not in ACCIONES_YAML or (p["accion"] == "reemplazar" and elegidas[n] != "reemplazar")
           for n, p in zip(orden, plan, strict=True)):
        raise HTTPException(409, "Las cuentas cambiaron desde que revisó. Vuelva a revisar.")
    cuenta = dict.fromkeys(ACCIONES_YAML, 0)
    for n, p in zip(orden, plan, strict=True):
        f = filas[n]
        cifrada = boveda.cifrar(f["clave"])
        nuevo = {"id": nuevo_id(), "tipo": tipo_de(f["usuario"]), "usuario": f["usuario"][:200], "cifrada": cifrada}
        if p["accion"] == "crear":
            c = objetos[p["ref"]] = Credencial(nombre=p["nombre"][:200], url=p["url"][:500], notas="", categoria="", creado_por=usuario.id)
            sincronizar(c, [nuevo])
            sesion.add(c)
        else:
            c = objetos[p["ref"]]
            lista = ingresos_de(c)
            if p["accion"] == "agregar":
                lista.append(nuevo)
            else:
                next(i for i in lista if i["id"] == p["ingreso"])["cifrada"] = cifrada
            sincronizar(c, lista)
        # Lo demás solo llena lo que está vacío.
        c.url = c.url or p["url"][:500]
        c.notas = c.notas or f["notas"]
        c.categoria = c.categoria or f["categoria"][:60]
        c.actualizado_por = usuario.id
        cuenta[p["accion"]] += 1
    await sesion.commit()
    return cuenta


@router.patch("/{cid}/favorita")
async def marcar_favorita(cid: int, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    no_invitado(usuario)
    c = await _cargar(sesion, cid, usuario)
    c.favorita = not c.favorita
    await sesion.commit()
    return {"favorita": c.favorita}


class Visibilidad(BaseModel):
    solo_yo: bool


@router.patch("/{cid}/visibilidad")
async def cambiar_visibilidad(cid: int, d: Visibilidad, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """«Solo para mí» o de todo el equipo."""
    no_invitado(usuario)
    c = await _cargar(sesion, cid, usuario)
    if not cambia_visibilidad(c, usuario):
        raise HTTPException(403, "Solo quien agregó la cuenta o el administrador puede ocultarla.")
    c.privada_de = usuario.id if d.solo_yo else None
    await sesion.commit()
    return {"solo_yo": d.solo_yo}


@router.get("/categorias/todas")
async def categorias(usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> list[str]:
    no_invitado(usuario)
    return sorted({c.categoria for c in await _visibles(sesion, usuario) if c.categoria})



# --- Observado por la extensión (2026-10-10) --------------------------------------------------
# Edison: «identificar cambios de contraseña o creación de cuentas en mesas de partes para
# actualizar nuestra base». La extensión manda lo que vio al enviar un formulario con clave;
# aquí se compara con lo guardado y, si es nuevo o distinto, queda PENDIENTE de aprobación en
# Contraseñas (nunca se cambia una clave sola). Vive en ajustes.contrasenas_observadas.
import uuid as _uuid
from datetime import datetime as _dt, timezone as _tz

from app.modelos import Ajuste
from app.servicios import boveda as _boveda

_CLAVE_OBS = "contrasenas_observadas"


class Observacion(BaseModel):
    host: str = Field(max_length=200)
    url: str = Field(default="", max_length=500)
    usuario: str = Field(default="", max_length=200)
    clave: str = Field(max_length=500)


async def _observadas(sesion: AsyncSession) -> tuple[Ajuste, list]:
    fila = await sesion.get(Ajuste, {"despacho_id": 1, "clave": _CLAVE_OBS})
    if fila is None:
        fila = Ajuste(despacho_id=1, clave=_CLAVE_OBS, valor={"lista": []})
        sesion.add(fila)
        await sesion.flush()
    # Copia profunda por la misma razón que `ingresos_de` (CT-01).
    return fila, copy.deepcopy(list((fila.valor or {}).get("lista") or []))


def es_de(o: dict, usuario: Usuario) -> bool:
    """Quién ingresó. Las de antes del 2026-12-29 solo guardaron el nombre."""
    return o["visto_por_id"] == usuario.id if o.get("visto_por_id") else o.get("visto_por") == usuario.nombre_completo


def observada_del_equipo(o: dict, urls_equipo: list[str]) -> bool:
    """La ve el equipo: lo que eligió quien ingresó o, si no eligió, si el sitio ya tiene una cuenta del equipo. Pura."""
    if o.get("equipo") is not None:
        return bool(o["equipo"])
    return any(mismo_sitio(u, o["host"]) for u in urls_equipo)


async def _urls_equipo(sesion: AsyncSession) -> list[str]:
    return [c.url for c in await _visibles(sesion, None) if c.url]


def _pendiente(lista: list, oid: str, usuario: Usuario, urls_equipo: list[str]) -> dict:
    o = next((x for x in lista if x["id"] == oid and x["estado"] == "pendiente"), None)
    if o is None or not (es_de(o, usuario) or observada_del_equipo(o, urls_equipo)):
        raise HTTPException(404, "Esa observación ya no está pendiente.")
    return o


@router.post("/observadas")
async def observar(d: Observacion, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """La extensión vio un ingreso con clave en `host`. Si coincide con lo guardado, nada; si es
    una cuenta nueva o una clave distinta, queda pendiente para que el administrador la apruebe."""
    if usuario.rol == "invitado" or not d.clave.strip():
        return {"estado": "ignorado"}
    host = host_de(d.url or d.host) or d.host.lower()
    # Solo contra lo que esa persona ve: «igual» delataría la clave de una cuenta ajena «Solo para mí».
    for c in await _visibles(sesion, usuario):
        if c.url and mismo_sitio(c.url, host):
            for ing in ingresos_de(c):
                if (ing.get("usuario") or "").strip().lower() == d.usuario.strip().lower():
                    try:
                        if _boveda.descifrar(ing.get("cifrada") or "") == d.clave:
                            return {"estado": "igual"}
                    except Exception:  # noqa: BLE001
                        pass
                    break
    fila, lista = await _observadas(sesion)
    # Una observación igual (host + usuario + clave) no se repite entre las que esa persona ve.
    urls = await _urls_equipo(sesion)
    for o in lista:
        if (es_de(o, usuario) or observada_del_equipo(o, urls)) and o["host"] == host and o["usuario"] == d.usuario.strip() and o["estado"] == "pendiente":
            try:
                if _boveda.descifrar(o["clave"]) == d.clave:
                    return {"estado": "pendiente"}
            except Exception:  # noqa: BLE001
                pass
    lista.append({
        "id": _uuid.uuid4().hex[:12], "host": host, "url": d.url[:500], "usuario": d.usuario.strip(),
        "clave": _boveda.cifrar(d.clave), "visto_por": usuario.nombre_completo, "visto_por_id": usuario.id,
        "en": _dt.now(_tz.utc).isoformat(timespec="minutes"), "estado": "pendiente",
    })
    fila.valor = {"lista": lista[-100:]}
    flag_modified(fila, "valor")
    await sesion.commit()
    return {"estado": "pendiente"}


@router.get("/observadas")
async def listar_observadas(usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> list[dict]:
    if usuario.rol == "invitado":
        return []
    _, lista = await _observadas(sesion)
    urls = await _urls_equipo(sesion)
    salida = []
    for o in lista:
        mia, equipo = es_de(o, usuario), observada_del_equipo(o, urls)
        if o.get("estado") == "pendiente" and (mia or equipo):
            salida.append({**{k: o.get(k, "") for k in ("id", "host", "url", "usuario", "visto_por", "en", "estado")}, "mia": mia, "equipo": equipo})
    return salida


class VisibilidadObservada(BaseModel):
    equipo: bool


@router.patch("/observadas/{oid}/visibilidad")
async def visibilidad_observada(oid: str, d: VisibilidadObservada, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Mostrar al equipo u ocultar un ingreso visto: lo decide quien ingresó."""
    no_invitado(usuario)
    fila, lista = await _observadas(sesion)
    o = _pendiente(lista, oid, usuario, await _urls_equipo(sesion))
    if not es_de(o, usuario):
        raise HTTPException(403, "Solo quien ingresó decide quién lo ve.")
    o["equipo"] = d.equipo
    fila.valor = {"lista": lista}
    flag_modified(fila, "valor")
    await sesion.commit()
    return {"equipo": d.equipo}


@router.post("/observadas/{oid}/aceptar")
async def aceptar_observada(oid: str, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Guarda la clave observada: actualiza la forma de ingreso de la cuenta de ese sitio y
    usuario, o crea la cuenta si no existía. Un ingreso que solo ve quien entró se guarda «Solo para mí»."""
    no_invitado(usuario)
    fila, lista = await _observadas(sesion)
    urls = await _urls_equipo(sesion)
    o = _pendiente(lista, oid, usuario, urls)
    dueno = None if observada_del_equipo(o, urls) else usuario.id
    clave = _boveda.descifrar(o["clave"])
    destino = None
    for c in await _visibles(sesion, usuario):
        if c.privada_de == dueno and c.url and mismo_sitio(c.url, o["host"]):
            destino = c
            break
    if destino is None:
        destino = Credencial(nombre=o["host"], url=o["url"] or f"https://{o['host']}", actualizado_por=usuario.id, creado_por=usuario.id, privada_de=dueno)
        sincronizar(destino, [{"id": nuevo_id(), "tipo": tipo_de(o["usuario"]), "usuario": o["usuario"], "cifrada": _boveda.cifrar(clave)}])
        sesion.add(destino)
        await sesion.flush()
    else:
        ingresos = ingresos_de(destino)
        mio = next((i for i in ingresos if (i.get("usuario") or "").strip().lower() == o["usuario"].lower()), None)
        if mio is None:
            ingresos.append({"id": nuevo_id(), "tipo": tipo_de(o["usuario"]), "usuario": o["usuario"],
                             "cifrada": _boveda.cifrar(clave)})
        else:
            mio["cifrada"] = _boveda.cifrar(clave)
        sincronizar(destino, ingresos)
        destino.actualizado_por = usuario.id
    o["estado"] = "aceptada"
    fila.valor = {"lista": lista}
    flag_modified(fila, "valor")
    await sesion.commit()
    return {"ok": True, "id": destino.id}


@router.post("/observadas/{oid}/descartar")
async def descartar_observada(oid: str, usuario: Usuario = Depends(usuario_actual), sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    no_invitado(usuario)
    fila, lista = await _observadas(sesion)
    _pendiente(lista, oid, usuario, await _urls_equipo(sesion))["estado"] = "descartada"
    fila.valor = {"lista": lista}
    flag_modified(fila, "valor")
    await sesion.commit()
    return {"ok": True}
