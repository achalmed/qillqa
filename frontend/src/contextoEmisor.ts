/**
 * EL EMISOR ACTIVO: desde quién se está trabajando (2026-11-28, Edison: «aquí tendría una opción para cambiar de
 * emisor, como la que tiene Google que permite cambiar de cuenta»). Antes de hoy lo personal era una SECCIÓN (la ruta
 * /personal); desde hoy es un emisor más del menú de la cuenta, y la puerta del espacio personal es ese emisor.
 *
 * Tres clases de emisor:
 *
 *   despacho    la casa: se ve todo, como siempre (lo que vale si nunca se cambió)
 *   <id>        la bancada u otra organización de Administración → Emisores: la bandeja muestra lo suyo y lo que se
 *               redacta nace con su membrete y su serie
 *   personal    uno mismo, como persona: sus documentos, su serie propia y su archivo personal; solo lo tiene su
 *               dueño y nadie más se entera de que existe (el servidor: qillqasqa/servicios/personal.py)
 *
 * La regla de la web es una: TODA petición a la API lleva la cabecera `X-Qillqa-Emisor` con el emisor activo, y el
 * servidor enciende su contexto (el de «personal», solo si la cuenta es su dueña). Cambiar de emisor recarga la app:
 * así nada de un emisor queda pintado mientras se mira otro.
 *
 * Y lo que nunca sale del emisor personal: ni la copia local (cachelecturas.ts), ni el registro de uso (uso.ts), ni el
 * documento abierto en la presencia del equipo (EquipoEnLinea.tsx).
 */

export const CABECERA = 'X-Qillqa-Emisor'
const CLAVE = 'qillqa_emisor'
const CLAVE_VISIBLE = 'qillqa_espacio_personal'
const EVENTO = 'qillqa-emisor'

/** El despacho (la casa) y el emisor personal no son filas de la tabla de emisores: son estos dos valores. */
export const DESPACHO = 'despacho'
export const PERSONAL = 'personal'

/** Lo que se guarda: 'despacho', 'personal' o el id de un emisor en texto. */
export type Activo = string

export interface Emisor {
  id: number
  codigo: string
  nombre: string
  principal: boolean
  activo: boolean
}

export const esPersonal = (valor: Activo): boolean => valor === PERSONAL

/** El emisor desde el que se trabaja en esta pestaña. */
export function emisorActivo(): Activo {
  try {
    return globalThis.localStorage?.getItem(CLAVE) || DESPACHO
  } catch {
    return DESPACHO
  }
}

/** ¿Se está trabajando como uno mismo? (El antiguo «estoy dentro del espacio personal».) */
export const enEspacioPersonal = (): boolean => esPersonal(emisorActivo())

/** ¿Esta cuenta tiene emisor personal? Lo dice el servidor (`/api/personal/visible`); nadie más lo ve. */
export const veEspacioPersonal = (): boolean => {
  try {
    return globalThis.localStorage?.getItem(CLAVE_VISIBLE) === 'si'
  } catch {
    return false
  }
}

export function recordarVisible(visible: boolean): void {
  try {
    globalThis.localStorage?.setItem(CLAVE_VISIBLE, visible ? 'si' : 'no')
  } catch {
    /* sin almacenamiento: se pregunta cada vez */
  }
  // Si dejó de tenerlo (otra cuenta en el mismo equipo), nunca se queda trabajando desde él.
  if (!visible && enEspacioPersonal()) guardar(DESPACHO)
}

export function olvidarVisible(): void {
  try {
    globalThis.localStorage?.removeItem(CLAVE_VISIBLE)
  } catch {
    /* nada que olvidar */
  }
}

function guardar(valor: Activo): void {
  try {
    if (valor === DESPACHO) globalThis.localStorage?.removeItem(CLAVE)
    else globalThis.localStorage?.setItem(CLAVE, valor)
  } catch {
    /* sin almacenamiento: vale el despacho */
  }
  globalThis.dispatchEvent?.(new Event(EVENTO))
}

/**
 * Cambiar de emisor: se guarda y la app se vuelve a cargar en la portada. Recargar y no solo repintar es a propósito:
 * cada pantalla abierta pidió sus datos con el emisor de antes, y una ficha de un documento de la bancada no tiene
 * por qué seguir a la vista al pasar a lo personal.
 */
export function cambiarEmisor(valor: Activo, destino = '/'): void {
  if (valor === emisorActivo()) return
  guardar(valor)
  if (typeof location !== 'undefined') location.assign(destino)
}

/** Suscribirse al cambio (para repintar el menú de la cuenta). Devuelve la baja. */
export function alCambiarEmisor(f: () => void): () => void {
  globalThis.addEventListener?.(EVENTO, f)
  return () => globalThis.removeEventListener?.(EVENTO, f)
}

function esApi(url: string): boolean {
  try {
    const u = new URL(url, location.origin)
    return u.origin === location.origin && u.pathname.startsWith('/api/')
  } catch {
    return false
  }
}

let instalada = false

/** Envuelve `fetch` una vez: toda petición a la API propia dice desde qué emisor se la hace. */
export function instalarCabecera(): void {
  if (instalada || typeof window === 'undefined') return
  instalada = true
  const original = window.fetch.bind(window)
  window.fetch = (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url
    if (!esApi(url)) return original(entrada, init)
    const activo = emisorActivo()
    const cabeceras = new Headers(init?.headers ?? (entrada instanceof Request ? entrada.headers : undefined))
    cabeceras.set(CABECERA, activo)
    // Nada de lo personal se guarda en el caché HTTP del navegador.
    return esPersonal(activo)
      ? original(entrada, { ...init, headers: cabeceras, cache: 'no-store' })
      : original(entrada, { ...init, headers: cabeceras })
  }
}
