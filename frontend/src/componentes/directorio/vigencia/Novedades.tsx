/**
 * LO QUE HAY POR REVISAR: normas de El Peruano, cambios en la página de funcionarios de gob.pe y las oficinas que un documento
 * recibido nombra y el organigrama no tiene igual (2026-12-31). Nada de esto se escribió en las fichas: cada uno se lleva al cargador de siempre, donde se ve qué cambia antes de guardar, o se descarta.
 */
import { useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Link from '@mui/material/Link'
import { api } from '../../../api'
import { esAdmin } from '../../../navegacion'
import { fechaLegible } from '../../../directorio'
import DosVias from '../DosVias'
import type { AccionesDeVigencia, EntidadBreve } from './AccionesDeDato'
import { fraseDeOrgano, promptDe, type Novedad } from './vigencia'

export function ListaNovedades({ novedades, entidadDe, accionesDe, alCambio, alAvisar, conEntidad, tope = 40 }: {
  novedades: Novedad[]
  entidadDe: (id: number) => EntidadBreve | undefined
  accionesDe: (id: number) => AccionesDeVigencia
  alCambio: () => void
  alAvisar?: AccionesDeVigencia['alAvisar']
  conEntidad?: boolean
  tope?: number
}) {
  const admin = esAdmin()
  const [cuantas, setCuantas] = useState(tope)
  const resolver = async (n: Novedad, estado: 'atendido' | 'descartado') => {
    try {
      await api(`/api/directorio/conocimiento/novedades/${n.id}`, { method: 'PUT', body: JSON.stringify({ estado }) })
      alCambio()
    } catch (e) { alAvisar?.('error', e instanceof Error ? e.message : 'No se pudo guardar.') }
  }
  return (
    <Box>
      {novedades.slice(0, cuantas).map((n, k) => {
        const i = entidadDe(n.institucion_id)
        const a = accionesDe(n.institucion_id)
        const deGobpe = n.origen === 'gobpe'
        const o = n.organo
        const listo = () => void resolver(n, 'atendido')
        return (
          <Box key={n.id} sx={{ py: 1, borderTop: k ? '1px solid' : 'none', borderColor: 'divider', display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr auto' }, columnGap: 2, rowGap: 0.25, alignItems: 'center' }}>
            <Box sx={{ minWidth: 0 }}>
              <Box sx={{ fontSize: 13, color: 'text.secondary' }}>
                {conEntidad && <Box component="span" sx={{ color: 'text.primary', fontWeight: 600 }}>{i?.siglas || i?.nombre} · </Box>}
                {o ? o.fuente || 'Documento recibido' : deGobpe ? 'gob.pe' : 'El Peruano'}{n.fecha && !o ? `, ${fechaLegible(n.fecha)}` : ''}
              </Box>
              {o ? (
                <>
                  <Box sx={{ fontSize: 14, lineHeight: 1.4, overflowWrap: 'anywhere' }}>{o.nombre}</Box>
                  <Box sx={{ fontSize: 13, lineHeight: 1.4, color: 'text.secondary' }}>{fraseDeOrgano(o)}</Box>
                </>
              ) : <Link href={n.url} target="_blank" rel="noopener" underline="hover" sx={{ fontSize: 14, lineHeight: 1.4, color: 'text.primary', overflowWrap: 'anywhere' }}>{n.titulo}</Link>}
            </Box>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', ml: { xs: -0.5, md: 0 } }}>
              {deGobpe && a.alCompletarConIa && <Button size="small" onClick={() => a.alCompletarConIa!('funcionarios', n.pegado, listo)}>Revisar y cargar</Button>}
              {o && admin && a.alRevisarOrgano && o.que !== 'lugar' && <Button size="small" onClick={() => a.alRevisarOrgano!(o, 'nueva', listo)}>Agregar</Button>}
              {o && admin && a.alRevisarOrgano && o.organo_id && <Button size="small" onClick={() => a.alRevisarOrgano!(o, 'la_que_esta', listo)}>{o.que === 'lugar' ? 'Actualizar' : 'Actualizar la que está'}</Button>}
              {o && admin && a.alCargar && <Button size="small" onClick={() => a.alCargar!('rof')}>Con el prompt</Button>}
              {!deGobpe && n.asunto === 'funcionarios' && <DosVias texto="Actualizar" rotulo={`Actualizar los funcionarios de ${i?.nombre ?? ''}`} alFormulario={a.alAgregarPersona} alIa={a.alCompletarConIa && (() => a.alCompletarConIa!('funcionarios'))} />}
              {!deGobpe && !o && n.asunto !== 'funcionarios' && admin && a.alCargar && <Button size="small" onClick={() => a.alCargar!(promptDe(n.asunto))}>Cargar</Button>}
              {admin && !o && <Button size="small" onClick={listo}>Ya está</Button>}
              {admin && <Button size="small" color="inherit" onClick={() => void resolver(n, 'descartado')} sx={{ color: 'text.secondary' }}>Descartar</Button>}
            </Box>
          </Box>
        )
      })}
      {novedades.length > cuantas && <Button size="small" onClick={() => setCuantas((c) => c + 40)}>Ver más ({novedades.length - cuantas})</Button>}
    </Box>
  )
}
