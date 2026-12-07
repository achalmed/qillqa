/**
 * QINTI DICE LOS TEXTOS COMPLETOS (2026-11-25, Edison: «este tipo de cosas que Qinti lo diga, en todo Qillqa, de forma
 * predeterminada, pero se puede cambiar en su configuración»). Lo que se ve al pasar por encima de algo cortado (un asunto, un
 * nombre largo) lo dice ella en vez del recuadro junto al cursor. Solo lo que completa un texto: el rótulo de un botón sigue a su
 * lado. Si no puede (oculta, en concentración, en el celular, con una ventana encima), vuelve el recuadro de siempre.
 * Lo usan AvisoAlPasar (el `Tooltip` de toda la web) y Qinti (los `title` del navegador). Pruebas en pruebas/qinti.test.ts.
 */
export const EVENTO_LECTURA_QINTI = 'qillqa:qinti-lectura'
/** Lo que se espera encima antes de que hable: al recorrer una lista no parlotea. */
export const ESPERA_LECTURA = 280
/** A partir de aquí, el rótulo de un icono ya no es un rótulo: es una explicación, y la dice ella. */
export const ROTULO_LARGO = 28

/** ¿Es un texto que completa lo que se ve? Largo, y sobre algo que ya tiene letras (no un icono). Pura. */
export function completaTexto(texto: string, visible: string): boolean {
  const t = texto.trim()
  return t.length >= 24 && visible.trim().length >= 8
}

let puede = false
export const qintiPuedeLeer = (si: boolean): void => { puede = si; if (!si) callar() }

const ENCIMA = '.MuiModal-root, .MuiPopper-root, [role=dialog], [data-sin-qinti]'
/**
 * ¿Lo dice ella? Por omisión solo los textos que completan algo cortado; un icono lleva su rótulo al lado.
 * Con `data-qinti` en el elemento (o en algo que lo contenga) lo dice igual aunque sea un icono: lo pide la
 * marca de observación, cuyo recuadro negro se montaba sobre la tarjeta que ella misma abre (Edison,
 * 2026-11-28: «eso debe decirlo la mascota, para que no se tapen»).
 */
export function loDiceQinti(el: Element, texto: string): boolean {
  if (!puede || document.fullscreenElement || el.closest(ENCIMA)) return false
  if (el.closest('[data-qinti]') !== null) return true
  if (completaTexto(texto, el.textContent ?? '')) return true
  // Un rótulo LARGO sobre un icono: el recuadro negro se vuelve un párrafo flotante que se monta
  // sobre lo que el botón va a cambiar (Edison, 2026-11-28, sobre el «+» del editor: «tanta cosa
  // con ese mensaje de fondo negro, eso debe decir la mascota Qinti»). Lo corto —«Negrita
  // (Ctrl+B)»— se queda al lado del botón, que es donde sirve.
  return texto.trim().length >= ROTULO_LARGO
}

let reloj = 0
let dueno: unknown = null
/** La dirá en un momento; `quien` es quien la pidió, para callarla solo si es suya. */
export function leer(texto: string, quien: unknown): void {
  window.clearTimeout(reloj)
  dueno = quien
  reloj = window.setTimeout(() => window.dispatchEvent(new CustomEvent<string | null>(EVENTO_LECTURA_QINTI, { detail: texto })), ESPERA_LECTURA)
}
export function callar(quien?: unknown): void {
  if (quien !== undefined && quien !== dueno) return
  window.clearTimeout(reloj)
  dueno = null
  window.dispatchEvent(new CustomEvent<string | null>(EVENTO_LECTURA_QINTI, { detail: null }))
}

/** Los `title` del navegador: se apartan mientras se está encima (si no, saldrían los dos) y se devuelven al salir. */
export function oirTitulos(): () => void {
  let actual: { el: Element; titulo: string } | null = null
  const soltar = () => {
    if (!actual) return
    if (!actual.el.hasAttribute('title')) actual.el.setAttribute('title', actual.titulo)
    callar(actual.el)
    actual = null
  }
  const entra = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return
    const t = e.target as Element | null
    if (actual && t && actual.el.contains(t)) return
    soltar()
    const el = t?.closest?.('[title]')
    const titulo = el?.getAttribute('title') ?? ''
    if (!el || !titulo || !loDiceQinti(el, titulo)) return
    actual = { el, titulo }
    el.removeAttribute('title')
    leer(titulo, el)
  }
  const sale = (e: PointerEvent) => { if (actual && !actual.el.contains(e.relatedTarget as Node | null)) soltar() }
  document.addEventListener('pointerover', entra, true)
  document.addEventListener('pointerout', sale, true)
  // Al pulsar se va: ya se está haciendo otra cosa.
  document.addEventListener('pointerdown', soltar, true)
  return () => {
    soltar()
    document.removeEventListener('pointerover', entra, true)
    document.removeEventListener('pointerout', sale, true)
    document.removeEventListener('pointerdown', soltar, true)
  }
}
