"""backend/tests/test_plazos_y_agenda_2026_11_23.py: lo agendado, solo en «Agenda» y con el documento recibido que lo
originó; los vencidos, en UN resumen por pasada en «Notificaciones · Plazos» (2026-11-23, Edison y el diputado: «y compartir
el doc recibido por aquí también»; 15 a 25 vencidos de golpe tapaban lo importante). servicios/avisos_chat.py,
eventos_sistema.py y redaccion_chat.py. Sin base de datos."""
import asyncio
import os
from datetime import date
from types import SimpleNamespace as NS

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "x" * 40)

from app.servicios import avisos_chat, eventos_sistema, redaccion_chat  # noqa: E402


class _Modulos:
    def __init__(self, **contratos):
        self.contratos = contratos

    def __call__(self, nombre):
        return self.contratos.get(nombre)


def _fabrica(clave):
    return next(r for r in eventos_sistema.FABRICA if r["de_fabrica"] == clave)


# --- lo agendado, solo en «Agenda» --------------------------------------------------------------------------------------


def test_lo_agendado_ya_no_sale_en_atendidos_agendados():
    r = _fabrica("canal-atendidos-agendados")
    assert r["activa"] is False
    # La actividad confirmada sí sale en «Agenda» (las reglas de siempre siguen encendidas).
    assert _fabrica("canal-agenda")["activa"] is True and _fabrica("canal-agenda")["destino"] == "canal:agenda"


def test_la_actividad_confirmada_lleva_su_ficha_y_el_documento_recibido(monkeypatch):
    async def ficha(eid, ocurrencia=None):
        return f"/fichas/{eid}.png"

    async def detalle(eid):
        return {"vinculos": [{"id": "entrada:7"}, {"id": "doc:3"}, {"id": "entrada:8"}]}

    async def adjuntos(eid):
        return [{"nombre": f"REC-{eid}.pdf", "ruta": f"/r/{eid}.pdf"}]

    monkeypatch.setattr(avisos_chat, "opcional", _Modulos(**{
        "agenda.v1": NS(ficha=ficha, detalle_evento=detalle), "recibidos.v1": NS(adjuntos=adjuntos)}))
    esperado = [{"nombre": "Ficha.png", "ruta": "/fichas/9.png"}, {"nombre": "REC-7.pdf", "ruta": "/r/7.pdf"},
                {"nombre": "REC-8.pdf", "ruta": "/r/8.pdf"}]
    assert asyncio.run(avisos_chat.adjuntos_de("evento.creado", "evento:9", {})) == esperado
    # El recordatorio también: reemplaza al aviso anterior del tema y no puede dejarlo sin el documento.
    assert asyncio.run(avisos_chat.adjuntos_de("evento.recordatorio", "evento:9", {"inicio": "2026-11-30T09:00:00-05:00"})) == esperado


def test_una_actividad_sin_recibido_lleva_solo_su_ficha(monkeypatch):
    async def ficha(eid, ocurrencia=None):
        return "/fichas/4.png"

    async def detalle(eid):
        return {"vinculos": []}

    monkeypatch.setattr(avisos_chat, "opcional", _Modulos(**{"agenda.v1": NS(ficha=ficha, detalle_evento=detalle)}))
    assert asyncio.run(avisos_chat.adjuntos_de("evento.creado", "evento:4", {})) == [{"nombre": "Ficha.png", "ruta": "/fichas/4.png"}]
    # Un Minka sin `detalle_evento`: la ficha, como antes.
    monkeypatch.setattr(avisos_chat, "opcional", _Modulos(**{"agenda.v1": NS(ficha=ficha)}))
    assert asyncio.run(avisos_chat.adjuntos_de("evento.creado", "evento:4", {})) == [{"nombre": "Ficha.png", "ruta": "/fichas/4.png"}]


# --- los vencidos, en un resumen ----------------------------------------------------------------------------------------


RESUMEN = {"fecha": "2026-11-23", "n": 3, "ruta": "/recibidos?vencidas=1", "recibidos": [
    {"id": 1, "documento": "OFICIO N.° 12-2026", "remitente": "Municipalidad Distrital", "asunto": "Pide apoyo para la obra", "plazo": "2026-11-20"},
    {"id": 2, "documento": "CARTA N.° 3", "remitente": "Asociación de Productores", "asunto": "Reunión", "plazo": "2026-11-21"},
    {"id": 3, "documento": "", "remitente": "", "asunto": "", "plazo": ""}]}


def test_los_vencidos_tienen_su_regla_de_resumen_y_la_de_uno_por_uno_se_apaga():
    assert "entrada.vencidas" in eventos_sistema.VOCABULARIO
    r = _fabrica("canal-notificaciones-vencidos")
    assert (r["evento"], r["accion"], r["destino"], r["activa"]) == ("entrada.vencidas", "publicar", "canal:atendidos-agendados", True)
    assert _fabrica("canal-recibidos-vencido")["activa"] is False
    # La campana de quien administra sigue (no es el chat).
    assert _fabrica("entrada-vencida-admin")["activa"] is True


def test_el_resumen_se_escribe_en_un_solo_aviso():
    texto = redaccion_chat.vencidos(RESUMEN, date(2026, 11, 23))
    assert texto.startswith("⏰ *PLAZOS VENCIDOS SIN RESPUESTA (3)*")
    assert "- OFICIO N.° 12-2026 · venció 20/11" in texto
    assert "  👤 Municipalidad Distrital" in texto
    assert "  📝 «Pide apoyo para la obra»" in texto
    assert "- CARTA N.° 3 · venció 21/11" in texto
    assert "- Recibido" in texto   # sin datos, al menos una línea
    assert "Requiere atención: No" in texto   # cómo se silencia
    assert redaccion_chat.firma_de("entrada.vencidas") == "Plazos"


def test_el_asunto_va_entero_por_largo_que_sea():
    """2026-12-03 (el diputado, por Edison): salía cortado en 70 caracteres con «…»; ahora se escribe entero."""
    asunto = ("Solicitud de reunión para gestionar el apoyo a la implementación de la mejora de los servicios educativos "
              "de la institución educativa N.° 38000 del distrito de Ayacucho, provincia de Huamanga")
    texto = redaccion_chat.vencidos({"fecha": "2026-12-03", "n": 1, "recibidos": [
        {"id": 9, "documento": "CARTA N.° 00954-2026-SG/SICASMIGRA", "remitente": "Yasser Boularte Zarate",
         "asunto": asunto, "plazo": "2026-12-02"}]}, date(2026, 12, 3))
    assert f"«{asunto}»" in texto and "…" not in texto


def test_con_asuntos_muy_largos_entran_menos_recibidos_pero_enteros():
    """Nunca un asunto a medias: lo que no cabe en el mensaje se cuenta al final (2026-12-03)."""
    asunto = "A" * 600
    muchos = {"fecha": "2026-12-03", "n": 12, "recibidos": [
        {"id": i, "documento": f"OFICIO {i}", "remitente": "Entidad", "asunto": asunto, "plazo": "2026-12-01"} for i in range(12)]}
    texto = redaccion_chat.vencidos(muchos, date(2026, 12, 3))
    assert len(texto) < 4000
    cabidos = texto.count(f"«{asunto}»")
    assert 0 < cabidos < 12 and f"- y {12 - cabidos} más en la Mesa de Partes" in texto
    assert "…" not in texto   # ninguno salió recortado


def test_el_resumen_largo_se_corta_y_dice_cuantos_faltan():
    largo = {"fecha": "2026-11-23", "n": 35, "recibidos": [
        {"documento": f"OFICIO {i}", "remitente": "X", "asunto": "Y", "plazo": "2026-11-20"} for i in range(30)]}
    texto = redaccion_chat.vencidos(largo, date(2026, 11, 23))
    assert texto.count("\n- OFICIO") == redaccion_chat.MAX_VENCIDOS_EN_EL_AVISO
    assert "- y 15 más en la Mesa de Partes" in texto
    assert len(texto) < 4000   # cabe en un mensaje de Telegram


def test_componer_el_resumen_no_busca_un_recibido(monkeypatch):
    monkeypatch.setattr("tiqsi.modulo.opcional", lambda nombre: (_ for _ in ()).throw(AssertionError(nombre)))
    texto = asyncio.run(redaccion_chat.componer(None, "entrada.vencidas", "", RESUMEN))
    assert texto.startswith("⏰ *PLAZOS VENCIDOS SIN RESPUESTA (3)*")


def test_el_resumen_lleva_el_documento_de_cada_recibido_vencido(monkeypatch):
    """2026-12-03 (el diputado, por Edison: «con documentos»): desde que los vencidos salen juntos el aviso iba sin
    archivos. Con varios, el principal de cada uno; los anexos se abren en la Mesa de Partes."""
    async def adjuntos(eid):
        return [{"nombre": f"REC-{eid}.pdf", "ruta": f"/x/REC-{eid}.pdf"},
                {"nombre": f"ADJ-{eid}.pdf", "ruta": f"/x/ADJ-{eid}.pdf"}]

    monkeypatch.setattr(avisos_chat, "opcional", _Modulos(**{"recibidos.v1": NS(adjuntos=adjuntos)}))
    assert asyncio.run(avisos_chat.adjuntos_de("entrada.vencidas", "", RESUMEN)) == [
        {"nombre": "REC-1.pdf", "ruta": "/x/REC-1.pdf"},
        {"nombre": "REC-2.pdf", "ruta": "/x/REC-2.pdf"},
        {"nombre": "REC-3.pdf", "ruta": "/x/REC-3.pdf"}]


def test_si_vencio_uno_solo_van_su_documento_y_sus_anexos(monkeypatch):
    async def adjuntos(eid):
        return [{"nombre": "REC-9.pdf", "ruta": "/x/REC-9.pdf"}, {"nombre": "ADJ-9.pdf", "ruta": "/x/ADJ-9.pdf"}]

    monkeypatch.setattr(avisos_chat, "opcional", _Modulos(**{"recibidos.v1": NS(adjuntos=adjuntos)}))
    uno = {"fecha": "2026-12-03", "n": 1, "recibidos": [{"id": 9, "documento": "CARTA", "asunto": "X", "plazo": "2026-12-02"}]}
    assert asyncio.run(avisos_chat.adjuntos_de("entrada.vencidas", "", uno)) == [
        {"nombre": "REC-9.pdf", "ruta": "/x/REC-9.pdf"}, {"nombre": "ADJ-9.pdf", "ruta": "/x/ADJ-9.pdf"}]


def test_sin_mesa_de_partes_el_resumen_sale_igual_sin_archivos(monkeypatch):
    monkeypatch.setattr(avisos_chat, "opcional", _Modulos())
    assert asyncio.run(avisos_chat.adjuntos_de("entrada.vencidas", "", RESUMEN)) == []


# --- el aviso DIARIO de lo que está por vencer (2026-12-03) --------------------------------------------------------------


DIARIO = {"fecha": "2026-12-03", "recibidos": [
    {"id": 11, "documento": "OFICIO N.° 7", "remitente": "GORE Ayacucho",
     "asunto": "Solicita interceder ante el MEF por la continuidad de la obra del puente de Huanta", "plazo": "2026-12-03"},
    {"id": 12, "documento": "CARTA N.° 2", "remitente": "AMPE", "asunto": "Invita al encuentro de alcaldes", "plazo": "2026-12-04"},
    {"id": 13, "documento": "OFICIO N.° 9", "remitente": "UGEL", "asunto": "Pide la plaza docente", "plazo": "2026-12-09"}],
    "tareas": [{"titulo": "Responder a la UGEL", "responsable": "Ana", "vence": "2026-12-04"}]}


def test_el_aviso_diario_dice_de_que_trata_cada_recibido():
    """2026-12-03 (el diputado, por Edison): decía el documento y quién envía, nunca el asunto."""
    texto = redaccion_chat.plazos(DIARIO, date(2026, 12, 3))
    assert "- OFICIO N.° 7 · vence 03/12/2026 (vence hoy)" in texto
    assert "  👤 GORE Ayacucho" in texto
    assert "  📝 «Solicita interceder ante el MEF por la continuidad de la obra del puente de Huanta»" in texto
    assert "📋 TAREAS ABIERTAS:" in texto and "- Responder a la UGEL · Ana" in texto
    assert "…" not in texto


def test_el_aviso_diario_lleva_el_documento_de_lo_que_vence_hoy_o_manana(monkeypatch):
    """Sale cada mañana con lo de los próximos 7 días: mandar el PDF de todos subiría los mismos archivos siete días
    seguidos. Van los de hoy y mañana, que son los que ya toca atender (2026-12-03)."""
    async def adjuntos(eid):
        return [{"nombre": f"REC-{eid}.pdf", "ruta": f"/x/REC-{eid}.pdf"}]

    monkeypatch.setattr(avisos_chat, "opcional", _Modulos(**{"recibidos.v1": NS(adjuntos=adjuntos)}))
    assert asyncio.run(avisos_chat.adjuntos_de("agenda.plazos", "", DIARIO)) == [
        {"nombre": "REC-11.pdf", "ruta": "/x/REC-11.pdf"},   # vence hoy
        {"nombre": "REC-12.pdf", "ruta": "/x/REC-12.pdf"}]   # vence mañana
    # El del día 9 no sube todavía: se abre con el botón «Abrir» del aviso.
    assert avisos_chat._ids_que_vencen_ya(DIARIO) == [11, 12]


def test_sin_la_fecha_del_aviso_diario_van_los_que_tienen_plazo(monkeypatch):
    """Un aviso de antes, sin `fecha`: no se adivina el corte, van los que tengan plazo (y el tope los limita)."""
    sin_fecha = {"recibidos": [{"id": 11, "plazo": "2026-12-03"}, {"id": 12, "plazo": ""}]}
    assert avisos_chat._ids_que_vencen_ya(sin_fecha) == [11]


def test_la_tarjeta_del_resumen():
    t = avisos_chat.tarjeta_de("entrada.vencidas", RESUMEN)
    assert t["que"] == "Plazos vencidos" and t["icono"] == "vencido" and t["titulo"] == "3 recibidos sin respuesta"
    assert avisos_chat.tarjeta_de("entrada.vencidas", {"n": 1})["titulo"] == "1 recibido sin respuesta"


def test_el_resumen_sale_a_su_tema_con_abrir_la_lista(monkeypatch):
    salidas = []

    async def canal(clave):
        return {"id": 58, "archivado": False, "nombre": "Notificaciones · Plazos"} if clave == "atendidos-agendados" else None

    async def salida(sesion, tipo, datos):
        salidas.append((tipo, datos))

    monkeypatch.setattr(avisos_chat, "opcional", _Modulos(**{"conversaciones.v1": NS(canal=canal)}))
    monkeypatch.setattr(avisos_chat, "salida", salida)
    monkeypatch.setattr("tiqsi.modulo.opcional", lambda nombre: None)
    regla = NS(**{k: v for k, v in _fabrica("canal-notificaciones-vencidos").items() if k in ("destino", "texto", "de_fabrica")})
    ev = NS(id=1, nombre="entrada.vencidas", entidad="", datos=RESUMEN)
    assert asyncio.run(avisos_chat.publicar_por_regla(None, regla, ev)) == "publicar→canal:58"
    tipo, datos = salidas[0]
    assert tipo == "conversaciones.publicar" and datos["canal_id"] == 58 and datos["adjuntos"] == []
    assert datos["acciones"] == [{"texto": "Abrir", "ruta": "/recibidos?vencidas=1"}]
    assert datos["texto"].startswith("⏰ *PLAZOS VENCIDOS SIN RESPUESTA (3)*") and datos["tarjeta"]["firma"] == "Plazos"


# --- pocos van sueltos, muchos en un resumen (2026-12-03) -----------------------------------------------------------------


def test_la_regla_del_vencido_suelto_solo_salta_cuando_son_pocos():
    """2026-12-03 (el diputado, por Edison: «si son menos de 5 sería bueno que mande por separado con sus documentos»).
    La Mesa de Partes pone `aparte` y la condición elige: las dos reglas nunca cuentan lo mismo dos veces."""
    r = _fabrica("canal-notificaciones-vencido-solo")
    assert (r["evento"], r["accion"], r["destino"], r["activa"]) == ("entrada.vencida", "publicar", "canal:atendidos-agendados", True)
    assert r["condicion"] == {"aparte": "si"}
    assert eventos_sistema.cumple(r["condicion"], {"aparte": "si"}) is True
    assert eventos_sistema.cumple(r["condicion"], {"aparte": "no"}) is False
    assert eventos_sistema.cumple(r["condicion"], {}) is False   # un evento de antes del cambio: sigue yendo al resumen
    # El resumen no tiene condición: Punku solo lo emite cuando son cinco o más.
    assert _fabrica("canal-notificaciones-vencidos")["condicion"] == {}


def test_la_regla_del_por_vencer_suelto_publica_en_plazos():
    r = _fabrica("canal-plazos-por-vencer-solo")
    assert (r["evento"], r["accion"], r["destino"], r["activa"]) == ("entrada.por_vencer", "publicar", "canal:plazos", True)
    assert "entrada.por_vencer" in eventos_sistema.VOCABULARIO


def test_el_aviso_suelto_es_la_ficha_entera_del_recibido():
    """No una línea: la misma ficha del aviso de cuando llegó, con su cabecera de plazo."""
    d = {"documento": "CARTA N.° 9", "remitente": "FENDUP", "asunto": "Solicita una audiencia con el Ministerio",
         "plazo": "2026-12-05", "atencion": "responder"}
    vencido = redaccion_chat.recibido({**d, "plazo": "2026-12-01"}, date(2026, 12, 3), "vencida")
    assert vencido.startswith("⏰ *VENCIÓ EL PLAZO SIN RESPUESTA*") and "📝 ASUNTO:" in vencido
    por_vencer = redaccion_chat.recibido(d, date(2026, 12, 3), "por_vencer")
    assert por_vencer.startswith("⏳ *PLAZO POR VENCER*")
    assert "📄 *CARTA N.° 9*" in por_vencer and "Solicita una audiencia con el Ministerio" in por_vencer
    assert "⏳ *PLAZO:* 05/12/2026 (2 días)" in por_vencer and "✅ *ACCIÓN REQUERIDA:* Responder por escrito." in por_vencer


def test_el_aviso_suelto_lleva_los_archivos_del_recibido(monkeypatch):
    async def adjuntos(eid):
        return [{"nombre": f"REC-{eid}.pdf", "ruta": f"/x/REC-{eid}.pdf"}, {"nombre": f"ADJ-{eid}.pdf", "ruta": f"/x/ADJ-{eid}.pdf"}]

    monkeypatch.setattr(avisos_chat, "opcional", _Modulos(**{"recibidos.v1": NS(adjuntos=adjuntos)}))
    # El vencido suelto, con su documento y sus anexos, como el aviso de cuando llegó.
    assert asyncio.run(avisos_chat.adjuntos_de("entrada.vencida", "entrada:9", {"aparte": "si"})) == [
        {"nombre": "REC-9.pdf", "ruta": "/x/REC-9.pdf"}, {"nombre": "ADJ-9.pdf", "ruta": "/x/ADJ-9.pdf"}]
    # El de por vencer se repite cada mañana: sus archivos solo cuando vence hoy o mañana.
    assert asyncio.run(avisos_chat.adjuntos_de("entrada.por_vencer", "entrada:9", {"vence_ya": "si"})) == [
        {"nombre": "REC-9.pdf", "ruta": "/x/REC-9.pdf"}, {"nombre": "ADJ-9.pdf", "ruta": "/x/ADJ-9.pdf"}]
    assert asyncio.run(avisos_chat.adjuntos_de("entrada.por_vencer", "entrada:9", {"vence_ya": "no"})) == []


def test_la_tarjeta_del_aviso_suelto():
    t = avisos_chat.tarjeta_de("entrada.por_vencer", {"remitente": "FENDUP", "asunto": "Solicita audiencia", "plazo": "2026-12-05"})
    assert t["que"] == "Por vencer" and t["icono"] == "vencido" and t["titulo"] == "FENDUP"


# --- la migración de las reglas ya sembradas ----------------------------------------------------------------------------


def test_se_apagan_solo_las_reglas_que_siguen_como_vinieron():
    reglas = [
        NS(id=36, de_fabrica="canal-atendidos-agendados", activa=True, destino="canal:atendidos-agendados"),
        NS(id=28, de_fabrica="canal-recibidos-vencido", activa=False, destino="canal:{tema_chat}"),   # ya la apagó alguien
        NS(id=40, de_fabrica="canal-recibidos-vencido", activa=True, destino="canal:otro"),            # la cambió alguien
    ]
    cambios = avisos_chat.cambios_de_plazos(reglas)
    assert list(cambios) == [36] and cambios[36]["activa"] is False and "solo a «Agenda»" in cambios[36]["nombre"]
    assert avisos_chat.cambios_de_plazos([NS(id=28, de_fabrica="canal-recibidos-vencido", activa=True, destino="canal:{tema_chat}")])[28]["activa"] is False


def test_la_migracion_corre_una_sola_vez(monkeypatch):
    class _Res:
        def __init__(self, filas):
            self.filas = filas

        def scalars(self):
            return iter(self.filas)

    regla = NS(id=36, de_fabrica="canal-atendidos-agendados", activa=True, destino="canal:atendidos-agendados", nombre="x")

    class _Sesion:
        def __init__(self):
            self.ajustes, self.commits = {}, 0

        async def get(self, _modelo, clave):
            return self.ajustes.get(clave["clave"])

        async def execute(self, _):
            return _Res([regla])

        def add(self, fila):
            self.ajustes[fila.clave] = fila

        async def commit(self):
            self.commits += 1

    s = _Sesion()
    assert asyncio.run(avisos_chat.reglas_de_plazos(s)) == 1
    assert regla.activa is False and s.commits == 1 and avisos_chat.AJUSTE_PLAZOS in s.ajustes
    regla.activa = True   # alguien la volvió a encender: la migración no vuelve a correr
    assert asyncio.run(avisos_chat.reglas_de_plazos(s)) == 0 and regla.activa is True
