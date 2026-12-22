// Tirar hacia abajo para actualizar (2026-12-21, src/tirarParaActualizar.ts).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { distanciaPara, esParaOtro, UMBRAL } from '../src/tirarParaActualizar.ts'

test('el círculo recorre la mitad que el dedo, con tope', () => {
  assert.equal(distanciaPara(-40), 0)
  assert.equal(distanciaPara(100), 50)
  assert.equal(distanciaPara(1000), 120)
})

test('hay que tirar a propósito: un roce no actualiza', () => {
  assert.ok(distanciaPara(60) < UMBRAL)
  assert.ok(distanciaPara(150) >= UMBRAL)
})

test('de lado o hacia arriba, el gesto es de otro', () => {
  assert.equal(esParaOtro(40, 10), true)
  assert.equal(esParaOtro(0, -5), true)
  assert.equal(esParaOtro(5, 30), false)
})
