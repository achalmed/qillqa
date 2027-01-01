/**
 * EL TEMA DE COLOR (2026-12-24, Edison: «dos temas, uno monocromático y otro con color… sin ser colorido, con la regla
 * de tres colores y un color por módulo»). Puro: de la paleta del modo (clara u oscura) y de un módulo sale su paleta.
 *
 * LA REGLA DE TRES (60-30-10), con un solo matiz por módulo, que es la armonía más sobria (monocromática):
 *   · DOMINANTE (≈ 60 %): los neutros de siempre, teñidos apenas hacia el matiz (croma 0,005 a 0,007 en el fondo: una
 *     temperatura, no un color; con más, una pantalla casi vacía se lee como pastel): fondo y bordes.
 *     La superficie de las tarjetas sigue blanca: el texto se lee sobre blanco.
 *   · SECUNDARIO (≈ 30 %): el matiz en tono suave: lo elegido, lo que se pasa por encima, rellenos y fichas neutras.
 *   · ACENTO (≈ 10 %): el matiz pleno pero apagado, solo donde se actúa o se indica: la acción principal, la pestaña
 *     elegida, los enlaces y el foco.
 *
 * COLORIMETRÍA: todo se calcula en OKLCH (Ottosson, 2020), un espacio perceptualmente uniforme: los acentos de todos
 * los módulos tienen LA MISMA LUZ Y EL MISMO CROMA y solo cambia el matiz, así ninguno pesa más que otro y el contraste
 * con el texto es el mismo en todos (lo prueba pruebas/color.test.ts, WCAG 1.4.3 y 1.4.11). Un neutro teñido conserva
 * la luz del neutro original: la jerarquía de claros y oscuros de la paleta no se mueve. Los colores con significado
 * (error, aviso, hecho, estados del documento) NO cambian con el módulo: un color que significa algo no decora.
 * Lo que la casa ya rechazó no entra: ni naranja, ni rosa, ni fondos amarillos (matices 35 a 75 y 340 a 360, fuera).
 */
import type { Modo } from './apariencia.ts'

type RGB = [number, number, number]

const aLineal = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const aGamma = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)

/** `#RRGGBB` → [L, C, h] de OKLCH. */
export function aOklch(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => aLineal(v / 255))
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return [L, Math.hypot(A, B), ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360]
}

function rgbLineal(L: number, C: number, h: number): RGB {
  const a = C * Math.cos((h * Math.PI) / 180), b = C * Math.sin((h * Math.PI) / 180)
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
}

/** OKLCH → [r, g, b] de 0 a 255. Si el croma no cabe en sRGB se baja el croma, nunca la luz ni el matiz. */
export function oklchRgb(L: number, C: number, h: number): RGB {
  let c = C
  let rgb = rgbLineal(L, c, h)
  while (c > 0 && rgb.some((v) => v < -0.0005 || v > 1.0005)) { c = Math.max(0, c - 0.004); rgb = rgbLineal(L, c, h) }
  return rgb.map((v) => Math.round(255 * Math.min(1, Math.max(0, aGamma(Math.min(1, Math.max(0, v))))))) as RGB
}

export const oklch = (L: number, C: number, h: number): string => `#${oklchRgb(L, C, h).map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase()}`
const velo = (hex: string, alfa: number): string => { const n = parseInt(hex.slice(1), 16); return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alfa})` }

/**
 * LAS TINTAS (revisión del 2026-12-24): nueve familias, una por área de trabajo. Los módulos de un área comparten
 * tinta a propósito (el color dice «en qué clase de trabajo estoy», no «en qué pantalla»); un módulo nuevo toma la de
 * su área. Los matices están separados al menos 22° entre familias y lejos de los colores de estado: error (22°),
 * aviso (85°) y hecho (150°), para que una acción principal nunca parezca un error ni un aviso.
 */
export const TINTAS = {
  // La casa: verde pino, hondo (2026-12-24, Edison: el azul tinta «básico, poco elaborado»; el verde profundo es el
  // color de marca más repetido en sus inspiraciones). Hondo para no ser el verde de «hecho»: los separa la luz.
  tinta: { h: 168, c: 0.85, nombre: 'verde pino', area: 'la casa', hondo: 0.09 },
  pizarra: { h: 258, c: 0.3, nombre: 'pizarra', area: 'oficina interna' },
  azul: { h: 248, c: 1, nombre: 'azul', area: 'documentos y archivos' },
  petroleo: { h: 222, c: 1, nombre: 'petróleo', area: 'lo que entra y a quién' },
  jade: { h: 196, c: 1, nombre: 'jade', area: 'trabajo en común' },
  oliva: { h: 118, c: 1, nombre: 'oliva', area: 'territorio y cuentas' },
  indigo: { h: 276, c: 1, nombre: 'índigo', area: 'estudio y datos' },
  violeta: { h: 300, c: 1, nombre: 'violeta', area: 'tareas y agenda' },
  ciruela: { h: 328, c: 0.9, nombre: 'ciruela', area: 'prensa e imagen' },
  // El vino de la casa: más hondo que los demás (luz −0,07), porque un rojo a la luz común se vuelve frambuesa o se
  // confunde con el error; hondo, es burdeos y queda lejos del rojo de error por la luz, no solo por el matiz.
  burdeos: { h: 10, c: 0.9, nombre: 'burdeos', area: 'la ley', hondo: 0.07 },
} as const
type Tinta = keyof typeof TINTAS

/** La tinta de cada módulo. */
export const TINTA_DE: Record<string, Tinta> = {
  inicio: 'tinta',
  admin: 'pizarra', cuenta: 'pizarra', contrasenas: 'pizarra',
  documentos: 'azul', drive: 'azul',
  recibidos: 'petroleo', directorio: 'petroleo', mapa: 'petroleo',
  hojas: 'jade', reuniones: 'jade', chat: 'jade',
  representacion: 'oliva', rendicion: 'oliva',
  inteligencia: 'indigo', observatorio: 'indigo',
  tareas: 'violeta',
  prensa: 'ciruela', fototeca: 'ciruela', obs: 'ciruela', raphi: 'ciruela',
  proyectos: 'burdeos',
}
export const MATIZ: Record<string, { h: number; c: number; nombre: string; hondo?: number }> = Object.fromEntries(Object.entries(TINTA_DE).map(([m, t]) => [m, TINTAS[t]]))

/** El mayor croma que sRGB puede mostrar con esa luz y ese matiz. */
export function cromaMaximo(L: number, h: number): number {
  let a = 0, b = 0.4
  for (let i = 0; i < 18; i++) { const c = (a + b) / 2; if (rgbLineal(L, c, h).every((v) => v >= -0.0005 && v <= 1.0005)) a = c; else b = c }
  return a
}
/** El croma de un acento: el del tema, pero nunca más del 80 % de lo que la pantalla puede dar en ese matiz. Un color
 *  en el borde de la gama se ve chillón aunque su croma sea bajo (los turquesas y los olivas llegan antes al borde). */
export const cromaSobrio = (L: number, C: number, h: number): number => Math.min(C, 0.8 * cromaMaximo(L, h))

/** La luz y el croma del acento, iguales para todos los módulos (solo cambia el matiz). */
export const ACENTO = {
  claro: { L: 0.5, C: 0.115, clara: 0.6, oscura: 0.42 },
  oscuro: { L: 0.8, C: 0.095, clara: 0.87, oscura: 0.72 },
} as const

/** Croma de cada neutro teñido (dominante) y alfa de cada velo del acento (secundario). */
const TINTE = {
  // La tinta también se tiñe (un negro con el matiz del módulo armoniza con su acento): rige el texto y los bloques oscuros.
  claro: { fondo: 0.007, superficieTenue: 0.005, superficieMedia: 0.026, borde: 0.014, bordeFuerte: 0.02, texto: 0.032, textoSecundario: 0.018, textoTenue: 0.016 },
  oscuro: { fondo: 0.016, superficie: 0.02, superficieTenue: 0.018, superficieMedia: 0.026, borde: 0.022, bordeFuerte: 0.026, texto: 0.01, textoSecundario: 0.016, textoTenue: 0.016 },
} as const
const VELO = {
  claro: { velo: 0.06, veloMedio: 0.12, veloFuerte: 0.18, suave: 0.1, foco: 0.18 },
  oscuro: { velo: 0.08, veloMedio: 0.14, veloFuerte: 0.2, suave: 0.12, foco: 0.26 },
} as const

/** La paleta de un módulo en el tema de color: la del modo, con sus neutros teñidos y su acento. */
export function paletaDeModulo<P extends Record<string, string>>(base: P, modo: Modo, modulo: string): P {
  const { h, c, hondo = 0 } = MATIZ[modulo] ?? MATIZ.inicio
  const a = ACENTO[modo]
  const baja = modo === 'claro' ? hondo : 0
  const tono = (L: number) => oklch(L, cromaSobrio(L, a.C * c, h), h)
  const acento = tono(a.L - baja)
  const v = VELO[modo]
  const tenidos = Object.fromEntries(Object.entries(TINTE[modo]).map(([rol, croma]) => [rol, oklch(aOklch(base[rol])[0] + (rol === 'texto' && modo === 'claro' ? 0.025 : 0), croma * Math.min(1, c + 0.3), h)]))
  return {
    ...base,
    ...tenidos,
    guinda: acento, primario: acento, acento,
    primarioClaro: tono(a.clara - baja), primarioOscuro: tono(a.oscura - baja),
    guindaSuave: velo(acento, v.suave), primarioSuave: velo(acento, v.suave), focoVelo: velo(acento, v.foco),
    velo: velo(acento, v.velo), veloMedio: velo(acento, v.veloMedio), veloFuerte: velo(acento, v.veloFuerte),
    sobrePrimario: modo === 'oscuro' ? '#1D1D1F' : '#FFFFFF',
  }
}

/** El fondo de la página de un módulo en el tema de color, como en las inspiraciones de Edison: un casi blanco con dos
 *  luces difusas en lo alto, una del matiz del módulo y otra de un matiz vecino (armonía análoga, +28°), que se
 *  apagan antes de media pantalla. Da profundidad sin teñir la página. Es del módulo, no de la cuenta: así nunca
 *  desentona con su acento (el fondo que se elige en Administración rige en el tema monocromático). */
export function fondoDeModulo(paleta: Record<string, string>, modo: Modo, modulo: string): string {
  const { h, c } = MATIZ[modulo] ?? MATIZ.inicio
  const [L] = aOklch(paleta.fondo)
  const k = Math.min(1, c + 0.3)
  const luz = (matiz: number, croma: number) => (modo === 'oscuro' ? oklch(L + 0.06, croma * 1.3 * k, matiz) : oklch(L - 0.02, croma * k, matiz))
  // En el Inicio hay mucho fondo a la vista y las luces se leen solas; en un módulo las fichas lo tapan casi todo, así
  // que ahí las luces van más altas y con algo más de croma, y una tercera sube desde abajo (2026-12-24, Edison: «este
  // fondo está excelente, algo así sería para los demás módulos, con su propio color»).
  if (modulo === 'inicio') return `radial-gradient(1100px 520px at 8% -8%, ${luz(h, 0.03)} 0, transparent 70%), radial-gradient(900px 460px at 96% -4%, ${luz((h + 28) % 360, 0.024)} 0, transparent 68%), ${paleta.fondo} fixed`
  return `radial-gradient(1300px 720px at 6% -10%, ${luz(h, 0.045)} 0, transparent 72%), radial-gradient(1100px 640px at 98% -6%, ${luz((h + 28) % 360, 0.036)} 0, transparent 70%), radial-gradient(1200px 520px at 50% 112%, ${luz((h + 332) % 360, 0.026)} 0, transparent 70%), ${paleta.fondo} fixed`
}
