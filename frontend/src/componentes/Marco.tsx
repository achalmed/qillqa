/**
 * MARCO — la carcasa común de todas las pantallas con sesión (Edison
 * 2026-10-01: «la entrada debe ser el menú principal», «la barra superior debe
 * ser contextual» y «el diputado usa casi siempre el celular»).
 *
 *   ┌ ☰  [módulo] › título de la página ········ acciones · equipo · 🔔 · cuenta ┐
 *   ├ opciones del módulo (o de la página): pestañas desplazables ─────────────┤
 *   │ contenido                                                                │
 *   └ (celular) barra inferior: Inicio · Documentos · Recibidos · Chat · Agenda · Más ┘
 *
 * Una sola franja en las pantallas de módulo (2026-10-22, Edison: «hay muchos encabezados que ocupan mucho espacio;
 * limpios como los de Facebook, Google Docs, WhatsApp o Slack, sin perder botones ni funciones»): en escritorio, las
 * opciones del módulo van en la misma barra, junto a su nombre, y «Inicio» es un ícono.
 * Las pestañas siempre arriba (2026-11-15, Edison: «estas opciones deberían estar en la parte superior como las demás»):
 * en escritorio van en la barra en TODA pantalla, también en las fichas (una norma, un documento, un proyecto) y con las
 * pestañas que pone la página; nunca dependen del título. La pestaña marcada la decide seccion.ts por la ruta (la de la
 * sección de la que se vino, la declarada en el manifiesto, la de `volver` o el prefijo), y la miga lo dice:
 * «Yachay › Normas › Ley N.° 27506».
 *
 * - ☰ abre el cajón con TODOS los módulos (el del momento, desplegado con sus
 *   opciones), los otros sistemas y la cuenta. En el celular, «Menú» de la
 *   barra inferior abre el mismo cajón.
 * - Las opciones salen de `navegacion.ts`; una página puede poner las suyas
 *   (el proyecto pone sus pestañas: Texto, Ficha, Fases…).
 * - Las `acciones` de la página van en la barra en pantallas anchas; en las
 *   angostas bajan a una franja propia desplazable, para no apretarse.
 * - La barra inferior solo sale en las pantallas de módulo; en las de trabajo
 *   (un documento, un proyecto) se omite para dejar sitio al texto, y en el
 *   celular también la franja de opciones del módulo (siguen en ☰).
 * - En el celular y la tableta (< 900 px) las opciones DEL MÓDULO no van en
 *   pestañas: un botón flotante abajo a la derecha (BotonModulo, el mismo del
 *   chat) abre la hoja con sus secciones y acciones, y la barra de arriba dice
 *   dónde se está: «Documentos · Bandeja» (Edison 2026-10-12). Las pestañas que
 *   pone una página (las de un proyecto, una semana) siguen como pestañas.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useContext } from 'react'
import { createPortal } from 'react-dom'
import { Embebido } from '../embebido'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import AppBar from '@mui/material/AppBar'
import Toolbar from '@mui/material/Toolbar'
import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import Typography from '@mui/material/Typography'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Tabs from '@mui/material/Tabs'
import Tab from '@mui/material/Tab'
import Tooltip from '@mui/material/Tooltip'
import Drawer from '@mui/material/Drawer'
import List from '@mui/material/List'
import ListItemButton from '@mui/material/ListItemButton'
import ListItemIcon from '@mui/material/ListItemIcon'
import ListItemText from '@mui/material/ListItemText'
import ListSubheader from '@mui/material/ListSubheader'
import Divider from '@mui/material/Divider'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import Badge from '@mui/material/Badge'
import Paper from '@mui/material/Paper'
import BottomNavigation from '@mui/material/BottomNavigation'
import BottomNavigationAction from '@mui/material/BottomNavigationAction'
import useMediaQuery from '@mui/material/useMediaQuery'
import { ThemeProvider, useTheme } from '@mui/material/styles'
import MenuIcon from '@mui/icons-material/Menu'
import CheckIcon from '@mui/icons-material/Check'
import ApartmentOutlinedIcon from '@mui/icons-material/ApartmentOutlined'
import LockOutlinedIcon from '@mui/icons-material/LockOutlined'
import ForumOutlinedIcon from '@mui/icons-material/ForumOutlined'
import GroupsOutlinedIcon from '@mui/icons-material/GroupsOutlined'
import NotificationsNoneOutlinedIcon from '@mui/icons-material/NotificationsNoneOutlined'
import HomeOutlinedIcon from '@mui/icons-material/HomeOutlined'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import OpenInNewIcon from '@mui/icons-material/OpenInNew'
import LockResetIcon from '@mui/icons-material/LockReset'
import AccountCircleOutlinedIcon from '@mui/icons-material/AccountCircleOutlined'
import LogoutIcon from '@mui/icons-material/Logout'
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined'
import MoreHorizIcon from '@mui/icons-material/MoreHoriz'
import { api, cerrarSesion } from '../api'
import { desactivarAvisos } from '../avisosPush'

/** «Salir» a propósito (2026-10-13): primero da de baja los avisos de este equipo (si no, el
 * celular seguiría recibiendo los de esta cuenta), con un tope de 2 s para no trabar la salida;
 * el cierre por sesión caducada NO pasa por aquí y conserva los avisos. */
async function salir() {
  await Promise.race([desactivarAvisos().catch(() => undefined), new Promise((r) => setTimeout(r, 2000))])
  cerrarSesion()
}
import CampanaNotificaciones from './CampanaNotificaciones'
import { ContadorChat } from '@qillqa/rimay/publico'
import AnuncioCentral from './AnuncioCentral'
import EquipoEnLinea from './EquipoEnLinea'
import { abrirActividad, useActividad } from '../actividad'
import AvatarPersona from './perfil/AvatarPersona'
import TarjetaContacto from './perfil/TarjetaContacto'
import { idDelToken } from '@qillqa/rimay/publico'
import BotonModulo, { MARGEN_FLOTANTE, RESERVA_FLOTANTE } from './BotonModulo'
import FranjaSinConexion, { IndicadorConexion } from './FranjaSinConexion'
import FranjaPrueba from './FranjaPrueba'
import AvisoAlVolver from './AvisoAlVolver'
import AvisoBreve from './AvisoBreve'
import AvanceDescarga from './AvanceDescarga'
import PermisoCarpeta from './PermisoCarpeta'
import {
  DESDE_MENU,
  MODULOS,
  SISTEMAS_EXTERNOS,
  esAdmin,
  opcionVisible,
  veGeneradorPrompts,
  modulo as moduloDe,
  moduloQueReune,
  modulosVisibles,
  nombreDespacho,
  type IdModulo,
} from '../navegacion'
import { recordarSeccion, resolverSeccion, seccionAnterior } from '../seccion'
import { moduloActivo } from '../modulos'
import { esPrueba } from '../entornoPrueba'
import { useModulos } from './usarModulos'
import ElegirVista from './ElegirVista'
import ElegirApariencia from './ElegirApariencia'
import ElegirQinti from './qinti/ElegirQinti'
import { PALETA, PALETA_OSCURA } from '../paleta'
import { temaOscuro } from '../theme'
import { BarraPagina, ContextoPaleta, useAltoMarco } from '@qillqa/tiqsi'
import { abrirAcercaDe, QILLQA } from '../acercaDe'
import AcercaDe from './AcercaDe'
import ExtensionNavegador, { ItemExtension, useExtension } from './ExtensionNavegador'
import {
  DESPACHO, PERSONAL, cambiarEmisor, emisorActivo, recordarVisible, veEspacioPersonal, type Emisor,
} from '../contextoEmisor.ts'

/** Una opción de la franja contextual puesta por la propia página. */
export interface OpcionPagina {
  clave: string
  etiqueta: string
  icono?: React.ReactNode
  activa: boolean
  alPulsar: () => void
  /** Número a la derecha (tareas abiertas, comentarios…); 0 no se muestra. */
  contador?: number
}

const ETIQUETA_ROL: Record<string, string> = {
  administrador: 'Administrador',
  secretaria: 'Secretaría',
  asesor: 'Asesor',
  diputado: 'Diputado',
  prensa: 'Prensa',
  invitado: 'Invitado (solo lectura)',
}

/**
 * DESDE QUIÉN SE TRABAJA (2026-11-28, Edison: «una opción para cambiar de emisor, como la que tiene Google que
 * permite cambiar de cuenta»). El despacho primero, luego las organizaciones que emiten con sus plantillas
 * (Administración → Emisores) y, al final, uno mismo: el emisor «Personal», que solo tiene su dueño.
 *
 * Elegir uno recarga la app en ese contexto (contextoEmisor.ts): la bandeja muestra lo suyo y lo que se redacta nace
 * con su membrete y su numeración.
 */
/** El nombre de un emisor lleva el salto de línea del membrete («Grupo Parlamentario\nJuntos por el Perú»): en la
 *  barra y en el menú va en una sola línea. */
const enLinea = (n: string) => n.split(/\s+/).filter(Boolean).join(' ')

function ElegirEmisor({ alElegir }: { alElegir: () => void }) {
  const [emisores, setEmisores] = useState<Emisor[]>([])
  const personal = veEspacioPersonal()
  const activo = emisorActivo()
  useEffect(() => {
    api<{ emisores: Emisor[] }>('/api/emisores')
      .then((r) => setEmisores(r.emisores.filter((e) => !e.principal && e.activo)))
      .catch(() => setEmisores([]))
  }, [])
  // Con un solo emisor posible no hay nada que elegir: el menú no se llena de una opción muerta.
  if (!personal && emisores.length === 0) return null

  const filas: { clave: string; nombre: string; que: string }[] = [
    { clave: DESPACHO, nombre: nombreDespacho(), que: 'Todo el trabajo de la entidad' },
    ...emisores.map((e) => ({ clave: String(e.id), nombre: enLinea(e.nombre), que: `Emite como ${e.codigo}` })),
    ...(personal ? [{ clave: PERSONAL, nombre: 'Personal', que: 'Usted como persona; nadie más lo ve' }] : []),
  ]
  return (
    <>
      <Divider />
      <Typography sx={{ px: 2, pt: 1, pb: 0.5, fontSize: 11, color: 'text.secondary' }}>Trabajar desde</Typography>
      {filas.map((f) => {
        const puesto = f.clave === activo
        return (
          <MenuItem key={f.clave} selected={puesto} onClick={() => { alElegir(); cambiarEmisor(f.clave) }} sx={{ py: 1 }}>
            <ListItemIcon>
              {f.clave === PERSONAL ? <LockOutlinedIcon fontSize="small" /> : <ApartmentOutlinedIcon fontSize="small" />}
            </ListItemIcon>
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Typography noWrap sx={{ fontSize: 14, fontWeight: puesto ? 600 : 400 }}>{f.nombre}</Typography>
              <Typography noWrap sx={{ fontSize: 11, color: 'text.secondary' }}>{f.que}</Typography>
            </Box>
            {puesto && <CheckIcon fontSize="small" sx={{ ml: 1, color: 'text.secondary' }} />}
          </MenuItem>
        )
      })}
    </>
  )
}

/** El emisor activo en la barra, cuando no es el despacho: se ve desde dónde se trabaja y se vuelve de un toque. */
export function EmisorPuesto() {
  const [emisores, setEmisores] = useState<Emisor[]>([])
  const activo = emisorActivo()
  useEffect(() => {
    if (activo === DESPACHO || activo === PERSONAL) return
    api<{ emisores: Emisor[] }>('/api/emisores').then((r) => setEmisores(r.emisores)).catch(() => setEmisores([]))
  }, [activo])
  if (activo === DESPACHO) return null
  const nombre = activo === PERSONAL ? 'Personal' : enLinea(emisores.find((e) => String(e.id) === activo)?.nombre ?? 'Otro emisor')
  return (
    <Tooltip title={`Está trabajando desde ${nombre}. Pulse para volver a la entidad.`}>
      <Button
        size="small" color="inherit" onClick={() => cambiarEmisor(DESPACHO)}
        startIcon={activo === PERSONAL ? <LockOutlinedIcon sx={{ fontSize: 16 }} /> : <ApartmentOutlinedIcon sx={{ fontSize: 16 }} />}
        sx={{
          fontSize: 12, fontWeight: 400, textTransform: 'none', opacity: 0.85, minWidth: 0, px: 1,
          // En una barra de una línea: el nombre no se parte ni empuja a la campana.
          maxWidth: { xs: 110, md: 220 },
          '& .MuiButton-startIcon': { mr: 0.5 },
        }}
      >
        <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nombre}</Box>
      </Button>
    </Tooltip>
  )
}

/** La cuenta: quién es, su perfil, su contraseña, la administración y salir. */
function MenuCuenta() {
  const navegar = useNavigate()
  const [ancla, setAncla] = useState<HTMLElement | null>(null)
  const nombre = localStorage.getItem('qillqa_nombre') ?? ''
  const rol = localStorage.getItem('qillqa_rol') ?? ''
  const miId = useMemo(() => idDelToken(localStorage.getItem('qillqa_token')), [])
  const { nueva } = useExtension()
  const ir = (r: string) => {
    setAncla(null)
    navegar(r, DESDE_MENU)
  }
  return (
    <>
      <Tooltip title={nueva ? 'Hay una versión nueva de la extensión del navegador' : `${nombre || 'Mi cuenta'}: perfil, contraseña y salir`}>
        <IconButton color="inherit" onClick={(e) => setAncla(e.currentTarget)} aria-label="Mi cuenta" sx={{ p: 0.5 }}>
          <Badge variant="dot" color="primary" invisible={!nueva} overlap="circular">
            <AvatarPersona id={miId} nombre={nombre || '·'} tamano={30} sx={{ fontSize: 13, fontWeight: 400 }} />
          </Badge>
        </IconButton>
      </Tooltip>
      <Menu anchorEl={ancla} open={Boolean(ancla)} onClose={() => setAncla(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}>
        <MenuItem onClick={() => ir('/perfil')} sx={{ gap: 1.5, py: 1, minWidth: 240 }}>
          <AvatarPersona id={miId} nombre={nombre || '·'} tamano={40} />
          <Box sx={{ minWidth: 0 }}>
            <Typography noWrap sx={{ fontWeight: 600, fontSize: 14 }}>{nombre}</Typography>
            <Typography variant="caption" color="text.secondary" component="div">{ETIQUETA_ROL[rol] ?? rol} · Ver mi perfil</Typography>
          </Box>
        </MenuItem>
        <Divider />
        <MenuItem onClick={() => ir('/clave')}>
          <ListItemIcon><LockResetIcon fontSize="small" /></ListItemIcon>
          Cambiar mi contraseña
        </MenuItem>
        {esAdmin() && (
          <MenuItem onClick={() => ir('/admin')}>
            <ListItemIcon>{(() => { const I = moduloDe('admin').icono; return <I fontSize="small" /> })()}</ListItemIcon>
            Administración
          </MenuItem>
        )}
        {/* La extensión del navegador, siempre a mano (2026-10-28): bajarla o actualizarla en dos clics. */}
        <ItemExtension alPulsar={() => setAncla(null)} />
        {/* Desde quién se trabaja (2026-11-28). */}
        <ElegirEmisor alElegir={() => setAncla(null)} />
        <Divider />
        {/* Vista (2026-10-18): elegir celular, tableta o escritorio, o la automática.
            Apariencia (2026-10-19): como el aparato, clara u oscura. */}
        <Box sx={{ px: 2, py: 1, display: 'flex', flexDirection: 'column', gap: 1 }}>
          <ElegirVista />
          <ElegirApariencia />
          <ElegirQinti />
        </Box>
        <Divider />
        <MenuItem onClick={() => { setAncla(null); abrirAcercaDe() }}>
          <ListItemIcon><InfoOutlinedIcon fontSize="small" /></ListItemIcon>
          Acerca de {QILLQA.nombre}
        </MenuItem>
        <MenuItem onClick={() => void salir()}>
          <ListItemIcon><LogoutIcon fontSize="small" /></ListItemIcon>
          Salir
        </MenuItem>
      </Menu>
    </>
  )
}

/** El cajón: el mapa entero del sistema, con el módulo actual desplegado. */
function Cajon({ abierto, alCerrar, actual, rutaActiva }: { abierto: boolean; alCerrar: () => void; actual: IdModulo; rutaActiva?: string }) {
  const navegar = useNavigate()
  const ir = (r: string) => {
    alCerrar()
    navegar(r, DESDE_MENU)
  }
  const externos = SISTEMAS_EXTERNOS.filter((s) => s.url)
  return (
    <Drawer open={abierto} onClose={alCerrar} PaperProps={{ sx: { width: { xs: '86vw', sm: 320 }, maxWidth: 360 } }}>
      {/* La cabecera del cajón, sin relleno de color (2026-10-19): el nombre en tinta y una línea fina. */}
      <Box sx={{ px: 2, pt: 2.25, pb: 1.5, borderBottom: '1px solid', borderColor: 'divider' }}>
        <Typography sx={{ fontWeight: 700, fontSize: 16, lineHeight: 1.3, letterSpacing: -0.2 }}>{nombreDespacho()}</Typography>
        <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>{localStorage.getItem('qillqa_nombre')}</Typography>
      </Box>
      <List dense sx={{ py: 0.5 }}>
        {modulosVisibles().map((m) => {
          const Icono = m.icono
          const esActual = m.id === actual
          return (
            <Box key={m.id}>
              <ListItemButton selected={esActual && m.opciones.length === 0} onClick={() => ir(m.ruta)} sx={{ py: 1 }}>
                <ListItemIcon sx={{ minWidth: 40, color: esActual ? 'primary.main' : undefined }}><Icono /></ListItemIcon>
                <ListItemText primary={m.nombre} primaryTypographyProps={{ fontWeight: esActual ? 700 : 400, fontSize: 14 }} />
              </ListItemButton>
              {esActual && m.opciones.filter(opcionVisible).map((o) => {
                const IconoO = o.icono
                return (
                  <ListItemButton key={o.ruta} selected={o.ruta === rutaActiva} onClick={() => ir(o.ruta)} sx={{ pl: 4.5, py: 0.6 }}>
                    <ListItemIcon sx={{ minWidth: 32 }}><IconoO fontSize="small" /></ListItemIcon>
                    <ListItemText primary={o.etiqueta} secondary={o.ayuda} primaryTypographyProps={{ fontSize: 14, color: o.accion ? 'primary.main' : undefined, fontWeight: o.accion ? 600 : 400 }} secondaryTypographyProps={{ fontSize: 12 }} />
                  </ListItemButton>
                )
              })}
            </Box>
          )
        })}
      </List>
      {externos.length > 0 && (
        <>
          <Divider />
          <List dense subheader={<ListSubheader sx={{ lineHeight: '32px', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.6 }}>Otros sistemas</ListSubheader>}>
            {externos.map((s) => (
              <ListItemButton key={s.clave} component="a" href={s.url} target="_blank" rel="noopener" onClick={alCerrar}>
                <ListItemText primary={s.titulo} primaryTypographyProps={{ fontSize: 14 }} />
                <OpenInNewIcon sx={{ fontSize: 16, color: 'text.disabled' }} />
              </ListItemButton>
            ))}
          </List>
        </>
      )}
      <Box sx={{ flex: 1 }} />
      <Divider />
      <List dense>
        <ListItemButton onClick={() => ir('/perfil')}>
          <ListItemIcon sx={{ minWidth: 40 }}><AccountCircleOutlinedIcon fontSize="small" /></ListItemIcon>
          <ListItemText primary="Mi perfil" />
        </ListItemButton>
        <ListItemButton onClick={() => ir('/clave')}>
          <ListItemIcon sx={{ minWidth: 40 }}><LockResetIcon fontSize="small" /></ListItemIcon>
          <ListItemText primary="Cambiar mi contraseña" />
        </ListItemButton>
        <ItemExtension enCajon alPulsar={alCerrar} />
        <ListItemButton onClick={() => { alCerrar(); abrirAcercaDe() }}>
          <ListItemIcon sx={{ minWidth: 40 }}><InfoOutlinedIcon fontSize="small" /></ListItemIcon>
          <ListItemText primary={`Acerca de ${QILLQA.nombre}`} />
        </ListItemButton>
        <ListItemButton onClick={() => void salir()}>
          <ListItemIcon sx={{ minWidth: 40 }}><LogoutIcon fontSize="small" /></ListItemIcon>
          <ListItemText primary="Salir" />
        </ListItemButton>
      </List>
    </Drawer>
  )
}

/** Una entrada de la barra inferior: el módulo y, si difiere, el nombre y la ruta que se pulsa. */
interface EntradaInferior { id: IdModulo; corto?: string; ruta?: string }
/** El botón único de la cabecera del celular (2026-10-19): equipo en línea, chat y avisos en un menú. */
function ActividadCelular({ conChat }: { conChat: boolean }) {
  const c = useActividad()
  const [ancla, setAncla] = useState<HTMLElement | null>(null)
  const boton = useRef<HTMLButtonElement | null>(null)
  const total = c.chat + c.avisos
  const abrir = (clave: 'equipo' | 'chat' | 'avisos') => { setAncla(null); if (boton.current) abrirActividad(clave, boton.current) }
  return (
    <>
      <IconButton ref={boton} color="inherit" onClick={(e) => setAncla(e.currentTarget)} aria-label={total ? `Actividad: ${total} sin leer` : 'Actividad'}>
        <Badge badgeContent={total} color="warning" max={99} overlap="circular">
          <Badge variant="dot" color="success" invisible={c.equipo === 0} overlap="circular" anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}>
            <NotificationsNoneOutlinedIcon />
          </Badge>
        </Badge>
      </IconButton>
      <Menu anchorEl={ancla} open={Boolean(ancla)} onClose={() => setAncla(null)}>
        <MenuItem onClick={() => abrir('equipo')}><ListItemIcon><GroupsOutlinedIcon fontSize="small" /></ListItemIcon>Equipo en línea{c.equipo ? ` · ${c.equipo}` : ''}</MenuItem>
        {conChat && <MenuItem onClick={() => abrir('chat')}><ListItemIcon><ForumOutlinedIcon fontSize="small" /></ListItemIcon>Chat{c.chat ? ` · ${c.chat} sin leer` : ''}</MenuItem>}
        <MenuItem onClick={() => abrir('avisos')}><ListItemIcon><NotificationsNoneOutlinedIcon fontSize="small" /></ListItemIcon>Avisos{c.avisos ? ` · ${c.avisos} sin leer` : ''}</MenuItem>
      </Menu>
    </>
  )
}

/** Los módulos de la barra inferior del celular (el resto, en «Más»). Mesa de Partes (antes Recibidos) entra como módulo
 *  propio y la Agenda ocupa el sitio de Tareas (2026-10-12, fase 9.6); Proyectos y Semanas siguen
 *  en el cajón. */
const INFERIOR: EntradaInferior[] = [
  { id: 'inicio' }, { id: 'documentos' }, { id: 'recibidos' }, { id: 'chat' }, { id: 'tareas', corto: 'Agenda', ruta: '/agenda' },
]
/** La cuenta de prensa no tramita documentos: su barra lleva lo suyo. */
const inferior = (): EntradaInferior[] =>
  (localStorage.getItem('qillqa_rol') === 'prensa' ? [{ id: 'inicio' }, { id: 'fototeca' }, { id: 'prensa' }, { id: 'recibidos' }, { id: 'chat' }] as EntradaInferior[] : INFERIOR)
    // Lo apagado en Administración (2026-10-18) no ocupa sitio en la barra.
    .filter((e) => moduloActivo(e.id))

/**
 * El marco de una pantalla. Dentro de una pantalla EMBEBIDA (el banco del Taller, 2026-11-29: «la herramienta
 * funcionando, sin estar saliendo a otros lugares») no hay barra, menú ni título de pestaña que tocar: la pantalla
 * anfitriona ya los tiene. Queda su título, sus acciones y su contenido.
 *
 * Si quien embebe ofrece sitio para esas acciones (`acciones` del contexto: la barra de arriba de la ventana del
 * Taller), van ahí y aquí no se abre ninguna franja: una fila entera de alto que se gana para la herramienta
 * (2026-11-30, Edison: «podemos subir a este espacio en vez de que esté abajo»).
 */
export default function Marco(props: Parameters<typeof MarcoCompleto>[0]) {
  const embebido = useContext(Embebido)
  if (!embebido) return <MarcoCompleto {...props} />
  // Ni título ni pestañas: quien embebe ya dice qué herramienta es y dónde se está. Quedan las acciones de la página
  // (guardar, generar…) y su estado, que son parte de la herramienta.
  const { acciones, accionesFijas, estado, children } = props
  // En la barra de quien embebe, lo de la herramienta va primero y lo de la ventana (atrás, abrir en grande) después:
  // el orden no lo decide quién se monta antes, lo decide `order`.
  const suyas = (acciones || accionesFijas || estado)
    ? <Box sx={{ order: 1, display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>{estado}{acciones}{accionesFijas}</Box>
    : null
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0, flex: 1 }}>
      {suyas && (embebido.acciones
        ? createPortal(suyas, embebido.acciones)
        : (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', px: 1.5, py: 0.75, borderBottom: '1px solid', borderColor: 'divider' }}>
            {estado}
            <Box sx={{ flex: 1 }} />
            {acciones}{accionesFijas}
          </Box>
        ))}
      {/* Columna flexible: lo que la pantalla declare con `flex: 1` (un lienzo, un grafo) llena lo que haya y no deja
          el hueco de abajo (2026-11-30, Edison: «este espacio no sé para qué es, no deja ver completo»). */}
      <Box sx={{ minWidth: 0, minHeight: 0, flex: 1, display: 'flex', flexDirection: 'column' }}>{children}</Box>
    </Box>
  )
}

function MarcoCompleto({
  modulo,
  titulo,
  trasTitulo,
  volver,
  alVolver,
  acciones,
  accionesFijas,
  estado,
  opciones,
  equipo,
  sinBarraInferior = false,
  sinBotonModulo = false,
  sinReservaFlotante = false,
  fondo,
  oscuro = false,
  children,
}: {
  modulo: IdModulo
  /** Lo que se trabaja en la página (un documento, un proyecto). */
  titulo?: React.ReactNode
  /** Junto al título, en su línea (el anterior y el siguiente de la lista de donde se vino; 2026-10-28). */
  trasTitulo?: React.ReactNode
  /** Ruta de «atrás» (p. ej. del proyecto a la lista). */
  volver?: string
  /** Lo que hace la flecha de atrás en lugar de volver sin más (p. ej. preguntar antes por cambios sin guardar); con
   *  `volver` sigue siendo la ruta para llegar de fuera (2026-11-16, Edison: la flecha del post, arriba como en todo). */
  alVolver?: () => void
  /** Botones propios de la página. */
  acciones?: React.ReactNode
  /** Los «⋮» de la página: en pantallas anchas, junto a `acciones`; en las angostas, al final de la
   * franja de `acciones`, a la derecha y en su misma línea (nunca en una línea propia: Edison
   * 2026-10-06, «nunca he visto unos tres puntitos en esa ubicación»), para dejar la barra de
   * arriba al título. Sin `acciones`, se quedan arriba. */
  accionesFijas?: React.ReactNode
  /** El estado de lo que se trabaja (en un documento: «Última edición…», «En vivo», «Apagar»). En pantallas anchas va a la
   * izquierda de la franja de las acciones, que entonces siempre baja a su fila (Edison 2026-11-16: ese lado quedaba vacío
   * y el estado ocupaba una fila propia sobre el formulario). En las angostas no se muestra: la página lo pone donde quiera. */
  estado?: React.ReactNode
  /** Opciones propias de la página; sin ellas, las del módulo. */
  opciones?: OpcionPagina[]
  /** Sustituye el «equipo en línea» por defecto (p. ej. con el documento). */
  equipo?: React.ReactNode
  sinBarraInferior?: boolean
  /** Oculta el botón flotante del módulo (p. ej. mientras la página muestra su propia barra abajo). */
  sinBotonModulo?: boolean
  /** El botón flota sobre el contenido sin reservarle sitio al final (p. ej. un lienzo a todo el alto). */
  sinReservaFlotante?: boolean
  fondo?: string
  /** Toda la pantalla en OSCURO aunque la página esté en claro, barras incluidas (Edison 2026-10-27: la Mediateca y el
   *  kit de transmisiones): el tema oscuro de Qillqa y su paleta para `usarPaleta()`. */
  oscuro?: boolean
  children: React.ReactNode
}) {
  const navegar = useNavigate()
  const barraMarco = useAltoMarco()
  const { pathname } = useLocation()
  const [consulta] = useSearchParams()
  const tema = useTheme()
  const angosta = useMediaQuery(tema.breakpoints.down('md'))
  // Si las acciones no caben en la barra (una tableta horizontal, una laptop chica), bajan a su franja como en las pantallas
  // angostas (2026-11-14: en 1024 px el editor dejaba «Registrar en el STD» escondido). Se mide al montar y al cambiar
  // de tamaño; al ensancharse la ventana más allá del ancho en que no cupieron, se vuelve a probar arriba.
  const cajaAcciones = useRef<HTMLDivElement | null>(null)
  const [noCabenEn, setNoCabenEn] = useState<number | null>(null)
  useLayoutEffect(() => {
    const medir = () => {
      const c = cajaAcciones.current
      if (c && c.scrollWidth > c.clientWidth + 2) setNoCabenEn(window.innerWidth)
    }
    medir()
    const alCambiar = () => {
      setNoCabenEn((n) => (n !== null && window.innerWidth > n + 40 ? null : n))
      requestAnimationFrame(medir)
    }
    window.addEventListener('resize', alCambiar)
    return () => window.removeEventListener('resize', alCambiar)
  })
  const conEstado = Boolean(estado) && !angosta
  const accionesAbajo = angosta || noCabenEn !== null || conEstado
  const celular = useMediaQuery(tema.breakpoints.down('sm'))
  // Tableta táctil (600 a 899 px con el dedo): también con barra inferior, como en el celular (2026-11-13, fase 4); antes
  // solo tenía el ☰. Con ratón, en ese ancho sigue el ☰.
  const tabletaTactil = useMediaQuery('(pointer: coarse)') && angosta && !celular
  const [cajon, setCajon] = useState(false)
  // El menú, la barra inferior y el chat siguen a los módulos encendidos (2026-10-18).
  useModulos()
  // El módulo bajo el que se muestra la pantalla (T3 del Taller, 2026-11-29): el suyo, salvo que haya salido del
  // menú y otro lo reúna. Así, entrar al Observatorio desde el Taller no saca al usuario del Taller.
  const idModulo = moduloQueReune(modulo, pathname, consulta)
  const m = moduloDe(idModulo)
  const IconoModulo = m.icono

  // El título de la pestaña del navegador dice dónde se está, y en qué Qillqa (2026-11-28): con varias pestañas
  // abiertas, el título es lo único que se ve de las que están detrás.
  useEffect(() => {
    // Un título que ES el nombre del módulo no se dice dos veces («Drive · Drive · Qillqa»).
    const t = typeof titulo === 'string' && titulo !== m.nombre ? `${titulo} · ` : ''
    document.title = `${esPrueba() ? 'PRUEBA · ' : ''}${t}${m.nombre} · ${QILLQA.nombre}`
  }, [titulo, m.nombre])

  // Las opciones: las de la página, o las del módulo como rutas.
  // En una pantalla de trabajo angosta (un documento abierto en el celular)
  // las opciones del módulo ceden su sitio al texto: siguen en el menú ☰.
  const sinFranjaDeModulo = sinBarraInferior && angosta
  // El generador de prompts es solo de su dueño (2026-11-16): una sesión abierta antes del cambio no traía el dato; se
  // pregunta una vez y, si cambió, se repinta la franja.
  const [generador, setGenerador] = useState(veGeneradorPrompts())
  useEffect(() => {
    if (localStorage.getItem('qillqa_generador_prompts') !== null) return
    api<{ visible: boolean }>('/api/pegar/generador').then((r) => {
      localStorage.setItem('qillqa_generador_prompts', r.visible ? 'si' : 'no')
      setGenerador(r.visible)
    }).catch(() => {})
  }, [])
  // El espacio personal (2026-11-18), igual: la entrada «Personal» solo para su dueño; se pregunta una vez.
  const [personal, setPersonal] = useState(veEspacioPersonal())
  useEffect(() => {
    if (localStorage.getItem('qillqa_espacio_personal') !== null) return
    api<{ visible: boolean }>('/api/personal/visible').then((r) => {
      recordarVisible(r.visible)
      setPersonal(r.visible)
    }).catch(() => {})
  }, [])
  const opcionesModulo = useMemo(() => m.opciones.filter(opcionVisible), [m, generador, personal])
  // La sección donde se está (seccion.ts), también en una ficha: exacta, la de la pantalla anterior del mismo módulo, la
  // declarada en el manifiesto, la de `volver` o el prefijo de la ruta. Nunca el título de la página.
  const vino = useMemo(() => seccionAnterior(idModulo, pathname), [idModulo, pathname])
  const resuelta = useMemo(
    () => resolverSeccion({ opciones: opcionesModulo, raiz: m.ruta, ruta: pathname, consulta, vino, pantallas: m.pantallas, volver }),
    [opcionesModulo, m, pathname, consulta, vino, volver],
  )
  const seccionActual = resuelta ? opcionesModulo[resuelta.indice] : undefined
  // Una ficha (la sección no es la de su ruta exacta): la sección entra en la miga entre el módulo y lo que se trabaja.
  const enFicha = Boolean(resuelta && resuelta.origen !== 'exacta')
  useEffect(() => { recordarSeccion({ modulo: idModulo, desde: pathname, ruta: seccionActual?.ruta ?? null, vino }) }, [idModulo, pathname, seccionActual, vino])
  const esActual = (o: (typeof opcionesModulo)[number]) => o === seccionActual
  // En < 900 px las opciones del módulo van en el botón flotante, no en pestañas.
  const conBotonModulo = angosta && !opciones && !sinFranjaDeModulo && opcionesModulo.length > 0
  const franja: OpcionPagina[] = useMemo(() => {
    if (opciones) return opciones
    if (sinFranjaDeModulo || angosta) return []
    // Un módulo de una sola sección que se llama como él (el Taller, 2026-11-29) no la repite como pestaña
    // («Taller | Taller»): su nombre en la barra ya lleva ahí. Sus acciones sí se muestran.
    const secciones = opcionesModulo.filter((o) => !o.accion)
    const visibles = secciones.length === 1 && secciones[0].etiqueta === m.nombre ? opcionesModulo.filter((o) => o.accion) : opcionesModulo
    return visibles.map((o) => {
      const Icono = o.icono
      return {
        clave: o.ruta,
        etiqueta: o.etiqueta,
        icono: <Icono sx={{ fontSize: 18 }} />,
        activa: o === seccionActual,
        alPulsar: () => navegar(o.ruta, DESDE_MENU),
      }
    })
  }, [opciones, sinFranjaDeModulo, angosta, opcionesModulo, seccionActual, navegar])
  const activa = franja.findIndex((o) => o.activa)
  // Un título que solo nombra el módulo o una sección («Agenda», «Normas», «Herramientas») no es una ficha: la pestaña ya
  // lo dice. Lo que se trabaja (una norma, un documento) es el último eslabón de la miga.
  const tituloEsSeccion = typeof titulo === 'string' && (titulo === m.nombre || opcionesModulo.some((o) => o.etiqueta === titulo) || Boolean(opciones?.some((o) => o.etiqueta === titulo)))
  const tituloFicha = tituloEsSeccion ? undefined : titulo
  // Dónde se está, para la barra de arriba en el celular: «Documentos · Bandeja», o en una ficha «Inteligencia › Normas»
  // arriba y la norma abajo.
  const tituloEnLinea = conBotonModulo && (titulo === undefined || typeof titulo === 'string')
  const migaLinea = tituloEnLinea
    // La sección que se llama como su módulo (el Taller) no se repite debajo de él.
    ? [tituloFicha && !enFicha ? undefined : seccionActual?.etiqueta, tituloFicha as string | undefined].filter((x): x is string => Boolean(x) && x !== m.nombre)
    : []
  const conInferior = (celular || tabletaTactil) && !sinBarraInferior
  // El alto de la barra inferior, para lo que flota abajo fuera del Marco (avisos, el chat): `--qillqa-barra-inferior`.
  useEffect(() => {
    const raiz = document.documentElement
    raiz.style.setProperty('--qillqa-barra-inferior', conInferior ? 'calc(64px + env(safe-area-inset-bottom, 0px))' : '0px')
  }, [conInferior])
  const mostrarBoton = conBotonModulo && !sinBotonModulo
  // En escritorio las pestañas van SIEMPRE en la barra misma (2026-11-15): las del módulo y las que pasa la página, con
  // título o sin él. Antes bajaban a una franja aparte cuando el título no era el de la pestaña activa (una norma, un
  // proyecto, los pasos de una rendición) y Edison perdía de vista dónde estaba.
  const enLaBarra = !angosta && franja.length > 0
  const tituloVisto = tituloFicha
  // En la miga de escritorio, la sección entre el módulo y la ficha: «Yachay › Normas › Ley N.° 27506». Con las pestañas en
  // la barra sobra (Edison 2026-11-16: «Gestión documental › Bandeja › Oficio…» junto a la pestaña «Bandeja» marcada).
  const migaSeccion = tituloVisto && enFicha && !celular && !enLaBarra ? seccionActual : undefined
  // En el teléfono, lo de junto al título baja a la franja de acciones (junto a «⋮»): arriba le quitaba el sitio al
  // número del documento («Oficio N.º 00…»).
  const trasEnFranja = Boolean(trasTitulo) && celular && Boolean(acciones)
  const pestanas = (alto: number, enBarra: boolean) => (
    <Tabs
      value={activa === -1 ? false : activa}
      variant="scrollable"
      scrollButtons="auto"
      allowScrollButtonsMobile
      sx={{
        // En la barra se encogen (y se deslizan) junto con la miga y las acciones; MUI lleva a la vista la marcada.
        minHeight: alto, minWidth: 0, ...(enBarra ? { flex: '0 1 auto', ml: 0.5, minWidth: tituloVisto ? 160 : 200 } : {}),
        '& .MuiTab-root': { minHeight: alto, fontSize: 14, px: { xs: 1.25, sm: enBarra ? 1.25 : 1.75 }, gap: 0.25, minWidth: 0 },
        '& .MuiTabs-scrollButtons.Mui-disabled': { opacity: 0.25 },
        ...(enBarra ? { '& .MuiTab-iconWrapper': { display: { md: 'none', xl: 'inline-flex' } } } : {}),
      }}
    >
      {franja.map((o) => (
        <Tab
          key={o.clave}
          onClick={o.alPulsar}
          icon={o.icono as React.ReactElement | undefined}
          iconPosition="start"
          label={
            o.contador ? (
              <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}>
                {o.etiqueta}
                <Box component="span" sx={{ fontSize: 11, fontWeight: 700, px: 0.75, borderRadius: 5, bgcolor: 'action.selected', color: 'text.primary' }}>{o.contador}</Box>
              </Box>
            ) : (
              o.etiqueta
            )
          }
        />
      ))}
    </Tabs>
  )

  // El fondo de siempre no se pinta aquí: lo pone la página, con su reflejo (theme.ts, 2026-11-24).
  const contenido = (
    <Box sx={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column', bgcolor: oscuro ? fondo ?? PALETA_OSCURA.fondo : fondo === PALETA.fondo ? undefined : fondo }}>
      {/* La barra del módulo (y su franja de pestañas) queda pegada arriba al desplazar la página, en pantalla ancha
          (2026-11-09, Edison: «la barra de arriba y los encabezados de la tabla no deben ocultarse»); su alto va a
          `--marco-alto` para que la cabecera de una tabla se pegue debajo. */}
      <Box ref={barraMarco} sx={{ position: { md: 'sticky' }, top: 0, zIndex: (t) => t.zIndex.appBar }}>
      {/* En qué Qillqa se está (2026-11-28): en producción no se pinta nada. Va DENTRO de lo que queda pegado al
          desplazar, y por eso su alto entra en `--marco-alto` como el de la barra. */}
      <FranjaPrueba />
      <AppBar position="static" elevation={0}>
        <Toolbar sx={{ gap: { xs: 0.25, sm: 0.75 }, px: { xs: 0.5, sm: 1.5 } }}>
          {/* En el celular con barra inferior, «Más» ya abre el menú: las tres líneas sobraban (Edison, 2026-10-19). */}
          {!conInferior && (
            <Tooltip title="Menú: todos los módulos">
              <IconButton color="inherit" onClick={() => setCajon(true)} aria-label="Abrir el menú">
                <MenuIcon />
              </IconButton>
            </Tooltip>
          )}
          {/* Inicio, siempre a la vista (Edison 2026-10-01: «el botón inicio debe
              ser fácil de ubicar en la barra principal»). En el menú principal
              no hace falta: ya se está en él. */}
          {modulo !== 'inicio' && (
            <Tooltip title="Volver al menú principal">
              <IconButton
                color="inherit"
                onClick={() => navegar('/', DESDE_MENU)}
                aria-label="Inicio"
                sx={{ flexShrink: 0, bgcolor: 'action.hover', '&:hover': { bgcolor: 'action.selected' } }}
              >
                <HomeOutlinedIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          )}
          {volver && (
            <Tooltip title="Atrás">
              {/* Atrás es atrás (Edison 2026-10-28: «cuando regreso me lleva tres niveles atrás y se pierde mi navegación»):
                  un paso en la historia cuando la hay dentro de la app; la ruta fija solo cuando se llegó desde fuera. */}
              <IconButton color="inherit" onClick={() => alVolver ? alVolver() : (((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0 ? navegar(-1) : navegar(volver))} aria-label="Atrás">
                <ArrowBackIcon />
              </IconButton>
            </Tooltip>
          )}
          {/* El módulo (clic: su página principal) y, si hay, lo que se trabaja. Con el botón
              flotante del módulo, una sola línea: «Documentos · Bandeja». */}
          {tituloEnLinea ? (
            <ButtonBase
              onClick={() => navegar(m.ruta, DESDE_MENU)}
              sx={{ borderRadius: 1.5, px: 0.75, py: 0.5, gap: 0.75, flexShrink: 1, minWidth: 0, overflow: 'hidden', '&:hover': { bgcolor: 'action.hover' } }}
            >
              <IconoModulo sx={{ fontSize: 20, color: 'text.secondary', flexShrink: 0, display: { xs: 'none', sm: 'block' } }} />
              {/* En el teléfono, en dos renglones (el módulo arriba, chico) para que la sección
                  quepa junto a los íconos; desde 600 px, en uno: «Documentos · Bandeja». */}
              <Typography component="h1" noWrap sx={{ fontWeight: 600, fontSize: 16, lineHeight: { xs: 1.15, sm: 1.5 }, textAlign: 'left', minWidth: 0 }}>
                <Box component="span" sx={migaLinea.length ? { display: { xs: 'block', sm: 'inline' }, overflow: 'hidden', textOverflow: 'ellipsis', fontSize: { xs: 12, sm: 16 }, fontWeight: { xs: 400, sm: 600 }, opacity: { xs: 0.85, sm: 1 } } : undefined}>
                  {m.corto}
                  {/* En una ficha, la sección acompaña al módulo en el renglón chico: «Inteligencia › Normas». */}
                  {migaLinea.length > 1 && <Box component="span" sx={{ fontWeight: 400 }}> › {migaLinea[0]}</Box>}
                </Box>
                {migaLinea.length > 0 && (
                  <Box component="span" sx={{ display: { xs: 'block', sm: 'inline' }, overflow: 'hidden', textOverflow: 'ellipsis', fontWeight: { xs: 600, sm: 400 }, fontSize: { xs: 14, sm: 16 } }}>
                    <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}> › </Box>
                    {migaLinea[migaLinea.length - 1]}
                  </Box>
                )}
              </Typography>
            </ButtonBase>
          ) : (<>
          <ButtonBase
            onClick={() => navegar(m.ruta, DESDE_MENU)}
            aria-label={modulo === 'inicio' ? undefined : m.nombre}
            title={tituloVisto && enLaBarra ? m.nombre : undefined}
            // Sin icono ni nombre a la vista (celular con el título ya en la página) no queda un botón vacío que se enfoque.
            sx={{ display: tituloVisto && celular ? 'none' : 'inline-flex', borderRadius: 1.5, px: 0.75, py: 0.5, gap: 0.75, flexShrink: tituloVisto || enLaBarra ? 0 : 1, minWidth: 0, overflow: 'hidden', '&:hover': { bgcolor: 'action.hover' } }}
          >
            <IconoModulo sx={{ fontSize: 20, color: 'text.secondary', flexShrink: 0, display: tituloVisto && celular ? 'none' : 'block' }} />
            <Typography
              component={tituloVisto ? 'span' : 'h1'}
              noWrap
              // Con una ficha y las pestañas en la barra, entre 900 y 1199 px el módulo queda en su ícono: el sitio es para
              // el número del documento (Edison 2026-10-06: «no se ve el número del oficio»).
              sx={{ fontWeight: 600, fontSize: 16, display: tituloVisto && celular ? 'none' : tituloVisto && enLaBarra ? { xs: 'block', md: 'none', lg: 'block' } : 'block' }}
            >
              {modulo === 'inicio' ? nombreDespacho() : m.nombre}
            </Typography>
          </ButtonBase>
          {migaSeccion && (
            <>
              <ChevronRightIcon sx={{ fontSize: 18, color: 'text.disabled', mx: -0.25, flexShrink: 0 }} />
              {/* La sección de la ficha, que lleva a su lista (la pestaña marcada dice lo mismo). */}
              <ButtonBase
                onClick={() => navegar(migaSeccion.ruta, DESDE_MENU)}
                sx={{ borderRadius: 1.5, px: 0.5, py: 0.5, flexShrink: 0, fontSize: 14, color: 'text.primary', '&:hover': { bgcolor: 'action.hover' } }}
              >
                {migaSeccion.etiqueta}
              </ButtonBase>
            </>
          )}
          {tituloVisto && (
            <>
              {!celular && <ChevronRightIcon sx={{ fontSize: 18, color: 'text.disabled', mx: -0.25, flexShrink: 0 }} />}
              <Typography component="h1" noWrap sx={{ fontSize: 14, fontWeight: 400, color: 'text.secondary', minWidth: 0, flexShrink: 1, ...(enLaBarra ? { flexShrink: 0, maxWidth: { md: 220, lg: 320, xl: 440 } } : {}) }}>
                {tituloVisto}
              </Typography>
            </>
          )}
          </>)}
          {trasTitulo && !trasEnFranja && <Box sx={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>{trasTitulo}</Box>}
          {enLaBarra && (<>
            <Box sx={{ width: '1px', height: 22, bgcolor: 'divider', mx: 0.5, flexShrink: 0 }} />
            {pestanas(48, true)}
          </>)}
          <Box sx={{ flex: 1 }} />
          {/* Las acciones se encogen (y se deslizan a lo ancho) antes que los íconos fijos de la derecha (2026-11-14: en una
              tableta horizontal, 1024 px, el editor de un documento empujaba fuera de la pantalla los avisos y la cuenta). */}
          {!accionesAbajo && acciones && (
            <Box ref={cajaAcciones} sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minWidth: 0, flexShrink: 1, overflowX: 'auto', scrollbarWidth: 'none',
              '&::-webkit-scrollbar': { display: 'none' }, '& > *': { flexShrink: 0 } }}>
              {acciones}
            </Box>
          )}
          {(!accionesAbajo || (!acciones && !conEstado)) && accionesFijas}
          <IndicadorConexion />
          {/* Celular (2026-10-19, Edison): un solo botón con la suma; los tres siguen montados (latido de
              presencia, socket del chat) pero ocultos, y se abren desde el menú del botón. */}
          {/* Desde qué emisor se trabaja: también en el celular (2026-11-28). Es lo único que no puede esconderse
              detrás de un botón: sin eso se redacta «como la bancada» creyendo estar en el despacho. */}
          <EmisorPuesto />
          <Box sx={{ display: celular ? 'none' : 'contents' }}>
            {equipo ?? <EquipoEnLinea />}
            {moduloActivo('chat') && <ContadorChat />}
            <CampanaNotificaciones />
          </Box>
          {celular && <ActividadCelular conChat={moduloActivo('chat')} />}
          <AnuncioCentral />
          <MenuCuenta />
        </Toolbar>
        {/* En pantallas angostas, las acciones bajan a su propia franja. */}
        {/* Las fijas («⋮» y compañía) cierran esa franja por la derecha, en la misma línea: la barra de
            arriba queda para el título (Edison 2026-10-06: «no se ve el número del oficio»). */}
        {accionesAbajo && (acciones || conEstado) && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, px: 1, pb: 0.75, overflowX: 'auto', '&::-webkit-scrollbar': { display: 'none' }, '& > *': { flexShrink: 0 } }}>
            {conEstado && <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, pl: 1, minWidth: 0 }}>{estado}</Box>}
            {/* Fuera del teléfono, las acciones van a la derecha, junto a los «⋮» (Edison 2026-11-16): debajo de lo que
                hacen arriba (la cuenta, los avisos), no al pie del título. */}
            {!celular && <Box sx={{ flex: 1, minWidth: 4 }} />}
            {acciones}
            {celular && (accionesFijas || trasEnFranja) && <Box sx={{ flex: 1, minWidth: 4 }} />}
            {trasEnFranja && trasTitulo}
            {accionesFijas}
          </Box>
        )}
      </AppBar>

      {franja.length > 0 && !enLaBarra && (
        // La franja de pestañas, del mismo vidrio que la barra (2026-11-17, Edison: la elegancia de Yachay en todo Qillqa).
        <Box component="nav" aria-label={`Opciones de ${m.nombre}`} sx={{ bgcolor: (oscuro ? PALETA_OSCURA : PALETA).barra, backdropFilter: 'saturate(180%) blur(12px)', borderBottom: '1px solid', borderColor: 'divider', px: { xs: 0, sm: 1 } }}>
          {pestanas(38, false)}
        </Box>
      )}
      </Box>

      {/* Sin servidor: lo guardado en este equipo, dicho en una línea solo al administrador
          (2026-10-13; 2026-10-18); al volver, lo enviado y lo que se pidió «hacer al volver». */}
      <FranjaSinConexion />
      <AvisoAlVolver />
      <AvisoBreve />
      <AvanceDescarga />
      <PermisoCarpeta />

      <Box component="main" sx={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, pb: `calc(${(conInferior ? 64 : 0) + (mostrarBoton && !sinReservaFlotante ? RESERVA_FLOTANTE : 0)}px + ${conInferior ? 'env(safe-area-inset-bottom, 0px)' : '0px'})` }}>
        {children}
      </Box>

      {mostrarBoton && (
        <BotonModulo
          modulo={m}
          opciones={opcionesModulo}
          esActual={esActual}
          alIr={(o) => navegar(o.ruta, DESDE_MENU)}
          abajo={conInferior ? `calc(58px + ${MARGEN_FLOTANTE}px + env(safe-area-inset-bottom))` : `calc(${MARGEN_FLOTANTE}px + env(safe-area-inset-bottom))`}
        />
      )}

      {conInferior && (
        <Paper square sx={{ position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: (t) => t.zIndex.appBar, pb: 'env(safe-area-inset-bottom)', borderTop: '1px solid', borderColor: 'divider', bgcolor: (oscuro ? PALETA_OSCURA : PALETA).barra, backdropFilter: 'saturate(180%) blur(12px)' }}>
          <BottomNavigation
            showLabels
            value={inferior().some((x) => x.id === modulo) ? modulo : 'menu'}
            sx={{ height: 58, bgcolor: 'transparent', '& .MuiBottomNavigationAction-root': { minWidth: 0, px: 0.5, justifyContent: 'flex-start', pt: '8px' }, '& .MuiBottomNavigationAction-label': { fontSize: 12, lineHeight: 1.15, textAlign: 'center', '&.Mui-selected': { fontSize: 12, fontWeight: 700 } } }}
          >
            {inferior().map(({ id, corto, ruta }) => {
              const mi = MODULOS.find((x) => x.id === id)!
              const I = mi.icono
              return <BottomNavigationAction key={id} value={id} label={corto ?? mi.corto} icon={<I />} onClick={() => navegar(ruta ?? mi.ruta, DESDE_MENU)} />
            })}
            <BottomNavigationAction value="menu" label="Más" icon={<Badge variant="dot" color="primary" invisible={inferior().some((x) => x.id === modulo)}><MoreHorizIcon /></Badge>} onClick={() => setCajon(true)} />
          </BottomNavigation>
        </Paper>
      )}

      <Cajon abierto={cajon} alCerrar={() => setCajon(false)} actual={idModulo} rutaActiva={seccionActual?.ruta} />
      {/* La tarjeta de contacto de quien se toque (chat, equipo): una sola, para todas las páginas. */}
      <TarjetaContacto />
      <AcercaDe />
      <ExtensionNavegador />
      {/* La barra de la página, siempre visible y fina (2026-11-09, Edison: «esa barra vertical la usa la secretaria y
          otros que no tienen mouse»): en Zen la nativa se esconde hasta que uno desplaza. */}
      <BarraPagina />
    </Box>
  )
  if (!oscuro) return contenido
  return (
    <ContextoPaleta.Provider value={PALETA_OSCURA}>
      <ThemeProvider theme={temaOscuro}>{contenido}</ThemeProvider>
    </ContextoPaleta.Provider>
  )
}
