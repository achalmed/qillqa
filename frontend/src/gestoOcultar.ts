/**
 * OCULTAR CON UN GESTO (2026-11-25, Edison: «con un solo movimiento debo ocultarlo, sea con el mouse o con el dedo»). Se desliza a
 * un lado (o hacia donde se permita) y se va; con poco, vuelve a su sitio. Vale igual con el ratón, el dedo o el lápiz.
 * Lo usan los avisos de abajo (AvisoConGesto), la campana y Qinti. La decisión es pura: pruebas en pruebas/gestoOcultar.test.ts.
 */
import type React from 'react'

/** Hasta dónde hay que llevarlo, y lo que vale un golpe corto y rápido. */
export const LEJOS = 64
const GOLPE = { largo: 22, velocidad: 0.45 }
/** Menos que esto es un toque. */
export const TOQUE = 6

/** ¿Se oculta? `dx`, `dy`: lo movido; `ms`: en cuánto. Solo cuenta el eje permitido. */
export function seOculta(dx: number, dy: number, ms: number, ejes: 'x' | 'xy'): boolean {
  if (ejes === 'x' && Math.abs(dy) > Math.abs(dx)) return false
  const largo = ejes === 'x' ? Math.abs(dx) : Math.hypot(dx, dy)
  return largo >= LEJOS || (largo >= GOLPE.largo && largo / Math.max(1, ms) >= GOLPE.velocidad)
}

const INTERACTIVO = 'button, a, input, textarea, select, [role=button], [role=link], [contenteditable=true]'

/** Los manejadores para poner en un elemento. `mueve`: lo que se desplaza (por omisión, él mismo). */
export function gestoOcultar({ alOcultar, ejes = 'xy', mueve = (e) => e, alTocar = false }: {
  alOcultar: () => void
  ejes?: 'x' | 'xy'
  mueve?: (e: HTMLElement) => HTMLElement | null
  /** También con un toque o un clic donde no hay botones. */
  alTocar?: boolean
}) {
  let ini: { x: number; y: number; t: number; id: number; el: HTMLElement; interactivo: boolean; movio: boolean } | null = null
  const suelta = (el: HTMLElement) => { el.style.transition = 'transform .2s ease, opacity .2s ease'; el.style.transform = ''; el.style.opacity = '' }
  const vete = (el: HTMLElement, dx: number, dy: number) => {
    const l = Math.max(1, Math.hypot(dx, dy))
    el.style.transition = 'transform .16s ease-in, opacity .16s ease-in'
    el.style.transform = `translate(${(dx / l) * 260}px, ${(dy / l) * 160}px)`
    el.style.opacity = '0'
    // Si quien lo muestra decide dejarlo, vuelve a verse.
    window.setTimeout(() => { alOcultar(); window.setTimeout(() => { if (el.isConnected) suelta(el) }, 500) }, 140)
  }
  return {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      const el = mueve(e.currentTarget)
      if (!el || (e.pointerType === 'mouse' && e.button !== 0)) return
      ini = { x: e.clientX, y: e.clientY, t: e.timeStamp, id: e.pointerId, el, interactivo: Boolean((e.target as Element).closest?.(INTERACTIVO)), movio: false }
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      if (!ini || ini.id !== e.pointerId) return
      const dx = e.clientX - ini.x
      const dy = ejes === 'x' ? 0 : e.clientY - ini.y
      if (!ini.movio) {
        if (Math.hypot(dx, dy) < TOQUE) return
        ini.movio = true
        try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* ya se soltó */ }
        ini.el.style.transition = 'none'
      }
      e.preventDefault()
      ini.el.style.transform = `translate(${dx}px, ${dy}px)`
      ini.el.style.opacity = String(Math.max(0.35, 1 - Math.hypot(dx, dy) / 260))
    },
    onPointerUp: (e: React.PointerEvent<HTMLElement>) => {
      const i = ini
      ini = null
      if (!i || i.id !== e.pointerId) return
      const dx = e.clientX - i.x
      const dy = e.clientY - i.y
      if (!i.movio) { if (alTocar && !i.interactivo) vete(i.el, 1, 0); return }
      if (seOculta(dx, dy, e.timeStamp - i.t, ejes)) vete(i.el, dx, ejes === 'x' ? 0 : dy)
      else suelta(i.el)
    },
    onPointerCancel: () => { if (ini) suelta(ini.el); ini = null },
    // Lo que se arrastró no es un clic: no abre el botón que quedó debajo.
    onClickCapture: (e: React.MouseEvent<HTMLElement>) => {
      const el = mueve(e.currentTarget)
      // «none» es lo que deja la entrada de MUI (Grow) al terminar: no es un arrastre, y tragarse ese clic dejaba
      // sin efecto a todo botón dentro de un aviso (2026-12-13, al estrenar «Deshacer»).
      if (el && el.style.transform && el.style.transform !== 'none') { e.stopPropagation(); e.preventDefault() }
    },
    onDragStart: (e: React.DragEvent) => e.preventDefault(),
  }
}
