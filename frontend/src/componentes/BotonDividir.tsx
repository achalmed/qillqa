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
import { entrarAGrupo, leerGrupos, resumenDe, type Grupo } from '../grupos'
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
  if (enMarco()) return null
  return (
    <>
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
        {grupos.length > 0 && <Divider />}
        {grupos.length > 0 && <ListSubheader sx={{ lineHeight: '28px', fontSize: ESCALA.pequeno, bgcolor: 'transparent' }}>Grupos de trabajo</ListSubheader>}
        {grupos.map((g) => (
          <MenuItem key={g.id} dense onClick={() => entrarAGrupo(g.id)}>
            <ListItemIcon><WorkspacesOutlinedIcon fontSize="small" /></ListItemIcon>
            <ListItemText primary={g.nombre} secondary={resumenDe(g.division)} primaryTypographyProps={{ fontSize: ESCALA.nota }} secondaryTypographyProps={{ fontSize: ESCALA.pequeno, noWrap: true, sx: { maxWidth: 240 } }} />
          </MenuItem>
        ))}
      </Menu>
    </>
  )
}
