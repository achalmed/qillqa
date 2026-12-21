/**
 * LA VERSIÓN NUEVA LLEGA SOLA (2026-12-15, Edison, desde el celular: «nunca avisó que había actualización… se supone que
 * debe actualizarse, no esperar refrescar; en todo caso notificar»). Publicar dejaba la versión nueva en el servidor, y
 * las pestañas abiertas y la aplicación del celular seguían con la de antes hasta que alguien recargara: solo lo decía
 * `scripts/aviso.sh`, que hay que acordarse de correr.
 *
 * Cada página compara su propio archivo de entrada con el de `/version.json` (lo escribe cada build): al volver a ella,
 * al recuperar la red y cada tanto. Si hay otra:
 *   · sin nadie mirando (en segundo plano, o al volver tras un rato) y sin nada a medias, se recarga sola;
 *   · en uso, o con algo escrito, sale un aviso con «Actualizar» (componentes/AvisoVersion.tsx) y decide la persona.
 * «Nada a medias» es estricto: una pantalla de consulta (RUTAS_DE_CONSULTA), sin haber escrito ni elegido nada en ella,
 * sin ventanas abiertas, editores embebidos ni un video o audio en marcha.
 */

/** Pantallas que solo muestran: recargarlas no pierde trabajo. Un editor, un estudio o un informe a medio armar, no; el
 *  chat y la Mediateca tampoco, porque graban y suben sin dejar rastro en un campo. */
export const RUTAS_DE_CONSULTA: readonly string[] = ['/', '/login', '/agenda', '/gestion-publica', '/tareas', '/documentos', '/recibidos', '/directorio', '/proyectos']

/** La marca de un build: los 8 primeros caracteres del hash de su archivo de entrada (vite.publicacion.ts §3). Pura. */
export function marcaDeEntrada(ruta: string | null | undefined): string | null {
  return /-([A-Za-z0-9_-]{6,})\.js(?:\?.*)?$/.exec(ruta?.split('/').pop() ?? '')?.[1]?.slice(0, 8) ?? null
}

/** ¿La publicada es otra que la que corre? Sin alguna de las dos, no se afirma nada. Pura. */
export function esOtra(propia: string | null, publicada: string | null | undefined): boolean {
  if (!propia || !publicada) return false
  return publicada.replace(/^\d+-/, '') !== propia
}

export interface Situacion {
  ruta: string
  /** Se escribió, eligió o soltó algo desde que se entró en esta pantalla. */
  tocada: boolean
  /** Hay una ventana, un editor embebido, un campo enfocado o algo sonando. */
  ocupada: boolean
}

/** ¿Se puede recargar sin perder nada? Pura. */
export const nadaAMedias = (s: Situacion): boolean => !s.tocada && !s.ocupada && RUTAS_DE_CONSULTA.includes(s.ruta.replace(/(.)\/+$/, '$1'))

/** Cuánto tiempo fuera cuenta como «volver»: menos, es mirar otra aplicación un momento. */
export const AUSENCIA_MS = 20_000

/** Qué hacer con una versión nueva. `intentada`: ya se recargó por ella y volvió la misma (red lenta): solo avisar. Pura. */
export function decidir(s: Situacion, visible: boolean, ausenteMs: number, intentada: boolean): 'recargar' | 'avisar' {
  return nadaAMedias(s) && !intentada && (!visible || ausenteMs >= AUSENCIA_MS) ? 'recargar' : 'avisar'
}
