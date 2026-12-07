"""Exportar una tabla cualquiera a Excel (2026-11-07; `POST /api/exportar/tabla`). Edison: «debe ser posible descargar las
tablas en formato Excel… conservar encabezados, columnas, filas, valores, fechas, identificadores, filtros aplicados».

La web manda la tabla tal como se ve (cabecera, filas, el título y la nota con los filtros) y aquí se arma el libro con
openpyxl: una hoja con la tabla (cabecera fija, anchos por el contenido, números como números) y una hoja «Acerca de»
con el título, la nota, quién lo descargó y cuándo. Nada se lee de la base: lo que se exporta es lo que la tabla muestra.
Lo puro (`libro`) se prueba en tests/test_exportar.py.
"""
from __future__ import annotations

import io
import re
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.modelos import Usuario
from app.seguridad import usuario_actual

router = APIRouter(prefix="/api/exportar", tags=["exportar"])

MAX_FILAS = 20_000
MAX_COLUMNAS = 60


class Tabla(BaseModel):
    nombre: str = Field("tabla", max_length=120)
    titulo: str = Field("", max_length=300)
    nota: str = Field("", max_length=2000)
    cabecera: list[str] = Field(min_length=1, max_length=MAX_COLUMNAS)
    filas: list[list[str | int | float | bool | None]] = Field(default_factory=list, max_length=MAX_FILAS)


def nombre_archivo(nombre: str) -> str:
    """«Casos / CUI 2026» → «Casos-CUI-2026.xlsx» (puro)."""
    limpio = re.sub(r"[^\w\-. ]+", "", nombre, flags=re.UNICODE).strip().replace(" ", "-") or "tabla"
    return f"{limpio[:100]}.xlsx"


def _hoja(wb, t: Tabla, primera: bool):
    """La hoja de una tabla dentro del libro: cabecera fija y con color, anchos por el contenido, filtros automáticos."""
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter

    ws = wb.active if primera else wb.create_sheet()
    base = (re.sub(r"[\[\]:*?/\\]", " ", t.titulo or t.nombre)[:31] or "Tabla").strip() or "Tabla"
    titulo, n = base, 2
    while any(h.title == titulo for h in wb.worksheets if h is not ws):
        titulo, n = f"{base[:28]} {n}", n + 1
    ws.title = titulo
    ws.append(t.cabecera)
    for c in ws[1]:
        c.font = Font(bold=True, color="FFFFFF")
        c.fill = PatternFill("solid", fgColor="5B1F2E")
        c.alignment = Alignment(vertical="top", wrap_text=True)
    for f in t.filas:
        fila = list(f)[: len(t.cabecera)] + [None] * max(0, len(t.cabecera) - len(f))
        ws.append([("Sí" if v else "No") if isinstance(v, bool) else v for v in fila])
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = ws.dimensions
    for i, nombre in enumerate(t.cabecera, start=1):
        largo = max([len(str(nombre))] + [len(str(f[i - 1])) for f in t.filas[:500] if i - 1 < len(f) and f[i - 1] is not None] or [8])
        ws.column_dimensions[get_column_letter(i)].width = min(60, max(10, largo + 2))
    return ws


def _acerca(wb, titulo: str, nota: str, filas: int, quien: str, cuando: datetime, hojas: int = 1) -> None:
    from openpyxl.styles import Font

    acerca = wb.create_sheet("Acerca de")
    acerca.column_dimensions["A"].width = 18
    acerca.column_dimensions["B"].width = 90
    for k, v in (("Título", titulo), ("Filtros o nota", nota), ("Filas", filas), *((("Hojas", hojas),) if hojas > 1 else ()), ("Descargado por", quien),
                 ("Fecha", cuando.strftime("%Y-%m-%d %H:%M")), ("Origen", "Qillqa: lo que la tabla mostraba al descargar; nada se recalcula aquí.")):
        acerca.append([k, v])
    for c in acerca["A"]:
        c.font = Font(bold=True)


def libro(t: Tabla, quien: str, cuando: datetime) -> bytes:
    """El libro de Excel de la tabla (puro): la hoja con la tabla y la hoja «Acerca de»."""
    from openpyxl import Workbook

    wb = Workbook()
    _hoja(wb, t, True)
    _acerca(wb, t.titulo or t.nombre, t.nota, len(t.filas), quien, cuando)
    salida = io.BytesIO()
    wb.save(salida)
    return salida.getvalue()


class Libro(BaseModel):
    """Varias tablas en un solo Excel (2026-11-08; el expediente consolidado): una hoja por tabla y la hoja «Acerca de»."""

    nombre: str = Field("libro", max_length=120)
    titulo: str = Field("", max_length=300)
    nota: str = Field("", max_length=2000)
    hojas: list[Tabla] = Field(min_length=1, max_length=30)


def libro_varias(l: Libro, quien: str, cuando: datetime) -> bytes:
    """El libro con una hoja por tabla (puro); los títulos de hoja repetidos se numeran; «Acerca de» al final."""
    from openpyxl import Workbook

    wb = Workbook()
    for i, t in enumerate(l.hojas):
        _hoja(wb, t, i == 0)
    _acerca(wb, l.titulo or l.nombre, l.nota, sum(len(t.filas) for t in l.hojas), quien, cuando, len(l.hojas))
    salida = io.BytesIO()
    wb.save(salida)
    return salida.getvalue()


@router.post("/libro")
async def exportar_libro(l: Libro, usuario: Usuario = Depends(usuario_actual)) -> StreamingResponse:
    """Varias tablas, un Excel: una hoja por tabla, la hoja «Acerca de» al final (el expediente consolidado, 2026-11-08)."""
    datos = libro_varias(l, usuario.nombre_completo or "", datetime.now(timezone.utc))
    return StreamingResponse(io.BytesIO(datos), media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                             headers={"Content-Disposition": f'attachment; filename="{nombre_archivo(l.nombre)}"', "Cache-Control": "no-store"})


@router.post("/tabla")
async def exportar_tabla(t: Tabla, usuario: Usuario = Depends(usuario_actual)) -> StreamingResponse:
    if any(len(f) > MAX_COLUMNAS for f in t.filas):
        raise HTTPException(422, "Una fila tiene más columnas que la cabecera.")
    datos = libro(t, usuario.nombre_completo or "", datetime.now(timezone.utc))
    return StreamingResponse(io.BytesIO(datos), media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                             headers={"Content-Disposition": f'attachment; filename="{nombre_archivo(t.nombre)}"', "Cache-Control": "no-store"})
