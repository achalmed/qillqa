// El historial propio de un panel de la vista dividida (2026-12-11, src/historialPanel.ts): los paneles comparten un
// solo historial del navegador, así que volver dentro de uno se lleva aparte. Correr desde frontend/:
//   node --test pruebas/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { TOPE, desplazada, empujada, estadoInicial, iniciarHistorialDePanel, llegada, nueva, reemplazada } from '../src/historialPanel.ts'

const e = (url: string, idx: number, mas: Record<string, unknown> = {}) => ({ url, estado: { usr: null, key: `k${idx}`, idx, ...mas } })

test('la pila: navegar apila y corta lo de adelante; volver y avanzar recorren', () => {
  let p = nueva(e('/documentos', 0))
  p = empujada(p, e('/documentos/7', 1))
  p = empujada(p, e('/documentos/8', 2))
  const atras = desplazada(p, -1)!
  assert.equal(atras.destino.url, '/documentos/7')
  assert.equal(desplazada(atras.pila, 1)!.destino.url, '/documentos/8')
  assert.equal(desplazada(p, 1), null)
  assert.equal(desplazada(p, -3), null)
  assert.equal(desplazada(p, 0), null)
  // Desde el medio, otra pantalla borra lo que había adelante.
  const otra = empujada(atras.pila, e('/hojas', 2))
  assert.deepEqual(otra.entradas.map((x) => x.url), ['/documentos', '/documentos/7', '/hojas'])
  assert.equal(otra.i, 2)
})

test('la pila: reemplazar no apila y el tope descarta lo más viejo', () => {
  let p = empujada(nueva(e('/a', 0)), e('/b', 1))
  p = reemplazada(p, e('/b?x=1', 1))
  assert.deepEqual(p.entradas.map((x) => x.url), ['/a', '/b?x=1'])
  let larga = nueva(e('/0', 0))
  for (let k = 1; k <= TOPE + 5; k++) larga = empujada(larga, e(`/${k}`, k))
  assert.equal(larga.entradas.length, TOPE)
  assert.equal(larga.i, TOPE - 1)
  assert.equal(larga.entradas[TOPE - 1].url, `/${TOPE + 5}`)
})

test('el navegador mueve el panel: la pila lo sigue', () => {
  const p = empujada(empujada(nueva(e('/a', 0)), e('/b', 1)), e('/c', 2))
  assert.equal(llegada(p, e('/b', 1)).i, 1)
  assert.equal(llegada({ ...p, i: 1 }, e('/c', 2)).i, 2)
  // A un sitio que no es vecino: se anota dónde quedó, sin moverse.
  const lejos = llegada(p, e('/z', 9))
  assert.equal(lejos.i, 2)
  assert.equal(lejos.entradas[2].url, '/z')
})

test('el estado con que nace: lo del enrutador, sin marcas de antes y con idx 0', () => {
  assert.deepEqual(estadoInicial({ usr: { de: 1 }, key: 'abc', idx: 7, qillqaAbierto: 3, qillqaVisorRapido: true }), { usr: { de: 1 }, key: 'abc', idx: 0 })
  assert.deepEqual(estadoInicial(null), { usr: null, key: 'default', idx: 0 })
})

/** Un panel de mentira: su ventana con el historial COMPARTIDO (lo que empuja otro panel también cuenta). */
function panel() {
  const compartido: { de: string; url: string; state: unknown }[] = [{ de: 'yo', url: '/documentos', state: { idx: 5, qillqaAbierto: 2 } }]
  let nativos = 0
  const oyentes: ((ev: { state: unknown }) => void)[] = []
  const pendientes: (() => void)[] = []
  const location = { pathname: '/documentos', search: '', hash: '' }
  const history = {
    state: compartido[0].state as unknown,
    pushState(state: unknown, _t: string, url?: string | null) {
      if (url) location.pathname = String(url)
      history.state = structuredClone(state)
      compartido.push({ de: 'yo', url: location.pathname, state: history.state })
    },
    replaceState(state: unknown, _t: string, url?: string | null) {
      if (url) location.pathname = String(url)
      history.state = structuredClone(state)
    },
    back() { nativos += 1 },
    forward() { nativos += 1 },
    go(_d?: number) { nativos += 1 },
  }
  const ventana = {
    name: 'qillqa-panel-2', top: {}, history, location,
    setTimeout: (f: () => void) => { pendientes.push(f); return 0 },
    addEventListener: (tipo: string, f: (ev: { state: unknown }) => void) => { if (tipo === 'popstate') oyentes.push(f) },
    dispatchEvent: (ev: { state: unknown }) => { for (const f of oyentes) f(ev); return true },
  } as Record<string, unknown>
  ventana.self = ventana
  const g = globalThis as Record<string, unknown>
  g.window = ventana
  g.PopStateEvent = class { state: unknown; constructor(_t: string, i: { state: unknown }) { this.state = i.state } }
  return { history, location, compartido, correr: () => { while (pendientes.length) pendientes.shift()!() }, nativos: () => nativos, oyentes }
}

test('en un panel: volver no toca el historial compartido y no deshace lo que navegó otro panel', () => {
  const v = panel()
  iniciarHistorialDePanel()
  assert.deepEqual(v.history.state, { usr: null, key: 'default', idx: 0 })   // nace limpio
  const vistos: unknown[] = []
  v.oyentes.push((ev) => vistos.push(ev.state))
  v.history.pushState({ usr: null, key: 'a', idx: 1 }, '', '/documentos/7')
  // Otro panel navega después (lo que hace «Abrir al lado»): queda arriba del historial compartido.
  v.compartido.push({ de: 'otro', url: '/documentos/9', state: {} })
  v.history.back()
  v.correr()
  assert.equal(v.nativos(), 0)                       // ningún retroceso de verdad: el otro panel no se entera
  assert.equal(v.location.pathname, '/documentos')   // y este sí volvió
  assert.deepEqual(v.history.state, { usr: null, key: 'default', idx: 0 })
  assert.deepEqual(vistos, [{ usr: null, key: 'default', idx: 0 }])
  assert.equal(v.compartido.filter((x) => x.de === 'otro').length, 1)
  // Al principio de la pila, volver no hace nada; avanzar regresa a donde se estaba.
  v.history.back()
  v.correr()
  assert.equal(v.location.pathname, '/documentos')
  v.history.go(1)
  v.correr()
  assert.equal(v.location.pathname, '/documentos/7')
  assert.equal((v.history.state as { idx: number }).idx, 1)
  assert.equal(v.nativos(), 0)
})
