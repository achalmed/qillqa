"""backend/app/servicios/directorio_contrato.py — «directorio.v1»: lo que el Directorio de Qillqa ofrece a la Mesa de Partes (proyecto Punku P1a; fase 10.2b, 2026-10-20).

Punku ya no lee las tablas `personas` ni `instituciones`: pide lo que necesita por aquí, cada función con su propia
sesión de la base documental.

- `para_cruzar()`: las instituciones (id, nombre, siglas, parent_id; la entidad superior desde el 2026-11-12, para no confundir homónimos) y las personas (id, nombre, institución, cargo) ACTIVAS, para
  cruzar el membrete y la firma de un documento recibido (`servicios/entradas.cruzar_remitente`);
- `fichas(personas, instituciones)`: la ficha de cada persona (`directorio.resumen_persona`) y de cada institución
  {id, nombre, siglas, ruc, activo}, por id; lo que ya no existe no aparece. Una persona unida a otra se responde, bajo
  su número, con la ficha de la que quedó (su `id` es el de esa; 2026-11-12, servicios/unidas.py);
- `institucion_por_ruc(ruc)`: la institución con ese RUC, o None; si dos lo tienen (unir instituciones copia el RUC a la
  que queda y la unida lo conserva), la activa y, entre iguales, la de número menor (2026-11-12);
- `coincidencias(remitente, persona_id, institucion_id)`: lo que se propone llevar al directorio desde el remitente de
  la mesa virtual y lo que ya hay (la regla de duplicados de `servicios/contactos.py`);
- `llevar(...)`: vincula a la ficha que ya existe (rellenando solo lo vacío) o la crea, con su bitácora; hace commit;
- `destinos(campos)`: los destinatarios escritos en un documento (nombre, cargo, institución) con su institución y su
  mesa de partes (`servicios/mesas_partes.py`); lo pide Gestión documental (Qillqasqa Q3b, 2026-10-21).

Y para Gestión documental, que ya no lee las tablas del directorio (Qillqasqa Q4c, 2026-10-21):

- `instituciones()`: todas, {id, nombre, siglas, parent_id, activo, tipo, sector, nivel_gobierno, departamento,
  provincia, distrito}, en el orden de la base (el ámbito interno o
  externo de un documento, la institución destino con un solo formato);
- `institucion_por_texto(texto)`: la activa cuyas siglas o nombre son ese texto (sin mayúsculas ni tildes, como `buscar`:
  «Municipalidad de Ayacucho» halla «Municipalidad De Ayacucho» y «MINSA» halla «Minsa»; 2026-11-12), o None;
- `buscar(palabra, limite)`: las instituciones y las personas activas cuyo nombre (o siglas) contiene la palabra, sin
  tildes ni mayúsculas (lo citable en un texto);
- `personas_por_nombre(nombres)`: las personas activas con esos nombres normalizados, con su institución (verificar
  destinatarios y copias antes de numerar);
- `diputados()`: los nombres de las personas ACTIVAS que tienen cargo de diputado (autor y adherentes de un proyecto de
  ley; sin las fichas unidas a otra ni las dadas de baja, 2026-11-12);
- `contactos(usuario_id)`: los contactos activos con su organización (nombre, siglas, cargo), su institución, su
  provincia y distrito, sus etiquetas y si la cuenta los tiene como favoritos o destacados (la matriz de seguimiento,
  2026-10-30).

Y para el motor de órdenes del chat (Rimay, 2026-11-10), la búsqueda de la pantalla de Contactos, sin sus tablas:

- `buscar_personas(q, limite)`: las personas activas que casan con TODAS las palabras de `q` (sin tildes ni mayúsculas)
  en el nombre, el cargo, los correos, los teléfonos, el área, la oficina, el lugar, la organización o la institución;
  cada una, su ficha (`directorio.resumen_persona`) más `institucion_nombre` e `institucion_siglas`. Con menos de dos
  caracteres no busca: lista vacía;
- `buscar_instituciones(q, limite)`: las instituciones activas que casan por nombre, siglas, región o RUC (primero las
  siglas que empiezan por lo escrito), con su ficha completa (`directorio.resumen_inst`: mesa de partes, horario,
  correo, teléfono, dirección, lugar);
- `institucion(institucion_id)`: el resumen de una, su ficha completa más `matriz` (de quién depende), `personas` (las
  activas: id, nombre, cargo, área, hasta `PERSONAS_DEL_RESUMEN`) y `total_personas`; None si no existe;
- `personas_de(institucion_id, limite=200, desde=0)` (2026-11-12): TODAS las personas activas de una institución, por
  nombre y por páginas (hasta `LIMITE_PERSONAS_DE` por vez), cada una con su ficha de contacto: {total, personas}; None
  si la institución no existe. Para lo que el resumen de 30 no alcanza (los cargos directivos de una municipalidad).

Y lo que un documento recibido enseña del Directorio (2026-12-31, la Mesa de Partes):

- `revisar_lista(contactos, institucion_id, usuario_id)`: las personas de un documento, cada una como quedaría (ya está, qué
  cambia, a quién relevaría, nueva), y los órganos de su membrete con lo que habría que revisar en el organigrama. No escribe;
- `aplicar_lista(contactos, institucion_id, organos, fuente, usuario_id)`: guarda lo que la persona marcó, con el documento
  como fuente. Los órganos NO cambian el organigrama: quedan por revisar en las novedades del Directorio. Hace commit.

Y el reconocedor único del destinatario (auditoría de integraciones, pendiente 2; 2026-11-12):

- `reconocer(nombre, institucion, persona_id=None, institucion_id=None)`: la persona y la institución del Directorio a
  las que se dirige un documento, con el criterio del Directorio y no uno por pantalla. Primero el número que el
  documento guardó al elegirla (quien llama ya comprobó que el texto sigue siendo el que se eligió; una persona unida a
  otra da la que quedó, una institución inactiva no vale); si no, la persona por su nombre como conjunto de palabras
  (`contactos.clave_nombre`, solo si es UNA) y la institución por nombre o siglas (`contactos.institucion_por_nombre`) o,
  sin ella, la de la persona. → {persona, institucion, motivo: {persona, institucion}} con `motivo` «elegida»,
  «nombre» o «persona» (o None).

Y las escrituras del chat (2026-11-12), con la misma validación que la web (la lógica de las rutas vive en
`servicios/directorio.py`):

- `crear_persona(datos, usuario_id, simular=False)`: agrega una persona (los campos de `PersonaEntrada` salvo `activo`);
  no crea un duplicado (mismo celular, correo o nombre) → {persona, simulado};
- `editar_persona(persona_id, cambios, usuario_id, simular=False)`: cambia SOLO los campos de `cambios` (la web
  reemplaza la ficha entera; el chat no) → {persona, cambiados, simulado}.
  Rechazan con `ValueError`, `PermissionError` (`directorio.CampoDeCuenta` para lo que dicta una cuenta) o `LookupError`,
  con texto en español para la persona; `simular` valida y responde cómo quedaría sin escribir (la confirmación en dos
  pasos del chat).

Las tres de búsqueda devuelven teléfonos y correos, como la pantalla: quien las llama decide dónde los muestra (en un tema público
del chat no van los celulares personales; esa regla es del motor, no del Directorio).
"""
from __future__ import annotations

from sqlalchemy import or_, select

from app.servicios.contratos_plataforma import Superficie


def _ficha_institucion(i) -> dict:
    # Con cómo se le escribe (2026-11-14, «Compartir» una respuesta desde la Mesa de Partes): su correo y teléfono, y su
    # mesa de partes virtual con su correo, para devolverle lo que respondieron a su pedido.
    return {"id": i.id, "nombre": i.nombre, "siglas": i.siglas or "", "ruc": i.ruc or "", "activo": bool(i.activo),
            "email": i.email or "", "telefono": i.telefono or "", "url_mesa_partes": i.url_mesa_partes or "",
            "email_mesa_partes": i.email_mesa_partes or ""}


async def _para_cruzar() -> tuple[list[tuple], list[tuple]]:
    from app.db import SesionAsincrona
    from app.modelos import Institucion, Persona

    async with SesionAsincrona() as sesion:
        insts = [(i.id, i.nombre, i.siglas or "", i.parent_id) for i in (await sesion.execute(
            select(Institucion).where(Institucion.activo.is_(True)))).scalars()]
        personas = [(p.id, p.nombre, p.institucion_id, p.cargo or "") for p in (await sesion.execute(
            select(Persona).where(Persona.activo.is_(True)))).scalars()]
    return insts, personas


async def _fichas(personas=(), instituciones=()) -> dict:
    from app.db import SesionAsincrona
    from app.modelos import Institucion, Persona
    from app.servicios.directorio import resumen_persona

    pids = {int(x) for x in personas or () if x}
    iids = {int(x) for x in instituciones or () if x}
    salida: dict = {"personas": {}, "instituciones": {}}
    async with SesionAsincrona() as sesion:
        if pids:
            from app.servicios import unidas

            vigente = unidas.vigentes(await unidas.unido_de_personas(sesion, pids), pids)
            por_id = {p.id: p for p in (await sesion.execute(select(Persona).where(Persona.id.in_(set(vigente.values()))))).scalars()}
            salida["personas"] = {i: resumen_persona(por_id[v]) for i, v in vigente.items() if v in por_id}
        if iids:
            salida["instituciones"] = {i.id: _ficha_institucion(i) for i in (await sesion.execute(
                select(Institucion).where(Institucion.id.in_(iids)))).scalars()}
    return salida


def consulta_por_ruc(ruc: str, columnas=None):
    """Las instituciones con ese RUC, la activa primero y después la de número menor: tras unir dos, las dos tienen el
    RUC (la que queda lo recibe, la unida lo conserva) y `.first()` sin orden podía devolver la unida."""
    from app.modelos import Institucion

    return (select(*(columnas or (Institucion,))).where(Institucion.ruc == ruc, Institucion.ruc != "")
            .order_by(Institucion.activo.desc(), Institucion.id))


async def _institucion_por_ruc(ruc: str) -> int | None:
    from app.db import SesionAsincrona
    from app.modelos import Institucion

    if not str(ruc or "").strip():
        return None
    async with SesionAsincrona() as sesion:
        return (await sesion.execute(consulta_por_ruc(ruc, (Institucion.id,)))).scalars().first()


async def _coincidencias_en(sesion, remitente: dict, persona_id: int | None, institucion_id: int | None) -> dict:
    from app.modelos import Institucion, Persona
    from app.servicios import contactos as svc_contactos
    from app.servicios import directorio as svc_directorio

    propuesta = svc_contactos.propuesta_remitente(remitente)
    personas = [svc_directorio.resumen_persona(p) for p in (await sesion.execute(select(Persona).where(Persona.activo.is_(True)))).scalars()]
    coincide_persona = None
    if propuesta["persona"]:
        hallado = svc_contactos.Indice(personas).buscar(propuesta["persona"])
        if hallado:
            p = next(x for x in personas if x["id"] == hallado[0])
            coincide_persona = {"id": p["id"], "nombre": p["nombre"], "cargo": p["cargo"], "celular": p["celular"],
                                "email": p["email"], "motivo": svc_contactos.MOTIVO[hallado[1]]}
    coincide_inst = None
    if propuesta["institucion"]:
        ruc = propuesta["institucion"]["ruc"]
        inst = (await sesion.execute(consulta_por_ruc(ruc))).scalars().first() if ruc else None
        motivo = "mismo RUC"
        if inst is None:
            filas = (await sesion.execute(select(Institucion.id, Institucion.nombre, Institucion.siglas, Institucion.activo))).all()
            elegida = svc_contactos.institucion_por_nombre(propuesta["institucion"]["nombre"],
                                                          [{"id": i, "nombre": n, "siglas": s, "activo": a} for i, n, s, a in filas])
            inst = await sesion.get(Institucion, elegida["id"]) if elegida else None
            motivo = "mismo nombre"
        if inst is not None:
            coincide_inst = {"id": inst.id, "nombre": inst.nombre, "siglas": inst.siglas, "motivo": motivo}
    vinc_p = await sesion.get(Persona, persona_id) if persona_id else None
    vinc_i = await sesion.get(Institucion, institucion_id) if institucion_id else None
    return {
        "propuesta": propuesta,
        "coincide": {"persona": coincide_persona, "institucion": coincide_inst},
        "vinculado": {
            "persona": {"id": vinc_p.id, "nombre": vinc_p.nombre, "cargo": vinc_p.cargo} if vinc_p else None,
            "institucion": {"id": vinc_i.id, "nombre": vinc_i.nombre, "siglas": vinc_i.siglas} if vinc_i else None,
        },
    }


def _de_la_mesa_virtual(expediente: str) -> bool:
    return str(expediente or "").upper().startswith("MPV")


def _origen_del_contacto(expediente: str) -> str:
    """La nota del contacto nuevo: de la mesa de partes virtual o del remitente de un recibido (2026-11-15: también se crea al
    registrar, con los datos del documento) (pura)."""
    if _de_la_mesa_virtual(expediente):
        return f"Llegó por la mesa de partes virtual ({expediente})."
    return f"Remitente de {expediente}." if expediente else "Remitente de un documento recibido."


async def _coincidencias(remitente: dict, persona_id: int | None = None, institucion_id: int | None = None) -> dict:
    from app.db import SesionAsincrona

    async with SesionAsincrona() as sesion:
        return await _coincidencias_en(sesion, remitente, persona_id, institucion_id)


async def _llevar(remitente: dict, expediente: str, persona: str, persona_id: int | None, institucion: str,
                  institucion_id: int | None, usuario_id: int, vinculado_persona: int | None = None,
                  vinculado_institucion: int | None = None) -> dict:
    """→ {persona_id, institucion_id, hecho}. LookupError si lo elegido para vincular no existe; ValueError si no se
    eligió nada. Su propia sesión y su commit (la bitácora va en la misma transacción)."""
    from app.db import SesionAsincrona
    from app.modelos import Institucion, Persona, Usuario
    from app.servicios import cuentas
    from app.servicios.eventos_bandeja import anotar_bitacora
    from app.servicios import contactos as svc_contactos
    from app.servicios import directorio as svc_directorio

    async with SesionAsincrona() as sesion:
        propuesta = (await _coincidencias_en(sesion, remitente, vinculado_persona, vinculado_institucion))["propuesta"]
        hecho: list[str] = []
        inst = None
        if institucion == "vincular" and institucion_id:
            inst = await sesion.get(Institucion, institucion_id)
            if inst is None:
                raise LookupError("La institución no existe.")
            pi = propuesta["institucion"] or {}
            for campo in ("ruc", "email", "telefono", "direccion"):
                if pi.get(campo) and not (getattr(inst, campo) or "").strip():
                    setattr(inst, campo, pi[campo])
            hecho.append(f"vinculado a «{inst.nombre}»")
        elif institucion == "crear" and propuesta["institucion"]:
            pi = propuesta["institucion"]
            inst = Institucion(origen="mesa_virtual", tipo="empresa" if pi["ruc"].startswith("20") else "otro", **pi)
            sesion.add(inst)
            await sesion.flush()
            hecho.append(f"institución «{inst.nombre}» creada")
        p = None
        if persona == "vincular" and persona_id:
            p = await sesion.get(Persona, persona_id)
            if p is None:
                raise LookupError("La persona no existe.")
            cuenta = (await sesion.execute(select(Usuario).where(Usuario.persona_id == p.id, Usuario.rol != "invitado"))).scalars().first()
            protegidos = set(cuentas.dictado_por_cuenta(cuenta)) if cuenta is not None else set()
            pp = propuesta["persona"] or {}
            cambios = svc_contactos.fusionar(svc_directorio.resumen_persona(p), {k: pp.get(k, "") for k in ("cargo", "celular", "email")}, protegidos)
            cambios.pop("etiquetas", None)
            for k, v in cambios.items():
                setattr(p, k, v)
            if inst is not None and not p.institucion_id:
                p.institucion_id = inst.id
            hecho.append(f"vinculado a «{p.nombre}»")
        elif persona == "crear" and propuesta["persona"]:
            pp = propuesta["persona"]
            p = Persona(origen="mesa_virtual", nombre=pp["nombre"], cargo=pp["cargo"], celular=pp["celular"], email=pp["email"],
                        etiquetas=pp["etiquetas"], institucion_id=inst.id if inst is not None else None,
                        notas=_origen_del_contacto(expediente))
            # Un cargo, una persona: si ya lo ocupa alguien, ValueError que dice quién y dónde se hace el relevo.
            await svc_directorio.revisar_cargo(sesion, svc_directorio.resumen_persona(p))
            sesion.add(p)
            await sesion.flush()
            hecho.append(f"contacto «{p.nombre}» creado")
        if not hecho:
            raise ValueError("Elija vincular o crear la persona o la institución.")
        usuario = await sesion.get(Usuario, usuario_id)
        await anotar_bitacora(sesion, usuario, "directorio",
                              (f"Mesa virtual {expediente}: " if _de_la_mesa_virtual(expediente) else f"Mesa de Partes, {expediente}: ") + "; ".join(hecho))
        await sesion.commit()
        return {"persona_id": p.id if p is not None else None, "institucion_id": inst.id if inst is not None else None, "hecho": hecho}


CAMPOS_SINCRONIA = ("cargo", "organizacion_cargo", "celular", "email", "area")


async def _actualizar_persona(persona_id: int, cambios: dict, usuario_id: int, motivo: str) -> dict:
    """Pone al día la ficha de una persona con lo que dice un documento recibido (2026-11-08, Edison: «los datos del
    remitente deben sincronizar con el Directorio»). Solo `cargo` (en la institución), `organizacion_cargo` (en la
    organización: junta, sindicato, frente), `celular`, `email` y `area`; lo que dicta una cuenta de
    Qillqa no se toca y vuelve en `protegidos`. Bitácora en la misma transacción. → {persona: ficha, cambiados, protegidos}.
    LookupError si la persona no existe; `directorio.CargoOcupado` (ValueError) si el cargo nuevo ya lo ocupa otra."""
    from app.db import SesionAsincrona
    from app.modelos import Persona, Usuario
    from app.servicios import cargo_unico, cuentas
    from app.servicios import directorio as svc_directorio
    from app.servicios.eventos_bandeja import anotar_bitacora

    async with SesionAsincrona() as sesion:
        p = await sesion.get(Persona, persona_id)
        if p is None:
            raise LookupError("La persona no existe en el directorio.")
        cuenta = (await sesion.execute(select(Usuario).where(Usuario.persona_id == p.id, Usuario.rol != "invitado"))).scalars().first()
        protegidos = set(cuentas.dictado_por_cuenta(cuenta)) if cuenta is not None else set()
        cambiados, rechazados = [], []
        antes = svc_directorio.resumen_persona(p)
        for campo in CAMPOS_SINCRONIA:
            if campo not in cambios:
                continue
            valor = str(cambios[campo] or "").strip()[:200]
            if campo in protegidos:
                rechazados.append(campo)
            elif valor and valor != (getattr(p, campo) or ""):
                setattr(p, campo, valor)
                cambiados.append(campo)
        if cambiados:
            despues = svc_directorio.resumen_persona(p)
            if cargo_unico.puesto(despues) != cargo_unico.puesto(antes):
                await svc_directorio.revisar_cargo(sesion, despues, sin=p.id)
            usuario = await sesion.get(Usuario, usuario_id)
            await anotar_bitacora(sesion, usuario, "directorio", f"{motivo}: {', '.join(cambiados)} de «{p.nombre}» puestos al día")
            await sesion.commit()
        return {"persona": svc_directorio.resumen_persona(p), "cambiados": cambiados, "protegidos": rechazados}


async def _usuario_que_escribe(sesion, usuario_id: int):
    from app.modelos import Usuario
    from app.servicios import directorio as svc_directorio

    usuario = await sesion.get(Usuario, usuario_id) if usuario_id else None
    if usuario is None or not getattr(usuario, "activo", True):
        raise PermissionError("Su cuenta no está activa en Qillqa.")
    svc_directorio.sin_invitado(usuario)
    return usuario


async def _institucion_vigente(sesion, institucion_id) -> None:
    from app.modelos import Institucion

    if institucion_id is None:
        return
    inst = await sesion.get(Institucion, institucion_id)
    if inst is None or not inst.activo:
        raise ValueError(f"La institución n.º {institucion_id} no existe o está inactiva en el directorio.")


async def _crear_persona(datos: dict, usuario_id: int, simular: bool = False) -> dict:
    """Agrega una persona al Directorio desde el chat (2026-11-12), con la validación de la web (`directorio.crear_persona`:
    el nombre por nombres y apellidos, los teléfonos, el lugar por ubigeo, el cargo sin lugar, las etiquetas) y su
    bitácora; hace commit. `datos`: los campos de `PersonaEntrada` salvo `activo`. Con `simular`, valida y responde la
    ficha que quedaría (sin número), sin escribir. A diferencia de la web, que solo avisa, aquí NO crea un duplicado
    (mismo celular, correo o nombre: la regla de `contactos.Indice`). → {persona: ficha, simulado}.
    ValueError (falta el nombre, un teléfono que no lo es, un campo que no se escribe por aquí, la institución que no
    existe, o ya está en el directorio); PermissionError (la cuenta de invitado o una que no está activa)."""
    from app.db import SesionAsincrona
    from app.servicios import directorio as svc_directorio

    entrada = svc_directorio.entrada_nueva(datos)
    async with SesionAsincrona() as sesion:
        usuario = await _usuario_que_escribe(sesion, usuario_id)
        await _institucion_vigente(sesion, entrada.institucion_id)
        p = await svc_directorio.crear_persona(sesion, entrada, usuario, guardar=False)
        otra = await svc_directorio.posible_duplicado(sesion, svc_directorio.resumen_persona(p))
        if otra is not None:
            raise ValueError(f"Ya está en el directorio: «{otra['nombre']}» (n.º {otra['id']}, {otra['motivo']}). "
                             "Para ponerla al día, edite esa ficha; si es otra persona, agréguela desde Contactos en la web.")
        if simular:
            await svc_directorio.revisar_cargo(sesion, svc_directorio.resumen_persona(p))
            return {"persona": svc_directorio.resumen_persona(p), "simulado": True}
        await svc_directorio.guardar_persona_nueva(sesion, p, usuario)
        await sesion.commit()
        return {"persona": svc_directorio.resumen_persona(p), "simulado": False}


async def _editar_persona(persona_id: int, cambios: dict, usuario_id: int, simular: bool = False) -> dict:
    """Cambia SOLO los campos de `cambios` en la ficha de una persona (2026-11-12; `directorio.entrada_parcial`): el PUT de
    la web reemplaza la ficha entera y desde el chat eso no debe pasar. Valida como la web (`directorio.editar_persona`:
    teléfonos, lugar, cargo sin lugar y lo que dicta una cuenta de Qillqa) y anota la bitácora; hace commit solo si algo
    cambió. Con `simular`, responde cómo quedaría sin escribir. → {persona: ficha, cambiados: [campos], simulado}.
    LookupError (no existe o está dada de baja); ValueError (nada que cambiar, un campo que no se escribe por aquí, un
    teléfono que no lo es, la institución que no existe, o el celular o el correo de otra persona activa);
    PermissionError (la cuenta de invitado o una inactiva; `directorio.CampoDeCuenta` si toca lo que dicta su cuenta,
    con el texto de dónde se cambia)."""
    from app.db import SesionAsincrona
    from app.modelos import Persona
    from app.servicios import directorio as svc_directorio

    async with SesionAsincrona() as sesion:
        usuario = await _usuario_que_escribe(sesion, usuario_id)
        p = await sesion.get(Persona, persona_id) if persona_id else None
        if p is None or not p.activo:
            raise LookupError("La persona no existe en el directorio o está dada de baja.")
        entrada = svc_directorio.entrada_parcial(p, cambios)
        if "institucion_id" in cambios and entrada.institucion_id != p.institucion_id:
            await _institucion_vigente(sesion, entrada.institucion_id)
        antes, anterior = svc_directorio.resumen_persona(p), svc_directorio.ficha_en_texto(p)
        await svc_directorio.editar_persona(sesion, p.id, entrada, usuario, anotar=False)
        despues = svc_directorio.resumen_persona(p)
        cambiados = [c for c in despues if despues[c] != antes[c]]
        if {"celular", "telefono", "email", "email_alterno"} & set(cambiados):
            # Un dato de contacto nuevo que ya es de otra persona activa es un duplicado en ciernes: no se escribe.
            contacto = {c: despues[c] if c in cambiados else "" for c in ("celular", "telefono", "email", "email_alterno")}
            otra = await svc_directorio.posible_duplicado(sesion, contacto, sin=p.id)
            if otra is not None:
                raise ValueError(f"Ese dato ya es de «{otra['nombre']}» (n.º {otra['id']}, {otra['motivo']}) en el directorio.")
        if cambiados and not simular:
            await svc_directorio.anotar_edicion(sesion, usuario, anterior, p)
            await sesion.commit()
        # Sin commit, la sesión se cierra y lo aplicado se descarta (la simulación o una edición que no cambió nada).
        return {"persona": despues, "cambiados": cambiados, "simulado": bool(simular)}


async def _destinos(campos: dict, lista: list[dict] | None = None) -> list[dict]:
    """Cada destinatario con su institución y su mesa de partes; con `lista` ([{nombre, cargo, institucion, rol, clave}],
    2026-11-12), esos destinos: así Gestión documental pide también los de las copias, que lee ella."""
    from app.db import SesionAsincrona
    from app.servicios import mesas_partes

    claves = ("destinatario_nombre", "destinatario_cargo", "destinatario_institucion")
    async with SesionAsincrona() as sesion:
        return mesas_partes.resolver({k: str((campos or {}).get(k) or "") for k in claves}, await mesas_partes.cargar(sesion), lista)


async def _instituciones() -> list[dict]:
    from app.db import SesionAsincrona
    from app.modelos import Institucion

    async with SesionAsincrona() as sesion:
        # Más el sector, el nivel de gobierno y el lugar (2026-10-29): las etiquetas automáticas de los documentos.
        return [{"id": i.id, "nombre": i.nombre, "siglas": i.siglas, "parent_id": i.parent_id, "activo": bool(i.activo),
                 "tipo": i.tipo, "sector": i.sector or "", "nivel_gobierno": i.nivel_gobierno or "",
                 "departamento": i.departamento or "", "provincia": i.provincia or "", "distrito": i.distrito or ""}
                for i in (await sesion.execute(select(Institucion))).scalars()]


_TILDES = str.maketrans("áéíóúüñ", "aeiouun")


def _sin_tildes(col):
    from sqlalchemy import func

    return func.translate(func.lower(col), "áéíóúüñ", "aeiouun")


def plano(texto) -> str:
    """El texto como lo compara `_sin_tildes` en la base: minúsculas, sin tildes y sin espacios en los bordes."""
    return str(texto or "").lower().translate(_TILDES).strip()


def consulta_por_texto(texto: str):
    """La institución activa cuyas siglas o nombre son `texto`, sin mayúsculas ni tildes (el mismo criterio que
    `buscar`); entre dos, la de número menor."""
    from app.modelos import Institucion

    t = plano(texto)
    return (select(Institucion).where(Institucion.activo.is_(True),
                                      (_sin_tildes(Institucion.siglas) == t) | (_sin_tildes(Institucion.nombre) == t))
            .order_by(Institucion.id).limit(1))


async def _institucion_por_texto(texto: str) -> dict | None:
    from app.db import SesionAsincrona

    if not plano(texto):
        return None
    async with SesionAsincrona() as sesion:
        i = (await sesion.execute(consulta_por_texto(texto))).scalar_one_or_none()
    return _ficha_institucion(i) if i is not None else None


async def _buscar(palabra: str, limite: int = 200) -> dict:
    from app.db import SesionAsincrona
    from app.modelos import Institucion, Persona

    async with SesionAsincrona() as sesion:
        insts = (await sesion.execute(select(Institucion).where(
            Institucion.activo.is_(True),
            or_(_sin_tildes(Institucion.nombre).contains(palabra), _sin_tildes(Institucion.siglas).contains(palabra))).limit(limite)
        )).scalars().all()
        personas = (await sesion.execute(select(Persona).where(
            Persona.activo.is_(True), _sin_tildes(Persona.nombre).contains(palabra)).limit(limite))).scalars().all()
    return {"instituciones": [{**_ficha_institucion(i), "tipo": i.tipo} for i in insts],
            "personas": [{"id": p.id, "nombre": p.nombre, "cargo": p.cargo, "institucion_id": p.institucion_id} for p in personas]}


async def _personas_por_nombre(nombres) -> list[dict]:
    from sqlalchemy import func

    from app.db import SesionAsincrona
    from app.modelos import Institucion, Persona

    normalizado = func.trim(func.regexp_replace(
        func.translate(func.lower(Persona.nombre), "áéíóúüñàèìòù", "aeiouunaeiou"), r"\s+", " ", "g"))
    async with SesionAsincrona() as sesion:
        filas = (await sesion.execute(
            select(Persona, Institucion.nombre).outerjoin(Institucion, Institucion.id == Persona.institucion_id)
            .where(Persona.activo.is_(True), normalizado.in_(sorted(nombres)))
        )).all()
    return [{"nombre": p.nombre, "cargo": p.cargo or "", "institucion": inst or ""} for p, inst in filas]


def consulta_diputados():
    """Los nombres de las personas activas con cargo de diputado (una ficha unida a otra queda inactiva: no se ofrece
    dos veces el mismo diputado como autor), en orden alfabético."""
    from app.modelos import Persona

    return select(Persona.nombre).where(Persona.activo.is_(True), Persona.cargo.ilike("%diputad%")).order_by(Persona.nombre)


async def _diputados() -> list[str]:
    from app.db import SesionAsincrona

    async with SesionAsincrona() as sesion:
        return [n for (n,) in (await sesion.execute(consulta_diputados())).all()]


async def _contactos(usuario_id: int | None = None) -> list[dict]:
    """Los contactos activos con su organización, su institución y su lugar, y si la cuenta los tiene como favoritos o
    destacados: la matriz de seguimiento de Gestión documental cruza con ellos a quién se envió cada documento."""
    from app.db import SesionAsincrona
    from app.modelos import ContactoDestacado, ContactoFavorito, Persona

    async with SesionAsincrona() as sesion:
        personas = (await sesion.execute(select(Persona).where(Persona.activo.is_(True)))).scalars().all()
        destacados: set[int] = set()
        favoritos: set[int] = set()
        if usuario_id:
            destacados = set((await sesion.execute(select(ContactoDestacado.persona_id).where(
                ContactoDestacado.usuario_id == usuario_id))).scalars())
            favoritos = set((await sesion.execute(select(ContactoFavorito.persona_id).where(
                ContactoFavorito.usuario_id == usuario_id))).scalars())
    return [{"id": p.id, "nombre": p.nombre, "cargo": p.cargo or "", "institucion_id": p.institucion_id,
             "organizacion": p.organizacion or "", "organizacion_siglas": p.organizacion_siglas or "",
             "organizacion_cargo": p.organizacion_cargo or "", "departamento": p.departamento or "",
             "provincia": p.provincia or "", "distrito": p.distrito or "",
             "etiquetas": list(p.etiquetas or []), "destacado": p.id in destacados, "favorito": p.id in favoritos}
            for p in personas]


async def _ubigeo(texto: str) -> dict | None:
    """Un lugar escrito («Tambo», «La Mar, Tambo», «Ayacucho, Huamanga, Tambillo») → {departamento, provincia, distrito, ubigeo}
    del catálogo INEI (servicios/ubigeo.py), con el departamento por defecto de la entidad ante un nombre repetido; None si no
    se reconoce (2026-11-08: la Mesa de Partes completa la provincia de una relación de proyectos sin importar a Qillqa)."""
    from app.servicios import ubigeo

    lugar = ubigeo.parsear(texto)
    if lugar is None or not (lugar.departamento or lugar.provincia or lugar.distrito):
        return None
    return {"departamento": lugar.departamento, "provincia": lugar.provincia, "distrito": lugar.distrito, "ubigeo": lugar.ubigeo}


# --- La búsqueda de la pantalla de Contactos, para el motor de órdenes del chat (2026-11-10) -----------------------

LIMITE_BUSQUEDA = 50          # tope de una búsqueda por contrato (la pantalla pide 8 y el listado corta a 50)
PERSONAS_DEL_RESUMEN = 30     # cuántas personas trae el resumen de una institución


def reconocer_en(nombre: str, institucion: str, persona_id, institucion_id, personas: list[dict],
                 instituciones: list[dict], unido: dict[int, int | None]) -> dict:
    """El núcleo puro de `reconocer`: `personas` son todas (con `activo` e `institucion_id`), `instituciones` todas (con
    `activo`), `unido` el `unido_a` de cada persona."""
    from app.servicios import contactos as svc_contactos
    from app.servicios import unidas

    por_id_p = {int(p["id"]): p for p in personas}
    por_id_i = {int(i["id"]): i for i in instituciones}
    persona = inst = None
    motivo = {"persona": None, "institucion": None}
    if persona_id and str(persona_id).isdigit():
        vigente = unidas.vigentes(unido, [int(persona_id)])[int(persona_id)]
        if vigente in por_id_p and por_id_p[vigente].get("activo", True):
            persona, motivo["persona"] = por_id_p[vigente], "elegida"
    if persona is None and nombre and "\n" not in nombre:
        clave = svc_contactos.clave_nombre(nombre)
        iguales = [p for p in personas if p.get("activo", True) and clave and svc_contactos.clave_nombre(p.get("nombre", "")) == clave]
        if len(iguales) == 1:
            persona, motivo["persona"] = iguales[0], "nombre"
    if institucion_id and str(institucion_id).isdigit() and por_id_i.get(int(institucion_id), {}).get("activo"):
        inst, motivo["institucion"] = por_id_i[int(institucion_id)], "elegida"
    if inst is None and institucion:
        hallada = svc_contactos.institucion_por_nombre(institucion, instituciones)
        if hallada is not None and hallada.get("activo", True):
            inst, motivo["institucion"] = hallada, "nombre"
    if inst is None and persona is not None and persona.get("institucion_id") in por_id_i \
            and por_id_i[persona["institucion_id"]].get("activo", True):
        inst, motivo["institucion"] = por_id_i[persona["institucion_id"]], "persona"
    return {"persona": persona, "institucion": inst, "motivo": motivo}


async def _reconocer(nombre: str = "", institucion: str = "", persona_id: int | None = None,
                     institucion_id: int | None = None) -> dict:
    from app.db import SesionAsincrona
    from app.modelos import Institucion, Persona
    from app.servicios import unidas
    from app.servicios.directorio import resumen_persona

    nombre, institucion = str(nombre or "").strip(), str(institucion or "").strip()
    if not (nombre or institucion or persona_id or institucion_id):
        return {"persona": None, "institucion": None, "motivo": {"persona": None, "institucion": None}}
    async with SesionAsincrona() as sesion:
        personas = [{**resumen_persona(p), "activo": bool(p.activo)} for p in (await sesion.execute(select(Persona))).scalars()]
        instituciones = [{**_ficha_institucion(i), "tipo": i.tipo, "parent_id": i.parent_id}
                         for i in (await sesion.execute(select(Institucion))).scalars()]
        unido = await unidas.unido_de_personas(sesion)
    return reconocer_en(nombre, institucion, persona_id, institucion_id, personas, instituciones, unido)


def limite_de_busqueda(limite, por_defecto: int = 8) -> int:
    """El límite pedido, entre 1 y `LIMITE_BUSQUEDA`; lo que no es un número, el de por defecto (puro)."""
    try:
        n = int(limite)
    except (TypeError, ValueError):
        n = por_defecto
    return max(1, min(n, LIMITE_BUSQUEDA))


def texto_de_busqueda(q) -> str:
    """Lo que se busca, sin espacios de sobra; vacío si tiene menos de dos caracteres (puro): con una letra la respuesta
    sería medio directorio."""
    texto = " ".join(str(q or "").split())
    return texto if len(texto) >= 2 else ""


def ficha_de_contacto(ficha: dict, instituciones: dict[int, tuple[str, str]]) -> dict:
    """La ficha de una persona con el nombre y las siglas de su institución (puro). `instituciones`: id → (nombre, siglas)."""
    nombre, siglas = instituciones.get(ficha.get("institucion_id") or 0, ("", ""))
    return {**ficha, "institucion_nombre": nombre or "", "institucion_siglas": siglas or ""}


async def _buscar_personas(q: str, limite: int = 8) -> list[dict]:
    from app.db import SesionAsincrona
    from app.modelos import Institucion
    from app.servicios import directorio as svc

    texto = texto_de_busqueda(q)
    if not texto:
        return []
    async with SesionAsincrona() as sesion:
        personas = await svc.buscar_personas(sesion, texto, limite=limite_de_busqueda(limite))
        ids = {p.institucion_id for p in personas if p.institucion_id}
        instituciones: dict[int, tuple[str, str]] = {}
        if ids:
            instituciones = {i: (n, s) for i, n, s in (await sesion.execute(
                select(Institucion.id, Institucion.nombre, Institucion.siglas).where(Institucion.id.in_(ids)))).all()}
        return [ficha_de_contacto(svc.resumen_persona(p), instituciones) for p in personas]


async def _buscar_instituciones(q: str, limite: int = 8) -> list[dict]:
    from app.db import SesionAsincrona
    from app.servicios import directorio as svc

    texto = texto_de_busqueda(q)
    if not texto:
        return []
    async with SesionAsincrona() as sesion:
        return [svc.resumen_inst(i) for i in await svc.buscar_instituciones(sesion, texto, limite=limite_de_busqueda(limite))]


async def _institucion(institucion_id: int) -> dict | None:
    from sqlalchemy import func

    from app.db import SesionAsincrona
    from app.modelos import Institucion, Persona
    from app.servicios import directorio as svc

    try:
        iid = int(institucion_id)
    except (TypeError, ValueError):
        return None
    async with SesionAsincrona() as sesion:
        inst = await sesion.get(Institucion, iid)
        if inst is None:
            return None
        matriz = await sesion.get(Institucion, inst.parent_id) if inst.parent_id else None
        activas = (Persona.institucion_id == iid, Persona.activo.is_(True))
        total = (await sesion.execute(select(func.count()).select_from(Persona).where(*activas))).scalar_one()
        personas = (await sesion.execute(select(Persona).where(*activas).order_by(Persona.nombre).limit(PERSONAS_DEL_RESUMEN))).scalars().all()
        return {**svc.resumen_inst(inst),
                "matriz": {"id": matriz.id, "nombre": matriz.nombre, "siglas": matriz.siglas or ""} if matriz is not None else None,
                "personas": [{"id": p.id, "nombre": p.nombre, "cargo": p.cargo or "", "area": p.area or ""} for p in personas],
                "total_personas": int(total)}


LIMITE_PERSONAS_DE = 500      # personas por página de `personas_de`


def pagina_de_personas(limite, desde) -> tuple[int, int]:
    """(límite, desde) de `personas_de`: el límite entre 1 y LIMITE_PERSONAS_DE (200 si no es un número), desde ≥ 0. Puro."""
    try:
        n = int(limite)
    except (TypeError, ValueError):
        n = 200
    try:
        d = int(desde)
    except (TypeError, ValueError):
        d = 0
    return max(1, min(n, LIMITE_PERSONAS_DE)), max(0, d)


async def _personas_de(institucion_id: int, limite: int = 200, desde: int = 0) -> dict | None:
    from sqlalchemy import func

    from app.db import SesionAsincrona
    from app.modelos import Institucion, Persona
    from app.servicios import directorio as svc

    try:
        iid = int(institucion_id)
    except (TypeError, ValueError):
        return None
    tope, salto = pagina_de_personas(limite, desde)
    async with SesionAsincrona() as sesion:
        inst = await sesion.get(Institucion, iid)
        if inst is None:
            return None
        activas = (Persona.institucion_id == iid, Persona.activo.is_(True))
        total = (await sesion.execute(select(func.count()).select_from(Persona).where(*activas))).scalar_one()
        personas = (await sesion.execute(select(Persona).where(*activas).order_by(Persona.nombre, Persona.id)
                                         .offset(salto).limit(tope))).scalars().all()
        datos = {inst.id: (inst.nombre, inst.siglas or "")}
        return {"total": int(total), "personas": [ficha_de_contacto(svc.resumen_persona(p), datos) for p in personas]}


# --- Lo que trae un documento recibido (2026-12-31): servicios/lista_aplicar.py -----------------------------------------------

def _del_documento(contactos: list[dict]) -> list[dict]:
    """Las personas de un documento como fichas de la lista, con su `area_superior` (de quién depende su órgano) aparte."""
    from app.servicios import lista_contactos as lista

    # «documento» es aquí el oficio donde consta; en una lista escrita a mano, el DNI: no debe leerse como tal.
    return [{**lista.leer_ficha({k: v for k, v in c.items() if k != "documento"}), "area_superior": str(c.get("area_superior") or "").strip()[:200]} for c in contactos[: lista.MAX_FILAS]]


def _en_su_organo(f: dict, dentro: dict[int, dict], entidad_id: int | None) -> dict:
    """La ficha puesta en su órgano, si el organigrama lo tiene: entonces el área no se repite. Pura."""
    from app.servicios import lista_aplicar

    if entidad_id is None or not f.get("area"):
        return f
    organo = lista_aplicar.organo_por_nombre(f["area"], dentro, entidad_id)
    return {**f, "organo": str(organo["id"]), "area": ""} if organo else f


async def _revisar_lista(contactos: list[dict], institucion_id: int | None, usuario_id: int) -> dict:
    from app.db import SesionAsincrona
    from app.modelos import Usuario
    from app.servicios import cargo_unico, lista_aplicar
    from app.servicios import directorio as svc
    from app.servicios.conocimiento import propuestas_organos

    async with SesionAsincrona() as sesion:
        usuario = await sesion.get(Usuario, usuario_id)
        svc.sin_invitado(usuario)
        entidad, dentro = await lista_aplicar.dentro_de(sesion, institucion_id)
        leidos = _del_documento(contactos)
        organos = await propuestas_organos.con_estado(sesion, entidad, lista_aplicar.organos_nombrados(leidos, dentro, entidad.id)) if entidad is not None else []
        filas = await lista_aplicar.analizar(sesion, usuario, [_en_su_organo(f, dentro, institucion_id) for f in leidos], dentro, institucion_id)
        for fila, f in zip(filas, leidos):
            fila["datos"] = f   # lo que vuelve al guardar lleva el área por su nombre, que pudo nacer entretanto
            # «Director/a Ejecutivo» y «Director Ejecutivo» son el mismo cargo: no es un cambio.
            fila["diferencias"] = [d for d in fila["diferencias"] if d["campo"] != "cargo"
                                   or cargo_unico._palabras(d["antes"]) != cargo_unico._palabras(d["despues"])]
            if fila["accion"] == "actualizar" and not fila["diferencias"]:
                fila["accion"] = "omitir"
        suya = {"id": entidad.id, "nombre": entidad.nombre, "siglas": entidad.siglas or ""} if entidad is not None else None
        await sesion.rollback()   # después de leer la entidad: deshacer vacía sus datos
        return {"entidad": suya, "organos": organos, "contactos": filas}


async def _aplicar_lista(contactos: list[dict], institucion_id: int | None, organos: list[dict], fuente: str, usuario_id: int) -> dict:
    from types import SimpleNamespace

    from app.db import SesionAsincrona
    from app.modelos import Usuario
    from app.servicios import directorio as svc
    from app.servicios import lista_aplicar
    from app.servicios.conocimiento import propuestas_organos
    from app.servicios.eventos_bandeja import anotar_bitacora

    async with SesionAsincrona() as sesion:
        usuario = await sesion.get(Usuario, usuario_id)
        svc.sin_invitado(usuario)
        entidad, dentro = await lista_aplicar.dentro_de(sesion, institucion_id)
        # El organigrama no se toca desde un documento: sus oficinas quedan por revisar en el Directorio.
        propuestos = await propuestas_organos.proponer(sesion, entidad, dentro, organos, fuente) if entidad is not None and organos else []
        filas = [SimpleNamespace(datos=_en_su_organo(f, dentro, institucion_id), accion=c.get("accion") if c.get("accion") in ("crear", "actualizar") else "omitir",
                                 persona_id=c.get("persona_id"), modo="completar" if c.get("modo") == "completar" else "reemplazar",
                                 releva=[int(x) for x in (c.get("releva") or [])], otro_puesto=bool(c.get("otro_puesto")))
                 for c, f in zip(contactos, _del_documento([c.get("datos") or {} for c in contactos]))]
        res = await lista_aplicar.aplicar(sesion, usuario, filas, dentro, institucion_id, origen="documento")
        if propuestos:
            await anotar_bitacora(sesion, usuario, "directorio", f"Propuso revisar en el organigrama de «{entidad.nombre}»: " + ", ".join(propuestos) + f" ({fuente})")
        res["organos"] = [{"nombre": x} for x in propuestos]
        await sesion.commit()
        return res


DIRECTORIO_V1 = Superficie("directorio.v1", {
    "revisar_lista": lambda: _revisar_lista, "aplicar_lista": lambda: _aplicar_lista,
    "ubigeo": lambda: _ubigeo,
    "para_cruzar": lambda: _para_cruzar, "fichas": lambda: _fichas, "institucion_por_ruc": lambda: _institucion_por_ruc,
    "coincidencias": lambda: _coincidencias, "llevar": lambda: _llevar, "actualizar_persona": lambda: _actualizar_persona,
    "crear_persona": lambda: _crear_persona, "editar_persona": lambda: _editar_persona,
    "destinos": lambda: _destinos,
    "instituciones": lambda: _instituciones, "institucion_por_texto": lambda: _institucion_por_texto,
    "buscar": lambda: _buscar, "personas_por_nombre": lambda: _personas_por_nombre, "diputados": lambda: _diputados,
    "contactos": lambda: _contactos,
    "buscar_personas": lambda: _buscar_personas, "buscar_instituciones": lambda: _buscar_instituciones,
    "institucion": lambda: _institucion, "personas_de": lambda: _personas_de,
    "reconocer": lambda: _reconocer,
})
