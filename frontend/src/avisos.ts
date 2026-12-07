/**
 * CAMPANA DE AVISOS: la lógica pura (2026-10-19; Edison: «la notificación está muy abrumadora»).
 * El servidor manda un aviso por mensaje de chat («María …: oky doky», «…: JEJE», «…: ok»), y la
 * campana los listaba uno a uno con el nombre repetido y la fecha larga. Aquí se agrupan los
 * mensajes seguidos de la misma persona en el mismo canal en UNA entrada («Roxana · 3 mensajes ·
 * el último»), un recordatorio se parte en título y cuándo, y la hora se acorta («9:33 a. m.»,
 * «ayer», «18/10»). Puro; pruebas en `pruebas/avisos.test.ts`.
 *
 * POR SECCIONES (2026-11-25, Edison: «es abrumador y demasiada información»): lo no leído va junto por lo que es (recibidos
 * vencidos, tareas, agenda, mensajes…), con su cuenta y solo lo último a la vista; lo leído, recogido al pie. Cada aviso dice su
 * asunto sin repetir lo que ya dice la sección, en dos líneas (entero, al pasar por encima y al abrirlo), y debajo de qué documento.
 */

export interface AvisoBase {
  id: number
  tipo: string
  texto: string
  leida: boolean
  destino?: string
  creado_en: string | null
  documento?: string
}

export interface GrupoAvisos<A extends AvisoBase = AvisoBase> {
  /** El aviso que se abre (el más reciente del grupo). */
  cabeza: A
  /** Todos los del grupo, del más reciente al más viejo. */
  avisos: A[]
  /** Quién o qué: la persona del chat, el título del evento, o el texto entero. */
  titulo: string
  /** La segunda línea: el último mensaje, el cuándo del recordatorio, el documento. */
  detalle: string
  sinLeer: number
}

/** El canal de un aviso de chat (`chat:<canal>:<mensaje>`), o '' si no es de chat. */
export const canalDe = (destino?: string): string => {
  if (!destino?.startsWith('chat:')) return ''
  return destino.split(':')[1] ?? ''
}

/** «Nombre: texto» → [Nombre, texto]; sin dos puntos, [texto, '']. */
export function partirChat(texto: string): [string, string] {
  const i = texto.indexOf(': ')
  return i > 0 && i < 60 ? [texto.slice(0, i), texto.slice(i + 2)] : [texto, '']
}

/** «Recordatorio: 19/10 08:45 · Título · Lugar» → [Título, '19/10 08:45 · Lugar']. */
export function partirRecordatorio(texto: string): [string, string] | null {
  const m = /^Recordatorio:\s*(\S+\s+[^·]+?)\s*·\s*(.+)$/.exec(texto)
  if (!m) return null
  const partes = m[2].split(' · ')
  const titulo = partes.shift() ?? m[2]
  return [titulo, [m[1].trim(), ...partes].join(' · ')]
}

/** El asunto para leer de un vistazo: sin el «1.- » del comienzo, sin el paréntesis que quedó cortado al final, sin espacios de más. */
export const limpiarAsunto = (t: string): string => t.replace(/\s+/g, ' ').replace(/\s*\([^()]*$/, '').replace(/^\s*1\s*[.-]+\s*/, '').replace(/[»”]\.?$/, '').trim()

/** «Venció sin respuesta: «Solicitamos REUNIÓN.» (plazo 2026-11-24).» → su etiqueta, su asunto y lo que sigue. */
export function partirRegla(texto: string): { etiqueta: string; asunto: string; resto: string } | null {
  const m = /^([^:«]{3,60}?)(?: [^\s:«]*\d[^:«]*)?: «([\s\S]+)$/.exec(texto)
  if (!m) return null
  const fin = m[2].indexOf('»')
  const etiqueta = texto.slice(0, texto.indexOf(': «'))
  return fin < 0 ? { etiqueta, asunto: limpiarAsunto(m[2]), resto: '' } : { etiqueta, asunto: limpiarAsunto(m[2].slice(0, fin)), resto: m[2].slice(fin + 1).trim().replace(/\.$/, '') }
}

const plazoDe = (resto: string): string => { const m = /plazo (\d{4})-(\d{2})-(\d{2})/.exec(resto); return m ? `plazo ${m[3]}/${m[2]}` : '' }

/** Agrupa los avisos (ya ordenados del más reciente al más viejo). */
export function agruparAvisos<A extends AvisoBase>(avisos: readonly A[]): GrupoAvisos<A>[] {
  const grupos: GrupoAvisos<A>[] = []
  for (const a of avisos) {
    const canal = canalDe(a.destino)
    const [quien, ultimo] = a.tipo === 'chat' ? partirChat(a.texto) : ['', '']
    const previo = grupos[grupos.length - 1]
    if (a.tipo === 'chat' && canal && previo && previo.cabeza.tipo === 'chat' && canalDe(previo.cabeza.destino) === canal && previo.titulo === quien) {
      previo.avisos.push(a)
      previo.sinLeer += a.leida ? 0 : 1
      previo.detalle = `${previo.avisos.length} mensajes · ${partirChat(previo.cabeza.texto)[1]}`
      continue
    }
    let titulo = a.texto
    let detalle = a.documento ?? ''
    if (a.tipo === 'chat' && quien) {
      titulo = quien
      detalle = ultimo
    } else {
      const r = partirRecordatorio(a.texto)
      const plazo = /^Sin respuesta: venció el plazo \((\d{4}-\d{2}-\d{2})\) de «([\s\S]+)$/.exec(a.texto)
      const regla = r ? null : partirRegla(plazo ? `Venció sin respuesta: «${plazo[2].replace(/»\.?$/, '')}» (plazo ${plazo[1]}).` : a.texto)
      const tarea = /^(Venció|Vence) ([\d/]+(?: \d{1,2}:\d{2})?): ([\s\S]+)$/.exec(a.texto)
      if (r) [titulo, detalle] = r
      else if (tarea) { titulo = limpiarAsunto(tarea[3]); detalle = [`${tarea[1]} ${tarea[2]}`, detalle].filter(Boolean).join(' · ') }
      else if (regla) {
        titulo = regla.asunto || a.texto
        // «Recibido: Oficio N° 294-2026 — 1.- Denuncia…»: el asunto ya está arriba; queda de qué documento.
        const doc = detalle.replace(/^Recibido:\s*/, '').split(' — ')[0].trim()
        detalle = [/^(Venció sin respuesta|Nuevo recibido)$/.test(regla.etiqueta) ? '' : regla.etiqueta, doc, plazoDe(regla.resto) || regla.resto.replace(/\s*\([^)]*\)?$/, '')].filter(Boolean).join(' · ')
      }
    }
    // El documento o la tarea que ya dice el texto no se repite debajo («Venció 14/10: Firmas…» / «Tarea: Firmas…»).
    const nucleo = detalle.replace(/^(Tarea|Documento|Evento|Proyecto):\s*/, '')
    if (nucleo && titulo.includes(nucleo)) detalle = ''
    detalle = detalle.split(' · ').filter((x) => !titulo.includes(x.replace(/^(Tarea|Documento|Evento|Proyecto):\s*/, '')) || /^(Venció|Vence) /.test(x)).join(' · ')
    grupos.push({ cabeza: a, avisos: [a], titulo, detalle, sinLeer: a.leida ? 0 : 1 })
  }
  return grupos
}

export type ClaseAviso = 'recibidos-vencidos' | 'recibidos' | 'tareas' | 'agenda' | 'mensajes' | 'proyectos' | 'documentos' | 'yachay' | 'otros'
export const NOMBRE_CLASE: Record<ClaseAviso, string> = {
  'recibidos-vencidos': 'Recibidos sin respuesta', recibidos: 'Recibidos', tareas: 'Tareas', agenda: 'Agenda', mensajes: 'Mensajes',
  proyectos: 'Proyectos de ley', documentos: 'Documentos', yachay: 'Yachay', otros: 'Otros avisos',
}
/** De qué es un aviso. */
export function claseDe(a: AvisoBase & { documento_id?: number | null; proyecto_id?: number | null }): ClaseAviso {
  const d = a.destino ?? ''
  if (a.tipo === 'chat' || a.tipo === 'mencion' || d.startsWith('chat:')) return 'mensajes'
  if (d.startsWith('evento:') || a.tipo === 'recordatorio' || a.texto.startsWith('Recordatorio:')) return 'agenda'
  if (d.startsWith('entrada:')) return /^(Venció|Sin respuesta)/.test(a.texto) ? 'recibidos-vencidos' : 'recibidos'
  if (a.documento_id || d.startsWith('doc:')) return 'documentos'
  if (a.proyecto_id || d.startsWith('pl:')) return 'proyectos'
  if (d.startsWith('tarea:')) return 'tareas'
  if (d.startsWith('inteligencia:') || d.startsWith('norma:')) return 'yachay'
  return 'otros'
}

export interface SeccionAvisos<A extends AvisoBase = AvisoBase> { clase: ClaseAviso; grupos: GrupoAvisos<A>[]; sinLeer: number }
/** La misma cosa avisada varias veces (una tarea vencida se avisa cada día; un recibido, por la regla y por el plazo) es una sola
 *  línea, la del aviso más reciente; leerla los lee todos. Los mensajes, cada uno por su conversación. */
export function unaPorCosa<A extends AvisoBase>(grupos: readonly GrupoAvisos<A>[]): GrupoAvisos<A>[] {
  const vistos = new Map<string, GrupoAvisos<A>>()
  const salida: GrupoAvisos<A>[] = []
  for (const g of grupos) {
    const clave = g.cabeza.tipo === 'chat' || canalDe(g.cabeza.destino) ? '' : g.cabeza.destino ?? ''
    const previo = clave ? vistos.get(clave) : undefined
    if (previo) { previo.avisos.push(...g.avisos); previo.sinLeer += g.sinLeer; if (!previo.detalle) previo.detalle = g.detalle; continue }
    salida.push(g)
    if (clave) vistos.set(clave, g)
  }
  return salida
}
/** Lo no leído, por secciones (la del aviso más reciente, primero); lo leído, aparte. */
export function porSecciones<A extends AvisoBase & { documento_id?: number | null; proyecto_id?: number | null }>(avisos: readonly A[]): { secciones: SeccionAvisos<A>[]; leidos: GrupoAvisos<A>[] } {
  const porClase = new Map<ClaseAviso, A[]>()
  for (const a of avisos) if (!a.leida) porClase.set(claseDe(a), [...(porClase.get(claseDe(a)) ?? []), a])
  return {
    secciones: [...porClase].map(([clase, lista]) => ({ clase, grupos: unaPorCosa(agruparAvisos(lista)), sinLeer: lista.length })),
    leidos: unaPorCosa(agruparAvisos(avisos.filter((a) => a.leida))),
  }
}

/** La hora breve: hoy, la hora; ayer, «ayer»; antes, día/mes. */
export function horaBreve(iso: string | null, ahora = new Date()): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const mismoDia = (x: Date, y: Date) => x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate()
  if (mismoDia(d, ahora)) return d.toLocaleTimeString('es-PE', { hour: 'numeric', minute: '2-digit' })
  const ayer = new Date(ahora); ayer.setDate(ahora.getDate() - 1)
  if (mismoDia(d, ayer)) return 'ayer'
  return d.toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit' })
}
