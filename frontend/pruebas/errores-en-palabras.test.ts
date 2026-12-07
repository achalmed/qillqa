// Pruebas del error en palabras (2026-11-15: al pegar un estudio salía solo «Error 422»; src/erroresEnPalabras.ts).
// Correr desde frontend/:  node --test pruebas/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { erroresEnPalabras } from '../src/erroresEnPalabras.ts'

test('dice los errores de un pegado', () => {
  assert.equal(erroresEnPalabras({ codigo: 'pegado_invalido', errores: ['Falta «Título» (titulo), que es obligatorio.'], avisos: [] }),
    'Falta «Título» (titulo), que es obligatorio.')
})

test('dice dónde y qué en una validación de FastAPI', () => {
  assert.equal(erroresEnPalabras([{ loc: ['body', 'texto'], msg: 'Field required' }]), 'texto: Field required')
})

test('sin errores, deja el «Error N»', () => {
  assert.equal(erroresEnPalabras({ codigo: 'x' }), undefined)
  assert.equal(erroresEnPalabras(null), undefined)
})
