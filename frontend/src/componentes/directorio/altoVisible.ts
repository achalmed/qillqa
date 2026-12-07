/**
 * La ficha pegajosa del Directorio mide lo que queda VISIBLE desde su borde de arriba (Edison 2026-11-14: «aquí abajo
 * hay más información, pero solo llego desplazando fuera de la tarjeta»).
 *
 * Antes medía `100vh - 24 px - marco`, el alto que tiene cuando ya está pegada arriba; pero mientras la página no ha
 * bajado, su borde de arriba está más abajo (bajo la búsqueda y los filtros) y la caja se salía de la ventana. Como la
 * ficha se desplaza por su cuenta (con `overscroll-behavior: contain`, de `Desplazable`), la rueda sobre ella llegaba a
 * su final sin pasar a la página, y lo último («Documentos», «Notas») quedaba debajo del borde de la ventana.
 *
 * Aquí el alto máximo se recalcula al desplazar y al cambiar el tamaño: lo que hay de su borde de arriba al de abajo
 * de la ventana, menos un margen. Va directo al estilo, sin volver a pintar React.
 */
import { useLayoutEffect, useState } from 'react'

/** El alto máximo (px) de una caja cuyo borde de arriba está en `arriba`, en una ventana de `ventana` px (puro). */
export function altoVisible(arriba: number, ventana: number, margen = 12, minimo = 240): number {
  return Math.max(minimo, Math.round(ventana - Math.max(0, arriba) - margen))
}

/** Devuelve la referencia (por función) que se pone en la caja pegajosa: así se engancha también cuando la caja aparece
 *  después (al cambiar de pestaña o de ancho). */
export function usarAltoVisible(activo = true): (el: HTMLElement | null) => void {
  const [el, setEl] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => {
    if (!el || !activo) return
    const medir = () => { el.style.maxHeight = `${altoVisible(el.getBoundingClientRect().top, window.innerHeight)}px` }
    medir()
    // En captura: la página puede desplazarse en la ventana o en una caja del marco.
    document.addEventListener('scroll', medir, { capture: true, passive: true })
    window.addEventListener('resize', medir)
    // Lo de arriba cambia de alto después de abrir (un aviso que llega, los filtros que se pliegan): la página crece.
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(medir)
    ro?.observe(document.body)
    return () => {
      ro?.disconnect()
      document.removeEventListener('scroll', medir, { capture: true })
      window.removeEventListener('resize', medir)
      el.style.maxHeight = ''
    }
  }, [el, activo])
  return setEl
}
