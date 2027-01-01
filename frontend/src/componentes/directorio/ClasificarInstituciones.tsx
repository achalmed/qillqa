/**
 * CLASIFICAR LAS ENTIDADES SEGÚN SU NORMA (2026-12-25, Edison: «solo tenemos una reguladora, qué raro»; «¿hay cuatro
 * poderes?»; «¿qué significa PGE?»). Abrir SIMULA: cada cambio con lo que había, lo que quedaría y la norma que lo dice
 * (backend/app/servicios/clasificacion_estado.py). Se desmarca lo que no convence; lo dudoso viene sin marcar.
 */
import { useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import LinearProgress from '@mui/material/LinearProgress'
import Link from '@mui/material/Link'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import { api } from '../../api'
import { esAdmin } from '../../navegacion'
import { tipoUno } from '../../directorio'

interface Cambio { id: number; nombre: string; siglas: string; detalle: { campo: string; antes: string; despues: string }[]; motivo: string; norma: string; url: string; duda: string }
interface Propuesta { cambios: Cambio[]; sin_nombre: { id: number; nombre: string }[] }

const pedir = (simular: boolean, ids: number[] = []) => api<Propuesta>('/api/directorio/instituciones/clasificar', { method: 'POST', body: JSON.stringify({ simular, ids }) })
const valor = (campo: string, v: string) => (campo === 'Tipo' ? tipoUno(v) : v)

export default function ClasificarInstituciones({ abierto, alCerrar, alCambio, alAvisar }: {
  abierto: boolean; alCerrar: () => void; alCambio: () => void; alAvisar: (tipo: 'success' | 'error', texto: string) => void
}) {
  const celular = useMediaQuery(useTheme().breakpoints.down('sm'))
  const [p, setP] = useState<Propuesta | null>(null)
  const [marcadas, setMarcadas] = useState<Set<number>>(new Set())
  const [ocupado, setOcupado] = useState(false)
  const admin = esAdmin()
  useEffect(() => {
    if (!abierto) return
    setP(null)
    pedir(true).then((r) => { setP(r); setMarcadas(new Set(r.cambios.filter((c) => !c.duda).map((c) => c.id))) })
      .catch((e: Error) => { alAvisar('error', e.message || 'No se pudo revisar.'); alCerrar() })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto])
  const marcar = (id: number, v: boolean) => setMarcadas((s) => { const n = new Set(s); if (v) n.add(id); else n.delete(id); return n })
  const aplicar = async () => {
    setOcupado(true)
    try {
      await pedir(false, [...marcadas])
      alAvisar('success', `Listo: ${marcadas.size} entidades clasificadas.`)
      alCambio(); alCerrar()
    } catch (e) { alAvisar('error', e instanceof Error ? e.message : 'No se pudo guardar.') } finally { setOcupado(false) }
  }
  // Primero lo que cambia de nombre, de tipo o de lugar; al final, lo que solo gana su clase.
  const soloClase = (c: Cambio) => c.detalle.every((d) => d.campo === 'Clase')
  const grupos = p ? [
    { t: 'Cambian de nombre, de tipo o de lugar', xs: p.cambios.filter((c) => !soloClase(c)) },
    { t: 'Solo se les añade su clase', xs: p.cambios.filter(soloClase) },
  ].filter((g) => g.xs.length) : []
  return (
    <Dialog open={abierto} onClose={ocupado ? undefined : alCerrar} fullWidth maxWidth="sm" fullScreen={celular}>
      <DialogTitle sx={{ pb: 0.5 }}>Clasificar entidades</DialogTitle>
      <DialogContent>
        {!p && <LinearProgress />}
        {p && p.cambios.length === 0 && <Box sx={{ fontSize: 14, color: 'text.secondary' }}>Todas están clasificadas según su norma.</Box>}
        {grupos.map((g) => (
          <Box key={g.t} sx={{ mb: 2 }}>
            <Box component="h3" sx={{ fontSize: 14, fontWeight: 600, m: 0, mb: 0.5 }}>{g.t}<Box component="span" sx={{ color: 'text.secondary', fontWeight: 400 }}> · {g.xs.length}</Box></Box>
            {g.xs.map((c) => (
              <Box key={c.id} sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, py: 1, borderTop: '1px solid', borderColor: 'divider' }}>
                <Checkbox size="small" checked={marcadas.has(c.id)} disabled={!admin || ocupado} onChange={(e) => marcar(c.id, e.target.checked)} sx={{ p: 0.5, mt: -0.25 }} inputProps={{ 'aria-label': `Aplicar a ${c.nombre}` }} />
                <Box sx={{ minWidth: 0, fontSize: 13, lineHeight: 1.45 }}>
                  <Box sx={{ fontSize: 14, fontWeight: 600 }}>{c.nombre}{c.siglas && c.siglas !== c.nombre && <Box component="span" sx={{ color: 'text.secondary', fontWeight: 400 }}> · {c.siglas}</Box>}</Box>
                  {c.detalle.map((d) => <Box key={d.campo}><Box component="span" sx={{ color: 'text.secondary' }}>{d.campo}: </Box>{d.antes && <><Box component="s" sx={{ color: 'text.secondary' }}>{valor(d.campo, d.antes)}</Box>{' '}</>}{valor(d.campo, d.despues)}</Box>)}
                  <Box sx={{ color: 'text.secondary' }}>{c.motivo}{c.motivo && !/[.]$/.test(c.motivo) ? '. ' : ' '}{c.url ? <Link href={c.url} target="_blank" rel="noopener" color="inherit">{c.norma}</Link> : c.norma}</Box>
                  {c.duda && <Box sx={{ color: 'warning.dark' }}>Por confirmar: {c.duda}</Box>}
                </Box>
              </Box>
            ))}
          </Box>
        ))}
        {p && p.sin_nombre.length > 0 && (
          <Box sx={{ fontSize: 13, lineHeight: 1.45 }}>
            <Box component="h3" sx={{ fontSize: 14, fontWeight: 600, m: 0 }}>Su nombre es solo una sigla</Box>
            <Box sx={{ color: 'text.secondary' }}>No se encontró su nombre en una fuente oficial. Escríbalo desde su ficha: {p.sin_nombre.map((x) => x.nombre).join(', ')}.</Box>
          </Box>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={alCerrar} disabled={ocupado}>Cerrar</Button>
        {admin && marcadas.size > 0 && <Button variant="contained" disableElevation onClick={() => void aplicar()} disabled={ocupado}>{marcadas.size === 1 ? 'Aplicar 1 cambio' : `Aplicar ${marcadas.size} cambios`}</Button>}
      </DialogActions>
    </Dialog>
  )
}
