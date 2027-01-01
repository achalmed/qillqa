/**
 * EL AVANCE DE CADA ENTIDAD (2026-12-25, Edison: «que visualmente pueda darme cuenta qué falta implementar en cada
 * entidad y qué ya está implementado»). Lo mide el servidor (backend/app/servicios/conocimiento/avance.py) y aquí va lo
 * que no pinta nada: la frase que lo resume, el orden y los filtros del tablero. Lo prueba `pruebas/avance.test.ts`.
 */

export type Estado = 'listo' | 'a_medias' | 'falta' | 'no_corresponde'
export interface Aspecto { clave: string; nombre: string; que: string }
export interface Medida { estado: Estado; medido: Estado; detalle: string; nota: string; a_mano: boolean }
export interface AvanceDeEntidad { id: number; grupo: string; aspectos: Record<string, Medida> }
export interface Avance { aspectos: Aspecto[]; entidades: AvanceDeEntidad[] }

export const NOMBRE_ESTADO: Record<Estado, string> = { listo: 'Listo', a_medias: 'A medias', falta: 'Falta', no_corresponde: 'No corresponde' }

/** Los grupos del tablero, de lo que más consulta el despacho a lo que menos. */
export const GRUPOS: { clave: string; nombre: string }[] = [
  { clave: 'ministerio', nombre: 'Ministerios' },
  { clave: 'poder', nombre: 'Poderes del Estado' },
  { clave: 'autonomo', nombre: 'Organismos autónomos' },
  { clave: 'organismo', nombre: 'Reguladores y organismos públicos' },
  { clave: 'region', nombre: 'Gobiernos regionales' },
  { clave: 'municipalidad', nombre: 'Municipalidades' },
  { clave: 'empresa', nombre: 'Empresas públicas' },
  { clave: 'universidad', nombre: 'Universidades' },
]

/** Cuántos aspectos le tocan y cuántos están listos: lo que no corresponde no cuenta ni a favor ni en contra. */
export function cuentaDe(e: AvanceDeEntidad): { listos: number; de: number } {
  const suyos = Object.values(e.aspectos).filter((m) => m.estado !== 'no_corresponde')
  return { listos: suyos.filter((m) => m.estado === 'listo').length, de: suyos.length }
}

const enLista = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`)

/** «4 de 7 listos. A medias: Funcionarios. Falta: Trámites y Planes.» */
export function resumenDe(e: AvanceDeEntidad, aspectos: Aspecto[]): { titulo: string; resto: string } {
  const { listos, de } = cuentaDe(e)
  const los = (s: Estado) => aspectos.filter((a) => e.aspectos[a.clave]?.estado === s).map((a) => a.nombre.toLowerCase())
  const medias = los('a_medias'), faltan = los('falta')
  return {
    titulo: listos === de ? 'Todo listo' : `${listos} de ${de} listos`,
    resto: [faltan.length ? `Falta: ${enLista(faltan)}.` : '', medias.length ? `A medias: ${enLista(medias)}.` : ''].filter(Boolean).join(' '),
  }
}

/** Lo ya hecho de una entidad, para ordenar: listo vale uno y a medias, la mitad. */
export function puntos(e: AvanceDeEntidad): number {
  const { de } = cuentaDe(e)
  const suma = Object.values(e.aspectos).reduce((s, m) => s + (m.estado === 'listo' ? 1 : m.estado === 'a_medias' ? 0.5 : 0), 0)
  return de ? suma / de : 1
}

export interface Filtro { grupo: string; aspecto: string; ids?: Set<number> | null }

/** Las entidades del tablero por grupo, la más avanzada primero. Con `aspecto`, solo las que no lo tienen listo. */
export function agrupar(entidades: AvanceDeEntidad[], f: Filtro, nombre: (id: number) => string): { clave: string; nombre: string; entidades: AvanceDeEntidad[] }[] {
  const pasa = (e: AvanceDeEntidad) =>
    (!f.ids || f.ids.has(e.id)) && (!f.aspecto || ['falta', 'a_medias'].includes(e.aspectos[f.aspecto]?.estado))
  return GRUPOS.filter((g) => !f.grupo || g.clave === f.grupo)
    .map((g) => ({
      ...g,
      entidades: entidades.filter((e) => e.grupo === g.clave && pasa(e))
        .sort((a, b) => puntos(b) - puntos(a) || nombre(a.id).localeCompare(nombre(b.id), 'es')),
    }))
    .filter((g) => g.entidades.length > 0)
}

/** De cada aspecto, cuántas entidades lo tienen listo entre las que les corresponde. */
export function porAspecto(entidades: AvanceDeEntidad[], clave: string): { listos: number; de: number } {
  const suyas = entidades.filter((e) => e.aspectos[clave] && e.aspectos[clave].estado !== 'no_corresponde')
  return { listos: suyas.filter((e) => e.aspectos[clave].estado === 'listo').length, de: suyas.length }
}

/** Qué documento se le da al asistente para completar cada aspecto (las claves de `DOCUMENTOS`, en prompt.py). */
export const DOCUMENTO_DE: Record<string, string> = { organigrama: 'rof', funciones: 'rof', normas: 'rof', tramites: 'tupa', planes: 'planes', gestion: 'general' }

/** El arco de un tramo del anillo: `parte` de 0 a 1 de su largo, con un hueco entre tramos. */
export function arco(k: number, de: number, parte: number, r: number, c: number, hueco = 0.2): string {
  const paso = (2 * Math.PI) / de
  const desde = -Math.PI / 2 + k * paso + hueco / 2
  const hasta = desde + (paso - hueco) * parte
  const p = (a: number) => `${(c + r * Math.cos(a)).toFixed(2)} ${(c + r * Math.sin(a)).toFixed(2)}`
  return `M ${p(desde)} A ${r} ${r} 0 ${hasta - desde > Math.PI ? 1 : 0} 1 ${p(hasta)}`
}
