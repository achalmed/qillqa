// La app de Android que se descarga de Qillqa (src/appAndroid.ts y la versión de src/telefono.ts, 2026-12-21).
// Correr desde frontend/: node --test pruebas/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { equipoDe, situacion, tocaOfrecer } from '../src/appAndroid.ts'
import { versionDe, versionDeLaApp } from '../src/telefono.ts'

test('la app dice su versión; una que no la dice cuenta como anterior a todas', () => {
  assert.equal(versionDe('?telefono=escaner&app=13'), 13)
  for (const mala of ['?telefono=escaner', '?app=', '?app=-1', '?app=1e9', '?app=0', '?app=<b>', '?app=1234567']) assert.equal(versionDe(mala), 0, mala)
  assert.equal(versionDeLaApp(), null)
})

test('solo hay versión nueva dentro de la app y si la publicada es mayor', () => {
  assert.equal(situacion(13, null), 'fuera')
  assert.equal(situacion(13, 0), 'nueva')
  assert.equal(situacion(13, 12), 'nueva')
  assert.equal(situacion(13, 13), 'al_dia')
  assert.equal(situacion(13, 14), 'al_dia')
})

test('el equipo sale del navegador', () => {
  assert.equal(equipoDe('Mozilla/5.0 (Linux; Android 16; SM-A576B) Chrome/143 Mobile'), 'android')
  assert.equal(equipoDe('Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)'), 'iphone')
  assert.equal(equipoDe('Mozilla/5.0 (X11; Linux x86_64) Chrome/143'), 'computadora')
})

test('«Luego» calla esa versión un día, no la siguiente', () => {
  const t = 1_800_000_000_000
  assert.equal(tocaOfrecer(13, null, t), true)
  assert.equal(tocaOfrecer(13, `13@${t - 3600_000}`, t), false)
  assert.equal(tocaOfrecer(13, `13@${t - 25 * 3600_000}`, t), true)
  assert.equal(tocaOfrecer(14, `13@${t}`, t), true)
  assert.equal(tocaOfrecer(13, 'basura', t), true)
})
