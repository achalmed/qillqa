// Las cuentas del gesto de tirar hacia abajo para actualizar (2026-12-21, componentes/TirarParaActualizar.tsx), aparte
// para poder probarlas sin el navegador.

/** Cuánto hay que tirar (en px ya amortiguados) para que al soltar se actualice. */
export const UMBRAL = 72
const TOPE = 120
/** El dedo recorre más que el círculo: se siente elástico. */
const AMORTIGUA = 0.5

/** La distancia que se muestra para lo que recorrió el dedo. */
export const distanciaPara = (dedo: number): number => Math.max(0, Math.min(TOPE, dedo * AMORTIGUA))

/** Un gesto que empieza de lado (pestañas, carrusel) o hacia arriba no es para esto. */
export const esParaOtro = (dx: number, dy: number): boolean => Math.abs(dx) > Math.abs(dy) || dy < 0
