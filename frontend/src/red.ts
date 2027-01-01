/**
 * LA RED PARA GUARDAR EN EL EQUIPO (2026-12-25): cuándo se baja lo que todavía no hace falta (el código de todas las
 * páginas y los datos de la copia del equipo).
 *
 * Antes se usaba `redHolgada` (sinconexion.ts), que descarta lo que Chrome estima en «3g». Pero Chrome lo estima por la
 * DEMORA, no por la velocidad: el enlace de la entidad suma casi un segundo a cada ida y vuelta, así que todo equipo
 * remoto quedaba en «3g» con buena señal y su copia sin conexión no se completaba nunca (medido: 56 archivos de la
 * aplicación, y ahí se quedaba). Aquí solo lo impiden el ahorro de datos y una red 2G; quien está trabajando se cuida
 * bajando de a poco. `redHolgada` sigue valiendo para el ritmo de los sondeos (ritmo.ts).
 *
 * public/sw.js aplica la MISMA regla (`redParaCopia`): se cambian juntas (pruebas/copiaEquipo.test.ts lo comprueba).
 */
export type ConexionRed = { saveData?: boolean; effectiveType?: string; type?: string }

export function redParaCopia(conexion: ConexionRed | null | undefined): boolean {
  if (!conexion) return true
  if (conexion.saveData) return false
  return !['slow-2g', '2g'].includes(conexion.effectiveType ?? '')
}

/** Los archivos (PDF) pesan: solos, no con los datos del celular. Si no se sabe el tipo de red (una PC), sí. */
export const redParaArchivos = (conexion: ConexionRed | null | undefined): boolean => redParaCopia(conexion) && conexion?.type !== 'cellular'

export const conexionActual = (): ConexionRed | undefined =>
  (globalThis.navigator as (Navigator & { connection?: ConexionRed }) | undefined)?.connection
