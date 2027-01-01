/**
 * VISOR AVANZADO de PDF e imágenes, a pantalla completa (Edison 2026-10-08,
 * fase 5: «que el visor de los PDF en todo el sistema sea muy similar o mejor
 * al que tiene Outlook; que sea fácil visualizar los PDF del documento»).
 *
 *   ┌ ▤ ▣ Nombre del archivo ······ ‹ [3] de 12 › · − 125 % + ⇔ ▢ · ↻ · 🔍 🖶 ⬇ · ✕ ┐
 *   │ miniaturas │            hojas en desplazamiento continuo                  │
 *   └────────────┴──────────────────────────────────────────────────────────────┘
 *
 * Por qué pdf.js y no el <object> del navegador: el lector integrado no existe
 * en el celular (Chrome de Android, Safari de iPhone solo la primera hoja), no
 * deja ofrecer miniaturas ni búsqueda propias y cambia de aspecto según el
 * navegador. Con pdf.js el mismo visor funciona en la laptop y en el teléfono.
 *
 * Cómo trabaja: el archivo se lee una vez (blob → ArrayBuffer); cada hoja es un
 * marco del tamaño final y solo se dibuja en un canvas cuando se acerca a la
 * vista (IntersectionObserver); al alejarse se libera. Encima del canvas va la
 * capa de texto de pdf.js, que permite seleccionar y copiar y donde se marcan
 * las coincidencias de la búsqueda. Utilidades puras en visorPdfjs.ts.
 *
 * Teclado: ←/→ hoja anterior/siguiente, Inicio/Fin, +/− zoom, Ctrl+0 ajustar,
 * Ctrl+F buscar, Ctrl+P imprimir, Esc cerrar. Ctrl+rueda y pellizco: zoom.
 *
 * VENTANA TIPO ZEN (2026-11-14, Edison: «que ver un documento sea rápido y no saque a la persona de donde está»): ya no
 * tapa la página entera. En la computadora y la tableta es el vistazo de Zen (`ventanaZen` de Tiqsi, desde el tema):
 * grande, flotando con un margen, esquinas redondeadas y el fondo atenuado, y se cierra con Esc, la X o un clic fuera;
 * el PDF a la izquierda y, si el documento trae varios archivos, su lista a la derecha (como Outlook). En el celular
 * ocupa la pantalla y la lista y el PDF se ALTERNAN: se abre el PDF, «Archivos (n)» pasa a la lista, elegir uno vuelve
 * al PDF (antes la lista salía en un cajón encima del PDF).
 *
 * LEER (2026-11-17, el lector de la biblioteca de Yachay): con la prop `lectura` (`visorLectura.ts`), cada hoja pinta sus
 * marcas (resaltados en fracciones de la hoja sin girar, entre el dibujo y la capa de texto, así seleccionar sigue igual),
 * lo seleccionado saca una barra de acciones (encima de la selección; abajo, a lo ancho, en el celular), un toque en una
 * marca avisa cuál es, el panel del módulo va a la derecha (se alterna con el PDF en el celular), se salta a una hoja desde
 * fuera y junto al número de hoja va la página que se cita. Sin `lectura`, el visor de siempre.
 *
 * MODO LIBRO (2026-12-31, Edison: «me gusta la forma de cómo se puede leer»): desde tres hojas, un botón pasa de la tira de
 * hojas a dos páginas abiertas que se voltean (una sola en el celular, con el dedo). `LibroPdf.tsx` y `visorLibro.ts`. Los
 * ENLACES del PDF (un índice, una dirección web) funcionan en todos los visores (`enlacesPdf.ts`).
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { recordado, recordar } from '../recuerdoVisor'
import type { PDFDocumentProxy, PDFPageProxy, RenderTask, TextLayer } from 'pdfjs-dist'
import Dialog from '@mui/material/Dialog'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import Divider from '@mui/material/Divider'
import IconButton from '@mui/material/IconButton'
import InputBase from '@mui/material/InputBase'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import ListItemIcon from '@mui/material/ListItemIcon'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import PanelArchivosVisor, { type ArchivoVisor } from './PanelArchivosVisor'
import { useTheme, type SxProps, type Theme } from '@mui/material/styles'
import CloseIcon from '@mui/icons-material/Close'
import NavigateBeforeIcon from '@mui/icons-material/NavigateBefore'
import NavigateNextIcon from '@mui/icons-material/NavigateNext'
import ZoomInIcon from '@mui/icons-material/ZoomIn'
import ZoomOutIcon from '@mui/icons-material/ZoomOut'
import WidthFullIcon from '@mui/icons-material/WidthFull'
import FitScreenIcon from '@mui/icons-material/FitScreen'
import RotateRightIcon from '@mui/icons-material/RotateRight'
import SearchIcon from '@mui/icons-material/Search'
import PrintIcon from '@mui/icons-material/Print'
import DownloadIcon from '@mui/icons-material/Download'
import ViewSidebarOutlinedIcon from '@mui/icons-material/ViewSidebarOutlined'
import MenuBookOutlinedIcon from '@mui/icons-material/MenuBookOutlined'
import MoreVertIcon from '@mui/icons-material/MoreVert'
import OpenInFullIcon from '@mui/icons-material/OpenInFull'
import KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp'
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown'
import PictureAsPdfOutlinedIcon from '@mui/icons-material/PictureAsPdfOutlined'
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined'
import { PALETA } from '../paleta'
import { usePanelRecogido } from '@qillqa/tiqsi'
import {
  MARGEN,
  PT_A_PX,
  SEPARACION,
  acotarZoom,
  cargarPdfJs,
  contar,
  esPdfPorFirma,
  girar,
  hojaEn,
  imprimir,
  normalizar,
  pareceImagen,
  pdfEnLinea,
  pasoZoom,
  posiciones,
  type Medida,
  type ModuloPdfJs,
} from './visorPdfjs'
import { lugarDeLaBarra, marcaEn, marcasPorHoja, puntoSinGiro, rectGirado, rectsDeSeleccion, tonoDeMarca, trazosDeMarca, type Caja, type LecturaVisor, type MarcaVisor, type RectHoja, type SeleccionVisor } from './visorLectura'
import { prepararSeleccion, seleccionando, soltarCapas } from './seleccionPdf'
import LibroPdf from './LibroPdf'
import { ANCHO_ANGOSTO, LADO_ANGOSTO, LADO_LIBRO, MARGEN_LIBRO, MINIMO_LIBRO, encaje, hueco, pasoDelGesto, pliegoDe, pliegos, primeraDe, vaDoble, zoomLibro } from './visorLibro'
import { cajaDelEnlace, enlacesDe, paginaDelEnlace, type EnlacePdf } from './enlacesPdf'

export interface VisorAvanzadoProps {
  /** blob URL (apiPdf) o URL del PDF o la imagen. */
  url: string
  /** Nombre del archivo: título de la barra y nombre al descargar. */
  nombre: string
  abierto: boolean
  alCerrar: () => void
  /** Hoja con la que abre (base 1). */
  paginaInicial?: number
  /** Descarga propia del padre (p. ej. la que avisa dónde quedó el archivo).
   *  Sin ella se descarga el blob con `nombre`. */
  alDescargar?: () => void
  /** Todos los archivos del documento (lista de la derecha, como Outlook). Con uno o ninguno,
   *  no hay lista. */
  archivos?: ArchivoVisor[]
  /** Clave del archivo que muestra `url` al abrir (se resalta en la lista). */
  claveInicial?: string
  /** LEER (2026-11-17, el lector de la biblioteca de Yachay): las marcas de cada hoja, la barra de acciones sobre lo
   *  seleccionado y el panel de al lado (`visorLectura.ts`). Sin ella, el visor de siempre. */
  lectura?: LecturaVisor
  /** El modo libro se ofrece siempre, desde tres hojas. `'primero'`: además abre así (lo hecho para leerse: un informe, una
   *  revista), salvo que en este aparato se haya preferido la tira. `false`: no se ofrece. */
  libro?: boolean | 'primero'
  /** Abre directamente como libro, aunque la última vez se haya leído en la tira de hojas. */
  abrirComoLibro?: boolean
}

export default function VisorAvanzado(props: VisorAvanzadoProps) {
  const { abierto, alCerrar, archivos = [], claveInicial = '' } = props
  const tema = useTheme()
  const celular = useMediaQuery(tema.breakpoints.down('md'))
  // El teléfono: la ventana ocupa la pantalla. De ahí para arriba, el vistazo flotante.
  const telefono = useMediaQuery(tema.breakpoints.down('sm'))
  const sinSitioParaPanel = useMediaQuery('(max-width:1099.95px)')
  // Archivo elegido en la lista (Outlook): mientras no se elija otro, el que trae el padre.
  const [elegido, setElegido] = useState<{ clave: string; url: string; nombre: string; descargar?: () => void } | null>(null)
  const [cargando, setCargando] = useState('')
  // Se recoge (2026-12-11, Edison: «ocultar y mostrar secciones» en todos los módulos): la elección se recuerda.
  const [listaOculta, , ponerListaOculta] = usePanelRecogido('visor_lista')
  const conLista = !listaOculta
  const setConLista = (v: boolean) => ponerListaOculta(!v)
  const [listaMovil, setListaMovil] = useState(false)
  const [error, setError] = useState('')
  // El panel de la lectura: a la derecha en la computadora (se oculta y vuelve); en el celular se alterna con el PDF.
  const lectura = props.lectura
  const hayPanel = !!lectura?.panel
  // Se recoge (2026-12-11, Edison: «ocultar y mostrar secciones» en todos los módulos): la elección se recuerda.
  const [panelOculto, , ponerPanelOculto] = usePanelRecogido('visor_panel')
  const conPanel = !panelOculto
  const setConPanel = (v: boolean) => ponerPanelOculto(!v)
  const [panelMovil, setPanelMovil] = useState(false)
  useEffect(() => {
    if (!abierto) {
      setElegido(null)
      setError('')
      setListaMovil(false)
      setPanelMovil(false)
    }
  }, [abierto])
  // Ir a una hoja desde el panel: en el celular, de vuelta al PDF.
  const vezIrA = lectura?.irA?.vez
  useEffect(() => {
    if (vezIrA !== undefined) setPanelMovil(false)
  }, [vezIrA])
  const elegir = async (a: ArchivoVisor) => {
    setCargando(a.clave)
    setError('')
    try {
      const url = await a.obtener()
      setElegido({ clave: a.clave, url, nombre: a.nombre, descargar: a.descargar })
      setListaMovil(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo abrir el archivo.')
    } finally {
      setCargando('')
    }
  }
  const url = elegido?.url ?? props.url
  const nombre = elegido?.nombre ?? props.nombre
  const alDescargar = elegido ? elegido.descargar : props.alDescargar
  const actual = elegido?.clave ?? claveInicial
  const hayLista = archivos.length > 1 && !hayPanel
  // En el celular, la lista y el PDF se alternan: con la lista a la vista, el PDF se oculta (sin desmontarlo: conserva
  // la hoja y el zoom al volver).
  const enLista = hayLista && celular && listaMovil
  // El panel de lectura (400 px) solo va al lado si cabe (2026-12-24: en la vista dividida, con ~900 px, le quitaba el
  // sitio a la barra y su título se encimaba con imprimir, descargar y cerrar). Con menos, se alterna con el documento.
  const panelAlterno = celular || sinSitioParaPanel
  const enPanel = hayPanel && panelAlterno && panelMovil
  const tituloPanel = lectura?.tituloPanel || 'Notas'
  return (
    <Dialog
      fullScreen={telefono}
      maxWidth={false}
      open={abierto}
      onClose={alCerrar}
      aria-label={`Visor: ${nombre}`}
      PaperProps={{
        sx: {
          bgcolor: PALETA.borde, display: 'flex', flexDirection: 'row', overflow: 'hidden',
          ...(telefono ? {} : { m: 0, width: 'calc(100vw - 48px)', maxWidth: 1680, height: 'calc(100dvh - 48px)', maxHeight: 'calc(100dvh - 48px)' }),
        },
      }}
    >
      <Box sx={{ flex: 1, minWidth: 0, display: enLista || enPanel ? 'none' : 'flex', flexDirection: 'column', position: 'relative' }}>
        {abierto && url ? <Cuerpo key={url} {...props} url={url} nombre={nombre} alDescargar={alDescargar} recuerdo={nombre} /> : null}
        {error && <Box sx={{ position: 'absolute', top: 60, left: '50%', transform: 'translateX(-50%)', bgcolor: PALETA.superficie, color: PALETA.error, px: 2, py: 1, borderRadius: 1, boxShadow: 3, fontSize: 14 }}>{error}</Box>}
        {/* Con la lista oculta (o en el celular), un botón la trae de vuelta. */}
        {hayLista && (celular || !conLista) && (
          <Box
            component="button"
            aria-label={`Ver la lista de archivos (${archivos.length})`}
            onClick={() => (celular ? setListaMovil(true) : setConLista(true))}
            sx={{ position: 'absolute', right: 16, bottom: celular ? 76 : 16, zIndex: 3, display: 'flex', alignItems: 'center', gap: 0.75, px: 1.5, py: 1, border: 0, borderRadius: 5, bgcolor: PALETA.guinda, color: PALETA.sobrePrimario, font: 'inherit', fontSize: 14, fontWeight: 600, boxShadow: 3, cursor: 'pointer' }}
          >
            <ViewSidebarOutlinedIcon sx={{ fontSize: 18 }} /> Archivos ({archivos.length})
          </Box>
        )}
        {hayPanel && (panelAlterno || !conPanel) && (
          <Box
            component="button"
            aria-label={`Ver ${tituloPanel}`}
            onClick={() => (panelAlterno ? setPanelMovil(true) : setConPanel(true))}
            sx={{ position: 'absolute', right: 16, bottom: celular ? 76 : 16, zIndex: 3, display: 'flex', alignItems: 'center', gap: 0.75, px: 1.5, minHeight: 44, border: 0, borderRadius: 5, bgcolor: PALETA.guinda, color: PALETA.sobrePrimario, font: 'inherit', fontSize: 14, fontWeight: 600, boxShadow: 3, cursor: 'pointer' }}
          >
            <ViewSidebarOutlinedIcon sx={{ fontSize: 18 }} /> {tituloPanel}
          </Box>
        )}
      </Box>
      {hayPanel && !panelAlterno && conPanel && (
        <Box component="aside" aria-label={tituloPanel} sx={{ width: 400, flexShrink: 0, display: 'flex', flexDirection: 'column', minHeight: 0, bgcolor: PALETA.superficie, borderLeft: `1px solid ${PALETA.bordeFuerte}` }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1.5, minHeight: 52, borderBottom: `1px solid ${PALETA.borde}`, flexShrink: 0 }}>
            <Typography variant="subtitle2" sx={{ flex: 1, fontWeight: 600 }}>{tituloPanel}</Typography>
            <Boton titulo={`Ocultar ${tituloPanel.toLowerCase()}`} onClick={() => setConPanel(false)}><CloseIcon fontSize="small" /></Boton>
          </Box>
          <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>{lectura?.panel}</Box>
        </Box>
      )}
      {enPanel && (
        <Box component="aside" aria-label={tituloPanel} sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', minHeight: 0, bgcolor: PALETA.superficie }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, px: 0.5, minHeight: 52, borderBottom: `1px solid ${PALETA.borde}`, flexShrink: 0 }}>
            <Button onClick={() => setPanelMovil(false)} startIcon={<NavigateBeforeIcon />} sx={{ minHeight: 44, textTransform: 'none' }}>Volver al documento</Button>
            <Typography variant="subtitle2" sx={{ flex: 1, fontWeight: 600, textAlign: 'right', pr: 1 }}>{tituloPanel}</Typography>
          </Box>
          <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto', pb: 'env(safe-area-inset-bottom, 0px)' }}>{lectura?.panel}</Box>
        </Box>
      )}
      {hayLista && !celular && conLista && (
        <Box sx={{ width: 330, flexShrink: 0, borderLeft: `1px solid ${PALETA.bordeFuerte}` }}>
          <PanelArchivosVisor archivos={archivos} actual={actual} cargando={cargando} alElegir={(a) => void elegir(a)} alCerrar={() => setConLista(false)} />
        </Box>
      )}
      {enLista && (
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <PanelArchivosVisor archivos={archivos} actual={actual} cargando={cargando} alElegir={(a) => void elegir(a)}
            alVolver={() => setListaMovil(false)} alCerrarVisor={alCerrar} />
        </Box>
      )}
    </Dialog>
  )
}

/** Lo que cambia cuando el visor va INCRUSTADO en una ficha (`VisorIncrustado`): ni ventana ni nombre ni cerrar, y los
 *  botones de quien lo usa en la misma barra. `marco` es su caja: el teclado solo le pertenece con el foco dentro. */
interface Incrustado {
  acciones?: ReactNode
  final?: ReactNode
  alAmpliar?: (enLibro: boolean) => void
  marco: React.RefObject<HTMLElement>
  hoja?: { n: number; t: number } | null
  alCambiarHoja?: (n: number) => void
}

export interface VisorIncrustadoProps {
  /** blob URL (apiPdf) o URL del PDF o la imagen. */
  url: string
  nombre: string
  /** Qué archivo es. Mientras no cambie, una `url` nueva es el MISMO archivo vuelto a armar (la vista previa tras guardar):
   *  releva al anterior sin parpadeo y conserva la hoja, el zoom y por dónde se iba. Sin ella, el nombre. */
  clave?: string
  /** Descarga propia de quien lo usa (la que avisa dónde quedó el archivo). Sin ella se descarga el blob con `nombre`. */
  alDescargar?: () => void
  /** Los botones de quien lo usa (copiar, tarea, agenda…): van en la MISMA barra, antes de imprimir y descargar. */
  acciones?: ReactNode
  /** Lo último de la barra, después de ampliar: cerrar u ocultar el panel que lo contiene. */
  final?: ReactNode
  /** Abre el visor completo (la ventana con la lista de archivos); dice si se estaba leyendo como libro. */
  alAmpliar?: (enLibro: boolean) => void
  /** Lleva el visor a la hoja `n` cada vez que cambia `t` (el salto del código al PDF de la mesa LaTeX, fase 23.1). */
  hoja?: { n: number; t: number } | null
  /** Avisa qué hoja se ve (para el salto del PDF al código). */
  alCambiarHoja?: (n: number) => void
  /** Como en el visor completo. */
  libro?: boolean | 'primero'
  sx?: SxProps<Theme>
}

const NADA = () => undefined

/**
 * EL VISOR DENTRO DE LA FICHA, con UNA sola barra (2026-12-11, Edison: «fusionemos en una sola barra horizontal todas las
 * funcionalidades de PDF, sin perder funciones y evitando duplicidad»). Antes la vista previa era el `<object>` del
 * navegador: Chrome lo mostraba pelado y Firefox le ponía su propia barra (buscar, hojas, zoom, imprimir, guardar) DEBAJO
 * de la nuestra (copiar, tarea, agenda, visor completo, descargar), dos filas para lo mismo. Aquí el PDF lo dibuja pdf.js,
 * el mismo motor del visor completo, y todo va en una fila: miniaturas, buscar, hoja, zoom, girar, los botones de quien lo
 * usa, imprimir, descargar y ampliar. Igual en todos los navegadores.
 *
 * El teclado (←/→, +/−, Ctrl+F, Ctrl+P) solo es suyo con el foco dentro: al lado hay un editor y no se le quitan sus teclas.
 */
export function VisorIncrustado({ url, nombre, clave, alDescargar, acciones, final, alAmpliar, hoja, alCambiarHoja, libro, sx }: VisorIncrustadoProps) {
  const marco = useRef<HTMLDivElement>(null)
  return (
    // La caja toma el alto que le deja la ficha y lo de dentro va en posición absoluta: las hojas (altas) no cuentan para el
    // alto mínimo de la columna. Con ellas en el flujo, una columna flexible sin `min-height: 0` crecía hasta el alto del
    // PDF y la vista previa se salía de la pantalla (el `<object>` no tenía ese problema: no tiene alto propio).
    <Box ref={marco} role="group" aria-label={`Visor: ${nombre}`}
      sx={[{ flex: '1 1 0px', minWidth: 0, minHeight: 240, position: 'relative', overflow: 'hidden',
        borderRadius: 1, border: `1px solid ${PALETA.borde}`, bgcolor: PALETA.borde }, ...(Array.isArray(sx) ? sx : sx ? [sx] : [])]}>
      <Box sx={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column' }}>
        {url ? <Cuerpo key={clave ?? nombre} recuerdo={clave ? `${clave}|${nombre}` : nombre} url={url} nombre={nombre} abierto alCerrar={NADA} alDescargar={alDescargar} libro={libro} incrustado={{ acciones, final, alAmpliar, marco, hoja, alCambiarHoja }} /> : null}
      </Box>
    </Box>
  )
}

type Modo = 'auto' | 'ancho' | 'pagina' | 'libre'
type Estado = { fase: 'cargando' } | { fase: 'error'; texto: string } | { fase: 'pdf' } | { fase: 'imagen' }

/** Estilos de la capa de texto de pdf.js (los de su pdf_viewer.css que hacen
 *  falta) y de las coincidencias: borde dorado de la marca, sin fondo amarillo. */
const ESTILO_CAPA_TEXTO = {
  '& .textLayer': {
    position: 'absolute',
    inset: 0,
    overflow: 'clip',
    lineHeight: 1,
    textAlign: 'initial',
    textSizeAdjust: 'none',
    forcedColorAdjust: 'none',
    transformOrigin: '0 0',
    zIndex: 1,
    userSelect: 'text',
  },
  '& .textLayer[data-main-rotation="90"]': { transform: 'rotate(90deg) translateY(-100%)' },
  '& .textLayer[data-main-rotation="180"]': { transform: 'rotate(180deg) translate(-100%, -100%)' },
  '& .textLayer[data-main-rotation="270"]': { transform: 'rotate(270deg) translateX(-100%)' },
  '& .textLayer span, & .textLayer br': {
    color: 'transparent',
    position: 'absolute',
    whiteSpace: 'pre',
    cursor: 'text',
    transformOrigin: '0% 0%',
  },
  '& .textLayer span.markedContent': { top: 0, height: 0 },
  '& .textLayer ::selection': { background: `${PALETA.acento}47` },
  '& .textLayer br::selection': { background: 'transparent' },
  '& .textLayer .endOfContent': { display: 'block', position: 'absolute', inset: '100% 0 0', zIndex: 0, cursor: 'default', userSelect: 'none' },
  // Mientras se selecciona, el fin cubre los blancos y los renglones quedan encima (`seleccionPdf.ts`).
  '& .textLayer.selecting .endOfContent': { top: 0 },
  '& .textLayer > :not(.markedContent, .endOfContent), & .textLayer .markedContent span:not(.markedContent)': { zIndex: 1 },
  '& .textLayer span.qillqa-coincide': {
    borderRadius: '2px',
    background: PALETA.resaltado,
    boxShadow: `0 0 0 2px ${PALETA.doradoLinea}`,
  },
} as const

/** ¿El elemento entra (o está por entrar) en la vista de `raiz`? */
function useVisible(ref: React.RefObject<HTMLElement>, raiz: HTMLElement | null, margen: string): boolean {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || !raiz) return
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { root: raiz, rootMargin: margen })
    io.observe(el)
    return () => io.disconnect()
  }, [ref, raiz, margen])
  return visible
}

/** Marca (o desmarca) los trozos de la capa de texto que contienen la búsqueda. */
function resaltar(capa: HTMLElement | null, consulta: string) {
  if (!capa) return
  const q = normalizar(consulta).trim()
  capa.querySelectorAll('span').forEach((s) => {
    const si = !!q && !s.classList.contains('markedContent') && normalizar(s.textContent ?? '').includes(q)
    s.classList.toggle('qillqa-coincide', si)
  })
}

/** Libera la memoria de los canvas de un contenedor (los móviles tienen poca). */
function vaciar(host: HTMLElement | null) {
  if (!host) return
  host.querySelectorAll('canvas').forEach((c) => {
    c.width = 0
    c.height = 0
  })
  host.replaceChildren()
}

/** Densidad del canvas: nítido en pantallas retina, sin pasar del tope de
 *  píxeles que aceptan los navegadores de celular (~16 millones). */
function densidad(ancho: number, alto: number): number {
  let r = Math.min(window.devicePixelRatio || 1, 2)
  const tope = 16_000_000
  if (ancho * alto * r * r > tope) r = Math.sqrt(tope / (ancho * alto))
  return r
}

/** El texto de un rango de la capa de texto con sus saltos de línea: pdf.js pone un <br> al final de cada línea y
 *  `Range.toString()` no los cuenta («evolutiva<br>de» saldría «evolutivade»). */
function textoDelRango(r: Range): string {
  const copia = r.cloneContents()
  copia.querySelectorAll('br').forEach((b) => b.replaceWith('\n'))
  return copia.textContent ?? ''
}

/** El área del PDF (sin el panel de al lado) donde puede ir la barra de la selección. */
function areaDelPdf(raiz: HTMLElement | null, ventana: { ancho: number; alto: number }): { izquierda: number; ancho: number; alto: number } {
  const r = raiz?.getBoundingClientRect()
  return r ? { izquierda: r.left, ancho: r.right, alto: ventana.alto } : { izquierda: 0, ancho: ventana.ancho, alto: ventana.alto }
}

// --- Una hoja del área central ------------------------------------------------
function Hoja({
  pagina,
  numero,
  medida,
  zoom,
  giro,
  raiz,
  pdfjs,
  consulta,
  marcas,
  activa,
  alSeguir,
}: {
  pagina: PDFPageProxy
  numero: number
  medida: Medida
  zoom: number
  giro: number
  raiz: HTMLElement | null
  pdfjs: ModuloPdfJs
  consulta: string
  marcas?: MarcaVisor[]
  activa?: string
  /** Un enlace interno del PDF, tocado en esta hoja. */
  alSeguir: (e: EnlacePdf, desde: number) => void
}) {
  const caja = useRef<HTMLDivElement>(null)
  const lienzo = useRef<HTMLDivElement>(null)
  const texto = useRef<HTMLDivElement>(null)
  const soltarCapa = useRef<(() => void) | null>(null)
  const visible = useVisible(caja, raiz, '900px 0px')
  const consultaRef = useRef(consulta)
  consultaRef.current = consulta

  useEffect(() => {
    if (!visible) {
      vaciar(lienzo.current)
      texto.current?.replaceChildren()
      return
    }
    let cancelado = false
    let tarea: RenderTask | null = null
    let capa: TextLayer | null = null
    // La capa de texto anterior sigue al zoom nuevo mientras se redibuja.
    texto.current?.querySelector<HTMLElement>('.textLayer')?.style.setProperty('--scale-factor', String(zoom * PT_A_PX))
    // Una pausa breve: con Ctrl+rueda el zoom cambia muchas veces por segundo
    // y no vale la pena dibujar cada paso (mientras, el canvas viejo se estira).
    const espera = window.setTimeout(() => {
      const vp = pagina.getViewport({ scale: zoom * PT_A_PX, rotation: (pagina.rotate + giro) % 360 })
      const r = densidad(vp.width, vp.height)
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.floor(vp.width * r))
      canvas.height = Math.max(1, Math.floor(vp.height * r))
      Object.assign(canvas.style, { width: '100%', height: '100%', display: 'block' })
      const ctx = canvas.getContext('2d', { alpha: false })
      if (!ctx) return
      // Un documento ya cerrado (el relevo de la vista previa llegó entre el aviso y el dibujo) no se dibuja: lo hará su relevo.
      try {
        tarea = pagina.render({ canvasContext: ctx, viewport: vp, transform: r !== 1 ? [r, 0, 0, r, 0, 0] : undefined })
      } catch {
        return
      }
      tarea.promise
        .then(async () => {
          if (cancelado) return
          vaciar(lienzo.current)
          lienzo.current?.appendChild(canvas)
          const div = document.createElement('div')
          div.className = 'textLayer'
          div.style.setProperty('--scale-factor', String(vp.scale))
          capa = new pdfjs.TextLayer({ textContentSource: pagina.streamTextContent(), container: div, viewport: vp })
          await capa.render()
          if (cancelado) return
          texto.current?.replaceChildren(div)
          soltarCapa.current?.()
          soltarCapa.current = prepararSeleccion(div)
          resaltar(div, consultaRef.current)
        })
        .catch(() => {
          /* cancelado por un zoom nuevo o el documento se cerró */
        })
    }, 60)
    return () => {
      cancelado = true
      window.clearTimeout(espera)
      tarea?.cancel()
      capa?.cancel()
    }
  }, [visible, zoom, giro, pagina, pdfjs])

  useEffect(() => resaltar(texto.current, consulta), [consulta])
  useEffect(() => () => { soltarCapa.current?.(); soltarCapa.current = null }, [])

  // Los enlaces de la hoja, pedidos la primera vez que se acerca a la vista.
  const [enlaces, setEnlaces] = useState<{ de: PDFPageProxy; lista: EnlacePdf[] } | null>(null)
  useEffect(() => {
    if (!visible || enlaces?.de === pagina) return
    let vivo = true
    pagina.getAnnotations().then((a) => { if (vivo) setEnlaces({ de: pagina, lista: enlacesDe(a) }) }).catch(() => undefined)
    return () => { vivo = false }
  }, [visible, pagina, enlaces])

  const m = girar(medida, giro)
  return (
    <Box
      ref={caja}
      data-hoja={numero}
      sx={{
        position: 'relative',
        width: m.ancho * zoom,
        height: m.alto * zoom,
        mx: 'auto',
        mb: `${SEPARACION}px`,
        bgcolor: '#FFFFFF',
        boxShadow: PALETA.sombra,
        isolation: 'isolate',
        ...ESTILO_CAPA_TEXTO,
      }}
    >
      <Box ref={lienzo} sx={{ position: 'absolute', inset: 0 }} />
      {/* Las marcas de la lectura: entre el dibujo y la capa de texto (que sigue encima para seleccionar). La que se
          multiplica es la CAPA: su zIndex la aísla, y un multiplicar en cada marca no llegaría a la hoja (aclaraba la letra). */}
      {marcas && marcas.length > 0 && (
        <Box aria-hidden sx={{ position: 'absolute', inset: 0, zIndex: 0, pointerEvents: 'none', mixBlendMode: 'multiply' }}>
          {marcas.flatMap((m) => trazosDeMarca(m.rects, numero).map((r, i) => {
            const g = rectGirado(r, giro)
            const viva = m.id === activa
            return (
              <Box key={`${m.id}-${i}`} sx={{
                position: 'absolute', left: `${g.x * 100}%`, top: `${g.y * 100}%`, width: `${g.w * 100}%`, height: `${g.h * 100}%`,
                transition: 'background-color .18s ease',
                ...(m.hueca
                  ? { borderBottom: `1px solid ${tonoDeMarca(m.color, 0.8)}`, bgcolor: viva ? tonoDeMarca(m.color, 0.3) : 'transparent' }
                  : { borderRadius: '3px', bgcolor: tonoDeMarca(m.color, viva ? 0.55 : 0.3) }),
              }} />
            )
          }))}
        </Box>
      )}
      <Box ref={texto} sx={{ position: 'absolute', inset: 0 }} />
      {enlaces?.de === pagina && enlaces.lista.map((e, i) => {
        const c = cajaDelEnlace(pagina, e.rect, giro)
        return (
          <Box key={i} component="a" href={e.url ?? '#'} title={e.url} aria-label={e.url ?? 'Ir a esa parte del documento'}
            {...(e.url ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
            onClick={(ev: React.MouseEvent) => { ev.stopPropagation(); if (!e.url) { ev.preventDefault(); alSeguir(e, numero) } }}
            sx={{ position: 'absolute', zIndex: 2, left: `${c.x * 100}%`, top: `${c.y * 100}%`, width: `${c.w * 100}%`, height: `${c.h * 100}%`,
              borderRadius: '2px', '&:hover': { bgcolor: `${PALETA.acento}1F` }, '&:focus-visible': { outline: `2px solid ${PALETA.guinda}` } }} />
        )
      })}
    </Box>
  )
}

// --- Una miniatura del panel izquierdo -----------------------------------------
const ANCHO_MINIATURA = 112

function Miniatura({
  pagina,
  numero,
  medida,
  giro,
  activa,
  raiz,
  alElegir,
}: {
  pagina: PDFPageProxy
  numero: number
  medida: Medida
  giro: number
  activa: boolean
  raiz: HTMLElement | null
  alElegir: (n: number) => void
}) {
  const caja = useRef<HTMLButtonElement>(null)
  const lienzo = useRef<HTMLDivElement>(null)
  const visible = useVisible(caja, raiz, '400px 0px')
  const [dibujada, setDibujada] = useState('')
  // De qué hoja es lo dibujado: el relevo de la vista previa trae otra hoja con el mismo número y se vuelve a dibujar.
  const dibujadaDe = useRef<PDFPageProxy | null>(null)
  const m = girar(medida, giro)
  const escala = ANCHO_MINIATURA / m.ancho

  useEffect(() => {
    const clave = `${giro}`
    if (!visible || (dibujada === clave && dibujadaDe.current === pagina)) return
    let cancelado = false
    const vp = pagina.getViewport({ scale: escala * PT_A_PX, rotation: (pagina.rotate + giro) % 360 })
    const r = Math.min(window.devicePixelRatio || 1, 2)
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.floor(vp.width * r))
    canvas.height = Math.max(1, Math.floor(vp.height * r))
    Object.assign(canvas.style, { width: '100%', height: '100%', display: 'block' })
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) return
    const tarea = pagina.render({ canvasContext: ctx, viewport: vp, transform: r !== 1 ? [r, 0, 0, r, 0, 0] : undefined })
    tarea.promise
      .then(() => {
        if (cancelado) return
        vaciar(lienzo.current)
        lienzo.current?.appendChild(canvas)
        dibujadaDe.current = pagina
        setDibujada(clave)
      })
      .catch(() => {})
    return () => {
      cancelado = true
      tarea.cancel()
    }
  }, [visible, giro, pagina, escala, dibujada])

  useEffect(() => {
    if (activa) caja.current?.scrollIntoView({ block: 'nearest' })
  }, [activa])

  return (
    <Box
      component="button"
      ref={caja}
      type="button"
      onClick={() => alElegir(numero)}
      aria-label={`Hoja ${numero}`}
      aria-current={activa ? 'page' : undefined}
      sx={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 0.5,
        width: '100%',
        p: 0.75,
        border: 'none',
        borderRadius: 1,
        bgcolor: activa ? PALETA.guindaSuave : 'transparent',
        cursor: 'pointer',
        font: 'inherit',
        '&:hover': { bgcolor: activa ? PALETA.guindaSuave : PALETA.velo },
        '&:focus-visible': { outline: `2px solid ${PALETA.guinda}`, outlineOffset: -2 },
      }}
    >
      <Box
        ref={lienzo}
        sx={{
          width: ANCHO_MINIATURA,
          height: m.alto * escala,
          bgcolor: '#FFFFFF',
          outline: activa ? `2px solid ${PALETA.guinda}` : `1px solid ${PALETA.bordeFuerte}`,
          boxShadow: PALETA.sombra,
        }}
      />
      <Typography variant="caption" sx={{ color: activa ? PALETA.guinda : PALETA.textoTenue, fontWeight: activa ? 700 : 400, lineHeight: 1.2 }}>
        {numero}
      </Typography>
    </Box>
  )
}

// --- Botón de la barra con su tooltip ----------------------------------------------
function Boton({ titulo, onClick, children, disabled, activo }: { titulo: string; onClick: (e: React.MouseEvent<HTMLElement>) => void; children: ReactNode; disabled?: boolean; activo?: boolean }) {
  return (
    <Tooltip title={titulo}>
      <span>
        <IconButton
          size="small"
          onClick={onClick}
          disabled={disabled}
          aria-label={titulo}
          aria-pressed={activo}
          sx={{ color: activo ? PALETA.guinda : PALETA.textoSecundario, bgcolor: activo ? PALETA.guindaSuave : undefined }}
        >
          {children}
        </IconButton>
      </span>
    </Tooltip>
  )
}

// --- El visor ---------------------------------------------------------------------
function Cuerpo({ url, nombre, alCerrar, paginaInicial, alDescargar, lectura, incrustado, recuerdo, libro = true, abrirComoLibro }: VisorAvanzadoProps & { incrustado?: Incrustado; recuerdo?: string }) {
  // Dónde se quedó este archivo la última vez (recuerdoVisor.ts): la hoja y el zoom vuelven al recargar o al volver a entrar.
  const [guardado] = useState(() => recordado(recuerdo))
  const tema = useTheme()
  const angosta = useMediaQuery(tema.breakpoints.down('md'))
  // Incrustado se acomoda al ancho de su columna, no al de la pantalla: nunca toma la disposición del celular.
  const celular = angosta && !incrustado
  const enLinea = useMemo(() => pdfEnLinea(), [])

  const [estado, setEstado] = useState<Estado>({ fase: 'cargando' })
  const [pdfjs, setPdfjs] = useState<ModuloPdfJs | null>(null)
  const [paginas, setPaginas] = useState<PDFPageProxy[]>([])
  const [medidas, setMedidas] = useState<Medida[]>([])
  // Como libro: si lo pide quien lo abre, si así se leyó la última vez o, sin haberlo elegido nunca, si el archivo abre así.
  const [quiereLibro, setQuiereLibro] = useState(!!libro && (!!abrirComoLibro || (guardado?.libro ?? libro === 'primero')))
  // El zoom guardado era de la otra manera de leer: a mano, en el libro sacaría la página de la vista.
  const [modo, setModo] = useState<Modo>(quiereLibro && !guardado?.libro ? 'auto' : (guardado?.modo as Modo | undefined) ?? 'auto')
  const [zoomLibre, setZoomLibre] = useState(guardado?.zoom ?? 1)
  const [giro, setGiro] = useState(0)
  const [pagina, setPagina] = useState(1)
  const [campo, setCampo] = useState('1')
  const [conMiniaturas, setConMiniaturas] = useState(!incrustado && !quiereLibro)
  const [raiz, setRaiz] = useState<HTMLDivElement | null>(null)
  const [panel, setPanel] = useState<HTMLDivElement | null>(null)
  const [caja, setCaja] = useState({ ancho: 0, alto: 0 })
  const [menuZoom, setMenuZoom] = useState<HTMLElement | null>(null)
  const [menuMas, setMenuMas] = useState<HTMLElement | null>(null)
  // Búsqueda
  const [buscando, setBuscando] = useState(false)
  const [consulta, setConsulta] = useState('')
  const [buscada, setBuscada] = useState('')
  const [hallazgos, setHallazgos] = useState<{ pagina: number; n: number }[]>([])
  const [indiceHallazgo, setIndiceHallazgo] = useState(0)
  const [trabajando, setTrabajando] = useState(false)
  const textos = useRef(new Map<number, string>())
  const campoBusqueda = useRef<HTMLInputElement>(null)

  const paginaRef = useRef(pagina)
  paginaRef.current = pagina
  // Quien abre el visor en una hoja concreta manda; si no, la hoja en la que se quedó.
  const inicialRef = useRef(paginaInicial ?? guardado?.hoja ?? 1)
  const total = estado.fase === 'imagen' ? 1 : paginas.length
  const puedeLibro = !!libro && estado.fase === 'pdf' && total >= MINIMO_LIBRO
  const enLibro = puedeLibro && quiereLibro
  // --- La lectura: marcas por hoja y la selección con su barra ------------------------------------------------------------
  const porHoja = useMemo(() => marcasPorHoja(lectura?.marcas ?? []), [lectura?.marcas])
  const [seleccion, setSeleccion] = useState<(SeleccionVisor & { primera: Caja; ultima: Caja }) | null>(null)
  const [ventana, setVentana] = useState({ ancho: window.innerWidth, alto: window.innerHeight })
  const conBarra = !!lectura?.barraSeleccion
  const [anchoBarra, setAnchoBarra] = useState(360)
  // Mientras el dedo está en la barra, tocar fuera de la selección no la borra (en el celular, tocar un botón deselecciona).
  const enBarra = useRef(false)

  // --- Carga del archivo ----------------------------------------------------
  // Incrustado, el archivo vuelto a armar RELEVA al que se ve: el anterior sigue en pantalla hasta que el nuevo está listo
  // (sin «Abriendo…» ni salto al principio a cada guardado) y solo entonces se suelta.
  const viejo = useRef<PDFDocumentProxy | null>(null)
  const documento = useRef<PDFDocumentProxy | null>(null)
  const aLaVista = useRef(false)
  const soltarViejo = () => {
    const v = viejo.current
    viejo.current = null
    void v?.destroy()
  }
  useEffect(() => {
    let vivo = true
    let doc: PDFDocumentProxy | null = null
    let puesto = false
    if (!(incrustado && aLaVista.current)) setEstado({ fase: 'cargando' })
    textos.current = new Map()
    ;(async () => {
      try {
        const r = await fetch(url)
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        const blob = await r.blob()
        if (pareceImagen(nombre, blob.type)) {
          const img = new Image()
          img.src = url
          await img.decode()
          if (!vivo) return
          setMedidas([{ ancho: img.naturalWidth, alto: img.naturalHeight }])
          setPaginas([])
          setEstado({ fase: 'imagen' })
          aLaVista.current = true
          soltarViejo()
          return
        }
        const datos = await blob.arrayBuffer()
        if (!blob.type.includes('pdf') && !esPdfPorFirma(datos)) throw new Error('formato')
        const mod = await cargarPdfJs()
        const abierto = await mod.getDocument({ data: new Uint8Array(datos), isEvalSupported: false }).promise
        // Si ya se pidió otro archivo, este no lo recoge nadie: se suelta aquí.
        if (!vivo) { void abierto.destroy(); return }
        doc = abierto
        const lista = await Promise.all(Array.from({ length: doc.numPages }, (_, i) => doc!.getPage(i + 1)))
        if (!vivo) return
        documento.current = abierto
        setPdfjs(() => mod)
        setPaginas(lista)
        setMedidas(
          lista.map((p) => {
            const vp = p.getViewport({ scale: PT_A_PX, rotation: p.rotate })
            return { ancho: vp.width, alto: vp.height }
          }),
        )
        setEstado({ fase: 'pdf' })
        puesto = true
        aLaVista.current = true
        soltarViejo()
      } catch (e) {
        if (!vivo) return
        aLaVista.current = false
        soltarViejo()
        const texto =
          e instanceof Error && e.message === 'formato'
            ? 'Este archivo no es un PDF ni una imagen.'
            : e instanceof Error && e.name === 'PasswordException'
              ? 'El PDF está protegido con contraseña.'
              : 'No se pudo abrir el archivo.'
        setEstado({ fase: 'error', texto })
      }
    })()
    return () => {
      vivo = false
      // La hoja que se veía se conserva si el archivo cambia (vista previa nueva).
      // Solo si ya se había colocado: antes, la hoja 1 del arranque pisaría la hoja recordada.
      if (posicionado.current !== '') inicialRef.current = paginaRef.current
      if (incrustado && puesto && doc) {
        soltarViejo()
        viejo.current = doc
      } else void doc?.destroy()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, nombre])
  // Al desmontar (después de la limpieza de arriba, que deja aquí el que se veía).
  useEffect(() => soltarViejo, [])

  // --- Tamaño del área central --------------------------------------------------
  useEffect(() => {
    if (!raiz) return
    const ro = new ResizeObserver(() => setCaja({ ancho: raiz.clientWidth, alto: raiz.clientHeight }))
    ro.observe(raiz)
    return () => ro.disconnect()
  }, [raiz])

  // --- Zoom efectivo ---------------------------------------------------------------
  const girada = useMemo(() => medidas.map((m) => girar(m, giro)), [medidas, giro])
  // El libro: cuántas páginas a la vez y el sitio que tienen (en la computadora, entre las dos flechas).
  const hojaLibro = useMemo(() => hueco(girada), [girada])
  const angosto = caja.ancho < ANCHO_ANGOSTO
  const ladoLibro = celular ? 8 : angosto ? LADO_ANGOSTO : LADO_LIBRO
  const sitioLibro = useMemo(() => ({ ancho: Math.max(1, caja.ancho - 2 * ladoLibro), alto: Math.max(1, caja.alto - 2 * MARGEN_LIBRO) }), [caja, ladoLibro])
  const doble = enLibro && vaDoble(sitioLibro, hojaLibro)
  const listaPliegos = useMemo(() => pliegos(total, doble), [total, doble])
  const ajuste = useCallback(
    (m: Exclude<Modo, 'libre'>): number => {
      if (!girada.length || !caja.ancho) return 1
      if (enLibro) return acotarZoom(m === 'ancho' ? sitioLibro.ancho / (hojaLibro.ancho * (doble ? 2 : 1)) : zoomLibro(sitioLibro, hojaLibro, doble))
      const masAncha = Math.max(...girada.map((x) => x.ancho))
      const actual = girada[Math.min(paginaRef.current, girada.length) - 1] ?? girada[0]
      const porAncho = (caja.ancho - 2 * MARGEN) / masAncha
      const porAlto = (caja.alto - 2 * MARGEN) / actual.alto
      if (m === 'ancho') return acotarZoom(porAncho)
      if (m === 'pagina') return acotarZoom(Math.min(porAncho, (caja.ancho - 2 * MARGEN) / actual.ancho, porAlto))
      // auto: al ancho en el celular; en la laptop sin pasar de 150 % (una
      // hoja A4 a 300 % en un monitor ancho no se lee mejor). Una imagen
      // pequeña no se agranda.
      const tope = estado.fase === 'imagen' ? 1 : celular ? 4 : 1.5
      return acotarZoom(Math.min(porAncho, tope, estado.fase === 'imagen' ? porAlto : Infinity))
    },
    [girada, caja, celular, estado.fase, enLibro, doble, hojaLibro, sitioLibro],
  )
  const zoom = modo === 'libre' ? zoomLibre : ajuste(modo)
  const zoomRef = useRef(zoom)
  // En el libro no hay tira: nada que desplazar ni que anclar por hojas.
  const tops = useMemo(() => (enLibro ? [] : posiciones(girada, zoom)), [girada, zoom, enLibro])

  const cambiarZoom = useCallback((z: number) => {
    setZoomLibre(acotarZoom(z))
    setModo('libre')
  }, [])

  // Al cambiar el zoom o el giro, la misma parte de la misma hoja sigue a la vista.
  const anterior = useRef<{ tops: number[]; alturas: number[]; ancho: number } | null>(null)
  // Durante un pellizco, el punto entre los dedos que debe quedar fijo (2026-12-14, Edison: «hacer zoom
  // pellizcando es complicado, se loqueaba»): `cx`,`cy` es ese punto en coordenadas del contenido a zoom `z`;
  // `mx`,`my`, dónde cae en la vista. Sin esto, el zoom se anclaba al centro de la vista y el contenido saltaba
  // bajo los dedos. Con el pellizco activo, manda él; el resto del tiempo sigue el anclaje de siempre.
  const focoZoom = useRef<{ cx: number; cy: number; mx: number; my: number; z: number } | null>(null)
  useLayoutEffect(() => {
    const prev = anterior.current
    const alturas = girada.map((m) => m.alto * zoom)
    const anchoTotal = Math.max(0, ...girada.map((m) => m.ancho * zoom)) + 2 * MARGEN
    const foco = focoZoom.current
    if (raiz && foco && foco.z > 0) {
      const r = zoom / foco.z
      raiz.scrollLeft = foco.cx * r - foco.mx
      raiz.scrollTop = foco.cy * r - foco.my
      foco.cx *= r
      foco.cy *= r
      foco.z = zoom
    } else if (raiz && prev && prev.tops.length === tops.length && tops.length) {
      const y = raiz.scrollTop
      const i = hojaEn(prev.tops, y)
      const fraccion = prev.alturas[i] ? (y - prev.tops[i]) / prev.alturas[i] : 0
      raiz.scrollTop = tops[i] + fraccion * alturas[i]
      if (prev.ancho > 0 && anchoTotal !== prev.ancho) {
        const centro = (raiz.scrollLeft + raiz.clientWidth / 2) / prev.ancho
        raiz.scrollLeft = centro * anchoTotal - raiz.clientWidth / 2
      }
    }
    if (raiz && enLibro && !foco && zoomRef.current > 0 && zoomRef.current !== zoom) {
      // Acercar o alejar el libro: el centro de la vista se queda en su sitio.
      const r = zoom / zoomRef.current
      raiz.scrollLeft = (raiz.scrollLeft + raiz.clientWidth / 2) * r - raiz.clientWidth / 2
      raiz.scrollTop = (raiz.scrollTop + raiz.clientHeight / 2) * r - raiz.clientHeight / 2
    }
    anterior.current = { tops, alturas, ancho: anchoTotal }
    zoomRef.current = zoom
  }, [tops, girada, zoom, raiz, enLibro])

  // --- Navegación -------------------------------------------------------------------
  const irA = useCallback(
    (n: number) => {
      if (!total) return
      const k = Math.min(total, Math.max(1, Math.round(n)))
      setPagina(k)
      setCampo(String(k))
      if (raiz && tops[k - 1] !== undefined) raiz.scrollTo({ top: Math.max(0, tops[k - 1] - MARGEN / 2) })
    },
    [total, raiz, tops],
  )

  // De una en una; en el libro, de pliego en pliego.
  const pliego = pliegoDe(pagina, doble)
  const hayAnterior = enLibro ? pliego > 0 : pagina > 1
  const haySiguiente = enLibro ? pliego < listaPliegos.length - 1 : pagina < total
  const pasar = (dir: 1 | -1) => {
    if (!enLibro) return irA(paginaRef.current + dir)
    const otro = listaPliegos[pliegoDe(paginaRef.current, doble) + dir]
    if (otro) irA(primeraDe(otro))
  }
  // Solo lo elegido a mano se recuerda: abrir así por omisión no es una preferencia.
  const eligioLibro = useRef(!!abrirComoLibro)
  const ponerLibro = (si: boolean) => {
    eligioLibro.current = true
    setQuiereLibro(si)
    setModo('auto')
    if (!incrustado) setConMiniaturas(!si)
  }
  // De vuelta a la tira, en la hoja que se estaba leyendo.
  const eraLibro = useRef(enLibro)
  useLayoutEffect(() => {
    if (eraLibro.current && !enLibro && estado.fase === 'pdf') irA(paginaRef.current)
    eraLibro.current = enLibro
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enLibro])
  // Un enlace interno del PDF (el índice): a su página.
  const seguir = (e: EnlacePdf, desde: number) => {
    if (documento.current) void paginaDelEnlace(documento.current, e, desde).then((n) => { if (n) irA(n) })
  }

  // Quien lo incrusta puede pedir una hoja (cada `t` nuevo es un pedido) y saber cuál se ve.
  const pedida = incrustado?.hoja
  const atendida = useRef(0)
  useEffect(() => {
    if (!pedida || pedida.t === atendida.current || !total || !raiz || (!enLibro && tops[pedida.n - 1] === undefined)) return
    atendida.current = pedida.t
    irA(pedida.n)
  }, [pedida, total, raiz, tops, irA, enLibro])
  const avisarHoja = incrustado?.alCambiarHoja
  useEffect(() => { avisarHoja?.(pagina) }, [avisarHoja, pagina])

  // Hoja inicial, una sola vez por archivo, cuando ya hay medidas y caja.
  const posicionado = useRef('')
  const listoRef = useRef(false)
  listoRef.current = estado.fase === 'pdf' && !!raiz && caja.ancho > 0
  useLayoutEffect(() => {
    if ((estado.fase !== 'pdf' && estado.fase !== 'imagen') || !raiz || !caja.ancho || posicionado.current === url) return
    // El relevo del incrustado no mueve nada: se sigue leyendo donde se estaba.
    const relevo = !!incrustado && posicionado.current !== ''
    posicionado.current = url
    if (!relevo) irA(inicialRef.current || 1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estado.fase, raiz, caja.ancho, url, irA])
  // Se recuerda dónde se está, ya colocado el archivo (antes, la hoja 1 del arranque pisaría lo guardado).
  useEffect(() => {
    if (estado.fase !== 'pdf' || posicionado.current === '') return
    const t = window.setTimeout(() => recordar(recuerdo, pagina, modo, zoomLibre, eligioLibro.current ? quiereLibro : guardado?.libro), 400)
    return () => window.clearTimeout(t)
  }, [recuerdo, pagina, modo, zoomLibre, estado.fase, guardado, quiereLibro])
  // Si el archivo vuelto a armar trae menos hojas, la hoja actual no puede quedar fuera.
  useEffect(() => {
    if (total && paginaRef.current > total) {
      setPagina(total)
      setCampo(String(total))
    }
  }, [total])

  // Ir a una hoja desde fuera (el panel de la lectura) y avisar en qué hoja se está.
  const vezIrA = lectura?.irA?.vez
  useEffect(() => {
    if (vezIrA !== undefined && lectura?.irA && listoRef.current) irA(lectura.irA.hoja)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vezIrA])
  const alCambiarHoja = lectura?.alCambiarHoja
  useEffect(() => {
    if (estado.fase === 'pdf') alCambiarHoja?.(pagina)
  }, [pagina, estado.fase, alCambiarHoja])

  const alDesplazar = () => {
    if (!raiz || !tops.length) return
    // Al fondo del todo cuenta la última hoja, aunque no llegue arriba.
    const alFondo = raiz.scrollTop > 0 && raiz.scrollTop + raiz.clientHeight >= raiz.scrollHeight - 2
    const n = alFondo ? tops.length : hojaEn(tops, raiz.scrollTop + raiz.clientHeight * 0.35) + 1
    if (seleccion) leerSeleccion()
    if (n !== paginaRef.current) {
      setPagina(n)
      if (document.activeElement?.getAttribute('data-campo-hoja') !== '1') setCampo(String(n))
    }
  }

  // La selección dentro de las hojas: su primera hoja, su texto y sus rectángulos (fracciones de cada hoja sin girar).
  const leerSeleccion = useCallback(() => {
    if (!conBarra || !raiz) return
    const s = window.getSelection()
    // Con el puntero aún apretado no se ofrece nada: la barra taparía lo que se está seleccionando.
    if (enBarra.current || seleccionando()) return
    soltarCapas()
    if (!s || s.isCollapsed || !s.rangeCount) { setSeleccion(null); return }
    const rango = s.getRangeAt(0)
    if (!raiz.contains(rango.commonAncestorContainer)) { setSeleccion(null); return }
    const hojas = [...raiz.querySelectorAll<HTMLElement>('[data-hoja]')].filter((el) => rango.intersectsNode(el))
    const rects: RectHoja[] = []
    const textos: string[] = []
    let primera: Caja | null = null
    let ultima: Caja | null = null
    for (const el of hojas) {
      const n = Number(el.dataset.hoja)
      const parte = rango.cloneRange()
      if (!el.contains(rango.startContainer)) parte.setStart(el, 0)
      if (!el.contains(rango.endContainer)) parte.setEnd(el, el.childNodes.length)
      const caja = el.getBoundingClientRect()
      const pantalla = [...parte.getClientRects()].filter((r) => r.width >= 1 && r.height >= 1)
      rects.push(...rectsDeSeleccion(n, pantalla, caja, giro))
      const t = textoDelRango(parte).trim()
      if (t) textos.push(t)
      if (pantalla.length) {
        primera = primera ?? pantalla[0]
        ultima = pantalla[pantalla.length - 1]
      }
    }
    const texto = textos.join('\n').trim()
    if (!texto || !rects.length || !primera || !ultima) { setSeleccion(null); return }
    setSeleccion({ hoja: rects[0][0], texto, rects, primera, ultima })
  }, [conBarra, raiz, giro])
  useEffect(() => {
    if (!conBarra) return
    let espera = 0
    const cambio = () => { window.clearTimeout(espera); espera = window.setTimeout(leerSeleccion, 220) }
    const tamano = () => setVentana({ ancho: window.innerWidth, alto: window.innerHeight })
    document.addEventListener('selectionchange', cambio)
    document.addEventListener('pointerup', cambio)
    window.addEventListener('resize', tamano)
    return () => { window.clearTimeout(espera); document.removeEventListener('selectionchange', cambio); document.removeEventListener('pointerup', cambio); window.removeEventListener('resize', tamano) }
  }, [conBarra, leerSeleccion])
  const limpiarSeleccion = useCallback(() => {
    window.getSelection()?.removeAllRanges()
    setSeleccion(null)
  }, [])
  // Un toque en una marca (sin seleccionar nada): la abre en el panel.
  const tocar = (e: React.MouseEvent) => {
    if (!lectura?.alTocarMarca || !lectura.marcas.length) return
    const s = window.getSelection()
    if (s && !s.isCollapsed) return
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-hoja]')
    if (!el) return
    const caja = el.getBoundingClientRect()
    const [fx, fy] = puntoSinGiro((e.clientX - caja.left) / caja.width, (e.clientY - caja.top) / caja.height, giro)
    const m = marcaEn(porHoja.get(Number(el.dataset.hoja)) ?? [], Number(el.dataset.hoja), fx, fy)
    if (m) lectura.alTocarMarca(m.id)
  }

  // --- Ctrl+rueda y pellizco ------------------------------------------------------------
  useEffect(() => {
    if (!raiz) return
    const rueda = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      cambiarZoom(zoomRef.current * Math.exp(-e.deltaY * 0.0025))
    }
    let inicio: { d: number; z: number } | null = null
    let cuadro = 0
    // El rectángulo del contenedor no cambia durante el pellizco (no se mueve ni se redimensiona, y `mueve` frena el
    // desplazamiento nativo), así que se lee UNA vez al empezar y se reusa, en vez de un reflujo por cada `touchmove`
    // (2026-12-14, el único sobrecosto que había añadido el anclaje del pellizco a los dedos).
    let rectRaiz: DOMRect | null = null
    const distancia = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)
    const medio = (t: TouchList) => {
      const r = rectRaiz ?? raiz.getBoundingClientRect()
      return { mx: (t[0].clientX + t[1].clientX) / 2 - r.left, my: (t[0].clientY + t[1].clientY) / 2 - r.top }
    }
    const toca = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        rectRaiz = raiz.getBoundingClientRect()
        inicio = { d: distancia(e.touches), z: zoomRef.current }
        const { mx, my } = medio(e.touches)
        focoZoom.current = { cx: raiz.scrollLeft + mx, cy: raiz.scrollTop + my, mx, my, z: zoomRef.current }
      }
    }
    const mueve = (e: TouchEvent) => {
      if (!inicio || e.touches.length !== 2) return
      e.preventDefault()
      const z = inicio.z * (distancia(e.touches) / inicio.d)
      if (focoZoom.current) Object.assign(focoZoom.current, medio(e.touches))
      cancelAnimationFrame(cuadro)
      cuadro = requestAnimationFrame(() => cambiarZoom(z))
    }
    const suelta = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        inicio = null
        focoZoom.current = null
        rectRaiz = null
      }
    }
    raiz.addEventListener('wheel', rueda, { passive: false })
    raiz.addEventListener('touchstart', toca, { passive: true })
    raiz.addEventListener('touchmove', mueve, { passive: false })
    raiz.addEventListener('touchend', suelta)
    return () => {
      raiz.removeEventListener('wheel', rueda)
      raiz.removeEventListener('touchstart', toca)
      raiz.removeEventListener('touchmove', mueve)
      raiz.removeEventListener('touchend', suelta)
      cancelAnimationFrame(cuadro)
    }
  }, [raiz, cambiarZoom])

  // --- El dedo pasa la hoja del libro (si el pliego cabe entero: ampliado, el dedo lo desplaza) ---------------------------
  const pasarRef = useRef(pasar)
  pasarRef.current = pasar
  useEffect(() => {
    if (!raiz || !enLibro) return
    let inicio: { x: number; y: number } | null = null
    const toca = (e: TouchEvent) => {
      const cabe = raiz.scrollWidth <= raiz.clientWidth + 2
      inicio = e.touches.length === 1 && cabe ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null
    }
    const suelta = (e: TouchEvent) => {
      const s = window.getSelection()
      if (inicio && e.changedTouches.length === 1 && (!s || s.isCollapsed)) {
        const dir = pasoDelGesto(e.changedTouches[0].clientX - inicio.x, e.changedTouches[0].clientY - inicio.y)
        if (dir) pasarRef.current(dir)
      }
      inicio = null
    }
    raiz.addEventListener('touchstart', toca, { passive: true })
    raiz.addEventListener('touchend', suelta)
    return () => { raiz.removeEventListener('touchstart', toca); raiz.removeEventListener('touchend', suelta) }
  }, [raiz, enLibro])

  // --- Acciones ------------------------------------------------------------------------
  const esImagen = estado.fase === 'imagen'
  const listo = estado.fase === 'pdf' || estado.fase === 'imagen'
  const descargar = () => {
    if (alDescargar) return alDescargar()
    const a = document.createElement('a')
    a.href = url
    a.download = nombre || 'documento.pdf'
    document.body.appendChild(a)
    a.click()
    a.remove()
  }
  const imprimirArchivo = () => imprimir(url, esImagen, enLinea)
  const rotar = () => setGiro((g) => (g + 90) % 360)

  const buscar = useCallback(
    async (texto: string) => {
      const q = normalizar(texto).trim()
      setBuscada(texto)
      if (!q || !paginas.length) {
        setHallazgos([])
        return
      }
      setTrabajando(true)
      const lista: { pagina: number; n: number }[] = []
      for (let i = 0; i < paginas.length; i++) {
        let t = textos.current.get(i)
        if (t === undefined) {
          try {
            const c = await paginas[i].getTextContent()
            t = normalizar(c.items.map((x) => ('str' in x ? x.str + (x.hasEOL ? ' ' : '') : '')).join(''))
          } catch {
            t = ''
          }
          textos.current.set(i, t)
        }
        const n = contar(t, q)
        if (n) lista.push({ pagina: i + 1, n })
      }
      setTrabajando(false)
      setHallazgos(lista)
      // La primera coincidencia desde la hoja que se está viendo.
      const desde = lista.findIndex((h) => h.pagina >= paginaRef.current)
      const k = desde === -1 ? 0 : desde
      setIndiceHallazgo(k)
      if (lista.length) irA(lista[k].pagina)
    },
    [paginas, irA],
  )
  const saltarHallazgo = (dir: 1 | -1) => {
    if (!hallazgos.length) return
    const k = (indiceHallazgo + dir + hallazgos.length) % hallazgos.length
    setIndiceHallazgo(k)
    irA(hallazgos[k].pagina)
  }
  const abrirBusqueda = () => {
    setBuscando(true)
    setTimeout(() => campoBusqueda.current?.select(), 30)
  }
  const cerrarBusqueda = () => {
    setBuscando(false)
    setConsulta('')
    setBuscada('')
    setHallazgos([])
  }
  const totalCoincidencias = hallazgos.reduce((s, h) => s + h.n, 0)

  // --- Teclado ---------------------------------------------------------------------------
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      // Incrustado comparte la pantalla con un editor: las teclas son suyas solo con el foco dentro de su caja.
      if (incrustado && !incrustado.marco.current?.contains(e.target as Node)) return
      const ctrl = e.ctrlKey || e.metaKey
      const enCampo = (e.target as HTMLElement | null)?.closest?.('input, textarea, [contenteditable="true"]')
      if (ctrl && e.key.toLowerCase() === 'f' && estado.fase === 'pdf') {
        e.preventDefault()
        abrirBusqueda()
        return
      }
      if (ctrl && e.key.toLowerCase() === 'p' && listo) {
        e.preventDefault()
        imprimirArchivo()
        return
      }
      if (ctrl && e.key === '0') {
        e.preventDefault()
        setModo('auto')
        return
      }
      if (enCampo) return
      if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') {
        e.preventDefault()
        cambiarZoom(pasoZoom(zoomRef.current, 1))
      } else if (e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract') {
        e.preventDefault()
        cambiarZoom(pasoZoom(zoomRef.current, -1))
      } else if (e.key === 'ArrowLeft' && !ctrl) {
        e.preventDefault()
        pasar(-1)
      } else if (e.key === 'ArrowRight' && !ctrl) {
        e.preventDefault()
        pasar(1)
      } else if (enLibro && (e.key === 'PageUp' || e.key === 'PageDown')) {
        e.preventDefault()
        pasar(e.key === 'PageUp' ? -1 : 1)
      } else if (e.key === 'Home') {
        e.preventDefault()
        irA(1)
      } else if (e.key === 'End') {
        e.preventDefault()
        irA(total)
      }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  })

  // --- Barra -------------------------------------------------------------------------------
  const verMiniaturas = !celular && conMiniaturas && estado.fase === 'pdf' && total > 1
  // Incrustado en una columna angosta, girar e imprimir pasan al menú «Más opciones» (ahí están también los ajustes del zoom).
  const estrecho = !!incrustado && caja.ancho > 0 && caja.ancho < 600
  // Más angosta todavía (un panel lateral): sin las flechas de hoja ni los botones − / +; quedan el campo de la hoja y el
  // porcentaje, que abre el menú del zoom. Las teclas y Ctrl+rueda siguen valiendo. El corte sale de medir: con tres
  // acciones de quien lo usa, la barra completa pide 575 px; sin flechas ni − / +, 447.
  const minimo = !!incrustado && caja.ancho > 0 && caja.ancho < 580
  const confirmarCampo = () => {
    const n = parseInt(campo, 10)
    if (Number.isFinite(n)) irA(n)
    else setCampo(String(pagina))
  }
  const porcentaje = `${Math.round(zoom * 100)} %`
  const IconoTipo = esImagen ? ImageOutlinedIcon : PictureAsPdfOutlinedIcon

  const navegacion = (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25 }}>
      {!minimo && (
        <Boton titulo="Hoja anterior (←)" onClick={() => pasar(-1)} disabled={!listo || !hayAnterior}>
          <NavigateBeforeIcon fontSize="small" />
        </Boton>
      )}
      <InputBase
        value={campo}
        onChange={(e) => setCampo(e.target.value.replace(/\D/g, ''))}
        onBlur={confirmarCampo}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            confirmarCampo()
            ;(e.target as HTMLInputElement).blur()
          }
        }}
        onFocus={(e) => e.target.select()}
        disabled={!listo || total <= 1}
        inputProps={{ 'aria-label': 'Hoja', inputMode: 'numeric', 'data-campo-hoja': '1' }}
        sx={{
          width: 44,
          fontSize: 14,
          '& input': { textAlign: 'center', py: 0.25, px: 0.5, border: `1px solid ${PALETA.bordeFuerte}`, borderRadius: 1, bgcolor: '#FFFFFF' },
        }}
      />
      <Typography variant="body2" sx={{ color: PALETA.textoSecundario, whiteSpace: 'nowrap', px: 0.5 }}>
        de {total || '…'}
      </Typography>
      {lectura?.rotuloHoja && listo && lectura.rotuloHoja(pagina) && (
        <Typography variant="body2" sx={{ color: PALETA.textoTenue, whiteSpace: 'nowrap', pr: 0.5 }} aria-label={`Se cita como ${lectura.rotuloHoja(pagina)}`}>
          · {lectura.rotuloHoja(pagina)}
        </Typography>
      )}
      {!minimo && (
        <Boton titulo="Hoja siguiente (→)" onClick={() => pasar(1)} disabled={!listo || !haySiguiente}>
          <NavigateNextIcon fontSize="small" />
        </Boton>
      )}
    </Box>
  )

  const controlesZoom = (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25 }}>
      {!minimo && (
        <Boton titulo="Alejar (−)" onClick={() => cambiarZoom(pasoZoom(zoom, -1))} disabled={!listo}>
          <ZoomOutIcon fontSize="small" />
        </Boton>
      )}
      <Tooltip title="Elegir el zoom">
        <span>
        <Button
          size="small"
          onClick={(e) => setMenuZoom(e.currentTarget)}
          disabled={!listo}
          sx={{ minWidth: 62, px: 0.5, color: PALETA.textoSecundario, fontVariantNumeric: 'tabular-nums', textTransform: 'none' }}
        >
          {porcentaje}
        </Button>
        </span>
      </Tooltip>
      {!minimo && (
        <Boton titulo="Acercar (+)" onClick={() => cambiarZoom(pasoZoom(zoom, 1))} disabled={!listo}>
          <ZoomInIcon fontSize="small" />
        </Boton>
      )}
    </Box>
  )

  const hojaDe = (n: number) => pdfjs && paginas[n - 1] ? (
    <Hoja key={n} pagina={paginas[n - 1]} numero={n} medida={medidas[n - 1]} zoom={enLibro ? zoom * encaje(girada[n - 1], hojaLibro) : zoom} giro={giro} raiz={raiz} pdfjs={pdfjs} consulta={buscada}
      marcas={porHoja.get(n)} activa={lectura?.activa} alSeguir={seguir} />
  ) : null

  const botonLibro = (
    <Boton titulo={enLibro ? 'Volver a la tira de hojas' : 'Leer como libro'} onClick={() => ponerLibro(!enLibro)} activo={enLibro}>
      <MenuBookOutlinedIcon fontSize="small" />
    </Boton>
  )

  const separador = <Divider orientation="vertical" flexItem sx={{ mx: 0.5, my: 1 }} />

  return (
    <>
      {/* Barra superior. Incrustado: UNA fila con todo, sin nombre ni cerrar (lo dice la ficha que lo contiene); ajustar al
          ancho y página completa quedan en el menú del zoom, donde ya estaban, para no repetirlos. */}
      {incrustado ? (
        <Box
          role="toolbar"
          aria-label="Herramientas del archivo"
          sx={{
            display: 'flex', alignItems: 'center', gap: 0.25, px: 0.5, minHeight: 40, flexShrink: 0,
            bgcolor: PALETA.superficie, borderBottom: `1px solid ${PALETA.borde}`,
            overflowX: 'auto', scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' },
            // Los botones de quien lo usa, con la misma tinta que los del visor: es una sola barra.
            '& .MuiIconButton-root:not(.Mui-disabled)': { color: PALETA.textoSecundario },
            '& .MuiIconButton-root[aria-pressed="true"]': { color: PALETA.guinda },
          }}
        >
          {estado.fase === 'pdf' && total > 1 && (
            <Boton titulo={conMiniaturas ? 'Ocultar miniaturas' : 'Mostrar miniaturas'} onClick={() => setConMiniaturas((v) => !v)} activo={conMiniaturas}>
              <ViewSidebarOutlinedIcon fontSize="small" sx={{ transform: 'scaleX(-1)' }} />
            </Boton>
          )}
          {estado.fase === 'pdf' && (
            <Boton titulo="Buscar en el documento (Ctrl+F)" onClick={() => (buscando ? cerrarBusqueda() : abrirBusqueda())} activo={buscando}>
              <SearchIcon fontSize="small" />
            </Boton>
          )}
          {estado.fase === 'pdf' && (
            <>
              {separador}
              {navegacion}
              {separador}
            </>
          )}
          {puedeLibro && botonLibro}
          {controlesZoom}
          <Box sx={{ flex: 1, minWidth: 0 }} />
          {!estrecho && (
            <Boton titulo="Girar" onClick={rotar} disabled={!listo}>
              <RotateRightIcon fontSize="small" />
            </Boton>
          )}
          {incrustado.acciones}
          {!estrecho && (
            <Boton titulo="Imprimir (Ctrl+P)" onClick={imprimirArchivo} disabled={!listo}>
              <PrintIcon fontSize="small" />
            </Boton>
          )}
          <Boton titulo="Descargar" onClick={descargar}>
            <DownloadIcon fontSize="small" />
          </Boton>
          {incrustado.alAmpliar && (
            <Boton titulo="Abrir en el visor completo" onClick={() => incrustado.alAmpliar?.(enLibro)}>
              <OpenInFullIcon fontSize="small" />
            </Boton>
          )}
          {estrecho && (
            <Boton titulo="Más opciones" onClick={(e) => setMenuMas(e.currentTarget)} disabled={!listo}>
              <MoreVertIcon fontSize="small" />
            </Boton>
          )}
          {incrustado.final}
        </Box>
      ) : (
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 0.5,
          px: { xs: 0.5, md: 1 },
          minHeight: 52,
          bgcolor: PALETA.superficie,
          borderBottom: `1px solid ${PALETA.borde}`,
          flexShrink: 0,
        }}
      >
        {celular ? (
          <Boton titulo="Cerrar (Esc)" onClick={alCerrar}>
            <CloseIcon />
          </Boton>
        ) : (
          estado.fase === 'pdf' &&
          total > 1 && (
            <Boton titulo={conMiniaturas ? 'Ocultar miniaturas' : 'Mostrar miniaturas'} onClick={() => setConMiniaturas((v) => !v)} activo={conMiniaturas}>
              <ViewSidebarOutlinedIcon fontSize="small" sx={{ transform: 'scaleX(-1)' }} />
            </Boton>
          )
        )}
        <IconoTipo sx={{ color: PALETA.guinda, fontSize: 22, ml: 0.5, display: { xs: 'none', sm: 'block' } }} />
        <Typography
          variant="subtitle2"
          title={nombre}
          sx={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 600, color: PALETA.texto, ml: 0.5 }}
        >
          {nombre || 'Documento'}
        </Typography>

        {!celular && (
          <>
            {navegacion}
            {separador}
            {puedeLibro && botonLibro}
            {controlesZoom}
            <Boton titulo="Ajustar al ancho" onClick={() => setModo('ancho')} disabled={!listo} activo={modo === 'ancho'}>
              <WidthFullIcon fontSize="small" />
            </Boton>
            <Boton titulo="Página completa" onClick={() => setModo('pagina')} disabled={!listo} activo={modo === 'pagina'}>
              <FitScreenIcon fontSize="small" />
            </Boton>
            {separador}
            <Boton titulo="Girar" onClick={rotar} disabled={!listo}>
              <RotateRightIcon fontSize="small" />
            </Boton>
            {estado.fase === 'pdf' && (
              <Boton titulo="Buscar (Ctrl+F)" onClick={() => (buscando ? cerrarBusqueda() : abrirBusqueda())} activo={buscando}>
                <SearchIcon fontSize="small" />
              </Boton>
            )}
            <Boton titulo="Imprimir" onClick={imprimirArchivo} disabled={!listo}>
              <PrintIcon fontSize="small" />
            </Boton>
            <Boton titulo="Descargar" onClick={descargar}>
              <DownloadIcon fontSize="small" />
            </Boton>
            {separador}
            <Boton titulo="Cerrar (Esc)" onClick={alCerrar}>
              <CloseIcon />
            </Boton>
          </>
        )}
        {celular && (
          <>
            {puedeLibro && botonLibro}
            {estado.fase === 'pdf' && (
              <Boton titulo="Buscar" onClick={() => (buscando ? cerrarBusqueda() : abrirBusqueda())} activo={buscando}>
                <SearchIcon fontSize="small" />
              </Boton>
            )}
            <Boton titulo="Descargar" onClick={descargar}>
              <DownloadIcon fontSize="small" />
            </Boton>
            <Boton titulo="Más opciones" onClick={(e) => setMenuMas(e.currentTarget)} disabled={!listo}>
              <MoreVertIcon fontSize="small" />
            </Boton>
          </>
        )}
      </Box>
      )}

      {/* Barra de búsqueda */}
      {buscando && estado.fase === 'pdf' && (
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 0.5,
            px: { xs: 1, md: 1.5 },
            py: 0.5,
            bgcolor: PALETA.superficieTenue,
            borderBottom: `1px solid ${PALETA.borde}`,
            flexShrink: 0,
          }}
        >
          <SearchIcon fontSize="small" sx={{ color: PALETA.textoTenue }} />
          <InputBase
            inputRef={campoBusqueda}
            autoFocus
            value={consulta}
            placeholder="Buscar en el documento"
            onChange={(e) => setConsulta(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                if (consulta === buscada && hallazgos.length) saltarHallazgo(e.shiftKey ? -1 : 1)
                else void buscar(consulta)
              } else if (e.key === 'Escape') {
                e.stopPropagation()
                cerrarBusqueda()
              }
            }}
            inputProps={{ 'aria-label': 'Buscar en el documento' }}
            sx={{ flex: 1, maxWidth: 420, fontSize: 14 }}
          />
          <Typography variant="caption" sx={{ color: PALETA.textoTenue, whiteSpace: 'nowrap' }} aria-live="polite">
            {trabajando
              ? 'Buscando…'
              : buscada && consulta === buscada
                ? hallazgos.length
                  ? `Hoja ${hallazgos[indiceHallazgo]?.pagina} · ${indiceHallazgo + 1} de ${hallazgos.length} hojas (${totalCoincidencias})`
                  : 'Sin resultados'
                : ''}
          </Typography>
          <Boton titulo="Anterior (Mayús+Intro)" onClick={() => saltarHallazgo(-1)} disabled={hallazgos.length < 2}>
            <KeyboardArrowUpIcon fontSize="small" />
          </Boton>
          <Boton titulo="Siguiente (Intro)" onClick={() => (consulta === buscada ? saltarHallazgo(1) : void buscar(consulta))} disabled={!consulta.trim()}>
            <KeyboardArrowDownIcon fontSize="small" />
          </Boton>
          <Boton titulo="Cerrar la búsqueda" onClick={cerrarBusqueda}>
            <CloseIcon fontSize="small" />
          </Boton>
        </Box>
      )}

      {/* Cuerpo: miniaturas + hojas */}
      <Box sx={{ flex: 1, minHeight: 0, display: 'flex' }}>
        {verMiniaturas && (
          <Box
            ref={setPanel}
            component="nav"
            aria-label="Miniaturas"
            sx={{
              width: ANCHO_MINIATURA + 36,
              flexShrink: 0,
              overflowY: 'auto',
              py: 1,
              px: 0.5,
              bgcolor: PALETA.fondo,
              borderRight: `1px solid ${PALETA.bordeFuerte}`,
            }}
          >
            {pdfjs &&
              paginas.map((p, i) => (
                <Miniatura key={i} pagina={p} numero={i + 1} medida={medidas[i]} giro={giro} activa={pagina === i + 1} raiz={panel} alElegir={irA} />
              ))}
          </Box>
        )}

        <Box sx={{ flex: 1, minWidth: 0, position: 'relative', display: 'flex' }}>
        <Box
          ref={setRaiz}
          onScroll={alDesplazar}
          onClick={tocar}
          tabIndex={-1}
          sx={{ flex: 1, minWidth: 0, overflow: 'auto', position: 'relative', outline: 'none', touchAction: enLibro && modo !== 'libre' ? 'pan-y' : 'pan-x pan-y', overscrollBehavior: 'contain' }}
        >
          {estado.fase === 'cargando' && (
            <Box sx={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1.5, color: PALETA.textoSecundario }}>
              <CircularProgress size={22} />
              <Typography variant="body2">Abriendo…</Typography>
            </Box>
          )}
          {estado.fase === 'error' && (
            <Box sx={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 1.5, p: 3, textAlign: 'center' }}>
              <PictureAsPdfOutlinedIcon sx={{ fontSize: 48, color: PALETA.guinda, opacity: 0.8 }} />
              <Typography variant="body2" sx={{ color: PALETA.textoSecundario }}>{estado.texto}</Typography>
              <Button variant="outlined" startIcon={<DownloadIcon />} onClick={descargar}>Descargar</Button>
            </Box>
          )}
          {estado.fase === 'pdf' && pdfjs && (enLibro ? (
            // `clip`: la hoja que gira sale un poco de su sitio y no debe sacar barras de desplazamiento.
            <Box sx={{ width: 'max-content', minWidth: '100%', height: 'max-content', minHeight: '100%', display: 'flex', boxSizing: 'border-box', overflow: 'clip', py: `${MARGEN_LIBRO}px`, px: `${ladoLibro}px` }}>
              {/* Con el zoom puesto a mano no se montan las de los lados: ampliadas, cada una pesa decenas de MB. */}
              <LibroPdf key={doble ? 'dos' : 'una'} lista={listaPliegos} destino={pliego} doble={doble} hoja={hojaLibro} zoom={zoom} vecinos={modo !== 'libre'} dibujar={hojaDe} />
            </Box>
          ) : (
            <Box sx={{ width: 'max-content', minWidth: '100%', p: `${MARGEN}px`, pb: `${MARGEN - SEPARACION + 4}px` }}>
              {paginas.map((_, i) => hojaDe(i + 1))}
            </Box>
          ))}
          {estado.fase === 'imagen' && medidas[0] && (
            <Box sx={{ width: 'max-content', minWidth: '100%', p: `${MARGEN}px` }}>
              <Box sx={{ position: 'relative', mx: 'auto', width: girada[0].ancho * zoom, height: girada[0].alto * zoom, boxShadow: PALETA.sombra }}>
                <Box
                  component="img"
                  src={url}
                  alt={nombre}
                  draggable={false}
                  sx={{
                    position: 'absolute',
                    left: '50%',
                    top: '50%',
                    width: medidas[0].ancho * zoom,
                    height: medidas[0].alto * zoom,
                    maxWidth: 'none',
                    transform: `translate(-50%, -50%) rotate(${giro}deg)`,
                    bgcolor: '#FFFFFF',
                  }}
                />
              </Box>
            </Box>
          )}
        </Box>
        {enLibro && !celular && ([-1, 1] as const).map((dir) => {
          const hay = dir < 0 ? hayAnterior : haySiguiente
          return (
            <IconButton key={dir} onClick={() => pasar(dir)} disabled={!hay} aria-label={dir < 0 ? 'Página anterior' : 'Página siguiente'}
              sx={{ position: 'absolute', top: '50%', transform: 'translateY(-50%)', [dir < 0 ? 'left' : 'right']: angosto ? 2 : 10, width: angosto ? 32 : 44, height: angosto ? 32 : 44, p: 0, zIndex: 3,
                color: PALETA.texto, bgcolor: PALETA.superficie, boxShadow: PALETA.sombra, '&:hover': { bgcolor: PALETA.superficieTenue }, '&.Mui-disabled': { visibility: 'hidden' } }}>
              {dir < 0 ? <NavigateBeforeIcon /> : <NavigateNextIcon />}
            </IconButton>
          )
        })}
        </Box>
      </Box>

      {/* Celular: hoja y zoom abajo, al alcance del pulgar */}
      {celular && listo && (
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 0.5,
            px: 0.5,
            py: 0.25,
            pb: 'calc(env(safe-area-inset-bottom, 0px) + 2px)',
            bgcolor: PALETA.superficie,
            borderTop: `1px solid ${PALETA.borde}`,
            flexShrink: 0,
          }}
        >
          {total > 1 ? navegacion : <span />}
          {controlesZoom}
        </Box>
      )}

      {/* La barra de acciones sobre lo seleccionado: encima de la selección en la computadora; abajo, a todo lo ancho, en
          el celular (el menú propio del sistema sale encima de la selección y no se pisan). */}
      {seleccion && lectura?.barraSeleccion && (
        <Box
          role="toolbar"
          aria-label="Acciones sobre lo seleccionado"
          ref={(el: HTMLDivElement | null) => { if (el && !celular && Math.abs(el.offsetWidth - anchoBarra) > 4) setAnchoBarra(el.offsetWidth) }}
          onMouseDown={(e) => e.preventDefault()}
          onPointerDown={() => { enBarra.current = true }}
          onPointerUp={() => { window.setTimeout(() => { enBarra.current = false }, 400) }}
          onPointerCancel={() => { enBarra.current = false }}
          sx={celular
            ? { position: 'fixed', left: 0, right: 0, bottom: 'calc(env(safe-area-inset-bottom, 0px) + 52px)', zIndex: (t) => t.zIndex.modal + 1,
                display: 'flex', gap: 0.5, alignItems: 'center', overflowX: 'auto', px: 1, py: 0.75, bgcolor: PALETA.superficie,
                borderTop: `1px solid ${PALETA.borde}`, boxShadow: PALETA.sombra }
            : { position: 'fixed', ...lugarDeLaBarra(seleccion.primera, seleccion.ultima, areaDelPdf(raiz, ventana), { ancho: anchoBarra, alto: 48 }), zIndex: (t) => t.zIndex.modal + 1,
                display: 'flex', gap: 0.5, alignItems: 'center', px: 0.75, py: 0.5, bgcolor: PALETA.superficie, borderRadius: 2,
                border: `1px solid ${PALETA.borde}`, boxShadow: PALETA.sombra }}
        >
          {lectura.barraSeleccion({ hoja: seleccion.hoja, texto: seleccion.texto, rects: seleccion.rects }, limpiarSeleccion)}
        </Box>
      )}

      {/* Menú del zoom */}
      <Menu anchorEl={menuZoom} open={!!menuZoom} onClose={() => setMenuZoom(null)}>
        {[0.5, 0.75, 1, 1.25, 1.5, 2, 3].map((z) => (
          <MenuItem
            key={z}
            dense
            selected={modo === 'libre' && Math.abs(zoom - z) < 0.001}
            onClick={() => {
              cambiarZoom(z)
              setMenuZoom(null)
            }}
          >
            {Math.round(z * 100)} %
          </MenuItem>
        ))}
        <Divider />
        <MenuItem dense selected={modo === 'ancho'} onClick={() => (setModo('ancho'), setMenuZoom(null))}>
          <ListItemIcon><WidthFullIcon fontSize="small" /></ListItemIcon>
          Ajustar al ancho
        </MenuItem>
        <MenuItem dense selected={modo === 'pagina'} onClick={() => (setModo('pagina'), setMenuZoom(null))}>
          <ListItemIcon><FitScreenIcon fontSize="small" /></ListItemIcon>
          Página completa
        </MenuItem>
      </Menu>

      {/* Celular: lo que no cabe en la barra */}
      <Menu anchorEl={menuMas} open={!!menuMas} onClose={() => setMenuMas(null)}>
        <MenuItem onClick={() => (setModo('ancho'), setMenuMas(null))} selected={modo === 'ancho'}>
          <ListItemIcon><WidthFullIcon fontSize="small" /></ListItemIcon>
          Ajustar al ancho
        </MenuItem>
        <MenuItem onClick={() => (setModo('pagina'), setMenuMas(null))} selected={modo === 'pagina'}>
          <ListItemIcon><FitScreenIcon fontSize="small" /></ListItemIcon>
          Página completa
        </MenuItem>
        <MenuItem onClick={() => (rotar(), setMenuMas(null))}>
          <ListItemIcon><RotateRightIcon fontSize="small" /></ListItemIcon>
          Girar
        </MenuItem>
        <MenuItem onClick={() => (imprimirArchivo(), setMenuMas(null))}>
          <ListItemIcon><PrintIcon fontSize="small" /></ListItemIcon>
          Imprimir
        </MenuItem>
      </Menu>
    </>
  )
}
