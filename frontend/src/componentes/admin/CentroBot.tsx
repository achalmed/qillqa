/**
 * ADMINISTRACIÓN → BOT DE TELEGRAM (2026-11-14, Edison: «un centro de control del bot… solo para el administrador»).
 * Siete secciones en una lista a la izquierda (pestañas en el celular): Estado, Sincronización, Avisos, Programación,
 * Permisos, Temas y Acciones. Cada fila, alineada a una rejilla, con su interruptor a la derecha; una sola acción rellena por sección.
 * API: `/api/admin/bot` (solo el administrador; servicios/centro_bot.py) y, para el interruptor de cada aviso, la de
 * las reglas (`PATCH /api/reglas/{id}`). Lo que un módulo no ofrece todavía se dice, sin inventar datos.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import IconButton from '@mui/material/IconButton'
import List from '@mui/material/List'
import ListItemButton from '@mui/material/ListItemButton'
import ButtonBase from '@mui/material/ButtonBase'
import ListItemText from '@mui/material/ListItemText'
import MenuItem from '@mui/material/MenuItem'
import Switch from '@mui/material/Switch'
import Tab from '@mui/material/Tab'
import Tabs from '@mui/material/Tabs'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import TextField from '@mui/material/TextField'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import ManageAccountsOutlinedIcon from '@mui/icons-material/ManageAccountsOutlined'
import SearchIcon from '@mui/icons-material/Search'
import { api } from '../../api'
import { ESCALA, OBJETIVO, PESO, RADIO } from '../../diseno'
import { PALETA } from '../../paleta'
import { confirmar } from '../Dialogos'
import { condicionDe, condicionTexto } from '../AdminReglas'
import Tarjeta from './Tarjeta'

// --- tipos de la API ------------------------------------------------------------------------------------------------------

interface ErrorEnvio { metodo: string; codigo: number; descripcion: string; en: string }
type Sentido = 'ninguno' | 'salida' | 'entrada' | 'ambos'
interface Sincronia { sentido: Sentido; archivos: boolean; pegados?: boolean; borrar?: boolean; por: string; en: string }
interface EstadoBot {
  activo: boolean; lee_el_grupo: boolean; grupo: string; temas_vinculados: number; crea_temas: boolean; cuentas: number; con_boton: boolean
  pausado: boolean; pausado_por: string; pausado_en: string; ultimo_envio: { metodo?: string; en?: string }; errores: ErrorEnvio[]
  cola: number; cola_desde: string | null
  sincronizacion?: Sincronia
}
interface Variable { nombre: string; para_que: string; puesta: boolean }
interface RespEstado { disponible: boolean; estado: EstadoBot | null; entorno: Variable[]; motivo: string }
interface Aviso { id: number; evento: string; que: string; nombre: string; seccion: string; accion: string; tema: string; tema_nombre: string; condicion: Record<string, unknown>; activa: boolean; de_fabrica: string; ultimo_evento: string | null; interruptor?: 'observatorio' }
interface Envio { evento: string; nombre: string; cuando: string; existe: boolean; reglas: { id: number; nombre: string; tema: string; activa: boolean }[]; activa: boolean; ultimo_evento: string | null; interruptor?: 'observatorio' }
interface Ventana { desde: number; hasta: number; origen: string; de_fabrica: { desde: number; hasta: number }; recordatorios?: { minutos_por_tipo: Record<string, number>; todo_el_dia_vispera: number } }
interface OrdenBot { nombre: string; modulo: string; descripcion: string; escribe: boolean; de_fabrica: string; nivel: string; permitidos: string[]; negados: string[]; intocable: boolean }
interface CuentaQ { usuario: string; nombre: string; rol: string }
interface RespPermisos { disponible: boolean; motivo: string; ordenes: OrdenBot[]; cuentas: { telegram: string; usuario: string }[]; usuarios: CuentaQ[] }
interface Tema { clave: string; nombre: string; seccion: string; descripcion: string; archivado: boolean; en_telegram: boolean; vinculado: boolean; avisos: number; en_uso: boolean; ultimo_mensaje_en: string | null; citas?: { usuario: string; nombre: string }[] }
interface Persona { usuario: string; nombre: string; con_telegram: boolean }
interface RespTemas { disponible: boolean; motivo: string; temas: Tema[]; personas?: Persona[]; puede_citar?: boolean }

const SECCIONES = [
  { id: 'estado', titulo: 'Estado' },
  { id: 'sincronizacion', titulo: 'Sincronización' },
  { id: 'avisos', titulo: 'Avisos' },
  { id: 'programacion', titulo: 'Programación' },
  { id: 'permisos', titulo: 'Permisos' },
  { id: 'temas', titulo: 'Temas' },
  { id: 'acciones', titulo: 'Acciones' },
] as const
type IdSeccion = (typeof SECCIONES)[number]['id']

/** Los sentidos, en el orden de la pantalla (2026-11-21): de lo más cerrado a lo más abierto. */
const SENTIDOS: { id: Sentido; titulo: string; detalle: string }[] = [
  { id: 'ninguno', titulo: 'Sin sincronización', detalle: 'El bot no escribe en el grupo y nada del grupo entra a Qillqa.' },
  { id: 'salida', titulo: 'Solo de Qillqa a Telegram', detalle: 'Los avisos y lo que se escribe en Qillqa salen al grupo; lo del grupo no entra.' },
  { id: 'entrada', titulo: 'Solo de Telegram a Qillqa', detalle: 'Lo que se escribe en el grupo entra al chat; de Qillqa no sale nada.' },
  { id: 'ambos', titulo: 'En ambos sentidos', detalle: 'El chat y el grupo, iguales: lo de un lado aparece en el otro.' },
]
const sentidoTexto = (s?: Sincronia) => !s ? '' : `${SENTIDOS.find((x) => x.id === s.sentido)?.titulo ?? s.sentido}${s.sentido === 'ninguno' ? '' : s.archivos ? ', con archivos' : ', solo mensajes'}`

const NIVELES: Record<string, string> = { equipo: 'Equipo', administrador: 'Solo admin', apagada: 'Apagada' }
const HORAS = Array.from({ length: 25 }, (_, h) => h)

/** Lectura siempre fresca: el estado del bot no se sirve de la caché de lecturas. */
const leer = <T,>(ruta: string) => api<T>(ruta, { signal: new AbortController().signal })
const mensaje = (e: unknown, otro: string) => (e instanceof Error ? e.message : otro)

function cuando(iso?: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString('es-PE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

/** «hace 5 min», «hace 3 h», «ayer» o la fecha. */
function hace(iso?: string | null): string {
  if (!iso) return ''
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return ''
  const s = Math.max(0, (Date.now() - t) / 1000)
  if (s < 60) return 'hace un momento'
  if (s < 3600) return `hace ${Math.round(s / 60)} min`
  if (s < 86400) return `hace ${Math.round(s / 3600)} h`
  if (s < 172800) return 'ayer'
  return `hace ${Math.round(s / 86400)} días`
}

/** Sin tildes ni mayúsculas, para buscar. */
const normalizar = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Dónde sale un aviso, en llano: el tema del chat, el grupo de Telegram o el tema de cada recibido. */
const destinoDe = (a: Aviso) => (a.tema === 'según el recibido' ? 'el tema de cada recibido' : a.tema_nombre ? `«${a.tema_nombre}»` : a.tema ? `«${a.tema}»` : 'sin tema')

// --- piezas de la rejilla -----------------------------------------------------------------------------------------------

/** Una fila alineada: la etiqueta en su columna fija, el valor y, a la derecha, el control. */
function Fila({ etiqueta, detalle, control, tenue }: { etiqueta: React.ReactNode; detalle?: React.ReactNode; control?: React.ReactNode; tenue?: boolean }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, minHeight: OBJETIVO.tactil, py: 0.5, borderBottom: `1px solid ${PALETA.borde}`, opacity: tenue ? 0.6 : 1 }}>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography component="div" sx={{ fontSize: ESCALA.base, fontWeight: PESO.destacado, overflowWrap: 'anywhere' }}>{etiqueta}</Typography>
        {detalle && <Typography component="div" sx={{ fontSize: ESCALA.pequeno, color: PALETA.textoSecundario, overflowWrap: 'anywhere' }}>{detalle}</Typography>}
      </Box>
      {control && <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexShrink: 0 }}>{control}</Box>}
    </Box>
  )
}

/** Un dato: la etiqueta en una columna de ancho fijo (todo queda alineado) y el valor. */
function Dato({ etiqueta, valor }: { etiqueta: string; valor: React.ReactNode }) {
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '128px 1fr', sm: '184px 1fr' }, gap: 1.5, alignItems: 'baseline', py: 0.75, borderBottom: `1px solid ${PALETA.borde}` }}>
      <Typography sx={{ fontSize: ESCALA.nota, color: PALETA.textoSecundario }}>{etiqueta}</Typography>
      <Typography component="div" sx={{ fontSize: ESCALA.base, overflowWrap: 'anywhere' }}>{valor}</Typography>
    </Box>
  )
}

function Rotulo({ children }: { children: React.ReactNode }) {
  return <Typography component="h4" sx={{ fontSize: ESCALA.pequeno, fontWeight: PESO.destacado, color: PALETA.textoSecundario, mt: 2, mb: 0.5, textTransform: 'uppercase', letterSpacing: 0.4 }}>{children}</Typography>
}

function Falta({ texto }: { texto: string }) {
  return <Typography sx={{ fontSize: ESCALA.nota, color: PALETA.textoSecundario, py: 1 }}>{texto}</Typography>
}

// --- secciones ----------------------------------------------------------------------------------------------------------

function Estado({ alAvisar }: { alAvisar: Avisar }) {
  const [r, setR] = useState<RespEstado | null>(null)
  const [comprobado, setComprobado] = useState<{ codigo: number; lineas: string[] } | null>(null)
  const [probando, setProbando] = useState(false)
  useEffect(() => { leer<RespEstado>('/api/admin/bot').then(setR).catch((e) => alAvisar('error', mensaje(e, 'No se pudo leer el estado.'))) }, [alAvisar])
  const comprobar = async () => {
    setProbando(true)
    try { setComprobado(await api('/api/admin/bot/comprobar')) } catch (e) { alAvisar('error', mensaje(e, 'No se pudo comprobar.')) } finally { setProbando(false) }
  }
  if (!r) return <Falta texto="Leyendo…" />
  const e = r.estado
  return (
    <>
      {!r.disponible && <Alert severity="info" sx={{ mb: 1 }}>{r.motivo}</Alert>}
      {e && (
        <>
          <Dato etiqueta="Bot" valor={e.pausado ? `En pausa desde ${cuando(e.pausado_en)}${e.pausado_por ? ` (${e.pausado_por})` : ''}` : e.activo ? (e.lee_el_grupo ? 'Encendido, lee y escribe en el grupo' : 'Encendido, solo escribe') : 'Apagado (sin token)'} />
          {e.sincronizacion && <Dato etiqueta="Sincronización" valor={sentidoTexto(e.sincronizacion)} />}
          <Dato etiqueta="Grupo" valor={e.grupo || 'Sin grupo'} />
          <Dato etiqueta="Temas vinculados" valor={`${e.temas_vinculados}${e.crea_temas ? ' · crea los que faltan' : ''}`} />
          <Dato etiqueta="Cuentas vinculadas" valor={e.cuentas || 'Ninguna: registra todo el grupo'} />
          <Dato etiqueta="Último envío" valor={e.ultimo_envio?.en ? cuando(e.ultimo_envio.en) : 'Ninguno desde el último reinicio'} />
          <Dato etiqueta="Cola pendiente" valor={e.cola ? `${e.cola} copia(s), desde ${cuando(e.cola_desde)}` : 'Vacía'} />
          <Rotulo>Errores recientes</Rotulo>
          {e.errores.length === 0 && <Falta texto="Sin errores desde el último reinicio." />}
          {e.errores.map((x, i) => <Dato key={i} etiqueta={cuando(x.en)} valor={`${x.metodo} · ${x.codigo || 'sin red'} · ${x.descripcion}`} />)}
        </>
      )}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 2 }}>
        <Button variant="outlined" size="small" onClick={() => void comprobar()} disabled={probando || !r.disponible} sx={{ minHeight: OBJETIVO.minimo }}>
          {probando ? 'Preguntando a Telegram…' : 'Comprobar con Telegram'}
        </Button>
      </Box>
      {comprobado && (
        <Alert severity={comprobado.codigo === 0 ? 'success' : comprobado.codigo === 1 ? 'warning' : 'error'} sx={{ mt: 1, '& .MuiAlert-message': { whiteSpace: 'pre-wrap', fontSize: ESCALA.nota } }}>
          {comprobado.lineas.join('\n')}
        </Alert>
      )}
      <Rotulo>Variables del entorno</Rotulo>
      <Typography sx={{ fontSize: ESCALA.pequeno, color: PALETA.textoSecundario, mb: 0.5 }}>Se cambian en el .env del servidor; aquí solo se ve si están puestas.</Typography>
      {r.entorno.map((v) => <Dato key={v.nombre} etiqueta={v.puesta ? 'Puesta' : 'Sin poner'} valor={<><Box component="span" sx={{ fontFamily: 'monospace', fontSize: ESCALA.nota }}>{v.nombre}</Box><Box component="span" sx={{ display: 'block', fontSize: ESCALA.pequeno, color: PALETA.textoSecundario }}>{v.para_que}</Box></>} />)}
    </>
  )
}

/**
 * AVISOS (2026-11-14, Edison: «muy abrumador, que sea fácil de gestionar… interactiva, intuitiva y de fácil manejo»).
 * Cada aviso se nombra por lo que lo dispara, en lenguaje llano (el «que» del vocabulario de eventos), no por el nombre
 * técnico de su regla; debajo, dónde sale y cuándo se disparó por última vez. Se agrupan por módulo o por tema del chat,
 * se buscan, se filtran por encendidos o apagados y cada grupo se enciende o apaga en bloque. El detalle (al tocar la
 * fila) dice qué hace, deja ver lo que saldría y cambiar su texto, su nombre y su condición.
 */
function Avisos({ alAvisar }: { alAvisar: Avisar }) {
  const [datos, setDatos] = useState<{ secciones: string[]; avisos: Aviso[] } | null>(null)
  const [buscar, setBuscar] = useState('')
  const [filtro, setFiltro] = useState<'todos' | 'encendidos' | 'apagados'>('todos')
  const [agrupar, setAgrupar] = useState<'modulo' | 'tema'>('modulo')
  const [abierto, setAbierto] = useState<number | null>(null)
  const cargar = useCallback(() => { leer<{ secciones: string[]; avisos: Aviso[] }>('/api/admin/bot/avisos').then(setDatos).catch((e) => alAvisar('error', mensaje(e, 'No se pudieron leer los avisos.'))) }, [alAvisar])
  useEffect(cargar, [cargar])

  const poner = (ids: number[], activa: boolean) => setDatos((d) => d && { ...d, avisos: d.avisos.map((x) => (ids.includes(x.id) ? { ...x, activa } : x)) })
  const alternar = async (a: Aviso) => {
    try {
      await api(`/api/reglas/${a.id}`, { method: 'PATCH', body: JSON.stringify({ activa: !a.activa }) })
      poner([a.id], !a.activa)
    } catch (e) { alAvisar('error', mensaje(e, 'No se pudo cambiar.')) }
  }
  const enBloque = async (grupo: string, lista: Aviso[], activa: boolean) => {
    const cambian = lista.filter((a) => a.activa !== activa)
    if (!cambian.length) return
    if (!activa && !(await confirmar(`¿Apagar ${cambian.length} aviso(s) de «${grupo}»? Dejan de salir al chat y a Telegram hasta encenderlos.`, { aceptar: 'Apagar' }))) return
    const hechos: number[] = []
    try {
      for (const a of cambian) {
        await api(`/api/reglas/${a.id}`, { method: 'PATCH', body: JSON.stringify({ activa }) })
        hechos.push(a.id)
      }
      alAvisar('success', `${grupo}: ${hechos.length} aviso(s) ${activa ? 'encendidos' : 'apagados'}.`)
    } catch (e) { alAvisar('error', mensaje(e, 'No se pudieron cambiar todos.')) } finally { poner(hechos, activa) }
  }

  const visibles = useMemo(() => {
    const q = normalizar(buscar.trim())
    return (datos?.avisos ?? []).filter((a) =>
      (filtro === 'todos' || (filtro === 'encendidos') === a.activa)
      && (!q || normalizar([a.que, a.nombre, a.tema_nombre, a.tema, a.seccion].join(' ')).includes(q)))
  }, [datos, buscar, filtro])
  const grupos = useMemo(() => {
    const clave = (a: Aviso) => (agrupar === 'modulo' ? a.seccion : destinoDe(a))
    const orden = agrupar === 'modulo' ? (datos?.secciones ?? []) : [...new Set(visibles.map(clave))].sort((x, y) => x.localeCompare(y, 'es'))
    return orden.map((g) => ({ g, lista: visibles.filter((a) => clave(a) === g) })).filter((x) => x.lista.length)
  }, [visibles, agrupar, datos])

  if (!datos) return <Falta texto="Leyendo…" />
  const total = datos.avisos.length
  const encendidos = datos.avisos.filter((a) => a.activa).length
  const aviso = datos.avisos.find((a) => a.id === abierto) ?? null
  return (
    <>
      <Typography sx={{ fontSize: ESCALA.nota, color: PALETA.textoSecundario, mb: 1 }}>
        {total} avisos que el bot cuenta al chat y a Telegram · {encendidos} encendidos. Toque uno para ver qué hace y lo que saldría.
      </Typography>
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center', mb: 1 }}>
        <TextField size="small" placeholder="Buscar un aviso o un tema" value={buscar} onChange={(e) => setBuscar(e.target.value)}
          inputProps={{ 'aria-label': 'Buscar avisos' }} sx={{ flex: '1 1 220px', minWidth: 0 }}
          InputProps={{ startAdornment: <SearchIcon fontSize="small" sx={{ color: PALETA.textoTenue, mr: 0.75 }} /> }} />
        <ToggleButtonGroup size="small" exclusive value={filtro} onChange={(_, v) => v && setFiltro(v)} aria-label="Mostrar">
          <ToggleButton value="todos" sx={{ textTransform: 'none', px: 1.25 }}>Todos</ToggleButton>
          <ToggleButton value="encendidos" sx={{ textTransform: 'none', px: 1.25 }}>Encendidos</ToggleButton>
          <ToggleButton value="apagados" sx={{ textTransform: 'none', px: 1.25 }}>Apagados</ToggleButton>
        </ToggleButtonGroup>
        <TextField select size="small" value={agrupar} onChange={(e) => setAgrupar(e.target.value as 'modulo' | 'tema')} inputProps={{ 'aria-label': 'Agrupar' }} sx={{ width: { xs: '100%', sm: 172 } }}>
          <MenuItem value="modulo">Por módulo</MenuItem>
          <MenuItem value="tema">Por tema del chat</MenuItem>
        </TextField>
      </Box>
      {grupos.length === 0 && <Falta texto={total ? 'Ningún aviso coincide.' : 'Ningún aviso sale al chat.'} />}
      {grupos.map(({ g, lista }) => {
        const prendidos = lista.filter((a) => a.activa).length
        return (
          <Box key={g} component="section" aria-label={g} sx={{ mt: 1.5 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minHeight: OBJETIVO.tactil, borderBottom: `1px solid ${PALETA.bordeFuerte}` }}>
              <Typography component="h4" sx={{ fontSize: ESCALA.base, fontWeight: PESO.destacado, flex: 1, minWidth: 0 }}>
                {g} <Box component="span" sx={{ fontWeight: PESO.normal, color: PALETA.textoSecundario, fontSize: ESCALA.nota }}>· {prendidos} de {lista.length}</Box>
              </Typography>
              <Button size="small" onClick={() => void enBloque(g, lista, prendidos < lista.length)} sx={{ textTransform: 'none', minHeight: OBJETIVO.minimo, color: PALETA.textoSecundario }}>
                {prendidos < lista.length ? 'Encender todos' : 'Apagar todos'}
              </Button>
            </Box>
            {lista.map((a) => (
              <Box key={a.id} sx={{ display: 'flex', alignItems: 'center', gap: 1, borderBottom: `1px solid ${PALETA.borde}` }}>
                <ButtonBase onClick={() => setAbierto(a.id)} aria-label={`Detalle de ${a.que}`}
                  sx={{ flex: 1, minWidth: 0, display: 'block', textAlign: 'left', py: 1, px: 0.5, borderRadius: `${RADIO.pequeno}px`, minHeight: OBJETIVO.tactil, '&:hover': { bgcolor: PALETA.velo } }}>
                  <Typography component="div" sx={{ fontSize: ESCALA.base, fontWeight: PESO.destacado, color: a.activa ? PALETA.texto : PALETA.textoSecundario, overflowWrap: 'anywhere' }}>{a.que}</Typography>
                  <Typography component="div" sx={{ fontSize: ESCALA.pequeno, color: PALETA.textoSecundario, overflowWrap: 'anywhere' }}>
                    {agrupar === 'modulo' ? `Sale en ${destinoDe(a)}` : a.seccion}
                    {Object.keys(a.condicion ?? {}).length ? ' · con condición' : ''}
                    {' · '}{a.ultimo_evento ? `último ${hace(a.ultimo_evento)}` : 'aún no se disparó'}
                  </Typography>
                </ButtonBase>
                <Switch checked={a.activa} onChange={() => void alternar(a)} inputProps={{ 'aria-label': `${a.activa ? 'Apagar' : 'Encender'}: ${a.que}` }} />
              </Box>
            ))}
          </Box>
        )
      })}
      <DetalleAviso aviso={aviso} alCerrar={() => setAbierto(null)} alAlternar={alternar} alGuardado={cargar} alAvisar={alAvisar} />
    </>
  )
}

/** El detalle de un aviso: qué lo dispara, dónde sale, su condición, la vista previa y, si se quiere, su texto. */
function DetalleAviso({ aviso, alCerrar, alAlternar, alGuardado, alAvisar }: { aviso: Aviso | null; alCerrar: () => void; alAlternar: (a: Aviso) => Promise<void>; alGuardado: () => void; alAvisar: Avisar }) {
  const [vista, setVista] = useState<{ texto: string; muestra: boolean; cuando: string | null } | null>(null)
  const [edicion, setEdicion] = useState<{ nombre: string; texto: string; condicion: string } | null>(null)
  const [regla, setRegla] = useState<{ texto: string } | null>(null)
  const id = aviso?.id
  useEffect(() => {
    setVista(null); setEdicion(null); setRegla(null)
    if (id == null) return
    leer<{ texto: string; muestra: boolean; cuando: string | null }>(`/api/admin/bot/avisos/${id}/vista`).then(setVista).catch(() => setVista({ texto: 'No se pudo armar la vista previa.', muestra: false, cuando: null }))
    leer<{ reglas: { id: number; texto: string }[] }>('/api/reglas').then((r) => setRegla(r.reglas.find((x) => x.id === id) ?? null)).catch(() => setRegla(null))
  }, [id])
  const guardar = async () => {
    if (!aviso || !edicion) return
    try {
      await api(`/api/reglas/${aviso.id}`, { method: 'PATCH', body: JSON.stringify({ nombre: edicion.nombre.trim(), texto: edicion.texto, condicion: condicionDe(edicion.condicion) }) })
      alAvisar('success', 'Aviso guardado.')
      setEdicion(null)
      alGuardado()
    } catch (e) { alAvisar('error', mensaje(e, 'No se pudo guardar.')) }
  }
  return (
    <Dialog open={aviso !== null} onClose={alCerrar} fullWidth maxWidth="sm">
      <DialogTitle sx={{ fontSize: ESCALA.destacado }}>{aviso?.que}</DialogTitle>
      <DialogContent dividers sx={{ px: { xs: 1.5, sm: 3 } }}>
        {aviso && (
          <>
            <Fila etiqueta={aviso.activa ? 'Encendido' : 'Apagado'} detalle={aviso.activa ? 'Sale cada vez que ocurre.' : 'No sale hasta encenderlo.'}
              control={<Switch checked={aviso.activa} onChange={() => void alAlternar(aviso)} inputProps={{ 'aria-label': aviso.activa ? 'Apagar este aviso' : 'Encender este aviso' }} />} />
            <Dato etiqueta="Cuándo sale" valor={aviso.que} />
            <Dato etiqueta="Dónde sale" valor={destinoDe(aviso)} />
            <Dato etiqueta="Módulo" valor={aviso.seccion} />
            <Dato etiqueta="Solo si" valor={Object.keys(aviso.condicion ?? {}).length ? condicionTexto(aviso.condicion) : 'Siempre'} />
            <Dato etiqueta="Última vez" valor={aviso.ultimo_evento ? `${cuando(aviso.ultimo_evento)} (${hace(aviso.ultimo_evento)})` : 'Aún no se disparó'} />
            <Dato etiqueta="Regla" valor={<>{aviso.nombre || 'Sin nombre'}{aviso.de_fabrica ? <Box component="span" sx={{ color: PALETA.textoSecundario }}> · de fábrica</Box> : null}</>} />
            <Rotulo>Lo que saldría</Rotulo>
            <Typography sx={{ fontSize: ESCALA.pequeno, color: PALETA.textoSecundario, mb: 0.5 }}>
              {!vista ? 'Armando…' : vista.muestra ? `Con el último caso real (${cuando(vista.cuando)}).` : 'Aún no hubo un caso: así es la plantilla.'}
            </Typography>
            {vista && <Box sx={{ whiteSpace: 'pre-wrap', fontSize: ESCALA.base, bgcolor: PALETA.superficieTenue, border: `1px solid ${PALETA.borde}`, borderRadius: 1, p: 1.5 }}>{vista.texto}</Box>}
            {edicion && (
              <Box sx={{ display: 'grid', gap: 1.5, mt: 2 }}>
                <TextField size="small" label="Nombre de la regla" value={edicion.nombre} onChange={(e) => setEdicion({ ...edicion, nombre: e.target.value })} />
                <TextField size="small" label="Solo si (opcional)" value={edicion.condicion} onChange={(e) => setEdicion({ ...edicion, condicion: e.target.value })}
                  helperText="campo = valor; varios con «y»; varios valores con «|»" placeholder="atencion = responder" />
                <TextField size="small" multiline minRows={3} label="Texto del aviso" value={edicion.texto} onChange={(e) => setEdicion({ ...edicion, texto: e.target.value })}
                  helperText="Vacío: el texto que redacta el sistema. Use {campo} para los datos del evento." />
              </Box>
            )}
          </>
        )}
      </DialogContent>
      <DialogActions>
        {edicion ? (
          <>
            <Button onClick={() => setEdicion(null)}>Cancelar</Button>
            <Button variant="contained" onClick={() => void guardar()}>Guardar</Button>
          </>
        ) : (
          <>
            <Button disabled={!aviso || regla === null} onClick={() => aviso && setEdicion({ nombre: aviso.nombre, texto: regla?.texto ?? '', condicion: condicionTexto(aviso.condicion ?? {}) })}>Cambiar el texto</Button>
            <Button onClick={alCerrar}>Cerrar</Button>
          </>
        )}
      </DialogActions>
    </Dialog>
  )
}

function Programacion({ alAvisar }: { alAvisar: Avisar }) {
  const [datos, setDatos] = useState<{ envios: Envio[]; ventana: Ventana | null; ventana_editable: boolean } | null>(null)
  const [desde, setDesde] = useState(7)
  const [hasta, setHasta] = useState(12)
  const [enviando, setEnviando] = useState(false)
  const cargar = useCallback(() => {
    leer<{ envios: Envio[]; ventana: Ventana | null; ventana_editable: boolean }>('/api/admin/bot/programacion').then((d) => {
      setDatos(d)
      if (d.ventana) { setDesde(d.ventana.desde); setHasta(d.ventana.hasta) }
    }).catch((e) => alAvisar('error', mensaje(e, 'No se pudo leer la programación.')))
  }, [alAvisar])
  useEffect(cargar, [cargar])
  const alternar = async (e: Envio) => {
    try {
      // El Observatorio tiene su propio interruptor (la coyuntura no pasa por reglas de eventos).
      if (e.interruptor === 'observatorio') {
        await api('/api/admin/bot/programacion/observatorio', { method: 'PUT', body: JSON.stringify({ enviar: !e.activa }) })
        alAvisar('success', !e.activa ? 'El Observatorio mandará cada dato nuevo al tema Observatorio.' : 'El Observatorio ya no manda datos al grupo.')
        cargar()
        return
      }
      for (const r of e.reglas) await api(`/api/reglas/${r.id}`, { method: 'PATCH', body: JSON.stringify({ activa: !e.activa }) })
      cargar()
    } catch (x) { alAvisar('error', mensaje(x, 'No se pudo cambiar.')) }
  }
  const guardar = async (quitar = false) => {
    try {
      const v = await api<Ventana>('/api/admin/bot/programacion/ventana', { method: 'PUT', body: JSON.stringify(quitar ? {} : { desde, hasta }) })
      setDatos((d) => d && { ...d, ventana: { ...d.ventana!, ...v } })
      setDesde(v.desde); setHasta(v.hasta)
      alAvisar('success', `La programación sale de ${v.desde}:00 a ${v.hasta}:00.`)
    } catch (x) { alAvisar('error', mensaje(x, 'No se pudo guardar la ventana.')) }
  }
  const reenviar = async () => {
    setEnviando(true)
    try {
      const r = await api<{ enviado: boolean; motivo: string }>('/api/admin/bot/programacion/reenviar', { method: 'POST' })
      alAvisar(r.enviado ? 'success' : 'error', r.motivo)
      cargar()
    } catch (x) { alAvisar('error', mensaje(x, 'No se pudo enviar la programación.')) } finally { setEnviando(false) }
  }
  if (!datos) return <Falta texto="Leyendo…" />
  const v = datos.ventana
  const cambio =v !== null && (desde !== v.desde || hasta !== v.hasta)
  return (
    <>
      <Rotulo>Ventana de la mañana</Rotulo>
      {!v && <Falta texto="Llega con la próxima actualización de la Agenda." />}
      {v && (
        <>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', py: 1 }}>
            <TextField select size="small" label="Desde" value={desde} onChange={(e) => setDesde(Number(e.target.value))} disabled={!datos.ventana_editable} sx={{ width: 104 }}>
              {HORAS.slice(0, 24).map((h) => <MenuItem key={h} value={h}>{h}:00</MenuItem>)}
            </TextField>
            <TextField select size="small" label="Hasta" value={hasta} onChange={(e) => setHasta(Number(e.target.value))} disabled={!datos.ventana_editable} sx={{ width: 104 }}>
              {HORAS.slice(1).map((h) => <MenuItem key={h} value={h} disabled={h <= desde}>{h}:00</MenuItem>)}
            </TextField>
            <Button variant="contained" size="small" onClick={() => void guardar()} disabled={!cambio || hasta <= desde} sx={{ minHeight: OBJETIVO.minimo }}>Guardar</Button>
            {v.origen === 'ajuste' && <Button size="small" onClick={() => void guardar(true)} sx={{ minHeight: OBJETIVO.minimo }}>Volver a la del servidor</Button>}
          </Box>
          <Typography sx={{ fontSize: ESCALA.pequeno, color: PALETA.textoSecundario }}>
            La programación del día y los plazos salen una vez dentro de esta ventana. {v.origen === 'ajuste' ? 'Fijada aquí.' : 'La del servidor.'} De fábrica, de {v.de_fabrica.desde}:00 a {v.de_fabrica.hasta}:00.
          </Typography>
        </>
      )}
      {/* La de hoy, a mano (2026-12-16): cuando la de la mañana ya no está en el grupo, o se quiere mandar ya. Cada cambio de
          la Agenda la pone al día sola; esto vuelve a poner su copia en Telegram con la imagen de ahora. */}
      <Rotulo>La de hoy</Rotulo>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap', py: 1 }}>
        <Button variant="outlined" size="small" disabled={enviando} onClick={() => void reenviar()} sx={{ minHeight: OBJETIVO.minimo }}>
          {enviando ? 'Enviando…' : 'Volver a enviar la de hoy'}
        </Button>
        <Typography sx={{ fontSize: ESCALA.pequeno, color: PALETA.textoSecundario, flex: '1 1 240px' }}>
          Con lo confirmado y publicado en la Agenda ahora; la copia anterior sale del grupo si aún estaba.
        </Typography>
      </Box>
      <Rotulo>Envíos automáticos</Rotulo>
      {datos.envios.map((e) => (
        <Fila key={e.evento} tenue={!e.existe || !e.activa} etiqueta={e.nombre}
          detalle={!e.existe ? 'Llega con su módulo.' : [e.cuando === 'ventana' && v ? `de ${v.desde}:00 a ${v.hasta}:00` : e.cuando, (e.interruptor ? 'observatorio' : e.reglas.map((r) => r.tema).filter(Boolean).join(', ')) || 'sin tema', e.ultimo_evento ? `último ${cuando(e.ultimo_evento)}` : ''].filter(Boolean).join(' · ')}
          control={e.reglas.length > 0 || e.interruptor ? <Switch checked={e.activa} onChange={() => void alternar(e)} inputProps={{ 'aria-label': `Encender ${e.nombre}` }} /> : undefined} />
      ))}
      {v?.recordatorios && (
        <Typography sx={{ fontSize: ESCALA.pequeno, color: PALETA.textoSecundario, mt: 1 }}>
          Recordatorios: cada actividad avisa según su tipo ({Object.entries(v.recordatorios.minutos_por_tipo).map(([t, m]) => `${t.replace(/_/g, ' ')} ${m >= 60 ? `${m / 60} h` : `${m} min`}`).join(', ')}) o según los que fije su ficha; la de todo el día, la víspera a las {v.recordatorios.todo_el_dia_vispera}:00.
        </Typography>
      )}
    </>
  )
}

function Permisos({ alAvisar }: { alAvisar: Avisar }) {
  const [datos, setDatos] = useState<RespPermisos | null>(null)
  const [editando, setEditando] = useState<{ o: OrdenBot; por: Record<string, 'nivel' | 'si' | 'no'> } | null>(null)
  useEffect(() => { leer<RespPermisos>('/api/admin/bot/permisos').then(setDatos).catch((e) => alAvisar('error', mensaje(e, 'No se pudieron leer los permisos.'))) }, [alAvisar])
  const fijar = async (o: OrdenBot, nivel: string, permitidos = o.permitidos, negados = o.negados) => {
    try {
      const fila = await api<OrdenBot>(`/api/admin/bot/permisos/${o.nombre}`, { method: 'PUT', body: JSON.stringify({ nivel, permitidos, negados }) })
      setDatos((d) => d && { ...d, ordenes: d.ordenes.map((x) => (x.nombre === o.nombre ? fila : x)) })
      return true
    } catch (e) { alAvisar('error', mensaje(e, 'No se pudo cambiar el permiso.')); return false }
  }
  const abrir = (o: OrdenBot) => setEditando({ o, por: Object.fromEntries([...o.permitidos.map((u) => [u, 'si']), ...o.negados.map((u) => [u, 'no'])]) })
  const guardar = async () => {
    if (!editando) return
    const { o, por } = editando
    const si = Object.keys(por).filter((u) => por[u] === 'si'), no = Object.keys(por).filter((u) => por[u] === 'no')
    if (await fijar(o, o.nivel, si, no)) setEditando(null)
  }
  const modulos = useMemo(() => [...new Set((datos?.ordenes ?? []).map((o) => o.modulo))], [datos])
  if (!datos) return <Falta texto="Leyendo…" />
  if (!datos.disponible) return <Falta texto={datos.motivo} />
  return (
    <>
      <Rotulo>Cuentas de Telegram vinculadas</Rotulo>
      {datos.cuentas.length === 0 && <Falta texto="Ninguna (TELEGRAM_CUENTAS): todo el grupo consulta, a nombre de la cuenta del bot." />}
      {datos.cuentas.map((c) => <Dato key={c.telegram + c.usuario} etiqueta={`Telegram ${c.telegram}`} valor={datos.usuarios.find((u) => u.usuario === c.usuario)?.nombre || c.usuario} />)}
      {modulos.map((m) => (
        <Box key={m}>
          <Rotulo>{m}</Rotulo>
          {datos.ordenes.filter((o) => o.modulo === m).map((o) => {
            const excepciones = o.permitidos.length + o.negados.length
            return (
              <Fila key={o.nombre} tenue={o.nivel === 'apagada'} etiqueta={`/${o.nombre}`}
                detalle={[o.descripcion, o.escribe ? 'hace cambios' : '', excepciones ? `${excepciones} excepción(es)` : ''].filter(Boolean).join(' · ')}
                control={<>
                  <Tooltip title="Por cuenta"><span><IconButton size="small" onClick={() => abrir(o)} disabled={o.intocable} aria-label={`Permisos por cuenta de /${o.nombre}`} sx={{ width: OBJETIVO.tactil, height: OBJETIVO.tactil }}><ManageAccountsOutlinedIcon fontSize="small" /></IconButton></span></Tooltip>
                  <TextField select size="small" value={o.nivel} onChange={(e) => void fijar(o, e.target.value)} disabled={o.intocable} sx={{ width: { xs: 128, sm: 148 } }} inputProps={{ 'aria-label': `Quién usa /${o.nombre}` }}>
                    {Object.entries(NIVELES).map(([k, t]) => <MenuItem key={k} value={k} disabled={o.de_fabrica === 'administrador' && k === 'equipo'}>{t}</MenuItem>)}
                  </TextField>
                </>} />
            )
          })}
        </Box>
      ))}
      <Dialog open={editando !== null} onClose={() => setEditando(null)} fullWidth maxWidth="sm">
        <DialogTitle sx={{ fontSize: ESCALA.destacado }}>/{editando?.o.nombre}: por cuenta</DialogTitle>
        <DialogContent dividers sx={{ px: { xs: 1.5, sm: 3 } }}>
          <Typography sx={{ fontSize: ESCALA.pequeno, color: PALETA.textoSecundario, mb: 1 }}>
            Hoy: {NIVELES[editando?.o.nivel ?? 'equipo']}. «Permitida» deja pasar a una cuenta del equipo cuando la orden se subió o se apagó; a quien administra no se le niega.
          </Typography>
          {datos.usuarios.map((u) => (
            <Fila key={u.usuario} etiqueta={u.nombre || u.usuario} detalle={`${u.usuario} · ${u.rol}`}
              control={<TextField select size="small" value={editando?.por[u.usuario] ?? 'nivel'} sx={{ width: 148 }} inputProps={{ 'aria-label': `Permiso de ${u.nombre}` }}
                disabled={u.rol === 'administrador' || (editando?.o.de_fabrica === 'administrador')}
                onChange={(e) => setEditando((x) => x && { ...x, por: { ...x.por, [u.usuario]: e.target.value as 'nivel' | 'si' | 'no' } })}>
                <MenuItem value="nivel">Según el nivel</MenuItem>
                <MenuItem value="si">Permitida</MenuItem>
                <MenuItem value="no">Negada</MenuItem>
              </TextField>} />
          ))}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditando(null)}>Cancelar</Button>
          <Button variant="contained" onClick={() => void guardar()}>Guardar</Button>
        </DialogActions>
      </Dialog>
    </>
  )
}

function Temas({ alAvisar }: { alAvisar: Avisar }) {
  const [datos, setDatos] = useState<RespTemas | null>(null)
  const [citando, setCitando] = useState<Tema | null>(null)
  useEffect(() => { leer<RespTemas>('/api/admin/bot/temas').then(setDatos).catch((e) => alAvisar('error', mensaje(e, 'No se pudieron leer los temas.'))) }, [alAvisar])
  if (!datos) return <Falta texto="Leyendo…" />
  if (!datos.disponible) return <Falta texto={datos.motivo} />
  const secciones = [...new Set(datos.temas.map((t) => (t.archivado ? 'Archivados' : t.seccion || 'Sin sección')))]
  return (
    <>
      {secciones.map((s) => (
        <Box key={s}>
          <Rotulo>{s}</Rotulo>
          {datos.temas.filter((t) => (t.archivado ? 'Archivados' : t.seccion || 'Sin sección') === s).map((t) => (
            <Fila key={t.clave || t.nombre} tenue={!t.en_uso} etiqueta={t.nombre}
              detalle={<>
                {[t.descripcion || 'Sin propósito escrito', t.clave].filter(Boolean).join(' · ')}
                {datos.puede_citar && t.clave && t.en_telegram && !t.archivado && (
                  <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', columnGap: 1 }}>
                    <span>{t.citas?.length ? `Cita a ${t.citas.map((c) => c.nombre).join(', ')}` : 'No cita a nadie'}</span>
                    <Button size="small" onClick={() => setCitando(t)} aria-label={`Cambiar a quién cita «${t.nombre}»`} sx={{ minHeight: { xs: OBJETIVO.tactil, sm: 28 }, px: 0.75 }}>Cambiar</Button>
                  </Box>
                )}
              </>}
              control={<Box sx={{ width: { xs: 96, sm: 180 }, textAlign: 'right' }}>
                <Typography sx={{ fontSize: ESCALA.pequeno, fontWeight: PESO.destacado, color: t.en_uso ? PALETA.texto : PALETA.textoSecundario }}>{t.en_uso ? 'En uso' : 'Sin uso'}</Typography>
                <Typography sx={{ fontSize: ESCALA.pequeno, color: PALETA.textoSecundario }}>
                  {!t.en_telegram ? 'No sale a Telegram' : t.vinculado ? 'Con tema en Telegram' : 'Sin tema en Telegram'}{t.avisos ? ` · ${t.avisos} aviso(s)` : ''}
                </Typography>
              </Box>} />
          ))}
        </Box>
      ))}
      {citando && (
        <CitasTema tema={citando} personas={datos.personas ?? []} alCerrar={() => setCitando(null)}
          alGuardar={(citas) => {
            setDatos({ ...datos, temas: datos.temas.map((t) => (t.clave === citando.clave ? { ...t, citas } : t)) })
            alAvisar('success', citas.length ? `«${citando.nombre}» cita a ${citas.map((c) => c.nombre).join(', ')}.` : `«${citando.nombre}» ya no cita a nadie.`)
            setCitando(null)
          }} />
      )}
    </>
  )
}

/** A quién cita el aviso de un tema (2026-12-31, Edison: una persona que ya no trabaja en el despacho seguía citada). */
function CitasTema({ tema, personas, alCerrar, alGuardar }: { tema: Tema; personas: Persona[]; alCerrar: () => void; alGuardar: (citas: { usuario: string; nombre: string }[]) => void }) {
  const [elegidas, setElegidas] = useState<string[]>(() => (tema.citas ?? []).map((c) => c.usuario).filter((u) => personas.some((p) => p.usuario === u && p.con_telegram)))
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const guardar = async () => {
    setOcupado(true)
    setError('')
    try {
      const r = await api<{ citas: { usuario: string; nombre: string }[] }>(`/api/admin/bot/temas/${encodeURIComponent(tema.clave)}/citas`, { method: 'PUT', body: JSON.stringify({ usuarios: elegidas }) })
      alGuardar(r.citas)
    } catch (e) {
      setError(mensaje(e, 'No se pudo guardar.'))
      setOcupado(false)
    }
  }
  return (
    <Dialog open onClose={ocupado ? undefined : alCerrar} maxWidth="xs" fullWidth>
      <DialogTitle>A quién cita «{tema.nombre}»</DialogTitle>
      <DialogContent>
        <Typography sx={{ fontSize: ESCALA.nota, color: PALETA.textoSecundario, mb: 1 }}>
          Telegram le avisa cada vez que sale un mensaje en este tema. Vale desde el siguiente; los ya enviados no cambian.
        </Typography>
        {personas.map((p) => (
          <Fila key={p.usuario} tenue={!p.con_telegram} etiqueta={p.nombre} detalle={p.con_telegram ? undefined : 'Sin Telegram vinculado'}
            control={<Switch checked={elegidas.includes(p.usuario)} disabled={!p.con_telegram || ocupado}
              onChange={(e) => setElegidas((v) => (e.target.checked ? [...v, p.usuario] : v.filter((u) => u !== p.usuario)))}
              inputProps={{ 'aria-label': `Citar a ${p.nombre}` }} />} />
        ))}
        {error && <Alert severity="error" sx={{ mt: 1 }}>{error}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button onClick={alCerrar} disabled={ocupado}>Cancelar</Button>
        <Button variant="contained" disableElevation onClick={() => void guardar()} disabled={ocupado}>Guardar</Button>
      </DialogActions>
    </Dialog>
  )
}

/**
 * SINCRONIZACIÓN (2026-11-21, Edison: el PDF de un recibido salía a Telegram y volvía al chat, y el disco se llena). En
 * qué sentido viaja el chat con el grupo, en una lista de cuatro, y si viajan los archivos. Desde el 2026-11-23 (Edison: «que lo
 * escrito en Telegram ya no entre al chat de Qillqa»), de fábrica solo de Qillqa a Telegram y solo mensajes. «Lo pegado de un
 * prompt» (2026-11-23): si sale al grupo, tal cual, el bloque que el sistema reconoce y registra (apagado: su aviso ya sale en
 * su tema). Cada cambio rige en segundos, sin reiniciar.
 */
function Sincronizacion({ alAvisar }: { alAvisar: Avisar }) {
  const [s, setS] = useState<Sincronia | null>(null)
  const [disponible, setDisponible] = useState(true)
  const [guardando, setGuardando] = useState(false)
  useEffect(() => {
    leer<RespEstado>('/api/admin/bot').then((r) => {
      setS(r.estado?.sincronizacion ?? null)
      setDisponible(Boolean(r.estado?.sincronizacion))
    }).catch((e) => alAvisar('error', mensaje(e, 'No se pudo leer la sincronización.')))
  }, [alAvisar])
  const fijar = async (sentido: Sentido, archivos: boolean, pegados?: boolean, borrar?: boolean) => {
    if (archivos && !s?.archivos && !(await confirmar('¿Sincronizar también los archivos? Cada PDF, foto o video que viaje quedará guardado en Qillqa y en Telegram.', { aceptar: 'Sincronizar archivos' }))) return
    setGuardando(true)
    try {
      const nueva = await api<Sincronia>('/api/admin/bot/sincronizacion', { method: 'PUT', body: JSON.stringify({ sentido, archivos, ...(pegados === undefined ? {} : { pegados }), ...(borrar === undefined ? {} : { borrar }) }) })
      setS(nueva)
      alAvisar('success', `${sentidoTexto(nueva)}.`)
    } catch (e) { alAvisar('error', mensaje(e, 'No se pudo cambiar la sincronización.')) } finally { setGuardando(false) }
  }
  if (!disponible) return <Falta texto="Llega con la próxima actualización del módulo." />
  if (!s) return <Falta texto="Leyendo…" />
  return (
    <>
      <Rotulo>Sentido</Rotulo>
      <List dense disablePadding aria-label="Sentido de la sincronización">
        {SENTIDOS.map((x) => (
          <ListItemButton key={x.id} selected={s.sentido === x.id} disabled={guardando} onClick={() => { if (s.sentido !== x.id) void fijar(x.id, s.archivos) }}
            sx={{ minHeight: OBJETIVO.tactil, borderRadius: 1, alignItems: 'flex-start', px: 1, mx: -1 }}>
            <ListItemText primary={x.titulo} secondary={x.detalle}
              primaryTypographyProps={{ fontSize: ESCALA.base, fontWeight: s.sentido === x.id ? PESO.destacado : PESO.normal }}
              secondaryTypographyProps={{ fontSize: ESCALA.pequeno, color: PALETA.textoSecundario }} />
          </ListItemButton>
        ))}
      </List>
      <Rotulo>Archivos</Rotulo>
      <Fila etiqueta={s.archivos ? 'Viajan los archivos' : 'Solo mensajes'} tenue={s.sentido === 'ninguno'}
        detalle={s.sentido === 'ninguno' ? 'Sin sincronización no viaja nada.' : s.archivos
          ? 'Los PDF, fotos y videos se suben al grupo y se bajan al chat. Lo que el bot subió no se vuelve a bajar.'
          : 'Los avisos nombran sus archivos («📎 En Qillqa: …») y se abren en Qillqa; lo que llega del grupo se queda en Telegram.'}
        control={<Switch checked={s.archivos} disabled={guardando || s.sentido === 'ninguno'} onChange={(e) => void fijar(s.sentido, e.target.checked)} inputProps={{ 'aria-label': 'Sincronizar los archivos' }} />} />
      {s.pegados !== undefined && (
        <>
          <Rotulo>Lo pegado de un prompt</Rotulo>
          <Fila etiqueta={s.pegados ? 'Sale tal cual al grupo' : 'Sale solo su aviso'} tenue={s.sentido === 'ninguno' || s.sentido === 'entrada'}
            detalle={s.sentido === 'ninguno' || s.sentido === 'entrada' ? 'Sin salida al grupo no sale nada.' : s.pegados
              ? 'El bloque que se pega en Qillqa sale como lo escribió la persona; al registrarlo, sale además su aviso.'
              : 'El bloque que el sistema reconoce no sale tal cual: al registrarlo, su aviso sale en su tema. Lo demás que escriben las personas sale igual.'}
            control={<Switch checked={Boolean(s.pegados)} disabled={guardando || s.sentido === 'ninguno' || s.sentido === 'entrada'} onChange={(e) => void fijar(s.sentido, s.archivos, e.target.checked)} inputProps={{ 'aria-label': 'Sacar al grupo lo pegado de un prompt' }} />} />
        </>
      )}
      {s.borrar !== undefined && (
        <>
          <Rotulo>Al borrar en Qillqa</Rotulo>
          <Fila etiqueta={s.borrar ? 'Se borra también en Telegram' : 'Telegram conserva lo que recibió'}
            detalle={s.borrar
              ? 'Borrar un mensaje o vaciar un tema en Qillqa borra su copia en el grupo; un tema archivado se borra del grupo.'
              : 'Borrar un mensaje o vaciar un tema queda solo en Qillqa; un tema archivado se cierra en el grupo. Los avisos que el sistema reemplaza o mueve siguen ordenándose solos.'}
            control={<Switch checked={Boolean(s.borrar)} disabled={guardando} onChange={(e) => void fijar(s.sentido, s.archivos, undefined, e.target.checked)} inputProps={{ 'aria-label': 'Borrar también en Telegram' }} />} />
        </>
      )}
      {s.en && <Typography sx={{ fontSize: ESCALA.pequeno, color: PALETA.textoSecundario, mt: 1 }}>Cambiado {cuando(s.en)}{s.por ? ` por ${s.por}` : ''}.</Typography>}
    </>
  )
}

function Acciones({ alAvisar }: { alAvisar: Avisar }) {
  const [temas, setTemas] = useState<Tema[]>([])
  const [tema, setTema] = useState('')
  const [estado, setEstado] = useState<EstadoBot | null>(null)
  const [previa, setPrevia] = useState('')
  const cargar = useCallback(() => {
    leer<RespEstado>('/api/admin/bot').then((r) => setEstado(r.estado)).catch(() => setEstado(null))
    leer<{ temas: Tema[] }>('/api/admin/bot/temas').then((r) => setTemas(r.temas.filter((t) => !t.archivado && t.clave))).catch(() => setTemas([]))
  }, [])
  useEffect(cargar, [cargar])
  const probar = async (simular: boolean) => {
    try {
      const r = await api<{ plan: { texto?: string; motivo?: string }[]; temas: number }>('/api/admin/bot/prueba', { method: 'POST', body: JSON.stringify({ tema, simular }) })
      if (simular) setPrevia(r.plan[0]?.texto || r.plan[0]?.motivo || 'Ese tema no tiene un aviso de prueba.')
      else alAvisar('success', r.temas ? 'Prueba en camino: sale en unos segundos.' : 'Ese tema no tiene un aviso de prueba.')
    } catch (e) { alAvisar('error', mensaje(e, 'No se pudo mandar la prueba.')) }
  }
  const retirar = async () => {
    try {
      const r = await api<{ retiradas: number | null }>(`/api/reglas/muestras?temas=${encodeURIComponent(tema)}`, { method: 'DELETE' })
      alAvisar('success', r.retiradas ? `Se retiraron ${r.retiradas} prueba(s).` : 'No había pruebas en ese tema.')
    } catch (e) { alAvisar('error', mensaje(e, 'No se pudieron retirar.')) }
  }
  const pausar = async () => {
    const pausado = !estado?.pausado
    if (pausado && !(await confirmar('¿Pausar el bot? No escribirá en el grupo hasta reanudarlo; lo que llegue al grupo entra igual a Qillqa.', { aceptar: 'Pausar' }))) return
    try {
      await api('/api/admin/bot/pausa', { method: 'POST', body: JSON.stringify({ pausado }) })
      alAvisar('success', pausado ? 'Bot en pausa.' : 'Bot reanudado.')
      cargar()
    } catch (e) { alAvisar('error', mensaje(e, 'No se pudo cambiar.')) }
  }
  return (
    <>
      <Rotulo>Mensaje de prueba</Rotulo>
      <Typography sx={{ fontSize: ESCALA.pequeno, color: PALETA.textoSecundario, mb: 1 }}>El aviso que el tema recibiría con su dato real más reciente, en el chat y en Telegram. Se retira de los dos lados.</Typography>
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
        <TextField select size="small" label="Tema" value={tema} onChange={(e) => { setTema(e.target.value); setPrevia('') }} sx={{ minWidth: 220, flex: { xs: '1 1 100%', sm: '0 1 320px' } }}>
          {temas.map((t) => <MenuItem key={t.clave} value={t.clave}>{t.nombre}</MenuItem>)}
        </TextField>
        <Button variant="contained" size="small" disabled={!tema || estado?.pausado} onClick={() => void probar(false)} sx={{ minHeight: OBJETIVO.minimo }}>Mandar prueba</Button>
        <Button size="small" disabled={!tema} onClick={() => void probar(true)} sx={{ minHeight: OBJETIVO.minimo }}>Ver qué saldría</Button>
        <Button size="small" disabled={!tema} onClick={() => void retirar()} sx={{ minHeight: OBJETIVO.minimo }}>Retirar pruebas</Button>
      </Box>
      {previa && <Box sx={{ whiteSpace: 'pre-wrap', fontSize: ESCALA.base, bgcolor: PALETA.superficieTenue, border: `1px solid ${PALETA.borde}`, borderRadius: 1, p: 1.5, mt: 1 }}>{previa}</Box>}
      <Rotulo>Modo silencio</Rotulo>
      <Fila etiqueta={estado?.pausado ? 'El bot está en pausa' : 'El bot escribe en el grupo'}
        detalle={estado?.pausado ? `Desde ${cuando(estado.pausado_en)}${estado.pausado_por ? ` (${estado.pausado_por})` : ''}. Sigue leyendo el grupo.` : 'Con la pausa no sale nada: ni avisos, ni respuestas, ni temas nuevos.'}
        control={<Button variant="outlined" size="small" onClick={() => void pausar()} disabled={!estado} sx={{ minHeight: OBJETIVO.minimo }}>{estado?.pausado ? 'Reanudar' : 'Pausar'}</Button>} />
    </>
  )
}

// --- la pantalla --------------------------------------------------------------------------------------------------------

type Avisar = (tipo: 'success' | 'error', texto: string) => void

export default function CentroBot({ alAvisar, inicial }: { alAvisar: Avisar; inicial?: string }) {
  const [seccion, setSeccion] = useState<IdSeccion>(SECCIONES.find((s) => s.id === inicial)?.id ?? 'estado')
  const ancho = useMediaQuery('(min-width:900px)')
  const cuerpo = {
    estado: <Estado alAvisar={alAvisar} />, sincronizacion: <Sincronizacion alAvisar={alAvisar} />, avisos: <Avisos alAvisar={alAvisar} />, programacion: <Programacion alAvisar={alAvisar} />,
    permisos: <Permisos alAvisar={alAvisar} />, temas: <Temas alAvisar={alAvisar} />, acciones: <Acciones alAvisar={alAvisar} />,
  }[seccion]
  return (
    <Tarjeta titulo="Bot de Telegram" texto="Lo que el bot hace, cuándo y para quién.">
      <Box sx={{ display: 'grid', gridTemplateColumns: ancho ? '200px 1fr' : '1fr', borderTop: `1px solid ${PALETA.borde}`, mx: { xs: -1.5, sm: -2 }, mb: { xs: -1.5, sm: -2 } }}>
        {ancho ? (
          <List dense sx={{ borderRight: `1px solid ${PALETA.borde}`, py: 1 }} aria-label="Secciones del bot">
            {SECCIONES.map((s) => (
              <ListItemButton key={s.id} selected={seccion === s.id} onClick={() => setSeccion(s.id)} sx={{ minHeight: OBJETIVO.tactil, mx: 1, borderRadius: 1 }}>
                <ListItemText primary={s.titulo} primaryTypographyProps={{ fontSize: ESCALA.base, fontWeight: seccion === s.id ? PESO.destacado : PESO.normal }} />
              </ListItemButton>
            ))}
          </List>
        ) : (
          <Tabs value={seccion} onChange={(_, v) => setSeccion(v)} variant="scrollable" scrollButtons={false} aria-label="Secciones del bot" sx={{ borderBottom: `1px solid ${PALETA.borde}`, minHeight: OBJETIVO.tactil }}>
            {SECCIONES.map((s) => <Tab key={s.id} value={s.id} label={s.titulo} sx={{ minHeight: OBJETIVO.tactil, fontSize: ESCALA.nota, textTransform: 'none' }} />)}
          </Tabs>
        )}
        <Box sx={{ p: { xs: 1.5, sm: 2 }, minWidth: 0 }}>{cuerpo}</Box>
      </Box>
    </Tarjeta>
  )
}
