/**
 * «Recientes» de Prensa (2026-11-21, Edison: «quiero una sección de recientes aquí»): lo último trabajado en los tres
 * editores, mezclado y de lo más nuevo a lo más viejo. Los datos vienen de `GET <editor>/api/recientes` (Ruray), que
 * da las ediciones del editor de piezas sin sus objetos y los proyectos guardados de fotos, de formatos y marcos y de
 * video. Aquí solo la lógica (probada en pruebas/recientesPrensa.test.ts); la pantalla es componentes/RecientesPrensa.
 */

export interface EdicionReciente {
  id: string
  nombre: string
  /** Milisegundos: la mayor de `mod` y `fecha` de la edición. */
  fecha: number
  paginas: number
  w?: number | null
  h?: number | null
  favorito?: boolean
  /** Ruta relativa al editor de piezas (`edicion-mini/<id>.jpg?v=…`) o vacía si aún no tiene miniatura. */
  mini: string
}

export interface ProyectoReciente {
  nombre: string
  fecha: number
}

export interface DatosRecientes {
  ediciones: EdicionReciente[]
  fotos: ProyectoReciente[]
  medios: ProyectoReciente[]
  videos: ProyectoReciente[]
}

export type TipoReciente = 'pieza' | 'foto' | 'medio' | 'video'

export interface Reciente {
  clave: string
  tipo: TipoReciente
  nombre: string
  fecha: number
  /** URL absoluta de la miniatura, si la hay. */
  mini?: string
  /** Una línea: tamaño y páginas de una pieza. */
  detalle: string
  /** Dónde se abre (la ruta de Prensa con su editor). */
  ruta: string
}

/** El prefijo del editor de piezas: sus miniaturas se piden bajo su cookie. */
export const PREFIJO_PIEZAS = '/api/piezas/editor/'

export const NOMBRE_TIPO: Record<TipoReciente, string> = {
  pieza: 'Pieza', foto: 'Foto', medio: 'Formato y marco', video: 'Video',
}

/** La ruta de Prensa que abre cada cosa en su editor. */
export function rutaDe(tipo: TipoReciente, id: string): string {
  const v = encodeURIComponent(id)
  if (tipo === 'pieza') return `/prensa?edicion=${v}`
  if (tipo === 'foto') return `/prensa?vista=foto&proyecto=${v}`
  if (tipo === 'medio') return `/prensa?vista=media&proyecto=${v}`
  return `/prensa?vista=video&proyecto=${v}`
}

/** «video-entrevista-alcalde» → «entrevista alcalde»: el nombre del archivo, legible. */
export function nombreProyecto(nombre: string, tipo: TipoReciente): string {
  const sin = tipo === 'video' ? nombre.replace(/^video-/, '') : nombre
  return sin.replace(/[-_]+/g, ' ').trim() || nombre
}

/** Todo junto, de lo más nuevo a lo más viejo; `tipo` deja solo uno. */
export function recientes(d: DatosRecientes, tipo?: TipoReciente | null): Reciente[] {
  const lista: Reciente[] = [
    ...d.ediciones.map((e): Reciente => ({
      clave: `pieza:${e.id}`, tipo: 'pieza', nombre: e.nombre, fecha: e.fecha,
      mini: e.mini ? PREFIJO_PIEZAS + e.mini : undefined,
      detalle: [e.w && e.h ? `${e.w} × ${e.h}` : '', e.paginas > 1 ? `${e.paginas} páginas` : ''].filter(Boolean).join(' · '),
      ruta: rutaDe('pieza', e.id),
    })),
    ...(['foto', 'medio', 'video'] as const).flatMap((t) =>
      (t === 'foto' ? d.fotos : t === 'medio' ? d.medios : d.videos).map((p): Reciente => ({
        clave: `${t}:${p.nombre}`, tipo: t, nombre: nombreProyecto(p.nombre, t), fecha: p.fecha, detalle: '',
        ruta: rutaDe(t, p.nombre),
      }))),
  ]
  return lista.filter((r) => !tipo || r.tipo === tipo).sort((a, b) => b.fecha - a.fecha)
}
