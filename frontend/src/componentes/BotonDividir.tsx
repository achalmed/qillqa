/**
 * El botón de la VISTA DIVIDIDA en la barra de arriba (2026-12-11; src/division.ts): reparte la ventana en dos a
 * cuatro paneles, con la pantalla en la que se está en el primero. Solo en pantallas anchas y fuera de un marco: dentro
 * de un panel los controles son los de la barra de la división (MarcoDividido.tsx).
 */
import { useState } from 'react'
import Divider from '@mui/material/Divider'
import IconButton from '@mui/material/IconButton'
import ListItemText from '@mui/material/ListItemText'
import ListSubheader from '@mui/material/ListSubheader'
import ListItemIcon from '@mui/material/ListItemIcon'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import GridViewOutlinedIcon from '@mui/icons-material/GridViewOutlined'
import HorizontalSplitOutlinedIcon from '@mui/icons-material/HorizontalSplitOutlined'
import VerticalSplitOutlinedIcon from '@mui/icons-material/VerticalSplitOutlined'
import ViewWeekOutlinedIcon from '@mui/icons-material/ViewWeekOutlined'
import WorkspacesOutlinedIcon from '@mui/icons-material/WorkspacesOutlined'
import { ESCALA } from '../diseno'
import { empezarDivision, type Disposicion } from '../division'
import { entrarAGrupo, leerGrupos, resumenDe, ultimaVista, type Grupo } from '../grupos'
import { enMarco } from '../vista'

const OPCIONES: { nombre: string; disposicion: Disposicion; cuantos: number; icono: React.ReactNode }[] = [
  { nombre: 'Dividir a la derecha', disposicion: 'columnas', cuantos: 2, icono: <VerticalSplitOutlinedIcon fontSize="small" /> },
  { nombre: 'Dividir abajo', disposicion: 'filas', cuantos: 2, icono: <HorizontalSplitOutlinedIcon fontSize="small" /> },
  { nombre: 'Tres paneles', disposicion: 'columnas', cuantos: 3, icono: <ViewWeekOutlinedIcon fontSize="small" /> },
  { nombre: 'Cuatro paneles', disposicion: 'cuadricula', cuantos: 4, icono: <GridViewOutlinedIcon fontSize="small" /> },
]

export default function BotonDividir() {
  const [ancla, setAncla] = useState<HTMLElement | null>(null)
  // Los grupos de trabajo (src/grupos.ts) se leen al abrir el menú: pudieron cambiar en la vista dividida.
  const [grupos, setGrupos] = useState<Grupo[]>([])
  const [anclaGrupos, setAnclaGrupos] = useState<HTMLElement | null>(null)
  if (enMarco()) return null
  const volver = ultimaVista()
  const conLibre = Boolean(leerGrupos().libre)
  return (
    <>
      {/* Los grupos de trabajo, siempre a mano (2026-12-13, Edison: «dejar ese icono permanentemente ahí, de manera que
          en cualquier momento vuelvo al grupo que yo quiera»): el que se dejó va primero, marcado. */}
      <Tooltip title={volver?.nombre ? `Grupos de trabajo · estaba en «${volver.nombre}»` : 'Grupos de trabajo'}>
        <IconButton color="inherit" onClick={(e) => { setGrupos(leerGrupos().lista); setAnclaGrupos(e.currentTarget) }} aria-label="Grupos de trabajo" aria-haspopup="menu"
          sx={{ display: { xs: 'none', md: 'inline-flex' } }}>
          <WorkspacesOutlinedIcon />
        </IconButton>
      </Tooltip>
      <Menu anchorEl={anclaGrupos} open={Boolean(anclaGrupos)} onClose={() => setAnclaGrupos(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}>
        <ListSubheader sx={{ lineHeight: '28px', fontSize: ESCALA.pequeno, bgcolor: 'transparent' }}>Grupos de trabajo</ListSubheader>
        {[...grupos].sort((x, y) => Number(y.id === volver?.id) - Number(x.id === volver?.id)).map((g) => (
          <MenuItem key={g.id} dense onClick={() => entrarAGrupo(g.id)}>
            <ListItemIcon><WorkspacesOutlinedIcon fontSize="small" /></ListItemIcon>
            <ListItemText primary={g.nombre} secondary={g.id === volver?.id ? `Donde estaba · ${resumenDe(g.division)}` : resumenDe(g.division)}
              primaryTypographyProps={{ fontSize: ESCALA.nota, fontWeight: g.id === volver?.id ? 600 : 400 }} secondaryTypographyProps={{ fontSize: ESCALA.pequeno, noWrap: true, sx: { maxWidth: 260 } }} />
          </MenuItem>
        ))}
        {conLibre && <Divider />}
        {conLibre && (
          <MenuItem dense onClick={() => entrarAGrupo(null)}>
            <ListItemIcon><VerticalSplitOutlinedIcon fontSize="small" /></ListItemIcon>
            <ListItemText primary="Sin grupo" secondary={volver && volver.id === null ? 'Donde estaba · la vista libre, como la dejó' : 'La vista libre, como la dejó'} primaryTypographyProps={{ fontSize: ESCALA.nota }} secondaryTypographyProps={{ fontSize: ESCALA.pequeno }} />
          </MenuItem>
        )}
      </Menu>
      <Tooltip title="Vista dividida">
        <IconButton color="inherit" onClick={(e) => { setGrupos(leerGrupos().lista); setAncla(e.currentTarget) }} aria-label="Vista dividida" aria-haspopup="menu"
          sx={{ display: { xs: 'none', md: 'inline-flex' } }}>
          <VerticalSplitOutlinedIcon />
        </IconButton>
      </Tooltip>
      <Menu anchorEl={ancla} open={Boolean(ancla)} onClose={() => setAncla(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}>
        {OPCIONES.map((o) => (
          <MenuItem key={o.nombre} onClick={() => empezarDivision(o.disposicion, o.cuantos)}>
            <ListItemIcon>{o.icono}</ListItemIcon>
            {o.nombre}
          </MenuItem>
        ))}
        <Typography component="div" sx={{ px: 2, pt: 0.75, pb: 0.5, maxWidth: 260, fontSize: ESCALA.pequeno, color: 'text.secondary' }}>
          Esta pantalla queda en el primer panel; en los demás se elige el módulo.
        </Typography>
      </Menu>
    </>
  )
}
