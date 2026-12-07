"""El registro de visitas del Directorio (2026-10-22): la fecha y el Excel."""
import io

import pytest

from app.servicios import visitas


def test_fecha_valida():
    assert visitas.fecha_valida(" 2026-10-22 ") == "2026-10-22"
    for mala in ("22/10/2026", "2026-13-01", "1999-01-01", ""):
        with pytest.raises(ValueError):
            visitas.fecha_valida(mala)


def test_excel_con_encabezado_y_filas():
    from openpyxl import load_workbook

    datos = visitas.a_excel([{"fecha": "2026-10-16", "nombre": "Ana Quispe", "celular": "987654321",
                              "organizacion": "Consejo de estudiantes", "lugar": "Puquio", "motivo": "Pedido de biblioteca",
                              "etiquetas": ["Visita a la entidad", "Representante estudiantil"], "registro": "Secretaría"}])
    hoja = load_workbook(io.BytesIO(datos)).active
    assert [c.value for c in hoja[1]][:3] == ["Fecha", "Nombre", "Celular"]
    fila = [c.value for c in hoja[2]]
    assert fila[0] == "16/10/2026" and fila[1] == "Ana Quispe" and fila[8] == "Visita a la entidad, Representante estudiantil"
    assert hoja.freeze_panes == "A2"
