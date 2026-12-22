/**
 * «ESTE CARGO YA LO OCUPA…» (2026-12-22, Edison: «no puede haber dos, solo uno: el antiguo queda solo en el historial»).
 * `guardarPersona` manda la ficha; si el servidor dice que el cargo está ocupado, pregunta y repite con la respuesta:
 * es un relevo (quien estaba pasa al historial) o son dos puestos distintos. Cancelar devuelve null y no guarda nada.
 * El componente que lo usa pinta `dialogo`.
 */
import { useRef, useState, type ReactNode } from 'react'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import Typography from '@mui/material/Typography'
import { ErrorApi, api } from '../../api'
import { cargoOcupadoDe, consultaDe, nombresDe, type Decision, type Ocupado } from './puesto'

export function useCargoOcupado(): { guardarPersona: <T>(ruta: string, opciones: RequestInit, entra: string) => Promise<T | null>; dialogo: ReactNode } {
  const [caso, setCaso] = useState<(Ocupado & { entra: string }) | null>(null)
  const responder = useRef<(d: Decision | null) => void>(() => {})

  const guardarPersona = async <T,>(ruta: string, opciones: RequestInit, entra: string): Promise<T | null> => {
    let consulta = ''
    for (;;) {
      try {
        return await api<T>(`${ruta}${consulta}`, opciones)
      } catch (e) {
        const ocupado = e instanceof ErrorApi ? cargoOcupadoDe(e.detalle) : null
        if (!ocupado) throw e
        const d = await new Promise<Decision | null>((r) => { responder.current = r; setCaso({ ...ocupado, entra }) })
        setCaso(null)
        if (!d) return null
        consulta = consultaDe(d, ocupado)
      }
    }
  }

  const salen = nombresDe(caso?.ocupantes ?? [])
  const varios = (caso?.ocupantes.length ?? 0) > 1
  const dialogo = (
    <Dialog open={Boolean(caso)} onClose={() => responder.current(null)} fullWidth maxWidth="xs">
      <DialogTitle>Este cargo ya está ocupado</DialogTitle>
      <DialogContent>
        <Typography variant="body2" sx={{ mb: 1.5 }}><b>{salen}</b> {varios ? 'figuran' : 'figura'} hoy como «{caso?.cargo}».</Typography>
        <Typography variant="body2" color="text.secondary">
          Si es un relevo, entra {caso?.entra} y {varios ? 'las fichas' : 'la ficha'} de {salen} {varios ? 'pasan' : 'pasa'} al historial, con sus documentos.
        </Typography>
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap', gap: 1, px: 2, pb: 2 }}>
        <Button onClick={() => responder.current(null)}>Cancelar</Button>
        <Button onClick={() => responder.current('otro_puesto')}>Es otro puesto</Button>
        <Button variant="contained" disableElevation onClick={() => responder.current('relevo')}>Es un relevo</Button>
      </DialogActions>
    </Dialog>
  )
  return { guardarPersona, dialogo }
}
