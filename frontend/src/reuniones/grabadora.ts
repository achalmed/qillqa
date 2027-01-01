/**
 * LA GRABADORA de una reunión (2026-12-21, Fase 13, M1 paso 6). Vive fuera de React: la persona puede cambiar de pantalla
 * dentro de Qillqa y sigue grabando (la franja de componentes/AvisoGrabando.tsx lo recuerda en todas).
 *
 *   - Un `MediaRecorder` NUEVO por minuto: cada trozo es un archivo entero, que se oye solo. Cortar uno largo por bytes
 *     dejaría todos menos el primero sin cabecera, y un trozo perdido arrastraría a los demás.
 *   - El siguiente empieza antes de cerrar el anterior: se repiten unos milisegundos, no se pierde una palabra.
 *   - Cada tres segundos lo grabado va al disco del equipo. Al cerrar la pestaña de golpe se pierde eso, no el minuto.
 *   - El corte del minuto lo marca la llegada del audio, no un temporizador: en segundo plano el navegador los frena.
 *   - En pausa se suelta el micrófono: el indicador del teléfono se apaga y es verdad que no escucha.
 *
 * Desde el 2026-12-24 se elige con qué micrófono (uno externo conectado a la laptop, sin los filtros de voz), se marcan
 * momentos y la grabación late: cada pocos segundos le dice al servidor cómo va y recoge las órdenes (pausar, seguir,
 * marcar, terminar) que le dejaron desde otro equipo de la misma cuenta (backend/app/servicios/reuniones_vivo.py).
 */
import { cerrarTrozo, guardarGrabacion, guardarRebanada, sitioLibre } from './almacen.ts'
import { cuentaActual, enviar, estadoEnvio, ocupar } from './envio.ts'
import { FRASE_AVISO, REBANADA_MS, TROZO_MS, alRetomar, conMarca, equipoDe, formatoDe, huboCorte, leerAjustes, motivoMicrofono, porCumplir, restriccionesDe, tituloPropuesto, type AjustesMicrofono, type Corte, type Grabacion, type Marca, type Orden } from './puro.ts'

export type Fase = 'inactiva' | 'abriendo' | 'grabando' | 'pausa' | 'cerrando'

export interface EstadoGrabadora {
  fase: Fase
  clave: string
  titulo: string
  cortes: Corte[]
  /** La pantalla: `encendida`, o por qué no se puede asegurar. */
  pantalla: 'encendida' | 'sin_soporte' | 'suelta'
  /** El micrófono sigue abierto pero otra aplicación lo tiene callado (una llamada). */
  callado: boolean
  /** Algo que hay que saber ahora mismo. */
  problema: string
  /** Los momentos marcados hasta ahora. */
  marcas: Marca[]
  /** El nombre del micrófono con que se graba, como lo llama el equipo. */
  microfono: string
  /** Lo último que se hizo desde otro equipo, para que quien está frente a este lo sepa. */
  remoto: string
}

const VACIO: EstadoGrabadora = { fase: 'inactiva', clave: '', titulo: '', cortes: [], pantalla: 'suelta', callado: false, problema: '', marcas: [], microfono: '', remoto: '' }
let estado = VACIO
const oyentes = new Set<() => void>()
export const estadoGrabadora = (): EstadoGrabadora => estado
export const alCambiarGrabadora = (f: () => void): (() => void) => { oyentes.add(f); return () => { oyentes.delete(f) } }
function poner(cambio: Partial<EstadoGrabadora>): void {
  estado = { ...estado, ...cambio }
  oyentes.forEach((f) => f())
}

/** Empezó una grabación: App.tsx monta entonces el panel (antes no se baja). */
export const EVENTO_GRABANDO = 'qillqa:grabando'

let g: Grabacion | null = null
let flujo: MediaStream | null = null
let actual: Tramo | null = null
let soltarCandado: (() => void) | null = null
let retiradoEn = ''   // cuándo el teléfono quitó el micrófono, hasta que se siga
let ultimaRebanada = 0
/** El número del próximo trozo (puede ir uno por delante de `g.siguiente`, que solo cuenta los cerrados). */
let proximo = 1
const cierres = new Set<Promise<void>>()

interface Tramo { grabador: MediaRecorder; n: number; desde: number; empezo: number; partes: Blob[]; i: number; cierre: Promise<void> }

export const grabadoraDisponible = (): boolean => typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof indexedDB !== 'undefined'

/** Cuánto audio hay hasta este instante. */
export const transcurrido = (): number => (g ? (actual ? actual.desde + performance.now() - actual.empezo : g.duracion_ms) : 0)

// --- el volumen: que se vea que está escuchando ---------------------------------------------------------------------

let oido: { ctx: AudioContext; analizador: AnalyserNode; datos: Uint8Array<ArrayBuffer> } | null = null
let saturoEn = 0
/** De 0 a 1, lo fuerte que se oye ahora. */
export function volumen(): number {
  if (!oido) return 0
  oido.analizador.getByteTimeDomainData(oido.datos)
  let pico = 0
  for (const x of oido.datos) pico = Math.max(pico, Math.abs(x - 128))
  if (pico >= 126) saturoEn = performance.now()   // tocó el tope: la voz sale recortada
  return Math.min(1, pico / 64)
}
/** Entró tan fuerte que se recortó, hace menos de tres segundos: hay que alejar el micrófono o bajarle la ganancia. */
export const saturado = (): boolean => saturoEn > 0 && performance.now() - saturoEn < 3000

// --- con qué micrófono ----------------------------------------------------------------------------------------------

const CLAVE_AJUSTES = 'qillqa_microfono'
export const ajustesMicrofono = (): AjustesMicrofono => leerAjustes(localStorage.getItem(CLAVE_AJUSTES))
/** Guarda la elección en este equipo y, si se está grabando, cambia de micrófono sin cortar la reunión. */
export async function ponerAjustes(a: AjustesMicrofono): Promise<void> {
  const antes = ajustesMicrofono()
  localStorage.setItem(CLAVE_AJUSTES, JSON.stringify(a))
  if (estado.fase !== 'grabando' || (antes.microfono === a.microfono && antes.sala === a.sala)) return
  await pausar()
  await seguir()
}
function escuchar(f: MediaStream): void {
  try {
    const ctx = new AudioContext()
    const analizador = ctx.createAnalyser()
    analizador.fftSize = 512
    ctx.createMediaStreamSource(f).connect(analizador)
    oido = { ctx, analizador, datos: new Uint8Array(analizador.fftSize) }
  } catch { oido = null }   // sin medidor se graba igual
}

// --- la pantalla encendida (Wake Lock) ------------------------------------------------------------------------------
// Como `mantenerDespierto` de la cola de la Mediateca, pero contando si se logró: aquí hay que decirlo en pantalla.

let candadoPantalla: WakeLockSentinel | null = null
async function encender(): Promise<void> {
  if (estado.fase !== 'grabando' || document.visibilityState !== 'visible' || (candadoPantalla && !candadoPantalla.released)) return
  if (!navigator.wakeLock) return poner({ pantalla: 'sin_soporte' })
  try {
    candadoPantalla = await navigator.wakeLock.request('screen')
    candadoPantalla.addEventListener('release', () => poner({ pantalla: 'suelta' }))
    poner({ pantalla: 'encendida' })
  } catch { poner({ pantalla: 'suelta' }) }   // batería baja o ahorro de energía
}
function apagar(): void {
  void candadoPantalla?.release().catch(() => undefined)
  candadoPantalla = null
}

const alCambiarVista = () => {
  if (document.visibilityState === 'visible') void encender()
  else if (actual?.grabador.state === 'recording') actual.grabador.requestData()   // lo dicho hasta aquí, al disco antes de que la suspendan
}
const alSalir = (e: BeforeUnloadEvent) => { e.preventDefault() }

// --- los trozos -----------------------------------------------------------------------------------------------------

function empezarTramo(): void {
  if (!g || !flujo) return
  const mime = formatoDe((m) => MediaRecorder.isTypeSupported(m))
  const grabador = new MediaRecorder(flujo, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 32_000 })
  const n = proximo++
  const desde = transcurrido()
  let terminar = () => {}
  const t: Tramo = { grabador, n, desde, empezo: performance.now(), partes: [], i: 0, cierre: new Promise((r) => { terminar = r }) }
  let escritura: Promise<unknown> = Promise.resolve()
  let hasta = desde
  grabador.ondataavailable = (e) => {
    if (!g || !e.data.size) return
    t.partes.push(e.data)
    hasta = t.desde + performance.now() - t.empezo
    const r = { clave: g.clave, n, i: t.i++, desde_ms: desde, hasta_ms: hasta, tipo: grabador.mimeType || mime || 'audio/webm', blob: e.data, cuando: new Date().toISOString() }
    escritura = escritura.then(() => guardarRebanada(r)).catch(() => poner({ problema: 'Este equipo no deja guardar lo grabado (¿sin espacio?). Termine pronto y no cierre la pestaña.' }))
    const ahora = Date.now()
    if (actual === t && huboCorte(ultimaRebanada, ahora)) {
      const corte = { desde: new Date(ultimaRebanada).toISOString(), hasta: new Date(ahora).toISOString(), en_ms: Math.round(hasta) }
      g = { ...g, cortes: [...g.cortes, corte] }
      poner({ cortes: g.cortes })
    }
    ultimaRebanada = ahora
    if (actual === t && hasta - desde >= TROZO_MS) empezarTramo()
    void latir()   // también aquí: el audio sigue llegando cuando el navegador frena los temporizadores
  }
  grabador.onstop = () => {
    void (async () => {
      await escritura
      if (!g) return
      if (!t.partes.length && proximo === n + 1) proximo = n   // no llegó a oír nada: su número lo usa el siguiente
      if (t.partes.length) {
        g = { ...g, visto_en: new Date().toISOString(), siguiente: Math.max(g.siguiente, n + 1), duracion_ms: Math.max(g.duracion_ms, hasta) }
        const tipo = grabador.mimeType || mime || 'audio/webm'
        const trozo = { clave: g.clave, n, desde_ms: desde, duracion_ms: hasta - desde, tipo, blob: new Blob(t.partes, { type: tipo.split(';')[0] }) }
        await cerrarTrozo(trozo, g).catch(() => poner({ problema: 'Este equipo no deja guardar lo grabado (¿sin espacio?).' }))
        void enviar()
      }
    })().finally(terminar)
  }
  const anterior = actual
  grabador.start(REBANADA_MS)
  actual = t
  cierres.add(t.cierre)
  void t.cierre.then(() => cierres.delete(t.cierre))
  if (anterior && anterior.grabador.state !== 'inactive') anterior.grabador.stop()
}

/** Cierra el trozo en curso y suelta el micrófono. */
async function callar(): Promise<void> {
  const t = actual
  if (t && g) g = { ...g, duracion_ms: transcurrido() }
  actual = null
  if (t && t.grabador.state !== 'inactive') t.grabador.stop()
  flujo?.getTracks().forEach((p) => { p.onended = null; p.stop() })
  flujo = null
  void oido?.ctx.close().catch(() => undefined)
  oido = null
  apagar()
  await Promise.all(cierres)
}

async function abrirMicrofono(): Promise<void> {
  flujo = await navigator.mediaDevices.getUserMedia({ audio: restriccionesDe(ajustesMicrofono()) })
  const pista = flujo.getAudioTracks()[0]
  saturoEn = 0
  poner({ microfono: pista.label })
  // El sistema retiró el micrófono (una llamada, el permiso, se desenchufó): lo grabado se cierra y queda en pausa, a la vista.
  pista.onended = () => { void pausar('El equipo se quedó sin el micrófono (se desconectó o lo tomó otra aplicación). Lo grabado está a salvo: toque Seguir para continuar.') }
  pista.onmute = () => poner({ callado: true })
  pista.onunmute = () => poner({ callado: false })
  escuchar(flujo)
  ultimaRebanada = Date.now()
}

function fallo(e: unknown): Error {
  return new Error(motivoMicrofono((e as { name?: string } | null)?.name ?? '', window.isSecureContext))
}

async function arrancar(nueva: Grabacion): Promise<void> {
  poner({ ...VACIO, fase: 'abriendo', clave: nueva.clave, titulo: nueva.titulo, cortes: nueva.cortes, marcas: nueva.marcas ?? [] })
  try {
    if (!grabadoraDisponible()) throw new Error('sin grabadora')
    await abrirMicrofono()
  } catch (e) {
    estado = VACIO
    poner({})
    throw fallo(e)
  }
  g = nueva
  proximo = nueva.siguiente
  ocupar(g.clave, new Promise((r) => { soltarCandado = r }))
  await guardarGrabacion(g).catch(() => poner({ problema: 'Este equipo no deja guardar lo grabado: no cierre la pestaña hasta terminar.' }))
  poner({ fase: 'grabando' })
  window.dispatchEvent(new Event(EVENTO_GRABANDO))
  empezarTramo()
  void encender()
  document.addEventListener('visibilitychange', alCambiarVista)
  window.addEventListener('beforeunload', alSalir)
  navigator.vibrate?.(20)
  void enviar()   // la reunión aparece en el servidor desde el principio
  hecha = 0
  pulso = window.setInterval(() => void latir(), 3000)
  if ((await sitioLibre()) < 60 * 1024 * 1024) poner({ problema: 'Queda poco espacio en este equipo: libere un poco antes de una reunión larga.' })
}

/** Empieza una reunión nueva. Lanza un `Error` con el motivo en palabras si no se puede abrir el micrófono. */
export async function empezar(titulo: string): Promise<void> {
  if (estado.fase !== 'inactiva') return
  const ahora = new Date()
  await arrancar({
    clave: crypto.randomUUID(), cuenta: cuentaActual(), titulo: titulo.trim() || tituloPropuesto(ahora), inicio_en: ahora.toISOString(),
    aviso_confirmado_en: ahora.toISOString(), aviso_texto: FRASE_AVISO, estado: 'abierta', siguiente: 1, duracion_ms: 0, cortes: [],
  })
}

/** Sigue una que quedó abierta: el audio nuevo va detrás del que ya estaba. */
export async function continuar(cortada: Grabacion): Promise<void> {
  if (estado.fase === 'inactiva') await arrancar(alRetomar(cortada, new Date()))
}

/** `motivo`: no la pidió la persona, la impuso el teléfono; ese rato cuenta como corte cuando se siga. */
export async function pausar(motivo = ''): Promise<void> {
  if (estado.fase !== 'grabando') return
  retiradoEn = motivo ? new Date().toISOString() : ''
  poner({ fase: 'pausa', problema: motivo, callado: false, remoto: '' })
  await callar()
  void latir(true)
}

/** Marca este instante («aquí se tomó el acuerdo») para encontrarlo después en el texto. */
export function marcar(nota = ''): number {
  if (!g || (estado.fase !== 'grabando' && estado.fase !== 'pausa')) return -1
  const en = Math.round(transcurrido())
  g = { ...g, marcas: conMarca(g.marcas ?? [], en, nota) }
  poner({ marcas: g.marcas })
  void guardarGrabacion(g).catch(() => undefined)
  navigator.vibrate?.(15)
  void latir(true)
  return en
}

// --- el latido: cómo va, y qué pidieron desde otro equipo -----------------------------------------------------------

let pulso = 0
let hecha = 0
let ultimoLatido = 0
let latiendo = false

async function cumplir(o: { orden: Orden; nota: string }): Promise<void> {
  if (o.orden === 'pausar' && estado.fase === 'grabando') { await pausar(); poner({ remoto: 'Se pausó desde otro equipo.' }) }
  else if (o.orden === 'seguir' && estado.fase === 'pausa') { await seguir(); poner({ remoto: 'Se reanudó desde otro equipo.' }) }
  else if (o.orden === 'marcar') { marcar(o.nota); poner({ remoto: 'Se marcó un momento desde otro equipo.' }) }
  else if (o.orden === 'terminar') await terminar()
}

async function latir(ya = false): Promise<void> {
  if (!g || latiendo || (!ya && performance.now() - ultimoLatido < 2500)) return
  latiendo = true
  ultimoLatido = performance.now()
  const clave = g.clave
  try {
    const r = await fetch(`/api/reuniones/${clave}/latido`, {
      method: 'POST', signal: AbortSignal.timeout(8000),
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('qillqa_token') ?? ''}` },
      body: JSON.stringify({
        fase: estado.fase, ms: Math.round(transcurrido()), nivel: Number(volumen().toFixed(2)), saturado: saturado(), callado: estado.callado,
        pendientes: estadoEnvio().pendientes[clave] ?? 0, marcas: g.marcas?.length ?? 0, problema: estado.problema.slice(0, 300),
        equipo: equipoDe(navigator.userAgent), microfono: estado.microfono.slice(0, 120), hecha,
      }),
    })
    if (!r.ok) return   // sin señal, o la reunión aún no llegó al servidor: se graba igual
    const { ordenes } = (await r.json()) as { ordenes?: { id: number; orden: Orden; nota: string }[] }
    for (const o of porCumplir(ordenes ?? [], hecha)) {
      hecha = o.id
      await cumplir(o)
    }
  } catch { /* el control desde otro equipo es un añadido: nunca detiene la grabación */ } finally { latiendo = false }
}

export async function seguir(): Promise<void> {
  if (estado.fase !== 'pausa' || !g) return
  poner({ fase: 'abriendo', problema: '', remoto: '' })
  try {
    await abrirMicrofono()
  } catch (e) {
    poner({ fase: 'pausa', problema: fallo(e).message })
    return
  }
  if (retiradoEn) {
    g = { ...g, cortes: [...g.cortes, { desde: retiradoEn, hasta: new Date().toISOString(), en_ms: Math.round(g.duracion_ms) }] }
    retiradoEn = ''
    poner({ cortes: g.cortes })
  }
  poner({ fase: 'grabando' })
  empezarTramo()
  void encender()
  void latir(true)
}

/** Termina: cierra el último trozo y deja la reunión lista para enviarse. Devuelve su clave. */
export async function terminar(): Promise<string> {
  if (!g || estado.fase === 'inactiva' || estado.fase === 'cerrando') return ''
  poner({ fase: 'cerrando' })
  await callar()
  const { clave } = g
  await finalizar(g)
  g = null
  window.clearInterval(pulso)
  soltarCandado?.()
  soltarCandado = null
  document.removeEventListener('visibilitychange', alCambiarVista)
  window.removeEventListener('beforeunload', alSalir)
  estado = VACIO
  poner({})
  return clave
}

/** Da por terminada una reunión del equipo (la que se graba o una que quedó abierta) y la pone a enviar. */
export async function finalizar(una: Grabacion): Promise<void> {
  await guardarGrabacion({ ...una, estado: 'terminada' })
  void enviar()
}
