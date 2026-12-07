/**
 * CONTACTOS — la vista principal del Directorio (2026-10-13), «como Google Contacts y mucho mejor
 * todavía» (Edison, con capturas de los Contactos de Android). Fácil, nada abrumador:
 *
 *   · arriba, «Nuevo contacto», la búsqueda y «⋮» (importar, exportar, etiquetas);
 *   · una fila de etiquetas para filtrar: Todos, Favoritos y los grupos del equipo;
 *   · la lista: avatar redondo (foto o inicial de color), nombre grande y una línea discreta
 *     (cargo · institución), con «Favoritos» arriba y encabezados por letra;
 *   · la ficha (FichaContacto): en el celular a pantalla completa, con «atrás» que la cierra; en
 *     escritorio, al lado de la lista, a dos columnas.
 *
 * Registro de visitas y gremios (2026-10-22, la secretaria): «Registrar visita» junto a «Nuevo
 * contacto» (el alta rápida con la visita), el filtro «Visitas», las etiquetas como pastillas con
 * su punto de color, el LUGAR para filtrar y la lista agrupada por letra, lugar, organización o
 * última visita; el registro de visitas se descarga en Excel desde «⋮». Desde el 2026-10-23 también por institución,
 * etiqueta y carrera, y los contactos repetidos se revisan y se unen («Revisar», Repetidos.tsx). Desde el 2026-10-27
 * (Edison: «subagrupar lugares por sus organizaciones y viceversa»), «Luego por» añade un segundo nivel con cualquier
 * modo de dato, y hay agrupaciones por departamento, provincia, distrito, sector y tipo de institución.
 * Desde el 2026-11-14, «Y por» añade un tercero; de fábrica, el departamento de la entidad por provincia, institución y
 * organización, y con un lugar elegido no se ofrece lo que ya no distingue nada (contactos.ts::corregirNiveles).
 *
 * La dirección guarda lo abierto: `?contacto=ID` (la ficha) y `?nuevo=1` (el alta), así se llega
 * a un contacto desde la agenda, el mapa o un aviso. Todo se carga una vez (la página) y se filtra
 * aquí (contactos.ts).
 */
import { useDeferredValue, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Popover from '@mui/material/Popover'
import TuneIcon from '@mui/icons-material/Tune'
import { Segmentado } from '@qillqa/tiqsi/estilo'
import { Desplazable } from '@qillqa/tiqsi'
import Dialog from '@mui/material/Dialog'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import IconButton from '@mui/material/IconButton'
import InputAdornment from '@mui/material/InputAdornment'
import LinearProgress from '@mui/material/LinearProgress'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import CloseIcon from '@mui/icons-material/Close'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined'
import LabelOutlinedIcon from '@mui/icons-material/LabelOutlined'
import PersonAddAltOutlinedIcon from '@mui/icons-material/PersonAddAltOutlined'
import SearchIcon from '@mui/icons-material/Search'
import StarIcon from '@mui/icons-material/Star'
import BookmarkIcon from '@mui/icons-material/Bookmark'
import CheckIcon from '@mui/icons-material/Check'
import BookmarkBorderIcon from '@mui/icons-material/BookmarkBorder'
import StarBorderIcon from '@mui/icons-material/StarBorder'
import WhatsAppIcon from '@mui/icons-material/WhatsApp'
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined'
import HowToRegOutlinedIcon from '@mui/icons-material/HowToRegOutlined'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import TableViewOutlinedIcon from '@mui/icons-material/TableViewOutlined'
import { api, descargarArchivo } from '../../api'
import { PALETA } from '../../paleta'
import { PERS_VACIA, type Institucion, type Persona } from '../../directorio'
import { useUbigeos } from '../../ubigeo'
import BarraModulo, { type AccionSecundaria } from '../BarraModulo'
import AvatarContacto from './AvatarContacto'
import FichaContacto from './FichaContacto'
import { usarAltoVisible } from './altoVisible'
import FormularioContacto from './FormularioContacto'
import ImportarContactos from './ImportarContactos'
import DescargarContactos from './DescargarContactos'
import EditarEnMasa from './EditarEnMasa'
import { PAPEL_LISTA } from './estilos'
import { ETIQUETAS_PROPUESTAS, agrupar, entidadDe, esUnidad, infoEntidad, cerradosDeFabrica, claveCierre, corregirNiveles, enlaceWhatsapp, esEtiquetaDeLugar, etiquetasEnUso, filtrar, lineaSecundaria, lugaresEnUso, modoPermitido, nivelDeLugar, numeroDeLista, organizacionesEnUso, plano, recortar, type Agrupacion, type Grupo, type LugarEnUso, type Niveles } from './contactos'
import { copiarTexto } from '../../copiar'
import { DialogoVisita } from './Visitas'
import Repetidos, { leerRepetidos } from './Repetidos'
import OrdenarInstituciones from './OrdenarInstituciones'
import AccountTreeOutlinedIcon from '@mui/icons-material/AccountTreeOutlined'
import ContentCopyOutlinedIcon from '@mui/icons-material/ContentCopyOutlined'

const AGRUPACIONES: { v: Agrupacion; t: string }[] = [
  { v: 'letra', t: 'A–Z' }, { v: 'institucion', t: 'Por institución' }, { v: 'organizacion', t: 'Por organización' },
  { v: 'lugar', t: 'Por lugar' }, { v: 'departamento', t: 'Por departamento' }, { v: 'provincia', t: 'Por provincia' },
  { v: 'distrito', t: 'Por distrito' }, { v: 'sector', t: 'Por sector' }, { v: 'tipo', t: 'Por tipo de institución' },
  { v: 'etiqueta', t: 'Por etiqueta' }, { v: 'formacion', t: 'Por carrera' }, { v: 'visita', t: 'Por última visita' },
]
// Lugar y niveles (2026-11-14, Edison: cuatro niveles; por defecto el departamento de la entidad, luego provincia,
// institución y organización). Una sola clave nueva: lo guardado con las de antes (agrupar y «luego por») no se lee, así
// todos estrenan la vista nueva una vez. `lugar` ausente = nunca elegido: manda el departamento de la entidad
// (`despacho` de /api/directorio/ubigeos, DEPARTAMENTO_DESPACHO del servidor); «» = «Todos», elegido a mano.
const CLAVE_VISTA = 'qillqa_contactos_vista'
const NIVELES_DE_FABRICA: Niveles = ['provincia', 'institucion', 'organizacion']
interface VistaGuardada { lugar?: string; niveles?: Niveles }

function leerVista(): VistaGuardada {
  const valido = (v: unknown, vacio: boolean) => (vacio && v === '') || AGRUPACIONES.some((a) => a.v === v)
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE_VISTA) ?? '{}') as VistaGuardada
    const n = Array.isArray(v.niveles) && v.niveles.length === 3 && valido(v.niveles[0], false) && valido(v.niveles[1], true) && valido(v.niveles[2], true)
      ? v.niveles : undefined
    return { lugar: typeof v.lugar === 'string' ? v.lugar : undefined, niveles: n }
  } catch {
    return {}
  }
}

/** «Por provincia» → «Provincia»: el rótulo de un modo dentro del panel, donde la columna ya dice «Agrupar» o «Luego por». */
const rotuloModo = (a: { t: string }) => { const t = a.t.replace(/^Por /, ''); return t.charAt(0).toUpperCase() + t.slice(1) }

const dma = (iso?: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}` : '')

// El valor de una fila del panel «Lugar y grupos»: el texto a la izquierda y la flecha al borde derecho, a todo el ancho
// de su columna, así los cuatro valores y sus flechas quedan alineados (2026-11-14).
const VALOR_PANEL = {
  fontSize: 13, color: 'text.primary', borderRadius: 1, px: 1, minHeight: 32, width: '100%', justifyContent: 'space-between', gap: 0.5,
  border: '1px solid', borderColor: 'divider', '&:hover': { bgcolor: 'action.hover' },
  '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 1 },
} as const

/** Un menú de lista ordenada para una fila del panel: el rótulo va en su columna (`etiqueta`, para el lector de pantalla). */
function Selector({ etiqueta, valor, opciones, alElegir }: { etiqueta: string; valor: string; opciones: { v: string; t: string }[]; alElegir: (v: string) => void }) {
  const [ancla, setAncla] = useState<HTMLElement | null>(null)
  const visto = opciones.find((o) => o.v === valor)?.t ?? valor
  return (
    <>
      <ButtonBase onClick={(e) => setAncla(e.currentTarget)} aria-label={`${etiqueta}: ${visto}`} aria-haspopup="listbox" sx={VALOR_PANEL}>
        <Box component="span" sx={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{visto}</Box>
        <ExpandMoreIcon sx={{ fontSize: 16, color: 'text.secondary', flexShrink: 0 }} />
      </ButtonBase>
      <Menu anchorEl={ancla} open={Boolean(ancla)} onClose={() => setAncla(null)} slotProps={{ paper: { sx: { maxHeight: 360 } } }}>
        {opciones.map((o) => (
          <MenuItem key={o.v} dense selected={o.v === valor} onClick={() => { setAncla(null); alElegir(o.v) }}>{o.t}</MenuItem>
        ))}
      </Menu>
    </>
  )
}

const NIVEL_LUGAR = ['departamento', 'provincia', 'distrito'] as const

/** El menú «Lugar»: los departamentos, provincias y distritos en uso como un árbol sangrado por nivel, cada uno con
 *  cuántos abarca; un departamento o una provincia filtran todo lo suyo (2026-10-27, Edison: «quiero ver todo Ayacucho
 *  o una provincia con sus distritos»). Un nombre que se repite en otro nivel («Ayacucho» departamento y distrito) se
 *  muestra con su nivel. */
function SelectorLugar({ valor, lugares, alElegir }: { valor: string; lugares: LugarEnUso[]; alElegir: (v: string) => void }) {
  const [ancla, setAncla] = useState<HTMLElement | null>(null)
  const elegido = lugares.find((l) => l.clave === valor)
  const repetido = elegido ? lugares.some((l) => l !== elegido && plano(l.nombre) === plano(elegido.nombre)) : false
  const visto = !elegido ? 'Todos' : repetido ? `${elegido.nombre} (${NIVEL_LUGAR[elegido.nivel]})` : elegido.nombre
  const elegir = (v: string) => { setAncla(null); alElegir(v) }
  return (
    <>
      <ButtonBase onClick={(e) => setAncla(e.currentTarget)} aria-label={`Lugar: ${visto}`} aria-haspopup="listbox" sx={VALOR_PANEL}>
        <Box component="span" sx={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{visto}</Box>
        <ExpandMoreIcon sx={{ fontSize: 16, color: 'text.secondary', flexShrink: 0 }} />
      </ButtonBase>
      <Menu anchorEl={ancla} open={Boolean(ancla)} onClose={() => setAncla(null)} slotProps={{ paper: { sx: { maxHeight: 400, minWidth: 240 } } }}>
        <MenuItem dense selected={!valor} onClick={() => elegir('')}>Todos</MenuItem>
        {lugares.map((l) => (
          <MenuItem key={l.clave} dense selected={l.clave === valor} onClick={() => elegir(l.clave)}
            sx={{ pl: 2 + l.nivel * 2, fontWeight: l.nivel === 0 ? 600 : 400, gap: 2 }}>
            <Box component="span" sx={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{l.nombre}</Box>
            <Box component="span" sx={{ color: 'text.secondary', fontWeight: 400, fontVariantNumeric: 'tabular-nums' }}>{l.n}</Box>
          </MenuItem>
        ))}
      </Menu>
    </>
  )
}

const POR_PAGINA = 200

/** Lo abierto o cerrado a mano en una vista (clave → abierto), vacío si no hay o no se puede leer. */
function leerElecciones(clave: string): Map<string, boolean> {
  try {
    const v = JSON.parse(localStorage.getItem(clave) ?? '[]')
    return new Map(Array.isArray(v) ? v.filter((x) => Array.isArray(x) && typeof x[0] === 'string' && typeof x[1] === 'boolean') : [])
  } catch { return new Map() }
}

/** Una acción pequeña de la fila (aparece al pasar el cursor): no abre la ficha. */
function AccionFila({ titulo, alPulsar, href, children }: { titulo: string; alPulsar?: () => void; href?: string; children: ReactNode }) {
  return (
    <Tooltip title={titulo}>
      {href ? (
        <IconButton component="a" size="small" aria-label={titulo} href={href} target="_blank" rel="noopener"
          onClick={(e: MouseEvent) => e.stopPropagation()} sx={{ width: 26, height: 26, '& svg': { fontSize: 17 } }}>
          {children}
        </IconButton>
      ) : (
        <IconButton size="small" aria-label={titulo} onClick={(e) => { e.stopPropagation(); alPulsar?.() }} sx={{ width: 26, height: 26, '& svg': { fontSize: 17 } }}>
          {children}
        </IconButton>
      )}
    </Tooltip>
  )
}

// La sangría por nivel (2026-10-28, Edison: «los contactos alineados con el chevron de su grupo; que se lea la jerarquía
// lugar → organización → contacto, sin barras, solo con la sangría»): el encabezado de primer nivel empieza en el margen;
// el de segundo, bajo el título del primero (la flecha y su espacio); cada contacto, bajo la flecha de su grupo. El margen
// derecho es el mismo en encabezados y filas: el conteo de cada grupo y los teléfonos quedan en la misma columna.
const MARGEN = { xs: 1.5, sm: 2 } as const
const PASO = 2.75 // la flecha (18 px) y su espacio
const SANGRIA = {
  1: MARGEN,
  2: { xs: MARGEN.xs + PASO, sm: MARGEN.sm + PASO },
  3: { xs: MARGEN.xs + 2 * PASO, sm: MARGEN.sm + 2 * PASO },
} as const

/** Una fila de la lista (2026-10-27, Edison: «un poco más interactiva; la fila no repita lo que dice el subgrupo y use
 *  ese espacio para otro dato importante, alineado»). A la izquierda la foto, el nombre y la línea gris SIN lo que ya
 *  dicen los encabezados (`cubiertos`); a la derecha, en una columna del mismo ancho en todas las filas, el número
 *  (celular, o el fijo) o la fecha de la última visita. Al pasar el cursor o al llegar con el teclado, el número deja
 *  sitio a cuatro acciones que no abren la ficha: WhatsApp, copiar el número, destacar y favorito. En el celular (sin
 *  cursor) se ve solo el número. La fila entera abre la ficha; mientras se selecciona (`marca` definida), la foto es
 *  un círculo para marcar y la fila entera lo marca o desmarca (2026-10-28). */
function FilaContacto({ p, inst, elegido, alElegir, derecha, cubiertos, alFavorito, alDestacar, alCopiar, nivel = 1, marca }: {
  p: Persona; inst?: Institucion; elegido: boolean; alElegir: () => void; derecha?: string; cubiertos: readonly string[]
  alFavorito: (v: boolean) => void; alDestacar: (v: boolean) => void; alCopiar: (numero: string) => void
  nivel?: 1 | 2 | 3; marca?: boolean
}) {
  const linea = lineaSecundaria(p, inst, cubiertos)
  const numero = numeroDeLista(p)
  const whatsapp = enlaceWhatsapp(p.celular || p.celular2 || '')
  const columna = derecha ?? numero
  const seleccionando = marca !== undefined
  const fondo = elegido && !seleccionando ? PALETA.guindaSuave : 'transparent'
  return (
    <Box sx={{
      // Lista larga liviana (2026-11-13, fase 4): el navegador no dibuja las filas fuera de pantalla; `auto` recuerda el
      // alto real de cada una tras verla, así el desplazamiento no salta. Las ventanas y menús salen en portales.
      contentVisibility: 'auto', containIntrinsicSize: 'auto 64px',
      position: 'relative', borderRadius: { md: 2 }, bgcolor: fondo, opacity: p.activo ? 1 : 0.55,
      '&:hover': { bgcolor: elegido && !seleccionando ? PALETA.guindaSuave : 'action.hover' },
      '@media (hover: hover)': seleccionando ? {} : {
        '&:hover .fila-acciones, &:focus-within .fila-acciones': { opacity: 1, pointerEvents: 'auto' },
        // Las marcas y el número ceden su sitio (sin moverse nada) a las acciones, que caben justo en él.
        '&:hover .fila-numero, &:focus-within .fila-numero, &:hover .fila-marcas, &:focus-within .fila-marcas': { visibility: 'hidden' },
      },
    }}>
      <ButtonBase
        onClick={alElegir}
        aria-current={!seleccionando && elegido ? true : undefined}
        aria-pressed={seleccionando ? marca : undefined}
        aria-label={seleccionando ? `${marca ? 'Desmarcar' : 'Marcar'} a ${p.nombre}` : undefined}
        sx={{ display: 'flex', alignItems: 'center', gap: 1.75, width: '100%', justifyContent: 'flex-start', textAlign: 'left',
          pl: SANGRIA[nivel], pr: MARGEN, py: 1, borderRadius: { md: 2 } }}
      >
        {seleccionando ? (
          <Box sx={{
            width: 44, height: 44, borderRadius: '50%', flexShrink: 0, display: 'grid', placeItems: 'center', transition: 'background-color 120ms',
            bgcolor: marca ? PALETA.guinda : 'background.paper', border: '2px solid', borderColor: marca ? PALETA.guinda : 'divider',
          }}>
            {marca && <CheckIcon sx={{ fontSize: 24, color: '#fff' }} />}
          </Box>
        ) : (
          // El destacado (2026-10-27): un anillo fino de tinta alrededor de la foto, el nombre en seminegrita y la marca
          // en su columna; sin barras ni fondos (estilo macOS, Edison: «nada de barras verticales para destacar»).
          <Box sx={{ borderRadius: '50%', flexShrink: 0, lineHeight: 0, boxShadow: p.destacado ? `0 0 0 2px ${PALETA.fondo}, 0 0 0 3.5px ${PALETA.guinda}` : 'none' }}>
            <AvatarContacto id={p.id} nombre={p.nombre} foto={p.foto} usuarioId={p.usuario_id} tamano={44} />
          </Box>
        )}
        <Box className="fila-texto" sx={{ flex: 1, minWidth: 0 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minWidth: 0 }}>
            <Typography sx={{ overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflowWrap: 'anywhere', fontSize: 16, lineHeight: 1.3, color: 'text.primary', fontWeight: p.destacado ? 400 : 400 }}>{p.nombre}</Typography>
          </Box>
          {linea && <Typography sx={{ overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflowWrap: 'anywhere', fontSize: 14, lineHeight: 1.35, color: 'text.secondary' }}>{linea}</Typography>}
        </Box>
        {/* Dos columnas fijas a la derecha (2026-10-27, Edison: «los iconitos alineados verticalmente, más a la derecha, sin
            tapar la parte interactiva»): las marcas (favorito y destacado) y el número, del mismo ancho en todas las filas,
            así quedan uno debajo del otro. Juntas miden lo que las cuatro acciones que aparecen al pasar el cursor. */}
        <Box className="fila-marcas" sx={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 0.25, flexShrink: 0, width: { xs: 'auto', md: 34 } }}>
          {p.favorito && <StarIcon sx={{ fontSize: 15, color: PALETA.dorado }} aria-label="Favorito" />}
          {p.destacado && <BookmarkIcon sx={{ fontSize: 15, color: PALETA.guinda }} aria-label="Destacado" />}
        </Box>
        <Typography className="fila-numero" noWrap sx={{
          flexShrink: 0, textAlign: 'right', fontSize: 13, color: 'text.secondary', minWidth: { md: 76 },
          fontVariantNumeric: 'tabular-nums', letterSpacing: 0.2,
        }}>{columna}</Typography>
      </ButtonBase>
      {!seleccionando && (
        <Box className="fila-acciones" sx={{
          display: { xs: 'none', md: 'flex' }, alignItems: 'center', position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)',
          opacity: 0, pointerEvents: 'none', transition: 'opacity 120ms',
        }}>
          {whatsapp && <AccionFila titulo="WhatsApp" href={whatsapp}><WhatsAppIcon /></AccionFila>}
          {numero && <AccionFila titulo={`Copiar ${numero}`} alPulsar={() => alCopiar(numero)}><ContentCopyOutlinedIcon /></AccionFila>}
          <AccionFila titulo={p.destacado ? 'Quitar el destacado' : 'Destacar en su grupo'} alPulsar={() => alDestacar(!p.destacado)}>
            {p.destacado ? <BookmarkIcon sx={{ color: PALETA.guinda }} /> : <BookmarkBorderIcon />}
          </AccionFila>
          <AccionFila titulo={p.favorito ? 'Quitar de favoritos' : 'Agregar a favoritos'} alPulsar={() => alFavorito(!p.favorito)}>
            {p.favorito ? <StarIcon sx={{ color: PALETA.dorado }} /> : <StarBorderIcon />}
          </AccionFila>
        </Box>
      )}
    </Box>
  )
}

/** El círculo que marca un grupo entero mientras se selecciona: vacío, con una raya (algunos) o lleno (todos). */
function MarcaGrupo({ estado, titulo, alPulsar }: { estado: 'ninguno' | 'parcial' | 'todos'; titulo: string; alPulsar: () => void }) {
  const lleno = estado !== 'ninguno'
  return (
    <IconButton size="small" onClick={(e) => { e.stopPropagation(); alPulsar() }} aria-pressed={estado === 'todos'}
      aria-label={estado === 'todos' ? `Desmarcar el grupo ${titulo}` : `Marcar todo el grupo ${titulo}`} sx={{ p: 0.25, flexShrink: 0 }}>
      <Box sx={{
        width: 18, height: 18, borderRadius: '50%', display: 'grid', placeItems: 'center',
        bgcolor: lleno ? PALETA.guinda : 'background.paper', border: '2px solid', borderColor: lleno ? PALETA.guinda : 'text.disabled',
      }}>
        {estado === 'todos' && <CheckIcon sx={{ fontSize: 13, color: '#fff' }} />}
        {estado === 'parcial' && <Box sx={{ width: 8, height: 2, bgcolor: '#fff', borderRadius: 1 }} />}
      </Box>
    </IconButton>
  )
}

/** El encabezado de un grupo; los de abajo («Luego por», «Y por») van más chicos y sangrados un paso por nivel. Ambos dicen cuántos contactos
 *  tienen, en la columna de la derecha (alineada con los teléfonos; 2026-10-28), y se abren o cierran con un toque
 *  (2026-10-27, Edison: «cerrar los distritos que no quiero ver»): la flecha apunta abajo si está abierto y a la derecha
 *  si está cerrado. Mientras se selecciona, un círculo junto a la flecha marca el grupo entero. */
function Encabezado({ titulo, n, nivel = 1, cerrado = false, alAlternar, seleccion, alSeleccionar }: {
  titulo: string; n?: number; nivel?: 1 | 2 | 3; cerrado?: boolean; alAlternar?: () => void
  seleccion?: 'ninguno' | 'parcial' | 'todos'; alSeleccionar?: () => void
}) {
  const favoritos = titulo === 'Favoritos'
  const segundo = nivel > 1
  return (
    <Box role={alAlternar ? 'button' : undefined} tabIndex={alAlternar ? 0 : undefined} aria-expanded={alAlternar ? !cerrado : undefined}
      onClick={alAlternar}
      onKeyDown={alAlternar ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alAlternar() } } : undefined}
      sx={{
        display: 'flex', alignItems: 'flex-start', gap: 0.5, width: '100%', borderRadius: { md: 1.5 }, cursor: alAlternar ? 'pointer' : 'default',
        pl: SANGRIA[nivel], pr: MARGEN, pt: segundo ? 1 : 1.75, pb: segundo ? 0.25 : 0.5, outline: 'none',
        '&:hover': { bgcolor: alAlternar ? 'action.hover' : 'transparent' },
        '&:focus-visible': { boxShadow: (th) => `inset 0 0 0 2px ${th.palette.primary.main}` },
      }}>
      <ExpandMoreIcon sx={{ fontSize: 18, color: 'text.disabled', flexShrink: 0, transition: 'transform 150ms', transform: cerrado ? 'rotate(-90deg)' : 'none' }} />
      {seleccion && alSeleccionar && <MarcaGrupo estado={seleccion} titulo={titulo} alPulsar={alSeleccionar} />}
      {favoritos && <StarIcon sx={{ fontSize: 16, color: PALETA.dorado, flexShrink: 0 }} />}
      <Typography sx={{ flex: 1, minWidth: 0, fontSize: segundo ? 12 : 13, fontWeight: 600, lineHeight: 1.4, color: favoritos ? PALETA.dorado : segundo ? 'text.secondary' : PALETA.guinda, letterSpacing: 0.2 }}>
        {titulo}
      </Typography>
      {n !== undefined && (
        <Typography sx={{ flexShrink: 0, pl: 1, fontSize: 13, lineHeight: 1.4, color: 'text.secondary', fontVariantNumeric: 'tabular-nums', letterSpacing: 0.2 }}>
          {n}
        </Typography>
      )}
    </Box>
  )
}

/** Renombrar o quitar etiquetas (en todas las personas que la llevan). */
function DialogoEtiquetas({ abierto, etiquetas, alCerrar, alCambiar }: {
  abierto: boolean
  etiquetas: { nombre: string; n: number }[]
  alCerrar: () => void
  alCambiar: (texto: string) => void
}) {
  const [editando, setEditando] = useState<string | null>(null)
  const [nuevo, setNuevo] = useState('')
  const [error, setError] = useState('')
  const renombrar = async (de: string, a: string) => {
    setError('')
    try {
      const r = await api<{ personas: number }>('/api/directorio/etiquetas/renombrar', { method: 'POST', body: JSON.stringify({ de, a }) })
      setEditando(null)
      alCambiar(a ? `Etiqueta «${de}» renombrada a «${a}» (${r.personas}).` : `Etiqueta «${de}» quitada de ${r.personas} contacto(s).`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cambiar la etiqueta.')
    }
  }
  return (
    <Dialog open={abierto} onClose={alCerrar} fullWidth maxWidth="xs">
      <DialogTitle>Etiquetas</DialogTitle>
      <DialogContent dividers sx={{ px: 0 }}>
        {etiquetas.length === 0 && (
          <Typography variant="body2" color="text.secondary" sx={{ px: 3 }}>
            Aún no hay etiquetas: póngalas al editar un contacto («Ver más» → Etiquetas).
          </Typography>
        )}
        {etiquetas.map((e) => (
          <Box key={e.nombre} sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 2, py: 0.5 }}>
            {editando === e.nombre ? (
              <>
                <TextField size="small" autoFocus value={nuevo} onChange={(x) => setNuevo(x.target.value)} sx={{ flex: 1 }} inputProps={{ maxLength: 40, 'aria-label': 'Nuevo nombre' }}
                  onKeyDown={(x) => { if (x.key === 'Enter' && nuevo.trim()) void renombrar(e.nombre, nuevo.trim()) }} />
                <Button size="small" onClick={() => void renombrar(e.nombre, nuevo.trim())} disabled={!nuevo.trim()}>Guardar</Button>
              </>
            ) : (
              <>
                <LabelOutlinedIcon sx={{ color: 'text.secondary', fontSize: 20 }} />
                <Typography sx={{ flex: 1, minWidth: 0 }} noWrap>{e.nombre}</Typography>
                <Typography variant="caption" color="text.secondary">{e.n}</Typography>
                <Button size="small" onClick={() => { setEditando(e.nombre); setNuevo(e.nombre) }}>Renombrar</Button>
                <Tooltip title="Quitar la etiqueta de todos">
                  <IconButton size="small" onClick={() => void renombrar(e.nombre, '')} aria-label={`Quitar la etiqueta ${e.nombre}`}><DeleteOutlineIcon fontSize="small" /></IconButton>
                </Tooltip>
              </>
            )}
          </Box>
        ))}
        {error && <Typography variant="caption" color="error" sx={{ px: 2 }}>{error}</Typography>}
      </DialogContent>
    </Dialog>
  )
}

export default function VistaContactos({
  personas,
  porId,
  todas,
  esAdmin,
  masAcciones,
  alRecargar,
  alActualizar,
  alAvisar,
  alVerInstitucion,
  alDesactivar,
}: {
  personas: Persona[] | null
  porId: Map<number, Institucion>
  /** Instituciones activas (selector del formulario). */
  todas: Institucion[]
  esAdmin: boolean
  /** Acciones del Directorio que van también en «⋮» (mesas que faltan, importar de marcadores). */
  masAcciones: (AccionSecundaria | false)[]
  alRecargar: () => void
  /** Reemplaza una persona en la lista cargada (tras guardar o marcar favorito). */
  alActualizar: (p: Persona) => void
  alAvisar: (tipo: 'success' | 'error' | 'warning', texto: string) => void
  alVerInstitucion: (id: number) => void
  alDesactivar: (p: Persona) => void
}) {
  const tema = useTheme()
  const ancha = useMediaQuery(tema.breakpoints.up('md'))
  const cajaFicha = usarAltoVisible(ancha)
  const navegar = useNavigate()
  const [consulta, setConsulta] = useSearchParams()
  const invitado = localStorage.getItem('qillqa_rol') === 'invitado'
  // Lo buscado sobrevive al ir a otra pantalla y volver (2026-11-13); se filtra con el valor diferido para que el
  // teclado no se trabe con miles de contactos (React pinta la letra primero y la lista después).
  const [q, setQEstado] = useState(() => { try { return sessionStorage.getItem('qillqa_dir_q') ?? '' } catch { return '' } })
  const setQ = (v: string) => { setQEstado(v); try { sessionStorage.setItem('qillqa_dir_q', v) } catch { /* sin sessionStorage */ } }
  const qDiferida = useDeferredValue(q)
  const [etiqueta, setEtiqueta] = useState('')
  const [soloFavoritos, setSoloFavoritos] = useState(false)
  const [soloVisitas, setSoloVisitas] = useState(false)
  // Destacados (2026-10-27): el favorito de segundo nivel, que resalta dentro de su grupo sin moverse.
  const [soloDestacados, setSoloDestacados] = useState(false)
  const [descargar, setDescargar] = useState(false)
  // Selección múltiple (2026-10-28, Edison: «marcar varios contactos, o todos los de un grupo, para descargarlos o
  // editarlos en masa»): mientras se selecciona, tocar una fila la marca en vez de abrir la ficha.
  const [seleccionando, setSeleccionando] = useState(false)
  const [seleccion, setSeleccion] = useState<Set<number>>(new Set())
  const [editarMasa, setEditarMasa] = useState(false)
  const [descargarSeleccion, setDescargarSeleccion] = useState(false)
  const alternarUno = (id: number) => setSeleccion((prev) => { const s = new Set(prev); if (s.has(id)) s.delete(id); else s.add(id); return s })
  const salirSeleccion = () => { setSeleccionando(false); setSeleccion(new Set()) }
  // El lugar y los niveles de cada quien (2026-11-14): se recuerdan en este equipo (`CLAVE_VISTA`).
  const [vista, setVistaEstado] = useState<VistaGuardada>(leerVista)
  const guardarVista = (v: VistaGuardada) => {
    setVistaEstado(v)
    try { localStorage.setItem(CLAVE_VISTA, JSON.stringify(v)) } catch { /* sin almacenamiento: dura lo que la pantalla */ }
  }
  const ubigeos = useUbigeos()
  const [visitaDe, setVisitaDe] = useState<Persona | null>(null)
  // Repetidos (2026-10-23): cuántos grupos hay, para el aviso de arriba y «⋮ › Revisar repetidos».
  const [nRepetidos, setNRepetidos] = useState(0)
  const [verRepetidos, setVerRepetidos] = useState(false)
  // Ordenar las instituciones sueltas bajo su entidad (2026-11-14, OrdenarInstituciones.tsx): solo administración.
  const [verOrdenar, setVerOrdenar] = useState(false)
  useEffect(() => {
    if (invitado || personas === null) return
    leerRepetidos().then((g) => setNRepetidos(g.length)).catch(() => setNRepetidos(0))
  }, [personas, invitado])
  const [versionVisitas, setVersionVisitas] = useState(0)
  const [inactivos, setInactivos] = useState(false)
  const [anclaVista, setAnclaVista] = useState<HTMLElement | null>(null)
  const [cuantos, setCuantos] = useState(POR_PAGINA)
  const [editar, setEditar] = useState<Persona | null>(null)
  const [importar, setImportar] = useState(false)
  const [gestionar, setGestionar] = useState(false)
  // ¿La ficha se abrió desde la lista en esta pantalla? Entonces «atrás» vuelve a la lista.
  const abiertaAqui = useRef(false)

  const idAbierto = Number(consulta.get('contacto')) || null
  const abierto = idAbierto ? (personas ?? []).find((p) => p.id === idAbierto) ?? null : null

  // `?nuevo=1` (desde el botón del módulo o Inicio): abre el alta y limpia la dirección. Una sola vez por visita: si el
  // efecto vuelve a correr antes de que la dirección cambie, no reabre el alta (borraría lo ya escrito; 2026-10-27).
  const nuevoAbierto = useRef(false)
  useEffect(() => {
    if (consulta.get('nuevo') !== '1') { nuevoAbierto.current = false; return }
    if (invitado || nuevoAbierto.current) return
    nuevoAbierto.current = true
    setEditar({ ...PERS_VACIA })
    const c = new URLSearchParams(consulta)
    c.delete('nuevo')
    setConsulta(c, { replace: true })
  }, [consulta, setConsulta, invitado])

  const nombreInst = (id: number | null) => {
    const i = id ? porId.get(id) : undefined
    // Con su entidad (2026-11-14): buscar «Gobierno Regional» encuentra también a la gente de sus subgerencias.
    const e = i && esUnidad(i) ? entidadDe(id, porId) : null
    return i ? [i.nombre, i.siglas, e?.nombre, e?.siglas].filter(Boolean).join(' ') : ''
  }
  const activos = useMemo(() => (personas ?? []).filter((p) => p.activo), [personas])
  const etiquetas = useMemo(() => etiquetasEnUso(personas ?? []).filter((e) => !esEtiquetaDeLugar(e.nombre)), [personas])
  // Las propuestas en uso primero (en su orden), luego las del equipo.
  const etiquetasOrdenadas = useMemo(() => {
    const orden = (n: string) => { const i = ETIQUETAS_PROPUESTAS.findIndex((e) => plano(e.nombre) === plano(n)); return i < 0 ? 99 : i }
    return [...etiquetas].sort((a, b) => orden(a.nombre) - orden(b.nombre))
  }, [etiquetas])
  const lugares = useMemo(() => lugaresEnUso(personas ?? []), [personas])
  // Sin elección propia, el departamento de la entidad (si hay contactos en él); «Todos» si no.
  const claveDespacho = ubigeos?.despacho ? plano(ubigeos.despacho) : ''
  const lugar = vista.lugar ?? (lugares.some((l) => l.clave === claveDespacho) ? claveDespacho : '')
  const nivelLugar = nivelDeLugar(lugar, lugares)
  // Los niveles valen para el lugar de ahora: lo que ya no distingue nada se corrige (contactos.ts::corregirNiveles).
  const [agrupacion, luego, ypor] = corregirNiveles(vista.niveles ?? NIVELES_DE_FABRICA, nivelLugar)
  const ponerNiveles = (n: Niveles) => guardarVista({ ...vista, niveles: corregirNiveles(n, nivelLugar) })
  const setLugar = (v: string) => guardarVista({ lugar: v, niveles: corregirNiveles([agrupacion, luego, ypor], nivelDeLugar(v, lugares)) })
  useEffect(() => setCuantos(POR_PAGINA), [q, etiqueta, soloFavoritos, soloVisitas, soloDestacados, lugar, agrupacion, luego, ypor, inactivos])
  const organizaciones = useMemo(() => organizacionesEnUso(personas ?? []), [personas])
  const nFavoritos = activos.filter((p) => p.favorito).length
  const nDestacados = activos.filter((p) => p.destacado).length
  const nVisitas = activos.filter((p) => p.visitas).length
  const nInactivos = (personas?.length ?? 0) - activos.length
  const lista = useMemo(
    () => filtrar((personas ?? []).filter((p) => (inactivos ? !p.activo : p.activo)), { q: qDiferida, etiqueta, soloFavoritos, soloVisitas, soloDestacados, lugar }, nombreInst),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [personas, qDiferida, etiqueta, soloFavoritos, soloVisitas, soloDestacados, lugar, inactivos, porId],
  )
  // «Visitas» se ve por la última visita salvo que se pida otro orden; sin filtro, el elegido.
  const modo: Agrupacion = soloVisitas && agrupacion === 'letra' ? 'visita' : agrupacion
  // Para agrupar, la ENTIDAD de cada institución (2026-11-14, contactos.ts::entidadDe): la gente de una subgerencia va con
  // su gobierno regional o su municipalidad, no en un grupo suelto con el nombre de la subgerencia.
  const infoInst = (id: number | null) => infoEntidad(id, porId)
  // Los niveles de abajo valen si no repiten uno de arriba (con «Visitas», el primero puede volverse «Por última visita»).
  const segundo: Agrupacion | '' = luego && luego !== modo ? luego : ''
  const tercero: Agrupacion | '' = segundo && ypor && ypor !== modo && ypor !== segundo ? ypor : ''
  // Favoritos siempre arriba, con cualquier filtro o agrupación (2026-10-27, Edison); salvo que la lista ya sea solo de favoritos.
  const grupos = useMemo(
    () => agrupar(lista, !soloFavoritos && !inactivos, modo, infoInst, segundo, tercero),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lista, q, etiqueta, soloFavoritos, soloDestacados, inactivos, lugar, modo, segundo, tercero, porId],
  )
  // Paginar por filas pintadas (contactos), no por grupos ni encabezados.
  // Abiertos y cerrados (2026-10-27; de fábrica según el tamaño desde el 2026-10-28, Edison: «cuando son muchos, como
  // Huamanga, todo cerrado; cuando son pocos, abierto»). Cada grupo empieza como dice `cerradosDeFabrica`; lo que se abre
  // o cierra a mano se recuerda por cada vista (forma de agrupar y filtros), así Huamanga y un distrito guardan lo suyo.
  const contexto = [modo, segundo, tercero, lugar, etiqueta, soloFavoritos, soloDestacados, soloVisitas, inactivos].map(String).join('|')
  const claveGrupos = `qillqa_contactos_grupos:${contexto}`
  const [elecciones, setEleccionesEstado] = useState<Map<string, boolean>>(() => leerElecciones(claveGrupos))
  useEffect(() => setEleccionesEstado(leerElecciones(claveGrupos)), [claveGrupos])
  const setElecciones = (siguiente: Map<string, boolean>) => {
    setEleccionesEstado(siguiente)
    try { localStorage.setItem(claveGrupos, JSON.stringify([...siguiente])) } catch { /* sin almacenamiento: dura lo que la pantalla */ }
  }
  const deFabrica = useMemo(() => cerradosDeFabrica(grupos), [grupos])
  // Al buscar se ve todo lo que coincide: lo cerrado no esconde resultados.
  const buscando = Boolean(q.trim())
  // `true` en la elección = abierto.
  const estaCerrado = (k: string) => !buscando && (elecciones.has(k) ? !elecciones.get(k) : deFabrica.has(k))
  const alternar = (clave: string) => setElecciones(new Map(elecciones).set(clave, estaCerrado(clave)))
  // Los contactos de cada grupo y subgrupo, enteros (aunque se pinten menos o esté cerrado), para marcarlos de una vez.
  // Cada grupo con su ruta de claves, a cualquier profundidad (hasta «Y por», 2026-11-14).
  const conRuta = useMemo(() => {
    const salida: { clave: string; g: Grupo<Persona> }[] = []
    const bajar = (g: Grupo<Persona>, ruta: string[]) => {
      const r = [...ruta, g.clave]
      salida.push({ clave: claveCierre(...r), g })
      for (const s of g.subgrupos ?? []) bajar(s, r)
    }
    grupos.forEach((g) => bajar(g, []))
    return salida
  }, [grupos])
  const idsDeGrupo = useMemo(() => new Map(conRuta.map(({ clave, g }) => [clave, g.contactos.map((x) => x.id)])), [conRuta])
  const estadoGrupo = (k: string): 'ninguno' | 'parcial' | 'todos' => {
    const ids = idsDeGrupo.get(k) ?? []
    const n = ids.filter((i) => seleccion.has(i)).length
    return n === 0 ? 'ninguno' : n === ids.length ? 'todos' : 'parcial'
  }
  const alternarGrupo = (k: string) => {
    const ids = idsDeGrupo.get(k) ?? []
    const todos = ids.every((i) => seleccion.has(i))
    setSeleccion((prev) => { const s = new Set(prev); ids.forEach((i) => (todos ? s.delete(i) : s.add(i))); return s })
  }
  // Todas las claves que se pueden cerrar (grupos y subgrupos), para «Cerrar todos» y «Abrir todos».
  const todasLasClaves = useMemo(() => conRuta.map((x) => x.clave), [conRuta])
  const ponerTodos = (abiertos: boolean) => setElecciones(new Map(todasLasClaves.map((k) => [k, abiertos] as [string, boolean])))
  const hayCerrados = todasLasClaves.some(estaCerrado)
  // Cerrados todos los grupos de primer nivel (los subgrupos van dentro): ya no hay nada que cerrar.
  const todosCerrados = grupos.length > 0 && grupos.every((g) => estaCerrado(claveCierre(g.clave)))
  // Al abrir un contacto que está en un grupo cerrado (desde otro módulo o un enlace), su grupo se abre solo.
  useEffect(() => {
    if (!abierto) return
    const abrirLos = conRuta.filter(({ g }) => g.contactos.some((x) => x.id === abierto.id)).map((x) => x.clave).filter(estaCerrado)
    if (abrirLos.length) { const m = new Map(elecciones); abrirLos.forEach((k) => m.set(k, true)); setElecciones(m) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto?.id])
  const { visibles: gruposVisibles, pintadas, total: totalFilas } = recortar(grupos, cuantos, estaCerrado)
  const fila = (p: Persona, clave: string, nivel: 1 | 2 | 3 = 1) => (
    <FilaContacto key={`${clave}-${p.id}`} p={p} inst={p.institucion_id ? porId.get(p.institucion_id) : undefined} nivel={nivel}
      marca={seleccionando ? seleccion.has(p.id) : undefined}
      elegido={ancha && abierto?.id === p.id} alElegir={() => (seleccionando ? alternarUno(p.id) : abrir(p))} derecha={[modo, segundo, tercero].includes('visita') ? dma(p.ultima_visita) : undefined}
      cubiertos={clave === 'favoritos' ? [] : [modo, segundo, tercero]} alFavorito={(v) => void favorito(p, v)} alDestacar={(v) => void destacar(p, v)}
      alCopiar={(n) => { void copiarTexto(n).then(() => alAvisar('success', `Copiado: ${n}`)).catch(() => alAvisar('error', 'No se pudo copiar.')) }} />
  )

  const abrir = (p: Persona) => {
    const c = new URLSearchParams(consulta)
    c.set('contacto', String(p.id))
    abiertaAqui.current = !ancha
    setConsulta(c, { replace: ancha })
  }
  const cerrar = () => {
    if (abiertaAqui.current) {
      abiertaAqui.current = false
      navegar(-1)
      return
    }
    const c = new URLSearchParams(consulta)
    c.delete('contacto')
    setConsulta(c, { replace: true })
  }

  const favorito = async (p: Persona, valor: boolean) => {
    alActualizar({ ...p, favorito: valor })
    try {
      await api(`/api/directorio/personas/${p.id}/favorito`, { method: 'PUT', body: JSON.stringify({ favorito: valor }) })
    } catch (e) {
      alActualizar({ ...p, favorito: !valor })
      alAvisar('error', e instanceof Error ? e.message : 'No se pudo guardar el favorito.')
    }
  }
  const destacar = async (p: Persona, valor: boolean) => {
    alActualizar({ ...p, destacado: valor })
    try {
      await api(`/api/directorio/personas/${p.id}/destacado`, { method: 'PUT', body: JSON.stringify({ destacado: valor }) })
    } catch (e) {
      alActualizar({ ...p, destacado: !valor })
      alAvisar('error', e instanceof Error ? e.message : 'No se pudo guardar el destacado.')
    }
  }


  const ficha = abierto && (
    <FichaContacto
      p={abierto}
      inst={abierto.institucion_id ? porId.get(abierto.institucion_id) : undefined}
      esAdmin={esAdmin}
      alEditar={() => setEditar({ ...abierto })}
      alFavorito={(v) => void favorito(abierto, v)}
      alDestacar={(v) => void destacar(abierto, v)}
      alVerInstitucion={alVerInstitucion}
      alDesactivar={() => alDesactivar(abierto)}
      alEtiqueta={(e) => { setEtiqueta(e); setSoloFavoritos(false); if (!ancha) cerrar() }}
      alCerrar={ancha ? undefined : cerrar}
      alAvisar={alAvisar}
      alVisita={invitado ? undefined : () => setVisitaDe(abierto)}
      versionVisitas={versionVisitas}
    />
  )

  const cargando = personas === null
  const filtrando = Boolean(q.trim() || etiqueta || soloFavoritos || soloVisitas || soloDestacados || lugar || inactivos)
  const limpiarFiltros = () => { setEtiqueta(''); setSoloFavoritos(false); setSoloVisitas(false); setSoloDestacados(false); setInactivos(false) }
  const exportarVisitas = async () => {
    try {
      await descargarArchivo('/api/directorio/visitas/exportar', 'visitas.xlsx')
    } catch (e) {
      alAvisar('error', e instanceof Error ? e.message : 'No se pudo descargar el registro de visitas.')
    }
  }

  return (
    <Box>
      <BarraModulo
        mb={1}
        alActualizar={alRecargar}
        principal={!invitado && (
          <Box sx={{ display: 'flex', gap: 1 }}>
            {/* Con una ficha abierta al lado, «Nuevo contacto» se delinea: la ficha manda (Von Restorff, 2026-11-14). */}
            <Button variant={abierto ? 'outlined' : 'contained'} disableElevation startIcon={<PersonAddAltOutlinedIcon />} onClick={() => setEditar({ ...PERS_VACIA })} sx={{ whiteSpace: 'nowrap', borderRadius: 5, px: 2 }}>
              Nuevo contacto
            </Button>
            {/* El alta rápida de quien vino a la entidad: el contacto con su visita, en una sola ventana. */}
            <Button variant="outlined" startIcon={<HowToRegOutlinedIcon />} onClick={() => setEditar({ ...PERS_VACIA, etiquetas: ['Visita a la entidad'] })}
              sx={{ whiteSpace: 'nowrap', borderRadius: 5, px: 1.75, bgcolor: 'background.paper' }}>
              {ancha ? 'Registrar visita' : 'Visita'}
            </Button>
          </Box>
        )}
        mas={[
          !invitado && { etiqueta: 'Importar contactos (.vcf, .csv)', icono: <UploadFileOutlinedIcon fontSize="small" />, alPulsar: () => setImportar(true) },
          !invitado && { etiqueta: 'Descargar contactos (Excel, Markdown, vCard)…', icono: <FileDownloadOutlinedIcon fontSize="small" />, alPulsar: () => setDescargar(true) },
          !invitado && { etiqueta: nRepetidos ? `Revisar repetidos (${nRepetidos})` : 'Revisar repetidos', icono: <ContentCopyOutlinedIcon fontSize="small" />, alPulsar: () => setVerRepetidos(true) },
          esAdmin && { etiqueta: 'Ordenar instituciones', icono: <AccountTreeOutlinedIcon fontSize="small" />, alPulsar: () => setVerOrdenar(true) },
          !invitado && { etiqueta: 'Registro de visitas (Excel)', icono: <TableViewOutlinedIcon fontSize="small" />, alPulsar: () => void exportarVisitas() },
          !invitado && { etiqueta: 'Etiquetas', icono: <LabelOutlinedIcon fontSize="small" />, alPulsar: () => setGestionar(true) },
          ...masAcciones,
        ]}
      >
        <Box sx={{ flex: '1 1 260px', minWidth: 0 }}>
          <TextField
            fullWidth
            type="search"
            size="small"
            placeholder="Buscar contactos"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            sx={{ '& .MuiOutlinedInput-root': { borderRadius: 6, bgcolor: 'background.paper', height: 44 } }}
            InputProps={{
              startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment>,
              endAdornment: q ? <IconButton size="small" onClick={() => setQ('')} aria-label="Limpiar la búsqueda"><CloseIcon fontSize="small" /></IconButton> : undefined,
            }}
            inputProps={{ 'aria-label': 'Buscar contactos por nombre, cargo, institución, celular, correo o etiqueta' }}
          />
        </Box>
      </BarraModulo>

      {/* Filtros (2026-11-08, el rediseño: antes, una fila de pastillas): lo fijo en un control segmentado y las etiquetas
          del equipo, que pueden ser muchas, en un desplegable con su cuenta. */}
      <Box sx={{ display: 'flex', gap: 1, mb: 1, alignItems: 'center', flexWrap: 'wrap' }}>
        <Segmentado etiqueta="Mostrar" valor={soloFavoritos ? 'fav' : soloDestacados ? 'dest' : soloVisitas ? 'vis' : inactivos ? 'inact' : etiqueta ? 'etiqueta' : ''}
          alElegir={(v) => { limpiarFiltros(); if (v === 'fav') setSoloFavoritos(true); else if (v === 'dest') setSoloDestacados(true); else if (v === 'vis') setSoloVisitas(true); else if (v === 'inact') setInactivos(true) }}
          opciones={[
            { v: '', t: 'Todos' },
            ...(nFavoritos > 0 ? [{ v: 'fav', t: `Favoritos · ${nFavoritos}` }] : []),
            ...(nDestacados > 0 ? [{ v: 'dest', t: `Destacados · ${nDestacados}` }] : []),
            ...(nVisitas > 0 ? [{ v: 'vis', t: `Visitas · ${nVisitas}` }] : []),
            ...(nInactivos > 0 ? [{ v: 'inact', t: `Inactivos · ${nInactivos}` }] : []),
          ]} />
        {etiquetasOrdenadas.length > 0 && (
          <TextField select size="small" value={etiquetasOrdenadas.find((e) => plano(e.nombre) === plano(etiqueta))?.nombre ?? ''}
            onChange={(e) => { limpiarFiltros(); setEtiqueta(e.target.value) }} SelectProps={{ displayEmpty: true }}
            sx={{ flex: '1 1 180px', maxWidth: 280, '& .MuiInputBase-root': { borderRadius: 999, bgcolor: 'background.paper' } }} inputProps={{ 'aria-label': 'Etiqueta' }}>
            <MenuItem value="">Todas las etiquetas</MenuItem>
            {etiquetasOrdenadas.map((e) => <MenuItem key={e.nombre} value={e.nombre}>{e.nombre} · {e.n}</MenuItem>)}
          </TextField>
        )}
      </Box>

      {nRepetidos > 0 && !invitado && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1, px: 1.5, py: 0.75, borderRadius: 2.5, border: '1px solid', borderColor: 'divider', bgcolor: 'background.paper' }}>
          <ContentCopyOutlinedIcon sx={{ fontSize: 18, color: 'text.secondary' }} />
          <Typography variant="body2" sx={{ flex: 1 }}>
            {nRepetidos === 1 ? 'Hay un contacto repetido.' : `Hay ${nRepetidos} contactos repetidos.`}
          </Typography>
          <Button size="small" onClick={() => setVerRepetidos(true)}>Revisar</Button>
        </Box>
      )}
      {descargar && (
        <DescargarContactos personas={activos} instituciones={[...porId.values()]} nombreInst={nombreInst} infoInst={infoInst}
          inicial={{ lugar, etiqueta, soloFavoritos, soloDestacados, modo: modo === 'visita' ? 'letra' : modo, segundo }}
          alCerrar={() => setDescargar(false)} alAvisar={alAvisar} />
      )}
      {descargarSeleccion && (
        <DescargarContactos personas={activos} instituciones={[...porId.values()]} nombreInst={nombreInst} infoInst={infoInst} soloIds={seleccion}
          inicial={{ lugar: '', etiqueta: '', soloFavoritos: false, soloDestacados: false, modo: modo === 'visita' ? 'letra' : modo, segundo }}
          alCerrar={() => setDescargarSeleccion(false)} alAvisar={alAvisar} />
      )}
      {editarMasa && (
        <EditarEnMasa ids={[...seleccion]} personas={personas ?? []} instituciones={[...porId.values()]} alCerrar={() => setEditarMasa(false)}
          alAplicado={(texto) => { setEditarMasa(false); salirSeleccion(); alAvisar('success', texto); alRecargar() }} />
      )}
      {seleccionando && (
        // La barra de la selección (2026-10-28): flota abajo, en una línea; en el celular, encima del botón de opciones del módulo.
        <Box role="toolbar" aria-label="Contactos seleccionados" sx={{
          ...PAPEL_LISTA, mt: 0, position: 'fixed', zIndex: 1200, left: '50%', transform: 'translateX(-50%)',
          bottom: { xs: 'calc(140px + env(safe-area-inset-bottom))', md: 24 }, width: { xs: 'calc(100% - 24px)', sm: 'auto' },
          bgcolor: 'background.paper', display: 'flex', alignItems: 'center', gap: { xs: 0.25, sm: 1 }, px: { xs: 1, sm: 1.5 }, py: 0.75, flexWrap: 'nowrap',
          '& .MuiButton-root': { textTransform: 'none', minWidth: 0, px: { xs: 1, sm: 1.5 }, whiteSpace: 'nowrap' },
        }}>
          <Typography sx={{ fontSize: 14, fontWeight: 600, mr: 'auto', pl: 0.5, whiteSpace: 'nowrap' }}>
            {seleccion.size === 1 ? '1 marcado' : `${seleccion.size} marcados`}
          </Typography>
          <Button size="small" onClick={() => setSeleccion(seleccion.size === lista.length ? new Set() : new Set(lista.map((x) => x.id)))} sx={{ textTransform: 'none' }}>
            {seleccion.size === lista.length ? 'Ninguno' : 'Todos'}
          </Button>
          <Button size="small" variant="outlined" disabled={!seleccion.size} onClick={() => setDescargarSeleccion(true)} sx={{ textTransform: 'none' }}>Descargar</Button>
          <Button size="small" variant="contained" disableElevation disabled={!seleccion.size} onClick={() => setEditarMasa(true)} sx={{ textTransform: 'none' }}>Editar</Button>
          <IconButton size="small" onClick={salirSeleccion} aria-label="Terminar la selección"><CloseIcon fontSize="small" /></IconButton>
        </Box>
      )}
      {cargando && <LinearProgress sx={{ mb: 2 }} />}
      {!cargando && (
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(320px, 420px) minmax(0, 1fr)', lg: 'minmax(360px, 480px) minmax(0, 1fr)' }, gap: { md: 2.5 }, alignItems: 'start' }}>
          <Box sx={{ minWidth: 0, mx: { xs: -1.5, sm: 0 } }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, px: { xs: 1.5, sm: 2 }, mb: 0.25, flexWrap: 'wrap' }}>
              {/* El conteo va a la izquierda y los menús a la derecha; si no caben, los menús bajan de línea y el conteo
                  se corta con puntos (2026-10-27: antes se montaban al elegir un lugar). El lugar elegido lo dice su menú. */}
              <Typography variant="caption" color="text.secondary" component="p" sx={{ mr: 'auto', minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {lista.length.toLocaleString('es-PE')} contacto{lista.length === 1 ? '' : 's'}
                {etiqueta ? ` con la etiqueta «${etiqueta}»` : ''}{soloFavoritos ? ' favoritos' : ''}{soloVisitas ? ' con visitas' : ''}{inactivos ? ' inactivos' : ''}
              </Typography>
              {/* Lugar y tres niveles en un panel (2026-11-08; cuatro filas desde el 2026-11-14): rótulos en una columna fija y
                  cada valor a todo el ancho de la otra, así todo queda alineado. Solo se ofrece lo que aún distingue algo
                  dentro del lugar elegido y lo que no repite un nivel de arriba. */}
              <ButtonBase onClick={(e) => setAnclaVista(e.currentTarget)} aria-label="Lugar y grupos"
                sx={{ fontSize: 13, gap: 0.5, px: 1, py: 0.25, minHeight: 24, maxWidth: '100%', borderRadius: 999, border: '1px solid', borderColor: lugar ? 'primary.main' : 'divider', color: lugar ? 'primary.main' : 'text.secondary', flexShrink: 0 }}>
                <TuneIcon sx={{ fontSize: 16 }} />
                <Box component="span" sx={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {[lugares.find((l) => l.clave === lugar)?.nombre, AGRUPACIONES.find((a) => a.v === modo)?.t ?? 'Agrupar'].filter(Boolean).join(' · ')}
                </Box>
              </ButtonBase>
              <Popover open={Boolean(anclaVista)} anchorEl={anclaVista} onClose={() => setAnclaVista(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}
                slotProps={{ paper: { sx: { p: 1.5, borderRadius: 3, width: 300, maxWidth: 'calc(100vw - 32px)' } } }}>
                <Typography sx={{ fontSize: 14, fontWeight: 600, mb: 1 }}>Lugar y grupos</Typography>
                <Box sx={{ display: 'grid', gridTemplateColumns: '72px minmax(0, 1fr)', columnGap: 1, rowGap: 0.75, alignItems: 'center' }}>
                  {lugares.length > 0 && (
                    <>
                      <Typography component="span" sx={{ fontSize: 13, color: 'text.secondary' }}>Lugar</Typography>
                      <SelectorLugar valor={lugar} lugares={lugares} alElegir={setLugar} />
                    </>
                  )}
                  <Typography component="span" sx={{ fontSize: 13, color: 'text.secondary' }}>Agrupar</Typography>
                  <Selector etiqueta="Agrupar" valor={agrupacion} alElegir={(v) => ponerNiveles([v as Agrupacion, luego, ypor])}
                    opciones={AGRUPACIONES.filter((a) => modoPermitido(a.v, nivelLugar)).map((a) => ({ v: a.v, t: a.v === 'letra' ? a.t : rotuloModo(a) }))} />
                  <Typography component="span" sx={{ fontSize: 13, color: 'text.secondary' }}>Luego por</Typography>
                  <Selector etiqueta="Luego por" valor={luego} alElegir={(v) => ponerNiveles([agrupacion, v as Agrupacion | '', v ? ypor : ''])}
                    opciones={[{ v: '', t: 'Nada' }, ...AGRUPACIONES.filter((a) => a.v !== 'letra' && a.v !== agrupacion && modoPermitido(a.v, nivelLugar)).map((a) => ({ v: a.v, t: rotuloModo(a) }))]} />
                  {luego && (
                    <>
                      <Typography component="span" sx={{ fontSize: 13, color: 'text.secondary' }}>Y por</Typography>
                      <Selector etiqueta="Y por" valor={ypor} alElegir={(v) => ponerNiveles([agrupacion, luego, v as Agrupacion | ''])}
                        opciones={[{ v: '', t: 'Nada' }, ...AGRUPACIONES.filter((a) => a.v !== 'letra' && a.v !== agrupacion && a.v !== luego && modoPermitido(a.v, nivelLugar)).map((a) => ({ v: a.v, t: rotuloModo(a) }))]} />
                    </>
                  )}
                </Box>
              </Popover>
              {!invitado && lista.length > 0 && (
                <ButtonBase onClick={() => (seleccionando ? salirSeleccion() : setSeleccionando(true))}
                  sx={{ fontSize: 13, color: seleccionando ? 'primary.main' : 'text.secondary', fontWeight: seleccionando ? 600 : 400, borderRadius: 1, px: 0.5, minHeight: 24, flexShrink: 0 }}>
                  {seleccionando ? 'Listo' : 'Seleccionar'}
                </ButtonBase>
              )}
              {todasLasClaves.length > 1 && !buscando && !todosCerrados && (
                <ButtonBase onClick={() => ponerTodos(false)} sx={{ fontSize: 13, color: 'text.secondary', borderRadius: 1, px: 0.5, minHeight: 24, flexShrink: 0 }}>
                  Cerrar todos
                </ButtonBase>
              )}
              {todasLasClaves.length > 1 && !buscando && hayCerrados && (
                <ButtonBase onClick={() => ponerTodos(true)} sx={{ fontSize: 13, color: 'text.secondary', borderRadius: 1, px: 0.5, minHeight: 24, flexShrink: 0 }}>
                  Abrir todos
                </ButtonBase>
              )}
            </Box>
            <Desplazable sx={{ maxHeight: { md: 'calc(100dvh - 260px)' }, minHeight: { xs: 'auto', md: 0 } }} sxContenido={{ pr: { md: 0.5 } }}>
              {gruposVisibles.map((g) => {
                // Un solo grupo (A–Z sin filtro de letra, o un lugar elegido) no se cierra: no habría nada que ver.
                const plegable = modo !== 'letra' || gruposVisibles.length > 1
                // Cada nivel, más chico y sangrado; sus filas, bajo la flecha de su grupo (hasta «Y por», 2026-11-14).
                const pintar = (x: Grupo<Persona>, ruta: string[], nivel: 1 | 2 | 3, titulos: string[]): ReactNode => {
                  const k = claveCierre(...ruta, x.clave)
                  const rotulo = [...titulos, x.titulo].join(': ')
                  return (
                    <Box key={x.clave} component="section" aria-label={rotulo}>
                      <Encabezado titulo={x.titulo} n={x.n ?? x.contactos.length} nivel={nivel} cerrado={x.cerrado}
                        alAlternar={nivel > 1 || plegable ? () => alternar(k) : undefined}
                        seleccion={seleccionando ? estadoGrupo(k) : undefined} alSeleccionar={() => alternarGrupo(k)} />
                      {x.cerrado ? null : x.subgrupos
                        ? x.subgrupos.map((sub) => pintar(sub, [...ruta, x.clave], Math.min(nivel + 1, 3) as 2 | 3, [...titulos, x.titulo]))
                        : x.contactos.map((p) => fila(p, x.clave, nivel))}
                    </Box>
                  )
                }
                return pintar(g, [], 1, [])
              })}
              {lista.length === 0 && (
                <Box sx={{ textAlign: 'center', py: 5, px: 2 }}>
                  <Typography variant="body2" color="text.secondary">
                    {filtrando ? 'Nadie coincide con la búsqueda o el filtro.' : 'Aún no hay contactos.'}
                  </Typography>
                  {!filtrando && !invitado && (
                    <Box sx={{ display: 'flex', gap: 1, justifyContent: 'center', mt: 1.5, flexWrap: 'wrap' }}>
                      <Button variant="outlined" onClick={() => setEditar({ ...PERS_VACIA })}>Nuevo contacto</Button>
                      <Button variant="outlined" onClick={() => setImportar(true)}>Importar contactos</Button>
                    </Box>
                  )}
                </Box>
              )}
              {pintadas < totalFilas && (
                <Button fullWidth onClick={() => setCuantos((n) => n + POR_PAGINA)} sx={{ mt: 1 }}>
                  Mostrar más ({pintadas.toLocaleString('es-PE')} de {totalFilas.toLocaleString('es-PE')})
                </Button>
              )}
            </Desplazable>
          </Box>
          {ancha && (
            // La caja pegajosa mide lo visible desde su borde (altoVisible.ts); la ficha se desplaza dentro de ella.
            <Box ref={cajaFicha} sx={{ minWidth: 0, position: 'sticky', top: 'calc(var(--marco-alto, 0px) + 12px)', maxHeight: 'calc(100dvh - 24px - var(--marco-alto, 0px))', display: 'flex', flexDirection: 'column' }}>
              <Desplazable sx={{ flex: '0 1 auto', bgcolor: 'background.paper', border: '1px solid', borderColor: 'divider', borderRadius: 3, overflow: 'hidden' }}>
                {ficha || (
                  <Box sx={{ p: 5, textAlign: 'center' }}>
                    <Typography variant="body2" color="text.secondary">Elija un contacto para ver su ficha.</Typography>
                  </Box>
                )}
              </Desplazable>
            </Box>
          )}
        </Box>
      )}

      {/* En el celular y la tableta, la ficha a pantalla completa. */}
      {!ancha && (
        <Dialog open={Boolean(abierto)} onClose={cerrar} fullScreen PaperProps={{ sx: { bgcolor: PALETA.fondo } }}>
          {ficha}
        </Dialog>
      )}

      <FormularioContacto
        inicial={editar}
        todas={todas}
        personas={personas ?? []}
        etiquetas={etiquetas.map((e) => e.nombre)}
        organizaciones={organizaciones}
        alCerrar={() => setEditar(null)}
        alAbrirOtra={(x) => { setEditar(null); abrir(x) }}
        alVisitaDe={(x) => { setEditar(null); abrir(x); setVisitaDe(x) }}
        alGuardado={(p, nuevo) => {
          setEditar(null)
          alActualizar(p)
          alAvisar('success', nuevo ? (p.visitas ? `«${p.nombre}» agregado con su visita.` : `«${p.nombre}» agregado a los contactos.`) : 'Contacto guardado.')
          alRecargar()
          if (nuevo) abrir(p)
        }}
      />
      <DialogoVisita persona={visitaDe} alCerrar={() => setVisitaDe(null)} alRegistrada={(v) => {
        const x = visitaDe
        setVisitaDe(null)
        setVersionVisitas((n) => n + 1)
        if (x) alActualizar({ ...x, visitas: (x.visitas ?? 0) + 1, ultima_visita: !x.ultima_visita || v.fecha > x.ultima_visita ? v.fecha : x.ultima_visita })
        alAvisar('success', `Visita de «${x?.nombre ?? ''}» registrada.`)
      }} />
      <Repetidos abierto={verRepetidos} porId={porId} alCerrar={() => setVerRepetidos(false)} alCambio={alRecargar}
        alAvisar={(t, x) => alAvisar(t, x)} />
      <OrdenarInstituciones abierto={verOrdenar} alCerrar={() => setVerOrdenar(false)} alCambio={alRecargar} alAvisar={(t, x) => alAvisar(t, x)} />
      <ImportarContactos abierto={importar} alCerrar={() => setImportar(false)} alTerminar={(t) => { setImportar(false); alAvisar('success', t); alRecargar() }} />
      <DialogoEtiquetas abierto={gestionar} etiquetas={etiquetas} alCerrar={() => setGestionar(false)} alCambiar={(t) => { alAvisar('success', t); alRecargar() }} />
    </Box>
  )
}
