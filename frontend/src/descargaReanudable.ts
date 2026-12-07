/**
 * DESCARGAS QUE SE RETOMAN Y DICEN CUÁNTO VAN (red lenta, 2026-11-20).
 *
 * La secretaria, en Lima y con señal débil, «no puede ni descargar». Hasta hoy un archivo se bajaba entero de una vez
 * (`respuesta.blob()`): sin avance a la vista, y si la señal se cortaba al 80 %, todo se perdía y había que empezar de
 * cero. Con la conexión del servidor (unos 650 KB/s que comparten todos) y la del celular, un PDF de pocos MB puede
 * tardar un minuto: lo bastante para que la señal se caiga en el camino.
 *
 * Ahora el cuerpo se lee por partes:
 *
 *   · cada parte avisa cuánto va (`alAvanzar`), y el marco lo muestra (componentes/AvanceDescarga.tsx);
 *   · si la red se corta, o se queda CALLADA más de `silencioMs` (un túnel colgado no da error: no manda nada), se
 *     espera un poco y se pide el resto con `Range: bytes=<lo recibido>-` e `If-Range: <ETag>`. El servidor
 *     (`FileResponse` de Starlette, vía `tiqsi.web.enviar_archivo`) contesta 206 con lo que falta si el archivo es el
 *     mismo, o 200 con el archivo entero si cambió: entonces se empieza de nuevo, nunca se pegan dos versiones;
 *   · sin `Accept-Ranges` o sin validador (una respuesta armada al vuelo), no se puede retomar y el corte es un error,
 *     como antes.
 *
 * Pura salvo los temporizadores: el `fetch` lo pone quien llama (`reanudar`), para probarla sin red.
 */

export interface Avance {
  /** Bytes recibidos hasta ahora. */
  recibidos: number
  /** Tamaño total, si se conoce (sin compresión de por medio). */
  total: number | null
  /** Cuántas veces se retomó tras un corte. */
  reintentos: number
  /** Esperando para retomar tras un corte. */
  reintentando: boolean
}

export interface OpcionesLectura {
  /** Pide el resto desde `desde`, con el validador de la primera respuesta (`If-Range`). */
  reanudar: (desde: number, validador: string, senal: AbortSignal) => Promise<Response>
  alAvanzar?: (avance: Avance) => void
  /** Cuánto silencio de la red se tolera antes de darla por cortada. */
  silencioMs?: number
  /** Cuántas veces se retoma antes de rendirse. */
  intentos?: number
  /** La espera antes del intento `n` (1, 2, …). */
  esperaMs?: (intento: number) => number
}

export const SILENCIO_MS = 20_000
export const INTENTOS = 6

/** 1 s, 2 s, 4 s, 8 s y luego 15 s: lo bastante para que vuelva la señal sin dejar a nadie esperando de más. */
export const esperaPorIntento = (intento: number): number => Math.min(15_000, 1000 * 2 ** (intento - 1))

/** El tamaño total que anuncia una respuesta: el del `Content-Range` (206) o el `Content-Length` sin compresión. */
export function totalDe(respuesta: Response): number | null {
  const rango = /\/(\d+)\s*$/.exec(respuesta.headers.get('content-range') ?? '')
  if (rango) return Number(rango[1])
  if (respuesta.headers.get('content-encoding')) return null // comprimida: el largo no es el del archivo
  const largo = Number(respuesta.headers.get('content-length'))
  return Number.isFinite(largo) && largo > 0 ? largo : null
}

/** Con qué se pide «el resto de ESTE archivo»: un ETag fuerte o, si no hay, la fecha. Vacío si no se puede retomar. */
export function validadorDe(respuesta: Response): string {
  if ((respuesta.headers.get('accept-ranges') ?? '').toLowerCase() !== 'bytes') return ''
  const etag = respuesta.headers.get('etag') ?? ''
  if (etag && !etag.startsWith('W/')) return etag
  return respuesta.headers.get('last-modified') ?? ''
}

/** ¿El 206 trae justo lo que falta? (`Content-Range: bytes <desde>-…/…`). */
export function continuaDesde(respuesta: Response, desde: number): boolean {
  return respuesta.status === 206 && new RegExp(`^bytes ${desde}-`).test(respuesta.headers.get('content-range') ?? '')
}

class Silencio extends Error {}

const dormir = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms))

/** Lee el cuerpo de `primera` hasta el final, retomando tras los cortes. Devuelve el archivo entero. */
export async function leerConReanudacion(primera: Response, opciones: OpcionesLectura): Promise<Blob> {
  const { reanudar, alAvanzar, silencioMs = SILENCIO_MS, intentos = INTENTOS, esperaMs = esperaPorIntento } = opciones
  const tipo = primera.headers.get('content-type') ?? ''
  let validador = validadorDe(primera)
  let total = totalDe(primera)
  let partes: Uint8Array[] = []
  let recibidos = 0
  let reintentos = 0
  let actual: Response = primera
  let corte: AbortController | null = null
  const avisar = (reintentando = false) => alAvanzar?.({ recibidos, total, reintentos, reintentando })

  for (;;) {
    try {
      if (!actual.body) throw new Error('Respuesta sin cuerpo.')
      const lector = actual.body.getReader()
      try {
        for (;;) {
          let reloj: ReturnType<typeof setTimeout> | undefined
          const silencio = new Promise<never>((_, mal) => {
            reloj = setTimeout(() => mal(new Silencio('La red se quedó callada.')), silencioMs)
          })
          let leido: ReadableStreamReadResult<Uint8Array>
          try {
            leido = await Promise.race([lector.read(), silencio])
          } finally {
            clearTimeout(reloj)
          }
          if (leido.done) {
            avisar()
            return new Blob(partes as BlobPart[], { type: tipo })
          }
          partes.push(leido.value)
          recibidos += leido.value.byteLength
          avisar()
        }
      } catch (e) {
        lector.cancel().catch(() => undefined)
        corte?.abort()
        throw e
      }
    } catch (fallo) {
      // Un corte de red (TypeError de fetch, el cuerpo que se interrumpe) o el silencio: se retoma si se puede.
      if (!validador || reintentos >= intentos) throw fallo
      reintentos++
      avisar(true)
      await dormir(esperaMs(reintentos))
      corte = new AbortController()
      let siguiente: Response
      try {
        siguiente = await reanudar(recibidos, validador, corte.signal)
      } catch {
        actual = new Response(null) // sin red todavía: el próximo giro cuenta otro intento
        continue
      }
      if (continuaDesde(siguiente, recibidos)) {
        actual = siguiente
      } else if (siguiente.status === 200) {
        // El archivo cambió en el servidor (o no aceptó el tramo): el entero, desde cero.
        partes = []
        recibidos = 0
        validador = validadorDe(siguiente)
        total = totalDe(siguiente)
        actual = siguiente
      } else {
        throw new Error(`No se pudo retomar la descarga (${siguiente.status}).`)
      }
      avisar()
    }
  }
}

/* ---------------------------------------------------------------------------------------------------------------
 * El avance, para el marco (componentes/AvanceDescarga.tsx): un evento por parte, con su etiqueta.
 * ------------------------------------------------------------------------------------------------------------ */

export const EVENTO_DESCARGA = 'qillqa:descarga'

export interface EstadoDescarga extends Avance {
  id: number
  /** «Descargando», «Abriendo el PDF»… */
  etiqueta: string
  terminada: boolean
}

let siguienteId = 1

/** Un seguidor de una descarga para el marco: `avance` en cada parte, `fin` al terminar (bien o mal). */
export function seguirDescarga(etiqueta: string): { avance: (a: Avance) => void; fin: () => void } {
  const id = siguienteId++
  let ultimo: Avance = { recibidos: 0, total: null, reintentos: 0, reintentando: false }
  let emitido = 0
  const emitir = (terminada: boolean) => {
    if (typeof window === 'undefined') return
    emitido = Date.now()
    window.dispatchEvent(new CustomEvent<EstadoDescarga>(EVENTO_DESCARGA, { detail: { id, etiqueta, terminada, ...ultimo } }))
  }
  return {
    avance: (a) => {
      // Una parte llega cada pocos KB: se avisa como mucho cada 200 ms, salvo un cambio de estado (corte, reanudación).
      const cambio = a.reintentando !== ultimo.reintentando
      ultimo = a
      if (cambio || Date.now() - emitido >= 200) emitir(false)
    },
    fin: () => emitir(true),
  }
}

/** «1.2 MB», «850 KB». */
export function tamanoLegible(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

/** La línea del aviso: «Descargando · 1.2 de 4.8 MB» o, tras un corte, «Se cortó la señal; retomando desde 1.2 MB». */
export function textoDescarga(e: Pick<EstadoDescarga, 'etiqueta' | 'recibidos' | 'total' | 'reintentando'>): string {
  if (e.reintentando) return e.recibidos > 0 ? `Se cortó la señal; retomando desde ${tamanoLegible(e.recibidos)}` : 'Se cortó la señal; reintentando'
  if (e.total) {
    const MB = 1024 * 1024
    // «1.2 de 4.8 MB» si los dos van en MB; si no, cada uno con su unidad («300 KB de 4.8 MB»).
    const recibido = e.recibidos >= MB && e.total >= MB ? (e.recibidos / MB).toFixed(1) : tamanoLegible(e.recibidos)
    return `${e.etiqueta} · ${recibido} de ${tamanoLegible(e.total)}`
  }
  return e.recibidos > 0 ? `${e.etiqueta} · ${tamanoLegible(e.recibidos)}` : e.etiqueta
}
