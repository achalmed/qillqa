/**
 * DIRECTORIO INSTITUCIONAL — la base de instituciones y personas que alimenta
 * al resto del sistema: destinatarios y copias de los documentos (con su
 * tratamiento, cargo y entidad), la mesa de partes del envío, las firmas de
 * respaldo de los proyectos de ley y el organigrama.
 *
 * Rediseño (Edison 2026-10-01: «no es solo una pantalla para consultar: es una
 * base estructural del sistema; debe estar bien organizada y ser fácil de
 * administrar, sin perder funciones ni afectar la información»):
 *   - arriba, el ESTADO DE LA BASE: entidades, dependencias, personas y cuántas
 *     fichas están por completar (con un toque se filtran);
 *   - instituciones: lista con filtros (entidades o todas las dependencias,
 *     tipo, por completar, inactivas) y, en escritorio, la FICHA al lado
 *     (componentes/DetalleInstitucion.tsx) con «lo que usa el sistema»;
 *   - personas: tarjetas con su contacto pulsable y lo que les falta;
 *   - formularios por secciones, con avisos de formato (RUC, correo, URL) y de
 *     POSIBLES DUPLICADOS antes de crear;
 *   - las reglas de completitud viven en `src/directorio.ts`.
 * Todo se carga una vez y se filtra aquí (búsqueda sin tildes, por palabras);
 * los datos se guardan por la misma API de siempre, con la ficha completa.
 *
 * CONTACTOS primero (2026-10-13, Edison: «como Google Contacts y mucho mejor
 * todavía»): `/directorio` abre la lista de personas al estilo de los Contactos
 * de Android (componentes/directorio/VistaContactos.tsx): favoritos, letras,
 * etiquetas, ficha con Llamar/WhatsApp/Correo/Mensaje, importar .vcf/.csv y
 * exportar .vcf. Las instituciones van en `?pestana=instituciones` (`?ver=ID`
 * abre una; `?q=` busca); `?pestana=personas` sigue llevando a los contactos.
 */
import { TablaDistritos } from '../componentes/Distritos'
import { useCallback, useEffect, useMemo, useState, type SetStateAction } from 'react'
import { useSearchParams } from 'react-router'
import Typography from '@mui/material/Typography'
import { PALETA } from '../paleta'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import TextField from '@mui/material/TextField'
import MenuItem from '@mui/material/MenuItem'
import Chip from '@mui/material/Chip'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import Link from '@mui/material/Link'
import Snackbar from '@mui/material/Snackbar'
import Alert from '@mui/material/Alert'
import ButtonBase from '@mui/material/ButtonBase'
import Avatar from '@mui/material/Avatar'
import InputAdornment from '@mui/material/InputAdornment'
import LinearProgress from '@mui/material/LinearProgress'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import InboxOutlinedIcon from '@mui/icons-material/InboxOutlined'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import AddIcon from '@mui/icons-material/Add'
import CloudDownloadIcon from '@mui/icons-material/CloudDownload'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import SearchIcon from '@mui/icons-material/Search'
import CloseIcon from '@mui/icons-material/Close'
import ApartmentOutlinedIcon from '@mui/icons-material/ApartmentOutlined'
import GavelOutlinedIcon from '@mui/icons-material/GavelOutlined'
import AccountBalanceOutlinedIcon from '@mui/icons-material/AccountBalanceOutlined'
import MapOutlinedIcon from '@mui/icons-material/MapOutlined'
import LocationCityOutlinedIcon from '@mui/icons-material/LocationCityOutlined'
import SchoolOutlinedIcon from '@mui/icons-material/SchoolOutlined'
import BusinessOutlinedIcon from '@mui/icons-material/BusinessOutlined'
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline'
import AccountTreeIcon from '@mui/icons-material/AccountTree'
import DetalleInstitucion, { ETIQUETA_CATEGORIA, FichaInstitucion } from '../componentes/DetalleInstitucion'
import { DialogoOrganigrama } from '../componentes/Organigrama'
import Marco from '../componentes/Marco'
import BarraModulo from '../componentes/BarraModulo'
import { DialogoMesasFaltantes } from '../componentes/MesaDePartes'
import VistaContactos from '../componentes/directorio/VistaContactos'
import FormularioContacto from '../componentes/directorio/FormularioContacto'
import FormularioInstitucion from '../componentes/directorio/FormularioInstitucion'
import { etiquetasEnUso } from '../componentes/directorio/contactos'
import { alLlegarLecturaNueva, api } from '../api'
import {
  INST_VACIA, ORDEN_TIPOS, PERS_VACIA, tienePendientes,
  esEntidad, faltan, normal,
  requisitosInstitucion, tipoUno, tipoVarios,
  type Institucion, type Persona,
} from '../directorio'
import { confirmar } from '../componentes/Dialogos'
import { Segmentado } from '@qillqa/tiqsi/estilo'
import { ANCHO_RIEL, AsaLista, Desplazable, FICHA, FilaTeselas, FranjaTitulo, RielLista, Tesela, VacioFicha, filaElegida, filaVelo, parteDe, usePanelRecogido } from '@qillqa/tiqsi'
import { usarAltoVisible } from '../componentes/directorio/altoVisible'

// --------------------------- árbol de jerarquía ---------------------------
function NodoArbol({
  inst,
  porPadre,
  nivel,
  alAbrir,
  alOrganigrama,
  abiertos,
  alternar,
  visibles,
}: {
  inst: Institucion
  porPadre: Map<number, Institucion[]>
  nivel: number
  alAbrir: (id: number) => void
  alOrganigrama: (id: number) => void
  abiertos: Set<number>
  alternar: (id: number) => void
  // En búsqueda: solo se pintan los nodos que casan y sus ancestros.
  visibles: Set<number> | null
}) {
  const hijos = (porPadre.get(inst.id) ?? []).filter(
    (h) => !visibles || visibles.has(h.id),
  )
  const abierto = abiertos.has(inst.id)
  return (
    <>
      {/* Sangría más corta en el celular para que los niveles hondos quepan;
          el contenedor del árbol se desplaza a lo ancho si aun así no caben. */}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, pl: { xs: nivel * 1.5, sm: nivel * 3 }, py: { xs: 0.5, sm: 0.25 } }}>
        {hijos.length > 0 ? (
          <IconButton size="small" onClick={() => alternar(inst.id)} sx={{ p: 0.25 }} aria-label={abierto ? 'Contraer' : 'Expandir'}>
            {abierto ? <ExpandMoreIcon fontSize="small" /> : <ChevronRightIcon fontSize="small" />}
          </IconButton>
        ) : (
          <Box sx={{ width: 28, textAlign: 'center', color: 'text.disabled' }}>·</Box>
        )}
        <Link
          component="button"
          underline="hover"
          color="inherit"
          onClick={() => alAbrir(inst.id)}
          sx={{ fontSize: 14, textAlign: 'left', minHeight: 24 }}
        >
          {inst.siglas ? <b>{inst.siglas} · </b> : null}
          {inst.nombre}
        </Link>
        {/* La categoría y cuántas dependen de ella, en texto tenue (2026-12-13; antes, dos pastillas por renglón). */}
        {(inst.categoria || hijos.length > 0) && (
          <Typography component="span" sx={{ fontSize: 12, color: 'text.secondary', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
            {[inst.categoria ? ETIQUETA_CATEGORIA[inst.categoria] ?? inst.categoria : '', hijos.length > 0 ? String(hijos.length) : ''].filter(Boolean).join(' · ')}
          </Typography>
        )}
        {hijos.length > 0 && (
          <Tooltip title="Ver organigrama gráfico">
            <IconButton size="small" onClick={() => alOrganigrama(inst.id)} sx={{ p: 0, width: 24, height: 24, color: 'text.secondary', '&:hover': { color: 'text.primary' } }} aria-label="Ver organigrama">
              <AccountTreeIcon sx={{ fontSize: 16 }} />
            </IconButton>
          </Tooltip>
        )}
      </Box>
      {abierto &&
        hijos.map((h) => (
          <NodoArbol
            key={h.id}
            inst={h}
            porPadre={porPadre}
            nivel={nivel + 1}
            alAbrir={alAbrir}
            alOrganigrama={alOrganigrama}
            abiertos={abiertos}
            alternar={alternar}
            visibles={visibles}
          />
        ))}
    </>
  )
}

function Arbol({
  instituciones,
  q,
  alAbrir,
  alOrganigrama,
}: {
  instituciones: Institucion[]
  q: string
  alAbrir: (id: number) => void
  alOrganigrama: (id: number) => void
}) {
  const [abiertos, setAbiertos] = useState<Set<number>>(new Set())
  const ids = new Set(instituciones.map((i) => i.id))
  const porId = new Map<number, Institucion>(instituciones.map((i) => [i.id, i]))
  const porPadre = new Map<number, Institucion[]>()
  const raices: Institucion[] = []
  for (const i of instituciones) {
    if (i.parent_id !== null && ids.has(i.parent_id)) {
      const lista = porPadre.get(i.parent_id) ?? []
      lista.push(i)
      porPadre.set(i.parent_id, lista)
    } else {
      raices.push(i)
    }
  }
  // Hermanos en el ORDEN del organigrama oficial; alfabético como desempate.
  const cmp = (a: Institucion, b: Institucion) =>
    a.orden - b.orden || a.nombre.localeCompare(b.nombre)
  porPadre.forEach((lista) => lista.sort(cmp))

  // Búsqueda: nodos que casan + TODOS sus ancestros, con la ruta abierta.
  const t = q.trim().toLowerCase()
  let visibles: Set<number> | null = null
  let abiertosEfectivos = abiertos
  if (t) {
    visibles = new Set<number>()
    const abrir = new Set<number>()
    for (const i of instituciones) {
      // Sin tildes y palabra por palabra, como Contactos e Instituciones (2026-11-13; antes «educacion» no hallaba «Educación»).
      if (casa(t, [i.nombre, i.siglas])) {
        let n: Institucion | undefined = i
        while (n && !visibles.has(n.id)) {
          visibles.add(n.id)
          const p: Institucion | undefined =
            n.parent_id !== null ? porId.get(n.parent_id) : undefined
          if (p) abrir.add(p.id)
          n = p
        }
      }
    }
    abiertosEfectivos = abrir
  }

  const alternar = (id: number) =>
    setAbiertos((prev) => {
      const s = new Set(prev)
      if (s.has(id)) s.delete(id)
      else s.add(id)
      return s
    })
  const expandirTodo = () =>
    setAbiertos(new Set(instituciones.filter((i) => porPadre.has(i.id)).map((i) => i.id)))
  const contraerTodo = () => setAbiertos(new Set())

  const grupos = ORDEN_TIPOS.map((tp) => ({
    tipo: tp,
    lista: raices
      .filter((r) => r.tipo === tp && (!visibles || visibles.has(r.id)))
      .sort(cmp),
  })).filter((g) => g.lista.length > 0)

  return (
    <Box sx={{ ...FICHA, p: { xs: 1.5, sm: 2.5 }, overflowX: 'auto' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5, flexWrap: 'wrap' }}>
        <Typography variant="body2" color="text.secondary" sx={{ flexGrow: 1, flexBasis: { xs: '100%', md: 0 } }} title="La búsqueda de arriba encuentra cualquier dependencia y abre su ruta.">
          Estado → institución → órganos → unidades: clic en un nombre para ver su detalle.
        </Typography>
        <Button size="small" onClick={expandirTodo}>Expandir todo</Button>
        <Button size="small" onClick={contraerTodo}>Contraer todo</Button>
      </Box>
      {grupos.length === 0 && (
        <Typography variant="body2" color="text.secondary">
          Nada coincide con la búsqueda.
        </Typography>
      )}
      {grupos.map((g) => (
        <Box key={g.tipo} sx={{ mb: 1.5 }}>
          <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
            {tipoVarios(g.tipo)} ({g.lista.length})
          </Typography>
          {g.lista.map((r) => (
            <NodoArbol
              key={r.id}
              inst={r}
              porPadre={porPadre}
              nivel={0}
              alAbrir={alAbrir}
              alOrganigrama={alOrganigrama}
              abiertos={abiertosEfectivos}
              alternar={alternar}
              visibles={visibles}
            />
          ))}
        </Box>
      ))}
    </Box>
  )
}

// ------------------------------ piezas -----------------------------------

/** Buscar por palabras, sin tildes: todas las palabras en algún campo. */
const casa = (q: string, campos: (string | undefined | null)[]) => {
  const palabras = normal(q).split(' ').filter(Boolean)
  if (!palabras.length) return true
  const texto = normal(campos.filter(Boolean).join(' '))
  return palabras.every((p) => texto.includes(p))
}

const POR_PAGINA = 60

/** «Mostrar más» al pie de una lista larga (el directorio tiene miles). */
function MasFilas({ visibles, total, alMostrar }: { visibles: number; total: number; alMostrar: () => void }) {
  if (visibles >= total) return null
  return (
    <Button fullWidth onClick={alMostrar} sx={{ mt: 1 }}>
      Mostrar más ({visibles.toLocaleString('es-PE')} de {total.toLocaleString('es-PE')})
    </Button>
  )
}

/** Sin siglas, el tipo dice más que unas iniciales («GR» para los 25 gobiernos regionales). */
const ICONO_TIPO: Record<string, typeof ApartmentOutlinedIcon> = {
  poder: GavelOutlinedIcon, ministerio: AccountBalanceOutlinedIcon, region: MapOutlinedIcon,
  municipalidad: LocationCityOutlinedIcon, universidad: SchoolOutlinedIcon, empresa: BusinessOutlinedIcon,
}
function IconoTipo({ tipo }: { tipo: string }) {
  const I = ICONO_TIPO[tipo] ?? ApartmentOutlinedIcon
  return <I sx={{ fontSize: 20 }} />
}

function FilaInstitucion({ i, padre, faltantes, elegida, alElegir }: { i: Institucion; padre?: Institucion; faltantes: number; elegida: boolean; alElegir: () => void }) {
  return (
    <ButtonBase
      onClick={alElegir}
      aria-current={elegida}
      sx={{
        display: 'flex', alignItems: 'center', gap: 1.25, width: '100%', justifyContent: 'flex-start', textAlign: 'left', px: 1.5, py: 1.1,
        borderRadius: '12px', opacity: i.activo ? 1 : 0.55,
        // La fila responde con un velo; la elegida, con su ficha al lado, va en tinta (el mosaico, 2026-12-13).
        ...filaVelo, ...(elegida ? { ...filaElegida, '& .MuiChip-root.MuiChip-root': { color: 'inherit', borderColor: 'currentColor' }, '& .MuiChip-root .MuiChip-icon': { color: 'inherit' } } : {}),
      }}
    >
      <Avatar variant="rounded" sx={{ width: 40, height: 40, borderRadius: '12px', fontSize: i.siglas && i.siglas.length > 4 ? 11 : 13, fontWeight: 700,
        bgcolor: elegida ? 'background.paper' : esEntidad(i) ? PALETA.veloMedio : PALETA.superficieMedia, color: 'text.primary' }}>
        {i.siglas ? i.siglas.slice(0, 6) : <IconoTipo tipo={i.tipo} />}
      </Avatar>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography sx={{ fontSize: 14, fontWeight: 600, lineHeight: 1.3, overflowWrap: 'anywhere', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{i.nombre}</Typography>
        <Typography className="fila-tenue" sx={{ overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflowWrap: 'anywhere', fontSize: 12, color: 'text.secondary', lineHeight: 1.35 }}>
          {tipoUno(i.tipo)}
          {i.region ? ` · ${i.region}` : ''}
          {padre ? ` · de ${padre.siglas || padre.nombre}` : ''}
          {!i.activo ? ' · inactiva' : ''}
        </Typography>
      </Box>
      {faltantes > 0 ? (
        <Tooltip title={`Le faltan ${faltantes} dato(s) que usa el sistema`}>
          <Chip size="small" color="warning" variant="outlined" icon={<ErrorOutlineIcon />} label={faltantes}
            sx={{ height: 22, fontSize: 12 }} />
        </Tooltip>
      ) : (
        <ChevronRightIcon sx={{ color: elegida ? 'inherit' : 'text.disabled', opacity: elegida ? 0.6 : 1 }} />
      )}
    </ButtonBase>
  )
}

type Pestana = 'contactos' | 'instituciones' | 'jerarquia' | 'distritos'

/** Lo último que se cargó del Directorio en esta sesión (sobrevive al cambiar de pantalla). */
const ULTIMO: { inst: Institucion[] | null; pers: Persona[] | null } = { inst: null, pers: null }

export default function Directorio() {
  const tema = useTheme()
  const [mesasFaltantes, setMesasFaltantes] = useState(false)
  // Escritorio: la ficha va al lado de la lista; más angosto, en una ventana.
  const conPanel = useMediaQuery(tema.breakpoints.up('md'))
  const cajaFicha = usarAltoVisible(conPanel)
  // La lista de instituciones se recoge para dejarle el ancho a la ficha (2026-12-13).
  const [listaInstRecogida, alternarListaInst] = usePanelRecogido('directorio_instituciones_lista')
  // Todos los roles ven, buscan, crean y editan (Fase 2). Solo el administrador
  // importa en masa, desactiva y gestiona enlaces; esas acciones se ocultan al
  // resto (el backend igual las rechaza con 403). Pedido de Edison 2026-08-31.
  const esAdmin = localStorage.getItem('qillqa_rol') === 'administrador'
  // La pestaña vive en la dirección (`?pestana=instituciones|jerarquia|distritos`; sin ella,
  // los contactos; `personas`, el nombre de antes, también): la franja del Marco la cambia.
  const [consulta, setConsulta] = useSearchParams()
  const pq = consulta.get('pestana')
  const tab: Pestana = pq === 'instituciones' || pq === 'jerarquia' || pq === 'distritos' ? pq : 'contactos'

  // --- datos: todo una vez; se filtra aquí ---------------------------------
  // Lo último cargado en esta sesión se pinta al instante al volver (2026-11-13): antes cada entrada al Directorio
  // esperaba otra vez las dos descargas completas. La copia del equipo (api.ts) cubre la primera entrada.
  const [instAll, setInstAllEstado] = useState<Institucion[] | null>(() => ULTIMO.inst)
  const [persAll, setPersAllEstado] = useState<Persona[] | null>(() => ULTIMO.pers)
  const setInstAll = useCallback((v: SetStateAction<Institucion[] | null>) => setInstAllEstado((previo) => (ULTIMO.inst = typeof v === 'function' ? v(previo) : v)), [])
  const setPersAll = useCallback((v: SetStateAction<Persona[] | null>) => setPersAllEstado((previo) => (ULTIMO.pers = typeof v === 'function' ? v(previo) : v)), [])
  const [aviso, setAviso] = useState<{ tipo: 'success' | 'error' | 'warning'; texto: string } | null>(null)
  const [importando, setImportando] = useState(false)
  const [version, setVersion] = useState(0)
  const cargar = useCallback(() => {
    api<Institucion[]>('/api/directorio/instituciones?q=&inactivos=true&limite=20000').then(setInstAll).catch(() => setInstAll([]))
    api<Persona[]>('/api/directorio/personas?q=&inactivos=true&limite=20000').then(setPersAll).catch(() => setPersAll([]))
    setVersion((v) => v + 1)
  }, [setInstAll, setPersAll])
  useEffect(cargar, [cargar])
  // Si se mostró lo guardado y del servidor llegó algo distinto, se vuelve a pintar (sin volver a descargar).
  useEffect(() => alLlegarLecturaNueva('/api/directorio/', cargar), [cargar])

  // Activas: árbol, selectores de «depende de» y de institución de la persona.
  const todas = useMemo(() => (instAll ?? []).filter((i) => i.activo), [instAll])
  const porId = useMemo(() => new Map((instAll ?? []).map((i) => [i.id, i])), [instAll])
  const autoridades = useMemo(() => {
    const m = new Map<number, number>()
    for (const p of persAll ?? []) if (p.activo && p.institucion_id) m.set(p.institucion_id, (m.get(p.institucion_id) ?? 0) + 1)
    return m
  }, [persAll])
  // Lo que le falta a cada entidad (solo a las ENTIDADES: las dependencias
  // tramitan por la mesa de partes de su entidad).
  const faltaInst = useCallback((i: Institucion) => (esEntidad(i) ? faltan(requisitosInstitucion(i, autoridades.get(i.id) ?? 0)).length : 0), [autoridades])

  // --- filtros -----------------------------------------------------------
  const [q, setQ] = useState(() => consulta.get('q') ?? '')
  // Otra pantalla pide buscar a alguien con la página ya abierta (un panel de la vista dividida): la búsqueda lo sigue.
  const qPedida = consulta.get('q')
  // Puesta en el buscador, la `q` sale de la dirección (2026-12-14): la vista dividida recuerda la dirección de cada
  // panel y, con `?q=` ahí, la búsqueda volvía en cada recarga aunque se hubiera borrado.
  useEffect(() => {
    if (!qPedida) return
    setQ(qPedida)
    setConsulta((previa) => { const n = new URLSearchParams(previa); n.delete('q'); return n }, { replace: true })
  }, [qPedida]) // eslint-disable-line react-hooks/exhaustive-deps
  const [alcance, setAlcance] = useState<'entidades' | 'todas'>('entidades')
  const [tipo, setTipo] = useState('')
  const [porCompletar, setPorCompletar] = useState(false)
  // «Con pendientes» (2026-10-28): lo que falta o está por confirmar según la carga del directorio completo.
  const [conPendientes, setConPendientes] = useState(false)
  const [inactivas, setInactivas] = useState(false)
  const [cuantas, setCuantas] = useState(POR_PAGINA)
  useEffect(() => setCuantas(POR_PAGINA), [q, alcance, tipo, porCompletar, inactivas, tab])

  const entidades = todas.filter(esEntidad)
  const entidadesIncompletas = entidades.filter((i) => faltaInst(i) > 0)
  const personasActivas = (persAll ?? []).filter((p) => p.activo)

  const listaInst = useMemo(() => {
    const t = q.trim()
    return (instAll ?? [])
      .filter((i) => (inactivas ? !i.activo : i.activo))
      // Al buscar se mira en todas las dependencias, no solo en las entidades.
      .filter((i) => alcance === 'todas' || t || esEntidad(i))
      .filter((i) => !tipo || i.tipo === tipo)
      .filter((i) => !porCompletar || faltaInst(i) > 0)
      .filter((i) => !conPendientes || tienePendientes(i))
      .filter((i) => casa(t, [i.nombre, i.siglas, i.region, tipoUno(i.tipo), i.sector]))
      .sort((a, b) => ORDEN_TIPOS.indexOf(a.tipo) - ORDEN_TIPOS.indexOf(b.tipo) || a.nombre.localeCompare(b.nombre, 'es'))
  }, [instAll, q, alcance, tipo, porCompletar, conPendientes, inactivas, faltaInst])
  const nConPendientes = useMemo(() => (instAll ?? []).filter((i) => i.activo && tienePendientes(i)).length, [instAll])
  const nInactivas = useMemo(() => (instAll ?? []).filter((i) => !i.activo).length, [instAll])
  const tiposConConteo = useMemo(() => {
    const m = new Map<string, number>()
    for (const i of todas) if (alcance === 'todas' || esEntidad(i)) m.set(i.tipo, (m.get(i.tipo) ?? 0) + 1)
    return ORDEN_TIPOS.filter((t) => m.has(t)).map((t) => ({ tipo: t, n: m.get(t)! }))
  }, [todas, alcance])

  // --- selección y diálogos --------------------------------------------------
  const [sel, setSel] = useState<number | null>(null)
  const [detalleId, setDetalleId] = useState<number | null>(null)
  const [organigramaId, setOrganigramaId] = useState<number | null>(null)
  const [edInst, setEdInst] = useState<Institucion | null>(null)
  const [edPers, setEdPers] = useState<Persona | null>(null)
  // `?ver=ID` (desde la agenda, el mapa o un contacto): esa institución, al lado o en ventana.
  useEffect(() => {
    const ver = Number(consulta.get('ver'))
    if (!ver || tab !== 'instituciones' || !instAll) return
    if (conPanel) setSel(ver)
    else setDetalleId(ver)
    const c = new URLSearchParams(consulta)
    c.delete('ver')
    setConsulta(c, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consulta, tab, instAll, conPanel])
  // En escritorio, al entrar o al filtrar se elige la primera de la lista.
  useEffect(() => {
    if (!conPanel || tab !== 'instituciones') return
    if (!listaInst.length) return setSel(null)
    if (sel === null || !listaInst.some((i) => i.id === sel)) setSel(listaInst[0].id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listaInst, conPanel, tab])
  /** Abrir una institución: al lado en escritorio, en ventana si no. */
  const abrirInst = (id: number) => {
    if (conPanel && tab === 'instituciones') setSel(id)
    else setDetalleId(id)
  }

  // --- acciones ---------------------------------------------------------------
  const importar = async () => {
    setImportando(true)
    try {
      const r = await api<{ instituciones: number; actualizadas: number; personas: number; enlaces: number; avisos?: string[] }>('/api/directorio/importar', { method: 'POST' })
      const resumen = `Importación lista: +${r.instituciones} instituciones (${r.actualizadas} actualizadas), +${r.personas} personas, +${r.enlaces} enlaces.`
      setAviso(r.avisos?.length ? { tipo: 'warning', texto: `${resumen} Atención: ${r.avisos.join(' ')}` } : { tipo: 'success', texto: resumen })
      cargar()
    } catch (e) {
      setAviso({ tipo: 'error', texto: e instanceof Error ? e.message : 'No se pudo importar.' })
    } finally {
      setImportando(false)
    }
  }
  const desactivar = async (cual: 'instituciones' | 'personas', id: number, nombre: string) => {
    if (!(await confirmar(`¿Desactivar «${nombre}»? Dejará de sugerirse en los documentos (no se borra; se puede reactivar al editarla).`, { aceptar: 'Desactivar', peligro: true }))) return
    try {
      await api(`/api/directorio/${cual}/${id}`, { method: 'DELETE' })
      // Fuera de la lista al instante (2026-11-13): la relectura trae todo el directorio (más de 1 MB) y tardaba
      // segundos en llegar, así que el aviso decía «desactivada» con la ficha aún a la vista. Ella deja todo al día.
      const baja = <T extends { id: number; activo: boolean }>(xs: T[] | null) => xs?.map((x) => (x.id === id ? { ...x, activo: false } : x)) ?? xs
      if (cual === 'personas') setPersAll(baja)
      else setInstAll(baja)
      setAviso({ tipo: 'success', texto: `«${nombre}» desactivada.` })
      cargar()
    } catch (e) {
      setAviso({ tipo: 'error', texto: e instanceof Error ? e.message : 'No se pudo desactivar.' })
    }
  }

  const propsFicha = {
    todas,
    version,
    alEditar: (i: Institucion) => setEdInst({ ...i }),
    alNavegar: abrirInst,
    alOrganigrama: (i: Institucion) => setOrganigramaId(i.id),
    alAvisar: (t: 'success' | 'error', texto: string) => setAviso({ tipo: t, texto }),
    alNuevaPersona: (id: number) => setEdPers({ ...PERS_VACIA, institucion_id: id }),
    alEditarPersona: (p: Persona) => setEdPers({ ...(persAll ?? []).find((x) => x.id === p.id), ...p }),
    // Tocar una autoridad abre su ficha de contacto.
    alVerPersona: (p: Persona) => {
      setDetalleId(null)
      setConsulta(new URLSearchParams({ contacto: String(p.id) }))
    },
  }
  /** Tras guardar o marcar un favorito: la persona nueva o cambiada, en la lista cargada. */
  const actualizarPersona = (p: Persona) =>
    setPersAll((lista) => {
      const l = lista ?? []
      return l.some((x) => x.id === p.id) ? l.map((x) => (x.id === p.id ? { ...x, ...p } : x)) : [...l, p]
    })
  const elegida = sel !== null ? porId.get(sel) ?? null : null
  const cargando = instAll === null || persAll === null

  // Lo que va en «⋮» de todas las pestañas (y de los contactos).
  const accionesDirectorio = [
    { etiqueta: 'Mesas de partes que faltan', icono: <InboxOutlinedIcon fontSize="small" />, alPulsar: () => setMesasFaltantes(true) },
    esAdmin && {
      etiqueta: importando ? 'Importando…' : 'Importar de marcadores',
      icono: <CloudDownloadIcon fontSize="small" />,
      alPulsar: () => void importar(),
      deshabilitada: importando,
    },
  ]

  const buscador = (
    <TextField
      type="search"
      size="small"
      placeholder={tab === 'jerarquia' ? 'Buscar en la jerarquía' : 'Buscar instituciones'}
      title={tab === 'jerarquia' ? 'Buscar una institución, órgano u oficina en la jerarquía' : 'Buscar por nombre, siglas, región o tipo'}
      value={q}
      onChange={(e) => setQ(e.target.value)}
      sx={{ flex: '1 1 160px', width: { md: 280 }, minWidth: 0, '& .MuiOutlinedInput-root': { borderRadius: '22px', bgcolor: PALETA.fondo, height: 44, '& fieldset': { borderColor: 'transparent' } } }}
      InputProps={{
        startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment>,
        endAdornment: q ? <IconButton size="small" onClick={() => setQ('')} aria-label="Limpiar la búsqueda"><CloseIcon fontSize="small" /></IconButton> : undefined,
      }}
      inputProps={{ 'aria-label': tab === 'jerarquia' ? 'Buscar una institución, órgano u oficina en la jerarquía' : 'Buscar por nombre, siglas, región o tipo' }}
    />
  )

  return (
    <Marco
      modulo="directorio"
      fondo={PALETA.fondo}
    >
      <Box sx={{ px: { xs: 1.5, sm: 2.5 }, py: { xs: 1.5, sm: 2.5 }, maxWidth: 1600, width: '100%', mx: 'auto' }}>
        {/* Distritos y aniversarios (2026-10-06): su propia vista, sin el buscador del directorio. */}
        {tab === 'distritos' ? <TablaDistritos qInicial={consulta.get('q') ?? ''} ordenInicial={consulta.get('orden') ?? ''} fechaInicial={consulta.get('fecha') ?? ''} /> : tab === 'contactos' ? (
          <VistaContactos
            personas={persAll}
            porId={porId}
            todas={todas}
            esAdmin={esAdmin}
            masAcciones={accionesDirectorio}
            alRecargar={cargar}
            alActualizar={actualizarPersona}
            alAvisar={(tipo, texto) => setAviso({ tipo, texto })}
            alVerInstitucion={setDetalleId}
            alDesactivar={(p) => void desactivar('personas', p.id, p.nombre)}
          />
        ) : (<>
        {/* LA FRANJA (el mosaico, 2026-12-13): la vista con lo que la base tiene y, a la derecha, lo que iba en la barra del
            módulo: el buscador, «Nueva institución», actualizar y «⋮». */}
        <FranjaTitulo rotulo="Directorio" titulo={tab === 'jerarquia' ? 'Jerarquía' : 'Instituciones'} sx={{ mb: 1.5 }}
          contexto={cargando ? undefined : [
            { n: entidades.length, texto: 'entidades del Estado', uno: 'entidad del Estado' },
            { n: todas.length - entidades.length, texto: 'dependencias', uno: 'dependencia' },
            { n: personasActivas.length, texto: 'contactos', uno: 'contacto', alPulsar: () => setConsulta(new URLSearchParams()) },
          ]}>
          {buscador}
          {tab !== 'jerarquia' && (
            <Button
              // Con una institución abierta al lado, la acción rellena es la de su ficha («Editar datos»): esta se
              // delinea (Von Restorff, 2026-11-14; la auditoría contaba dos rellenas).
              variant={sel ? 'outlined' : 'contained'}
              disableElevation
              startIcon={<AddIcon />}
              onClick={() => setEdInst({ ...INST_VACIA })}
              sx={{ order: 2, whiteSpace: 'nowrap', borderRadius: '22px', height: 44, px: 2 }}
            >
              Nueva institución
            </Button>
          )}
          {/* En el celular, actualizar y «⋮» van junto al buscador y la acción baja a su línea. */}
          <Box sx={{ order: { xs: 1, md: 3 }, flexShrink: 0 }}><BarraModulo alActualizar={cargar} mb={0} mas={accionesDirectorio} /></Box>
        </FranjaTitulo>
        {cargando && <LinearProgress sx={{ mb: 2 }} />}

        {/* El estado de la base, en teselas: qué hay y qué falta (un toque filtra, otro lo quita). Las cuentas son las de
            siempre, de toda la base. */}
        {!cargando && tab === 'instituciones' && (
          <FilaTeselas etiqueta="Estado de la base de instituciones" minimo={140} sx={{ mb: { xs: 1.5, md: 2 } }}>
            <Tesela tinta orden={1} n={entidades.length} etiqueta={entidades.length === 1 ? 'entidad' : 'entidades'} nota="del Estado"
              alPulsar={porCompletar || conPendientes || inactivas ? () => { setPorCompletar(false); setConPendientes(false); setInactivas(false) } : undefined}
              titulo={porCompletar || conPendientes || inactivas ? 'Verlas todas' : undefined} />
            <Tesela orden={2} n={entidadesIncompletas.length} etiqueta="Por completar" alerta={entidadesIncompletas.length > 0} activa={porCompletar} parte={parteDe(entidadesIncompletas.length, entidades.length)}
              alPulsar={() => { setPorCompletar((v) => !v); setConPendientes(false); setInactivas(false) }} titulo="Las fichas a las que les falta un dato que el sistema usa" />
            {nConPendientes > 0 && (
              <Tesela orden={3} n={nConPendientes} etiqueta="Con pendientes" activa={conPendientes} parte={parteDe(nConPendientes, todas.length)}
                alPulsar={() => { setConPendientes((v) => !v); setPorCompletar(false); setInactivas(false) }} />
            )}
            <Tesela orden={4} n={nInactivas} etiqueta="Inactivas" activa={inactivas}
              alPulsar={() => { setInactivas((v) => !v); setPorCompletar(false); setConPendientes(false) }} />
          </FilaTeselas>
        )}

        {tab === 'instituciones' && (
          <Box sx={{ display: 'flex', gap: 1, mb: 1.5, alignItems: 'center', flexWrap: 'wrap' }}>
            <Segmentado etiqueta="Alcance" valor={alcance} alElegir={(v) => setAlcance(v)} opciones={[{ v: 'entidades', t: 'Entidades' }, { v: 'todas', t: 'Con dependencias' }]} />
            <TextField select size="small" value={tipo} onChange={(e) => setTipo(e.target.value)} SelectProps={{ displayEmpty: true }} inputProps={{ 'aria-label': 'Tipo de institución' }} sx={{ minWidth: 170, flexShrink: 0, '& .MuiInputBase-root': { borderRadius: 999, bgcolor: 'background.paper' } }}>
              <MenuItem value="">Todos los tipos</MenuItem>
              {tiposConConteo.map((t) => <MenuItem key={t.tipo} value={t.tipo}>{tipoVarios(t.tipo)} · {t.n}</MenuItem>)}
            </TextField>
          </Box>
        )}
        {/* ------------------------- instituciones ------------------------- */}
        {tab === 'instituciones' && !cargando && (
          <Box sx={{ display: 'grid', gridTemplateColumns: conPanel && listaInstRecogida ? `${ANCHO_RIEL}px minmax(0, 1fr)` : { xs: '1fr', md: 'minmax(340px, 440px) minmax(0, 1fr)' }, gap: conPanel && listaInstRecogida ? 1 : 2, alignItems: 'start' }}>
            {conPanel && listaInstRecogida && <RielLista rotulo="Mostrar la lista de instituciones" alPulsar={alternarListaInst} arriba="calc(var(--marco-alto, 0px) + 16px)" />}
            <Box sx={{ minWidth: 0, display: conPanel && listaInstRecogida ? 'none' : 'block' }}>
              {conPanel && <AsaLista rotulo="Ocultar la lista de instituciones" alPulsar={alternarListaInst} hueco={16} arriba="calc(var(--marco-alto, 0px) + 16px)" />}
              <Typography variant="caption" color="text.secondary" component="p" sx={{ mb: 0.75, px: 0.5 }}>
                {listaInst.length.toLocaleString('es-PE')} {listaInst.length === 1 ? 'resultado' : 'resultados'}
                {porCompletar ? ' · les falta algún dato que usa el sistema' : ''}
                {alcance === 'entidades' && !q.trim() && !inactivas ? ' · sus dependencias están dentro de cada ficha' : ''}
              </Typography>
              <Box sx={{ ...FICHA, overflow: 'hidden', p: 0.75 }}>
                <Desplazable sx={{ maxHeight: { md: 'calc(100vh - 380px)' }, minHeight: { xs: 'auto', md: 0 } }}>
                {listaInst.slice(0, cuantas).map((i) => (
                  <FilaInstitucion
                    key={i.id}
                    i={i}
                    padre={i.parent_id !== null ? porId.get(i.parent_id) : undefined}
                    faltantes={faltaInst(i)}
                    elegida={conPanel && sel === i.id}
                    alElegir={() => abrirInst(i.id)}
                  />
                ))}
                {listaInst.length === 0 && (
                  <VacioFicha icono={<ApartmentOutlinedIcon />} sx={{ py: 4 }}
                    titulo={q.trim() || porCompletar || conPendientes || inactivas || tipo ? 'Ninguna institución coincide con la búsqueda o los filtros.' : 'Sin instituciones.'}
                    texto={q.trim() || porCompletar || conPendientes || inactivas || tipo ? undefined : 'Use «Nueva institución» o «Importar de marcadores».'} />
                )}
                <MasFilas visibles={cuantas} total={listaInst.length} alMostrar={() => setCuantas((n) => n + POR_PAGINA)} />
                </Desplazable>
              </Box>
            </Box>
            {conPanel && (
              // La caja pegajosa mide lo visible desde su borde (componentes/directorio/altoVisible.ts).
              <Box ref={cajaFicha} sx={{ minWidth: 0, position: 'sticky', top: 'calc(var(--marco-alto, 0px) + 12px)', maxHeight: 'calc(100vh - 24px - var(--marco-alto, 0px))', display: 'flex', flexDirection: 'column' }}>
              <Desplazable sx={{ flex: '0 1 auto' }} sxContenido={{ pr: 0.5 }}>
                {elegida ? (
                  <>
                    <FichaInstitucion inst={elegida} {...propsFicha} />
                    {esAdmin && elegida.activo && (
                      <Button size="small" color="error" startIcon={<DeleteOutlineIcon />} onClick={() => desactivar('instituciones', elegida.id, elegida.nombre)} sx={{ mt: 1 }}>
                        Desactivar esta institución
                      </Button>
                    )}
                  </>
                ) : (
                  <Box sx={{ ...FICHA }}><VacioFicha icono={<ApartmentOutlinedIcon />} titulo="Elija una institución para ver su ficha." /></Box>
                )}
              </Desplazable>
              </Box>
            )}
          </Box>
        )}

        {tab === 'jerarquia' && !cargando && (
          <Arbol instituciones={todas} q={q} alAbrir={setDetalleId} alOrganigrama={setOrganigramaId} />
        )}
        </>)}
      </Box>

      {/* ----------------------- formulario institución ----------------------- */}
      <FormularioInstitucion
        inicial={edInst}
        todas={todas}
        instAll={instAll ?? []}
        alCerrar={() => setEdInst(null)}
        alGuardado={(r, nuevo) => {
          setEdInst(null)
          setAviso({ tipo: 'success', texto: nuevo ? `«${r.nombre}» agregada al directorio.` : 'Institución guardada.' })
          cargar()
          if (nuevo && r.id) abrirInst(r.id)
        }}
        alError={(texto) => setAviso({ tipo: 'error', texto })}
        alAbrirOtra={abrirInst}
      />
      {/* Alta y edición de una autoridad desde la ficha de su institución: el mismo formulario de los contactos. */}
      <FormularioContacto
        inicial={edPers}
        todas={todas}
        personas={persAll ?? []}
        etiquetas={etiquetasEnUso(persAll ?? []).map((e) => e.nombre)}
        alCerrar={() => setEdPers(null)}
        alGuardado={(p, nuevo) => {
          setEdPers(null)
          actualizarPersona(p)
          setAviso({ tipo: 'success', texto: nuevo ? `«${p.nombre}» agregado al directorio.` : 'Contacto guardado.' })
          cargar()
        }}
      />

      <DetalleInstitucion
        inst={detalleId !== null ? porId.get(detalleId) ?? null : null}
        {...propsFicha}
        alNavegar={setDetalleId}
        alCerrar={() => setDetalleId(null)}
      />

      <DialogoOrganigrama
        raiz={organigramaId !== null ? todas.find((i) => i.id === organigramaId) ?? null : null}
        todas={todas}
        alCerrar={() => setOrganigramaId(null)}
        alAbrir={(id) => {
          setOrganigramaId(null)
          setDetalleId(id)
        }}
      />

      <Snackbar
        open={aviso !== null}
        autoHideDuration={6000}
        onClose={() => setAviso(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        sx={{ bottom: { xs: 76, sm: 24 } }}
      >
        <Alert severity={aviso?.tipo ?? 'success'} onClose={() => setAviso(null)}>
          {aviso?.texto}
        </Alert>
      </Snackbar>
      <DialogoMesasFaltantes abierto={mesasFaltantes} alCerrar={() => setMesasFaltantes(false)} />
    </Marco>
  )
}
