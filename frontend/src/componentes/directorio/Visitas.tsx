/**
 * VISITAS Y ETIQUETAS de los contactos (2026-10-22, la secretaria: «un registro de visitas donde ponga el nombre, su
 * número y otros datos; etiquetas como visita, representante estudiantil…, sutiles pero elegantes, para filtrar y
 * encontrar rápido a cada uno»).
 *
 *   · `ElegirEtiquetas`: las etiquetas propuestas (contactos.ts) y las del equipo como pastillas tenues con un punto de
 *     color; un toque pone o quita; «Otra» crea una nueva.
 *   · `CamposVisita`: fecha (hoy), motivo y dónde, lo mismo en el alta rápida y en «Registrar visita».
 *   · `DialogoVisita`: registrar una visita de un contacto que ya existe.
 *   · `ListaVisitas`: las visitas de un contacto en su ficha, con quitar (quien la anotó o el administrador).
 */
import { useCallback, useEffect, useState } from 'react'
import Autocomplete from '@mui/material/Autocomplete'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import IconButton from '@mui/material/IconButton'
import InputBase from '@mui/material/InputBase'
import TextField from '@mui/material/TextField'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import AddIcon from '@mui/icons-material/Add'
import CloseIcon from '@mui/icons-material/Close'
import { api } from '../../api'
import { esAdmin } from '../../navegacion'
import { idDelToken } from '@qillqa/rimay/publico'
import { ETIQUETAS_PROPUESTAS, colorEtiqueta, plano } from './contactos'
import { TITULO_GRUPO } from './estilos'


export interface Visita {
  id: number
  persona_id: number
  fecha: string
  motivo: string
  donde: string
  registro: string
  registrado_por: number | null
}

export interface DatosVisita {
  fecha: string
  motivo: string
  donde: string
}

/** Hoy en la hora del Perú, AAAA-MM-DD. */
export function hoyLocal(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date())
}

export const visitaVacia = (): DatosVisita => ({ fecha: hoyLocal(), motivo: '', donde: '' })

const DONDE = ['Despacho', 'Oficina', 'Semana de representación', 'Actividad en la provincia']

const dma = (iso: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '')

/** Una pastilla tenue con su punto de color: elegida, con el borde y un velo del color. */
export function PastillaEtiqueta({ nombre, elegida, alPulsar, titulo, cuenta }: {
  nombre: string
  elegida?: boolean
  alPulsar?: () => void
  titulo?: string
  cuenta?: number
}) {
  const color = colorEtiqueta(nombre)
  const contenido = (
    <ButtonBase
      onClick={alPulsar}
      aria-pressed={alPulsar ? Boolean(elegida) : undefined}
      sx={{
        display: 'inline-flex', alignItems: 'center', gap: 0.75, flexShrink: 0, height: 28, px: 1.25, borderRadius: 14,
        fontSize: 13, lineHeight: 1, whiteSpace: 'nowrap', color: 'text.primary', border: '1px solid',
        borderColor: elegida ? color : 'divider', bgcolor: elegida ? `${color}1A` : 'background.paper',
        transition: 'background-color .15s, border-color .15s', '&:hover': { borderColor: color },
      }}
    >
      <Box component="span" sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: color, opacity: elegida ? 1 : 0.7 }} />
      {nombre}
      {cuenta !== undefined && <Box component="span" sx={{ color: 'text.secondary' }}>{cuenta}</Box>}
    </ButtonBase>
  )
  return titulo ? <Tooltip title={titulo} disableInteractive>{contenido}</Tooltip> : contenido
}

export function ElegirEtiquetas({ valor, otras, alCambiar }: {
  valor: string[]
  /** Las etiquetas del equipo que no son propuestas (para elegirlas también). */
  otras: string[]
  alCambiar: (v: string[]) => void
}) {
  const [nueva, setNueva] = useState<string | null>(null)
  const tiene = (e: string) => valor.some((x) => plano(x) === plano(e))
  const alternar = (e: string) => alCambiar(tiene(e) ? valor.filter((x) => plano(x) !== plano(e)) : [...valor, e])
  const propuestas = ETIQUETAS_PROPUESTAS.map((e) => e.nombre)
  // A la vista, solo las propuestas y las que la ficha ya lleva (2026-10-27: mostrar todas las del equipo abrumaba);
  // las demás se encuentran al escribir en «Otra», que las sugiere.
  const delEquipo = valor.filter((e, i, a) => !propuestas.some((p) => plano(p) === plano(e)) && a.findIndex((x) => plano(x) === plano(e)) === i)
  const sugeridas = otras.filter((e) => !propuestas.some((p) => plano(p) === plano(e)) && !tiene(e))
  const agregar = () => {
    const t = (nueva ?? '').trim().slice(0, 40)
    if (t && !tiene(t)) alCambiar([...valor, t])
    setNueva(null)
  }
  return (
    <Box>
      <Typography component="div" sx={{ ...TITULO_GRUPO, mb: 1 }}>Etiquetas</Typography>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
        {ETIQUETAS_PROPUESTAS.map((e) => (
          <PastillaEtiqueta key={e.nombre} nombre={e.nombre} titulo={e.ayuda} elegida={tiene(e.nombre)} alPulsar={() => alternar(e.nombre)} />
        ))}
        {delEquipo.map((e) => <PastillaEtiqueta key={e} nombre={e} elegida={tiene(e)} alPulsar={() => alternar(e)} />)}
        {nueva === null ? (
          <ButtonBase onClick={() => setNueva('')} sx={{ height: 28, px: 1.25, borderRadius: 14, fontSize: 13, color: 'text.secondary', border: '1px dashed', borderColor: 'divider', gap: 0.5 }}>
            <AddIcon sx={{ fontSize: 16 }} /> Otra
          </ButtonBase>
        ) : (
          <Box sx={{ display: 'inline-flex', alignItems: 'center', height: 28, pl: 1.25, pr: 0.25, borderRadius: 14, border: '1px solid', borderColor: 'primary.main' }}>
            <InputBase autoFocus value={nueva} onChange={(e) => setNueva(e.target.value)} placeholder="Nombre de la etiqueta"
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); agregar() } if (e.key === 'Escape') setNueva(null) }}
              onBlur={agregar} inputProps={{ maxLength: 40, 'aria-label': 'Nombre de la etiqueta nueva', list: 'etiquetas-del-equipo' }} sx={{ fontSize: 13, width: 170 }} />
            <datalist id="etiquetas-del-equipo">{sugeridas.map((e) => <option key={e} value={e} />)}</datalist>
            <IconButton size="small" onMouseDown={(e) => e.preventDefault()} onClick={() => setNueva(null)} aria-label="Cancelar"><CloseIcon sx={{ fontSize: 16 }} /></IconButton>
          </Box>
        )}
      </Box>
    </Box>
  )
}

export function CamposVisita({ valor, alCambiar }: { valor: DatosVisita; alCambiar: (v: DatosVisita) => void }) {
  return (
    <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: '160px minmax(0, 1fr)' } }}>
      <TextField label="Fecha de la visita" type="date" value={valor.fecha} onChange={(e) => alCambiar({ ...valor, fecha: e.target.value })}
        InputLabelProps={{ shrink: true }} size="small" />
      <Autocomplete freeSolo options={DONDE} value={valor.donde} onInputChange={(_, v) => alCambiar({ ...valor, donde: v })}
        renderInput={(params) => <TextField {...params} size="small" label="Dónde se le atendió" />} />
      <TextField label="Motivo" value={valor.motivo} onChange={(e) => alCambiar({ ...valor, motivo: e.target.value })}
        placeholder="Pedido de apoyo, invitación, queja…" multiline maxRows={4} size="small" sx={{ gridColumn: { sm: '1 / -1' } }} inputProps={{ maxLength: 2000 }} />
    </Box>
  )
}

export async function registrarVisita(personaId: number, v: DatosVisita): Promise<Visita> {
  return api<Visita>(`/api/directorio/personas/${personaId}/visitas`, { method: 'POST', body: JSON.stringify(v) })
}

export function DialogoVisita({ persona, alCerrar, alRegistrada }: {
  persona: { id: number; nombre: string } | null
  alCerrar: () => void
  alRegistrada: (v: Visita) => void
}) {
  const [v, setV] = useState<DatosVisita>(visitaVacia())
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)
  useEffect(() => { if (persona) { setV(visitaVacia()); setError('') } }, [persona])
  if (!persona) return null
  const guardar = async () => {
    setGuardando(true)
    setError('')
    try {
      alRegistrada(await registrarVisita(persona.id, v))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo registrar la visita.')
    } finally {
      setGuardando(false)
    }
  }
  return (
    <Dialog open onClose={guardando ? undefined : alCerrar} fullWidth maxWidth="xs">
      <DialogTitle sx={{ pb: 0.5 }}>Visita de {persona.nombre}</DialogTitle>
      <DialogContent sx={{ pt: '8px !important' }}>
        <CamposVisita valor={v} alCambiar={setV} />
        {error && <Typography variant="body2" color="error" sx={{ mt: 1 }}>{error}</Typography>}
      </DialogContent>
      <DialogActions>
        <Button onClick={alCerrar} disabled={guardando}>Cancelar</Button>
        <Button variant="contained" disableElevation onClick={() => void guardar()} disabled={guardando || !v.fecha}>Registrar</Button>
      </DialogActions>
    </Dialog>
  )
}

export function ListaVisitas({ personaId, version, alAvisar }: { personaId: number; version: number; alAvisar: (tipo: 'success' | 'error', texto: string) => void }) {
  const [lista, setLista] = useState<Visita[] | null>(null)
  const yo = idDelToken(localStorage.getItem('qillqa_token'))
  const admin = esAdmin()
  const cargar = useCallback(() => {
    api<Visita[]>(`/api/directorio/personas/${personaId}/visitas`).then(setLista).catch(() => setLista([]))
  }, [personaId])
  useEffect(() => { setLista(null); cargar() }, [cargar, version])
  const quitar = async (v: Visita) => {
    try {
      await api(`/api/directorio/visitas/${v.id}`, { method: 'DELETE' })
      cargar()
    } catch (e) {
      alAvisar('error', e instanceof Error ? e.message : 'No se pudo quitar la visita.')
    }
  }
  if (!lista?.length) return null
  return (
    <Box sx={{ mt: 2 }}>
      <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 0.5 }}>
        Visitas · {lista.length}
      </Typography>
      <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 3, bgcolor: 'background.paper' }}>
        {lista.map((v, i) => (
          <Box key={v.id} sx={{ display: 'flex', gap: 1.5, alignItems: 'flex-start', px: 1.75, py: 1, borderTop: i ? '1px solid' : 'none', borderColor: 'divider' }}>
            <Typography sx={{ fontSize: 14, fontWeight: 600, minWidth: 82, fontVariantNumeric: 'tabular-nums' }}>{dma(v.fecha)}</Typography>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography sx={{ fontSize: 14, overflowWrap: 'anywhere' }}>{v.motivo || 'Sin motivo anotado'}</Typography>
              <Typography variant="caption" color="text.secondary">{[v.donde, v.registro && `anotó ${v.registro}`].filter(Boolean).join(' · ')}</Typography>
            </Box>
            {(admin || (yo && v.registrado_por === yo)) && (
              <Tooltip title="Quitar esta visita">
                <IconButton size="small" onClick={() => void quitar(v)} aria-label={`Quitar la visita del ${dma(v.fecha)}`}><CloseIcon sx={{ fontSize: 16 }} /></IconButton>
              </Tooltip>
            )}
          </Box>
        ))}
      </Box>
    </Box>
  )
}
