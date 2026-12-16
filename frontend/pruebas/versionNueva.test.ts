// La versión nueva llega sola (2026-12-15): qué es otra versión, y cuándo se recarga sin preguntar.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AUSENCIA_MS, decidir, esOtra, marcaDeEntrada, nadaAMedias } from '../src/versionNueva.ts'

const limpia = { ruta: '/agenda', tocada: false, ocupada: false }

test('la marca sale del archivo de entrada, como la escribe el build', () => {
  assert.equal(marcaDeEntrada('/assets/index-D74xtCRV.js'), 'D74xtCRV')
  assert.equal(marcaDeEntrada('/assets/index-a-b_cdEF.js'), 'a-b_cdEF')
  assert.equal(marcaDeEntrada('/src/main.tsx'), null)
  assert.equal(marcaDeEntrada(null), null)
})
test('es otra solo si se conocen las dos y difieren', () => {
  assert.ok(esOtra('D74xtCRV', '20261215133702-AAAAAAAA'))
  assert.ok(!esOtra('D74xtCRV', '20261215133702-D74xtCRV'))
  assert.ok(!esOtra('a-b_cdEF', '20261215133702-a-b_cdEF'))
  assert.ok(!esOtra(null, '20261215133702-D74xtCRV') && !esOtra('D74xtCRV', undefined))
})
test('al volver tras un rato, o sin nadie mirando, se recarga sola; en uso, avisa', () => {
  assert.equal(decidir(limpia, true, AUSENCIA_MS, false), 'recargar')
  assert.equal(decidir(limpia, false, 0, false), 'recargar')
  assert.equal(decidir(limpia, true, 0, false), 'avisar')
})
test('con algo a medias, o en un editor, nunca se recarga sola', () => {
  assert.ok(nadaAMedias(limpia) && nadaAMedias({ ...limpia, ruta: '/agenda/' }) && nadaAMedias({ ...limpia, ruta: '/' }))
  for (const s of [{ ...limpia, tocada: true }, { ...limpia, ocupada: true }, { ...limpia, ruta: '/documentos/148' }, { ...limpia, ruta: '/consolidados' }, { ...limpia, ruta: '/chat' }]) {
    assert.equal(decidir(s, false, AUSENCIA_MS * 10, false), 'avisar')
  }
})
test('si ya se recargó por esa versión y volvió la misma, no entra en bucle', () => {
  assert.equal(decidir(limpia, false, AUSENCIA_MS, true), 'avisar')
})
