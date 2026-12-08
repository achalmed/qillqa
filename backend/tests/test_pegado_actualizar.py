"""backend/tests/test_pegado_actualizar.py — un bloque pegado que CORRIGE un recibido ya registrado, en vez de crear
otro (2026-12-07; servicios/pegado/actualizar.py y la respuesta del chat de servicios/registro_chat.py). Solo reglas
puras: el reconocimiento del identificador, la comparación campo por campo y lo que no se deja cambiar. Sin base de
datos. Uso: cd backend && .venv/bin/python -m pytest -q tests/test_pegado_actualizar.py
"""
import os

import pytest

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from app.servicios import pegado, registro_chat  # noqa: E402
from app.servicios.pegado import actualizar  # noqa: E402

BLOQUE = """tipo: documento-recibido
version: 16
recibido: REC-2026-00224
documento: "Oficio N.º 0123-2026-GR/UNIDAD"
clase: oficio
remitente: Ana Quispe
asunto: Pedido de información sobre el canal de riego
resumen: Piden el informe técnico del canal.
"""

FICHA = {
    "id": 224, "registro": "REC-2026-00224", "estado": "en_atencion", "atencion": "responder",
    "documento": "Oficio N.º 0123-2026-GR/UNIDAD", "clase": "oficio", "remitente": "Ana Quispe Flores",
    "asunto": "Pedido de informacion", "resumen": "", "nota": "", "categoria": "comunicacion",
    "responsable_id": 3, "responde_a_documento_id": 41, "fecha_recepcion": "2026-12-01", "via": "correo",
}


def _lectura(bloque=BLOQUE):
    le = pegado.interpretar(bloque, ("documento-recibido",))
    assert le.valido, le.errores
    return le


# --- 1. a qué registro va -------------------------------------------------------------------------------------

def test_el_bloque_dice_a_que_recibido_corrige():
    assert actualizar.identificador(_lectura().valores) == "REC-2026-00224"
    assert actualizar.como_registro("REC-2026-00224") == (2026, 224)
    assert actualizar.como_registro("rec 2026 224") == (2026, 224)
    # El número de un documento no es un número de registro: se busca de otra manera.
    assert actualizar.como_registro("Oficio N.º 0123-2026-GR/UNIDAD") is None


def test_sin_la_clave_no_hay_actualizacion_y_se_crea_como_siempre():
    sin_clave = BLOQUE.replace("recibido: REC-2026-00224\n", "")
    le = _lectura(sin_clave)
    assert actualizar.identificador(le.valores) == ""
    # El chat sigue ofreciendo «Registrar en Mesa de Partes» con su PDF, como hasta hoy.
    texto, acciones = registro_chat.respuesta_reconocido(le, 7, con_pdf=True)
    assert [a.get("accion") for a in acciones if a.get("accion")] == ["registrar"]
    assert "CORRIGE" not in texto


def test_el_chat_no_registra_otra_vez_lo_que_corrige_y_lleva_a_su_ficha():
    texto, acciones = registro_chat.respuesta_reconocido(_lectura(), 7, con_pdf=True)
    assert "CORRIGE el recibido REC-2026-00224" in texto
    assert "No voy a registrarlo otra vez" in texto
    # Ninguna acción escribe: la única lleva a la ficha, con el mensaje y el recibido que el bloque nombra.
    assert all("accion" not in a for a in acciones)
    assert acciones[0]["ruta"] == "/recibidos?pegar=7&corrige=REC-2026-00224"


def test_sin_pdf_tambien_se_puede_corregir_porque_el_documento_ya_esta_registrado():
    _, acciones = registro_chat.respuesta_reconocido(_lectura(), 7, con_pdf=False)
    assert len(acciones) == 1 and "corrige=REC-2026-00224" in acciones[0]["ruta"]


# --- 2. qué se deja cambiar y qué no --------------------------------------------------------------------------

def test_lo_que_asigno_el_sistema_se_rechaza_entero_con_su_motivo():
    assert actualizar.conflictos({"asunto": "Otro asunto"}, FICHA) == []
    motivos = actualizar.conflictos({"estado": "archivada", "asunto": "Otro"}, FICHA)
    assert len(motivos) == 1
    assert "estado" in motivos[0] and "una persona en la Mesa de Partes" in motivos[0]
    # El canal y la fecha de recepción no son contradicción que rechace: se ignoran sin frenar nada.
    assert actualizar.conflictos({"via": "whatsapp", "fecha_recepcion": "2026-01-01"}, FICHA) == []
    # El mismo valor no es contradicción: no estorba.
    assert actualizar.conflictos({"estado": "en_atencion"}, FICHA) == []
    assert actualizar.conflictos({"estado": "EN_ATENCION  "}, FICHA) == []


def test_lo_que_confirmo_quien_recibio_no_se_pisa_pero_no_frena_la_correccion():
    # El prompt repite de buena fe el canal y la fecha del sello: se dejan fuera y el resto entra.
    p = actualizar.plan({"asunto": "Pedido de información sobre el canal", "via": "whatsapp",
                         "fecha_recepcion": "2026-11-30", "atencion": "conocimiento"},
                        FICHA, identificador="REC-2026-00224")
    assert [f["clave"] for f in p.filas] == ["asunto"]
    assert p.conflictos == [] and p.aplicable
    assert p.campos == {"asunto": "Pedido de información sobre el canal"}


def test_un_conflicto_con_la_identidad_o_el_tramite_no_se_aplica_a_medias():
    for choque in ({"expediente": "EXP-9"}, {"estado": "archivada"}, {"registro": "REC-2026-00001"},
                   {"responde_a_documento_id": 99}):
        p = actualizar.plan({"asunto": "Otro", **choque}, FICHA, identificador="REC-2026-00224")
        assert p.conflictos and not p.aplicable, choque
        # Ni se mira el plan: lo del asunto, que era bueno, tampoco entra.
        assert p.filas == [] and p.campos == {}
        assert actualizar.texto_plan(p).startswith("No actualicé")


# --- 3. el antes y el después, antes de aplicar ---------------------------------------------------------------

def test_el_antes_y_el_despues_campo_por_campo():
    le = _lectura()
    campos, anexos, _ = pegado.asignar(le)
    p = actualizar.plan(campos, FICHA, le.esquema, "REC-2026-00224", "entrada:224", "REC-2026-00224")
    estados = {f["clave"]: f["estado"] for f in p.filas}
    # Lo que ya está igual no se lista; lo distinto se ve en rojo y lo vacío entra como nuevo.
    assert "documento" not in estados and "clase" not in estados
    assert estados["asunto"] == "distinto" and estados["remitente"] == "distinto"
    assert estados["resumen"] == "nuevo"
    fila = next(f for f in p.filas if f["clave"] == "remitente")
    assert fila["actual"] == "Ana Quispe Flores" and fila["propuesto"] == "Ana Quispe"
    assert fila["etiqueta"] == "Remitente"
    texto = actualizar.texto_plan(p)
    assert "Remitente: Ana Quispe Flores → Ana Quispe" in texto
    assert "el número de registro, el trámite y los vínculos no se tocan" in texto
    assert anexos == {} or isinstance(anexos, dict)


def test_un_bloque_que_no_cambia_nada_lo_dice_y_no_escribe():
    igual = {"documento": FICHA["documento"], "clase": "oficio", "remitente": "Ana Quispe Flores"}
    p = actualizar.plan(igual, FICHA, identificador="REC-2026-00224", titulo="REC-2026-00224")
    assert p.sin_cambios and not p.aplicable and p.campos == {}
    assert actualizar.texto_plan(p) == "El resultado no cambia nada de REC-2026-00224: no toqué el registro."


def test_aplicado_se_cuenta_en_pasado():
    p = actualizar.plan({"asunto": "Otro asunto"}, FICHA, identificador="REC-2026-00224", titulo="REC-2026-00224")
    assert actualizar.texto_plan(p, confirmado=True).startswith("Actualicé REC-2026-00224 (1 dato(s)):")


# --- el esquema declara la clave ------------------------------------------------------------------------------

def test_el_esquema_declara_la_clave_sin_destino_en_el_formulario():
    e = pegado.esquema_de("documento-recibido")
    # La clave llegó en la 16 y sigue valiendo: se comprueba eso, no el número de hoy (2026-12-07, la 17 la hacía
    # fallar sin que nada de esto hubiera cambiado).
    assert e.version >= 16 and set(range(2, e.version)) <= set(e.compatibles)
    d = e.campos["recibido"]
    assert d["destino"] is None   # nombra el registro; no es un dato de la ficha
    assert actualizar.CLAVE_DESTINO["documento-recibido"] == "recibido"


# --- los dos pasos de la puerta: sin confirmar no se escribe --------------------------------------------------

def _mesa_de_mentira(hechos, ficha=None):
    """La Mesa de Partes de mentira con los tres miembros de «recibidos.v1» que la puerta usa; `hechos` junta lo que
    se le pidió, para comprobar que sin confirmar NADIE escribe."""
    from types import SimpleNamespace as N

    datos = dict(ficha or FICHA)

    async def buscar(std="", documento="", registro=""):
        hechos.append(("buscar", std, documento, registro))
        return {"id": datos["id"]} if (registro or documento) else None

    async def ficha_completa(eid):
        hechos.append(("ficha_completa", eid))
        return datos

    async def actualizar_por_pegado(eid, campos, usuario_id, pegado=None, de_donde=""):
        hechos.append(("actualizar", eid, dict(campos), usuario_id, de_donde))
        return datos

    return N(buscar=buscar, ficha_completa=ficha_completa, actualizar_por_pegado=actualizar_por_pegado)


def _corre(co):
    import asyncio

    return asyncio.run(co)


def test_sin_confirmar_se_ve_el_cambio_y_no_se_escribe_nada(monkeypatch):
    import tiqsi.modulo

    hechos = []
    monkeypatch.setattr(tiqsi.modulo, "opcional", lambda c: _mesa_de_mentira(hechos) if c == "recibidos.v1" else None)
    r = _corre(registro_chat.actualizar_recibido(BLOQUE, usuario_id=4, confirmar=False))
    assert r["aplicado"] is False and r["recibido"] == 224 and r["registro"] == "REC-2026-00224"
    assert {f["clave"] for f in r["cambios"]} == {"asunto", "remitente", "resumen"}
    assert "Remitente: Ana Quispe Flores → Ana Quispe" in r["texto"]
    # Se buscó por el número de registro de la Mesa de Partes, se leyó la ficha… y nada más.
    assert [h[0] for h in hechos] == ["buscar", "ficha_completa"]
    assert hechos[0] == ("buscar", "", "", "REC-2026-00224")


def test_al_confirmar_se_aplica_solo_lo_que_cambia(monkeypatch):
    import tiqsi.modulo

    hechos = []
    monkeypatch.setattr(tiqsi.modulo, "opcional", lambda c: _mesa_de_mentira(hechos) if c == "recibidos.v1" else None)
    # La constancia y el evento son de la base: aquí se corta ahí, ya aplicada la corrección.
    class _Falla:
        def __call__(self): raise RuntimeError("sin base")
    monkeypatch.setattr("app.db.SesionAsincrona", _Falla())
    with pytest.raises(RuntimeError, match="sin base"):
        _corre(registro_chat.actualizar_recibido(BLOQUE, usuario_id=4, confirmar=True))
    aplicado = next(h for h in hechos if h[0] == "actualizar")
    assert aplicado[1] == 224 and aplicado[3] == 4
    # Solo los tres datos que cambian; nada de lo que el bloque trae y no se escribe.
    assert set(aplicado[2]) == {"asunto", "remitente", "resumen"}


def test_un_bloque_sin_la_clave_no_llega_a_la_mesa(monkeypatch):
    import tiqsi.modulo

    hechos = []
    monkeypatch.setattr(tiqsi.modulo, "opcional", lambda c: _mesa_de_mentira(hechos) if c == "recibidos.v1" else None)
    with pytest.raises(ValueError, match="no dice a qué recibido corrige"):
        _corre(registro_chat.actualizar_recibido(BLOQUE.replace("recibido: REC-2026-00224\n", ""), 4))
    assert hechos == []


def test_un_recibido_que_no_existe_se_dice_y_no_se_escribe(monkeypatch):
    import tiqsi.modulo

    hechos = []
    mesa = _mesa_de_mentira(hechos)

    async def sin_nada(std="", documento="", registro=""):
        hechos.append(("buscar", registro))
        return None

    mesa.buscar = sin_nada
    monkeypatch.setattr(tiqsi.modulo, "opcional", lambda c: mesa if c == "recibidos.v1" else None)
    with pytest.raises(ValueError, match="No encontré «REC-2026-00224»"):
        _corre(registro_chat.actualizar_recibido(BLOQUE, 4, confirmar=True))
    assert [h[0] for h in hechos] == ["buscar"]
