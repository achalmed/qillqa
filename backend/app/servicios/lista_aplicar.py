"""backend/app/servicios/lista_aplicar.py — revisar y guardar una lista de contactos (2026-12-31).

La regla vivía en las rutas `/api/directorio/lista/*`. Ahora la usan dos: la ventana «Cargar contactos» del Directorio y la
Mesa de Partes, que propone al Directorio a quienes firman y reciben los documentos de un envío («directorio.v1»,
`revisar_lista` y `aplicar_lista`; Edison: «cuando se suba un nuevo documento debemos aprovechar en actualizar el directorio,
el organigrama»). Nada hace commit: lo hace quien llama.

Los ÓRGANOS que nombra un documento (su membrete: «Departamento de…», «Unidad de…») se cotejan con el organigrama de la entidad y
NUNCA lo cambian (Edison: «aquí no cambiamos nada… pero sí una propuesta para su revisión»): lo que no cuadra queda por revisar en
el Directorio (servicios/conocimiento/propuestas_organos.py).
"""
from __future__ import annotations

from collections.abc import Iterable, Mapping

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modelos import Institucion, Persona, Usuario
from app.servicios import cargo_unico
from app.servicios import contactos as svc_contactos
from app.servicios import directorio as svc
from app.servicios import lista_contactos as svc_lista


async def instituciones_para_cruzar(sesion: AsyncSession) -> list[dict]:
    filas = (await sesion.execute(select(Institucion.id, Institucion.nombre, Institucion.siglas, Institucion.activo))).all()
    return [{"id": i, "nombre": n, "siglas": s, "activo": a} for i, n, s, a in filas]


async def dentro_de(sesion: AsyncSession, institucion_id: int | None) -> tuple[Institucion | None, dict[int, dict]]:
    """La entidad desde la que se carga y los órganos que cuelgan de ella, activos. Sin entidad, nada."""
    if institucion_id is None:
        return None, {}
    inst = await sesion.get(Institucion, institucion_id)
    if inst is None:
        raise LookupError("La institución no existe.")
    from app.servicios.conocimiento import almacen

    return inst, {n["id"]: n for n in await almacen.arbol_de(sesion, inst.id) if n.get("activo", True)}


def ficha_de_lista(f: dict, instituciones: list[dict], dentro: dict[int, dict] | None = None,
                    entidad_id: int | None = None) -> tuple[dict, dict | None]:
    """La ficha del contrato del Directorio que sale de una fila de la lista, y su institución si ya está registrada.
    La entidad que no está en el directorio queda como organización de la ficha (no se crean instituciones a ciegas).
    Desde una entidad manda el `organo` (solo si es suyo) y, sin nada que la nombre, la persona queda en la entidad."""
    organo = str(f.get("organo") or "")
    inst = dentro.get(int(organo)) if dentro and organo.isdigit() else None
    if inst is None and dentro and entidad_id and not f.get("institucion") and not f.get("institucion_siglas"):
        inst = dentro.get(entidad_id)
    inst = inst or svc_contactos.institucion_por_nombre(f.get("institucion", ""), instituciones) \
        or svc_contactos.institucion_por_nombre(f.get("institucion_siglas", ""), instituciones)
    d = {c: f.get(c, "") for c in ("tratamiento", "nombres", "apellidos", "cargo", "area", "departamento", "provincia", "distrito",
                                    "direccion", "celular", "celular2", "telefono", "anexo", "email", "email_alterno", "organizacion",
                                    "organizacion_siglas", "organizacion_cargo", "formacion", "dni")}
    if inst is None and f.get("institucion") and not d["organizacion"]:
        d["organizacion"], d["organizacion_siglas"] = f["institucion"][:200], f.get("institucion_siglas", "")
    d = {k: v for k, v in d.items() if v}
    d["nombre"] = f.get("nombre", "")
    d["etiquetas"] = list(f.get("etiquetas") or [])
    d["notas"] = svc_lista.nota_de(f)
    if inst is not None:
        d["institucion_id"] = inst["id"]
    return d, inst


async def armar_de_lista(sesion: AsyncSession, usuario: Usuario, f: dict, instituciones: list[dict], dentro: dict[int, dict] | None = None,
                          entidad_id: int | None = None) -> tuple[dict, dict | None, dict]:
    """(ficha del contrato, institución hallada, ficha ya validada como quedaría). ValueError con el motivo si un dato
    no pasa (un teléfono que no lo es, sin nombre)."""
    d, inst = ficha_de_lista(f, instituciones, dentro, entidad_id)
    p = await svc.crear_persona(sesion, svc.entrada_nueva(dict(d)), usuario, guardar=False)
    return d, inst, svc.resumen_persona(p)


async def analizar(sesion: AsyncSession, usuario: Usuario, leidos: list[dict], dentro: dict[int, dict], entidad_id: int | None) -> list[dict]:
    """Cada ficha ya leída (`lista_contactos.leer_ficha`) como quedaría, con su duplicado en el directorio, lo que cambia en esa
    ficha, quién ocupa ya el cargo y la acción propuesta (crear, actualizar u omitir). No guarda nada."""
    instituciones = await instituciones_para_cruzar(sesion)
    nombre_inst = {i["id"]: i["nombre"] for i in instituciones}
    activas = [svc.resumen_persona(x) for x in (await sesion.execute(select(Persona).where(Persona.activo.is_(True)))).scalars()]
    directorio, enlista = svc_contactos.Indice(activas), svc_contactos.Indice([])
    filas = []
    for i, f in enumerate(leidos):
        item: dict = {"fila": i, "datos": f, "ficha": None, "institucion": None, "institucion_fuera": "", "avisos": [], "problema": "",
                      "duplicado": None, "ocupantes": [], "diferencias": [], "repetido_de": None, "accion": "crear"}
        try:
            _, inst, ficha = await armar_de_lista(sesion, usuario, f, instituciones, dentro, entidad_id)
        except (ValueError, PermissionError) as e:
            item["problema"], item["accion"] = str(e), "omitir"
            item["ficha"] = {"nombre": f.get("nombre", ""), "cargo": f.get("cargo", "")}
            filas.append(item)
            continue
        item["ficha"] = ficha
        if inst is not None:
            item["institucion"] = {"id": inst["id"], "nombre": inst["nombre"]}
        if f.get("organo") and dentro and (inst is None or str(inst["id"]) != f["organo"]):
            item["avisos"].append(f"El órgano {f['organo']} no es de esta entidad: revise dónde queda.")
        if inst is None and f.get("institucion"):
            item["institucion_fuera"] = f["institucion"]
            item["avisos"].append("La entidad no está en el directorio: queda como organización de la ficha.")
        if f.get("departamento") and not ficha.get("ubigeo"):
            item["avisos"].append("El lugar no se reconoce en el catálogo: revise departamento, provincia y distrito.")
        if f.get("por_confirmar"):
            item["avisos"].append("Por confirmar: " + ", ".join(f["por_confirmar"]) + ".")
        hallado = directorio.buscar(ficha)
        if hallado:
            actual = directorio.personas[hallado[0]]
            difs = svc_lista.diferencias(actual, ficha)
            if inst is not None and actual.get("institucion_id") != inst["id"]:
                antes = nombre_inst.get(actual.get("institucion_id"), "")
                difs.insert(0, {"campo": "institucion_id", "rotulo": "Institución", "antes": antes, "despues": inst["nombre"],
                                "tipo": "cambia" if antes else "nuevo"})
            item["duplicado"] = {"persona_id": actual["id"], "nombre": actual.get("nombre", ""), "cargo": actual.get("cargo", ""),
                                 "motivo": svc_contactos.MOTIVO[hallado[1]]}
            item["diferencias"] = difs
            item["accion"] = "actualizar" if difs else "omitir"
        elif (rep := enlista.buscar(ficha)):
            item["repetido_de"], item["accion"] = rep[0], "omitir"
        if not hallado and item["accion"] == "crear" and (ocupan := cargo_unico.ocupantes(ficha, activas)):
            # El cargo ya lo ocupa alguien: la persona elige si es un relevo; de entrada no se guarda.
            item["ocupantes"] = [{"id": x["id"], "nombre": x["nombre"]} for x in ocupan]
            item["accion"] = "omitir"
        enlista.agregar(ficha, i)
        filas.append(item)
    return filas


async def aplicar(sesion: AsyncSession, usuario: Usuario, contactos: Iterable, dentro: dict[int, dict], entidad_id: int | None,
                  etiqueta: str = "", origen: str = "importado") -> dict:
    """Guarda lo confirmado: crea las fichas nuevas y actualiza las que ya estaban. Cada contacto trae `datos`, `accion`,
    `persona_id`, `modo`, `releva` y `otro_puesto`. → {creados, actualizados, omitidos, errores, personas: [{fila, persona_id}]}."""
    res: dict = {"creados": 0, "actualizados": 0, "omitidos": 0, "errores": [], "personas": []}
    extra = svc_contactos.limpiar_etiquetas([etiqueta])
    instituciones = await instituciones_para_cruzar(sesion)
    for fila, c in enumerate(contactos):
        if c.accion == "omitir":
            res["omitidos"] += 1
            continue
        nombre = str(c.datos.get("nombre", ""))[:200]
        try:
            f = svc_lista.leer_ficha(c.datos)
            f["etiquetas"] = svc_contactos.limpiar_etiquetas([*f["etiquetas"], *extra])
            d, inst, ficha = await armar_de_lista(sesion, usuario, f, instituciones, dentro, entidad_id)
            if c.accion == "actualizar" and c.persona_id:
                p = await sesion.get(Persona, c.persona_id)
                if p is None:
                    raise LookupError("La ficha ya no existe.")
                actual = svc.resumen_persona(p)
                camb = svc_lista.cambios(actual, {**ficha, "notas": d["notas"], "etiquetas": d["etiquetas"]}, c.modo)
                if inst is not None and p.institucion_id != inst["id"] and (c.modo == "reemplazar" or not p.institucion_id):
                    camb["institucion_id"] = inst["id"]
                if not camb:
                    res["omitidos"] += 1
                    continue
                await svc.editar_persona(sesion, p.id, svc.entrada_parcial(p, camb), usuario, releva=c.releva, otro_puesto=c.otro_puesto)
                res["actualizados"] += 1
            else:
                p = await svc.crear_persona(sesion, svc.entrada_nueva(dict(d)), usuario, releva=c.releva, otro_puesto=c.otro_puesto)
                p.origen = origen
                res["creados"] += 1
            res["personas"].append({"fila": fila, "persona_id": p.id})
        except (ValueError, PermissionError, LookupError) as e:
            res["errores"].append({"nombre": nombre, "motivo": str(e)})
    return res


# --- los órganos que nombra un documento ---------------------------------------------------------------------------------

def organo_por_nombre(nombre: str, dentro: Mapping[int, Mapping], entidad_id: int) -> dict | None:
    """El órgano de la entidad con ese nombre, por sus palabras (sin tildes, mayúsculas ni partículas); None si no está o si
    dos se llaman igual. Pura."""
    clave = cargo_unico._palabras(nombre)
    if not clave:
        return None
    hallados = [n for n in dentro.values() if n["id"] != entidad_id and cargo_unico._palabras(str(n.get("nombre") or "")) == clave]
    return dict(hallados[0]) if len(hallados) == 1 else None


_TIPO_DE_ORGANO = frozenset().union(*(cargo_unico._palabras(x) for x in (
    "Departamento", "Dirección", "Subdirección", "Gerencia", "Subgerencia", "Oficina", "Unidad", "Área", "Servicio", "Jefatura", "División", "Equipo", "Sección")))


def organo_parecido(nombre: str, dentro: Mapping[int, Mapping], entidad_id: int) -> dict | None:
    """El órgano que más se le parece sin llamarse igual («Oficina de Calidad» y «Unidad de Calidad»): el mismo con otro nombre, o no.
    Solo es una pista para quien revisa. Pura."""
    suyas = cargo_unico._palabras(nombre)
    tema = (suyas - _TIPO_DE_ORGANO) or suyas
    mejor, parte = None, 0.0
    for n in dentro.values():
        otras = cargo_unico._palabras(str(n.get("nombre") or ""))
        otro = (otras - _TIPO_DE_ORGANO) or otras
        if n["id"] == entidad_id or not otro:
            continue
        p = len(tema & otro) / len(tema | otro)
        if p > parte:
            mejor, parte = n, p
    return dict(mejor) if mejor is not None and parte >= 0.6 else None


def organos_nombrados(leidos: Iterable[Mapping], dentro: Mapping[int, Mapping], entidad_id: int) -> list[dict]:
    """Los órganos que nombran las fichas (`area` y, de quien depende, `area_superior`), el superior antes que el suyo, y QUÉ hay que
    revisar de cada uno en el organigrama: `falta` (no está), `parecido` (no está y hay otro que se le parece: `organo`), `lugar` (está,
    dentro de otro) o vacío (nada, o dos se llaman igual y no se elige).
    → [{nombre, superior, que, id, superior_id, organo_id, organo, superior_hoy}], sin repetir. Pura."""
    nombrados: list[dict] = []

    def sumar(nombre: str, superior: str) -> None:
        nombre = " ".join(str(nombre or "").split())[:300]
        if len(nombre) < 5:
            return
        ya = next((x for x in nombrados if cargo_unico._palabras(x["nombre"]) == cargo_unico._palabras(nombre)), None)
        if ya is not None:
            ya["superior"] = ya["superior"] or superior
            return
        nombrados.append({"nombre": nombre, "superior": superior})

    for f in leidos:
        superior = " ".join(str(f.get("area_superior") or "").split())[:300]
        sumar(superior, "")
        sumar(str(f.get("area") or ""), superior)
    return [_por_revisar(x, dentro, entidad_id) for x in nombrados]


def _por_revisar(o: dict, dentro: Mapping[int, Mapping], entidad_id: int) -> dict:
    clave = cargo_unico._palabras(o["nombre"])
    iguales = [n for n in dentro.values() if cargo_unico._palabras(str(n.get("nombre") or "")) == clave]
    superior = organo_por_nombre(o["superior"], dentro, entidad_id) if o["superior"] else None
    r = {**o, "que": "", "id": None, "superior_id": superior["id"] if superior else None, "organo_id": None, "organo": "", "superior_hoy": ""}
    if len(iguales) > 1 or (iguales and iguales[0]["id"] == entidad_id):
        return r
    if not iguales:
        otro = organo_parecido(o["nombre"], dentro, entidad_id)
        return {**r, "que": "parecido" if otro else "falta", "organo_id": otro["id"] if otro else None, "organo": str(otro["nombre"]) if otro else ""}
    esta = iguales[0]
    r |= {"nombre": str(esta["nombre"]), "id": esta["id"]}
    arriba, n = [], esta
    while (n := dentro.get(n.get("parent_id"))) is not None and n["id"] not in arriba:
        arriba.append(n["id"])
    # Un membrete puede saltarse niveles: solo es otro lugar si quien dice el documento no está en ningún punto de arriba.
    if superior and arriba and superior["id"] != esta["id"] and superior["id"] not in arriba:
        r |= {"que": "lugar", "organo_id": esta["id"], "organo": str(esta["nombre"]), "superior_hoy": str(dentro[arriba[0]]["nombre"])}
    return r
