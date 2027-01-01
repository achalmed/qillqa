/**
 * EL LIBRO del visor completo: el pliego que se ve y la hoja que se voltea (2026-12-31). Las cuentas, en visorLibro.ts.
 *
 * No hay copias para la animación: las mismas hojas montadas (con su texto, sus marcas y sus enlaces) giran sobre el lomo. Al
 * avanzar, la derecha de lo que se ve gira hacia la izquierda y su reverso es la izquierda de lo que llega; al retroceder, al
 * revés. Las de los lados están montadas y ocultas, así la hoja que aparece ya está dibujada. Sin sonido. Con «reducir el
 * movimiento» en el aparato, cambia sin girar.
 */
import { useEffect, useState, type ReactNode } from 'react'
import Box from '@mui/material/Box'
import useMediaQuery from '@mui/material/useMediaQuery'
import { keyframes } from '@mui/material/styles'
import { PALETA } from '../paleta'
import { montadas, type Pliego } from './visorLibro'
import type { Medida } from './visorPdfjs'

const DURACION = 620
const giro = (de: number, a: number) =>
  keyframes`from { transform: perspective(2600px) rotateY(${de}deg); } to { transform: perspective(2600px) rotateY(${a}deg); }`
const SALE_DERECHA = giro(0, -180)
const ENTRA_IZQUIERDA = giro(180, 0)
const SALE_IZQUIERDA = giro(0, 180)
const ENTRA_DERECHA = giro(-180, 0)

export default function LibroPdf({ lista, destino, doble, hoja, zoom, vecinos, dibujar }: {
  lista: Pliego[]
  /** El pliego que se quiere ver. */
  destino: number
  doble: boolean
  /** El hueco de una hoja a zoom 1. */
  hoja: Medida
  zoom: number
  vecinos: boolean
  dibujar: (n: number) => ReactNode
}) {
  const quieto = useMediaQuery('(prefers-reduced-motion: reduce)')
  const [asentado, setAsentado] = useState(destino)
  const [pedido, setPedido] = useState(destino)
  // Otra hoja pedida a mitad de la vuelta: la que giraba se da por pasada y empieza la nueva.
  if (pedido !== destino) {
    setAsentado(pedido)
    setPedido(destino)
  }
  useEffect(() => {
    if (asentado === destino) return
    const t = window.setTimeout(() => setAsentado(destino), quieto ? 0 : DURACION)
    return () => window.clearTimeout(t)
  }, [asentado, destino, quieto])

  const visto = quieto ? destino : asentado
  const girando = visto !== destino
  const avanza = destino > visto
  const ancho = hoja.ancho * zoom
  const alto = hoja.alto * zoom
  const [izq, der] = lista[destino] ?? [null, null]
  // Sola (la portada, la última de un total par), la página va al centro y no a un lado del lomo.
  const corrido = !doble ? 0 : !izq ? -ancho / 2 : !der ? ancho / 2 : 0
  const quedan = lista.length - 1 - destino

  return (
    <Box sx={{ position: 'relative', flexShrink: 0, width: ancho * (doble ? 2 : 1), height: alto, m: 'auto',
      transform: `translateX(${corrido}px)`, transition: quieto ? 'none' : `transform ${DURACION}ms ease-in-out` }}>
      {montadas(lista, visto, destino, vecinos).map((n) => {
        const enVisto = lista[visto]?.includes(n) ?? false
        const enDestino = lista[destino]?.includes(n) ?? false
        const aLaIzquierda = doble && n % 2 === 0
        // La que gira: al avanzar, la derecha que se va y la izquierda que llega; al retroceder, las otras dos.
        const animacion = !girando || (enVisto && enDestino) ? ''
          : enVisto ? (aLaIzquierda ? (avanza ? '' : SALE_IZQUIERDA) : avanza ? SALE_DERECHA : '')
            : enDestino ? (aLaIzquierda ? (avanza ? ENTRA_IZQUIERDA : '') : avanza ? '' : ENTRA_DERECHA) : ''
        const lomo = aLaIzquierda ? 'to left' : 'to right'
        // El canto de las hojas que faltan, solo en la página de la derecha y mientras quede algo por leer.
        const canto = !girando && !aLaIzquierda && quedan > 0
          ? Array.from({ length: Math.min(3, quedan) }, (_, i) => `${2 * i + 1}px ${i}px 0 ${PALETA.bordeFuerte}, ${2 * i + 2}px ${i}px 0 #FFFFFF`).join(', ')
          : 'none'
        return (
          <Box key={n} aria-hidden={!enDestino}
            sx={{
              position: 'absolute', top: 0, left: doble && !aLaIzquierda ? ancho : 0, width: ancho, height: alto,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              // Una hoja menor que el hueco (una lámina apaisada) va sobre papel, no sobre el fondo.
              bgcolor: '#FFFFFF',
              // La hoja trae la separación de la tira; aquí la descentraría.
              '& > [data-hoja]': { m: 0, flexShrink: 0 },
              visibility: enVisto || enDestino ? 'visible' : 'hidden',
              zIndex: animacion ? 2 : 1,
              transformOrigin: aLaIzquierda ? 'right center' : 'left center',
              backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden',
              boxShadow: canto,
              animation: animacion ? `${animacion} ${DURACION}ms ease-in-out both` : 'none',
            }}>
            {dibujar(n)}
            {doble && (
              <Box aria-hidden sx={{ position: 'absolute', inset: 0, zIndex: 3, pointerEvents: 'none',
                background: `linear-gradient(${lomo}, rgba(0,0,0,${corrido ? .1 : .18}) 0, rgba(0,0,0,${corrido ? .03 : .06}) 2.5%, rgba(0,0,0,0) 8%)` }} />
            )}
          </Box>
        )
      })}
    </Box>
  )
}
