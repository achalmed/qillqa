/**
 * Estilos compartidos del Directorio (2026-10-28, Edison: «las listas de autocompletado casi se combinan con la
 * ventana; es difícil diferenciarlas»): la hoja de sugerencias y los menús desplegables flotan con borde fino y sombra
 * propia, separados del campo, para que no se confundan con el fondo blanco del formulario.
 */
import type { SxProps, Theme } from '@mui/material/styles'

export const PAPEL_LISTA: SxProps<Theme> = {
  mt: 0.75,
  border: '1px solid',
  borderColor: 'divider',
  borderRadius: 2,
  boxShadow: '0 12px 32px rgba(0, 0, 0, 0.16), 0 2px 6px rgba(0, 0, 0, 0.06)',
}

/** Para un `TextField select` (MUI 5: el menú lleva su papel en `MenuProps.PaperProps`). */
export const MENU_LISTA = { PaperProps: { sx: { ...PAPEL_LISTA, maxHeight: 360 } } }

/** El título discreto de un grupo de campos (Persona, Contacto, Institución…). */
export const TITULO_GRUPO: SxProps<Theme> = { fontSize: 13, fontWeight: 600, color: 'text.secondary', letterSpacing: 0.2 }
