// Ocultar con un gesto (2026-11-25, src/gestoOcultar.ts).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { seOculta } from '../src/gestoOcultar.ts'

test('lejos, o corto y rápido, se va; lo demás vuelve', () => {
  assert.equal(seOculta(80, 0, 900, 'xy'), true)
  assert.equal(seOculta(-30, 0, 50, 'xy'), true)
  assert.equal(seOculta(30, 0, 400, 'xy'), false)
  assert.equal(seOculta(4, 2, 5, 'xy'), false)
  assert.equal(seOculta(0, -70, 600, 'xy'), true)
})
test('de lado nada más: desplazar la lista no la oculta', () => {
  assert.equal(seOculta(10, 90, 80, 'x'), false)
  assert.equal(seOculta(70, 20, 400, 'x'), true)
})
