/**
 * MODO LIBRO del visor completo (2026-12-31, Edison: «me gusta la forma de cómo se puede leer», por una revista en línea).
 * Lo puro: qué páginas se ven juntas, si caben dos y a qué tamaño. Lo que se dibuja, en LibroPdf.tsx; pruebas en
 * `pruebas/visorLibro.test.ts`.
 *
 * Un PLIEGO es lo que se ve a la vez. Como en papel: la portada va sola, a la derecha, y desde ahí las pares a la izquierda y
 * las impares a la derecha. De a una página, cada pliego es una hoja.
 */
import type { Medida } from './visorPdfjs'

/** Páginas (base 1) de la izquierda y la derecha; `null`, ninguna. De a una, siempre a la derecha. */
export type Pliego = readonly [number | null, number | null]

/** Con menos hojas no hay libro que hojear. */
export const MINIMO_LIBRO = 3
/** Sitio de las flechas a cada lado (computadora) y margen de arriba y abajo. */
export const LADO_LIBRO = 60
export const MARGEN_LIBRO = 20
/** Con menos ancho que este (un visor incrustado en una columna) las flechas se achican y ocupan `LADO_ANGOSTO`. */
export const ANCHO_ANGOSTO = 640
export const LADO_ANGOSTO = 36

export function pliegos(total: number, doble: boolean): Pliego[] {
  if (total < 1) return []
  if (!doble) return Array.from({ length: total }, (_, i) => [null, i + 1] as const)
  const sal: Pliego[] = [[null, 1]]
  for (let n = 2; n <= total; n += 2) sal.push([n, n + 1 <= total ? n + 1 : null])
  return sal
}

/** Índice del pliego donde está una página. */
export function pliegoDe(pagina: number, doble: boolean): number {
  return doble ? Math.floor(pagina / 2) : pagina - 1
}

/** La primera página que se ve en un pliego. */
export const primeraDe = (p: Pliego): number => p[0] ?? p[1] ?? 1

/** Lo que mide el hueco de una hoja, igual para todas (el lomo no se mueve al pasar): el tamaño más común del documento. Con el
 *  mayor, un plano o una lámina apaisada entre los anexos achicaba todas las demás. A igual número, el primero. */
export function hueco(medidas: Medida[]): Medida {
  const veces = new Map<string, { m: Medida; n: number }>()
  for (const m of medidas) {
    const clave = `${Math.round(m.ancho / 8)}x${Math.round(m.alto / 8)}`
    const v = veces.get(clave)
    if (v) v.n += 1
    else veces.set(clave, { m, n: 1 })
  }
  let mejor: { m: Medida; n: number } | null = null
  for (const v of veces.values()) if (!mejor || v.n > mejor.n) mejor = v
  return mejor ? { ancho: Math.max(1, mejor.m.ancho), alto: Math.max(1, mejor.m.alto) } : { ancho: 1, alto: 1 }
}

/** Cuánto se achica una hoja mayor que el hueco para caber en él; las que caben, a su tamaño. */
export const encaje = (m: Medida, h: Medida): number => Math.min(1, h.ancho / Math.max(1, m.ancho), h.alto / Math.max(1, m.alto))

const cabe = (caja: Medida, m: Medida, hojas: number): number => Math.min(caja.ancho / (m.ancho * hojas), caja.alto / m.alto)

/** ¿Dos páginas juntas? Solo si no obligan a leer mucho más chico que de a una (el celular, una columna angosta, láminas). */
export function vaDoble(caja: Medida, m: Medida): boolean {
  return cabe(caja, m, 2) >= 0.75 * cabe(caja, m, 1)
}

/** El zoom con que el pliego entero cabe en `caja`. */
export const zoomLibro = (caja: Medida, m: Medida, doble: boolean): number => cabe(caja, m, doble ? 2 : 1)

/** Las páginas que se montan: las del pliego que se ve, las del que llega y, con `vecinos`, las de los lados (ya dibujadas
 *  cuando se pase la hoja). */
export function montadas(lista: Pliego[], visto: number, destino: number, vecinos: boolean): number[] {
  const indices = new Set([visto, destino])
  if (vecinos) { indices.add(destino - 1); indices.add(destino + 1) }
  const sal = new Set<number>()
  for (const i of indices) for (const n of lista[i] ?? []) if (n) sal.add(n)
  return [...sal].sort((a, b) => a - b)
}

/** ¿El gesto pasa la hoja? +1 siguiente, −1 anterior, 0 ninguno: horizontal, decidido y no un desplazamiento vertical. */
export function pasoDelGesto(dx: number, dy: number): -1 | 0 | 1 {
  if (Math.abs(dx) < 45 || Math.abs(dx) < 1.5 * Math.abs(dy)) return 0
  return dx < 0 ? 1 : -1
}
