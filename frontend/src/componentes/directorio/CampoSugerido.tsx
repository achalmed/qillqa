/**
 * Un campo de texto que SUGIERE mientras se escribe lo que ya está en la base (2026-10-27, Edison: «que me recomienden
 * a medida que escribo y autocompleten datos que ya están en la base de datos»): cargos, carreras, áreas, oficinas,
 * centros poblados, direcciones, sectores… Se puede escribir otra cosa; nada se impone.
 */
import Autocomplete from '@mui/material/Autocomplete'
import InputAdornment from '@mui/material/InputAdornment'
import TextField from '@mui/material/TextField'
import { PAPEL_LISTA } from './estilos'

export default function CampoSugerido({ label, valor, alCambiar, opciones, placeholder, ayuda, icono, maxLength = 200, disabled, error, mayusculas, alElegir }: {
  label: string
  valor: string
  alCambiar: (v: string) => void
  /** Lo ya escrito en otras fichas. */
  opciones: string[]
  placeholder?: string
  ayuda?: string
  icono?: React.ReactNode
  maxLength?: number
  disabled?: boolean
  error?: boolean
  mayusculas?: boolean
  /** Al elegir una de las opciones (no al escribir): para completar otros datos que van con ella. */
  alElegir?: (v: string) => void
}) {
  return (
    <Autocomplete
      freeSolo
      disabled={disabled}
      options={opciones}
      slotProps={{ paper: { sx: PAPEL_LISTA } }}
      value={valor}
      onInputChange={(_, v) => alCambiar(v)}
      onChange={(_, v) => { if (typeof v === 'string' && v) alElegir?.(v) }}
      renderInput={(params) => (
        <TextField {...params} label={label} placeholder={placeholder} helperText={ayuda} error={error}
          InputProps={{ ...params.InputProps, startAdornment: icono ? <><InputAdornment position="start" sx={{ color: 'text.secondary', '& svg': { fontSize: 20 } }}>{icono}</InputAdornment>{params.InputProps.startAdornment}</> : params.InputProps.startAdornment }}
          inputProps={{ ...params.inputProps, maxLength, style: mayusculas ? { textTransform: 'uppercase' } : undefined }} />
      )}
    />
  )
}
