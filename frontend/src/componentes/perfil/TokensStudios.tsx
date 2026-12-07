/**
 * TOKENS DE LOS STUDIOS (2026-11-17, `api/tokens_studios.py`): lo que Biblioteca Studio, LaTeX Studio y Datafw Studio
 * presentan para hablar con Yachay a nombre de quien lo emite. Vale en Yachay y, para Data Studio, en la lectura de Consolidados
 * (2026-11-18, el puente con datafw); dura un año y se revoca aquí; cambiar
 * la contraseña también lo revoca. El token se ve una sola vez, al emitirlo: la fila con «Copiar» desaparece al cerrar.
 */
import { useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import KeyOutlinedIcon from '@mui/icons-material/KeyOutlined'
import { api } from '../../api'
import { PALETA } from '../../paleta'

type Token = {
  id: number
  nombre: string
  prefijo: string
  escritura: boolean
  estado: 'vigente' | 'vencido' | 'revocado'
  vence_en: string
  usos: number
  ultimo_uso: string | null
}

const fecha = (iso: string) => new Date(iso).toLocaleDateString('es-PE', { day: 'numeric', month: 'short', year: 'numeric' })
const hora = (iso: string) => new Date(iso).toLocaleString('es-PE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

/** La fila del perfil y su ventana: emitir, copiar (una vez) y revocar. */
export default function TokensStudios({ Fila, alAviso }: {
  Fila: (p: { icono: React.ReactNode; etiqueta: string; valor: string; alPulsar?: () => void }) => React.ReactElement
  alAviso: (t: string) => void
}) {
  const [abierto, setAbierto] = useState(false)
  const [lista, setLista] = useState<Token[]>([])
  const [nombre, setNombre] = useState('')
  const [nuevo, setNuevo] = useState('')
  const [ocupado, setOcupado] = useState(false)

  const cargar = () => api<Token[]>('/api/cuenta/tokens-studios').then(setLista).catch(() => setLista([]))
  useEffect(() => { void cargar() }, [])
  const vigentes = lista.filter((t) => t.estado === 'vigente').length

  const emitir = async () => {
    setOcupado(true)
    try {
      const r = await api<Token & { token: string }>('/api/cuenta/tokens-studios', { method: 'POST', body: JSON.stringify({ nombre }) })
      setNuevo(r.token)
      setNombre('')
      void cargar()
    } catch (e) {
      alAviso(e instanceof Error ? e.message : 'No se pudo emitir el token.')
    }
    setOcupado(false)
  }
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(nuevo)
      alAviso('Token copiado.')
    } catch {
      alAviso('No se pudo copiar: selecciónelo y cópielo a mano.')
    }
  }
  const revocar = async (t: Token) => {
    try {
      await api(`/api/cuenta/tokens-studios/${t.id}`, { method: 'DELETE' })
      alAviso('Token revocado.')
      void cargar()
    } catch (e) {
      alAviso(e instanceof Error ? e.message : 'No se pudo revocar.')
    }
  }
  const cerrar = () => { setAbierto(false); setNuevo('') }

  return (
    <>
      <Fila icono={<KeyOutlinedIcon />} etiqueta="Tokens de los studios" valor={vigentes ? `${vigentes} vigente${vigentes === 1 ? '' : 's'}` : 'Emitir un token'} alPulsar={() => setAbierto(true)} />
      <Dialog open={abierto} onClose={cerrar} maxWidth="xs" fullWidth>
        <Box sx={{ p: 2.5, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          <Typography sx={{ fontSize: 17, fontWeight: 600 }}>Tokens de los studios</Typography>
          <Typography variant="body2" color="text.secondary">
            Biblioteca Studio, LaTeX Studio y Datafw Studio lo usan para leer y guardar en Yachay a su nombre; Data Studio, además, para traer los consolidados. Dura un año; cambiar la contraseña lo revoca.
          </Typography>
          <Box sx={{ display: 'flex', gap: 1 }}>
            <TextField size="small" label="Para qué equipo" value={nombre} onChange={(e) => setNombre(e.target.value)}
              placeholder="Laptop" sx={{ flex: 1 }} inputProps={{ maxLength: 120 }} />
            <Button variant="contained" onClick={() => void emitir()} disabled={ocupado}>Emitir</Button>
          </Box>

          {nuevo && (
            <Box sx={{ p: 1.25, border: 1, borderColor: PALETA.borde, borderRadius: 1.5 }}>
              <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                <Typography sx={{ flex: 1, minWidth: 0, fontFamily: 'monospace', fontSize: 13, overflowWrap: 'anywhere' }}>{nuevo}</Typography>
                <Button size="small" onClick={() => void copiar()}>Copiar</Button>
              </Box>
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
                Se muestra solo esta vez. Guárdelo en el llavero con <code>yachay_cliente.py guardar</code> (en <code>yachay/cliente/</code>).
              </Typography>
            </Box>
          )}

          {lista.length > 0 && (
            <Box>
              {lista.map((t) => (
                <Box key={t.id} sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.75, borderTop: 1, borderColor: PALETA.borde }}>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography variant="body2" noWrap>{t.nombre || t.prefijo}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {t.estado === 'vigente' ? `Vence el ${fecha(t.vence_en)}` : t.estado === 'vencido' ? 'Vencido' : 'Revocado'}
                      {t.escritura ? '' : ' · solo lectura'}
                      {t.ultimo_uso ? ` · usado ${hora(t.ultimo_uso)}` : ' · sin usar'}
                    </Typography>
                  </Box>
                  {t.estado === 'vigente' && <Button size="small" color="error" onClick={() => void revocar(t)}>Revocar</Button>}
                </Box>
              ))}
            </Box>
          )}
          <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Button onClick={cerrar}>Cerrar</Button>
          </Box>
        </Box>
      </Dialog>
    </>
  )
}
