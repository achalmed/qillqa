/**
 * LAS DOS MARCAS DEL AVANCE: el anillo de una entidad (un tramo por aspecto) y el punto de un aspecto. Las dos dicen el
 * estado con la forma además del color (lleno, por la mitad, vacío), para leerlas sin distinguir el verde.
 */
import Box from '@mui/material/Box'
import Tooltip from '@mui/material/Tooltip'
import { PALETA } from '../../../paleta'
import { arco, NOMBRE_ESTADO, resumenDe, type Aspecto, type AvanceDeEntidad, type Estado } from './avance'

const color = (e: Estado) => (e === 'listo' ? PALETA.exito : PALETA.doradoLinea)

/** `sobreTinta`: la fila elegida va en tinta, y ahí manda el color del texto. */
export function Anillo({ e, aspectos, tamano = 24, sobreTinta }: { e: AvanceDeEntidad; aspectos: Aspecto[]; tamano?: number; sobreTinta?: boolean }) {
  const suyos = aspectos.filter((a) => e.aspectos[a.clave] && e.aspectos[a.clave].estado !== 'no_corresponde')
  const riel = sobreTinta ? 'currentColor' : PALETA.bordeFuerte
  return (
    <Box component="svg" viewBox="0 0 24 24" aria-hidden sx={{ width: tamano, height: tamano, display: 'block', flexShrink: 0, fill: 'none', strokeWidth: 3.2 }}>
      {suyos.map((a, k) => {
        const s = e.aspectos[a.clave].estado
        return (
          <g key={a.clave}>
            {s !== 'listo' && <path d={arco(k, suyos.length, 1, 10, 12)} stroke={riel} opacity={sobreTinta ? 0.3 : 0.75} />}
            {s !== 'falta' && <path d={arco(k, suyos.length, s === 'listo' ? 1 : 0.5, 10, 12)} stroke={sobreTinta ? 'currentColor' : color(s)} />}
          </g>
        )
      })}
    </Box>
  )
}

export function Punto({ estado, tamano = 16 }: { estado: Estado; tamano?: number }) {
  return (
    <Box component="svg" viewBox="0 0 16 16" role="img" aria-label={NOMBRE_ESTADO[estado]} sx={{ width: tamano, height: tamano, display: 'block', flexShrink: 0 }}>
      {estado === 'no_corresponde' ? <path d="M4.5 8h7" stroke={PALETA.apagado} strokeWidth="1.6" strokeLinecap="round" /> : (
        <>
          <circle cx="8" cy="8" r="6" fill={estado === 'listo' ? PALETA.exito : 'none'} stroke={estado === 'listo' ? PALETA.exito : estado === 'a_medias' ? PALETA.doradoLinea : PALETA.apagado} strokeWidth="1.6" />
          {estado === 'a_medias' && <path d="M8 2 A6 6 0 0 0 8 14 Z" fill={PALETA.doradoLinea} />}
          {estado === 'listo' && <path d="M5.2 8.2 7.2 10.1 10.9 6.1" fill="none" stroke={PALETA.superficie} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />}
        </>
      )}
    </Box>
  )
}

/** Al pasar por el anillo: todos sus aspectos, cada uno con lo que hay. */
export function ConDetalle({ e, aspectos, children }: { e: AvanceDeEntidad; aspectos: Aspecto[]; children: React.ReactElement }) {
  return (
    <Tooltip placement="right" enterDelay={250} slotProps={{ tooltip: { sx: { bgcolor: 'background.paper', color: 'text.primary', border: '1px solid', borderColor: 'divider', boxShadow: PALETA.sombraFlotante, p: 1.5, maxWidth: 340, borderRadius: '12px' } } }}
      title={
        <Box sx={{ display: 'grid', gap: 0.75, fontSize: 13, fontWeight: 400 }}>
          <Box sx={{ fontWeight: 600 }}>{resumenDe(e, aspectos).titulo}</Box>
          {aspectos.map((a) => (
            <Box key={a.clave} sx={{ display: 'grid', gridTemplateColumns: '16px 88px 1fr', gap: 1, alignItems: 'start', lineHeight: 1.35 }}>
              <Punto estado={e.aspectos[a.clave].estado} />
              <Box>{a.nombre}</Box>
              <Box sx={{ color: 'text.secondary' }}>{e.aspectos[a.clave].a_mano ? e.aspectos[a.clave].nota || NOMBRE_ESTADO[e.aspectos[a.clave].estado] : e.aspectos[a.clave].detalle}</Box>
            </Box>
          ))}
        </Box>
      }>
      {children}
    </Tooltip>
  )
}

/** Qué quiere decir cada marca, en una línea. */
export function Leyenda({ conNoCorresponde = true }: { conNoCorresponde?: boolean }) {
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 2, rowGap: 0.5, fontSize: 12, color: 'text.secondary' }}>
      {(['listo', 'a_medias', 'falta', ...(conNoCorresponde ? ['no_corresponde'] : [])] as Estado[]).map((s) => (
        <Box key={s} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}><Punto estado={s} tamano={14} />{NOMBRE_ESTADO[s]}</Box>
      ))}
    </Box>
  )
}
