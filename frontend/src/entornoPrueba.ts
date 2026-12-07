/**
 * QUÉ QILLQA ES ESTE (2026-11-28). Edison preguntó si la instancia de prueba podía ser un emisor más del menú de la
 * cuenta. No lo es —un emisor es quién firma dentro de la MISMA base; la de prueba es otro Qillqa entero, con su base,
 * sus cuentas y su token—, pero la pregunta destapó lo que sí faltaba: la instancia de prueba se ve idéntica a
 * producción, y lo único que las distingue es la dirección del navegador.
 *
 * Dos señales, porque una sola falla justo cuando importa:
 *
 *   esInstanciaPrueba   la de siempre, de COMPILACIÓN: `npm run dev` con el proxy apuntando al 8010. Se sabe antes de
 *                       pintar nada, pero no vale si la prueba se sirve con una compilación (`vite preview`).
 *   esPrueba()          la de EJECUCIÓN: lo dice el servidor en `/api/health` (`entorno`) y se recuerda en este
 *                       equipo, para que la banda no parpadee al abrir. Vale en cualquier forma de servir la web.
 *
 * Por omisión, producción: una banda de más asusta, pero una de menos engaña, así que solo se pinta con una señal
 * clara. El servidor: `backend/app/servicios/acerca.py::entorno`.
 */

// Vite comprueba los destinos efectivos de ambos proxies en su configuración.
declare const __QILLQA_PROXY_PRUEBA__: boolean
export const esInstanciaPrueba = import.meta.env.DEV && __QILLQA_PROXY_PRUEBA__

const CLAVE = 'qillqa_entorno'
const EVENTO = 'qillqa-entorno'

/** ¿Esta web está hablando con el Qillqa de prueba? */
export function esPrueba(): boolean {
  if (esInstanciaPrueba) return true
  try {
    return globalThis.localStorage?.getItem(CLAVE) === 'prueba'
  } catch {
    return false
  }
}

/** Lo que dijo `/api/health`. Guardarlo evita que la banda aparezca medio segundo tarde en cada pantalla. */
export function recordarEntorno(entorno: string | undefined): void {
  const valor = entorno === 'prueba' ? 'prueba' : 'produccion'
  try {
    if (globalThis.localStorage?.getItem(CLAVE) === valor) return
    globalThis.localStorage?.setItem(CLAVE, valor)
  } catch {
    return
  }
  globalThis.dispatchEvent?.(new Event(EVENTO))
}

/** Suscribirse al cambio (la primera respuesta del servidor, o cambiar de instancia en la misma pestaña). */
export function alCambiarEntorno(f: () => void): () => void {
  globalThis.addEventListener?.(EVENTO, f)
  return () => globalThis.removeEventListener?.(EVENTO, f)
}

let preguntado = false

/** Le pregunta al servidor, una vez por carga de la página. `/api/health` no pide sesión: también vale en el ingreso. */
export function preguntarEntorno(): void {
  if (preguntado || typeof fetch === 'undefined') return
  preguntado = true
  fetch('/api/health', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((d: { entorno?: string } | null) => { if (d) recordarEntorno(d.entorno) })
    .catch(() => {
      /* sin servidor no se decide nada: queda lo último que se supo */
    })
}
