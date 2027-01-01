/**
 * CAMPANA DE AVISOS (Edison 2026-09-05): «al subsanar, avisar a quien observó;
 * quien observó revisa y da conformidad». Los avisos los crea el servidor
 * (servicios/notificaciones.py) en el circuito observación → subsanación →
 * conformidad; aquí solo se muestran y se marcan leídos.
 *
 * Sondea cada 30 s y al volver el foco a la pestaña: sin websockets, es lo
 * que hace que «no haga falta refrescar la página».
 *
 * Asignación → aviso → abrir → al trabajo (2026-10-01): un aviso NUEVO suena
 * (la campanilla del sistema), se anuncia en pantalla con «Abrir» y, con la
 * pestaña oculta, en el escritorio. Abrirlo lleva al lugar exacto: la parte,
 * la tarea o la fase (`destino`, que pone el servidor), no solo al proyecto.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import Portal from '@mui/material/Portal'
import Snackbar from '@mui/material/Snackbar'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Badge from '@mui/material/Badge'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Popover from '@mui/material/Popover'
import Tooltip from '@mui/material/Tooltip'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import NotificationsNoneIcon from '@mui/icons-material/NotificationsNone'
import { useNavigate } from 'react-router'
import { abrirPaquete } from '../openproject'
import { api } from '../api'
import { publicarCuenta, registrarApertura } from '../actividad'
import { campanilla, notificarEscritorio, pedirPermisoEscritorio } from '../avisoLlegadas'
import { rutaDestinoChat } from '@qillqa/rimay/publico'
import { rutaVinculo } from '@qillqa/minka/referencias'
import HojaDeslizable from './HojaDeslizable'
import ListaAvisos from './ListaAvisos'
import { agruparAvisos, claseDe, NOMBRE_CLASE } from '../avisos'
import { cadaTanto, intervaloAvisos, redHolgadaAhora } from '../ritmo.ts'

export interface Aviso {
  id: number
  tipo: string
  texto: string
  leida: boolean
  documento_id: number | null
  proyecto_id?: number | null
  /** Lugar del trabajo en el proyecto: parte:<clave>, tarea:<id>, fase:<id>… */
  destino?: string
  documento: string
  creado_en: string | null
}

export const EVENTO_AVISOS = 'qillqa:avisos'
// El último aviso ya anunciado (por navegador): cambiar de página no repica.
const CLAVE_ULTIMO = 'qillqa_ultimo_aviso'
const leerUltimo = () => {
  try {
    return Number(localStorage.getItem(CLAVE_ULTIMO) ?? '') || 0
  } catch {
    return 0
  }
}

/** Ruta del trabajo que señala un aviso. */
export function rutaAviso(a: { documento_id: number | null; proyecto_id?: number | null; destino?: string }): string | null {
  if (a.destino?.startsWith('op:')) return 'openproject'
  // Bandeja de entrada (2026-10-06): el aviso abre la ficha del documento recibido.
  if (a.destino?.startsWith('entrada:')) return `/recibidos?ver=${a.destino.slice(8)}`
  if (a.destino?.startsWith('reunion:')) return `/reuniones?ver=${a.destino.slice(8)}`
  if (a.documento_id) return `/documentos/${a.documento_id}`
  if (a.proyecto_id) return `/proyectos/${a.proyecto_id}${a.destino ? `?ir=${encodeURIComponent(a.destino)}` : ''}`
  // Tareas y Agenda (2026-10-06): avisos de tareas y eventos sin documento ni proyecto.
  if (a.destino?.startsWith('tarea:')) return `/tareas?abrir=${a.destino.slice(6)}`
  if (a.destino?.startsWith('evento:')) return `/agenda?abrir=${a.destino.slice(7)}`
  // Inteligencia Legislativa (Yachay Y2, 2026-10-28): una norma afectada, un proyecto del Congreso que cambió de estado.
  if (a.destino?.startsWith('inteligencia:norma:')) return `/inteligencia/norma/${encodeURIComponent(a.destino.slice(19))}`
  if (a.destino?.startsWith('inteligencia:pl:')) return `/inteligencia/congreso/${a.destino.slice(16).replace(/\//g, '~')}`
  if (a.destino?.startsWith('inteligencia:cui:')) return `/inteligencia/inversion/${a.destino.slice(17)}`
  if (a.destino?.startsWith('inteligencia:nota:')) return `/inteligencia/nota/${a.destino.slice(18)}`
  // Chat (2026-10-12): una mención o un directo abren el canal en ese mensaje.
  if (a.destino?.startsWith('chat:')) return rutaDestinoChat(a.destino)
  // Lo que avisan las reglas (la entidad del evento: «doc:12», «pl:3», «sr:2», «pieza:4», «norma:ley_27444»…) y las demás
  // claves, con la tabla única de la plataforma (`rutaVinculo` de Tareas y Agenda, la misma del chat; 2026-11-12).
  return a.destino ? rutaVinculo(a.destino) : null
}

/** Lo último que trajo la campana (2026-11-13): cada pantalla monta su barra, y sin esto cada cambio de pantalla
 *  empezaba la campana en cero y la volvía a pedir. Se pinta lo último y se pregunta solo si pasaron 15 s. */
let MEMO: { avisos: Aviso[]; pendientes: number; en: number } | null = null

export default function CampanaNotificaciones() {
  const navegar = useNavigate()
  const [avisos, setAvisos] = useState<Aviso[]>(() => MEMO?.avisos ?? [])
  const [pendientes, setPendientes] = useState(() => MEMO?.pendientes ?? 0)
  const celular = useMediaQuery(useTheme().breakpoints.down('sm'))
  const [ancla, setAncla] = useState<HTMLElement | null>(null)
  const [nuevo, setNuevo] = useState<Aviso | null>(null)
  // El botón único del celular (src/actividad.ts): la cuenta y cómo abrir la lista.
  useEffect(() => { publicarCuenta('avisos', pendientes) }, [pendientes])
  useEffect(() => { registrarApertura('avisos', (a) => setAncla(a)); return () => registrarApertura('avisos', null) }, [])
  const ultimo = useRef<number | null>(null)

  const cargar = useCallback(() => {
    api<{ pendientes: number; avisos: Aviso[] }>('/api/notificaciones')
      .then((r) => {
        MEMO = { avisos: r.avisos, pendientes: r.pendientes, en: Date.now() }
        setAvisos(r.avisos)
        setPendientes(r.pendientes)
        const sinLeer = r.avisos.filter((a) => !a.leida)
        const mayor = Math.max(0, ...r.avisos.map((a) => a.id))
        const visto = ultimo.current ?? leerUltimo()
        // La primera vez en este navegador no se repica lo viejo.
        if (visto === 0 && ultimo.current === null) {
          ultimo.current = mayor
        } else {
          const recientes = sinLeer.filter((a) => a.id > visto)
          if (recientes.length) {
            const a = recientes[0]
            campanilla()
            setNuevo(a)
            notificarEscritorio(a.texto)
          }
          ultimo.current = Math.max(visto, mayor)
        }
        try {
          localStorage.setItem(CLAVE_ULTIMO, String(ultimo.current))
        } catch {
          /* sin almacenamiento: solo se pierde el «ya anunciado» */
        }
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    // Al montar (cada pantalla) y al volver a la app, solo si lo último tiene más de 15 s; en segundo plano no se
    // pregunta (batería y datos del celular): al volver, `focus` la pone al día.
    const siHaceFalta = () => { if (!MEMO || Date.now() - MEMO.en > 15_000) cargar() }
    siHaceFalta()
    pedirPermisoEscritorio()
    const { detener } = cadaTanto(() => { if (!document.hidden) cargar() }, () => intervaloAvisos(redHolgadaAhora()))  // ritmo.ts
    window.addEventListener('focus', siHaceFalta)
    window.addEventListener(EVENTO_AVISOS, cargar)
    return () => {
      detener()
      window.removeEventListener('focus', siHaceFalta)
      window.removeEventListener(EVENTO_AVISOS, cargar)
    }
  }, [cargar])

  const abrir = async (a: Aviso, grupo?: Aviso[]) => {
    setAncla(null)
    // Un grupo de mensajes (2026-10-19): abrir el último marca leídos todos los del grupo.
    const porLeer = (grupo ?? [a]).filter((x) => !x.leida)
    if (porLeer.length) {
      Promise.all(porLeer.map((x) => api(`/api/notificaciones/${x.id}/leer`, { method: 'POST' }))).then(cargar).catch(() => {})
    }
    setNuevo(null)
    // Asignación hecha en OpenProject: se abre allá (servicios/openproject_sync.py).
    if (a.destino?.startsWith('op:')) return void abrirPaquete(a.destino.slice(3))
    const ruta = rutaAviso(a)
    if (ruta) navegar(ruta)
  }

  const leerTodas = () => {
    api('/api/notificaciones/leer-todas', { method: 'POST' }).then(cargar).catch(() => {})
  }

  const marcar = (xs: Aviso[]) => {
    const ids = new Set(xs.filter((x) => !x.leida).map((x) => x.id))
    if (!ids.size) return
    // En el acto; el servidor lo confirma al recargar.
    setAvisos((l) => l.map((x) => (ids.has(x.id) ? { ...x, leida: true } : x)))
    setPendientes((n) => Math.max(0, n - ids.size))
    Promise.all([...ids].map((id) => api(`/api/notificaciones/${id}/leer`, { method: 'POST' }))).then(cargar).catch(cargar)
  }
  const lista = <ListaAvisos avisos={avisos} pendientes={pendientes} alAbrir={(g) => void abrir(g.cabeza, g.avisos)} alMarcar={marcar} alMarcarTodo={leerTodas} />

  return (
    <>
      <Tooltip title={pendientes ? `${pendientes} aviso(s) sin leer` : 'Avisos'}>
        <IconButton color="inherit" onClick={(e) => setAncla(e.currentTarget)} aria-label="Avisos">
          <Badge badgeContent={pendientes} color="warning" max={99}>
            <NotificationsNoneIcon />
          </Badge>
        </IconButton>
      </Tooltip>
      {celular ? (
        <HojaDeslizable abierta={ancla !== null} alCerrar={() => setAncla(null)} etiqueta="Avisos">{lista}</HojaDeslizable>
      ) : (
        <Popover open={ancla !== null} anchorEl={ancla} onClose={() => setAncla(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}
          slotProps={{ paper: { 'aria-label': 'Avisos', sx: { width: 400, maxWidth: '95vw', maxHeight: 'min(640px, calc(100dvh - 72px))', borderRadius: 3 } } }}>
          {lista}
        </Popover>
      )}
      {/* Fuera de la barra (2026-11-11): la barra superior lleva backdrop-filter, que vuelve «fixed» relativo a ella y
          dejaba el aviso encima del título. Por un portal sale a la ventana, bajo la barra. */}
      <Portal>
      <Snackbar open={nuevo !== null} autoHideDuration={12000} onClose={() => setNuevo(null)} anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
        sx={{ top: { xs: 64, sm: 72 } }}>
        {/* Entero (2027-01-01, Edison: «salen incompletas»): de qué es, el asunto y su documento. El tope de líneas va en el
            asunto y no en la caja del mensaje, que tiene relleno y dejaba asomar media línea cortada. */}
        <Alert severity="info" variant="filled" onClose={() => setNuevo(null)} sx={{ width: { xs: '100%', sm: 420 }, alignItems: 'center', '& .MuiAlert-message': { flex: 1, minWidth: 0, overflowWrap: 'anywhere' } }}
          action={nuevo && rutaAviso(nuevo) ? <Button color="inherit" size="small" onClick={() => nuevo && void abrir(nuevo)}>Abrir</Button> : undefined}>
          {nuevo && (({ titulo, detalle }) => <>
            <Box component="span" sx={{ display: 'block', fontSize: 12, fontWeight: 400, opacity: 0.8 }}>{NOMBRE_CLASE[claseDe(nuevo)]}</Box>
            <Box component="span" sx={{ display: '-webkit-box', WebkitLineClamp: 10, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{titulo}</Box>
            {detalle && <Box component="span" sx={{ display: 'block', mt: 0.25, fontSize: 12, fontWeight: 400, opacity: 0.8 }}>{detalle}</Box>}
          </>)(agruparAvisos([nuevo])[0])}
        </Alert>
      </Snackbar>
      </Portal>
    </>
  )
}
