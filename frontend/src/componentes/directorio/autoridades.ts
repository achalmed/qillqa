/**
 * AUTORIDADES Y FUNCIONARIOS por jerarquía (2026-12-22, Edison: «mejorar esta lista visualmente, que sea más organizada en
 * grupos, subgrupos, por jerarquías, de manera que sea más fácil ubicar los contactos») — la lógica pura de la lista de
 * la ficha de una institución: el grupo de cada cargo, quién va primero, las secretarías bajo su jefe y los subgrupos por
 * área. Sin React ni MUI: lo prueba `pruebas/autoridades.test.ts`. Todo sale del cargo y del área ya escritos.
 */
import { compararNombres, formaDeCargo, plano, rangoDeCargo, type ContactoLista } from './contactos.ts'

/** Una persona con quienes la asisten («Secretaría de: Ministro…»), que van sangrados debajo de ella. */
export interface Puesto<T> { persona: T; asisten: T[] }
/** Un subgrupo por área; el de título vacío reúne a quienes no la tienen y va primero, sin encabezado. */
export interface SubgrupoAutoridades<T> { titulo: string; n: number; puestos: Puesto<T>[] }
export interface GrupoAutoridades<T> { clave: ClaveGrupo; titulo: string; n: number; subgrupos: SubgrupoAutoridades<T>[] }

export type ClaveGrupo = 'alta' | 'representantes' | 'generales' | 'jefaturas' | 'coordinacion' | 'asesores' | 'apoyo' | 'otros'

const GRUPOS: [ClaveGrupo, string][] = [
  ['alta', 'Alta Dirección'],
  ['representantes', 'Representantes y consejo'],
  ['generales', 'Direcciones y oficinas generales'],
  ['jefaturas', 'Direcciones, gerencias y jefaturas'],
  ['coordinacion', 'Coordinación parlamentaria'],
  ['asesores', 'Asesores y especialistas'],
  ['apoyo', 'Personal técnico y de apoyo'],
  ['otros', 'Otros cargos'],
]

/** Desde cuántas personas un grupo se parte por áreas (menos se leen de un vistazo, con el área en su línea). */
export const UMBRAL_AREAS = 9

const SECRETARIA_DE = /^secretaria de(l| la)?\s*:?\s+/
const limpio = (cargo: string) => plano(cargo).replace(/\((a|e|o)\)/g, '').replace(/\s+/g, ' ').trim()
  .replace(/^encargad[oa] (de la|del|de) /, '')

/** El cargo del jefe al que asiste («Secretaría de: Viceministro de Economía» → «viceministro de economia»), o «». Pura. */
export function jefeDe(c: { cargo: string; area?: string }): string {
  const area = plano(c.area ?? '')
  return /^secretari[ao]\b/.test(limpio(c.cargo)) && SECRETARIA_DE.test(area) && area.includes(':') ? area.replace(SECRETARIA_DE, '') : ''
}

/** El grupo de un cargo y su orden dentro de él. `hayTitular`: si alguien encabeza la institución (ministro, alcalde…);
 *  sin él, la encabeza su director o gerente general. Pura. */
export function lugarDeCargo(cargo: string, hayTitular: boolean): { grupo: ClaveGrupo; orden: number } {
  const t = limpio(cargo)
  const r = rangoDeCargo(cargo)
  if (/^coordinador[a]? parlamentari[oa]/.test(t)) return { grupo: 'coordinacion', orden: r }
  if (/^(regidor|consejer[oa]|congresista|diputad[oa]|senador)/.test(t)) return { grupo: 'representantes', orden: r }
  if (r === 10) return { grupo: 'alta', orden: 0 }
  if (/^jef[ea] (de|del) gabinete/.test(t)) return { grupo: 'alta', orden: 1 }
  if (/^(vice|teniente alcalde)/.test(t)) return { grupo: 'alta', orden: 2 }
  if (/^(secretari[oa] general|gerent[ea] (general|municipal))/.test(t)) return { grupo: 'alta', orden: 3 }
  if (r === 20) {
    // «Director General de Presupuesto Público» dirige una parte; «Director Ejecutivo», a secas y sin titular, el todo.
    return !hayTitular && !/ (de|del) /.test(t) ? { grupo: 'alta', orden: 0 } : { grupo: 'generales', orden: r }
  }
  if (/^(director[a]?|jef[ea]) (de|del)( la)? (direccion|oficina) general/.test(t)) return { grupo: 'generales', orden: r }
  if (/^secretari[oa]$/.test(t)) return { grupo: 'apoyo', orden: 65 }
  if (r === 30 || r === 40 || r === 50) return { grupo: 'jefaturas', orden: r }
  if (r === 60 || /^profesional/.test(t)) return { grupo: 'asesores', orden: r }
  if (r === 70 || /^(secretari[oa] |operador|secigrista)/.test(t)) return { grupo: 'apoyo', orden: r }
  return { grupo: 'otros', orden: r }
}

/** La lista por grupos de jerarquía. Cada secretaría va bajo su jefe; si él no está en la lista, en el grupo que a él le
 *  toca. Un grupo grande se parte por áreas. Nadie se pierde ni se repite: las cuentas suman la lista entera. Pura. */
export function gruposDeAutoridades<T extends ContactoLista>(personas: readonly T[]): GrupoAutoridades<T>[] {
  const hayTitular = personas.some((p) => rangoDeCargo(p.cargo) === 10)
  const puestos = new Map<number, Puesto<T>>()
  const porCargo = new Map<string, Puesto<T>>()
  const ordenadas = [...personas].sort((a, b) => compararNombres(a.nombre, b.nombre))
  for (const p of ordenadas) {
    if (jefeDe(p)) continue
    const puesto = { persona: p, asisten: [] }
    puestos.set(p.id, puesto)
    const clave = formaDeCargo(p.cargo)
    if (clave && !porCargo.has(clave)) porCargo.set(clave, puesto)
  }
  const destino = new Map<ClaveGrupo, { puesto: Puesto<T>; orden: number }[]>()
  const poner = (puesto: Puesto<T>, cargo: string, extra = 0) => {
    const { grupo, orden } = lugarDeCargo(cargo, hayTitular)
    destino.set(grupo, [...(destino.get(grupo) ?? []), { puesto, orden: orden + extra }])
  }
  for (const p of ordenadas) {
    const jefe = jefeDe(p)
    if (!jefe) { poner(puestos.get(p.id)!, p.cargo); continue }
    const suyo = porCargo.get(formaDeCargo(jefe))
    if (suyo) suyo.asisten.push(p)
    else poner({ persona: p, asisten: [] }, jefe, 0.5)
  }
  const contar = (l: Puesto<T>[]) => l.reduce((n, x) => n + 1 + x.asisten.length, 0)
  return GRUPOS.flatMap(([clave, titulo]) => {
    const filas = (destino.get(clave) ?? []).map((x, i) => ({ ...x, i })).sort((a, b) => a.orden - b.orden || a.i - b.i).map((x) => x.puesto)
    if (!filas.length) return []
    const n = contar(filas)
    // Se parte por áreas si el grupo es grande y las áreas agrupan de verdad (dos por área o más en promedio): en una cámara
    // cada jefatura tiene la suya y saldrían cien subgrupos de una persona. La Alta Dirección, nunca: su orden es la jerarquía.
    const distintas = new Set(filas.map((f) => plano(f.persona.area ?? ''))).size
    const porAreas = clave !== 'alta' && n >= UMBRAL_AREAS && distintas * 2 <= n
    const areas = new Map<string, SubgrupoAutoridades<T>>()
    for (const f of filas) {
      const area = porAreas ? (f.persona.area ?? '').trim() : ''
      const s = areas.get(plano(area)) ?? { titulo: area, n: 0, puestos: [] }
      s.puestos.push(f)
      s.n += 1 + f.asisten.length
      areas.set(plano(area), s)
    }
    const subgrupos = [...areas.values()].sort((a, b) => Number(Boolean(a.titulo)) - Number(Boolean(b.titulo)) || a.titulo.localeCompare(b.titulo, 'es', { sensitivity: 'base' }))
    return [{ clave, titulo, n, subgrupos }]
  })
}
