/**
 * COMPARAR DOS TEXTOS PALABRA POR PALABRA (2026-11-28, Edison: «dice que cambia; quiero que resalte las
 * palabras o frases que cambiaron, tipo GitHub»). Parte PURA (sin dependencias; la prueba
 * `pruebas/textoComparado.test.ts` la carga con `node --test`): la tabla de diferencias del pegado
 * (`componentes/PegarResultado.tsx`) pinta con ella lo que se va en «Ahora» y lo que entra en «Propuesto».
 *
 * Dos pasadas, como un diff de toda la vida: primero las LÍNEAS (un párrafo o una entrada de lista por
 * línea) y, dentro de cada línea que cambió, las PALABRAS. Así un párrafo largo no se marca entero por
 * una coma, y una entrada que solo se movió no se pinta como reescrita.
 */
export type ClaseTramo = 'igual' | 'quita' | 'pone'

export interface Tramo {
  clase: ClaseTramo
  texto: string
}

/** Un valor de la tabla como TEXTO para comparar y para editar: una lista va una por línea (que es como el
 *  formulario la guarda), no con «·», para que los dos lados se lean con la misma forma. */
export function textoEnLineas(v: unknown): string {
  if (v == null) return ''
  if (Array.isArray(v)) return v.map(textoEnLineas).filter((x) => x !== '').join('\n')
  if (typeof v === 'boolean') return v ? 'sí' : 'no'
  if (typeof v === 'object')
    return Object.entries(v as Record<string, unknown>)
      .filter(([, x]) => x != null && x !== '')
      .map(([k, x]) => `${k.replace(/_/g, ' ')}: ${textoEnLineas(x)}`)
      .join('\n')
  return String(v)
}

/** El texto editado a mano vuelto al tipo que tenía lo propuesto (una lista sigue siendo lista). */
export function valorComoOriginal(original: unknown, texto: string): unknown {
  if (Array.isArray(original)) return texto.split('\n').map((l) => l.trim()).filter(Boolean)
  if (typeof original === 'number' && /^-?\d+([.,]\d+)?$/.test(texto.trim())) return Number(texto.trim().replace(',', '.'))
  return texto
}

interface Operacion {
  clase: ClaseTramo
  pieza: string
}

/** Cuántas celdas de la matriz se admiten antes de rendirse y marcar el bloque entero (un cuerpo de varias
 *  páginas no debe congelar la pantalla). */
const LIMITE_CELDAS = 1_000_000

/** Las operaciones que llevan de `a` a `b` sobre dos listas de piezas (líneas o palabras), por subsecuencia
 *  común más larga, con los extremos iguales recortados antes de la matriz. */
function operaciones(a: string[], b: string[]): Operacion[] {
  let inicio = 0
  while (inicio < a.length && inicio < b.length && a[inicio] === b[inicio]) inicio++
  let finA = a.length
  let finB = b.length
  while (finA > inicio && finB > inicio && a[finA - 1] === b[finB - 1]) {
    finA--
    finB--
  }
  const ops: Operacion[] = a.slice(0, inicio).map((pieza) => ({ clase: 'igual' as const, pieza }))
  const medioA = a.slice(inicio, finA)
  const medioB = b.slice(inicio, finB)
  const n = medioA.length
  const m = medioB.length
  if (n && m && (n + 1) * (m + 1) <= LIMITE_CELDAS) {
    const ancho = m + 1
    const tabla = new Int32Array((n + 1) * ancho)
    for (let x = n - 1; x >= 0; x--)
      for (let y = m - 1; y >= 0; y--)
        tabla[x * ancho + y] = medioA[x] === medioB[y]
          ? tabla[(x + 1) * ancho + y + 1] + 1
          : Math.max(tabla[(x + 1) * ancho + y], tabla[x * ancho + y + 1])
    let x = 0
    let y = 0
    while (x < n && y < m) {
      if (medioA[x] === medioB[y]) {
        ops.push({ clase: 'igual', pieza: medioA[x] })
        x++
        y++
      } else if (tabla[(x + 1) * ancho + y] >= tabla[x * ancho + y + 1]) {
        ops.push({ clase: 'quita', pieza: medioA[x++] })
      } else {
        ops.push({ clase: 'pone', pieza: medioB[y++] })
      }
    }
    for (; x < n; x++) ops.push({ clase: 'quita', pieza: medioA[x] })
    for (; y < m; y++) ops.push({ clase: 'pone', pieza: medioB[y] })
  } else {
    for (const pieza of medioA) ops.push({ clase: 'quita', pieza })
    for (const pieza of medioB) ops.push({ clase: 'pone', pieza })
  }
  for (const pieza of a.slice(finA)) ops.push({ clase: 'igual', pieza })
  return ops
}

/** Agrega un tramo a un lado, fundiéndolo con el anterior si es de la misma clase. */
function añadir(lado: Tramo[], clase: ClaseTramo, texto: string): void {
  if (!texto) return
  const ultimo = lado[lado.length - 1]
  if (ultimo && ultimo.clase === clase) ultimo.texto += texto
  else lado.push({ clase, texto })
}

/** Palabras y espacios de una línea (los espacios van aparte para que el resaltado no se coma los márgenes). */
const palabras = (linea: string): string[] => linea.match(/\s+|\S+/g) ?? []

/** Las palabras de una línea para medir parecido: en minúsculas, sin signos ni tildes. */
const clavesDe = (linea: string): Set<string> =>
  new Set(
    linea
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(Boolean),
  )

/** Cuánto se parecen dos líneas (palabras en común sobre el total): 1 es la misma, 0 nada que ver. */
function parecido(a: string, b: string): number {
  const ca = clavesDe(a)
  const cb = clavesDe(b)
  if (!ca.size && !cb.size) return 1
  let comunes = 0
  for (const c of ca) if (cb.has(c)) comunes++
  return comunes / (ca.size + cb.size - comunes)
}

/** Debajo de esto, dos líneas no son «la misma línea corregida» sino una que se fue y otra que entró. */
const PARECIDO_MINIMO = 0.3
/** Más allá de esto, el emparejamiento por parecido no se intenta (un bloque así se marca por líneas). */
const LIMITE_PAREJAS = 40_000

/** Qué línea que entró es la corrección de cuál que se fue: la más parecida primero, cada una una sola vez.
 *  Por posición no bastaba: «Señor:» quedaba emparejado con el nombre y todo salía marcado (2026-11-28). */
function emparejar(quitadas: string[], puestas: string[]): Map<number, number> {
  const pares = new Map<number, number>()
  if (quitadas.length * puestas.length > LIMITE_PAREJAS) {
    const n = Math.min(quitadas.length, puestas.length)
    for (let i = 0; i < n; i++) pares.set(i, i)
    return pares
  }
  const candidatos: { i: number; j: number; puntaje: number }[] = []
  for (let i = 0; i < quitadas.length; i++)
    for (let j = 0; j < puestas.length; j++) {
      const puntaje = parecido(quitadas[i], puestas[j])
      if (puntaje >= PARECIDO_MINIMO) candidatos.push({ i, j, puntaje })
    }
  // A igual parecido, la pareja más cercana en el orden del texto.
  candidatos.sort((a, b) => b.puntaje - a.puntaje || Math.abs(a.i - a.j) - Math.abs(b.i - b.j))
  const usadasI = new Set<number>()
  const usadasJ = new Set<number>()
  for (const c of candidatos) {
    if (usadasI.has(c.i) || usadasJ.has(c.j)) continue
    usadasI.add(c.i)
    usadasJ.add(c.j)
    pares.set(c.i, c.j)
  }
  return pares
}

/** Lo que cambió entre dos textos: los tramos del lado «antes» (con lo que se va) y los del lado «después»
 *  (con lo que entra). Lo común sale en los dos. */
export function compararTextos(antes: string, despues: string): { antes: Tramo[]; despues: Tramo[] } {
  const izquierda: Tramo[] = []
  const derecha: Tramo[] = []
  const lineasA = (antes ?? '').replace(/\r\n/g, '\n').split('\n')
  const lineasB = (despues ?? '').replace(/\r\n/g, '\n').split('\n')
  let escritasA = 0
  let escritasB = 0
  /** El salto va antes de cada línea menos la primera: así el texto se reconstruye tal cual en los dos lados. */
  const saltar = (lado: Tramo[], escritas: number) => {
    if (escritas) añadir(lado, 'igual', '\n')
  }
  let quitadas: string[] = []
  let puestas: string[] = []
  const cerrarBloque = () => {
    // Cada línea que se fue se compara por palabras con la que entró en su lugar; las que no tienen pareja
    // van enteras (una línea solo añadida, o solo retirada, no tiene con quién compararse). Cada lado
    // conserva su propio orden, que es como se lee el texto de esa columna.
    const pares = emparejar(quitadas, puestas)
    const inverso = new Map([...pares].map(([i, j]) => [j, i]))
    const tramosDe = (i: number, j: number) => operaciones(palabras(quitadas[i]), palabras(puestas[j]))
    quitadas.forEach((linea, i) => {
      saltar(izquierda, escritasA)
      const j = pares.get(i)
      if (j === undefined) añadir(izquierda, 'quita', linea)
      else for (const op of tramosDe(i, j)) if (op.clase !== 'pone') añadir(izquierda, op.clase, op.pieza)
      escritasA++
    })
    puestas.forEach((linea, j) => {
      saltar(derecha, escritasB)
      const i = inverso.get(j)
      if (i === undefined) añadir(derecha, 'pone', linea)
      else for (const op of tramosDe(i, j)) if (op.clase !== 'quita') añadir(derecha, op.clase, op.pieza)
      escritasB++
    })
    quitadas = []
    puestas = []
  }
  for (const op of operaciones(lineasA, lineasB)) {
    if (op.clase === 'quita') quitadas.push(op.pieza)
    else if (op.clase === 'pone') puestas.push(op.pieza)
    else {
      cerrarBloque()
      saltar(izquierda, escritasA)
      saltar(derecha, escritasB)
      añadir(izquierda, 'igual', op.pieza)
      añadir(derecha, 'igual', op.pieza)
      escritasA++
      escritasB++
    }
  }
  cerrarBloque()
  return { antes: izquierda, despues: derecha }
}
