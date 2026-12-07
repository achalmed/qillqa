/**
 * LUGAR POR UBIGEO (2026-10-27) — la lógica pura del lugar de un contacto o una institución: departamento,
 * provincia, distrito (del catálogo INEI que da `GET /api/directorio/ubigeos`), centro poblado y dirección si
 * aplican. El texto `lugar` que guarda el servidor («Departamento, Provincia, Distrito[, Centro poblado][, dirección]»)
 * se deriva aquí igual para mostrarlo antes de guardar. Sin React ni MUI: lo prueba `pruebas/lugar.test.ts`.
 */
import { plano } from './contactos.ts'

export interface ConLugar {
  lugar?: string
  departamento?: string
  provincia?: string
  distrito?: string
  centro_poblado?: string
  direccion?: string
  ubigeo?: string
}

/** Los campos del lugar que viajan al servidor (lo que no se manda, no se toca). */
export const CAMPOS_LUGAR = ['departamento', 'provincia', 'distrito', 'centro_poblado', 'direccion'] as const

/** «Departamento, Provincia, Distrito[, Centro poblado][, dirección]»: el mismo texto que deriva el servidor. */
export function lugarDe(l: ConLugar, conDireccion = true): string {
  return [l.departamento, l.provincia, l.distrito, l.centro_poblado, conDireccion ? l.direccion : '']
    .map((x) => (x ?? '').trim()).filter(Boolean).join(', ')
}

/** Si el lugar está estructurado (tiene al menos el departamento). */
export const estructurado = (l: ConLugar): boolean => Boolean((l.departamento ?? '').trim())

/** El título del grupo y del filtro «Lugar»: hasta el distrito, sin centro poblado ni dirección (un distrito, un solo
 *  grupo). Un lugar aún escrito a mano (sin departamento) sigue agrupando por su texto. */
export function tituloLugar(l: ConLugar): string {
  return estructurado(l) ? lugarDe({ departamento: l.departamento, provincia: l.provincia, distrito: l.distrito }) : (l.lugar ?? '').trim()
}

/** La clave con que se agrupa y se filtra (sin tildes ni mayúsculas). */
export const claveLugar = (l: ConLugar): string => plano(tituloLugar(l))

/** Lo que cabe en la línea de la lista: el centro poblado y el distrito («San Francisco, Ayna»), o el distrito solo;
 *  sin lugar estructurado, el texto escrito. */
export function lugarBreve(l: ConLugar): string {
  if (!estructurado(l)) return (l.lugar ?? '').trim()
  return [l.centro_poblado, l.distrito || l.provincia || l.departamento].map((x) => (x ?? '').trim()).filter(Boolean).join(', ')
}
