/**
 * Los tokens de diseño de Qillqa: las medidas que no se deciden pantalla por pantalla (2026-11-12, Edison:
 * «aplicar la ciencia del diseño y no hacer las cosas intuitivamente»). Cada lista sale de una disciplina; el
 * porqué y la fuente de cada una están en docs/plataforma/rediseno-macos.md §Tercera fase. El color vive en
 * paleta.ts; aquí, el tamaño de la letra, los pesos, los radios, el espacio, el tamaño de los objetivos y el
 * cálculo del contraste con que pruebas/diseno.test.ts comprueba las dos paletas.
 */

/** Escala tipográfica (px): seis pasos que el ojo distingue; 24 solo para un título grande. Nada a medio píxel. */
export const ESCALA = { mini: 11, pequeno: 12, nota: 13, base: 14, destacado: 16, titulo: 20, grande: 24 } as const
export const PASOS_ESCALA: readonly number[] = Object.values(ESCALA)

/** Pesos: leer, destacar y titular. */
export const PESO = { normal: 400, destacado: 600, titulo: 700 } as const

/** Radios (px): pequeño (campos, botones, menús), tarjeta y panel, y pastilla. */
export const RADIO = { pequeno: 6, control: 8, tarjeta: 10, pastilla: 999 } as const

/** Espacio: rejilla de 4 px. */
export const ESPACIO = [0, 4, 8, 12, 16, 24, 32] as const

/** Objetivos (Ley de Fitts; WCAG 2.5.8): mínimo de cualquier control y de la acción principal en el celular. */
export const OBJETIVO = { minimo: 24, tactil: 44 } as const

/** Contraste mínimo (WCAG 2.2): texto (1.4.3) y elemento gráfico que informa (1.4.11). */
export const CONTRASTE = { texto: 4.5, grafico: 3 } as const

/** El paso de la escala más cercano a un tamaño (empate hacia arriba, que se lee mejor). */
export function pasoMasCercano(px: number): number {
  return PASOS_ESCALA.reduce((mejor, paso) => {
    const d = Math.abs(paso - px), dm = Math.abs(mejor - px)
    return d < dm || (d === dm && paso > mejor) ? paso : mejor
  })
}

type RGB = [number, number, number]

/** `#RRGGBB` o `rgba(r, g, b, a)` → [r, g, b] y alfa. */
export function leerColor(color: string): { rgb: RGB; alfa: number } {
  const hex = color.match(/^#([0-9a-f]{6})$/i)
  if (hex) return { rgb: [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)) as RGB, alfa: 1 }
  const m = color.match(/rgba?\(([^)]+)\)/)
  if (!m) throw new Error(`color no reconocido: ${color}`)
  const [r, g, b, a] = m[1].split(',').map((x) => Number(x.trim()))
  return { rgb: [r, g, b], alfa: a ?? 1 }
}

/** Un color con alfa puesto sobre un fondo opaco. */
export function componer(color: string, fondo: string, alfa?: number): RGB {
  const c = leerColor(color), f = leerColor(fondo).rgb
  const a = alfa ?? c.alfa
  return c.rgb.map((v, i) => Math.round(v * a + f[i] * (1 - a))) as RGB
}

function luminancia([r, g, b]: RGB): number {
  const lin = (v: number) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

/** Razón de contraste WCAG entre dos colores opacos (1 a 21). */
export function contraste(a: RGB | string, b: RGB | string): number {
  const x = luminancia(typeof a === 'string' ? leerColor(a).rgb : a)
  const y = luminancia(typeof b === 'string' ? leerColor(b).rgb : b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
