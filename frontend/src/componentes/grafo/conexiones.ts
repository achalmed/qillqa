/**
 * LAS CONEXIONES DE UNA FICHA DEL MAPA, AGRUPADAS (2026-12-08, Edison sobre la ficha del Gobierno Regional:
 * «me dice que son 72 conexiones, pero sería bien agrupar esas conexiones de manera sistemática, de modo que me
 * permita saber cuáles son doc enviados, doc recibidos y otros, y contabilidad exacta de doc respondido / por
 * responder, de ambas partes»).
 *
 * Dos cosas arreglan la lista plana:
 *   1. UN VÍNCULO POR NODO. El mismo oficio salía dos y tres veces, una por cada relación que lo unía al nodo
 *      («emitido por», «menciona»): el total no cuadraba con nada. Aquí las relaciones de un mismo nodo se juntan
 *      en una fila, así que la cuenta son documentos, no líneas.
 *   2. GRUPOS CON SU CUENTA. Lo que el despacho envió (con respuesta, sin respuesta, aún sin enviar), lo que
 *      recibió (respondido, por responder, de conocimiento), y lo demás por tipo de nodo, con los nombres de la
 *      leyenda del mapa (`TIPOS`), para no inventar vocabulario nuevo.
 *
 * Las dos direcciones las calcula el backend sobre el mismo grafo (servicios/grafo.py, `correspondencia` y
 * `atencion_de_recibidos`): aquí solo se reparte lo que llega en cada nodo. Puro: pruebas en
 * frontend/pruebas/conexionesMapa.test.ts.
 */
import { TIPOS, type Arista, type Nodo } from './estilo.ts'

/** Cada relación que une el nodo elegido con el otro nodo. */
export interface Vinculo {
  tipo: string
  etiqueta: string
  fiable: boolean
  sale: boolean
}

/** Un nodo vecino con todas sus relaciones juntas. */
export interface Conexion {
  nodo: Nodo
  vinculos: Vinculo[]
  sentido: 'sale' | 'entra' | 'ambos'
}

export interface GrupoConexiones {
  clave: string
  titulo: string
  /** Lo que hay que saber del grupo sin abrirlo: «el más antiguo, hace 120 días». */
  nota: string
  items: Conexion[]
}

/** Lo que la ficha del mapa tiene de cada vecino antes de agrupar. */
export interface Cruda {
  otro: Nodo
  arista: Arista
  sale: boolean
}

const NOMBRE_TIPO = new Map(TIPOS.map((t) => [t.tipo as string, t.nombre]))
const ORDEN_TIPO = new Map(TIPOS.map((t, i) => [t.tipo as string, i]))

// Los grupos propios de la correspondencia, en el orden en que importan: primero lo que espera a alguien.
const GRUPOS: { clave: string; titulo: string }[] = [
  { clave: 'enviados-pendientes', titulo: 'Enviados sin respuesta' },
  { clave: 'enviados-respondidos', titulo: 'Enviados con respuesta' },
  { clave: 'enviados-tramite', titulo: 'Dirigidos, aún sin enviar' },
  { clave: 'copias', titulo: 'Enviados con copia' },
  { clave: 'recibidos-pendientes', titulo: 'Recibidos por responder' },
  { clave: 'recibidos', titulo: 'Recibidos' },
  { clave: 'recibidos-respondidos', titulo: 'Recibidos respondidos' },
  { clave: 'recibidos-conocimiento', titulo: 'Recibidos de conocimiento' },
  { clave: 'respuestas', titulo: 'Respuestas' },
  { clave: 'menciones', titulo: 'Menciones' },
]
const ORDEN_GRUPO = new Map(GRUPOS.map((g, i) => [g.clave, i]))
const TITULO_GRUPO = new Map(GRUPOS.map((g) => [g.clave, g.titulo]))

const esDirectorio = (n: Nodo) => n.tipo === 'institucion' || n.tipo === 'persona'

/** A qué grupo va un vecino, visto desde el nodo elegido. */
export function grupoDe(centro: Nodo, c: Conexion): string {
  const tipos = new Set(c.vinculos.map((v) => v.tipo))
  // Lo que ESA institución o persona emitió. Distinguirlo importa: en la ficha del Gobierno Regional, 10 recibidos
  // los mandó él y 35 son de otras entidades cuyo texto lo menciona (2026-12-08, visto en producción). Contar esos
  // 35 como suyos metía correspondencia ajena en su cuenta y la cabecera decía otra cifra que los grupos.
  const suyo = tipos.has('emitido_por') || tipos.has('remitente')
  const soloCita = [...tipos].every((t) => t === 'menciona' || t === 'cita' || t === 'referencia' || t === 'referencia_normativa')
  if (esDirectorio(centro)) {
    if (c.nodo.tipo === 'entrada' && suyo) {
      const r = c.nodo.respuesta
      // Sin el dato (un recibido archivado, o la API todavía sin reiniciar tras publicar) no se afirma que esté
      // pendiente: va al grupo llano. Decir «por responder» de lo que no se sabe es peor que no decirlo.
      if (!r) return 'recibidos'
      if (r.respondido) return 'recibidos-respondidos'
      if (r.requiere === false) return 'recibidos-conocimiento'
      return 'recibidos-pendientes'
    }
    if (c.nodo.tipo === 'documento') {
      if (tipos.has('destinatario')) {
        const r = c.nodo.respuesta
        if (!r) return 'enviados-tramite'
        return r.respondido ? 'enviados-respondidos' : 'enviados-pendientes'
      }
      if (tipos.has('copia')) return 'copias'
    }
    // Lo que solo lo nombra —un oficio ajeno, un recibido de otra entidad— no es correspondencia suya.
    if (soloCita) return 'menciones'
  }
  if (tipos.has('responde') || tipos.has('respondido')) return 'respuestas'
  return `tipo:${c.nodo.tipo}`
}

const dias = (n: number) => (n === 1 ? '1 día' : `${n} días`)

/** La nota del grupo: lo que se vería al abrirlo, dicho en una línea. */
function notaDe(clave: string, items: Conexion[]): string {
  const esperas = items.map((c) => c.nodo.respuesta?.espera).filter((e): e is number => typeof e === 'number')
  const plazos = items.map((c) => c.nodo.respuesta?.dias).filter((d): d is number => typeof d === 'number')
  if ((clave === 'enviados-pendientes' || clave === 'recibidos-pendientes') && esperas.length) {
    return `el más antiguo, hace ${dias(Math.max(...esperas))}`
  }
  if ((clave === 'enviados-respondidos' || clave === 'recibidos-respondidos') && plazos.length) {
    return `${dias(Math.round(plazos.reduce((a, b) => a + b, 0) / plazos.length))} en promedio`
  }
  return ''
}

/** Lo que espera más arriba; a igualdad, lo más reciente. */
function ordenar(clave: string, items: Conexion[]): Conexion[] {
  const pendiente = clave.endsWith('-pendientes')
  return [...items].sort((p, q) => {
    if (pendiente) {
      const a = p.nodo.respuesta?.espera ?? -1
      const b = q.nodo.respuesta?.espera ?? -1
      if (a !== b) return b - a
    }
    const fa = p.nodo.fecha ?? ''
    const fb = q.nodo.fecha ?? ''
    if (fa !== fb) return fb.localeCompare(fa)
    return p.nodo.etiqueta.localeCompare(q.nodo.etiqueta)
  })
}

/** Un vínculo por nodo vecino: las relaciones repetidas se juntan en vez de contarse dos veces. */
export function unirPorNodo(crudas: Cruda[]): Conexion[] {
  const por = new Map<string, Conexion>()
  for (const { otro, arista, sale } of crudas) {
    if (!otro) continue
    const v: Vinculo = { tipo: arista.tipo, etiqueta: arista.etiqueta, fiable: arista.fiable, sale }
    const ya = por.get(otro.id)
    if (!ya) {
      por.set(otro.id, { nodo: otro, vinculos: [v], sentido: sale ? 'sale' : 'entra' })
      continue
    }
    if (!ya.vinculos.some((x) => x.tipo === v.tipo && x.sale === v.sale)) ya.vinculos.push(v)
    if ((ya.sentido === 'sale') !== sale) ya.sentido = 'ambos'
  }
  return [...por.values()]
}

/** El grupo ya dice la relación («Enviados sin respuesta» son los dirigidos a él): repetirla en cada fila solo
 * gasta la línea, que se necesita para el asunto. */
export function relacionImplicita(clave: string): boolean {
  return clave.startsWith('enviados-') || clave === 'copias' || clave.startsWith('recibidos')
}

/** Nada de lo que une a estos dos nodos está guardado: sale del texto (destinatario, copia, referencia). */
export function esInferida(c: Conexion): boolean {
  return c.vinculos.every((v) => !v.fiable)
}

/** Cómo se lee una fila: «dirigido a · menciona», sin repetir y marcando lo inferido. */
export function textoVinculos(c: Conexion): string {
  const etiquetas = [...new Set(c.vinculos.map((v) => v.etiqueta).filter(Boolean))]
  return etiquetas.join(' · ') + (esInferida(c) && etiquetas.length ? ' · inferida' : '')
}

/** Los grupos de la ficha, con su cuenta, en orden. */
export function agruparConexiones(centro: Nodo, crudas: Cruda[]): GrupoConexiones[] {
  const por = new Map<string, Conexion[]>()
  for (const c of unirPorNodo(crudas)) {
    const clave = grupoDe(centro, c)
    if (!por.has(clave)) por.set(clave, [])
    por.get(clave)!.push(c)
  }
  const peso = (clave: string) =>
    ORDEN_GRUPO.has(clave)
      ? ORDEN_GRUPO.get(clave)!
      : GRUPOS.length + (ORDEN_TIPO.get(clave.replace('tipo:', '')) ?? TIPOS.length)
  return [...por.entries()]
    .sort(([a], [b]) => peso(a) - peso(b) || a.localeCompare(b))
    .map(([clave, items]) => ({
      clave,
      titulo: TITULO_GRUPO.get(clave) ?? NOMBRE_TIPO.get(clave.replace('tipo:', '')) ?? 'Otras conexiones',
      nota: notaDe(clave, items),
      items: ordenar(clave, items),
    }))
}
