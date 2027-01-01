/**
 * EL RELEVO DE PERSONAL (2026-12-13). Edison: «digamos que a este señor lo despiden: al directorio debe entrar el nuevo,
 * su nombre, número y correo; los demás datos de la institución se mantienen y el funcionario antiguo queda en el
 * historial. Ahora hay cambio de funcionarios y debemos estar preparados». Se piden solo los datos de quien entra; el
 * puesto (cargo, institución, teléfono fijo, anexo, oficina, lugar, etiquetas) lo hereda el servidor
 * (POST /api/directorio/personas/{id}/relevo) y la ficha anterior queda inactiva, con sus documentos y su historia.
 */
import { useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { api } from '../../api'
import { TRATAMIENTOS, type Institucion, type Persona } from '../../directorio'

const VACIO = { nombres: '', apellidos: '', tratamiento: '', celular: '', email: '', cargo: '' }

export default function DialogoRelevo({ p, inst, abierto, alCerrar, alRelevar }: {
  p: Persona; inst?: Institucion; abierto: boolean; alCerrar: () => void
  /** La ficha de quien entró, ya guardada. */
  alRelevar: (nueva: Persona) => void
}) {
  const [d, setD] = useState({ ...VACIO, cargo: p.cargo })
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { if (abierto) { setD({ ...VACIO, cargo: p.cargo }); setError('') } }, [abierto, p.id, p.cargo])
  const poner = (k: keyof typeof VACIO) => (e: { target: { value: string } }) => setD((v) => ({ ...v, [k]: e.target.value }))
  const listo = Boolean(d.nombres.trim() && d.apellidos.trim())
  const guardar = async () => {
    if (!listo || ocupado) return
    setOcupado(true)
    setError('')
    try {
      const r = await api<{ persona: Persona }>(`/api/directorio/personas/${p.id}/relevo`, { method: 'POST', body: JSON.stringify(d) })
      alRelevar(r.persona)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo registrar el relevo.')
    } finally {
      setOcupado(false)
    }
  }
  const puesto = [p.cargo || p.organizacion_cargo, inst?.siglas || inst?.nombre || p.organizacion_siglas || p.organizacion].filter(Boolean).join(' · ')
  return (
    <Dialog open={abierto} onClose={ocupado ? undefined : alCerrar} fullWidth maxWidth="xs">
      <DialogTitle sx={{ pb: 0.5 }}>
        Relevo en el puesto
        <Typography variant="body2" color="text.secondary">
          Sale {p.nombre}{puesto ? `, ${puesto}` : ''}. Su ficha queda en el historial, con sus documentos.
        </Typography>
      </DialogTitle>
      <DialogContent>
        <Box component="form" onSubmit={(e) => { e.preventDefault(); void guardar() }} sx={{ display: 'grid', gap: 1.5, pt: 1 }}>
          <Typography sx={{ fontSize: 13, fontWeight: 600 }}>Quien entra</Typography>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.5 }}>
            <TextField size="small" label="Nombres" value={d.nombres} onChange={poner('nombres')} autoFocus required />
            <TextField size="small" label="Apellidos" value={d.apellidos} onChange={poner('apellidos')} required />
          </Box>
          <TextField size="small" select label="Tratamiento" value={d.tratamiento} onChange={poner('tratamiento')}>
            <MenuItem value="">Sin indicar</MenuItem>
            {TRATAMIENTOS.map((t) => <MenuItem key={t} value={t}>{t.replace(/:$/, '')}</MenuItem>)}
          </TextField>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.5 }}>
            <TextField size="small" label="Celular" value={d.celular} onChange={poner('celular')} inputMode="tel" />
            <TextField size="small" label="Correo" value={d.email} onChange={poner('email')} type="email" />
          </Box>
          <TextField size="small" label="Cargo" value={d.cargo} onChange={poner('cargo')}
            helperText="Se mantiene el del puesto; cámbielo solo si el nombre del cargo es otro." />
          <Typography variant="caption" color="text.secondary">
            Se mantienen la institución, el teléfono fijo y el anexo, la oficina, el lugar y las etiquetas.
            Los documentos sin numerar que lo nombran pasan solos a quien entra.
          </Typography>
          {error && <Typography variant="body2" color="error">{error}</Typography>}
          {/* El Intro del formulario guarda. */}
          <button type="submit" hidden />
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={alCerrar} disabled={ocupado}>Cancelar</Button>
        <Button variant="contained" onClick={() => void guardar()} disabled={!listo || ocupado}>Registrar el relevo</Button>
      </DialogActions>
    </Dialog>
  )
}
