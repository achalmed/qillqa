/** EN QUÉ ESTADO ESTÁ CADA ORGANIGRAMA (2026-12-25): todas las entidades, primero las que tienen algo grave. Un toque abre su revisión. */
import { useEffect, useMemo, useState } from 'react'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import Dialog from '@mui/material/Dialog'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import IconButton from '@mui/material/IconButton'
import LinearProgress from '@mui/material/LinearProgress'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import CloseIcon from '@mui/icons-material/Close'
import { Buscador, Segmentado } from '@qillqa/tiqsi/estilo'
import { alLlegarLecturaNueva, api } from '../../api'
import { normal } from '../../directorio'
import { conSiglas, GRAVEDAD, type Gravedad, type PanoramaApi } from './datos'

const RUTA = '/api/directorio/conocimiento/organigramas'

export default function Panorama({ abierto, alCerrar, alAbrir }: { abierto: boolean; alCerrar: () => void; alAbrir: (id: number) => void }) {
  const celular = useMediaQuery(useTheme().breakpoints.down('sm'))
  const [d, setD] = useState<PanoramaApi | null>(null)
  const [error, setError] = useState('')
  const [estado, setEstado] = useState('')
  const [q, setQ] = useState('')
  useEffect(() => {
    if (!abierto) return
    const leer = () => { setError(''); api<PanoramaApi>(RUTA).then(setD).catch((e: unknown) => setError(e instanceof Error ? e.message : 'No se pudo leer.')) }
    leer()
    return alLlegarLecturaNueva(RUTA, leer)
  }, [abierto])
  const cuenta = useMemo(() => { const c: Record<string, number> = {}; d?.entidades.forEach((e) => { c[e.estado] = (c[e.estado] ?? 0) + 1 }); return c }, [d])
  const lista = (d?.entidades ?? []).filter((e) => (!estado || e.estado === estado) && normal(`${e.nombre} ${e.siglas}`).includes(normal(q)))
  return (
    <Dialog open={abierto} onClose={alCerrar} maxWidth="md" fullWidth fullScreen={celular} PaperProps={{ sx: celular ? {} : { height: '84vh' } }}>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', pb: 1 }}>
        <Box sx={{ flex: 1 }}>Revisión de organigramas</Box>
        <IconButton onClick={alCerrar} aria-label="Cerrar"><CloseIcon /></IconButton>
      </DialogTitle>
      <Box sx={{ px: { xs: 2, sm: 3 }, py: 1.5, display: 'grid', gap: 1 }}>
        <Buscador valor={q} alCambiar={setQ} placeholder="Buscar una entidad" />
        {d && <Segmentado etiqueta="Estado" valor={estado} alElegir={setEstado}
          opciones={[{ v: '', t: `Todos ${d.entidades.length}` }, ...Object.entries(d.estados).map(([v, t]) => ({ v, t: `${t} ${cuenta[v] ?? 0}` }))]} />}
      </Box>
      <DialogContent dividers sx={{ pt: 0.5, px: { xs: 1, sm: 2 } }}>
        {error ? <Typography sx={{ p: 1, fontSize: 13 }}>{error}</Typography> : !d ? <LinearProgress aria-label="Revisando los organigramas" />
          : !lista.length ? <Typography sx={{ p: 1, fontSize: 13, color: 'text.secondary' }}>{q ? `Ninguna entidad con «${q.trim()}».` : 'Ninguno está en este estado.'}</Typography>
          : lista.map((e) => {
            const partes = (Object.keys(GRAVEDAD) as Gravedad[]).filter((g) => e[g]).map((g) => `${e[g]} ${(e[g] === 1 ? GRAVEDAD[g].una : GRAVEDAD[g].varias).toLowerCase()}`)
            return (
              <ButtonBase key={e.id} onClick={() => alAbrir(e.id)}
                sx={{ display: 'block', width: '100%', textAlign: 'left', fontFamily: 'inherit', p: 1, borderTop: '1px solid', borderColor: 'divider', '&:first-of-type': { borderTop: 'none' }, '&:hover': { bgcolor: 'action.hover' } }}>
                <Box sx={{ fontSize: 14, fontWeight: 600, overflowWrap: 'anywhere' }}>{conSiglas(e)}</Box>
                <Box sx={{ fontSize: 13, lineHeight: 1.45 }}>{[d.estados[e.estado], `${e.organos} ${e.organos === 1 ? 'órgano' : 'órganos'}`].join(' · ')}{partes.length > 0 && <Box component="span" sx={{ fontWeight: e.grave ? 600 : 400 }}> · {partes.join(', ')}</Box>}</Box>
                <Box sx={{ fontSize: 12, color: 'text.secondary', overflow: 'hidden', display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 2, overflowWrap: 'anywhere' }}>{e.por_que}</Box>
              </ButtonBase>
            )
          })}
      </DialogContent>
    </Dialog>
  )
}
