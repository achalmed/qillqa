/**
 * LA COPIA DEL EQUIPO (2026-12-25; docs/arquitectura.md §31): trae sola, por detrás, todo lo que las pantallas
 * necesitan para trabajar sin servidor (plan.ts), y lo deja donde ya lo busca `api()` (cachelecturas.ts).
 *
 *   · Las lecturas viajan por lotes (`POST /api/copia/lote`), con la huella de lo que ya se tiene: lo que no cambió no
 *     vuelve a bajar. Con un servidor que aún no lo ofrece (404), van de una en una y de a poco.
 *   · Primero lo del día, después las fichas (solo las que cambiaron) y, al final, los PDF: solos, si no se está con los
 *     datos del celular; con «Guardar todo ahora» (Mi perfil), siempre.
 *   · Una sola pestaña a la vez (Web Locks), con la pantalla a la vista, y se detiene en cuanto falta el servidor.
 *   · Nunca toca la sesión ni el aviso de «sin conexión»: si algo falla, se intenta en la próxima vuelta.
 */
import * as cache from '../cachelecturas.ts'
import { enEspacioPersonal } from '../contextoEmisor.ts'
import { conexionActual, redParaArchivos, redParaCopia } from '../red.ts'
import { sesionVigente } from '../sesion.ts'
import { pendientes, sincronizar } from '../sinconexion.ts'
import { enLaCarpeta } from '../sync/carpetaLocal.ts'
import { guardarEstado, leerEstado, olvidarEstado, type EstadoCopia } from './almacen.ts'
import { apagados, moduloDe, recordarApagados, seGuarda, type ModuloCopia } from './modulos.ts'
import { alFinal, archivosPorTraer, fichasDe, hayQuePedir, listasEnOrden, LISTAS, VIGENCIA_LISTA_MS, vigenciaDe, type ArchivoManifiesto, type Ficha } from './plan.ts'

const POR_LOTE = 60
const CADA_MS = VIGENCIA_LISTA_MS
/** «Guardar todo ahora» renueva todo menos lo que acaba de llegar: si se corta y se vuelve a tocar, sigue. */
const RECIEN_MS = 5 * 60_000
const ESPERA_INICIAL_MS = 12_000
const MB = 1024 * 1024

export interface Avance {
  /** Qué está haciendo; vacío, nada. */
  fase: '' | 'datos' | 'archivos'
  hechos: number
  total: number
  /** Cuándo se terminó de guardar todo la última vez (0, todavía nunca). */
  completa_en: number
  archivos_faltan: number
  permanente: boolean | null
}
let avance: Avance = { fase: '', hechos: 0, total: 0, completa_en: 0, archivos_faltan: 0, permanente: null }
const EVENTO = 'qillqa:copia-equipo'
export const avanceCopia = (): Avance => avance
export function alCambiarCopia(f: () => void): () => void {
  window.addEventListener(EVENTO, f)
  return () => window.removeEventListener(EVENTO, f)
}
function poner(cambio: Partial<Avance>): void {
  avance = { ...avance, ...cambio }
  window.dispatchEvent(new CustomEvent(EVENTO))
}

/** Se corta la pasada: sin servidor, sin sesión o sin red para esto. No es un error que mostrar. */
class Corte extends Error {}

const cabeceras = (): Record<string, string> => ({ Authorization: `Bearer ${localStorage.getItem('qillqa_token') ?? ''}` })

async function pedir(ruta: string, opciones: RequestInit = {}): Promise<Response> {
  const r = await fetch(ruta, { ...opciones, headers: { ...cabeceras(), ...(opciones.body ? { 'Content-Type': 'application/json' } : {}) } })
    .catch(() => { throw new Corte('sin red') })
  // 401 y 428: la sesión la resuelve la pantalla, no esto. Un 5xx sin la firma de la API es el proxy: no hay servidor.
  if (r.status === 401 || r.status === 428 || (r.status >= 500 && !/uvicorn/i.test(r.headers.get('server') ?? ''))) throw new Corte(String(r.status))
  return r
}

interface Respuesta { ruta: string; estado: number; huella?: string; igual?: boolean; datos?: unknown }
let sinLotes = false

async function traer(lecturas: { ruta: string; huella: string }[]): Promise<{ respuestas: Respuesta[]; pendientes: string[] }> {
  if (!sinLotes) {
    const r = await pedir('/api/copia/lote', { method: 'POST', body: JSON.stringify({ lecturas }) })
    if (r.ok) return r.json()
    if (r.status !== 404 && r.status !== 405) throw new Corte(String(r.status))
    sinLotes = true // la web se publicó antes de reiniciar la API: de una en una hasta que se recargue
  }
  const respuestas: Respuesta[] = []
  for (const { ruta } of lecturas.slice(0, 6)) {
    const r = await pedir(ruta)
    respuestas.push(r.ok ? { ruta, estado: 200, huella: '', datos: await r.json().catch(() => null) } : { ruta, estado: r.status })
  }
  return { respuestas, pendientes: lecturas.slice(6).map((l) => l.ruta) }
}

const cuentaActual = () => cache.normalizarCuenta(localStorage.getItem('qillqa_usuario'))

/** Trae estas rutas y las deja guardadas. Devuelve los datos de las que se pidan en `leer`. */
async function guardarRutas(rutas: Map<string, string>, estado: EstadoCopia, manual: boolean): Promise<void> {
  const cola = [...rutas.keys()].filter((r) => cache.cacheable(r))
  const guardadas = await cache.clavesGuardadas()
  poner({ total: avance.total + cola.length })
  let vueltas = 0
  try {
    while (cola.length) {
      if (!manual && (document.hidden || !redParaCopia(conexionActual()))) throw new Corte('en pausa')
      // La elección puede cambiar a mitad de la pasada: lo que se apagó ya no se pide.
      const fuera = apagados(estado.cuenta)
      const siguientes = cola.splice(0, POR_LOTE)
      const tanda = siguientes.filter((r) => seGuarda(r, fuera))
      if (tanda.length < siguientes.length) poner({ hechos: avance.hechos + siguientes.length - tanda.length })
      if (!tanda.length) continue
      const inicio = Date.now()
      // La huella solo se manda si el dato SIGUE en el equipo: si se podó, hay que traerlo entero.
      const { respuestas, pendientes } = await traer(tanda.map((ruta) => ({ ruta, huella: guardadas.has(cache.rutaEstable(ruta)) ? (estado.rutas[ruta]?.huella ?? '') : '' })))
      await cache.guardarLote(respuestas.filter((r) => r.estado === 200 && !r.igual).map((r) => ({ ruta: r.ruta, datos: r.datos })), inicio)
      // Un 403 o un 404 también se recuerda: no se vuelve a preguntar en cada pasada por lo que esa cuenta no ve. Un 5xx, no.
      for (const r of respuestas) if (r.estado < 500) estado.rutas[r.ruta] = { huella: r.huella ?? '', sello: rutas.get(r.ruta) ?? '', en: inicio }
      cola.unshift(...pendientes)
      poner({ hechos: avance.hechos + respuestas.length })
      if (++vueltas % 5 === 0) await guardarEstado(estado)
      // Un respiro para quien está trabajando con el mismo servidor.
      if (!manual && cola.length) await new Promise((r) => window.setTimeout(r, 400))
    }
  } finally {
    // También si se corta (la pantalla apagada, sin red): la próxima vez sigue donde quedó.
    await guardarEstado(estado)
  }
}

/** Lo que cabe: hasta un tercio de lo que el navegador deja libre, con un tope según el equipo. */
async function topeDeArchivos(): Promise<{ bytes: number; uno: number; cuantos: number }> {
  const { quota = 0, usage = 0 } = (await navigator.storage?.estimate?.().catch(() => undefined)) ?? {}
  const celular = /Android|iPhone|iPad/i.test(navigator.userAgent)
  return { bytes: Math.min((celular ? 600 : 1500) * MB, Math.max(0, quota - usage) / 3), uno: 15 * MB, cuantos: cache.LIMITE_ARCHIVOS - 200 }
}

async function guardarArchivos(estado: EstadoCopia, manual: boolean): Promise<void> {
  const r = await pedir('/api/sync/manifest')
  if (!r.ok) return
  const { archivos } = (await r.json()) as { archivos: ArchivoManifiesto[] }
  const guardadas = await cache.clavesGuardadas()
  const fuera = apagados(estado.cuenta)
  const { faltan } = archivosPorTraer(archivos.filter((a) => seGuarda(a.url, fuera)), (url) => (guardadas.has(cache.rutaEstable(url)) ? estado.archivos[url] : undefined), await topeDeArchivos())
  poner({ fase: 'archivos', hechos: 0, total: faltan.length, archivos_faltan: faltan.length })
  estado.archivos_faltan = faltan.length
  let hechos = 0
  const obrero = async () => {
    for (let a = faltan.shift(); a; a = faltan.shift()) {
      if (!manual && (document.hidden || !redParaArchivos(conexionActual()))) throw new Corte('en pausa')
      const ya = apagados(estado.cuenta)
      if (ya.has('pdf') || !seGuarda(a.url, ya)) continue
      // Lo que ya está en la carpeta sincronizada (PC) no se guarda dos veces.
      if (!(await enLaCarpeta(a.url, a.version))) {
        const x = await pedir(a.url)
        if (x.ok) {
          const blob = await x.blob().catch(() => { throw new Corte('cortado') })
          if (await cache.guardarArchivo(a.url, blob)) estado.archivos[a.url] = a.version
        }
      }
      estado.archivos_faltan -= 1
      poner({ hechos: ++hechos, archivos_faltan: estado.archivos_faltan })
      if (hechos % 20 === 0) await guardarEstado(estado)
    }
  }
  try {
    await Promise.all([obrero(), obrero()])
    estado.archivos_en = Date.now()
  } finally {
    await guardarEstado(estado)
  }
}

async function pasada(manual: boolean): Promise<void> {
  const cuenta = cuentaActual()
  if (!cuenta || !sesionVigente() || enEspacioPersonal()) return
  // Primero sube lo propio: si no, la copia traería lo de antes encima de lo que se acaba de cambiar.
  if (pendientes().length) { await sincronizar(); if (pendientes().length) throw new Corte('con cambios por subir') }
  const estado = await leerEstado(cuenta)
  poner({ fase: 'datos', hechos: 0, total: 0, completa_en: estado.datos_en, archivos_faltan: estado.archivos_faltan })
  // 1. Las listas: lo que se abre primero, primero (prioridadDe).
  const fuera = apagados(cuenta)
  const listas = new Map(listasEnOrden(new Date()).filter((r) => seGuarda(r, fuera)).map((r) => [r, '']))
  const alEmpezar = await cache.clavesGuardadas()
  const vence = (r: string) => !alEmpezar.has(cache.rutaEstable(r)) && !!estado.rutas[r]?.huella || Date.now() - (estado.rutas[r]?.en ?? 0) > (manual ? RECIEN_MS : vigenciaDe(r))
  await guardarRutas(new Map([...listas].filter(([r]) => vence(r) && !alFinal(r))), estado, manual)
  // 2. Las fichas: solo las que cambiaron, faltan o ya tienen días.
  const guardadas = await cache.clavesGuardadas()
  const fichas = new Map<string, string>()
  const enPlan = new Set([...listas.keys()].map(cache.rutaEstable))
  const todas: Ficha[] = []
  for (const l of LISTAS) if (seGuarda(l.ruta, fuera)) todas.push(...fichasDe(l, (await cache.recuperar<unknown>(l.ruta))?.datos))
  // Primero lo principal de TODAS (con eso la ficha abre) y después sus detalles: una copia a medias ya sirve.
  for (const detalle of [false, true]) {
    for (const f of todas) {
      for (const ruta of detalle ? f.rutas.slice(1) : f.rutas.slice(0, 1)) {
        enPlan.add(ruta)
        const c = estado.rutas[ruta]
        if (hayQuePedir(c, guardadas.has(ruta) || (!!c && c.huella === ''), f.sello, Date.now(), ruta)) fichas.set(ruta, f.sello)
      }
    }
  }
  for (const r of listas.keys()) if (alFinal(r) && vence(r)) fichas.set(r, '')
  // 3. Lo que ya se usó aquí y no está en el plan (una búsqueda, un filtro): se renueva una vez al día.
  for (const ruta of await cache.usadasHacePoco(200)) {
    if (!enPlan.has(ruta) && seGuarda(ruta, fuera) && Date.now() - (estado.rutas[ruta]?.en ?? 0) > 24 * 3600_000) fichas.set(ruta, '')
  }
  await guardarRutas(fichas, estado, manual)
  estado.datos_en = Date.now()
  // Lo que ya no está en el plan ni en el equipo no se arrastra.
  const quedan = await cache.clavesGuardadas()
  for (const r of Object.keys(estado.rutas)) if (!enPlan.has(cache.rutaEstable(r)) && !quedan.has(cache.rutaEstable(r))) delete estado.rutas[r]
  for (const u of Object.keys(estado.archivos)) if (!quedan.has(cache.rutaEstable(u))) delete estado.archivos[u]
  await guardarEstado(estado)
  poner({ completa_en: estado.datos_en })
  // 4. Los archivos.
  if (apagados(cuenta).has('pdf')) { estado.archivos_faltan = 0; await guardarEstado(estado); poner({ archivos_faltan: 0 }) }
  else if (manual || redParaArchivos(conexionActual())) await guardarArchivos(estado, manual)
}

let enCurso: Promise<void> | null = null
let ultima = 0

/** Guarda en el equipo lo que falte. `manual`: la persona lo pidió (con cualquier red y también los archivos). */
export function copiarEquipo(manual = false): Promise<void> {
  if (enCurso) return enCurso
  const correr = async () => {
    try {
      await pasada(manual)
      ultima = Date.now()
    } catch (e) {
      if (!(e instanceof Corte)) console.warn('Copia del equipo:', e)
    } finally {
      poner({ fase: '' })
    }
  }
  const conTurno = navigator.locks
    ? navigator.locks.request('qillqa-copia-equipo', { ifAvailable: true }, (turno) => (turno ? correr() : undefined)).then(() => undefined)
    : correr()
  enCurso = conTurno.finally(() => { enCurso = null })
  return enCurso
}

export const modulosApagados = (): Set<string> => apagados(cuentaActual())

/**
 * Prende o apaga un módulo en este equipo. Apagarlo borra lo suyo de aquí (en el servidor, nada; lo que espera en la cola,
 * tampoco); prenderlo lo trae enseguida. Lo que se abra de un módulo apagado se sigue guardando al verlo, como siempre.
 */
export async function elegirModulo(id: ModuloCopia, guardar: boolean): Promise<void> {
  const cuenta = cuentaActual()
  const fuera = apagados(cuenta)
  if (guardar) fuera.delete(id)
  else fuera.add(id)
  recordarApagados(cuenta, fuera)
  window.dispatchEvent(new CustomEvent(EVENTO))
  const cambioDeIdea = () => apagados(cuenta).has(id) === guardar
  const borrarLoSuyo = async () => {
    const rutas = [...(await cache.clavesGuardadas(id === 'pdf' ? 'archivo' : undefined))]
    await cache.olvidarArchivos(id === 'pdf' ? rutas : rutas.filter((r) => moduloDe(r) === id))
  }
  if (!guardar) await borrarLoSuyo()
  // La tanda que ya venía en camino se guarda igual: al terminar la pasada se borra también, o se trae lo que se prendió.
  await enCurso?.catch(() => undefined)
  if (cambioDeIdea()) return
  if (!guardar) return borrarLoSuyo()
  ultima = 0
  await copiarEquipo()
}

/** Que el sistema no borre lo guardado cuando falte espacio. En Android, Chrome lo concede a la aplicación instalada. */
export async function pedirPermanencia(): Promise<boolean> {
  const s = navigator.storage
  if (!s?.persisted) return false
  const permanente = (await s.persisted().catch(() => false)) || (await s.persist?.().catch(() => false)) || false
  poner({ permanente })
  return permanente
}

/** Lo que Mi perfil muestra antes de la primera pasada de esta sesión. */
export async function leerAvanceGuardado(): Promise<void> {
  if (avance.fase) return
  const e = await leerEstado(cache.normalizarCuenta(localStorage.getItem('qillqa_usuario')))
  poner({ completa_en: e.datos_en, archivos_faltan: e.archivos_faltan })
}

export async function olvidarCopia(): Promise<void> {
  await olvidarEstado()
  ultima = 0
  poner({ completa_en: 0, archivos_faltan: 0, hechos: 0, total: 0 })
}

/** Una vez por página: poco después de abrir, al volver a la aplicación, al volver la red y cada veinte minutos. */
export function iniciarCopiaEquipo(): void {
  const tocar = () => {
    if (document.hidden || !navigator.onLine || !sesionVigente() || Date.now() - ultima < CADA_MS || !redParaCopia(conexionActual())) return
    void copiarEquipo()
  }
  window.setTimeout(() => { if (sesionVigente()) void pedirPermanencia(); tocar() }, ESPERA_INICIAL_MS)
  window.setInterval(tocar, 60_000)
  document.addEventListener('visibilitychange', () => window.setTimeout(tocar, 3000))
  window.addEventListener('online', () => window.setTimeout(tocar, 5000))
}
