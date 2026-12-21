/**
 * QUÉ AVISOS LLEGAN AL TELÉFONO, por clase (2026-12-21; servidor en `backend/app/servicios/clases_aviso.py`, que pone
 * los nombres y el orden). Es de la cuenta: vale en todos sus dispositivos. La campana no cambia. Lo puro, con prueba en
 * `pruebas/clasesAvisos.test.ts`.
 */
export interface ClaseAvisoPush {
  clave: string
  nombre: string
  detalle: string
  activa: boolean
}

/** «Todos», «Todos, menos “Agenda” y “Mensajes”», «Solo “Plazos”», «4 de 9» o «Ninguno». */
export function resumenClases(clases: readonly ClaseAvisoPush[]): string {
  const si = clases.filter((c) => c.activa)
  const no = clases.filter((c) => !c.activa)
  const juntar = (xs: readonly ClaseAvisoPush[]) => xs.map((c) => `“${c.nombre}”`).join(' y ')
  if (!no.length) return 'Todos'
  if (!si.length) return 'Ninguno'
  if (no.length <= 2) return `Todos, menos ${juntar(no)}`
  if (si.length <= 2) return `Solo ${juntar(si)}`
  return `${si.length} de ${clases.length}`
}
