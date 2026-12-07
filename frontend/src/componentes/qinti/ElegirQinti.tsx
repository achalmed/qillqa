/** Dónde está Qinti (2026-11-24; src/qinti.ts): en el menú de la cuenta, para recuperarla si se ocultó. Lo demás, en «Mi Qinti». */
import { useState } from 'react'
import Box from '@mui/material/Box'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import FlutterDashIcon from '@mui/icons-material/FlutterDash'
import HomeOutlinedIcon from '@mui/icons-material/HomeOutlined'
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined'
import { guardar, leer, LUGARES, permitida, type Lugar } from '../../qinti'

const ICONO: Record<Lugar, React.ReactNode> = { siempre: <FlutterDashIcon fontSize="small" />, inicio: <HomeOutlinedIcon fontSize="small" />, oculta: <VisibilityOffOutlinedIcon fontSize="small" /> }

export default function ElegirQinti() {
  const [actual, setActual] = useState(() => leer().lugar)
  if (!permitida()) return null
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
      <Typography variant="body2" sx={{ flex: 1, color: 'text.secondary' }}>Qinti: {LUGARES.find(([k]) => k === actual)?.[1]}</Typography>
      <ToggleButtonGroup size="small" exclusive value={actual} aria-label="Dónde está Qinti" onChange={(_, v: Lugar | null) => { if (v) { setActual(v); guardar({ lugar: v }) } }}>
        {LUGARES.map(([k, t]) => <Tooltip key={k} title={t}><ToggleButton value={k} aria-label={t} sx={{ px: 1, py: 0.5 }}>{ICONO[k]}</ToggleButton></Tooltip>)}
      </ToggleButtonGroup>
    </Box>
  )
}
