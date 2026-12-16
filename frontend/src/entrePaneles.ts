/**
 * TRABAJAR ENTRE PANELES de la vista dividida (2026-12-11; src/division.ts). Edison, con la bandeja en un panel y un
 * documento en el otro: «puedo jalar la tarjeta, que se abra en la otra pestaña reemplazando el actual», y «otras
 * capacidades propias del trabajo con varias pestañas… interactivas, complementarias, relacionadas».
 *
 * Esto vive en la aplicación de ADENTRO (la de cada panel, y también la ventana sin dividir) y vale para todos los
 * módulos sin que ninguno importe nada: basta con que lo que lleva a otra pantalla sea un enlace (`<a href>`) o
 * declare su destino con el atributo `data-ruta="/modulo/…"`. Con eso, cualquier tarjeta, fila o enlace:
 *
 *  - se ARRASTRA a otro panel y se abre allí, en lugar de lo que había; en una ventana sin dividir, se arrastra
 *    al borde derecho y la ventana se divide con eso al lado;
 *  - con Alt + clic se abre AL LADO (en el otro panel, o dividiendo la ventana);
 *  - con los paneles ENLAZADOS, el clic de siempre sobre lo que declara `data-ruta` (las listas) abre al lado: la
 *    lista se queda quieta en su panel y el detalle va cambiando en el otro.
 *
 * Lo que NO declara su destino (una tarjeta con su `onClick` que navega) también vale para Alt + clic y para los
 * paneles enlazados, sin tocar el módulo: mientras dura ese clic se vigila el historial del navegador, y si la
 * pantalla intenta irse a otra ruta, esa ruta se abre al lado y la pantalla se queda donde estaba (el enrutador lee
 * la dirección de la ventana después de empujarla: si no se empuja, no navega). Enlazados, solo se desvía lo que
 * baja un nivel desde la pantalla en la que se está (de `/tareas` a `/tareas/12`: de la lista al detalle) y no nace
 * en una barra, un menú o unas pestañas. Lo único que pide declarar el destino es el arrastre, que necesita saberlo
 * antes de soltar.
 *
 * Un módulo también puede pedirlo por su cuenta (un ítem de menú «Abrir al lado») sin depender de este archivo:
 * `window.dispatchEvent(new CustomEvent('qillqa:abrir-al-lado', { detail: { ruta } }))`.
 *
 * La ventana de afuera (componentes/MarcoDividido.tsx) recibe «abrir al lado» y le dice al panel que toca a dónde ir.
 * Lo puro (qué ruta es interna, de qué panel sale un arrastre) está en division.ts, con sus pruebas.
 */
import { ANCHO_MINIMO, NOMBRE_PANEL, TIPO_RUTA, cambiaDeModulo, empezarDivision, enPanel, leerDivision, origenDelArrastre, rutaInterna, seDesvia, tipoOrigen } from './division'
import { PALETA } from './paleta'
import { sesionVigente } from './sesion.ts'
import { enMarco } from './vista'

/** El panel en el que corre esta página (0 fuera de una división). */
export const miPanel = (): number => (enPanel() ? Number(window.name.slice(NOMBRE_PANEL.length)) || 0 : 0)

interface Destino {
  ruta: string
  /** Lo declaró con `data-ruta` (una lista), no es un enlace cualquiera. */
  declarada: boolean
  /** El elemento que la lleva. */
  elemento: HTMLElement
  /** El toque cayó en un control de adentro (una casilla, un menú): ese control manda. */
  anidado: boolean
}

/** A dónde lleva lo que se tocó: lo que declara `data-ruta` o, si no, el enlace interno que lo envuelve. */
function destinoDe(objetivo: EventTarget | null): Destino | null {
  if (!(objetivo instanceof Element)) return null
  const declarado = objetivo.closest<HTMLElement>('[data-ruta]')
  const enlace = declarado ? null : objetivo.closest<HTMLAnchorElement>('a[href]')
  const elemento = declarado ?? enlace
  if (!elemento) return null
  if (enlace && (enlace.target === '_blank' || enlace.hasAttribute('download'))) return null
  const ruta = rutaInterna(declarado ? declarado.dataset.ruta ?? '' : enlace!.href, window.location.origin)
  if (!ruta) return null
  const control = objetivo.closest('button, input, select, textarea, label, a[href], [role="button"], [role="checkbox"], [role="menuitem"]')
  return { ruta, declarada: Boolean(declarado), elemento, anidado: Boolean(control && control !== elemento && elemento.contains(control)) }
}

/** ¿Esta ventana, sin dividir, puede dividirse? (ancha, con sesión y fuera del marco de la vista elegida). */
const puedeDividirse = (): boolean => !enMarco() && window.innerWidth >= ANCHO_MINIMO && sesionVigente()

/**
 * Abrir una pantalla AL LADO: en un panel, se lo pide a la ventana de afuera; en una ventana sin dividir, la divide
 * con esa pantalla a la derecha. Donde no cabe una división (celular, marco de la vista), la abre aquí mismo.
 */
export function abrirAlLado(ruta: string, aqui: (ruta: string) => void): void {
  if (enPanel()) window.parent.postMessage({ qillqa: 'abrir-al-lado', ruta }, window.location.origin)
  else if (puedeDividirse()) empezarDivision('columnas', 2, ruta)
  else aqui(ruta)
}

/** Donde un clic es moverse por la aplicación, no elegir algo de una lista: ahí los paneles enlazados no desvían. */
const BARRAS = 'header, nav, [role="tablist"], [role="menu"], [role="menubar"], [role="navigation"], .MuiAppBar-root, .MuiDrawer-root, .MuiBreadcrumbs-root'

/** Lo que mueve por la aplicación entera: ahí cambiar de módulo es lo que se quiere, en ese mismo panel. */
const NAVEGACION = 'header, nav, .MuiAppBar-root, .MuiDrawer-root, .MuiBreadcrumbs-root'

/** Un velo sobre la página mientras se arrastra: dice qué pasa al soltar. No recibe el puntero salvo que se pida. */
function velo(texto: string, estilo: Partial<CSSStyleDeclaration>): HTMLDivElement {
  const v = document.createElement('div')
  v.textContent = texto
  Object.assign(v.style, {
    position: 'fixed', zIndex: '2147483000', display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center',
    font: '600 15px/1.3 Inter, system-ui, sans-serif', color: PALETA.texto, background: 'color-mix(in srgb, ' + PALETA.superficie + ' 86%, transparent)',
    border: `2px dashed ${PALETA.acento}`, borderRadius: '12px', pointerEvents: 'none', boxSizing: 'border-box', padding: '12px',
    ...estilo,
  } satisfies Partial<CSSStyleDeclaration>)
  return v
}

/**
 * Instalar lo de entre paneles en esta página. `ir` navega dentro de la aplicación (el enrutador), sin recargar.
 * Devuelve cómo quitarlo.
 */
export function instalarEntrePaneles(ir: (ruta: string) => void): () => void {
  const yo = miPanel()
  let veloAqui: HTMLDivElement | null = null
  let franja: HTMLDivElement | null = null
  const quitarVelos = () => { veloAqui?.remove(); veloAqui = null; franja?.remove(); franja = null }

  // Lo que declara su destino se vuelve arrastrable en cuanto se toca (salvo que diga que no).
  const alBajar = (e: PointerEvent) => {
    if (e.button !== 0 || e.pointerType === 'touch') return
    const el = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-ruta]') : null
    if (el && !el.draggable && el.dataset.arrastre !== 'no') el.draggable = true
  }

  const alEmpezar = (e: DragEvent) => {
    const d = destinoDe(e.target)
    if (!d || !e.dataTransfer) return
    e.dataTransfer.setData(TIPO_RUTA, d.ruta)
    e.dataTransfer.setData(tipoOrigen(yo), '1')
    // Un enlace ya lleva su dirección; a lo demás se la ponemos, para soltarlo también en la barra del navegador.
    if (d.declarada) {
      e.dataTransfer.setData('text/uri-list', window.location.origin + d.ruta)
      e.dataTransfer.setData('text/plain', window.location.origin + d.ruta)
    }
    e.dataTransfer.effectAllowed = 'copyLink'
    // Sin dividir: una franja a la derecha donde soltar para abrir al lado.
    if (yo === 0 && puedeDividirse() && !franja) {
      franja = velo('Soltar aquí para abrir al lado', { top: '8px', right: '8px', bottom: '8px', width: '160px', pointerEvents: 'auto' })
      franja.addEventListener('dragover', (ev) => { ev.preventDefault(); if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'link' })
      franja.addEventListener('drop', (ev) => {
        ev.preventDefault()
        const ruta = ev.dataTransfer?.getData(TIPO_RUTA)
        quitarVelos()
        if (ruta && rutaInterna(ruta, window.location.origin)) empezarDivision('columnas', 2, ruta)
      })
      // Tras empezar el arrastre: ponerla antes lo cancela en algunos navegadores.
      window.setTimeout(() => { if (franja) document.body.appendChild(franja) }, 0)
    }
  }

  /** ¿Viene de otro panel? Solo entonces se recibe aquí. */
  const esDeOtro = (e: DragEvent): boolean => {
    if (!enPanel() || !e.dataTransfer) return false
    const de = origenDelArrastre(Array.from(e.dataTransfer.types))
    return de !== null && de !== yo
  }

  const alPasar = (e: DragEvent) => {
    if (!esDeOtro(e)) return
    e.preventDefault()
    e.dataTransfer!.dropEffect = 'link'
    if (!veloAqui) {
      veloAqui = velo('Soltar para abrir aquí', { inset: '6px' })
      document.body.appendChild(veloAqui)
    }
  }
  const alSalir = (e: DragEvent) => {
    // Salió de la página (no de un elemento a otro).
    if (!e.relatedTarget && veloAqui) { veloAqui.remove(); veloAqui = null }
  }
  const alSoltar = (e: DragEvent) => {
    if (!esDeOtro(e)) return
    e.preventDefault()
    const ruta = rutaInterna(e.dataTransfer!.getData(TIPO_RUTA), window.location.origin)
    quitarVelos()
    if (ruta) { ir(ruta); window.focus() }
  }

  // Durante un clic que debe abrir al lado, la navegación que provoque se desvía (ver arriba).
  let desvio: 'alt' | 'enlace' | 'modulo' | null = null
  // ¿El último clic nació en lo que mueve por la aplicación (la barra, el menú, el cajón)? Un menú flotante hereda la
  // respuesta de lo que lo abrió.
  let desdeBarra = false
  const empujar = window.history.pushState
  window.history.pushState = function (this: History, estado: unknown, sinUso: string, url?: string | URL | null) {
    const modo = desvio
    const ruta = modo && url != null ? rutaInterna(String(url), window.location.origin) : null
    // Cada cosa en su módulo (division.ts): lo que desde el contenido lleva a otro módulo lo recibe el panel de ese módulo.
    if (modo === 'modulo') {
      if (ruta && cambiaDeModulo(window.location.pathname, ruta)) {
        desvio = null
        window.parent.postMessage({ qillqa: 'a-su-modulo', ruta }, window.location.origin)
        return
      }
      empujar.call(this, estado, sinUso, url)
      return
    }
    if (modo && ruta && seDesvia(modo, window.location.pathname, ruta)) {
      desvio = null
      abrirAlLado(ruta, ir)
      return
    }
    empujar.call(this, estado, sinUso, url)
  }

  const alClic = (e: MouseEvent) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return
    const enlazados = !e.altKey && enPanel() && leerDivision()?.enlazados === true
    const objetivo = e.target instanceof Element ? e.target : null
    if (objetivo && !objetivo.closest('.MuiPopover-root, .MuiMenu-root, .MuiDialog-root')) desdeBarra = objetivo.closest(NAVEGACION) !== null
    else if (objetivo?.closest('.MuiDrawer-root')) desdeBarra = true
    if (!e.altKey && !enlazados) {
      // Un clic de siempre en el contenido de un panel: si lleva a otro módulo, va al panel de ese módulo.
      if (enPanel() && !desdeBarra) { desvio = 'modulo'; window.setTimeout(() => { desvio = null }, 0) }
      return
    }
    const d = destinoDe(e.target)
    const enBarra = e.target instanceof Element && e.target.closest(BARRAS) !== null
    // Enlazados, lo declarado abre al lado si es elegir de una lista: no en una barra o un menú, ni desde el Inicio.
    if (d && !d.anidado && (e.altKey || (d.declarada && !enBarra && window.location.pathname !== '/'))) {
      e.preventDefault()
      e.stopPropagation()
      abrirAlLado(d.ruta, ir)
      return
    }
    // Sin destino declarado: se deja pasar el clic y se desvía la navegación que provoque, si la provoca.
    if (enlazados && enBarra) return
    desvio = e.altKey ? 'alt' : 'enlace'
    window.setTimeout(() => { desvio = null }, 0)
  }

  // La ventana de afuera manda a este panel a una pantalla.
  const alMensaje = (e: MessageEvent) => {
    if (e.origin !== window.location.origin || e.source !== window.parent || !enPanel()) return
    const m = e.data as { qillqa?: string; ruta?: string; siguiendo?: boolean } | null
    const ruta = m?.qillqa === 'ir' && typeof m.ruta === 'string' ? rutaInterna(m.ruta, window.location.origin) : null
    if (!ruta) return
    // Lo trajo otro panel: mientras nadie toque este, lo que muestre no mueve a un tercero (sin cadenas ni rebotes).
    if (m?.siguiendo) siguiendo = true
    ir(ruta)
  }
  let siguiendo = false
  const alTocar = () => { siguiendo = false }
  // Y tampoco le quita el teclado al panel donde se escribe: la ficha que llega suele enfocar algo suyo al abrirse, y
  // entre marcos del mismo sitio eso se lleva el foco. Mientras siga a otro y no tenga el foco, no lo toma.
  const enfocar = HTMLElement.prototype.focus
  HTMLElement.prototype.focus = function (this: HTMLElement, ...a: [FocusOptions?]) {
    if (siguiendo && !document.hasFocus()) return
    enfocar.apply(this, a)
  }
  document.addEventListener('pointerdown', alTocar, true)
  document.addEventListener('keydown', alTocar, true)
  // Un módulo pide abrir al lado (un ítem de menú).
  const alPedido = (e: Event) => {
    const ruta = rutaInterna(String((e as CustomEvent<{ ruta?: string }>).detail?.ruta ?? ''), window.location.origin)
    if (ruta) abrirAlLado(ruta, ir)
  }

  // Un módulo dice qué hay que ver en el módulo relacionado (2026-12-13, Edison: «una acción de un módulo debe verse
  // automáticamente en el módulo relacionado»): la ventana de afuera lo lleva al panel que ya está en ese módulo. Sin
  // ninguno, no pasa nada, salvo que se pida abrirlo (`abrir`): entonces va al lado.
  const alRelacionado = (e: Event) => {
    const d = (e as CustomEvent<{ ruta?: string; abrir?: boolean; lista?: boolean }>).detail
    const ruta = rutaInterna(String(d?.ruta ?? ''), window.location.origin)
    if (!ruta) return
    if (enPanel()) {
      if (siguiendo && !d?.abrir) return
      window.parent.postMessage({ qillqa: 'relacionado', ruta, abrir: Boolean(d?.abrir), lista: Boolean(d?.lista) }, window.location.origin)
    } else if (d?.abrir) abrirAlLado(ruta, ir)
  }
  window.addEventListener('qillqa:mostrar-relacionado', alRelacionado)

  document.addEventListener('pointerdown', alBajar, true)
  document.addEventListener('dragstart', alEmpezar)
  document.addEventListener('dragover', alPasar)
  document.addEventListener('dragleave', alSalir)
  document.addEventListener('drop', alSoltar)
  document.addEventListener('dragend', quitarVelos)
  document.addEventListener('click', alClic, true)
  window.addEventListener('message', alMensaje)
  window.addEventListener('qillqa:abrir-al-lado', alPedido)
  return () => {
    quitarVelos()
    window.history.pushState = empujar
    document.removeEventListener('pointerdown', alBajar, true)
    document.removeEventListener('dragstart', alEmpezar)
    document.removeEventListener('dragover', alPasar)
    document.removeEventListener('dragleave', alSalir)
    document.removeEventListener('drop', alSoltar)
    document.removeEventListener('dragend', quitarVelos)
    document.removeEventListener('click', alClic, true)
    window.removeEventListener('message', alMensaje)
    window.removeEventListener('qillqa:abrir-al-lado', alPedido)
    window.removeEventListener('qillqa:mostrar-relacionado', alRelacionado)
    document.removeEventListener('pointerdown', alTocar, true)
    HTMLElement.prototype.focus = enfocar
    document.removeEventListener('keydown', alTocar, true)
  }
}
