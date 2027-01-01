/**
 * QUEDARSE EN EL MISMO LUGAR cuando un panel de la vista dividida cambia de ancho (2026-12-28; componentes/MarcoDividido.tsx).
 *
 * Edison, sobre el botón de maximizar un panel: «cuando hago clic aquí a veces no se queda donde ya estaba, se va al
 * principio; corregir esto en todos los módulos que usan esto». Medido en el informe de la Semana: a 2600 px del comienzo,
 * maximizar lo dejaba en 0, y volver también. El panel no se recarga: al pasar de 911 a 1828 px cruza un corte de
 * `useMediaQuery` y la pantalla se arma con otra disposición. Lo que desplazaba la ventana pasa a ser una columna con su
 * propio desplazamiento, recién montada y por eso en cero; y aun sin cambiar de disposición, los párrafos ocupan otro alto
 * y los mismos píxeles muestran otra cosa.
 *
 * Por eso el lugar no se guarda en píxeles ni por elemento, sino por lo que se estaba LEYENDO: qué había a un tercio del
 * alto (debajo de las barras fijas), reconocible por su `id` o por su texto aunque se haya vuelto a montar, y en qué
 * punto de él. Al cambiar el ancho se busca eso mismo y se pone a la misma altura; se insiste un momento, mientras la
 * pantalla termina de armarse, y se suelta en cuanto la persona toca algo.
 *
 * Corre una vez por panel, para todos los módulos: ninguna pantalla tiene que saberlo. Lo puro se prueba en
 * pruebas/mismoLugar.test.ts.
 */
import { enPanel } from './division.ts'

/** A qué altura de lo que se ve se mira qué se estaba leyendo: bajo las barras fijas de cualquier disposición. */
export const ALTURA = 1 / 3
/** Un cambio de ancho menor (la barra de desplazamiento que aparece) no mueve nada. */
const CAMBIO_MINIMO = 24
/** Hasta cuándo se insiste tras el último cambio de ancho, y desde cuándo basta con que esté quieto. Es tiempo en que el
 *  navegador PINTA: armar la otra disposición puede tenerlo ocupado más de un segundo, y eso no cuenta como espera. */
const INSISTE_MS = 2500
const QUIETO_MS = 600
const CUADRO_MAXIMO = 50

/** El tiempo que suma un cuadro: el que estuvo trabado suma lo de uno normal. */
export const tiempoDeCuadro = (antes: number, ahora: number): number => Math.min(CUADRO_MAXIMO, Math.max(0, ahora - antes))

/** Un `id` que se conserva al volver a montar: los de React y MUI (`:r1a:`, `mui-12`) son otros cada vez. */
export const idEstable = (id: string): boolean => Boolean(id) && !/:r[0-9a-z]+:|^mui-|^radix-|^«r/i.test(id)

/** El texto con que se reconoce un elemento: corto, sin espacios de más; vacío si no dice nada o dice demasiado. */
export function firmaDe(texto: string): string {
  const t = texto.replace(/\s+/g, ' ').trim()
  return t.length >= 3 && t.length <= 4000 ? t : ''
}

/** En qué parte de un elemento cae una altura: 0 es su comienzo y 1 su final. */
export const fraccionEn = (arriba: number, alto: number, y: number): number => (alto > 0 ? Math.min(1, Math.max(0, (y - arriba) / alto)) : 0)

/** Cuánto hay que desplazar para que ese punto del elemento quede a la altura `y`. */
export const desajuste = (arriba: number, alto: number, fraccion: number, y: number): number => arriba + alto * fraccion - y

/** De varios lugares parecidos (la misma frase dos veces), el más cercano a donde se estaba, en proporción del total. */
export function masCercano(lugares: number[], lugar: number): number {
  let mejor = -1
  lugares.forEach((x, i) => { if (mejor < 0 || Math.abs(x - lugar) < Math.abs(lugares[mejor] - lugar)) mejor = i })
  return mejor
}

interface Seña { el: Element; id: string; firma: string; fraccion: number }
interface Lugar {
  caja: Element
  señas: Seña[]
  proporcion: number
  /** Dónde quedó la caja al anotarla. Mientras siga ahí nadie se movió y la seña vale: ir y volver no acumula desvíos. */
  scroll: number
}

const raiz = () => document.scrollingElement ?? document.documentElement
const esCampo = (el: Element): el is HTMLInputElement | HTMLTextAreaElement => el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
/** El texto PROPIO de un elemento, no el de lo que contiene: basta para reconocerlo y no obliga a leer toda la página. */
function firmaPropia(el: Element): string {
  if (esCampo(el)) return firmaDe(el.value)
  for (const n of el.childNodes) if (n.nodeType === Node.TEXT_NODE) { const f = firmaDe((n as Text).data); if (f) return f }
  return ''
}
const aLaVista = (el: Element) => el.isConnected && el.getClientRects().length > 0

/** Lo visible de una caja que se desplaza, en coordenadas de la ventana. */
function marcoDe(caja: Element): { arriba: number; alto: number; izquierda: number; ancho: number } {
  if (caja === raiz()) return { arriba: 0, alto: window.innerHeight, izquierda: 0, ancho: window.innerWidth }
  const r = caja.getBoundingClientRect()
  const arriba = Math.max(0, r.top)
  return { arriba, alto: Math.max(0, Math.min(window.innerHeight, r.bottom) - arriba), izquierda: r.left, ancho: r.width }
}
const proporcionDe = (caja: Element, el?: Element) => {
  const total = Math.max(1, caja.scrollHeight)
  if (!el) return caja.scrollTop / Math.max(1, caja.scrollHeight - caja.clientHeight)
  return (el.getBoundingClientRect().top - marcoDe(caja).arriba + caja.scrollTop) / total
}
function seDesplaza(el: Element): boolean {
  if (el.scrollHeight <= el.clientHeight + 4) return false
  return el === raiz() || /auto|scroll|overlay/.test(getComputedStyle(el).overflowY)
}
function cajaDe(el: Element): Element {
  for (let x: Element | null = el.parentElement; x && x !== document.body; x = x.parentElement) if (seDesplaza(x)) return x
  return raiz()
}

/** Lo que se está leyendo en una caja: del elemento más pequeño a los que lo contienen. */
function leer(caja: Element): Lugar | null {
  const m = marcoDe(caja)
  if (m.alto < 40 || m.ancho < 40) return null
  const y = m.arriba + m.alto * ALTURA
  const señas: Seña[] = []
  // Un hueco entre dos campos no dice nada: se prueba un poco más abajo y a los lados.
  for (const [dx, dy] of [[0.5, 0], [0.3, 0], [0.5, 24], [0.3, 24], [0.7, 0], [0.5, 60]]) {
    const el = document.elementFromPoint(m.izquierda + m.ancho * dx, y + dy)
    if (!el || !caja.contains(el) || el === caja) continue
    for (let x: Element | null = el; x && x !== caja && x !== document.body; x = x.parentElement) {
      const id = idEstable(x.id) ? x.id : ''
      const firma = firmaPropia(x)
      if (!id && !firma) continue
      const r = x.getBoundingClientRect()
      señas.push({ el: x, id, firma, fraccion: fraccionEn(r.top, r.height, y) })
      if (señas.length >= 14) break
    }
    if (señas.length) break
  }
  return { caja, señas, proporcion: proporcionDe(caja), scroll: caja.scrollTop }
}

/** Los elementos que dicen exactamente eso, en un solo recorrido por los textos de la página. */
function queDicen(donde: Element, firma: string): Element[] {
  const iguales: Element[] = []
  const mismo = (t: string) => t.length >= firma.length && t.length < firma.length * 2 + 40 && firmaDe(t) === firma
  const textos = document.createTreeWalker(donde, NodeFilter.SHOW_TEXT)
  while (textos.nextNode()) {
    const n = textos.currentNode as Text
    if (mismo(n.data) && n.parentElement && aLaVista(n.parentElement)) iguales.push(n.parentElement)
  }
  for (const c of donde.querySelectorAll('input, textarea')) if (esCampo(c) && mismo(c.value) && aLaVista(c)) iguales.push(c)
  return iguales
}

/** Ese mismo contenido en la pantalla de ahora: el elemento si sigue montado; si no, el que tiene su `id` o su texto. Lo
 *  hallado queda en la seña: no se vuelve a buscar mientras siga montado. `buscar`: si toca recorrer los textos. */
function hallar(l: Lugar, s: Seña, buscar = true): Element | null {
  if (aLaVista(s.el)) return s.el
  let el: Element | null = s.id ? document.getElementById(s.id) : null
  if (!el && s.firma && buscar) {
    // Un texto que se repite («Agregar nota») se busca dentro de lo que lo contenía, si eso tiene un `id` que lo reconozca.
    const dentro = l.señas.slice(l.señas.indexOf(s) + 1).find((x) => x.id)
    const iguales = queDicen((dentro && document.getElementById(dentro.id)) || document.body, s.firma)
    el = iguales[masCercano(iguales.map((x) => proporcionDe(cajaDe(x), x)), l.proporcion)] ?? null
  }
  if (!el || !aLaVista(el)) return null
  s.el = el
  return el
}

/** Pone lo que se leía a la misma altura. Devuelve si hay que seguir: algo se movió, o lo leído todavía no aparece. */
function volverA(l: Lugar, buscar: boolean): boolean {
  for (const s of l.señas) {
    const el = hallar(l, s, buscar)
    if (!el) continue
    const caja = cajaDe(el)
    const m = marcoDe(caja)
    if (m.alto < 40) continue
    const r = el.getBoundingClientRect()
    const falta = desajuste(r.top, r.height, s.fraccion, m.arriba + m.alto * ALTURA)
    if (Math.abs(falta) < 2) return false
    const antes = caja.scrollTop
    caja.scrollTo({ top: antes + falta, behavior: 'instant' })
    return Math.abs(caja.scrollTop - antes) >= 1
  }
  // Nada de lo que se leía está (una tabla que solo pinta sus filas a la vista): por proporción, en su misma caja.
  if (l.caja.isConnected) l.caja.scrollTo({ top: l.proporcion * Math.max(0, l.caja.scrollHeight - l.caja.clientHeight), behavior: 'instant' })
  return true
}

let iniciado = false
export function iniciarMismoLugar(): void {
  if (iniciado || typeof window === 'undefined' || !enPanel()) return
  iniciado = true
  // Las cajas que la persona desplazó, la última al final. Cada una con lo que se lee en ella.
  const lugares = new Map<Element, Lugar>()
  let ancho = window.innerWidth
  let reponiendo = false
  let reloj: ReturnType<typeof setTimeout> | undefined
  const pendientes = new Set<Element>()

  const otroAncho = () => Math.abs(window.innerWidth - ancho) >= CAMBIO_MINIMO
  const anotar = () => {
    if (reponiendo || otroAncho()) return
    for (const caja of pendientes) {
      const era = lugares.get(caja)
      if (era && Math.abs(era.scroll - caja.scrollTop) < 2) continue
      lugares.delete(caja)
      const l = caja.isConnected && caja.scrollTop > 0 ? leer(caja) : null
      if (l) lugares.set(caja, l)
    }
    pendientes.clear()
    for (const caja of [...lugares.keys()]) if (!caja.isConnected || lugares.size > 4) lugares.delete(caja)
  }
  document.addEventListener('scroll', (e) => {
    if (reponiendo || otroAncho()) return
    pendientes.add(e.target === document ? raiz() : (e.target as Element))
    clearTimeout(reloj)
    reloj = setTimeout(anotar, 120)
  }, { capture: true, passive: true })
  // El botón que maximiza está en este panel: lo que falte por anotar se anota antes de que cambie el ancho.
  document.addEventListener('pointerdown', anotar, { capture: true, passive: true })

  let parar: (() => void) | null = null
  window.addEventListener('resize', () => {
    if (!otroAncho() || !window.innerWidth) return
    ancho = window.innerWidth
    clearTimeout(reloj)
    pendientes.clear()
    parar?.()
    if (!lugares.size) return
    reponiendo = true
    let antes = performance.now()
    let pasado = 0
    let quieto = 0
    let busco = 0
    let cuadro = 0
    const listo = () => {
      cancelAnimationFrame(cuadro)
      for (const x of SUELTAN) window.removeEventListener(x, listo, true)
      parar = null
      reponiendo = false
      // Lo que ahora se desplaza puede ser otra caja: la seña es la misma, puesta en ella.
      const antiguos = [...lugares.values()]
      lugares.clear()
      for (const l of antiguos) {
        const el = l.señas.map((x) => hallar(l, x)).find(Boolean)
        const caja = el ? cajaDe(el) : l.caja
        if (caja.isConnected) lugares.set(caja, { ...l, caja, scroll: caja.scrollTop })
      }
    }
    const SUELTAN = ['wheel', 'touchstart', 'pointerdown', 'keydown']
    for (const x of SUELTAN) window.addEventListener(x, listo, { capture: true, passive: true })
    parar = listo
    const seguir = () => {
      const ahora = performance.now()
      const suma = tiempoDeCuadro(antes, ahora)
      antes = ahora
      pasado += suma
      quieto += suma
      const buscar = ahora - busco > 150
      if (buscar) busco = ahora
      for (const l of lugares.values()) if (volverA(l, buscar)) quieto = 0
      if (pasado > INSISTE_MS || quieto > QUIETO_MS) { listo(); return }
      cuadro = requestAnimationFrame(seguir)
    }
    cuadro = requestAnimationFrame(seguir)
  })
}
