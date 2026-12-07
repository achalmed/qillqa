/**
 * EL RITMO DE LAS CONSULTAS DE FONDO (red lenta, 2026-11-21).
 *
 * Cada pestaña pregunta sola, de fondo: la presencia (quién está en línea), los avisos de la campana, el anuncio
 * central y el registro de uso, cada 30 s. Medido ese día en `logs/api.log`: unas cuatro peticiones pequeñas por
 * pestaña visible cada 30 s, y la presencia cada 30 s también en las pestañas OCULTAS. Con la conexión del servidor
 * (unos 650 KB/s compartidos, ~0,9 s por petición por el enlace público) y un celular con señal débil, cada una
 * compite con lo que la persona está abriendo.
 *
 * Juntarlas en una sola consulta se pensó y se dejó: pide un endpoint nuevo (y reiniciar la API), y por el enlace
 * público ya viajan juntas en la misma conexión, así que ahorra poco. Lo que sí alivia la red es preguntar MENOS
 * cuando no hace falta tanto:
 *
 *   · con red lenta (`redHolgada` de sinconexion.ts: «ahorro de datos» o 2G/3G), los avisos cada 90 s y la presencia
 *     cada 50 s;
 *   · con la pestaña oculta, la presencia cada 120 s (los avisos ya no preguntan ocultos).
 *
 * Los umbrales del servidor lo permiten (backend/app/servicios/presencia.py): «en línea» dura 75 s desde el último
 * latido visible, así que 50 s deja margen a una petición lenta; una pestaña oculta ya es «ausente», que dura 10 min.
 * El intervalo se recalcula en cada vuelta: si la red mejora o empeora, el ritmo cambia solo.
 */
import { redHolgada, type Conexion } from './sinconexion.ts'

export const RITMO = {
  /** Avisos, anuncio y uso: con buena red y con red lenta. */
  avisos: { holgada: 30_000, lenta: 90_000 },
  /** Presencia: visible con buena red, visible con red lenta y oculta (con cualquier red). */
  presencia: { holgada: 30_000, lenta: 50_000, oculta: 120_000 },
} as const

/** Cada cuánto preguntar por los avisos. Pura. */
export function intervaloAvisos(holgada: boolean): number {
  return holgada ? RITMO.avisos.holgada : RITMO.avisos.lenta
}

/** Cada cuánto latir la presencia. Pura. */
export function intervaloPresencia(visible: boolean, holgada: boolean): number {
  if (!visible) return RITMO.presencia.oculta
  return holgada ? RITMO.presencia.holgada : RITMO.presencia.lenta
}

/** ¿La red de este aparato es holgada ahora? (sin la API de red, como Firefox y Safari: sí). */
export function redHolgadaAhora(): boolean {
  if (typeof navigator === 'undefined') return true
  return redHolgada((navigator as Navigator & { connection?: Conexion }).connection)
}

/**
 * Llama a `fn` cada `intervalo()` milisegundos, recalculado en cada vuelta (un `setTimeout` encadenado, no un
 * `setInterval` fijo). `ahora` la llama en el acto y vuelve a contar desde ahí: al volver a una pestaña oculta, el
 * próximo latido no puede quedar a 120 s (pasados 75 s el servidor la daría por ausente).
 */
export function cadaTanto(fn: () => void, intervalo: () => number): { ahora: () => void; detener: () => void } {
  let reloj = 0
  let vivo = true
  const armar = () => {
    window.clearTimeout(reloj)
    if (vivo) reloj = window.setTimeout(vuelta, intervalo())
  }
  const vuelta = () => {
    if (!vivo) return
    fn()
    armar()
  }
  armar()
  return {
    ahora: vuelta,
    detener: () => {
      vivo = false
      window.clearTimeout(reloj)
    },
  }
}
