/**
 * LA RED DE UNA PANTALLA (2026-11-13; Edison, desde el celular: «entré a Ficha de caso, seleccioné una ficha y se puso en
 * blanco y no cargó nada»). Un error al pintar una pantalla desmontaba la aplicación entera y quedaba la hoja vacía, sin
 * menú ni forma de volver. Con esta red, el error se queda en la pantalla que lo tuvo: se ve un aviso breve con «Volver» y
 * «Recargar», y al ir a otra dirección (otra ficha, otra pestaña) la pantalla se intenta pintar de nuevo.
 * Desde el 2026-12-14 con la forma común de los avisos (PantallaAviso) y «Copiar el detalle», para reportarlo.
 *
 *   <LimitePantalla ruta={pathname + search}>…las rutas…</LimitePantalla>
 */
import { Component, type ErrorInfo, type ReactNode } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { QILLQA, versionConCommit } from '../acercaDe'
import { ESCALA, RADIO } from '../diseno'
import PantallaAviso, { Hoja, RotuloAviso } from './PantallaAviso'

interface Props { ruta: string; children: ReactNode }
interface Estado { error: Error | null; copiado: boolean }

/** Lo que se copia para reportar: qué falló, dónde y con qué versión. Sin contenido de ningún documento. */
export function detalleDeError(error: Error, ruta: string, ahora = new Date()): string {
  const c = QILLQA.construccion
  return [
    `Qillqa ${versionConCommit(c.version, c.commit)}`,
    `Pantalla: ${ruta}`,
    `Cuándo: ${ahora.toLocaleString('es-PE')}`,
    `Error: ${error.name}: ${error.message}`,
    `Navegador: ${globalThis.navigator?.userAgent ?? ''}`,
  ].join('\n')
}

export default class LimitePantalla extends Component<Props, Estado> {
  state: Estado = { error: null, copiado: false }

  static getDerivedStateFromError(error: Error): Partial<Estado> {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('La pantalla no se pudo mostrar:', error, info.componentStack)
  }

  // Otra dirección: la pantalla vuelve a intentarlo (sin volver a montar la página en cada cambio de la dirección).
  componentDidUpdate(previas: Props) {
    if (this.state.error && previas.ruta !== this.props.ruta) this.setState({ error: null, copiado: false })
  }

  copiar = async () => {
    if (!this.state.error) return
    try {
      await navigator.clipboard.writeText(detalleDeError(this.state.error, this.props.ruta))
      this.setState({ copiado: true })
    } catch {
      /* sin permiso para copiar: el detalle sigue a la vista */
    }
  }

  render() {
    const { error, copiado } = this.state
    if (!error) return this.props.children
    return (
      <PantallaAviso pantalla alerta
        ilustracion={<Hoja sena="!" />}
        titulo="Esta pantalla no se pudo mostrar"
        texto="Lo demás de Qillqa sigue bien y lo guardado no se perdió. Recargue; si vuelve a pasar, copie el detalle y avísenos."
        acciones={(
          <>
            <Button variant="contained" disableElevation onClick={() => window.location.reload()}>Recargar</Button>
            <Button onClick={() => window.history.back()}>Volver</Button>
          </>
        )}
      >
        <RotuloAviso>Para reportarlo</RotuloAviso>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, border: '1px solid', borderColor: 'divider', borderRadius: `${RADIO.tarjeta}px`, bgcolor: 'background.paper', px: 1.5, py: 1.25 }}>
          <Typography sx={{ flex: 1, minWidth: 0, fontSize: ESCALA.nota, color: 'text.secondary', fontFamily: 'ui-monospace, monospace', overflowWrap: 'anywhere' }}>
            {error.name}: {error.message.slice(0, 160)}
          </Typography>
          <Button size="small" variant="outlined" onClick={() => void this.copiar()} sx={{ flexShrink: 0 }}>{copiado ? 'Copiado' : 'Copiar'}</Button>
        </Box>
      </PantallaAviso>
    )
  }
}
