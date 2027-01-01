/**
 * EMISORES (Administración → Emisores; 2026-10-29): quién emite los documentos con las plantillas de la entidad.
 * Edison: «crear para más organizaciones: solo poner el nombre y generar a partir de las plantillas que ya tenemos,
 * con algunos ajustes como cambiar el logo», y «editar todos los componentes de los documentos, incluido el despacho:
 * logo, código, sello, nombres, fondos». El despacho es la primera tarjeta (vacío = su perfil); cada emisor hereda del
 * despacho lo que no llene, así que una mejora de la entidad se ve también en los demás. La lógica vive en Qillqasqa
 * (`qillqasqa/servicios/emisores.py`); aquí solo se edita y se mira la vista previa.
 */
import { useEffect, useState } from 'react'
import { Link as RouterLink } from 'react-router'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import Chip from '@mui/material/Chip'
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
import AddIcon from '@mui/icons-material/Add'
import ApartmentOutlinedIcon from '@mui/icons-material/ApartmentOutlined'
import { api, descargarBlob, subirArchivo } from '../../api'
import { PALETA } from '../../paleta'
import VisorPdf from '../VisorPdf'
import Tarjeta from './Tarjeta'

type Valor = string | number | boolean
interface Emisor {
  id: number
  codigo: string
  nombre: string
  principal: boolean
  activo: boolean
  datos: Record<string, Valor>
}
interface Lista {
  emisores: Emisor[]
  tipos: { codigo: string; nombre: string }[]
}
type Pieza = 'logo' | 'escudo' | 'sello' | 'marca'
type Aviso = (tipo: 'success' | 'error', texto: string) => void

const PIEZAS: { clave: Pieza; titulo: string; apagar?: string; ayuda: string }[] = [
  { clave: 'logo', titulo: 'Logo', ayuda: 'Reemplaza el logo del Congreso en el membrete.' },
  { clave: 'escudo', titulo: 'Escudo', apagar: 'sin_escudo', ayuda: 'Reemplaza el escudo nacional.' },
  { clave: 'sello', titulo: 'Sello', apagar: 'sin_sello', ayuda: 'El sello junto a la firma (PNG con fondo transparente).' },
  { clave: 'marca', titulo: 'Marca de agua', apagar: 'sin_marca', ayuda: 'El fondo de cada hoja; se atenúa al subirla.' },
]

const texto = (v: Valor | undefined) => (v === undefined || v === null ? '' : String(v))
const nombreEnLinea = (n: string) => n.split('\n').map((p) => p.trim()).filter(Boolean).join(' ')

/** La miniatura de una pieza subida (la ruta pide sesión: se trae como blob). */
function Miniatura({ emisor, pieza, version }: { emisor: number; pieza: Pieza; version: number }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    let vivo = true
    let creada = ''
    descargarBlob(`/api/emisores/${emisor}/archivo/${pieza}?v=${version}`)
      .then((b) => {
        creada = URL.createObjectURL(b)
        if (vivo) setUrl(creada)
      })
      .catch(() => setUrl(''))
    return () => {
      vivo = false
      if (creada) URL.revokeObjectURL(creada)
    }
  }, [emisor, pieza, version])
  if (!url) return null
  return <Box component="img" src={url} alt="" sx={{ height: 44, maxWidth: 120, objectFit: 'contain', borderRadius: 1, bgcolor: PALETA.superficieTenue, p: 0.5 }} />
}

function Seccion({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <Box sx={{ mb: 2.5 }}>
      <Typography variant="subtitle2" sx={{ mb: 1 }}>{titulo}</Typography>
      <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>{children}</Box>
    </Box>
  )
}

function Editor({ emisor, despacho, alCerrar, alGuardado, alAvisar }: {
  emisor: Emisor | null
  despacho: Emisor | undefined
  alCerrar: () => void
  alGuardado: (e: Emisor) => void
  alAvisar: Aviso
}) {
  const celular = useMediaQuery(useTheme().breakpoints.down('sm'))
  const [actual, setActual] = useState<Emisor>(
    emisor ?? { id: 0, codigo: '', nombre: '', principal: false, activo: true, datos: {} },
  )
  const [guardando, setGuardando] = useState(false)
  const [version, setVersion] = useState(0)
  const [error, setError] = useState('')
  const principal = actual.principal
  const d = actual.datos
  const poner = (clave: string, valor: Valor) => setActual((a) => ({ ...a, datos: { ...a.datos, [clave]: valor } }))
  // Lo que se hereda de la entidad, como pista en cada campo vacío.
  const heredado = (clave: string, defecto: string) =>
    principal ? defecto : texto(despacho?.datos[clave]) ? `Del despacho: ${texto(despacho?.datos[clave])}` : defecto

  const guardar = async (): Promise<Emisor | null> => {
    setGuardando(true)
    setError('')
    try {
      const cuerpo = JSON.stringify({ codigo: actual.codigo, nombre: actual.nombre, activo: actual.activo, datos: actual.datos })
      const e = actual.id
        ? await api<Emisor>(`/api/emisores/${actual.id}`, { method: 'PUT', body: cuerpo })
        : await api<Emisor>('/api/emisores', { method: 'POST', body: cuerpo })
      setActual(e)
      alGuardado(e)
      return e
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar.')
      return null
    } finally {
      setGuardando(false)
    }
  }

  const subir = async (pieza: Pieza, archivo: File) => {
    const fd = new FormData()
    fd.append('archivo', archivo, archivo.name)
    try {
      const e = await subirArchivo<Emisor>(`/api/emisores/${actual.id}/archivo/${pieza}`, fd)
      // Solo la pieza: lo que se esté editando sin guardar se conserva.
      setActual((a) => ({ ...a, datos: { ...a.datos, [pieza]: e.datos[pieza] } }))
      setVersion((v) => v + 1)
      alGuardado(e)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo subir la imagen.')
    }
  }
  const quitar = async (pieza: Pieza) => {
    try {
      const e = await api<Emisor>(`/api/emisores/${actual.id}/archivo/${pieza}`, { method: 'DELETE' })
      setActual((a) => ({ ...a, datos: Object.fromEntries(Object.entries(a.datos).filter(([k]) => k !== pieza)) }))
      alGuardado(e)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo quitar la imagen.')
    }
  }

  const campo = (clave: string, etiqueta: string, pista = '', extra: object = {}) => (
    <TextField size="small" fullWidth label={etiqueta} value={texto(d[clave])} placeholder={pista}
      InputLabelProps={pista ? { shrink: true } : undefined} onChange={(e) => poner(clave, e.target.value)} {...extra} />
  )
  return (
    <Dialog open onClose={alCerrar} fullScreen={celular} fullWidth maxWidth="md">
      <DialogTitle sx={{ fontSize: 16 }}>{principal ? 'El despacho' : actual.id ? nombreEnLinea(actual.nombre) || 'Emisor' : 'Nuevo emisor'}</DialogTitle>
      <DialogContent dividers>
        {principal && (
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }} title="Vale para los documentos que se compilen desde ahora y para los emisores que no lo cambien.">
            Vacío, sale del perfil de la entidad; lo que llene aquí rige en los próximos documentos. El nombre del año, el contacto y el
            logo del pie se cambian en <Link component={RouterLink} to="/documentos/membrete">Membrete y pie</Link>.
          </Typography>
        )}
        <Seccion titulo="Membrete">
          <TextField size="small" fullWidth multiline minRows={1} label={principal ? 'Nombre en la caja (vacío: el titular)' : 'Nombre en el membrete'}
            value={actual.nombre} onChange={(e) => setActual((a) => ({ ...a, nombre: e.target.value }))}
            helperText="Va en mayúsculas. Un salto de línea corta la caja en dos." />
          {campo('linea', 'Segunda línea de la caja', principal ? 'Vacía: el cargo del titular' : 'Vacía: una sola línea')}
          <TextField select size="small" fullWidth label="Papel membretado" value={texto(d.membrete)} onChange={(e) => poner('membrete', e.target.value)}>
            <MenuItem value="">{principal ? 'El de cada tipo (Congreso)' : 'El de la entidad'}</MenuItem>
            <MenuItem value="congreso">Congreso (escudo y logo del Congreso)</MenuItem>
            <MenuItem value="despacho">Cámara de Diputados (logo de la Cámara)</MenuItem>
          </TextField>
          {/* Los de la entidad, por año, en Gestión documental → Membrete y pie (2026-12-29): cada dato en un solo sitio. */}
          {!principal && campo('lema', 'Lema del año', 'El de la entidad')}
        </Seccion>

        <Seccion titulo="Numeración">
          {!principal && (
            <TextField size="small" fullWidth label="Código del emisor" value={actual.codigo}
              onChange={(e) => setActual((a) => ({ ...a, codigo: e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4) }))}
              helperText={actual.codigo ? `Sus series: ${actual.codigo}OF, ${actual.codigo}OM… desde el 1` : '2 a 4 letras; numera aparte de la entidad'} />
          )}
          {campo('siglas', 'Siglas al final del número', heredado('siglas', 'Las del .env de la entidad'))}
          <TextField select size="small" fullWidth label="Antes del número" value={texto(d.numero_prefijo)} onChange={(e) => poner('numero_prefijo', e.target.value)}>
            <MenuItem value="">{principal ? 'N° (de la casa)' : 'El de la entidad'}</MenuItem>
            <MenuItem value="N°">N°</MenuItem>
            <MenuItem value="N.° ">N.°</MenuItem>
          </TextField>
          <Box sx={{ display: 'flex', gap: 1.5 }}>
            {campo('numero_digitos', 'Dígitos', heredado('numero_digitos', '4'), { inputProps: { inputMode: 'numeric' } })}
            <TextField select size="small" fullWidth label="Antes de las siglas" value={texto(d.sep_siglas)} onChange={(e) => poner('sep_siglas', e.target.value)}>
              <MenuItem value="">{principal ? '«-»' : 'El de la entidad'}</MenuItem>
              <MenuItem value="-">«-»</MenuItem>
              <MenuItem value="/">«/»</MenuItem>
            </TextField>
          </Box>
        </Seccion>

        <Box sx={{ mb: 2.5 }}>
          <Typography variant="subtitle2" sx={{ mb: 1 }}>Imágenes</Typography>
          {!actual.id && <Typography variant="body2" color="text.secondary">Guarde primero el emisor para subir sus imágenes.</Typography>}
          {actual.id > 0 && PIEZAS.filter((p) => !principal || p.clave !== 'sello').map((p) => (
            <Box key={p.clave} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap', py: 1, borderTop: `1px solid ${PALETA.borde}` }}>
              <Box sx={{ flex: '1 1 180px', minWidth: 0 }}>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>{p.titulo}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {d[p.clave] ? p.ayuda : principal ? 'La del perfil de la entidad.' : 'La de la entidad.'}
                </Typography>
              </Box>
              {d[p.clave] && <Miniatura emisor={actual.id} pieza={p.clave} version={version} />}
              {p.apagar && (
                <FormControlLabel sx={{ mr: 0 }} control={<Checkbox size="small" checked={!!d[p.apagar]} onChange={(e) => poner(p.apagar!, e.target.checked)} />}
                  label={<Typography variant="body2">Sin {p.titulo.toLowerCase()}</Typography>} />
              )}
              <Button size="small" variant="outlined" component="label">
                {d[p.clave] ? 'Cambiar' : 'Subir'}
                <input hidden type="file" accept="image/png,image/jpeg" onChange={(e) => { const f = e.target.files?.[0]; if (f) void subir(p.clave, f); e.target.value = '' }} />
              </Button>
              {d[p.clave] && <Button size="small" color="inherit" onClick={() => void quitar(p.clave)}>Quitar</Button>}
            </Box>
          ))}
        </Box>

        <Seccion titulo="Firma">
          {campo('firmante', 'Quién firma', heredado('firmante', 'El titular del perfil'))}
          {campo('cargo_firmante', 'Cargo de quien firma', heredado('cargo_firmante', 'El cargo del titular'))}
        </Seccion>

        <Seccion titulo="Pie de página">
          <TextField select size="small" fullWidth label="Pie" value={texto(d.pie)} onChange={(e) => poner('pie', e.target.value)}>
            <MenuItem value="">{principal ? 'El del perfil (dirección, correo, celular)' : 'El de la entidad'}</MenuItem>
            <MenuItem value="propio">{principal ? 'El de «Membrete y pie»' : 'Propio'}</MenuItem>
            <MenuItem value="folio">Solo el número de página</MenuItem>
          </TextField>
          <Box />
          {!principal && d.pie === 'propio' && (
            <>
              {campo('direccion', 'Dirección')}
              {campo('correo', 'Correo')}
              {campo('celular', 'Celular')}
              {campo('telefono', 'Teléfono')}
            </>
          )}
        </Seccion>

        {!principal && actual.id > 0 && (
          <FormControlLabel control={<Switch checked={actual.activo} onChange={(e) => setActual((a) => ({ ...a, activo: e.target.checked }))} />}
            label={<Typography variant="body2">Activo (se ofrece en «Emite»)</Typography>} />
        )}
        {error && <Alert severity="error" sx={{ mt: 1 }}>{error}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button variant="contained" disabled={guardando} onClick={() => void guardar().then((e) => {
          if (e) alAvisar('success', actual.id ? 'Emisor guardado.' : 'Emisor creado: ya puede subir sus imágenes.')
        })}>Guardar</Button>
      </DialogActions>
    </Dialog>
  )
}

export default function Emisores({ alAvisar }: { alAvisar: Aviso }) {
  const [lista, setLista] = useState<Lista | null>(null)
  const [editando, setEditando] = useState<Emisor | null | 'nuevo'>(null)
  const [tipoVista, setTipoVista] = useState('oficio')
  // La vista previa se muestra en el visor del sistema, dentro de la página (como los informes), no en otra ventana.
  const [vista, setVista] = useState<{ emisor: Emisor; ruta: string } | null>(null)
  const celular = useMediaQuery(useTheme().breakpoints.down('sm'))
  const cargar = () => api<Lista>('/api/emisores').then(setLista).catch(() => setLista({ emisores: [], tipos: [] }))
  useEffect(() => {
    void cargar()
  }, [])

  const vistaPrevia = (e: Emisor) =>
    setVista({ emisor: e, ruta: `/api/emisores/${e.id}/vista-previa?tipo=${tipoVista}&v=${Date.now()}` })

  if (!lista) return null
  const despacho = lista.emisores.find((e) => e.principal)
  return (
    <>
      <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'center', flexWrap: 'wrap', mb: 2 }}>
        <TextField select size="small" label="Vista previa de" value={tipoVista} onChange={(e) => setTipoVista(e.target.value)} sx={{ flex: '1 1 160px', maxWidth: 260 }}>
          {lista.tipos.map((t) => <MenuItem key={t.codigo} value={t.codigo}>{t.nombre}</MenuItem>)}
        </TextField>
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => setEditando('nuevo')}>Nuevo emisor</Button>
      </Box>
      {lista.emisores.map((e) => (
        <Tarjeta
          key={e.id}
          icono={<ApartmentOutlinedIcon />}
          titulo={e.principal ? 'El despacho' : nombreEnLinea(e.nombre)}
          texto={e.principal
            ? (e.nombre || Object.keys(e.datos).length ? 'Con cambios sobre el perfil.' : 'Como el perfil de la entidad.')
            : `Series ${e.codigo}OF, ${e.codigo}OM…${texto(e.datos.siglas) ? ` · siglas ${texto(e.datos.siglas)}` : ' · siglas de la entidad'}`}
          accion={!e.principal && !e.activo ? <Chip size="small" label="Desactivado" variant="outlined" /> : undefined}
        >
          {/* Las acciones debajo: el nombre de una organización es largo y en el celular no cabe al lado. */}
          <Box sx={{ display: 'flex', gap: 1, justifyContent: 'flex-end' }}>
            <Button size="small" color="inherit" onClick={() => vistaPrevia(e)}>Vista previa</Button>
            <Button size="small" variant="outlined" onClick={() => setEditando(e)}>Editar</Button>
          </Box>
        </Tarjeta>
      ))}
      {vista && (
        <Dialog open onClose={() => setVista(null)} fullScreen={celular} fullWidth maxWidth="md">
          <DialogTitle sx={{ fontSize: 16 }}>
            Vista previa · {vista.emisor.principal ? 'El despacho' : nombreEnLinea(vista.emisor.nombre)}
          </DialogTitle>
          <DialogContent dividers sx={{ p: 0, height: { xs: '100%', sm: '75vh' } }}>
            <VisorPdf ruta={vista.ruta} nombre={`vista-previa-${tipoVista}.pdf`}
              vacio={<Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>Compilando la vista previa…</Typography>} />
          </DialogContent>
        </Dialog>
      )}
      {editando && (
        <Editor
          emisor={editando === 'nuevo' ? null : editando}
          despacho={despacho}
          alCerrar={() => setEditando(null)}
          alGuardado={() => void cargar()}
          alAvisar={alAvisar}
        />
      )}
    </>
  )
}
