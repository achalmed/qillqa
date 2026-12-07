/**
 * EL RECUADRO AL PASAR POR ENCIMA (2026-11-25): el `Tooltip` de MUI, salvo que el texto complete algo cortado y Qinti pueda decirlo
 * (src/qintiLectura.ts). vite.config.ts lo da en lugar de `@mui/material/Tooltip` a toda la web y a los módulos enlazados.
 */
import { cloneElement, forwardRef, useEffect, useRef, useState } from 'react'
// Por su archivo: el nombre del paquete lo reemplaza vite.config.ts con este componente.
import TooltipMui, { type TooltipProps } from '@mui/material/Tooltip/index.js'
import { callar, leer, loDiceQinti } from '../qintiLectura'

export * from '@mui/material/Tooltip/index.js'

const Tooltip = forwardRef<HTMLElement, TooltipProps>(function Tooltip(props, ref) {
  const { title, open, onOpen, onClose, children } = props
  const [abierto, setAbierto] = useState(false)
  const yo = useRef({})
  const hablando = useRef(false)
  useEffect(() => { const q = yo.current; return () => callar(q) }, [])
  // Quien lo maneja desde fuera, o no es un texto: el de siempre.
  if (open !== undefined || typeof title !== 'string') return <TooltipMui ref={ref} {...props} />
  const suyos = children.props as { onMouseEnter?: (e: React.MouseEvent) => void; onMouseLeave?: (e: React.MouseEvent) => void }
  return (
    <TooltipMui ref={ref} {...props} open={abierto}
      onOpen={(e) => { if (hablando.current) return; setAbierto(true); onOpen?.(e) }}
      onClose={(e) => { setAbierto(false); onClose?.(e) }}>
      {cloneElement(children, {
        onMouseEnter: (e: React.MouseEvent<HTMLElement>) => {
          suyos.onMouseEnter?.(e)
          hablando.current = loDiceQinti(e.currentTarget, title)
          if (hablando.current) leer(title, yo.current)
        },
        onMouseLeave: (e: React.MouseEvent) => {
          suyos.onMouseLeave?.(e)
          if (hablando.current) { hablando.current = false; callar(yo.current) }
        },
      } as Partial<unknown>)}
    </TooltipMui>
  )
})
export default Tooltip
