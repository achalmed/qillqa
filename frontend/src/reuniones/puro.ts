/**
 * GRABAR UNA REUNIÓN: lo puro (2026-12-21, Fase 13, M1 paso 6; pruebas/reuniones.test.ts). El recorrido completo está
 * contado en grabadora.ts; el del servidor, en backend/app/servicios/reuniones.py.
 */

/** Lo que dura un trozo: lo más que se pierde si el servidor nunca recibe uno. */
export const TROZO_MS = 60_000
/** Cada cuánto el grabador entrega lo grabado para guardarlo en el equipo: lo más que cuesta cerrar la pestaña de golpe. */
export const REBANADA_MS = 3000

/** Lo que se lee en voz alta antes de grabar. Queda guardado con la reunión. Es la de `servicios/reuniones.py` (FRASE_AVISO),
 *  copiada aquí para poder grabar sin señal: `backend/tests/test_reuniones.py` comprueba que digan lo mismo. */
export const FRASE_AVISO = 'Vamos a grabar esta reunión para transcribirla. El audio se queda en la computadora de la entidad y se borra a los 30 días. ¿Están de acuerdo?'

export interface Grabacion {
  clave: string
  /** Quién grabó, en este equipo: la cola de una cuenta no se sube con la sesión de otra. */
  cuenta: string
  titulo: string
  inicio_en: string
  aviso_confirmado_en: string
  aviso_texto: string
  /** `abierta`: se está grabando, o se cortó sin terminar. `terminada`: falta enviarla. */
  estado: 'abierta' | 'terminada'
  /** El número que sigue al último trozo cerrado, y cuánto audio hay hasta ahora. */
  siguiente: number
  duracion_ms: number
  /** Los ratos en que el teléfono detuvo la pestaña: lo dicho entonces puede faltar. */
  cortes: Corte[]
  /** La última vez que se guardó algo: si la pestaña muere, desde ahí falta. */
  visto_en?: string
  /** Los momentos que se marcaron mientras se grababa. */
  marcas?: Marca[]
}

/** Un rato que no se grabó: su hora de reloj y en qué punto de lo grabado cae. */
export interface Corte { desde: string; hasta: string; en_ms: number }

export interface Rebanada { clave: string; n: number; i: number; desde_ms: number; hasta_ms: number; tipo: string; blob: Blob; cuando?: string }

export interface Trozo {
  clave: string
  n: number
  desde_ms: number
  duracion_ms: number
  tipo: string
  blob: Blob
  /** El servidor lo rechazó sin remedio: se queda en el equipo y no se insiste. */
  rechazado?: string
}

/** El mejor formato que ofrece el navegador: webm con Opus (Chrome, Firefox) o mp4 (Safari). Vacío: el suyo. */
export function formatoDe(admite: (mime: string) => boolean): string {
  return ['audio/webm;codecs=opus', 'audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus'].find(admite) ?? ''
}

/** Une en un trozo las rebanadas que quedaron de uno que no llegó a cerrarse (la pestaña murió). En orden y sin repetir;
 *  si falta una en medio, hasta ahí: detrás de un hueco el contenedor ya no se lee. */
export function trozoDeRebanadas(rebanadas: Rebanada[]): Trozo | null {
  const orden = [...rebanadas].sort((a, b) => a.i - b.i).filter((r, k, l) => k === 0 || r.i !== l[k - 1].i)
  const seguidas = orden.filter((r, k) => r.i === k)
  if (!seguidas.length) return null
  const { clave, n, desde_ms, tipo } = seguidas[0]
  const hasta = seguidas[seguidas.length - 1].hasta_ms
  return { clave, n, desde_ms, duracion_ms: Math.max(0, hasta - desde_ms), tipo, blob: new Blob(seguidas.map((r) => r.blob), { type: tipo.split(';')[0] }) }
}

/** Qué hacer con lo que contestó el servidor a un envío. */
export type Salida = 'listo' | 'esperar' | 'sin_sesion' | 'borrada' | 'rechazado' | 'detener'
export function salidaDe(estado: number, esTrozo = false): Salida {
  if (estado >= 200 && estado < 300) return 'listo'
  if (estado === 401 || estado === 428) return 'sin_sesion'
  if (estado === 403 || estado === 404) return 'detener'   // el módulo apagado, o la reunión de otra cuenta
  if (estado === 410) return 'borrada'
  if (estado === 409 || estado === 413 || estado === 415) return 'rechazado'
  if (estado === 422 && !esTrozo) return 'detener'
  return 'esperar'   // sin red (0), 5xx, 408, 429 y el 422 de un trozo que llegó cortado: se manda otra vez
}

/** Cuánto esperar antes del intento `k` (desde 0): 2, 4, 8… hasta 60 s. */
export const esperaDe = (k: number): number => Math.min(60_000, 2000 * 2 ** Math.max(0, k))

/** ¿El teléfono detuvo la pestaña? Las rebanadas llegan cada 3 s: más de 12 sin ninguna es que no estaba escuchando. */
/** La reunión que se retoma, con el rato que pasó cerrada anotado como corte. */
export function alRetomar(g: Grabacion, ahora: Date): Grabacion {
  if (!g.visto_en || !huboCorte(Date.parse(g.visto_en), ahora.getTime())) return g
  return { ...g, cortes: [...g.cortes, { desde: g.visto_en, hasta: ahora.toISOString(), en_ms: Math.round(g.duracion_ms) }] }
}

export const huboCorte = (anteriorMs: number, ahoraMs: number): boolean => ahoraMs - anteriorMs > REBANADA_MS * 4

/** «1:02:03» o «04:05», para el reloj y las marcas de la transcripción. */
export function reloj(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const dos = (x: number) => String(x).padStart(2, '0')
  const h = Math.floor(s / 3600)
  return h ? `${h}:${dos(Math.floor(s / 60) % 60)}:${dos(s % 60)}` : `${dos(Math.floor(s / 60))}:${dos(s % 60)}`
}

/** «45 min», «1 h 5 min»: la duración para leer. */
export function duracionLarga(ms: number): string {
  const min = Math.round(ms / 60_000)
  if (min < 1) return 'menos de un minuto'
  const h = Math.floor(min / 60)
  return h ? `${h} h${min % 60 ? ` ${min % 60} min` : ''}` : `${min} min`
}

/** Los minutos que faltan, en palabras: «el minuto 4», «los minutos 4 a 6 y 9». Un trozo es un minuto. */
export function minutosFaltantes(ns: number[]): string {
  const orden = [...new Set(ns)].sort((a, b) => a - b)
  const tramos: [number, number][] = []
  for (const n of orden) {
    const u = tramos[tramos.length - 1]
    if (u && n === u[1] + 1) u[1] = n
    else tramos.push([n, n])
  }
  const partes = tramos.map(([a, b]) => (a === b ? `${a}` : `${a} a ${b}`))
  const lista = partes.length > 1 ? `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}` : partes[0] ?? ''
  return `${orden.length === 1 ? 'el minuto' : 'los minutos'} ${lista}`
}

export interface Segmento { d: number; h: number; t: string }

/** Los segmentos sueltos de Whisper, en párrafos que se leen: uno nuevo tras un silencio o al pasar de 45 segundos
 *  con la frase terminada. */
export function parrafos(segmentos: Segmento[]): Segmento[] {
  const salida: Segmento[] = []
  for (const s of segmentos) {
    const p = salida[salida.length - 1]
    if (p && s.d - p.h < 2.5 && !(s.d - p.d > 45 && /[.?!…]["”’»]?$/.test(p.t)) && s.d - p.d < 90) {
      p.t += ` ${s.t}`
      p.h = s.h
    } else salida.push({ ...s })
  }
  return salida
}

/** El título que se propone: «Reunión del 21 de diciembre, 10:30». */
export const tituloPropuesto = (d: Date): string =>
  `Reunión del ${d.toLocaleDateString('es-PE', { day: 'numeric', month: 'long' })}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

/** Por qué no se pudo abrir el micrófono, en palabras. */
export function motivoMicrofono(nombre: string, segura: boolean): string {
  if (!segura) return 'El micrófono solo funciona en la dirección segura de Qillqa (https).'
  if (nombre === 'NotAllowedError' || nombre === 'SecurityError') return 'Permita el micrófono para Qillqa en el navegador y vuelva a intentarlo.'
  if (nombre === 'NotFoundError' || nombre === 'OverconstrainedError') return 'No se encontró un micrófono en este equipo.'
  if (nombre === 'NotReadableError') return 'Otra aplicación está usando el micrófono (una llamada, por ejemplo).'
  return 'No se pudo abrir el micrófono.'
}

// --- subir un audio ya grabado, descargar el texto y corregirlo (2026-12-24) ---------------------------------------

/** Lo que el servidor recibe (`DE_ARCHIVO` de backend/app/servicios/reuniones_union.py; una prueba los compara). */
export const EXTENSIONES_AUDIO = ['3gp', 'aac', 'amr', 'flac', 'm4a', 'mkv', 'mov', 'mp3', 'mp4', 'oga', 'ogg', 'opus', 'wav', 'webm', 'wma']
export const TOPE_ARCHIVO = 1024 ** 3

export const extensionDe = (nombre: string): string => (nombre.includes('.') ? nombre.split('.').pop()!.toLowerCase() : '')

/** Por qué ese archivo no se puede subir, en palabras; vacío si se puede. */
export function reparoDeArchivo(nombre: string, bytes: number): string {
  if (!EXTENSIONES_AUDIO.includes(extensionDe(nombre))) return 'Ese archivo no es un audio ni un video que Qillqa sepa leer.'
  if (bytes > TOPE_ARCHIVO) return 'El archivo pasa de 1 GB.'
  if (!bytes) return 'El archivo está vacío.'
  return ''
}

/** El título que se propone para un archivo: su nombre, sin la extensión ni los guiones de relleno. */
export const tituloDeArchivo = (nombre: string): string => nombre.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim()

/** La fecha de un archivo, para el campo de fecha y hora del navegador («2026-12-24T10:30», hora local). */
export function paraCampoFecha(d: Date): string {
  const dos = (x: number) => String(x).padStart(2, '0')
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}T${dos(d.getHours())}:${dos(d.getMinutes())}`
}

/** El texto para guardar en un archivo: cada párrafo con su minuto. */
export const comoTexto = (titulo: string, datos: string, ps: Segmento[], marcas: { en_ms: number; nota: string }[] = []): string =>
  `${titulo}\n${datos}\n\n${marcas.length ? `Momentos marcados\n${marcas.map((m) => `[${reloj(m.en_ms)}] ${m.nota || 'Momento marcado'}`).join('\n')}\n\n` : ''}${ps.map((p) => `[${reloj(p.d * 1000)}] ${p.t}`).join('\n\n')}\n`

const marcaSrt = (s: number): string => {
  const ms = Math.max(0, Math.round(s * 1000))
  const dos = (x: number) => String(x).padStart(2, '0')
  return `${dos(Math.floor(ms / 3_600_000))}:${dos(Math.floor(ms / 60_000) % 60)}:${dos(Math.floor(ms / 1000) % 60)},${String(ms % 1000).padStart(3, '0')}`
}

/** Los segmentos como subtítulos SRT, para ponerlos sobre un video de la reunión. */
export const comoSrt = (segmentos: Segmento[]): string =>
  segmentos.map((s, i) => `${i + 1}\n${marcaSrt(s.d)} --> ${marcaSrt(Math.max(s.h, s.d + 0.5))}\n${s.t}\n`).join('\n')

/** Lo que se guarda al corregir: cada párrafo queda como un solo segmento con su minuto; uno que se vació se va. */
export const corregidos = (ps: Segmento[], textos: string[]): Segmento[] =>
  ps.map((p, i) => ({ d: p.d, h: p.h, t: (textos[i] ?? p.t).replace(/\s+/g, ' ').trim() })).filter((p) => p.t)

/** Un nombre de archivo sin lo que un disco no acepta. */
export const nombreDeArchivo = (titulo: string): string => titulo.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'reunion'

// --- el micrófono que se elige, los momentos marcados y la grabación vista desde otro equipo (2026-12-24) ------------

export interface Marca { en_ms: number; nota: string }

/** Un momento más, en orden; dos toques en el mismo segundo son uno. */
export function conMarca(marcas: Marca[], en_ms: number, nota = ''): Marca[] {
  const en = Math.max(0, Math.round(en_ms))
  if (marcas.some((m) => Math.abs(m.en_ms - en) < 1000)) return marcas
  return [...marcas, { en_ms: en, nota: nota.replace(/\s+/g, ' ').trim().slice(0, 200) }].sort((a, b) => a.en_ms - b.en_ms)
}

/** Con qué se graba: `microfono` vacío es el predeterminado del equipo; `sala`, un micrófono externo o de mesa. */
export interface AjustesMicrofono { microfono: string; sala: boolean }

export function leerAjustes(guardado: string | null): AjustesMicrofono {
  try {
    const a = JSON.parse(guardado ?? '') as Partial<AjustesMicrofono>
    return { microfono: typeof a.microfono === 'string' ? a.microfono : '', sala: a.sala === true }
  } catch { return { microfono: '', sala: false } }
}

/** Lo que se le pide al navegador. Con el micrófono del equipo, sus filtros de voz (eco, ruido, ganancia automática) ayudan;
 *  con uno externo de buena ganancia estorban: recortan a quien habla lejos y bombean el ruido de la sala. `ideal` y no
 *  `exact`: si ese micrófono ya no está conectado, se graba con el que haya en vez de no grabar. */
export function restriccionesDe(a: AjustesMicrofono): MediaTrackConstraints {
  const voz = !a.sala
  return { echoCancellation: voz, noiseSuppression: voz, autoGainControl: voz, channelCount: 1, ...(a.microfono ? { deviceId: { ideal: a.microfono } } : {}) }
}

export const equipoDe = (agente: string): string => (/Android|iPhone|iPad|iPod|Mobile/i.test(agente) ? 'Celular' : 'Computadora')

export type Orden = 'pausar' | 'seguir' | 'marcar' | 'terminar'
/** Cómo va la grabación en el equipo que graba, según su último latido (`hace_ms`: de cuándo es el dato). */
export interface Vivo {
  fase: 'abriendo' | 'grabando' | 'pausa' | 'cerrando'; ms: number; nivel: number; saturado: boolean; callado: boolean
  pendientes: number; marcas: number; problema: string; equipo: string; microfono: string; hace_ms: number; ordenes_pendientes: number
}

/** Cuánto lleva ahora: lo que dijo el latido más lo que pasó desde entonces, si sigue grabando. */
export const msEnVivo = (v: Vivo, desdeQueLlego: number): number => v.ms + (v.fase === 'grabando' ? v.hace_ms + Math.max(0, desdeQueLlego) : 0)

/** Las órdenes que todavía no se cumplieron, en su orden. */
export const porCumplir = <T extends { id: number }>(ordenes: T[], hecha: number): T[] => ordenes.filter((o) => o.id > hecha).sort((a, b) => a.id - b.id)
