/**
 * Seleccionar texto en un PDF sin que salte a toda la hoja (2026-12-31, Edison). Cada renglón de la capa de texto de pdf.js
 * es un trozo suelto: al pasar el puntero por un blanco se toca la capa y no un renglón, y el navegador extiende la
 * selección hasta el comienzo (o el final) de la hoja. Como el visor de pdf.js, cada capa lleva un «fin» que no se puede
 * seleccionar y que, mientras se selecciona, cubre los blancos por debajo de los renglones. Firefox se queda entonces en lo
 * último seleccionado; en los demás el fin se pone además junto al extremo que se mueve, para que no haya nada que saltar.
 * Los estilos están en `ESTILO_CAPA_TEXTO` de `VisorAvanzado.tsx`.
 */
const capas = new Map<HTMLElement, HTMLElement>()
let arrastrando = false
let previo: Range | null = null
let corte: AbortController | null = null

/** ¿Se mueve el comienzo de la selección (se arrastra hacia arriba) o su final? */
export function seMueveElComienzo(actual: Pick<Range, 'endContainer' | 'endOffset' | 'startContainer' | 'startOffset'>, antes: typeof actual | null): boolean {
  if (!antes) return false
  const fin = actual.endContainer === antes.endContainer && actual.endOffset === antes.endOffset
  const cruzo = actual.endContainer === antes.startContainer && actual.endOffset === antes.startOffset
  return fin || cruzo
}

function soltar(capa: HTMLElement, fin: HTMLElement) {
  if (fin.parentNode !== capa || fin.nextSibling) capa.append(fin)
  fin.style.width = ''
  fin.style.height = ''
  capa.classList.remove('selecting')
}

/** El puntero sigue apretado: lo seleccionado aún no es definitivo. */
export const seleccionando = () => arrastrando

/** Devuelve cada fin a su sitio (sin superficie): antes de medir lo seleccionado, o su caja contaría como texto. */
export const soltarCapas = () => capas.forEach((fin, capa) => soltar(capa, fin))

function alCambiar() {
  const s = document.getSelection()
  if (!s?.rangeCount) { soltarCapas(); return }
  const rango = s.getRangeAt(0)
  let alguna = false
  for (const [capa, fin] of capas) {
    if (!s.isCollapsed && rango.intersectsNode(capa)) { capa.classList.add('selecting'); alguna = true }
    else if (!arrastrando) soltar(capa, fin)
  }
  if (!alguna) { previo = null; return }
  const primero = capas.values().next().value
  if (primero && getComputedStyle(primero).getPropertyValue('-moz-user-select') === 'none') return        // Firefox
  const comienzo = seMueveElComienzo(rango, previo)
  const nodo = comienzo ? rango.startContainer : rango.endContainer
  const extremo = nodo.nodeType === Node.TEXT_NODE ? nodo.parentElement : nodo as HTMLElement
  const capa = extremo?.parentElement?.closest<HTMLElement>('.textLayer')
  const fin = capa && capas.get(capa)
  if (capa && fin && extremo && extremo !== fin) {
    fin.style.width = `${capa.clientWidth}px`
    fin.style.height = `${capa.clientHeight}px`
    const sitio = comienzo ? extremo : extremo.nextSibling
    if (sitio !== fin && fin.nextSibling !== extremo) extremo.parentElement?.insertBefore(fin, sitio)
  }
  previo = rango.cloneRange()
}

const soltarFuera = () => { document.body.style.userSelect = '' }

function escuchar() {
  corte = new AbortController()
  const { signal } = corte
  const termina = () => { arrastrando = false; previo = null; soltarFuera(); soltarCapas() }
  document.addEventListener('pointerdown', (e) => {
    arrastrando = e.pointerType === 'mouse' && e.button === 0
    previo = null
    const capa = arrastrando ? (e.target as Element | null)?.closest?.<HTMLElement>('.textLayer') : null
    if (!capa || !capas.has(capa)) return
    capa.classList.add('selecting')
    // Al pasarse del borde de la hoja tampoco salta: mientras se arrastra, fuera del texto del PDF nada se selecciona.
    document.body.style.userSelect = 'none'
  }, { signal, capture: true })
  document.addEventListener('pointerup', termina, { signal, capture: true })
  document.addEventListener('pointercancel', termina, { signal, capture: true })
  window.addEventListener('blur', termina, { signal })
  document.addEventListener('selectionchange', alCambiar, { signal })
}

/** Prepara una capa de texto ya dibujada; devuelve cómo soltarla. */
export function prepararSeleccion(capa: HTMLElement): () => void {
  const fin = document.createElement('div')
  fin.className = 'endOfContent'
  capa.append(fin)
  capas.set(capa, fin)
  if (!corte) escuchar()
  return () => {
    capas.delete(capa)
    if (!capas.size) { corte?.abort(); corte = null; arrastrando = false; previo = null; soltarFuera() }
  }
}
