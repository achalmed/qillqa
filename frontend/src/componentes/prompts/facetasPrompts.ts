/**
 * LOS FILTROS DEL GENERADOR DE PROMPTS con el panel común de Tiqsi (2026-11-10; fase 6 del plan de los filtros que aprobó
 * Edison). Puro: cada prompt del catálogo (`GET /api/pegar/catalogo`) como un registro del motor de facetas, las facetas que
 * tiene, la búsqueda por texto y la selección en la URL (`&f=`).
 *  - El prompt: la categoría, el módulo que lo aporta (el real de cada entrada, no tres opciones fijas), sobre qué trabaja,
 *    para qué tipos de documento y qué lleva en su contexto.
 *  - Su estado: el del frontmatter del prompt y si está en este equipo.
 *  - Para usted: los favoritos de la cuenta y, cuando se llega con un documento (`?tipo_documental=`, `?identificadores=`,
 *    `?perfil=`), los recomendados para él.
 *  - Los prompts del equipo (agregados desde la pantalla, tabla `prompts_propios`) tienen el módulo «Del equipo».
 * La búsqueda filtra ANTES que las facetas: así las cuentas de cada opción la tienen en cuenta.
 * Pruebas: pruebas/facetasPrompts.test.ts.
 */
import type { Faceta, Registro, Seleccion } from '@qillqa/tiqsi'

export interface EntradaPrompt {
  clave: string
  nombre: string
  categoria: string
  finalidad: string
  objeto: string
  formato: string
  variante: string
  prompt: string
  modulo: string
  version?: string
  estado?: string
  disponible?: boolean
  necesita?: string[]
  tipos_documentales?: string[]
  tambien?: string[]
  establece?: string[]
  ruta?: string
  fuente?: string
  perfiles?: string[]
  area?: string
  /** Un prompt del equipo: su id en `prompts_propios`, quién lo agregó y si quien mira puede cambiarlo. */
  propio_id?: number
  autor?: string
  puede_cambiar?: boolean
}
export interface CategoriaPrompts { clave: string; nombre: string; descripcion: string; entradas: EntradaPrompt[] }

export const MODULO: Record<string, string> = {
  entradas: 'Mesa de Partes', inteligencia: 'Yachay', documentos: 'Gestión documental', agenda: 'Agenda', tareas: 'Tareas',
  rendiciones: 'Rendición de cuentas', prensa: 'Prensa', proyectos: 'Proyectos de ley', semanas_sr: 'Semana de representación', chat: 'Chat',
  equipo: 'Del equipo',
}
/** Las pantallas donde se usa un prompt («Ir donde se usa»): la de cada módulo; un prompt del equipo elige una. */
export const DONDE: Record<string, string> = {
  entradas: '/recibidos', inteligencia: '/inteligencia/estudios', documentos: '/documentos', agenda: '/tareas?vista=agenda', tareas: '/tareas',
  rendiciones: '/rendicion', prensa: '/prensa?ver=noticias', proyectos: '/proyectos', semanas_sr: '/representacion',
}
export const PANTALLAS: { ruta: string; nombre: string }[] = Object.entries(DONDE).map(([m, ruta]) => ({ ruta, nombre: MODULO[m] }))

/** Lo que se escribe al agregar un prompt del equipo. */
export interface BorradorPrompt { categoria: string; nombre: string; finalidad: string; texto: string; ruta: string }
export const BORRADOR_VACIO: BorradorPrompt = { categoria: '', nombre: '', finalidad: '', texto: '', ruta: '' }
/** Lo que falta para poder guardarlo (vacío: está listo). */
export function faltaEnBorrador(b: BorradorPrompt): string[] {
  const falta: string[] = []
  if (!b.categoria) falta.push('la categoría')
  if (!b.nombre.trim()) falta.push('el nombre')
  if (!b.texto.trim()) falta.push('el texto del prompt')
  return falta
}
export const NECESITA: Record<string, string> = {
  ficha: 'la ficha', texto: 'el texto', caso: 'el caso', documentos_caso: 'los documentos del caso', anexos: 'los anexos',
  pedido_original: 'el pedido original', mef: 'la consulta del MEF', identificadores: 'los códigos', inteligencia: 'lo de Yachay',
  paquete: 'el paquete de la norma', relaciones: 'las normas relacionadas', cifras: 'las cifras', constitucion: 'la Constitución',
  biblioteca: 'la biblioteca', sentencias: 'las sentencias', proyectos: 'los proyectos de ley', reglas: 'las reglas', archivo: 'el archivo',
  antecedentes: 'los antecedentes', fotos: 'las fotos', documento: 'el documento', idea: 'la idea', notas: 'las notas',
}
export const OBJETO: Record<string, string> = {
  norma: 'Una norma', recibido: 'Un documento recibido', documento_acervo: 'Un documento del acervo', texto: 'Un texto',
  redaccion: 'Una redacción', proyecto: 'Un proyecto de ley', documento: 'Un documento enviado', fotos: 'Fotos', rendicion: 'Una rendición',
  tema: 'Un tema', actividad: 'Una actividad',
}
export const FAVORITO = 'Mis favoritos'
export const RECOMENDADO = 'Recomendados para este documento'
const LOS_DEMAS = 'Los demás'
export const EN_EQUIPO = 'En este equipo'
export const FUERA_DEL_EQUIPO = 'No está en este equipo'

const capital = (t: string) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t)
/** «informe_tecnico» → «Informe tecnico»: el tipo documental como se lee (la tipología no viaja con el catálogo). */
export const textoClave = (t: string) => capital(t.replace(/_/g, ' '))
export const plano = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

/** Las entradas que coinciden con lo buscado, sin tildes: en su nombre, su finalidad, su clave, sus tipos de documento y su
 *  área. Palabra por palabra (todas deben estar), así «pedido cui» encuentra «Pedido de información… de un CUI». */
export function buscar(entradas: EntradaPrompt[], q: string): EntradaPrompt[] {
  const palabras = plano(q).split(/\s+/).filter(Boolean)
  if (!palabras.length) return entradas
  return entradas.filter((e) => {
    const t = plano([e.nombre, e.finalidad, e.clave, e.area ?? '', ...(e.tipos_documentales ?? []).map(textoClave)].join(' '))
    return palabras.every((p) => t.includes(p))
  })
}

/** Un prompt como registro de las facetas: los valores con su rótulo (lo que se ve y lo que viaja en `&f=`). */
export function registroDePrompt(e: EntradaPrompt, nombreCategoria: Record<string, string>, favoritos: Set<string>, recomendadas: Set<string>): Registro {
  return {
    id: e.clave,
    categoria: nombreCategoria[e.categoria] ?? (e.categoria ? textoClave(e.categoria) : ''),
    modulo: MODULO[e.modulo] ?? (e.modulo ? textoClave(e.modulo) : ''),
    objeto: OBJETO[e.objeto] ?? (e.objeto ? textoClave(e.objeto) : ''),
    tipo_documental: (e.tipos_documentales ?? []).map(textoClave),
    necesita: (e.necesita ?? []).map((n) => capital(NECESITA[n] ?? n.replace(/_/g, ' '))),
    estado: e.estado ? textoClave(e.estado) : '',
    disponible: e.disponible === false ? FUERA_DEL_EQUIPO : EN_EQUIPO,
    favorito: favoritos.has(e.clave) ? FAVORITO : LOS_DEMAS,
    recomendado: recomendadas.has(e.clave) ? RECOMENDADO : LOS_DEMAS,
  }
}

/** Las facetas del catálogo. `ordenCategorias`: los nombres de las categorías en el orden del catálogo; `conRecomendadas`:
 *  si se llegó con un documento (sin él, la faceta no se ofrece: todo diría «Los demás»). */
export function facetasDePrompts(ordenCategorias: string[], conRecomendadas: boolean): Faceta[] {
  const f: Faceta[] = []
  if (conRecomendadas) f.push({ clave: 'recomendado', etiqueta: 'Recomendados', tipo: 'categoria', grupo: 'Para usted', orden: [RECOMENDADO, LOS_DEMAS] })
  f.push(
    { clave: 'favorito', etiqueta: 'Favoritos', tipo: 'categoria', grupo: 'Para usted', orden: [FAVORITO, LOS_DEMAS] },
    { clave: 'categoria', etiqueta: 'Categoría', tipo: 'categoria', grupo: 'El prompt', orden: ordenCategorias },
    { clave: 'modulo', etiqueta: 'Módulo', tipo: 'categoria', grupo: 'El prompt', orden: Object.values(MODULO) },
    { clave: 'objeto', etiqueta: 'Trabaja sobre', tipo: 'categoria', grupo: 'El prompt' },
    { clave: 'tipo_documental', etiqueta: 'Para documentos de', tipo: 'categoria', grupo: 'El prompt' },
    { clave: 'necesita', etiqueta: 'Lleva en su contexto', tipo: 'categoria', grupo: 'El prompt' },
    { clave: 'estado', etiqueta: 'Estado', tipo: 'categoria', grupo: 'Su estado' },
    { clave: 'disponible', etiqueta: 'Disponible', tipo: 'categoria', grupo: 'Su estado', orden: [EN_EQUIPO, FUERA_DEL_EQUIPO] },
  )
  return f
}

/** La selección en la URL (`&f=`) y de vuelta. Sin `f`, los enlaces de antes (`?categoria=`, `?modulo=`) se traducen a la
 *  selección, para que no se rompan; `otros` del módulo eran todos menos la Mesa de Partes y Yachay. */
export function seleccionAUrl(sel: Seleccion): string {
  return JSON.stringify(sel)
}
export function seleccionDeUrl(p: URLSearchParams, nombreCategoria: Record<string, string>): Seleccion {
  const f = p.get('f')
  if (f !== null) {
    try {
      const s = JSON.parse(f) as unknown
      return s && typeof s === 'object' && !Array.isArray(s) ? (s as Seleccion) : {}
    } catch {
      return {}
    }
  }
  const sel: Seleccion = {}
  const categoria = p.get('categoria')
  if (categoria) sel.categoria = { valores: [nombreCategoria[categoria] ?? textoClave(categoria)] }
  const modulo = p.get('modulo')
  if (modulo === 'otros') sel.modulo = { valores: Object.entries(MODULO).filter(([k]) => k !== 'entradas' && k !== 'inteligencia').map(([, v]) => v) }
  else if (modulo) sel.modulo = { valores: [MODULO[modulo] ?? textoClave(modulo)] }
  return sel
}

/** Lo que se ve, agrupado por categoría en el orden del catálogo (las categorías vacías no se muestran). */
export function agrupar(categorias: CategoriaPrompts[], ids: Set<string>): CategoriaPrompts[] {
  return categorias.map((c) => ({ ...c, entradas: c.entradas.filter((e) => ids.has(e.clave)) })).filter((c) => c.entradas.length)
}
