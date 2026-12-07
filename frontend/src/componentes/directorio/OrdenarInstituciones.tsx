/**
 * ORDENAR LAS INSTITUCIONES del directorio (2026-11-14, Edison: «estas subgerencias moverlas a su respectiva institución y
 * buscar casos similares en todo el directorio»). Las oficinas cargadas sueltas en la raíz («SUNAT, Oficina Zonal
 * Ayacucho») pasan a colgar de su entidad, o se unen a la misma oficina que ya estaba bajo ella
 * (backend/app/servicios/jerarquia_directorio.py). Abrir el diálogo SIMULA: dice qué cambiaría, con cada fila marcada; lo
 * dudoso se lista aparte y no se aplica. Aplicar es de administración y recalcula la propuesta en el servidor.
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
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import { api } from '../../api'
import { esAdmin } from '../../navegacion'

interface Breve { id: number; nombre: string }
interface Propuesta {
  colgar: (Breve & { a: Breve; motivo: string })[]
  unir: (Breve & { en: Breve; motivo: string })[]
  dudosos: (Breve & { motivo: string; candidatos: Breve[] })[]
  por_cambiar: number
  quedan_por_cambiar?: number
}

const ordenar = (simular: boolean, ids: number[] = []) =>
  api<Propuesta>('/api/directorio/instituciones/ordenar', { method: 'POST', body: JSON.stringify({ simular, ids }) })

/** Una fila: qué institución, a dónde va y por qué, en dos líneas. */
function Fila({ marcada, alMarcar, titulo, destino, motivo, deshabilitada }: {
  marcada: boolean; alMarcar: (v: boolean) => void; titulo: string; destino: string; motivo: string; deshabilitada: boolean
}) {
  return (
    <Box component="label" sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, py: 0.75, cursor: deshabilitada ? 'default' : 'pointer' }}>
      <Checkbox size="small" checked={marcada} disabled={deshabilitada} onChange={(e) => alMarcar(e.target.checked)} sx={{ p: 0.5, mt: -0.25 }} />
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>{titulo}</Typography>
        <Typography variant="body2" color="text.secondary">{destino}</Typography>
        <Typography variant="caption" color="text.secondary">{motivo}</Typography>
      </Box>
    </Box>
  )
}

export default function OrdenarInstituciones({ abierto, alCerrar, alCambio, alAvisar }: {
  abierto: boolean
  alCerrar: () => void
  alCambio: () => void
  alAvisar: (tipo: 'success' | 'error', texto: string) => void
}) {
  const celular = useMediaQuery(useTheme().breakpoints.down('sm'))
  const [prop, setProp] = useState<Propuesta | null>(null)
  const [fuera, setFuera] = useState<Set<number>>(new Set())
  const [ocupado, setOcupado] = useState(false)
  const admin = esAdmin()

  useEffect(() => {
    if (!abierto) return
    setProp(null)
    setFuera(new Set())
    ordenar(true).then(setProp).catch((e: Error) => alAvisar('error', e.message || 'No se pudo revisar el directorio.'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto])

  const marcar = (id: number, v: boolean) => setFuera((f) => { const n = new Set(f); if (v) n.delete(id); else n.add(id); return n })
  const elegidas = prop ? [...prop.colgar, ...prop.unir].map((x) => x.id).filter((id) => !fuera.has(id)) : []

  const aplicar = async () => {
    setOcupado(true)
    try {
      const r = await ordenar(false, elegidas)
      alAvisar('success', `Listo: ${r.colgar.length} colgadas de su entidad y ${r.unir.length} unidas a la que ya estaba.`)
      alCambio()
      alCerrar()
    } catch (e) {
      alAvisar('error', (e as Error).message || 'No se pudo ordenar el directorio.')
    } finally {
      setOcupado(false)
    }
  }

  return (
    <Dialog open={abierto} onClose={alCerrar} fullWidth maxWidth="sm" fullScreen={celular}>
      <DialogTitle sx={{ pb: 0.5 }}>Ordenar instituciones</DialogTitle>
      <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
        {!prop && <LinearProgress />}
        {prop && prop.por_cambiar === 0 && prop.dudosos.length === 0 && (
          <Typography variant="body2" color="text.secondary">Todas las instituciones están bajo su entidad.</Typography>
        )}
        {prop && prop.colgar.length > 0 && (
          <>
            <Typography variant="overline" color="text.secondary">Colgar de su entidad</Typography>
            {prop.colgar.map((c) => (
              <Fila key={c.id} marcada={!fuera.has(c.id)} alMarcar={(v) => marcar(c.id, v)} deshabilitada={!admin || ocupado}
                titulo={c.nombre} destino={`Bajo ${c.a.nombre}`} motivo={c.motivo} />
            ))}
          </>
        )}
        {prop && prop.unir.length > 0 && (
          <>
            <Typography variant="overline" color="text.secondary">Unir a la que ya estaba</Typography>
            {prop.unir.map((u) => (
              <Fila key={u.id} marcada={!fuera.has(u.id)} alMarcar={(v) => marcar(u.id, v)} deshabilitada={!admin || ocupado}
                titulo={u.nombre} destino={`Con ${u.en.nombre}`} motivo={`${u.motivo}. Pasan sus personas y sus recibidos.`} />
            ))}
          </>
        )}
        {prop && prop.dudosos.length > 0 && (
          <>
            <Typography variant="overline" color="text.secondary">Para decidir a mano</Typography>
            {prop.dudosos.map((d) => (
              <Box key={d.id} sx={{ py: 0.75 }}>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>{d.nombre}</Typography>
                <Typography variant="caption" color="text.secondary" component="div">
                  {d.motivo}{d.candidatos.length ? `: ${d.candidatos.map((c) => c.nombre).join('; ')}` : ''}
                </Typography>
              </Box>
            ))}
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={alCerrar} disabled={ocupado}>Cerrar</Button>
        {admin && elegidas.length > 0 && (
          <Button variant="contained" disableElevation onClick={() => void aplicar()} disabled={ocupado || elegidas.length === 0}>
            {elegidas.length === 1 ? 'Aplicar 1 cambio' : `Aplicar ${elegidas.length} cambios`}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  )
}
