// Atrás cierra lo abierto (src/atras.ts, 2026-11-13) y cuenta sus entradas (2026-11-16): el recorrido del 2026-11-17
// vio que guardar una ficha «Desde un pasaje del acervo» (tres diálogos anidados: Fuentes y fichas, Nueva ficha, Citar)
// sacaba la pantalla. Aquí, un navegador de mentira con lo que el gancho usa: el historial con su `popstate` asíncrono
// (como en Chrome, cada `history.back()` trae uno), la Navigation API (una `key` por entrada, que `replaceState` no
// cambia), los `MuiModal-root` en <body> y un MutationObserver que se dispara a mano.
// Correr desde frontend/: node --test pruebas/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'

type Entrada = { key: string; state: unknown; url: string }

class Elemento {
  classList = { contains: (c: string) => c === 'MuiModal-root' }
  isConnected = true
  escapes = 0
  nombre: string
  alEscape?: (e: Elemento) => void
  constructor(nombre: string, alEscape?: (e: Elemento) => void) { this.nombre = nombre; this.alEscape = alEscape }
  hasAttribute() { return false }
  querySelector() { return null }
  dispatchEvent(ev: { key?: string }) {
    if (ev.key === 'Escape') { this.escapes += 1; this.alEscape?.(this) }
    return true
  }
}
/** Un navegador de mentira; `conNavegacion` false lo deja sin la Navigation API (Firefox, Safari viejos). */
function navegador(conNavegacion = true) {
  let n = 0
  const nueva = (state: unknown, url: string): Entrada => ({ key: `k${n++}`, state, url })
  const entradas: Entrada[] = [nueva({ idx: 0 }, '/informe')]
  let indice = 0
  const oyentes: (() => void)[] = []
  const cuerpo: Elemento[] = []
  let vigilante: (() => void) | null = null
  const ir = (d: number) => {
    setTimeout(() => {
      const destino = Math.max(0, Math.min(entradas.length - 1, indice + d))
      if (destino === indice) return
      indice = destino
      for (const f of oyentes) f()
    }, 1)
  }
  const history = {
    get state() { return entradas[indice].state },
    get length() { return entradas.length },
    get url() { return entradas[indice].url },
    pushState(state: unknown, _t = '', url?: string) { const u = url ?? entradas[indice].url; entradas.splice(indice + 1); entradas.push(nueva(state, u)); indice = entradas.length - 1 },
    replaceState(state: unknown, _t = '', url?: string) { entradas[indice] = { key: entradas[indice].key, state, url: url ?? entradas[indice].url } },
    back() { ir(-1) },
    go(d: number) { ir(d) },
  }
  const navigation = {
    get currentEntry() { return { key: entradas[indice].key, index: indice, url: entradas[indice].url } },
    entries: () => entradas.map((e) => ({ key: e.key, url: e.url })),
  }
  const ventana: Record<string, unknown> = {
    history,
    setTimeout,
    MutationObserver: true,
    addEventListener: (tipo: string, f: () => void) => { if (tipo === 'popstate') oyentes.push(f) },
  }
  if (conNavegacion) ventana.navigation = navigation
  const g = globalThis as Record<string, unknown>
  g.window = ventana
  g.document = { body: { children: cuerpo } }
  g.HTMLElement = Elemento
  g.KeyboardEvent = class { key: string; constructor(_t: string, o: { key: string }) { this.key = o.key } }
  g.MutationObserver = class { constructor(f: () => void) { vigilante = f } observe() {} }
  const avisar = () => vigilante?.()
  return {
    history,
    get indice() { return indice },
    /** Abre un diálogo como MUI: lo pone en <body>; Escape lo cierra (salvo que sea obligatorio). */
    abrir(nombre: string, cerrableConEscape = true) {
      const el = new Elemento(nombre, cerrableConEscape ? (e) => { this.quitar(e) } : undefined)
      cuerpo.push(el)
      avisar()
      return el
    },
    /** Lo cierra (la X, Guardar, Citar): sale de <body>. Varios a la vez = un solo aviso del vigilante. */
    quitar(...els: Elemento[]) {
      for (const el of els) { el.isConnected = false; cuerpo.splice(cuerpo.indexOf(el), 1) }
      avisar()
    },
    abiertos: () => cuerpo.map((e) => e.nombre),
  }
}

let caso = 0
async function arrancar(conNavegacion = true) {
  const b = navegador(conNavegacion)
  // Una copia nueva del módulo por prueba: su estado (abiertos, contadores) vive en el módulo.
  const m = (await import(`../src/atras.ts?caso=${caso++}`)) as typeof import('../src/atras.ts')
  m.iniciarAtrasCierra()
  return b
}
const esperar = (ms = 80) => new Promise((r) => setTimeout(r, ms))

for (const conNavegacion of [true, false]) {
  const sufijo = conNavegacion ? '' : ' (sin la Navigation API)'

  test(`guardar una ficha desde un pasaje deja la pantalla en Fuentes y fichas${sufijo}`, async () => {
    const b = await arrancar(conNavegacion)
    const fuentes = b.abrir('Fuentes y fichas'); await esperar()
    const ficha = b.abrir('Nueva ficha'); await esperar()
    const citar = b.abrir('Citar una fuente'); await esperar()
    assert.equal(b.indice, 3)
    b.quitar(citar); await esperar() // «Citar»
    assert.equal(b.indice, 2)
    b.quitar(ficha); await esperar() // «Guardar la ficha»
    assert.equal(b.indice, 1, 'queda la entrada de Fuentes y fichas, sobre la del informe')
    assert.deepEqual(b.abiertos(), ['Fuentes y fichas'])
    b.quitar(fuentes); await esperar()
    assert.equal(b.indice, 0, 'el informe, nunca la página anterior')
  })

  test(`dos diálogos que se cierran a la vez sacan sus dos entradas${sufijo}`, async () => {
    const b = await arrancar(conNavegacion)
    b.abrir('Fuentes y fichas'); await esperar()
    const ficha = b.abrir('Nueva ficha'); await esperar()
    const citar = b.abrir('Citar una fuente'); await esperar()
    b.quitar(ficha, citar); await esperar()
    // Con la Navigation API se cuentan las entradas: salen las dos. Sin ella, `history.state` aún es el viejo mientras el
    // primer retroceso no llega, así que la segunda se deja (un Atrás de más, nunca uno de menos).
    assert.equal(b.indice, conNavegacion ? 1 : 2)
    assert.ok(b.indice >= 1, 'la pantalla no se va')
  })

  test(`Atrás cierra el de arriba y después el de abajo, sin salir de la pantalla${sufijo}`, async () => {
    const b = await arrancar(conNavegacion)
    const fuentes = b.abrir('Fuentes y fichas'); await esperar()
    const ficha = b.abrir('Nueva ficha'); await esperar()
    b.history.back(); await esperar()
    assert.equal(ficha.escapes, 1)
    assert.deepEqual(b.abiertos(), ['Fuentes y fichas'])
    assert.equal(b.indice, 1)
    b.history.back(); await esperar()
    assert.equal(fuentes.escapes, 1)
    assert.deepEqual(b.abiertos(), [])
    assert.equal(b.indice, 0)
  })

  test(`un diálogo que no se cierra con Escape recupera su entrada${sufijo}`, async () => {
    const b = await arrancar(conNavegacion)
    b.abrir('Confirmar', false); await esperar()
    b.history.back(); await esperar(500)
    assert.deepEqual(b.abiertos(), ['Confirmar'])
    assert.equal(b.indice, 1, 'se volvió a apilar: el siguiente Atrás tampoco saca la pantalla')
  })
}

test('una entrada ajena que copió la marca no se saca al cerrar el diálogo', async () => {
  const b = await arrancar()
  const fuentes = b.abrir('Fuentes y fichas'); await esperar()
  // Alguien apila su propia entrada copiando el estado (como el visor rápido, o una pestaña de la pantalla).
  b.history.pushState({ ...(b.history.state as object), ajena: true }); await esperar()
  b.quitar(fuentes); await esperar()
  assert.equal(b.indice, 2, 'la entrada ajena sigue arriba: no era del diálogo')
})

test('un replaceState del router al abrir no le quita la entrada al diálogo', async () => {
  const b = await arrancar()
  b.abrir('Fuentes y fichas')
  b.history.replaceState({ idx: 0, usr: { pestaña: 'fichas' } }) // la consulta cambió sin apilar nada
  await esperar()
  assert.equal(b.indice, 1, 'el diálogo apiló su entrada')
})

test('cerrar un diálogo y cambiar la consulta con replace no deshace el cambio', async () => {
  const b = await arrancar()
  const confirmar = b.abrir('¿Dejar los cambios?'); await esperar()
  // «Dejarlos»: el diálogo se cierra y el router reemplaza la entrada (la del diálogo, aún arriba) con la consulta nueva;
  // el diálogo sale de <body> después, al terminar su animación.
  b.history.replaceState({ idx: 0, usr: null }, '', '/informe?maestro=presentacion.tex')
  b.quitar(confirmar); await esperar()
  assert.equal(b.history.url, '/informe?maestro=presentacion.tex', 'la dirección nueva se queda')
})

test('dos cerrados a la vez: la de abajo reemplazada por el router no se saca', async () => {
  const b = await arrancar()
  b.abrir('Fuentes y fichas'); await esperar()
  const ficha = b.abrir('Nueva ficha'); await esperar()
  const citar = b.abrir('Citar una fuente'); await esperar()
  b.quitar(citar); await esperar()
  b.history.replaceState({ idx: 0, usr: null }, '', '/informe?parte=2') // sobre la entrada de «Nueva ficha»
  b.quitar(ficha); await esperar()
  assert.equal(b.history.url, '/informe?parte=2')
})
