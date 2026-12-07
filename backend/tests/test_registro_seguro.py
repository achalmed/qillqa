"""backend/tests/test_registro_seguro.py — el registro de la API no guarda el token de sesión de las direcciones de
WebSocket (2026-11-10; servicios/registro_seguro.py). Sin base ni red: el filtro se prueba sobre registros armados a
mano, con las dos formas en que uvicorn los escribe. Los tokens son inventados.
"""
import logging

from uvicorn.logging import AccessFormatter

from app.servicios import registro_seguro as svc

TOKEN = "eyJinventado.cuerpo-de_prueba.firma123"


def _registro(nombre: str, mensaje: str, args) -> logging.LogRecord:
    return logging.LogRecord(nombre, logging.INFO, __file__, 1, mensaje, args, None)


def test_ocultar_token_tapa_el_valor_y_deja_lo_demas():
    assert svc.ocultar_token(f"/api/chat/ws?token={TOKEN}") == "/api/chat/ws?token=<oculto>"
    assert svc.ocultar_token(f"/api/chat/ws?token={TOKEN}&canal=3") == "/api/chat/ws?token=<oculto>&canal=3"
    assert svc.ocultar_token(f"/ws?canal=3&TOKEN={TOKEN}") == "/ws?canal=3&TOKEN=<oculto>"
    assert svc.ocultar_token(f'"WebSocket /ws?access_token={TOKEN}" [accepted]') == '"WebSocket /ws?access_token=<oculto>" [accepted]'
    assert svc.ocultar_token(f"/a?token={TOKEN} y /b?token={TOKEN}") == "/a?token=<oculto> y /b?token=<oculto>"


def test_ocultar_token_no_toca_lo_que_no_lleva_token():
    for texto in ("/api/documentos?q=oficio&pagina=2", "GET /api/health", "", "/api/tokens/7"):
        assert svc.ocultar_token(texto) == texto
    assert svc.ocultar_token(None) == ""


def test_el_registro_de_un_websocket_sale_sin_el_token():
    # Así lo anota uvicorn en «uvicorn.error»: la dirección, la ruta completa entre comillas y el estado.
    registro = _registro("uvicorn.error", '%s - "WebSocket %s" [accepted]', ("127.0.0.1:50000", f"/api/chat/ws?token={TOKEN}"))
    assert svc._FiltroToken().filter(registro) is True
    assert registro.getMessage() == '127.0.0.1:50000 - "WebSocket /api/chat/ws?token=<oculto>" [accepted]'


def test_el_registro_de_acceso_conserva_su_forma_para_el_formateador_de_uvicorn():
    # El formateador de acceso desempaqueta cinco argumentos: el filtro tapa dentro, no los aplana.
    registro = _registro("uvicorn.access", '%s - "%s %s HTTP/%s" %d',
                         ("127.0.0.1:50000", "GET", f"/api/chat/ws?token={TOKEN}&canal=3", "1.1", 200))
    svc._FiltroToken().filter(registro)
    assert isinstance(registro.args, tuple) and len(registro.args) == 5
    assert registro.args[4] == 200 and registro.args[1] == "GET"
    linea = AccessFormatter(fmt="%(client_addr)s - \"%(request_line)s\" %(status_code)s", use_colors=False).format(registro)
    assert TOKEN not in linea
    assert "/api/chat/ws?token=<oculto>&canal=3" in linea and "200" in linea


def test_el_filtro_tapa_tambien_el_mensaje_ya_armado_y_los_argumentos_con_nombre():
    armado = _registro("uvicorn.error", f"connection open /api/chat/ws?token={TOKEN}", None)
    svc._FiltroToken().filter(armado)
    assert armado.getMessage() == "connection open /api/chat/ws?token=<oculto>"

    con_nombre = _registro("uvicorn.error", "ruta %(ruta)s en %(ms)d ms", ({"ruta": f"/ws?token={TOKEN}", "ms": 12},))
    svc._FiltroToken().filter(con_nombre)
    assert con_nombre.getMessage() == "ruta /ws?token=<oculto> en 12 ms"


def test_un_objeto_cuyo_texto_lleva_el_token_tambien_se_tapa():
    class Direccion:
        def __str__(self) -> str:
            return f"ws://127.0.0.1/api/chat/ws?token={TOKEN}"

    registro = _registro("uvicorn.error", "abierto %s (%s)", (Direccion(), 3))
    svc._FiltroToken().filter(registro)
    assert registro.getMessage() == "abierto ws://127.0.0.1/api/chat/ws?token=<oculto> (3)"


def test_proteger_registro_pone_un_solo_filtro_aunque_se_llame_dos_veces():
    manejador = logging.StreamHandler()
    acceso = logging.getLogger("uvicorn.access")
    acceso.addHandler(manejador)
    try:
        svc.proteger_registro()
        svc.proteger_registro()
        for nombre in ("uvicorn", "uvicorn.access", "uvicorn.error", "uvicorn.asgi"):
            filtros = [f for f in logging.getLogger(nombre).filters if isinstance(f, svc._FiltroToken)]
            assert len(filtros) == 1, nombre
        assert len([f for f in manejador.filters if isinstance(f, svc._FiltroToken)]) == 1
    finally:
        acceso.removeHandler(manejador)


def test_lo_que_escribe_uvicorn_llega_al_manejador_sin_el_token():
    escrito: list[str] = []

    class Captura(logging.Handler):
        def emit(self, registro: logging.LogRecord) -> None:
            escrito.append(registro.getMessage())

    captura = Captura()
    registrador = logging.getLogger("uvicorn.error")
    registrador.addHandler(captura)
    nivel = registrador.level
    registrador.setLevel(logging.INFO)
    try:
        svc.proteger_registro()
        registrador.info('%s - "WebSocket %s" [accepted]', "127.0.0.1:50000", f"/api/chat/ws?token={TOKEN}")
    finally:
        registrador.removeHandler(captura)
        registrador.setLevel(nivel)
    assert escrito == ['127.0.0.1:50000 - "WebSocket /api/chat/ws?token=<oculto>" [accepted]']
