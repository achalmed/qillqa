// Próximas fechas del Inicio (2026-10-08, Edison: «feriados del Perú y aniversarios de distritos…
// sutiles pero informativos, que no ocupen mucho espacio ni quiten protagonismo a la agenda»): los
// feriados y días no laborables de los próximos 30 días, las fechas cívicas de los próximos 7 y los
// aniversarios de creación de distritos de los próximos 15.
// Desde el 2026-11-09 es una lista de una línea por fecha en la columna lateral del Inicio (en pantalla
// ancha, pegada bajo la barra al desplazar); en el celular y la tableta baja al final de la página. Antes
// era una franja sobre los módulos que los empujaba hacia abajo.
// Desde el 2026-11-14 es la última tarjeta de la columna lateral (bajo la Agenda, Mis tareas y la Mesa de Partes: lo de
// hoy arriba). Desde el 2026-12-24 usa la tarjeta lateral de Tiqsi (`lateral.tsx`), la misma de PanelHoy (Minka) y
// ResumenRecibidos (Punku): la fecha en un sello (el feriado, en rojo; varias del mismo día lo comparten), el nombre y
// debajo, tenue, el día de la semana y el detalle (la provincia y los años del aniversario, antes solo al pasar).
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { FilaLateral, MasLateral, Sello, TarjetaLateral } from '@qillqa/tiqsi'
import { api } from '../api'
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
            texto: `Aniversario de ${d.distrito}`,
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
  const visibles = fechas.slice(0, MAX)
  return (
    <TarjetaLateral titulo="Próximas fechas" n={fechas.length} alAbrir={() => navegar('/directorio?pestana=distritos&orden=proximo')} ruta="/directorio?pestana=distritos&orden=proximo">
      {visibles.map((f, i) => {
        const d = desdeIso(f.fecha)
        return (
          // Varias fechas del mismo día comparten sello: se escribe una vez y las demás quedan debajo, alineadas.
          <FilaLateral key={`${f.fecha}-${f.texto}`} alPulsar={() => navegar(f.ir)} ruta={f.ir} titulo={`${f.texto} · ${f.detalle} · ${fechaCorta(f.fecha)}`}
            sello={<Sello arriba={String(d.getDate())} abajo={MESES_CORTOS[d.getMonth()]} alerta={f.clase === 'feriado'} repetido={i > 0 && visibles[i - 1].fecha === f.fecha} />}
            texto={f.texto} unaLinea
            detalle={i > 0 && visibles[i - 1].fecha === f.fecha ? f.detalle : `${DIAS_CORTOS[diaSemana(d)]} · ${f.detalle}`} />
        )
      })}
      {fechas.length > MAX && <MasLateral texto={`${fechas.length - MAX} más`} alPulsar={() => navegar('/directorio?pestana=distritos&orden=proximo')} />}
    </TarjetaLateral>
  )
}
