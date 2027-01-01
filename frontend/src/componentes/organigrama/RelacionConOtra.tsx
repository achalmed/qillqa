/* Qué une a la entidad del organigrama con otra (2026-12-25): lo que dice cada norma, con su artículo. */
import Box from '@mui/material/Box'
import type { OtraEntidad } from './vistas'

const AVISO: Record<string, string> = { inferido: 'Deducida de lo que dice la norma', por_verificar: 'Por verificar' }

export default function RelacionConOtra({ otra }: { otra: OtraEntidad }) {
  return (
    <Box sx={{ pb: 1.5, fontSize: 13 }}>
      <Box sx={{ fontWeight: 600, pb: 0.25 }}>{otra.titulo}</Box>
      {otra.relaciones.length === 0 && <Box sx={{ color: 'text.secondary' }}>Así está en el Directorio. Ninguna norma cargada lo cita todavía.</Box>}
      {otra.relaciones.map((r, i) => (
        <Box key={i} sx={{ py: 0.75, borderTop: i ? '1px solid' : 0, borderColor: 'divider', overflowWrap: 'anywhere' }}>
          {r.organo && <Box sx={{ fontWeight: 500 }}>{r.organo}</Box>}
          {r.dice || r.condicion}
          <Box sx={{ fontSize: 12, color: 'text.secondary' }}>{[r.cita, AVISO[r.calidad]].filter(Boolean).join(' · ')}</Box>
        </Box>
      ))}
    </Box>
  )
}
