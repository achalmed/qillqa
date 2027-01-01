/* organigrama/personalizada.ts: el organigrama que cada persona ajusta para su consulta (2026-12-25). Puro. Un ajuste solo quita:
   nunca mueve un órgano ni cambia su línea. Al ocultar uno se va su rama entera; colgarla del de arriba diría una dependencia que
   ninguna norma dice. Lo que falta se cuenta siempre, en pantalla y en el papel. */
import { recorrer, type OrganigramaApi, type OrganoApi } from './datos.ts'
import { notasFuncionales, type RelacionesApi } from './vistas.ts'

export type Grupo = 'linea' | 'apoyo' | 'control' | 'consulta' | 'resolutivos' | 'desconcentrados' | 'adscritos'
export type Debajo = 'nada' | 'encargo' | 'relaciones' | 'ambos'
export interface Ajuste { desde: number | null; sin: Grupo[]; ocultos: number[]; debajo: Debajo; plegados: number[] }
export interface VistaMia { id: number; nombre: string; ajuste: Ajuste }

export const NUEVO: Ajuste = { desde: null, sin: [], ocultos: [], debajo: 'nada', plegados: [] }
export const GRUPOS: [Grupo, string, string[]][] = [
  ['linea', 'Órganos de línea', ['organo_linea']],
  ['apoyo', 'Apoyo y asesoramiento', ['organo_apoyo', 'organo_asesoramiento']],
  ['control', 'Control y defensa jurídica', ['organo_control', 'organo_defensa']],
  ['consulta', 'Consulta, coordinación y comisiones', ['organo_consultivo', 'organo_coordinacion', 'comision']],
  ['resolutivos', 'Resolutivos y especializados', ['organo_resolutivo', 'organo_especializado']],
  ['desconcentrados', 'Desconcentrados, programas y proyectos', ['organo_desconcentrado', 'programa', 'proyecto']],
  ['adscritos', 'Organismos adscritos', []],
]
export const DEBAJO: [Debajo, string][] = [['nada', 'Nada más'], ['encargo', 'Lo que le encarga la norma'], ['relaciones', 'Con quién se relaciona'], ['ambos', 'Las dos cosas']]

/** Los grupos que esta entidad tiene y cuántos hay de cada uno. */
export function gruposDe(d: OrganigramaApi): [Grupo, string, number][] {
  const clases = recorrer(d.cabezas).filter((x) => x.padre).map((x) => x.o.clase)
  return GRUPOS.map(([g, nombre, suyas]): [Grupo, string, number] => [g, nombre, g === 'adscritos' ? d.adscritos.length : clases.filter((c) => suyas.includes(c)).length]).filter((x) => x[2] > 0)
}

export interface Personalizado {
  d: OrganigramaApi
  organos: number
  /** De cuántos: los de la entidad. */
  total: number
  adscritosFuera: number
  /** De quién depende el que encabeza la rama, si no se ve la entidad completa. */
  rama: { nombre: string; bajo: string } | null
}

export function personalizar(d: OrganigramaApi, a: Ajuste): Personalizado {
  const todos = recorrer(d.cabezas), inicio = a.desde === null ? undefined : todos.find((x) => x.o.id === a.desde)
  const ocultos = new Set(a.ocultos), clases = new Set(GRUPOS.filter((g) => a.sin.includes(g[0])).flatMap((g) => g[2]))
  const podar = (o: OrganoApi): OrganoApi => ({ ...o, hijos: o.hijos.filter((h) => !ocultos.has(h.id) && !clases.has(h.clase)).map(podar) })
  // Quien encabeza se ve siempre: sin él no se sabría de quién es lo demás.
  const cabezas = (inicio ? [inicio.o] : d.cabezas).map(podar)
  const adscritos = inicio || a.sin.includes('adscritos') ? [] : d.adscritos.filter((x) => !ocultos.has(x.id))
  return {
    d: { ...d, cabezas, adscritos, entre: inicio ? [] : d.entre },
    organos: recorrer(cabezas).length, total: todos.length, adscritosFuera: d.adscritos.length - adscritos.length,
    rama: inicio?.padre ? { nombre: inicio.o.nombre, bajo: inicio.padre.nombre } : null,
  }
}

/** Qué se está viendo y cuánto falta. */
export function dicePersonalizado(p: Personalizado): string {
  const faltan = p.total - p.organos, n = (k: number, uno: string, varios: string) => `${k} ${k === 1 ? uno : varios}`
  return [p.rama ? `Solo la rama de ${p.rama.nombre}, que depende de ${p.rama.bajo}` : '',
    faltan ? `${p.organos} de ${n(p.total, 'órgano', 'órganos')}` : n(p.total, 'órgano', 'órganos'),
    p.adscritosFuera ? `sin ${n(p.adscritosFuera, 'organismo adscrito', 'organismos adscritos')}` : ''].filter(Boolean).join(' · ')
}

/** Lo que va bajo cada nombre. Sale de la entidad completa: ocultar un órgano no cambia lo que se dice de otro. */
export function notasPersonalizadas(completo: OrganigramaApi, r: RelacionesApi | null, debajo: Debajo): Map<number, string[]> | undefined {
  if (!r || debajo === 'nada') return undefined
  return notasFuncionales(completo, { ...r, encargos: debajo === 'relaciones' ? {} : r.encargos, internas: debajo === 'encargo' ? [] : r.internas })
}

const orden = (l: Iterable<number>) => [...new Set(l)].sort((x, y) => x - y)
/** Un ajuste sin repetidos y en orden: dos iguales se guardan y se comparan igual. */
export const ordenado = (a: Ajuste): Ajuste => ({ desde: a.desde, sin: [...new Set(a.sin)].sort(), ocultos: orden(a.ocultos), debajo: a.debajo, plegados: orden(a.plegados) })
export const mismoAjuste = (a: Ajuste, b: Ajuste) => JSON.stringify(ordenado(a)) === JSON.stringify(ordenado(b))
