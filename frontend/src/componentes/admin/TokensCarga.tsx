/**
 * TOKEN PARA CARGAS (2026-10-28): lo que un script de la entidad presenta en vez de usuario y clave para
 * cargar el Directorio (api/tokens_carga.py). Vale solo para el Directorio, vence en horas y se revoca
 * aquí. El token se ve una sola vez, al generarlo: la fila con «Copiar» desaparece al salir.
 */
import { useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import KeyOutlinedIcon from '@mui/icons-material/KeyOutlined'
import { api } from '../../api'
import { PALETA } from '../../paleta'
import Tarjeta from './Tarjeta'

type Token = {
  id: number
  nombre: string
  dueno: string
  estado: 'vigente' | 'vencido' | 'revocado'
  vence_en: string
  usos: number
  ultimo_uso: string | null
}

const HORAS = [1, 8, 24]
const hora = (iso: string) =>
  new Date(iso).toLocaleString('es-PE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export default function TokensCarga({ alAvisar }: { alAvisar: (tipo: 'success' | 'error', texto: string) => void }) {
  const [lista, setLista] = useState<Token[]>([])
  const [nombre, setNombre] = useState('')
  const [horas, setHoras] = useState(8)
  const [nuevo, setNuevo] = useState('')
  const [ocupado, setOcupado] = useState(false)

  const cargar = () => api<Token[]>('/api/admin/tokens-carga').then(setLista).catch(() => setLista([]))
  useEffect(() => { void cargar() }, [])

  const generar = async () => {
    setOcupado(true)
    try {
      const r = await api<Token & { token: string }>('/api/admin/tokens-carga', {
        method: 'POST',
        body: JSON.stringify({ nombre, horas }),
      })
      setNuevo(r.token)
      setNombre('')
      void cargar()
    } catch (e) {
      alAvisar('error', e instanceof Error ? e.message : 'No se pudo generar el token.')
    }
    setOcupado(false)
  }
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(nuevo)
      alAvisar('success', 'Token copiado.')
    } catch {
      alAvisar('error', 'No se pudo copiar: selecciónelo y cópielo a mano.')
    }
  }
  const revocar = async (t: Token) => {
    try {
      await api(`/api/admin/tokens-carga/${t.id}`, { method: 'DELETE' })
      alAvisar('success', 'Token revocado.')
      void cargar()
    } catch (e) {
      alAvisar('error', e instanceof Error ? e.message : 'No se pudo revocar.')
    }
  }

  return (
    <Tarjeta icono={<KeyOutlinedIcon />} titulo="Token para cargas"
      texto="Los scripts de carga del Directorio lo usan en vez de usuario y clave; vence solo.">
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
        <TextField size="small" label="Para qué" value={nombre} onChange={(e) => setNombre(e.target.value)}
          placeholder="Directorio de Ayacucho" sx={{ flex: '1 1 220px' }} inputProps={{ maxLength: 120 }} />
        <TextField select size="small" label="Vence en" value={horas} onChange={(e) => setHoras(Number(e.target.value))} sx={{ width: 120 }}>
          {HORAS.map((h) => <MenuItem key={h} value={h}>{h === 1 ? '1 hora' : `${h} horas`}</MenuItem>)}
        </TextField>
        <Button variant="contained" onClick={() => void generar()} disabled={ocupado}>Generar</Button>
      </Box>

      {nuevo && (
        <Box sx={{ mt: 1.5, p: 1.25, border: 1, borderColor: PALETA.borde, borderRadius: 1.5 }}>
          <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
            <Typography sx={{ flex: 1, minWidth: 0, fontFamily: 'monospace', fontSize: 13, overflowWrap: 'anywhere' }}>{nuevo}</Typography>
            <Button size="small" onClick={() => void copiar()}>Copiar</Button>
          </Box>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
            Se muestra solo esta vez. Guárdelo con <code>scripts/token_carga.py guardar</code>.
          </Typography>
        </Box>
      )}

      {lista.length > 0 && (
        <Box sx={{ mt: 1.5 }}>
          {lista.map((t) => (
            <Box key={t.id} sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.75, borderTop: 1, borderColor: PALETA.borde }}>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography variant="body2" noWrap>{t.nombre || `Token ${t.id}`}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {t.estado === 'vigente' ? `Vence ${hora(t.vence_en)}` : t.estado === 'vencido' ? 'Vencido' : 'Revocado'}
                  {` · ${t.usos} ${t.usos === 1 ? 'uso' : 'usos'}`}
                  {t.ultimo_uso ? ` · último ${hora(t.ultimo_uso)}` : ''}
                  {` · ${t.dueno}`}
                </Typography>
              </Box>
              {t.estado === 'vigente' && <Button size="small" color="error" onClick={() => void revocar(t)}>Revocar</Button>}
            </Box>
          ))}
        </Box>
      )}
    </Tarjeta>
  )
}
