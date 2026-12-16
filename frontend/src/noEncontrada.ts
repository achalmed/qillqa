/**
 * LA PÁGINA QUE NO EXISTE (2026-12-14, Edison: «implemente nuestra página de 404»). Lo puro: de la dirección que se
 * escribió, qué pantallas de Qillqa se le parecen (un enlace mal copiado, una letra de menos), para ofrecerlas.
 * La página: paginas/NoEncontrada.tsx.
 */

export interface Destino { nombre: string; ruta: string }

const plano = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '')

/** Distancia de edición (Levenshtein): cuántas letras hay que cambiar, poner o quitar. */
export function distancia(a: string, b: string): number {
  if (a === b) return 0
  let fila = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i += 1) {
    const nueva = [i]
    for (let j = 1; j <= b.length; j += 1) {
      nueva[j] = Math.min(fila[j] + 1, nueva[j - 1] + 1, fila[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    fila = nueva
  }
  return fila[b.length]
}

/** El primer tramo de una dirección, sin signos: «/Directori/12?x=1» → «directori». */
export const primerTramo = (ruta: string): string => plano((ruta.split(/[?#]/)[0].split('/').filter(Boolean)[0]) ?? '')

/**
 * Los destinos que se parecen a lo escrito, del más al menos parecido (hasta `tope`). Se compara el primer tramo con la
 * ruta y con el nombre de cada destino; vale si empieza igual o si difiere en pocas letras (un tercio del largo).
 */
export function parecidos(ruta: string, destinos: readonly Destino[], tope = 3): Destino[] {
  const escrito = primerTramo(ruta)
  if (escrito.length < 3) return []
  const medidos: { d: Destino; n: number }[] = []
  for (const d of destinos) {
    const claves = [primerTramo(d.ruta), plano(d.nombre)].filter((c) => c.length >= 3)
    if (!claves.length) continue
    const n = Math.min(...claves.map((c) => (c.startsWith(escrito) || escrito.startsWith(c) ? 0.5 : distancia(escrito, c))))
    if (n <= Math.max(1, Math.floor(escrito.length / 3))) medidos.push({ d, n })
  }
  return medidos.sort((a, b) => a.n - b.n).slice(0, tope).map((x) => x.d)
}

/** La dirección para mostrar, recortada: una muy larga no rompe la pantalla. */
export const rutaLegible = (ruta: string, largo = 60): string => (ruta.length > largo ? `${ruta.slice(0, largo - 1)}…` : ruta)
