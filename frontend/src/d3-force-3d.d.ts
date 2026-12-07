/** d3-force-3d (lo trae force-graph) no publica tipos; el grafo de Yachay usa su centrado y su colisión. La misma
 * declaración vive en yachay/web/src/tipos: el tsc de Qillqa no lee los .d.ts de un paquete enlazado. */
declare module 'd3-force-3d' {
  interface Fuerza { (alpha: number): void; initialize?: (nodes: unknown[]) => void; strength: (s: number | ((n: never) => number)) => Fuerza; radius?: (r: number | ((n: never) => number)) => Fuerza; iterations: (n: number) => Fuerza }
  export function forceCenter(x?: number, y?: number): Fuerza
  export function forceCollide(radius?: number | ((n: never) => number)): Fuerza
}
