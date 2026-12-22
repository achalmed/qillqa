// Lo que el teléfono suma (src/telefono.ts, 2026-12-21): qué funciones declara la app y el enlace que abre su escáner.
// Correr desde frontend/: node --test pruebas/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { elTelefonoPuede, enlaceCentro, enlaceEscaner, enlaceGaleria, enlaceGrabar, enlaceHoy, enlaceLlamadas, enlaceRecorrido, funcionesDe } from '../src/telefono.ts'

test('las funciones vienen con coma, sin repetir, y solo palabras simples', () => {
  assert.deepEqual(funcionesDe('?telefono=escaner'), ['escaner'])
  assert.deepEqual(funcionesDe('?subir=1&telefono=escaner,grabadora,escaner'), ['escaner', 'grabadora'])
  assert.deepEqual(funcionesDe('?telefono=<script>,ES,a'), [])
  assert.deepEqual(funcionesDe('?subir=1'), [])
})

test('el enlace va solo a la app de Qillqa, con la cuenta y, si lo hay, el código', () => {
  assert.equal(enlaceEscaner(9, 'ab_c-1'), 'intent://escanear?cuenta=9&codigo=ab_c-1#Intent;scheme=qillqa;package=qillqa.chaski;end')
  assert.equal(enlaceEscaner(9), 'intent://escanear?cuenta=9#Intent;scheme=qillqa;package=qillqa.chaski;end')
  assert.ok(!enlaceEscaner(9, '#Intent;package=otra;').includes('package=otra'))
})

test('el del recorrido lleva además la semana', () => {
  assert.equal(enlaceRecorrido(4, 9, 'ab_c-1'),
    'intent://recorrido?semana=4&cuenta=9&codigo=ab_c-1#Intent;scheme=qillqa;package=qillqa.chaski;end')
  assert.equal(enlaceRecorrido(4, 9), 'intent://recorrido?semana=4&cuenta=9#Intent;scheme=qillqa;package=qillqa.chaski;end')
})

test('el del widget «Hoy» lleva solo la cuenta y el código', () => {
  assert.equal(enlaceHoy(9, 'ab_c-1'), 'intent://hoy?cuenta=9&codigo=ab_c-1#Intent;scheme=qillqa;package=qillqa.chaski;end')
  assert.equal(enlaceHoy(9), 'intent://hoy?cuenta=9#Intent;scheme=qillqa;package=qillqa.chaski;end')
})

test('el de la grabadora lleva solo la cuenta y el código: nada de la reunión ni del aviso', () => {
  assert.equal(enlaceGrabar(9, 'ab_c-1'), 'intent://grabar?cuenta=9&codigo=ab_c-1#Intent;scheme=qillqa;package=qillqa.chaski;end')
  assert.equal(enlaceGrabar(9), 'intent://grabar?cuenta=9#Intent;scheme=qillqa;package=qillqa.chaski;end')
})

test('el de la galería no dice qué hacer: solo la cuenta y el código', () => {
  assert.equal(enlaceGaleria(9, 'ab_c-1'), 'intent://galeria?cuenta=9&codigo=ab_c-1#Intent;scheme=qillqa;package=qillqa.chaski;end')
})

test('el de saber quién llama lleva solo la cuenta y el código: ningún dato del Directorio', () => {
  assert.equal(enlaceLlamadas(9, 'ab_c-1'), 'intent://llamadas?cuenta=9&codigo=ab_c-1#Intent;scheme=qillqa;package=qillqa.chaski;end')
  assert.equal(enlaceLlamadas(9), 'intent://llamadas?cuenta=9#Intent;scheme=qillqa;package=qillqa.chaski;end')
})

test('fuera de la app no hay escáner, recorrido, widget, grabadora, galería ni llamadas', () => {
  assert.equal(elTelefonoPuede('escaner'), false)
  assert.equal(elTelefonoPuede('recorrido'), false)
  assert.equal(elTelefonoPuede('hoy'), false)
  assert.equal(elTelefonoPuede('grabadora'), false)
  assert.equal(elTelefonoPuede('galeria'), false)
  assert.equal(elTelefonoPuede('llamadas'), false)
})

test('el del centro de control no lleva cuenta ni código: solo la versión publicada, si se sabe', () => {
  assert.equal(enlaceCentro(14), 'intent://centro?publicada=14#Intent;scheme=qillqa;package=qillqa.chaski;end')
  assert.equal(enlaceCentro(), 'intent://centro#Intent;scheme=qillqa;package=qillqa.chaski;end')
  assert.equal(enlaceCentro(0), 'intent://centro#Intent;scheme=qillqa;package=qillqa.chaski;end')
})
