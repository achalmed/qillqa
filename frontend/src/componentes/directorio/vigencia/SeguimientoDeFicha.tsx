/**
 * QUÉ TAN AL DÍA ESTÁ UNA ENTIDAD, en su ficha: una línea que se abre en cada dato con su fase. Tocar un dato enseña sus
 * fechas, cada cuánto se mira y por qué le toca a esta entidad. Lo publicado que nadie ha revisado va arriba.
 */
import { useCallback, useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Collapse from '@mui/material/Collapse'
import LinearProgress from '@mui/material/LinearProgress'
import Link from '@mui/material/Link'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import { api } from '../../../api'
import { esAdmin } from '../../../navegacion'
import { fechaLegible, type Institucion } from '../../../directorio'
import AccionesDeDato, { marcarDato, type AccionesDeVigencia } from './AccionesDeDato'
import { MarcaFase } from './MarcaFase'
import { ListaNovedades } from './Novedades'
import { cada, fraseDeCuenta, lineaDe, type Item, type Seguimiento, type VigenciaDeEntidad } from './vigencia'

const orden = ['vencido', 'por_vencer', 'por_revisar', 'sin_fecha', 'falta', 'al_dia', '']

function Detalle({ i }: { i: Item }) {
  const filas: [string, React.ReactNode][] = [
    ['Documento', i.titulo && (i.url ? <Link href={i.url} target="_blank" rel="noopener">{i.titulo}</Link> : i.titulo)],
    ['Se publicó', i.publicado && fechaLegible(i.publicado)],
    ['Rige', (i.desde || i.hasta) && `${i.desde ? `desde el ${fechaLegible(i.desde)}` : ''}${i.hasta ? `${i.desde ? ' ' : ''}hasta el ${fechaLegible(i.hasta)}${i.deducido ? ' (por el periodo de su título)' : ''}` : i.desde ? ', sin fecha de término' : ''}`],
    ['Comprobado', i.revisado && fechaLegible(i.revisado)],
    ['Se revisa', `${cada(i.cada_meses)}${i.toca && i.fase === 'al_dia' ? `; toca el ${fechaLegible(i.toca)}` : ''}`],
    ['Le toca', i.por_que],
    ['Nota', i.nota],
  ]
  return (
    <Box component="dl" sx={{ m: 0, pl: { xs: 0, sm: 3.5 }, pb: 1.25, display: 'grid', gridTemplateColumns: '92px 1fr', columnGap: 1, rowGap: 0.4, fontSize: 13, lineHeight: 1.45 }}>
      {filas.filter(([, v]) => v).map(([k, v]) => [
        <Box component="dt" key={k} sx={{ color: 'text.secondary' }}>{k}</Box>,
        <Box component="dd" key={`${k}v`} sx={{ m: 0, overflowWrap: 'anywhere' }}>{v}</Box>,
      ])}
    </Box>
  )
}

function Dato({ i, entidad, primera, acciones }: { i: Item; entidad: Institucion; primera: boolean; acciones: AccionesDeVigencia }) {
  const [abierto, setAbierto] = useState(false)
  return (
    <Box sx={{ borderTop: primera ? 'none' : '1px solid', borderColor: 'divider' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minHeight: 48 }}>
        <ButtonBase onClick={() => setAbierto((v) => !v)} aria-expanded={abierto} sx={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 1.25, justifyContent: 'flex-start', textAlign: 'left', py: 0.75, borderRadius: '8px' }}>
          {i.fase && <MarcaFase fase={i.fase} />}
          <Box sx={{ minWidth: 0 }}>
            <Box sx={{ fontSize: 14, lineHeight: 1.35 }}>{i.nombre}</Box>
            <Box sx={{ fontSize: 13, color: 'text.secondary', lineHeight: 1.35 }}>{lineaDe(i)}{i.a_mano ? ' · ajustado a mano' : ''}</Box>
          </Box>
        </ButtonBase>
        <AccionesDeDato entidad={entidad} dato={i} {...acciones} />
      </Box>
      <Collapse in={abierto} unmountOnExit><Detalle i={i} /></Collapse>
    </Box>
  )
}

export default function SeguimientoDeFicha({ inst, resumen, version, ...acciones }: { inst: Institucion; resumen: VigenciaDeEntidad; version: number } & AccionesDeVigencia) {
  const admin = esAdmin()
  const [abierto, setAbierto] = useState(false)
  const [s, setS] = useState<Seguimiento | null>(null)
  const [verPuede, setVerPuede] = useState(false)
  const [buscando, setBuscando] = useState(false)
  const { alAvisar, alCambio } = acciones
  const cargar = useCallback(() => {
    api<Seguimiento>(`/api/directorio/conocimiento/instituciones/${inst.id}/seguimiento`).then(setS).catch((e) => alAvisar?.('error', e instanceof Error ? e.message : 'No se pudo leer el seguimiento.'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inst.id])
  useEffect(() => { if (abierto) cargar() }, [abierto, cargar, version])
  const cambio = () => { cargar(); alCambio() }
  const buscar = async () => {
    setBuscando(true)
    try {
      const r = await api<{ publicados: number; nuevos: number; comprobados: number }>('/api/directorio/conocimiento/novedades/buscar', { method: 'POST', body: JSON.stringify({ institucion_id: inst.id }) })
      alAvisar?.('success', `gob.pe publica ${r.publicados} funcionarios: ${r.comprobados} siguen igual y ${r.nuevos} no están o cambiaron.`)
      cambio()
    } catch (e) { alAvisar?.('error', e instanceof Error ? e.message : 'No se pudo buscar en gob.pe.') } finally { setBuscando(false) }
  }
  const items = [...(s?.items ?? [])].sort((a, b) => orden.indexOf(a.fase) - orden.indexOf(b.fase))
  const suyos = items.filter((i) => i.cuenta || (i.fase && i.fase !== 'falta'))
  const otros = items.filter((i) => !suyos.includes(i))
  const suyas = { ...acciones, alCambio: cambio }
  return (
    <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: '16px', bgcolor: 'background.paper', mb: 1.5, overflow: 'hidden' }}>
      <ButtonBase onClick={() => setAbierto((v) => !v)} aria-expanded={abierto} sx={{ width: '100%', display: 'flex', alignItems: 'center', gap: 1.5, textAlign: 'left', px: { xs: 1.5, sm: 2 }, py: 1.25, '&:hover': { bgcolor: 'action.hover' } }}>
        <Box sx={{ width: 34, display: 'flex', justifyContent: 'center' }}>{resumen.fase && <MarcaFase fase={resumen.fase === 'falta' ? 'sin_fecha' : resumen.fase} tamano={26} />}</Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Box sx={{ fontSize: 14, fontWeight: 600 }}>Vigencia de los datos</Box>
          <Box sx={{ fontSize: 13, color: 'text.secondary', lineHeight: 1.4 }}>{fraseDeCuenta(resumen.cuenta)}</Box>
        </Box>
        <ExpandMoreIcon sx={{ color: 'text.secondary', transform: abierto ? 'rotate(180deg)' : 'none', transition: 'transform .18s' }} />
      </ButtonBase>
      <Collapse in={abierto} unmountOnExit>
        <Box sx={{ px: { xs: 1.5, sm: 2 }, pb: 1.25 }}>
          {!s && <LinearProgress />}
          {s && s.novedades.length > 0 && (
            <Box sx={{ mb: 1.5, p: 1.25, borderRadius: '12px', bgcolor: 'action.hover' }}>
              <Box sx={{ fontSize: 13, fontWeight: 600, mb: 0.25 }}>Por revisar</Box>
              <ListaNovedades novedades={s.novedades} entidadDe={() => inst} accionesDe={() => suyas} alCambio={cambio} alAvisar={alAvisar} tope={3} />
            </Box>
          )}
          {suyos.map((i, k) => <Dato key={i.clave} i={i} entidad={inst} primera={k === 0} acciones={suyas} />)}
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mt: 0.5, ml: -0.5 }}>
            {otros.length > 0 && <Button size="small" onClick={() => setVerPuede((v) => !v)} aria-expanded={verPuede}>{verPuede ? 'Ocultar los otros' : `Ver ${otros.length} documentos más`}</Button>}
            {admin && /gob\.pe\/(?:institucion\/)?[a-z0-9-]+/i.test(inst.url_oficial) && <Button size="small" onClick={() => void buscar()} disabled={buscando}>{buscando ? 'Buscando en gob.pe…' : 'Buscar funcionarios en gob.pe'}</Button>}
          </Box>
          <Collapse in={verPuede} unmountOnExit>
            <Box sx={{ fontSize: 13, color: 'text.secondary', mt: 0.5 }}>Los que la norma pide y no urgen, y los que solo le tocan si los tiene.</Box>
            {otros.map((i, k) => (
              <Box key={i.clave} sx={{ py: 1, borderTop: k ? '1px solid' : 'none', borderColor: 'divider', display: 'flex', alignItems: 'center', gap: 1 }}>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Box sx={{ fontSize: 14, lineHeight: 1.35 }}>{i.nombre}</Box>
                  <Box sx={{ fontSize: 13, color: 'text.secondary', lineHeight: 1.4 }}>{i.toca_seguro === 'no' ? i.motivo : i.por_que}</Box>
                </Box>
                {admin && i.toca_seguro === 'no' && <Button size="small" onClick={() => void marcarDato(inst.id, i.clave, { corresponde: null }).then(cambio).catch(() => alAvisar?.('error', 'No se pudo cambiar.'))}>Volver a seguirlo</Button>}
                {i.toca_seguro !== 'no' && <AccionesDeDato entidad={inst} dato={i} {...suyas} />}
              </Box>
            ))}
          </Collapse>
        </Box>
      </Collapse>
    </Box>
  )
}
