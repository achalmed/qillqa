// Próximas fechas del Inicio (2026-10-08, Edison: «feriados del Perú y aniversarios de distritos…
// sutiles pero informativos, que no ocupen mucho espacio ni quiten protagonismo a la agenda»): los
// feriados y días no laborables de los próximos 30 días, las fechas cívicas de los próximos 7 y los
// aniversarios de creación de distritos de los próximos 15.
// Desde el 2026-11-09 es una lista de una línea por fecha en la columna lateral del Inicio (en pantalla
// ancha, pegada bajo la barra al desplazar); en el celular y la tableta baja al final de la página. Antes
// era una franja sobre los módulos que los empujaba hacia abajo.
// Desde el 2026-11-14 es la última tarjeta de la columna lateral (bajo la Agenda, Mis tareas y la Mesa de Partes: lo de
// hoy arriba) y habla su gramática común (PanelHoy de Minka, ResumenRecibidos de Punku): encabezado de 44 px con ícono de
// 20, título de 14 en 600 y la cifra a la derecha; filas de una línea con la fecha en una columna fija de 76 px. Sin
// íconos por fila: el feriado lleva su fecha en rojo, el aniversario se lee en el texto y el detalle sale al pasar.
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { Box, ButtonBase, Typography } from '@mui/material'
import Tooltip from '@mui/material/Tooltip'
import CalendarMonthOutlinedIcon from '@mui/icons-material/CalendarMonthOutlined'
import { api } from '../api'
import { PALETA } from '../paleta'
import type { Distrito } from './Distritos'
import { isoDia, sumarDias, DIAS_CORTOS, MESES_CORTOS, desdeIso, diaSemana } from '@qillqa/minka/publico'
import type { Feriado } from '@qillqa/minka/publico'

interface Fecha {
  fecha: string
  texto: string
  detalle: string
  clase: 'feriado' | 'civica' | 'aniversario'
  ir: string
}

const fechaCorta = (iso: string) => {
  const d = desdeIso(iso)
  return `${DIAS_CORTOS[diaSemana(d)]} ${d.getDate()} ${MESES_CORTOS[d.getMonth()]}`
}

export default function FechasProximas() {
  const navegar = useNavigate()
  const [fechas, setFechas] = useState<Fecha[] | null>(null)
  useEffect(() => {
    const hoy = new Date()
    const desde = isoDia(hoy)
    const hasta = isoDia(sumarDias(hoy, 30))
    const civicasHasta = isoDia(sumarDias(hoy, 7))
    Promise.all([
      api<Feriado[]>(`/api/agenda/feriados?desde=${desde}&hasta=${hasta}`).catch(() => [] as Feriado[]),
      api<Distrito[]>('/api/territorio/aniversarios?dias=15').catch(() => [] as Distrito[]),
    ]).then(([fs, ds]) => {
      const lista: Fecha[] = [
        ...fs
          .filter((f) => f.tipo !== 'civica' || f.fecha <= civicasHasta)
          .map((f): Fecha => ({
            fecha: f.fecha,
            texto: f.nombre,
            detalle: f.tipo === 'feriado' ? 'Feriado' : f.tipo === 'no_laborable' ? 'Día no laborable' : 'Fecha cívica',
            clase: f.tipo === 'civica' ? 'civica' : 'feriado',
            ir: `/agenda?vista=semana&fecha=${f.fecha}`,
          })),
        ...ds
          .filter((d) => d.fecha_aniversario)
          .map((d): Fecha => ({
            fecha: d.fecha_aniversario!,
            texto: `Aniv. de ${d.distrito}`,
            detalle: `${d.provincia}${d.anios ? ` · ${d.anios} años de su creación` : ''}${d.norma ? ` · ${d.norma}` : ''}`,
            clase: 'aniversario',
            // A la fecha en Distritos, con la propuesta de su moción de saludo (2026-10-27).
            ir: `/directorio?pestana=distritos&orden=proximo&fecha=${d.fecha_aniversario!.slice(5, 10)}`,
          })),
      ].sort((a, b) => a.fecha.localeCompare(b.fecha))
      setFechas(lista)
    })
  }, [])

  if (!fechas?.length) return null
  const MAX = 8
  // Las medidas de la columna lateral (iguales en las cuatro tarjetas).
  const unaLinea = { minWidth: 0, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const
  const altoFila = { minHeight: 36, '@media (pointer: coarse)': { minHeight: 44 } }
  return (
    <Box component="section" aria-label="Próximas fechas"
      sx={{ border: '1px solid', borderColor: PALETA.borde, borderRadius: '10px', bgcolor: 'background.paper', overflow: 'hidden', pb: 0.5 }}>
      <Box component="h3" sx={{ m: 0, display: 'flex', alignItems: 'center', gap: 1, px: 2, minHeight: 44 }}>
        <CalendarMonthOutlinedIcon sx={{ fontSize: 20, color: 'text.secondary' }} />
        <Typography component="span" sx={{ ...unaLinea, fontSize: 14, fontWeight: 600 }}>Próximas fechas</Typography>
        <Typography component="span" sx={{ fontSize: 12, color: 'text.secondary', fontVariantNumeric: 'tabular-nums', minWidth: 20, textAlign: 'right' }}>{fechas.length}</Typography>
        {/* El hueco del «›» de las otras tarjetas: la cifra queda en la misma vertical. */}
        <Box component="span" aria-hidden sx={{ width: 20, flexShrink: 0 }} />
      </Box>
      {fechas.slice(0, MAX).map((f) => (
        <Tooltip key={`${f.fecha}-${f.texto}`} title={`${f.detalle} · ${fechaCorta(f.fecha)}`} placement="left">
          <ButtonBase onClick={() => navegar(f.ir)}
            sx={{ display: 'flex', width: '100%', alignItems: 'center', justifyContent: 'flex-start', textAlign: 'left', gap: 1.5, px: 2, py: 0.5, ...altoFila, '&:hover': { bgcolor: 'action.hover' } }}>
            <Box component="span" sx={{ width: 76, flexShrink: 0, fontSize: 13, fontWeight: 600, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', color: f.clase === 'feriado' ? PALETA.error : 'text.primary' }}>
              {fechaCorta(f.fecha)}
            </Box>
            <Box component="span" sx={{ ...unaLinea, fontSize: 14, color: 'text.primary' }}>{f.texto}</Box>
          </ButtonBase>
        </Tooltip>
      ))}
      {fechas.length > MAX && (
        <ButtonBase onClick={() => navegar('/directorio?pestana=distritos&orden=proximo')}
          sx={{ display: 'flex', width: '100%', justifyContent: 'flex-start', px: 2, ...altoFila, fontSize: 13, fontWeight: 600, color: 'primary.main', '&:hover': { textDecoration: 'underline' } }}>
          {fechas.length - MAX} más
        </ButtonBase>
      )}
    </Box>
  )
}
