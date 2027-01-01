/**
 * La capa de LECTURA del visor de PDF (2026-11-17, el lector de la biblioteca de Yachay): las marcas de cada hoja
 * (resaltados), la selección con su hoja y sus rectángulos y el panel de al lado. Puro: los tipos que recibe el visor y
 * las cuentas de los rectángulos, que se guardan como FRACCIONES de la hoja sin girar ([hoja, x, y, ancho, alto]) para que
 * se pinten igual a cualquier zoom y con cualquier giro. Lo usa `VisorAvanzado.tsx`; las pruebas, `pruebas/visorLectura.test.ts`.
 */
import type { ReactNode } from 'react'

/** [hoja (base 1), x, y, ancho, alto], las cuatro últimas en fracciones de la hoja sin girar. */
export type RectHoja = [number, number, number, number, number]

/** Una marca sobre el PDF: un resaltado propio, uno importado (hueco) o un hallazgo. */
export interface MarcaVisor {
  id: string
  rects: RectHoja[]
  /** Color de la marca (#rrggbb); el visor lo aclara. */
  color: string
  /** Solo una raya fina bajo el texto: lo importado, que aún no es de quien lee. */
  hueca?: boolean
  titulo?: string
}

/** Lo seleccionado en el PDF: la primera hoja, el texto y sus rectángulos (uno por línea). */
export interface SeleccionVisor {
  hoja: number
  texto: string
  rects: RectHoja[]
}

export interface LecturaVisor {
  marcas: MarcaVisor[]
  /** La que se está mirando (su mismo color, más intenso). */
  activa?: string
  /** Las acciones sobre lo seleccionado (la barra que aparece encima, o abajo en el celular). `limpiar` quita la selección. */
  barraSeleccion?: (s: SeleccionVisor, limpiar: () => void) => ReactNode
  alTocarMarca?: (id: string) => void
  /** El panel de al lado (resaltados, notas, fichas). En el celular se alterna con el PDF. */
  panel?: ReactNode
  tituloPanel?: string
  /** Ir a una hoja desde fuera: cada `vez` distinta salta (y en el celular vuelve del panel al PDF). */
  irA?: { hoja: number; vez: number }
  alCambiarHoja?: (n: number) => void
  /** El número que se cita de una hoja («p. 73»): se muestra junto al número de hoja. */
  rotuloHoja?: (n: number) => string
}

export interface Caja { left: number; top: number; width: number; height: number }

const redondo = (v: number) => Math.round(v * 100000) / 100000

/** De la hoja sin girar a como se ve con `giro` (0, 90, 180, 270 en el sentido del reloj): {x, y, w, h} en fracciones. */
export function rectGirado(r: RectHoja, giro: number): { x: number; y: number; w: number; h: number } {
  const [, x, y, w, h] = r
  switch (((giro % 360) + 360) % 360) {
    case 90: return { x: 1 - y - h, y: x, w: h, h: w }
    case 180: return { x: 1 - x - w, y: 1 - y - h, w, h }
    case 270: return { x: y, y: 1 - x - w, w: h, h: w }
    default: return { x, y, w, h }
  }
}

/** Un punto de la hoja como se ve (fracciones) a la hoja sin girar. */
export function puntoSinGiro(fx: number, fy: number, giro: number): [number, number] {
  switch (((giro % 360) + 360) % 360) {
    case 90: return [fy, 1 - fx]
    case 180: return [1 - fx, 1 - fy]
    case 270: return [1 - fy, fx]
    default: return [fx, fy]
  }
}

/** Un rectángulo como se ve (fracciones) a la hoja sin girar: el inverso de `rectGirado`. */
export function rectSinGiro(hoja: number, x: number, y: number, w: number, h: number, giro: number): RectHoja {
  switch (((giro % 360) + 360) % 360) {
    case 90: return [hoja, y, 1 - x - w, h, w]
    case 180: return [hoja, 1 - x - w, 1 - y - h, w, h]
    case 270: return [hoja, 1 - y - h, x, h, w]
    default: return [hoja, x, y, w, h]
  }
}

/** Los rectángulos de pantalla de una selección (getClientRects) dentro de la caja de su hoja, en fracciones de la hoja
 *  sin girar, sin los vacíos ni los de fuera, y unidos los de una misma línea (pdf.js parte una línea en muchos trozos). */
export function rectsDeSeleccion(hoja: number, rects: Caja[], caja: Caja, giro = 0): RectHoja[] {
  if (!caja.width || !caja.height) return []
  const dentro = rects
    .filter((r) => r.width >= 1 && r.height >= 1)
    .map((r) => {
      const x0 = Math.max(0, (r.left - caja.left) / caja.width)
      const y0 = Math.max(0, (r.top - caja.top) / caja.height)
      const x1 = Math.min(1, (r.left + r.width - caja.left) / caja.width)
      const y1 = Math.min(1, (r.top + r.height - caja.top) / caja.height)
      return { x0, y0, x1, y1 }
    })
    .filter((r) => r.x1 > r.x0 && r.y1 > r.y0)
    .sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0)
  const lineas: { x0: number; y0: number; x1: number; y1: number }[] = []
  for (const r of dentro) {
    const l = lineas.find((x) => {
      const comun = Math.min(x.y1, r.y1) - Math.max(x.y0, r.y0)
      const menor = Math.min(x.y1 - x.y0, r.y1 - r.y0)
      return comun > menor * 0.5
    })
    if (l) {
      l.x0 = Math.min(l.x0, r.x0); l.x1 = Math.max(l.x1, r.x1)
      l.y0 = Math.min(l.y0, r.y0); l.y1 = Math.max(l.y1, r.y1)
    } else lineas.push({ ...r })
  }
  return lineas.map((l) => {
    const [h, x, y, w, alto] = rectSinGiro(hoja, l.x0, l.y0, l.x1 - l.x0, l.y1 - l.y0, giro)
    return [h, redondo(x), redondo(y), redondo(w), redondo(alto)] as RectHoja
  })
}

/** La marca que contiene el punto (fracciones de la hoja sin girar), la de rectángulo más chico si se pisan. */
export function marcaEn(marcas: MarcaVisor[], hoja: number, fx: number, fy: number, holgura = 0.004): MarcaVisor | null {
  let mejor: { m: MarcaVisor; area: number } | null = null
  for (const m of marcas) {
    for (const [h, x, y, w, alto] of m.rects) {
      if (h !== hoja) continue
      if (fx >= x - holgura && fx <= x + w + holgura && fy >= y - holgura && fy <= y + alto + holgura) {
        const area = w * alto
        if (!mejor || area < mejor.area) mejor = { m, area }
      }
    }
  }
  return mejor?.m ?? null
}

/** El tono de una marca sobre la hoja: el color aclarado hacia el blanco (`parte` de color, 0 a 1). Opaco, porque la capa
 *  entera se multiplica sobre la hoja: la letra conserva su negro y dos trazos que se pisan no se oscurecen. */
export function tonoDeMarca(color: string, parte: number): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(color)
  if (!m) return color
  return `#${m.slice(1).map((c) => Math.round(255 - (255 - parseInt(c, 16)) * parte).toString(16).padStart(2, '0')).join('')}`
}

/** Los trazos de una marca en una hoja, uno por línea: une los trozos seguidos de una misma línea (un PDF la parte en
 *  muchos) sin saltar de columna, y recorta las líneas que se pisan para que quede un respiro entre ellas. */
export function trazosDeMarca(rects: RectHoja[], hoja: number, respiro = 0.0015): RectHoja[] {
  const lineas: { x0: number; y0: number; x1: number; y1: number }[] = []
  for (const [, x, y, w, h] of rects.filter((r) => r[0] === hoja).sort((a, b) => a[1] - b[1])) {
    const l = lineas.find((t) => Math.min(t.y1, y + h) - Math.max(t.y0, y) > Math.min(t.y1 - t.y0, h) * 0.5 && x - t.x1 <= 0.015)
    if (l) { l.x1 = Math.max(l.x1, x + w); l.y0 = Math.min(l.y0, y); l.y1 = Math.max(l.y1, y + h) }
    else lineas.push({ x0: x, y0: y, x1: x + w, y1: y + h })
  }
  lineas.sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0)
  lineas.forEach((a, i) => {
    for (const b of lineas.slice(i + 1)) {
      if (Math.min(a.x1, b.x1) <= Math.max(a.x0, b.x0) || b.y0 <= a.y0 || b.y1 <= a.y1 || b.y0 - a.y1 >= respiro) continue
      const medio = (a.y1 + b.y0) / 2
      a.y1 = medio - respiro / 2; b.y0 = medio + respiro / 2
    }
  })
  return lineas.map((l) => [hoja, redondo(l.x0), redondo(l.y0), redondo(l.x1 - l.x0), redondo(l.y1 - l.y0)] as RectHoja)
}

/** Las marcas de cada hoja (para no filtrar la lista entera en cada hoja que se dibuja). */
export function marcasPorHoja(marcas: MarcaVisor[]): Map<number, MarcaVisor[]> {
  const salida = new Map<number, MarcaVisor[]>()
  for (const m of marcas) {
    for (const h of new Set(m.rects.map((r) => r[0]))) salida.set(h, [...(salida.get(h) ?? []), m])
  }
  return salida
}

/** Dónde va la barra de la selección en la computadora: centrada sobre la primera línea, dentro del área del PDF (de
 *  `izquierda` a `ancho`, sin pisar el panel de al lado); si no cabe encima, debajo de la última. */
export function lugarDeLaBarra(primera: Caja, ultima: Caja, area: { izquierda?: number; ancho: number; alto: number }, barra = { ancho: 360, alto: 48 }):
  { left: number; top: number } {
  const desde = (area.izquierda ?? 0) + 8
  const centro = primera.left + primera.width / 2
  const left = Math.min(Math.max(desde, centro - barra.ancho / 2), Math.max(desde, area.ancho - barra.ancho - 8))
  const arriba = primera.top - barra.alto - 10
  const top = arriba >= 8 ? arriba : Math.min(ultima.top + ultima.height + 10, area.alto - barra.alto - 8)
  return { left, top }
}
