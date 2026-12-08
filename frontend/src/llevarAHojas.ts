/**
 * «LLEVAR A HOJAS» (2026-12-07). Edison: «el mejor lugar para el formato de tablas y figuras, tanto del Observatorio como de
 * Consolidados, va a ser el módulo Hojas… y dejar todo listo ahí con todas las herramientas de edición». Una figura o un
 * cuadro viaja con sus DATOS (no como imagen) y nace como una hoja: la figura (nodo `grafico`, con los tipos de datafw) y el
 * cuadro con su rótulo y su fuente; ahí se edita, se cambia de tipo y sale en PDF en el papel de la Cámara. El cuerpo lo arma
 * Qillqasqa (`servicios/hojas_formatos.py::llevada`); los módulos lo piden por el servicio `hojas.llevar` (anfitrionWeb.ts).
 */
import { api } from './api'

export interface PiezaParaHojas {
  titulo: string
  /** APA 7: va debajo de la figura y del cuadro. */
  fuente?: string
  nota?: string
  tabla?: { columnas: string[]; filas: unknown[][] }
  /** La especificación del gráfico: la de Hojas (tipo, series, filas) o la de Consolidados (categorías, series con su eje).
   *  Sin ella, se sugiere desde la tabla. */
  grafico?: unknown
  con_tabla?: boolean
  con_grafico?: boolean
}

export async function llevarAHojas(pieza: PiezaParaHojas): Promise<{ id: number; ruta: string }> {
  const h = await api<{ id: number }>('/api/hojas', { method: 'POST', body: JSON.stringify({ llevar: pieza }) })
  return { id: h.id, ruta: `/hojas/${h.id}` }
}

/** La fuente de lo que sale de un consolidado (APA 7 la pide bajo toda figura y todo cuadro): elaboración propia con los
 *  datos de Qillqa, el nombre del consolidado y la fecha en que se tomaron. Se corrige en la hoja si hace falta. */
export function fuenteDeConsolidado(nombre: string, hoy = new Date()): string {
  const fecha = new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'long', year: 'numeric' }).format(hoy)
  return `Elaboración propia con datos de Qillqa, consolidado «${nombre}» (${fecha}).`
}
