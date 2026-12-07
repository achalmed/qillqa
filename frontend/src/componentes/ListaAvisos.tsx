/**
 * LA LISTA DE LA CAMPANA (2026-11-25, Edison: «es abrumador y demasiada información»): por secciones (src/avisos.ts), con lo último
 * de cada una a la vista y lo demás a un toque; lo leído, recogido al pie. El punto marca leído; con el dedo, también deslizando.
 */
import { useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import AssignmentTurnedInOutlinedIcon from '@mui/icons-material/AssignmentTurnedInOutlined'
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutline'
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined'
import DoneAllIcon from '@mui/icons-material/DoneAll'
import EventOutlinedIcon from '@mui/icons-material/EventOutlined'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import GavelOutlinedIcon from '@mui/icons-material/GavelOutlined'
import MenuBookOutlinedIcon from '@mui/icons-material/MenuBookOutlined'
import MoveToInboxOutlinedIcon from '@mui/icons-material/MoveToInboxOutlined'
import NotificationsNoneIcon from '@mui/icons-material/NotificationsNone'
import { usarPaleta } from '@qillqa/tiqsi'
import { horaBreve, NOMBRE_CLASE, porSecciones, type ClaseAviso, type GrupoAvisos, type SeccionAvisos } from '../avisos'
import type { Aviso } from './CampanaNotificaciones'
import { useGestoOcultar } from './useGestoOcultar'

const ICONO: Record<ClaseAviso, typeof NotificationsNoneIcon> = {
  'recibidos-vencidos': MoveToInboxOutlinedIcon, recibidos: MoveToInboxOutlinedIcon, tareas: AssignmentTurnedInOutlinedIcon, agenda: EventOutlinedIcon, mensajes: ChatBubbleOutlineIcon,
  proyectos: GavelOutlinedIcon, documentos: DescriptionOutlinedIcon, yachay: MenuBookOutlinedIcon, otros: NotificationsNoneIcon,
}
/** Cuántos se ven de cada sección antes de pedir el resto. */
const A_LA_VISTA = 2
type Grupo = GrupoAvisos<Aviso>

function Fila({ g, alAbrir, alMarcar }: { g: Grupo; alAbrir: (g: Grupo) => void; alMarcar?: (xs: Aviso[]) => void }) {
  const PALETA = usarPaleta()
  const gesto = useGestoOcultar(() => alMarcar?.(g.avisos), { ejes: 'x' })
  const entero = [g.titulo, g.detalle].filter(Boolean).join('\n')
  return (
    <Box {...(alMarcar ? gesto : {})} sx={{ display: 'flex', alignItems: 'center', borderRadius: 1.5, mx: 1, touchAction: 'pan-y', '&:hover': { bgcolor: 'action.hover' } }}>
      <ButtonBase onClick={() => alAbrir(g)} title={entero} sx={{ flex: 1, minWidth: 0, display: 'block', textAlign: 'left', borderRadius: 1.5, pl: 5, pr: 0.5, py: 0.75, '@media (pointer: coarse)': { py: 1 } }}>
        <Box component="span" sx={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', fontSize: 13.5, lineHeight: 1.35, color: g.sinLeer ? 'text.primary' : 'text.secondary', overflowWrap: 'anywhere' }}>{g.titulo}</Box>
        <Box component="span" sx={{ display: 'flex', gap: 1, mt: 0.25, fontSize: 12, lineHeight: 1.35, color: 'text.secondary' }}>
          <Box component="span" sx={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{g.detalle}</Box>
          <Box component="span" sx={{ flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>{horaBreve(g.cabeza.creado_en)}</Box>
        </Box>
      </ButtonBase>
      {alMarcar
        ? <Tooltip title="Marcar leído"><IconButton size="small" aria-label={`Marcar leído: ${g.titulo}`} onClick={() => alMarcar(g.avisos)} sx={{ width: 32, height: 32, flexShrink: 0 }}><Box component="span" sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: PALETA.doradoLinea }} /></IconButton></Tooltip>
        : <Box sx={{ width: 8, flexShrink: 0 }} />}
    </Box>
  )
}

function Seccion({ s, alAbrir, alMarcar }: { s: SeccionAvisos<Aviso>; alAbrir: (g: Grupo) => void; alMarcar: (xs: Aviso[]) => void }) {
  const PALETA = usarPaleta()
  const [toda, setToda] = useState(false)
  const Icono = ICONO[s.clase]
  const resto = s.grupos.length - A_LA_VISTA
  // Uno solo no merece un «ver más»: se muestra.
  const visibles = toda || resto === 1 ? s.grupos : s.grupos.slice(0, A_LA_VISTA)
  return (
    <Box component="section" aria-label={NOMBRE_CLASE[s.clase]} sx={{ py: 1, borderTop: `1px solid ${PALETA.borde}` }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, pl: 2, pr: 1 }}>
        <Icono sx={{ fontSize: 20, color: s.clase === 'recibidos-vencidos' ? PALETA.error : 'text.secondary' }} />
        <Typography component="h3" sx={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: 600, ml: 0.5 }}>
          {NOMBRE_CLASE[s.clase]}
          <Box component="span" sx={{ ml: 0.75, fontWeight: 400, color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>{s.grupos.length}</Box>
        </Typography>
        <Tooltip title="Marcar leídos"><IconButton size="small" aria-label={`Marcar leídos: ${NOMBRE_CLASE[s.clase]}`} onClick={() => alMarcar(s.grupos.flatMap((g) => g.avisos))} sx={{ color: 'text.secondary' }}><DoneAllIcon sx={{ fontSize: 18 }} /></IconButton></Tooltip>
      </Box>
      {visibles.map((g) => <Fila key={g.cabeza.id} g={g} alAbrir={alAbrir} alMarcar={alMarcar} />)}
      {resto > 1 && (
        <Button size="small" color="inherit" onClick={() => setToda(!toda)} endIcon={<ExpandMoreIcon sx={{ transform: toda ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }} />} sx={{ ml: 5, mt: 0.25, color: 'text.secondary', fontSize: 12.5, fontWeight: 500 }}>
          {toda ? 'Ver menos' : `Ver ${resto} más`}
        </Button>
      )}
    </Box>
  )
}

export default function ListaAvisos({ avisos, pendientes, alAbrir, alMarcar, alMarcarTodo }: {
  avisos: Aviso[]
  pendientes: number
  alAbrir: (g: Grupo) => void
  alMarcar: (xs: Aviso[]) => void
  alMarcarTodo: () => void
}) {
  const PALETA = usarPaleta()
  const [verLeidos, setVerLeidos] = useState(false)
  const { secciones, leidos } = porSecciones(avisos)
  const aqui = secciones.reduce((n, s) => n + s.sinLeer, 0)
  return (
    <Box sx={{ pb: 0.5 }}>
      <Box sx={{ position: 'sticky', top: 0, zIndex: 1, bgcolor: 'background.paper', display: 'flex', alignItems: 'center', gap: 1, pl: 2, pr: 1, py: 1 }}>
        <Typography component="h2" sx={{ flex: 1, fontSize: 16, fontWeight: 700 }}>
          Avisos
          {pendientes > 0 && <Box component="span" sx={{ ml: 1, fontSize: 13, fontWeight: 400, color: 'text.secondary' }}>{pendientes} sin leer</Box>}
        </Typography>
        {pendientes > 0 && <Button size="small" color="inherit" onClick={alMarcarTodo} sx={{ color: 'text.secondary' }}>Marcar todo leído</Button>}
      </Box>
      {secciones.length === 0 && <Typography sx={{ px: 2, py: 2, fontSize: 14, color: 'text.secondary', borderTop: `1px solid ${PALETA.borde}` }}>Está al día.</Typography>}
      {secciones.map((s) => <Seccion key={s.clase} s={s} alAbrir={alAbrir} alMarcar={alMarcar} />)}
      {pendientes > aqui && <Typography sx={{ px: 2, py: 1, fontSize: 12.5, color: 'text.secondary', borderTop: `1px solid ${PALETA.borde}` }}>Y {pendientes - aqui} más antiguos: aparecen al leer estos.</Typography>}
      {leidos.length > 0 && (
        <Box sx={{ borderTop: `1px solid ${PALETA.borde}`, pt: 0.5 }}>
          <Button size="small" color="inherit" aria-expanded={verLeidos} onClick={() => setVerLeidos(!verLeidos)} endIcon={<ExpandMoreIcon sx={{ transform: verLeidos ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }} />} sx={{ ml: 1, color: 'text.secondary', fontSize: 12.5, fontWeight: 500 }}>Leídos</Button>
          {verLeidos && leidos.map((g) => <Fila key={g.cabeza.id} g={g} alAbrir={alAbrir} />)}
        </Box>
      )}
    </Box>
  )
}
