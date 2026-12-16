/**
 * LA PANTALLA DE UN AVISO (2026-12-14, Edison: «implemente nuestra página de 404… y otros similares»). Una sola forma
 * para cuando no hay pantalla que mostrar: la página que no existe, la que falló al pintarse y el módulo apagado.
 * La hoja de Qillqa (la del arranque) con una seña dentro, el título, una explicación breve, UNA acción rellena y, si
 * hace falta, algo más debajo (los destinos parecidos, el detalle para reportar).
 *
 * No depende del enrutador ni de la API: la usa también la red de errores (LimitePantalla), que no puede fallar.
 */
import type { ReactNode } from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import { ESCALA, PESO } from '../diseno'
import { PALETA } from '../paleta'

/** La hoja de la marca. `punteada`: la que falta (contorno a trazos, renglones tenues). Dentro, la seña (un «404», un «!»). */
export function Hoja({ sena, punteada = false, tamano = 112 }: { sena?: string; punteada?: boolean; tamano?: number }) {
  return (
    <svg viewBox="132 100 248 312" width={tamano * 0.8} height={tamano} aria-hidden="true" style={{ display: 'block' }}>
      <path d="M160 108h140l72 72v204a20 20 0 0 1-20 20H160a20 20 0 0 1-20-20V128a20 20 0 0 1 20-20z" fill={PALETA.superficie}
        stroke={PALETA.bordeFuerte} strokeWidth="6" strokeLinejoin="round" strokeDasharray={punteada ? '16 12' : undefined} strokeLinecap="round" />
      {!punteada && <path d="M300 108v52a20 20 0 0 0 20 20h52z" fill={PALETA.borde} />}
      {sena ? (
        <text x="256" y={sena.length > 1 ? 292 : 310} textAnchor="middle" fill={PALETA.texto} fontWeight="700"
          fontSize={sena.length > 1 ? 76 : 120} style={{ fontVariantNumeric: 'tabular-nums', letterSpacing: sena.length > 1 ? -2 : 0 }}>{sena}</text>
      ) : (
        <rect x="188" y="222" width="136" height="24" rx="12" fill={PALETA.texto} />
      )}
      <rect x="188" y="326" width="136" height="14" rx="7" fill={PALETA.texto} opacity="0.2" />
      <rect x="188" y="356" width="92" height="14" rx="7" fill={PALETA.texto} opacity="0.2" />
    </svg>
  )
}

export default function PantallaAviso({ ilustracion, titulo, texto, acciones, children, pantalla = false, alerta = false }: {
  /** Lo que va arriba: la <Hoja> con su seña, o el icono de un módulo. */
  ilustracion: ReactNode
  titulo: string
  texto: ReactNode
  /** Los botones: uno relleno (lo que casi siempre se quiere) y, si acaso, otro de texto. */
  acciones: ReactNode
  /** Debajo de los botones: una lista de destinos, el detalle de un error. */
  children?: ReactNode
  /** Ocupa toda la ventana (sin marco alrededor). */
  pantalla?: boolean
  /** Es un error: se anuncia a los lectores de pantalla. */
  alerta?: boolean
}) {
  return (
    <Box role={alerta ? 'alert' : undefined}
      sx={{ display: 'flex', justifyContent: 'center', alignItems: pantalla ? 'center' : 'flex-start', px: 2, py: { xs: 5, sm: 9 },
        ...(pantalla && { minHeight: '100dvh', bgcolor: 'background.default' }) }}>
      <Box sx={{ width: '100%', maxWidth: 440, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
        {ilustracion}
        <Typography component="h1" sx={{ fontSize: ESCALA.grande, fontWeight: PESO.titulo, letterSpacing: -0.4, lineHeight: 1.2, mt: 3 }}>{titulo}</Typography>
        <Typography component="div" sx={{ fontSize: ESCALA.base, color: 'text.secondary', mt: 1, maxWidth: 380, overflowWrap: 'anywhere' }}>{texto}</Typography>
        <Box sx={{ display: 'flex', gap: 1, justifyContent: 'center', flexWrap: 'wrap', mt: 3 }}>{acciones}</Box>
        {children && <Box sx={{ width: '100%', mt: 4, textAlign: 'left' }}>{children}</Box>}
      </Box>
    </Box>
  )
}

/** El rótulo de lo que va debajo («Quizá buscaba», «Para reportarlo»). */
export function RotuloAviso({ children }: { children: ReactNode }) {
  return <Typography sx={{ fontSize: ESCALA.pequeno, fontWeight: PESO.destacado, color: 'text.secondary', mb: 0.75, px: 0.5 }}>{children}</Typography>
}
