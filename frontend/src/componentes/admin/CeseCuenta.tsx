/**
 * EL CESE DE UNA PERSONA (2026-12-24, Edison: «va a salir personal de la entidad; debemos estar preparados para dejar de dar
 * acceso a una persona cesada»). Antes de cerrar la cuenta se ve lo que deja a su nombre (para reasignarlo), las claves
 * compartidas que vio (para cambiarlas) y lo que hay que cerrar fuera de Qillqa. Cesar cierra de verdad: contraseña
 * inservible, sesiones, huellas, tokens y avisos fuera, y queda escrito quién, cuándo y por qué (servicios/cese.py).
 */
import { useEffect, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import LinearProgress from '@mui/material/LinearProgress'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { api } from '../../api'
import type { UsuarioAdmin } from './Cuentas'

interface Pendientes {
  tareas: number | null; tareas_vencidas: number; recibidos: number | null; recibidos_vencidos: number
  claves_vistas: { id: number; nombre: string; en: string | null }[]
  equipos_con_avisos: number; llaves: number; tokens: number; a_mano: string[]
}

const cuantos = (n: number, uno: string, varios: string) => (n === 1 ? `1 ${uno}` : `${n} ${varios}`)

/** Lo abierto a su nombre, en una línea por cosa. `null`: ese módulo no respondió y no se dice «cero». Pura. */
export function loQueDeja(p: Pick<Pendientes, 'tareas' | 'tareas_vencidas' | 'recibidos' | 'recibidos_vencidos'>): string[] {
  const linea = (n: number | null, vencidos: number, uno: string, varios: string, vencido: string, sinDato: string) =>
    n === null ? sinDato : n === 0 ? '' : `${cuantos(n, uno, varios)}${vencidos ? ` (${cuantos(vencidos, vencido, `${vencido}s`)})` : ''}`
  return [
    linea(p.tareas, p.tareas_vencidas, 'tarea abierta', 'tareas abiertas', 'vencida', 'Tareas: no se pudo consultar'),
    linea(p.recibidos, p.recibidos_vencidos, 'recibido a su cargo', 'recibidos a su cargo', 'vencido', 'Mesa de Partes: no se pudo consultar'),
  ].filter(Boolean)
}

const Titulo = ({ children }: { children: React.ReactNode }) => <Typography sx={{ mt: 2, mb: 0.5, fontSize: 12, fontWeight: 600, color: 'text.secondary' }}>{children}</Typography>
const Lista = ({ filas }: { filas: string[] }) => (
  <Box component="ul" sx={{ m: 0, pl: 2.25, fontSize: 14, lineHeight: 1.6 }}>{filas.map((f) => <li key={f}>{f}</li>)}</Box>
)

export default function CeseCuenta({ u, alCerrar, alCesar }: { u: UsuarioAdmin | null; alCerrar: () => void; alCesar: (actualizada: UsuarioAdmin) => void }) {
  const [p, setP] = useState<Pendientes | null>(null)
  const [motivo, setMotivo] = useState('')
  const [error, setError] = useState('')
  const [cesando, setCesando] = useState(false)
  useEffect(() => {
    setP(null); setMotivo(''); setError('')
    if (u) api<Pendientes>(`/api/admin/usuarios/${u.id}/cese`).then(setP).catch((e) => setError(e instanceof Error ? e.message : 'No se pudo consultar lo que deja.'))
  }, [u])
  if (!u) return null
  const nombre = u.nombre_completo || u.nombre_usuario
  const cesar = async () => {
    setCesando(true)
    setError('')
    try {
      alCesar(await api<UsuarioAdmin>(`/api/admin/usuarios/${u.id}/cese`, { method: 'POST', body: JSON.stringify({ motivo }) }))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cesar la cuenta.')
    } finally {
      setCesando(false)
    }
  }
  const deja = p ? loQueDeja(p) : []
  const entra = p ? [p.equipos_con_avisos ? cuantos(p.equipos_con_avisos, 'equipo con avisos', 'equipos con avisos') : '', p.llaves ? cuantos(p.llaves, 'huella registrada', 'huellas registradas') : '', p.tokens ? cuantos(p.tokens, 'token vigente', 'tokens vigentes') : ''].filter(Boolean) : []
  return (
    <Dialog open onClose={cesando ? undefined : alCerrar} fullWidth maxWidth="sm">
      <DialogTitle>Cesar a {nombre}</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary">
          Su cuenta se cierra ahora mismo: sale de donde esté abierta y ya no entra con contraseña, huella ni celular. Lo que hizo se conserva con su nombre.
        </Typography>
        {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
        {!p && !error && <LinearProgress sx={{ mt: 2 }} />}
        {p && (
          <>
            <Titulo>Queda a su nombre</Titulo>
            {deja.length ? <Lista filas={deja} /> : <Typography sx={{ fontSize: 14 }}>Nada abierto en Tareas ni en la Mesa de Partes.</Typography>}
            {deja.length > 0 && <Typography sx={{ mt: 0.5, fontSize: 12.5, color: 'text.secondary' }}>Reasígnelo en cada módulo: si no, sus plazos no le avisan a nadie. Los documentos a su cargo se reasignan desde Documentos.</Typography>}
            {p.claves_vistas.length > 0 && (
              <>
                <Titulo>Claves compartidas que vio: conviene cambiarlas</Titulo>
                <Lista filas={p.claves_vistas.slice(0, 12).map((c) => c.nombre)} />
                {p.claves_vistas.length > 12 && <Typography sx={{ fontSize: 12.5, color: 'text.secondary' }}>y {p.claves_vistas.length - 12} más, en Contraseñas.</Typography>}
              </>
            )}
            {entra.length > 0 && (<><Titulo>Se cierra con el cese</Titulo><Lista filas={entra} /></>)}
            <Titulo>Fuera de Qillqa, a mano</Titulo>
            <Lista filas={p.a_mano} />
          </>
        )}
        <TextField label="Motivo (opcional)" value={motivo} onChange={(e) => setMotivo(e.target.value)} fullWidth size="small" sx={{ mt: 2.5 }} inputProps={{ maxLength: 200 }} helperText="Queda en la bitácora, con la fecha y su nombre." />
      </DialogContent>
      <DialogActions>
        <Button onClick={alCerrar} disabled={cesando}>Cancelar</Button>
        <Button color="error" variant="contained" disableElevation onClick={() => void cesar()} disabled={cesando || (!p && !error)}>Cesar y cerrar su acceso</Button>
      </DialogActions>
    </Dialog>
  )
}
