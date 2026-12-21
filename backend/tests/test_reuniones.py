"""backend/tests/test_reuniones.py — grabar reuniones (2026-12-21, Fase 13, M1 paso 6): la unión de los trozos
(desorden, repetidos, faltantes, dañados), en qué estado queda cada una, los plazos del audio y quién puede qué. Sin base
de datos: lo que se lee de ella se simula; el recorrido completo se hizo en una instancia aislada.
"""
import hashlib
import os
import shutil
import subprocess
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace

import pytest

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from fastapi import FastAPI  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app import plataforma  # noqa: E402
from app.api import reuniones as api  # noqa: E402
from app.db import obtener_sesion  # noqa: E402
from app.modelos_reuniones import Reunion  # noqa: E402
from app.seguridad import usuario_actual  # noqa: E402
from app.servicios import modulos as svc_modulos  # noqa: E402
from app.servicios import reuniones as svc  # noqa: E402
from app.servicios import reuniones_union as union  # noqa: E402

CLAVE = "0b0e7c1a-5d2f-4c3b-9a8e-7f6d5c4b3a21"
con_ffmpeg = pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="falta ffmpeg")


# --- el orden (puro) -----------------------------------------------------------------------------------------------


def t(n, desde=None, dura=60_000, ruta=None):
    return union.Trozo(n, ruta, (n - 1) * 60_000 if desde is None else desde, dura)


def _forma(pasos):
    return [p.trozo.n if p.trozo else -p.silencio_ms for p in pasos]


def test_el_desorden_y_los_repetidos_no_cambian_nada():
    assert _forma(union.plan([t(3), t(1), t(2), t(1), t(3)], 3)) == [1, 2, 3]


def test_lo_que_falta_es_silencio_de_su_tamano():
    # En medio: lo que dejan los vecinos, también si faltan dos seguidos o si el trozo era corto.
    assert _forma(union.plan([t(1), t(4), t(5)], 5)) == [1, -120_000, 4, 5]
    assert _forma(union.plan([t(1), t(3, desde=80_000)], 3)) == [1, -20_000, 3]
    # Al principio y al final (el final lo dice la duración que mandó el teléfono).
    assert _forma(union.plan([t(2)], 3, duracion_ms=130_000)) == [-60_000, 2, -10_000]
    # Sin con qué medir, un minuto por trozo.
    assert _forma(union.plan([t(1, desde=0, dura=0), t(3, desde=0, dura=0)], 4)) == [1, -60_000, 3, -60_000]


def test_un_reloj_disparatado_no_llena_el_disco():
    assert _forma(union.plan([t(1), t(3, desde=10**12)], 3)) == [1, -union.SILENCIO_MAXIMO_MS, 3]


def test_sin_trozos_no_hay_nada_que_unir():
    assert union.plan([], 5) == [] and union.faltan({1, 3}, 4) == [2, 4]


# --- el audio de verdad (ffmpeg) -----------------------------------------------------------------------------------


def _tono(ruta, hz, segundos=2, ext="webm"):
    codec = ["-c:a", "libopus"] if ext in ("webm", "ogg") else ["-c:a", "aac"]
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "lavfi", "-i", f"sine=frequency={hz}:duration={segundos}",
                    *codec, str(ruta)], check=True)
    return ruta


def _muestras(ruta):
    import array

    crudo = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", str(ruta), "-ac", "1", "-ar", "8000", "-f", "s16le", "-"],
                           check=True, capture_output=True).stdout
    return array.array("h", crudo)


def _hz(m, desde, hasta):
    """La frecuencia de un tono por sus cruces de cero (0 si es silencio)."""
    tramo = m[int(desde * 8000):int(hasta * 8000)]
    if max(map(abs, tramo)) < 200:
        return 0
    return round(sum(1 for a, b in zip(tramo, tramo[1:]) if a < 0 <= b) / (hasta - desde))


@con_ffmpeg
def test_se_oye_en_orden_con_el_hueco_en_su_sitio(tmp_path):
    a, c = _tono(tmp_path / "a.webm", 300), _tono(tmp_path / "c.m4a", 900, ext="m4a")      # y con formatos distintos
    pasos = union.plan([t(3, 4000, 2000, c), t(1, 0, 2000, a), t(3, 4000, 2000, c)], 3)
    ms, ilegibles = union.unir(pasos, tmp_path / "u.m4a")
    m = _muestras(tmp_path / "u.m4a")
    assert ilegibles == [] and abs(ms - 6000) < 150 and abs(len(m) / 8 - 6000) < 250
    assert abs(_hz(m, 0.5, 1.5) - 300) < 10 and _hz(m, 2.5, 3.5) == 0 and abs(_hz(m, 4.5, 5.5) - 900) < 15
    assert not list(tmp_path.glob(".*"))                                                   # ningún parcial olvidado


@con_ffmpeg
def test_un_trozo_danado_cuesta_su_minuto_y_uno_cortado_se_aprovecha(tmp_path):
    bueno, otro = _tono(tmp_path / "1.webm", 300), _tono(tmp_path / "4.webm", 900)
    basura = tmp_path / "2.webm"
    basura.write_bytes(b"esto no es audio" * 50)
    cortado = tmp_path / "3.webm"                                                          # la pestaña se cerró a la mitad
    entero = _tono(tmp_path / "entero.webm", 600, 4).read_bytes()
    cortado.write_bytes(entero[: len(entero) // 2])
    ms, ilegibles = union.unir([union.Paso(t(1, 0, 2000, bueno)), union.Paso(t(2, 2000, 3000, basura)),
                                union.Paso(t(3, 5000, 4000, cortado)), union.Paso(t(4, 9000, 2000, otro))], tmp_path / "u.m4a")
    m = _muestras(tmp_path / "u.m4a")
    assert ilegibles == [2] and 7500 < ms < 10_800
    assert _hz(m, 2.5, 4.5) == 0 and abs(_hz(m, 5.3, 5.9) - 600) < 20
    fin = len(m) / 8000
    assert abs(_hz(m, fin - 1.5, fin - 0.5) - 900) < 15


@con_ffmpeg
def test_si_no_hay_nada_que_oir_lo_dice(tmp_path):
    basura = tmp_path / "1.webm"
    basura.write_bytes(b"nada")
    with pytest.raises(RuntimeError, match="Ningún trozo"):
        union.unir([union.Paso(t(1, 0, 100, basura))], tmp_path / "u.m4a")
    assert not (tmp_path / "u.m4a").exists()


@con_ffmpeg
def test_una_lista_de_reproduccion_disfrazada_no_abre_otros_archivos(tmp_path):
    secreto = _tono(tmp_path / "secreto.webm", 700)
    trampa = tmp_path / "1.webm"
    trampa.write_text(f"#EXTM3U\n#EXTINF:2,\n{secreto}\n")
    with pytest.raises(RuntimeError):
        union.unir([union.Paso(t(1, 0, 100, trampa))], tmp_path / "u.m4a")


# --- los estados y los plazos (puros) ------------------------------------------------------------------------------


AHORA = datetime(2026, 12, 21, 12, 0, tzinfo=timezone.utc)


def reunion(**k):
    base = dict(id=1, clave=CLAVE, usuario_id=7, titulo="Reunión", estado="grabando", inicio_en=AHORA, creada_en=AHORA,
                aviso_confirmado_en=AHORA, trozos_total=None, cerrada=False, faltantes=[], audio="", audio_bytes=0,
                duracion_ms=0, texto="", segmentos=[], error="", audio_borrado_en=None, avisado_vence_en=None,
                borrada_en=None, ultimo_trozo_en=None, aviso_texto="")
    return Reunion(**(base | k))


def test_en_que_estado_queda():
    e = svc.revisar_estado
    assert e(reunion(), {1, 2}) == "grabando"
    assert e(reunion(trozos_total=3), {1, 3}) == "incompleta"                # dijo «fin» y falta uno: se espera
    assert e(reunion(trozos_total=3, estado="incompleta"), {3, 1, 2}) == "por_unir"
    assert e(reunion(trozos_total=3, estado="incompleta", cerrada=True), {1, 3}) == "por_unir"
    assert e(reunion(cerrada=True), {1}) == "por_unir"                       # se cerró sin que llegara el «fin»
    assert e(reunion(trozos_total=3, cerrada=True), set()) == "incompleta"
    lista = dict(trozos_total=3, cerrada=True, estado="lista", audio="reunion.m4a")
    assert e(reunion(**lista, faltantes=[2]), {1, 3}) == "lista"
    assert e(reunion(**lista, faltantes=[2]), {1, 2, 3}) == "por_unir"       # el que faltaba apareció días después
    assert e(reunion(**(lista | {"audio_borrado_en": AHORA}), faltantes=[2]), {1, 2, 3}) == "lista"


def test_el_telefono_que_vuelve_tarde_con_mas_audio_no_lo_pierde():
    # Se cerró sola con 3 trozos y ya está transcrita; al día siguiente llegan el 5 y después el 4.
    r = reunion(estado="lista", cerrada=True, audio="reunion.m4a", trozos_total=3)
    svc.ampliar(r, 5)
    assert (r.trozos_total, r.faltantes) == (5, [4, 5]) and svc.revisar_estado(r, {1, 2, 3, 5}) == "por_unir"
    svc.ampliar(r, 4)
    assert (r.trozos_total, r.faltantes) == (5, [4, 5])
    antes = reunion(trozos_total=None)                                       # mientras se graba no hay total que ampliar
    svc.ampliar(antes, 9)
    assert antes.trozos_total is None and antes.faltantes == []


def test_el_audio_vence_a_los_30_dias_con_aviso_tres_antes():
    r = reunion(estado="lista")
    dia = lambda n: AHORA + timedelta(days=n)  # noqa: E731
    assert [svc.plazo_del_audio(r, dia(n)) for n in (0, 26, 27, 30)] == ["", "", "avisar", "borrar"]
    r.avisado_vence_en = dia(27)
    assert svc.plazo_del_audio(r, dia(28)) == ""                              # el aviso sale una vez
    r.audio_borrado_en = dia(30)
    assert svc.plazo_del_audio(r, dia(31)) == ""
    # Cuenta desde que llegó al servidor: un teléfono con la fecha atrasada no la borra al subirla.
    assert svc.plazo_del_audio(reunion(inicio_en=dia(-90)), dia(1)) == ""


def test_lo_que_quedo_abierto_se_cierra_a_las_24_horas():
    r = reunion(ultimo_trozo_en=AHORA)
    assert not svc.toca_cerrar(r, AHORA + timedelta(hours=23)) and svc.toca_cerrar(r, AHORA + timedelta(hours=25))
    assert not svc.toca_cerrar(reunion(), AHORA + timedelta(days=9))          # sin audio no hay nada que cerrar
    assert not svc.toca_cerrar(reunion(estado="lista", ultimo_trozo_en=AHORA), AHORA + timedelta(days=9))


def test_los_segmentos_de_whisper():
    crudo = {"segments": [{"start": 0, "end": 2.54, "text": " Buenos días. "}, {"start": 3, "end": 4, "text": "  "}]}
    assert svc.segmentos_de(crudo) == [{"d": 0.0, "h": 2.5, "t": "Buenos días."}] and svc.segmentos_de({}) == []


def test_la_carpeta_nunca_sale_de_su_raiz(monkeypatch, tmp_path):
    monkeypatch.setenv("REUNIONES_DIR", str(tmp_path))
    assert svc.carpeta(reunion()) == tmp_path / CLAVE
    with pytest.raises(ValueError):
        svc.carpeta(reunion(clave="../../etc"))


# --- quién puede qué (la API) --------------------------------------------------------------------------------------


QUIEN_GRABO = SimpleNamespace(id=7, rol="asesor", nombre_completo="Ana", nombre_usuario="ana")
COMPANERO = SimpleNamespace(id=8, rol="secretaria", nombre_completo="Beto", nombre_usuario="beto")
ADMIN = SimpleNamespace(id=9, rol="administrador", nombre_completo="Admin", nombre_usuario="admin")
INVITADO = SimpleNamespace(id=10, rol="invitado", nombre_completo="Visita", nombre_usuario="visita")


class SesionFalsa:
    async def get(self, *_a, **_k):
        return QUIEN_GRABO

    async def commit(self):
        pass


@pytest.fixture
def web(monkeypatch, tmp_path):
    """La API con una sola reunión (`web.reunion`) y la cuenta que se elija (`web.como(...)`)."""
    monkeypatch.setenv("REUNIONES_DIR", str(tmp_path))
    app = FastAPI()
    app.include_router(api.router)
    estado = SimpleNamespace(cuenta=QUIEN_GRABO, reunion=reunion(estado="lista", audio="reunion.m4a", texto="Buenos días."))
    app.dependency_overrides |= {usuario_actual: lambda: estado.cuenta, api.usuario_que_graba: lambda: estado.cuenta,
                                 obtener_sesion: SesionFalsa}

    async def buscar(_s, clave):
        return estado.reunion if estado.reunion is not None and clave == CLAVE else None

    async def llegaron(_s, _r):
        return {1}

    monkeypatch.setattr(svc, "buscar", buscar)
    monkeypatch.setattr(svc, "llegaron", llegaron)
    cliente = TestClient(app)
    cliente.estado = estado
    cliente.como = lambda u: setattr(estado, "cuenta", u) or cliente
    (tmp_path / CLAVE).mkdir()
    (tmp_path / CLAVE / "reunion.m4a").write_bytes(b"audio de mentira")
    return cliente


URL = f"/api/reuniones/{CLAVE}"
NUEVA = {"titulo": "x", "inicio_en": "2026-12-21T10:00:00Z", "aviso_confirmado": True, "aviso_confirmado_en": "2026-12-21T10:00:00Z"}


def _mandar(web, datos=b"audio", huella=None, tipo="audio/webm;codecs=opus", n=1):
    return web.put(f"{URL}/trozos/{n}", content=datos, headers={"content-type": tipo, "x-huella": huella or hashlib.sha256(datos).hexdigest()})


def test_todo_el_equipo_la_ve_y_la_oye(web):
    for u in (QUIEN_GRABO, COMPANERO, ADMIN):
        assert web.como(u).get(URL).json()["texto"] == "Buenos días."
        assert web.get(f"{URL}/audio").content == b"audio de mentira"
    assert web.como(COMPANERO).get(URL).json()["puede_borrar"] is False
    assert web.como(QUIEN_GRABO).get(URL).json()["puede_borrar"] is True
    parte = web.get(f"{URL}/audio", headers={"range": "bytes=0-4"})
    assert parte.status_code == 206 and parte.content == b"audio"


def test_la_cuenta_de_invitado_no_entra_a_nada(web):
    web.como(INVITADO)
    pedidos = [web.get("/api/reuniones"), web.get(URL), web.get(f"{URL}/audio"), web.put(URL, json=NUEVA), _mandar(web),
               web.post(f"{URL}/fin", json={"trozos": 1, "duracion_ms": 1}), web.post(f"{URL}/cerrar"), web.delete(URL),
               web.post(f"{URL}/transcribir"), web.patch(URL, json={"titulo": "y"})]
    assert [p.status_code for p in pedidos] == [403] * len(pedidos)


def test_solo_quien_grabo_la_toca(web):
    for u in (COMPANERO, ADMIN):                       # tampoco un administrador añade audio, la cierra ni la borra
        web.como(u)
        assert [p.status_code for p in (web.put(URL, json=NUEVA), _mandar(web), web.post(f"{URL}/fin", json={"trozos": 1, "duracion_ms": 1}),
                                        web.post(f"{URL}/cerrar"), web.patch(URL, json={"titulo": "y"}), web.delete(URL))] == [403] * 6
    assert web.como(QUIEN_GRABO).patch(URL, json={"titulo": " Con la  municipalidad "}).json() == {"titulo": "Con la municipalidad"}
    web.estado.reunion.usuario_id = None               # la cuenta ya no existe: queda para quien administra
    assert web.como(COMPANERO).delete(URL).status_code == 403 and web.como(ADMIN).delete(URL).status_code == 200


def test_los_ratos_sin_grabar_los_ve_quien_lee_el_texto(web):
    corte = {"desde": "2026-12-21T10:01:00Z", "hasta": "2026-12-21T10:05:00Z", "en_ms": 61_000}
    assert web.post(f"{URL}/fin", json={"trozos": 1, "duracion_ms": 1, "cortes": [corte]}).status_code == 200
    assert web.como(COMPANERO).get(URL).json()["cortes"] == [corte]
    assert web.como(QUIEN_GRABO).post(f"{URL}/fin", json={"trozos": 1, "duracion_ms": 1}).status_code == 200
    assert web.get(URL).json()["cortes"] == [corte]     # un reintento sin ellos no los borra


def test_sin_avisar_a_los_presentes_no_se_graba(web):
    web.estado.reunion = None
    r = web.put(URL, json=NUEVA | {"aviso_confirmado": False})
    assert r.status_code == 422 and "avisar a los presentes" in r.json()["detail"]


def test_la_frase_del_aviso_es_la_misma_en_la_web_y_en_el_telefono(web):
    texto = web.get("/api/reuniones/aviso").json()["texto"]
    puro = (Path(__file__).parents[2] / "frontend/src/reuniones/puro.ts").read_text(encoding="utf-8")
    assert f"FRASE_AVISO = '{texto}'" in puro and f"{svc.DIAS_AUDIO} días" in texto
    assert web.como(INVITADO).get("/api/reuniones/aviso").status_code == 403


def test_un_trozo_cortado_ajeno_o_enorme_no_se_guarda(web, monkeypatch):
    assert _mandar(web, huella="0" * 64).status_code == 422
    assert _mandar(web, tipo="text/html").status_code == 415
    assert _mandar(web, datos=b"").status_code == 422
    assert _mandar(web, n=0).status_code == 422
    monkeypatch.setattr(svc, "TOPE_TROZO", 3)
    assert _mandar(web).status_code == 413
    assert web.put("/api/reuniones/no-es-una-clave", json=NUEVA).status_code == 422


def test_borrar_es_borrar_y_el_telefono_rezagado_se_entera(web, tmp_path):
    assert web.delete(URL).json() == {"borrada": True}
    assert not (tmp_path / CLAVE).exists() and web.estado.reunion.texto == "" == web.estado.reunion.titulo
    assert [web.get(URL).status_code, web.put(URL, json=NUEVA).status_code, _mandar(web).status_code] == [410] * 3


def test_borrar_solo_el_audio_pide_que_haya_texto(web, tmp_path):
    web.estado.reunion.estado = "por_transcribir"
    assert web.delete(f"{URL}?solo_audio=true").status_code == 409
    web.estado.reunion.estado = "lista"
    assert web.delete(f"{URL}?solo_audio=true").json() == {"borrada": False}
    assert not (tmp_path / CLAVE).exists() and web.get(URL).json()["texto"] == "Buenos días."
    assert web.get(f"{URL}/audio").status_code == 404 and _mandar(web).status_code == 410


# --- en la plataforma ----------------------------------------------------------------------------------------------


def test_es_un_modulo_que_se_apaga_y_aprovecha_a_raphi():
    m = next(m for m in plataforma.anfitrion.modulos if m.id == "reuniones")
    assert m.aprovecha == ("pdf.v1",) and not m.necesita                      # sin Raphi se graba igual y espera
    assert svc_modulos.modulo_de_ruta(f"{URL}/trozos/1") == "reuniones"
