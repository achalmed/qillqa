"""backend/tests/test_manual_de_uso.py — el lector del manual de uso por secciones (2026-11-10): partirlo, buscar un
tema y abreviar. Sin base de datos; el manual de ejemplo es inventado y, al final, se lee el del repositorio.
"""
from app.servicios import manual_de_uso as svc

MANUAL = """# Manual de ejemplo

Texto de entrada que no pertenece a ninguna sección.

## Parte A — Encender

### Encender el sistema

Se enciende con **un guion** y se mira el [estado](http://ejemplo.test/estado).

```bash
### esto no es un encabezado
./encender.sh
```

| columna | otra |
|---|---|
| una tabla | que no se cuenta |

### Apagar

Para apagar basta cerrar la ventana.

## Parte B — Uso diario

### El chat

Aquí se conversa. Para encender un aviso se usa la campana.

#### Órdenes del chat

Se escriben con una barra: `/ayuda`.
"""


def test_el_manual_se_parte_en_sus_secciones_con_su_parte():
    partes = svc.secciones(MANUAL)
    assert [s["titulo"] for s in partes] == ["Encender el sistema", "Apagar", "El chat", "Órdenes del chat"]
    assert [s["nivel"] for s in partes] == [3, 3, 3, 4]
    assert [s["parte"] for s in partes] == ["Parte A — Encender"] * 2 + ["Parte B — Uso diario"] * 2
    assert svc.secciones("") == [] and svc.secciones(None) == []


def test_el_texto_de_una_seccion_va_corrido_y_sin_codigo_ni_tablas():
    encender = svc.secciones(MANUAL)[0]["texto"]
    assert encender == "Se enciende con un guion y se mira el estado."
    assert svc.secciones(MANUAL)[3]["texto"] == "Se escriben con una barra: /ayuda."


def test_el_ancla_es_la_del_encabezado():
    assert svc.ancla("Encender el sistema") == "encender-el-sistema"
    assert svc.ancla("Órdenes del chat") == "órdenes-del-chat"
    assert svc.ancla("¿Qué pasa si…? (casos)") == "qué-pasa-si-casos"
    assert svc.secciones(MANUAL)[3]["ancla"] == "órdenes-del-chat"


def test_buscar_ignora_tildes_mayusculas_y_palabras_vacias():
    assert svc.palabras("Las ÓRDENES del chat") == ["ordenes", "chat"]
    assert svc.palabras("de la y") == []
    assert [s["titulo"] for s in svc.buscar(MANUAL, "ORDENES")] == ["Órdenes del chat"]


def test_buscar_pone_primero_lo_que_casa_en_el_titulo():
    # «encender» está en el cuerpo de «El chat» y en el título de «Encender el sistema».
    assert [s["titulo"] for s in svc.buscar(MANUAL, "encender")] == ["Encender el sistema", "El chat"]
    # «chat»: dos títulos lo traen, en el orden del manual.
    assert [s["titulo"] for s in svc.buscar(MANUAL, "chat")] == ["El chat", "Órdenes del chat"]


def test_buscar_exige_todas_las_palabras_y_respeta_el_limite():
    assert [s["titulo"] for s in svc.buscar(MANUAL, "encender aviso")] == ["El chat"]
    assert svc.buscar(MANUAL, "encender ventana") == []
    assert svc.buscar(MANUAL, "") == [] and svc.buscar(MANUAL, "de la") == []
    assert len(svc.buscar(MANUAL, "chat", limite=1)) == 1
    assert len(svc.buscar(MANUAL, "chat", limite=0)) == 1          # como mínimo, una
    assert set(svc.buscar(MANUAL, "chat")[0]) == {"titulo", "texto", "ancla", "parte"}


def test_abreviar_corta_en_una_palabra():
    assert svc.abreviar("texto corto", 50) == "texto corto"
    corto = svc.abreviar("una frase bastante larga, que no cabe entera", 27)
    assert corto == "una frase bastante larga…" and len(corto) <= 27
    largo = "palabra " * 200
    assert len(svc.buscar(f"### Título\n\n{largo}", "palabra")[0]["texto"]) <= svc.BREVE


def test_el_manual_del_repositorio_se_lee_y_tiene_secciones():
    texto = svc.leer()
    assert texto, f"no se pudo leer {svc.RUTA}"
    partes = svc.secciones(texto)
    assert len(partes) > 10
    assert all(s["titulo"] and s["ancla"] for s in partes)
