/**
 * Tirar hacia abajo para actualizar (2026-12-21, Edison desde el A57: «cuando deslizo hacia abajo debería actualizarse»).
 *
 * Chrome trae el gesto, pero aquí no sale por dos razones: la app de Android abre Qillqa como aplicación instalada
 * (`display: standalone`), donde Chrome no lo ofrece, y la página corta el rebote con `overscroll-behavior-y: contain`
 * (theme.ts, 2026-12-14, también pedido de Edison). Por eso el gesto es propio y solo en pantallas táctiles.
 *
 * Arranca solo si el dedo empieza con la página arriba del todo y fuera de algo que se desplaza por su cuenta (una lista,
 * un panel), de un diálogo o de un campo de texto: así no le roba el gesto a nada. Pasado el umbral, al soltar,
 * `alActualizar` vuelve a montar la pantalla (cada una pide de nuevo lo suyo) y se comprueba otra vez el servidor.
 */
import { useEffect, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import CircularProgress from '@mui/material/CircularProgress'
import RefreshIcon from '@mui/icons-material/Refresh'
import { distanciaPara, esParaOtro, UMBRAL } from '../tirarParaActualizar'

/** ¿Este toque debe dejarse a otro? Algo con desplazamiento propio que no está arriba, un diálogo, un campo, un lienzo. */
function tocaOtraCosa(destino: EventTarget | null): boolean {
  let el = destino instanceof Element ? destino : null
  while (el && el !== document.body && el !== document.documentElement) {
    if (el.matches('input, textarea, select, [contenteditable=""], [contenteditable="true"], canvas, video, [data-sin-tirar]')) return true
    if (el.matches('.MuiModal-root, .MuiPopover-root, [role="dialog"]')) return true
    const estilo = getComputedStyle(el)
    if (/(auto|scroll)/.test(estilo.overflowY) && el.scrollHeight > el.clientHeight + 1 && el.scrollTop > 0) return true
    el = el.parentElement
  }
  return false
}

export default function TirarParaActualizar({ alActualizar }: { alActualizar: () => void | Promise<void> }) {
  const [distancia, setDistancia] = useState(0)
  const [actualizando, setActualizando] = useState(false)
  const inicio = useRef<{ x: number; y: number } | null>(null)
  const actual = useRef(0)
  const ocupado = useRef(false)
  const accion = useRef(alActualizar)
  accion.current = alActualizar

  useEffect(() => {
    if (!window.matchMedia('(pointer: coarse)').matches) return
    const empezar = (e: TouchEvent) => {
      inicio.current = null
      if (ocupado.current || e.touches.length !== 1 || window.scrollY > 0) return
      if (document.body.style.overflow === 'hidden' || tocaOtraCosa(e.target)) return
      inicio.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
    }
    const mover = (e: TouchEvent) => {
      const i = inicio.current
      if (!i) return
      const dx = e.touches[0].clientX - i.x
      const dy = e.touches[0].clientY - i.y
      if (actual.current === 0 && esParaOtro(dx, dy)) { inicio.current = null; return }
      if (window.scrollY > 0) { inicio.current = null; actual.current = 0; setDistancia(0); return }
      actual.current = distanciaPara(dy)
      setDistancia(actual.current)
    }
    const soltar = () => {
      if (!inicio.current) return
      inicio.current = null
      const listo = actual.current >= UMBRAL
      actual.current = 0
      if (!listo) { setDistancia(0); return }
      ocupado.current = true
      setActualizando(true)
      setDistancia(UMBRAL * 0.75)
      const minimo = new Promise((r) => setTimeout(r, 600))   // que se vea que pasó algo, aunque sea instantáneo
      Promise.allSettled([Promise.resolve().then(() => accion.current()), minimo]).then(() => {
        ocupado.current = false
        setActualizando(false)
        setDistancia(0)
      })
    }
    window.addEventListener('touchstart', empezar, { passive: true })
    window.addEventListener('touchmove', mover, { passive: true })
    window.addEventListener('touchend', soltar)
    window.addEventListener('touchcancel', soltar)
    return () => {
      window.removeEventListener('touchstart', empezar)
      window.removeEventListener('touchmove', mover)
      window.removeEventListener('touchend', soltar)
      window.removeEventListener('touchcancel', soltar)
    }
  }, [])

  if (distancia === 0 && !actualizando) return null
  const avance = Math.min(1, distancia / UMBRAL)
  return (
    <Box aria-live="polite" aria-label={actualizando ? 'Actualizando' : undefined}
      sx={{
        position: 'fixed', left: '50%', top: 'calc(env(safe-area-inset-top) + 8px)', zIndex: (t) => t.zIndex.appBar + 1,
        width: 40, height: 40, ml: '-20px', borderRadius: '50%', bgcolor: 'background.paper', boxShadow: 3,
        display: 'flex', alignItems: 'center', justifyContent: 'center', color: avance >= 1 ? 'primary.main' : 'text.secondary',
        transform: `translateY(${distancia}px)`, opacity: Math.max(0.3, avance),
        transition: inicio.current ? 'none' : 'transform .2s ease, opacity .2s ease', pointerEvents: 'none',
      }}>
      {actualizando
        ? <CircularProgress size={22} color="inherit" />
        : <RefreshIcon sx={{ fontSize: 24, transform: `rotate(${avance * 270}deg)` }} />}
    </Box>
  )
}
