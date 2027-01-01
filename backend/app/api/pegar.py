"""API del mecanismo común de «pegar el resultado de un prompt» (2026-10-11; servicios/pegado;
`docs/plataforma/propuesta-automatizacion.md` §3).

Lo que es de todos los módulos vive aquí: qué formatos existen (`GET /formatos`), interpretar
un texto sin cruces con la base (`POST /interpretar`, para formularios que no tienen un
endpoint propio), dejar constancia de lo pegado y aplicado (`POST /registrar`, tabla
`pegados`) y leer esa constancia (`GET /historial?entidad=`). El catálogo de los prompts que los formatos declaran (`GET /catalogo`), para copiarlos
desde cada módulo; la biblioteca entera se administra en PromptLab, que es solo de su dueño (2026-12-31). Lo que exige cruzar con la
base de un módulo (directorio, duplicados, agenda) vive en el módulo: `POST
/api/entradas/pegar`, `POST /api/agenda/pegar`, `POST /api/documentos/{id}/pegar-seguimiento`.
Nada de aquí escribe en las entidades: el guardado es del endpoint de cada módulo, con una excepción declarada
(`POST /corregir-recibido`, 2026-12-07): un bloque que CORRIGE un recibido ya registrado se aplica por «recibidos.v1»,
la misma puerta de la Mesa de Partes, tras enseñar el antes y el después y con la confirmación de una persona.
"""
from __future__ import annotations

import re

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import ve_generador_prompts
from app.db import obtener_sesion
from app.modelos import Pegado, Usuario
from app.seguridad import CABECERA_EMISOR, CABECERA_ESPACIO, usuario_actual
from app.servicios import pegado as svc
from app.servicios.pegado import catalogo as cat
from app.servicios.pegado.asignar import con_anexos
from app.servicios.pegado.comparar import etiquetas_de
from app.servicios.pegado.validar import vinculo_valido

# Lo que puede ser la entidad de un pegado, además de los vínculos: una pieza de prensa (Awana E4b, 2026-10-20: su web deja
# la constancia por aquí; antes la guardaba el backend de Prensa sin pasar por esta puerta).
_ENTIDAD_PIEZA = __import__("re").compile(r"^pieza:\d{1,9}$")


def _entidad_valida(entidad: str) -> bool:
    return vinculo_valido(entidad) or bool(_ENTIDAD_PIEZA.match((entidad or "").strip()))

router = APIRouter(prefix="/api/pegar", tags=["pegar"])

_REVISION_PERSONAL = """Revisa la ortografía, la gramática y la claridad del documento personal que sigue.
Conserva su sentido, nombres, cargos, fechas, importes y el orden y número de párrafos.
Mantén la voz de quienes presentan el documento. No añadas datos ni trámites que no figuren en el borrador.

Devuelve un único bloque YAML que comience con `tipo: documento-administrativo`, seguido de `version: 1` y del
`tipo_documental` del bloque actual. Conserva las claves del borrador y usa `cuerpo: |`
para el texto, con una línea en blanco entre párrafos. Para una solicitud, coloca el pedido en
`sumilla_solicito` (empieza con «SOLICITO:»), el tratamiento y cargo en `destinatario_cargo`,
la institución en `destinatario_institucion`, la dependencia en `destinatario_lugar` y la fecha
en `fecha` (AAAA-MM-DD), cuando consten en el texto. Completa esas claves aunque estén vacías
en el borrador si su valor aparece en el texto. Mantén los encabezados en sus claves y fuera del cuerpo.
Si hay puntos por confirmar, inclúyelos en `observaciones` como una lista de cadenas
entre comillas que comiencen con la clave del campo o con «general:».
"""


def _espacio_personal(peticion: Request, usuario: Usuario) -> bool:
    """¿Esta petición viene del espacio personal? Desde el 2026-11-28 lo dice el emisor activo (`X-Qillqa-Emisor:
    personal`); la cabecera de antes queda para una pestaña sin recargar."""
    from tiqsi.modulo import opcional

    emisor = peticion.headers.get(CABECERA_EMISOR)
    cabecera = peticion.headers.get(CABECERA_ESPACIO)
    documentos = opcional("documentos.v1") if (emisor or cabecera) else None
    if documentos is None:
        return False
    if emisor:
        return (emisor or "").strip().lower() == "personal" and documentos.contexto_emisor(usuario, emisor)
    return documentos.espacio_personal(usuario, cabecera)


def _puede_escribir(u: Usuario) -> None:
    if u.rol == "invitado":
        raise HTTPException(403, "La cuenta de invitado solo puede consultar.")


def _campos_solicitud_personal(campos: dict) -> None:
    """Adapta la respuesta al formulario de solicitud antes de mostrar las diferencias."""
    sumilla = campos.pop("sumilla_solicito", "")
    asunto = campos.pop("asunto", "")
    para = campos.pop("para", "")
    tratamiento = campos.pop("destinatario_tratamiento", "")
    nombres = campos.pop("destinatario_nombre", [])
    cargo = campos.get("destinatario_cargo") or para
    cuerpo = campos.get("cuerpo", "")
    # Algunos resultados reproducen el encabezado del Word dentro del cuerpo.
    # Solo se extraen encabezados inequívocos al comienzo.
    while cuerpo:
        linea, _, resto = cuerpo.partition("\n")
        encabezado = linea.strip().strip("*").strip()
        if re.match(r"solicito\s*:\s*\S", encabezado, flags=re.I):
            sumilla = sumilla or encabezado
        elif re.match(r"señor(?:a)?\s+(?:director(?:a)?|rector(?:a)?|jef[ea]|president[ea]|gerente)\b", encabezado, flags=re.I):
            cargo = cargo or encabezado
        else:
            break
        cuerpo = resto.lstrip()
    if cuerpo:
        campos["cuerpo"] = cuerpo
    sumilla = str(sumilla or asunto).strip()
    if sumilla:
        campos["sumilla_solicito"] = sumilla if re.match(r"solicito\s*:", sumilla, flags=re.I) else f"SOLICITO: {sumilla}"
    destino = cargo or " / ".join(nombres)
    if destino:
        if tratamiento and not destino.casefold().startswith(str(tratamiento).casefold() + " "):
            destino = f"{tratamiento} {destino}"
        campos["destinatario_cargo"] = destino


def respuesta_lectura(lectura: svc.Lectura, actual: dict | None = None, etiquetas_extra: dict | None = None,
                      dudosos: set[str] | None = None, *, personal: bool = False) -> dict:
    """La forma común de todas las respuestas de pegado: la lectura (tipo, avisos, dudas),
    los campos del formulario, los anexos, lo informativo y la tabla de diferencias."""
    campos, anexos, informativos = svc.asignar(lectura)
    if personal and lectura.tipo == "documento-administrativo" and campos.get("tipo") == "solicitud":
        _campos_solicitud_personal(campos)
        campos.pop("tipo")
    propuesto = con_anexos(campos, anexos, actual)
    etiquetas = etiquetas_de(lectura.esquema, {**(etiquetas_extra or {}), "nota": "Nota", "descripcion": "Detalle", "std_nota": "Nota del trámite"})
    dud = set(dudosos or set()) | {k.split(".")[0] for k in lectura.dudas}
    # Una duda sobre una clave se traslada a su campo del formulario.
    if lectura.esquema:
        for clave, d in lectura.esquema.campos.items():
            if clave in dud and d.get("destino"):
                dud.add(d["destino"])
    return {
        "lectura": lectura.como_dict(),
        "campos": propuesto,
        "informativos": informativos,
        "diferencias": svc.comparar(propuesto, actual, etiquetas, dud),
        "resto": lectura.resto,
    }


@router.get("/formatos")
async def formatos(usuario: Usuario = Depends(usuario_actual)) -> dict:
    """Qué formatos acepta el sistema y qué prompt los produce (para el enlace «Abrir el
    prompt» de cada formulario y para el mensaje de error cuando nada casa)."""
    return {"formatos": svc.formatos()}


class Texto(BaseModel):
    texto: str = Field(min_length=1, max_length=60000)
    tipos: list[str] = []
    actual: dict = {}


@router.post("/interpretar")
async def interpretar(datos: Texto, peticion: Request, usuario: Usuario = Depends(usuario_actual)) -> dict:
    """Interpretar sin cruces con la base (formularios sin endpoint propio: ficha del
    proyecto, documento administrativo). 422 si el texto no es ningún formato."""
    _puede_escribir(usuario)
    le = svc.interpretar(datos.texto, tuple(datos.tipos) or None)
    if not le.valido:
        raise HTTPException(422, {"codigo": "pegado_invalido", "errores": le.errores, "avisos": le.avisos,
                                  "formatos": [f for f in svc.formatos() if not datos.tipos or f["tipo"] in datos.tipos]})
    return respuesta_lectura(le, datos.actual, personal=_espacio_personal(peticion, usuario))


class Registro(BaseModel):
    tipo: str = Field(min_length=1, max_length=60)
    version: int | None = None
    fuente: str = "yaml"
    texto: str = Field(min_length=1, max_length=60000)
    campos_propuestos: dict = {}
    campos_aplicados: dict = {}
    rechazados: list[str] = []
    entidad: str = Field("", max_length=80)


@router.post("/registrar")
async def registrar(datos: Registro, peticion: Request, usuario: Usuario = Depends(usuario_actual),
                    sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """La constancia de un pegado aplicado: la web lo llama justo después de que el módulo
    guardó, con la entidad que resultó (`entrada:12`, `evento:7`)."""
    _puede_escribir(usuario)
    if _espacio_personal(peticion, usuario):
        return {"id": None}
    if datos.entidad and not _entidad_valida(datos.entidad):
        raise HTTPException(422, "La entidad no tiene la forma `tipo:id`.")
    if datos.tipo not in svc.cargar():
        raise HTTPException(422, f"El formato «{datos.tipo}» no existe.")
    p = Pegado(
        usuario_id=usuario.id, tipo=datos.tipo, version=datos.version or svc.esquema_de(datos.tipo).version,
        fuente=datos.fuente, texto=datos.texto, campos_propuestos=datos.campos_propuestos,
        campos_aplicados=datos.campos_aplicados, rechazados=datos.rechazados, entidad=datos.entidad,
    )
    sesion.add(p)
    await sesion.flush()
    # «pegado.aplicado» para las reglas (2026-11-12, auditoría de integraciones, pendiente 7: el vocabulario lo ofrecía y
    # nadie lo emitía). Lo aplicado desde el chat cuenta además «chat.reconocido» (servicios/registro_chat.py).
    from app.servicios.eventos_sistema import emitir_seguro

    await emitir_seguro(sesion, "pegado.aplicado", datos.entidad, {"tipo": datos.tipo, "entidad": datos.entidad, "usuario_id": usuario.id},
                        clave=f"pegado:{p.id}", usuario=usuario)
    await sesion.commit()
    return {"id": p.id}


class Correccion(BaseModel):
    """Un resultado de prompt que corrige un recibido ya registrado. `confirmar` lo aplica; sin él solo se mira."""

    texto: str = Field(min_length=1, max_length=60000)
    confirmar: bool = False


@router.post("/corregir-recibido")
async def corregir_recibido(datos: Correccion, peticion: Request, usuario: Usuario = Depends(usuario_actual)) -> dict:
    """Un bloque `documento-recibido` que dice a qué recibido YA REGISTRADO corrige (clave `recibido`, esquema 16) lo
    ACTUALIZA en su sitio en vez de crear otro (2026-12-07, Edison: «actualizar la información de documentos recibidos
    con prompts para no eliminar un registro y subir de nuevo»).

    Dos pasos por la misma puerta, para que nada se aplique a ciegas: **sin `confirmar`** devuelve el antes y el después
    campo por campo (`cambios`) y NO escribe nada; **con `confirmar`** lo aplica por «recibidos.v1» y deja su constancia
    en `pegados` y el evento «recibido.corregido_por_pegado». Un bloque que no cambia nada responde `sin_cambios` y no
    escribe. Si el bloque contradice algo que asignó el sistema (el número de registro, la serie, el estado del trámite,
    el expediente, los vínculos), se rechaza entero con 422 y su motivo: nunca a medias."""
    _puede_escribir(usuario)
    if _espacio_personal(peticion, usuario):
        raise HTTPException(422, "Un documento del espacio personal no se corrige por aquí.")
    from app.servicios import registro_chat

    try:
        return await registro_chat.actualizar_recibido(datos.texto, usuario.id, datos.confirmar,
                                                       de_donde="un resultado de prompt pegado")
    except ValueError as e:
        raise HTTPException(422, {"codigo": "correccion_rechazada", "errores": [str(e)]}) from None


@router.get("/historial")
async def historial(entidad: str = Query(..., max_length=80), usuario: Usuario = Depends(usuario_actual),
                    sesion: AsyncSession = Depends(obtener_sesion)) -> dict:
    """Los pegados aplicados sobre una entidad, del más reciente al más antiguo."""
    if not _entidad_valida(entidad):
        raise HTTPException(422, "La entidad no tiene la forma `tipo:id`.")
    filas = (await sesion.execute(
        select(Pegado, Usuario.nombre_completo).join(Usuario, Usuario.id == Pegado.usuario_id, isouter=True)
        .where(Pegado.entidad == entidad).order_by(Pegado.creado_en.desc()).limit(50)
    )).all()
    return {"pegados": [
        {"id": p.id, "tipo": p.tipo, "version": p.version, "fuente": p.fuente, "usuario": nombre or "",
         "creado_en": p.creado_en.isoformat() if p.creado_en else None,
         "campos_aplicados": p.campos_aplicados, "rechazados": p.rechazados, "texto": p.texto}
        for p, nombre in filas
    ]}


@router.get("/prompt/{tipo}")
async def prompt_de(tipo: str, peticion: Request, variante: str = Query("", max_length=40),
                    usuario: Usuario = Depends(usuario_actual)) -> dict:
    """El texto del prompt institucional que produce un formato (para «Copiar el prompt» desde el
    botón del módulo): se lee del repo de prompts (`PROMPTS_DIR` o la carpeta hermana `prompts`).
    Si no está en esta máquina, devuelve solo la ruta para que la persona lo abra en el vault.
    `variante`: otro prompt que devuelve el mismo formato (`revision`, en `variantes:` del esquema)."""
    import os
    from pathlib import Path as _Path

    from app.servicios.pegado import catalogo as cat

    esquema = svc.cargar().get(tipo)
    if esquema and tipo == "documento-administrativo" and variante == "revision" and _espacio_personal(peticion, usuario):
        return {"tipo": tipo, "titulo": "Revisión de documento personal", "ruta": "", "nombre": "",
                "texto": _REVISION_PERSONAL, "disponible": True, "aviso_sensible": ""}
    if esquema is None and not (cat.definicion()["formatos"].get(tipo) or {}).get("aporta"):
        raise HTTPException(404, "Formato desconocido.")
    ruta_rel = (esquema.variantes.get(variante) if variante else esquema.prompt) if esquema else None  # «prompts/06 legislativo/prompt_13_….md»
    if variante and not ruta_rel:
        # Una variante que aporta el módulo dueño del formato (2026-11-16, `parte-de-escrito`: un prompt por parte de un
        # escrito, que Yachay aporta con `prompts()`; ni el esquema ni el catálogo copian la lista, y ese formato no tiene
        # esquema de pegado: lo pegado lo verifica Yachay).
        from app.plataforma import anfitrion

        ruta_rel = await cat.ruta_aportada(anfitrion.capacidades, tipo, variante)
    if not ruta_rel:
        raise HTTPException(404, "Ese formato no tiene esa variante de prompt.")
    # api → app → backend → qillqa → ~/Documents: el repo de prompts es hermano de qillqa (en un
    # contenedor la ruta es más corta: sin PROMPTS_DIR, el prompt queda «no disponible»).
    padres = _Path(__file__).resolve().parents
    raiz = _Path(os.environ.get("PROMPTS_DIR") or (padres[4] if len(padres) > 4 else padres[-1]) / "prompts")
    archivo = cat.archivo_de_prompt(raiz, ruta_rel)   # ni una ruta aportada sale de la carpeta de prompts
    if archivo is None:
        raise HTTPException(404, "Ese formato no tiene esa variante de prompt.")
    # Lo que se copia va a una IA externa que no ve nada nuestro: sin frontmatter, sin rutas, con lo esencial dentro.
    crudo = archivo.read_text(encoding="utf-8") if archivo.exists() else ""
    texto = cat.para_ia_externa(crudo, raiz) if crudo else ""
    titulo = esquema.titulo if esquema else str(cat.definicion()["formatos"][tipo].get("nombre") or tipo)
    # Antes de copiar, si el prompt declara `datos_sensibles` (C12.3): lo muestra quien copia (Yachay, 2026-11-18).
    return {"tipo": tipo, "titulo": titulo, "ruta": ruta_rel, "nombre": archivo.name, "texto": texto, "disponible": bool(texto),
            "aviso_sensible": cat.aviso_sensible(crudo, raiz) if crudo else ""}


@router.get("/generador")
async def generador_visible(usuario: Usuario = Depends(usuario_actual)) -> dict:
    """¿Es la cuenta del dueño? (2026-11-16). La página ya no está (PromptLab la reemplazó el 2026-12-31): la señal la siguen
    usando el Fondo en prueba y las pestañas abiertas desde antes."""
    return {"visible": ve_generador_prompts(usuario.nombre_usuario)}


@router.get("/catalogo")
async def catalogo_de_prompts(objeto: str = Query("", max_length=40), categoria: str = Query("", max_length=40),
                              tipo_documental: str = Query("", max_length=60), q: str = Query("", max_length=120),
                              formato: str = Query("", max_length=60), identificadores: str = Query("", max_length=200),
                              perfil: str = Query("", max_length=60), usuario: Usuario = Depends(usuario_actual)) -> dict:
    """EL CATÁLOGO DE PROMPTS (2026-11-07; servicios/pegado/catalogo.py): todos los prompts que Qillqa y sus módulos
    conocen, por categoría, con su finalidad, su objeto, los tipos documentales que atienden, lo que necesitan del
    contexto, la ficha que alimentan, su versión y si están en este equipo. Lo que aporta cada módulo sale de su
    capacidad (`prompts()`); sin el módulo, de las variantes del esquema. `identificadores`: los tipos de código que trae
    el documento («cui,norma»), para recomendar; `perfil`: el perfil sugerido por la tipología, que va primero."""
    from app.plataforma import anfitrion

    ids = tuple(x.strip() for x in identificadores.split(",") if x.strip())
    return await cat.catalogo(anfitrion.capacidades, objeto=objeto, categoria=categoria, tipo_documental=tipo_documental,
                              q=q, formato=formato, identificadores=ids, perfil_sugerido=perfil)
