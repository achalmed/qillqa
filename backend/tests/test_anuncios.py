"""backend/tests/test_anuncios.py — avisos a todos (2026-10-05): texto breve y acción cerrada."""
import os

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

import pytest  # noqa: E402

from app.servicios import anuncios as svc  # noqa: E402


def test_normalizar_texto_y_accion():
    assert svc.normalizar("  Llegó   una\nactualización ", "recargar") == ("Llegó una actualización", "recargar")
    with pytest.raises(ValueError):
        svc.normalizar("   ", "recargar")
    with pytest.raises(ValueError):
        svc.normalizar("x" * 301, "entendido")
    with pytest.raises(ValueError):
        svc.normalizar("Hola", "borrar_todo")


# --- el aviso y el chat (2026-11-10): nada sale si no se pide; de las novedades, solo lo que no se anunció ----------

NOVEDADES = {"version": "Sin publicar", "items": ["El chat responde órdenes.", "Las muestras salen solo a pedido."]}


def test_un_aviso_no_manda_nada_al_chat_si_no_se_pide():
    assert svc.eventos_del_chat("Llegó una actualización", "recargar", False, NOVEDADES, "1.0.0", "2026-11-10") == []
    assert svc.eventos_del_chat("Reunión a las 3", "entendido", False, {}, "1.0.0", "2026-11-10") == []


def test_con_chat_sale_el_aviso_y_las_novedades_solo_si_es_una_actualizacion():
    solo_aviso = svc.eventos_del_chat("Reunión a las 3", "entendido", True, NOVEDADES, "1.0.0", "2026-11-10")
    assert [e["nombre"] for e in solo_aviso] == ["anuncio.publicado"]
    assert solo_aviso[0]["datos"] == {"texto": "Reunión a las 3", "fecha": "2026-11-10"} and solo_aviso[0]["clave"] is None

    con_novedades = svc.eventos_del_chat("Llegó una actualización", "recargar", True, NOVEDADES, "1.0.0", "2026-11-10")
    assert [e["nombre"] for e in con_novedades] == ["anuncio.publicado", "qillqa.novedades"]
    assert con_novedades[1]["datos"] == NOVEDADES
    assert con_novedades[1]["clave"] == svc.clave_de_novedades(NOVEDADES, "1.0.0")

    # Una actualización sin nada nuevo que contar: solo el aviso.
    sin_items = svc.eventos_del_chat("Llegó una actualización", "recargar", True, {"version": "", "items": []}, "1.0.0", "2026-11-10")
    assert [e["nombre"] for e in sin_items] == ["anuncio.publicado"]
    assert [e["nombre"] for e in svc.eventos_del_chat("Llegó una actualización", "recargar", True, {}, "1.0.0", "2026-11-10")] == ["anuncio.publicado"]


CHANGELOG = {"version": "actualización del 10/11/2026",
             "items": [f"Viñeta {letra}: lo que trae la viñeta {letra}" for letra in "ABCDEFGH"]}


def _lo_que_sale(novedades: dict, anunciadas: list[str]) -> list[str]:
    """Lo que vería el equipo en «Qillqa · Novedades» tras un aviso de despliegue con --chat."""
    eventos = svc.eventos_del_chat("Llegó una actualización", "recargar", True, svc.por_anunciar(novedades, anunciadas),
                                   "0.2.0", "2026-11-10")
    return [x for e in eventos if e["nombre"] == "qillqa.novedades" for x in e["datos"]["items"]]


def test_las_novedades_ya_anunciadas_no_se_repiten_aunque_la_version_no_cambie():
    primero = _lo_que_sale(CHANGELOG, [])
    assert primero == CHANGELOG["items"]
    # El siguiente despliegue con el mismo CHANGELOG (la misma versión 0.2.0): nada.
    assert _lo_que_sale(CHANGELOG, primero) == []
    assert svc.por_anunciar(CHANGELOG, primero) == {}


def test_una_errata_en_una_vineta_ya_anunciada_no_la_vuelve_a_sacar():
    anunciadas = list(CHANGELOG["items"])
    corregido = {**CHANGELOG, "items": [*CHANGELOG["items"][:7], "Viñeta H: lo que trae la viñeta H, ya sin errata"]}
    assert _lo_que_sale(corregido, anunciadas) == []


def test_una_vineta_nueva_arriba_sale_sola():
    anunciadas = list(CHANGELOG["items"])
    con_una_mas = {**CHANGELOG, "items": ["Viñeta Z: lo último", *CHANGELOG["items"]]}
    assert _lo_que_sale(con_una_mas, anunciadas) == ["Viñeta Z: lo último"]
    # Y en el siguiente aviso ya no.
    assert _lo_que_sale(con_una_mas, anunciadas + ["Viñeta Z: lo último"]) == []


def test_la_huella_de_una_vineta_es_su_titulo():
    assert svc.huella_de_item("Los avisos  del Observatorio: Qhawana mira") == "los avisos del observatorio"
    assert svc.huella_de_item("Sin dos puntos") == "sin dos puntos"
    assert svc.huella_de_item("") == "" and svc.huella_de_item(None) == ""
    # Una viñeta repetida en el mismo CHANGELOG sale una vez.
    assert svc.por_anunciar({"items": ["A: uno", "A: otro"]}, []) == {"items": ["A: uno"]}


def test_la_clave_de_las_novedades_depende_de_lo_que_lleva():
    clave = svc.clave_de_novedades(NOVEDADES, "1.0.0")
    assert clave.startswith("qillqa.novedades:1.0.0:") and len(clave.rsplit(":", 1)[1]) == 12
    assert svc.clave_de_novedades(dict(NOVEDADES), "1.0.0") == clave
    assert svc.clave_de_novedades(NOVEDADES, "1.0.1") != clave
    assert svc.clave_de_novedades({**NOVEDADES, "items": NOVEDADES["items"] + ["Algo más."]}, "1.0.0") != clave
    assert svc.clave_de_novedades({}, "1.0.0") == svc.clave_de_novedades({"items": []}, "1.0.0")


def test_lo_que_no_cabe_en_el_mensaje_se_cuenta():
    from app.servicios import redaccion_chat as rc

    texto = rc.novedades(CHANGELOG)
    assert "Viñeta F" in texto and "Viñeta G" not in texto and "- …y 2 más." in texto
    assert "más." not in rc.novedades({"version": "x", "items": CHANGELOG["items"][:6]})


def test_publicar_y_la_api_no_mandan_al_chat_por_omision():
    import inspect

    from app.api.anuncios import DatosAnuncio

    assert inspect.signature(svc.publicar).parameters["chat"].default is False
    assert DatosAnuncio(texto="Reunión a las 3").chat is False
    assert DatosAnuncio(texto="Reunión a las 3", chat=True).chat is True


def test_lo_ultimo_del_changelog_sale_como_novedad():
    """Lo que entró en la última fecha de la primera sección del CHANGELOG real tiene un título que ninguna otra viñeta
    usa (2026-11-10: el cambio del aviso sin chat llegó sin su entrada y habría salido sin anunciar sus novedades): con
    todo lo anterior ya anunciado, `por_anunciar` saca justo esas viñetas."""
    import re
    from pathlib import Path

    from app.servicios.muestras_chat import leer_novedades

    texto = (Path(svc.__file__).resolve().parents[3] / "CHANGELOG.md").read_text(encoding="utf-8")
    seccion = re.search(r"^## [^\n]*\n(.*?)(?=^## |\Z)", texto, re.M | re.S).group(1)
    bloques = ["- " + b for b in re.split(r"^- ", seccion, flags=re.M)[1:]]   # cada viñeta con sus líneas
    fechas = [re.search(r"\((\d{4}-\d{2}-\d{2})", b.splitlines()[0]) for b in bloques]
    if not any(fechas):
        pytest.skip("este CHANGELOG no lleva viñetas fechadas: es el de la demo pública (demo/vendor/CHANGELOG.md), "
                    "y lo que esta prueba vigila es la disciplina del CHANGELOG real y de docs/decisiones.md, que "
                    "la demo ni siquiera exporta")
    ultima = max(m.group(1) for m in fechas if m)
    nuevas = [leer_novedades("## [x]\n" + b)["items"][0] for b, m in zip(bloques, fechas) if m and m.group(1) == ultima]
    todas = leer_novedades(texto)["items"]
    assert nuevas, "la primera sección del CHANGELOG no tiene viñetas con fecha"
    anteriores = [x for x in todas if x not in nuevas]
    assert svc.por_anunciar(leer_novedades(texto), anteriores).get("items") == nuevas
    # Y lo decidido llega a las novedades: ninguna decisión fechada es más nueva que lo último del CHANGELOG.
    decisiones = (Path(svc.__file__).resolve().parents[3] / "docs" / "decisiones.md").read_text(encoding="utf-8")
    decidido = max(re.findall(r"^## .*\((\d{4}-\d{2}-\d{2})", decisiones, re.M), default="")
    assert decidido <= ultima, f"docs/decisiones.md tiene una decisión del {decidido} sin su entrada en el CHANGELOG"
