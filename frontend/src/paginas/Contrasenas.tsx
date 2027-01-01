// Módulo Contraseñas (2026-10-08, Edison: «gestionar los usuarios y contraseñas de todas las mesas
// de partes a las que entra el diputado… similar a Google Contraseñas o KeePassXC»). Lista a la
// izquierda (buscador, categorías, favoritas) y la ficha a la derecha: usuario y clave para ver o
// copiar, abrir el sitio, notas, institución, quién la usó. El equipo agrega y edita (2026-10-22); el administrador,
// borra e importa: el CSV de Google o KeePassXC, o un YAML con ayuda de IA (2026-12-29). Las claves van cifradas en el servidor
// (api/contrasenas.py) y cada vez que alguien ve o copia una queda registrado. La extensión del
// Qillqa (extension/) autocompleta el ingreso en el sitio. «Solo para mí» (2026-12-29): una cuenta o un ingreso visto que
// el equipo no ve, tampoco el administrador; quién ve qué lo decide el servidor.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import {
  Alert, Autocomplete, Avatar, Box, Button, ButtonBase, Chip, Collapse, Dialog, DialogActions, DialogContent, DialogTitle, Divider,
  FormControlLabel, IconButton, InputAdornment, InputBase, LinearProgress, Slider, Switch, TextField, Tooltip, Typography,
} from '@mui/material'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined'
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined'
import OpenInNewIcon from '@mui/icons-material/OpenInNew'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import StarIcon from '@mui/icons-material/Star'
import StarBorderIcon from '@mui/icons-material/StarBorder'
import SearchIcon from '@mui/icons-material/Search'
import AddIcon from '@mui/icons-material/Add'
import CloseIcon from '@mui/icons-material/Close'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined'
import CasinoOutlinedIcon from '@mui/icons-material/CasinoOutlined'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import LockOutlinedIcon from '@mui/icons-material/LockOutlined'
import GroupOutlinedIcon from '@mui/icons-material/GroupOutlined'
import KeyOutlinedIcon from '@mui/icons-material/KeyOutlined'
import ExtensionOutlinedIcon from '@mui/icons-material/ExtensionOutlined'
import Marco from '../componentes/Marco'
import ElegirEntrada from '../componentes/ElegirEntrada'
import SubirYaml from '../componentes/contrasenas/SubirYaml'
import { FICHA_MENOR, FranjaTitulo, VacioFicha, filaElegida, filaVelo } from '@qillqa/tiqsi'
import { api, subirArchivo } from '../api'
import { esAdmin } from '../navegacion'
import { confirmar } from '../componentes/Dialogos'
import { copiarEn } from '../componentes/VentanaApoyo'
import { extensionInstalada } from '../mesaExtension'
import { PALETA } from '../paleta'
import { Desplazable } from '@qillqa/tiqsi'

export interface Ingreso { id: string; tipo: string; usuario: string; tiene_clave: boolean }
export interface Cuenta {
  id: number
  nombre: string
  url: string
  host: string
  usuario: string
  tiene_clave: boolean
  /** Formas de ingreso del mismo sitio (DNI, correo, usuario…), cada una con su clave. */
  ingresos: Ingreso[]
  notas: string
  categoria: string
  favorita: boolean
  institucion_id: number | null
  institucion: string
  actualizado_en: string | null
  actualizado_por: string
  ultimo_uso: string | null
  /** Solo la ve su dueño. */
  solo_yo: boolean
  cambia_visibilidad: boolean
}
interface IngresoEdicion { id?: string; tipo: string; usuario: string; clave: string }
interface Edicion {
  id?: number
  nombre: string
  url: string
  ingresos: IngresoEdicion[]
  notas: string
  categoria: string
  favorita: boolean
  institucion_id: number | null
  institucion: string
  solo_yo: boolean
}
interface Institucion { id: number; nombre: string; siglas?: string }

const TIPOS = ['DNI', 'Correo', 'Usuario', 'RUC', 'Código', 'Otro']
const nuevoIngreso = (): IngresoEdicion => ({ tipo: 'DNI', usuario: '', clave: '' })
const VACIA: Edicion = { nombre: '', url: '', ingresos: [nuevoIngreso()], notas: '', categoria: '', favorita: false, institucion_id: null, institucion: '', solo_yo: false }
/** Para editar: las formas de ingreso sin claves (vacía = se conserva la guardada). */
const aEdicion = (c: Cuenta): Edicion => ({ ...c, ingresos: c.ingresos.map((i) => ({ id: i.id, tipo: i.tipo, usuario: i.usuario, clave: '' })) })
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
/** El servicio (primera línea de las notas: «Mesa de partes en línea», «Intranet»…). */
const servicio = (c: { notas: string }) => c.notas.split('\n')[0].trim()
const fecha = (iso: string | null) => (iso ? new Date(iso).toLocaleString('es-PE', { dateStyle: 'medium', timeStyle: 'short' }) : '—')

/** Clave nueva al azar (crypto), sin caracteres que se confunden (0/O, l/1). */
export function generarClave(largo = 16, simbolos = true): string {
  const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
  const juego = simbolos ? `${letras}!@#$%&*?-_=+` : letras
  const azar = new Uint32Array(largo)
  crypto.getRandomValues(azar)
  return Array.from(azar, (n) => juego[n % juego.length]).join('')
}

/** Seguridad aproximada: 0 débil · 1 regular · 2 buena · 3 fuerte. */
export function fuerza(clave: string): number {
  if (!clave) return 0
  let tipos = 0
  for (const re of [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/]) if (re.test(clave)) tipos++
  const bits = clave.length * Math.log2([0, 26, 52, 62, 94][tipos] || 26)
  return bits >= 80 ? 3 : bits >= 60 ? 2 : bits >= 40 ? 1 : 0
}
const FUERZA = [
  { texto: 'Débil', color: PALETA.error },
  { texto: 'Regular', color: PALETA.aviso },
  { texto: 'Buena', color: PALETA.info },
  { texto: 'Fuerte', color: PALETA.exito },
]

function Inicial({ c, tam = 36 }: { c: { nombre: string; host?: string }; tam?: number }) {
  const letra = (c.nombre || c.host || '?').trim().charAt(0).toUpperCase()
  // Un tono estable por cuenta, dentro de la paleta, como pastilla tenue: fondo al 15 % y la letra del tono (2026-10-19).
  const tonos = [PALETA.guinda, PALETA.dorado, PALETA.aprobado, PALETA.firmado, PALETA.enviado]
  const tono = tonos[[...(c.host || c.nombre)].reduce((a, ch) => a + ch.charCodeAt(0), 0) % tonos.length]
  return <Avatar sx={{ width: tam, height: tam, bgcolor: `${tono}26`, color: tono, fontSize: tam * 0.45, fontWeight: 700 }}>{letra}</Avatar>
}

function Campo({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <Box sx={{ py: 1.25, borderBottom: `1px solid ${PALETA.borde}` }}>
      <Typography sx={{ fontSize: 12, color: PALETA.textoTenue, mb: 0.25 }}>{etiqueta}</Typography>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minHeight: 32 }}>{children}</Box>
    </Box>
  )
}

interface Observada { id: string; host: string; usuario: string; visto_por: string; en: string; mia: boolean; equipo: boolean }

/** Lo que la extensión vio al ingresar a un sitio con una clave nueva o distinta. Rehecho el 2026-12-24 (Edison: «se
 *  llenó abrumadoramente de información»): una línea que dice cuántos hay y se abre a pedido; dentro, agrupados por
 *  sitio, con el usuario recortado y la fecha corta, en una caja que se desplaza sola. */
function IngresosVistos({ lista, equipo, alResolver, alMostrar }: { lista: Observada[]; equipo: boolean; alResolver: (id: string, accion: 'aceptar' | 'descartar') => void; alMostrar: (id: string, equipo: boolean) => void }) {
  const [abierto, setAbierto] = useState(lista.length <= 3)
  const grupos = useMemo(() => {
    const m = new Map<string, Observada[]>()
    for (const o of lista) m.set(o.host, [...(m.get(o.host) ?? []), o])
    return [...m.entries()]
  }, [lista])
  const fecha = (iso: string) => new Date(iso).toLocaleDateString('es-PE', { day: 'numeric', month: 'short' }).replace('.', '')
  // El primer nombre y el primer apellido: «visto por» no necesita los cuatro.
  const quien = (n: string) => { const p = n.trim().split(/\s+/); return p.length > 2 ? `${p[0]} ${p[p.length - 2]}` : n }
  return (
    <Box component="section" aria-label="Ingresos vistos por la extensión" sx={{ ...FICHA_MENOR, m: { xs: 1.5, md: 2 }, mb: 0, flexShrink: 0, overflow: 'hidden' }}>
      <ButtonBase onClick={() => setAbierto((x) => !x)} aria-expanded={abierto}
        sx={{ display: 'flex', width: '100%', alignItems: 'center', justifyContent: 'flex-start', gap: 1.25, px: 2, minHeight: 52, textAlign: 'left', '&:hover': { bgcolor: 'action.hover' } }}>
        <Box sx={{ minWidth: 28, height: 28, px: 0.75, borderRadius: '14px', bgcolor: 'text.primary', color: 'background.paper', display: 'grid', placeItems: 'center', fontSize: 13, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{lista.length}</Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography sx={{ fontSize: 14, fontWeight: 600, lineHeight: 1.3 }}>{lista.length === 1 ? 'Ingreso con una clave nueva o distinta' : 'Ingresos con una clave nueva o distinta'}</Typography>
          <Typography sx={{ fontSize: 12, color: 'text.secondary' }} noWrap>Los vio la extensión en {grupos.length === 1 ? 'un sitio' : `${grupos.length} sitios`}{equipo ? ': guarde la clave o descártela' : ''}</Typography>
        </Box>
        <Typography component="span" sx={{ fontSize: 13, fontWeight: 600, color: 'text.secondary' }}>{abierto ? 'Ocultar' : 'Revisar'}</Typography>
        <ExpandMoreIcon sx={{ fontSize: 20, color: 'text.secondary', transition: 'transform .2s', transform: abierto ? 'rotate(180deg)' : 'none' }} />
      </ButtonBase>
      <Collapse in={abierto} unmountOnExit>
        <Box sx={{ maxHeight: { xs: '46vh', md: 320 }, overflowY: 'auto', borderTop: '1px solid', borderColor: 'divider' }}>
          {grupos.map(([host, filas]) => (
            <Box key={host} sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: '260px minmax(0, 1fr)' }, columnGap: 2, px: 2, py: 1, '& + &': { borderTop: '1px solid', borderColor: 'divider' } }}>
              <Typography sx={{ fontSize: 14, fontWeight: 600, py: { md: 0.75 }, overflowWrap: 'anywhere' }}>
                {host}{filas.length > 1 && <Box component="span" sx={{ ml: 0.75, fontSize: 12, fontWeight: 400, color: 'text.secondary' }}>{filas.length}</Box>}
              </Typography>
              <Box sx={{ minWidth: 0 }}>
                {filas.map((o) => (
                  <Box key={o.id} sx={{ display: 'flex', alignItems: 'center', gap: 1, minHeight: 40, '@media (pointer: coarse)': { minHeight: 44 } }}>
                    <Box sx={{ flex: 1, minWidth: 0 }} title={`${o.usuario || 'sin usuario'} · ${o.visto_por}, ${new Date(o.en).toLocaleString('es-PE')}`}>
                      <Typography sx={{ fontSize: 14, color: o.usuario ? 'text.primary' : 'text.secondary' }} noWrap>{o.usuario || 'sin usuario'}</Typography>
                      <Typography sx={{ fontSize: 12, color: 'text.secondary', lineHeight: 1.3 }} noWrap>{o.equipo ? quien(o.visto_por) : 'Solo usted lo ve'} · {fecha(o.en)}</Typography>
                    </Box>
                    {o.mia && (
                      <Tooltip title={o.equipo ? 'Lo ve el equipo. Ocultar' : 'Solo usted lo ve. Mostrar al equipo'}>
                        <IconButton size="small" aria-label={`${o.equipo ? 'Ocultar al equipo' : 'Mostrar al equipo'} el ingreso de ${o.usuario || host}`} onClick={() => alMostrar(o.id, !o.equipo)} sx={{ flexShrink: 0, '@media (pointer: coarse)': { width: 44, height: 44 } }}>
                          {o.equipo ? <GroupOutlinedIcon fontSize="small" /> : <LockOutlinedIcon fontSize="small" />}
                        </IconButton>
                      </Tooltip>
                    )}
                    {equipo && <Button size="small" variant="outlined" sx={{ whiteSpace: 'nowrap', flexShrink: 0 }} onClick={() => alResolver(o.id, 'aceptar')}>Guardar</Button>}
                    {equipo && (
                      <Tooltip title="Descartar">
                        <IconButton size="small" aria-label={`Descartar el ingreso de ${o.usuario || host}`} onClick={() => alResolver(o.id, 'descartar')} sx={{ flexShrink: 0, '@media (pointer: coarse)': { width: 44, height: 44 } }}><CloseIcon fontSize="small" /></IconButton>
                      </Tooltip>
                    )}
                  </Box>
                ))}
              </Box>
            </Box>
          ))}
        </Box>
      </Collapse>
    </Box>
  )
}

export default function Contrasenas() {
  const admin = esAdmin()
  // Agregar y editar: todo el equipo menos el invitado (2026-10-22); borrar, importar y «Quién la usó», el administrador.
  const equipo = localStorage.getItem('qillqa_rol') !== 'invitado'
  const tema = useTheme()
  const celular = useMediaQuery(tema.breakpoints.down('md'))
  const [params, setParams] = useSearchParams()
  const navegar = useNavigate()
  const [lista, setLista] = useState<Cuenta[] | null>(null)
  const [filtro, setFiltro] = useState('')
  const [categoria, setCategoria] = useState('')
  const [sel, setSel] = useState<number | null>(null)
  const [visible, setVisible] = useState<Record<string, string>>({})
  const [edicion, setEdicion] = useState<Edicion | null>(null)
  const [importar, setImportar] = useState(false)
  const [subirYaml, setSubirYaml] = useState(false)
  const [anclaAgregar, setAnclaAgregar] = useState<HTMLElement | null>(null)
  const [accesos, setAccesos] = useState<{ en: string; accion: string; quien: string }[] | null>(null)
  const [aviso, setAviso] = useState<{ texto: string; error?: boolean } | null>(null)

  const decir = useCallback((texto: string, error = false) => {
    setAviso({ texto, error })
    if (!error) setTimeout(() => setAviso(null), 2500)
  }, [])
  // Lo que la extensión vio al ingresar en una mesa (cuenta nueva o clave distinta): pendiente
  // de aprobar aquí (2026-10-10).
  const [observadas, setObservadas] = useState<Observada[]>([])
  const cargar = useCallback(() => {
    api<Cuenta[]>('/api/contrasenas').then(setLista).catch((e) => decir(e.message, true))
    api<typeof observadas>('/api/contrasenas/observadas').then(setObservadas).catch(() => setObservadas([]))
  }, [decir])
  const resolverObservada = async (id: string, accion: 'aceptar' | 'descartar') => {
    try {
      await api(`/api/contrasenas/observadas/${id}/${accion}`, { method: 'POST' })
      decir(accion === 'aceptar' ? 'Clave guardada.' : 'Descartada.')
      cargar()
    } catch (e) {
      decir(e instanceof Error ? e.message : 'No se pudo.', true)
    }
  }
  const cambiarVisibilidad = async (ruta: string, cuerpo: Record<string, boolean>, texto: string) => {
    try {
      await api(`/api/contrasenas/${ruta}/visibilidad`, { method: 'PATCH', body: JSON.stringify(cuerpo) })
      decir(texto)
      cargar()
    } catch (e) {
      decir(e instanceof Error ? e.message : 'No se pudo.', true)
    }
  }
  useEffect(cargar, [cargar])
  // Accesos directos del menú: ?nueva=1, ?yaml=1 y ?importar=1.
  useEffect(() => {
    if (params.get('nueva') && equipo) setEdicion({ ...VACIA })
    if (params.get('importar') && admin) setImportar(true)
    if (params.get('yaml') && admin) setSubirYaml(true)
    if (params.get('nueva') || params.get('importar') || params.get('yaml')) setParams({}, { replace: true })
  }, [params, setParams, admin, equipo])

  const categorias = useMemo(() => [...new Set((lista ?? []).map((c) => c.categoria).filter(Boolean))].sort(), [lista])
  const filtradas = useMemo(() => {
    const f = norm(filtro.trim())
    return (lista ?? []).filter((c) =>
      (categoria === '' || (categoria === '★' ? c.favorita : categoria === '🔒' ? c.solo_yo : c.categoria === categoria)) &&
      (!f || norm(`${c.nombre} ${c.host} ${c.usuario} ${c.institucion} ${c.categoria}`).includes(f)))
  }, [lista, filtro, categoria])
  const actual = (lista ?? []).find((c) => c.id === sel) ?? (celular ? undefined : filtradas[0])

  // La clave visible se oculta sola a los 30 s.
  const revelar = async (c: Cuenta, i: Ingreso, accion: 'ver' | 'copiar') => {
    const r = await api<{ clave: string }>(`/api/contrasenas/${c.id}/revelar?accion=${accion}&ingreso=${encodeURIComponent(i.id)}`, { method: 'POST' })
    return r.clave
  }
  const ocultar = (k: string) => setVisible(({ [k]: _, ...resto }) => resto)
  const verClave = async (c: Cuenta, i: Ingreso) => {
    const k = `${c.id}:${i.id}`
    if (visible[k] !== undefined) return ocultar(k)
    try {
      const clave = await revelar(c, i, 'ver')
      setVisible((v) => ({ ...v, [k]: clave }))
      setTimeout(() => ocultar(k), 30000)
    } catch (e) {
      decir(e instanceof Error ? e.message : 'No se pudo mostrar.', true)
    }
  }
  const copiar = async (texto: string, que: string) => {
    await copiarEn(window, texto)
    decir(`${que} copiado.`)
  }
  const copiarClave = async (c: Cuenta, i: Ingreso) => {
    try {
      await copiar(visible[`${c.id}:${i.id}`] ?? (await revelar(c, i, 'copiar')), 'Contraseña')
    } catch (e) {
      decir(e instanceof Error ? e.message : 'No se pudo copiar.', true)
    }
  }
  const favorita = async (c: Cuenta) => {
    await api(`/api/contrasenas/${c.id}/favorita`, { method: 'PATCH' }).then(cargar).catch((e) => decir(e.message, true))
  }
  const visibilidadCuenta = async (c: Cuenta) => {
    const pregunta = c.solo_yo ? `¿Mostrar «${c.nombre}» al equipo? Todos podrán ver y copiar su clave.` : `¿Dejar «${c.nombre}» solo para usted? El equipo dejará de verla.`
    if (!(await confirmar(pregunta, { aceptar: c.solo_yo ? 'Mostrar al equipo' : 'Solo para mí' }))) return
    await cambiarVisibilidad(String(c.id), { solo_yo: !c.solo_yo }, c.solo_yo ? 'Ahora la ve el equipo.' : 'Ahora solo usted la ve.')
  }
  const borrar = async (c: Cuenta) => {
    if (!(await confirmar(`¿Eliminar la cuenta «${c.nombre}»? No se puede deshacer.`, { aceptar: 'Eliminar', peligro: true }))) return
    await api(`/api/contrasenas/${c.id}`, { method: 'DELETE' }).catch((e) => decir(e.message, true))
    setSel(null)
    cargar()
  }
  const verAccesos = async (c: Cuenta) => {
    setAccesos(await api<{ en: string; accion: string; quien: string }[]>(`/api/contrasenas/${c.id}/accesos`).catch(() => []))
  }
  useEffect(() => setAccesos(null), [actual?.id])

  // --- La lista ---
  const panelLista = (
    <Box sx={{ ...FICHA_MENOR, display: 'flex', flexDirection: 'column', minHeight: 0, height: '100%', overflow: 'hidden' }}>
      <Box sx={{ p: 1.5, pb: 1 }}>
        <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap' }}>
          {[['', 'Todas'], ['★', 'Favoritas'], ...((lista ?? []).some((c) => c.solo_yo) ? [['🔒', 'Solo para mí']] : []), ...categorias.map((c) => [c, c])].map(([v, t]) => (
            <Chip key={v || 'todas'} size="small" label={t} onClick={() => setCategoria(v)} color={categoria === v ? 'primary' : 'default'} variant={categoria === v ? 'filled' : 'outlined'} />
          ))}
        </Box>
      </Box>
      <Desplazable sx={{ flex: 1 }} sxContenido={{ px: 0.75, pb: 2 }}>
        {!lista && <LinearProgress sx={{ mx: 1 }} />}
        {lista && !filtradas.length && (
          <VacioFicha icono={<KeyOutlinedIcon />} sx={{ py: 4 }}
            titulo={lista.length ? 'Ninguna cuenta coincide.' : 'Aún no hay cuentas guardadas.'}
            texto={lista.length ? undefined : equipo || admin ? 'Agréguelas con «Agregar».' : undefined}
            accion={lista.length && (filtro || categoria) ? <Button size="small" onClick={() => { setFiltro(''); setCategoria('') }}>Ver todas</Button> : undefined} />
        )}
        {filtradas.map((c) => {
          const elegida = actual?.id === c.id
          return (
            <Box
              key={c.id}
              role="button"
              tabIndex={0}
              onClick={() => setSel(c.id)}
              onKeyDown={(e) => { if (e.key === 'Enter') setSel(c.id) }}
              sx={{ display: 'flex', alignItems: 'center', gap: 1.25, px: 1.25, py: 1, borderRadius: '12px', cursor: 'pointer', ...filaVelo, ...(elegida ? { ...filaElegida, '& .MuiAvatar-root': { bgcolor: 'background.paper', color: 'text.primary' } } : {}), '&:focus-visible': { outline: '2px solid', outlineOffset: -2 } }}
            >
              <Inicial c={c} />
              <Box sx={{ flex: 1, minWidth: 0 }}>
                {/* El nombre entero, en dos líneas (no «Ministerio de Ener…»); debajo, el servicio. */}
                <Typography sx={{ fontWeight: 600, fontSize: 14, lineHeight: 1.3, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{c.nombre}</Typography>
                <Typography noWrap className="fila-tenue" sx={{ fontSize: 13, color: PALETA.textoTenue }}>
                  {[servicio(c), c.ingresos.length > 1 ? `${c.ingresos.length} formas de ingreso` : c.usuario].filter(Boolean).join(' · ')}
                </Typography>
              </Box>
              {c.solo_yo && <LockOutlinedIcon titleAccess="Solo usted la ve" sx={{ fontSize: 18, color: PALETA.textoTenue }} />}
              {c.favorita && <StarIcon sx={{ fontSize: 18, color: PALETA.dorado }} />}
            </Box>
          )
        })}
      </Desplazable>
    </Box>
  )

  // --- La ficha ---
  const c = actual
  const ficha = c ? (
    <Box sx={{ p: { xs: 2, md: 4 }, maxWidth: 720, width: '100%' }}>
      {celular && <Button startIcon={<ArrowBackIcon />} onClick={() => setSel(null)} sx={{ mb: 1, ml: -1 }}>Cuentas</Button>}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 2 }}>
        <Inicial c={c} tam={56} />
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="h5" sx={{ fontWeight: 700, wordBreak: 'break-word' }}>{c.nombre}</Typography>
          <Typography sx={{ color: PALETA.textoTenue, fontSize: 14 }}>{[servicio(c), c.host].filter(Boolean).join(' · ')}</Typography>
        </Box>
        <Tooltip title={c.favorita ? 'Quitar de favoritas' : 'Marcar como favorita'}>
          <IconButton onClick={() => void favorita(c)}>{c.favorita ? <StarIcon sx={{ color: PALETA.dorado }} /> : <StarBorderIcon />}</IconButton>
        </Tooltip>
      </Box>
      <Box sx={{ ...FICHA_MENOR, px: 2 }}>
        <Campo etiqueta="Sitio">
          <Typography sx={{ flex: 1, minWidth: 0, wordBreak: 'break-all', fontSize: 14 }}>{c.url || '—'}</Typography>
          {c.url && <Button size="small" endIcon={<OpenInNewIcon />} href={c.url} target="_blank" rel="noopener noreferrer">Abrir</Button>}
        </Campo>
        {c.ingresos.map((i, n) => {
          const k = `${c.id}:${i.id}`
          return (
            <Box key={i.id} sx={{ py: 1.25, borderBottom: `1px solid ${PALETA.borde}` }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
                <Typography sx={{ fontSize: 12, color: PALETA.textoTenue }}>{c.ingresos.length > 1 ? `Forma de ingreso ${n + 1}` : 'Ingreso'}</Typography>
                <Chip size="small" label={i.tipo} sx={{ height: 20, fontSize: 12, bgcolor: PALETA.guindaSuave, color: PALETA.guinda, fontWeight: 600 }} />
              </Box>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minHeight: 32 }}>
                <Typography sx={{ width: 92, flexShrink: 0, fontSize: 13, color: PALETA.textoTenue }}>{i.tipo === 'Correo' ? 'Correo' : i.tipo === 'DNI' ? 'N.º de DNI' : 'Usuario'}</Typography>
                <Typography sx={{ flex: 1, minWidth: 0, wordBreak: 'break-all', fontSize: 16, fontWeight: 400 }}>{i.usuario || '—'}</Typography>
                {i.usuario && <Tooltip title="Copiar"><IconButton onClick={() => void copiar(i.usuario, i.tipo)}><ContentCopyIcon fontSize="small" /></IconButton></Tooltip>}
              </Box>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minHeight: 32 }}>
                <Typography sx={{ width: 92, flexShrink: 0, fontSize: 13, color: PALETA.textoTenue }}>Contraseña</Typography>
                <Typography sx={{ flex: 1, minWidth: 0, wordBreak: 'break-all', fontFamily: visible[k] ? 'ui-monospace, monospace' : 'inherit', fontSize: 16, letterSpacing: visible[k] ? 0.5 : 2, color: i.tiene_clave ? 'inherit' : PALETA.textoTenue }}>
                  {!i.tiene_clave ? (equipo ? 'sin contraseña: pulse Editar' : 'sin contraseña') : visible[k] ?? '••••••••••'}
                </Typography>
                {i.tiene_clave && (
                  <>
                    <Tooltip title={visible[k] !== undefined ? 'Ocultar' : 'Mostrar (30 s)'}>
                      <IconButton onClick={() => void verClave(c, i)}>{visible[k] !== undefined ? <VisibilityOffOutlinedIcon fontSize="small" /> : <VisibilityOutlinedIcon fontSize="small" />}</IconButton>
                    </Tooltip>
                    <Tooltip title="Copiar contraseña"><IconButton onClick={() => void copiarClave(c, i)}><ContentCopyIcon fontSize="small" /></IconButton></Tooltip>
                  </>
                )}
              </Box>
            </Box>
          )
        })}
        {(c.solo_yo || c.cambia_visibilidad) && (
          <Campo etiqueta="Quién la ve">
            <Typography sx={{ flex: 1, minWidth: 0, fontSize: 14 }}>{c.solo_yo ? 'Solo usted' : 'Todo el equipo'}</Typography>
            <Button size="small" startIcon={c.solo_yo ? <GroupOutlinedIcon /> : <LockOutlinedIcon />} onClick={() => void visibilidadCuenta(c)}>{c.solo_yo ? 'Mostrar al equipo' : 'Solo para mí'}</Button>
          </Campo>
        )}
        {c.notas && (
          <Campo etiqueta="Notas">
            <Typography sx={{ whiteSpace: 'pre-line', fontSize: 14 }}>{c.notas}</Typography>
          </Campo>
        )}
        <Box sx={{ py: 1.25, color: PALETA.textoTenue, fontSize: 13 }}>
          Modificada {fecha(c.actualizado_en)}{c.actualizado_por ? ` por ${c.actualizado_por}` : ''} · Último uso: {fecha(c.ultimo_uso)}
        </Box>
      </Box>
      {!extensionInstalada() && c.url && (
        <Alert severity="info" icon={<ExtensionOutlinedIcon />} sx={{ mt: 2 }}>
          Con la extensión de Qillqa, al abrir este sitio se ofrece autocompletar el usuario y la contraseña.{' '}
          <Button size="small" onClick={() => navegar('/mesas-de-partes')}>Instalarla</Button>
        </Alert>
      )}
      {equipo && (
        <Box sx={{ display: 'flex', gap: 1, mt: 2, flexWrap: 'wrap' }}>
          <Button variant="outlined" startIcon={<EditOutlinedIcon />} onClick={() => setEdicion(aEdicion(c))}>Editar</Button>
          {(admin || c.solo_yo) && <Button variant="outlined" color="error" startIcon={<DeleteOutlineIcon />} onClick={() => void borrar(c)}>Eliminar</Button>}
          {admin && <Button onClick={() => void verAccesos(c)}>Quién la usó</Button>}
        </Box>
      )}
      {accesos && (
        <Box sx={{ mt: 2 }}>
          <Typography sx={{ fontWeight: 700, fontSize: 14, mb: 0.5 }}>Quién la vio, copió o autocompletó</Typography>
          {accesos.length ? accesos.map((a) => (
            <Typography key={`${a.en}-${a.quien}`} sx={{ fontSize: 14 }}>{fecha(a.en)} · {a.quien} · {a.accion}</Typography>
          )) : <Typography sx={{ fontSize: 14, color: PALETA.textoTenue }}>Nadie todavía.</Typography>}
        </Box>
      )}
    </Box>
  ) : (
    <VacioFicha icono={<KeyOutlinedIcon />} titulo="Elija una cuenta." sx={{ m: 'auto' }} />
  )

  const acciones = equipo ? (
    <Box sx={{ display: 'flex', gap: 1 }}>
      {/* Un solo botón para las tres formas (2026-12-31); quien no administra solo tiene el formulario. */}
      <Button color="inherit" startIcon={<AddIcon />} aria-label="Agregar" aria-haspopup={admin ? 'dialog' : undefined} aria-expanded={admin ? Boolean(anclaAgregar) : undefined}
        onClick={(e) => (admin ? setAnclaAgregar(e.currentTarget) : setEdicion({ ...VACIA }))}>{celular ? '' : 'Agregar'}</Button>
      {admin && (
        <ElegirEntrada
          ancla={anclaAgregar}
          alCerrar={() => setAnclaAgregar(null)}
          iaDirecta
          alManual={() => setEdicion({ ...VACIA })}
          ayudaManual="Usted escribe una cuenta con su clave."
          alPrompt={() => setSubirYaml(true)}
          ayudaPrompt="Varias cuentas a la vez, desde mensajes sueltos o un YAML; se revisan antes de guardar."
          otras={[{ titulo: 'Importar un archivo', ayuda: 'El CSV de Google Contraseñas o de KeePassXC.', alElegir: () => setImportar(true) }]}
        />
      )}
    </Box>
  ) : undefined

  return (
    <Marco modulo="contrasenas" titulo="Contraseñas" acciones={acciones}>
      {aviso && (
        <Alert severity={aviso.error ? 'error' : 'success'} onClose={() => setAviso(null)} sx={{ position: 'fixed', top: 72, left: '50%', transform: 'translateX(-50%)', zIndex: 1400, boxShadow: PALETA.sombraFlotante }}>
          {aviso.texto}
        </Alert>
      )}
      {observadas.length > 0 && (
        <IngresosVistos lista={observadas} equipo={equipo} alResolver={(id, accion) => void resolverObservada(id, accion)}
          alMostrar={(id, equipo) => void cambiarVisibilidad(`observadas/${id}`, { equipo }, equipo ? 'Ahora lo ve el equipo.' : 'Ahora solo usted lo ve.')} />
      )}
      {/* La franja: el nombre, cuántas cuentas hay (las favoritas filtran) y el buscador. En el celular, con una ficha
          abierta, se calla: la ficha ocupa la pantalla. */}
      {(!celular || !c) && (
        <FranjaTitulo titulo="Contraseñas" sx={{ m: { xs: 1.5, md: 2 }, mb: 0, flexShrink: 0 }}
          contexto={lista ? [
            { n: lista.length, texto: 'cuentas', uno: 'cuenta', siempre: true, alPulsar: () => setCategoria('') },
            { n: lista.filter((x) => x.favorita).length, texto: 'favoritas', uno: 'favorita', alPulsar: () => setCategoria('★') },
            Boolean(filtro || categoria) && { n: filtradas.length, texto: 'a la vista' },
          ] : 'Las cuentas de la entidad en los sitios donde ingresa.'}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, width: { xs: '100%', md: 340 }, height: 44, px: 2, borderRadius: '22px', bgcolor: PALETA.fondo, border: '1px solid', borderColor: 'transparent',
            '&:focus-within': { borderColor: 'text.primary', bgcolor: 'background.paper' } }}>
            <SearchIcon sx={{ fontSize: 20, color: PALETA.textoTenue }} />
            <InputBase autoFocus={!celular} placeholder="Buscar sitio, usuario o institución" value={filtro} onChange={(e) => setFiltro(e.target.value)} sx={{ flex: 1, fontSize: 14 }} inputProps={{ 'aria-label': 'Buscar una cuenta' }} />
          </Box>
        </FranjaTitulo>
      )}
      <Box sx={{ flex: '1 1 0', minHeight: 0, display: 'flex', gap: { md: 2 }, p: { xs: 1.5, md: 2 }, bgcolor: PALETA.fondo, height: { xs: 'auto', md: '100%' } }}>
        {(!celular || !c) && <Box sx={{ width: { xs: '100%', md: 380 }, flexShrink: 0, minHeight: 0 }}>{panelLista}</Box>}
        {(!celular || c) && <Desplazable sx={{ flex: 1, minWidth: 0 }} sxContenido={{ display: 'flex', minHeight: '100%' }}>{ficha}</Desplazable>}
      </Box>
      {edicion && <DialogoCuenta inicial={edicion} categorias={categorias} alCerrar={() => setEdicion(null)} alGuardar={(id) => { setEdicion(null); cargar(); if (id) setSel(id); decir('Cuenta guardada.') }} />}
      <SubirYaml abierto={subirYaml} alCerrar={() => setSubirYaml(false)} alTerminar={(t) => { setSubirYaml(false); cargar(); decir(t) }} />
      <DialogoImportar abierto={importar} alCerrar={() => setImportar(false)} alTerminar={(t) => { setImportar(false); cargar(); decir(t) }} />
    </Marco>
  )
}

function FilaIngreso({ ing, n, total, largo, simbolos, alCambiar, alQuitar }: {
  ing: IngresoEdicion
  n: number
  total: number
  largo: number
  simbolos: boolean
  alCambiar: (i: IngresoEdicion) => void
  alQuitar: () => void
}) {
  const [ver, setVer] = useState(!ing.id)
  const f = fuerza(ing.clave)
  return (
    <Box sx={{ p: 1.5, border: `1px solid ${PALETA.borde}`, borderRadius: 2, bgcolor: PALETA.superficieTenue, display: 'grid', gap: 1.25 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <Typography sx={{ fontSize: 13, fontWeight: 700, flex: 1 }}>Forma de ingreso {n + 1}</Typography>
        {total > 1 && (
          <Tooltip title="Quitar esta forma de ingreso"><IconButton size="small" onClick={alQuitar}><DeleteOutlineIcon fontSize="small" /></IconButton></Tooltip>
        )}
      </Box>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '130px 1fr' }, gap: 1.25 }}>
        <TextField select size="small" label="Se entra con" value={ing.tipo} onChange={(e) => alCambiar({ ...ing, tipo: e.target.value })} SelectProps={{ native: true }}>
          {TIPOS.map((t) => <option key={t} value={t}>{t}</option>)}
        </TextField>
        <TextField
          size="small"
          label={ing.tipo === 'Correo' ? 'Correo' : ing.tipo === 'DNI' ? 'Número de DNI' : ing.tipo === 'RUC' ? 'Número de RUC' : 'Usuario'}
          autoComplete="off"
          value={ing.usuario}
          onChange={(e) => alCambiar({ ...ing, usuario: e.target.value })}
        />
      </Box>
      <TextField
        size="small"
        label="Contraseña"
        type={ver ? 'text' : 'password'}
        autoComplete="new-password"
        value={ing.clave}
        helperText={ing.id && !ing.clave ? 'Vacía: se conserva la contraseña guardada.' : undefined}
        onChange={(e) => alCambiar({ ...ing, clave: e.target.value })}
        InputProps={{
          endAdornment: (
            <InputAdornment position="end">
              <Tooltip title={ver ? 'Ocultar' : 'Mostrar'}>
                <IconButton size="small" onClick={() => setVer((v) => !v)}>{ver ? <VisibilityOffOutlinedIcon fontSize="small" /> : <VisibilityOutlinedIcon fontSize="small" />}</IconButton>
              </Tooltip>
              <Tooltip title="Generar una contraseña segura">
                <IconButton size="small" aria-label="Generar una contraseña segura" onClick={() => { alCambiar({ ...ing, clave: generarClave(largo, simbolos) }); setVer(true) }}><CasinoOutlinedIcon fontSize="small" /></IconButton>
              </Tooltip>
            </InputAdornment>
          ),
        }}
      />
      {ing.clave && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <LinearProgress variant="determinate" value={(f + 1) * 25} sx={{ flex: 1, height: 6, borderRadius: 3, bgcolor: PALETA.borde, '& .MuiLinearProgress-bar': { bgcolor: FUERZA[f].color } }} />
          <Typography sx={{ fontSize: 12, color: FUERZA[f].color, minWidth: 52 }}>{FUERZA[f].texto}</Typography>
        </Box>
      )}
    </Box>
  )
}

function DialogoCuenta({ inicial, categorias, alCerrar, alGuardar }: { inicial: Edicion; categorias: string[]; alCerrar: () => void; alGuardar: (id?: number) => void }) {
  const [e, setE] = useState<Edicion>(inicial)
  const [largo, setLargo] = useState(16)
  const [simbolos, setSimbolos] = useState(true)
  const [opciones, setOpciones] = useState<Institucion[]>([])
  const [error, setError] = useState('')
  const buscar = (q: string) => {
    if (q.trim().length < 2) return
    api<Institucion[]>(`/api/directorio/instituciones?q=${encodeURIComponent(q)}&limite=20`).then(setOpciones).catch(() => setOpciones([]))
  }
  const cambiarIngreso = (n: number, i: IngresoEdicion) => setE((x) => ({ ...x, ingresos: x.ingresos.map((y, k) => (k === n ? i : y)) }))
  const guardar = async () => {
    setError('')
    const { id, institucion: _i, ...cuerpo } = e
    const ingresos = cuerpo.ingresos
      .filter((i) => i.usuario.trim() || i.clave || i.id)
      .map((i) => ({ id: i.id ?? null, tipo: i.tipo, usuario: i.usuario, clave: i.clave || null }))
    try {
      const r = await api<Cuenta>(id ? `/api/contrasenas/${id}` : '/api/contrasenas', {
        method: id ? 'PUT' : 'POST',
        body: JSON.stringify({ ...cuerpo, ingresos }),
      })
      alGuardar(r.id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar.')
    }
  }
  return (
    <Dialog open onClose={alCerrar} maxWidth="sm" fullWidth>
      <DialogTitle>{e.id ? 'Editar cuenta' : 'Nueva cuenta'}</DialogTitle>
      <DialogContent sx={{ display: 'grid', gap: 1.75, pt: '8px !important' }}>
        <TextField size="small" label="Sitio (dirección de ingreso)" placeholder="https://…" value={e.url} onChange={(ev) => setE({ ...e, url: ev.target.value })} />
        <TextField size="small" label="Nombre" placeholder="Ministerio de Educación (MINEDU) · Mesa de partes en línea" value={e.nombre} onChange={(ev) => setE({ ...e, nombre: ev.target.value })} />
        <Typography sx={{ fontSize: 13, color: PALETA.textoTenue, mt: 0.5 }}>
          Si el sitio admite varias formas de ingreso (DNI, correo), agregue cada una con su clave.
        </Typography>
        {e.ingresos.map((i, n) => (
          <FilaIngreso
            key={i.id ?? `nuevo-${n}`}
            ing={i}
            n={n}
            total={e.ingresos.length}
            largo={largo}
            simbolos={simbolos}
            alCambiar={(x) => cambiarIngreso(n, x)}
            alQuitar={() => setE((x) => ({ ...x, ingresos: x.ingresos.filter((_, k) => k !== n) }))}
          />
        ))}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
          <Button size="small" startIcon={<AddIcon />} onClick={() => setE((x) => ({ ...x, ingresos: [...x.ingresos, { ...nuevoIngreso(), tipo: x.ingresos.some((y) => y.tipo === 'DNI') ? 'Correo' : 'DNI' }] }))}>
            Otra forma de ingreso
          </Button>
          <Box sx={{ flex: 1 }} />
          <Typography sx={{ fontSize: 13, color: PALETA.textoTenue, whiteSpace: 'nowrap' }}>Generar: {largo} caracteres</Typography>
          <Slider size="small" min={10} max={32} value={largo} onChange={(_, v) => setLargo(v as number)} sx={{ width: 110 }} />
          <FormControlLabel control={<Switch size="small" checked={simbolos} onChange={(ev) => setSimbolos(ev.target.checked)} />} label={<Typography sx={{ fontSize: 13 }}>Símbolos</Typography>} />
        </Box>
        <Autocomplete
          freeSolo
          options={categorias}
          value={e.categoria}
          onInputChange={(_, v) => setE((x) => ({ ...x, categoria: v }))}
          renderInput={(p) => <TextField {...p} size="small" label="Categoría" placeholder="Mesas de partes, Congreso…" />}
        />
        <Autocomplete
          options={opciones}
          getOptionLabel={(o) => (o.siglas ? `${o.siglas} · ${o.nombre}` : o.nombre)}
          onInputChange={(_, q) => buscar(q)}
          onChange={(_, o) => setE({ ...e, institucion_id: o?.id ?? null, institucion: o?.nombre ?? '', nombre: e.nombre || (o ? `${o.nombre}${o.siglas ? ` (${o.siglas})` : ''}` : '') })}
          renderInput={(p) => <TextField {...p} size="small" label="Institución del directorio (opcional)" helperText={e.institucion ? `Vinculada: ${e.institucion}` : 'Así aparece al enviar un documento a esa institución'} />}
        />
        <TextField size="small" label="Notas" multiline minRows={2} value={e.notas} onChange={(ev) => setE({ ...e, notas: ev.target.value })} />
        <FormControlLabel control={<Switch checked={e.favorita} onChange={(ev) => setE({ ...e, favorita: ev.target.checked })} />} label="Favorita" />
        {!e.id && <FormControlLabel control={<Switch checked={e.solo_yo} onChange={(ev) => setE({ ...e, solo_yo: ev.target.checked })} />} label="Solo para mí: el equipo no la ve" />}
        {error && <Alert severity="error">{error}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button onClick={alCerrar}>Cancelar</Button>
        <Button variant="contained" onClick={() => void guardar()} disabled={!e.nombre.trim() && !e.url.trim()}>Guardar</Button>
      </DialogActions>
    </Dialog>
  )
}

function DialogoImportar({ abierto, alCerrar, alTerminar }: { abierto: boolean; alCerrar: () => void; alTerminar: (texto: string) => void }) {
  const [archivo, setArchivo] = useState<File | null>(null)
  const [prueba, setPrueba] = useState<{ leidas: number; creadas: number; actualizadas: number } | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!abierto) { setArchivo(null); setPrueba(null); setError('') }
  }, [abierto])
  const enviar = async (simular: boolean) => {
    if (!archivo) return
    setError('')
    const fd = new FormData()
    fd.append('archivo', archivo)
    try {
      const r = await subirArchivo<{ leidas: number; creadas: number; actualizadas: number }>(`/api/contrasenas/importar?simular=${simular}`, fd)
      if (simular) setPrueba(r)
      else alTerminar(`Importadas: ${r.creadas} nuevas y ${r.actualizadas} actualizadas. Borre el archivo CSV: tiene las contraseñas sin cifrar.`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo leer el archivo.')
    }
  }
  return (
    <Dialog open={abierto} onClose={alCerrar} maxWidth="sm" fullWidth>
      <DialogTitle>Importar contraseñas</DialogTitle>
      <DialogContent>
        <Typography variant="body2" sx={{ mb: 1.5 }} title="Google: passwords.google.com → Configuración → Exportar. KeePassXC: Base de datos → Exportar → Archivo CSV. Una cuenta con el mismo sitio y usuario se actualiza; las demás se agregan.">
          Acepta el CSV de <b>Google Contraseñas</b>, <b>KeePassXC</b>, Bitwarden o Firefox.
        </Typography>
        <Button component="label" variant="outlined" startIcon={<UploadFileOutlinedIcon />}>
          {archivo ? archivo.name : 'Elegir archivo CSV'}
          <input hidden type="file" accept=".csv,text/csv" onChange={(ev) => { setArchivo(ev.target.files?.[0] ?? null); setPrueba(null) }} />
        </Button>
        {prueba && (
          <Alert severity="info" sx={{ mt: 2 }}>
            El archivo tiene {prueba.leidas} cuenta(s): se agregarán {prueba.creadas} y se actualizarán {prueba.actualizadas}.
          </Alert>
        )}
        {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
        <Divider sx={{ my: 2 }} />
        <Typography variant="caption" color="text.secondary">
          El CSV trae las contraseñas sin cifrar: bórrelo (y vacíe la papelera) en cuanto termine.
        </Typography>
      </DialogContent>
      <DialogActions>
        <Button onClick={alCerrar}>Cancelar</Button>
        {!prueba
          ? <Button variant="contained" disabled={!archivo} onClick={() => void enviar(true)}>Revisar</Button>
          : <Button variant="contained" onClick={() => void enviar(false)}>Importar {prueba.creadas + prueba.actualizadas}</Button>}
      </DialogActions>
    </Dialog>
  )
}
