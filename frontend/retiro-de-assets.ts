/**
 * RETIRAR DE dist/assets LO QUE YA NO PUEDE PEDIR NADIE (2026-11-10).
 *
 * El build no vacía dist/ (vite.publicacion.ts): una pestaña abierta antes de publicar sigue pidiendo los trozos de SU
 * versión. Lo viejo se retiraba con «los tres últimos builds, y nada antes de tres días»; con veinticinco publicaciones
 * al día ese margen lo guardaba TODO: el 2026-11-10 dist/ llevaba 75 builds, 32 611 archivos y 482 MB, todos de menos
 * de tres días, con el disco al 97 %.
 *
 * Quién puede pedir un archivo de /assets/ (docs/arquitectura.md §31):
 *
 *   · Una pestaña de la versión actual, o un service worker que se instala: lo que nombran el index.html y el sw.js
 *     actuales (la lista exacta del build, `self.__QILLQA_PUBLICACION__`). Se queda SIEMPRE, tenga la edad que tenga.
 *   · Una pestaña de una de las últimas versiones, o el service worker, que guarda dos: lo de los últimos
 *     `builds` del registro (dist/.publicaciones.json). Se queda.
 *   · Una pestaña abierta hace horas, de un build ya fuera del registro: pide trozos con el hash viejo. Lo que tiene
 *     menos de `horas` se queda (incluye lo que un build en curso acaba de escribir y aún no registra).
 *   · Nada más. Si a una pestaña más vieja le falta un trozo, recarga UNA vez y toma la versión nueva
 *     (src/arranque.ts): pierde a lo sumo lo que no había guardado en un formulario.
 *
 * La regla es pura (`planear`, con prueba en pruebas/retiro-de-assets.test.ts). La usan el build, que retira solo tras
 * cada publicación (vite.publicacion.ts, paso 6), y esta misma orden, que simula por omisión:
 *
 *   node retiro-de-assets.ts                     # simulación: qué se iría y cuánto libera; no toca nada
 *   node retiro-de-assets.ts --aplicar           # lo retirado, a la papelera (gio trash)
 *   node retiro-de-assets.ts --aplicar --borrar  # borrado directo (es salida del build: se regenera desde git)
 *   --dist RUTA · --builds N · --horas H         # otra carpeta (una copia para ensayar) u otra regla
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync, unlinkSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/** Lo que se conserva por omisión: los cinco últimos builds y todo lo de las últimas 24 horas. */
export const REGLA_POR_OMISION: Regla = { builds: 5, horas: 24 }
/** Nunca menos de una hora: protege lo que un build en curso acaba de escribir. */
export const HORAS_MINIMAS = 1
/** El registro de publicaciones que escribe vite.publicacion.ts. */
export const REGISTRO = '.publicaciones.json'

export interface Regla {
  builds: number
  horas: number
}

/** Un archivo de dist/: su ruta relativa ('assets/x-Ab12.js', 'assets/x-Ab12.js.br'), bytes y fecha. */
export interface Archivo {
  rel: string
  tam: number
  mtimeMs: number
}

export interface Registro {
  publicaciones: { version: string; fecha: string; archivos: string[] }[]
}

export interface Plan {
  retirar: Archivo[]
  conservar: Archivo[]
  bytesRetirar: number
  bytesConservar: number
}

/** El archivo del que es copia comprimida ('x.js.br' → 'x.js'); el mismo si no lo es. */
export function original(rel: string): string {
  return rel.replace(/\.(br|gz)$/, '')
}

/** Los archivos de /assets/ que nombra un index.html (entrada, precargas y hojas de estilo). */
export function nombradosPorIndex(html: string): string[] {
  return [...html.matchAll(/(?:src|href)="\/?(assets\/[^"?#]+)/g)].map((m) => m[1])
}

/** Los archivos de /assets/ que guarda un sw.js publicado, o null si no trae la lista (un sw.js crudo o roto). */
export function nombradosPorSw(sw: string): string[] | null {
  const m = /self\.__QILLQA_PUBLICACION__ = (\{.*\});\n/.exec(sw)
  if (!m) return null
  try {
    const p = JSON.parse(m[1]) as { entrada?: string; archivos?: string[] }
    return [p.entrada ?? '', ...(p.archivos ?? [])].filter((r) => r.startsWith('/assets/')).map((r) => r.slice(1))
  } catch {
    return null
  }
}

/** Lo de los últimos `builds` del registro (el primero es el más reciente). */
export function delRegistro(registro: Registro, builds: number): string[] {
  return registro.publicaciones.slice(0, Math.max(0, builds)).flatMap((p) => p.archivos)
}

/** LA REGLA. Se queda lo vigente (y sus .br/.gz) y lo que tiene menos de `horas`; lo demás se retira. */
export function planear(archivos: Archivo[], vigentes: Set<string>, ahora: number, regla: Regla): Plan {
  const limite = ahora - Math.max(HORAS_MINIMAS, regla.horas) * 3_600_000
  const plan: Plan = { retirar: [], conservar: [], bytesRetirar: 0, bytesConservar: 0 }
  for (const a of archivos) {
    if (vigentes.has(original(a.rel)) || a.mtimeMs > limite) {
      plan.conservar.push(a)
      plan.bytesConservar += a.tam
    } else {
      plan.retirar.push(a)
      plan.bytesRetirar += a.tam
    }
  }
  return plan
}

/** Los archivos de dist/assets (solo ese nivel: el build no escribe subcarpetas), con ruta relativa a dist/. */
export function inventariar(dist: string): Archivo[] {
  const dir = path.join(dist, 'assets')
  if (!existsSync(dir)) return []
  const salida: Archivo[] = []
  for (const nombre of readdirSync(dir)) {
    const st = statSync(path.join(dir, nombre))
    if (st.isFile()) salida.push({ rel: `assets/${nombre}`, tam: st.size, mtimeMs: st.mtimeMs })
  }
  return salida
}

export function leerRegistro(dist: string): Registro {
  try {
    return JSON.parse(readFileSync(path.join(dist, REGISTRO), 'utf8')) as Registro
  } catch {
    return { publicaciones: [] }
  }
}

/**
 * Lo vigente de una dist/ publicada: index.html + sw.js actuales + los últimos builds del registro. Si falta el
 * index.html o el sw.js no trae su lista, no se sabe qué es lo actual: error, y no se retira nada.
 */
export function vigentesDe(dist: string, builds: number): Set<string> {
  const index = path.join(dist, 'index.html')
  const sw = path.join(dist, 'sw.js')
  if (!existsSync(index) || !existsSync(sw)) throw new Error(`${dist} no es una web publicada (falta index.html o sw.js)`)
  const delSw = nombradosPorSw(readFileSync(sw, 'utf8'))
  if (!delSw) throw new Error(`${sw} no trae la lista de la publicación: no se sabe qué es lo actual`)
  return new Set([...nombradosPorIndex(readFileSync(index, 'utf8')), ...delSw, ...delRegistro(leerRegistro(dist), builds)])
}

/** Retira lo planeado: a la papelera (por lotes de gio trash) o borrado. Devuelve cuántos se retiraron. */
export function retirar(dist: string, archivos: Archivo[], modo: 'papelera' | 'borrar'): number {
  const rutas = archivos.map((a) => path.join(dist, a.rel))
  if (modo === 'borrar') {
    for (const r of rutas) unlinkSync(r)
    return rutas.length
  }
  for (let i = 0; i < rutas.length; i += 500) {
    const r = spawnSync('gio', ['trash', '--', ...rutas.slice(i, i + 500)], { encoding: 'utf8' })
    // gio trash no sirve en tmpfs ni en montajes del sistema («Trashing on system internal mounts is not supported»).
    if (r.error || r.status !== 0) throw new Error(`gio trash falló tras ${i} archivos: ${r.error?.message ?? r.stderr.trim().split('\n')[0]} (con --borrar no usa la papelera)`)
  }
  return rutas.length
}

const mb = (bytes: number) => `${(bytes / 1_048_576).toLocaleString('es-PE', { maximumFractionDigits: 1 })} MB`
const n = (x: number) => x.toLocaleString('es-PE')

/** La orden. Simula salvo `--aplicar`. Sale 0 si todo bien, 1 si falló, 2 si los argumentos no sirven. */
export function main(argv: string[]): number {
  let dist = path.join(path.dirname(fileURLToPath(import.meta.url)), 'dist')
  const regla = { ...REGLA_POR_OMISION }
  let aplicar = false
  let modo: 'papelera' | 'borrar' = 'papelera'
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--aplicar') aplicar = true
    else if (a === '--borrar') modo = 'borrar'
    else if (a === '--dry-run' || a === '--simular') aplicar = false
    else if (a === '--dist') dist = path.resolve(argv[++i] ?? '')
    else if (a === '--builds' || a === '--horas') {
      const v = Number(argv[++i])
      if (!Number.isFinite(v) || v < 0) return (console.error(`${a} pide un número`), 2)
      regla[a === '--builds' ? 'builds' : 'horas'] = v
    } else return (console.error(`Argumento desconocido: ${a}. Ver la cabecera de retiro-de-assets.ts`), 2)
  }
  try {
    const plan = planear(inventariar(dist), vigentesDe(dist, regla.builds), Date.now(), regla)
    const horas = Math.max(HORAS_MINIMAS, regla.horas)
    console.log(`dist: ${dist}`)
    console.log(`regla: lo actual, los ${regla.builds} últimos builds y lo de las últimas ${horas} h`)
    console.log(`se quedan ${n(plan.conservar.length)} archivos (${mb(plan.bytesConservar)})`)
    console.log(`${aplicar ? 'se retiran' : 'se retirarían'} ${n(plan.retirar.length)} archivos (${mb(plan.bytesRetirar)})`)
    if (!aplicar) {
      console.log('Simulación: no se tocó nada. Para aplicar: --aplicar (a la papelera) o --aplicar --borrar.')
      return 0
    }
    if (plan.retirar.length) retirar(dist, plan.retirar, modo)
    const quedan = inventariar(dist)
    console.log(`${modo === 'papelera' ? 'a la papelera' : 'borrados'}: ${n(plan.retirar.length)}; en assets/ quedan ${n(quedan.length)} (${mb(quedan.reduce((s, a) => s + a.tam, 0))})`)
    return 0
  } catch (e) {
    // Falla antes de retirar (no se sabe qué es lo actual) o a mitad de gio trash: lo que se haya movido está en la
    // papelera, y lo demás sigue en su sitio; la siguiente corrida retoma.
    console.error(`Se detuvo: ${(e as Error).message}`)
    return 1
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)))
