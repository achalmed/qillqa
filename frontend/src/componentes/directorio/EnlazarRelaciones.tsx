/**
 * ENLAZAR LAS RELACIONES (2026-12-27, paso 21.7). Un documento dice «coordina con la Contraloría» y el dato no llevaba a
 * la ficha de la Contraloría. Abrir SIMULA: cada ficha con las relaciones que la nombran (backend/app/servicios/
 * conocimiento/enlaces.py). Se desmarca la ficha entera o una sola relación; lo hallado por la sigla viene sin marcar.
 */
import { useEffect, useMemo, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Checkbox from '@mui/material/Checkbox'
import Collapse from '@mui/material/Collapse'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import LinearProgress from '@mui/material/LinearProgress'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import { api } from '../../api'

type Regla = 'entidad' | 'organo' | 'sigla'
interface Enlace {
  id: number; regla: Regla; dicho: string; tipo: string; texto: string; cita: string
  origen: string; origen_entidad: string; destino_id: number; destino: string; destino_siglas: string; destino_entidad: string
}
interface Propuesta { enlaces: Enlace[]; quedan: number }
interface Ficha { clave: string; xs: Enlace[] }

const pedir = (simular: boolean, ids: number[] = []) => api<Propuesta>('/api/directorio/conocimiento/enlaces', { method: 'POST', body: JSON.stringify({ simular, ids }) })
const GRUPOS: { regla: Regla; titulo: string; nota: string }[] = [
  { regla: 'entidad', titulo: 'Otra entidad, por su nombre', nota: '' },
  { regla: 'organo', titulo: 'Un órgano de la misma entidad', nota: '' },
  { regla: 'sigla', titulo: 'Solo coincide la sigla', nota: 'El nombre no es igual. Marque los que sean la misma entidad.' },
]
const tenue = { color: 'text.secondary' } as const
// La sigla, si dice algo que el nombre no.
const sigla = (e: Enlace) => (e.destino_siglas && e.destino_siglas.toLowerCase() !== e.destino.toLowerCase() ? e.destino_siglas : '')
// «Órgano de Control Institucional (MINEDU) depende de CGR»: la frase entera, sin dejar la preposición colgando.
const frase = (e: Enlace) => `${e.origen}${e.origen_entidad ? ` (${e.origen_entidad})` : ''} ${e.tipo || 'se relaciona con'} ${sigla(e) || e.destino}`

function Fila({ f, marcadas, ocupado, alMarcar }: { f: Ficha; marcadas: Set<number>; ocupado: boolean; alMarcar: (ids: number[], v: boolean) => void }) {
  const [abierta, setAbierta] = useState(false)
  const e = f.xs[0]
  const n = f.xs.filter((x) => marcadas.has(x.id)).length
  const varias = f.xs.length > 1
  return (
    <Box sx={{ borderTop: '1px solid', borderColor: 'divider' }}>
      <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 0.5 }}>
        <Checkbox checked={n === f.xs.length} indeterminate={n > 0 && n < f.xs.length} disabled={ocupado} onChange={() => alMarcar(f.xs.map((x) => x.id), n < f.xs.length)}
          sx={{ p: 1.25, ml: -1.25 }} inputProps={{ 'aria-label': `Enlazar con ${e.destino}${e.destino_entidad ? `, ${e.destino_entidad}` : ''}` }} />
        <ButtonBase onClick={() => setAbierta(!abierta)} aria-expanded={abierta} sx={{ flex: 1, minWidth: 0, minHeight: 44, py: 1.25, display: 'flex', alignItems: 'flex-start', justifyContent: 'flex-start', gap: 1, textAlign: 'left', borderRadius: 1, fontFamily: 'inherit' }}>
          <Box sx={{ flex: 1, minWidth: 0, fontSize: 13, lineHeight: 1.45 }}>
            <Box sx={{ fontSize: 14, fontWeight: 600 }}>{e.destino}{sigla(e) && <Box component="span" sx={{ ...tenue, fontWeight: 400 }}> · {sigla(e)}</Box>}</Box>
            {e.destino_entidad && <Box sx={tenue}>{e.destino_entidad}</Box>}
            {e.regla === 'sigla' && <Box>El documento dice: {e.dicho}</Box>}
            <Box sx={tenue}>{varias ? `${f.xs.length} relaciones` : frase(e)}</Box>
          </Box>
          <ExpandMoreIcon fontSize="small" sx={{ ...tenue, transform: abierta ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }} />
        </ButtonBase>
      </Box>
      <Collapse in={abierta} unmountOnExit>
        <Box sx={{ pl: { xs: 1, sm: 4 }, pb: 1 }}>
          {f.xs.map((x) => (
            <Box key={x.id} sx={{ display: 'flex', alignItems: 'flex-start', gap: 0.5, fontSize: 13, lineHeight: 1.45 }}>
              {varias && <Checkbox size="small" checked={marcadas.has(x.id)} disabled={ocupado} onChange={(ev) => alMarcar([x.id], ev.target.checked)} sx={{ p: 1.5, ml: -1.5 }} inputProps={{ 'aria-label': `Enlazar lo que dice ${x.origen}` }} />}
              <Box sx={{ minWidth: 0, py: 1, overflowWrap: 'anywhere' }}>
                <Box sx={{ fontWeight: 500 }}>{frase(x)}</Box>
                <Box sx={tenue}>{x.texto}{x.cita && ` (${x.cita})`}</Box>
              </Box>
            </Box>
          ))}
        </Box>
      </Collapse>
    </Box>
  )
}

export default function EnlazarRelaciones({ abierto, alCerrar, alAvisar }: {
  abierto: boolean; alCerrar: () => void; alAvisar: (tipo: 'success' | 'error', texto: string) => void
}) {
  const celular = useMediaQuery(useTheme().breakpoints.down('sm'))
  const [p, setP] = useState<Propuesta | null>(null)
  const [marcadas, setMarcadas] = useState<Set<number>>(new Set())
  const [ocupado, setOcupado] = useState(false)
  useEffect(() => {
    if (!abierto) return
    setP(null); setMarcadas(new Set())
    pedir(true).then((r) => { setP(r); setMarcadas(new Set(r.enlaces.filter((e) => e.regla !== 'sigla').map((e) => e.id))) })
      .catch((e: Error) => { alAvisar('error', e.message || 'No se pudo revisar.'); alCerrar() })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto])
  const marcar = (ids: number[], v: boolean) => setMarcadas((s) => { const n = new Set(s); ids.forEach((i) => (v ? n.add(i) : n.delete(i))); return n })
  const grupos = useMemo(() => GRUPOS.map((g) => {
    const fichas = new Map<string, Enlace[]>()
    for (const e of p?.enlaces ?? []) if (e.regla === g.regla) { const k = `${g.regla}-${e.destino_id}`; fichas.set(k, [...(fichas.get(k) ?? []), e]) }
    return { ...g, fichas: [...fichas].map(([clave, xs]) => ({ clave, xs })) }
  }).filter((g) => g.fichas.length), [p])
  const aplicar = async () => {
    setOcupado(true)
    try {
      const r = await pedir(false, [...marcadas])
      alAvisar('success', r.enlaces.length === 1 ? 'Listo: 1 relación enlazada.' : `Listo: ${r.enlaces.length} relaciones enlazadas.`)
      alCerrar()
    } catch (e) { alAvisar('error', e instanceof Error ? e.message : 'No se pudo guardar.') } finally { setOcupado(false) }
  }
  return (
    <Dialog open={abierto} onClose={ocupado ? undefined : alCerrar} fullWidth maxWidth="sm" fullScreen={celular}>
      <DialogTitle sx={{ pb: 0.5 }}>Enlazar relaciones</DialogTitle>
      <DialogContent>
        {!p && <LinearProgress />}
        {p && <Box sx={{ ...tenue, fontSize: 14, mb: 2 }}>{p.enlaces.length ? 'Datos que nombran a una entidad y no llevan a su ficha. Se enlaza lo marcado.' : 'No hay enlaces por proponer.'}</Box>}
        {grupos.map((g) => (
          <Box key={g.regla} sx={{ mb: 3 }}>
            <Box component="h3" sx={{ fontSize: 14, fontWeight: 600, m: 0, mb: g.nota ? 0 : 0.5 }}>{g.titulo}<Box component="span" sx={{ ...tenue, fontWeight: 400 }}> · {g.fichas.length}</Box></Box>
            {g.nota && <Box sx={{ ...tenue, fontSize: 13, mb: 0.5 }}>{g.nota}</Box>}
            {g.fichas.map((f) => <Fila key={f.clave} f={f} marcadas={marcadas} ocupado={ocupado} alMarcar={marcar} />)}
          </Box>
        ))}
        {p && p.quedan > 0 && <Box sx={{ ...tenue, fontSize: 13 }}>Otras {p.quedan} quedan como texto: nombran a un grupo, a una ficha repetida o a una que no está en el Directorio.</Box>}
      </DialogContent>
      <DialogActions>
        <Button onClick={alCerrar} disabled={ocupado}>Cerrar</Button>
        {marcadas.size > 0 && <Button variant="contained" disableElevation onClick={() => void aplicar()} disabled={ocupado}>{marcadas.size === 1 ? 'Enlazar 1 relación' : `Enlazar ${marcadas.size} relaciones`}</Button>}
      </DialogActions>
    </Dialog>
  )
}
