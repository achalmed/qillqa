/** La hoja inferior que se baja con el dedo (2026-11-25): la de siempre (HojaInferior), y deslizándola hacia abajo se cierra. */
import type { ReactNode } from 'react'
import Box from '@mui/material/Box'
import SwipeableDrawer from '@mui/material/SwipeableDrawer'
import { Asa, PAPEL_HOJA } from './HojaInferior'

export default function HojaDeslizable({ abierta, alCerrar, etiqueta, children }: { abierta: boolean; alCerrar: () => void; etiqueta: string; children: ReactNode }) {
  return (
    <SwipeableDrawer anchor="bottom" open={abierta} onClose={alCerrar} onOpen={() => {}} disableSwipeToOpen disableDiscovery ModalProps={{ keepMounted: false }}
      PaperProps={{ 'aria-label': etiqueta, sx: { ...PAPEL_HOJA, display: 'flex', flexDirection: 'column' } }}>
      <Box sx={{ pb: 0.75, flexShrink: 0 }}><Asa /></Box>
      <Box sx={{ overflowY: 'auto', overscrollBehavior: 'contain', minHeight: 0 }}>{children}</Box>
    </SwipeableDrawer>
  )
}
