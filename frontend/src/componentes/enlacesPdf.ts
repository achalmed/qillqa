/**
 * LOS ENLACES DE UN PDF en el visor (2026-12-31): el índice que lleva a su página y las direcciones web. pdf.js los entrega
 * como anotaciones; sin su capa (aquí no se carga) no hacían nada. Una dirección solo vale si pdf.js la da por segura
 * (`url`: http, https, ftp, correo o teléfono); la que no, no se convierte en enlace.
 */
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'

/** Dónde está (en puntos del PDF: x1, y1, x2, y2) y a dónde lleva. */
export interface EnlacePdf {
  rect: [number, number, number, number]
  url?: string
  destino?: string | unknown[]
  /** NextPage, PrevPage, FirstPage, LastPage. */
  accion?: string
}

const ACCIONES = ['NextPage', 'PrevPage', 'FirstPage', 'LastPage']

/** De las anotaciones de una hoja, las que llevan a algún lado. */
export function enlacesDe(anotaciones: unknown[]): EnlacePdf[] {
  const sal: EnlacePdf[] = []
  for (const a of anotaciones as Record<string, unknown>[]) {
    if (a?.subtype !== 'Link' || !Array.isArray(a.rect) || a.rect.length !== 4) continue
    const rect = a.rect as EnlacePdf['rect']
    if (typeof a.url === 'string' && /^(https?|ftp|mailto|tel):/i.test(a.url)) sal.push({ rect, url: a.url })
    else if (typeof a.dest === 'string' || Array.isArray(a.dest)) sal.push({ rect, destino: a.dest as string | unknown[] })
    else if (typeof a.action === 'string' && ACCIONES.includes(a.action)) sal.push({ rect, accion: a.action })
  }
  return sal
}

/** La caja del enlace sobre la hoja, en fracciones (sirve a cualquier zoom), con el giro puesto. */
export function cajaDelEnlace(pagina: PDFPageProxy, rect: EnlacePdf['rect'], giro: number): { x: number; y: number; w: number; h: number } {
  const vp = pagina.getViewport({ scale: 1, rotation: (pagina.rotate + giro) % 360 })
  const [a, b, c, d] = vp.convertToViewportRectangle(rect)
  return { x: Math.min(a, c) / vp.width, y: Math.min(b, d) / vp.height, w: Math.abs(c - a) / vp.width, h: Math.abs(d - b) / vp.height }
}

/** La página (base 1) a la que lleva un enlace interno, o null si el PDF no la define. */
export async function paginaDelEnlace(doc: PDFDocumentProxy, e: EnlacePdf, actual: number): Promise<number | null> {
  if (e.accion) return { NextPage: actual + 1, PrevPage: actual - 1, FirstPage: 1, LastPage: doc.numPages }[e.accion] ?? null
  try {
    const d = typeof e.destino === 'string' ? await doc.getDestination(e.destino) : e.destino
    const ref = d?.[0]
    if (typeof ref === 'number') return ref + 1
    return ref ? (await doc.getPageIndex(ref as Parameters<PDFDocumentProxy['getPageIndex']>[0])) + 1 : null
  } catch {
    return null
  }
}
