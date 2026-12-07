"""backend/tests/test_noticia.py — la noticia que se comparte desde el chat (2026-11-14, prompt 30, esquema `noticia`): el
lector del bloque, el aviso «📰 NOTICIA · REGIONAL» (servicios/redaccion_chat.py), la tarjeta que pide la vista previa
del enlace, las reglas de fábrica que la llevan al tema de su ámbito y la clave que no deja publicar dos veces el mismo
enlace (servicios/registro_chat.py). Sin base de datos; los textos son INVENTADOS.
Uso: cd backend && .venv/bin/python -m pytest -q tests/test_noticia.py
"""
import os

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

import asyncio  # noqa: E402

import pytest  # noqa: E402

from app.servicios import avisos_chat, eventos_sistema, pegado, redaccion_chat as r, registro_chat  # noqa: E402

BLOQUE = """Aquí va la noticia:

```yaml
tipo: noticia
version: 1
titular: "Escuela de arte de Valle Alto pide reparar aulas inundadas por las lluvias"
genero: Comunicado institucional
medio: "Escuela Superior de Arte de Valle Alto (página de Facebook)"
fecha: 12/11/2026
ambito: Región
lugar: "Valle Alto"
resumen:
  - "Las lluvias del 11 de noviembre inundaron aulas y talleres y dañaron trabajos y mobiliario."
  - "Se suspendieron las clases en los talleres afectados."
  - "Docentes y estudiantes piden al gobierno regional y al sector Educación una intervención inmediata."
por_que_importa: "Toca la infraestructura educativa de la región que representa el despacho."
enlace: "https://www.facebook.com/share/p/AbC123/"
temas: [educación, infraestructura, lluvias]
observaciones:
  - "El comunicado no trae cifras de los daños."
```
"""


def test_el_bloque_se_lee_con_sus_sinonimos():
    le = pegado.interpretar(BLOQUE)
    assert le.valido and le.tipo == "noticia", le.errores
    v = le.valores
    assert v["ambito"] == "regional" and v["genero"] == "comunicado" and v["fecha"] == "2026-11-12"
    assert len(v["resumen"]) == 3 and v["temas"] == ["educación", "infraestructura", "lluvias"]


@pytest.mark.parametrize("escrito, ambito", [("Internacional", "internacional"), ("país", "nacional"), ("Perú", "nacional"),
                                             ("regional", "regional"), ("distrital", "local"), ("Municipal", "local")])
def test_el_ambito_admite_lo_que_suele_escribir_un_modelo(escrito, ambito):
    le = pegado.interpretar(BLOQUE.replace("ambito: Región", f"ambito: {escrito}"))
    assert le.valido and le.valores["ambito"] == ambito, le.errores


def test_sin_ambito_o_sin_titular_no_se_registra():
    assert not pegado.interpretar(BLOQUE.replace("ambito: Región\n", "")).valido
    # Un ámbito fuera del vocabulario llega como null con un aviso: el chat no la registra (no sabría a qué tema mandarla).
    le = pegado.interpretar(BLOQUE.replace("ambito: Región", "ambito: provincia lejana"))
    assert le.valores.get("ambito") is None and any("Ámbito" in a for a in le.avisos)
    assert registro_chat.datos_noticia(le.valores).get("ambito") not in registro_chat.AMBITOS_NOTICIA
    assert not pegado.interpretar(BLOQUE.split("titular:")[0] + "genero:" + BLOQUE.split("genero:")[1]).valido


def test_el_aviso_es_elegante_y_el_enlace_va_al_final():
    v = pegado.interpretar(BLOQUE).valores
    t = r.noticia(v)
    assert t.startswith("📰 *COMUNICADO · REGIONAL*\n\n📌 *Escuela de arte de Valle Alto pide reparar aulas inundadas por las lluvias*")
    assert "📍 *Lugar:* Valle Alto" in t
    assert "🔍 RESUMEN:\n- Las lluvias del 11 de noviembre" in t and t.count("\n- ") == 3
    assert "💡 POR QUÉ IMPORTA:\nToca la infraestructura educativa" in t
    assert "🏷️ *Temas:* educación · infraestructura · lluvias" in t
    # La fuente en APA 7 al final, con el enlace entero de último: Telegram pone debajo la vista previa (2026-11-16).
    assert t.endswith("\n🗞️ *Fuente:* Escuela de arte de Valle Alto pide reparar aulas inundadas por las lluvias. (2026, 12 de "
                      "noviembre). _Escuela Superior de Arte de Valle Alto (página de Facebook)_. https://www.facebook.com/share/p/AbC123/")
    assert "observaciones" not in t and "El comunicado no trae cifras" not in t


def test_lo_que_no_consta_no_se_escribe_y_el_resumen_en_un_parrafo_se_parte():
    t = r.noticia({"titular": "Sube el precio del pan", "ambito": "nacional",
                   "resumen": "El precio subió un 8 %. La harina importada encareció la producción."})
    assert t.startswith("📰 *NOTICIA · NACIONAL*")
    assert "Fuente" not in t and "Lugar" not in t and "🔗" not in t and "POR QUÉ IMPORTA" not in t
    assert "- El precio subió un 8 %.\n- La harina importada" in t
    # Más de cuatro viñetas: solo las cuatro primeras.
    assert r.noticia({"titular": "X", "ambito": "local", "resumen": ["a", "b", "c", "d", "e"]}).count("\n- ") == 4


def test_componer_elige_el_formato_de_la_noticia():
    v = pegado.interpretar(BLOQUE).valores
    assert asyncio.run(r.componer(None, "noticia.registrada", "pegado:9", v)) == r.noticia(v)
    assert r.firma_de("noticia.registrada") == "Noticias"


def test_la_tarjeta_pide_la_vista_previa_solo_con_enlace():
    v = pegado.interpretar(BLOQUE).valores
    t = avisos_chat.tarjeta_de("noticia.registrada", v)
    assert t["vista_previa"] is True and t["titulo"].startswith("Escuela de arte") and t["meta"][0] == "Regional"
    assert avisos_chat.tarjeta_de("noticia.registrada", {"titular": "X", "ambito": "local"})["vista_previa"] is False


@pytest.mark.parametrize("ambito, tema", [("internacional", "noticias-internacionales"), ("nacional", "noticias-internacionales"),
                                          ("regional", "noticias"), ("local", "noticias")])
def test_el_ambito_decide_el_tema_por_las_reglas_de_fabrica(ambito, tema):
    """Los dos temas de noticias del grupo: «Noticias · Nacionales e internacionales» (`noticias-internacionales`) y
    «Noticias · Locales y regionales» (`noticias`). Una sola regla cumple con cada ámbito."""
    reglas = [x for x in eventos_sistema.FABRICA if x["evento"] == "noticia.registrada"]
    destinos = [x["destino"] for x in reglas if eventos_sistema.cumple(x["condicion"], {"ambito": ambito})]
    assert destinos == [f"canal:{tema}"]
    assert "noticia.registrada" in eventos_sistema.VOCABULARIO


def test_el_chat_la_reconoce_y_la_registra_aqui_mismo():
    le = registro_chat.reconocer(BLOQUE)
    texto, acciones = registro_chat.respuesta_reconocido(le, 41, False)
    assert texto.startswith("Reconocí un formato «Noticia»: Escuela de arte")
    assert acciones[0] == {"texto": "Registrar en Noticias", "accion": "registrar", "mensaje_id": 41}
    assert "noticia" in registro_chat.REGISTRABLES


def test_los_datos_del_evento_sin_dudas_ni_vacios():
    d = registro_chat.datos_noticia({"titular": "X", "lugar": None, "temas": [], "observaciones": ["duda"], "ambito": "local"})
    assert d == {"titular": "X", "ambito": "local"}


def test_el_mismo_enlace_tiene_la_misma_clave():
    c = registro_chat.clave_noticia
    assert c({"enlace": "https://www.diario.ejemplo.test/nota-1/?utm_source=fb#arriba"}, 1) == c({"enlace": "http://diario.ejemplo.test/nota-1"}, 2)
    assert c({"enlace": "https://diario.ejemplo.test/nota-1"}, 1) != c({"enlace": "https://diario.ejemplo.test/nota-2"}, 1)
    # En Facebook, lo de tras «?» es la nota: dos notas distintas no se confunden.
    fb = "https://m.facebook.com/permalink.php?story_fbid={}&id=9"
    assert c({"enlace": fb.format(1)}, 1) != c({"enlace": fb.format(2)}, 1)
    assert c({"enlace": fb.format(1)}, 1) == c({"enlace": fb.format(1).replace("m.facebook", "www.facebook")}, 5)
    assert c({}, 7) == "noticia:pegado:7" and len(c({"enlace": "x"}, 1)) <= 160


def test_la_fuente_de_prensa_va_en_apa_en_el_chat_y_en_las_reglas():
    """2026-11-16 (docs/decisiones.md §Toda fuente, en APA 7): la pieza de Prensa y la noticia llevan su fuente como
    referencia APA; las plantillas de fábrica la piden por `{referencia}` y las reglas sembradas con el texto de antes
    siguen saliendo con el formato del equipo."""
    from types import SimpleNamespace

    from app.servicios import avisos_chat, eventos_sistema

    pieza = {"titular": "Sube el pan", "clase": "noticia_local", "fuente": "Agencia Andina", "fecha": "2026-11-15",
             "enlace": "https://andina.pe/x"}
    assert r.referencia_prensa(pieza) == "Sube el pan. (2026, 15 de noviembre). _Agencia Andina_. https://andina.pe/x"
    assert r.prensa(pieza).endswith("🗞️ *Fuente:* Sube el pan. (2026, 15 de noviembre). _Agencia Andina_. https://andina.pe/x")
    assert "Fuente" not in r.prensa({"titular": "Sin fuente", "clase": "nota_de_prensa"})
    d = r.con_referencia("prensa.pieza_registrada", pieza)
    assert d["referencia"] == "Sube el pan. (2026, 15 de noviembre). Agencia Andina. https://andina.pe/x"
    assert "referencia" not in r.con_referencia("documento.numerado", {"numero": "1"})
    assert eventos_sistema.plantilla("Noticia: {referencia}", d) == f"Noticia: {d['referencia']}"
    assert any("Fuente: Sube el pan" in x for x in avisos_chat.tarjeta_de("prensa.pieza_registrada", pieza)["meta"])
    viejo = SimpleNamespace(de_fabrica="canal-noticias", texto="Noticia: {titular} · {fuente}")
    assert avisos_chat.usa_redaccion(viejo)
    assert not avisos_chat.usa_redaccion(SimpleNamespace(de_fabrica="canal-noticias", texto="Mi texto: {titular}"))
