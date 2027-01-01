/**
 * QUÉ DOCUMENTOS LE TOCAN A CADA ENTIDAD (2026-12-25, Edison: «ojo, no todas las entidades son iguales»): se elige la clase de
 * entidad y salen los obligatorios, los que solo corresponden si los tiene y los que no. Tocar uno dice qué es, su norma con el
 * artículo, quién lo aprueba y cuánto dura. En escritorio, «Todas» es el cuadro entero.
 */
import { useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import Collapse from '@mui/material/Collapse'
import LinearProgress from '@mui/material/LinearProgress'
import Link from '@mui/material/Link'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import { FICHA } from '@qillqa/tiqsi'
import { api } from '../../../api'
import { PALETA } from '../../../paleta'
import { cada, type DocumentoDeGestion, type Matriz, type Toca } from './vigencia'

const GRUPOS: { v: Toca; t: string; que: string }[] = [
  { v: 'si', t: 'Obligatorio', que: '' }, { v: 'puede', t: 'Si corresponde', que: 'Depende de lo que haga o tenga la entidad.' }, { v: 'no', t: 'No corresponde', que: '' },
]

function Toque({ v }: { v: Toca }) {
  return (
    <Box component="svg" viewBox="0 0 16 16" role="img" aria-label={GRUPOS.find((g) => g.v === v)!.t} sx={{ width: 16, height: 16, display: 'block', flexShrink: 0 }}>
      {v === 'si' && <circle cx="8" cy="8" r="6" fill={PALETA.texto} />}
      {v === 'puede' && <circle cx="8" cy="8" r="5.2" fill="none" stroke={PALETA.textoTenue} strokeWidth="1.6" />}
      {v === 'no' && <path d="M5.5 8h5" stroke={PALETA.apagado} strokeWidth="1.4" strokeLinecap="round" />}
    </Box>
  )
}

function Documento({ d, nota, primera }: { d: DocumentoDeGestion; nota: string; primera: boolean }) {
  const [abierto, setAbierto] = useState(false)
  const filas: [string, React.ReactNode][] = [
    ['Norma', <>{d.url ? <Link href={d.url} target="_blank" rel="noopener">{d.norma}</Link> : d.norma}{d.articulo ? `, ${d.articulo}` : ''}</>],
    ['Lo aprueba', d.aprueba], ['Dura', d.dura], ['Plazo', d.plazo], ['Se revisa', `${cada(d.cada_meses)}. ${d.razon}`],
    ['Ojo', d.verificado ? '' : 'Esta base legal no se pudo comprobar en su fuente: verifíquela antes de citarla.'],
  ]
  return (
    <Box sx={{ borderTop: primera ? 'none' : '1px solid', borderColor: 'divider' }}>
      <ButtonBase onClick={() => setAbierto((v) => !v)} aria-expanded={abierto} sx={{ width: '100%', display: 'flex', alignItems: 'center', gap: 1, textAlign: 'left', px: { xs: 1.5, md: 2 }, py: 1, minHeight: 52, '&:hover': { bgcolor: 'action.hover' } }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Box sx={{ fontSize: 14, fontWeight: 600, lineHeight: 1.35 }}>{d.nombre}{d.sigla && <Box component="span" sx={{ color: 'text.secondary', fontWeight: 400 }}> · {d.sigla}</Box>}</Box>
          <Box sx={{ fontSize: 13, color: 'text.secondary', lineHeight: 1.4 }}>{nota || d.que_es}</Box>
        </Box>
        <ExpandMoreIcon sx={{ color: 'text.secondary', transform: abierto ? 'rotate(180deg)' : 'none', transition: 'transform .18s' }} />
      </ButtonBase>
      <Collapse in={abierto} unmountOnExit>
        <Box sx={{ px: { xs: 1.5, md: 2 }, pb: 1.5, fontSize: 13, lineHeight: 1.45 }}>
          {nota && <Box sx={{ mb: 0.75 }}>{d.que_es}</Box>}
          <Box component="dl" sx={{ m: 0, display: 'grid', gridTemplateColumns: '92px 1fr', columnGap: 1, rowGap: 0.5 }}>
            {filas.filter(([, v]) => v).map(([k, v]) => [<Box component="dt" key={k} sx={{ color: 'text.secondary' }}>{k}</Box>, <Box component="dd" key={`${k}v`} sx={{ m: 0, overflowWrap: 'anywhere' }}>{v}</Box>])}
          </Box>
        </Box>
      </Collapse>
    </Box>
  )
}

export default function MatrizDocumentos() {
  const ancho = useMediaQuery(useTheme().breakpoints.up('lg'))
  const [m, setM] = useState<Matriz | null>(null)
  const [error, setError] = useState('')
  const [clase, setClase] = useState('ministerio')
  useEffect(() => { api<Matriz>('/api/directorio/conocimiento/matriz').then(setM).catch((e) => setError(e instanceof Error ? e.message : 'No se pudo leer.')) }, [])
  if (error) return <Box sx={{ fontSize: 14 }}>{error}</Box>
  if (!m) return <LinearProgress />
  const elegida = clase === 'todas' && !ancho ? 'ministerio' : clase
  return (
    <Box>
      <TextField select size="small" value={elegida} onChange={(e) => setClase(e.target.value)} inputProps={{ 'aria-label': 'Clase de entidad' }} sx={{ mb: 1.5, width: { xs: '100%', sm: 300 }, '& .MuiInputBase-root': { borderRadius: 999, bgcolor: 'background.paper' } }}>
        {ancho && <MenuItem value="todas">Todas, en un cuadro</MenuItem>}
        {m.clases.map((c) => <MenuItem key={c.clave} value={c.clave}>{c.nombre}</MenuItem>)}
      </TextField>
      {elegida === 'todas' ? (
        <>
          <Box sx={{ display: 'flex', gap: 2, mb: 1, px: 0.5, fontSize: 13, color: 'text.secondary' }}>{GRUPOS.map((g) => <Box key={g.v} sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}><Toque v={g.v} />{g.t}</Box>)}</Box>
          <Box sx={{ ...FICHA, overflowX: 'auto' }}>
            <Box component="table" sx={{ borderCollapse: 'collapse', width: '100%', fontSize: 13, '& th, & td': { borderBottom: '1px solid', borderColor: 'divider', px: 0.75, py: 0.75, verticalAlign: 'middle' } }}>
              <thead><tr>
                <Box component="th" sx={{ textAlign: 'left', minWidth: 230, pl: '16px !important', fontWeight: 600 }}>Documento</Box>
                {m.clases.map((c) => <Box component="th" key={c.clave} sx={{ fontWeight: 400, color: 'text.secondary', fontSize: 12, lineHeight: 1.25, width: 78 }}>{c.nombre}</Box>)}
              </tr></thead>
              <tbody>{m.documentos.map((d) => (
                <tr key={d.clave}>
                  <Box component="th" scope="row" sx={{ textAlign: 'left', fontWeight: 400, pl: '16px !important' }}>{d.nombre}</Box>
                  {m.clases.map((c) => <Box component="td" key={c.clave} title={d.tipos[c.clave][1]}><Box sx={{ display: 'flex', justifyContent: 'center' }}><Toque v={d.tipos[c.clave][0]} /></Box></Box>)}
                </tr>
              ))}</tbody>
            </Box>
          </Box>
        </>
      ) : GRUPOS.map((g) => {
        const suyos = m.documentos.filter((d) => d.tipos[elegida][0] === g.v)
        return suyos.length > 0 && (
          <Box key={g.v} sx={{ mb: 2 }}>
            <Box component="h2" sx={{ m: 0, mb: 0.5, px: 0.5, fontSize: 14, fontWeight: 600 }}>{g.t}<Box component="span" sx={{ color: 'text.secondary', fontWeight: 400 }}> · {suyos.length}{g.que ? `. ${g.que}` : ''}</Box></Box>
            <Box sx={{ ...FICHA, overflow: 'hidden' }}>{suyos.map((d, k) => <Documento key={d.clave} d={d} nota={d.tipos[elegida][1]} primera={k === 0} />)}</Box>
          </Box>
        )
      })}
    </Box>
  )
}
