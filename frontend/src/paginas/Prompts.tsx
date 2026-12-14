/**
 * EL GENERADOR DE PROMPTS (2026-11-07; `GET /api/pegar/catalogo`, servicios/pegado/catalogo.py). Edison: «el generador debe
 * ser el lugar desde el cual administramos y organizamos nuestros prompts especializados… identificar los existentes,
 * reutilizar los legislativos, organizarlos por categorías, su finalidad, el tipo de documento que analizan, qué
 * información necesitan, copiar el prompt completo, mantener versiones, evitar duplicaciones».
 *
 * Rediseño (2026-11-08, Edison: «más intuitivo, interactivo, agradable, elegante y moderno»): cada prompt en una fila
 * limpia con su icono, su nombre, su finalidad en una línea y «Copiar» a la vista; al pulsar la fila se abre su detalle (qué
 * establece, qué necesita, para qué documentos, dónde vive). Qillqa NO llama a ningún modelo: se copia el prompt, se usa con
 * la IA que cada quien prefiera y se pega el resultado donde corresponde.
 *
 * Filtros (2026-11-10; fase 6 del plan de los filtros): el panel común de Tiqsi (`FiltrosFacetados`) en lugar de la lista de
 * categorías y de los tres módulos fijos: categoría, el módulo real de cada prompt, sobre qué trabaja, para qué documentos,
 * qué lleva en su contexto, su estado, si está en este equipo, los favoritos de la cuenta (la estrella, guardada en el
 * servidor) y, si se llega con un documento (`?tipo_documental=&identificadores=&perfil=`), los recomendados para él. Las
 * cuentas tienen en cuenta la búsqueda; lo elegido viaja en `&f=` y se guarda como consulta (vista `prompts`). Lo puro, en
 * componentes/prompts/facetasPrompts.ts.
 *
 * Prompts del equipo (2026-11-10; Edison eligió guardarlos en la base de Qillqa): «Agregar» abre EditorPrompt.tsx (categoría,
 * nombre, finalidad, texto y dónde se usa; avisa si ya hay uno parecido). Salen con el módulo «Del equipo»; quien lo agregó
 * (o un administrador) lo cambia o lo quita desde el menú de su fila.
 */
import { useEffect, useMemo, useState } from 'react'
import type SvgIcon from '@mui/material/SvgIcon'
import { useNavigate, useSearchParams } from 'react-router'
import { Box, Button, Collapse, IconButton, InputAdornment, LinearProgress, ListItemIcon, ListItemText, Menu, MenuItem, Popover, Alert, TextField, Typography, useMediaQuery } from '@mui/material'
import Tooltip from '@mui/material/Tooltip'
import Snackbar from '@mui/material/Snackbar'
import { useTheme } from '@mui/material/styles'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined'
import OpenInNewIcon from '@mui/icons-material/OpenInNew'
import SearchIcon from '@mui/icons-material/Search'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import MoreVertIcon from '@mui/icons-material/MoreVert'
import CloseIcon from '@mui/icons-material/Close'
import TuneIcon from '@mui/icons-material/Tune'
import AddIcon from '@mui/icons-material/Add'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import StarIcon from '@mui/icons-material/Star'
import StarBorderIcon from '@mui/icons-material/StarBorder'
import MoveToInboxOutlinedIcon from '@mui/icons-material/MoveToInboxOutlined'
import ConstructionOutlinedIcon from '@mui/icons-material/ConstructionOutlined'
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined'
import GavelOutlinedIcon from '@mui/icons-material/GavelOutlined'
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined'
import QuestionAnswerOutlinedIcon from '@mui/icons-material/QuestionAnswerOutlined'
import ApartmentOutlinedIcon from '@mui/icons-material/ApartmentOutlined'
import PolicyOutlinedIcon from '@mui/icons-material/PolicyOutlined'
import PlaceOutlinedIcon from '@mui/icons-material/PlaceOutlined'
import PeopleAltOutlinedIcon from '@mui/icons-material/PeopleAltOutlined'
import MailOutlineIcon from '@mui/icons-material/MailOutline'
import HandshakeOutlinedIcon from '@mui/icons-material/HandshakeOutlined'
import WarningAmberOutlinedIcon from '@mui/icons-material/WarningAmberOutlined'
import TableChartOutlinedIcon from '@mui/icons-material/TableChartOutlined'
import TimelineOutlinedIcon from '@mui/icons-material/TimelineOutlined'
import CampaignOutlinedIcon from '@mui/icons-material/CampaignOutlined'
import AutoFixHighOutlinedIcon from '@mui/icons-material/AutoFixHighOutlined'
import { BotonRecoger, FiltrosFacetados, PestanaPanel, filtrarFacetas, resumenFacetas, sinFaceta, usePanelRecogido, type Seleccion } from '@qillqa/tiqsi'
import Marco from '../componentes/Marco'
import { FICHA_MENOR, FranjaTitulo, VacioFicha } from '@qillqa/tiqsi'
import { confirmar } from '../componentes/Dialogos'
import EditorPrompt from '../componentes/prompts/EditorPrompt'
import { api } from '../api'
import { copiarTexto, descargarMd } from '../pegar'
import { PALETA } from '../paleta'
import {
  DONDE, MODULO, NECESITA, RECOMENDADO, agrupar, buscar, facetasDePrompts, registroDePrompt, seleccionAUrl, seleccionDeUrl,
  type CategoriaPrompts, type EntradaPrompt as Entrada,
} from '../componentes/prompts/facetasPrompts'

interface Catalogo { categorias: CategoriaPrompts[]; total: number; modulos: string[]; recomendadas: string[]; favoritos?: string[] }

type Icono = typeof SvgIcon
const ICONO: Record<string, Icono> = {
  recepcion: MoveToInboxOutlinedIcon, inversion: ConstructionOutlinedIcon, presupuesto: PaymentsOutlinedIcon, legislativo: GavelOutlinedIcon,
  informes: DescriptionOutlinedIcon, pedidos: QuestionAnswerOutlinedIcon, gestion: ApartmentOutlinedIcon, fiscalizacion: PolicyOutlinedIcon,
  representacion: PlaceOutlinedIcon, ciudadania: PeopleAltOutlinedIcon, correspondencia: MailOutlineIcon, contrataciones: HandshakeOutlinedIcon,
  emergencias: WarningAmberOutlinedIcon, datos: TableChartOutlinedIcon, seguimiento: TimelineOutlinedIcon, prensa: CampaignOutlinedIcon,
}
const iconoDe = (c: string): Icono => ICONO[c] ?? AutoFixHighOutlinedIcon
// Lo que dice de dónde viene el documento (desde su ficha): con ello, el catálogo recomienda.
const CONTEXTO = ['tipo_documental', 'identificadores', 'perfil'] as const

/** Una fila del catálogo: icono, nombre, finalidad en una línea y «Copiar» a la vista; al pulsarla, el detalle. */
function Fila({ e, abierta, alAbrir, alAvisar, primera, favorito, alFavorito, alCambiar, alQuitar }: {
  e: Entrada; abierta: boolean; alAbrir: () => void; alAvisar: (t: string, error?: boolean) => void; primera: boolean
  favorito: boolean; alFavorito: () => void
  /** Solo los prompts del equipo que quien mira puede cambiar. */
  alCambiar?: () => void; alQuitar?: () => void
}) {
  const navegar = useNavigate()
  const [menu, setMenu] = useState<HTMLElement | null>(null)
  const Ic = iconoDe(e.categoria)
  const texto = async () => {
    const q = e.variante ? `?variante=${encodeURIComponent(e.variante)}` : ''
    // El texto de un prompt del equipo está en la base de Qillqa; el de los demás, en el repositorio de prompts.
    const ruta = e.propio_id ? `/api/pegar/propios/${e.propio_id}` : `/api/pegar/prompt/${e.formato}${q}`
    const p = await api<{ texto: string; disponible: boolean; ruta: string; nombre: string }>(ruta)
    if (!p.disponible) throw new Error(`El prompt no está en este equipo (${p.ruta}).`)
    return p
  }
  const copiar = () => texto().then((p) => copiarTexto(p.texto)).then(() => alAvisar(`«${e.nombre}» copiado.`)).catch((x) => alAvisar(x.message, true))
  const bajar = () => texto().then((p) => descargarMd(p.nombre, p.texto)).catch((x) => alAvisar(x.message, true))
  const donde = e.ruta || DONDE[e.modulo] || ''
  const detalle = Boolean(e.establece?.length || e.necesita?.length || e.tipos_documentales?.length)
  return (
    <Box sx={{ borderTop: primera ? 'none' : '1px solid', borderColor: 'divider', bgcolor: abierta ? PALETA.superficieTenue : 'transparent', transition: 'background-color .15s' }}>
      <Box onClick={alAbrir} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: { xs: 1.5, sm: 2 }, py: 1.25, cursor: 'pointer', '&:hover': { bgcolor: PALETA.velo }, '&:hover .acciones': { opacity: 1 } }}>
        <Box sx={{ width: 36, height: 36, borderRadius: 2, bgcolor: PALETA.superficieMedia, display: 'grid', placeItems: 'center', flexShrink: 0, color: 'text.secondary' }}>
          <Ic fontSize="small" />
        </Box>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography sx={{ fontWeight: 600, fontSize: 14, lineHeight: 1.3 }} noWrap>{e.nombre}</Typography>
          <Typography variant="body2" color="text.secondary" noWrap title={e.finalidad}>{e.finalidad}</Typography>
          <Typography variant="caption" sx={{ color: PALETA.textoTenue }} noWrap>
            {[MODULO[e.modulo] ?? e.modulo, e.autor ? `de ${e.autor}` : '', e.version ? `v${e.version}` : ''].filter(Boolean).join(' · ')}
            {e.disponible === false && <Box component="span" sx={{ color: 'error.main', fontWeight: 600 }}> · no está en este equipo</Box>}
          </Typography>
        </Box>
        <Box className="acciones" sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexShrink: 0 }} onClick={(x) => x.stopPropagation()}>
          <Button size="small" variant="outlined" startIcon={<ContentCopyIcon sx={{ fontSize: 16 }} />} disabled={e.disponible === false} onClick={() => void copiar()}
            sx={{ borderRadius: 5, textTransform: 'none', px: 1.5, display: { xs: 'none', sm: 'inline-flex' } }}>Copiar</Button>
          <Tooltip title={favorito ? 'Quitar de mis favoritos' : 'Agregar a mis favoritos'}>
            <IconButton size="small" aria-label={favorito ? 'Quitar de mis favoritos' : 'Agregar a mis favoritos'} aria-pressed={favorito} onClick={alFavorito}
              sx={{ color: favorito ? 'text.primary' : 'text.disabled' }}>
              {favorito ? <StarIcon fontSize="small" /> : <StarBorderIcon fontSize="small" />}
            </IconButton>
          </Tooltip>
          <IconButton size="small" aria-label="Más acciones" onClick={(x) => setMenu(x.currentTarget)}><MoreVertIcon fontSize="small" /></IconButton>
          <Menu anchorEl={menu} open={Boolean(menu)} onClose={() => setMenu(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}>
            <MenuItem sx={{ display: { sm: 'none' } }} disabled={e.disponible === false} onClick={() => { setMenu(null); void copiar() }}>
              <ListItemIcon><ContentCopyIcon fontSize="small" /></ListItemIcon><ListItemText>Copiar el prompt</ListItemText>
            </MenuItem>
            <MenuItem disabled={e.disponible === false} onClick={() => { setMenu(null); void bajar() }}>
              <ListItemIcon><DownloadOutlinedIcon fontSize="small" /></ListItemIcon><ListItemText>Descargar .md</ListItemText>
            </MenuItem>
            {donde && (
              <MenuItem onClick={() => { setMenu(null); navegar(donde) }}>
                <ListItemIcon><OpenInNewIcon fontSize="small" /></ListItemIcon><ListItemText>Ir donde se usa</ListItemText>
              </MenuItem>
            )}
            {alCambiar && (
              <MenuItem onClick={() => { setMenu(null); alCambiar() }}>
                <ListItemIcon><EditOutlinedIcon fontSize="small" /></ListItemIcon><ListItemText>Cambiar</ListItemText>
              </MenuItem>
            )}
            {alQuitar && (
              <MenuItem onClick={() => { setMenu(null); alQuitar() }}>
                <ListItemIcon><DeleteOutlineIcon fontSize="small" /></ListItemIcon><ListItemText>Quitar</ListItemText>
              </MenuItem>
            )}
          </Menu>
          {/* La flecha siempre ocupa su sitio: las filas quedan alineadas aunque alguna no tenga detalle. */}
          <ExpandMoreIcon fontSize="small" sx={{ color: 'text.disabled', visibility: detalle ? 'visible' : 'hidden', transform: abierta ? 'rotate(180deg)' : 'none', transition: '.2s' }} />
        </Box>
      </Box>
      <Collapse in={abierta} unmountOnExit>
        <Box sx={{ px: { xs: 1.5, sm: 2 }, pb: 1.75, pl: { xs: 1.5, sm: 8.5 }, display: 'grid', gap: 1.25, gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 3fr) minmax(0, 2fr)' } }}>
          {!!e.establece?.length && (
            <Box>
              <Typography variant="overline" sx={{ color: PALETA.textoTenue, lineHeight: 1.6 }}>Qué establece</Typography>
              {e.establece.slice(0, 6).map((x, i) => (
                <Typography key={i} variant="body2" sx={{ display: 'flex', gap: 1, py: 0.25 }}>
                  <Box component="span" sx={{ width: 5, height: 5, mt: 1, borderRadius: '50%', bgcolor: PALETA.apagado, flexShrink: 0 }} />{x}
                </Typography>
              ))}
            </Box>
          )}
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
            {!!e.necesita?.length && (
              <Box>
                <Typography variant="overline" sx={{ color: PALETA.textoTenue, lineHeight: 1.6 }}>Lleva en su contexto</Typography>
                <Typography variant="body2" color="text.secondary">{e.necesita.map((n) => NECESITA[n] ?? n).join(', ')}</Typography>
              </Box>
            )}
            {!!e.tipos_documentales?.length && (
              <Box>
                <Typography variant="overline" sx={{ color: PALETA.textoTenue, lineHeight: 1.6 }}>Para documentos de</Typography>
                <Typography variant="body2" color="text.secondary">{e.tipos_documentales.map((t) => t.replace(/_/g, ' ')).join(', ')}</Typography>
              </Box>
            )}
            <Typography variant="caption" sx={{ color: PALETA.textoTenue, wordBreak: 'break-all' }}>{e.prompt}</Typography>
          </Box>
        </Box>
      </Collapse>
    </Box>
  )
}

export default function Prompts() {
  const tema = useTheme()
  const ancha = useMediaQuery(tema.breakpoints.up('md'))
  // Se recoge (2026-12-11, Edison: «ocultar y mostrar secciones» en todos los módulos).
  const [filtrosOcultos, alternarFiltros] = usePanelRecogido('prompts_filtros')
  const [consulta, setConsulta] = useSearchParams()
  const [cat, setCat] = useState<Catalogo | null>(null)
  const [favoritos, setFavoritos] = useState<Set<string>>(new Set())
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState<{ texto: string; error?: boolean } | null>(null)
  const [q, setQ] = useState(consulta.get('q') ?? '')
  const [abierta, setAbierta] = useState('')
  const [universo, setUniverso] = useState(false)
  const [anclaFiltros, setAnclaFiltros] = useState<HTMLElement | null>(null)
  const [editor, setEditor] = useState<{ propioId?: number } | null>(null)
  const [recarga, setRecarga] = useState(0)
  const soloLectura = (localStorage.getItem('qillqa_rol') ?? '') === 'invitado'

  // El documento del que se llega (si se llega de uno): el catálogo lo usa para recomendar.
  const contexto = CONTEXTO.map((k) => consulta.get(k) ?? '').join('|')
  const conContexto = contexto !== '||'
  useEffect(() => {
    const p = new URLSearchParams()
    contexto.split('|').forEach((v, i) => { if (v) p.set(CONTEXTO[i], v) })
    api<Catalogo>(`/api/pegar/catalogo${p.size ? `?${p}` : ''}`)
      .then((c) => { setCat(c); setFavoritos(new Set(c.favoritos ?? [])) })
      .catch((e) => setError(e instanceof Error ? e.message : 'No se pudo cargar el catálogo.'))
  }, [contexto, recarga])
  // La búsqueda va a la URL al escribir (sin apilar historial).
  useEffect(() => {
    setConsulta((p) => { if (q) p.set('q', q); else p.delete('q'); return p }, { replace: true })
  }, [q, setConsulta])

  const nombres = useMemo(() => Object.fromEntries((cat?.categorias ?? []).map((c) => [c.clave, c.nombre])), [cat])
  const facetas = useMemo(() => facetasDePrompts((cat?.categorias ?? []).map((c) => c.nombre), conContexto), [cat, conContexto])
  // Lo elegido, de la URL (`&f=`); sin ella, los enlaces de antes y, si se llega de un documento, sus recomendados.
  // Memoizada por su texto: un objeto nuevo en cada dibujo rehace sin fin lo que depende de ella.
  const [fTexto, catParam, modParam] = [consulta.get('f'), consulta.get('categoria'), consulta.get('modulo')]
  const sel = useMemo<Seleccion>(() => {
    const p = new URLSearchParams()
    if (fTexto !== null) p.set('f', fTexto)
    if (catParam) p.set('categoria', catParam)
    if (modParam) p.set('modulo', modParam)
    const s = seleccionDeUrl(p, nombres)
    return fTexto === null && conContexto && (cat?.recomendadas.length ?? 0) > 0 ? { recomendado: { valores: [RECOMENDADO] }, ...s } : s
  }, [fTexto, catParam, modParam, nombres, conContexto, cat])
  const ponerSel = (s: Seleccion) => {
    setAbierta('')
    setConsulta((p) => { p.set('f', seleccionAUrl(s)); p.delete('categoria'); p.delete('modulo'); return p }, { replace: true })
  }

  const todas = useMemo(() => (cat?.categorias ?? []).flatMap((c) => c.entradas), [cat])
  const recomendadas = useMemo(() => new Set(cat?.recomendadas ?? []), [cat])
  // La búsqueda filtra antes que las facetas: así las cuentas de cada opción la tienen en cuenta.
  const registros = useMemo(() => buscar(todas, q).map((e) => registroDePrompt(e, nombres, favoritos, recomendadas)), [todas, q, nombres, favoritos, recomendadas])
  const visibles = useMemo(() => agrupar(cat?.categorias ?? [], new Set(filtrarFacetas(registros, facetas, sel).map((r) => String(r.id)))), [cat, registros, facetas, sel])
  const nVisibles = visibles.reduce((n, c) => n + c.entradas.length, 0)
  const puestos = resumenFacetas(facetas, sel)
  // Una sola categoría elegida: su nombre y su descripción arriba, en vez del título de cada grupo.
  const elegida = sel.categoria?.valores?.length === 1 ? visibles.find((c) => c.nombre === sel.categoria?.valores?.[0]) : undefined

  const alternarFavorito = (e: Entrada) => {
    const poner = !favoritos.has(e.clave)
    const cambiar = (si: boolean) => setFavoritos((f) => { const n = new Set(f); if (si) n.add(e.clave); else n.delete(e.clave); return n })
    cambiar(poner)
    api(`/api/pegar/favoritos/${encodeURIComponent(e.clave)}`, { method: 'PUT', body: JSON.stringify({ favorito: poner }) })
      .then(() => setAviso({ texto: poner ? `«${e.nombre}» está en sus favoritos.` : `«${e.nombre}» salió de sus favoritos.` }))
      .catch((x) => { cambiar(!poner); setAviso({ texto: x instanceof Error ? x.message : 'No se pudo guardar el favorito.', error: true }) })
  }

  const quitar = async (e: Entrada) => {
    if (!e.propio_id) return
    const si = await confirmar(`«${e.nombre}» sale del catálogo para todo el equipo. No se puede deshacer.`, { titulo: 'Quitar el prompt', aceptar: 'Quitar', peligro: true })
    if (!si) return
    api(`/api/pegar/propios/${e.propio_id}`, { method: 'DELETE' })
      .then(() => { setAviso({ texto: `«${e.nombre}» se quitó del catálogo.` }); setRecarga((n) => n + 1) })
      .catch((x) => setAviso({ texto: x instanceof Error ? x.message : 'No se pudo quitar.', error: true }))
  }

  const panel = (
    <FiltrosFacetados facetas={facetas} registros={registros} seleccion={sel} alCambiar={ponerSel} universo={universo}
      alCambiarUniverso={setUniverso} abiertas={['categoria']} vista="prompts" />
  )

  return (
    <Marco modulo="inicio" titulo="Generador de prompts" fondo={PALETA.fondo}>
      <Box sx={{ px: { xs: 1.5, md: 3 }, py: { xs: 1.5, md: 2.5 }, display: 'flex', flexDirection: 'column', gap: 2, maxWidth: 1240, mx: 'auto', width: '100%' }}>
        {/* Arriba: una línea de qué es y el buscador; en el celular, junto a él, «Filtros». */}
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
          <FranjaTitulo titulo="Generador de prompts"
            contexto={<>
              <Box component="span" title="Qillqa no llama a ninguna inteligencia artificial: el prompt se copia (desde la ficha, con su contexto) y el resultado se pega donde corresponde.">
                Copie el prompt, úselo con la IA que prefiera y pegue el resultado donde corresponde.
              </Box>
              {cat && <Box component="span" sx={{ whiteSpace: 'nowrap' }}>{' · '}<Box component="b" sx={{ color: 'text.primary', fontWeight: 600 }}>{nVisibles === todas.length ? todas.length : `${nVisibles} de ${todas.length}`}</Box> {todas.length === 1 ? 'prompt' : 'prompts'}</Box>}
            </>}>
          <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', width: { xs: '100%', md: 480 }, maxWidth: '100%' }}>
            {ancha && filtrosOcultos && <PestanaPanel flotante={false} lado="izquierda" alPulsar={alternarFiltros} rotulo="Mostrar los filtros" sx={{ flexShrink: 0 }} />}
            <TextField value={q} onChange={(e) => setQ(e.target.value)} placeholder={ancha ? 'Buscar por nombre, finalidad o tipo de documento' : 'Buscar un prompt'} inputProps={{ 'aria-label': 'Buscar un prompt' }}
              sx={{ flex: '1 1 auto', minWidth: 0, '& .MuiOutlinedInput-root': { borderRadius: '22px', bgcolor: PALETA.fondo, height: 44 } }}
              InputProps={{
                startAdornment: <InputAdornment position="start"><SearchIcon sx={{ color: 'text.secondary' }} /></InputAdornment>,
                endAdornment: q ? <InputAdornment position="end"><IconButton size="small" aria-label="Borrar la búsqueda" onClick={() => setQ('')}><CloseIcon fontSize="small" /></IconButton></InputAdornment> : undefined,
              }} />
            {!soloLectura && (ancha ? (
              <Button variant="outlined" color="inherit" startIcon={<AddIcon fontSize="small" />} onClick={() => setEditor({})}
                sx={{ flexShrink: 0, height: 44, borderRadius: 6, bgcolor: PALETA.superficie, textTransform: 'none', borderColor: 'divider' }}>
                Agregar un prompt
              </Button>
            ) : (
              <Tooltip title="Agregar un prompt">
                <IconButton aria-label="Agregar un prompt" onClick={() => setEditor({})}
                  sx={{ flexShrink: 0, width: 44, height: 44, bgcolor: PALETA.superficie, border: '1px solid', borderColor: 'divider' }}>
                  <AddIcon />
                </IconButton>
              </Tooltip>
            ))}
            {!ancha && (
              <Button variant="outlined" color="inherit" startIcon={<TuneIcon fontSize="small" />} onClick={(e) => setAnclaFiltros(e.currentTarget)}
                sx={{ flexShrink: 0, height: 44, borderRadius: 6, bgcolor: PALETA.superficie, textTransform: 'none', borderColor: puestos.length ? PALETA.acento : 'divider', color: puestos.length ? PALETA.acento : 'text.secondary' }}>
                Filtros{puestos.length ? ` · ${puestos.length}` : ''}
              </Button>
            )}
          </Box>
          </FranjaTitulo>
          {/* En el celular, lo puesto en una línea tenue con su «x» (en la PC lo dice el panel). */}
          {!ancha && cat && (
            <Typography variant="caption" component="div" sx={{ color: PALETA.textoTenue, display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 0.75 }}>
              <span>Se ven {nVisibles} de {registros.length}</span>
              {puestos.map((p) => (
                <Box key={p.clave} component="span" sx={{ display: 'inline-flex', alignItems: 'center' }}>
                  · {p.texto}
                  <IconButton size="small" aria-label={`Quitar el filtro ${p.texto}`} onClick={() => ponerSel(sinFaceta(sel, p.clave))} sx={{ p: 0.25 }}><CloseIcon sx={{ fontSize: 14 }} /></IconButton>
                </Box>
              ))}
            </Typography>
          )}
          <Popover open={Boolean(anclaFiltros) && !ancha} anchorEl={anclaFiltros} onClose={() => setAnclaFiltros(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}
            slotProps={{ paper: { sx: { p: 1.5, width: 400, maxWidth: 'calc(100vw - 24px)', maxHeight: 'min(78dvh, 720px)', overflow: 'auto', borderRadius: '16px' } } }}>
            <Typography sx={{ fontWeight: 600, mb: 1 }}>Filtros de los prompts</Typography>
            {panel}
          </Popover>
        </Box>
        {error && <Alert severity="error">{error}</Alert>}
        {!cat && !error && <LinearProgress />}

        {cat && (
          <Box sx={{ display: 'grid', gap: { xs: 1.5, md: 3 }, gridTemplateColumns: { xs: '1fr', md: filtrosOcultos ? 'minmax(0, 1fr)' : '300px minmax(0, 1fr)' } }}>
            {ancha && !filtrosOcultos && (
              <Box component="aside" aria-label="Filtros de los prompts" sx={{ position: 'sticky', top: 'calc(var(--marco-alto, 0px) + 12px)', alignSelf: 'start',
                maxHeight: 'calc(100dvh - var(--marco-alto, 0px) - 24px)', overflowY: 'auto', ...FICHA_MENOR, p: 1.5 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', mb: 0.5 }}>
                  <Typography sx={{ fontWeight: 600, fontSize: 14, flex: 1 }}>Filtros</Typography>
                  <BotonRecoger lado="izquierda" alPulsar={alternarFiltros} rotulo="Ocultar los filtros" />
                </Box>
                {panel}
              </Box>
            )}
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5, minWidth: 0 }}>
              {elegida && (
                <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, flexWrap: 'wrap' }}>
                  <Typography sx={{ fontSize: 24, fontWeight: 600, letterSpacing: '-0.01em' }}>{elegida.nombre}</Typography>
                  <Typography variant="body2" color="text.secondary">{elegida.descripcion}</Typography>
                </Box>
              )}
              {visibles.length === 0 && (
                <VacioFicha icono={<SearchIcon />} titulo="Ningún prompt coincide." texto="Pruebe con otra palabra o quite un filtro." />
              )}
              {visibles.map((c) => {
                const Ic = iconoDe(c.clave)
                return (
                  <Box key={c.clave}>
                    {!elegida && (
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.75, px: 0.5 }}>
                        <Ic fontSize="small" sx={{ color: 'text.secondary' }} />
                        <Typography sx={{ fontWeight: 600, fontSize: 16 }}>{c.nombre}</Typography>
                        <Typography variant="caption" sx={{ color: PALETA.textoTenue }}>{c.entradas.length}</Typography>
                      </Box>
                    )}
                    <Box sx={{ ...FICHA_MENOR, overflow: 'hidden' }}>
                      {c.entradas.map((e, k) => (
                        <Fila key={e.clave} e={e} primera={k === 0} abierta={abierta === e.clave} alAbrir={() => setAbierta(abierta === e.clave ? '' : e.clave)}
                          alAvisar={(texto, err) => setAviso({ texto, error: err })} favorito={favoritos.has(e.clave)} alFavorito={() => alternarFavorito(e)}
                          alCambiar={e.puede_cambiar ? () => setEditor({ propioId: e.propio_id }) : undefined}
                          alQuitar={e.puede_cambiar ? () => void quitar(e) : undefined} />
                      ))}
                    </Box>
                  </Box>
                )
              })}
            </Box>
          </Box>
        )}
      </Box>
      <EditorPrompt abierto={Boolean(editor)} propioId={editor?.propioId} categorias={cat?.categorias ?? []} alCerrar={() => setEditor(null)}
        alGuardar={(nombre, nuevo) => { setEditor(null); setRecarga((n) => n + 1); setAviso({ texto: nuevo ? `«${nombre}» está en el catálogo, como «Del equipo».` : `«${nombre}» se guardó.` }) }} />
      <Snackbar open={Boolean(aviso)} autoHideDuration={4000} onClose={() => setAviso(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        {aviso ? <Alert severity={aviso.error ? 'error' : 'success'} variant="filled" onClose={() => setAviso(null)}>{aviso.texto}</Alert> : undefined}
      </Snackbar>
    </Marco>
  )
}
