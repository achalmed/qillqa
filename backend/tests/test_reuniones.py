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
from app.servicios import reuniones_vivo as vivo  # noqa: E402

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
                borrada_en=None, ultimo_trozo_en=None, aviso_texto="", cortes=[], marcas=[])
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

    async def rollback(self):
        pass

    def add(self, fila):
        self.__class__.nuevas.append(fila)

    nuevas: list = []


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


# --- subir un audio ya grabado y corregir el texto (2026-12-24) -----------------------------------------------------


def _subir(web, datos=b"audio", nombre="Asamblea de Vinchos.MP3", confirmado="true", **k):
    return web.post(f"{URL}/archivo", params={"nombre": nombre, "confirmado": confirmado, **k}, content=datos)


def test_un_audio_ya_grabado_entra_entero_y_queda_por_unir(web, tmp_path):
    web.estado.reunion = None
    SesionFalsa.nuevas.clear()
    shutil.rmtree(tmp_path / CLAVE)
    assert _subir(web, inicio_en="2026-12-20T15:00:00Z").json() == {"clave": CLAVE, "estado": "por_unir", "bytes": 5}
    assert (tmp_path / CLAVE / "original.mp3").read_bytes() == b"audio" and not (tmp_path / CLAVE / ".original.parcial").exists()
    r = SesionFalsa.nuevas[0]
    assert (r.titulo, r.estado, r.usuario_id, r.trozos_total, r.cerrada) == ("Asamblea de Vinchos", "por_unir", 7, 1, True)
    assert r.aviso_texto == svc.FRASE_SUBIDA and r.inicio_en == datetime(2026, 12, 20, 15, tzinfo=timezone.utc)
    assert svc.original(r) == tmp_path / CLAVE / "original.mp3"
    r.creada_en = AHORA                                # en la base la pone el servidor
    assert svc.ficha(r, "Ana", QUIEN_GRABO)["origen"] == "archivo" and svc.ficha(reunion(), "Ana", QUIEN_GRABO)["origen"] == "grabada"


def test_lo_que_no_se_recibe_no_deja_nada_en_el_disco(web, tmp_path, monkeypatch):
    web.estado.reunion = None
    shutil.rmtree(tmp_path / CLAVE)
    sin_confirmar = _subir(web, confirmado="false")
    assert sin_confirmar.status_code == 422 and "sabían que se grababa" in sin_confirmar.json()["detail"]
    assert [_subir(web, nombre=n).status_code for n in ("virus.exe", "lista.m3u8", "sin-extension")] == [415] * 3
    assert _subir(web, datos=b"").status_code == 422
    monkeypatch.setattr(svc, "TOPE_ARCHIVO", 3)
    assert _subir(web).status_code == 413
    assert not (tmp_path / CLAVE).exists()
    monkeypatch.setattr(svc, "TOPE_ARCHIVO", 10)
    monkeypatch.setattr(svc, "MARGEN_DISCO", 10 ** 18)
    assert _subir(web).status_code == 507
    assert web.como(INVITADO).post(f"{URL}/archivo", params={"nombre": "a.mp3", "confirmado": "true"}, content=b"a").status_code == 403


def test_subir_dos_veces_el_mismo_no_pisa_el_primero(web, tmp_path):
    assert _subir(web).status_code == 409
    assert (tmp_path / CLAVE / "reunion.m4a").read_bytes() == b"audio de mentira"


@con_ffmpeg
def test_un_archivo_subido_se_pasa_al_audio_de_la_reunion(tmp_path):
    wav = tmp_path / "original.wav"
    subprocess.run(["ffmpeg", "-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=2", str(wav)], check=True)
    ms, ilegibles = union.unir(union.plan([union.Trozo(1, wav)], 1), tmp_path / "reunion.m4a")
    assert 1900 <= ms <= 2100 and not ilegibles and (tmp_path / "reunion.m4a").stat().st_size > 0
    (tmp_path / "original.mp3").write_text("esto no es un audio")
    with pytest.raises(RuntimeError):
        union.unir(union.plan([union.Trozo(1, tmp_path / "original.mp3")], 1), tmp_path / "otra.m4a")
    assert not (tmp_path / "otra.m4a").exists()


def test_el_texto_lo_corrige_solo_quien_grabo(web):
    cuerpo = {"segmentos": [{"d": 12.34, "h": 15, "t": "  El alcalde   de Vinchos. "}, {"d": 3, "h": 2, "t": "Buenos días."},
                            {"d": 20, "h": 21, "t": "   "}]}
    for u in (COMPANERO, ADMIN):
        assert web.como(u).put(f"{URL}/texto", json=cuerpo).status_code == 403
    limpio = [{"d": 3.0, "h": 3.0, "t": "Buenos días."}, {"d": 12.3, "h": 15.0, "t": "El alcalde de Vinchos."}]
    assert web.como(QUIEN_GRABO).put(f"{URL}/texto", json=cuerpo).json() == {"segmentos": limpio}
    assert web.como(COMPANERO).get(URL).json()["texto"] == "Buenos días.\nEl alcalde de Vinchos."
    web.estado.reunion.estado = "transcribiendo"
    assert web.como(QUIEN_GRABO).put(f"{URL}/texto", json=cuerpo).status_code == 409


# --- la grabación vista y manejada desde otro equipo (2026-12-24) --------------------------------------------------


LATIDO = {"fase": "grabando", "ms": 61_000, "nivel": 0.4, "equipo": "Celular", "microfono": "Micrófono de mesa"}


@pytest.fixture
def en_vivo(web, monkeypatch):
    """La reunión de `web`, grabándose; `en_vivo.pasan(s)` adelanta el reloj."""
    web.estado.reunion.estado, web.estado.reunion.audio = "grabando", ""
    vivo._vivas.clear()
    ahora = SimpleNamespace(t=1000.0)
    monkeypatch.setattr(vivo, "reloj", lambda: ahora.t)
    web.pasan = lambda s: setattr(ahora, "t", ahora.t + s)
    return web


def test_el_equipo_que_graba_late_y_recibe_las_ordenes_hasta_que_las_cumple(en_vivo):
    web = en_vivo
    assert web.post(f"{URL}/orden", json={"orden": "pausar"}).status_code == 409      # nadie la graba todavía
    assert web.post(f"{URL}/latido", json=LATIDO).json() == {"ordenes": []}
    visto = web.como(COMPANERO).get(URL).json()["vivo"]                                # todo el equipo ve cómo va
    assert (visto["fase"], visto["ms"], visto["equipo"], visto["microfono"]) == ("grabando", 61_000, "Celular", "Micrófono de mesa")
    assert web.post(f"{URL}/orden", json={"orden": "pausar"}).status_code == 403       # pero no la maneja
    assert web.como(ADMIN).post(f"{URL}/orden", json={"orden": "terminar"}).status_code == 403
    web.como(QUIEN_GRABO)
    assert web.post(f"{URL}/orden", json={"orden": "apagar"}).status_code == 422
    uno = web.post(f"{URL}/orden", json={"orden": "pausar"}).json()["orden"]
    dos = web.post(f"{URL}/orden", json={"orden": "marcar", "nota": "  el  acuerdo "}).json()["orden"]
    assert dos > uno and web.get(URL).json()["vivo"]["ordenes_pendientes"] == 2
    # La respuesta se perdió en la red: el latido siguiente las trae otra vez, hasta que diga cuál cumplió.
    for _ in range(2):
        assert [(o["orden"], o["nota"]) for o in web.post(f"{URL}/latido", json=LATIDO).json()["ordenes"]] == [("pausar", ""), ("marcar", "el acuerdo")]
    assert [o["id"] for o in web.post(f"{URL}/latido", json=LATIDO | {"hecha": uno}).json()["ordenes"]] == [dos]
    assert web.post(f"{URL}/latido", json=LATIDO | {"hecha": dos, "fase": "pausa"}).json() == {"ordenes": []}
    assert web.get(URL).json()["vivo"]["fase"] == "pausa"


def test_sin_latido_no_se_sabe_nada_y_una_orden_vieja_no_se_cumple(en_vivo):
    web = en_vivo
    web.post(f"{URL}/latido", json=LATIDO)
    web.post(f"{URL}/orden", json={"orden": "terminar"})
    web.pasan(vivo.ORDEN_VALE_S + 1)                                                   # el teléfono estuvo sin señal
    assert web.get(URL).json()["vivo"] is None
    assert web.post(f"{URL}/orden", json={"orden": "pausar"}).status_code == 409
    assert web.post(f"{URL}/latido", json=LATIDO).json() == {"ordenes": []}             # volvió: aquel «terminar» ya no vale
    web.estado.reunion.estado = "lista"                                                # terminada: deja de latir
    assert web.post(f"{URL}/latido", json=LATIDO).json() == {"ordenes": []} and web.get(URL).json()["vivo"] is None
    assert web.como(INVITADO).post(f"{URL}/latido", json=LATIDO).status_code == 403


def test_los_momentos_marcados_llegan_con_el_fin_y_los_ve_quien_lee(web):
    marcas = [{"en_ms": 90_000, "nota": " el  acuerdo "}, {"en_ms": 5000, "nota": ""}, {"en_ms": 90_000, "nota": ""}]
    assert web.post(f"{URL}/fin", json={"trozos": 1, "duracion_ms": 1, "marcas": marcas}).status_code == 200
    assert web.como(COMPANERO).get(URL).json()["marcas"] == [{"en_ms": 5000, "nota": ""}, {"en_ms": 90_000, "nota": "el acuerdo"}]
    assert web.como(QUIEN_GRABO).post(f"{URL}/fin", json={"trozos": 1, "duracion_ms": 1}).status_code == 200
    assert len(web.get(URL).json()["marcas"]) == 2                                     # un reintento sin ellas no las borra


# --- en la plataforma ----------------------------------------------------------------------------------------------


def test_es_un_modulo_que_se_apaga_y_aprovecha_a_raphi():
    m = next(m for m in plataforma.anfitrion.modulos if m.id == "reuniones")
    assert m.aprovecha == ("pdf.v1",) and not m.necesita                      # sin Raphi se graba igual y espera
    assert svc_modulos.modulo_de_ruta(f"{URL}/trozos/1") == "reuniones"
