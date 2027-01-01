/** EL FONDO (2026-11-25; src/fondo.ts): quieto, detrás de todo. El servidor dice cuál le toca a esta cuenta. */
import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import Box from '@mui/material/Box'
import { keyframes } from '@mui/material/styles'
import { MODO, TEMA } from '../paleta'
import { api, sesionVigente } from '../api'
import { rutaSinQinti } from '../qinti'
import { cielo, esSobrio, EVENTO_FONDO, GRANO, leerFondo, minutoDe, ponerFondo, sanearFondo, type ColorFondo } from '../fondo'

/** Lo que tarda una luz en dar paso a otra al elegirla. */
const PASO = 700
const entra = keyframes({ from: { opacity: 0 }, to: { opacity: 1 } })
const sale = keyframes({ from: { opacity: 1 }, to: { opacity: 0 } })

export default function Fondo() {
  const [{ color, previo }, setLuz] = useState<{ color: ColorFondo; previo: ColorFondo | null }>(() => ({ color: leerFondo(), previo: null }))
  const [minuto, setMinuto] = useState(() => minutoDe(new Date()))
  const reloj = useRef(0)
  useEffect(() => {
    const cambio = (e: Event) => {
      const nuevo = (e as CustomEvent<ColorFondo>).detail
      setMinuto(minutoDe(new Date()))
      setLuz((l) => (l.color === nuevo ? l : { color: nuevo, previo: l.color }))
      clearTimeout(reloj.current)
      reloj.current = window.setTimeout(() => setLuz((l) => ({ ...l, previo: null })), PASO)
    }
    window.addEventListener(EVENTO_FONDO, cambio)
    return () => { window.removeEventListener(EVENTO_FONDO, cambio); clearTimeout(reloj.current) }
  }, [])
  // Según la hora: se mira cada minuto y al volver a la pestaña (en segundo plano los relojes se atrasan).
  useEffect(() => {
    if (color !== 'hora') return
    const mirar = () => { if (!document.hidden) setMinuto(minutoDe(new Date())) }
    const cada = window.setInterval(mirar, 60_000)
    document.addEventListener('visibilitychange', mirar)
    return () => { clearInterval(cada); document.removeEventListener('visibilitychange', mirar) }
  }, [color])
  // Al entrar o salir de la sesión no se recarga la página: se vuelve a mirar en cada dirección y, con sesión, se pregunta al
  // servidor (como mucho cada diez minutos). Nunca en el ingreso ni en lo público: ahí un 401 sería «cerrar sesión».
  const { pathname } = useLocation()
  const preguntado = useRef({ token: '', en: 0 })
  useEffect(() => {
    const ahora = leerFondo()
    setLuz((l) => (l.color === ahora ? l : { color: ahora, previo: null }))
    const token = localStorage.getItem('qillqa_token') ?? ''
    if (!sesionVigente() || rutaSinQinti(pathname) || (preguntado.current.token === token && Date.now() - preguntado.current.en < 600_000)) return
    preguntado.current = { token, en: Date.now() }
    api<{ fondo: string }>('/api/cuenta/fondo').then((r) => ponerFondo(sanearFondo(r.fondo))).catch(() => {})
  }, [pathname])
  // En el tema de color el fondo es del módulo (color.ts, `fondoDeModulo`): el de la cuenta desentonaría con su matiz.
  if (TEMA === 'color') return null
  if (color === 'ninguno' && !previo) return null
  const capa = (c: ColorFondo, animacion: string) => c !== 'ninguno' && (
    <Box key={c} sx={{ position: 'absolute', inset: 0, background: cielo(c, MODO, minuto), animation: animacion, '@media (prefers-reduced-motion: reduce)': { animation: 'none' } }} />
  )
  return (
    <Box data-fondo={color} aria-hidden sx={{ position: 'fixed', inset: 0, zIndex: -1, pointerEvents: 'none', ...(!esSobrio(color) && { '&::after': { content: '""', position: 'absolute', inset: 0, backgroundImage: GRANO, opacity: 0.02 } }) }}>
      {previo && capa(previo, `${sale} ${PASO}ms ease both`)}
      {capa(color, previo ? `${entra} ${PASO}ms ease both` : 'none')}
    </Box>
  )
}
