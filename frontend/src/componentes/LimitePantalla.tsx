/**
 * LA RED DE UNA PANTALLA (2026-11-13; Edison, desde el celular: «entré a Ficha de caso, seleccioné una ficha y se puso en
 * blanco y no cargó nada»). Un error al pintar una pantalla desmontaba la aplicación entera y quedaba la hoja vacía, sin
 * menú ni forma de volver. Con esta red, el error se queda en la pantalla que lo tuvo: se ve un aviso breve con «Volver» y
 * «Recargar», y al ir a otra dirección (otra ficha, otra pestaña) la pantalla se intenta pintar de nuevo.
 *
 *   <LimitePantalla ruta={pathname + search}>…las rutas…</LimitePantalla>
 */
import { Component, type ErrorInfo, type ReactNode } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'

interface Props { ruta: string; children: ReactNode }
interface Estado { error: Error | null }

export default class LimitePantalla extends Component<Props, Estado> {
  state: Estado = { error: null }

  static getDerivedStateFromError(error: Error): Estado {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('La pantalla no se pudo mostrar:', error, info.componentStack)
  }

  // Otra dirección: la pantalla vuelve a intentarlo (sin volver a montar la página en cada cambio de la dirección).
  componentDidUpdate(previas: Props) {
    if (this.state.error && previas.ruta !== this.props.ruta) this.setState({ error: null })
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <Box role="alert" sx={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', p: 3, bgcolor: 'background.default' }}>
        <Box sx={{ maxWidth: 360, textAlign: 'center' }}>
          <Typography variant="h6" sx={{ mb: 1 }}>Esta pantalla no se pudo mostrar</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
            Lo demás de Qillqa sigue bien. Vuelva a la pantalla anterior o recargue.
          </Typography>
          <Box sx={{ display: 'flex', gap: 1, justifyContent: 'center' }}>
            <Button variant="outlined" onClick={() => window.history.back()}>Volver</Button>
            <Button variant="contained" disableElevation onClick={() => window.location.reload()}>Recargar</Button>
          </Box>
        </Box>
      </Box>
    )
  }
}
