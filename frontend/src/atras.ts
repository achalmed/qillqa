/**
 * ATRÁS CIERRA LO ABIERTO (2026-11-13, Edison: «trabajar desde el celular fue horrible… debe sentirse como un APK»).
 *
 * En Android el gesto o botón Atrás cierra primero lo último que se abrió (un diálogo, un menú, una hoja, un visor) y
 * recién después vuelve a la pantalla anterior. En Qillqa ningún diálogo dejaba entrada en el historial: Atrás salía de
 * la pantalla con el formulario abierto y se perdía lo escrito. Arreglarlo diálogo por diálogo eran cientos de cambios
 * en 14 módulos; esto lo hace UNA vez para todos:
 *
 *   · Vigila los `MuiModal-root` que MUI pone en `<body>` (Dialog, Drawer temporal, Menu, Popover, el menú de un Select).
 *   · Al abrirse uno apila una entrada en el historial (la misma dirección, con la marca `qillqaAbierto`).
 *   · Atrás saca esa entrada; aquí se cierra el de arriba con un Escape, que es el camino que cada diálogo ya atiende
 *     (`onClose(…, 'escapeKeyDown')`). Si el diálogo no se deja cerrar con Escape (una confirmación obligatoria), se
 *     vuelve a apilar la entrada y la pantalla no se va.
 *   · Si se cierra por su cuenta (la X, el telón, una opción), saca su entrada sin que se note, salvo que algo haya
 *     navegado mientras tanto: entonces la entrada queda debajo, apunta a la misma pantalla y no molesta.
 *   · Quien ya maneja Atrás por su cuenta (el visor rápido de la bandeja apila `qillqaVisorRapido`) se respeta: si en
 *     el cuadro siguiente a abrirse el historial cambió, no se apila otra entrada. `data-sin-atras` en el diálogo lo
 *     deja fuera a mano.
 *   · Las entradas se CUENTAN (2026-11-16, recorrido del 2026-11-17: guardar una ficha «Desde un pasaje del acervo»
 *     sacó la pantalla). `history.state` no basta para decidir un `history.back()`: sigue siendo el de antes mientras un
 *     retroceso anterior no termina (dos diálogos que se cierran a la vez dejaban una entrada huérfana) y cualquiera que
 *     apile `{ ...history.state }` copia la marca a una entrada que no es nuestra. Con la Navigation API cada entrada
 *     propia se conoce por su `key` y solo se retrocede si la entrada que quedará arriba, descontados los retrocesos
 *     pendientes, es la del diálogo que se cierra; sin ella, solo si no hay ninguno pendiente.
 *   · Dentro de un PANEL de la vista dividida NO corre (2026-12-11): los paneles comparten un solo historial, y el
 *     `history.back()` con que un menú saca su entrada al cerrarse deshacía la navegación de OTRO panel («Abrir al
 *     lado» abría el documento y a los 200 ms el panel volvía a lo anterior). La división solo existe en pantallas
 *     anchas, donde no hay gesto Atrás que atender (src/historialPanel.ts).
 */
import { enPanel } from './division.ts'

const MARCA = 'qillqaAbierto'

interface Abierto {
  el: HTMLElement
  /** Número de su entrada en el historial, o 0 si no tiene (otro la maneja o ya se consumió). */
  entrada: number
  /** La `key` y la dirección de su entrada en la Navigation API, si el navegador la tiene. */
  clave?: string
  url?: string | null
}

/** Lo poco de la Navigation API que se usa (Chrome y Edge la tienen; si falta, se decide por `history.state`). */
interface Navegacion {
  currentEntry: { key: string; index: number; url: string | null } | null
  entries(): { key: string; url: string | null }[]
}

let abiertos: Abierto[] = []
let vigia: MutationObserver | null = null
let siguiente = 1
/** Retrocesos pedidos por aquí cuyo `popstate` aún no llegó (cada `history.back()` trae uno). */
let popsPropios = 0
/** Las `key` de las entradas que apiló este gancho: solo esas se saltan al volver sobre ellas. */
const propias = new Set<string>()

const estado = () => (window.history.state ?? {}) as Record<string, unknown>
const navegacion = (): Navegacion | null => {
  const n = (window as unknown as { navigation?: Navegacion }).navigation
  return n && typeof n.entries === 'function' && n.currentEntry ? n : null
}
const claveActual = (): string | undefined => navegacion()?.currentEntry?.key

/**
 * ¿La entrada de `a` es la que queda arriba una vez hechos los retrocesos pendientes, y sigue siendo suya? Solo entonces
 * se la saca. Suya = la misma `key` (una ajena que copió la marca tiene otra) y nadie la reemplazó: un `replaceState`
 * conserva la `key`, pero el del router (cambiar la consulta al cerrar un diálogo, `Informe.tsx::cambiarMaestro`) le
 * quita la marca y la dirección cambia; sacarla desharía ese cambio.
 */
function esLaDeArriba(a: Abierto): boolean {
  const nav = navegacion()
  if (nav && a.clave) {
    const i = (nav.currentEntry?.index ?? -1) - popsPropios
    const e = i >= 0 ? nav.entries()[i] : undefined
    if (!e || e.key !== a.clave) return false
    // Arriba de verdad, su estado se lee; debajo de un retroceso en camino, solo su dirección.
    return popsPropios === 0 ? estado()[MARCA] === a.entrada : e.url === a.url
  }
  // Sin la Navigation API: `history.state` solo dice la verdad si no hay un retroceso en camino.
  return popsPropios === 0 && estado()[MARCA] === a.entrada
}

function retroceder(): void {
  popsPropios += 1
  window.history.back()
}

function esModalAbierto(el: Element): el is HTMLElement {
  return (
    el instanceof HTMLElement &&
    el.classList.contains('MuiModal-root') &&
    !el.classList.contains('MuiModal-hidden') &&
    !el.hasAttribute('data-sin-atras') &&
    !el.querySelector('[data-sin-atras]')
  )
}

function apilar(a: Abierto): void {
  a.entrada = siguiente++
  window.history.pushState({ ...estado(), [MARCA]: a.entrada }, '')
  const actual = navegacion()?.currentEntry
  a.clave = actual?.key
  a.url = actual?.url
  if (a.clave) propias.add(a.clave)
}

function revisar(): void {
  const ahora = [...document.body.children].filter(esModalAbierto)
  // Los que se cerraron: si su entrada sigue arriba, se saca sin que el router se entere de nada nuevo.
  const cerrados = abiertos.filter((a) => !ahora.includes(a.el))
  abiertos = abiertos.filter((a) => ahora.includes(a.el))
  // Del de más arriba al de más abajo: cada uno saca su entrada si es la que queda arriba tras los anteriores.
  for (const a of cerrados.reverse()) {
    if (a.entrada && esLaDeArriba(a)) retroceder()
  }
  // Los nuevos: se mira el historial en el cuadro siguiente (el visor rápido apila el suyo en un efecto).
  for (const el of ahora) {
    if (abiertos.some((a) => a.el === el)) continue
    const a: Abierto = { el, entrada: 0 }
    abiertos.push(a)
    // Un Modal con `keepMounted` se cierra cambiando su clase, sin salir del <body>: se vigila solo a él.
    vigia?.observe(el, { attributes: true, attributeFilter: ['class'] })
    const antes = window.history.state
    const claveAntes = claveActual()
    window.setTimeout(() => {
      if (!abiertos.includes(a) || !el.isConnected) return
      // Otro apiló su propia entrada (el visor rápido): él maneja Atrás. Con la Navigation API se mira la entrada, no el
      // objeto de estado, que un `replaceState` (el router al cambiar la consulta) también cambia sin apilar nada.
      const otra = claveAntes !== undefined ? claveActual() !== claveAntes : window.history.state !== antes
      if (otra) return
      apilar(a)
    }, 60)
  }
}

function alVolver(): void {
  if (popsPropios > 0) {
    popsPropios -= 1
    return
  }
  const arriba = [...abiertos].reverse().find((a) => a.entrada && a.el.isConnected)
  if (!arriba) {
    // Se llegó a una entrada nuestra que quedó debajo (el menú navegó antes de cerrarse): no hay nada que cerrar con
    // ella, así que se la salta y un solo Atrás sigue retrocediendo como se espera. Con la Navigation API, solo si la
    // entrada es de verdad nuestra: una ajena que copió la marca es la pantalla de otro y no se salta.
    const clave = claveActual()
    if (clave !== undefined ? propias.has(clave) : Boolean(estado()[MARCA])) retroceder()
    return
  }
  arriba.entrada = 0 // su entrada ya salió con este Atrás
  arriba.el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }))
  // Un diálogo que no se cierra con Escape (p. ej. una confirmación obligatoria): Atrás no debe sacar la pantalla.
  window.setTimeout(() => {
    if (arriba.el.isConnected && esModalAbierto(arriba.el) && abiertos.includes(arriba) && !arriba.entrada) apilar(arriba)
  }, 450)
}

let iniciado = false

/** Se llama una vez al arrancar (main.tsx). */
export function iniciarAtrasCierra(): void {
  if (iniciado || typeof window === 'undefined' || !('MutationObserver' in window)) return
  iniciado = true
  if (enPanel()) return
  // Si la página se abrió (o recargó) sobre una entrada nuestra, no hay nada abierto que cerrar con ella.
  if (estado()[MARCA]) {
    const { [MARCA]: _quitar, ...resto } = estado()
    window.history.replaceState(resto, '')
  }
  vigia = new MutationObserver(revisar)
  vigia.observe(document.body, { childList: true })
  window.addEventListener('popstate', alVolver)
}
