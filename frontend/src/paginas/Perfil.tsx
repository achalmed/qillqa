/**
 * MI PERFIL (`/perfil`, 2026-10-12) — como los ajustes de Telegram o WhatsApp en el celular.
 *
 *   ┌ foto grande con el botón de cámara · nombre · «Info» ┐
 *   │ Nombre · Celular · Correo · DNI · Cargo · Rol · Usuario │  ← filas tocables
 *   └ Cambiar contraseña (la página de siempre, /clave)     ┘
 *     Entrar con la huella (2026-12-21, componentes/perfil/Huella.tsx): activarla en este equipo y quitarla.
 *     Tokens de los studios (2026-11-17, componentes/perfil/TokensStudios.tsx): emitir y revocar el de Yachay.
 *
 * Cada fila abre su edición en una hoja inferior (diálogo en escritorio) que guarda SOLO ese
 * dato (`PUT /api/cuenta/perfil`). El rol se muestra y lo cambia quien administra; el cargo se
 * elige entre los de su mismo rol. La foto se recorta cuadrada en el servidor
 * (`POST|DELETE /api/cuenta/foto`). Se llega desde el menú de la cuenta (Marco) y desde el chat.
 * «Avisos y sonidos» (2026-10-13): activar los avisos push en este dispositivo y apagar los sonidos
 * de Qillqa (`componentes/perfil/AvisosYSonidos.tsx`).
 */
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import CircularProgress from '@mui/material/CircularProgress'
import Dialog from '@mui/material/Dialog'
import Drawer from '@mui/material/Drawer'
import FormControlLabel from '@mui/material/FormControlLabel'
import IconButton from '@mui/material/IconButton'
import InputAdornment from '@mui/material/InputAdornment'
import LinearProgress from '@mui/material/LinearProgress'
import ListItemIcon from '@mui/material/ListItemIcon'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import Radio from '@mui/material/Radio'
import RadioGroup from '@mui/material/RadioGroup'
import Snackbar from '@mui/material/Snackbar'
import Switch from '@mui/material/Switch'
import TextField from '@mui/material/TextField'
import TuneOutlinedIcon from '@mui/icons-material/TuneOutlined'
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined'
import { guardarPreferencia, leerPreferencias, MODALIDADES, type Modalidad, type Preferencias } from '../preferencias'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import AdminPanelSettingsOutlinedIcon from '@mui/icons-material/AdminPanelSettingsOutlined'
import AutorenewIcon from '@mui/icons-material/Autorenew'
import AndroidIcon from '@mui/icons-material/Android'
import AlternateEmailIcon from '@mui/icons-material/AlternateEmail'
import BadgeOutlinedIcon from '@mui/icons-material/BadgeOutlined'
import ChecklistOutlinedIcon from '@mui/icons-material/ChecklistOutlined'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import CloudDoneOutlinedIcon from '@mui/icons-material/CloudDoneOutlined'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import LockResetIcon from '@mui/icons-material/LockReset'
import SdStorageOutlinedIcon from '@mui/icons-material/SdStorageOutlined'
import MailOutlineIcon from '@mui/icons-material/MailOutline'
import PersonOutlineIcon from '@mui/icons-material/PersonOutline'
import PhoneCallbackOutlinedIcon from '@mui/icons-material/PhoneCallbackOutlined'
import ContactsOutlinedIcon from '@mui/icons-material/ContactsOutlined'
import EventOutlinedIcon from '@mui/icons-material/EventOutlined'
import PhoneIphoneOutlinedIcon from '@mui/icons-material/PhoneIphoneOutlined'
import PhotoCameraOutlinedIcon from '@mui/icons-material/PhotoCameraOutlined'
import PhotoLibraryOutlinedIcon from '@mui/icons-material/PhotoLibraryOutlined'
import WidgetsOutlinedIcon from '@mui/icons-material/WidgetsOutlined'
import WorkOutlineIcon from '@mui/icons-material/WorkOutline'
import { agendaEnElTelefono, contactosEnElTelefono, llamadasEnElTelefono, widgetEnElTelefono } from '../abrirTelefono'
import { api, borrarDatosDeEsteEquipo, subirArchivo } from '../api'
import Marco from '../componentes/Marco'
import { alCambiarCopia, avanceCopia, copiarEquipo, elegirModulo, leerAvanceGuardado, modulosApagados, pedirPermanencia } from '../copia/copiaEquipo'
import { MODULOS_COPIA } from '../copia/modulos'
import { codigoGuardado, completarCodigo } from '../sinconexion'
import { FranjaTitulo } from '@qillqa/tiqsi'
import { useCompilacionAutomatica } from '@qillqa/tiqsi/compilacion'
import AvatarPersona from '../componentes/perfil/AvatarPersona'
import AvisosYSonidos from '../componentes/perfil/AvisosYSonidos'
import Huella from '../componentes/perfil/Huella'
import TokensStudios from '../componentes/perfil/TokensStudios'
import { abrirTarjeta, ponerVersion } from '../componentes/perfil/fotos'
import { useVentanaVisible } from '@qillqa/rimay/publico'
import { PALETA } from '../paleta'
import { equipoDe, leerApp, situacion, type AppPublicada } from '../appAndroid'
import { elTelefonoPuede, enlaceCentro, versionDeLaApp } from '../telefono'
import { ETIQUETA_ROL, MAX_ACERCA, celularLegible, errorDe, nombresParaEditar, normalizarCelular, type MiPerfil } from '../perfil'

type Campo = 'nombre' | 'celular' | 'email' | 'dni' | 'cargo' | 'acerca'

const TITULO: Record<Campo, string> = {
  nombre: 'Su nombre',
  celular: 'Su celular',
  email: 'Su correo',
  dni: 'Su DNI',
  cargo: 'Su cargo',
  acerca: 'Info',
}

/** Una fila tocable del perfil: icono, etiqueta pequeña y el valor (o «Añadir»). */
function Fila({ icono, etiqueta, valor, ayuda, alPulsar }: { icono: React.ReactNode; etiqueta: string; valor: string; ayuda?: string; alPulsar?: () => void }) {
  return (
    <ButtonBase
      onClick={alPulsar}
      disabled={!alPulsar}
      sx={{ display: 'flex', width: '100%', alignItems: 'center', gap: 2, px: 2, py: 1.25, textAlign: 'left', minHeight: 60, '&:hover': { bgcolor: alPulsar ? PALETA.superficieTenue : undefined }, '& + &': { borderTop: '1px solid', borderColor: 'divider' } }}
    >
      <Box sx={{ color: PALETA.textoTenue, display: 'flex', flexShrink: 0 }}>{icono}</Box>
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Typography variant="caption" color="text.secondary" component="div" sx={{ lineHeight: 1.3 }}>{etiqueta}</Typography>
        <Typography sx={{ fontSize: 16, color: valor ? 'text.primary' : 'primary.main', overflowWrap: 'anywhere' }}>{valor || 'Añadir'}</Typography>
        {ayuda && <Typography variant="caption" sx={{ color: PALETA.textoTenue, display: 'block', lineHeight: 1.3 }}>{ayuda}</Typography>}
      </Box>
      {alPulsar && <ChevronRightIcon sx={{ color: PALETA.apagado, flexShrink: 0 }} />}
    </ButtonBase>
  )
}

/** Cuándo se guardó: «hoy a las 11:40» o «el 24/12 a las 18:05». */
function cuando(en: number): string {
  const d = new Date(en)
  const hora = d.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false })
  return d.toDateString() === new Date().toDateString() ? `hoy a las ${hora}` : `el ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} a las ${hora}`
}

/** Lo que este equipo tiene para trabajar sin servidor (2026-12-25, copia/copiaEquipo.ts). Se guarda solo; aquí se ve
 *  cómo va y se puede pedir ya, también con los datos del celular y con los PDF. */
function SinConexion() {
  const [a, setA] = useState(avanceCopia)
  const [codigo, setCodigo] = useState<{ total: number; guardados: number } | null>(null)
  const [fuera, setFuera] = useState(modulosApagados)
  const [eligiendo, setEligiendo] = useState(false)
  useEffect(() => {
    const quitar = alCambiarCopia(() => { setA(avanceCopia()); setFuera(modulosApagados()) })
    void leerAvanceGuardado()
    void pedirPermanencia()
    const mirar = () => void codigoGuardado().then(setCodigo)
    mirar()
    const id = window.setInterval(mirar, 5000)
    return () => { quitar(); window.clearInterval(id) }
  }, [])
  const codigoListo = !codigo || codigo.guardados >= codigo.total
  const trabajando = a.fase !== ''
  const valor = a.fase === 'datos' ? 'Guardando los datos' : a.fase === 'archivos' ? 'Guardando los PDF'
    : !codigoListo ? 'Guardando la aplicación' : a.completa_en ? 'Este equipo está listo' : 'Guardar todo ahora'
  const ayuda = trabajando && a.total ? `${a.hechos} de ${a.total}`
    : !codigoListo ? `${codigo!.guardados} de ${codigo!.total} partes`
      : a.completa_en ? [`Guardado ${cuando(a.completa_en)}.`, a.archivos_faltan ? `Faltan ${a.archivos_faltan} PDF: se guardan con wifi o tocando aquí.` : 'Toque para actualizarlo.'].join(' ')
        : 'Para abrir y trabajar aunque no haya servidor.'
  return (
    <>
      <Fila icono={<CloudDoneOutlinedIcon />} etiqueta="Trabajar sin conexión" valor={valor}
        ayuda={a.permanente === false && !trabajando ? `${ayuda} Instale la aplicación para que el equipo no lo borre si falta espacio.` : ayuda}
        alPulsar={trabajando ? undefined : () => { void completarCodigo(); void copiarEquipo(true) }} />
      {trabajando && <LinearProgress variant={a.total ? 'determinate' : 'indeterminate'} value={a.total ? Math.min(100, (100 * a.hechos) / a.total) : undefined} aria-label={valor} sx={{ mx: 2, mb: 1, height: 3, borderRadius: 2 }} />}
      <Fila icono={<ChecklistOutlinedIcon />} etiqueta="Qué se guarda sin conexión" alPulsar={() => setEligiendo(true)}
        valor={fuera.size === 0 ? 'Todos los módulos' : `${MODULOS_COPIA.length - fuera.size} de ${MODULOS_COPIA.length}`} />
      <Dialog open={eligiendo} onClose={() => setEligiendo(false)} maxWidth="xs" fullWidth aria-labelledby="que-se-guarda">
        <Box sx={{ px: 2.5, pt: 2.5, pb: 1 }}>
          <Typography id="que-se-guarda" sx={{ fontSize: 17, fontWeight: 600 }}>Qué se guarda en este equipo</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            Se actualiza solo mientras Qillqa está abierta. Al apagar un módulo, su copia se borra de este equipo; en el servidor no cambia nada.
          </Typography>
        </Box>
        <Box sx={{ overflowY: 'auto', px: 1 }}>
          {MODULOS_COPIA.map((m) => (
            <Box component="label" key={m.id} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 1.5, py: 0.75, minHeight: 48, cursor: 'pointer', borderRadius: 2, '&:hover': { bgcolor: PALETA.superficieTenue } }}>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography sx={{ fontSize: 15.5 }}>{m.nombre}</Typography>
                {'ayuda' in m && <Typography variant="caption" sx={{ color: PALETA.textoTenue, display: 'block', lineHeight: 1.3 }}>{m.ayuda}</Typography>}
              </Box>
              <Switch checked={!fuera.has(m.id)} onChange={(_, v) => void elegirModulo(m.id, v)} />
            </Box>
          ))}
        </Box>
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', px: 2.5, py: 1.5 }}>
          <Button onClick={() => setEligiendo(false)}>Listo</Button>
        </Box>
      </Dialog>
    </>
  )
}

/** «Mostrar mi estado en línea a los demás» (2026-10-19): apagado, el equipo me ve desconectado; el
 *  administrador sigue viendo el estado real (Administración → Uso). */
/** Los datos guardados en este equipo (2026-11-13): cuánto ocupan y el borrado explícito, para un equipo prestado.
 *  Cerrar sesión ya no los borra (api.ts::cerrarSesion): así todo abre al instante al volver. */
function DatosDelEquipo({ alAviso }: { alAviso: (t: string) => void }) {
  const [ocupa, setOcupa] = useState('')
  const [confirmar, setConfirmar] = useState(false)
  const [borrando, setBorrando] = useState(false)
  const medir = () => {
    void navigator.storage?.estimate?.().then((e) => {
      const mb = (e.usage ?? 0) / (1024 * 1024)
      setOcupa(mb < 1 ? 'Menos de 1 MB' : `${Math.round(mb)} MB`)
    }).catch(() => undefined)
  }
  useEffect(medir, [])
  const borrar = async () => {
    setBorrando(true)
    await borrarDatosDeEsteEquipo().catch(() => undefined)
    setBorrando(false)
    setConfirmar(false)
    medir()
    alAviso('Se borraron los datos de este equipo')
  }
  return (
    <>
      <Fila icono={<SdStorageOutlinedIcon />} etiqueta={ocupa ? `Datos en este equipo · ${ocupa}` : 'Datos en este equipo'} valor="Borrar los datos de este equipo" alPulsar={() => setConfirmar(true)} />
      <Dialog open={confirmar} onClose={() => !borrando && setConfirmar(false)} maxWidth="xs" fullWidth>
        <Box sx={{ p: 2.5, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          <Typography sx={{ fontSize: 17, fontWeight: 600 }}>¿Borrar los datos de este equipo?</Typography>
          <Typography variant="body2" color="text.secondary">
            Qillqa guarda en este equipo sus documentos, contactos, chat y agenda para abrir al instante y seguir trabajando sin señal. Bórrelo solo si el equipo es prestado o lo usará otra persona. En el servidor no se borra nada y la sesión sigue abierta.
          </Typography>
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1, mt: 0.5 }}>
            <Button onClick={() => setConfirmar(false)} disabled={borrando}>Cancelar</Button>
            <Button variant="contained" color="error" onClick={() => void borrar()} disabled={borrando}>Borrar</Button>
          </Box>
        </Box>
      </Dialog>
    </>
  )
}

/**
 * La app de Android (2026-12-21): descargarla o saber si hay una más nueva y, dentro de ella, abrir su centro de control (cómo
 * está cada función, los permisos de Android y los accesos guardados; telefono.ts). En un iPhone no sirve, y no sale.
 */
function AppAndroid() {
  const navegar = useNavigate()
  const [app, setApp] = useState<AppPublicada | null>(null)
  useEffect(() => { void leerApp().then(setApp).catch(() => undefined) }, [])
  const equipo = equipoDe(navigator.userAgent)
  // Las versiones anteriores a la 0.11 no tienen centro: no lo declaran y la fila no sale.
  const centro = elTelefonoPuede('centro')
  if ((!app && !centro) || equipo === 'iphone') return null
  const como = app ? situacion(app.codigo, versionDeLaApp()) : 'al_dia'
  const valor = como === 'nueva' ? 'Hay una versión nueva' : como === 'al_dia' ? 'Tiene la última versión' : 'Instalar la app'
  return (
    <Tarjeta>
      {centro && (
        <Fila icono={<TuneOutlinedIcon />} etiqueta="Este teléfono" valor="Centro de control"
          ayuda="Cómo está cada función de la app, lo que necesita de Android y los accesos guardados."
          alPulsar={() => { window.location.href = enlaceCentro(app?.codigo ?? 0) }} />
      )}
      {app && (
        <Fila icono={<AndroidIcon />} etiqueta={`App para Android · ${app.version}`} valor={valor}
          ayuda={como === 'fuera' ? 'Escanear, grabar reuniones, el widget del día y saber quién llama.' : undefined} alPulsar={() => navegar('/instalar-app')} />
      )}
    </Tarjeta>
  )
}

function MostrarPresencia({ alAviso }: { alAviso: (t: string) => void }) {
  const [visible, setVisible] = useState<boolean | null>(null)
  useEffect(() => { api<{ visible: boolean }>('/api/presencia/visible').then((r) => setVisible(r.visible)).catch(() => setVisible(true)) }, [])
  const cambiar = (v: boolean) => {
    setVisible(v)
    api('/api/presencia/visible', { method: 'PUT', body: JSON.stringify({ visible: v }) }).then(() => alAviso(v ? 'Los demás ven tu estado.' : 'Los demás te ven desconectado.')).catch(() => { setVisible(!v); alAviso('No se pudo cambiar.') })
  }
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, px: 2, py: 1.25, minHeight: 60 }}>
      <Box sx={{ color: 'text.secondary', display: 'flex', flexShrink: 0 }}><VisibilityOutlinedIcon /></Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="body2">Mostrar mi estado en línea a los demás</Typography>
        <Typography variant="caption" color="text.secondary">Apagado, el equipo te ve desconectado. El administrador sigue viendo tu estado.</Typography>
      </Box>
      <Switch size="small" checked={visible ?? true} disabled={visible === null} onChange={(_, v) => cambiar(v)} inputProps={{ 'aria-label': 'Mostrar mi estado en línea a los demás' }} />
    </Box>
  )
}

/** Cómo abrir un proyecto de ley y un documento (2026-10-19): formulario, Formato Word o preguntar. */
function ComoAbrir({ alAviso }: { alAviso: (t: string) => void }) {
  const [pref, setPref] = useState<Preferencias | null>(null)
  useEffect(() => { void leerPreferencias().then(setPref) }, [])
  const [compilaSola, ponerCompilaSola] = useCompilacionAutomatica()
  const fila = (clave: keyof Preferencias, etiqueta: string) => (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, px: 2, py: 1.25, minHeight: 60, '& + &': { borderTop: '1px solid', borderColor: 'divider' } }}>
      <Box sx={{ color: 'text.secondary', display: 'flex', flexShrink: 0 }}><TuneOutlinedIcon /></Box>
      <Typography variant="body2" sx={{ flex: 1, minWidth: 0 }}>{etiqueta}</Typography>
      <TextField select size="small" value={pref?.[clave] ?? ''} disabled={!pref} onChange={(e) => { const v = e.target.value as Modalidad; setPref((p) => (p ? { ...p, [clave]: v } : p)); void guardarPreferencia(clave, v).then(() => alAviso('Guardado.')) }} sx={{ minWidth: 168 }} inputProps={{ 'aria-label': etiqueta }}>
        {MODALIDADES.map((m) => <MenuItem key={m.valor} value={m.valor}>{m.nombre}</MenuItem>)}
      </TextField>
    </Box>
  )
  return (
    <>
      <Typography variant="overline" sx={{ display: 'block', px: 2, pt: 1.5, color: 'text.secondary', lineHeight: 1.6 }}>Cómo abrir</Typography>
      {fila('modalidad_proyectos', 'Un proyecto de ley')}
      {fila('modalidad_documentos', 'Un documento (borrador)')}
      <Typography variant="overline" sx={{ display: 'block', px: 2, pt: 1.5, color: 'text.secondary', lineHeight: 1.6, borderTop: '1px solid', borderColor: 'divider' }}>PDF</Typography>
      <Box component="label" sx={{ display: 'flex', alignItems: 'center', gap: 2, px: 2, py: 1.25, minHeight: 60, cursor: 'pointer' }}>
        <Box sx={{ color: 'text.secondary', display: 'flex', flexShrink: 0 }}><AutorenewIcon /></Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="body2">Compilación automática</Typography>
          <Typography variant="caption" color="text.secondary">El PDF se actualiza solo al dejar de escribir. Apagada, con un botón.</Typography>
        </Box>
        <Switch checked={compilaSola} onChange={(_, v) => ponerCompilaSola(v)} inputProps={{ 'aria-label': 'Compilación automática' }} />
      </Box>
    </>
  )
}

function Tarjeta({ children }: { children: React.ReactNode }) {
  // En el celular, de borde a borde (como los ajustes de Android); en pantalla ancha, una tarjeta.
  return (
    <Box sx={(t) => ({ bgcolor: 'background.paper', borderTop: '1px solid', borderBottom: '1px solid', borderColor: 'divider', overflow: 'hidden', [t.breakpoints.up('sm')]: { border: '1px solid', borderColor: 'divider', borderRadius: '20px' } })}>
      {children}
    </Box>
  )
}

/** La hoja de edición de un dato: hoja inferior sobre el teclado en el celular, diálogo en escritorio. */
function HojaEdicion({ campo: pedido, perfil, alCerrar, alGuardado }: { campo: Campo | null; perfil: MiPerfil; alCerrar: () => void; alGuardado: (p: MiPerfil) => void }) {
  const tema = useTheme()
  const celular = useMediaQuery(tema.breakpoints.down('sm'))
  // La hoja queda montada al cerrarse (sale deslizándose) con el último dato que se editó.
  const abierta = pedido !== null
  const ultimo = useRef<Campo | null>(pedido)
  if (pedido) ultimo.current = pedido
  const campo = pedido ?? ultimo.current
  const visible = useVentanaVisible(celular && abierta)
  const [valores, setValores] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)
  // El primer campo: en la hoja inferior, `autoFocus` llega cuando la hoja aún está oculta (la
  // transición la muestra después) y se pierde; se enfoca al terminar de entrar.
  const primero = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (!pedido) return
    setError('')
    const n = nombresParaEditar(perfil)
    setValores({
      nombres: n.nombres, apellidos: n.apellidos, celular: celularLegible(perfil.celular), email: perfil.email,
      dni: perfil.dni, cargo: perfil.cargo, acerca: perfil.acerca,
    })
  }, [pedido, perfil])

  if (!campo) return null
  const poner = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setValores((v) => ({ ...v, [k]: e.target.value }))
  const errores: Record<string, string> =
    campo === 'nombre'
      ? { nombres: errorDe('nombres', valores.nombres ?? ''), apellidos: errorDe('apellidos', valores.apellidos ?? '') }
      : campo === 'cargo' ? {} : { [campo]: errorDe(campo, valores[campo] ?? '') }
  const hayError = Object.values(errores).some(Boolean)

  const guardar = async () => {
    if (hayError) return
    const cuerpo: Record<string, string> =
      campo === 'nombre' ? { nombres: valores.nombres, apellidos: valores.apellidos }
        : campo === 'celular' ? { celular: normalizarCelular(valores.celular) ?? valores.celular }
          : { [campo]: valores[campo] ?? '' }
    setGuardando(true)
    setError('')
    try {
      alGuardado(await api<MiPerfil>('/api/cuenta/perfil', { method: 'PUT', body: JSON.stringify(cuerpo) }))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar.')
    } finally {
      setGuardando(false)
    }
  }

  const campoTexto = (k: string, etiqueta: string, { helperText: ayuda, ...extra }: Partial<React.ComponentProps<typeof TextField>> = {}) => (
    <TextField
      key={k}
      label={etiqueta}
      value={valores[k] ?? ''}
      onChange={poner(k)}
      error={Boolean(errores[k])}
      helperText={errores[k] || ayuda || ' '}
      fullWidth
      margin="dense"
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !(extra.multiline)) {
          e.preventDefault()
          void guardar()
        }
      }}
      {...extra}
      inputRef={extra.autoFocus ? primero : undefined}
      sx={{ '& input, & textarea': { fontSize: { xs: 16, md: 16 } } }}
    />
  )

  const cuerpo = (
    <Box component="form" onSubmit={(e: React.FormEvent) => { e.preventDefault(); void guardar() }} sx={{ px: 2, pt: 1.5, pb: 2 }}>
      <Typography component="h2" sx={{ fontSize: 16, fontWeight: 600, mb: 0.5 }}>{TITULO[campo]}</Typography>
      {campo === 'nombre' && (
        <>
          {campoTexto('nombres', 'Nombres', { autoFocus: true, autoComplete: 'given-name', inputProps: { maxLength: 80, autoCapitalize: 'words' } })}
          {campoTexto('apellidos', 'Apellidos', { autoComplete: 'family-name', inputProps: { maxLength: 80, autoCapitalize: 'words' } })}
        </>
      )}
      {campo === 'celular' && campoTexto('celular', 'Celular', {
        autoFocus: true, type: 'tel', autoComplete: 'tel-national', placeholder: '987 654 321',
        inputProps: { inputMode: 'tel', maxLength: 16 },
        InputProps: { startAdornment: <InputAdornment position="start">+51</InputAdornment> },
        helperText: 'Para llamarle o escribirle por WhatsApp.',
      })}
      {campo === 'email' && campoTexto('email', 'Correo', { autoFocus: true, type: 'email', autoComplete: 'email', inputProps: { inputMode: 'email', maxLength: 120 }, helperText: 'También sirve para entrar al sistema.' })}
      {campo === 'dni' && campoTexto('dni', 'DNI', { autoFocus: true, autoComplete: 'off', inputProps: { inputMode: 'numeric', maxLength: 8, pattern: '[0-9]*' }, helperText: 'Lo ven solo usted y quien administra.' })}
      {campo === 'acerca' && campoTexto('acerca', 'Info', {
        autoFocus: true, placeholder: 'En comisión, de viaje, disponible…', inputProps: { maxLength: MAX_ACERCA },
        helperText: `${(valores.acerca ?? '').length}/${MAX_ACERCA} · la ve el equipo en su tarjeta.`,
      })}
      {campo === 'cargo' && (
        <RadioGroup value={valores.cargo ?? ''} onChange={(e) => setValores((v) => ({ ...v, cargo: e.target.value }))} sx={{ py: 0.5 }}>
          {perfil.cargos.map((c) => <FormControlLabel key={c} value={c} control={<Radio />} label={c} sx={{ minHeight: 44 }} />)}
        </RadioGroup>
      )}
      {error && <Alert severity="error" sx={{ mt: 1 }}>{error}</Alert>}
      <Box sx={{ display: 'flex', gap: 1, justifyContent: 'flex-end', mt: 1 }}>
        <Button onClick={alCerrar} disabled={guardando}>Cancelar</Button>
        <Button type="submit" variant="contained" disableElevation disabled={hayError || guardando}>{guardando ? 'Guardando…' : 'Guardar'}</Button>
      </Box>
    </Box>
  )

  if (celular) {
    // Con el teclado abierto, la hoja sube hasta el borde de lo que se ve (teclado.ts).
    const abajo = visible ? Math.max(0, window.innerHeight - (visible.alto + visible.arriba)) : 0
    return (
      <Drawer
        anchor="bottom"
        open={abierta}
        onClose={alCerrar}
        SlideProps={{ onEntered: () => primero.current?.focus() }}
        PaperProps={{ sx: { bottom: `${abajo}px`, borderTopLeftRadius: 16, borderTopRightRadius: 16, maxHeight: visible ? `${visible.alto - 16}px` : '90dvh', pb: abajo ? 0 : 'env(safe-area-inset-bottom)' } }}
      >
        {cuerpo}
      </Drawer>
    )
  }
  return (
    <Dialog open={abierta} onClose={alCerrar} fullWidth maxWidth="xs">
      {cuerpo}
    </Dialog>
  )
}

export default function Perfil() {
  const navegar = useNavigate()
  const [perfil, setPerfil] = useState<MiPerfil | null>(null)
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')
  const [campo, setCampo] = useState<Campo | null>(null)
  const [menuFoto, setMenuFoto] = useState<HTMLElement | null>(null)
  const [subiendo, setSubiendo] = useState(false)
  const entrada = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    api<MiPerfil>('/api/cuenta/perfil').then(setPerfil).catch((e) => setError(e instanceof Error ? e.message : 'No se pudo cargar su perfil.'))
  }, [])

  const alGuardado = (p: MiPerfil) => {
    setPerfil(p)
    setCampo(null)
    setAviso('Guardado.')
    // El nombre de la barra y del chat sale de aquí.
    localStorage.setItem('qillqa_nombre', p.nombre)
  }

  const subirFoto = async (archivo: File) => {
    setSubiendo(true)
    try {
      const datos = new FormData()
      datos.append('archivo', archivo)
      const p = await subirArchivo<MiPerfil>('/api/cuenta/foto', datos)
      setPerfil(p)
      ponerVersion(p.id, p.foto)
      setAviso('Foto actualizada.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo subir la foto.')
    } finally {
      setSubiendo(false)
      if (entrada.current) entrada.current.value = ''
    }
  }

  const quitarFoto = async () => {
    setMenuFoto(null)
    setSubiendo(true)
    try {
      const p = await api<MiPerfil>('/api/cuenta/foto', { method: 'DELETE' })
      setPerfil(p)
      ponerVersion(p.id, '')
      setAviso('Foto quitada.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo quitar la foto.')
    } finally {
      setSubiendo(false)
    }
  }

  const elegirFoto = () => {
    setMenuFoto(null)
    entrada.current?.click()
  }

  const rol = perfil ? ETIQUETA_ROL[perfil.rol] ?? perfil.rol : ''
  const cargoEditable = Boolean(perfil && perfil.cargos.length > 1)

  return (
    <Marco modulo="cuenta" titulo="Mi perfil" opciones={[]} fondo={PALETA.fondo}>
      {!perfil && !error && <LinearProgress />}
      {error && <Alert severity="error" onClose={() => setError('')} sx={{ m: 2 }}>{error}</Alert>}
      {perfil && (
        <Box sx={{ width: '100%', maxWidth: 560, mx: 'auto', py: { xs: 0, sm: 3 }, display: 'flex', flexDirection: 'column', gap: { xs: 1.25, sm: 2 } }}>
          <FranjaTitulo titulo="Mi perfil" contexto="Su foto y sus datos, como los ve el equipo; y cómo le avisa Qillqa." sx={{ mx: { xs: 1.5, sm: 0 }, mt: { xs: 1.5, sm: 0 } }} />
          <Tarjeta>
          <Box sx={{ px: 2, pt: 3, pb: 2, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
            <Box sx={{ position: 'relative', mb: 1.5 }}>
              <ButtonBase onClick={() => abrirTarjeta(perfil.id)} aria-label="Ver mi tarjeta como la ve el equipo" sx={{ borderRadius: '50%' }}>
                <AvatarPersona id={perfil.id} nombre={perfil.nombre} tamano={128} />
              </ButtonBase>
              {subiendo && (
                <Box sx={{ position: 'absolute', inset: 0, borderRadius: '50%', bgcolor: `${PALETA.oscuroVisor}73`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <CircularProgress size={32} sx={{ color: '#fff' }} />
                </Box>
              )}
              <IconButton
                aria-label="Cambiar la foto"
                disabled={subiendo}
                onClick={(e) => (perfil.foto ? setMenuFoto(e.currentTarget) : elegirFoto())}
                sx={{ position: 'absolute', right: -2, bottom: -2, width: 44, height: 44, bgcolor: 'primary.main', color: 'primary.contrastText', border: '3px solid', borderColor: 'background.paper', '&:hover': { bgcolor: 'primary.dark' } }}
              >
                <PhotoCameraOutlinedIcon sx={{ fontSize: 22 }} />
              </IconButton>
              <input ref={entrada} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void subirFoto(f) }} />
              <Menu anchorEl={menuFoto} open={Boolean(menuFoto)} onClose={() => setMenuFoto(null)}>
                <MenuItem onClick={elegirFoto}><ListItemIcon><PhotoLibraryOutlinedIcon fontSize="small" /></ListItemIcon>Cambiar la foto</MenuItem>
                <MenuItem onClick={() => void quitarFoto()}><ListItemIcon><DeleteOutlineIcon fontSize="small" /></ListItemIcon>Quitar la foto</MenuItem>
              </Menu>
            </Box>
            <Typography component="h2" sx={{ fontSize: 20, fontWeight: 600, lineHeight: 1.25 }}>{perfil.nombre}</Typography>
            <Typography variant="body2" color="text.secondary">{perfil.cargo && perfil.cargo !== rol ? `${perfil.cargo} · ${rol}` : rol}</Typography>
            <ButtonBase onClick={() => setCampo('acerca')} sx={{ mt: 1, px: 1.5, py: 0.75, borderRadius: '12px', maxWidth: '100%', '&:hover': { bgcolor: PALETA.superficieTenue } }}>
              <Typography variant="body2" sx={{ color: perfil.acerca ? 'text.primary' : 'primary.main', overflowWrap: 'anywhere' }}>{perfil.acerca || 'Añadir Info'}</Typography>
            </ButtonBase>
          </Box>
          </Tarjeta>

          <Tarjeta>
            <Fila icono={<PersonOutlineIcon />} etiqueta="Nombre" valor={perfil.nombre} alPulsar={() => setCampo('nombre')} />
            <Fila icono={<PhoneIphoneOutlinedIcon />} etiqueta="Celular" valor={perfil.celular ? `+51 ${celularLegible(perfil.celular)}` : ''} alPulsar={() => setCampo('celular')} />
            <Fila icono={<MailOutlineIcon />} etiqueta="Correo" valor={perfil.email} alPulsar={() => setCampo('email')} />
            <Fila icono={<BadgeOutlinedIcon />} etiqueta="DNI" valor={perfil.dni} alPulsar={() => setCampo('dni')} />
            <Fila icono={<WorkOutlineIcon />} etiqueta="Cargo" valor={perfil.cargo} alPulsar={cargoEditable ? () => setCampo('cargo') : undefined} />
            <Fila icono={<AdminPanelSettingsOutlinedIcon />} etiqueta="Rol" valor={rol} ayuda="Lo cambia quien administra." />
            <Fila icono={<AlternateEmailIcon />} etiqueta="Usuario" valor={`@${perfil.cuenta}`} />
          </Tarjeta>

          <Tarjeta>
            <AvisosYSonidos alAviso={setAviso} />
          </Tarjeta>

          <Tarjeta>
            <ComoAbrir alAviso={setAviso} />
          </Tarjeta>

          {/* Solo dentro de la app de Android, que es quien lo pone en la pantalla de inicio (telefono.ts, 2026-12-21). */}
          {elTelefonoPuede('hoy') && (
            <Tarjeta>
              <Fila icono={<WidgetsOutlinedIcon />} etiqueta="Pantalla de inicio" valor="Widget «Hoy»"
                ayuda="Por firmar y enviar, la agenda de hoy y sus recibidos, sin abrir Qillqa." alPulsar={() => void widgetEnElTelefono()} />
            </Tarjeta>
          )}

          <AppAndroid />

          {/* También solo en esa app; la cuenta de invitado no se lleva el Directorio (backend/app/api/telefono.py). */}
          {elTelefonoPuede('llamadas') && perfil.rol !== 'invitado' && (
            <Tarjeta>
              <Fila icono={<PhoneCallbackOutlinedIcon />} etiqueta="Llamadas" valor="Saber quién llama"
                ayuda="El nombre, el cargo y la institución del Directorio al recibir una llamada." alPulsar={() => void llamadasEnElTelefono()} />
            </Tarjeta>
          )}

          {/* En los dos sentidos (2026-12-21, docs/decisiones.md §Contactos y calendario: todos los datos, entrada directa y borrar
              que desactiva): lo que se cambie en los contactos entra al Directorio; lo que se cree en el calendario, reservado a la Agenda. */}
          {(elTelefonoPuede('contactos') || elTelefonoPuede('agenda')) && perfil.rol !== 'invitado' && (
            <Tarjeta>
              {elTelefonoPuede('contactos') && (
                <Fila icono={<ContactsOutlinedIcon />} etiqueta="Contactos" valor="El Directorio en sus contactos"
                  ayuda="Lo que cambie allí entra al Directorio; borrar un contacto lo desactiva." alPulsar={() => void contactosEnElTelefono()} />
              )}
              {elTelefonoPuede('agenda') && (
                <Fila icono={<EventOutlinedIcon />} etiqueta="Calendario" valor="La Agenda en su calendario"
                  ayuda="Lo que cree allí llega a la Agenda como reservado." alPulsar={() => void agendaEnElTelefono()} />
              )}
            </Tarjeta>
          )}

          <Tarjeta>
            <MostrarPresencia alAviso={setAviso} />
          </Tarjeta>

          <Tarjeta>
            <Fila icono={<LockResetIcon />} etiqueta="Seguridad" valor="Cambiar contraseña" alPulsar={() => navegar('/clave')} />
            <Huella Fila={Fila} alAviso={setAviso} />
            {perfil.rol !== 'invitado' && <TokensStudios Fila={Fila} alAviso={setAviso} />}
          </Tarjeta>

          <Tarjeta>
            <SinConexion />
            <DatosDelEquipo alAviso={setAviso} />
          </Tarjeta>
        </Box>
      )}

      {perfil && <HojaEdicion campo={campo} perfil={perfil} alCerrar={() => setCampo(null)} alGuardado={alGuardado} />}
      <Snackbar open={Boolean(aviso)} autoHideDuration={2500} onClose={() => setAviso('')} message={aviso} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }} sx={{ bottom: { xs: 80, sm: 24 } }} />
    </Marco>
  )
}
