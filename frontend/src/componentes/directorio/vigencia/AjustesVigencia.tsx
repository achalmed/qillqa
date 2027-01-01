/** Cada cuánto se revisa cada dato (lo propuesto, con su razón) y las dos fuentes que se miran solas, con su interruptor. */
import { useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import MenuItem from '@mui/material/MenuItem'
import Switch from '@mui/material/Switch'
import TextField from '@mui/material/TextField'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import { api } from '../../../api'
import { fechaLegible } from '../../../directorio'
import { cada, type Vigencias } from './vigencia'

const MESES = [1, 2, 3, 6, 12, 24, 36, 48, 60]
const FUENTES = [
  { clave: 'elperuano', nombre: 'El Peruano', que: 'Cada mañana busca designaciones y documentos de gestión en las normas que ya guarda Yachay.' },
  { clave: 'gobpe', nombre: 'Funcionarios en gob.pe', que: 'Lee la página de diez entidades al día y compara sus nombres con los del Directorio.' },
] as const

export default function AjustesVigencia({ vigencias, soloLeer, alCerrar, alCambio, alAvisar }: {
  vigencias: Vigencias; soloLeer: boolean; alCerrar: () => void; alCambio: () => void; alAvisar: (tipo: 'success' | 'error', texto: string) => void
}) {
  const celular = useMediaQuery(useTheme().breakpoints.down('sm'))
  const [buscando, setBuscando] = useState(false)
  const a = vigencias.automatica
  const guardar = async (cambio: object) => {
    try { await api('/api/directorio/conocimiento/vigencias', { method: 'PUT', body: JSON.stringify(cambio) }); alCambio() } catch (e) { alAvisar('error', e instanceof Error ? e.message : 'No se pudo guardar.') }
  }
  const buscar = async () => {
    setBuscando(true)
    try {
      const r = await api<{ resultado: string }>('/api/directorio/conocimiento/novedades/buscar', { method: 'POST', body: '{}' })
      alAvisar('success', r.resultado || 'Sin novedades.')
      alCambio()
    } catch (e) { alAvisar('error', e instanceof Error ? e.message : 'No se pudo buscar.') } finally { setBuscando(false) }
  }
  return (
    <Dialog open onClose={alCerrar} maxWidth="sm" fullWidth fullScreen={celular}>
      <DialogTitle>Cada cuánto se revisa</DialogTitle>
      <DialogContent dividers>
        <Box component="h3" sx={{ fontSize: 14, fontWeight: 600, m: 0, mb: 0.5 }}>Búsqueda automática</Box>
        {FUENTES.map((f) => (
          <Box key={f.clave} component="label" sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.75 }}>
            <Box sx={{ flex: 1 }}><Box sx={{ fontSize: 14 }}>{f.nombre}</Box><Box sx={{ fontSize: 13, color: 'text.secondary', lineHeight: 1.4 }}>{f.que}</Box></Box>
            <Switch checked={a[f.clave]} disabled={soloLeer} onChange={(e) => void guardar({ [f.clave]: e.target.checked })} inputProps={{ 'aria-label': f.nombre }} />
          </Box>
        ))}
        <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', columnGap: 1.5, mb: 2, fontSize: 13, color: 'text.secondary' }}>
          {!soloLeer && <Button size="small" onClick={() => void buscar()} disabled={buscando || (!a.elperuano && !a.gobpe)} sx={{ ml: -0.5 }}>{buscando ? 'Buscando…' : 'Buscar ahora'}</Button>}
          {a.ultima ? `Última búsqueda: ${fechaLegible(a.ultima)}. ${a.resultado}` : 'Aún no se ha buscado.'}
        </Box>
        <Box component="h3" sx={{ fontSize: 14, fontWeight: 600, m: 0 }}>Frecuencias</Box>
        <Box sx={{ fontSize: 13, color: 'text.secondary', mb: 0.5, lineHeight: 1.4 }}>Son una propuesta de trabajo, no un plazo legal. En una entidad se cambian desde su ficha.</Box>
        {vigencias.frecuencias.map((f, k) => (
          <Box key={f.clave} sx={{ display: 'grid', gridTemplateColumns: '1fr 152px', gap: 1.5, alignItems: 'center', py: 1, borderTop: k ? '1px solid' : 'none', borderColor: 'divider' }}>
            <Box><Box sx={{ fontSize: 14, lineHeight: 1.35 }}>{f.nombre}</Box><Box sx={{ fontSize: 13, color: 'text.secondary', lineHeight: 1.4 }}>{f.razon}</Box></Box>
            <TextField select size="small" value={f.meses} disabled={soloLeer} inputProps={{ 'aria-label': `Cada cuánto revisar ${f.nombre}` }}
              onChange={(e) => void guardar({ frecuencias: { [f.clave]: Number(e.target.value) === f.propuesto ? 0 : Number(e.target.value) } })}>
              {[...new Set([...MESES, f.meses, f.propuesto])].sort((x, y) => x - y).map((m) => <MenuItem key={m} value={m}>{cada(m)}{m === f.propuesto && f.meses !== m ? ' (propuesto)' : ''}</MenuItem>)}
            </TextField>
          </Box>
        ))}
      </DialogContent>
      <DialogActions><Button onClick={alCerrar}>Cerrar</Button></DialogActions>
    </Dialog>
  )
}
