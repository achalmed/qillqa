"""El REGISTRO DE VISITAS del Directorio (2026-10-22).

La secretaria: «debo alimentar el directorio; aquí, en físico, hay fichas con nombres, y me pidieron un Excel». Cada
visita es una fila de `visitas_contacto` ligada a su contacto (api/directorio.py): quién vino, cuándo, a qué y dónde se
le atendió. Aquí lo puro: validar la fecha y armar el Excel que se descarga (lo prueban tests/test_visitas.py).
"""
from __future__ import annotations

import io
import re
from datetime import date

ENCABEZADOS = ("Fecha", "Nombre", "Celular", "Organización o institución", "Cargo", "Lugar", "Motivo", "Dónde",
               "Etiquetas", "Registró")
ANCHOS = (12, 32, 14, 34, 26, 20, 44, 22, 28, 22)


def fecha_valida(texto: str) -> str:
    """AAAA-MM-DD, o ValueError (no se aceptan visitas en el futuro lejano: un año como mucho)."""
    t = (texto or "").strip()
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", t):
        raise ValueError("La fecha va como AAAA-MM-DD.")
    d = date.fromisoformat(t)
    if d.year < 2000 or (d - date.today()).days > 366:
        raise ValueError("Esa fecha no parece la de una visita.")
    return t


def fecha_peruana(iso: str) -> str:
    return f"{iso[8:10]}/{iso[5:7]}/{iso[:4]}" if re.fullmatch(r"\d{4}-\d{2}-\d{2}", iso or "") else (iso or "")


def a_excel(filas: list[dict], titulo: str = "Visitas") -> bytes:
    """El registro como .xlsx: una hoja con encabezado fijo, filtros y anchos legibles. Cada fila trae fecha, nombre,
    celular, organizacion, cargo, lugar, motivo, donde, etiquetas (lista) y registro (quién la anotó)."""
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill

    libro = Workbook()
    hoja = libro.active
    hoja.title = titulo[:31]
    hoja.append(ENCABEZADOS)
    for celda in hoja[1]:
        celda.font = Font(bold=True)
        celda.fill = PatternFill("solid", fgColor="EDEDED")
    for f in filas:
        hoja.append([
            fecha_peruana(f.get("fecha", "")), f.get("nombre", ""), f.get("celular", ""), f.get("organizacion", ""),
            f.get("cargo", ""), f.get("lugar", ""), f.get("motivo", ""), f.get("donde", ""),
            ", ".join(f.get("etiquetas") or []), f.get("registro", ""),
        ])
    for i, ancho in enumerate(ANCHOS, start=1):
        hoja.column_dimensions[hoja.cell(row=1, column=i).column_letter].width = ancho
    for fila in hoja.iter_rows(min_row=2):
        for celda in fila:
            celda.alignment = Alignment(vertical="top", wrap_text=True)
    hoja.freeze_panes = "A2"
    hoja.auto_filter.ref = hoja.dimensions
    salida = io.BytesIO()
    libro.save(salida)
    return salida.getvalue()
