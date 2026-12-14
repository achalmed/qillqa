/**
 * UNA PANTALLA DE QILLQA DENTRO DE OTRA (2026-11-29; Edison: «no solo quiero botones, quiero la herramienta
 * funcionando; debe trabajar sin estar saliendo a otros lugares»).
 *
 * El banco del Taller abre aquí la herramienta de cada paso: el explorador, la colección, el documento con su editor,
 * los cuadros del Observatorio. Es la MISMA pantalla de siempre, no una copia: se toma de la lista de pantallas de los
 * módulos (`PANTALLAS_WEB`) y se monta con un historial propio, en memoria. Por eso:
 *   · lo que se navegue dentro (abrir una norma desde el explorador, pasar de una vista a otra) se queda dentro;
 *   · la dirección del navegador no cambia: el usuario sigue en el Taller, con su camino a la vista;
 *   · el marco de la pantalla embebida no pinta barra ni menú (`Embebido`), solo su título y sus acciones.
 *
 * Cómo: react-router no deja un enrutador dentro de otro, salvo que se le oculte el de fuera. Se vacían sus tres
 * contextos y dentro se monta un `MemoryRouter`. «Abrir en grande» usa el navegar de fuera, tomado antes de vaciarlos.
 *
 * Sus opciones (atrás, abrir en grande) flotan en una esquina de la herramienta; con `acciones` se mudan a donde diga
 * quien la monta: la ventana del Taller las sube a su barra de arriba, junto a cerrar (2026-11-30, Edison: «ese tipo
 * de opciones debe ir arriba»).
 *
 * «Abrir al lado» (2026-12-13) lleva la herramienta al otro panel de la vista dividida (entrePaneles.ts): el
 * Observatorio o el buscador quedan a la vista mientras en el Taller se abre otra herramienta. Solo donde cabe una
 * división; quien la monta oye el mismo pedido (`qillqa:abrir-al-lado`) para recordar dónde estaba.
 */
import { Suspense } from 'react'
import { createPortal } from 'react-dom'
import {
  MemoryRouter, Route, Routes, useLocation, useNavigate,
  UNSAFE_LocationContext as ContextoLugar, UNSAFE_NavigationContext as ContextoNavegar, UNSAFE_RouteContext as ContextoRuta,
} from 'react-router'
import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import LinearProgress from '@mui/material/LinearProgress'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import ArrowBackOutlinedIcon from '@mui/icons-material/ArrowBackOutlined'
import OpenInFullOutlinedIcon from '@mui/icons-material/OpenInFullOutlined'
import VerticalSplitOutlinedIcon from '@mui/icons-material/VerticalSplitOutlined'
import { PANTALLAS_WEB } from '../App'
import { ANCHO_MINIMO, enPanel } from '../division'
import { Embebido } from '../embebido'
import { moduloActivo } from '../modulos'
import type { IdModulo } from '../navegacion'
import { PALETA } from '../paleta'
import LimitePantalla from './LimitePantalla'

const SIN_RUTA = { outlet: null, matches: [], isDataRoute: false }

export default function PantallaEmbebida({ ruta, alto, acciones }: { ruta: string
  /** Cuánto ocupa de alto: una medida, o una por tamaño de pantalla ({ xs, md }), como cualquier `sx` de MUI. */
  alto?: number | string | Record<string, number | string>
  /** Dónde pintar sus opciones. Sin esto, flotan en la esquina de la herramienta. */
  acciones?: HTMLElement | null }) {
  const navegarFuera = useNavigate()
  return (
    <Box data-embebida sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2.5, overflow: 'hidden', bgcolor: 'background.default',
      display: 'flex', flexDirection: 'column', height: alto ?? { xs: '72dvh', md: 'min(78dvh, 860px)' }, minHeight: 320, position: 'relative',
      // La navegación de sección de la pantalla de origen (sus hermanas) no pinta nada aquí: se está en una herramienta.
      '& [data-nav-seccion]': { display: 'none' } }}>
      <ContextoLugar.Provider value={null as never}>
        <ContextoNavegar.Provider value={null as never}>
          <ContextoRuta.Provider value={SIN_RUTA as never}>
            <MemoryRouter key={ruta} initialEntries={[ruta]}>
              <Dentro inicio={ruta} alAbrirEnGrande={(r) => navegarFuera(r)} acciones={acciones ?? null} />
            </MemoryRouter>
          </ContextoRuta.Provider>
        </ContextoNavegar.Provider>
      </ContextoLugar.Provider>
    </Box>
  )
}

function Dentro({ inicio, alAbrirEnGrande, acciones }: { inicio: string; alAbrirEnGrande: (ruta: string) => void; acciones: HTMLElement | null }) {
  const lugar = useLocation()
  const navegar = useNavigate()
  const aqui = lugar.pathname + lugar.search
  const movido = aqui !== inicio
  const cabeAlLado = enPanel() || window.innerWidth >= ANCHO_MINIMO
  // Al lado va la pantalla de siempre, no su versión «dentro del Taller» (`taller=1` le quita lo que el camino ya dice).
  const paraAlLado = () => {
    const [camino, consulta = ''] = aqui.split('?')
    const q = new URLSearchParams(consulta)
    q.delete('taller')
    return q.size ? `${camino}?${q}` : camino
  }
  // Sin barra de dirección: es una herramienta, no un navegador. «Atrás» aparece solo si se entró a algo dentro.
  const opciones = (
    <>
      {movido && (
        <Tooltip title="Volver a donde abrió la herramienta">
          <IconButton size="small" aria-label="Atrás" onClick={() => navegar(-1)}><ArrowBackOutlinedIcon sx={{ fontSize: 16 }} /></IconButton>
        </Tooltip>)}
      {cabeAlLado && (
        <Tooltip title="Abrir al lado, en la vista dividida">
          <IconButton size="small" aria-label="Abrir al lado"
            onClick={() => window.dispatchEvent(new CustomEvent('qillqa:abrir-al-lado', { detail: { ruta: paraAlLado() } }))}>
            <VerticalSplitOutlinedIcon sx={{ fontSize: 16 }} /></IconButton>
        </Tooltip>)}
      <Tooltip title="Abrir en toda la pantalla">
        <IconButton size="small" aria-label="Abrir en grande" onClick={() => alAbrirEnGrande(aqui)}><OpenInFullOutlinedIcon sx={{ fontSize: 15 }} /></IconButton>
      </Tooltip>
    </>
  )
  return (
    <Embebido.Provider value={{ ruta: aqui, acciones }}>
      {acciones ? createPortal(<Box sx={{ order: 2, display: 'flex', alignItems: 'center', gap: 0.25 }}>{opciones}</Box>, acciones) : (
        <Box sx={{ position: 'absolute', top: 6, right: 8, zIndex: 3, display: 'flex', gap: 0.25, bgcolor: 'background.paper',
          borderRadius: 999, border: '1px solid', borderColor: 'divider' }}>{opciones}</Box>)}
      <Box sx={{ flex: 1, minHeight: 0, overflow: 'auto', display: 'flex', flexDirection: 'column' }}>
        <LimitePantalla ruta={aqui}>
          <Suspense fallback={<LinearProgress sx={{ height: 2 }} />}>
            <Routes>
              {PANTALLAS_WEB.map(({ modulo, ruta, Pantalla }) => (
                <Route key={ruta} path={ruta}
                  element={moduloActivo(modulo.id as IdModulo) ? <Pantalla /> : <NoAqui texto="Este módulo está apagado." />} />
              ))}
              <Route path="*" element={<NoAqui texto="Esta pantalla no se puede mostrar aquí dentro." />} />
            </Routes>
          </Suspense>
        </LimitePantalla>
      </Box>
    </Embebido.Provider>
  )
}

function NoAqui({ texto }: { texto: string }) {
  return <Typography sx={{ p: 2, fontSize: 13, color: PALETA.textoTenue }}>{texto} Use «Abrir en grande».</Typography>
}
