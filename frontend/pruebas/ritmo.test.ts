// Pruebas del ritmo de las consultas de fondo (red lenta, 2026-11-21; src/ritmo.ts). Correr desde frontend/:
//   node --test pruebas/*.test.ts
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { RITMO, cadaTanto, intervaloAvisos, intervaloPresencia } from '../src/ritmo.ts'

test('los avisos: 30 s con buena red, 90 s con red lenta', () => {
  assert.equal(intervaloAvisos(true), 30_000)
  assert.equal(intervaloAvisos(false), 90_000)
})

test('la presencia: 30 s visible, 50 s con red lenta y 120 s oculta, con cualquier red', () => {
  assert.equal(intervaloPresencia(true, true), 30_000)
  assert.equal(intervaloPresencia(true, false), 50_000)
  assert.equal(intervaloPresencia(false, true), 120_000)
  assert.equal(intervaloPresencia(false, false), 120_000)
})

test('los latidos caben en los umbrales del servidor (backend/app/servicios/presencia.py)', () => {
  const fuente = readFileSync(new URL('../../backend/app/servicios/presencia.py', import.meta.url), 'utf8')
  const enLinea = Number(/EN_LINEA_HASTA = timedelta\(seconds=(\d+)\)/.exec(fuente)?.[1]) * 1000
  const ausente = Number(/AUSENTE_HASTA = timedelta\(minutes=(\d+)\)/.exec(fuente)?.[1]) * 60_000
  // Visible: un latido lento (hasta 20 s por el enlace público con señal débil) no debe pasar por «ausente».
  assert.ok(RITMO.presencia.lenta + 20_000 <= enLinea, `${RITMO.presencia.lenta} + 20 s > ${enLinea}`)
  assert.ok(RITMO.presencia.holgada + 20_000 <= enLinea)
  // Oculta: sigue «ausente» y no pasa a «desconectado».
  assert.ok(RITMO.presencia.oculta * 2 <= ausente)
})

test('cadaTanto: recalcula el intervalo en cada vuelta, «ahora» vuelve a contar y «detener» para', () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  const g = globalThis as unknown as { window?: unknown }
  const previo = g.window
  g.window = globalThis
  try {
    let llamadas = 0
    let intervalo = 1000
    const ritmo = cadaTanto(() => { llamadas++ }, () => intervalo)
    mock.timers.tick(999)
    assert.equal(llamadas, 0)
    mock.timers.tick(1)
    assert.equal(llamadas, 1)
    intervalo = 5000 // la red empeoró: la próxima vuelta ya espera más
    mock.timers.tick(1000)
    assert.equal(llamadas, 2)
    mock.timers.tick(4999)
    assert.equal(llamadas, 2)
    // Al volver la pestaña: en el acto, y el siguiente cuenta desde aquí (no queda el reloj viejo).
    intervalo = 1000
    ritmo.ahora()
    assert.equal(llamadas, 3)
    mock.timers.tick(1000)
    assert.equal(llamadas, 4)
    ritmo.detener()
    mock.timers.tick(10_000)
    assert.equal(llamadas, 4)
  } finally {
    g.window = previo
    mock.timers.reset()
  }
})
