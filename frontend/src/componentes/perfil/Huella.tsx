/**
 * ENTRAR CON LA HUELLA, en Mi perfil → Seguridad (2026-12-21, `huella.ts`): activarla en este equipo (pide la contraseña),
 * ver en qué equipos está, cuándo se usó cada una, y quitarla. La fila no aparece si Qillqa no la tiene configurada.
 * Desde un equipo que no la admite se ve la lista igual: así se quita la de un teléfono perdido.
 */
import { useCallback, useEffect, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import FingerprintIcon from '@mui/icons-material/Fingerprint'
import { alLlegarLecturaNueva, api } from '../../api'
import { activarHuella, huellaDisponible, motivoHuella, quitarHuella, type Llave, type MisLlaves } from '../../huella'
import { PALETA } from '../../paleta'

const cuando = (iso: string) => new Date(iso).toLocaleString('es-PE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export default function Huella({ Fila, alAviso }: {
  Fila: (p: { icono: React.ReactNode; etiqueta: string; valor: string; alPulsar?: () => void }) => React.ReactElement
  alAviso: (t: string) => void
}) {
  const [abierto, setAbierto] = useState(false)
  const [mias, setMias] = useState<MisLlaves | null>(null)
  const [disponible, setDisponible] = useState(false)
  const [clave, setClave] = useState('')
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)

  const cargar = useCallback(() => api<MisLlaves>('/api/cuenta/llaves').then(setMias).catch(() => undefined), [])
  useEffect(() => {
    void cargar()
    void huellaDisponible().then(setDisponible)
    // Con mala señal se pinta la copia guardada en el equipo: al llegar lo fresco se vuelve a leer, para que una
    // llave que dejó de valer no siga como activada.
    return alLlegarLecturaNueva('/api/cuenta/llaves', () => void cargar())
  }, [cargar])

  if (!mias?.configurada) return null
  const vigentes = mias.llaves.filter((x) => x.vigente).length

  const cerrar = () => { setAbierto(false); setClave(''); setError('') }
  const activar = async (e: React.FormEvent) => {
    e.preventDefault()
    setOcupado(true)
    setError('')
    try {
      await activarHuella(clave)
      setClave('')
      alAviso('Listo: ya puede entrar con la huella en este equipo.')
      await cargar()
    } catch (fallo) {
      setError(motivoHuella(fallo, 'activar'))
    }
    setOcupado(false)
  }
  const quitar = async (x: Llave) => {
    setOcupado(true)
    setError('')
    try {
      await quitarHuella(x, mias.rp_id)
      alAviso(`Se quitó «${x.nombre}».`)
      await cargar()
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : 'No se pudo quitar.')
    }
    setOcupado(false)
  }

  return (
    <>
      <Fila icono={<FingerprintIcon />} etiqueta="Entrar con la huella"
        valor={vigentes ? `Activada en ${vigentes} equipo${vigentes === 1 ? '' : 's'}` : disponible ? 'Activar la huella en este equipo' : 'Sin activar'}
        alPulsar={() => setAbierto(true)} />
      <Dialog open={abierto} onClose={() => !ocupado && cerrar()} maxWidth="xs" fullWidth>
        <Box sx={{ p: 2.5, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          <Typography component="h2" sx={{ fontSize: 17, fontWeight: 600 }}>Entrar con la huella</Typography>
          <Typography variant="body2" color="text.secondary">
            Use la huella, el rostro o el PIN con que desbloquea este equipo, sin escribir la contraseña, que sigue sirviendo.
            Actívela solo en un equipo suyo: quien sepa su PIN también podrá entrar. Cambiar la contraseña la desactiva en todos.
          </Typography>
          {disponible ? (
            <Box component="form" onSubmit={(e: React.FormEvent) => void activar(e)} sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
              {/* El usuario, oculto: el llavero del navegador sabe de qué cuenta es la contraseña. */}
              <input type="text" name="usuario" autoComplete="username" value={localStorage.getItem('qillqa_usuario') ?? ''} readOnly hidden />
              <TextField label="Su contraseña actual" type="password" name="clave" autoComplete="current-password" size="small" fullWidth
                value={clave} onChange={(e) => setClave(e.target.value)} />
              <Button type="submit" variant="contained" disableElevation startIcon={<FingerprintIcon />} disabled={ocupado || !clave} sx={{ minHeight: 44 }}>
                Activar la huella en este equipo
              </Button>
            </Box>
          ) : (
            <Typography variant="body2">Este navegador no puede usar la huella aquí. Abra Qillqa en su celular, con el enlace de siempre, para activarla.</Typography>
          )}
          {error && <Alert severity="error">{error}</Alert>}
          {mias.llaves.length > 0 && (
            <Box>
              {mias.llaves.map((x) => (
                <Box key={x.id} sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.75, minHeight: 52, borderTop: 1, borderColor: PALETA.borde }}>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography variant="body2" noWrap>{x.nombre}</Typography>
                    <Typography variant="caption" color="text.secondary" component="div" sx={{ lineHeight: 1.35 }}>
                      {!x.vigente ? 'Dejó de valer al cambiar la contraseña' : x.ultimo_uso ? `Último uso: ${cuando(x.ultimo_uso)}` : `Sin usar, activada el ${cuando(x.creada_en ?? '')}`}
                      {x.vigente && x.respaldada && ' · Sirve también en los otros equipos de su cuenta de Google o Apple'}
                    </Typography>
                  </Box>
                  <Button color="error" onClick={() => void quitar(x)} disabled={ocupado} aria-label={`Quitar ${x.nombre}`} sx={{ minHeight: 44 }}>Quitar</Button>
                </Box>
              ))}
            </Box>
          )}
          <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Button onClick={cerrar} disabled={ocupado}>Cerrar</Button>
          </Box>
        </Box>
      </Dialog>
    </>
  )
}
