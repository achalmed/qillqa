"""Chat (2026-10-13): tarjetas ordenadas de lo que publica el sistema, la programación del día, lo
que mira cada pestaña (para no avisar lo que ya se tiene delante) y los temas nuevos de fábrica."""
import asyncio

from minka import programacion
from rimay import chat
from app.servicios import avisos_chat, difusor, eventos_sistema


def test_tarjeta_numerado_sin_repetir_el_numero():
    t = avisos_chat.tarjeta_de("documento.numerado", {"numero": "Oficio N°0142-2026", "asunto": "Traslada y solicita información"})
    assert t == {"que": "Numerado", "icono": "numerado", "titulo": "Oficio N°0142-2026", "detalle": "Traslada y solicita información", "meta": []}


def test_tarjeta_estado_firmado_enviado_y_otro():
    assert avisos_chat.tarjeta_de("documento.estado", {"numero": "N1", "estado": "FIRMADO", "asunto": "A"})["que"] == "Firmado"
    assert avisos_chat.tarjeta_de("documento.estado", {"numero": "N1", "estado": "ENVIADO", "asunto": "A"})["icono"] == "enviado"
    assert avisos_chat.tarjeta_de("documento.estado", {"numero": "N1", "estado": "OBSERVADO_ENVIADO"})["que"] == "Pasó a observado enviado"


def test_tarjeta_recibido_con_meta_legible():
    t = avisos_chat.tarjeta_de("entrada.registrada", {"remitente": "Ministerio X", "asunto": "Invita", "atencion": "responder", "plazo": "2026-10-14"})
    assert t["que"] == "Llegó" and t["titulo"] == "Ministerio X" and t["detalle"] == "Invita"
    assert t["meta"] == ["por responder", "plazo mié 14/10"]


def test_tarjeta_evento_y_programacion():
    t = avisos_chat.tarjeta_de("evento.creado", {"titulo": "Sesión", "inicio": "2026-10-14T10:30:00-05:00", "lugar": "Hemiciclo"})
    assert t["que"] == "Agendado" and t["meta"] == ["mié 14/10 10:30", "Hemiciclo"]
    p = avisos_chat.tarjeta_de("agenda.programacion_diaria", {"fecha": "2026-10-13", "n": 2, "resumen": "08:00 A\n10:00 B"})
    assert p["titulo"] == "mar 13/10" and p["detalle"] == "08:00 A\n10:00 B" and p["meta"] == ["2 actividad(es)"]


def test_tarjeta_de_anuncios_y_sin_tarjeta():
    t = avisos_chat.tarjeta_de("", {}, "Tarea creada: Revisar el oficio · vence lun 14/10 · Ana")
    assert t == {"que": "Tarea creada", "icono": "tarea", "titulo": "Revisar el oficio", "detalle": "", "meta": ["vence lun 14/10", "Ana"]}
    assert avisos_chat.tarjeta_de("", {}, "Reconocí un formato «Agenda»: 2 actividad(es).") == {}


def test_toda_regla_de_fabrica_publica_en_un_canal_de_fabrica():
    claves = {c["clave"] for c in chat.FABRICA}
    # Y los de la estructura del 2026-11-09: los que se adoptan por nombre (ESTRUCTURA) y los propios de la entidad.
    temas = claves | set(chat.ESTRUCTURA) | {t["clave"] for t in chat.temas_propios()}
    for r in eventos_sistema.FABRICA:
        if r["accion"] == "publicar":
            # Un tema de fábrica o la plantilla del tema que da la Mesa de Partes (2026-11-09: `canal:{tema_chat}`).
            assert r["destino"][6:] in temas or r["destino"] == "canal:{tema_chat}", r["de_fabrica"]
            assert r["evento"] in eventos_sistema.VOCABULARIO, r["evento"]
    # Sin nada propio de la entidad: solo genéricos, cada uno con su sección.
    assert all(chat.CATEGORIA_FABRICA.get(c["clave"]) for c in chat.FABRICA), "un tema de fábrica sin sección"
    assert set(chat.CATEGORIA_FABRICA.values()) <= set(chat.CATEGORIAS)
    assert len(claves) == len(chat.FABRICA)


def test_el_destino_de_lo_recibido_es_el_tema_que_da_la_mesa_de_partes():
    from types import SimpleNamespace as NS

    from app.servicios import avisos_chat

    regla = NS(destino="canal:{tema_chat}")
    assert avisos_chat._destino(regla, {"tema_chat": "recibidos-congreso"}) == "recibidos-congreso"
    assert avisos_chat._destino(regla, {}) == "recibidos"                 # un evento viejo, sin tema: al de siempre
    assert avisos_chat._destino(regla) == ""                               # sin el evento, no se resuelve
    assert avisos_chat._destino(NS(destino="canal:agenda")) == "agenda"


def test_programacion_resumen():
    ocs = [
        {"titulo": "Pleno", "inicio": "2026-10-13T10:00:00-05:00", "lugar": "Hemiciclo", "estado": "confirmado", "todo_el_dia": False},
        {"titulo": "Semana", "inicio": "2026-10-13T00:00:00-05:00", "estado": "confirmado", "todo_el_dia": True},
        {"titulo": "Cancelada", "inicio": "2026-10-13T08:00:00-05:00", "estado": "cancelado", "todo_el_dia": False},
    ]
    n, texto = programacion.resumen(ocs)
    assert n == 2
    assert texto == "Todo el día Semana\n10:00 Pleno · Hemiciclo"
    assert programacion.resumen([]) == (0, "")


def test_lo_que_mira_cada_pestana():
    async def caso():
        a = difusor.suscribir(901)
        b = difusor.suscribir(901)
        try:
            assert not difusor.a_la_vista(901)       # hasta que la web diga qué mira, no cuenta como a la vista
            difusor.poner_mirando(a, 5, False)
            difusor.poner_mirando(b, None, False)
            assert not difusor.a_la_vista(901) and not difusor.viendo(901, 5)
            difusor.poner_mirando(a, 5, True)
            assert difusor.a_la_vista(901) and difusor.viendo(901, 5) and not difusor.viendo(901, 6)
        finally:
            difusor.cancelar(901, a)
            difusor.cancelar(901, b)
        assert not difusor.a_la_vista(901)

    asyncio.run(caso())


def test_el_tablero_lleva_cada_aviso_a_un_solo_tema():
    """2026-11-09: un hecho, un tema. El Pleno y las comisiones no se repiten en «Agenda»; lo respondido va a «Recibidos
    atendidos»; lo numerado, a «Por firmar y enviar»; y el documento que vuelve a borrador o se archiva sale del tablero."""
    from app.servicios import eventos_sistema as es

    def destinos(evento, datos):
        return sorted(r["destino"] for r in es.FABRICA
                      if r["evento"] == evento and r["accion"] == "publicar" and r.get("activa") and es.cumple(r["condicion"], datos))

    assert destinos("evento.creado", {"tipo": "pleno"}) == ["canal:pleno"]
    assert destinos("evento.recordatorio", {"tipo": "pleno"}) == ["canal:pleno"]
    assert destinos("evento.creado", {"tipo": "comision"}) == ["canal:comisiones"]
    assert destinos("evento.recordatorio", {"tipo": "despacho"}) == ["canal:agenda"]
    assert destinos("entrada.respondida", {}) == ["canal:recibidos-atendidos"]
    assert destinos("documento.numerado", {}) == ["canal:documentos-listos"]
    assert destinos("documento.estado", {"estado": "APROBADO"}) == ["canal:documentos-listos"]
    assert destinos("documento.estado", {"estado": "OBSERVADO_ENVIADO"}) == ["canal:borradores"]
    assert destinos("documento.estado", {"estado": "BORRADOR"}) == []
    assert es.SALEN_DEL_TABLERO["documento.estado"][1] == ("BORRADOR", "ARCHIVADO")
    assert not next(r for r in es.FABRICA if r["de_fabrica"] == "telegram-proyectos-recibidos")["activa"]


def test_las_rutas_de_muestras_van_antes_que_las_de_una_regla():
    """2026-11-09: DELETE /api/reglas/muestras daba 422 porque /{rid} la tomaba primero."""
    from app.api.reglas import router

    rutas = [(r.path, sorted(r.methods)) for r in router.routes]
    i_muestras = next(i for i, (p, m) in enumerate(rutas) if p.endswith("/muestras") and "DELETE" in m)
    i_rid = next(i for i, (p, m) in enumerate(rutas) if p.endswith("/{rid}") and "DELETE" in m)
    assert i_muestras < i_rid


def test_la_programacion_del_dia_lleva_la_ficha_de_cada_actividad(monkeypatch):
    """2026-11-10 (Edison): como los avisos de la Agenda, la programación lleva debajo la ficha en imagen de cada una."""
    import asyncio

    from app.servicios import avisos_chat

    class Agenda:
        async def ficha(self, i):
            return f"/tmp/ficha-{i}.png" if i != 9 else None

    monkeypatch.setattr(avisos_chat, "opcional", lambda nombre: Agenda() if nombre == "agenda.v1" else None)
    datos = {"actividades": [{"evento_id": 3}, {"evento_id": 3}, {"evento_id": 9}, {"evento_id": 5}, {"hora": "08:00"}]}
    fichas = asyncio.run(avisos_chat.adjuntos_de("agenda.programacion_diaria", "", datos))
    assert [x["ruta"] for x in fichas] == ["/tmp/ficha-3.png", "/tmp/ficha-5.png"]   # sin repetir ni las que no se dibujan


def test_la_programacion_del_dia_va_en_una_sola_imagen(monkeypatch):
    """2026-11-14 (Edison, captura 10): en vez de una imagen por actividad, UNA con toda la programación del día, si Minka
    ya la dibuja («agenda.v1».ficha_programacion); las fichas sueltas no se piden."""
    import asyncio

    from app.servicios import avisos_chat

    pedidas = []

    class Agenda:
        async def ficha(self, i, ocurrencia=None):
            pedidas.append(i)
            return f"/tmp/ficha-{i}.png"

        async def ficha_programacion(self, datos):
            pedidas.append(("dia", datos["fecha"], len(datos["actividades"])))
            return "/tmp/programacion.png"

    monkeypatch.setattr(avisos_chat, "opcional", lambda nombre: Agenda() if nombre == "agenda.v1" else None)
    datos = {"fecha": "2026-11-13", "actividades": [{"evento_id": 3}, {"evento_id": 4}, {"evento_id": 5}]}
    fichas = asyncio.run(avisos_chat.adjuntos_de("agenda.programacion_diaria", "", datos))
    assert fichas == [{"nombre": "Programacion-2026-11-13.png", "ruta": "/tmp/programacion.png"}]
    assert pedidas == [("dia", "2026-11-13", 3)]


def test_la_ficha_de_una_serie_es_la_de_su_dia(monkeypatch):
    """2026-11-11: la programación del 11/11 llevó la ficha del 21/10 (la primera fecha de la serie). Cada actividad, la de
    su ocurrencia (o el día de la programación, en una de antes); el recordatorio, la de su inicio."""
    import asyncio

    from app.servicios import avisos_chat

    pedidas = []

    class Agenda:
        async def ficha(self, i, ocurrencia=None):
            pedidas.append((i, ocurrencia))
            return f"/tmp/ficha-{i}-{ocurrencia}.png"

    monkeypatch.setattr(avisos_chat, "opcional", lambda nombre: Agenda() if nombre == "agenda.v1" else None)
    datos = {"fecha": "2026-11-11", "actividades": [{"evento_id": 75, "ocurrencia": "2026-11-11"}, {"evento_id": 76}]}
    asyncio.run(avisos_chat.adjuntos_de("agenda.programacion_diaria", "", datos))
    assert pedidas == [(75, "2026-11-11"), (76, "2026-11-11")]
    pedidas.clear()
    asyncio.run(avisos_chat.adjuntos_de("evento.recordatorio", "evento:76", {"inicio": "2026-11-18T15:00:00-05:00"}))
    asyncio.run(avisos_chat.adjuntos_de("evento.creado", "evento:76", {"inicio": "2026-10-21T15:00:00-05:00"}))
    assert pedidas == [(76, "2026-11-18T15:00:00-05:00"), (76, None)]


# --- lo que se hace con una tarea, un evento o una pieza (2026-11-12, «funciones que faltan en los contratos») -------------

NUEVOS_DEL_2026_11_12 = ("tarea.completada", "tarea.reabierta", "tarea.comentada", "evento.reprogramado", "evento.cancelado",
                         "evento.descartado", "prensa.pieza_estado")


def test_tarjetas_de_lo_que_se_hace_con_una_tarea():
    d = {"titulo": "Responder al gremio", "responsable_id": 3, "vence": "2026-11-14T23:59:00-05:00"}
    assert avisos_chat.tarjeta_de("tarea.completada", d) == {"que": "Tarea hecha", "icono": "aprobado", "titulo": "Responder al gremio",
                                                             "detalle": "", "meta": []}
    assert avisos_chat.tarjeta_de("tarea.reabierta", d)["meta"] == ["vence sáb 14/11 23:59"]
    c = avisos_chat.tarjeta_de("tarea.comentada", {**d, "texto": "Ya se coordinó la fecha"})
    assert (c["que"], c["icono"], c["detalle"]) == ("Avance de una tarea", "seguimiento", "Ya se coordinó la fecha")


def test_tarjetas_de_lo_que_cambia_en_la_agenda():
    d = {"titulo": "Reunión con la junta", "inicio": "2026-11-25T10:00:00-05:00", "lugar": "Local comunal", "tipo": "externa"}
    r = avisos_chat.tarjeta_de("evento.reprogramado", {**d, "inicio_anterior": "2026-11-20T10:00:00-05:00"})
    assert (r["que"], r["icono"], r["meta"]) == ("Cambió de fecha", "agenda", ["mié 25/11 10:00", "antes vie 20/11 10:00", "Local comunal"])
    assert avisos_chat.tarjeta_de("evento.cancelado", d)["que"] == "Cancelado"
    assert avisos_chat.tarjeta_de("evento.descartado", d)["que"] == "Solicitud descartada"


def test_tarjeta_del_estado_de_una_pieza():
    t = avisos_chat.tarjeta_de("prensa.pieza_estado", {"titular": "Obra en Huanta", "clase": "nota_de_prensa", "estado": "publicada",
                                                       "estado_texto": "Publicada"})
    assert t == {"que": "Pieza publicada", "icono": "prensa", "titulo": "Obra en Huanta", "detalle": "", "meta": ["Nota de prensa"]}
    # Un Awana que no mandara la etiqueta: se arma del estado.
    assert avisos_chat.tarjeta_de("prensa.pieza_estado", {"titular": "X", "estado": "en_trabajo"})["que"] == "Pieza en trabajo"


def test_lo_nuevo_esta_en_el_vocabulario_y_sin_regla_de_fabrica():
    """Una regla de quien administra puede usarlos (campana, tarea, un tema); de fábrica no salen al chat: el aviso que
    ya presenta la tarea o el evento lo pone al día `propagar`, y uno más lo repetiría. Sin plantilla, el texto
    automático dice qué pasó (la redacción del equipo no tiene formato propio para ellos)."""
    for nombre in NUEVOS_DEL_2026_11_12:
        assert nombre in eventos_sistema.VOCABULARIO, nombre
        assert eventos_sistema.VOCABULARIO[nombre]["campos"][0] in ("titulo", "titular"), nombre
    # Salvo lo reprogramado (2026-11-24): su aviso nuevo reemplaza al anterior (tests/test_agenda_reprogramada.py).
    assert not [r["de_fabrica"] for r in eventos_sistema.FABRICA if r["evento"] in NUEVOS_DEL_2026_11_12 and r["evento"] != "evento.reprogramado"]
    assert avisos_chat.texto_automatico("Se canceló un evento", {"titulo": "Reunión con la junta", "estado": "cancelado"}) == (
        "Se canceló un evento: Reunión con la junta · cancelado")
    assert eventos_sistema.plantilla("Reprogramado: {titulo} · antes {inicio_anterior}",
                                     {"titulo": "Reunión", "inicio_anterior": "2026-11-20"}) == "Reprogramado: Reunión · antes 2026-11-20"


# --- «Enviar a revisión» con el aviso a la vista (2026-11-17) -----------------------------------------------------


def test_el_aviso_ajustado_a_mano_sale_tal_cual():
    import asyncio

    from app.servicios import redaccion_chat

    texto = "👀 *DOCUMENTO EN REVISIÓN*\nRevisar el segundo párrafo."
    assert asyncio.run(redaccion_chat.componer(None, "documento.estado", "doc:1", {"estado": "EN_REVISION", "aviso_texto": texto})) == texto


def test_el_administrador_puede_enviar_sin_aviso():
    import asyncio
    from types import SimpleNamespace as NS

    from app.servicios import eventos_sistema

    regla = NS(accion="telegram", texto="{numero}", destino="", nombre="r")
    ev = NS(nombre="documento.estado", entidad="doc:1", datos={"estado": "EN_REVISION", "sin_aviso_chat": True}, emitido_por=1, clave="k")
    assert asyncio.run(eventos_sistema._aplicar(None, regla, ev)).startswith("telegram→(sin aviso")


def test_volver_a_enviar_solo_repite_el_chat():
    import asyncio
    from types import SimpleNamespace as NS

    from app.servicios import eventos_sistema

    ev = NS(nombre="documento.estado", entidad="doc:1", datos={"estado": "FIRMADO", "solo_chat": True}, emitido_por=1, clave="k")
    for accion in ("notificar", "tarea"):
        assert asyncio.run(eventos_sistema._aplicar(None, NS(accion=accion, texto="", destino="", nombre="r"), ev)) == f"{accion}→(solo el chat)"
