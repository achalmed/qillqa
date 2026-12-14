/** El aviso breve del momento (avisoBreve.ts): abajo, cuatro segundos, sin ícono de alarma. Con una acción
 *  («Deshacer»), siete segundos y su botón. */
import { useEffect, useState } from 'react'
import Snackbar, { type SnackbarOrigin } from '@mui/material/Snackbar'
import ButtonBase from '@mui/material/ButtonBase'
import { EVENTO_AVISO_BREVE, type AccionAviso, type DetalleAviso } from '../avisoBreve'

// Dónde puede ir el aviso, en orden de preferencia, y sus márgenes en el escritorio (los de `sx` abajo).
const LUGARES: SnackbarOrigin[] = [
  { vertical: 'bottom', horizontal: 'center' },
  { vertical: 'bottom', horizontal: 'right' },
  { vertical: 'top', horizontal: 'right' },
  { vertical: 'bottom', horizontal: 'left' },
  { vertical: 'top', horizontal: 'center' },
]
const ARRIBA = 72
const ABAJO = 24
const LADO = 24
const ANCHO = 360
const ALTO = 52
// Lo que el aviso no debe tapar: controles, títulos, imágenes y el lienzo de un editor.
const OCUPADO = 'button,a,input,select,textarea,label,h1,h2,h3,h4,h5,h6,img,canvas,svg,[role=button],[role=tab],[role=heading],[role=slider]'

/** El elemento en (x, y), también dentro de un marco del mismo origen (los editores de Prensa). */
function elementoEn(x: number, y: number): Element | null {
  const el = document.elementFromPoint(x, y)
  if (el?.tagName !== 'IFRAME') return el
  try {
    const marco = el as HTMLIFrameElement
    const r = marco.getBoundingClientRect()
    return marco.contentDocument?.elementFromPoint(x - r.left, y - r.top) ?? el
  } catch {
    return el   // un marco de otro origen: no se puede mirar dentro
  }
}

function ocupado(x: number, y: number): boolean {
  const el = elementoEn(x, y)
  if (!el) return false
  if (el.closest(OCUPADO)) return true
  // Un texto suelto (una etiqueta, un título sin rol): su hoja tiene letras.
  return el.childElementCount === 0 && (el.textContent ?? '').trim().length > 0
}

/** Cuántos puntos de lo que el aviso taparía en `lugar` están ocupados (nueve muestras en su rectángulo). */
function choques(lugar: SnackbarOrigin, celular: boolean): number {
  const ancho = celular ? window.innerWidth - 16 : Math.min(ANCHO, window.innerWidth - 2 * LADO)
  const izq = celular ? 8
    : lugar.horizontal === 'left' ? LADO : lugar.horizontal === 'right' ? window.innerWidth - LADO - ancho : (window.innerWidth - ancho) / 2
  const arriba = lugar.vertical === 'top' ? (celular ? 64 : ARRIBA) : window.innerHeight - (celular ? 76 : ABAJO) - ALTO
  let n = 0
  for (const fx of [0.08, 0.5, 0.92]) {
    for (const fy of [0.15, 0.5, 0.85]) {
      if (ocupado(izq + ancho * fx, arriba + ALTO * fy)) n++
    }
  }
  return n
}

/** Abajo al centro, como siempre; con un editor en marco en pantalla (Edison 2026-11-14: «Plantilla: …» tapaba la
 *  descarga de la tira de páginas y, subido arriba, el título de la ventana del estudio), el lugar que menos tapa. */
function elegirLugar(): SnackbarOrigin {
  if (!document.querySelector('iframe')) return LUGARES[0]
  const celular = window.innerWidth < 600
  const lugares = celular ? LUGARES.filter((l) => l.horizontal === 'center') : LUGARES
  let mejor = lugares[0]
  let menos = Infinity
  for (const l of lugares) {
    const n = choques(l, celular)
    if (n < menos) { mejor = l; menos = n }
    if (n === 0) break
  }
  return mejor
}

export default function AvisoBreve() {
  const [texto, setTexto] = useState('')
  const [abierto, setAbierto] = useState(false)
  const [accion, setAccion] = useState<AccionAviso | undefined>()
  const [lugar, setLugar] = useState<SnackbarOrigin>(LUGARES[0])
  useEffect(() => {
    const oir = (e: Event) => {
      const d = (e as CustomEvent<DetalleAviso | string>).detail
      setTexto(typeof d === 'string' ? d : d.texto)
      setAccion(typeof d === 'string' ? undefined : d.accion)
      setLugar(elegirLugar())
      setAbierto(true)
    }
    window.addEventListener(EVENTO_AVISO_BREVE, oir)
    return () => window.removeEventListener(EVENTO_AVISO_BREVE, oir)
  }, [])
  return (
    <Snackbar
      open={abierto}
      autoHideDuration={accion ? 7000 : 4000}
      action={accion && (
        <ButtonBase onClick={() => { setAbierto(false); accion.alHacer() }}
          sx={{ px: 1.25, height: 28, borderRadius: '14px', fontSize: 13, fontWeight: 600, color: 'inherit', bgcolor: 'rgba(255,255,255,.16)', transition: 'background-color .15s', '&:hover': { bgcolor: 'rgba(255,255,255,.26)' } }}>
          {accion.etiqueta}
        </ButtonBase>
      )}
      onClose={(_, motivo) => motivo !== 'clickaway' && setAbierto(false)}
      message={texto}
      anchorOrigin={lugar}
      sx={{
        // Alrededor deja pasar el toque a lo que quede debajo; sobre el aviso, se desliza o se toca y se va (AvisoConGesto).
        pointerEvents: 'none',
        ...(lugar.vertical === 'top'
          ? { top: { xs: 'calc(64px + env(safe-area-inset-top))', sm: ARRIBA } }
          : { bottom: { xs: 'max(calc(76px + env(safe-area-inset-bottom, 0px)), calc(var(--qillqa-barra-inferior, 0px) + 8px))', sm: ABAJO } }),
        ...(lugar.horizontal === 'right' ? { right: { sm: LADO } } : lugar.horizontal === 'left' ? { left: { sm: LADO } } : {}),
        '& .MuiSnackbarContent-root': { maxWidth: { sm: ANCHO }, pointerEvents: 'auto' },
      }}
    />
  )
}
