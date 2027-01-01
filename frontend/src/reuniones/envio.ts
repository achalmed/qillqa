/**
 * EL ENVÍO de lo grabado (2026-12-21): cada trozo sale del equipo apenas el servidor lo confirma. Sin señal, espera y
 * vuelve a intentar; al abrir Qillqa de nuevo o al volver la red, sigue donde iba (App.tsx, RetomarSubidas). Repetir un
 * envío no duplica nada: la clave de la reunión y el número del trozo los pone el teléfono.
 *
 * Usa `fetch` y no `api()`: aquella, ante un 401, cierra la sesión y lleva al ingreso, y eso cortaría la grabación.
 */
import { grabacionesDe, guardarTrozo, leerGrabacion, olvidar, quitarTrozo, rescatar, trozosDe } from './almacen.ts'
import { esperaDe, salidaDe, type Grabacion, type Salida, type Trozo } from './puro.ts'

export interface EstadoEnvio {
  /** Trozos en el equipo que faltan enviar, por reunión. */
  pendientes: Record<string, number>
  enviando: boolean
  /** Por qué está detenido, en palabras; vacío si va bien. */
  problema: string
}

let estado: EstadoEnvio = { pendientes: {}, enviando: false, problema: '' }
const oyentes = new Set<() => void>()
export const estadoEnvio = (): EstadoEnvio => estado
export const alCambiarEnvio = (f: () => void): (() => void) => { oyentes.add(f); return () => { oyentes.delete(f) } }
function poner(cambio: Partial<EstadoEnvio>): void {
  estado = { ...estado, ...cambio }
  oyentes.forEach((f) => f())
}

export const cuentaActual = (): string => (localStorage.getItem('qillqa_usuario') ?? '').trim().toLowerCase()

const EN_PALABRAS: Record<Exclude<Salida, 'listo' | 'rechazado' | 'borrada'>, string> = {
  esperar: 'Sin conexión: lo grabado está guardado en este equipo y se enviará solo.',
  sin_sesion: 'La sesión venció. Lo grabado está guardado en este equipo: se enviará cuando vuelva a entrar.',
  detener: 'El servidor no aceptó la grabación. Sigue guardada en este equipo; avise al administrador.',
}

async function pedir(ruta: string, opciones: RequestInit, esTrozo = false): Promise<{ salida: Salida; cuerpo: Record<string, unknown> }> {
  const corte = new AbortController()
  const tope = setTimeout(() => corte.abort(), 90_000)
  try {
    const r = await fetch(ruta, {
      ...opciones, signal: corte.signal,
      headers: { ...opciones.headers, Authorization: `Bearer ${localStorage.getItem('qillqa_token') ?? ''}` },
    })
    return { salida: salidaDe(r.status, esTrozo), cuerpo: ((await r.json().catch(() => ({}))) ?? {}) as Record<string, unknown> }
  } catch {
    return { salida: 'esperar', cuerpo: {} }
  } finally {
    clearTimeout(tope)
  }
}

const json = (metodo: string, datos: unknown): RequestInit => ({ method: metodo, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos) })
const url = (clave: string) => `/api/reuniones/${clave}`

async function huella(b: Blob): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', await b.arrayBuffer())
  return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, '0')).join('')
}

const abiertas = new Set<string>()   // las que este equipo ya anunció al servidor en esta sesión

async function anunciar(g: Grabacion): Promise<Salida> {
  if (abiertas.has(g.clave)) return 'listo'
  const { salida } = await pedir(url(g.clave), json('PUT', {
    titulo: g.titulo, inicio_en: g.inicio_en, aviso_confirmado: true, aviso_confirmado_en: g.aviso_confirmado_en, aviso_texto: g.aviso_texto,
  }))
  if (salida === 'listo') abiertas.add(g.clave)
  return salida
}

async function mandar(t: Trozo): Promise<{ salida: Salida; motivo: string }> {
  const { salida, cuerpo } = await pedir(`${url(t.clave)}/trozos/${t.n}?desde_ms=${Math.round(t.desde_ms)}&duracion_ms=${Math.round(t.duracion_ms)}`, {
    method: 'PUT', body: t.blob, headers: { 'Content-Type': t.tipo.split(';')[0] || 'audio/webm', 'X-Huella': await huella(t.blob) },
  }, true)
  return { salida, motivo: typeof cuerpo.detail === 'string' ? cuerpo.detail : '' }
}

/** Las veces que el servidor dijo que un trozo le llegó incompleto: a la quinta no es la red, es el trozo. */
const incompletos = new Map<string, number>()

/** Una reunión hasta donde se pueda. `listo`: no queda nada suyo por enviar. */
async function enviarUna(clave: string): Promise<Salida> {
  let g = await leerGrabacion(clave)
  if (!g) return 'listo'
  const anuncio = await anunciar(g)
  if (anuncio !== 'listo') return anuncio
  for (;;) {
    const cola = (await trozosDe(clave)).filter((t) => !t.rechazado).sort((a, b) => a.n - b.n)
    poner({ pendientes: { ...estado.pendientes, [clave]: cola.length } })
    if (!cola.length) break
    const { salida, motivo } = await mandar(cola[0])
    if (salida === 'listo') await quitarTrozo(clave, cola[0].n)
    else if (salida === 'rechazado') await guardarTrozo({ ...cola[0], rechazado: motivo || 'El servidor no lo aceptó.' })
    else {
      const id = `${clave}|${cola[0].n}`
      if (motivo) incompletos.set(id, (incompletos.get(id) ?? 0) + 1)
      if ((incompletos.get(id) ?? 0) < 5) return salida
      await guardarTrozo({ ...cola[0], rechazado: motivo })
    }
    poner({ problema: '' })
  }
  g = await leerGrabacion(clave)
  if (g?.estado !== 'terminada') return 'listo'
  if (g.siguiente <= 1) { await olvidar(clave); return 'listo' }
  const { salida, cuerpo } = await pedir(`${url(clave)}/fin`, json('POST', { trozos: g.siguiente - 1, duracion_ms: Math.round(g.duracion_ms), cortes: g.cortes.slice(-100), marcas: (g.marcas ?? []).slice(0, 500) }))
  if (salida !== 'listo') return salida
  const quedan = await trozosDe(clave)
  if ((cuerpo.faltan as number[] | undefined)?.length) {
    // Faltan y este equipo ya no los tiene (o el servidor no los admite): se termina con lo que llegó, y se dice.
    const cierre = await pedir(`${url(clave)}/cerrar`, { method: 'POST' })
    if (cierre.salida !== 'listo' && cierre.salida !== 'rechazado') return cierre.salida
  }
  if (!quedan.length) await olvidar(clave)
  return 'listo'
}

let trabajando: Promise<void> | null = null
let otraVuelta = false
let despertar: (() => void) | null = null

async function vaciar(): Promise<void> {
  let intento = 0
  for (;;) {
    otraVuelta = false
    let peor: Salida = 'listo'
    for (const g of await grabacionesDe(cuentaActual())) {
      const salida = await enviarUna(g.clave)
      if (salida === 'borrada') { await olvidar(g.clave); continue }
      if (salida !== 'listo') { peor = salida; if (salida !== 'detener') break }
    }
    poner({ problema: peor === 'listo' || peor === 'rechazado' ? '' : EN_PALABRAS[peor] })
    if (peor === 'esperar') {
      await new Promise<void>((seguir) => {
        const t = setTimeout(seguir, esperaDe(intento++))
        despertar = () => { clearTimeout(t); intento = 0; seguir() }
      })
      despertar = null
    } else if (!otraVuelta) return
    else intento = 0
  }
}

/** Pone a enviar lo que haya en el equipo (o apura el siguiente intento). Con dos pestañas abiertas, las dos lo intentan:
 *  el servidor reconoce lo repetido, y ninguna depende de una que el teléfono pudo suspender. */
export function enviar(): Promise<void> {
  otraVuelta = true
  if (trabajando) { if (navigator.onLine) despertar?.(); return trabajando }
  poner({ enviando: true })
  trabajando = vaciar().catch(() => undefined).finally(() => { trabajando = null; poner({ enviando: false }) })
  return trabajando
}

const candadoDe = (clave: string) => `qillqa-reunion:${clave}`
/** Mientras dure `hasta`, las demás pestañas saben que esta reunión se está grabando aquí. */
export function ocupar(clave: string, hasta: Promise<void>): void {
  void navigator.locks?.request(candadoDe(clave), () => hasta).catch(() => undefined)
}

/** Las que quedaron abiertas sin nadie grabándolas (la pestaña se cerró, el equipo se apagó), con lo suyo ya rescatado. */
export async function cortadas(): Promise<Grabacion[]> {
  const salida: Grabacion[] = []
  const tomados = new Set((await navigator.locks?.query().catch(() => null))?.held?.map((c) => c.name) ?? [])
  for (const g of await grabacionesDe(cuentaActual())) {
    if (g.estado === 'abierta' && !tomados.has(candadoDe(g.clave))) salida.push(await rescatar(g))
  }
  return salida
}

/** Al abrir Qillqa y al volver la red: rescata lo que quedó a medias y sigue enviando. */
export async function retomar(): Promise<void> {
  if (typeof indexedDB === 'undefined' || !(await grabacionesDe(cuentaActual())).length) return
  await cortadas()
  await enviar()
}
