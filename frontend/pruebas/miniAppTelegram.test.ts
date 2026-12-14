// La MINI APP de Telegram (2026-12-09, src/miniAppTelegram.ts): lo puro, que es leer el fragmento con que Telegram
// abre la Mini App y a dónde lleva lo que pedía el enlace. La firma la comprueba el servidor (rimay/tests/test_ingreso.py).
// Correr desde frontend/:  node --test pruebas/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hayAdondeVolver, initDataDeHash, rutaDeEntidad } from '../src/miniAppTelegram.ts'

/** Un fragmento como el que pone Telegram: el `initData` va codificado una vez dentro de `tgWebAppData`. */
const fragmento = (initData: string, extra = '&tgWebAppVersion=7.10&tgWebAppPlatform=android') =>
  `#tgWebAppData=${encodeURIComponent(initData)}${extra}`

test('el fragmento devuelve el initData tal como el servidor lo espera', () => {
  const initData = 'query_id=AAA&user=%7B%22id%22%3A1%7D&auth_date=1765000000&hash=abc'
  assert.equal(initDataDeHash(fragmento(initData)), initData)
})

test('no se decodifica de más: el user sigue codificado, como lo firmó Telegram', () => {
  // Decodificarlo dos veces rompería la firma, que se calcula sobre el valor tal cual viaja.
  const leido = initDataDeHash(fragmento('user=%7B%22id%22%3A1%7D&hash=abc'))
  assert.ok(leido.includes('user=%7B%22id%22%3A1%7D'))
  assert.ok(!leido.includes('{"id":1}'))
})

test('un fragmento que no es de Telegram no es Telegram', () => {
  for (const hash of ['', '#', '#/documentos', '#token=abc', '#tgWebAppVersion=7.10'])
    assert.equal(initDataDeHash(hash), '', hash)
})

test('un tgWebAppData vacío no se confunde con una sesión', () => {
  assert.equal(initDataDeHash('#tgWebAppData='), '')
})

test('el enlace abre la ficha que pedía el startapp', () => {
  assert.equal(rutaDeEntidad('entrada:32'), '/ir?a=entrada%3A32')
})

test('sin entidad, la portada', () => {
  assert.equal(rutaDeEntidad(''), '/')
})

// --- el botón Atrás de Telegram: solo si hay algo de Qillqa detrás ---------------------------------------------

test('en la primera pantalla, la que abrió el enlace, Atrás es de Telegram', () => {
  assert.equal(hayAdondeVolver(0, { idx: 0 }), false)
  assert.equal(hayAdondeVolver(undefined, { idx: 0 }), false)
  assert.equal(hayAdondeVolver(undefined, null), false)
})

test('tras navegar dentro de Qillqa, Atrás vuelve a la pantalla anterior', () => {
  assert.equal(hayAdondeVolver(2, { idx: 2 }), true)
  assert.equal(hayAdondeVolver(undefined, { idx: 1 }), true)
})

test('un diálogo abierto en la primera pantalla también se cierra con Atrás', () => {
  // Con la Navigation API el diálogo es una entrada más; sin ella, lo dice la marca que deja atras.ts.
  assert.equal(hayAdondeVolver(1, { idx: 0, qillqaAbierto: 3 }), true)
  assert.equal(hayAdondeVolver(undefined, { idx: 0, qillqaAbierto: 3 }), true)
})

test('donde hay Navigation API, manda su índice y no el estado', () => {
  assert.equal(hayAdondeVolver(0, { idx: 5 }), false)
})
