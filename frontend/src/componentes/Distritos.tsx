/**
 * DISTRITOS Y SUS ANIVERSARIOS (Edison 2026-10-06: «aniversarios de los
 * distritos de Ayacucho»). Datos públicos del INEI con su norma y fecha de
 * creación (`GET /api/territorio/*`, servicios/territorio.py).
 *
 * El aniversario es el de la fecha jurídica de creación: muchos distritos
 * celebran otro día (fiesta patronal, acuerdo municipal), así que se dice «por
 * su ley de creación» y no se presenta como fecha oficial de celebración.
 *
 * Desde el 2026-11-25 (Edison: «¿por qué no puedo editar las fechas aquí?»)
 * cada fila tiene su lápiz: la FECHA DE CELEBRACIÓN se pone o se corrige a mano,
 * con el motivo, y manda sobre la jurídica para los avisos del Inicio y la
 * moción de saludo. El catálogo del INEI no se toca (sigue a la vista) y la
 * fecha puesta se quita para volver a él. Así se saluda a los distritos de la
 * «Época de la Independencia», que no tienen fecha jurídica.
 */
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import Chip from '@mui/material/Chip'
import InputAdornment from '@mui/material/InputAdornment'
import LinearProgress from '@mui/material/LinearProgress'
import Button from '@mui/material/Button'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import Switch from '@mui/material/Switch'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import IconButton from '@mui/material/IconButton'
import TextField from '@mui/material/TextField'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import SearchIcon from '@mui/icons-material/Search'
import CakeOutlinedIcon from '@mui/icons-material/CakeOutlined'
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import { api } from '../api'
import { referenciaPagina } from '@qillqa/tiqsi/apa'

// Las fuentes de las fechas de creación, en APA 7 (2026-11-16, docs/decisiones.md §Toda fuente, en APA 7): el cuadro del
// INEI que cita cada fila del catálogo (qillqasqa/catalogos/distritos_*.csv, «Lib0362») y El Peruano para los recientes.
// Sin año de edición conocido, «s. f.».
const FUENTES_DISTRITOS = [
  referenciaPagina('Directorio Nacional de Municipalidades: Dispositivo legal de creación del distrito', 'Instituto Nacional de Estadística e Informática',
    '', '', 'https://proyectos.inei.gob.pe/web/biblioineipub/bancopub/Est/Lib0362/', null),
  `Para los recientes: ${referenciaPagina('Normas legales', 'Empresa Peruana de Servicios Editoriales', '', 'Diario Oficial El Peruano',
    'https://diariooficial.elperuano.pe/Normas', null)}`,
]

/** La fecha que el despacho puso a mano, cuando la del catálogo no sirve (2026-11-25). */
export interface Celebracion {
  dia: number
  mes: number
  anio: number | null
  motivo: string
  quien?: string
  cuando?: string
}

export interface Distrito {
  id: number
  departamento: string
  provincia: string
  distrito: string
  norma: string
  creacion: string
  observacion: string
  anio: number | null
  mes: number | null
  dia: number | null
  faltan: number | null
  /** Puesta a mano: manda sobre la del catálogo. */
  celebracion?: Celebracion
  /** Solo en /aniversarios. */
  anios?: number | null
  fecha_aniversario?: string
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre']
const diaMes = (d: Distrito) => (d.mes && d.dia ? `${d.dia} de ${MESES[d.mes - 1]}` : '')
const cuando = (faltan: number) => (faltan === 0 ? 'hoy' : faltan === 1 ? 'mañana' : `en ${faltan} días`)

interface Saludos {
  activo: boolean
  dias_antes: number
  encargado_id: number | null
  encargado: string
  cuentas: { id: number; nombre: string }[]
  /** «2026|Huamanga|Acocro» → id del borrador ya creado. */
  hechos: Record<string, number>
}

/** El año del próximo aniversario (el de la clave de su moción). */
const anioDe = (faltan: number) => new Date(Date.now() + faltan * 86_400_000).getFullYear()

/**
 * Las mociones de saludo automáticas (2026-10-27, Edison: «que unos días antes se genere como borrador»): lo
 * automático se ve y se apaga aquí. El servidor prepara el borrador de la moción de cada aniversario
 * (servicios/saludos_aniversario.py de Qillqasqa); cambiarlo es del administrador.
 */
function SaludosAutomaticos({ datos, alCambiar }: { datos: Saludos; alCambiar: (d: Saludos) => void }) {
  const admin = localStorage.getItem('qillqa_rol') === 'administrador'
  const poner = (cambio: Partial<Saludos>) => {
    api<Saludos>('/api/ajustes/saludos-aniversario', { method: 'PUT', body: JSON.stringify(cambio) }).then(alCambiar).catch(() => {})
  }
  const preparadas = Object.keys(datos.hechos).length
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mb: 1.5, px: 1.5, py: 0.75, border: '1px solid', borderColor: 'divider', borderRadius: 2, bgcolor: 'background.paper' }}>
      <DescriptionOutlinedIcon fontSize="small" sx={{ color: 'text.secondary' }} />
      <Typography variant="body2" sx={{ fontWeight: 600 }}>Mociones de saludo automáticas</Typography>
      {admin ? <Switch size="small" checked={datos.activo} onChange={(e) => poner({ activo: e.target.checked })} inputProps={{ 'aria-label': 'Mociones de saludo automáticas' }} /> : null}
      <Typography variant="body2" color="text.secondary" sx={{ flex: '1 1 260px' }}>
        {datos.activo ? 'El borrador se prepara solo' : 'Apagadas: se preparan a pedido, desde la fecha de cada distrito'}
        {datos.activo && !admin && ` ${datos.dias_antes} días antes del aniversario, a cargo de ${datos.encargado || 'nadie'}`}
        {preparadas ? ` · ${preparadas} preparada${preparadas === 1 ? '' : 's'}` : ''}
      </Typography>
      {admin && datos.activo && (
        <>
          <TextField select size="small" variant="standard" value={datos.dias_antes} onChange={(e) => poner({ dias_antes: Number(e.target.value) })} inputProps={{ 'aria-label': 'Días antes' }}>
            {[7, 10, 15, 20, 30].map((n) => <MenuItem key={n} value={n}>{n} días antes</MenuItem>)}
          </TextField>
          <TextField select size="small" variant="standard" value={datos.encargado_id ?? ''} onChange={(e) => poner({ encargado_id: Number(e.target.value) || null })} inputProps={{ 'aria-label': 'A cargo de' }} sx={{ minWidth: 160 }}
            SelectProps={{ displayEmpty: true, renderValue: (v) => (v ? datos.cuentas.find((c) => c.id === v)?.nombre ?? '' : `A cargo de ${datos.encargado || 'administración'}`) }}>
            <MenuItem value="">Administración</MenuItem>
            {datos.cuentas.map((c) => <MenuItem key={c.id} value={c.id}>{c.nombre}</MenuItem>)}
          </TextField>
        </>
      )}
    </Box>
  )
}

/**
 * PONER O CORREGIR LA FECHA de un distrito (2026-11-25). El día y el mes son el
 * aniversario que se celebra; el año es el de la creación y solo sirve para
 * contar los años (sin él, la moción dice «aniversario» sin número). El motivo
 * es obligatorio: queda a la vista de quien revise el borrador.
 */
function DialogoFecha({ d, alCerrar, alGuardar }: { d: Distrito; alCerrar: () => void; alGuardar: () => void }) {
  const c = d.celebracion
  const [dia, setDia] = useState(String(c?.dia ?? d.dia ?? ''))
  const [mes, setMes] = useState(String(c?.mes ?? d.mes ?? ''))
  const [anio, setAnio] = useState(String(c?.anio ?? d.anio ?? ''))
  const [motivo, setMotivo] = useState(c?.motivo ?? '')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const nDia = Number(dia)
  const valido = nDia >= 1 && nDia <= 31 && Number(mes) >= 1 && motivo.trim().length >= 4
  const enviar = async (quitar = false) => {
    setOcupado(true)
    setError('')
    try {
      await api(`/api/territorio/distritos/${d.id}/fecha`, quitar
        ? { method: 'DELETE' }
        : { method: 'PUT', body: JSON.stringify({ dia: nDia, mes: Number(mes), anio: anio ? Number(anio) : null, motivo: motivo.trim() }) })
      alGuardar()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar la fecha.')
      setOcupado(false)
    }
  }
  return (
    <Dialog open onClose={alCerrar} fullWidth maxWidth="xs">
      <DialogTitle>Fecha de celebración</DialogTitle>
      <DialogContent>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>{d.distrito.replace(' (capital)', '')}</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {d.provincia} · el catálogo del INEI dice «{d.creacion}» y no se modifica. Esta fecha es la que el despacho
          usa para los avisos del Inicio y para su moción de saludo.
        </Typography>
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          <TextField select label="Día" value={dia} onChange={(e) => setDia(e.target.value)} sx={{ flex: '1 1 90px' }}>
            {Array.from({ length: 31 }, (_, i) => i + 1).map((n) => <MenuItem key={n} value={String(n)}>{n}</MenuItem>)}
          </TextField>
          <TextField select label="Mes" value={mes} onChange={(e) => setMes(e.target.value)} sx={{ flex: '1 1 140px' }}>
            {MESES.map((m, i) => <MenuItem key={m} value={String(i + 1)}>{m}</MenuItem>)}
          </TextField>
          <TextField label="Año de creación" type="number" value={anio} onChange={(e) => setAnio(e.target.value)}
            helperText="Opcional: con él se cuentan los años" sx={{ flex: '1 1 140px' }} />
        </Box>
        <TextField label="De dónde sale la fecha" value={motivo} onChange={(e) => setMotivo(e.target.value)}
          placeholder="Acuerdo de concejo, costumbre local, ley…" multiline minRows={2} fullWidth sx={{ mt: 2 }} />
        {c?.quien && (
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5 }}>
            La puso {c.quien}{c.cuando ? ` el ${c.cuando}` : ''}.
          </Typography>
        )}
        {error && <Typography variant="body2" color="error" sx={{ mt: 1.5 }}>{error}</Typography>}
      </DialogContent>
      <DialogActions sx={{ justifyContent: c ? 'space-between' : 'flex-end' }}>
        {c && <Button color="inherit" disabled={ocupado} onClick={() => void enviar(true)} sx={{ textTransform: 'none' }}>Volver al catálogo</Button>}
        <Box>
          <Button color="inherit" disabled={ocupado} onClick={alCerrar} sx={{ textTransform: 'none' }}>Cancelar</Button>
          <Button variant="contained" disabled={!valido || ocupado} onClick={() => void enviar()} sx={{ textTransform: 'none' }}>Guardar</Button>
        </Box>
      </DialogActions>
    </Dialog>
  )
}

/** En el Inicio: los distritos que cumplen años de creación en las próximas dos semanas. */
export function AniversariosProximos({ dias = 15 }: { dias?: number }) {
  const navegar = useNavigate()
  const [lista, setLista] = useState<Distrito[]>([])
  useEffect(() => { api<Distrito[]>(`/api/territorio/aniversarios?dias=${dias}`).then(setLista).catch(() => {}) }, [dias])
  if (!lista.length) return null
  return (
    <Box sx={{ mb: 3 }}>
      <Typography variant="subtitle2" component="h3" sx={{ mb: 1 }}>
        Aniversarios de distritos en los próximos {dias} días ({lista.length})
      </Typography>
      <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2.5, bgcolor: 'background.paper', overflow: 'hidden' }}>
        {lista.slice(0, 6).map((d, i) => (
          <ButtonBase
            key={d.id}
            onClick={() => navegar(`/directorio?pestana=distritos&q=${encodeURIComponent(d.distrito)}`)}
            sx={{ display: 'flex', width: '100%', justifyContent: 'flex-start', textAlign: 'left', gap: 1.5, px: 2, py: 1.1,
              borderTop: i ? '1px solid' : 'none', borderColor: 'divider', '&:hover': { bgcolor: 'action.hover' } }}
          >
            <CakeOutlinedIcon sx={{ color: 'primary.main', fontSize: 20 }} />
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Typography variant="body2" noWrap>
                {d.distrito} <Box component="span" sx={{ color: 'text.secondary' }}>· {d.provincia}</Box>
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {diaMes(d)}{d.anios ? ` · ${d.anios} años de su creación` : ''} · {d.norma}
              </Typography>
            </Box>
            <Chip size="small" variant="outlined" label={cuando(d.faltan ?? 0)} color={d.faltan !== null && d.faltan <= 2 ? 'primary' : 'default'} sx={{ height: 22, fontSize: 12 }} />
          </ButtonBase>
        ))}
        {lista.length > 6 && (
          <ButtonBase onClick={() => navegar('/directorio?pestana=distritos&orden=proximo')} sx={{ width: '100%', py: 1, borderTop: '1px solid', borderColor: 'divider', color: 'primary.main', fontSize: 14, fontWeight: 600 }}>
            Ver los {lista.length}
          </ButtonBase>
        )}
      </Box>
    </Box>
  )
}

/** En el Directorio: todos los distritos, con búsqueda, provincia y orden. */
/** «11-06» de un distrito con fecha (la clave de su día de aniversario). */
const mmdd = (d: Distrito) => (d.mes && d.dia ? `${String(d.mes).padStart(2, '0')}-${String(d.dia).padStart(2, '0')}` : '')

export function TablaDistritos({ qInicial = '', ordenInicial = 'provincia', fechaInicial = '' }: { qInicial?: string; ordenInicial?: string; fechaInicial?: string }) {
  const [todos, setTodos] = useState<Distrito[] | null>(null)
  const [q, setQ] = useState(qInicial)
  const [provincia, setProvincia] = useState('')
  const [orden, setOrden] = useState(ordenInicial === 'proximo' ? 'proximo' : 'provincia')
  const navegar = useNavigate()
  const [saludos, setSaludos] = useState<Saludos | null>(null)
  const [editando, setEditando] = useState<Distrito | null>(null)
  const leerDistritos = () => { api<Distrito[]>('/api/territorio/distritos').then(setTodos).catch(() => setTodos([])) }
  useEffect(leerDistritos, [])
  const leerSaludos = () => { api<Saludos>('/api/ajustes/saludos-aniversario').then(setSaludos).catch(() => {}) }
  useEffect(leerSaludos, [])
  // La moción de saludo A PEDIDO (2026-10-27): de un distrito, una sola para todos los de una fecha o una por cada uno.
  const [menuFecha, setMenuFecha] = useState<{ ancla: HTMLElement; d: Distrito } | null>(null)
  const [preparando, setPreparando] = useState(false)
  const [error, setError] = useState('')
  const delDia = (clave: string) => (todos ?? []).filter((x) => mmdd(x) === clave)
  const preparar = async (grupos: number[][]) => {
    setMenuFecha(null)
    setPreparando(true)
    setError('')
    try {
      const ids: number[] = []
      for (const g of grupos) ids.push((await api<{ id: number }>('/api/territorio/mocion-saludo', { method: 'POST', body: JSON.stringify({ distritos: g }) })).id)
      navegar(ids.length === 1 ? `/documentos/${ids[0]}` : '/documentos')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo preparar la moción.')
      leerSaludos()
    } finally {
      setPreparando(false)
    }
  }
  const opcionesDe = (lista: Distrito[]) => (lista.length > 1
    ? [{ texto: `Una moción para los ${lista.length} distritos`, grupos: [lista.map((x) => x.id)] }, { texto: `Una moción por cada distrito (${lista.length})`, grupos: lista.map((x) => [x.id]) }]
    : [{ texto: 'Preparar su moción de saludo', grupos: [lista.map((x) => x.id)] }])
  const propuesta = fechaInicial ? delDia(fechaInicial) : []
  const provincias = useMemo(() => [...new Set((todos ?? []).map((d) => d.provincia))].sort((a, b) => a.localeCompare(b, 'es')), [todos])
  const lista = useMemo(() => {
    const t = q.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
    const base = (todos ?? []).filter((d) => (!provincia || d.provincia === provincia)
      && (!t || `${d.distrito} ${d.provincia} ${d.norma}`.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').includes(t)))
    return [...base].sort((a, b) => (orden === 'proximo'
      ? (a.faltan ?? 9999) - (b.faltan ?? 9999)
      : a.provincia.localeCompare(b.provincia, 'es') || a.distrito.localeCompare(b.distrito, 'es')))
  }, [todos, q, provincia, orden])

  if (todos === null) return <LinearProgress />
  const conFecha = todos.filter((d) => d.mes && !d.celebracion).length
  const puestas = todos.filter((d) => d.celebracion).length
  return (
    <Box>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5, maxWidth: 900 }} title={`Fuentes:\n${FUENTES_DISTRITOS.join('\n')}\n\nLos de la Época de la Independencia no tienen fecha jurídica; algunos distritos celebran otro día.`}>
        {todos.length} distritos de {provincias.length} provincias; {conFecha} con la fecha de su ley de creación
        {puestas ? `, ${puestas} con la que puso el despacho` : ''}. El lápiz de cada fila pone o corrige la fecha que se celebra.
      </Typography>
      {saludos && <SaludosAutomaticos datos={saludos} alCambiar={setSaludos} />}
      {propuesta.length > 0 && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mb: 1.5, px: 1.5, py: 1, border: '1px solid', borderColor: 'divider', borderRadius: 2, bgcolor: 'background.paper' }}>
          <CakeOutlinedIcon fontSize="small" sx={{ color: 'text.secondary' }} />
          <Typography variant="body2" sx={{ flex: '1 1 240px' }}>
            <b>{diaMes(propuesta[0])}</b>: aniversario de {propuesta.map((x) => x.distrito.replace(' (capital)', '')).join(', ').replace(/, ([^,]*)$/, ' y $1')}.
          </Typography>
          {opcionesDe(propuesta).map((o) => (
            <Button key={o.texto} size="small" variant={o.grupos.length === 1 ? 'contained' : 'outlined'} disabled={preparando} startIcon={<DescriptionOutlinedIcon />} onClick={() => void preparar(o.grupos)} sx={{ textTransform: 'none' }}>{o.texto}</Button>
          ))}
        </Box>
      )}
      {error && <Typography variant="body2" color="error" sx={{ mb: 1 }}>{error}</Typography>}
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 1.5 }}>
        <TextField
          size="small" type="search" placeholder="Distrito, provincia o ley" value={q} onChange={(e) => setQ(e.target.value)}
          sx={{ flex: '1 1 100%', '@media (min-width:600px)': { flex: '1 1 260px' }, bgcolor: 'background.paper' }}
          InputProps={{ sx: { borderRadius: 999 }, startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> }}
        />
        <TextField select size="small" label="Provincia" value={provincia} onChange={(e) => setProvincia(e.target.value)} sx={{ flex: '1 1 150px', maxWidth: { sm: 220 }, bgcolor: 'background.paper' }}>
          <MenuItem value="">Todas</MenuItem>
          {provincias.map((p) => <MenuItem key={p} value={p}>{p}</MenuItem>)}
        </TextField>
        <TextField select size="small" label="Orden" value={orden} onChange={(e) => setOrden(e.target.value)} sx={{ flex: '1 1 150px', maxWidth: { sm: 240 }, bgcolor: 'background.paper' }}>
          <MenuItem value="provincia">Por provincia</MenuItem>
          <MenuItem value="proximo">Aniversario más próximo</MenuItem>
        </TextField>
      </Box>
      <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, bgcolor: 'background.paper', overflow: 'hidden' }}>
        {lista.map((d, i) => (
          <Box key={d.id} sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr) auto', md: 'minmax(0, 1.1fr) minmax(0, 1fr) minmax(0, 1.4fr) 270px' }, gap: { xs: 0.25, md: 2 },
            alignItems: 'center', px: 2, py: 1, borderTop: i ? '1px solid' : 'none', borderColor: 'divider' }}>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>{d.distrito}</Typography>
              <Typography variant="caption" color="text.secondary">{d.provincia}</Typography>
            </Box>
            <Typography variant="body2" sx={{ display: { xs: 'none', md: 'block' } }}>{d.norma}</Typography>
            <Box sx={{ display: { xs: 'none', md: 'block' }, minWidth: 0 }}>
              <Tooltip title={d.observacion} placement="top-start">
                <Typography variant="body2" color="text.secondary">{d.creacion}</Typography>
              </Tooltip>
              {d.celebracion && (
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                  Celebra el {diaMes(d)} · {d.celebracion.motivo}
                </Typography>
              )}
            </Box>
            <Box sx={{ textAlign: 'right', display: 'flex', gap: 0.5, justifyContent: 'flex-end', flexDirection: { xs: 'column', md: 'row' }, alignItems: { xs: 'flex-end', md: 'center' } }}>
              {d.faltan !== null && saludos?.hechos[`${anioDe(d.faltan)}|${d.provincia}|${d.distrito}`] && (
                <Tooltip title="Abrir el borrador de su moción de saludo">
                  <Chip size="small" icon={<DescriptionOutlinedIcon />} label="Moción" onClick={() => navegar(`/documentos/${saludos.hechos[`${anioDe(d.faltan ?? 0)}|${d.provincia}|${d.distrito}`]}`)} sx={{ height: 24, fontSize: 12 }} />
                </Tooltip>
              )}
              {d.faltan !== null ? (
                <Tooltip title="Preparar su moción de saludo">
                  <Chip size="small" variant="outlined" icon={<CakeOutlinedIcon />} label={`${diaMes(d)} · ${cuando(d.faltan)}`} onClick={(e) => setMenuFecha({ ancla: e.currentTarget, d })}
                    color={d.faltan <= 7 ? 'primary' : 'default'} sx={{ height: 24, fontSize: 12 }} />
                </Tooltip>
              ) : null}
              {d.faltan !== null ? (
                <Tooltip title={d.celebracion ? 'Corregir la fecha que se celebra' : 'Poner la fecha que se celebra'}>
                  <IconButton size="small" aria-label={`Fecha de ${d.distrito}`} onClick={() => setEditando(d)}
                    sx={{ width: 32, height: 32, '@media (pointer: coarse)': { width: 44, height: 44 } }}>
                    <EditOutlinedIcon sx={{ fontSize: 18 }} />
                  </IconButton>
                </Tooltip>
              ) : (
                <Tooltip title="Sin fecha jurídica de creación: puede poner la que se celebra">
                  <Button size="small" variant="outlined" color="inherit" startIcon={<EditOutlinedIcon />} onClick={() => setEditando(d)}
                    sx={{ textTransform: 'none', fontSize: 12, color: 'text.secondary', borderColor: 'divider', minHeight: 24, py: 0, '@media (pointer: coarse)': { minHeight: 44 } }}>
                    Poner su fecha
                  </Button>
                </Tooltip>
              )}
            </Box>
          </Box>
        ))}
        {!lista.length && <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', py: 4 }}>Ningún distrito coincide.</Typography>}
      </Box>
      <Menu anchorEl={menuFecha?.ancla ?? null} open={menuFecha !== null} onClose={() => setMenuFecha(null)}>
        {menuFecha && opcionesDe(delDia(mmdd(menuFecha.d)).length > 1 ? delDia(mmdd(menuFecha.d)) : [menuFecha.d]).flatMap((o, i, todas) => [
          ...(i === 0 && todas.length > 1 ? [<MenuItem key="solo" disabled={preparando} onClick={() => void preparar([[menuFecha.d.id]])}>Solo {menuFecha.d.distrito.replace(' (capital)', '')}</MenuItem>] : []),
          <MenuItem key={o.texto} disabled={preparando} onClick={() => void preparar(o.grupos)}>{o.texto}{todas.length > 1 ? ` del ${diaMes(menuFecha.d)}` : ''}</MenuItem>,
        ])}
      </Menu>
      {editando && (
        <DialogoFecha d={editando} alCerrar={() => setEditando(null)}
          alGuardar={() => { setEditando(null); leerDistritos() }} />
      )}
    </Box>
  )
}
