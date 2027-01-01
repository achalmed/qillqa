/**
 * QUÉ SE HACE CON UN DATO QUE TOCA ACTUALIZAR, igual en la ficha y en el tablero: con formulario, con ayuda de IA, decir que
 * se comprobó y sigue igual, o ajustar a mano cada cuánto se mira, cuándo vence y si le toca a la entidad.
 */
import { useEffect, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import IconButton from '@mui/material/IconButton'
import LinearProgress from '@mui/material/LinearProgress'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import MoreHorizIcon from '@mui/icons-material/MoreHoriz'
import { api } from '../../../api'
import { esAdmin } from '../../../navegacion'
import { avisoUrl } from '../../../directorio'
import DosVias from '../DosVias'
import { cada, esDocumento, hoyIso, promptDe, sobreDeDocumento, type Dicho, type DatosDocumento, type Item, type OrganoPropuesto, type Seguimiento } from './vigencia'

export interface EntidadBreve { id: number; nombre: string; siglas?: string }
export interface AccionesDeVigencia {
  alAgregarPersona?: () => void
  alEditar?: () => void
  alCompletarConIa?: (que: 'funcionarios' | 'contacto', pegado?: string, alGuardar?: () => void) => void
  /** Cargar un documento con el prompt (administración). */
  alCargar?: (documento: string) => void
  /** La propuesta de un documento en el formulario de siempre: una oficina nueva o la que ya está. */
  alRevisarOrgano?: (o: OrganoPropuesto, como: 'nueva' | 'la_que_esta', alGuardar: () => void) => void
  alCambio: () => void
  alAvisar?: (tipo: 'success' | 'error', texto: string) => void
}
export type DatoBreve = Pick<Item, 'clave' | 'nombre' | 'fase'>

const ruta = (id: number, clave: string) => `/api/directorio/conocimiento/instituciones/${id}/seguimiento/${clave}`
export const marcarDato = (id: number, clave: string, cambio: Partial<{ corresponde: boolean | null; revisado_en: string | null; cada_meses: number | null; vence: string | null; nota: string }>) =>
  api(ruta(id, clave), { method: 'PUT', body: JSON.stringify(cambio) })
const mensaje = (e: unknown, si: string) => (e instanceof Error ? e.message : si)

export default function AccionesDeDato({ entidad, dato, alAgregarPersona, alEditar, alCompletarConIa, alCargar, alCambio, alAvisar }: { entidad: EntidadBreve; dato: DatoBreve } & AccionesDeVigencia) {
  const admin = esAdmin()
  const [ancla, setAncla] = useState<HTMLElement | null>(null)
  const [formulario, setFormulario] = useState(false)
  const [ajuste, setAjuste] = useState(false)
  const documento = esDocumento(dato.clave)
  const falta = dato.fase === 'falta' || dato.fase === ''
  const comprobado = async () => {
    setAncla(null)
    try {
      await marcarDato(entidad.id, dato.clave, { revisado_en: hoyIso() })
      alAvisar?.('success', `${dato.nombre}: comprobado hoy.`)
      alCambio()
    } catch (e) { alAvisar?.('error', mensaje(e, 'No se pudo marcar.')) }
  }
  const vias = documento
    ? admin && alCargar && { alFormulario: () => setFormulario(true), alIa: () => alCargar(promptDe(dato.clave)), notaFormulario: 'Su título, su enlace y sus fechas' }
    : dato.clave === 'funcionarios' ? { alFormulario: alAgregarPersona, alIa: alCompletarConIa && (() => alCompletarConIa('funcionarios')) }
      : { alFormulario: alEditar, alIa: alCompletarConIa && (() => alCompletarConIa('contacto')) }
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', flexShrink: 0 }}>
      {vias && <DosVias texto={falta ? 'Cargar' : 'Actualizar'} rotulo={`${falta ? 'Cargar' : 'Actualizar'} ${dato.nombre} de ${entidad.siglas || entidad.nombre}`} {...vias} />}
      {admin && <IconButton size="small" aria-label={`Más sobre ${dato.nombre}`} onClick={(e) => setAncla(e.currentTarget)}><MoreHorizIcon fontSize="small" /></IconButton>}
      <Menu open={Boolean(ancla)} anchorEl={ancla} onClose={() => setAncla(null)}>
        {!falta && <MenuItem onClick={() => void comprobado()}>Lo comprobé hoy y sigue igual</MenuItem>}
        <MenuItem onClick={() => { setAncla(null); setAjuste(true) }}>Ajustar a mano</MenuItem>
      </Menu>
      {formulario && <FormularioDocumento entidad={entidad} dato={dato} alCerrar={() => setFormulario(false)} alGuardado={() => { setFormulario(false); alAvisar?.('success', `${dato.nombre}: guardado.`); alCambio() }} />}
      {ajuste && <AjusteDeDato entidad={entidad} dato={dato} alCerrar={() => setAjuste(false)} alGuardado={() => { setAjuste(false); alCambio() }} />}
    </Box>
  )
}

const fecha = { type: 'date', InputLabelProps: { shrink: true } } as const

/** Un documento a mano: qué es, dónde está y desde cuándo rige. Lo que dice por dentro se carga con su prompt. */
function FormularioDocumento({ entidad, dato, alCerrar, alGuardado }: { entidad: EntidadBreve; dato: DatoBreve; alCerrar: () => void; alGuardado: () => void }) {
  const celular = useMediaQuery(useTheme().breakpoints.down('sm'))
  const [d, setD] = useState<DatosDocumento>({ titulo: dato.nombre, norma: '', url: '', publicado: '', desde: '', hasta: '' })
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const alReves = Boolean(d.desde && d.hasta && d.hasta < d.desde)
  const listo = d.titulo.trim() && d.url.trim() && !avisoUrl(d.url) && !alReves
  const guardar = async () => {
    setOcupado(true); setError('')
    try {
      await api('/api/directorio/conocimiento/aplicar', { method: 'POST', body: JSON.stringify({ texto: sobreDeDocumento(entidad, dato.clave, d, hoyIso()), rechazados: [], estructura: false }) })
      alGuardado()
    } catch (e) { setError(mensaje(e, 'No se pudo guardar.')); setOcupado(false) }
  }
  const campo = (k: keyof DatosDocumento) => ({ value: d[k], onChange: (e: { target: { value: string } }) => setD((x) => ({ ...x, [k]: e.target.value })) })
  return (
    <Dialog open onClose={ocupado ? undefined : alCerrar} maxWidth="sm" fullWidth fullScreen={celular}>
      <DialogTitle sx={{ pb: 0.5 }}>{dato.nombre}<Typography variant="body2" color="text.secondary">{entidad.nombre}</Typography></DialogTitle>
      <DialogContent>
        {error && <Alert severity="error" sx={{ mb: 1.5 }}>{error}</Alert>}
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr 1fr' }, gap: 2, pt: 1 }}>
          <TextField label="Título del documento" {...campo('titulo')} sx={{ gridColumn: '1 / -1' }} required helperText="Tal como está en la portada, con su periodo si lo dice" />
          <TextField label="Enlace oficial" {...campo('url')} sx={{ gridColumn: '1 / -1' }} required placeholder="https://…" error={Boolean(avisoUrl(d.url))} helperText={avisoUrl(d.url) || 'La página o el PDF donde la entidad lo publica'} />
          <TextField label="Norma que lo aprueba" {...campo('norma')} sx={{ gridColumn: '1 / -1' }} placeholder="Resolución Ministerial N.° 123-2026-…" />
          <TextField label="Se publicó" {...fecha} {...campo('publicado')} />
          <TextField label="Rige desde" {...fecha} {...campo('desde')} />
          <TextField label="Rige hasta" {...fecha} {...campo('hasta')} error={alReves} helperText={alReves ? 'Es antes de empezar' : 'Solo si el documento lo dice'} />
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={alCerrar} disabled={ocupado}>Cancelar</Button>
        <Button variant="contained" disableElevation onClick={() => void guardar()} disabled={!listo || ocupado}>Guardar</Button>
      </DialogActions>
    </Dialog>
  )
}

const MESES = [1, 2, 3, 6, 12, 24, 36]

function AjusteDeDato({ entidad, dato, alCerrar, alGuardado }: { entidad: EntidadBreve; dato: DatoBreve; alCerrar: () => void; alGuardado: () => void }) {
  const celular = useMediaQuery(useTheme().breakpoints.down('sm'))
  const [item, setItem] = useState<Item | null>(null)
  const [d, setD] = useState<Dicho & { nota: string }>({ nota: '' })
  const [error, setError] = useState('')
  useEffect(() => {
    api<Seguimiento>(`/api/directorio/conocimiento/instituciones/${entidad.id}/seguimiento`).then((s) => {
      const i = s.items.find((x) => x.clave === dato.clave)
      if (!i) throw new Error('Ese dato ya no se sigue en esta entidad.')
      setItem(i); setD({ ...i.dicho, nota: i.nota })
    }).catch((e) => setError(mensaje(e, 'No se pudo leer.')))
  }, [entidad.id, dato.clave])
  const guardar = async (x: Dicho & { nota: string }) => {
    try {
      await marcarDato(entidad.id, dato.clave, { corresponde: x.corresponde ?? null, revisado_en: x.revisado_en || null, cada_meses: x.cada_meses ?? null, vence: x.vence || null, nota: x.nota.trim() })
      alGuardado()
    } catch (e) { setError(mensaje(e, 'No se pudo guardar.')) }
  }
  const documento = esDocumento(dato.clave)
  return (
    <Dialog open onClose={alCerrar} maxWidth="xs" fullWidth fullScreen={celular}>
      <DialogTitle sx={{ pb: 0.5 }}>{dato.nombre}<Typography variant="body2" color="text.secondary">{entidad.nombre}</Typography></DialogTitle>
      <DialogContent>
        {error && <Alert severity="error" sx={{ mb: 1.5 }}>{error}</Alert>}
        {!item && !error && <LinearProgress />}
        {item && (
          <Box sx={{ display: 'grid', gap: 2, pt: 1 }}>
            {documento && (
              <TextField select label="¿Le toca a esta entidad?" value={d.corresponde === undefined ? '' : d.corresponde ? 'si' : 'no'} SelectProps={{ displayEmpty: true }} InputLabelProps={{ shrink: true }}
                onChange={(e) => setD({ ...d, corresponde: e.target.value === '' ? undefined : e.target.value === 'si' })} helperText={item.por_que}>
                <MenuItem value="">Lo que dice la norma</MenuItem>
                <MenuItem value="si">Sí le toca</MenuItem>
                <MenuItem value="no">No le toca</MenuItem>
              </TextField>
            )}
            <TextField select label="Cada cuánto revisarlo" value={d.cada_meses ?? ''} SelectProps={{ displayEmpty: true }} InputLabelProps={{ shrink: true }} onChange={(e) => setD({ ...d, cada_meses: e.target.value === '' ? undefined : Number(e.target.value) })}>
              <MenuItem value="">Como en las demás entidades</MenuItem>
              {MESES.map((m) => <MenuItem key={m} value={m}>{cada(m).replace(/^c/, 'C')}</MenuItem>)}
            </TextField>
            <TextField label="Comprobado el" {...fecha} value={d.revisado_en ?? ''} onChange={(e) => setD({ ...d, revisado_en: e.target.value })} inputProps={{ max: hoyIso() }} />
            {documento && <TextField label="Vence el" {...fecha} value={d.vence ?? ''} onChange={(e) => setD({ ...d, vence: e.target.value })} helperText="Reemplaza a la fecha calculada" />}
            <TextField label="Nota" value={d.nota} onChange={(e) => setD({ ...d, nota: e.target.value })} inputProps={{ maxLength: 300 }} multiline />
          </Box>
        )}
      </DialogContent>
      <DialogActions>
        {item?.a_mano && <Button onClick={() => void guardar({ nota: '' })} sx={{ mr: 'auto' }}>Quitar lo ajustado</Button>}
        <Button onClick={alCerrar}>Cancelar</Button>
        <Button variant="contained" disableElevation disabled={!item} onClick={() => void guardar(d)}>Guardar</Button>
      </DialogActions>
    </Dialog>
  )
}
