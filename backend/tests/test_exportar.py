"""backend/tests/test_exportar.py — el Excel de una tabla cualquiera (api/exportar.py): cabecera, filas, tipos y la hoja «Acerca de» (puro)."""
import io
import os
from datetime import datetime, timezone

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

from openpyxl import load_workbook  # noqa: E402

from app.api import exportar  # noqa: E402


def test_el_libro_lleva_la_tabla_y_la_hoja_acerca_de():
    t = exportar.Tabla(nombre="casos / CUI", titulo="Casos: proyectos de inversión", nota="tipo = proyecto_inversion",
                       cabecera=["CUI", "Título", "PIM", "Verde"], filas=[["2345678", "Agua", 1200000.5, True], ["2345679", "Vía", None, False]])
    wb = load_workbook(io.BytesIO(exportar.libro(t, "Ana", datetime(2026, 11, 7, 12, 0, tzinfo=timezone.utc))))
    ws = wb[wb.sheetnames[0]]
    assert [c.value for c in ws[1]] == ["CUI", "Título", "PIM", "Verde"]
    assert [c.value for c in ws[2]] == ["2345678", "Agua", 1200000.5, "Sí"]
    assert ws[3][2].value is None and ws[3][3].value == "No"
    assert ws.freeze_panes == "A2"
    acerca = wb["Acerca de"]
    filas = {r[0].value: r[1].value for r in acerca.iter_rows()}
    assert filas["Título"] == "Casos: proyectos de inversión" and filas["Filas"] == 2 and filas["Descargado por"] == "Ana"
    assert exportar.nombre_archivo("casos / CUI 2026") == "casos--CUI-2026.xlsx"
