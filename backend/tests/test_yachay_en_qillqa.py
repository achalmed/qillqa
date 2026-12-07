"""backend/tests/test_yachay_en_qillqa.py — lo del lado de Qillqa de Inteligencia Legislativa (Yachay; su repositorio,
../yachay, con sus pruebas en ../yachay/tests): que se monte con su ruta y su nombre en castellano, que se apague desde
Administración, que su base y su caché sean las que Qillqa le da, y que lo que aprovecha de otros exista en el anfitrión.
Sin base de datos.
"""
import os

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from app import plataforma  # noqa: E402
from app.servicios import modulos as svc_modulos  # noqa: E402


def test_yachay_se_monta_con_su_prefijo_y_su_nombre():
    a = plataforma.crear_anfitrion()
    m = next(m for m in a.modulos if m.id == "inteligencia")
    assert m.prefijos == ("/api/inteligencia",)
    # El nombre visible es «Yachay» (Edison, 2026-11-15); el id, las rutas y la API siguen siendo `inteligencia`.
    assert m.nombre == "Yachay" and m.menu[0].nombre == "Yachay"
    assert plataforma.PROYECTO["inteligencia"] == "yachay"
    # Lo que aprovecha lo ofrece alguien en Qillqa (biblioteca.v1, documentos.v1, proyectos.v1, recibidos.v1; archivos.v1 es un puerto).
    ofrecidas = set(a.capacidades.ofrecidas())
    assert {"biblioteca.v1", "documentos.v1", "proyectos.v1", "recibidos.v1", "archivos.v1"} <= ofrecidas


def test_sus_rutas_son_suyas_y_se_apagan_con_ella():
    assert svc_modulos.modulo_de_ruta("/api/inteligencia/buscar") == "inteligencia"
    assert svc_modulos.modulo_de_ruta("/api/inteligenciax") is None
    apagada = svc_modulos.normalizar({"inteligencia": {"activo": False}})
    assert apagada["inteligencia"]["activo"] is False


def test_qillqa_le_da_su_base_y_su_cache():
    """Sin YACHAY_DATABASE_URL ni YACHAY_DIR en el .env, su base es la documental con «_yachay» y su caché, la de Qillqa."""
    from app.config import config, raiz_yachay, url_yachay

    previo = config.database_url
    try:
        config.database_url = "postgresql+asyncpg://u:c@127.0.0.1:5432/qillqa"
        assert url_yachay().endswith("/qillqa_yachay")
        config.database_url = "postgresql+asyncpg://u:c@127.0.0.1:5432/qillqa_prueba?ssl=0"
        assert url_yachay().endswith("/qillqa_prueba_yachay?ssl=0")
    finally:
        config.database_url = previo
    assert raiz_yachay().parts[-2:] == ("qillqa", "yachay")
    from yachay import config as yachay_config
    assert yachay_config.config.database_url.startswith("postgresql")      # lo puso plataforma.py al importarse
    assert yachay_config.config.database_url != previo                     # nunca la documental


def test_los_contratos_que_indexa_existen():
    """Lo que el conector de Qillqasqa y el de Punku piden: `citables` en documentos.v1, proyectos.v1 y recibidos.v1."""
    from punku.contrato import RECIBIDOS_V1
    from qillqasqa.servicios.documentos_contrato import DOCUMENTOS_V1
    from qillqasqa.servicios.proyectos_contrato import PROYECTOS_V1

    assert callable(DOCUMENTOS_V1.citables) and callable(PROYECTOS_V1.citables) and callable(RECIBIDOS_V1.citables)
