import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import Box from '@mui/material/Box'
import Card from '@mui/material/Card'
import CardContent from '@mui/material/CardContent'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import Link from '@mui/material/Link'
import TextField from '@mui/material/TextField'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import Alert from '@mui/material/Alert'
import FingerprintIcon from '@mui/icons-material/Fingerprint'
import { api, recordarClaveTemporal } from '../api'
import { comprobarServidor, convieneComprobar } from '../sesion.ts'
import { entrarConHuella, huellaDisponible, motivoHuella } from '../huella'
import { alCambiarEntorno, esInstanciaPrueba, esPrueba, preguntarEntorno } from '../entornoPrueba'
import { destinoDespuesDeEntrar } from './Ir'
import { ANCHO_MINIMO, leerDivision } from '../division'
import { motivoGuardado } from '../miniAppTelegram.ts'

interface RespuestaLogin {
  token: string
  usuario: { nombre: string; cuenta: string; rol: string; debe_cambiar_clave?: boolean; debe_completar_datos?: boolean; generador_prompts?: boolean }
}

export default function Login() {
  // En qué Qillqa se está (2026-11-28): aquí no hace falta banda, el título ya lo dice; lo que cambió es de dónde se
  // sabe. Antes solo de la compilación (`npm run dev` con el proxy al 8010); ahora también del servidor, así que la
  // prueba servida con una compilación tampoco se confunde con producción.
  const [prueba, setPrueba] = useState(esPrueba)
  useEffect(() => {
    preguntarEntorno()
    return alCambiarEntorno(() => setPrueba(esPrueba()))
  }, [])
  const [usuario, setUsuario] = useState(esInstanciaPrueba ? 'prueba' : '')
  const [clave, setClave] = useState('')
  // Si se llegó aquí desde la MINI APP de Telegram sin poder entrar (2026-12-09), el servidor ya explicó por qué
  // (cuenta sin vincular, o una clave temporal que hay que elegir en el navegador): se dice, en vez de dejar a la
  // persona delante de un formulario que no sabe por qué le piden.
  const [error, setError] = useState(motivoGuardado)
  const [cargando, setCargando] = useState(false)
  // «Entrar con la huella» (2026-12-21, `huella.ts`): solo si el equipo la tiene y Qillqa la admite en esta dirección.
  const [conHuella, setConHuella] = useState(false)
  useEffect(() => { void huellaDisponible().then(setConHuella) }, [])
  // «¿Olvidaste tu contraseña?»: avisa al administrador, que restablece la
  // cuenta a su clave inicial. No hay correo de recuperación porque el sistema
  // no guarda correos de los usuarios (ver api/auth.py::olvide_mi_clave).
  const [dlgOlvide, setDlgOlvide] = useState(false)
  const [usuarioOlvido, setUsuarioOlvido] = useState('')
  const [avisoOlvido, setAvisoOlvido] = useState('')
  const navegar = useNavigate()

  // El servidor se fue estando en esta pantalla con la sesión vencida: se abre con lo guardado (sesion.ts).
  useEffect(() => {
    const mirar = () => { if (convieneComprobar()) void comprobarServidor().then((falta) => { if (falta) navegar(destinoDespuesDeEntrar() ?? '/', { replace: true }) }) }
    mirar()
    window.addEventListener('offline', mirar)
    return () => window.removeEventListener('offline', mirar)
  }, [navegar])

  const pedirAyuda = async () => {
    try {
      const r = await api<{ mensaje: string }>('/api/auth/olvide', {
        method: 'POST',
        body: JSON.stringify({ usuario: usuarioOlvido }),
      })
      setAvisoOlvido(r.mensaje)
      setUsuarioOlvido('')
    } catch {
      // La respuesta es siempre la misma, exista o no la cuenta: si fallara
      // distinto, se podría averiguar qué usuarios hay probando nombres.
      setAvisoOlvido('Aviso enviado. El administrador de la entidad lo atenderá.')
    }
  }

  /** Con la sesión en la mano: se guarda y se va a donde toque. Lo mismo con la contraseña y con la huella. */
  const abrirSesion = (datos: RespuestaLogin, cuenta: string) => {
    localStorage.setItem('qillqa_token', datos.token)
    localStorage.setItem('qillqa_usuario', cuenta)
    localStorage.setItem('qillqa_nombre', datos.usuario.nombre)
    localStorage.setItem('qillqa_rol', datos.usuario.rol)
    // La página «Generador de prompts», solo para su dueño (2026-11-16).
    localStorage.setItem('qillqa_generador_prompts', datos.usuario.generador_prompts ? 'si' : 'no')
    // Clave TEMPORAL (la puso el administrador y viajó por un mensaje): antes
    // de nada, la persona elige la suya. El servidor también lo exige, así
    // que esto solo evita el rebote feo de entrar y ser expulsado.
    // Datos al primer ingreso (2026-10-18): después de la contraseña (si es temporal), sus datos.
    if (datos.usuario.debe_completar_datos) localStorage.setItem('qillqa_datos_pendientes', 'si')
    else localStorage.removeItem('qillqa_datos_pendientes')
    localStorage.setItem('qillqa_pasos_ingreso', datos.usuario.debe_cambiar_clave && datos.usuario.debe_completar_datos ? '2' : '1')
    if (datos.usuario.debe_cambiar_clave) {
      localStorage.setItem('qillqa_clave_temporal', 'si')
      recordarClaveTemporal(clave.trim())
      navegar('/clave', { replace: true })
      return
    }
    localStorage.removeItem('qillqa_clave_temporal')
    if (datos.usuario.debe_completar_datos) { navegar('/bienvenida', { replace: true }); return }
    const destino = destinoDespuesDeEntrar()
    // Con una vista dividida guardada en este aparato, se vuelve a ella tal como estaba (2026-12-13): el marco de
    // paneles solo se arma al CARGAR la página, así que aquí se carga, y no se navega por dentro.
    const dividida = leerDivision()
    if (dividida && window.innerWidth >= ANCHO_MINIMO) { window.location.replace(destino ?? dividida.afuera); return }
    navegar(destino ?? '/', { replace: true })
  }

  const entrar = async (evento: React.FormEvent) => {
    evento.preventDefault()
    setError('')
    setCargando(true)
    try {
      const datos = await api<RespuestaLogin>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ usuario: usuario.trim(), clave: clave.trim() }),
      })
      abrirSesion(datos, usuario.trim())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo iniciar sesión.')
    } finally {
      setCargando(false)
    }
  }

  const entrarHuella = async () => {
    setError('')
    setCargando(true)
    try {
      const datos = await entrarConHuella<RespuestaLogin>()
      abrirSesion(datos, datos.usuario.cuenta)
    } catch (e) {
      setError(motivoHuella(e, 'entrar'))
    } finally {
      setCargando(false)
    }
  }

  if (new URLSearchParams(window.location.search).get('entorno') === 'prueba' && !esInstanciaPrueba) {
    return <Alert severity="warning">El acceso de prueba requiere la web conectada a la API 8010 y al servicio de edición 8011.</Alert>
  }

  return (
    <Box
      sx={{
        // 100dvh: en el celular la barra del navegador y el teclado no
        // empujan el formulario fuera de la vista.
        minHeight: '100dvh',
        display: 'flex',
        alignItems: { xs: 'flex-start', sm: 'center' },
        justifyContent: 'center',
        pt: { xs: 4, sm: 2 },
        px: 2,
        pb: 2,
      }}
    >
      {/* La tarjeta se ajusta al ancho del celular (360 px) sin desbordar. */}
      <Card variant="outlined" sx={{ width: '100%', maxWidth: 380, borderRadius: 3.5, p: 1 }}>
        <CardContent component="form" onSubmit={entrar}>
          <Typography variant="h5" gutterBottom>
            {prueba ? 'Qillqa de prueba' : 'Qillqa'}
          </Typography>
          <Typography color="text.secondary" gutterBottom>
            {prueba ? 'Ingresa con tu cuenta de prueba. Nada de lo que hagas aquí es real.' : import.meta.env.VITE_NOMBRE_DESPACHO || 'Entidad de demostración'}
          </Typography>
          {error && <Alert severity="error" sx={{ my: 1 }}>{error}</Alert>}
          <TextField
            label="Usuario o correo institucional"
            name="usuario"
            autoComplete="username"
            fullWidth
            margin="normal"
            value={usuario}
            onChange={(e) => setUsuario(e.target.value)}
            autoFocus={!esInstanciaPrueba}
          />
          <TextField
            label="Contraseña"
            type="password"
            name="clave"
            autoFocus={esInstanciaPrueba}
            autoComplete="current-password"
            fullWidth
            margin="normal"
            value={clave}
            onChange={(e) => setClave(e.target.value)}
          />
          <Button
            type="submit"
            variant="contained"
            fullWidth
            size="large"
            sx={{ mt: 2 }}
            disabled={cargando || !usuario || !clave}
          >
            Ingresar
          </Button>
          {conHuella && (
            <Button fullWidth size="large" variant="outlined" startIcon={<FingerprintIcon />} sx={{ mt: 1.25 }} disabled={cargando} onClick={() => void entrarHuella()}>
              Entrar con la huella
            </Button>
          )}
          <Box sx={{ textAlign: 'center', mt: 1.5 }}>
            <Link
              component="button"
              type="button"
              variant="body2"
              underline="hover"
              onClick={() => {
                setUsuarioOlvido(usuario)
                setAvisoOlvido('')
                setDlgOlvide(true)
              }}
            >
              ¿Olvidaste tu contraseña?
            </Link>
          </Box>
        </CardContent>
      </Card>

      <Dialog open={dlgOlvide} onClose={() => setDlgOlvide(false)} fullWidth maxWidth="xs">
        <DialogTitle>¿Olvidaste tu contraseña?</DialogTitle>
        <DialogContent>
          {avisoOlvido ? (
            <Alert severity="success" sx={{ mt: 1 }}>
              {avisoOlvido}
            </Alert>
          ) : (
            <>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                Escriba su usuario: el administrador restablecerá su contraseña y se la comunicará.
              </Typography>
              <TextField
                autoFocus={!esInstanciaPrueba}
                fullWidth
                size="small"
                label="Su usuario"
                value={usuarioOlvido}
                onChange={(e) => setUsuarioOlvido(e.target.value)}
              />
            </>
          )}
        </DialogContent>
        <DialogActions>
          {!avisoOlvido && <Button onClick={() => setDlgOlvide(false)}>Cancelar</Button>}
          {!avisoOlvido && (
            <Button
              variant="contained"
              onClick={pedirAyuda}
              disabled={usuarioOlvido.trim().length < 3}
            >
              Avisar al administrador
            </Button>
          )}
        </DialogActions>
      </Dialog>
    </Box>
  )
}
