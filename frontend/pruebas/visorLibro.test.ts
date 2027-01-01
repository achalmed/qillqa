import { test } from 'node:test'
import assert from 'node:assert/strict'
import { encaje, hueco, montadas, pasoDelGesto, pliegoDe, pliegos, primeraDe, vaDoble, zoomLibro } from '../src/componentes/visorLibro.ts'
import { enlacesDe, paginaDelEnlace } from '../src/componentes/enlacesPdf.ts'

const A4 = { ancho: 794, alto: 1123 }

test('pliegos: la portada sola, pares a la izquierda, y la última suelta si toca', () => {
  assert.deepEqual(pliegos(5, true), [[null, 1], [2, 3], [4, 5]])
  assert.deepEqual(pliegos(4, true), [[null, 1], [2, 3], [4, null]])
  assert.deepEqual(pliegos(2, false), [[null, 1], [null, 2]])
  assert.deepEqual(pliegos(0, true), [])
})

test('pliegoDe: cada página cae en el pliego que la contiene', () => {
  for (const doble of [true, false]) {
    const lista = pliegos(19, doble)
    for (let n = 1; n <= 19; n++) assert.ok(lista[pliegoDe(n, doble)].includes(n), `página ${n}`)
  }
  assert.equal(primeraDe([4, 5]), 4)
  assert.equal(primeraDe([null, 1]), 1)
})

test('vaDoble: dos en una laptop, una en el celular y en láminas apaisadas', () => {
  assert.equal(vaDoble({ ancho: 1250, alto: 680 }, A4), true)
  assert.equal(vaDoble({ ancho: 375, alto: 640 }, A4), false)
  assert.equal(vaDoble({ ancho: 1250, alto: 680 }, { ancho: 1280, alto: 720 }), false)
  const z = zoomLibro({ ancho: 1250, alto: 680 }, A4, true)
  assert.ok(z * A4.alto <= 680.01 && z * 2 * A4.ancho <= 1250.01)
})

test('hueco: el tamaño más común manda, y la lámina apaisada se encaja', () => {
  const plano = { ancho: 1123, alto: 794 }
  assert.deepEqual(hueco([A4, plano, { ancho: 795, alto: 1122 }]), A4)
  assert.deepEqual(hueco([]), { ancho: 1, alto: 1 })
  assert.equal(encaje(A4, A4), 1)
  assert.equal(encaje({ ancho: 400, alto: 500 }, A4), 1)
  assert.ok(Math.abs(plano.ancho * encaje(plano, A4) - A4.ancho) < 0.01)
})

test('montadas: lo que se ve, lo que llega y los lados, sin repetir ni salirse', () => {
  const lista = pliegos(9, true)
  assert.deepEqual(montadas(lista, 0, 0, true), [1, 2, 3])
  assert.deepEqual(montadas(lista, 1, 2, true), [2, 3, 4, 5, 6, 7])
  assert.deepEqual(montadas(lista, 4, 4, false), [8, 9])
})

test('pasoDelGesto: solo un gesto horizontal y decidido', () => {
  assert.equal(pasoDelGesto(-90, 10), 1)
  assert.equal(pasoDelGesto(90, 10), -1)
  assert.equal(pasoDelGesto(20, 0), 0)
  assert.equal(pasoDelGesto(60, 80), 0)
})

test('enlacesDe: internos, web y acciones; nada inseguro ni ajeno', () => {
  const rect = [0, 0, 10, 10]
  const e = enlacesDe([
    { subtype: 'Link', rect, dest: 'sec.1' }, { subtype: 'Link', rect, url: 'https://example.org/' }, { subtype: 'Link', rect, action: 'NextPage' },
    { subtype: 'Link', rect, url: 'javascript:alert(1)' }, { subtype: 'Link', rect, unsafeUrl: 'file:///x' }, { subtype: 'Widget', rect }, { subtype: 'Link', rect, action: 'Print' },
  ])
  assert.deepEqual(e.map((x) => x.destino ?? x.url ?? x.accion), ['sec.1', 'https://example.org/', 'NextPage'])
})

test('paginaDelEnlace: por nombre, por referencia y sin destino', async () => {
  const doc = { numPages: 9, getDestination: async (n: string) => (n === 'a' ? [{ num: 7, gen: 0 }] : null), getPageIndex: async () => 3 } as never
  const rect: [number, number, number, number] = [0, 0, 1, 1]
  assert.equal(await paginaDelEnlace(doc, { rect, destino: 'a' }, 1), 4)
  assert.equal(await paginaDelEnlace(doc, { rect, destino: 'falta' }, 1), null)
  assert.equal(await paginaDelEnlace(doc, { rect, destino: [2, { name: 'Fit' }] }, 1), 3)
  assert.equal(await paginaDelEnlace(doc, { rect, accion: 'LastPage' }, 1), 9)
})
