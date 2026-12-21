/**
 * COMPARTIR DESDE OTRA APLICACIÓN: la parte PURA (sin dependencias; la prueba `pruebas/compartido.test.ts` la carga con
 * `node --test`). Qué llegó (fotos, videos, PDF, Word, un enlace, un texto) y a qué destinos de Qillqa puede ir, en el
 * orden en que se ofrecen. Lo que lee IndexedDB y habla con la API está en `compartir.ts`; la pantalla, en
 * `paginas/Compartir.tsx`; el que lo recibe de Android, `public/sw.js` §3.
 */

export type Clase = 'imagen' | 'video' | 'pdf' | 'word' | 'otro'

export interface ArchivoCompartido {
  nombre: string
  tipo: string
  tamano: number
  contenido: Blob
}

export interface Envio {
  id: string
  recibido: number
  titulo: string
  texto: string
  url: string
  archivos: ArchivoCompartido[]
}

const EXTENSION: Record<string, Clase> = {
  jpg: 'imagen', jpeg: 'imagen', png: 'imagen', webp: 'imagen', heic: 'imagen', heif: 'imagen', gif: 'imagen', avif: 'imagen', dng: 'imagen',
  mp4: 'video', mov: 'video', m4v: 'video', '3gp': 'video', webm: 'video', mkv: 'video',
  pdf: 'pdf',
  doc: 'word', docx: 'word',
}

/** La clase de un archivo por su tipo y, si el tipo no dice nada (Android a veces manda `application/octet-stream`), por su extensión. */
export function claseDe(nombre: string, tipo: string): Clase {
  const t = (tipo || '').toLowerCase()
  if (t.startsWith('image/')) return 'imagen'
  if (t.startsWith('video/')) return 'video'
  if (t === 'application/pdf') return 'pdf'
  if (t === 'application/msword' || t === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') return 'word'
  const ext = (/\.([a-z0-9]+)$/i.exec(nombre || '')?.[1] ?? '').toLowerCase()
  return EXTENSION[ext] ?? 'otro'
}

/** ¿Va a la Mediateca? (fotos y videos). */
export const esMedio = (a: Pick<ArchivoCompartido, 'nombre' | 'tipo'>) => ['imagen', 'video'].includes(claseDe(a.nombre, a.tipo))
/** ¿Es un documento? (PDF o Word). */
export const esDocumento = (a: Pick<ArchivoCompartido, 'nombre' | 'tipo'>) => ['pdf', 'word'].includes(claseDe(a.nombre, a.tipo))

const RE_ENLACE = /\bhttps?:\/\/[^\s<>"']+/i

/**
 * El enlace del envío: el campo `url` si llegó; si no, el primero que haya en el texto (WhatsApp, Telegram y el propio
 * Chrome en Android lo mandan DENTRO del texto, con el título delante). Sin el signo final de una oración.
 */
export function enlaceDe(envio: Pick<Envio, 'url' | 'texto'>): string {
  const directo = (envio.url || '').trim()
  if (/^https?:\/\//i.test(directo)) return directo
  const m = RE_ENLACE.exec(envio.texto || '')
  return m ? m[0].replace(/[.,;:!?)\]]+$/, '') : ''
}

/** El texto sin el enlace (lo que queda es la nota que acompaña). */
export function textoSinEnlace(envio: Pick<Envio, 'url' | 'texto'>): string {
  const enlace = enlaceDe(envio)
  const texto = (envio.texto || '').trim()
  return (enlace ? texto.replace(enlace, '') : texto).replace(/\s+/g, ' ').replace(/\s+([.,;:!?])/g, '$1').trim()
}

/** Un título razonable para una tarea o una nota: el título compartido, la primera línea del texto o el enlace. */
export function tituloSugerido(envio: Pick<Envio, 'titulo' | 'texto' | 'url'>, tope = 120): string {
  const primera = textoSinEnlace(envio).split(/(?<=[.!?])\s/)[0] ?? ''
  const base = (envio.titulo || '').trim() || primera || enlaceDe(envio)
  return base.length > tope ? `${base.slice(0, tope - 1).trimEnd()}…` : base
}

export type IdDestino = 'mediateca' | 'recibidos' | 'documentos' | 'tarea'

export interface Destino {
  id: IdDestino
  /** El módulo de Qillqa que lo recibe (para su ícono y para saber si la cuenta lo ve). */
  modulo: string
  titulo: string
  descripcion: string
  /** Qué irá, en palabras («3 fotos y 1 video»). */
  lleva: string
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

/** «3 fotos y 1 video», «1 PDF y 2 Word». */
export function cuantos(archivos: Pick<ArchivoCompartido, 'nombre' | 'tipo'>[]): string {
  const c: Record<Clase, number> = { imagen: 0, video: 0, pdf: 0, word: 0, otro: 0 }
  for (const a of archivos) c[claseDe(a.nombre, a.tipo)]++
  const partes = [
    c.imagen && plural(c.imagen, 'foto', 'fotos'),
    c.video && plural(c.video, 'video', 'videos'),
    c.pdf && plural(c.pdf, 'PDF', 'PDF'),
    c.word && plural(c.word, 'Word', 'Word'),
    c.otro && plural(c.otro, 'archivo', 'archivos'),
  ].filter(Boolean) as string[]
  return partes.length <= 1 ? (partes[0] ?? '') : `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}`
}

/**
 * Los destinos posibles, en el orden en que se ofrecen: primero lo que más se comparte desde el celular (fotos a la
 * Mediateca), luego los documentos (un oficio que llegó por WhatsApp va a la Mesa de Partes)
 * y al final el enlace o el texto (como tarea). Un envío mezclado ofrece cada destino con SOLO lo
 * suyo. `visibles` filtra por los módulos que la cuenta ve (sin él, todos).
 */
export function destinosPara(envio: Pick<Envio, 'archivos' | 'url' | 'texto' | 'titulo'>, visibles?: (modulo: string) => boolean): Destino[] {
  const medios = envio.archivos.filter(esMedio)
  const documentos = envio.archivos.filter(esDocumento)
  const enlace = enlaceDe(envio)
  const texto = textoSinEnlace(envio)
  const salida: Destino[] = []
  if (medios.length)
    salida.push({ id: 'mediateca', modulo: 'fototeca', titulo: 'Mediateca', descripcion: 'El original, sin duplicar lo que ya tiene', lleva: cuantos(medios) })
  if (documentos.length) {
    salida.push({ id: 'recibidos', modulo: 'recibidos', titulo: 'Mesa de Partes', descripcion: 'Se revisa su ficha y se registra como recibido', lleva: cuantos(documentos) })
    // Gestión documental (incorporar un PDF con su número, importar un Word) espera su puerta: docs/decisiones.md
    // §Compartir desde el celular.
  }
  // Yachay (guardar el enlace en el acervo) espera su puerta: docs/decisiones.md §Compartir desde el celular.
  if (enlace || texto)
    salida.push({ id: 'tarea', modulo: 'tareas', titulo: 'Tarea', descripcion: 'Una tarea nueva, con lo compartido en su nota', lleva: enlace ? 'el enlace' : 'el texto' })
  return visibles ? salida.filter((d) => visibles(d.modulo)) : salida
}

/** Lo que queda por entregar tras mandar a un destino: la Mediateca se lleva los medios; la Mesa de Partes, los documentos; la tarea, el enlace y el texto. */
export function restante<E extends Pick<Envio, 'archivos' | 'url' | 'texto'>>(envio: E, entregado: IdDestino): E {
  if (entregado === 'mediateca') return { ...envio, archivos: envio.archivos.filter((a) => !esMedio(a)) }
  if (entregado === 'recibidos') return { ...envio, archivos: envio.archivos.filter((a) => !esDocumento(a)) }
  return { ...envio, url: '', texto: '' }
}

/** El tamaño legible: «840 kB», «12,4 MB». */
export function tamanoLegible(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} kB`
  const mb = bytes / (1024 * 1024)
  return `${(mb < 100 ? mb.toFixed(1) : Math.round(mb).toString()).replace('.', ',')} MB`
}
