/**
 * EDITAR EN MASA (2026-10-28) — lo mismo para varios contactos a la vez (Edison: «marcar varios, o todos los de un
 * grupo, y editarlos en masa: institución, cargo, lugar, etiquetas y destacados; que simule primero y muestre cuántos
 * cambia»). Cada dato tiene su interruptor «Cambiar…»: lo que no se enciende no se toca. «Revisar cambios» pide al
 * servidor la simulación (`POST /api/directorio/personas/masivo`, `simular: true`) y muestra cuántas fichas cambian y
 * en qué; «Aplicar» escribe. Tocar cualquier dato después de revisar obliga a revisar de nuevo.
 */
import { useMemo, useState } from 'react'
import Alert from '@mui/material/Alert'
import Autocomplete from '@mui/material/Autocomplete'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import FormControlLabel from '@mui/material/FormControlLabel'
import Switch from '@mui/material/Switch'
import TextField from '@mui/material/TextField'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import { api } from '../../api'
import type { Institucion, Persona } from '../../directorio'
import CampoSugerido from './CampoSugerido'
import CamposLugar from './CamposLugar'
import { ETIQUETAS_PROPUESTAS, enUso, etiquetasEnUso, plano } from './contactos'
import { PAPEL_LISTA, TITULO_GRUPO } from './estilos'

interface Simulacion { total: number; cambian: number; por_campo: Record<string, number>; muestra: { id: number; nombre: string; campos: string[] }[]; con_cuenta: string[] }

const ROTULO: Record<string, string> = {
  institucion: 'institución', cargo: 'cargo en la institución', organizacion_cargo: 'cargo en la organización', lugar: 'lugar',
  etiquetas: 'etiquetas', destacado: 'destacado',
}

export default function EditarEnMasa({ ids, personas, instituciones, alCerrar, alAplicado }: {
  ids: number[]
  /** Todas las fichas (para sugerir cargos y saber qué etiquetas llevan las elegidas). */
  personas: Persona[]
  instituciones: Institucion[]
  alCerrar: () => void
  alAplicado: (texto: string) => void
}) {
  const tema = useTheme()
  const celular = useMediaQuery(tema.breakpoints.down('sm'))
  const elegidas = useMemo(() => { const s = new Set(ids); return personas.filter((p) => s.has(p.id)) }, [ids, personas])
  const instOrdenadas = useMemo(() => [...instituciones].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' })), [instituciones])
  const cargos = useMemo(() => enUso(personas, (c) => c.cargo), [personas])
  const cargosOrg = useMemo(() => enUso(personas, (c) => c.organizacion_cargo), [personas])
  const etiquetasDeElegidas = useMemo(() => etiquetasEnUso(elegidas).map((e) => e.nombre), [elegidas])
  const etiquetasParaAgregar = useMemo(() => {
    const vistas = new Set<string>()
    return [...ETIQUETAS_PROPUESTAS.map((e) => e.nombre), ...etiquetasEnUso(personas).map((e) => e.nombre)].filter((e) => !vistas.has(plano(e)) && vistas.add(plano(e)))
  }, [personas])

  const [conInst, setConInst] = useState(false)
  const [inst, setInst] = useState<Institucion | null>(null)
  const [conCargo, setConCargo] = useState(false)
  const [cargo, setCargo] = useState('')
  const [conCargoOrg, setConCargoOrg] = useState(false)
  const [cargoOrg, setCargoOrg] = useState('')
  const [conLugar, setConLugar] = useState(false)
  const [lugar, setLugar] = useState({ departamento: '', provincia: '', distrito: '' })
  const [agregar, setAgregar] = useState<string[]>([])
  const [quitar, setQuitar] = useState<string[]>([])
  const [destacar, setDestacar] = useState<'igual' | 'si' | 'no'>('igual')
  const [sim, setSim] = useState<Simulacion | null>(null)
  const [trabajando, setTrabajando] = useState(false)
  const [error, setError] = useState('')

  // Cualquier cambio después de revisar obliga a revisar de nuevo.
  const tocar = <T,>(f: (v: T) => void) => (v: T) => { setSim(null); f(v) }
  const cuerpo = (simular: boolean) => ({
    ids, simular,
    ...(conInst ? { institucion: { id: inst?.id ?? null } } : {}),
    ...(conCargo ? { cargo } : {}),
    ...(conCargoOrg ? { organizacion_cargo: cargoOrg } : {}),
    ...(conLugar ? lugar : {}),
    agregar_etiquetas: agregar, quitar_etiquetas: quitar,
    ...(destacar !== 'igual' ? { destacar: destacar === 'si' } : {}),
  })
  const nada = !conInst && !conCargo && !conCargoOrg && !conLugar && !agregar.length && !quitar.length && destacar === 'igual'

  const enviar = async (simular: boolean) => {
    setTrabajando(true)
    setError('')
    try {
      const r = await api<Simulacion & { aplicado: boolean }>('/api/directorio/personas/masivo', { method: 'POST', body: JSON.stringify(cuerpo(simular)) })
      if (simular) setSim(r)
      else alAplicado(r.cambian === 1 ? 'Se actualizó 1 contacto.' : `Se actualizaron ${r.cambian} contactos.`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo.')
    } finally {
      setTrabajando(false)
    }
  }

  const fila = { display: 'flex', flexDirection: 'column', gap: 1.25 } as const
  const alternarEn = (lista: string[], set: (v: string[]) => void, e: string) => { setSim(null); set(lista.includes(e) ? lista.filter((x) => x !== e) : [...lista, e]) }

  return (
    <Dialog open onClose={trabajando ? undefined : alCerrar} fullWidth maxWidth="sm" fullScreen={celular}>
      <DialogTitle>Editar {ids.length === 1 ? '1 contacto' : `${ids.length} contactos`}</DialogTitle>
      <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
        <Typography variant="body2" color="text.secondary">Encienda solo lo que quiere cambiar en todos; lo demás no se toca.</Typography>

        <Box sx={fila}>
          <FormControlLabel control={<Switch checked={conInst} onChange={(e) => tocar(setConInst)(e.target.checked)} />} label="Cambiar la institución" />
          {conInst && (
            <Autocomplete options={instOrdenadas} value={inst} onChange={(_, v) => tocar(setInst)(v)} slotProps={{ paper: { sx: PAPEL_LISTA } }}
              getOptionLabel={(i) => (i.siglas ? `${i.siglas} · ${i.nombre}` : i.nombre)}
              renderInput={(params) => <TextField {...params} label="Institución" placeholder="Vacío: quitarles la institución" />} />
          )}
        </Box>
        <Box sx={fila}>
          <FormControlLabel control={<Switch checked={conCargo} onChange={(e) => tocar(setConCargo)(e.target.checked)} />} label="Cambiar el cargo en la institución" />
          {conCargo && <CampoSugerido label="Cargo en la institución" valor={cargo} alCambiar={tocar(setCargo)} opciones={cargos} placeholder="Vacío: borrarlo" />}
        </Box>
        <Box sx={fila}>
          <FormControlLabel control={<Switch checked={conCargoOrg} onChange={(e) => tocar(setConCargoOrg)(e.target.checked)} />} label="Cambiar el cargo en la organización" />
          {conCargoOrg && <CampoSugerido label="Cargo en la organización" valor={cargoOrg} alCambiar={tocar(setCargoOrg)} opciones={cargosOrg} placeholder="Vacío: borrarlo" />}
        </Box>
        <Box sx={fila}>
          <FormControlLabel control={<Switch checked={conLugar} onChange={(e) => tocar(setConLugar)(e.target.checked)} />} label="Cambiar el lugar" />
          {conLugar && (
            <CamposLugar valor={lugar} conCentro={false} alCambiar={(x) => { setSim(null); setLugar((l) => ({ ...l, ...x }) as typeof l) }} />
          )}
        </Box>

        <Box sx={fila}>
          <Typography sx={TITULO_GRUPO}>Agregar etiquetas</Typography>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
            {etiquetasParaAgregar.map((e) => (
              <Chip key={e} size="small" label={e} onClick={() => alternarEn(agregar, setAgregar, e)}
                color={agregar.includes(e) ? 'primary' : 'default'} variant={agregar.includes(e) ? 'filled' : 'outlined'} />
            ))}
          </Box>
        </Box>
        {etiquetasDeElegidas.length > 0 && (
          <Box sx={fila}>
            <Typography sx={TITULO_GRUPO}>Quitar etiquetas</Typography>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
              {etiquetasDeElegidas.map((e) => (
                <Chip key={e} size="small" label={e} onClick={() => alternarEn(quitar, setQuitar, e)}
                  color={quitar.includes(e) ? 'primary' : 'default'} variant={quitar.includes(e) ? 'filled' : 'outlined'} />
              ))}
            </Box>
          </Box>
        )}
        <Box sx={fila}>
          <Typography sx={TITULO_GRUPO}>Destacados</Typography>
          <ToggleButtonGroup exclusive size="small" value={destacar} onChange={(_, v) => { if (v) tocar(setDestacar)(v) }}>
            <ToggleButton value="igual" sx={{ textTransform: 'none', px: 1.5 }}>No cambiar</ToggleButton>
            <ToggleButton value="si" sx={{ textTransform: 'none', px: 1.5 }}>Destacarlos</ToggleButton>
            <ToggleButton value="no" sx={{ textTransform: 'none', px: 1.5 }}>Quitarles el destacado</ToggleButton>
          </ToggleButtonGroup>
        </Box>

        {sim && (
          <Alert severity={sim.cambian ? 'info' : 'success'} variant="outlined">
            {sim.cambian === 0 ? 'Con esto no cambia ninguno de los elegidos.' : (
              <>
                <b>Cambian {sim.cambian} de {sim.total}</b>:{' '}
                {Object.entries(sim.por_campo).map(([k, n]) => `${ROTULO[k] ?? k} ${n}`).join(' · ')}.
                {sim.muestra.length > 0 && (
                  <Box component="ul" sx={{ m: 0, mt: 0.75, pl: 2.5 }}>
                    {sim.muestra.map((m) => <li key={m.id}>{m.nombre}: {m.campos.map((c) => ROTULO[c] ?? c).join(', ')}</li>)}
                    {sim.cambian > sim.muestra.length && <li>y {sim.cambian - sim.muestra.length} más</li>}
                  </Box>
                )}
              </>
            )}
            {sim.con_cuenta.length > 0 && (
              <Box sx={{ mt: 0.75 }}>
                {sim.con_cuenta.length === 1 ? `${sim.con_cuenta[0]} tiene cuenta en Qillqa` : `${sim.con_cuenta.length} tienen cuenta en Qillqa`}: su cargo
                se cambia en Mi perfil o en Administración, aquí no.
              </Box>
            )}
          </Alert>
        )}
        {error && <Alert severity="error">{error}</Alert>}
      </DialogContent>
      <DialogActions sx={{ px: 2, py: 1.25 }}>
        <Button onClick={alCerrar} disabled={trabajando}>Cancelar</Button>
        {sim && sim.cambian > 0 ? (
          <Button variant="contained" disableElevation onClick={() => void enviar(false)} disabled={trabajando}>
            {trabajando ? 'Aplicando…' : `Aplicar a ${sim.cambian}`}
          </Button>
        ) : (
          <Button variant="contained" disableElevation onClick={() => void enviar(true)} disabled={trabajando || nada}>
            {trabajando ? 'Revisando…' : 'Revisar cambios'}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  )
}
