// Quedarse en el mismo lugar al maximizar un panel de la vista dividida (2026-12-28, src/mismoLugar.ts). Correr desde
// frontend/:  node --test pruebas/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { desajuste, firmaDe, fraccionEn, idEstable, masCercano, tiempoDeCuadro } from '../src/mismoLugar.ts'

test('un id sirve de seña solo si se conserva al volver a montar', () => {
  assert.ok(idEstable('campo-equipo') && idEstable('campo-cronica-2026-12-14:relato') && idEstable('sec-ficha'))
  for (const id of ['', ':r1a:', ':r2:-label', 'mui-42', '«r1»']) assert.equal(idEstable(id), false, id)
})

test('el texto que reconoce un elemento va sin espacios de más; lo vacío y lo enorme no sirven', () => {
  assert.equal(firmaDe('  2.4 \n  Equipo '), '2.4 Equipo')
  assert.equal(firmaDe(' 1 '), '')
  assert.equal(firmaDe('x'.repeat(4001)), '')
})

test('lo leído vuelve a su altura aunque el párrafo ocupe otro alto', () => {
  // En el panel angosto: un párrafo de 400 px que empieza 100 px por encima de la altura que se mira (y = 300).
  const f = fraccionEn(200, 400, 300)
  assert.equal(f, 0.25)
  // Ampliado mide 200 y quedó en 2000: hay que bajar lo que falte para que su cuarto esté en y = 320.
  assert.equal(desajuste(2000, 200, f, 320), 1730)
  assert.equal(desajuste(270, 200, f, 320), 0)
  // La altura fuera del elemento no se inventa un punto: su comienzo o su final.
  assert.equal(fraccionEn(500, 100, 300), 0)
  assert.equal(fraccionEn(0, 100, 300), 1)
  assert.equal(fraccionEn(0, 0, 300), 0)
})

test('con la misma frase dos veces, la más cercana a donde se estaba', () => {
  assert.equal(masCercano([0.1, 0.6, 0.9], 0.55), 1)
  assert.equal(masCercano([0.4], 0.9), 0)
  assert.equal(masCercano([], 0.5), -1)
})

test('mientras la pantalla se arma no corre el tiempo de espera', () => {
  assert.equal(tiempoDeCuadro(1000, 1016), 16)
  assert.equal(tiempoDeCuadro(1000, 3400), 50)
  assert.equal(tiempoDeCuadro(1000, 990), 0)
})
