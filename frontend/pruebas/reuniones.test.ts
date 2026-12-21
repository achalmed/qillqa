// Pruebas de src/reuniones/puro.ts (2026-12-21): lo que decide qué se guarda, qué se reintenta y qué se dice.
// Correr desde frontend/:  node --test pruebas/reuniones.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { duracionLarga, esperaDe, formatoDe, huboCorte, alRetomar, minutosFaltantes, motivoMicrofono, parrafos, reloj, salidaDe, trozoDeRebanadas, type Rebanada } from '../src/reuniones/puro.ts'
import { cacheable } from '../src/cachelecturas.ts'

const reb = (i: number, texto: string, hasta = (i + 1) * 3000): Rebanada => ({ clave: 'c', n: 2, i, desde_ms: 60_000, hasta_ms: 60_000 + hasta, tipo: 'audio/webm;codecs=opus', blob: new Blob([texto]) })

test('lo que quedó de una pestaña que murió se une en orden, sin repetir', async () => {
  const t = trozoDeRebanadas([reb(2, 'C'), reb(0, 'A'), reb(1, 'B'), reb(1, 'B')])
  assert.equal(await t?.blob.text(), 'ABC')
  assert.deepEqual([t?.n, t?.desde_ms, t?.duracion_ms, t?.blob.type], [2, 60_000, 9000, 'audio/webm'])
})

test('detrás de un hueco no se sigue, y sin la primera no hay trozo', async () => {
  assert.equal(await trozoDeRebanadas([reb(0, 'A'), reb(2, 'C')])?.blob.text(), 'A')
  assert.equal(trozoDeRebanadas([reb(1, 'B')]), null)
  assert.equal(trozoDeRebanadas([]), null)
})

test('qué se hace con cada respuesta: nunca se tira audio por un corte ni por una sesión vencida', () => {
  assert.equal(salidaDe(200), 'listo')
  for (const e of [0, 500, 502, 503, 504, 408, 429]) assert.equal(salidaDe(e), 'esperar', String(e))
  assert.equal(salidaDe(422, true), 'esperar')      // el trozo llegó cortado: se manda otra vez
  assert.equal(salidaDe(422), 'detener')
  assert.equal(salidaDe(401), 'sin_sesion')
  assert.equal(salidaDe(403), 'detener')
  assert.equal(salidaDe(410), 'borrada')            // la única que lo quita del equipo
  for (const e of [409, 413, 415]) assert.equal(salidaDe(e), 'rechazado')
})

test('los intentos se espacian hasta un minuto', () => {
  assert.deepEqual([0, 1, 2, 9].map(esperaDe), [2000, 4000, 8000, 60_000])
})

test('un corte es que el audio dejó de llegar, no un retraso', () => {
  assert.equal(huboCorte(0, 3200), false)
  assert.equal(huboCorte(0, 11_000), false)
  assert.equal(huboCorte(0, 40_000), true)
})

test('el formato: webm en Chrome, mp4 en Safari, el del navegador si no se sabe', () => {
  assert.equal(formatoDe((m) => m.startsWith('audio/webm')), 'audio/webm;codecs=opus')
  assert.equal(formatoDe((m) => m === 'audio/mp4'), 'audio/mp4')
  assert.equal(formatoDe(() => false), '')
})

test('el reloj, las duraciones y los minutos que faltan', () => {
  assert.deepEqual([reloj(0), reloj(65_400), reloj(3_723_000)], ['00:00', '01:05', '1:02:03'])
  assert.deepEqual([20_000, 45 * 60_000, 60 * 60_000, 65 * 60_000].map(duracionLarga), ['menos de un minuto', '45 min', '1 h', '1 h 5 min'])
  assert.equal(minutosFaltantes([4]), 'el minuto 4')
  assert.equal(minutosFaltantes([9, 4, 5, 6, 12]), 'los minutos 4 a 6, 9 y 12')
})

test('la transcripción se lee en párrafos: por silencio, y por largo solo al acabar una frase', () => {
  const s = (d: number, t: string) => ({ d, h: d + 4, t })
  assert.deepEqual(parrafos([s(0, 'Buenos días.'), s(4, 'Empecemos.'), s(20, 'Otro tema.')]).map((p) => [p.d, p.t]), [[0, 'Buenos días. Empecemos.'], [20, 'Otro tema.']])
  const seguido = Array.from({ length: 16 }, (_, i) => s(i * 4, i === 12 ? 'fin.' : 'y'))
  assert.deepEqual(parrafos(seguido).map((p) => p.d), [0, 52])
  assert.deepEqual(parrafos([]), [])
})

test('el micrófono: cada motivo, con lo que hay que hacer', () => {
  assert.match(motivoMicrofono('NotAllowedError', true), /Permita el micrófono/)
  assert.match(motivoMicrofono('NotReadableError', true), /Otra aplicación/)
  assert.match(motivoMicrofono('NotAllowedError', false), /https/)
})

test('lo dicho en una reunión no queda copiado en el equipo', () => {
  assert.equal(cacheable('/api/reuniones'), false)
  assert.equal(cacheable('/api/reuniones/abc'), false)
})

test('retomar anota el rato que pasó cerrada, y uno muy corto no', () => {
  const g = { clave: 'a', cuenta: 'c', titulo: '', inicio_en: '', aviso_confirmado_en: '', aviso_texto: '', estado: 'abierta' as const, siguiente: 3, duracion_ms: 130_764.4, cortes: [], visto_en: '2026-12-21T15:00:00.000Z' }
  assert.deepEqual(alRetomar(g, new Date('2026-12-21T15:20:00.000Z')).cortes, [{ desde: '2026-12-21T15:00:00.000Z', hasta: '2026-12-21T15:20:00.000Z', en_ms: 130_764 }])
  assert.deepEqual(alRetomar(g, new Date('2026-12-21T15:00:05.000Z')).cortes, [])
})
