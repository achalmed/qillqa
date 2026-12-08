"""backend/tests/test_telegram_doc_y_agenda.py — GOBERNAR DESDE LA FICHA lo que salió al grupo de Telegram, en Gestión
documental y en la Agenda (2026-12-07; `docs/decisiones.md` §Lo que sale a Telegram se gobierna desde Qillqa).

Lo que se prueba, sin base de datos: el estado de la copia se lee y nunca falla; quitar no toca nada en Qillqa y, con un
chat que aún no sabe hacerlo, lo dice en palabras en vez de fallar; volver a enviar escribe el aviso con los datos de
hoy, lo deja en el tema que le dan las reglas vigentes (una solicitud por confirmar y una actividad confirmada no van al
mismo tema) y cita el aviso anterior.
"""
import asyncio
import os
from types import SimpleNamespace as NS

os.environ.setdefault("JWT_SECRET", "x" * 40)

import tiqsi.modulo  # noqa: E402

from app.servicios import avisos_chat  # noqa: E402
from app.servicios.eventos_sistema import TIPOS_DE_AGENDA  # noqa: E402

_TEMAS = {"documentos-enviados": (50, "Documentos enviados"), "agenda": (33, "Agenda"),
          "solicitudes-reunion": (41, "Solicitudes de reunión"), "pleno": (40, "Pleno")}
# El chat halla un tema por su clave o por su id (así lo pide `_avisos_de`, que solo tiene el id del mensaje).
CANALES = {clave: {"id": cid, "nombre": nombre, "archivado": False} for clave, (cid, nombre) in _TEMAS.items()}
CANALES |= {str(cid): CANALES[clave] for clave, (cid, _n) in _TEMAS.items()}

REGLAS = [NS(id=1, evento="documento.estado", accion="publicar", activa=True, destino="canal:documentos-enviados",
             condicion={"estado": "ENVIADO"}),
          NS(id=2, evento="documento.estado", accion="publicar", activa=True, destino="canal:borradores",
             condicion={"estado": ["EN_REVISION", "OBSERVADO"]}),
          NS(id=3, evento="evento.creado", accion="publicar", activa=True, destino="canal:agenda",
             condicion={"tipo": list(TIPOS_DE_AGENDA)}),
          NS(id=4, evento="evento.creado", accion="publicar", activa=True, destino="canal:pleno", condicion={"tipo": "pleno"}),
          NS(id=5, evento="evento.solicitado", accion="publicar", activa=True, destino="canal:solicitudes-reunion", condicion={}),
          # Una regla que alguien añadió a mano y cuenta lo mismo en otro tema: entonces el tema no se adivina.
          NS(id=6, evento="documento.estado", accion="publicar", activa=True, destino="canal:general", condicion={"estado": "FIRMADO"}),
          NS(id=7, evento="documento.estado", accion="publicar", activa=True, destino="canal:documentos-listos", condicion={"estado": "FIRMADO"}),
          NS(id=8, evento="evento.creado", accion="publicar", activa=False, destino="canal:general", condicion={})]


class _Sesion:
    """Una sesión que solo sabe devolver las reglas, lo único que `_tema_vigente` consulta, y las filtra como su
    consulta: las encendidas que publican (del evento se encarga la función, como `_mover_si_cambio_de_tema`)."""

    async def execute(self, _consulta):
        filas = [r for r in REGLAS if r.activa and r.accion == "publicar"]
        return NS(scalars=lambda: filas)

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_):
        return False


class _ChatViejo:
    """El chat anterior al 2026-12-07: su superficie no sabe de copias de Telegram (`hasattr` dice que no)."""

    def __init__(self):
        self.publicados: list[dict] = []

    async def canal(self, destino):
        return CANALES.get(destino)


class _Chat(_ChatViejo):
    def __init__(self):
        super().__init__()
        self.quitados: list[int] = []

    async def canal(self, destino):
        return CANALES.get(destino)

    async def publicar_sistema(self, datos):
        self.publicados.append(datos)
        return 900 + len(self.publicados)

    async def del_sistema(self, _entidad):
        return [{"id": 700, "canal_id": 50, "texto": "📤 *DOCUMENTO ENVIADO*\n…", "creado_en": "2026-12-05T10:00:00"}]

    async def copias_telegram(self, entidades):
        return [{"entidad": e, "mensaje_id": 700, "canal_id": 50, "tema": "Documentos enviados", "copia_id": 1234,
                 "enviado_en": "2026-12-05T10:00:00", "quitado_en": None} for e in entidades]

    async def quitar_copia(self, mensaje_id):
        self.quitados.append(int(mensaje_id))
        return {"quitado": True, "motivo": ""}


def _modulos(**contratos):
    return lambda nombre: contratos.get(nombre)


def _sin_sesion(monkeypatch):
    """`SesionAsincrona` del paquete, cambiada por la sesión de juguete (las funciones la importan al usarla)."""
    import app.db

    monkeypatch.setattr(app.db, "SesionAsincrona", _Sesion)


def test_el_estado_de_la_copia_se_lee_y_nunca_falla(monkeypatch):
    chat = _Chat()
    monkeypatch.setattr(avisos_chat, "opcional", _modulos(**{"conversaciones.v1": chat}))
    copias = asyncio.run(avisos_chat._copias_telegram(["doc:12", "evento:9"]))
    assert [c["entidad"] for c in copias] == ["doc:12", "evento:9"]
    assert copias[0]["tema"] == "Documentos enviados" and copias[0]["quitado_en"] is None

    # Un chat que aún no lo sabe (u otra versión): la ficha se abre igual, con las acciones apagadas.
    monkeypatch.setattr(avisos_chat, "opcional", _modulos(**{"conversaciones.v1": _ChatViejo()}))
    assert asyncio.run(avisos_chat._copias_telegram(["doc:12"])) == []
    monkeypatch.setattr(avisos_chat, "opcional", _modulos())
    assert asyncio.run(avisos_chat._copias_telegram(["doc:12"])) == []


def test_quitar_una_copia_no_toca_nada_en_qillqa(monkeypatch):
    chat = _Chat()
    monkeypatch.setattr(avisos_chat, "opcional", _modulos(**{"conversaciones.v1": chat}))
    assert asyncio.run(avisos_chat._quitar_de_telegram(700)) == {"quitado": True, "motivo": ""}
    # Lo único que pasó: la copia salió del grupo. Nada se publicó ni se reescribió en el chat.
    assert chat.quitados == [700] and chat.publicados == []

    viejo = _ChatViejo()
    monkeypatch.setattr(avisos_chat, "opcional", _modulos(**{"conversaciones.v1": viejo}))
    r = asyncio.run(avisos_chat._quitar_de_telegram(700))
    assert r["quitado"] is False and "todavía no sabe quitar" in r["motivo"]


def test_el_tema_lo_dan_las_reglas_vigentes():
    tema = lambda nombre, datos: asyncio.run(avisos_chat._tema_vigente(_Sesion(), nombre, datos))  # noqa: E731
    assert tema("documento.estado", {"estado": "ENVIADO"}) == "documentos-enviados"
    # La Agenda, el Pleno y las comisiones son temas distintos, y los deciden las reglas, no esta función.
    assert tema("evento.creado", {"tipo": "despacho"}) == "agenda"
    assert tema("evento.creado", {"tipo": "pleno"}) == "pleno"
    # Por confirmar y confirmada no van al mismo tema: es lo que el automatismo ya hacía y aquí se respeta.
    assert tema("evento.solicitado", {"estado": "propuesto"}) == "solicitudes-reunion"
    assert tema("documento.estado", {"estado": "BORRADOR"}) == ""    # ninguna regla lo cuenta
    assert tema("documento.estado", {"estado": "FIRMADO"}) == ""     # dos lo cuentan: lo elige la persona


def test_volver_a_enviar_un_documento_citando_el_aviso_anterior(monkeypatch):
    async def descripciones(ids):
        return {int(i): {"estado": "ENVIADO", "tipo": "oficio", "mostrado": "OFICIO N.° 0236-2026-CR",
                         "asunto": "Pide información sobre el presupuesto", "destinatario": "Ministro",
                         "institucion": "MEF", "expediente_entidad": "EXP-77", "responsable_id": None} for i in ids}

    chat = _Chat()
    documentos = NS(descripciones=descripciones)
    monkeypatch.setattr(avisos_chat, "opcional", _modulos(**{"conversaciones.v1": chat, "documentos.v1": documentos}))
    monkeypatch.setattr(tiqsi.modulo, "opcional", _modulos(**{"documentos.v1": documentos}))
    _sin_sesion(monkeypatch)

    r = asyncio.run(avisos_chat._reenviar_documento(12, "", "", 700))
    assert r == {"mensaje_id": 901, "canal": "Documentos enviados"}
    d = chat.publicados[0]
    assert d["entidad"] == "doc:12" and d["canal_id"] == 50 and d["responde_a_id"] == 700
    assert d["texto"].startswith("📤 *DOCUMENTO ENVIADO*") and "OFICIO N.° 0236-2026-CR" in d["texto"]
    assert d["tarjeta"]["estado"] == "ENVIADO" and d["tarjeta"]["estilo"] == "mensaje"
    assert d["acciones"] == [{"texto": "Abrir", "entidad": "doc:12"}]

    # El texto que escribió la persona manda, y el tema que eligió también.
    asyncio.run(avisos_chat._reenviar_documento(12, "agenda", "Lo mando otra vez", None))
    assert chat.publicados[1]["texto"] == "Lo mando otra vez" and chat.publicados[1]["canal_id"] == 33


def test_volver_a_enviar_una_actividad_segun_como_este(monkeypatch):
    estado = {"valor": "confirmado"}

    async def evento(_eid, **_k):
        return {"id": 9, "titulo": "Reunión con la UGEL", "tipo": "despacho", "inicio": "2026-12-10T09:00:00-05:00",
                "fin": "2026-12-10T10:00:00-05:00", "todo_el_dia": False, "lugar": "Despacho", "modalidad": "presencial",
                "enlace": "", "descripcion": "", "estado": estado["valor"], "responsable_id": None, "participantes": [],
                "recurrencia": "", "repeticion": ""}

    async def ficha(_eid, **_k):
        return "/fichas/9.png"

    chat = _Chat()
    agenda = NS(evento=evento, ficha=ficha, tipos=lambda: {"despacho": "Reunión de despacho"},
                modalidades=lambda: {"presencial": "Presencial"})
    monkeypatch.setattr(avisos_chat, "opcional", _modulos(**{"conversaciones.v1": chat, "agenda.v1": agenda}))
    monkeypatch.setattr(tiqsi.modulo, "opcional", _modulos(**{"agenda.v1": agenda}))
    _sin_sesion(monkeypatch)

    # Confirmada: va al tema «Agenda», con su ficha en imagen debajo.
    r = asyncio.run(avisos_chat._reenviar_actividad(9, "", "", 700))
    assert r == {"mensaje_id": 901, "canal": "Agenda"}
    d = chat.publicados[0]
    assert d["entidad"] == "evento:9" and d["canal_id"] == 33 and d["responde_a_id"] == 700
    assert "Reunión con la UGEL" in d["texto"] and d["adjuntos"] == [{"nombre": "Ficha.png", "ruta": "/fichas/9.png"}]
    assert asyncio.run(avisos_chat._vista_previa_actividad(9)) == d["texto"]

    # Por confirmar: el mismo registro se anuncia como solicitud y en su propio tema (no se rompe el automatismo).
    estado["valor"] = "propuesto"
    asyncio.run(avisos_chat._reenviar_actividad(9))
    s = chat.publicados[1]
    assert s["canal_id"] == 41 and "POR CONFIRMAR" in s["texto"] and s["responde_a_id"] is None


def test_la_lista_de_avisos_para_citar_sirve_para_cualquier_registro(monkeypatch):
    chat = _Chat()
    monkeypatch.setattr(avisos_chat, "opcional", _modulos(**{"conversaciones.v1": chat}))
    for entidad in ("doc:12", "evento:9"):
        lista = asyncio.run(avisos_chat._avisos_de(entidad))
        assert [x["id"] for x in lista] == [700] and lista[0]["tema"] == "Documentos enviados"
        assert lista[0]["resumen"] == "📤 DOCUMENTO ENVIADO"


def test_redaccion_v1_ofrece_lo_que_las_fichas_necesitan():
    for nombre in ("copias_telegram", "telegram_gobernable", "quitar_de_telegram", "avisos_de",
                   "vista_previa_actividad", "vista_previa_documento", "reenviar_documento",
                   "reenviar_actividad"):
        assert hasattr(avisos_chat.REDACCION_V1, nombre), nombre
