/**
 * LA BARRA INFERIOR DEL CELULAR (2026-12-13, Edison: «una barra flotante con el botón de crear al centro»). Una cápsula
 * separada de los bordes, blanca con sombra suave (en oscuro, su superficie y un borde fino), con los destinos a los
 * lados y, al centro, el botón redondo de crear, relleno en tinta: la única acción rellena de la pantalla.
 *
 *   · El destino actual va en tinta sobre un velo que se desliza de un destino a otro; los demás, tenues.
 *   · Crear abre una hoja que sube desde abajo con lo que se puede crear y las secciones del módulo (lo que antes abría
 *     el botón flotante de la esquina, que en el celular ya no se pinta). Con una sola cosa, va directo.
 *   · Se esconde al bajar el desplazamiento y vuelve al subir; con el teclado en pantalla no se ve. Quien pide «reducir
 *     movimiento» la tiene siempre fija.
 *
 * La pinta el Marco, una vez para todos los módulos; lo que reserva al pie (`RESERVA_BARRA`) lo publica él en
 * `--qillqa-barra-inferior` para lo que flota fuera (avisos, el chat).
 */
import { useEffect, useLayoutEffect, useState } from 'react'
import Badge from '@mui/material/Badge'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import SwipeableDrawer from '@mui/material/SwipeableDrawer'
import Typography from '@mui/material/Typography'
import AddIcon from '@mui/icons-material/Add'
import CheckIcon from '@mui/icons-material/Check'
import type { SvgIconComponent } from '@mui/icons-material'
import { CURVA, DURA, entrada, sinMovimiento, usarPaleta } from '@qillqa/tiqsi'
import { ESCALA, PESO } from '../diseno'

/** Alto de la cápsula y su separación de los bordes (rejilla de 4 px). */
export const ALTO_BARRA = 60
export const MARGEN_BARRA = 12
/** Lo que el contenido deja libre al pie para llegar hasta el final sin quedar debajo: la cápsula, su margen y un aire. */
export const RESERVA_BARRA = ALTO_BARRA + MARGEN_BARRA + 12

const QUIETO = '@media (prefers-reduced-motion: reduce)'

export interface Destino {
  id: string
  etiqueta: string
  icono: SvgIconComponent
  alPulsar: () => void
  /** No leídos (el chat). */
  insignia?: number
  /** Un punto: lo que se mira está detrás de este destino («Más»). */
  punto?: boolean
}

export interface ElementoHoja {
  clave: string
  etiqueta: string
  linea?: string
  icono: SvgIconComponent
  actual?: boolean
  alPulsar: () => void
}
export interface GrupoHoja { titulo: string; elementos: ElementoHoja[] }

/** ¿Está el teclado en pantalla? La ventana visible se encoge (Android, iOS) o hay un campo de texto enfocado con el dedo. */
function useTeclado(): boolean {
  const [abierto, setAbierto] = useState(false)
  useEffect(() => {
    const tactil = window.matchMedia?.('(pointer: coarse)').matches
    const esCampo = (el: Element | null) => Boolean(el && (el as HTMLElement).matches?.('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button]):not([type=file]), textarea, [contenteditable=true], [contenteditable=""]'))
    const medir = () => {
      const vv = window.visualViewport
      const encogida = Boolean(vv && window.innerHeight - vv.height > 140)
      setAbierto(encogida || Boolean(tactil && esCampo(document.activeElement)))
    }
    // Al salir de un campo el foco pasa un instante por el cuerpo: se mira después.
    const luego = () => window.setTimeout(medir, 60)
    medir()
    window.visualViewport?.addEventListener('resize', medir)
    document.addEventListener('focusin', luego)
    document.addEventListener('focusout', luego)
    // Un campo que desaparece con el foco puesto (se cierra su ventana) no avisa que lo perdió: se vuelve a mirar.
    const repaso = window.setInterval(medir, 500)
    return () => {
      window.clearInterval(repaso)
      window.visualViewport?.removeEventListener('resize', medir)
      document.removeEventListener('focusin', luego)
      document.removeEventListener('focusout', luego)
    }
  }, [])
  return abierto
}

/** Se esconde al bajar y vuelve al subir, sea la página o una lista con su propio desplazamiento. */
function useEscondida(): boolean {
  const [escondida, setEscondida] = useState(false)
  useEffect(() => {
    if (sinMovimiento()) return
    const antes = new WeakMap<object, number>()
    let acumulado = 0
    const oir = (e: Event) => {
      const t = e.target
      const el = t === document || t === window ? document.scrollingElement : t as HTMLElement
      if (!el || !(el instanceof Element)) return
      // Lo que se desplaza dentro de una ventana, un menú o la propia hoja no es la pantalla.
      if (el.closest('.MuiModal-root, .MuiPopover-root, [role=dialog]')) return
      const y = Math.max(0, Math.min(el.scrollTop, el.scrollHeight - el.clientHeight))
      const previo = antes.get(el)
      antes.set(el, y)
      if (previo === undefined || y === previo) return
      const d = y - previo
      // El mismo sentido suma; al cambiar de sentido se empieza de nuevo: un temblor del dedo no la mueve.
      acumulado = Math.sign(d) === Math.sign(acumulado) ? acumulado + d : d
      if (y < 24) setEscondida(false)
      else if (acumulado > 24) setEscondida(true)
      else if (acumulado < -12) setEscondida(false)
    }
    document.addEventListener('scroll', oir, { capture: true, passive: true })
    return () => document.removeEventListener('scroll', oir, { capture: true })
  }, [])
  return escondida
}

// El velo del destino actual recuerda dónde estaba: cada pantalla monta su Marco, y así se desliza del destino de
// antes al de ahora en lugar de aparecer de golpe.
let columnaAnterior: number | null = null

function BotonDestino({ d, actual }: { d: Destino; actual: boolean }) {
  const Icono = d.icono
  return (
    <ButtonBase
      onClick={d.alPulsar}
      aria-current={actual ? 'page' : undefined}
      aria-label={d.insignia ? `${d.etiqueta}: ${d.insignia} sin leer` : d.etiqueta}
      sx={{
        position: 'relative', zIndex: 1, flexDirection: 'column', justifyContent: 'flex-start', minWidth: 0, height: '100%', pt: '9px', gap: '5px',
        borderRadius: `${ALTO_BARRA / 2}px`, color: actual ? 'text.primary' : 'text.secondary',
        transition: `color ${DURA.paso}ms, transform ${DURA.toque}ms`,
        '&:active': { transform: 'scale(.92)' },
        [QUIETO]: { transition: 'none', '&:active': { transform: 'none' } },
      }}
    >
      <Badge badgeContent={d.insignia || 0} variant={d.punto ? 'dot' : 'standard'} invisible={!d.insignia && !d.punto} color={d.punto ? 'primary' : 'warning'} max={99}
        sx={{ '& .MuiBadge-badge': { fontSize: ESCALA.mini, minWidth: d.punto ? undefined : 16, height: d.punto ? undefined : 16, px: d.punto ? undefined : '4px' } }}>
        <Icono sx={{ fontSize: 22, display: 'block' }} />
      </Badge>
      <Typography component="span" noWrap sx={{ fontSize: ESCALA.mini, lineHeight: '14px', fontWeight: actual ? PESO.destacado : PESO.normal, maxWidth: '100%', px: 0.25 }}>
        {d.etiqueta}
      </Typography>
    </ButtonBase>
  )
}

export default function BarraInferior({ izquierda, derecha, actual, alCrear, creando, rotuloCrear }: {
  /** Los destinos a cada lado del botón de crear. */
  izquierda: Destino[]
  derecha: Destino[]
  /** El `id` del destino donde se está. */
  actual: string
  alCrear: () => void
  /** La hoja de crear está abierta. */
  creando: boolean
  rotuloCrear: string
}) {
  const PALETA = usarPaleta()  // la de la página, o la oscura dentro de un Marco oscuro
  const teclado = useTeclado()
  const escondida = useEscondida()
  const columnas = izquierda.length + 1 + derecha.length
  const todos = [...izquierda, null, ...derecha]
  const columna = todos.findIndex((d) => d?.id === actual)
  const [velo, setVelo] = useState(columnaAnterior ?? columna)
  useLayoutEffect(() => {
    columnaAnterior = columna
    if (velo === columna) return
    const cuadro = requestAnimationFrame(() => setVelo(columna))
    return () => cancelAnimationFrame(cuadro)
  }, [columna, velo])
  const fuera = teclado || escondida
  const ANCHO_VELO = 52
  return (
    <Box
      component="nav"
      aria-label="Navegación principal"
      // Fuera de la vista no se enfoca ni se toca.
      {...(fuera ? { inert: '' as unknown as boolean, 'aria-hidden': true } : {})}
      sx={{
        position: 'fixed', left: 0, right: 0, bottom: `calc(${MARGEN_BARRA}px + env(safe-area-inset-bottom, 0px))`, zIndex: (t) => t.zIndex.appBar,
        display: 'flex', justifyContent: 'center', px: `${MARGEN_BARRA}px`, pointerEvents: 'none',
        transform: fuera ? `translateY(calc(100% + ${MARGEN_BARRA + 16}px + env(safe-area-inset-bottom, 0px)))` : 'none',
        // Con el teclado se va de inmediato (no debe cruzarse con el campo); al desplazar, se desliza.
        transition: teclado ? 'none' : `transform 260ms ${CURVA}`,
        [QUIETO]: { transition: 'none' },
      }}
    >
      <Box sx={{
        position: 'relative', pointerEvents: fuera ? 'none' : 'auto', width: '100%', maxWidth: 440, height: ALTO_BARRA,
        display: 'grid', gridTemplateColumns: `repeat(${columnas}, minmax(0, 1fr))`, alignItems: 'stretch', px: '6px',
        borderRadius: `${ALTO_BARRA / 2}px`, bgcolor: 'background.paper', boxShadow: PALETA.sombraFlotante,
        border: '1px solid', borderColor: (t) => (t.palette.mode === 'dark' ? 'divider' : 'transparent'),
      }}>
        {/* El velo del destino actual: una pastilla tenue detrás del ícono, que se desliza. */}
        <Box aria-hidden sx={{ position: 'absolute', left: '6px', right: '6px', top: '5px', height: 30, pointerEvents: 'none' }}>
          <Box sx={{
            position: 'absolute', top: 0, left: 0, width: `${100 / columnas}%`, height: '100%', display: 'flex', justifyContent: 'center',
            opacity: velo === -1 ? 0 : 1, transform: `translateX(${Math.max(velo, 0) * 100}%)`,
            transition: `transform 240ms ${CURVA}, opacity ${DURA.paso}ms`, [QUIETO]: { transition: 'none' },
          }}>
            <Box sx={{ width: ANCHO_VELO, height: '100%', borderRadius: '15px', bgcolor: 'action.selected' }} />
          </Box>
        </Box>
        {todos.map((d) => d
          ? <BotonDestino key={d.id} d={d} actual={d.id === actual} />
          : (
            <Box key="crear" sx={{ display: 'grid', placeItems: 'center' }}>
              <ButtonBase
                onClick={alCrear}
                aria-label={rotuloCrear}
                aria-haspopup="dialog"
                aria-expanded={creando}
                sx={{
                  width: 54, height: 54, borderRadius: '50%', mt: '-14px', bgcolor: PALETA.guinda, color: PALETA.sobrePrimario,
                  // Un anillo del color de la cápsula lo separa de ella; debajo, su propia sombra.
                  boxShadow: (t) => `0 0 0 4px ${t.palette.background.paper}, 0 6px 16px rgba(0, 0, 0, ${t.palette.mode === 'dark' ? 0.5 : 0.22})`,
                  transition: `transform ${DURA.toque}ms`, '&:active': { transform: 'scale(.92)' },
                  [QUIETO]: { transition: 'none', '&:active': { transform: 'none' } },
                }}
              >
                <AddIcon sx={{ fontSize: 28, transition: `transform ${DURA.paso}ms`, transform: creando ? 'rotate(45deg)' : 'none', [QUIETO]: { transition: 'none' } }} />
              </ButtonBase>
            </Box>
          ))}
      </Box>
    </Box>
  )
}

/** Ancho del riel de la tableta y lo que el contenido le deja a la izquierda. */
export const ANCHO_RIEL_TABLETA = 76
export const RESERVA_RIEL = ANCHO_RIEL_TABLETA + MARGEN_BARRA + 8

/**
 * EL RIEL DE LA TABLETA (2026-12-13, Edison: «sería bueno tener también para modo tableta y que esté a la izquierda, con
 * su propio diseño, no igual al del teléfono»). Los mismos destinos y el mismo crear, en una cápsula vertical pegada al
 * borde izquierdo, a media altura, donde cae el pulgar de quien sostiene la tableta. Crear va arriba, con aire, y debajo
 * los destinos; el actual, en tinta sobre su velo. No se esconde al desplazar: al costado no tapa lo que se lee.
 */
export function RielTableta({ izquierda, derecha, actual, alCrear, creando, rotuloCrear }: {
  izquierda: Destino[]; derecha: Destino[]; actual: string; alCrear: () => void; creando: boolean; rotuloCrear: string
}) {
  const PALETA = usarPaleta()
  return (
    <Box component="nav" aria-label="Navegación principal"
      sx={{ position: 'fixed', left: `calc(${MARGEN_BARRA}px + env(safe-area-inset-left, 0px))`, top: 0, bottom: 0, zIndex: (t) => t.zIndex.appBar,
        display: 'flex', alignItems: 'center', pointerEvents: 'none' }}>
      <Box sx={{ pointerEvents: 'auto', width: ANCHO_RIEL_TABLETA, display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: '2px', py: '10px', px: '6px',
        borderRadius: `${ANCHO_RIEL_TABLETA / 2}px`, bgcolor: 'background.paper', boxShadow: PALETA.sombraFlotante,
        border: '1px solid', borderColor: (t) => (t.palette.mode === 'dark' ? 'divider' : 'transparent'), maxHeight: 'calc(100dvh - 24px)', overflowY: 'auto' }}>
        <Box sx={{ display: 'grid', placeItems: 'center', pb: '10px' }}>
          <ButtonBase onClick={alCrear} aria-label={rotuloCrear} aria-haspopup="dialog" aria-expanded={creando}
            sx={{ width: 48, height: 48, borderRadius: '50%', bgcolor: PALETA.guinda, color: PALETA.sobrePrimario,
              boxShadow: (t) => `0 4px 12px rgba(0, 0, 0, ${t.palette.mode === 'dark' ? 0.5 : 0.2})`,
              transition: `transform ${DURA.toque}ms`, '&:active': { transform: 'scale(.92)' }, [QUIETO]: { transition: 'none', '&:active': { transform: 'none' } } }}>
            <AddIcon sx={{ fontSize: 26, transition: `transform ${DURA.paso}ms`, transform: creando ? 'rotate(45deg)' : 'none', [QUIETO]: { transition: 'none' } }} />
          </ButtonBase>
        </Box>
        {[...izquierda, ...derecha].map((d) => (
          <Box key={d.id} sx={{ height: 54, display: 'grid', borderRadius: '18px', bgcolor: d.id === actual ? 'action.selected' : 'transparent', transition: `background-color ${DURA.paso}ms`, [QUIETO]: { transition: 'none' } }}>
            <BotonDestino d={d} actual={d.id === actual} />
          </Box>
        ))}
      </Box>
    </Box>
  )
}

/** La hoja que sube desde abajo con lo que se puede crear y las secciones del módulo: una lista, cada cosa con su ícono
 *  y una línea. Se cierra al elegir, al tocar fuera o deslizándola hacia abajo. */
export function HojaCrear({ abierta, alCerrar, titulo, grupos }: { abierta: boolean; alCerrar: () => void; titulo: string; grupos: GrupoHoja[] }) {
  const quieto = sinMovimiento()
  let orden = 0
  return (
    <SwipeableDrawer
      anchor="bottom"
      open={abierta}
      onClose={alCerrar}
      onOpen={() => {}}
      disableSwipeToOpen
      disableDiscovery
      transitionDuration={quieto ? 0 : { enter: 280, exit: 200 }}
      PaperProps={{
        'aria-label': titulo,
        sx: {
          mx: 'auto', width: '100%', maxWidth: 520, maxHeight: '82dvh', borderRadius: '22px 22px 0 0', backgroundImage: 'none',
          pb: 'calc(12px + env(safe-area-inset-bottom, 0px))', display: 'flex', flexDirection: 'column',
        },
      }}
    >
      <Box aria-hidden sx={{ width: 36, height: 4, borderRadius: 2, bgcolor: 'action.disabled', opacity: 0.6, mx: 'auto', mt: 1, mb: 0.5, flexShrink: 0 }} />
      <Typography component="h2" sx={{ px: 2.5, pt: 0.75, pb: 0.5, fontSize: ESCALA.destacado, fontWeight: PESO.destacado, flexShrink: 0 }}>{titulo}</Typography>
      <Box sx={{ overflowY: 'auto', minHeight: 0, px: 1 }}>
        {grupos.filter((g) => g.elementos.length > 0).map((g) => (
          <Box key={g.titulo} component="section" aria-label={g.titulo} sx={{ pb: 0.5 }}>
            <Typography sx={{ px: 1.5, pt: 1.25, pb: 0.5, fontSize: ESCALA.mini, fontWeight: PESO.destacado, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: 0.6 }}>{g.titulo}</Typography>
            {g.elementos.map((e) => {
              const Icono = e.icono
              return (
                <ButtonBase
                  key={e.clave}
                  onClick={() => { alCerrar(); e.alPulsar() }}
                  aria-current={e.actual ? 'page' : undefined}
                  sx={{
                    display: 'flex', width: '100%', minHeight: 56, alignItems: 'center', justifyContent: 'flex-start', gap: 1.5, px: 1.5, py: 0.75, borderRadius: '14px', textAlign: 'left',
                    transition: `background-color ${DURA.toque}ms`, '&:active': { bgcolor: 'action.hover' }, '@media (hover: hover)': { '&:hover': { bgcolor: 'action.hover' } },
                    ...(abierta ? entrada(orden++) : {}),
                  }}
                >
                  <Box component="span" sx={{ width: 40, height: 40, borderRadius: '50%', display: 'grid', placeItems: 'center', flexShrink: 0, bgcolor: e.actual ? 'text.primary' : 'action.hover', color: e.actual ? 'background.paper' : 'text.primary', '& svg': { fontSize: 20 } }}>
                    <Icono />
                  </Box>
                  <Box component="span" sx={{ minWidth: 0, flex: 1 }}>
                    <Typography component="span" noWrap sx={{ display: 'block', fontSize: ESCALA.base, fontWeight: PESO.destacado, lineHeight: 1.35 }}>{e.etiqueta}</Typography>
                    {e.linea && <Typography component="span" noWrap sx={{ display: 'block', fontSize: ESCALA.pequeno, color: 'text.secondary', lineHeight: 1.35 }}>{e.linea}</Typography>}
                  </Box>
                  {e.actual && <CheckIcon sx={{ fontSize: 18, color: 'text.secondary', flexShrink: 0 }} />}
                </ButtonBase>
              )
            })}
          </Box>
        ))}
      </Box>
    </SwipeableDrawer>
  )
}
