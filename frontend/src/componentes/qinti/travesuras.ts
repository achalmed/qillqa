/**
 * LAS TRAVESURAS DE QINTI (2026-11-24, Edison). No cambian la página: las letras se esconden con el CSS Custom Highlight API (el texto
 * sigue en su sitio para React, el lector de pantalla y el portapapeles) y lo que se ve volar o caer son copias sueltas encima.
 * Hace una sola y se queda así hasta que la persona hace algo; entonces devuelve las letras y no queda rastro. Reglas: src/qinti.ts.
 */
import { BOCADOS, comestible, conLetras, type Travesura } from '../../qinti'

const HL = 'qinti-comidas'
interface Letra { rango: Range; caja: DOMRect; texto: string; estilo: CSSStyleDeclaration }
interface ConHighlights { highlights?: Map<string, unknown> }
type Constructor = new (...r: Range[]) => { add: (r: Range) => void; delete: (r: Range) => boolean; clear: () => void }

/** Lo que el dueño de Qinti (Qinti.tsx) le presta a una travesura. */
export interface Manos {
  /** Lleva la punta del pico a un punto de la pantalla, en `ms`. */
  irA: (x: number, y: number, ms: number) => void
  gesto: (g: 'vuela' | 'contenta' | 'curiosa' | 'columpio' | 'picotea' | 'dormida' | 'quieta') => void
  /** Dónde está su pico ahora. */
  boca: () => { x: number; y: number }
  senal: AbortSignal
}

const registro = (): Map<string, unknown> | undefined => (CSS as unknown as ConHighlights).highlights
const Resaltado = (): Constructor | undefined => (globalThis as unknown as { Highlight?: Constructor }).Highlight
/** ¿El navegador sabe esconder letras sin tocar la página? Sin eso, las travesuras son de las otras. */
export const sabeEsconder = (): boolean => Boolean(registro() && Resaltado())

const PROHIBIDO = 'input, textarea, select, table, code, pre, canvas, iframe, svg, [contenteditable], [role=dialog], [role=menu], [role=textbox], .ProseMirror, [data-sin-travesuras], [aria-hidden=true]'
const pausa = (ms: number, s: AbortSignal) => new Promise<void>((ok, no) => {
  if (s.aborted) return no(new DOMException('', 'AbortError'))
  const t = window.setTimeout(ok, ms)
  s.addEventListener('abort', () => { window.clearTimeout(t); no(new DOMException('', 'AbortError')) }, { once: true })
})

/** Las palabras visibles que puede comerse: rótulos y descripciones, no lo que se escribe ni lo que se tabula. */
function palabras(): Letra[][] {
  const salida: Letra[][] = []
  const raiz = document.querySelector('main') ?? document.body
  const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT)
  while (w.nextNode() && salida.length < 160) {
    const n = w.currentNode as Text
    const p = n.parentElement
    if (!p || p.closest(PROHIBIDO) || !/\p{L}{4,}/u.test(n.data)) continue
    const estilo = getComputedStyle(p)
    if (estilo.visibility === 'hidden' || Number(estilo.opacity) < 0.3 || parseFloat(estilo.fontSize) < 12) continue
    for (const m of n.data.matchAll(/\p{L}{4,14}/gu)) {
      const letras: Letra[] = []
      for (let i = m.index; i < m.index + m[0].length; i++) {
        if (!comestible(n.data[i])) continue
        const rango = document.createRange()
        rango.setStart(n, i)
        rango.setEnd(n, i + 1)
        letras.push({ rango, caja: rango.getBoundingClientRect(), texto: n.data[i], estilo })
      }
      const c = letras[0]?.caja
      const z = letras[letras.length - 1]?.caja
      if (!c || !z || c.width < 2 || c.top < 70 || z.bottom > window.innerHeight - 90 || c.left < 40 || z.right > window.innerWidth - 90 || Math.abs(c.top - z.top) > 3) continue
      // Que se vea de verdad (no cortada por «…» ni tapada por otra cosa).
      const en = document.elementFromPoint(z.left + z.width / 2, z.top + z.height / 2)
      if (en && (en === p || p.contains(en) || en.contains(p))) salida.push(letras)
    }
  }
  return salida
}

/** La copia suelta de una letra, para que vuele o caiga. */
function copia(l: Letra, capa: HTMLElement): HTMLElement {
  const s = document.createElement('span')
  s.textContent = l.texto
  Object.assign(s.style, { position: 'fixed', left: `${l.caja.left}px`, top: `${l.caja.top}px`, width: `${l.caja.width}px`, height: `${l.caja.height}px`, lineHeight: `${l.caja.height}px`,
    font: l.estilo.font, color: l.estilo.color, letterSpacing: l.estilo.letterSpacing, textTransform: l.estilo.textTransform, pointerEvents: 'none', whiteSpace: 'pre', willChange: 'transform' })
  s.style.lineHeight = `${l.caja.height}px`
  capa.append(s)
  return s
}

const elegir = (cuantas: number, azar = Math.random): Letra[] => {
  const todas = palabras()
  if (!todas.length) return []
  // Unas cuantas palabras cercanas: empieza por una al azar y sigue por las de al lado.
  const i = Math.floor(azar() * todas.length)
  const salida: Letra[] = []
  for (let k = 0; k < todas.length && salida.length < cuantas; k++) salida.push(...todas[(i + k) % todas.length])
  return salida.slice(0, cuantas)
}

/** Comido o tumbado: con qué devolverlo a su sitio. */
interface Hecha { letra: Letra; suelta?: HTMLElement }
type Anotar = (h: Hecha) => void

async function comer(m: Manos, capa: HTMLElement, anotar: Anotar) {
  // De la última a la primera de cada palabra: va comiendo hacia donde mira su pico, sin apuro.
  const porLinea: Letra[][] = []
  for (const l of elegir(BOCADOS.comer)) {
    const u = porLinea[porLinea.length - 1]
    if (u && Math.abs(u[u.length - 1].caja.top - l.caja.top) < 3 && l.caja.left - u[u.length - 1].caja.right < 24) u.push(l)
    else porLinea.push([l])
  }
  for (const linea of porLinea) {
    const primera = linea[linea.length - 1]
    m.gesto('vuela')
    m.irA(primera.caja.right, primera.caja.top + primera.caja.height / 2, 1700)
    await pausa(1750, m.senal)
    m.gesto('curiosa')
    await pausa(900, m.senal)
    for (const l of [...linea].reverse()) {
      m.irA(l.caja.left + l.caja.width * 0.7, l.caja.top + l.caja.height / 2, 420)
      m.gesto('quieta')
      await pausa(460, m.senal)
      m.gesto('picotea')
      await pausa(260, m.senal)
      const s = copia(l, capa)
      anotar({ letra: l })
      s.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateX(6px) scale(.15) rotate(40deg)', opacity: 0 }], { duration: 420, easing: 'ease-in', fill: 'forwards' })
      await pausa(430, m.senal)
      s.remove()
      // Mastica.
      m.gesto('contenta')
      await pausa(700, m.senal)
    }
  }
}

async function tumbar(m: Manos, capa: HTMLElement, anotar: Anotar) {
  for (const l of elegir(BOCADOS.tumbar)) {
    m.gesto('vuela')
    m.irA(l.caja.right, l.caja.top + l.caja.height / 2, 620)
    await pausa(680, m.senal)
    m.gesto('picotea')
    await pausa(380, m.senal)
    const s = copia(l, capa)
    anotar({ letra: l, suelta: s })
    const piso = window.innerHeight - l.caja.bottom - 6
    const giro = (Math.random() - 0.5) * 200
    const lado = (Math.random() - 0.5) * 60
    s.animate([
      { transform: 'none', easing: 'cubic-bezier(.5, 0, .9, .6)' }, { transform: `translate(${lado}px, ${piso}px) rotate(${giro}deg)`, offset: 0.74, easing: 'ease-out' },
      { transform: `translate(${lado * 1.15}px, ${piso - 18}px) rotate(${giro * 1.1}deg)`, offset: 0.86, easing: 'ease-in' }, { transform: `translate(${lado * 1.25}px, ${piso}px) rotate(${giro * 1.2}deg)` },
    ], { duration: 1500, fill: 'forwards' })
    await pausa(1250, m.senal)
  }
}

async function columpio(m: Manos) {
  // Cabeza abajo, colgada de la barra de arriba, meciéndose un rato: las patas quedan a ras de su borde.
  const barra = Math.max(12, document.querySelector('.MuiAppBar-root')?.getBoundingClientRect().bottom ?? 54)
  m.gesto('vuela')
  m.irA(window.innerWidth * (0.3 + Math.random() * 0.4), barra - 12, 1700)
  await pausa(1750, m.senal)
  m.gesto('columpio')
  await pausa(14_000, m.senal)
}

/** Una sola palabra, de las largas. */
const palabra = (cuantas: number): Letra[] => {
  const todas = palabras().filter((x) => x.length >= 5 && x.length <= cuantas)
  return todas.length ? todas[Math.floor(Math.random() * todas.length)] : []
}
const acercarse = async (m: Manos, l: Letra, ms = 1700) => {
  m.gesto('vuela')
  m.irA(l.caja.right, l.caja.top + l.caja.height / 2, ms)
  await pausa(ms + 60, m.senal)
  m.gesto('curiosa')
  await pausa(900, m.senal)
}
const centro = (l: Letra) => l.caja.left + l.caja.width / 2

/** Pone una palabra de cabeza. */
async function voltear(m: Manos, capa: HTMLElement, anotar: Anotar) {
  const ls = palabra(BOCADOS.voltear)
  if (!ls.length) return columpio(m)
  await acercarse(m, ls[ls.length - 1])
  const eje = (ls[0].caja.left + ls[ls.length - 1].caja.right) / 2
  for (const l of ls) {
    const s = copia(l, capa)
    anotar({ letra: l, suelta: s })
    s.animate([{ transform: 'none' }, { transform: `translateX(${2 * (eje - centro(l))}px) rotate(180deg)` }], { duration: 1100, easing: 'cubic-bezier(.4, 0, .2, 1)', fill: 'forwards' })
  }
  m.gesto('picotea')
  await pausa(1300, m.senal)
}

/** Cambia de lugar las letras de una palabra. */
async function barajar(m: Manos, capa: HTMLElement, anotar: Anotar) {
  const ls = palabra(BOCADOS.barajar)
  if (!ls.length) return columpio(m)
  await acercarse(m, ls[ls.length - 1])
  const destino = ls.map((_, i) => (i + 2) % ls.length)
  for (let i = ls.length - 1; i >= 0; i--) {
    const s = copia(ls[i], capa)
    anotar({ letra: ls[i], suelta: s })
    const dx = centro(ls[destino[i]]) - centro(ls[i])
    m.gesto('picotea')
    s.animate([{ transform: 'none' }, { transform: `translate(${dx / 2}px, -12px)`, offset: 0.5 }, { transform: `translate(${dx}px, 0)` }], { duration: 850, easing: 'ease-in-out', fill: 'forwards' })
    await pausa(330, m.senal)
    m.gesto('quieta')
    await pausa(160, m.senal)
  }
}

/** Infla una letra y la suelta como un globo, que queda flotando. */
async function globo(m: Manos, capa: HTMLElement, anotar: Anotar) {
  const ls = palabra(14)
  if (!ls.length) return columpio(m)
  const l = ls[0]
  await acercarse(m, l)
  const s = copia(l, capa)
  anotar({ letra: l, suelta: s })
  m.gesto('picotea')
  s.style.transformOrigin = '50% 100%'
  s.animate([{ transform: 'none' }, { transform: 'scale(1.6)', offset: 0.35 }, { transform: 'scale(1.5)', offset: 0.45 }, { transform: 'scale(2.6)' }], { duration: 2400, easing: 'ease-in-out', fill: 'forwards' })
  await pausa(2450, m.senal)
  const sube = -Math.min(120, l.caja.top - 90)
  s.animate([{ transform: 'scale(2.6)' }, { transform: `translate(10px, ${sube * 0.5}px) scale(2.6) rotate(7deg)`, offset: 0.5 }, { transform: `translate(0, ${sube}px) scale(2.6)` }], { duration: 3600, easing: 'ease-in-out', fill: 'forwards' })
  m.gesto('curiosa')
  await pausa(3700, m.senal)
}

/** Junta unas letras y se hace un nido con ellas. */
async function nido(m: Manos, capa: HTMLElement, anotar: Anotar) {
  const ls = elegir(BOCADOS.nido)
  if (!ls.length) return columpio(m)
  const x = window.innerWidth * (0.35 + Math.random() * 0.3)
  const y = window.innerHeight - 70
  for (let i = 0; i < ls.length; i++) {
    const l = ls[i]
    m.gesto('vuela')
    m.irA(l.caja.right, l.caja.top + l.caja.height / 2, 800)
    await pausa(850, m.senal)
    const s = copia(l, capa)
    anotar({ letra: l, suelta: s })
    const a = x + 26 + (i - (ls.length - 1) / 2) * 13
    const b = y + 34 + (i % 2) * 6
    s.animate([{ transform: 'none' }, { transform: `translate(${a - l.caja.left}px, ${b - l.caja.top}px) rotate(${(i * 47) % 70 - 35}deg)` }], { duration: 900, easing: 'cubic-bezier(.4, 0, .3, 1)', fill: 'forwards' })
    m.irA(x, y - 6, 900)
    await pausa(960, m.senal)
  }
  m.irA(x, y - 2, 400)
}

/** Empuja la última letra y las demás caen una sobre otra, como fichas. */
async function domino(m: Manos, capa: HTMLElement, anotar: Anotar) {
  const ls = palabra(BOCADOS.domino)
  if (!ls.length) return columpio(m)
  await acercarse(m, ls[ls.length - 1])
  m.gesto('picotea')
  for (const l of [...ls].reverse()) {
    const s = copia(l, capa)
    anotar({ letra: l, suelta: s })
    s.style.transformOrigin = '0% 100%'
    s.animate([{ transform: 'none' }, { transform: 'rotate(-64deg)', offset: 0.8, easing: 'ease-out' }, { transform: 'rotate(-58deg)' }], { duration: 620, easing: 'ease-in', fill: 'forwards' })
    await pausa(190, m.senal)
  }
  await pausa(700, m.senal)
}

/** Devuelve lo que se llevó, letra por letra, a su sitio. */
async function devolver(hechas: Hecha[], capa: HTMLElement, ocultas: { delete: (r: Range) => boolean } | null, boca: () => { x: number; y: number }) {
  for (const { letra, suelta } of hechas.reverse()) {
    const s = suelta ?? copia(letra, capa)
    const desde = suelta ? getComputedStyle(suelta).transform : `translate(${boca().x - letra.caja.left}px, ${boca().y - letra.caja.top}px) scale(.3)`
    s.animate([{ transform: desde, opacity: suelta ? 1 : 0.2 }, { transform: 'none', opacity: 1 }], { duration: 340, easing: 'cubic-bezier(.2, .8, .3, 1)', fill: 'forwards' })
    await new Promise((ok) => window.setTimeout(ok, 85))
    window.setTimeout(() => { ocultas?.delete(letra.rango); s.remove() }, 300)
  }
  if (hechas.length) await new Promise((ok) => window.setTimeout(ok, 340))
}

const HACER: Record<Travesura, (m: Manos, capa: HTMLElement, anotar: Anotar) => Promise<void>> = { comer, tumbar, columpio, voltear, barajar, globo, nido, domino }

/**
 * Hace UNA travesura y se queda así. `senal`: alguien se asomó (movió el ratón): deja de hacer, pero no arregla. `fin`: hizo algo
 * (un clic, una tecla, desplazar): recién entonces todo vuelve a su sitio; `deGolpe`, si lo que cambia es la página misma.
 */
export async function hacer(cual: Travesura, m: Manos, fin: AbortSignal, deGolpe: () => boolean, alAsomarse: () => void): Promise<boolean> {
  const capa = document.createElement('div')
  capa.setAttribute('aria-hidden', 'true')
  capa.dataset.travesura = cual
  Object.assign(capa.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '1090', overflow: 'hidden' })
  document.body.append(capa)
  const H = Resaltado()
  const ocultas = H ? new H() : null
  if (ocultas) registro()?.set(HL, ocultas)
  const hechas: Hecha[] = []
  const anotar: Anotar = (h) => { hechas.push(h); ocultas?.add(h.letra.rango) }
  try {
    await (conLetras(cual) && !ocultas ? columpio(m) : HACER[cual](m, capa, anotar))
    // Hecha: satisfecha, y a dormir ahí mismo. No empieza otra.
    m.gesto(cual === 'columpio' ? 'quieta' : 'contenta')
    await pausa(2600, m.senal)
    m.gesto('dormida')
    await pausa(86_400_000, m.senal)
  } catch {
    /* se asomaron, o ya hicieron algo */
  }
  if (!fin.aborted) {
    alAsomarse()
    await new Promise<void>((ok) => fin.addEventListener('abort', () => ok(), { once: true }))
  }
  if (!deGolpe()) await devolver(hechas, capa, ocultas, () => m.boca())
  registro()?.delete(HL)
  capa.remove()
  return hechas.length > 0
}
