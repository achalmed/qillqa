/**
 * LA MARCA DE UNA FASE: la forma dice lo mismo que el color (reloj, reloj por acabarse, alto, interrogación, visto), para
 * leerla sin distinguirlos.
 */
import Box from '@mui/material/Box'
import { PALETA } from '../../../paleta'
import { NOMBRE_FASE, type Fase } from './vigencia'

const color = (f: Fase) => ({ vencido: PALETA.error, por_vencer: PALETA.aviso, por_revisar: PALETA.aviso, al_dia: PALETA.exito } as Partial<Record<Fase, string>>)[f] ?? PALETA.apagado

export function MarcaFase({ fase, tamano = 18, sobreTinta }: { fase: Fase; tamano?: number; sobreTinta?: boolean }) {
  const c = sobreTinta ? 'currentColor' : color(fase)
  const dentro = sobreTinta ? 'var(--marca-fondo, #1D1D1F)' : PALETA.superficie
  const linea = { fill: 'none', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' } as const
  return (
    <Box component="svg" viewBox="0 0 18 18" role="img" aria-label={NOMBRE_FASE[fase]} sx={{ width: tamano, height: tamano, display: 'block', flexShrink: 0 }}>
      {fase === 'vencido' && <><circle cx="9" cy="9" r="8" fill={c} /><path d="M9 4.8v4.8M9 12.9v.1" stroke={dentro} {...linea} strokeWidth={2} /></>}
      {fase === 'por_vencer' && <><circle cx="9" cy="9" r="7" stroke={c} {...linea} /><path d="M9 9V2A7 7 0 1 1 2 9Z" fill={c} /></>}
      {fase === 'por_revisar' && <><circle cx="9" cy="9" r="7" stroke={c} {...linea} /><path d="M9 5v4.2l2.7 1.7" stroke={c} {...linea} /></>}
      {fase === 'sin_fecha' && <><circle cx="9" cy="9" r="7" stroke={c} {...linea} /><path d="M7.1 7.2a1.95 1.95 0 1 1 2.8 1.8c-.6.3-.9.6-.9 1.2M9 12.6v.1" stroke={c} {...linea} /></>}
      {fase === 'falta' && <circle cx="9" cy="9" r="7" stroke={c} {...linea} strokeDasharray="2.4 3.1" />}
      {fase === 'al_dia' && <><circle cx="9" cy="9" r="7" stroke={c} {...linea} /><path d="M5.8 9.2 8 11.3l4.2-4.6" stroke={c} {...linea} /></>}
      {fase === 'reemplazado' && <path d="M5 9h8" stroke={c} {...linea} />}
    </Box>
  )
}
