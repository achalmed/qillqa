/* organigrama/vistas.ts: las vistas que no son la línea de mando (2026-12-25). Puro. La funcional y la histórica son las mismas
   cajas de siempre con otra cosa escrita debajo; la interinstitucional tiene su propio trazado, porque ahí nadie manda a nadie:
   la entidad arriba y, en franjas, con quién se relaciona según lo que dice cada norma. */
import { conSiglas, recorrer, type OrganigramaApi, type OrganoApi, type Vista } from './datos.ts'
import { nuevaCaja, RENGLON, type Caja, type Linea, type Organo, type Separacion, type Trazado, sinRepetir } from './trazado.ts'

export interface RelacionApi { tipo: string; organo_id: number; organo: string; dice: string; condicion: string; cita: string; calidad: string }
export interface OtraEntidad { id: number; titulo: string; nombre: string; siglas: string; con_ficha: boolean; de: string; relaciones: RelacionApi[] }
export interface Interna { de: number; a: number; tipo: string; inversa: boolean; cita: string; calidad: string }
export interface RelacionesApi {
  internas: Interna[]
  grupos: { clave: string; titulo: string; entidades: OtraEntidad[] }[]
  encargos: Record<string, { texto: string; cita: string }>
}
export interface VersionApi { id: number; etiqueta: string; organos: number; documento: string; vigente_desde: string | null }
export interface CambiosApi {
  contra: string; iguales: number; parcial: boolean; titulo_faltan: string
  notas: Record<string, { tipo: 'alta' | 'renombrado' | 'movido'; texto: string }>
  faltan: { nombre: string; bajo: string; institucion_id: number | null }[]
}
export interface HistoricaApi { dibujo: Pick<OrganigramaApi, 'cabezas' | 'entre' | 'adscritos' | 'fuera' | 'motivos' | 'vinculos' | 'leyenda'>; etiqueta: string; organos: number; cambios: CambiosApi | null }

export const VISTAS: [Vista, string, string][] = [
  ['oficial', 'Oficial', 'Todos los órganos y la línea de cada vínculo'],
  ['jerarquica', 'Jerárquica', 'Solo la línea de mando'],
  ['funcional', 'Funcional', 'Qué le encarga la norma a cada órgano y con quién coordina'],
  ['interinstitucional', 'Interinstitucional', 'Con qué otras entidades se relaciona y por qué norma'],
  ['historica', 'Histórica', 'Cómo era según cada documento y qué cambió'],
  ['personalizada', 'Personalizada', 'Lo que elijas mostrar, guardado para ti'],
]
const CALIDAD: Record<string, string> = { inferido: 'Deducida', por_verificar: 'Por verificar' }

/** Con quién se relaciona cada órgano por dentro. La relación se lee desde los dos lados. */
export function vecinos(internas: Interna[]): Map<number, Set<number>> {
  const salida = new Map<number, Set<number>>()
  for (const { de, a } of internas) for (const [x, y] of [[de, a], [a, de]]) salida.set(x, (salida.get(x) ?? new Set()).add(y))
  return salida
}

/** Lo que la vista funcional escribe bajo cada nombre: su encargo y con quién se relaciona. */
export function notasFuncionales(d: OrganigramaApi, r: RelacionesApi): Map<number, string[]> {
  const organos = recorrer(d.cabezas).map((x) => x.o), nombre = new Map(organos.map((o) => [o.id, o.siglas || o.nombre])), cerca = vecinos(r.internas)
  return new Map(organos.map((o) => {
    const otros = [...(cerca.get(o.id) ?? [])].filter((id) => nombre.has(id))
    const con = !otros.length ? '' : otros.length <= 2 ? `Se relaciona con ${otros.map((id) => nombre.get(id)).join(' y ')}` : `Se relaciona con ${otros.length} órganos`
    return [o.id, [r.encargos[o.id]?.texto ?? '', con].filter(Boolean)]
  }))
}

/** Los que hay que abrir para que se vea cada órgano de `ids`. */
export function abrirHasta(cabezas: OrganoApi[], plegados: ReadonlySet<number>, ids: Iterable<number>): Set<number> {
  const padre = new Map(recorrer(cabezas).map((x) => [x.o.id, x.padre?.id ?? null])), s = new Set(plegados)
  for (const id of ids) for (let p = padre.get(id) ?? null; p !== null; p = padre.get(p) ?? null) s.delete(p)
  return s
}

/** «3 nuevos, 1 renombrado». Sin cambios, cadena vacía. */
export function resumenDeCambios(c: CambiosApi): string {
  const n = (t: string) => Object.values(c.notas).filter((x) => x.tipo === t).length
  const frase = (k: number, uno: string, varios: string) => (k ? `${k} ${k === 1 ? uno : varios}` : '')
  return [frase(n('alta'), 'solo está en esta', 'solo están en esta'), frase(n('renombrado'), 'con otro nombre', 'con otro nombre'),
    frase(n('movido'), 'con otra dependencia', 'con otra dependencia'), frase(c.faltan.length, 'solo está en la otra', 'solo están en la otra')].filter(Boolean).join(', ')
}

const W = 184, W0 = 280, GX = 14, GY = 12, SANGRIA = 26, MARGEN = 24

/** Las bastantes para que el dibujo quede apaisado, como la hoja en que se imprime. */
export const columnasDe = (r: RelacionesApi) => Math.max(5, Math.min(9, Math.ceil(Math.sqrt(r.grupos.reduce((s, g) => s + g.entidades.length, 0) / 1.5))))

const notasDe = (e: OtraEntidad): string[] => {
  const organos = [...new Set(e.relaciones.map((r) => r.organo).filter(Boolean))], calidades = new Set(e.relaciones.map((r) => r.calidad))
  // Basta una cita firme para no llamarla deducida.
  const calidad = calidades.size && ![...calidades].some((c) => !CALIDAD[c]) ? CALIDAD[calidades.has('inferido') ? 'inferido' : 'por_verificar'] : ''
  return [e.de ? `Parte de ${e.de}` : '', organos.length === 1 ? `Con ${organos[0]}` : organos.length ? `Con ${organos.length} de sus órganos` : '', calidad].filter(Boolean)
}

/** La entidad y sus franjas. Cada caja lleva su propio id: una misma entidad puede estar en dos franjas (la vincula una norma y
    además coordina con ella). `cajas` dice de quién es cada una. */
export function trazarRelaciones(raiz: { id: number; nombre: string; siglas: string }, r: RelacionesApi, columnas: number): { t: Trazado; cajas: Map<number, OtraEntidad> } {
  const de = new Map<number, OtraEntidad>(), usados = new Set<number>([raiz.id])
  const caja = (o: Organo, nivel: number, w: number, x: number, y: number): Caja => Object.assign(nuevaCaja(o, nivel, w), { x, y })
  const organo = (id: number, nombre: string, notas?: string[]): Organo => ({ id, nombre, clase: '', vinculo: 'relacion', hijos: [], notas })
  const centro = caja(organo(raiz.id, conSiglas(raiz)), 1, W0, 0, 0)
  const cajas: Caja[] = [centro], lineas: Linea[] = [], separaciones: Separacion[] = []
  const ancho = SANGRIA + columnas * (W + GX) - GX, lomo = 10
  let y = centro.h + 26, suelto = -1
  for (const g of r.grupos) {
    separaciones.push({ x1: SANGRIA, x2: ancho, y, texto: g.titulo })
    lineas.push({ puntos: [[lomo, centro.h], [lomo, y], [SANGRIA - 4, y]], tipo: 'relacion', de: raiz.id, a: raiz.id })
    y += 24
    for (let i = 0; i < g.entidades.length; i += columnas) {
      const fila = g.entidades.slice(i, i + columnas).map((e, k) => {
        const id = e.con_ficha && !usados.has(e.id) ? e.id : suelto--
        usados.add(id)
        de.set(id, e)
        return Object.assign(caja(organo(id, conSiglas(e), notasDe(e)), 2, W, SANGRIA + k * (W + GX), y), { sinFicha: !e.con_ficha })
      })
      cajas.push(...fila)
      y += Math.max(...fila.map((c) => c.h)) + GY
    }
    y += RENGLON
  }
  for (const c of cajas) { c.x += MARGEN; c.y += MARGEN }
  for (const l of lineas) l.puntos = l.puntos.map(([a, b]) => [a + MARGEN, b + MARGEN])
  for (const s of separaciones) { s.x1 += MARGEN; s.x2 += MARGEN; s.y += MARGEN }
  return { t: { cajas, lineas, separaciones, trazos: sinRepetir(lineas), w: Math.max(ancho, W0) + MARGEN * 2, h: y + MARGEN }, cajas: de }
}
