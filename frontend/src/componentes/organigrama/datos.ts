/* organigrama/datos.ts: de lo que responde la API a lo que traza el motor (2026-12-25). Puro. El servidor decide qué es cada
   órgano y qué lo une (servicios/organigramas/dibujo.py); aquí solo se pliega, se filtra la vista y se busca. */
import type { Entidad, Organo, Vinculo } from './trazado'

export interface OrganoApi {
  id: number
  nombre: string
  siglas: string
  clase: string
  vinculo: Vinculo
  trazo: 'continua' | 'discontinua' | 'separada' | 'ninguna'
  dudosa: boolean
  hijos: OrganoApi[]
  banda?: string
  ademas?: { id: number | null; nombre: string; vinculo: Vinculo; cita: string }[]
  coordina?: number[]
  otra_norma?: string
  /** Se colocó a mano y ningún documento cargado dice de quién depende. */
  sin_sustento?: boolean
  cerrado?: boolean
  dentro?: { id: number; nombre: string }[]
}
export interface OrganigramaApi {
  cabezas: OrganoApi[]
  entre: { a: number; b: number; vinculo: Vinculo }[]
  adscritos: { id: number; nombre: string; siglas: string; propio: boolean }[]
  fuera: { id: number; nombre: string; motivo: string }[]
  motivos: Record<string, string>
  vinculos: Record<string, string>
  leyenda: string[]
  /** La entidad de la que es parte: su revisión es una sola, también vista desde uno de sus órganos. */
  entidad: number
  organos: number
  estado: string
  estado_nombre: string
  por_que: string
  por_revisar: number
}
export type Gravedad = 'grave' | 'media' | 'leve'
export const GRAVEDAD: Record<Gravedad, { una: string; varias: string; ayuda: string }> = {
  grave: { una: 'Grave', varias: 'Graves', ayuda: 'Cambia lo que el organigrama dice: falta un órgano o depende de otro.' },
  media: { una: 'Por aclarar', varias: 'Por aclarar', ayuda: 'Lo vuelve dudoso: hay que mirar la norma.' },
  leve: { una: 'Menor', varias: 'Menores', ayuda: 'Le falta un dato o no sigue una recomendación.' },
}
export interface Observacion {
  clave: string; regla: string; gravedad: Gravedad; institucion_id: number; nombre: string; dice: string; sustento: string; correccion: string
  /** Por qué se dio por buena. */
  motivo?: string
}
export interface RevisionApi {
  entidad: number; nombre: string; estado: string; estado_nombre: string; por_que: string; organos: number
  referencia: { documento: string; norma: string; url: string; aprobado: string; desde: string; hasta: string; consultado: string }
  pendientes: string[]; cambios: string[]; observaciones: Observacion[]; conformes: Observacion[]
  historial: { cuando: string; que: string; quien: string; asistido: boolean; detalle: string }[]
}
export interface PanoramaApi {
  estados: Record<string, string>
  entidades: ({ id: number; nombre: string; siglas: string; tipo: string; estado: string; por_que: string; organos: number } & Record<Gravedad, number>)[]
}
export type Vista = 'oficial' | 'jerarquica' | 'funcional' | 'interinstitucional' | 'historica' | 'personalizada'

/** Con más cajas que estas a la vista, el dibujo se abre plegado por el nivel más hondo. */
const CABEN = 100

export const conSiglas = (o: { nombre: string; siglas: string }) =>
  o.siglas && !o.nombre.includes(o.siglas) ? `${o.siglas} · ${o.nombre}` : o.nombre
export const cuantos = (o: OrganoApi): number => o.hijos.reduce((s, h) => s + 1 + cuantos(h), 0)

/** Cada órgano con el que tiene encima y su nivel, en orden de lectura. */
export function recorrer(cabezas: OrganoApi[]) {
  const salida: { o: OrganoApi; padre: OrganoApi | null; nivel: number }[] = []
  const ir = (o: OrganoApi, padre: OrganoApi | null, nivel: number) => { salida.push({ o, padre, nivel }); o.hijos.forEach((h) => ir(h, o, nivel + 1)) }
  cabezas.forEach((c) => ir(c, null, 0))
  return salida
}

/** Lo que se abre plegado: lo que el servidor sugiere (otra norma, ramas iguales) y, si aún no cabe, los niveles hondos. */
export function plegadoInicial(cabezas: OrganoApi[]): Set<number> {
  const todos = recorrer(cabezas), plegados = new Set(todos.filter((x) => x.o.cerrado).map((x) => x.o.id))
  const visibles = () => { const ir = (o: OrganoApi): number => 1 + (plegados.has(o.id) ? 0 : o.hijos.reduce((s, h) => s + ir(h), 0)); return cabezas.reduce((s, c) => s + ir(c), 0) }
  for (let n = Math.max(0, ...todos.map((x) => x.nivel)) - 1; n >= 2 && visibles() > CABEN; n--) {
    for (const x of todos) if (x.nivel === n && x.o.hijos.length) plegados.add(x.o.id)
  }
  return plegados
}

const estilo = (o: OrganoApi): Vinculo => (o.trazo === 'continua' ? 'jerarquica' : o.vinculo === 'jerarquica' ? 'aparte' : o.vinculo)

/** Lo que se traza en una vista. La jerárquica deja solo la línea de mando: ni órganos de consulta, ni control, ni adscritos. La
    funcional deja los adscritos a la interinstitucional. `notas`: lo que la vista escribe bajo cada nombre. */
export function paraTrazar(d: OrganigramaApi, vista: Vista, plegados: ReadonlySet<number>, notas?: ReadonlyMap<number, string[]>): Entidad {
  const mando = vista === 'jerarquica'
  const pasar = (o: OrganoApi): Organo => {
    const hijos = mando ? o.hijos.filter((h) => h.vinculo === 'jerarquica') : o.hijos, cerrado = plegados.has(o.id) && hijos.length > 0
    return {
      id: o.id, nombre: conSiglas(o), clase: o.clase, vinculo: estilo(o), banda: o.banda, dentro: o.dentro?.map((x) => x.nombre),
      notas: [...(notas?.get(o.id) ?? []), ...(o.ademas ?? []).map((a) => (a.vinculo === 'funcional' ? `En lo técnico: ${a.nombre}` : `También: ${a.nombre}`))],
      tambien: mando ? undefined : o.coordina?.map((id) => ({ id, tipo: 'coordinacion' as Vinculo })),
      hijos: cerrado ? [] : hijos.map(pasar),
      plegados: cerrado ? hijos.reduce((s, h) => s + 1 + (mando ? recorrer([h]).slice(1).filter((x) => x.o.vinculo === 'jerarquica').length : cuantos(h)), 0) : 0,
    }
  }
  return {
    cabezas: d.cabezas.map(pasar),
    entreCabezas: mando ? [] : d.entre.map((e) => ({ a: e.a, b: e.b, tipo: e.vinculo })),
    adscritos: mando || vista === 'funcional' ? [] : d.adscritos.map((a) => ({ id: a.id, nombre: conSiglas(a), clase: 'adscrito', vinculo: 'adscripcion', hijos: [] })),
  }
}
