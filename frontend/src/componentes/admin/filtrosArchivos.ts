/**
 * Los filtros de las listas de Datos y almacenamiento (2026-11-23, Edison: «casillas, elegir todo y filtros por tipo,
 * fecha y tamaño»). Lo puro: de qué tipo es un archivo por su nombre, si pasa los filtros, cuánto suma lo elegido y el
 * orden de la papelera. Lo prueba pruebas/filtrosArchivos.test.ts.
 */

export type Tipo = '' | 'imagen' | 'video' | 'pdf' | 'documento' | 'otro'
export interface Filtrable { id: string; nombre: string; bytes: number; fecha: string | null }
export interface FiltrosArchivos { tipo: Tipo; antesDe: string; minMb: number }
export const SIN_FILTROS: FiltrosArchivos = { tipo: '', antesDe: '', minMb: 0 }

export const TIPOS: { id: Tipo; nombre: string }[] = [
  { id: '', nombre: 'Todos' }, { id: 'imagen', nombre: 'Imágenes' }, { id: 'video', nombre: 'Videos' },
  { id: 'pdf', nombre: 'PDF' }, { id: 'documento', nombre: 'Documentos de oficina' }, { id: 'otro', nombre: 'Otros' },
]

const EXT: Record<Exclude<Tipo, '' | 'otro'>, string[]> = {
  imagen: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'bmp', 'tif', 'tiff'],
  video: ['mp4', 'mov', 'mkv', 'webm', 'avi', '3gp', 'm4v'],
  pdf: ['pdf'],
  documento: ['doc', 'docx', 'odt', 'xls', 'xlsx', 'ods', 'ppt', 'pptx', 'odp', 'txt', 'csv'],
}

export function tipoDe(nombre: string): Exclude<Tipo, ''> {
  const ext = (nombre.split('.').pop() || '').toLowerCase()
  for (const [t, xs] of Object.entries(EXT)) if (xs.includes(ext)) return t as Exclude<Tipo, ''>
  return 'otro'
}

/** ¿Pasa los filtros? `antesDe` (AAAA-MM-DD): solo lo de antes de ese día; sin fecha no pasa ese filtro. */
export function pasa(x: Filtrable, f: FiltrosArchivos): boolean {
  if (f.tipo && tipoDe(x.nombre) !== f.tipo) return false
  if (f.minMb > 0 && x.bytes < f.minMb * 1024 * 1024) return false
  if (f.antesDe && (!x.fecha || x.fecha.slice(0, 10) >= f.antesDe)) return false
  return true
}

export const filtrar = <T extends Filtrable>(xs: T[], f: FiltrosArchivos): T[] => xs.filter((x) => pasa(x, f))

/** Cuántos y cuánto suman los elegidos. */
export function sumaElegidos(xs: Filtrable[], elegidos: Set<string>): { n: number; bytes: number } {
  const es = xs.filter((x) => elegidos.has(x.id))
  return { n: es.length, bytes: es.reduce((s, x) => s + x.bytes, 0) }
}

/** «Elegir todo»: si ya están todos los visibles, los quita; si no, los suma a lo elegido. */
export function alternarTodos(visibles: Filtrable[], elegidos: Set<string>): Set<string> {
  const todos = visibles.length > 0 && visibles.every((x) => elegidos.has(x.id))
  const n = new Set(elegidos)
  for (const x of visibles) if (todos) n.delete(x.id); else n.add(x.id)
  return n
}

export type Orden = 'recientes' | 'antiguos' | 'grandes'
export function ordenar<T extends Filtrable>(xs: T[], orden: Orden): T[] {
  return [...xs].sort((a, b) => orden === 'grandes' ? b.bytes - a.bytes
    : (orden === 'recientes' ? -1 : 1) * String(a.fecha ?? '').localeCompare(String(b.fecha ?? '')))
}
