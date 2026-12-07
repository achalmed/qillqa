/**
 * Interacción común del MAPA DE RELACIONES (Edison 2026-10-06: «que ese mapa
 * sea muy funcional, dinámico, interactivo»): la tarjeta que aparece al pasar
 * el cursor sobre un nodo, el menú de acciones (clic derecho, o clic sobre el
 * nodo ya elegido) y la apertura de archivos. La usan el mapa completo
 * (paginas/Mapa.tsx) y la ventanita del mapa local (MapaLocal.tsx).
 *
 * Los archivos se piden por las rutas de siempre, que pasan por
 * `enviar_archivo` del backend: `/api/documentos/{id}/pdf` (el PDF del
 * documento), `/api/documentos/{id}/adjuntos/{adjunto}` (firmado, cargos,
 * adjuntos, archivos de respuestas), `/api/documentos/{id}/expediente` y
 * `/api/entradas/{id}/pdf` (el de un recibido, de la Mesa de Partes).
 *
 * VER SIN SALIR (2026-11-14, Edison: «que ver un documento sea rápido y no saque a la persona de donde está»): «Ver»
 * va primero en el menú y abre lo que el nodo tiene para mirar en una ventana tipo Zen, encima de donde se está: el
 * PDF de un oficio, de un recibido o de un archivo, en el visor completo; la ficha de una persona o de una institución,
 * en el vistazo del Directorio. «Abrir» sigue llevando a su módulo, para quien lo quiera.
 */
import { textoCorrespondencia, textoRespuesta } from '../../correspondencia'
import { Suspense, lazy, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import ListItemIcon from '@mui/material/ListItemIcon'
import ListItemText from '@mui/material/ListItemText'
import Divider from '@mui/material/Divider'
import Snackbar from '@mui/material/Snackbar'
import OpenInNewIcon from '@mui/icons-material/OpenInNew'
import PictureAsPdfOutlinedIcon from '@mui/icons-material/PictureAsPdfOutlined'
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined'
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined'
import BadgeOutlinedIcon from '@mui/icons-material/BadgeOutlined'
import CenterFocusStrongOutlinedIcon from '@mui/icons-material/CenterFocusStrongOutlined'
import HubOutlinedIcon from '@mui/icons-material/HubOutlined'
import PushPinOutlinedIcon from '@mui/icons-material/PushPinOutlined'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import { apiPdf, descargarArchivo } from '../../api'
import { fijado, type LIENZO, type Nodo, type TemaMapa } from './estilo'

// El visor completo (pdf.js) y el vistazo del Directorio, solo cuando se abren: no pesan en el mapa.
const VisorAvanzado = lazy(() => import('../VisorAvanzado'))
const VistazoDeFicha = lazy(() => import('../directorio/Vistazo').then((m) => ({ default: m.VistazoDeFicha })))

/** El id numérico de un documento del sistema (`doc:278` → 278). */
export const idDocumento = (n: Nodo): number | null =>
  n.tipo === 'documento' && /^doc:\d+$/.test(n.id) ? Number(n.id.slice(4)) : n.tipo === 'archivo' ? (n.documento ?? null) : null

/** El id numérico tras el prefijo de un nodo (`entrada:12` → 12, `persona:5` → 5, `inst:3` → 3). */
const idTras = (n: Nodo, prefijo: string): number | null =>
  n.id.startsWith(prefijo) && /^\d+$/.test(n.id.slice(prefijo.length)) ? Number(n.id.slice(prefijo.length)) : null

/** La URL del archivo que se descarga desde un nodo, si tiene uno: el de un archivo, el PDF de un documento o el de un
 *  recibido. */
export const urlArchivo = (n: Nodo): string | null => {
  if (n.tipo === 'archivo') return n.archivo ?? null
  const id = idDocumento(n)
  if (id !== null) return `/api/documentos/${id}/pdf`
  const recibido = n.tipo === 'entrada' ? idTras(n, 'entrada:') : null
  return recibido !== null ? `/api/entradas/${recibido}/pdf` : null
}

/** Lo que «Ver» muestra de un nodo sin salir de donde se está: su PDF (con la URL para verlo, que en un recibido es la
 *  copia sin acciones al abrirse, `?vista=1`) o su ficha del Directorio. */
export type VerNodo =
  | { tipo: 'pdf'; url: string; nombre: string; texto: string }
  | { tipo: 'ficha'; persona?: number; institucion?: number; texto: string }

export const verDe = (n: Nodo): VerNodo | null => {
  if (n.tipo === 'persona') {
    const id = idTras(n, 'persona:')
    return id !== null ? { tipo: 'ficha', persona: id, texto: 'Ver ficha' } : null
  }
  if (n.tipo === 'institucion') {
    const id = idTras(n, 'inst:')
    return id !== null ? { tipo: 'ficha', institucion: id, texto: 'Ver ficha' } : null
  }
  const url = urlArchivo(n)
  if (!url) return null
  if (n.tipo === 'archivo') return { tipo: 'pdf', url, nombre: n.nombre ?? '', texto: 'Ver' }
  return { tipo: 'pdf', url: n.tipo === 'entrada' ? `${url}?vista=1` : url, nombre: n.etiqueta, texto: 'Ver PDF' }
}

/** El nodo que se enfoca en el mapa completo: un archivo, por su documento. */
export const focoDe = (n: Nodo) => (n.tipo === 'archivo' && n.documento ? `doc:${n.documento}` : n.id)

const legible = (estado: string) => estado.replace(/_/g, ' ').toLowerCase()

/** Ver y descargar archivos, con el aviso de error al pie. Ver no abre otra pestaña (Edison 2026-10-26: «debe abrir en
 *  nuestro visor y no en una nueva ventana»): primero se le ofrece al visor del documento abierto (`qillqa:ver-archivo`,
 *  que lo cancela si el archivo es suyo); si no, se abre en el visor completo de Qillqa, que es una ventana tipo Zen
 *  encima de donde se está (2026-11-14). `verNodo` mira lo que el nodo tenga: su PDF o su ficha del Directorio. */
export function useArchivos() {
  const [error, setError] = useState('')
  const [visor, setVisor] = useState<{ url: string; nombre: string } | null>(null)
  const [ficha, setFicha] = useState<{ persona?: number; institucion?: number } | null>(null)
  const ver = useCallback(async (url: string, nombre = '') => {
    const pedido = new CustomEvent('qillqa:ver-archivo', { detail: { ruta: url }, cancelable: true })
    if (!window.dispatchEvent(pedido)) return
    try {
      setVisor({ url: await apiPdf(url), nombre: nombre || 'Documento' })
    } catch {
      setError('No se pudo abrir el archivo (¿todavía no tiene PDF?).')
    }
  }, [])
  const descargar = useCallback(async (url: string, nombre = '') => {
    try {
      await descargarArchivo(url, nombre)
    } catch {
      setError('No se pudo descargar el archivo.')
    }
  }, [])
  const cerrarVisor = useCallback(() => setVisor((v) => {
    if (v) URL.revokeObjectURL(v.url)
    return null
  }), [])
  const verNodo = useCallback((n: Nodo) => {
    const v = verDe(n)
    if (v?.tipo === 'pdf') void ver(v.url, v.nombre)
    else if (v?.tipo === 'ficha') setFicha({ persona: v.persona, institucion: v.institucion })
  }, [ver])
  const aviso = (
    <>
      <Snackbar
        open={error !== ''}
        autoHideDuration={4500}
        onClose={() => setError('')}
        message={error}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      />
      {visor && (
        <Suspense fallback={null}>
          <VisorAvanzado url={visor.url} nombre={visor.nombre} abierto alCerrar={cerrarVisor} />
        </Suspense>
      )}
      {ficha && (
        <Suspense fallback={null}>
          <VistazoDeFicha {...ficha} alCerrar={() => setFicha(null)} />
        </Suspense>
      )}
    </>
  )
  return { ver, verNodo, descargar, aviso }
}

/** Tarjeta flotante junto al nodo bajo el cursor: qué es, estado y fecha. */
export function TarjetaNodo({
  nodo,
  x,
  y,
  ancho,
  lienzo,
  formatoEstado = legible,
  pista,
}: {
  nodo: Nodo
  /** Posición del nodo en pantalla, relativa al lienzo. */
  x: number
  y: number
  /** Ancho del lienzo: la tarjeta se da la vuelta cerca del borde derecho. */
  ancho: number
  lienzo: (typeof LIENZO)[TemaMapa]
  formatoEstado?: (estado: string) => string
  pista?: string
}) {
  const anchoTarjeta = Math.min(260, ancho - 16)
  const izquierda = x + 14 + anchoTarjeta > ancho ? Math.max(8, x - 14 - anchoTarjeta) : x + 14
  const detalle = [nodo.institucion, nodo.fecha].filter(Boolean).join(' · ')
  return (
    <Box
      sx={{
        position: 'absolute', left: izquierda, top: Math.max(8, y - 10), width: anchoTarjeta, zIndex: 4,
        bgcolor: lienzo.panel, color: lienzo.texto, border: '1px solid', borderColor: lienzo.borde, borderRadius: 1.5,
        px: 1.25, py: 0.75, pointerEvents: 'none', boxShadow: lienzo.sombra,
        backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)',
      }}
    >
      <Typography sx={{ fontSize: 11, letterSpacing: 0.5, textTransform: 'uppercase', color: lienzo.tenue, fontWeight: 600 }} noWrap>
        {nodo.subtipo}
        {nodo.estado ? ` · ${formatoEstado(nodo.estado)}` : ''}
      </Typography>
      <Typography sx={{ fontSize: 13, fontWeight: 600, lineHeight: 1.3 }}>{nodo.etiqueta}</Typography>
      {nodo.titulo && nodo.titulo !== nodo.etiqueta && (
        <Typography sx={{ fontSize: 12, opacity: 0.8, lineHeight: 1.35, display: '-webkit-box', WebkitLineClamp: nodo.tipo === 'libro' || nodo.tipo === 'norma' ? 5 : 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
          {nodo.titulo}
        </Typography>
      )}
      {detalle && <Typography sx={{ fontSize: 11, color: lienzo.tenue, mt: 0.25 }}>{detalle}</Typography>}
      {(nodo.correspondencia || nodo.respuesta) && (
        <Typography sx={{ fontSize: 11, color: lienzo.tenue, mt: 0.25 }}>
          {textoCorrespondencia(nodo.correspondencia) || textoRespuesta(nodo.respuesta)}
        </Typography>
      )}
      {nodo.pendiente && <Typography sx={{ fontSize: 11, color: lienzo.tenue, mt: 0.25 }}>Citado en el texto · se relaciona al guardar</Typography>}
      {fijado(nodo) && <Typography sx={{ fontSize: 11, color: lienzo.tenue, mt: 0.25 }}>Fijado · doble clic para soltarlo</Typography>}
      {pista && <Typography sx={{ fontSize: 11, color: lienzo.tenue, mt: 0.25 }}>{pista}</Typography>}
    </Box>
  )
}

export type MenuAbierto = { nodo: Nodo; x: number; y: number } | null

/**
 * Menú de acciones de un nodo, en la posición del puntero (`clientX/Y`):
 * abrir su página, ver o descargar su PDF o archivo, ir al documento de un
 * archivo, enfocarlo, verlo en el mapa completo y soltarlo si está fijado.
 */
export function MenuNodo({
  menu,
  cerrar,
  navegar,
  verNodo,
  descargar,
  alEnfocar,
  enMapaCompleto,
  alSoltar,
}: {
  menu: MenuAbierto
  cerrar: () => void
  navegar: (ruta: string) => void
  /** «Ver» lo que el nodo tenga (su PDF o su ficha) en una ventana encima (`useArchivos().verNodo`). */
  verNodo: (n: Nodo) => void
  descargar: (url: string, nombre?: string) => void
  /** Enfocar aquí, dentro del mismo mapa; sin él, no se ofrece. */
  alEnfocar?: (n: Nodo) => void
  /** Si ya se está en el mapa completo (no se ofrece «Ver en el mapa completo»). */
  enMapaCompleto?: boolean
  alSoltar: (n: Nodo) => void
}) {
  const n = menu?.nodo
  const items: { t: string; i: ReactNode; f: () => void; separar?: boolean }[] = []
  if (n) {
    const url = urlArchivo(n)
    const doc = idDocumento(n)
    const v = verDe(n)
    if (n.tipo === 'archivo') {
      if (v) items.push({ t: v.texto, i: <PictureAsPdfOutlinedIcon fontSize="small" />, f: () => verNodo(n) })
      if (url) items.push({ t: 'Descargar', i: <DownloadOutlinedIcon fontSize="small" />, f: () => descargar(url, n.nombre ?? '') })
      if (doc !== null) items.push({ t: 'Ir a su documento', i: <DescriptionOutlinedIcon fontSize="small" />, f: () => navegar(`/documentos/${doc}`) })
    } else if (n.tipo === 'norma' || n.tipo === 'libro') {
      // Citas (2026-10-06): la norma se abre en su fuente oficial si se conoce; del libro
      // se copia la referencia APA (la tarjeta ya la muestra entera).
      if (n.url) items.push({ t: 'Abrir la norma', i: <OpenInNewIcon fontSize="small" />, f: () => window.open(n.url, '_blank', 'noopener') })
      const cita = n.cita || n.titulo
      if (cita) items.push({ t: n.tipo === 'libro' ? 'Copiar la referencia APA' : 'Copiar la cita', i: <ContentCopyIcon fontSize="small" />, f: () => void navigator.clipboard?.writeText(cita) })
    } else {
      // «Ver» primero, encima de donde se está (2026-11-14); «Abrir» lleva a su módulo. «Abrir» el documento en que ya
      // se está no lleva a ninguna parte (y dejaba la pantalla como congelada).
      if (v) items.push({ t: v.texto, i: v.tipo === 'pdf' ? <PictureAsPdfOutlinedIcon fontSize="small" /> : <BadgeOutlinedIcon fontSize="small" />, f: () => verNodo(n) })
      if (n.ruta && n.ruta !== window.location.pathname) items.push({ t: 'Abrir', i: <OpenInNewIcon fontSize="small" />, f: () => navegar(n.ruta!) })
      if (url) items.push({ t: 'Descargar PDF', i: <DownloadOutlinedIcon fontSize="small" />, f: () => descargar(url) })
    }
    if (alEnfocar && n.tipo !== 'archivo')
      items.push({ t: 'Enfocar aquí', i: <CenterFocusStrongOutlinedIcon fontSize="small" />, f: () => alEnfocar(n), separar: true })
    if (!enMapaCompleto)
      items.push({ t: 'Ver en el mapa completo', i: <HubOutlinedIcon fontSize="small" />, f: () => navegar(`/mapa?foco=${encodeURIComponent(focoDe(n))}`), separar: !alEnfocar })
    if (fijado(n)) items.push({ t: 'Soltar (que vuelva a acomodarse)', i: <PushPinOutlinedIcon fontSize="small" />, f: () => alSoltar(n), separar: true })
  }
  return (
    <Menu
      open={menu !== null}
      onClose={cerrar}
      anchorReference="anchorPosition"
      anchorPosition={menu ? { top: menu.y, left: menu.x } : undefined}
      onContextMenu={(e) => {
        e.preventDefault()
        cerrar()
      }}
      PaperProps={{ sx: { minWidth: 220 } }}
    >
      {n && (
        <Box sx={{ px: 2, pt: 0.5, pb: 1, maxWidth: 300 }}>
          <Typography sx={{ fontSize: 11, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: 600 }} noWrap>{n.subtipo}</Typography>
          <Typography sx={{ fontSize: 14, fontWeight: 600 }} noWrap>{n.etiqueta}</Typography>
        </Box>
      )}
      {items.flatMap((it) => [
        ...(it.separar ? [<Divider key={`${it.t}-div`} />] : []),
        <MenuItem
          key={it.t}
          dense
          onClick={() => {
            cerrar()
            it.f()
          }}
        >
          <ListItemIcon>{it.i}</ListItemIcon>
          <ListItemText primaryTypographyProps={{ fontSize: 14 }}>{it.t}</ListItemText>
        </MenuItem>,
      ])}
    </Menu>
  )
}

/**
 * Clic sobre un nodo, sin confundirlo con un arrastre ni con un doble clic:
 * el clic que cierra un arrastre no cuenta, y sobre un nodo FIJADO se espera
 * un instante por si es un doble clic (que lo suelta) antes de actuar.
 */
export function useClicNodo(activar: (n: Nodo, e: MouseEvent) => void, soltarNodo: (n: Nodo) => void) {
  const ultimoArrastre = useRef(0)
  const pendiente = useRef<{ id: string; espera: number } | null>(null)
  useEffect(() => () => window.clearTimeout(pendiente.current?.espera), [])
  const alClic = (n: Nodo, e: MouseEvent) => {
    if (Date.now() - ultimoArrastre.current < 250) return
    if (!fijado(n)) {
      activar(n, e)
      return
    }
    if (pendiente.current?.id === n.id) {
      window.clearTimeout(pendiente.current.espera)
      pendiente.current = null
      soltarNodo(n)
      return
    }
    window.clearTimeout(pendiente.current?.espera)
    const espera = window.setTimeout(() => {
      pendiente.current = null
      activar(n, e)
    }, 280)
    pendiente.current = { id: n.id, espera }
  }
  const marcarArrastre = () => {
    ultimoArrastre.current = Date.now()
  }
  return { alClic, marcarArrastre }
}
