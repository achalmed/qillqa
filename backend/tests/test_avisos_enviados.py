"""backend/tests/test_avisos_enviados.py: el aviso de un documento ENVIADO lleva el documento, sus adjuntos y sus cargos
de recepción (2026-11-10, Edison: «si un documento fue enviado, también considerar enviar su cargo y sus adjuntos cuando
corresponda»), y el cargo que llega después publica otra vez el «Enviado» con él (`documento.cargo`;
servicios/avisos_chat.py, eventos_sistema.py, redaccion_chat.py). Sin base de datos."""
import asyncio
import os
from types import SimpleNamespace as NS

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "x" * 40)

from app.servicios import avisos_chat, eventos_sistema, redaccion_chat  # noqa: E402


class _Modulos:
    def __init__(self, **contratos):
        self.contratos = contratos

    def __call__(self, nombre):
        return self.contratos.get(nombre)


ENVIO = [{"nombre": "FIRM-OF-0152-2026-2027_Pedido.pdf", "ruta": "/d/FIRM.pdf", "clase": "documento"},
         {"nombre": "ADJ-OF-0152-2026-2027_Cuadro.pdf", "ruta": "/d/ADJ.pdf", "clase": "adjunto"},
         {"nombre": "CR-OF-0152-2026-2027_UGEL.pdf", "ruta": "/d/CR.pdf", "clase": "cargo"}]


async def _entregable(did):
    return {"id": did, "ruta": "/d/FIRM.pdf", "firmado": True}


async def _archivos_del_envio(did):
    return ENVIO if did == 12 else []


def _adjuntos(*x):
    return asyncio.run(avisos_chat.adjuntos_de(*x))


def test_lo_enviado_lleva_el_documento_sus_adjuntos_y_su_cargo(monkeypatch):
    monkeypatch.setattr(avisos_chat, "opcional", _Modulos(**{"documentos.v1": NS(entregable=_entregable,
                                                                                  archivos_del_envio=_archivos_del_envio)}))
    esperado = [{"nombre": a["nombre"], "ruta": a["ruta"]} for a in ENVIO]
    assert _adjuntos("documento.estado", "doc:12", {"estado": "ENVIADO"}) == esperado
    assert _adjuntos("documento.cargo", "doc:12", {"estado": "ENVIADO"}) == esperado
    # Los demás estados no cambian: lo numerado y lo firmado, solo su PDF; en revisión, nada.
    assert _adjuntos("documento.estado", "doc:12", {"estado": "FIRMADO"}) == [{"nombre": "FIRM.pdf", "ruta": "/d/FIRM.pdf"}]
    assert _adjuntos("documento.numerado", "doc:12", {}) == [{"nombre": "FIRM.pdf", "ruta": "/d/FIRM.pdf"}]
    assert _adjuntos("documento.estado", "doc:12", {"estado": "EN_REVISION"}) == []


def test_sin_la_funcion_nueva_lo_enviado_lleva_su_pdf_como_antes(monkeypatch):
    monkeypatch.setattr(avisos_chat, "opcional", _Modulos(**{"documentos.v1": NS(entregable=_entregable)}))
    assert _adjuntos("documento.estado", "doc:12", {"estado": "ENVIADO"}) == [{"nombre": "FIRM.pdf", "ruta": "/d/FIRM.pdf"}]
    assert _adjuntos("documento.cargo", "doc:12", {"estado": "ENVIADO"}) == [{"nombre": "FIRM.pdf", "ruta": "/d/FIRM.pdf"}]

    async def roto(_):
        raise RuntimeError("apagado")
    monkeypatch.setattr(avisos_chat, "opcional", _Modulos(**{"documentos.v1": NS(archivos_del_envio=roto)}))
    assert _adjuntos("documento.estado", "doc:12", {"estado": "ENVIADO"}) == []   # nunca hace fallar el aviso


def test_con_muchos_adjuntos_el_documento_y_los_cargos_no_se_quedan_fuera():
    archivos = ([{"nombre": "DOC", "ruta": "/d", "clase": "documento"}]
                + [{"nombre": f"ADJ{i}", "ruta": f"/a{i}", "clase": "adjunto"} for i in range(7)]
                + [{"nombre": "CR1", "ruta": "/c1", "clase": "cargo"}, {"nombre": "CR2", "ruta": "/c2", "clase": "cargo"}])
    assert [a["nombre"] for a in avisos_chat.con_tope_del_envio(archivos)] == ["DOC", "ADJ0", "ADJ1", "ADJ2", "CR1", "CR2"]
    assert [a["nombre"] for a in avisos_chat.con_tope_del_envio(archivos[:3])] == ["DOC", "ADJ0", "ADJ1"]
    assert avisos_chat.con_tope_del_envio([]) == []


def test_la_tarjeta_y_el_texto_del_envio_con_su_cargo(monkeypatch):
    assert avisos_chat.tarjeta_de("documento.cargo", {"numero": "OF-0152", "asunto": "Pedido", "estado": "ENVIADO"}) == {
        "que": "Enviado", "icono": "enviado", "titulo": "OF-0152", "detalle": "Pedido", "meta": ["con cargo de recepción"]}
    assert "documento.cargo" in eventos_sistema.VOCABULARIO
    assert redaccion_chat.firma_de("documento.cargo") == "Documentos"

    async def descripciones(ids):
        return {12: {"mostrado": "OF-0152-2026-2027", "asunto": "Pedido de información", "destinatario": "Director",
                     "institucion": "UGEL Huanta", "expediente_entidad": "2026-0012345", "responsable_id": None}}

    import tiqsi.modulo
    monkeypatch.setattr(tiqsi.modulo, "opcional", _Modulos(**{"documentos.v1": NS(descripciones=descripciones)}))
    texto = asyncio.run(redaccion_chat.componer(None, "documento.cargo", "doc:12", {"estado": "ENVIADO"}))
    enviado = asyncio.run(redaccion_chat.componer(None, "documento.estado", "doc:12", {"estado": "ENVIADO"}))
    assert texto == enviado and "DOCUMENTO ENVIADO" in texto and "2026-0012345" in texto


def test_el_cargo_tardio_publica_otra_vez_por_las_reglas_del_enviado(monkeypatch):
    reglas = [NS(id=1, condicion={"estado": ["FIRMADO", "APROBADO"]}), NS(id=2, condicion={"estado": "ENVIADO"}),
              NS(id=3, condicion={"estado": ["FIRMADO", "ENVIADO"]})]

    class Sesion:
        async def execute(self, _q):
            return NS(scalars=lambda: NS(all=lambda: reglas))

    publicadas = []

    async def publicar(sesion, regla, ev):
        publicadas.append((regla.id, ev.nombre))
        return f"publicar→canal:{30 + regla.id}"

    monkeypatch.setattr(avisos_chat, "publicar_por_regla", publicar)
    ev = NS(nombre="documento.cargo", entidad="doc:12", datos={"estado": "ENVIADO", "numero": "OF-0152"}, acciones=[])
    assert asyncio.run(avisos_chat.republicar_con_el_cargo(Sesion(), ev)) == ["2:publicar→canal:32", "3:publicar→canal:33"]
    assert publicadas == [(2, "documento.cargo"), (3, "documento.cargo")]
    assert ev.acciones == ["2:publicar→canal:32", "3:publicar→canal:33"]   # así se reconoce la regla al recomponer
    assert avisos_chat.regla_del_mensaje(ev.acciones, 900, canal_id=32) == 2
    # Un documento que ya no está ENVIADO (volvió atrás antes de que llegara el evento): nada.
    otro = NS(nombre="documento.cargo", entidad="doc:12", datos={"estado": "OBSERVADO_ENVIADO"}, acciones=[])
    assert asyncio.run(avisos_chat.republicar_con_el_cargo(Sesion(), otro)) == [] and otro.acciones == []


def test_el_evento_del_cargo_que_llega_de_gestion_documental_republica(monkeypatch):
    import app.db

    llamadas = []

    class Sesion:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *_):
            return False

        async def commit(self):
            llamadas.append("commit")

    async def emitir(sesion, nombre, entidad, datos=None, clave=None, usuario=None, usuario_id=None):
        return NS(nombre=nombre, entidad=entidad, datos=datos, clave=clave, acciones=[], repartido_en=None)

    async def republicar(sesion, ev):
        llamadas.append(("republicar", ev.entidad, ev.clave))
        return []

    monkeypatch.setattr(app.db, "SesionAsincrona", Sesion)
    monkeypatch.setattr(eventos_sistema, "emitir", emitir)
    monkeypatch.setattr(avisos_chat, "republicar_con_el_cargo", republicar)
    evento = NS(origen="qillqasqa", tipo="documento.cargo",
                datos={"entidad": "doc:12", "emitido_por": 3, "clave": "doc:12:cargo:40", "estado": "ENVIADO"})
    asyncio.run(eventos_sistema.desde_qillqasqa(evento))
    assert llamadas == [("republicar", "doc:12", "doc:12:cargo:40"), "commit"]


def test_la_imagen_del_documento_va_en_cada_estado(monkeypatch):
    """2026-11-12, Edison: en revisión, solo la imagen sin firma; por firmar, la imagen sin firma y el PDF; firmado, la
    imagen del firmado y su PDF (2026-11-17); enviado, la imagen del firmado delante de sus archivos."""
    pedidas = []

    async def _imagen(did, firmado=True):
        pedidas.append(firmado)
        return {"nombre": "OF.png", "ruta": f"/c/{'firm' if firmado else 'gen'}.png"}

    monkeypatch.setattr(avisos_chat, "opcional", _Modulos(**{"documentos.v1": NS(
        entregable=_entregable, archivos_del_envio=_archivos_del_envio, imagen_del_documento=_imagen)}))
    gen, firm = {"nombre": "OF.png", "ruta": "/c/gen.png"}, {"nombre": "OF.png", "ruta": "/c/firm.png"}
    pdf = {"nombre": "FIRM.pdf", "ruta": "/d/FIRM.pdf"}
    assert _adjuntos("documento.estado", "doc:12", {"estado": "EN_REVISION"}) == [gen]
    assert _adjuntos("documento.numerado", "doc:12", {}) == [gen, pdf]
    # Lo aprobado, con su imagen y su PDF para firmarlo (2026-11-23, Edison: salía solo la imagen).
    assert _adjuntos("documento.estado", "doc:12", {"estado": "APROBADO"}) == [gen, pdf]
    # Lo firmado, con la imagen del firmado (2026-11-17, Edison: salía la del documento sin firmar).
    assert _adjuntos("documento.estado", "doc:12", {"estado": "FIRMADO"}) == [firm, pdf]
    assert _adjuntos("documento.estado", "doc:12", {"estado": "ENVIADO"}) == [firm, *[{"nombre": a["nombre"], "ruta": a["ruta"]} for a in ENVIO]]
    assert _adjuntos("documento.estado", "doc:12", {"estado": "BORRADOR"}) == []


def test_lo_respondido_y_la_solicitud_llevan_sus_documentos(monkeypatch):
    async def _imagen(did, firmado=True):
        return None

    async def _adjuntos_rec(eid):
        return [{"nombre": f"REC-{eid}.pdf", "ruta": f"/r/{eid}.pdf"}]

    async def _detalle(eid):
        return {"vinculos": [{"id": "entrada:7"}, {"id": "doc:3"}]}

    monkeypatch.setattr(avisos_chat, "opcional", _Modulos(**{
        "documentos.v1": NS(entregable=_entregable, imagen_del_documento=_imagen),
        "recibidos.v1": NS(adjuntos=_adjuntos_rec), "agenda.v1": NS(detalle_evento=_detalle)}))
    assert _adjuntos("entrada.respondida", "entrada:5", {"documento": "doc:12"}) == [
        {"nombre": "FIRM.pdf", "ruta": "/d/FIRM.pdf"}, {"nombre": "REC-5.pdf", "ruta": "/r/5.pdf"}]
    assert _adjuntos("evento.solicitado", "evento:9", {}) == [{"nombre": "REC-7.pdf", "ruta": "/r/7.pdf"}]


def test_el_aviso_de_un_recibido_pasa_a_su_tema_nuevo(monkeypatch):
    class _Res:
        def scalars(self):
            return [NS(id=1, nombre="entrada.registrada"), NS(id=2, nombre="entrada.respondida")]

    class _Sesion:
        async def execute(self, _):
            return _Res()

    async def _ficha(eid):
        return {"tema_chat": "recibidos-region"}

    async def _canal(clave):
        return {"id": 40, "archivado": False} if clave == "recibidos-region" else None

    async def _adj(eid):
        return [{"nombre": "R.pdf", "ruta": "/r.pdf"}]

    monkeypatch.setattr(avisos_chat, "opcional", _Modulos(**{"recibidos.v1": NS(ficha=_ficha, adjuntos=_adj),
                                                             "conversaciones.v1": NS(canal=_canal)}))
    filas = [{"id": 7, "canal_id": 30, "evento_sistema_id": 1}, {"id": 8, "canal_id": 31, "evento_sistema_id": 2},
             {"id": 9, "canal_id": 40, "evento_sistema_id": 1}]
    assert asyncio.run(avisos_chat._mover_si_cambio_de_tema(_Sesion(), "entrada:5", filas)) == [{"id": 7, "canal_id": 40, "adjuntos": [{"nombre": "R.pdf", "ruta": "/r.pdf"}]}]


def test_el_envio_parcial_dice_a_quien_ya_llego():
    """Cada entrega publica el aviso de Enviados con a quién ya llegó (2026-11-12, Edison: «actualizar el mensaje a medida
    que se va enviando a los demás destinatarios, de manera que diga que se envió a todos cuando se termine»)."""
    entrega = [{"quien": "Wilfredo Oscorima Núñez", "rol": "destinatario", "entregado": False, "como": "", "fecha": ""},
               {"quien": "Director de la DREA", "rol": "copia", "entregado": True, "como": "en mesa de partes", "fecha": "2026-11-11"}]
    d = {"numero": "OF-0214", "asunto": "Reunión", "destinatario": "Wilfredo Oscorima Núñez", "entrega": entrega}
    texto = redaccion_chat.documento(d, "ENVIO_PARCIAL")
    assert "DOCUMENTO ENVIADO A 1 DE 2" in texto and "Entregado a 1 de 2" in texto
    assert "✅ Director de la DREA (copia) · en mesa de partes, 11/11" in texto and "⏳ Wilfredo Oscorima Núñez · pendiente" in texto
    todos = redaccion_chat.documento({**d, "entrega": [{**e, "entregado": True} for e in entrega]}, "ENVIADO")
    assert "Entregado a todos (2)" in todos and "DOCUMENTO ENVIADO" in todos
    # Con un solo destino no hay lista (el aviso ya lo dice).
    assert redaccion_chat.lineas_entrega(entrega[:1]) == []
    assert avisos_chat.tarjeta_de("documento.cargo", {"parcial": True, "numero": "OF-0214"}, "")["que"] == "Enviado en parte"
