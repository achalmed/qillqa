/**
 * Aviso breve en el momento (2026-10-18): «Se guardará cuando vuelva la conexión». Lo pinta
 * `componentes/AvisoBreve.tsx` (en el marco) unos segundos, abajo, sin alarmar. Para lo que una
 * pantalla no puede decir en su propio lugar (un diálogo que se cierra, una lista sin aviso).
 */
export const EVENTO_AVISO_BREVE = 'qillqa:aviso-breve'

export const SE_GUARDARA = 'Se guardará cuando vuelva la conexión.'

/** Lo que el aviso deja hacer de un toque: casi siempre «Deshacer» (2026-12-13). */
export interface AccionAviso {
  etiqueta: string
  alHacer: () => void
}
export interface DetalleAviso {
  texto: string
  accion?: AccionAviso
}

/** Con `accion`, el aviso dura más y lleva su botón: lo que se acaba de hacer se deshace sin buscar dónde. */
export function avisoBreve(texto: string, accion?: AccionAviso): void {
  window.dispatchEvent(new CustomEvent<DetalleAviso>(EVENTO_AVISO_BREVE, { detail: { texto, accion } }))
}
