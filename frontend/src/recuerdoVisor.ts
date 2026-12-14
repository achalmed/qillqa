/**
 * DÓNDE SE QUEDÓ CADA PDF (2026-12-13). Edison: «cuando reinicio o refresco, algunos elementos se vuelven al principio,
 * como el PDF que estuve revisando». El visor (componentes/VisorAvanzado.tsx) recuerda por archivo la hoja, el modo de
 * zoom y el zoom libre, en este aparato (`localStorage`: sobrevive a recargar y a que la sesión se cierre). Se guardan los
 * últimos `TOPE` archivos; el más viejo sale. Aquí lo puro; pruebas en `pruebas/recuerdoVisor.test.ts`.
 */
export interface RecuerdoVisor { hoja: number; modo: string; zoom: number; en: number }
type Mapa = Record<string, RecuerdoVisor>

const CLAVE = 'qillqa_visor_pdf'
export const TOPE = 60
const MODOS = ['auto', 'ancho', 'pagina', 'libre']

/** Lo guardado, sin lo que no tenga forma (otra versión, algo escrito a mano). */
export function normalizar(crudo: unknown): Mapa {
  if (!crudo || typeof crudo !== 'object' || Array.isArray(crudo)) return {}
  const sal: Mapa = {}
  for (const [k, v] of Object.entries(crudo as Record<string, Partial<RecuerdoVisor>>)) {
    if (!v || typeof v !== 'object') continue
    const hoja = Number(v.hoja), zoom = Number(v.zoom), en = Number(v.en)
    if (!(hoja >= 1) || !(zoom > 0) || !MODOS.includes(String(v.modo))) continue
    sal[k] = { hoja: Math.round(hoja), modo: String(v.modo), zoom, en: Number.isFinite(en) ? en : 0 }
  }
  return sal
}

/** El mapa con `clave` puesta al día y, si pasa del tope, sin los más viejos. */
export function anotar(mapa: Mapa, clave: string, r: RecuerdoVisor, tope = TOPE): Mapa {
  const n = { ...mapa, [clave]: r }
  const claves = Object.keys(n)
  if (claves.length <= tope) return n
  claves.sort((a, b) => n[b].en - n[a].en)
  return Object.fromEntries(claves.slice(0, tope).map((k) => [k, n[k]]))
}

const leer = (): Mapa => {
  try { return normalizar(JSON.parse(globalThis.localStorage?.getItem(CLAVE) ?? 'null')) } catch { return {} }
}

export function recordado(clave: string | undefined): RecuerdoVisor | null {
  return clave ? leer()[clave] ?? null : null
}

export function recordar(clave: string | undefined, hoja: number, modo: string, zoom: number): void {
  if (!clave) return
  try { localStorage.setItem(CLAVE, JSON.stringify(anotar(leer(), clave, { hoja, modo, zoom, en: Date.now() }))) } catch { /* sin almacenamiento */ }
}
