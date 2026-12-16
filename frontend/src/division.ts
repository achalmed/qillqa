/**
 * VISTA DIVIDIDA (2026-12-11). Edison: «que pueda abrir los módulos en varias ventanas como en Zen Browser: vista
 * horizontal, vertical, de dos a cuatro módulos al mismo tiempo». La ventana de afuera no carga el sistema: reparte
 * la pantalla en paneles y en cada uno va Qillqa entero, en un iframe del mismo sitio (componentes/MarcoDividido.tsx;
 * el mismo recurso que la vista elegida, vista.ts). Así cada panel navega, guarda y recibe avisos por su cuenta, y
 * ninguna pantalla de ningún módulo tuvo que cambiar.
 *
 * Aquí, lo puro: el estado (disposición, paneles con su ruta, tamaños), la rejilla que le corresponde y lo que pasa
 * al añadir, cerrar, arrastrar un separador o cambiar de disposición. Se recuerda por aparato (`localStorage`), como
 * la vista y la apariencia. Pruebas en `pruebas/division.test.ts`.
 */

/**
 * Cómo se reparten los paneles. Además de la tira (columnas, filas) y de la cuadrícula de cuatro, las cuatro MIXTAS
 * (2026-12-11, Edison: «que el cuadro 1 esté en horizontal y el 2 y el 3 en vertical»): el PRIMER panel va grande a
 * un lado («izquierda», «arriba», «derecha», «abajo») y los demás se reparten la otra mitad, en tira.
 */
export type Disposicion = 'columnas' | 'filas' | 'cuadricula' | 'izquierda' | 'arriba' | 'derecha' | 'abajo'
export type Lado = 'izquierda' | 'arriba' | 'derecha' | 'abajo'
const LADOS: readonly string[] = ['izquierda', 'arriba', 'derecha', 'abajo']
const esLado = (x: string): x is Lado => LADOS.includes(x)
const OPUESTO: Record<Lado, Lado> = { izquierda: 'derecha', derecha: 'izquierda', arriba: 'abajo', abajo: 'arriba' }

export interface Panel {
  /** Estable mientras el panel viva: es la clave del iframe, que así no se recarga al cerrar o mover a otro. */
  id: number
  /** La última dirección que se le vio (ruta, consulta y fragmento): con ella se reabre al recargar. */
  ruta: string
}

export interface Division {
  disposicion: Disposicion
  paneles: Panel[]
  /** Columnas y filas: el peso de cada panel, en su orden. */
  partes: number[]
  /**
   * Cuadrícula: dónde cae el corte vertical (x) y el horizontal (y), de 0 a 1. Cada fila de la cuadrícula tiene su
   * propio corte vertical (2026-12-13, Edison: «cuando ajusto este también se mueven las de arriba»): `x` es el de la
   * fila de arriba y `x2` el de la de abajo; sin `x2`, las dos van parejas.
   */
  corte: { x: number; y: number; x2?: number }
  /** El panel con el que se trabajó por último: su dirección es la de la ventana. */
  activo: number
  /** La dirección que la vista dividida dejó en la ventana: si al cargar es otra, alguien abrió un enlace. */
  afuera: string
  /** Paneles enlazados: lo que se elige en la lista de uno se abre en el de al lado (src/entrePaneles.ts). */
  enlazados?: boolean
  /** El panel que ocupa TODO mientras los demás esperan detrás, sin recargarse (como pestañas). */
  maximizado?: number
  /**
   * Un SEGUNDO panel a la vista junto al maximizado (2026-12-13, Edison: «splitear dos módulos de los spliteados,
   * como un segundo split»): de tres o cuatro, se trabaja con dos lado a lado y los demás esperan detrás.
   * `corteJunto` es dónde cae la línea entre los dos (0 a 1; sin él, a la mitad).
   */
  junto?: number
  corteJunto?: number
  /** El grupo de trabajo al que pertenece esta vista (src/grupos.ts); sin él, es la vista libre. */
  grupo?: string
}

export const MAX_PANELES = 4
/** Bajo este ancho de ventana no se divide: se muestra el panel activo solo (el corte `md` del tema). */
export const ANCHO_MINIMO = 900
/** Lo que mide un separador y lo menos que puede ocupar un panel (fracción del total). */
export const SEPARADOR = 6
const MINIMO = 0.15

export const DISPOSICIONES: { id: Disposicion; nombre: string }[] = [
  { id: 'columnas', nombre: 'Lado a lado' },
  { id: 'filas', nombre: 'Una sobre otra' },
  { id: 'izquierda', nombre: 'El primero grande, a la izquierda' },
  { id: 'arriba', nombre: 'El primero a lo ancho, arriba' },
  { id: 'derecha', nombre: 'El primero grande, a la derecha' },
  { id: 'abajo', nombre: 'El primero a lo ancho, abajo' },
  { id: 'cuadricula', nombre: 'Cuadrícula' },
]

/**
 * La disposición que de verdad se pinta: la cuadrícula es de cuatro; con menos paneles (se cerró uno) es «el primero
 * grande a la izquierda», que con dos es lado a lado.
 */
export const forma = (d: Division): Disposicion => (d.disposicion === 'cuadricula' && d.paneles.length < 4 ? 'izquierda' : d.disposicion)

/** Las rutas que nunca van en un panel ni se dividen: el ingreso y lo público. */
const FUERA = ['/login', '/clave', '/bienvenida', '/mesa-de-partes', '/firma']
export const rutaDivisible = (ruta: string): boolean => !FUERA.some((r) => ruta === r || ruta.startsWith(r + '/') || ruta.startsWith(r + '?'))

const entre = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

/** Empezar: la pantalla en la que se está pasa a ser el primer panel y los demás abren el Inicio, que es donde se elige. */
export function dividir(rutaActual: string, disposicion: Disposicion, cuantos = 2, alLado = '/'): Division {
  const n = entre(Math.round(cuantos), 2, MAX_PANELES)
  const primera = rutaDivisible(rutaActual) ? rutaActual : '/'
  return {
    disposicion,
    paneles: Array.from({ length: n }, (_, i) => ({ id: i + 1, ruta: i === 0 ? primera : i === 1 && alLado.startsWith('/') && rutaDivisible(alLado) ? alLado : '/' })),
    partes: Array.from({ length: n }, () => 1),
    corte: { x: 0.5, y: 0.5 },
    activo: 1,
    afuera: primera,
  }
}

/** Lo guardado, saneado: `null` si no hay división o lo guardado no sirve (menos de dos paneles, formas rotas). */
export function normalizar(crudo: unknown): Division | null {
  if (!crudo || typeof crudo !== 'object') return null
  const c = crudo as Partial<Division>
  const vistos = new Set<number>()
  const paneles = (Array.isArray(c.paneles) ? c.paneles : [])
    .filter((p): p is Panel => Boolean(p) && Number.isInteger(p.id) && typeof p.ruta === 'string' && !vistos.has(p.id) && Boolean(vistos.add(p.id)))
    .slice(0, MAX_PANELES)
    .map((p) => ({ id: p.id, ruta: p.ruta.startsWith('/') && rutaDivisible(p.ruta) ? p.ruta : '/' }))
  if (paneles.length < 2) return null
  const disposicion = DISPOSICIONES.some((d) => d.id === c.disposicion) ? (c.disposicion as Disposicion) : 'columnas'
  const partes = paneles.map((_, i) => {
    const v = Array.isArray(c.partes) ? Number(c.partes[i]) : NaN
    return Number.isFinite(v) && v > 0 ? v : 1
  })
  const x = Number(c.corte?.x)
  const y = Number(c.corte?.y)
  const x2 = Number(c.corte?.x2)
  return {
    disposicion,
    paneles,
    partes,
    corte: {
      x: Number.isFinite(x) ? entre(x, MINIMO, 1 - MINIMO) : 0.5, y: Number.isFinite(y) ? entre(y, MINIMO, 1 - MINIMO) : 0.5,
      ...(c.corte?.x2 != null && Number.isFinite(x2) ? { x2: entre(x2, MINIMO, 1 - MINIMO) } : {}),
    },
    activo: paneles.some((p) => p.id === c.activo) ? (c.activo as number) : paneles[0].id,
    afuera: typeof c.afuera === 'string' ? c.afuera : paneles[0].ruta,
    ...(c.enlazados === true ? { enlazados: true } : {}),
    ...(paneles.some((p) => p.id === c.maximizado) ? { maximizado: c.maximizado } : {}),
    ...(paneles.some((p) => p.id === c.maximizado) && c.junto !== c.maximizado && paneles.some((p) => p.id === c.junto) ? { junto: c.junto } : {}),
    ...(Number.isFinite(Number(c.corteJunto)) && c.corteJunto != null ? { corteJunto: entre(Number(c.corteJunto), MINIMO, 1 - MINIMO) } : {}),
    ...(typeof c.grupo === 'string' && c.grupo ? { grupo: c.grupo } : {}),
  }
}

/** Sin nadie maximizado ni par a la vista: todos los paneles en su disposición. */
function sinFoco(d: Division): Division {
  const { maximizado: _m, junto: _j, ...resto } = d
  return resto
}

/** Un panel más, en el Inicio (o en la ruta que se diga), con el tamaño medio de los que hay. Con cuatro, nada. */
export function anadirPanel(d: Division, ruta = '/'): Division {
  if (d.paneles.length >= MAX_PANELES) return d
  const id = Math.max(...d.paneles.map((p) => p.id)) + 1
  const medio = d.partes.reduce((a, b) => a + b, 0) / d.partes.length
  return { ...sinFoco(d), paneles: [...d.paneles, { id, ruta: rutaDivisible(ruta) ? ruta : '/' }], partes: [...d.partes, medio], activo: id }
}

/** Cerrar un panel. Si queda uno solo, la división se acaba: `null` (quien llama abre la ruta que quedó). */
export function cerrarPanel(d: Division, id: number): Division | null {
  const i = d.paneles.findIndex((p) => p.id === id)
  if (i < 0) return d
  const paneles = d.paneles.filter((p) => p.id !== id)
  if (paneles.length < 2) return null
  const activo = d.activo === id ? paneles[Math.min(i, paneles.length - 1)].id : d.activo
  const { maximizado, junto } = d
  const base = { ...sinFoco(d), paneles, partes: d.partes.filter((_, j) => j !== i), activo }
  if (maximizado === undefined) return base
  // Cerrado uno del par, el otro queda solo; cerrado el que ocupaba todo, su lugar lo toma el que queda activo.
  if (junto !== undefined && (id === maximizado || id === junto)) return { ...base, maximizado: id === maximizado ? junto : maximizado, activo: id === maximizado ? junto : maximizado }
  return { ...base, maximizado: maximizado === id ? activo : maximizado, ...(junto === undefined ? {} : { junto }) }
}

/** La ruta con la que se sale de la división: la del panel activo. */
export const rutaDeSalida = (d: Division): string => (d.paneles.find((p) => p.id === d.activo) ?? d.paneles[0]).ruta

/** Otra disposición. Elegirla devuelve todos los paneles a la vista. */
export function cambiarDisposicion(d: Division, disposicion: Disposicion): Division {
  return { ...sinFoco(d), disposicion }
}

/** Un panel ocupa todo (los demás esperan detrás, sin recargarse); `null` los devuelve a todos. */
export function maximizar(d: Division, id: number | null): Division {
  const resto = sinFoco(d)
  if (id === null || !d.paneles.some((p) => p.id === id)) return resto
  return { ...resto, maximizado: id, activo: id }
}

/** Dos paneles a la vista, lado a lado (`a` a la izquierda), y los demás detrás. Con dos paneles en total no hay nada que apartar. */
export function verJuntos(d: Division, a: number, b: number): Division {
  if (a === b || d.paneles.length < 3 || !d.paneles.some((p) => p.id === a) || !d.paneles.some((p) => p.id === b)) return d
  return { ...sinFoco(d), maximizado: a, junto: b, activo: a }
}

/**
 * Elegir un panel por su nombre mientras hay foco: con uno maximizado, pasa él a ocupar todo; con un par a la vista,
 * si es uno de los dos solo pasa a ser el activo y, si es otro, toma el lugar del que NO estaba activo (se sigue
 * trabajando con el activo y cambia su compañero). `sumar` (Mayús) lo pone JUNTO al maximizado en vez de reemplazarlo.
 */
export function elegirEnFoco(d: Division, id: number, sumar = false): Division {
  if (d.maximizado === undefined || !d.paneles.some((p) => p.id === id)) return { ...d, activo: id }
  if (id === d.maximizado || id === d.junto) return { ...d, activo: id }
  if (d.junto === undefined) return sumar ? verJuntos(d, d.maximizado, id) : maximizar(d, id)
  return d.activo === d.junto ? { ...d, maximizado: id } : { ...d, junto: id }
}

/** El par a la vista, como una división de dos columnas: con ella se traza y se mide igual que cualquier otra. */
export function parALaVista(d: Division): Division | null {
  const a = d.paneles.find((p) => p.id === d.maximizado)
  const b = d.paneles.find((p) => p.id === d.junto)
  if (!a || !b) return null
  const c = d.corteJunto ?? 0.5
  return { disposicion: 'columnas', paneles: [a, b], partes: [c, 1 - c], corte: { x: 0.5, y: 0.5 }, activo: d.activo, afuera: d.afuera }
}

/** Mover la línea entre los dos del par, o cambiarlos de lado. */
export const moverCorteJunto = (d: Division, fraccion: number): Division => ({ ...d, corteJunto: entre(fraccion, MINIMO, 1 - MINIMO) })
export function intercambiarJuntos(d: Division): Division {
  if (d.maximizado === undefined || d.junto === undefined) return d
  return { ...d, maximizado: d.junto, junto: d.maximizado, corteJunto: 1 - (d.corteJunto ?? 0.5) }
}

/** Llevar un panel a otro lugar de la lista (el tamaño de cada lugar se queda donde estaba). */
export function moverPanel(d: Division, id: number, a: number): Division {
  const i = d.paneles.findIndex((p) => p.id === id)
  const destino = entre(a, 0, d.paneles.length - 1)
  if (i < 0 || i === destino) return d
  const paneles = d.paneles.slice()
  paneles.splice(destino, 0, ...paneles.splice(i, 1))
  return { ...d, paneles }
}

/**
 * De un toque, un panel pasa a ser EL GRANDE del lado que se diga (2026-12-11, Edison: «mover una ventana con un
 * clic para cambiar de posición y formato»): va primero y la disposición es la de ese lado.
 */
export function ponerGrande(d: Division, id: number, lado: Lado): Division {
  if (!d.paneles.some((p) => p.id === id)) return d
  return { ...cambiarDisposicion(moverPanel(d, id, 0), lado), activo: id }
}

/**
 * Cambiar de lugar dos paneles (2026-12-13, Edison: «mover las ventanas solo con el mouse, arrastrando y soltando»): el
 * que se arrastra toma el sitio del otro y el otro, el suyo. Los tamaños de cada lugar se quedan. Con un par a la vista,
 * cambiar a los dos del par es darles la vuelta.
 */
export function permutar(d: Division, a: number, b: number): Division {
  const i = d.paneles.findIndex((p) => p.id === a)
  const j = d.paneles.findIndex((p) => p.id === b)
  if (i < 0 || j < 0 || i === j) return d
  if (d.junto !== undefined && [d.maximizado, d.junto].includes(a) && [d.maximizado, d.junto].includes(b)) return { ...intercambiarJuntos(d), activo: a }
  const paneles = d.paneles.slice()
  ;[paneles[i], paneles[j]] = [paneles[j], paneles[i]]
  return { ...d, paneles, activo: a }
}

/** Todos los paneles del mismo tamaño otra vez. */
export const igualar = (d: Division): Division => ({ ...d, partes: d.paneles.map(() => 1), corte: { x: 0.5, y: 0.5 } })

/**
 * Intercambiar de lugar los paneles que separa un separador. Cambian de sitio los paneles, no los tamaños: el
 * ancho de cada lugar se queda donde estaba. En la cuadrícula de cuatro hay un intercambio por cada par de vecinos
 * (2026-12-13, Edison: «debe ser para cada relación, en este caso serían 4»): cada corte vertical cambia los dos
 * paneles de su fila (el 0, los de arriba; el 1, los de abajo) y el horizontal, los dos de una columna (el 0, los de
 * la izquierda; el 1, los de la derecha). En las mixtas, el separador del panel grande lo lleva al lado de enfrente.
 */
const ejeDelGrande = (l: Lado): 'x' | 'y' => (l === 'izquierda' || l === 'derecha' ? 'x' : 'y')
export function intercambiar(d: Division, eje: 'x' | 'y', indice: number): Division {
  const f = forma(d)
  // Mixta: el separador del panel grande lo pasa al lado de enfrente; los de la tira cambian a sus dos vecinos.
  if (esLado(f) && eje === ejeDelGrande(f)) return { ...d, disposicion: OPUESTO[f] }
  const pares: [number, number][] = f !== 'cuadricula'
    ? [[indice, indice + 1]]
    : [eje === 'x' ? (indice === 1 ? [2, 3] : [0, 1]) : (indice === 1 ? [1, 3] : [0, 2])]
  const paneles = d.paneles.slice()
  for (const [a, b] of pares) {
    if (!paneles[a] || !paneles[b]) return d
    ;[paneles[a], paneles[b]] = [paneles[b], paneles[a]]
  }
  return { ...d, paneles }
}

/**
 * El panel en el que se abre lo que otro manda «al lado»: el último con el que se trabajó, si no es el mismo; si
 * no, el que le sigue en el orden (y del último se vuelve al primero).
 */
export function panelDeAlLado(d: Division, desde: number, anterior?: number): number {
  if (anterior !== undefined && anterior !== desde && d.paneles.some((p) => p.id === anterior)) return anterior
  const i = d.paneles.findIndex((p) => p.id === desde)
  return d.paneles[(i + 1) % d.paneles.length].id
}

/** Un panel cambió de dirección (o pasó a ser el activo). Las rutas del ingreso no se guardan. */
export function anotarRuta(d: Division, id: number, ruta: string): Division {
  if (!rutaDivisible(ruta)) return d
  const p = d.paneles.find((x) => x.id === id)
  if (!p || p.ruta === ruta) return d
  return { ...d, paneles: d.paneles.map((x) => (x.id === id ? { ...x, ruta } : x)) }
}

/**
 * Al cargar la ventana: si su dirección no es la que la división dejó, alguien abrió un enlace (un aviso, un
 * marcador, la barra de direcciones) y esa página va al panel activo, en vez de perderse detrás de lo guardado.
 * Abrir la raíz del sitio no cuenta: la vista se queda como estaba.
 */
export function alCargar(d: Division, url: string): Division {
  // La raíz no es un enlace (2026-12-13, Edison: «que se mantenga la vista que he armado, incluso cuando se cierra la
  // sesión»): es volver a Qillqa, tras el ingreso o al abrir el sitio. La vista sigue como se dejó.
  if (url === d.afuera || url === '/' || !rutaDivisible(url)) return d
  return { ...anotarRuta(d, d.activo, url), afuera: url }
}

export interface Trazado {
  columnas: string
  filas: string
  /**
   * Dónde va cada panel, en su orden (`grid-column` y `grid-row`). En la cuadrícula, donde cada fila tiene su corte,
   * el panel no llena su celda: mide `ancho` y se pega al borde `al` («start», «end») de la fila.
   */
  paneles: { columna: string; fila: string; ancho?: string; al?: 'start' | 'end' }[]
  /**
   * Los separadores que se arrastran: `eje` x mueve a lo ancho; `indice` es el corte que gobierna. Con `desde`, el
   * separador no ocupa una pista: va dentro de la fila, a esa distancia del borde izquierdo.
   */
  separadores: {
    columna: string; fila: string; eje: 'x' | 'y'; indice: number; desde?: string
    /** Los intercambios que lleva el separador, si son más de uno: cuál (`indice` de `intercambiar`) y a qué altura de su largo. */
    cambios?: { indice: number; en: string }[]
  }[]
}

const pistas = (pesos: number[]) => pesos.map((p) => `minmax(0, ${Math.round(p * 1000) / 1000}fr)`).join(` ${SEPARADOR}px `)

/**
 * La rejilla CSS de una división. Los separadores son pistas propias, así el arrastre no pisa a ningún panel.
 * En las mixtas el `indice` de un separador de la tira es el del panel que tiene antes (1, 2…); el 0 es el del grande.
 */
export function trazado(d: Division): Trazado {
  const f = forma(d)
  if (f === 'columnas' || f === 'filas') {
    const enFilas = f === 'filas'
    const tira = pistas(d.partes)
    const pos = (i: number) => `${2 * i + 1}`
    return {
      columnas: enFilas ? 'minmax(0, 1fr)' : tira,
      filas: enFilas ? tira : 'minmax(0, 1fr)',
      paneles: d.paneles.map((_, i) => (enFilas ? { columna: '1', fila: pos(i) } : { columna: pos(i), fila: '1' })),
      separadores: d.paneles.slice(1).map((_, i) => ({
        columna: enFilas ? '1' : `${2 * i + 2}`, fila: enFilas ? `${2 * i + 2}` : '1', eje: enFilas ? 'y' as const : 'x' as const, indice: i,
      })),
    }
  }
  if (f === 'cuadricula') {
    // Una sola columna y dos filas: dentro de cada fila, sus dos paneles se reparten el ancho con el corte de ESA fila.
    // Con pistas de columna compartidas (como antes) mover el corte de abajo movía también el de arriba.
    const arriba = d.corte.x
    const abajo = d.corte.x2 ?? d.corte.x
    const ancho = (f: number) => `calc(${Math.round(f * 100000) / 1000}% - ${SEPARADOR / 2}px)`
    const fila = (n: string, x: number) => [{ columna: '1', fila: n, ancho: ancho(x), al: 'start' as const }, { columna: '1', fila: n, ancho: ancho(1 - x), al: 'end' as const }]
    return {
      columnas: 'minmax(0, 1fr)', filas: pistas([d.corte.y, 1 - d.corte.y]),
      paneles: [...fila('1', arriba), ...fila('3', abajo)],
      separadores: [
        { columna: '1', fila: '1', eje: 'x', indice: 0, desde: ancho(arriba) },
        { columna: '1', fila: '3', eje: 'x', indice: 1, desde: ancho(abajo) },
        // Sobre el corte horizontal, un intercambio por columna: cada uno al centro de lo que las dos filas comparten.
        { columna: '1', fila: '2', eje: 'y', indice: 0, cambios: [
          { indice: 0, en: `${Math.round(Math.min(arriba, abajo) * 50000) / 1000}%` },
          { indice: 1, en: `${Math.round((1 + Math.max(arriba, abajo)) * 50000) / 1000}%` },
        ] },
      ],
    }
  }
  // Mixta: el primero ocupa un lado entero (lo mide el corte) y los demás, en tira, la otra mitad (los miden sus partes).
  const aLoAncho = ejeDelGrande(f) === 'y'
  const primero = f === 'izquierda' || f === 'arriba'
  const c = aLoAncho ? d.corte.y : d.corte.x
  const corte = pistas([c, 1 - c])
  const tira = pistas(d.partes.slice(1))
  const todo = '1 / -1'
  const grande = primero ? '1' : '3'
  const resto = primero ? '3' : '1'
  const en = (delCorte: string, deLaTira: string) => (aLoAncho ? { columna: deLaTira, fila: delCorte } : { columna: delCorte, fila: deLaTira })
  return {
    columnas: aLoAncho ? tira : corte,
    filas: aLoAncho ? corte : tira,
    paneles: d.paneles.map((_, i) => (i === 0 ? en(grande, todo) : en(resto, `${2 * i - 1}`))),
    separadores: [
      { ...en('2', todo), eje: aLoAncho ? 'y' as const : 'x' as const, indice: 0 },
      ...d.paneles.slice(2).map((_, k) => ({ ...en(resto, `${2 * k + 2}`), eje: aLoAncho ? 'x' as const : 'y' as const, indice: k + 1 })),
    ],
  }
}

/**
 * Arrastrar un separador hasta `fraccion` (0 a 1 del ancho o del alto de la rejilla). En columnas y filas se
 * reparte solo entre los dos paneles vecinos; ninguno baja del mínimo. En la cuadrícula cada fila tiene su corte
 * vertical (`indice` 0, la de arriba; 1, la de abajo) y mover uno deja al otro donde estaba; con `juntas` (Mayús al
 * arrastrar) las dos filas vuelven a ir parejas.
 */
export function moverSeparador(d: Division, eje: 'x' | 'y', indice: number, fraccion: number, juntas = false): Division {
  const f = forma(d)
  if (f === 'cuadricula' && eje === 'x') {
    const v = entre(fraccion, MINIMO, 1 - MINIMO)
    const { x2, ...corte } = d.corte
    if (juntas) return { ...d, corte: { ...corte, x: v } }
    return { ...d, corte: indice === 1 ? { ...corte, x2: v } : { ...corte, x: v, x2: x2 ?? d.corte.x } }
  }
  if (f === 'cuadricula' || (esLado(f) && eje === ejeDelGrande(f))) {
    return { ...d, corte: { ...d.corte, [eje]: entre(fraccion, MINIMO, 1 - MINIMO) } }
  }
  // En una mixta la tira empieza en el segundo panel: el grande no entra en la cuenta.
  const desde = esLado(f) ? 1 : 0
  const total = d.partes.slice(desde).reduce((a, b) => a + b, 0)
  const antes = d.partes.slice(desde, indice).reduce((a, b) => a + b, 0)
  const par = d.partes[indice] + d.partes[indice + 1]
  if (!Number.isFinite(par)) return d
  // El mínimo es del total, pero nunca más de lo que el par puede dar a cada uno.
  const min = Math.min(total * MINIMO, par / 2)
  const nuevo = entre(fraccion * total - antes, min, par - min)
  const partes = d.partes.slice()
  partes[indice] = nuevo
  partes[indice + 1] = par - nuevo
  return { ...d, partes }
}

/** El rótulo de un panel: el título de su página sin la cola «· Qillqa» ni el «PRUEBA ·» de la instancia de prueba. */
export function rotulo(titulo: string, aplicacion: string): string {
  const trozos = titulo.split(' · ').map((t) => t.trim()).filter((t) => t && t !== 'PRUEBA')
  if (trozos.length > 1 && trozos[trozos.length - 1] === aplicacion) trozos.pop()
  const limpio = trozos.join(' · ')
  return !limpio || limpio === aplicacion ? 'Inicio' : limpio
}

// --- entre paneles (src/entrePaneles.ts) ---------------------------------------------------------------------

/** El tipo con el que viaja la ruta en un arrastre, y el que dice de qué panel salió (se lee sin soltar). */
export const TIPO_RUTA = 'application/x-qillqa-ruta'
const TIPO_ORIGEN = 'application/x-qillqa-de-'
export const tipoOrigen = (panel: number): string => `${TIPO_ORIGEN}${panel}`

/** De qué panel salió un arrastre (0, la ventana sin dividir), o `null` si no es un arrastre de Qillqa. */
export function origenDelArrastre(tipos: readonly string[]): number | null {
  if (!tipos.includes(TIPO_RUTA)) return null
  const t = tipos.find((x) => x.startsWith(TIPO_ORIGEN))
  const n = t ? Number(t.slice(TIPO_ORIGEN.length)) : NaN
  return Number.isInteger(n) ? n : null
}

/** La ruta interna de una dirección (ruta, consulta y fragmento), o `null` si sale del sitio o no va en un panel. */
export function rutaInterna(href: string, origen: string): string | null {
  try {
    const u = new URL(href, origen)
    if (u.origin !== origen || !/^https?:$/.test(u.protocol)) return null
    const ruta = u.pathname + u.search + u.hash
    // Los archivos y la API no son pantallas.
    if (u.pathname.startsWith('/api/') || !rutaDivisible(u.pathname)) return null
    return ruta
  } catch {
    return null
  }
}

/**
 * ¿Una navegación que nace de un clic se abre AL LADO en vez de aquí? Con Alt, cualquiera que cambie de pantalla.
 * Con los paneles enlazados, solo la que baja un nivel desde donde se está (de la lista a uno de sus elementos), y
 * nunca desde el Inicio, que es desde donde se elige el módulo de cada panel.
 */
export function seDesvia(modo: 'alt' | 'enlace', rutaActual: string, destino: string): boolean {
  const limpia = (r: string) => (r.split(/[?#]/)[0].replace(/\/+$/, '') || '/')
  const aqui = limpia(rutaActual)
  const alla = limpia(destino)
  if (alla === aqui) return false
  return modo === 'alt' || (aqui !== '/' && alla.startsWith(aqui + '/'))
}

/** El módulo de una ruta: su primer tramo («/directorio?contacto=4» → «directorio»; el Inicio, «»). */
export const moduloDeRuta = (ruta: string): string => ruta.split(/[?#]/)[0].split('/').filter(Boolean)[0] ?? ''

/**
 * CADA COSA EN SU MÓDULO (2026-12-13, Edison, con dos paneles de Gestión documental y uno del Directorio: abrir un
 * documento desde el Directorio «sería tres ventanas de Gestión documental; mejor que me ponga dónde abrir en las dos
 * existentes… y así evitamos perder los módulos ya ubicados»). Lo que desde el contenido de un panel lleva a OTRO
 * módulo no reemplaza ese panel: va al que ya está en ese módulo.
 *
 *  - `cambiaDeModulo`: ¿ese paso sale del módulo? Ni desde el Inicio (un panel por estrenar) ni hacia él.
 *  - `destinoPorModulo`: a qué panel va sin preguntar (uno solo en ese módulo, y en su lista, no con un trabajo abierto),
 *    o cuáles proponer para que la persona elija (`directo: null`).
 */
export function cambiaDeModulo(desde: string, a: string): boolean {
  const m = moduloDeRuta(desde), n = moduloDeRuta(a)
  return m !== '' && n !== '' && m !== n
}
export function destinoPorModulo(d: Division, desde: number, ruta: string): { directo: number | null; propuestos: number[] } {
  const modulo = moduloDeRuta(ruta)
  const propuestos = d.paneles.filter((p) => p.id !== desde && moduloDeRuta(p.ruta) === modulo).map((p) => p.id)
  const enLista = (id: number) => (d.paneles.find((p) => p.id === id)?.ruta ?? '').split(/[?#]/)[0].split('/').filter(Boolean).length <= 1
  return { directo: propuestos.length === 1 && enLista(propuestos[0]) ? propuestos[0] : null, propuestos }
}

/**
 * El panel que debe mostrar algo RELACIONADO con lo que se trabaja en `desde`: uno que ya esté en el módulo de `ruta`
 * (a la vista antes que detrás), o `null` si ninguno lo está. Nunca el que avisa.
 */
export function panelRelacionado(d: Division, desde: number, ruta: string, pedido = false, soloLista = false): number | null {
  const modulo = moduloDeRuta(ruta)
  if (!modulo) return null
  // Sin pedirlo, no se saca a nadie de un trabajo abierto (un documento, una hoja, un proyecto: rutas de dos tramos);
  // solo se mueve un panel que está en la lista del módulo o en una ficha de esa lista.
  // `soloLista` (una búsqueda, no una ficha): tampoco cierra la ficha que se lee en esa lista.
  const libre = (p: Panel) => pedido || (p.ruta.split(/[?#]/)[0].split('/').filter(Boolean).length <= 1
    && !(soloLista && /[?&](ver|contacto|abrir|caso|pieza)=/.test(p.ruta)))
  const candidatos = d.paneles.filter((p) => p.id !== desde && moduloDeRuta(p.ruta) === modulo && libre(p))
  const aLaVista = (p: Panel) => d.maximizado === undefined || p.id === d.maximizado || p.id === d.junto
  return (candidatos.find(aLaVista) ?? candidatos[0])?.id ?? null
}

const CLAVE = 'qillqa_division'
/** El nombre de la ventana de cada panel: con él la aplicación de adentro sabe que va en una división. */
export const NOMBRE_PANEL = 'qillqa-panel-'

export function leerDivision(): Division | null {
  try {
    const crudo = globalThis.localStorage?.getItem(CLAVE)
    return crudo ? normalizar(JSON.parse(crudo)) : null
  } catch {
    return null
  }
}

export function guardarDivision(d: Division | null): void {
  try {
    if (d) localStorage.setItem(CLAVE, JSON.stringify(d))
    else localStorage.removeItem(CLAVE)
  } catch {
    /* sin almacenamiento no hay división que recordar */
  }
}

/**
 * La marca del botón «Atrás» de un panel. Dentro de un panel la cabecera (Marco.tsx) no pinta su flecha: la deja
 * oculta con esta marca, y la barra de la división (MarcoDividido.tsx) pinta UNA flecha que pulsa la del panel activo.
 */
export const ATRAS_PANEL = 'data-atras-panel'

/** ¿Esta página va dentro de un panel de la vista dividida? */
export const enPanel = (): boolean => {
  try {
    return window.self !== window.top && window.name.startsWith(NOMBRE_PANEL)
  } catch {
    return false
  }
}

/** Dividir desde la pantalla en la que se está: se guarda y se recarga, y la ventana vuelve ya repartida. */
export function empezarDivision(disposicion: Disposicion, cuantos = 2, alLado = '/'): void {
  guardarDivision(dividir(window.location.pathname + window.location.search + window.location.hash, disposicion, cuantos, alLado))
  window.location.reload()
}
