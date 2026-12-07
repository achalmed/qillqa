"""backend/tests/test_proyecto_ley_recibido.py — el proyecto de ley recibido (prompt 25, 2026-11-03): el esquema
`proyecto-ley-recibido` lee el bloque, el evento `entrada.proyecto_ley` está en el vocabulario con sus dos reglas de
fábrica (canal Proyectos de ley y grupo de Telegram) y el mensaje se escribe con los rótulos del prompt.

Pruebas puras (sin base de datos). Los textos son INVENTADOS.
Uso: cd backend && .venv/bin/python -m pytest -q tests/test_proyecto_ley_recibido.py
"""
import os
from datetime import date
from pathlib import Path

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

import pytest  # noqa: E402

from app.servicios import avisos_chat, eventos_sistema, pegado, redaccion_chat as r  # noqa: E402


import pytest as _pytest  # noqa: E402


@_pytest.fixture(autouse=True)
def _rotulos_sin_negrita(monkeypatch):
    """Estas pruebas miran el CONTENIDO de cada aviso; la negrita de las etiquetas (2026-11-09) la prueba
    `test_las_etiquetas_van_en_negrita` de test_redaccion_chat.py."""
    monkeypatch.setattr(r, "resaltar_etiqueta", lambda linea: linea)

BLOQUE = """```yaml
tipo: proyecto-ley-recibido
version: 1
titulo: "Ley que promueve las ferias de productores agrarios"
numero: null
situacion: borrador
origen: gremio
proponente: "Asociación de Productores de Valle Alto"
proponente_cargo: null
grupo_parlamentario: null
pedido: que lo presente
plazo: null
contacto: "Presidenta de la asociación, por WhatsApp"
via: wsp
fecha_recepcion: 2026-11-01
documento: "Carta N.º 012-2026-APVA"
materia: "Ferias de productores"
sectores: ["Agricultura", "Gobiernos locales"]
problema: "Los productores no tienen espacios municipales para vender sin intermediarios."
propuesta:
  - "Obliga a las municipalidades a habilitar un espacio de feria semanal"
normas:
  - norma: "Ley 27972"
    articulos: "83"
    efecto: incorporar
partes:
  exposicion_motivos: sí
  antecedentes: no
  costo_beneficio: no
  formula_legal: true
  beneficiarios: null
  firmas: null
alertas: []
prioridad: media
resumen: "Una asociación de productores pide que el despacho presente una ley de ferias."
observaciones:
  - "No consta quién firma la carta."
```

⚖️ PROYECTO DE LEY RECIBIDO
📌 *Ley que promueve las ferias de productores agrarios*
"""


def test_el_bloque_se_lee_con_sus_sinonimos():
    le = pegado.interpretar(BLOQUE, ("proyecto-ley-recibido",))
    assert le.valido, le.errores
    v = le.valores
    assert (v["situacion"], v["origen"], v["pedido"], v["via"]) == ("propuesta", "organizacion", "patrocinar", "whatsapp")
    assert v["normas"] == [{"norma": "Ley 27972", "articulos": "83", "efecto": "incorpora"}]
    assert v["partes"] == {"exposicion_motivos": True, "antecedentes": False, "costo_beneficio": False, "formula_legal": True}
    assert "numero" not in v and "plazo" not in v
    assert le.resto.lstrip().startswith("⚖️ PROYECTO DE LEY RECIBIDO")


def test_sin_sumilla_ni_pedido_no_se_aplica():
    le = pegado.interpretar("tipo: proyecto-ley-recibido\nversion: 1\norigen: diputado\n", ("proyecto-ley-recibido",))
    assert not le.valido
    assert any("Sumilla" in e for e in le.errores) and any("pide a la entidad" in e for e in le.errores)


def test_el_ejemplo_del_prompt_se_lee_sin_avisos():
    prompt = Path(__file__).resolve().parents[3] / "prompts" / "06 legislativo" / "prompt_25_proyecto_de_ley_recibido.md"
    if not prompt.exists():
        pytest.skip("el repo de prompts no está al lado")
    ejemplo = prompt.read_text(encoding="utf-8").split("<example>")[1].split("</example>")[0]
    le = pegado.interpretar(ejemplo, ("proyecto-ley-recibido",))
    assert le.valido and not le.avisos and not le.dudas, (le.errores, le.avisos, le.dudas)


def test_el_evento_y_sus_reglas_de_fabrica():
    assert "entrada.proyecto_ley" in eventos_sistema.VOCABULARIO
    reglas = {x["de_fabrica"]: x for x in eventos_sistema.FABRICA if x["evento"] == "entrada.proyecto_ley"}
    assert reglas["canal-proyectos-recibidos"]["destino"] == "canal:analisis-pl"   # 2026-11-09: su tema propio
    assert reglas["telegram-proyectos-recibidos"]["accion"] == "telegram"
    # Con el texto de fábrica, Telegram recibe el mensaje redactado, no la plantilla.
    assert avisos_chat.usa_redaccion(type("R", (), {"texto": reglas["telegram-proyectos-recibidos"]["texto"],
                                                    "de_fabrica": "telegram-proyectos-recibidos"})())


def test_el_mensaje_tiene_los_rotulos_del_prompt():
    d = pegado.interpretar(BLOQUE, ("proyecto-ley-recibido",)).valores | {"plazo": "2026-11-05", "std_numero": "2437652",
                                                                        "alertas": ["Sin análisis costo-beneficio (art. 106 f)"]}
    texto = r.proyecto_recibido(d, date(2026, 11, 3))
    for rotulo in ("⚖️ *PROYECTO DE LEY RECIBIDO*", "📌 *Ley que promueve las ferias de productores agrarios*",
                   "👤 Propone: Asociación de Productores de Valle Alto", "🔢 N.°: sin presentar", "📥 Llegó: 01/11/2026 por WhatsApp",
                   "🔖 Registro STD: N.° 2437652", "🙋 Pide a la entidad: patrocinarlo", "📝 QUÉ PROPONE:",
                   "📚 Normas: Ley 27972 (art. 83)", "⚠️ Alertas: Sin análisis costo-beneficio (art. 106 f)",
                   "⏳ PLAZO: 05/11/2026 (2 días)", "🚦 PRIORIDAD: MEDIA"):
        assert rotulo in texto, rotulo
    tarjeta = avisos_chat.tarjeta_de("entrada.proyecto_ley", d)
    assert tarjeta["que"] == "Proyecto de ley recibido" and tarjeta["titulo"].startswith("Ley que promueve")


def test_sin_normas_ni_alertas_ni_plazo():
    texto = r.proyecto_recibido({"titulo": "Ley X", "pedido": "conocimiento"}, date(2026, 11, 3))
    assert "⚠️ Alertas: ninguna" in texto and "⏳ PLAZO: sin plazo" in texto and "📚" not in texto
