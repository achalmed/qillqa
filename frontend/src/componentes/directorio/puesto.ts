/**
 * Lo puro de UN CARGO, UNA PERSONA (2026-12-22): leer el 409 `cargo_ocupado` del servidor y decir cómo se repite el
 * pedido con lo que la persona decidió. Qué cargos son de una sola persona lo sabe el servidor
 * (`servicios/cargo_unico.py`); aquí no se repite la regla.
 */
export interface Ocupante { id: number; nombre: string; cargo?: string }
export interface Ocupado { cargo: string; ocupantes: Ocupante[] }
export type Decision = 'relevo' | 'otro_puesto'

/** El `detail` del rechazo, si es de cargo ocupado; null si es otro error. */
export function cargoOcupadoDe(detalle: unknown): Ocupado | null {
  const d = detalle as { codigo?: string; cargo?: string; ocupantes?: Ocupante[] } | null | undefined
  return d?.codigo === 'cargo_ocupado' && d.ocupantes?.length ? { cargo: d.cargo ?? '', ocupantes: d.ocupantes } : null
}

/** Lo que se agrega a la ruta al repetir: a quiénes releva (los que se vieron en pantalla) o que es otro puesto. */
export const consultaDe = (d: Decision, o: Ocupado): string =>
  d === 'otro_puesto' ? '?otro_puesto=true' : `?${o.ocupantes.map((x) => `releva=${x.id}`).join('&')}`

/** «Luis Paz», «Luis Paz y Eva Sosa», «Luis Paz, Eva Sosa y Ana Rojas». */
export function nombresDe(o: Ocupante[]): string {
  const n = o.map((x) => x.nombre)
  return n.length < 2 ? n.join('') : `${n.slice(0, -1).join(', ')} y ${n[n.length - 1]}`
}
