/**
 * QUITAR LAS BARRAS DEL NAVEGADOR (2026-12-11, Edison, en Zen: «quiero instalar como web todo Qillqa; esas barras
 * superiores del navegador están ocupando espacio»). Dos caminos, los dos desde el menú de la cuenta:
 *
 * - PANTALLA COMPLETA: sirve en todos los navegadores, también en Zen y Firefox, que no instalan aplicaciones web. La
 *   pide la ventana de más afuera (en la vista dividida, la que contiene los paneles), o solo se agrandaría un panel.
 * - INSTALAR: solo donde el navegador lo ofrece (Chrome, Edge, Brave). Una página no puede instalarse por su cuenta:
 *   el navegador avisa con «beforeinstallprompt» que está dispuesto, y aquí se guarda ese ofrecimiento para usarlo al
 *   pulsar. Si nunca llega (Firefox, Zen, o ya instalada), la opción no se muestra.
 */
import { useEffect, useState } from 'react'

/** La ventana de afuera si es del mismo sitio (la vista dividida); si no, esta. */
function afuera(): Window {
  try {
    if (window.top && window.top.location.origin === window.location.origin) return window.top
  } catch {
    /* otro sitio nos contiene: se usa esta ventana */
  }
  return window
}

export const enPantallaCompleta = (): boolean => afuera().document.fullscreenElement !== null

export async function alternarPantallaCompleta(): Promise<void> {
  const d = afuera().document
  try {
    if (d.fullscreenElement) await d.exitFullscreen()
    else await d.documentElement.requestFullscreen({ navigationUI: 'hide' })
  } catch {
    /* el navegador no lo permitió: no hay nada que deshacer */
  }
}

/** ¿Está en pantalla completa? Se entera aunque se salga con Esc o con F11. */
export function usePantallaCompleta(): boolean {
  const [completa, setCompleta] = useState(enPantallaCompleta)
  useEffect(() => {
    const d = afuera().document
    const f = () => setCompleta(d.fullscreenElement !== null)
    d.addEventListener('fullscreenchange', f)
    return () => d.removeEventListener('fullscreenchange', f)
  }, [])
  return completa
}

// --- instalar -------------------------------------------------------------------------------------------------------
interface Ofrecimiento extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
let ofrecido: Ofrecimiento | null = null
const oyentes = new Set<() => void>()
const avisar = () => oyentes.forEach((f) => f())
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ofrecido = e as Ofrecimiento; avisar() })
  window.addEventListener('appinstalled', () => { ofrecido = null; avisar() })
}

/** ¿El navegador ofrece instalar Qillqa ahora mismo? */
export function usePuedeInstalar(): boolean {
  const [puede, setPuede] = useState(() => ofrecido !== null)
  useEffect(() => {
    const f = () => setPuede(ofrecido !== null)
    oyentes.add(f)
    return () => { oyentes.delete(f) }
  }, [])
  return puede
}

export async function instalar(): Promise<void> {
  const o = ofrecido
  if (!o) return
  await o.prompt()
  if ((await o.userChoice).outcome === 'accepted') { ofrecido = null; avisar() }
}

/** ¿Ya corre como aplicación instalada (sin barras del navegador)? */
export const comoAplicacion = (): boolean =>
  typeof window !== 'undefined' && (window.matchMedia('(display-mode: standalone)').matches || window.matchMedia('(display-mode: window-controls-overlay)').matches)
