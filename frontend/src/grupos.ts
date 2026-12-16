/**
 * GRUPOS DE TRABAJO de la vista dividida (2026-12-13). Edison: «que este grupo sea un perfil de trabajo y pueda crear
 * otros grupos, u otro solo de inicio sin grupo, de manera que pueda moverme entre grupos según el trabajo que esté
 * haciendo». Un grupo es una división con nombre (división.ts): sus paneles, dónde iba cada uno, la disposición y los
 * tamaños. Mientras se trabaja en un grupo, lo que se mueve se le va guardando; al pasar a otro, este queda como se
 * dejó. «Sin grupo» es la vista libre de siempre, que también se recuerda.
 *
 * Qué grupo es el de la pantalla lo dice la propia división (`division.grupo`): una división nueva no pertenece a
 * ninguno. Aquí, lo puro y su almacén (por aparato, como la división). Pruebas en `pruebas/grupos.test.ts`.
 */
import { dividir, guardarDivision, moduloDeRuta, normalizar, type Disposicion, type Division } from './division.ts'

export interface Grupo {
  id: string
  nombre: string
  division: Division
  /** La vista GUARDADA del grupo («Guardar esta vista en el grupo»): a ella se vuelve cuando se desordenó. */
  fijada?: Division
}

export interface Grupos {
  lista: Grupo[]
  /** La vista libre (sin grupo), como se dejó la última vez. */
  libre?: Division
}

export const MAX_GRUPOS = 12
const LARGO_NOMBRE = 40

/** Una división ya armada con estas pantallas, para un grupo de base. */
function armar(id: string, disposicion: Disposicion, rutas: string[]): Division {
  const d = dividir(rutas[0], disposicion, rutas.length)
  return { ...d, paneles: d.paneles.map((p, i) => ({ ...p, ruta: rutas[i] })), grupo: id }
}

/**
 * Los cinco grupos con los que se empieza (se pueden renombrar, cambiar y eliminar): el trabajo de cada día de un
 * despacho, cada uno con los módulos que se consultan juntos.
 */
export const GRUPOS_BASE: readonly Grupo[] = [
  { id: 'semana', nombre: 'Semana de representación', division: armar('semana', 'cuadricula', ['/agenda', '/documentos', '/hojas', '/directorio']) },
  { id: 'correspondencia', nombre: 'Correspondencia', division: armar('correspondencia', 'izquierda', ['/recibidos', '/documentos', '/tareas']) },
  { id: 'redaccion', nombre: 'Redacción de oficios', division: armar('redaccion', 'columnas', ['/documentos', '/directorio']) },
  { id: 'proyectos', nombre: 'Proyectos de ley', division: armar('proyectos', 'izquierda', ['/proyectos', '/inteligencia/taller', '/hojas']) },
  { id: 'seguimiento', nombre: 'Agenda y seguimiento', division: armar('seguimiento', 'columnas', ['/agenda', '/tareas', '/chat']) },
]

const limpiarNombre = (n: string): string => n.replace(/\s+/g, ' ').trim().slice(0, LARGO_NOMBRE)

/** Lo guardado, saneado. Sin nada guardado (primera vez en este aparato), los grupos de base. */
export function normalizarGrupos(crudo: unknown): Grupos {
  if (!crudo || typeof crudo !== 'object') return { lista: GRUPOS_BASE.slice() }
  const c = crudo as Partial<Grupos>
  const vistos = new Set<string>()
  const lista: Grupo[] = []
  for (const g of Array.isArray(c.lista) ? c.lista : []) {
    const division = normalizar(g?.division)
    const nombre = typeof g?.nombre === 'string' ? limpiarNombre(g.nombre) : ''
    if (!division || !nombre || typeof g.id !== 'string' || !g.id || vistos.has(g.id) || lista.length >= MAX_GRUPOS) continue
    vistos.add(g.id)
    const fijada = normalizar(g.fijada)
    lista.push({ id: g.id, nombre, division: { ...division, grupo: g.id }, ...(fijada ? { fijada: { ...fijada, grupo: g.id } } : {}) })
  }
  const libre = normalizar(c.libre)
  return { lista, ...(libre ? { libre: sinGrupo(libre) } : {}) }
}

function sinGrupo(d: Division): Division {
  const { grupo: _g, ...resto } = d
  return resto
}

/** El grupo de una división, si sigue existiendo. */
export const grupoDe = (g: Grupos, d: Division | null): Grupo | null => g.lista.find((x) => x.id === d?.grupo) ?? null

/** Lo que cambió en la pantalla se guarda en su grupo; sin grupo (o si se eliminó), en la vista libre. */
export function anotar(g: Grupos, d: Division): Grupos {
  if (grupoDe(g, d)) return { ...g, lista: g.lista.map((x) => (x.id === d.grupo ? { ...x, division: d } : x)) }
  return { ...g, libre: sinGrupo(d) }
}

/**
 * Guardar la vista de la pantalla como la del grupo (2026-12-13, Edison: «una opción para guardar los ajustes de vista
 * que haga en el grupo: ajustar anchos, agregar más módulos, de manera que lo que personalizo quede guardado»). El grupo
 * sigue recordando cómo se dejó al salir; esta es, además, la vista a la que se puede volver de un toque.
 */
export function fijarVista(g: Grupos, id: string, d: Division): Grupos {
  const division = { ...d, grupo: id }
  return { ...g, lista: g.lista.map((x) => (x.id === id ? { ...x, division, fijada: division } : x)) }
}

/** La vista guardada de un grupo: la que se fijó o, en uno de base que nunca se guardó, la de fábrica. */
export const vistaFijada = (x: Grupo): Division | null => x.fijada ?? GRUPOS_BASE.find((b) => b.id === x.id)?.division ?? null

/** Lo que distingue una vista de otra para quien la mira: disposición, tamaños y la pantalla de cada panel. */
const huella = (d: Division): string => JSON.stringify([d.disposicion, d.partes, d.corte, d.paneles.map((p) => p.ruta)])

/** ¿La pantalla ya no es la vista guardada del grupo? (para ofrecer guardarla o volver a ella). */
export function cambioLaVista(x: Grupo, d: Division): boolean {
  const f = vistaFijada(x)
  return !f || huella(f) !== huella(d)
}

/**
 * La misma división con identificadores de panel NUEVOS (desde `base + 1`): al cambiar de grupo los paneles del
 * anterior deben irse y los del nuevo nacer, y el marco distingue un iframe de otro por su `id`.
 */
export function conIdsDesde(d: Division, base: number): Division {
  const nuevo = new Map(d.paneles.map((p, i) => [p.id, base + 1 + i]))
  const de = (id: number | undefined) => (id === undefined ? undefined : nuevo.get(id))
  const { maximizado, junto, ...resto } = d
  const m = de(maximizado)
  const j = de(junto)
  return {
    ...resto,
    paneles: d.paneles.map((p) => ({ ...p, id: nuevo.get(p.id)! })),
    activo: de(d.activo) ?? base + 1,
    ...(m !== undefined ? { maximizado: m } : {}),
    ...(m !== undefined && j !== undefined ? { junto: j } : {}),
  }
}

/** La división con la que se entra a un grupo (`null`: sin grupo, la vista libre o dos paneles en el Inicio). */
export function divisionDe(g: Grupos, id: string | null): Division | null {
  if (id === null) return g.libre ?? dividir('/', 'columnas')
  return g.lista.find((x) => x.id === id)?.division ?? null
}

/** Un grupo nuevo con la vista de la pantalla. Devuelve los grupos y la división, ya de ese grupo. */
export function crearGrupo(g: Grupos, id: string, nombre: string, d: Division): { grupos: Grupos; division: Division } {
  if (g.lista.length >= MAX_GRUPOS || g.lista.some((x) => x.id === id)) return { grupos: g, division: d }
  const division = { ...d, grupo: id }
  return { grupos: { ...g, lista: [...g.lista, { id, nombre: limpiarNombre(nombre) || `Grupo ${g.lista.length + 1}`, division, fijada: division }] }, division }
}

/** Otro nombre; uno vacío no cambia nada. */
export function renombrarGrupo(g: Grupos, id: string, nombre: string): Grupos {
  const n = limpiarNombre(nombre)
  return n ? { ...g, lista: g.lista.map((x) => (x.id === id ? { ...x, nombre: n } : x)) } : g
}

/** Eliminar un grupo: solo se va su nombre; si era el de la pantalla, lo que se ve pasa a ser la vista libre. */
export const eliminarGrupo = (g: Grupos, id: string): Grupos => ({ ...g, lista: g.lista.filter((x) => x.id !== id) })

/** Los grupos de base que ya no están (se eliminaron): se pueden volver a traer. */
export const baseQueFalta = (g: Grupos): Grupo[] => GRUPOS_BASE.filter((b) => !g.lista.some((x) => x.id === b.id)).slice(0, MAX_GRUPOS - g.lista.length)

const CLAVE = 'qillqa_grupos'

export function leerGrupos(): Grupos {
  try {
    const crudo = globalThis.localStorage?.getItem(CLAVE)
    return normalizarGrupos(crudo ? JSON.parse(crudo) : null)
  } catch {
    return normalizarGrupos(null)
  }
}

export function guardarGrupos(g: Grupos): void {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(g))
  } catch {
    /* sin almacenamiento no hay grupos que recordar */
  }
}

// LOS GRUPOS EN LA CUENTA (2026-12-13, Edison: «que los grupos se guarden también en mis otros dispositivos»). El equipo
// sigue abriendo con su copia (sin red no se pierde nada); el servidor guarda la última (`/api/vista/grupos`) con la
// hora en que cambió, y entre dos equipos gana el cambio más reciente.
const CLAVE_EN = 'qillqa_grupos_en'

/** Cuándo cambiaron los grupos en ESTE equipo (ms); 0 si nunca se tocaron aquí. */
export function leerCuando(): number {
  try {
    return Number(globalThis.localStorage?.getItem(CLAVE_EN)) || 0
  } catch {
    return 0
  }
}

export function guardarCuando(en: number): void {
  try {
    localStorage.setItem(CLAVE_EN, String(en))
  } catch {
    /* sin almacenamiento, este equipo no recuerda cuándo cambió */
  }
}

/** ¿Lo que se va a guardar dice algo distinto de lo ya guardado en este equipo? (Anotar la misma vista no es un cambio.) */
export function cambiaronLosGrupos(g: Grupos): boolean {
  try {
    return JSON.stringify(g) !== globalThis.localStorage?.getItem(CLAVE)
  } catch {
    return true
  }
}

/**
 * Qué hacer al comparar este equipo con la cuenta: `adoptar` lo del servidor si es más nuevo, `subir` lo de aquí si lo
 * es o si la cuenta aún no tiene nada, `nada` si están a la par o no hay nada que decir. Pura.
 */
export function compararConLaCuenta(local: number, remoto: { grupos: unknown; en: number }): 'adoptar' | 'subir' | 'nada' {
  const hay = remoto.grupos !== null && remoto.grupos !== undefined
  if (hay && remoto.en > local) return 'adoptar'
  if (local > 0 && (!hay || local > remoto.en)) return 'subir'
  return 'nada'
}

// Cómo se llama en pantalla el módulo de una ruta cuando su primer tramo no lo dice.
const NOMBRE_MODULO: Record<string, string> = {
  '': 'Inicio', recibidos: 'Mesa de Partes', inteligencia: 'Investigación', informes: 'Semana', fototeca: 'Mediateca', proyectos: 'Proyectos de ley',
}

/** Qué hay en un grupo, en una línea: el módulo de cada panel («Agenda · Documentos · Hojas · Directorio»). */
export function resumenDe(d: Division): string {
  return d.paneles.map((p) => {
    const m = moduloDeRuta(p.ruta)
    return NOMBRE_MODULO[m] ?? m.charAt(0).toUpperCase() + m.slice(1).replace(/-/g, ' ')
  }).join(' · ')
}

/** La vista de la que se salió (2026-12-13, Edison: «salir me lleva al Inicio, y en el Inicio quiero volver rápidamente
 *  al grupo»): el id del grupo, o vacío si era la vista libre. El Inicio ofrece volver a ella. */
const CLAVE_ULTIMA = 'qillqa_division_ultima'
export function recordarSalida(grupo: string | null): void {
  try { localStorage.setItem(CLAVE_ULTIMA, grupo ?? '') } catch { /* sin almacenamiento */ }
}
/** A dónde se puede volver: el grupo (o la vista libre) que se dejó, si sigue existiendo. Pura sobre lo leído. */
export function vistaParaVolver(g: Grupos, marca: string | null): { id: string | null; nombre: string } | null {
  if (marca === null) return null
  if (marca === '') return g.libre ? { id: null, nombre: '' } : null
  const x = g.lista.find((y) => y.id === marca)
  return x ? { id: x.id, nombre: x.nombre } : null
}
export function ultimaVista(): { id: string | null; nombre: string } | null {
  try { return vistaParaVolver(leerGrupos(), localStorage.getItem(CLAVE_ULTIMA)) } catch { return null }
}

/** Entrar a un grupo desde la ventana SIN dividir: se guarda su vista y la ventana abre ya repartida. */
export function entrarAGrupo(id: string | null): void {
  const d = divisionDe(leerGrupos(), id)
  if (!d) return
  guardarDivision(d)
  // A la dirección del grupo, no una recarga: con la de ahora, la división la tomaría por un enlace recién abierto.
  window.location.assign(d.afuera)
}
