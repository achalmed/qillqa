/**
 * EL AVISO DE ABAJO QUE SE OCULTA CON UN GESTO (2026-11-25): el `Snackbar` de MUI, y además se desliza con el ratón o con el dedo, o
 * se toca, y se va. vite.config.ts lo da en lugar de `@mui/material/Snackbar` a toda la web y a los módulos enlazados: un solo
 * lugar para todos los avisos, sin que cada uno lo pida. Cierra por el `onClose` del aviso (o por su botón de cerrar).
 */
import { forwardRef, useMemo, useRef } from 'react'
// Por su archivo: el nombre del paquete lo reemplaza vite.config.ts con este componente.
import SnackbarMui, { type SnackbarProps } from '@mui/material/Snackbar/index.js'
import { gestoOcultar } from '../gestoOcultar'

export * from '@mui/material/Snackbar/index.js'

const Snackbar = forwardRef<HTMLDivElement, SnackbarProps>(function Snackbar(props, ref) {
  const { onClose, sx } = props
  const cerrar = useRef(onClose)
  cerrar.current = onClose
  const caja = useRef<HTMLElement | null>(null)
  const gesto = useMemo(() => gestoOcultar({
    alTocar: true,
    mueve: (e) => { caja.current = e; return e.firstElementChild as HTMLElement | null },
    alOcultar: () => {
      if (cerrar.current) cerrar.current(new Event('gesto'), 'escapeKeyDown')
      else caja.current?.querySelector<HTMLElement>('.MuiAlert-action button')?.click()
    },
  }), [])
  return (
    <SnackbarMui ref={ref} {...props} {...gesto}
      sx={[{ touchAction: 'none', userSelect: 'none', cursor: 'grab', '&:active': { cursor: 'grabbing' } }, ...(Array.isArray(sx) ? sx : [sx])]} />
  )
})
export default Snackbar
