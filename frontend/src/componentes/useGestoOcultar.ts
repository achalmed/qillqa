/** El gesto de ocultar (src/gestoOcultar.ts) para un componente: sobrevive a que se vuelva a pintar a medio camino. */
import { useMemo, useRef } from 'react'
import { gestoOcultar } from '../gestoOcultar'

export function useGestoOcultar(alOcultar: () => void, opciones: { ejes?: 'x' | 'xy'; alTocar?: boolean } = {}) {
  const ultimo = useRef(alOcultar)
  ultimo.current = alOcultar
  const { ejes, alTocar } = opciones
  return useMemo(() => gestoOcultar({ alOcultar: () => ultimo.current(), ejes, alTocar }), [ejes, alTocar])
}
