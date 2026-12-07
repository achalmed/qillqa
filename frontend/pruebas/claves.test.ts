// Pruebas de la copia de las claves viejas del navegador (src/claves.ts; la misma regla corre en index.html).
// Correr desde frontend/: node --test pruebas/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { claveNueva, DE_LA_SESION, migrarClaves } from '../src/claves.ts'

const almacen = (inicial: Record<string, string>) => {
  const m = new Map(Object.entries(inicial))
  return {
    get length() { return m.size },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { m.set(k, v) },
    m,
  }
}

test('las preferencias y lo pendiente pasan a su nombre nuevo', () => {
  const a = almacen({ 'sgdp-mediateca-agrupar': 'album', sgdp_rendicion_borrador_7: '{}', otra: 'x' })
  assert.equal(migrarClaves(a), 2)
  assert.equal(a.getItem('qillqa-mediateca-agrupar'), 'album')
  assert.equal(a.getItem('qillqa_rendicion_borrador_7'), '{}')
  assert.equal(a.getItem('sgdp_rendicion_borrador_7'), '{}')   // la vieja se queda hasta la fase 7
  assert.equal(a.getItem('otra'), 'x')
})

test('la sesión vieja no revive: tras salir, la ficha vencida no vuelve', () => {
  const a = almacen({ sgdp_token: 'vencida', sgdp_rol: 'administrador', sgdp_clave_temporal: 'si', sgdp_datos_pendientes: 'si' })
  assert.equal(migrarClaves(a), 0)
  assert.equal(a.getItem('qillqa_token'), null)
})

test('index.html lleva la misma regla', () => {
  assert.ok(readFileSync(new URL('../index.html', import.meta.url), 'utf8').includes(DE_LA_SESION.source))
})

test('no pisa lo que ya se escribió con el nombre nuevo y se puede repetir', () => {
  const a = almacen({ sgdp_vista: 'viejo', qillqa_vista: 'nuevo' })
  assert.equal(migrarClaves(a), 0)
  assert.equal(a.getItem('qillqa_vista'), 'nuevo')
  assert.equal(migrarClaves(a), 0)
})

test('solo las claves que empiezan con el nombre viejo', () => {
  assert.equal(claveNueva('sgdp_vista'), 'qillqa_vista')
  assert.equal(claveNueva('tiqsi_token'), null)
  assert.equal(claveNueva('mi_sgdp'), null)
})
