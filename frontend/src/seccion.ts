/**
 * LA SECCIÓN DONDE SE ESTÁ (2026-11-15, Edison: «las opciones bajan» y «no sé en qué sección estoy»). Qué pestaña de un
 * módulo queda marcada en cada pantalla, también en las fichas (una norma, un documento, un recibido), sin mirar el
 * título de la página. Lógica pura, sin React ni MUI: la usan el marco (Marco.tsx), el cajón y el botón del módulo, y la
 * prueba `pruebas/seccion.test.ts`.
 *
 * El orden, de lo más cierto a lo más probable:
 *   1. exacta: la ruta y la consulta son las de la pestaña (o una de sus subsecciones, `tambien`);
 *   2. de dónde vino: la sección de la pantalla anterior, si era del mismo módulo (de Normas a una norma, Normas);
 *   3. la declarada: la `seccion` de la pantalla en el manifiesto del módulo (Tiqsi `ModuloWeb.pantallas`);
 *   4. la de `volver`: la ruta a la que vuelve la ficha («/inteligencia/normas»);
 *   5. el prefijo: la pestaña cuya ruta es el comienzo más largo de la actual («/documentos» para «/documentos/12»).
 * Una pantalla de lista del módulo con una consulta que ninguna pestaña nombra no hereda nada (como hasta ahora).
 */

/** Lo que se necesita de una opción del menú (navegacion.ts `Opcion`, Tiqsi `OpcionMenu`). */
export interface OpcionConRuta {
  ruta: string
  /** Otras rutas que son esta misma sección; admiten patrón («:x», «/*» al final). */
  tambien?: string[]
  /** Una acción (crear, subir) nunca es la sección de una ficha. */
  accion?: boolean
}

/** Una pantalla del módulo con la sección a la que pertenece (Tiqsi `ModuloWeb.pantallas[].seccion`). */
export interface PantallaConSeccion {
  ruta: string
  seccion?: string
}

const segmentos = (ruta: string): string[] => ruta.split('?')[0].split('/').filter(Boolean)

/** ¿La ruta (sin consulta) cumple el patrón? «:x» vale por un segmento; «/*» al final, por cualquier resto. */
export function cumplePatron(patron: string, ruta: string): boolean {
  const p = segmentos(patron)
  const r = segmentos(ruta)
  const resto = p[p.length - 1] === '*'
  if (resto) p.pop()
  if (resto ? r.length < p.length : r.length !== p.length) return false
  return p.every((s, i) => s.startsWith(':') || s === r[i])
}

/** ¿El patrón es el comienzo de la ruta, segmento por segmento? Devuelve cuántos segmentos cubre (0: no lo es). */
function prefijo(patron: string, ruta: string): number {
  const p = segmentos(patron).filter((s) => s !== '*')
  const r = segmentos(ruta)
  if (!p.length || p.length > r.length) return 0
  return p.every((s, i) => s.startsWith(':') || s === r[i]) ? p.length : 0
}

/**
 * ¿La opción es la página actual? Coincide la ruta y, si la opción lleva consulta, cada clave de su consulta. Una
 * opción SIN consulta solo está activa si la página tampoco lleva ninguna de las claves que usan sus hermanas (así
 * «Bandeja» no se enciende junto con «En revisión»). Sus subsecciones (`tambien`) también la encienden, con la misma
 * regla: desde el Taller (2026-11-29) dos secciones listan la misma dirección con distinta vista
 * («/observatorio?vista=macro» en Laboratorio, «/observatorio» en Acervo), y mirar solo la dirección encendía las dos.
 */
export function opcionActiva(o: OpcionConRuta, hermanas: OpcionConRuta[], ruta: string, consulta: URLSearchParams): boolean {
  const claves = clavesDeHermanas(hermanas)
  if (o.tambien?.some((t) => cumpleSubseccion(t, ruta, consulta, claves))) return true
  const [base, q = ''] = o.ruta.split('?')
  if (!cumplePatron(base, ruta)) return false
  const propia = new URLSearchParams(q)
  if ([...propia.keys()].length) return [...propia.entries()].every(([k, v]) => consulta.get(k) === v)
  return !claves.some((k) => consulta.has(k))
}

/** Las claves de consulta que usan las hermanas, en su ruta o en sus subsecciones. */
function clavesDeHermanas(hermanas: OpcionConRuta[]): string[] {
  return hermanas.flatMap((h) => [h.ruta, ...(h.tambien ?? [])]
    .flatMap((r) => [...new URLSearchParams(r.split('?')[1] ?? '').keys()]))
}

/** ¿La página es esta subsección? La dirección, y la consulta que el patrón declare; si no declara ninguna, la página
 *  tampoco puede llevar las que usan las hermanas (la misma regla de la ruta propia). */
function cumpleSubseccion(patron: string, ruta: string, consulta: URLSearchParams, claves: string[]): boolean {
  const [base, q = ''] = patron.split('?')
  if (!cumplePatron(base, ruta)) return false
  const propia = new URLSearchParams(q)
  if ([...propia.keys()].length) return [...propia.entries()].every(([k, v]) => consulta.get(k) === v)
  return !claves.some((k) => consulta.has(k))
}

/** La opción que la dirección completa («/proyectos?ver=mias») marca exactamente; -1 si ninguna. */
function indiceExacto(opciones: OpcionConRuta[], direccion: string): number {
  const [ruta, q = ''] = direccion.split('?')
  return opciones.findIndex((o) => opcionActiva(o, opciones, ruta, new URLSearchParams(q)))
}

export type OrigenSeccion = 'exacta' | 'vino' | 'pantalla' | 'volver' | 'prefijo'

export interface DatosSeccion {
  opciones: OpcionConRuta[]
  /** La ruta principal del módulo («/inteligencia»). */
  raiz: string
  ruta: string
  consulta: URLSearchParams
  /** La `ruta` de la opción que estaba marcada en la pantalla anterior, si era del mismo módulo. */
  vino?: string | null
  pantallas?: PantallaConSeccion[]
  /** La ruta de «atrás» de la página. */
  volver?: string
}

/** La pestaña marcada y por qué; null si la pantalla no es de ninguna sección (el menú principal, una lista sin pestaña). */
export function resolverSeccion(d: DatosSeccion): { indice: number; origen: OrigenSeccion } | null {
  const { opciones, ruta } = d
  const exacta = opciones.findIndex((o) => opcionActiva(o, opciones, ruta, d.consulta))
  if (exacta >= 0) return { indice: exacta, origen: 'exacta' }
  // La raíz del módulo o la ruta de una pestaña con otra consulta: una lista, no una ficha; no hereda la sección.
  if ([d.raiz, ...opciones.map((o) => o.ruta)].some((r) => cumplePatron(r.split('?')[0], ruta))) return null
  const lugar = (i: number) => i >= 0 && !opciones[i].accion
  const porRuta = (r: string) => opciones.findIndex((o, i) => lugar(i) && o.ruta === r)
  if (d.vino) {
    const i = porRuta(d.vino)
    if (i >= 0) return { indice: i, origen: 'vino' }
  }
  const declarada = d.pantallas?.find((p) => p.seccion && cumplePatron(p.ruta, ruta))?.seccion
  if (declarada) {
    const i = porRuta(declarada)
    const j = i >= 0 ? i : indiceExacto(opciones, declarada)
    if (lugar(j)) return { indice: j, origen: 'pantalla' }
  }
  if (d.volver) {
    const i = indiceExacto(opciones, d.volver)
    if (lugar(i)) return { indice: i, origen: 'volver' }
  }
  // El comienzo más largo; a igual largo, la pestaña sin consulta (la lista entera: «Bandeja», no «Nuevo»).
  let mejor = -1
  let largo = 0
  opciones.forEach((o, i) => {
    if (!lugar(i)) return
    const n = Math.max(prefijo(o.ruta, ruta), ...(o.tambien ?? []).map((t) => prefijo(t, ruta)))
    const sinConsulta = !o.ruta.includes('?')
    if (n > largo || (n === largo && n > 0 && sinConsulta && opciones[mejor]?.ruta.includes('?'))) {
      mejor = i
      largo = n
    }
  })
  return mejor >= 0 ? { indice: mejor, origen: 'prefijo' } : null
}

// --- de dónde vino ---------------------------------------------------------------------------------------------
// La sección de la pantalla anterior, por pestaña del navegador (sessionStorage): sobrevive a F5 y no se cruza entre
// pestañas. Solo vale si la pantalla anterior era del mismo módulo; al entrar desde otro (Inicio, un aviso), cuenta la
// ruta. Se guarda también la ruta que la produjo y lo que esa pantalla heredó: una página que se monta dos veces en la
// misma ruta (primero «cargando», sin `volver`) no se hereda a sí misma. Toda lectura y escritura, en try/catch: sin
// almacenamiento, la sección sale de la ruta.
const CLAVE = 'qillqa_seccion_anterior'

interface Recuerdo {
  modulo: string
  /** La ruta (sin consulta) de la pantalla que se recordó. */
  desde: string
  /** La sección marcada en ella. */
  ruta: string | null
  /** La que ella heredó de la anterior. */
  vino: string | null
}

/** La sección de la que se viene, para la pantalla `ruta` del módulo; null si se llega desde otro módulo. */
export function seccionAnterior(modulo: string, ruta: string): string | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(CLAVE) ?? 'null') as Recuerdo | null
    if (!v || v.modulo !== modulo) return null
    return v.desde === ruta ? v.vino : v.ruta
  } catch {
    return null
  }
}

export function recordarSeccion(r: Recuerdo): void {
  try {
    sessionStorage.setItem(CLAVE, JSON.stringify(r))
  } catch {
    /* sin almacenamiento: la próxima ficha sale de su ruta */
  }
}


/** Lo que se necesita de un módulo para saber si reúne una pantalla ajena (navegacion.ts `Modulo`). */
export interface ModuloConOpciones {
  id: string
  oculto?: boolean
  opciones: OpcionConRuta[]
}

/**
 * EL MÓDULO BAJO EL QUE SE MUESTRA UNA PANTALLA (T3 del Taller, 2026-11-29).
 *
 * Normalmente, el suyo. Pero desde que el Taller reúne a tres módulos, dos de ellos quedaron fuera del menú
 * (`oculto`) y sus páginas siguen montadas: entrar a una desde el Taller dejaba al usuario viendo la barra de un
 * módulo que ya no está en el menú, como si hubiera salido. Si el módulo de la pantalla está oculto y alguno de los
 * visibles tiene una sección activa en esta dirección, se muestra bajo ese: la barra no cambia y el camino se nota
 * continuo. Si ninguno la reúne, se queda con el suyo (sigue siendo su página).
 */
export function moduloQueReune(id: string, modulos: ModuloConOpciones[], ruta: string, consulta: URLSearchParams): string {
  const suyo = modulos.find((m) => m.id === id)
  if (suyo && !suyo.oculto) return id
  const reune = modulos.find((m) => !m.oculto && m.opciones.some((o) => !o.accion && opcionActiva(o, m.opciones, ruta, consulta)))
  return reune?.id ?? id
}
