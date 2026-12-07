"""backend/tests/test_almacenamiento.py: Datos y almacenamiento (2026-11-23). Todo sobre carpetas de prueba en tmp_path:
qué es basura segura, la vista previa que no toca nada, la papelera que se restaura y que una fuente nunca se borra."""
import asyncio
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "x" * 40)

import pytest  # noqa: E402

from app.servicios import almacenamiento as alm  # noqa: E402

AHORA = datetime(2026, 11, 23, 5, 0, tzinfo=timezone.utc)


def test_los_restos_de_latex_solo_junto_a_su_tex():
    hermanos = {"oficio.tex", "oficio.aux", "oficio.run.xml", "oficio.pdf", "notas.log", "oficio.synctex.gz"}
    assert alm.es_intermedio_latex("oficio.aux", hermanos)
    assert alm.es_intermedio_latex("oficio.run.xml", hermanos)
    assert alm.es_intermedio_latex("oficio.synctex.gz", hermanos)
    assert not alm.es_intermedio_latex("notas.log", hermanos)      # sin su .tex: no se sabe de dónde salió
    assert not alm.es_intermedio_latex("oficio.pdf", hermanos)
    assert not alm.es_intermedio_latex("oficio.tex", hermanos)


def test_los_registros_viejos_y_los_vivos():
    hace = lambda d: AHORA - timedelta(days=d)  # noqa: E731
    assert alm.es_registro_viejo("api.log.1", hace(0), AHORA)
    assert alm.es_registro_viejo("despliegue-20261026.log", hace(40), AHORA)
    assert not alm.es_registro_viejo("despliegue-20261026.log", hace(3), AHORA)
    assert not alm.es_registro_viejo("api.log", hace(400), AHORA)   # lo escribe la API mientras corre
    assert not alm.es_registro_viejo("notas.txt", hace(400), AHORA)


def test_una_fuente_nunca_se_borra():
    for nombre in ("OF-0152-2026.pdf", "oficio.tex", "Informe.docx", "cuadro.xlsx", "despacho.cls"):
        assert not alm.se_puede_borrar(Path(nombre))
    assert alm.se_puede_borrar(Path("pagina-1.png")) and alm.se_puede_borrar(Path("oficio.aux"))


def test_legible():
    assert alm.legible(512) == "512 B" and alm.legible(2048) == "2 KB" and alm.legible(5 * 1024 ** 2) == "5,0 MB"
    assert alm.legible(int(1.25 * 1024 ** 3)) == "1,2 GB"


@pytest.fixture
def lugares(tmp_path, monkeypatch):
    docs, logs, fichas = tmp_path / "documentos", tmp_path / "logs", tmp_path / "fichas"
    for d in (docs / "oficios" / "2026", docs / "chat" / "2026-11", logs, fichas):
        d.mkdir(parents=True)
    viejo = (AHORA - timedelta(days=2)).timestamp()
    for nombre in ("OF-1.tex", "OF-1.pdf", "OF-1.aux", "OF-1.log"):
        f = docs / "oficios" / "2026" / nombre
        f.write_text("x" * 10)
        os.utime(f, (viejo, viejo))
    (docs / "chat" / "2026-11" / "a_huerfano.pdf").write_text("p" * 30)
    (docs / "chat" / "2026-11" / "b_usado.png").write_text("u" * 5)
    (logs / "api.log").write_text("vivo")
    (logs / "api.log.1").write_text("rotado")
    (fichas / "Ficha-1.png").write_text("f")
    monkeypatch.setattr(alm, "_raiz_documentos", lambda: docs)
    monkeypatch.setattr(alm, "raiz_registros", lambda: logs)
    monkeypatch.setattr(alm, "raiz_fichas", lambda: fichas)

    class Chat:
        async def archivos_huerfanos(self):
            return {"raiz": str(docs), "total": 35, "huerfanos": [{"ruta": "chat/2026-11/a_huerfano.pdf", "bytes": 30}]}

    import tiqsi.modulo

    monkeypatch.setattr(tiqsi.modulo, "opcional", lambda n: Chat() if n == "conversaciones.v1" else None)
    return docs, logs, fichas


def test_la_vista_previa_no_toca_nada(lugares):
    docs, logs, _ = lugares
    v = asyncio.run(alm.vista_previa("latex_intermedios"))
    assert v["archivos"] == 2 and v["bytes"] == 20 and sorted(v["muestra"]) == ["oficios/2026/OF-1.aux", "oficios/2026/OF-1.log"]
    assert (docs / "oficios" / "2026" / "OF-1.aux").exists()
    assert asyncio.run(alm.vista_previa("registros_viejos"))["muestra"] == ["api.log.1"]
    with pytest.raises(KeyError):
        asyncio.run(alm.vista_previa("todo"))


def test_aplicar_borra_solo_lo_suyo(lugares):
    docs, logs, fichas = lugares
    assert asyncio.run(alm.aplicar("latex_intermedios", "edison"))["archivos"] == 2
    assert sorted(p.name for p in (docs / "oficios" / "2026").iterdir()) == ["OF-1.pdf", "OF-1.tex"]
    assert asyncio.run(alm.aplicar("registros_viejos", "edison"))["archivos"] == 1 and (logs / "api.log").exists()
    assert asyncio.run(alm.aplicar("cache_fichas", "edison"))["archivos"] == 1 and not any(fichas.iterdir())


def test_los_huerfanos_van_a_la_papelera_y_vuelven(lugares):
    docs, _, _ = lugares
    hecho = asyncio.run(alm.aplicar("chat_huerfanos", "edison"))
    assert hecho["archivos"] == 1 and hecho["bytes"] == 30 and not (docs / "chat" / "2026-11" / "a_huerfano.pdf").exists()
    lotes = alm.lotes_papelera()
    assert [x["id"] for x in lotes] == [hecho["lote"]] and lotes[0]["archivos"] == 1
    # Mientras no vence, «papelera vencida» no lo toca.
    assert asyncio.run(alm.vista_previa("papelera_vencida"))["archivos"] == 0
    assert alm.restaurar(hecho["lote"]) == {"archivos": 1, "quedan": 0}
    assert (docs / "chat" / "2026-11" / "a_huerfano.pdf").read_text() == "p" * 30 and alm.lotes_papelera() == []
    with pytest.raises(LookupError):
        alm.restaurar("../../etc")


def test_la_papelera_vencida_se_vacia_entera(lugares, monkeypatch):
    docs, _, _ = lugares
    hecho = asyncio.run(alm.aplicar("chat_huerfanos", "edison"))
    m = alm.raiz_papelera() / hecho["lote"] / "manifiesto.json"
    import json

    datos = json.loads(m.read_text())
    m.write_text(json.dumps({**datos, "vence": (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()}))
    v = asyncio.run(alm.vista_previa("papelera_vencida"))
    assert v["archivos"] == 1   # el PDF apartado (el manifiesto no cuenta)
    assert asyncio.run(alm.aplicar("papelera_vencida", "edison"))["archivos"] == 1
    assert not (alm.raiz_papelera() / hecho["lote"]).exists()


def test_cada_ruta_es_solo_del_administrador():
    from app.api import almacenamiento as api

    def deps(d, vistas):
        for x in d.dependencies:
            vistas.add(getattr(x.call, "__name__", ""))
            deps(x, vistas)
        return vistas

    rutas = [r for r in api.router.routes if hasattr(r, "dependant")]
    assert len(rutas) >= 12   # medir, limpiezas, papelera y respaldos
    for r in rutas:
        assert "solo_administrador" in deps(r.dependant, set()), r.path


def test_aplicar_pide_confirmar():
    from fastapi import HTTPException

    from app.api import almacenamiento as api

    with pytest.raises(HTTPException) as e:
        asyncio.run(api.aplicar("cache_fichas", api.Confirmacion(confirmar=False), None))
    assert e.value.status_code == 422


# --- archivos sin uso, papelera por elemento y «optimizar lo seguro» -------------------------------------------------


@pytest.fixture
def modulos(tmp_path, monkeypatch):
    docs, media = tmp_path / "documentos", tmp_path / "mediateca"
    (docs / "chat" / "2026-11").mkdir(parents=True)
    (docs / "recibidos" / "2026" / "11").mkdir(parents=True)
    (media / "2026").mkdir(parents=True)
    (docs / "chat" / "2026-11" / "ab12cd34_foto.png").write_bytes(b"x" * 40)
    (docs / "recibidos" / "2026" / "11" / "suelto.pdf").write_bytes(b"r" * 70)
    (media / "2026" / "huerfana.jpg").write_bytes(b"m" * 90)
    monkeypatch.setattr(alm, "_raiz_documentos", lambda: docs)
    apartados, purgados, restaurados = [], [], []

    class Chat:
        async def archivos_huerfanos(self):
            return {"raiz": str(docs), "huerfanos": [{"ruta": "chat/2026-11/ab12cd34_foto.png", "bytes": 40, "fecha": "2026-11-20",
                                                     "certeza": "alta", "motivo": "Ningún mensaje lo nombra"}]}

    class Medios:
        async def sin_uso(self):
            return {"raiz": str(media),
                    "medios": [{"id": 7, "nombre": "IMG_1.jpg", "bytes": 500, "fecha": "2026-10-01", "certeza": "alta",
                                "motivo": "Rechazada", "miniatura": "/api/fototeca/7/miniatura?v=0"},
                               {"id": 8, "nombre": "IMG_2.jpg", "bytes": 600, "fecha": "2026-10-02", "certeza": "revisar", "motivo": "Sin uso"}],
                    "archivos": [{"ruta": "2026/huerfana.jpg", "bytes": 90, "fecha": "2026-09-01", "certeza": "alta", "motivo": "Sin ficha"}]}

        async def papelera_lote(self, ids):
            apartados.extend(ids)
            return len(ids)

        async def en_papelera(self):
            return [{"id": 9, "nombre": "IMG_9.jpg", "bytes": 300, "eliminada_en": "2026-11-20T10:00:00+00:00", "miniatura": "/m/9"}]

        async def restaurar_lote(self, ids):
            restaurados.extend(ids)
            return len(ids)

        async def purgar(self, ids):
            purgados.extend(ids)
            return {"medios": len(ids), "bytes": 300}

        def __dir__(self):
            return ["sin_uso", "papelera_lote", "en_papelera", "restaurar_lote", "purgar"]

    class Recibidos:
        async def archivos_sin_ficha(self):
            return {"raiz": str(docs), "archivos": [{"ruta": "recibidos/2026/11/suelto.pdf", "bytes": 70, "fecha": "2026-11-01",
                                                     "certeza": "revisar", "motivo": "Sin ficha"}]}

        def __dir__(self):
            return ["archivos_sin_ficha"]

    import tiqsi.modulo

    hay = {"conversaciones.v1": Chat(), "medios.v2": Medios(), "recibidos.v1": Recibidos()}
    monkeypatch.setattr(tiqsi.modulo, "opcional", lambda n: hay.get(n))
    return docs, media, apartados, purgados, restaurados


def test_sin_uso_junta_lo_de_cada_modulo_con_su_certeza(modulos):
    r = asyncio.run(alm.sin_uso())
    por_id = {x["id"]: x for x in r["elementos"]}
    assert set(por_id) == {"chat:chat/2026-11/ab12cd34_foto.png", "mediateca:7", "mediateca:8", "mediateca_archivo:2026/huerfana.jpg",
                           "recibidos:recibidos/2026/11/suelto.pdf"}
    assert por_id["recibidos:recibidos/2026/11/suelto.pdf"]["certeza"] == "revisar"   # lo recibido, siempre a revisar
    assert por_id["chat:chat/2026-11/ab12cd34_foto.png"]["nombre"] == "foto.png"
    assert por_id["chat:chat/2026-11/ab12cd34_foto.png"]["miniatura"].startswith("/api/admin/almacenamiento/miniatura?id=")
    assert por_id["mediateca:7"]["miniatura"] == "/api/fototeca/7/miniatura?v=0"
    assert r["alta"] == {"archivos": 3, "bytes": 630} and r["revisar"] == {"archivos": 2, "bytes": 670}
    assert [x["bytes"] for x in r["elementos"]] == sorted((x["bytes"] for x in r["elementos"]), reverse=True)


def test_apartar_solo_lo_que_sigue_sin_uso(modulos):
    docs, media, apartados, _, _ = modulos
    hecho = asyncio.run(alm.apartar(["chat:chat/2026-11/ab12cd34_foto.png", "mediateca:7", "mediateca_archivo:2026/huerfana.jpg",
                                     "chat:chat/2026-11/otro.png", "recibidos:../../etc/passwd"], "edison"))
    assert hecho == {"archivos": 2, "bytes": 630, "medios": 1} and apartados == [7]
    assert not (docs / "chat" / "2026-11" / "ab12cd34_foto.png").exists() and not (media / "2026" / "huerfana.jpg").exists()
    assert (docs / "recibidos" / "2026" / "11" / "suelto.pdf").exists()   # no lo pidió nadie


def test_la_papelera_por_elemento_restaura_y_elimina(modulos):
    docs, media, _, purgados, restaurados = modulos
    asyncio.run(alm.apartar(["chat:chat/2026-11/ab12cd34_foto.png", "mediateca_archivo:2026/huerfana.jpg"], "edison"))
    items = asyncio.run(alm.papelera())
    assert {x["origen"] for x in items} == {"chat", "mediateca_archivo", "mediateca"}
    chat = next(x for x in items if x["origen"] == "chat")
    huerfana = next(x for x in items if x["origen"] == "mediateca_archivo")
    assert asyncio.run(alm.restaurar_elementos([chat["id"], "mediateca:9"])) == {"restaurados": 2} and restaurados == [9]
    assert (docs / "chat" / "2026-11" / "ab12cd34_foto.png").exists()
    r = asyncio.run(alm.eliminar_elementos([huerfana["id"], "mediateca:9"], "edison"))
    assert r == {"eliminados": 2, "bytes": 390} and purgados == [9]
    assert [x for x in asyncio.run(alm.papelera()) if x["origen"] != "mediateca"] == []   # el lote quedó vacío y se quitó


def test_miniatura_solo_imagenes_bajo_su_raiz(modulos):
    assert alm.ruta_de_miniatura("chat:chat/2026-11/ab12cd34_foto.png").name == "ab12cd34_foto.png"
    assert alm.ruta_de_miniatura("recibidos:recibidos/2026/11/suelto.pdf") is None    # no es imagen
    assert alm.ruta_de_miniatura("chat:../../x.png") is None and alm.ruta_de_miniatura("otro:a.png") is None


def test_por_categoria():
    archivos = [{"categoria": "chat", "bytes": 10}, {"categoria": "caches", "bytes": 5}, {"categoria": "caches", "bytes": 1},
                {"categoria": "", "bytes": 99}]
    cats = {c["clave"]: c["bytes"] for c in alm.por_categoria(archivos, [{"bytes": 30}, {"bytes": 12}])}
    assert cats["chat"] == 10 and cats["caches"] == 6 and cats["base_de_datos"] == 42 and cats["mediateca"] == 0
    assert [c["clave"] for c in alm.por_categoria([], [])][0] == "documentos"


def test_optimizar_lo_seguro_no_incluye_huerfanos_ni_papelera():
    assert "chat_huerfanos" not in alm.SEGURAS and "papelera_vencida" not in alm.SEGURAS
    assert set(alm.SEGURAS) <= set(alm.LIMPIEZAS)


def test_los_adjuntos_viejos_van_a_la_papelera_y_el_mensaje_queda(modulos, monkeypatch):
    docs, _, _, _, _ = modulos
    (docs / "chat" / "2026-09").mkdir(parents=True)
    (docs / "chat" / "2026-09" / "aa_informe.pdf").write_bytes(b"i" * 500)
    marcados, devueltos = [], []
    import tiqsi.modulo

    chat = tiqsi.modulo.opcional("conversaciones.v1")

    async def adjuntos_viejos(dias, min_bytes):
        assert (dias, min_bytes) == (60, 0)
        return {"raiz": str(docs), "adjuntos": [{"id": 41, "ruta": "chat/2026-09/aa_informe.pdf", "nombre": "informe.pdf", "bytes": 500,
                                                 "fecha": "2026-09-01", "canal": "Coordinación", "certeza": "alta", "motivo": "Viejo"}]}

    async def quitar_adjuntos(ids, lote):
        marcados.append((ids, lote))
        return len(ids)

    async def devolver_adjuntos(ids):
        devueltos.extend(ids)
        return len(ids)

    chat.adjuntos_viejos, chat.quitar_adjuntos, chat.devolver_adjuntos = adjuntos_viejos, quitar_adjuntos, devolver_adjuntos
    lista = asyncio.run(alm.adjuntos_del_chat(60, 0))
    assert [x["id"] for x in lista] == ["chat_adjunto:41"] and lista[0]["canal"] == "Coordinación"
    assert asyncio.run(alm.apartar_adjuntos(["chat_adjunto:41", "chat_adjunto:99"], "edison", 60, 0)) == {"archivos": 1, "bytes": 500}
    assert not (docs / "chat" / "2026-09" / "aa_informe.pdf").exists() and marcados[0][0] == [41]
    item = next(x for x in asyncio.run(alm.papelera()) if x["origen"] == "chat_adjunto")
    asyncio.run(alm.restaurar_elementos([item["id"]]))
    assert (docs / "chat" / "2026-09" / "aa_informe.pdf").exists() and devueltos == [41]   # el mensaje vuelve a mostrarlo


def test_varias_limpiezas_juntas(modulos, monkeypatch, tmp_path):
    docs, media, apartados, _, _ = modulos
    fichas = tmp_path / "fichas"
    fichas.mkdir()
    (fichas / "Ficha-1.png").write_bytes(b"f" * 7)
    monkeypatch.setattr(alm, "raiz_fichas", lambda: fichas)
    monkeypatch.setattr("app.config.raiz_cache_imagenes", lambda: None)
    monkeypatch.setattr("app.config.raiz_fototeca", lambda: media)
    v = asyncio.run(alm.vista_combinada(["cache", "mediateca_sin_uso", "nada"]))
    assert [p["clave"] for p in v["partes"]] == ["cache", "mediateca_sin_uso"]
    assert v["partes"][0]["bytes"] == 7 and v["partes"][1]["archivos"] == 2   # la rechazada y el archivo sin ficha, no la de revisar
    h = asyncio.run(alm.aplicar_combinado(["cache", "mediateca_sin_uso"], "edison"))
    assert h["archivos"] == 1 and h["a_la_papelera"] == 2 and apartados == [7]
    assert not (fichas / "Ficha-1.png").exists()


def test_la_cache_de_la_mediateca_es_solo_lo_derivado(tmp_path, monkeypatch):
    """2026-11-23: `cache/prensa` (créditos del banco, subidas al editor, salida de videos) no es caché de la Mediateca."""
    cache = tmp_path / "mediateca" / "cache"
    for rel in ("miniatura/ab/x-1.jpg", "vista/ab/x-1.jpg", "exportes/ab/x-web.jpg", "poster/ab/v.jpg",
                "prensa/banco/creditos.json", "prensa/banco/fototeca/ft-390-0.jpg", "prensa/banco/subidas-editor/logo.png",
                "prensa/salida/redes/facebook/103015.mp4", "miniatura/ab/notas.txt"):
        f = cache / rel
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_bytes(b"x")
    monkeypatch.setattr("app.config.raiz_fototeca", lambda: tmp_path / "mediateca")
    v = asyncio.run(alm.vista_previa("cache_mediateca"))
    assert sorted(v["muestra"]) == ["exportes/ab/x-web.jpg", "miniatura/ab/x-1.jpg", "poster/ab/v.jpg", "vista/ab/x-1.jpg"]
    asyncio.run(alm.aplicar("cache_mediateca", "edison"))
    quedan = sorted(str(p.relative_to(cache)) for p in cache.rglob("*") if p.is_file())
    assert quedan == ["miniatura/ab/notas.txt", "prensa/banco/creditos.json", "prensa/banco/fototeca/ft-390-0.jpg",
                      "prensa/banco/subidas-editor/logo.png", "prensa/salida/redes/facebook/103015.mp4"]


def test_es_derivada():
    raiz = Path("/c")
    assert alm.es_derivada(Path("/c/miniatura/a.jpg"), raiz, alm.SUBCARPETAS_CACHE_MEDIATECA)
    assert not alm.es_derivada(Path("/c/prensa/banco/a.jpg"), raiz, alm.SUBCARPETAS_CACHE_MEDIATECA)
    assert not alm.es_derivada(Path("/c/miniatura/creditos.json"), raiz, alm.SUBCARPETAS_CACHE_MEDIATECA)
    assert alm.es_derivada(Path("/x/pagina-1.png"), Path("/x")) and not alm.es_derivada(Path("/x/doc.pdf"), Path("/x"))
