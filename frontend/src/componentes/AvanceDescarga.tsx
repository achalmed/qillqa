/**
 * El avance de una descarga (red lenta, 2026-11-20; la lógica, en descargaReanudable.ts): un flotante blanco, abajo,
 * con cuánto va y, si la señal se corta, que se está retomando. Solo aparece si la descarga tarda (más de
 * MOSTRAR_TRAS_MS): con buena red no se ve nada. Sin botones ni toques: deja pasar el dedo a lo que haya debajo.
 */
import { useEffect, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import LinearProgress from '@mui/material/LinearProgress'
import { usarPaleta } from '@qillqa/tiqsi'
import { EVENTO_DESCARGA, textoDescarga, type EstadoDescarga } from '../descargaReanudable.ts'
import { ESCALA, RADIO } from '../diseno.ts'
import { RESERVA_FLOTANTE } from './BotonModulo'

const MOSTRAR_TRAS_MS = 800

export default function AvanceDescarga() {
  const PALETA = usarPaleta()
  const [visible, setVisible] = useState<EstadoDescarga | null>(null)
  const activas = useRef(new Map<number, { estado: EstadoDescarga; desde: number }>())

  useEffect(() => {
    let reloj = 0
    // La más reciente de las que llevan más de MOSTRAR_TRAS_MS; ninguna, si todas terminaron o son rápidas.
    const pintar = () => {
      const ahora = Date.now()
      let elegida: EstadoDescarga | null = null
      for (const { estado, desde } of activas.current.values()) {
        if (ahora - desde >= MOSTRAR_TRAS_MS && (!elegida || estado.id > elegida.id)) elegida = estado
      }
      setVisible(elegida)
    }
    const oir = (e: Event) => {
      const estado = (e as CustomEvent<EstadoDescarga>).detail
      if (estado.terminada) activas.current.delete(estado.id)
      else activas.current.set(estado.id, { estado, desde: activas.current.get(estado.id)?.desde ?? Date.now() })
      pintar()
      window.clearTimeout(reloj)
      if (activas.current.size) reloj = window.setTimeout(pintar, MOSTRAR_TRAS_MS)
    }
    window.addEventListener(EVENTO_DESCARGA, oir)
    return () => {
      window.removeEventListener(EVENTO_DESCARGA, oir)
      window.clearTimeout(reloj)
    }
  }, [])

  if (!visible) return null
  const porcentaje = visible.total ? Math.min(100, (visible.recibidos / visible.total) * 100) : null
  return (
    <Box
      role="status"
      aria-live="polite"
      sx={{
        position: 'fixed', zIndex: 1400, pointerEvents: 'none',
        // En el celular deja libre el botón redondo del módulo (abajo a la derecha).
        left: { xs: 8, sm: 24 }, right: { xs: RESERVA_FLOTANTE, sm: 'auto' },
        bottom: { xs: 'calc(76px + env(safe-area-inset-bottom))', sm: 24 },
        width: { sm: 340 },
        bgcolor: PALETA.superficie, color: PALETA.texto, boxShadow: PALETA.sombraFlotante,
        border: `1px solid ${PALETA.borde}`, borderRadius: `${RADIO.tarjeta}px`,
        px: 2, py: 1.25, fontSize: ESCALA.nota, lineHeight: 1.4,
      }}
    >
      <Box sx={{ mb: 0.75 }}>{textoDescarga(visible)}</Box>
      <LinearProgress
        variant={porcentaje === null || visible.reintentando ? 'indeterminate' : 'determinate'}
        value={porcentaje ?? 0}
        sx={{ height: 3, borderRadius: 3, bgcolor: PALETA.superficieMedia, '& .MuiLinearProgress-bar': { bgcolor: PALETA.texto } }}
      />
    </Box>
  )
}
