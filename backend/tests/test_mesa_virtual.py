"""backend/tests/test_mesa_virtual.py — la mesa de partes virtual (2026-10-12; servicios/mesa_virtual.py).

Pruebas puras (sin base de datos): días hábiles y horario de atención, código de seguimiento,
documentos de identidad, validación de archivos por su firma de bytes, nombres saneados, IP real
tras el proxy, límites por ventana, fichas firmadas, el cargo en PDF y que la aplicación no deje
abierta ninguna ruta además de las públicas conocidas. Uso: cd backend && .venv/bin/python -m pytest -q
"""
import asyncio
import os
import shutil
import subprocess
from datetime import date, datetime

import pytest

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from punku import cargo_pdf  # noqa: E402
from punku import mesa_virtual as mv  # noqa: E402

CFG = mv.normalizar_config({})
# Un horario de atención GUARDADO antes de existir `continua` (como el de producción): se respeta.
CON_HORARIO = mv.normalizar_config({"horario": {"inicio": "08:30", "fin": "17:30", "dias": [0, 1, 2, 3, 4]}})


# --- configuración ------------------------------------------------------------------------------


# --- días hábiles y horario -----------------------------------------------------------------------


def _l(texto: str) -> datetime:
    return datetime.fromisoformat(texto)


# --- código y expediente ------------------------------------------------------------------------------


# --- documentos de identidad ------------------------------------------------------------------------


def _ruc_con_verificador(base10: str) -> str:
    pesos = (5, 4, 3, 2, 7, 6, 5, 4, 3, 2)
    resto = 11 - sum(int(c) * p for c, p in zip(base10, pesos)) % 11
    return base10 + str(resto - 10 if resto >= 10 else resto)


# --- archivos --------------------------------------------------------------------------------------


class _Subido:
    def __init__(self, nombre: str, datos: bytes):
        self.filename = nombre
        self._datos = datos

    async def read(self, n: int = -1) -> bytes:
        trozo, self._datos = (self._datos, b"") if n < 0 else (self._datos[:n], self._datos[n:])
        return trozo


def _pdf_valido() -> bytes:
    lz = cargo_pdf.Lienzo()
    lz.parrafo("Solicitud de prueba")
    return lz.pdf()


# --- IP real y límites -------------------------------------------------------------------------------


# --- fichas firmadas -----------------------------------------------------------------------------------


def test_ficha_de_acceso_no_sirve_como_sesion():
    import time

    import jwt

    from app.config import config

    f = mv.ficha_acceso(42)
    assert mv.tramite_de_acceso(f) == 42
    assert mv.tramite_de_acceso(f + "x") is None
    assert mv.tramite_de_acceso(mv.ficha_acceso(42, ahora=time.time() - 3 * 3600)) is None   # vencida
    with pytest.raises(jwt.InvalidTokenError):
        jwt.decode(f, config.jwt_secret, algorithms=["HS256"], options={"verify_aud": False})
    # Y una sesión del sistema no abre un trámite.
    assert mv.tramite_de_acceso(jwt.encode({"sub": "1", "mpv": 42}, config.jwt_secret, algorithm="HS256")) is None


# --- cargo en PDF ------------------------------------------------------------------------------------------


def _vista() -> dict:
    return {
        "expediente": "MPV-2026-00012", "codigo": "K7QF-9M2X-HT4P", "recibido_en": "2026-10-12T22:14",
        "presentado_el": "2026-10-13", "fuera_de_horario": True, "receptor": "Despacho de prueba",
        "remitente": {"tipo_persona": "natural", "nombre": "María Ñahui Quispe", "doc_tipo": "DNI", "doc": "****5678",
                      "representante": "", "cargo": ""},
        "documento": {"tipo": "Solicitud", "numero": "", "folios": 3, "asunto": "Pedido de información sobre el puente «Añaypampa» " * 3,
                      "referencia": ""},
        "archivos": [{"clase": "principal", "nombre": "solicitud.pdf", "tipo": "pdf", "bytes": 120_000, "paginas": 3,
                      "sha256": "a" * 64}],
    }


# --- ninguna ruta abierta por descuido -------------------------------------------------------------------

# Rutas sin la dependencia de sesión que ya existían (cada una con su propia comprobación) y las de
# la mesa pública. Una ruta nueva sin sesión hace fallar esta prueba: hay que decidirlo a propósito.
PUBLICAS_CONOCIDAS = {
    "/api/health", "/api/auth/login", "/api/auth/clave", "/api/auth/olvide", "/api/colab/estado",
    # El ingreso de la MINI APP de Telegram (2026-12-09): es una puerta de entrada, como /auth/login, así que no
    # puede pedir sesión. Lo que la protege no es una clave sino la firma de Telegram sobre el `initData`, que el
    # puente comprueba con el token del bot; sin firma válida y sin cuenta vinculada no emite nada, y los intentos
    # los cuenta el mismo límite del ingreso.
    "/api/auth/telegram",
    # Entrar con la huella (2026-12-21, api/llaves_acceso.py): es una puerta de entrada. Emite sesión solo con la firma de
    # una llave registrada sobre un desafío de un solo uso; las otras dos dicen si está disponible y dan el desafío.
    "/api/auth/llaves", "/api/auth/llaves/opciones", "/api/auth/llaves/entrar",
    "/api/fototeca/{foto_id}/video", "/api/agenda.ics",
    # La biblioteca gráfica de Qillqa Studio (Wayra, 2026-12-26): lo que lee la página de OBS, que no tiene sesión, como el
    # resto del kit (`/api/obs/video/...`): las familias de identidad, una composición y sus textos al aire. Solo lectura.
    "/api/obs/biblioteca/familias", "/api/obs/biblioteca/c/{id_}", "/api/obs/biblioteca/c/{id_}/aire",
    # «Mis tareas» en JSON (Minka, 2026-10-26): la suite del autor que las lleva a Super Productivity no tiene sesión;
    # la protege la misma dirección secreta del calendario, en la cabecera X-Minka-Token, y solo lee.
    "/api/tareas/mias.json",
    # El canje del código del teléfono (2026-12-21): la app Qillqa de Android no tiene sesión; presenta un código de un solo
    # uso, de cinco minutos, que la web pidió CON sesión (`/codigo`), y recibe un token que solo deja escaneos por revisar.
    "/api/cuenta/tokens-studios/canje",
    # El acuse del aviso push (2026-10-13): el service worker no tiene sesión; lo protege la firma HMAC del aviso.
    "/api/push/recibido",
    # «Marcar visto» desde el aviso push (2026-12-21): tampoco tiene sesión; su firma vale para marcar leído ese aviso y nada más.
    "/api/push/visto",
    # Los lotes de uso (2026-10-19): `navigator.sendBeacon` no manda cabeceras; la sesión viaja en el
    # cuerpo y la API la valida como cualquier JWT (sin sesión válida, 204 y nada se guarda).
    "/api/uso",
    # El Observatorio de datos (Qhawana Q1, 2026-10-20): su página y su estado, públicos como antes /obs/ (indicadores
    # de fuentes oficiales; va en un marco, que no manda cabeceras).
    "/api/observatorio/estado", "/api/observatorio/plataforma.html",
    # Y sus datos (Qhawana, rediseño del 2026-10-27, df240b5): los mismos indicadores, en `indice.json` y `tema-<clave>.json`
    # (el nombre se valida con NOMBRE_DATOS; nada fuera de su carpeta).
    "/api/observatorio/datos/{nombre}",
    # El kit de transmisiones (Wayra, editores E1, 2026-10-20): OBS carga sus piezas por URL, sin sesión; no llevan datos.
    "/api/obs/video/obs-studio/{ruta:path}", "/api/obs/tokens/{archivo}",
    # Y los textos del perfil de marca con que sus piezas llenan {{titular}}, {{cargo}}, {{lema}}… (Wayra, 2026-11-14): solo
    # lo que la transmisión muestra, nunca las rutas del perfil (`wayra/config.py::textos_del_perfil`).
    "/api/obs/perfil",
    # Y la cabina en vivo (Wayra, 2026-12-07, decisión del autor): las páginas que corren DENTRO de OBS son locales
    # (`file://`, origen nulo) y consultan sin cabeceras ni cookies, así que estas cuatro leen sin sesión y responden con
    # `Access-Control-Allow-Origin: *`. ESCRIBIR sí pide `solo_administrador` (`PUT /api/obs/cabina/{fuente}`,
    # `PUT /api/obs/textos-al-aire`). `marca/{ruta:path}` sirve solo imágenes y no sale de su carpeta (`_dentro`);
    # `al-aire` entrega los textos de todas las páginas sin filtrar, y `cabina/{fuente}` vacía los suyos cuando el rótulo
    # no está visible: la diferencia es CORRECTA, no un descuido (comprobado el 2026-12-07). Un rótulo tiene `visible` y
    # puede publicarse oculto, así que publicarlo y mostrarlo son dos pasos; el texto de una página no tiene ese estado:
    # escribirlo ES ponerlo al aire (`wayra/escenas.py::cambiar`, único escritor de `cabina/textos.json`, y cada página
    # lo aplica en el siguiente sondeo), y lo que se está redactando vive en el panel y no sale por aquí
    # (`kit/_base/obs.js::seguirAlAire`: «las vistas previas del panel muestran lo que se está escribiendo, no lo que
    # está al aire»). Nada preparado y sin emitir pasa por estas cuatro.
    "/api/obs/al-aire", "/api/obs/marca-al-aire", "/api/obs/cabina/{fuente}", "/api/obs/marca/{ruta:path}",
    # El editor de fotos (Tullpu, editores E2a, 2026-10-20): sus páginas y su API las protege la cookie del editor, que da
    # `POST /api/fotos/sesion` con la ficha (el marco no manda cabeceras), como antes /estudio/; borrarla no pide nada.
    "/api/fotos", "/api/fotos/{ruta:path}", "/api/fotos/sesion",
    # El editor de videos (Kuyuy, E3), igual que el de fotos.
    "/api/videos", "/api/videos/{ruta:path}", "/api/videos/sesion",
    # Sus reels de la radio (2026-11-14): cada ruta lee la misma cookie del editor y responde 401 sin ella.
    *(f"/api/videos/reels/{r}" for r in ("emisiones", "emision", "sugerencias", "fuente", "video", "corte",
                                          "subtitular", "render", "trabajo", "mediateca")),
    # El editor de piezas (Awana, E4a), igual.
    "/api/piezas/editor", "/api/piezas/editor/{ruta:path}", "/api/piezas/editor/sesion",
    # El enlace temporal de una respuesta compartida (Mesa de Partes, 2026-11-14, punku/api_hilo.py): solo el PDF de un token
    # vigente (se guarda su SHA-256); vencido, retirado o desconocido, el mismo 404.
    "/api/publico/compartido/{token}",
    # El video de «Solo para mí» (Mediateca, 2026-12-22, rikchay/api_privadas.py): como el del equipo, un <video> no manda la
    # sesión y va con el enlace firmado que solo recibe su dueño, de otra audiencia que el del equipo; sin él, 401.
    "/api/fototeca/privadas/{foto_id}/video",
    # La puerta de firma (Qillqasqa, 2026-12-11, qillqasqa/api/puerta_firma.py): la laptop que firma no puede tener
    # Qillqa ni una sesión abierta, así que estas cuatro piden, en vez de sesión, el CÓDIGO temporal de una puerta que
    # alguien del equipo abrió (cabecera X-Puerta-Firma; en la base, solo su SHA-256). Dan el PDF vigente de los
    # documentos de ESA puerta y reciben su firmado, con la validación de cualquier firmado; vencido, cerrado o
    # inventado, el mismo 404, y cada equivocación cuenta contra su origen.
    "/api/publico/firma/entrar", "/api/publico/firma/terminar",
    "/api/publico/firma/documentos/{documento_id}/pdf", "/api/publico/firma/documentos/{documento_id}/firmado",
}


def test_solo_las_rutas_publicas_conocidas_no_piden_sesion():
    from fastapi.routing import APIRoute

    from app.main import app

    def deps(d, acc):
        for s in d.dependencies:
            acc.add(getattr(s.call, "__name__", ""))
            deps(s, acc)
        return acc

    abiertas = set()
    for r in app.routes:
        # usuario_o_carga y administrador_o_carga (el Directorio, 2026-10-28) piden sesión o token de carga.
        # usuario_o_studio (el puente con Data Studio, 2026-11-18) pide sesión o el token de los studios.
        piden = {"usuario_actual", "usuario_con_clave_propia", "solo_administrador", "usuario_o_carga", "administrador_o_carga",
                 "usuario_o_studio"}
        if isinstance(r, APIRoute) and not (piden & deps(r.dependant, set())):
            abiertas.add(r.path)
    mesa = {p for p in abiertas if p.startswith("/api/publico/mesa/")}
    assert mesa == {f"/api/publico/mesa/{x}" for x in ("config", "enviar", "seguimiento", "cargo", "respuesta", "subsanar")}
    assert abiertas - mesa <= PUBLICAS_CONOCIDAS, abiertas - mesa - PUBLICAS_CONOCIDAS
    # Lo del equipo sí pide sesión.
    assert not any(p.startswith("/api/mesa-virtual") for p in abiertas)


def test_mesa_de_24_horas_presenta_el_mismo_dia_y_cuenta_plazos_en_habiles():
    # Sábado de noche y feriado: se tiene por presentado ese mismo día, nunca «fuera de horario».
    assert mv.momento_presentacion(_l("2026-10-17T23:40"), CFG) == (date(2026, 10, 17), False)
    assert mv.momento_presentacion(_l("2026-10-08T03:00"), CFG) == (date(2026, 10, 8), False)
    # Los plazos siguen en días hábiles (lunes a viernes sin feriados), desde el día hábil siguiente.
    assert mv.sumar_habiles(date(2026, 10, 16), 2, CFG) == date(2026, 10, 20)   # viernes → martes
    assert mv.sumar_habiles(date(2026, 10, 17), 2, CFG) == date(2026, 10, 20)   # sábado → martes
    assert mv.dias_habiles(CFG) == [0, 1, 2, 3, 4]
    assert mv.hora_cierre(CFG) == "23:59" and mv.hora_cierre(CON_HORARIO) == "17:30"


def test_presentacion_en_horario_cuenta_ese_dia():
    assert mv.momento_presentacion(_l("2026-10-12T10:00"), CON_HORARIO) == (date(2026, 10, 12), False)  # lunes


def test_presentacion_despues_del_cierre_pasa_al_dia_habil_siguiente():
    assert mv.momento_presentacion(_l("2026-10-12T17:30"), CON_HORARIO) == (date(2026, 10, 13), True)
    assert mv.momento_presentacion(_l("2026-10-16T22:15"), CON_HORARIO) == (date(2026, 10, 19), True)  # viernes noche → lunes


def test_presentacion_antes_de_abrir_cuenta_ese_dia_pero_se_marca():
    assert mv.momento_presentacion(_l("2026-10-13T07:10"), CON_HORARIO) == (date(2026, 10, 13), True)


def test_presentacion_en_fin_de_semana_y_feriados():
    assert mv.momento_presentacion(_l("2026-10-17T11:00"), CON_HORARIO) == (date(2026, 10, 19), True)   # sábado
    # Lunes 7-12 tras el cierre: martes 8 y miércoles 9 son feriados → jueves 10.
    assert mv.momento_presentacion(_l("2026-12-07T18:00"), CON_HORARIO) == (date(2026, 12, 10), True)
    # El 8 de octubre (Angamos) en horario no cuenta: pasa al 9.
    assert mv.momento_presentacion(_l("2026-10-08T10:00"), CON_HORARIO) == (date(2026, 10, 9), True)


def test_dias_no_habiles_del_despacho_cuentan():
    c = mv.normalizar_config({"no_habiles": ["2026-10-13"], "horario": {"continua": False}})
    assert mv.momento_presentacion(_l("2026-10-12T19:00"), c) == (date(2026, 10, 14), True)
    assert mv.sumar_habiles(date(2026, 10, 12), 2, c) == date(2026, 10, 15)


def test_plazo_de_subsanacion_en_dias_habiles_desde_el_siguiente():
    assert mv.sumar_habiles(date(2026, 10, 12), 2, CFG) == date(2026, 10, 14)   # lunes → miércoles
    assert mv.sumar_habiles(date(2026, 10, 16), 2, CFG) == date(2026, 10, 20)   # viernes → martes
    assert mv.sumar_habiles(date(2026, 10, 17), 2, CFG) == date(2026, 10, 20)   # sábado → martes
    assert mv.sumar_habiles(date(2026, 12, 4), 2, CFG) == date(2026, 12, 10)    # salta el 8 y el 9 de diciembre


def test_horario_con_sabado_habil():
    c = mv.normalizar_config({"horario": {"inicio": "09:00", "fin": "13:00", "dias": [0, 1, 2, 3, 4, 5]}})
    assert mv.momento_presentacion(_l("2026-10-17T10:00"), c) == (date(2026, 10, 17), False)
    assert mv.momento_presentacion(_l("2026-10-17T14:00"), c) == (date(2026, 10, 19), True)
