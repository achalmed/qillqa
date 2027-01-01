/**
 * EL FORMULARIO DE UNA INSTITUCIÓN del directorio (alta y edición), como el de los contactos (2026-10-13): lo de siempre
 * a la vista y «Ver más» para el resto. Lo OBVIO de una institución nueva se propone al escribir su nombre (2026-10-27):
 * siglas, tipo, nivel y lugar; se recuerda qué propuso el sistema para no pisar lo que la persona corrigió.
 *
 * Salió de paginas/Directorio.tsx el 2026-10-28 para que la ventana del directorio sobre un documento (Vistazo.tsx)
 * edite con el mismo formulario.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import Alert from '@mui/material/Alert'
import Autocomplete from '@mui/material/Autocomplete'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import FormControlLabel from '@mui/material/FormControlLabel'
import Link from '@mui/material/Link'
import MenuItem from '@mui/material/MenuItem'
import Switch from '@mui/material/Switch'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import { api } from '../../api'
import { cargarUbigeos, conLugarPorDefecto, lugarDesdeNombre } from '../../ubigeo'
import {
  CLASES_INST, NIVELES, ORDEN_TIPOS, TIPO_INST, avisoCorreo, avisoRuc, avisoUrl, nivelPorTipo, parecidas, siglasPropuestas, tipoPropuesto, tipoUno,
  type Institucion,
} from '../../directorio'
import { ETIQUETA_CATEGORIA } from '../DetalleInstitucion'
import CamposLugar from './CamposLugar'
import CampoSugerido from './CampoSugerido'

/** Un bloque de un formulario: título, para qué sirve y sus campos. */
export function Bloque({ titulo, ayuda, children }: { titulo: string; ayuda?: string; children: React.ReactNode }) {
  return (
    <Box sx={{ mb: 2.5 }}>
      <Typography sx={{ fontWeight: 600, fontSize: 14 }}>{titulo}</Typography>
      {ayuda && <Typography variant="caption" color="text.secondary" component="p" sx={{ mb: 1 }}>{ayuda}</Typography>}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))' }, gap: 1.5, mt: ayuda ? 0 : 1 }}>{children}</Box>
    </Box>
  )
}

/** Aviso de posibles duplicados al crear. */
export function Duplicados<T extends { id: number; nombre: string; siglas?: string }>({ lista, alAbrir }: { lista: T[]; alAbrir?: (x: T) => void }) {
  if (!lista.length) return null
  return (
    <Alert severity="warning" sx={{ mb: 2 }}>
      <b>¿Ya existe?</b> Hay {lista.length === 1 ? 'una ficha parecida' : 'fichas parecidas'}; mejor no repetirla.
      <Box component="ul" sx={{ m: 0, mt: 0.5, pl: 2.5 }}>
        {lista.map((x) => (
          <li key={x.id}>
            {x.siglas ? `${x.siglas} · ` : ''}{x.nombre}
            {alAbrir && <Link component="button" onClick={() => alAbrir(x)} sx={{ ml: 1, fontSize: 'inherit' }}>Abrir esa</Link>}
          </li>
        ))}
      </Box>
    </Alert>
  )
}

export default function FormularioInstitucion({ inicial, todas, instAll, alCerrar, alGuardado, alError, alAbrirOtra }: {
  /** La institución a editar (id 0 = nueva, con el lugar por defecto); null = cerrado. */
  inicial: Institucion | null
  /** Las activas: «Depende de». */
  todas: Institucion[]
  /** Todas, inactivas incluidas: duplicados y sectores. */
  instAll: Institucion[]
  alCerrar: () => void
  alGuardado: (r: Institucion, nuevo: boolean) => void
  alError: (texto: string) => void
  /** «Abrir esa»: el posible duplicado. */
  alAbrirOtra?: (id: number) => void
}) {
  const celular = useMediaQuery(useTheme().breakpoints.down('sm'))
  const [edInst, setEdInst] = useState<Institucion | null>(null)
  const autoInst = useRef({ siglas: '', tipo: '', nivel: '', lugarTocado: false })
  // Al abrir: la ficha tal cual; una nueva parte de lo propuesto en blanco y del lugar por defecto.
  useEffect(() => {
    if (!inicial) { setEdInst(null); return }
    setEdInst({ ...inicial })
    if (inicial.id) return
    autoInst.current = { siglas: '', tipo: '', nivel: '', lugarTocado: false }
    void conLugarPorDefecto(inicial).then((x) => setEdInst((prev) => (prev && !prev.id && !prev.departamento ? { ...prev, ...x } : prev)))
  }, [inicial])
  // «Ver más» del formulario: abierto si la ficha ya tiene algo en esos campos.
  const [instMas, setInstMas] = useState(false)
  useEffect(() => {
    if (edInst === null) return
    setInstMas(Boolean(edInst.nivel_gobierno || edInst.categoria || edInst.url_oficial || edInst.ruc || edInst.notas || !edInst.activo))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [edInst?.id, edInst === null])
  const sectores = useMemo(() => {
    const m = new Map<string, string>()
    for (const i of instAll) { const s = (i.sector ?? '').trim(); if (s && !m.has(s.toLowerCase())) m.set(s.toLowerCase(), s) }
    return [...m.values()].sort((a, b) => a.localeCompare(b, 'es'))
  }, [instAll])
  const ponerNombreInst = (nombre: string) => {
    if (!edInst) return
    const siguiente = { ...edInst, nombre }
    if (!edInst.id) {
      const a = autoInst.current
      if (!edInst.siglas.trim() || edInst.siglas === a.siglas) { a.siglas = siglasPropuestas(nombre); siguiente.siglas = a.siglas }
      if (edInst.tipo === 'otro' || edInst.tipo === a.tipo) { a.tipo = tipoPropuesto(nombre); siguiente.tipo = a.tipo || 'otro' }
      if (!edInst.nivel_gobierno || edInst.nivel_gobierno === a.nivel) { a.nivel = nivelPorTipo(siguiente.tipo); siguiente.nivel_gobierno = a.nivel }
      if (!a.lugarTocado) {
        void cargarUbigeos().then((u) => {
          const lugar = lugarDesdeNombre(u, nombre)
          if (lugar) setEdInst((prev) => (prev && prev.nombre === nombre && !autoInst.current.lugarTocado ? { ...prev, ...lugar } : prev))
        }).catch(() => {})
      }
    }
    setEdInst(siguiente)
  }
  const guardarInst = async () => {
    if (!edInst) return
    const nuevo = edInst.id === 0
    try {
      // La procedencia y los pendientes no viajan (2026-10-28): llegan por la API y una ficha abierta no los pisa.
      const { procedencia: _p, pendientes: _q, ...cuerpo } = edInst
      void _p; void _q
      const r = await api<Institucion>(`/api/directorio/instituciones${nuevo ? '' : `/${edInst.id}`}`, { method: nuevo ? 'POST' : 'PUT', body: JSON.stringify(cuerpo) })
      alGuardado({ ...edInst, ...r }, nuevo)
    } catch (e) {
      alError(e instanceof Error ? e.message : 'No se pudo guardar.')
    }
  }
  const instDup = edInst && edInst.id === 0 ? parecidas(instAll, edInst.nombre, edInst.siglas) : []

  return (
    <Dialog open={edInst !== null} onClose={alCerrar} maxWidth="sm" fullWidth fullScreen={celular}>
      <DialogTitle>{edInst?.id ? 'Editar institución' : 'Nueva institución'}</DialogTitle>
      <DialogContent dividers>
        {edInst && (
          <>
            <Duplicados lista={instDup} alAbrir={alAbrirOtra ? (x) => { alCerrar(); alAbrirOtra(x.id) } : undefined} />
            <Bloque titulo="Identificación">
              <TextField label="Nombre oficial" value={edInst.nombre} onChange={(e) => ponerNombreInst(e.target.value)} sx={{ gridColumn: '1 / -1' }} required autoFocus={!edInst.id && !celular}
                helperText={!edInst.id ? 'Con el nombre se proponen las siglas, el tipo, el nivel y el lugar; corrija lo que no cuadre' : undefined} />
              <TextField label="Siglas" value={edInst.siglas} onChange={(e) => setEdInst({ ...edInst, siglas: e.target.value })} placeholder="MINEDU" />
              <TextField select label="Tipo" value={edInst.tipo}
                onChange={(e) => setEdInst({ ...edInst, tipo: e.target.value, clase: CLASES_INST[edInst.clase ?? '']?.tipo === e.target.value ? edInst.clase : '', ...(!edInst.nivel_gobierno || edInst.nivel_gobierno === autoInst.current.nivel ? { nivel_gobierno: (autoInst.current.nivel = nivelPorTipo(e.target.value)) } : {}) })}>
                {ORDEN_TIPOS.map((t) => <MenuItem key={t} value={t}>{TIPO_INST[t].uno}</MenuItem>)}
              </TextField>
              {(edInst.tipo === 'organismo' || edInst.tipo === 'poder') && (
                <TextField select label="Clase" value={edInst.clase ?? ''} onChange={(e) => setEdInst({ ...edInst, clase: e.target.value })} SelectProps={{ displayEmpty: true }} InputLabelProps={{ shrink: true }} sx={{ gridColumn: '1 / -1' }}>
                  <MenuItem value=""><em>Sin indicar</em></MenuItem>
                  {Object.entries(CLASES_INST).filter(([, c]) => c.tipo === edInst.tipo).map(([v, c]) => <MenuItem key={v} value={v}>{c.uno}</MenuItem>)}
                </TextField>
              )}
              <Autocomplete
                sx={{ gridColumn: '1 / -1' }}
                options={todas.filter((t) => t.id !== edInst.id)}
                getOptionLabel={(i) => (i.siglas ? `${i.siglas} · ${i.nombre}` : i.nombre)}
                renderOption={(props, i) => (
                  <li {...props} key={i.id}>
                    <Box>
                      <Typography sx={{ fontSize: 14 }}>{i.siglas ? <b>{i.siglas} · </b> : null}{i.nombre}</Typography>
                      <Typography variant="caption" color="text.secondary">{tipoUno(i.tipo)}{i.region ? ` · ${i.region}` : ''}</Typography>
                    </Box>
                  </li>
                )}
                value={todas.find((t) => t.id === edInst.parent_id) ?? null}
                onChange={(_, v) => setEdInst({ ...edInst, parent_id: v?.id ?? null })}
                renderInput={(params) => <TextField {...params} label="Depende de" placeholder="Vacío si es una entidad (ministerio, gobierno regional…)" helperText="Una dirección u oficina hereda la mesa de partes de su entidad y sale en su organigrama." />}
              />
            </Bloque>
            <Bloque titulo="Contacto">
              <TextField label="Correo institucional" type="email" value={edInst.email} onChange={(e) => setEdInst({ ...edInst, email: e.target.value })} error={Boolean(avisoCorreo(edInst.email))} helperText={avisoCorreo(edInst.email) || 'Envío por correo y constancias'} />
              <TextField label="Teléfono" type="tel" value={edInst.telefono} onChange={(e) => setEdInst({ ...edInst, telefono: e.target.value })} helperText=" " />
              <TextField label="Mesa de partes virtual (URL)" value={edInst.url_mesa_partes} onChange={(e) => setEdInst({ ...edInst, url_mesa_partes: e.target.value })} sx={{ gridColumn: '1 / -1' }} placeholder="https://…" error={Boolean(avisoUrl(edInst.url_mesa_partes))} helperText={avisoUrl(edInst.url_mesa_partes) || 'Envío por la vía virtual'} />
              {/* El correo de la mesa de partes virtual y el horario de atención (2026-10-28). */}
              <TextField label="Correo de mesa de partes" type="email" value={edInst.email_mesa_partes ?? ''} onChange={(e) => setEdInst({ ...edInst, email_mesa_partes: e.target.value })}
                error={Boolean(avisoCorreo(edInst.email_mesa_partes ?? ''))} helperText={avisoCorreo(edInst.email_mesa_partes ?? '') || 'Si recibe documentos por correo, aparte del general'} inputProps={{ maxLength: 200 }} />
              <TextField label="Horario de atención" value={edInst.horario ?? ''} onChange={(e) => setEdInst({ ...edInst, horario: e.target.value })}
                placeholder="L-V 8:00 a 16:30; mesa de partes 8:00 a 15:00" helperText="De la sede y de su mesa de partes presencial" inputProps={{ maxLength: 200 }} />
            </Bloque>
            {/* El lugar por ubigeo (2026-10-27): departamento → provincia → distrito; centro poblado y dirección si aplican. */}
            <Bloque titulo="Lugar" ayuda="La dirección sirve para los oficios en papel y el cargo de recepción">
              <Box sx={{ gridColumn: '1 / -1' }}>
                <CamposLugar valor={edInst} alCambiar={(x) => { autoInst.current.lugarTocado = true; setEdInst({ ...edInst, ...x }) }} />
              </Box>
            </Bloque>
            {!instMas ? (
              <Button onClick={() => setInstMas(true)} sx={{ textTransform: 'none' }}>Ver más</Button>
            ) : (<>
            <Bloque titulo="Más datos">
              <CampoSugerido label="Sector" valor={edInst.sector} alCambiar={(v) => setEdInst({ ...edInst, sector: v })} opciones={sectores} placeholder="Educación, Salud, Interior…" ayuda="Para agrupar y buscar" />
              <TextField select label="Nivel de gobierno" value={edInst.nivel_gobierno} onChange={(e) => setEdInst({ ...edInst, nivel_gobierno: e.target.value })} SelectProps={{ displayEmpty: true }} InputLabelProps={{ shrink: true }}>
                <MenuItem value=""><em>Sin indicar</em></MenuItem>
                {Object.entries(NIVELES).map(([v, t]) => <MenuItem key={v} value={v}>{t}</MenuItem>)}
              </TextField>
              <TextField select label="Categoría en el organigrama (ROF)" value={edInst.categoria} onChange={(e) => setEdInst({ ...edInst, categoria: e.target.value })} SelectProps={{ displayEmpty: true }} InputLabelProps={{ shrink: true }} sx={{ gridColumn: '1 / -1' }}>
                <MenuItem value=""><em>Sin categoría</em></MenuItem>
                {Object.entries(ETIQUETA_CATEGORIA).map(([v, t]) => <MenuItem key={v} value={v}>{t}</MenuItem>)}
              </TextField>
              <TextField label="Portal oficial (URL)" value={edInst.url_oficial} onChange={(e) => setEdInst({ ...edInst, url_oficial: e.target.value })} sx={{ gridColumn: '1 / -1' }} placeholder="https://www.gob.pe/…" error={Boolean(avisoUrl(edInst.url_oficial))} helperText={avisoUrl(edInst.url_oficial) || ' '} />
              <TextField label="RUC" inputMode="numeric" value={edInst.ruc} onChange={(e) => setEdInst({ ...edInst, ruc: e.target.value })} placeholder="20161749126" error={Boolean(avisoRuc(edInst.ruc))} helperText={avisoRuc(edInst.ruc) || 'Trámites administrativos'} />
              <TextField label="Notas" value={edInst.notas} onChange={(e) => setEdInst({ ...edInst, notas: e.target.value })} sx={{ gridColumn: '1 / -1' }} multiline minRows={2} />
              <FormControlLabel
                sx={{ gridColumn: '1 / -1' }}
                control={<Switch checked={edInst.activo} onChange={(e) => setEdInst({ ...edInst, activo: e.target.checked })} />}
                label={edInst.activo ? 'Activa: se sugiere al redactar' : 'Inactiva: no se sugiere (no se borra)'}
              />
            </Bloque>
            </>)}
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={alCerrar}>Cancelar</Button>
        <Button variant="contained" disableElevation onClick={() => void guardarInst()} disabled={!edInst?.nombre.trim()}>{edInst?.id ? 'Guardar' : 'Agregar institución'}</Button>
      </DialogActions>
    </Dialog>
  )
}
