"""backend/tests/test_raphi_en_qillqa.py — lo del lado de Qillqa de Raphi (PDF, ofimática y conversión; su repositorio,
../raphi, con sus pruebas en ../raphi/tests): que se monte con sus rutas, que ofrezca «pdf.v1» y «conversion.v1» a los
demás módulos, que se apague desde Administración y que su base nunca sea la documental. Sin base de datos.
"""
import os

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from app import plataforma  # noqa: E402
from app.servicios import modulos as svc_modulos  # noqa: E402


def test_raphi_se_monta_y_ofrece_sus_capacidades():
    a = plataforma.crear_anfitrion()
    raphi = next(m for m in a.modulos if m.id == "raphi")
    assert raphi.prefijos == ("/api/raphi",)
    assert {"pdf.v1", "conversion.v1"} <= set(a.capacidades.ofrecidas())
    # Nadie la NECESITA: un módulo que la pidiera no arrancaría sin ella (propuesta-raphi.md §4.2).
    assert not any("pdf.v1" in m.necesita or "conversion.v1" in m.necesita for m in a.modulos if m.id != "raphi")


def test_sus_rutas_son_suyas_y_se_apagan_con_ella():
    assert svc_modulos.modulo_de_ruta("/api/raphi/trabajos") == "raphi"
    assert svc_modulos.modulo_de_ruta("/api/raphiano") is None
    apagada = svc_modulos.normalizar({"raphi": {"activo": False}})
    assert apagada["raphi"]["activo"] is False


def test_su_base_nunca_es_la_documental():
    """Sin RAPHI_DATABASE_URL, Raphi usa SQLite en su carpeta; con ella, la suya. Nunca DATABASE_URL."""
    from raphi.config import leer

    previo = os.environ.pop("RAPHI_DATABASE_URL", None)
    try:
        assert leer().database_url.startswith("sqlite+aiosqlite:///")
        os.environ["RAPHI_DATABASE_URL"] = "postgresql+asyncpg://x:y@127.0.0.1/qillqa_raphi"
        assert leer().database_url.endswith("/qillqa_raphi")
    finally:
        os.environ.pop("RAPHI_DATABASE_URL", None)
        if previo is not None:
            os.environ["RAPHI_DATABASE_URL"] = previo


def test_qillqa_le_da_su_base_y_su_carpeta():
    """Sin RAPHI_DATABASE_URL ni RAPHI_DIR en el .env, Raphi no cae en la SQLite del escritorio: su base es la
    documental con «_raphi» y su carpeta, la caché de Qillqa (app/config.py)."""
    from app.config import config, raiz_raphi, url_raphi

    previo = config.database_url
    try:
        config.database_url = "postgresql+asyncpg://u:c@127.0.0.1:5432/qillqa"
        assert url_raphi().endswith("/qillqa_raphi")
        config.database_url = "postgresql+asyncpg://u:c@127.0.0.1:5432/qillqa_prueba?ssl=0"
        assert url_raphi().endswith("/qillqa_prueba_raphi?ssl=0")
    finally:
        config.database_url = previo
    assert raiz_raphi().parts[-2:] == ("qillqa", "raphi")
    from raphi import config as raphi_config
    assert raphi_config.config.database_url.startswith("postgresql")      # lo puso plataforma.py al importarse
