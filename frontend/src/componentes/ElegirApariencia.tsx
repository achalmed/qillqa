/**
 * El selector de la APARIENCIA (2026-10-19; src/apariencia.ts): como el aparato, clara u oscura. Va en
 * el menú de la cuenta, debajo del de la vista, con la misma forma (selector segmentado con iconos).
 */
import Box from '@mui/material/Box'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import BrightnessAutoOutlinedIcon from '@mui/icons-material/BrightnessAutoOutlined'
import LightModeOutlinedIcon from '@mui/icons-material/LightModeOutlined'
import DarkModeOutlinedIcon from '@mui/icons-material/DarkModeOutlined'
import PaletteOutlinedIcon from '@mui/icons-material/PaletteOutlined'
import ContrastOutlinedIcon from '@mui/icons-material/ContrastOutlined'
import { APARIENCIAS, TEMAS, leerApariencia, leerTema, ponerApariencia, ponerTema, type Apariencia, type Tema } from '../apariencia'

const ICONO: Record<Apariencia, React.ReactNode> = {
  auto: <BrightnessAutoOutlinedIcon fontSize="small" />,
  claro: <LightModeOutlinedIcon fontSize="small" />,
  oscuro: <DarkModeOutlinedIcon fontSize="small" />,
}

const ICONO_TEMA: Record<Tema, React.ReactNode> = {
  mono: <ContrastOutlinedIcon fontSize="small" />,
  color: <PaletteOutlinedIcon fontSize="small" />,
}

export default function ElegirApariencia() {
  const actual = leerApariencia()
  const tema = leerTema()
  return (
    <>
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
      <Typography variant="body2" sx={{ flex: 1, color: 'text.secondary' }}>
        Apariencia: {APARIENCIAS.find((a) => a.id === actual)?.nombre}
      </Typography>
      <ToggleButtonGroup size="small" exclusive value={actual} aria-label="Apariencia" onChange={(_, a: Apariencia | null) => a && a !== actual && ponerApariencia(a)}>
        {APARIENCIAS.map((a) => (
          <Tooltip key={a.id} title={a.nombre}>
            <ToggleButton value={a.id} aria-label={a.nombre} sx={{ px: 1, py: 0.5 }}>{ICONO[a.id]}</ToggleButton>
          </Tooltip>
        ))}
      </ToggleButtonGroup>
    </Box>
    {/* El tema (2026-12-24): monocromático o con un color por módulo. Cada uno tiene su clara y su oscura. */}
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.75 }}>
      <Typography variant="body2" sx={{ flex: 1, color: 'text.secondary' }}>
        Tema: {TEMAS.find((t) => t.id === tema)?.nombre}
      </Typography>
      <ToggleButtonGroup size="small" exclusive value={tema} aria-label="Tema" onChange={(_, t: Tema | null) => t && t !== tema && ponerTema(t)}>
        {TEMAS.map((t) => (
          <Tooltip key={t.id} title={t.nombre}>
            <ToggleButton value={t.id} aria-label={t.nombre} sx={{ px: 1, py: 0.5 }}>{ICONO_TEMA[t.id]}</ToggleButton>
          </Tooltip>
        ))}
      </ToggleButtonGroup>
    </Box>
    </>
  )
}
