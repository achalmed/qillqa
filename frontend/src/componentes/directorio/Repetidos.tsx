/**
 * REVISAR REPETIDOS del directorio (2026-10-23, Edison: «hay duplicados; no debe haber duplicados»). Cada grupo son las
 * fichas que parecen la misma persona (mismo nombre, celular o correo; backend/app/servicios/repetidos.py): se elige la
 * que queda (la sugerida, la de la cuenta de Qillqa si la hay) y «Unir» la completa con lo que le falta de las otras,
 * suma etiquetas, notas, visitas y favoritos, y deja las otras inactivas. «No son la misma persona» ya no lo propone.
 *
 * «Avisar uniones anteriores» (2026-11-12, solo administración): desde ese día, unir avisa a la Agenda, Gestión documental,
 * la Mesa de Partes y el chat para que pasen sus vínculos a la ficha que queda. Lo unido antes no se avisó: el botón lo
 * simula, dice cuántas uniones avisaría y, al confirmar, las avisa (avisar dos veces no cambia nada).
 */
import { useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import Radio from '@mui/material/Radio'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import { api } from '../../api'
import { esAdmin } from '../../navegacion'
import type { Institucion, Persona } from '../../directorio'
import AvatarContacto from './AvatarContacto'
import { telefonoLegible } from './contactos'

export interface GrupoRepetido {
  ids: number[]
  principal: number
  fichas: (Persona & { usuario_id?: number | null })[]
}

export async function leerRepetidos(): Promise<GrupoRepetido[]> {
  return api<GrupoRepetido[]>('/api/directorio/repetidos')
}

interface Reaviso {
  grupos: { persona_id: number; unidas: number[] }[]
  simulado: boolean
}

/** Las uniones hechas antes del aviso a los módulos: con `simular`, solo cuáles avisaría. */
export async function reavisarUnidas(simular: boolean): Promise<Reaviso> {
  return api<Reaviso>('/api/directorio/repetidos/reavisar', { method: 'POST', body: JSON.stringify({ simular }) })
}

const uniones = (n: number) => (n === 1 ? '1 unión' : `${n} uniones`)

/** El botón de administración y su confirmación, en el pie del diálogo. */
function AvisarAnteriores({ alAvisar }: { alAvisar: (tipo: 'success' | 'error', texto: string) => void }) {
  const [porAvisar, setPorAvisar] = useState<number | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const pedir = async (simular: boolean) => {
    setOcupado(true)
    try {
      const r = await reavisarUnidas(simular)
      if (!simular) {
        alAvisar('success', `Avisé ${uniones(r.grupos.length)} a los módulos.`)
        setPorAvisar(null)
      } else if (r.grupos.length === 0) {
        alAvisar('success', 'No hay uniones anteriores por avisar.')
      } else {
        setPorAvisar(r.grupos.length)
      }
    } catch (e) {
      alAvisar('error', e instanceof Error ? e.message : 'No se pudo avisar.')
    } finally {
      setOcupado(false)
    }
  }
  if (porAvisar === null) {
    return <Button color="inherit" onClick={() => void pedir(true)} disabled={ocupado}>Avisar uniones anteriores</Button>
  }
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', minWidth: 0 }}>
      <Typography variant="body2" color="text.secondary" sx={{ minWidth: 0 }}>
        {uniones(porAvisar)}: la Agenda, los documentos, los recibidos y el chat pasarán sus vínculos a la ficha que quedó.
      </Typography>
      <Button color="inherit" onClick={() => setPorAvisar(null)} disabled={ocupado}>Cancelar</Button>
      <Button variant="contained" disableElevation onClick={() => void pedir(false)} disabled={ocupado}>Avisar</Button>
    </Box>
  )
}

function Grupo({ g, porId, alResuelto, alAvisar }: {
  g: GrupoRepetido
  porId: Map<number, Institucion>
  alResuelto: (texto: string) => void
  alAvisar: (tipo: 'success' | 'error', texto: string) => void
}) {
  const [queda, setQueda] = useState(g.principal)
  const [ocupado, setOcupado] = useState(false)
  const conCuenta = g.fichas.find((f) => f.usuario_id)
  const unir = async () => {
    setOcupado(true)
    try {
      const r = await api<Persona>(`/api/directorio/personas/${queda}/unir`, { method: 'POST', body: JSON.stringify({ otros: g.ids.filter((i) => i !== queda) }) })
      alResuelto(`Unidas en «${r.nombre}».`)
    } catch (e) {
      alAvisar('error', e instanceof Error ? e.message : 'No se pudo unir.')
    } finally {
      setOcupado(false)
    }
  }
  const noSon = async () => {
    setOcupado(true)
    try {
      await api('/api/directorio/repetidos/no-son', { method: 'POST', body: JSON.stringify({ ids: g.ids }) })
      alResuelto('Listo: no se volverán a proponer juntas.')
    } catch (e) {
      alAvisar('error', e instanceof Error ? e.message : 'No se pudo guardar.')
    } finally {
      setOcupado(false)
    }
  }
  return (
    <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 3, p: 1.25, bgcolor: 'background.paper' }}>
      <Box sx={{ display: 'grid', gap: 1, gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: `repeat(${Math.min(g.fichas.length, 3)}, minmax(0, 1fr))` } }}>
        {g.fichas.map((f) => {
          const inst = f.institucion_id ? porId.get(f.institucion_id) : undefined
          const elegida = queda === f.id
          const bloqueada = Boolean(conCuenta && conCuenta.id !== f.id)
          return (
            <ButtonBase key={f.id} disabled={bloqueada} onClick={() => setQueda(f.id)}
              sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, p: 1, borderRadius: 2, textAlign: 'left', justifyContent: 'flex-start',
                border: '1px solid', borderColor: elegida ? 'primary.main' : 'transparent', bgcolor: elegida ? 'action.selected' : 'transparent' }}>
              <Radio size="small" checked={elegida} disabled={bloqueada} sx={{ p: 0.25 }} />
              <AvatarContacto id={f.id} nombre={f.nombre} foto={f.foto} usuarioId={f.usuario_id} tamano={36} />
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontSize: 14, fontWeight: 600, overflowWrap: 'anywhere' }}>{f.nombre}</Typography>
                {[f.cargo, inst ? inst.siglas || inst.nombre : f.organizacion, f.celular && telefonoLegible(f.celular), f.email, f.lugar]
                  .filter(Boolean).map((t) => <Typography key={String(t)} variant="caption" color="text.secondary" component="div" sx={{ overflowWrap: 'anywhere' }}>{t}</Typography>)}
                <Typography variant="caption" color="text.secondary" component="div">
                  #{f.id}{f.usuario_id ? ' · cuenta de Qillqa' : ''}
                </Typography>
              </Box>
            </ButtonBase>
          )
        })}
      </Box>
      <Box sx={{ display: 'flex', gap: 1, justifyContent: 'flex-end', mt: 1, flexWrap: 'wrap' }}>
        <Button size="small" color="inherit" onClick={() => void noSon()} disabled={ocupado}>No son la misma persona</Button>
        <Button size="small" variant="contained" disableElevation onClick={() => void unir()} disabled={ocupado}>Unir en la elegida</Button>
      </Box>
    </Box>
  )
}

export default function Repetidos({ abierto, porId, alCerrar, alCambio, alAvisar }: {
  abierto: boolean
  porId: Map<number, Institucion>
  alCerrar: () => void
  /** Algo se unió o se descartó: recargar la lista y el conteo. */
  alCambio: () => void
  alAvisar: (tipo: 'success' | 'error', texto: string) => void
}) {
  const celular = useMediaQuery(useTheme().breakpoints.down('sm'))
  const [grupos, setGrupos] = useState<GrupoRepetido[] | null>(null)
  const cargar = () => { leerRepetidos().then(setGrupos).catch(() => setGrupos([])) }
  useEffect(() => { if (abierto) { setGrupos(null); cargar() } }, [abierto])
  return (
    <Dialog open={abierto} onClose={alCerrar} fullWidth maxWidth="md" fullScreen={celular}>
      <DialogTitle sx={{ pb: 0.5 }}>Contactos repetidos</DialogTitle>
      <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        <Typography variant="body2" color="text.secondary">
          Elija la ficha que queda: se completa con lo que le falta de las otras, que quedan inactivas (no se borra nada).
        </Typography>
        {grupos === null && <Typography variant="body2" color="text.secondary">Buscando…</Typography>}
        {grupos?.length === 0 && <Typography variant="body2" color="text.secondary">No hay contactos repetidos.</Typography>}
        {grupos?.map((g) => (
          <Grupo key={g.ids.join('-')} g={g} porId={porId} alAvisar={alAvisar}
            alResuelto={(t) => { alAvisar('success', t); setGrupos((x) => (x ?? []).filter((y) => y !== g)); alCambio() }} />
        ))}
      </DialogContent>
      {/* Sin «Cerrar» abajo: la X de arriba cierra (ventanas tipo Zen, 2026-11-12). Solo la administración ve «Avisar
          uniones anteriores» (auditoría de integraciones, 2026-11-12). */}
      {esAdmin() && (
        <DialogActions sx={{ justifyContent: 'flex-start' }}>
          <AvisarAnteriores alAvisar={alAvisar} />
        </DialogActions>
      )}
    </Dialog>
  )
}
