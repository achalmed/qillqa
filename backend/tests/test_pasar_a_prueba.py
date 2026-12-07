"""backend/tests/test_pasar_a_prueba.py — copiar un documento de producción a la prueba (2026-11-28;
app/servicios/pasar_a_prueba.py). Puras: sin base y sin red. Lo que importa es que nunca se escriba en producción ni
fuera de la carpeta de prueba, y que las cuentas de producción no viajen."""

import pytest

from app.servicios import pasar_a_prueba as p

PROD = "postgresql+asyncpg://u:c@127.0.0.1:5432/qillqa"


def test_destino_sigue_la_regla_de_instancia_prueba():
    u = p.urls({"QILLQASQA_DATABASE_URL": "postgresql+asyncpg://u:c@127.0.0.1:5432/qillqa_qillqasqa"}, PROD)
    assert u["origen"].endswith("/qillqa_qillqasqa") and u["destino"].endswith("/qillqa_prueba_qillqasqa")
    assert u["cuentas_origen"] == PROD and u["cuentas_destino"].endswith("/qillqa_prueba")
    p.comprobar_urls(u)


def test_sin_base_propia_la_documental_es_la_de_la_plataforma():
    u = p.urls({}, PROD)
    assert u["origen"] == PROD and u["destino"].endswith("/qillqa_prueba")


def test_en_la_instancia_de_prueba_no_se_copia():
    u = p.urls({}, PROD.replace("/qillqa", "/qillqa_prueba"))
    with pytest.raises(p.ErrorCopia) as e:
        p.comprobar_urls(u)
    assert e.value.estado == 409


def test_un_destino_que_no_es_de_prueba_detiene_todo():
    u = p.urls({}, PROD) | {"destino": PROD}
    with pytest.raises(p.ErrorCopia):
        p.comprobar_urls(u)


def test_la_carpeta_conserva_su_camino_bajo_la_prueba(tmp_path):
    raiz = tmp_path / "despacho" / "documentos"
    origen = raiz / "oficios" / "OF-0012-2026_Pedido"
    estado = tmp_path / "estado"
    assert p.carpeta_destino(origen, False, raiz, None, estado) == estado / "docs" / "oficios" / "OF-0012-2026_Pedido"


def test_lo_personal_va_al_archivo_personal_de_prueba(tmp_path):
    personal = tmp_path / "personal"
    origen = personal / "06-documentos-y-tramites" / "solicitudes" / "2026" / "PSOL-0001"
    estado = tmp_path / "estado"
    destino = p.carpeta_destino(origen, True, tmp_path / "documentos", personal, estado)
    assert destino == estado / "personal" / "06-documentos-y-tramites" / "solicitudes" / "2026" / "PSOL-0001"


def test_una_ruta_con_puntos_no_sale_de_la_prueba(tmp_path):
    raiz = tmp_path / "documentos"
    with pytest.raises(p.ErrorCopia):
        p.carpeta_destino(raiz / ".." / ".." / ".." / "fuera", False, raiz, None, tmp_path / "estado")


def test_carpeta_mudada_se_reancla_sobre_la_raiz(tmp_path):
    raiz = tmp_path / "nueva" / "documentos"
    (raiz / "oficios" / "OF-1").mkdir(parents=True)
    assert p.carpeta_origen("/vieja/documentos/oficios/OF-1", raiz) == raiz / "oficios" / "OF-1"
    assert p.carpeta_origen("/vieja/documentos/oficios/OF-2", raiz) is None
    assert p.carpeta_origen(None, raiz) is None


def test_las_cuentas_se_traducen_y_el_id_no_viaja():
    fila = {"id": 7, "creado_por": 3, "responsable_id": 9, "borrador_por": None, "asunto_viejo": "x", "estado": "FIRMADO"}
    salida = p.adaptar("documentos", fila, {"id", "creado_por", "responsable_id", "borrador_por", "estado", "ruta_original"},
                       {3: 1}, respaldo=1, ruta_original="/prueba/docs/x")
    assert salida == {"creado_por": 1, "responsable_id": None, "borrador_por": None, "estado": "FIRMADO",
                      "ruta_original": "/prueba/docs/x"}


def test_quien_no_tiene_cuenta_en_la_prueba_pasa_a_prueba():
    salida = p.adaptar("comentarios", {"usuario_id": 4, "dirigido_a": 4, "resuelto_por": 2}, {"usuario_id", "dirigido_a", "resuelto_por"},
                       {2: 5}, respaldo=1)
    assert salida == {"usuario_id": 1, "dirigido_a": None, "resuelto_por": 5}


def test_copiar_la_carpeta_reemplaza_la_copia_anterior_y_no_toca_el_origen(tmp_path):
    origen = tmp_path / "prod" / "OF-1"
    (origen / "adjuntos").mkdir(parents=True)
    (origen / "OF-1.pdf").write_bytes(b"%PDF")
    (origen / "adjuntos" / "cargo.pdf").write_bytes(b"%PDF")
    estado = tmp_path / "estado"
    destino = estado / "docs" / "oficios" / "OF-1"
    destino.mkdir(parents=True)
    (destino / "de-una-prueba.txt").write_text("viejo")
    assert p._copiar_carpeta(origen, destino, estado) == 2
    assert not (destino / "de-una-prueba.txt").exists()
    assert sorted(x.name for x in origen.rglob("*") if x.is_file()) == ["OF-1.pdf", "cargo.pdf"]
    with pytest.raises(p.ErrorCopia):
        p._copiar_carpeta(origen, tmp_path / "fuera", estado)


def test_enlace_a_la_web_de_prueba():
    assert p.enlace(5, False) == "http://localhost:5198/documentos/5"
    assert p.enlace(5, True) == "http://localhost:5198/personal/documentos/5"


def test_la_copia_nace_con_la_fecha_de_la_copia_y_sin_borrador():
    from sqlalchemy.sql.elements import Null
    nueva = p.nace_en_la_prueba(None, 0, "ahora")
    assert nueva["actualizado_en"] == "ahora" and nueva["colab_gen"] == 0
    assert isinstance(nueva["borrador"], Null) and nueva["borrador_en"] is None and nueva["borrador_por"] is None
    assert p.nace_en_la_prueba(166, 3, "ahora")["colab_gen"] == 4
