/**
 * EL RECORRIDO EN PANTALLA (2026-12-24; sus pasos y reglas, en src/recorrido.ts). Qinti, en grande, va de un sitio a otro:
 * señala lo que explica (lo demás se atenúa), lo dice en un globo y espera a la persona. Donde pide tocar, lo señalado se
 * puede tocar de verdad; lo demás queda quieto, para que nadie se pierda a mitad de camino.
 * Se monta una vez en App. Empieza solo al entrar si la cuenta lo debe (la primera vez), o cuando se le pide a Qinti.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import IconButton from '@mui/material/IconButton'
import LinearProgress from '@mui/material/LinearProgress'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import CloseIcon from '@mui/icons-material/Close'
import { api, sesionVigente } from '../../api'
import { miPanel } from '../../entrePaneles'
import { modulosVisibles, DESDE_MENU } from '../../navegacion'
import { PALETA } from '../../paleta'
import { EVENTO_LOGRO, guardar, leer, PLUMAJES, rutaSinQinti, type Plumaje } from '../../qinti'
import {
  empezarRecorrido, EVENTO_RECORRIDO, EVENTO_RECORRIDO_OFRECER, guardarPaso, marcarRecorrido, pasoGuardado, pasosGenerales, sitioDelGlobo, tocaOfrecer,
  type Caja, type EstadoRecorrido, type Paso, type Pedido,
} from '../../recorrido'
import Dibujo, { tonosDe, type Gesto } from './Dibujo'

const ANCHO = 348
/** El sitio de Qinti, posada sobre el globo. */
const PERCHA = 70
const HOLGURA = 6

/** La caja de un elemento; la de uno sin caja propia (`display: contents`) es la de sus hijos juntos. */
function caja(e: Element): DOMRect {
  const r = e.getBoundingClientRect()
  if (r.width || r.height) return r
  const hijos = [...e.children].map((h) => h.getBoundingClientRect()).filter((h) => h.width && h.height)
  if (!hijos.length) return r
  const x = Math.min(...hijos.map((h) => h.left)), y = Math.min(...hijos.map((h) => h.top))
  return new DOMRect(x, y, Math.max(...hijos.map((h) => h.right)) - x, Math.max(...hijos.map((h) => h.bottom)) - y)
}
function visible(e: Element | null): DOMRect | null {
  const r = e ? caja(e) : null
  return r && r.width > 4 && r.height > 4 && r.bottom > 0 && r.right > 0 && r.top < window.innerHeight && r.left < window.innerWidth ? r : null
}
function buscar(ancla: string[] | undefined): Element | null {
  for (const s of ancla ?? []) {
    const e = [...document.querySelectorAll(s)].find((x) => visible(x))
    if (e) return e
  }
  return null
}
const cajaDe = (r: DOMRect): Caja => {
  const x = Math.max(0, r.left - HOLGURA)
  const y = Math.max(0, r.top - HOLGURA)
  return { x, y, ancho: Math.min(window.innerWidth, r.right + HOLGURA) - x, alto: Math.min(window.innerHeight, r.bottom + HOLGURA) - y }
}
const igual = (a: Caja | null, b: Caja | null) => a === b || Boolean(a && b && Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1 && Math.abs(a.ancho - b.ancho) < 1 && Math.abs(a.alto - b.alto) < 1)
/** Cierra lo que el paso anterior dejó abierto (el menú): un toque en su telón, como haría la persona. */
function cerrarVentanas() {
  document.querySelectorAll<HTMLElement>('.MuiDrawer-root > .MuiBackdrop-root, .MuiPopover-root:not([data-qinti]) > .MuiBackdrop-root').forEach((t) => t.click())
}

export default function Recorrido() {
  const { pathname } = useLocation()
  const [pedido, setPedido] = useState<Pedido | null>(null)
  const [paso, setPaso] = useState(0)
  const sesion = sesionVigente() && localStorage.getItem('qillqa_clave_temporal') !== 'si' && localStorage.getItem('qillqa_datos_pendientes') !== 'si'

  useEffect(() => {
    const oir = (e: Event) => {
      const p = (e as CustomEvent<Pedido>).detail
      if (!p?.pasos.length) return
      setPaso(pasoGuardado(p.clave, p.pasos.length))
      setPedido(p)
    }
    window.addEventListener(EVENTO_RECORRIDO, oir)
    return () => window.removeEventListener(EVENTO_RECORRIDO, oir)
  }, [])

  // Al entrar: quien lo debe, lo pasa; a quien ya trabajaba aquí, Qinti se lo ofrece una vez.
  const preguntado = useRef('')
  useEffect(() => {
    const token = localStorage.getItem('qillqa_token') ?? ''
    // En un panel de la vista dividida no: lo conduce la ventana entera.
    if (!sesion || miPanel() || rutaSinQinti(pathname) || preguntado.current === token) return
    preguntado.current = token
    api<EstadoRecorrido>('/api/cuenta/recorrido').then((e) => {
      if (e.obligatorio) empezarRecorrido({ clave: 'general', obligatorio: true, pasos: pasosGenerales(modulosVisibles(), (localStorage.getItem('qillqa_nombre') ?? '').split(' ')[0]) })
      else if (tocaOfrecer(e)) window.setTimeout(() => window.dispatchEvent(new CustomEvent(EVENTO_RECORRIDO_OFRECER)), 9000)
    }).catch(() => { preguntado.current = '' })
  }, [sesion, pathname])

  useEffect(() => { marcarRecorrido(Boolean(pedido)); return () => marcarRecorrido(false) }, [pedido])
  // Sin sesión (venció, se salió) no hay recorrido que seguir.
  useEffect(() => { if (pedido && (!sesion || rutaSinQinti(pathname))) setPedido(null) }, [pedido, sesion, pathname])

  if (!pedido) return null
  return <EnMarcha key={pedido.clave} pedido={pedido} paso={Math.min(paso, pedido.pasos.length - 1)} alPaso={setPaso} alTerminar={() => setPedido(null)} />
}

function EnMarcha({ pedido, paso: n, alPaso, alTerminar }: { pedido: Pedido; paso: number; alPaso: (n: number) => void; alTerminar: () => void }) {
  const navegar = useNavigate()
  const { pathname, search } = useLocation()
  const paso: Paso = pedido.pasos[n]
  const ultimo = n === pedido.pasos.length - 1
  const [hueco, setHueco] = useState<Caja | null>(null)
  const [listo, setListo] = useState(false)
  const [volando, setVolando] = useState(true)
  const [plumaje, setPlumaje] = useState<Plumaje>(() => leer().plumaje)
  // Va como la persona la dejó; de fábrica, sin prendas.
  const prenda = useMemo(() => { const a = leer().accesorio; return a === 'segun' ? 'ninguno' : a }, [])
  const globo = useRef<HTMLDivElement | null>(null)
  const siguiente = useRef<HTMLButtonElement | null>(null)
  const [alto, setAlto] = useState(190)

  useEffect(() => { guardarPaso(pedido.clave, n) }, [pedido.clave, n])

  // Ir adonde toca y encontrar lo que se señala: la página nueva llega después de la ruta, así que se la espera un momento.
  useEffect(() => {
    setListo(false)
    setVolando(true)
    if (paso.ruta && paso.ruta !== pathname + search && paso.ruta !== pathname) navegar(paso.ruta, DESDE_MENU)
    let vivo = true
    let intentos = 0
    let reloj = 0
    const medir = () => {
      if (!vivo) return
      // Una pantalla puede abrir donde se la dejó: el paso empieza arriba, que es donde está lo que señala.
      if (paso.ruta && intentos < 4 && window.scrollY > 0) window.scrollTo(0, 0)
      const r = visible(buscar(paso.ancla))
      const nueva = r ? cajaDe(r) : null
      setHueco((v) => (igual(v, nueva) ? v : nueva))
      intentos += 1
      // Con ancla, hasta dos segundos y medio para que aparezca; después (y sin ancla) se sigue al centro.
      if (r || !paso.ancla || intentos > 20) setListo(true)
      reloj = window.setTimeout(medir, r || intentos > 20 ? 350 : 120)
    }
    reloj = window.setTimeout(medir, paso.ruta ? 260 : 60)
    const aterriza = window.setTimeout(() => setVolando(false), 900)
    return () => { vivo = false; window.clearTimeout(reloj); window.clearTimeout(aterriza) }
    // Solo al cambiar de paso: la ruta cambia justo por él.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pedido.clave, n])

  useLayoutEffect(() => { const h = globo.current?.offsetHeight; if (h && Math.abs(h - alto) > 1) setAlto(h) })
  useEffect(() => { if (listo && !(paso.tocar && hueco)) siguiente.current?.focus({ preventScroll: true }) }, [listo, n, paso.tocar, hueco])

  const ir = useCallback((a: number) => {
    if (paso.cierra) cerrarVentanas()
    alPaso(a)
  }, [paso.cierra, alPaso])
  const terminar = useCallback((completo: boolean) => {
    cerrarVentanas()
    guardarPaso(pedido.clave, null)
    if (completo && pedido.clave === 'general') void api('/api/cuenta/recorrido', { method: 'POST' }).catch(() => {})
    if (completo) window.setTimeout(() => window.dispatchEvent(new CustomEvent(EVENTO_LOGRO)), 600)
    alTerminar()
  }, [pedido.clave, alTerminar])
  const avanzar = useCallback(() => (ultimo ? terminar(true) : ir(n + 1)), [ultimo, terminar, ir, n])

  // Donde se pide tocar: el toque de la persona sobre lo señalado hace seguir.
  const conToque = Boolean(paso.tocar && hueco)
  useEffect(() => {
    if (!conToque) return
    const alTocar = (e: MouseEvent) => {
      const ancla = buscar(paso.ancla)
      if (ancla && e.target instanceof Node && ancla.contains(e.target)) window.setTimeout(() => alPaso(n + 1), 420)
    }
    document.addEventListener('click', alTocar, true)
    return () => document.removeEventListener('click', alTocar, true)
  }, [conToque, paso.ancla, alPaso, n])

  // Con el teclado: flechas para ir y volver; Escape sale si no es la primera vez.
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); avanzar() }
      else if (e.key === 'ArrowLeft' && n > 0) { e.preventDefault(); e.stopPropagation(); ir(n - 1) }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (!pedido.obligatorio) terminar(false) }
    }
    window.addEventListener('keydown', tecla, true)
    return () => window.removeEventListener('keydown', tecla, true)
  }, [avanzar, ir, n, pedido.obligatorio, terminar])

  const vw = window.innerWidth
  const vh = window.innerHeight
  const ancho = Math.min(ANCHO, vw - 24)
  const sitio = sitioDelGlobo(listo ? hueco : null, ancho, alto, vw, vh)
  const gesto: Gesto = volando ? 'vuela' : paso.gesto ?? 'quieta'
  const velo = { position: 'fixed', zIndex: 1400, pointerEvents: 'auto', backgroundColor: 'rgba(14, 17, 22, .5)' } as const
  const h = listo ? hueco : null
  return (
    <Box role="dialog" aria-modal="true" aria-labelledby="recorrido-titulo" data-qinti sx={{ '@media print': { display: 'none' } }}>
      {/* Lo demás se atenúa con cuatro paños alrededor de lo señalado, que queda a plena luz (y, si se pide, se puede tocar). */}
      {h ? (
        <>
          <Box sx={velo} style={{ left: 0, top: 0, width: vw, height: h.y }} />
          <Box sx={velo} style={{ left: 0, top: h.y + h.alto, width: vw, height: Math.max(0, vh - h.y - h.alto) }} />
          <Box sx={velo} style={{ left: 0, top: h.y, width: h.x, height: h.alto }} />
          <Box sx={velo} style={{ left: h.x + h.ancho, top: h.y, width: Math.max(0, vw - h.x - h.ancho), height: h.alto }} />
          <Box aria-hidden={conToque || undefined} sx={{ position: 'fixed', zIndex: 1400, pointerEvents: conToque ? 'none' : 'auto', borderRadius: 2.5, boxShadow: `0 0 0 2px ${PALETA.doradoLinea}, 0 0 0 6px rgba(255, 255, 255, .28)` }}
            style={{ left: h.x, top: h.y, width: h.ancho, height: h.alto }} />
        </>
      ) : <Box sx={velo} style={{ left: 0, top: 0, width: vw, height: vh }} />}

      <Box ref={globo} sx={{ position: 'fixed', left: 0, top: 0, zIndex: 1401, width: ancho, pt: `${PERCHA}px`, transition: 'transform .6s cubic-bezier(.45, .05, .25, 1)', '@media (prefers-reduced-motion: reduce)': { transition: 'none' } }}
        style={{ transform: `translate(${sitio.x}px, ${sitio.y}px)` }}>
        <Box aria-hidden sx={{ position: 'absolute', top: -8, left: 10, pointerEvents: 'none', filter: 'drop-shadow(0 3px 6px rgba(0,0,0,.28))' }}>
          <Dibujo tamano={84} gesto={gesto} ojo={{ x: 0.8, y: 0.9 }} plumaje={plumaje} prenda={prenda} rama={false} />
        </Box>
        <Box sx={{ position: 'relative', bgcolor: 'background.paper', borderRadius: 4, border: '1px solid', borderColor: 'divider', boxShadow: PALETA.sombraFlotante, overflow: 'hidden' }}>
          <LinearProgress variant="determinate" value={((n + 1) / pedido.pasos.length) * 100} sx={{ height: 3, bgcolor: 'action.hover' }} />
          <Box sx={{ px: 2.25, pt: 1.5, pb: 1.5 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', minHeight: 24 }}>
              <Typography sx={{ flex: 1, fontSize: 12, color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>{n + 1} de {pedido.pasos.length}</Typography>
              {!pedido.obligatorio && <Tooltip title="Salir del recorrido"><IconButton size="small" aria-label="Salir del recorrido" onClick={() => terminar(false)} sx={{ mr: -1, mt: -0.5 }}><CloseIcon sx={{ fontSize: 18 }} /></IconButton></Tooltip>}
            </Box>
            <Typography id="recorrido-titulo" component="h2" sx={{ fontSize: 18, fontWeight: 700, lineHeight: 1.25, letterSpacing: '-0.01em' }}>{paso.titulo}</Typography>
            <Typography aria-live="polite" sx={{ mt: 0.75, fontSize: 14.5, lineHeight: 1.5, color: 'text.secondary' }}>{paso.texto}</Typography>
            {paso.elegir === 'plumaje' && (
              <Box role="radiogroup" aria-label="Plumaje" sx={{ display: 'flex', gap: 1.5, mt: 1.5 }}>
                {PLUMAJES.map(([v, t]) => (
                  <Tooltip key={v} title={t}>
                    <ButtonBase role="radio" aria-checked={plumaje === v} aria-label={t} onClick={() => { setPlumaje(v); guardar({ plumaje: v }) }}
                      sx={{ width: 40, height: 40, borderRadius: '50%', background: `linear-gradient(135deg, ${tonosDe(v).lomo}, ${tonosDe(v).lomo2})`, boxShadow: plumaje === v ? `0 0 0 2px ${PALETA.superficie}, 0 0 0 4px ${PALETA.texto}` : 'none', transition: 'box-shadow .15s' }} />
                  </Tooltip>
                ))}
              </Box>
            )}
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 2 }}>
              {n > 0 && <Button size="small" color="inherit" onClick={() => ir(n - 1)} sx={{ color: 'text.secondary' }}>Atrás</Button>}
              <Box sx={{ flex: 1 }} />
              {conToque
                ? <Button ref={siguiente} size="small" color="inherit" onClick={avanzar} sx={{ color: 'text.secondary' }}>Ya lo vi, sigamos</Button>
                : <Button ref={siguiente} variant="contained" disableElevation onClick={avanzar} sx={{ borderRadius: 5, px: 2.5 }}>{ultimo ? (pedido.clave === 'general' ? 'Empezar a trabajar' : 'Entendido') : n === 0 ? 'Empecemos' : 'Siguiente'}</Button>}
            </Box>
          </Box>
        </Box>
      </Box>
    </Box>
  )
}
