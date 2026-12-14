/**
 * CTRL+F BUSCA EN EL MÓDULO (2026-12-13). Edison, con cuatro paneles a la vista: «cuando haga Ctrl+F debería abrir el
 * buscador del módulo activo, no el del navegador». Si la pantalla tiene un buscador a la vista, el atajo lo enfoca (o
 * pulsa su botón); si no lo tiene, el atajo sigue siendo del navegador. Con el buscador ya enfocado, un segundo Ctrl+F
 * también pasa al navegador: es la salida para buscar en el texto de la página.
 */
const CAMPOS = 'input[type="search"], input[placeholder^="Buscar" i], input[aria-label^="Buscar" i], textarea[placeholder^="Buscar" i]'
const BOTONES = 'button[aria-label^="Buscar" i], [role="button"][aria-label^="Buscar" i]'

const aLaVista = (e: Element): boolean => {
  const r = e.getBoundingClientRect()
  if (r.width < 2 || r.height < 2) return false
  const v = (e.ownerDocument.defaultView ?? window).getComputedStyle(e)
  return v.visibility !== 'hidden' && v.display !== 'none' && !(e as HTMLInputElement).disabled
}

/** El buscador de la pantalla: dentro de la ventana abierta si hay una; un campo antes que un botón. */
export function buscadorDe(doc: Document): HTMLElement | null {
  const ventanas = [...doc.querySelectorAll<HTMLElement>('[role="dialog"]')].filter(aLaVista)
  const raiz: ParentNode = ventanas[ventanas.length - 1] ?? doc
  for (const selector of [CAMPOS, BOTONES]) {
    const hallado = [...raiz.querySelectorAll<HTMLElement>(selector)].find(aLaVista)
    if (hallado) return hallado
  }
  return null
}

/** Enfoca el buscador de la pantalla. Devuelve si lo hizo (falso: no hay, o ya estaba en él). */
export function buscarEnModulo(doc: Document): boolean {
  const b = buscadorDe(doc)
  if (!b || doc.activeElement === b) return false
  if (b instanceof HTMLInputElement || b instanceof HTMLTextAreaElement || /^(INPUT|TEXTAREA)$/.test(b.tagName)) {
    b.focus()
    ;(b as HTMLInputElement).select?.()
  } else b.click()
  return true
}

/** El atajo, en esta ventana. El visor de PDF tiene su propia búsqueda y la conserva. */
export function instalarBuscar(): () => void {
  const tecla = (e: KeyboardEvent) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'f' || e.defaultPrevented) return
    const en = e.target as HTMLElement | null
    if (en?.closest?.('[aria-label^="Visor:"]') || document.querySelector('[role="dialog"] [data-campo-hoja]')) return
    if (buscarEnModulo(document)) e.preventDefault()
  }
  window.addEventListener('keydown', tecla)
  return () => window.removeEventListener('keydown', tecla)
}
