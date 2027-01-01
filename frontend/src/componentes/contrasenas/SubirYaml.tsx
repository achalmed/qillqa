/**
 * SUBIR ACCESOS A CONTRASEÑAS DESDE UN YAML (2026-12-29, Edison: «implementa la subida con ayuda de IA en ese módulo»).
 * El YAML sale de una IA (el prompt lleva los mensajes dentro) o de la plantilla con las cuentas que aún no tienen clave,
 * que se llena a mano y no pasa por ninguna IA. Antes de guardar se ve qué haría cada fila; la revisión del servidor nunca
 * devuelve claves (servicios/contrasenas_yaml.py) y lo escrito se borra al cerrar.
 */
import { useEffect, useRef, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import LinearProgress from '@mui/material/LinearProgress'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import ContentCopyOutlinedIcon from '@mui/icons-material/ContentCopyOutlined'
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined'
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined'
import { api } from '../../api'
import { ESCALA, PESO } from '../../diseno'
import { PALETA } from '../../paleta'
import { copiarTexto, descargarTexto } from '../../pegar'

type Accion = 'crear' | 'agregar' | 'poner' | 'reemplazar' | 'igual' | 'sin_clave' | 'problema'
interface Fila { fila: number; accion: Accion; nombre: string; sitio: string; usuario: string; avisos: string[]; problema: string }
interface Ayuda { prompt: string; marca: string; plantilla: string; sin_clave: number }

const QUE_HACE: Record<Accion, string> = {
  crear: 'Cuenta nueva',
  agregar: 'Otra forma de ingreso en esta cuenta',
  poner: 'Se guarda la clave que faltaba',
  reemplazar: 'Reemplaza la clave guardada',
  igual: 'Ya está guardada, sin cambios',
  sin_clave: 'Sin clave: no se sube',
  problema: '',
}
const SE_GUARDA: Accion[] = ['crear', 'agregar', 'poner', 'reemplazar']

export default function SubirYaml({ abierto, alCerrar, alTerminar }: { abierto: boolean; alCerrar: () => void; alTerminar: (texto: string) => void }) {
  const celular = useMediaQuery(useTheme().breakpoints.down('sm'))
  const entrada = useRef<HTMLInputElement>(null)
  const [ayuda, setAyuda] = useState<Ayuda | null>(null)
  const [mensajes, setMensajes] = useState('')
  const [yaml, setYaml] = useState('')
  const [copiado, setCopiado] = useState(false)
  const [filas, setFilas] = useState<Fila[] | null>(null)
  const [elegidas, setElegidas] = useState<Set<number>>(new Set())
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!abierto) {
      setMensajes(''); setYaml(''); setFilas(null); setElegidas(new Set()); setError(''); setCopiado(false); setAyuda(null)
      return
    }
    let vigente = true
    api<Ayuda>('/api/contrasenas/yaml/prompt').then((a) => { if (vigente) setAyuda(a) })
      .catch((e) => { if (vigente) setError(e instanceof Error ? e.message : 'No se pudo preparar el prompt.') })
    return () => { vigente = false }
  }, [abierto])

  const copiarPrompt = async () => {
    if (!ayuda) return
    try {
      // Con función: en un texto de reemplazo, «$&» o «$'» de una clave tendrían significado propio.
      await copiarTexto(ayuda.prompt.replace(ayuda.marca, () => mensajes.trim()))
      setCopiado(true)
      window.setTimeout(() => setCopiado(false), 2500)
    } catch {
      setError('No se pudo copiar: el navegador no dio permiso.')
    }
  }
  const leerArchivo = async (archivo: File) => {
    try {
      setYaml(await archivo.text())
      setError('')
    } catch {
      setError('No se pudo leer el archivo.')
    }
  }
  const pedir = async (hacer: () => Promise<void>) => {
    setOcupado(true)
    setError('')
    try {
      await hacer()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo.')
    } finally {
      setOcupado(false)
    }
  }
  const revisar = () => pedir(async () => {
    const r = await api<{ filas: Fila[] }>('/api/contrasenas/yaml/analizar', { method: 'POST', body: JSON.stringify({ texto: yaml }) })
    setFilas(r.filas)
    // Lo que reemplaza una clave guardada lo marca la persona.
    setElegidas(new Set(r.filas.filter((f) => SE_GUARDA.includes(f.accion) && f.accion !== 'reemplazar').map((f) => f.fila)))
  })
  const guardar = () => pedir(async () => {
    const mandadas = (filas ?? []).filter((f) => elegidas.has(f.fila)).map((f) => ({ fila: f.fila, accion: f.accion }))
    await api('/api/contrasenas/yaml/aplicar', { method: 'POST', body: JSON.stringify({ texto: yaml, elegidas: mandadas }) })
    alTerminar(`${mandadas.length === 1 ? 'Un acceso guardado' : `${mandadas.length} accesos guardados`}. Si usó un archivo, bórrelo: tiene las claves sin cifrar.`)
  })
  const marcar = (n: number, si: boolean) => setElegidas((v) => { const s = new Set(v); if (si) s.add(n); else s.delete(n); return s })

  const nota = { fontSize: ESCALA.nota, color: 'text.secondary' } as const
  const titulo = { fontSize: ESCALA.base, fontWeight: PESO.destacado } as const

  return (
    <Dialog open={abierto} onClose={ocupado ? undefined : alCerrar} fullWidth maxWidth="md" fullScreen={celular}>
      <DialogTitle sx={{ lineHeight: 1.3 }}>Subir accesos con ayuda de IA</DialogTitle>
      <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        {!filas && (
          <>
            <Box>
              <Typography sx={titulo}>1. Pegue los mensajes</Typography>
              <Typography sx={nota}>Tal como los recibió, con sus usuarios y claves.</Typography>
            </Box>
            <TextField multiline minRows={3} maxRows={8} value={mensajes} onChange={(e) => setMensajes(e.target.value)} placeholder="Ventanilla del ministerio, usuario…, contraseña…"
              inputProps={{ 'aria-label': 'Los mensajes con los accesos', spellCheck: false, autoComplete: 'off' }} />
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
              <Button variant="outlined" startIcon={<ContentCopyOutlinedIcon />} onClick={() => void copiarPrompt()} disabled={!ayuda || !mensajes.trim()}>
                {copiado ? 'Copiado' : 'Copiar el prompt'}
              </Button>
              <Typography sx={{ ...nota, color: PALETA.dorado, flex: 1, minWidth: 220 }}>La IA donde lo pegue verá las claves. Use una de confianza y borre después esa conversación.</Typography>
            </Box>
            {(ayuda?.sin_clave ?? 0) > 0 && (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
                <Button color="inherit" startIcon={<DownloadOutlinedIcon />} onClick={() => ayuda && descargarTexto('accesos-sin-clave.yml', ayuda.plantilla, 'application/yaml')}>Descargar plantilla</Button>
                <Typography sx={{ ...nota, flex: 1, minWidth: 220 }}>
                  Sin IA: {ayuda?.sin_clave === 1 ? 'el acceso que aún no tiene clave, listo para llenarla' : `los ${ayuda?.sin_clave} accesos que aún no tienen clave, listos para llenarla`} a mano.
                </Typography>
              </Box>
            )}
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.5, flexWrap: 'wrap' }}>
              <Box>
                <Typography sx={titulo}>2. Traiga el YAML</Typography>
                <Typography sx={nota}>Pegue la respuesta o suba el archivo. Verá cada acceso antes de guardar.</Typography>
              </Box>
              <Button variant="outlined" startIcon={<UploadFileOutlinedIcon />} onClick={() => entrada.current?.click()}>Subir el archivo</Button>
              <input ref={entrada} hidden type="file" accept=".yml,.yaml,.txt" aria-label="Archivo YAML de los accesos"
                onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void leerArchivo(f) }} />
            </Box>
            <TextField multiline minRows={5} maxRows={12} value={yaml} onChange={(e) => setYaml(e.target.value)} placeholder={'accesos:\n  - nombre: …'}
              inputProps={{ 'aria-label': 'El YAML con los accesos', spellCheck: false, autoComplete: 'off', style: { fontFamily: 'ui-monospace, monospace', fontSize: ESCALA.nota } }} />
          </>
        )}
        {ocupado && <LinearProgress />}
        {error && <Alert severity="error">{error}</Alert>}
        {filas && (
          <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, bgcolor: 'background.paper' }}>
            {filas.map((f) => {
              const sePuede = SE_GUARDA.includes(f.accion)
              return (
                <Box component="label" key={f.fila} sx={{ display: 'flex', gap: 1, alignItems: 'flex-start', px: 1, py: 1, cursor: sePuede ? 'pointer' : 'default', '&:not(:first-of-type)': { borderTop: '1px solid', borderColor: 'divider' } }}>
                  <Checkbox size="small" checked={elegidas.has(f.fila)} disabled={!sePuede} sx={{ p: 0.5 }} inputProps={{ 'aria-label': `Guardar ${f.nombre || 'acceso'} ${f.usuario}` }}
                    onChange={(e) => marcar(f.fila, e.target.checked)} />
                  <Box sx={{ minWidth: 0, flex: 1, overflowWrap: 'anywhere' }}>
                    <Typography sx={{ fontSize: ESCALA.base }}>{f.nombre || f.sitio || 'Sin nombre'}</Typography>
                    <Typography sx={nota}>{[f.usuario, f.sitio].filter(Boolean).join(' · ') || 'Sin usuario ni sitio'}</Typography>
                    {f.problema
                      ? <Typography sx={{ fontSize: ESCALA.nota, color: 'error.main' }}>{f.problema}</Typography>
                      : <Typography sx={{ fontSize: ESCALA.nota, color: f.accion === 'reemplazar' ? PALETA.dorado : 'text.secondary' }}>{QUE_HACE[f.accion]}</Typography>}
                    {f.avisos.map((a) => <Typography key={a} sx={{ fontSize: ESCALA.nota, color: PALETA.dorado }}>{a}</Typography>)}
                  </Box>
                </Box>
              )
            })}
          </Box>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 2, py: 1.25 }}>
        {filas && <Button onClick={() => { setFilas(null); setError('') }} disabled={ocupado}>Corregir</Button>}
        <Button onClick={alCerrar} disabled={ocupado}>Cancelar</Button>
        {filas
          ? <Button variant="contained" disableElevation onClick={() => void guardar()} disabled={ocupado || !elegidas.size}>Guardar {elegidas.size || ''}</Button>
          : <Button variant="contained" disableElevation onClick={() => void revisar()} disabled={ocupado || !yaml.trim()}>Revisar</Button>}
      </DialogActions>
    </Dialog>
  )
}
