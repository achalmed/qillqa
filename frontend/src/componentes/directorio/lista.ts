/**
 * Lo puro de «Cargar una lista de contactos» (CargarLista.tsx): qué se puede hacer con cada fila que devolvió el
 * servidor, qué se propone de entrada y cómo viaja la elección al guardar.
 */

import type { Ocupante } from './puesto'

export interface Diferencia { campo: string; rotulo: string; antes: string; despues: string; tipo: 'nuevo' | 'cambia' }

export interface FilaLista {
  fila: number
  /** La fila tal como vino en la lista (vuelve al servidor al guardar). */
  datos: Record<string, unknown> & { fuente?: string }
  /** La ficha como quedaría, ya validada (teléfonos, lugar). */
  ficha: { nombre: string; tratamiento?: string; cargo?: string; area?: string; celular?: string; telefono?: string; email?: string
    organizacion?: string; lugar?: string }
  institucion: { id: number; nombre: string } | null
  institucion_fuera: string
  avisos: string[]
  problema: string
  duplicado: { persona_id: number; nombre: string; cargo: string; motivo: string } | null
  /** Quienes ya ocupan ese cargo, si es de una sola persona (2026-12-22). */
  ocupantes?: Ocupante[]
  diferencias: Diferencia[]
  repetido_de: number | null
  accion: 'crear' | 'actualizar' | 'omitir'
}

/** Lo que la persona elige por fila: crear, completar la ficha que ya está, reemplazar lo distinto u omitir. */
export type Eleccion = 'relevar' | 'otro_puesto' | 'crear' | 'completar' | 'reemplazar' | 'omitir'

/** De entrada: lo nuevo se crea; lo que ya está y trae novedades se COMPLETA (nunca se pisa un dato sin que la persona
 *  lo pida); lo igual, lo repetido y lo que no pasa se omite. */
export function eleccionInicial(c: FilaLista): Eleccion {
  if (c.problema || c.accion === 'omitir') return 'omitir'
  return c.accion === 'actualizar' ? 'completar' : 'crear'
}

/** Las acciones que tiene sentido ofrecer para esa fila, en el orden de la lista desplegable. */
export function accionesDe(c: FilaLista): { valor: Eleccion; rotulo: string }[] {
  if (c.problema) return [{ valor: 'omitir', rotulo: 'Omitir' }]
  // El cargo ya lo ocupa alguien: o entra en su lugar, o es otro puesto; «Crear» a secas dejaría dos.
  if (c.ocupantes?.length) return [{ valor: 'relevar', rotulo: 'Entra en su lugar' }, { valor: 'otro_puesto', rotulo: 'Es otro puesto' }, { valor: 'omitir', rotulo: 'Omitir' }]
  const salida: { valor: Eleccion; rotulo: string }[] = []
  if (c.duplicado && c.diferencias.length) {
    salida.push({ valor: 'completar', rotulo: 'Completar lo vacío' })
    if (c.diferencias.some((d) => d.tipo === 'cambia')) salida.push({ valor: 'reemplazar', rotulo: 'Actualizar todo' })
  }
  salida.push({ valor: 'crear', rotulo: c.duplicado ? 'Crear otra ficha' : 'Crear' }, { valor: 'omitir', rotulo: 'Omitir' })
  return salida
}

/** Cómo viaja la elección al servidor. */
export function enviadoDe(e: Eleccion, ocupantes: Ocupante[] = []): { accion: 'crear' | 'actualizar' | 'omitir'; modo: 'completar' | 'reemplazar'; releva?: number[]; otro_puesto?: boolean } {
  if (e === 'relevar') return { accion: 'crear', modo: 'completar', releva: ocupantes.map((x) => x.id) }
  if (e === 'otro_puesto') return { accion: 'crear', modo: 'completar', otro_puesto: true }
  if (e === 'completar' || e === 'reemplazar') return { accion: 'actualizar', modo: e }
  return { accion: e, modo: 'completar' }
}

/** La línea bajo el nombre: cargo, área, entidad (la del directorio, o la que queda como organización) y lugar. */
export function resumenDeFila(c: FilaLista): string {
  const entidad = c.institucion?.nombre || c.ficha.organizacion || ''
  return [c.ficha.cargo, c.ficha.area, entidad, c.ficha.lugar].filter(Boolean).join(' · ')
}
