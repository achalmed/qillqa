import { test } from 'node:test'
import assert from 'node:assert/strict'
import { anotar, normalizar } from '../src/recuerdoVisor.ts'

test('normalizar: deja lo que tiene forma y tira lo demás', () => {
  const m = normalizar({ a: { hoja: 3.2, modo: 'ancho', zoom: 1, en: 5 }, b: { hoja: 0, modo: 'ancho', zoom: 1 }, c: { hoja: 2, modo: 'raro', zoom: 1 }, d: 7 })
  assert.deepEqual(m, { a: { hoja: 3, modo: 'ancho', zoom: 1, en: 5 } })
  assert.deepEqual(normalizar(null), {})
  assert.deepEqual(normalizar([1]), {})
})

test('normalizar: guarda también que se prefirió la tira', () => {
  const v = { hoja: 1, modo: 'auto', zoom: 1, en: 1 }
  const m = normalizar({ a: { ...v, libro: false }, b: { ...v, libro: true }, c: { ...v, libro: 'si' } })
  assert.deepEqual([m.a.libro, m.b.libro, m.c.libro], [false, true, undefined])
})

test('anotar: pone al día el archivo y, pasado el tope, salen los más viejos', () => {
  let m = {}
  for (let i = 1; i <= 4; i++) m = anotar(m, `f${i}`, { hoja: i, modo: 'auto', zoom: 1, en: i }, 3)
  assert.deepEqual(Object.keys(m).sort(), ['f2', 'f3', 'f4'])
  m = anotar(m, 'f2', { hoja: 9, modo: 'libre', zoom: 1.5, en: 10 }, 3)
  assert.equal((m as Record<string, { hoja: number }>).f2.hoja, 9)
  assert.equal(Object.keys(m).length, 3)
})
