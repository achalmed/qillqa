/**
 * LA LUZ DEL FONDO (2026-11-25; Edison: «toma el control… el color más bonito y elegante posible, sutil»). Una luz de cielo que cae
 * desde lo alto de la página y se desvanece antes del contenido, como la de una ventana: ilumina y no tiñe. El contenido queda
 * neutro y nítido; la barra de vidrio la refleja sola. Tres focos del mismo aire, el del medio más fuerte, para que no sea plana.
 * Por qué así: se probaron un aro, una filigrana, un halo, humo tras el mouse y un resplandor en el centro. Todo lo que cae detrás
 * del contenido se lee como mancha en claro, y lo que se mueve marea. Arriba, y quieta, es luz.
 * Once luces, «según la hora» (recorre el día como el cielo) o ninguna. Pura; pruebas en pruebas/fondo.test.ts.
 *
 * LOS SOBRIOS (2026-11-25; Edison: la luz «le quita seriedad… algo más profesional, institucional, sin ser muy colorido»). Cinco
 * fondos casi sin color y parejos en toda la página (lo que es parejo no se lee como mancha): Papel, Piedra, Acero, Medianoche y
 * Retícula.
 *
 * BRUMA (2026-12-13; Edison, con los paneles de ejemplo a la vista: «escoge el más adecuado de acuerdo a los modelos del video»). El
 * fondo del panel que inspiró el mosaico del Inicio: un gris neutro con franjas anchas de luz en diagonal, como la de una ventana
 * sobre una pared. Sin color y quieto; las fichas blancas y las de tinta se despegan de él.
 *
 * Se elige en ADMINISTRACIÓN → Fondo y lo guarda el servidor (servicios/fondo.py): para la cuenta de su dueño o para todos. EN
 * PRUEBA: mientras no se abra a todos, los demás ni lo ven ni saben que existe (sin mención en Novedades ni en el manual).
 */
export type Luz = 'rojo' | 'miel' | 'atardecer' | 'rosa' | 'lavanda' | 'noche' | 'azul' | 'laguna' | 'menta' | 'aurora' | 'perla'
export type Sobrio = 'papel' | 'piedra' | 'acero' | 'medianoche' | 'reticula' | 'bruma'
export type ColorFondo = Luz | Sobrio | 'hora' | 'ninguno'

/** Lo que se ofrece en Administración: los sobrios primero. «rojo» y «azul» son las claves de siempre de Alba y Cielo. */
export const GRUPOS: { titulo: string; texto: string; fondos: [ColorFondo, string, string][] }[] = [
  { titulo: 'Sobrios', texto: 'Casi sin color y parejos en toda la página.', fondos: [
    ['ninguno', 'Liso', 'El gris de siempre'], ['piedra', 'Piedra', 'Gris neutro con luz de lo alto'], ['acero', 'Acero', 'Gris azulado, frío y parejo'],
    ['medianoche', 'Medianoche', 'Azul marino apagado en lo alto'], ['papel', 'Papel', 'Hoja verjurada, apenas cálida'], ['reticula', 'Retícula', 'Puntos finos, como papel técnico'], ['bruma', 'Bruma', 'Gris con franjas de luz en diagonal'],
  ] },
  { titulo: 'De color', texto: 'Luz en lo alto de la página.', fondos: [
    ['hora', 'Según la hora', 'Recorre el día'], ['rojo', 'Alba', ''], ['miel', 'Miel', ''], ['atardecer', 'Atardecer', ''], ['rosa', 'Buganvilia', ''], ['lavanda', 'Lavanda', ''],
    ['noche', 'Noche', ''], ['azul', 'Cielo', ''], ['laguna', 'Laguna', ''], ['menta', 'Menta', ''], ['aurora', 'Aurora', ''], ['perla', 'Perla', ''],
  ] },
]
export const FONDOS: [ColorFondo, string][] = GRUPOS.flatMap((g) => g.fondos.map(([k, n]): [ColorFondo, string] => [k, n]))
export const nombreFondo = (c: ColorFondo): string => FONDOS.find(([k]) => k === c)?.[1] ?? ''

/** ¿Es la cuenta de quien lo prueba? La misma señal que da el servidor para el generador de prompts (`ve_generador_prompts`); al
 *  salir de la sesión se borra. Sin señal, no. */
export function esSuDueno(): boolean {
  try { return globalThis.localStorage?.getItem('qillqa_generador_prompts') === 'si' } catch { return false }
}

export const EVENTO_FONDO = 'qillqa:fondo'
/** El de fábrica, para quien lo prueba; para los demás, ninguno. */
export const DE_FABRICA: ColorFondo = 'piedra'
/** Lo último que dijo el servidor, para que la página abra ya con él; se borra al salir (`cerrarSesion`). */
const CLAVE = 'qillqa_fondo_vigente'

export const sanearFondo = (v: unknown): ColorFondo => (FONDOS.some(([k]) => k === v) ? (v as ColorFondo) : 'ninguno')

/** El fondo de esta cuenta. Sin respuesta del servidor todavía: el de fábrica a su dueño y ninguno a los demás. */
export function leerFondo(): ColorFondo {
  try {
    const g = globalThis.localStorage?.getItem(CLAVE)
    return g ? sanearFondo(g) : esSuDueno() ? DE_FABRICA : 'ninguno'
  } catch { return 'ninguno' }
}
export function ponerFondo(v: ColorFondo): void {
  if (leerFondo() === v) return
  try { localStorage.setItem(CLAVE, v) } catch { /* sin almacenamiento: vale para esta página */ }
  window.dispatchEvent(new CustomEvent(EVENTO_FONDO, { detail: v }))
}

/** Un foco: su color y fuerza, dónde está su centro (% del ancho; arriba, fuera de la pantalla) y hasta dónde llega. */
interface Foco { rgb: string; fuerza: number; x: number; ancho: number; alto: number }
type Modo = 'claro' | 'oscuro'

/** Dónde cae cada foco: el del medio, el de la derecha y el de la izquierda. */
const LUGAR: Record<Modo, [number, number, number][]> = {
  claro: [[50, 58, 46], [88, 44, 40], [10, 42, 38]],
  oscuro: [[50, 58, 52], [88, 44, 46], [10, 42, 42]],
}
type Tono = [rgb: string, fuerza: number]
const focos = (modo: Modo, tonos: [Tono, Tono, Tono]): Foco[] => tonos.map(([rgb, fuerza], i) => ({ rgb, fuerza, x: LUGAR[modo][i][0], ancho: LUGAR[modo][i][1], alto: LUGAR[modo][i][2] }))
const claro = (...t: [Tono, Tono, Tono]) => focos('claro', t)
const oscuro = (...t: [Tono, Tono, Tono]) => focos('oscuro', t)

/** En claro, tonos altos (uno oscuro y tenue se lee gris, como mancha); en oscuro, los mismos a media luz. */
export const LUCES: Record<Modo, Record<Luz, Foco[]>> = {
  claro: {
    rojo: claro(['255, 176, 176', 0.33], ['255, 196, 158', 0.21], ['244, 176, 222', 0.17]),
    miel: claro(['255, 206, 124', 0.35], ['255, 178, 132', 0.23], ['255, 220, 140', 0.22]),
    atardecer: claro(['255, 178, 138', 0.34], ['255, 160, 184', 0.21], ['214, 176, 255', 0.19]),
    rosa: claro(['255, 168, 206', 0.32], ['226, 176, 255', 0.21], ['255, 186, 182', 0.18]),
    lavanda: claro(['206, 184, 255', 0.32], ['255, 180, 226', 0.2], ['166, 192, 255', 0.18]),
    noche: claro(['172, 184, 255', 0.31], ['156, 186, 255', 0.2], ['200, 178, 255', 0.17]),
    azul: claro(['150, 196, 255', 0.34], ['178, 176, 255', 0.2], ['150, 224, 240', 0.18]),
    laguna: claro(['138, 218, 242', 0.34], ['150, 196, 255', 0.2], ['150, 234, 216', 0.18]),
    menta: claro(['156, 232, 204', 0.33], ['140, 222, 234', 0.2], ['200, 238, 176', 0.17]),
    aurora: claro(['146, 230, 214', 0.31], ['188, 174, 255', 0.25], ['150, 200, 255', 0.2]),
    perla: claro(['255, 184, 206', 0.3], ['172, 190, 255', 0.27], ['255, 216, 160', 0.27]),
  },
  oscuro: {
    rojo: oscuro(['190, 78, 88', 0.26], ['190, 110, 62', 0.17], ['150, 66, 126', 0.15]),
    miel: oscuro(['208, 114, 50', 0.25], ['200, 82, 62', 0.17], ['196, 100, 54', 0.14]),
    atardecer: oscuro(['200, 98, 60', 0.25], ['188, 66, 98', 0.18], ['110, 76, 182', 0.16]),
    rosa: oscuro(['190, 74, 134', 0.25], ['128, 78, 198', 0.17], ['180, 76, 86', 0.14]),
    lavanda: oscuro(['126, 92, 212', 0.28], ['178, 76, 152', 0.17], ['70, 104, 202', 0.15]),
    noche: oscuro(['68, 82, 196', 0.3], ['56, 100, 190', 0.2], ['98, 72, 184', 0.16]),
    azul: oscuro(['72, 122, 210', 0.3], ['104, 92, 200', 0.2], ['48, 140, 170', 0.15]),
    laguna: oscuro(['40, 138, 178', 0.28], ['64, 112, 208', 0.19], ['36, 150, 138', 0.15]),
    menta: oscuro(['44, 148, 118', 0.25], ['38, 138, 160', 0.17], ['92, 142, 66', 0.12]),
    aurora: oscuro(['36, 152, 138', 0.26], ['112, 84, 206', 0.22], ['52, 112, 206', 0.17]),
    perla: oscuro(['180, 92, 126', 0.23], ['78, 102, 206', 0.22], ['188, 108, 78', 0.17]),
  },
}

/**
 * SEGÚN LA HORA: el día como lo recorre el cielo (minuto del día → luz). Entre una y otra no hay salto: se mezclan minuto a minuto,
 * y la diferencia de un minuto al otro no se llega a ver. Nada se mueve.
 */
export const DIA: [minuto: number, luz: Luz][] = [
  [0, 'noche'], [4 * 60 + 45, 'noche'], [6 * 60, 'rojo'], [7 * 60 + 45, 'rojo'], [9 * 60 + 30, 'azul'], [12 * 60 + 30, 'laguna'], [14 * 60 + 30, 'azul'],
  [16 * 60 + 15, 'miel'], [17 * 60 + 45, 'atardecer'], [19 * 60, 'lavanda'], [20 * 60 + 30, 'noche'], [24 * 60, 'noche'],
]
export const minutoDe = (d: Date): number => d.getHours() * 60 + d.getMinutes()

type Lch = [L: number, C: number, h: number]
const aLineal = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const aSrgb = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)
/** De sRGB a OKLCH, con el tono en el arco [150, 510): así el paso de azul a durazno va por lila y rosa, no por gris ni por verde. */
export function aLch(rgb: string): Lch {
  const [r, g, b] = rgb.split(',').map((v) => aLineal(Number(v) / 255))
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  const h = (Math.atan2(B, A) * 180) / Math.PI
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(A, B), ((h - 150 + 720) % 360) + 150]
}
function deLch([L, C, h]: Lch): string {
  const A = C * Math.cos((h * Math.PI) / 180), B = C * Math.sin((h * Math.PI) / 180)
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
    .map((v) => (Math.min(1, Math.max(0, aSrgb(Math.max(0, v)))) * 255).toFixed(1)).join(', ')
}
const mezcla = (a: number, b: number, t: number) => a + (b - a) * t

/** Dónde está el día en ese minuto: entre qué luces y cuánto de la segunda (con entrada y salida suaves). */
function tramo(minuto: number): { de: Luz; a: Luz; t: number } {
  const i = Math.max(0, DIA.findIndex(([m], k) => minuto >= m && minuto < (DIA[k + 1]?.[0] ?? Infinity)))
  const [m0, de] = DIA[i], [m1, a] = DIA[Math.min(i + 1, DIA.length - 1)]
  const x = m1 > m0 ? (minuto - m0) / (m1 - m0) : 0
  return { de, a, t: x * x * (3 - 2 * x) }
}
/** La luz de ese minuto: cada foco, mezclado con el suyo de la luz que sigue. */
export function luzDeHora(minuto: number, modo: Modo): Foco[] {
  const { de, a, t } = tramo(minuto)
  return LUCES[modo][de].map((f, i) => {
    const g = LUCES[modo][a][i], p = aLch(f.rgb), q = aLch(g.rgb)
    return { ...f, rgb: de === a ? f.rgb : deLch([mezcla(p[0], q[0], t), mezcla(p[1], q[1], t), mezcla(p[2], q[2], t)]), fuerza: mezcla(f.fuerza, g.fuerza, t) }
  })
}
/** Qué luz manda ahora, para decirla en el menú. */
export const momento = (minuto: number): Luz => { const { de, a, t } = tramo(minuto); return t < 0.5 ? de : a }

/** Una caída suave, sin borde ni anillos: muchas paradas en curva de coseno. */
export function degradado({ rgb, fuerza, x, ancho, alto }: Foco, paradas = 14, muestra = false): string {
  const p = Array.from({ length: paradas + 1 }, (_, i) => {
    const t = i / paradas
    return `rgba(${rgb}, ${(fuerza * (0.5 + 0.5 * Math.cos(Math.PI * t))).toFixed(4)}) ${(t * 100).toFixed(1)}%`
  })
  const [w, h, y] = muestra ? [`${ancho}%`, `${alto * 1.4}%`, '-6%'] : [`${ancho}vw`, `${alto}vh`, '-6vh']
  return `radial-gradient(ellipse ${w} ${h} at ${x}% ${y}, ${p.join(', ')})`
}

/** Los sobrios: el color de arriba abajo (% de la pantalla), todos opacos, y una textura mínima si la lleva. */
export const SOBRIOS: Record<Modo, Record<Sobrio, { tramos: [hex: string, en: number][]; textura?: string }>> = {
  claro: {
    papel: { tramos: [['#F9F6F2', 0], ['#F6F1EC', 100]], textura: 'repeating-linear-gradient(0deg, rgba(96, 66, 48, .026) 0 1px, transparent 1px 4px)' },
    piedra: { tramos: [['#FCFCFD', 0], ['#F3F3F5', 45], ['#EEEEF0', 100]] },
    acero: { tramos: [['#E9EDF1', 0], ['#EEF1F4', 100]] },
    medianoche: { tramos: [['#E2E7EF', 0], ['#ECEFF5', 24], ['#F3F4F7', 60], ['#F3F4F7', 100]] },
    reticula: { tramos: [['#F6F6F8', 0], ['#F6F6F8', 100]], textura: 'radial-gradient(circle at 12px 12px, rgba(29, 29, 31, .11) .8px, transparent 1.3px) 0 0 / 24px 24px' },
    bruma: { tramos: [['#E7E9E8', 0], ['#EDEEEE', 55], ['#E9EAEA', 100]], textura: 'linear-gradient(116deg, transparent 8%, rgba(255, 255, 255, .62) 21%, transparent 35%, transparent 50%, rgba(255, 255, 255, .4) 62%, transparent 75%), linear-gradient(116deg, rgba(52, 60, 57, .1) 0%, transparent 24%, transparent 80%, rgba(52, 60, 57, .08) 100%)' },
  },
  oscuro: {
    papel: { tramos: [['#24201E', 0], ['#1F1C1A', 100]], textura: 'repeating-linear-gradient(0deg, rgba(255, 230, 214, .014) 0 1px, transparent 1px 4px)' },
    piedra: { tramos: [['#2A2A2D', 0], ['#202022', 45], ['#1A1A1C', 100]] },
    acero: { tramos: [['#1E242B', 0], ['#1B2026', 100]] },
    medianoche: { tramos: [['#1A2234', 0], ['#1C212D', 26], ['#1D1F23', 62], ['#1D1F23', 100]] },
    reticula: { tramos: [['#1D1D1F', 0], ['#1D1D1F', 100]], textura: 'radial-gradient(circle at 12px 12px, rgba(255, 255, 255, .085) .8px, transparent 1.3px) 0 0 / 24px 24px' },
    bruma: { tramos: [['#1C1D1D', 0], ['#191A1A', 55], ['#161717', 100]], textura: 'linear-gradient(116deg, transparent 8%, rgba(255, 255, 255, .05) 21%, transparent 35%, transparent 50%, rgba(255, 255, 255, .032) 62%, transparent 75%), linear-gradient(116deg, rgba(0, 0, 0, .22) 0%, transparent 24%, transparent 80%, rgba(0, 0, 0, .18) 100%)' },
  },
}
export const esSobrio = (c: ColorFondo): c is Sobrio => c in SOBRIOS.claro

/** El fondo entero, como `background` de CSS. Con «hora», la luz de ese minuto. `muestra`: para una caja pequeña (16:10) en vez de
 *  la pantalla, con las medidas en % de la caja. */
export function cielo(color: Exclude<ColorFondo, 'ninguno'>, modo: Modo, minuto = minutoDe(new Date()), muestra = false): string {
  if (esSobrio(color)) {
    const { tramos, textura } = SOBRIOS[modo][color]
    return [textura, `linear-gradient(180deg, ${tramos.map(([h, en]) => `${h} ${en}%`).join(', ')})`].filter(Boolean).join(', ')
  }
  return (color === 'hora' ? luzDeHora(minuto, modo) : LUCES[modo][color]).map((f) => degradado(f, 14, muestra)).join(', ')
}

/** Un grano finísimo (SVG, sin archivo) que disuelve los escalones de un degradado tan tenue. */
export const GRANO = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><filter id="g"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter><rect width="160" height="160" filter="url(#g)"/></svg>').replace(/['()]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}")`
