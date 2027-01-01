// Pruebas de src/reuniones/puro.ts (2026-12-21): lo que decide qué se guarda, qué se reintenta y qué se dice.
// Correr desde frontend/:  node --test pruebas/reuniones.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EXTENSIONES_AUDIO, comoSrt, comoTexto, corregidos, extensionDe, nombreDeArchivo, paraCampoFecha, reparoDeArchivo, tituloDeArchivo } from '../src/reuniones/puro.ts'
import { readFileSync } from 'node:fs'
import { conMarca, equipoDe, leerAjustes, msEnVivo, porCumplir, restriccionesDe, type Vivo } from '../src/reuniones/puro.ts'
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

// --- subir un audio, descargar y corregir (2026-12-24) ---

test('solo se sube lo que el servidor sabe leer, y la lista es la suya', () => {
  const servidor = readFileSync(new URL('../../backend/app/servicios/reuniones_union.py', import.meta.url), 'utf8')
  const suyas = [...servidor.slice(servidor.indexOf('DE_ARCHIVO = {'), servidor.indexOf('LECTOR = DE_ARCHIVO')).matchAll(/"(\w+)": "/g)].map((m) => m[1]).sort()
  assert.deepEqual(EXTENSIONES_AUDIO, suyas)
  assert.equal(extensionDe('Asamblea.de.Vinchos.MP3'), 'mp3')
  assert.equal(reparoDeArchivo('audio de WhatsApp.opus', 1200), '')
  assert.match(reparoDeArchivo('acta.pdf', 1200), /no es un audio/)
  assert.match(reparoDeArchivo('sesion.mp4', 2 * 1024 ** 3), /1 GB/)
  assert.match(reparoDeArchivo('vacio.mp3', 0), /vacío/)
})

test('el título y la fecha salen del archivo', () => {
  assert.equal(tituloDeArchivo('reunion_con-la__municipalidad.m4a'), 'reunion con la municipalidad')
  assert.equal(paraCampoFecha(new Date(2026, 11, 4, 9, 5)), '2026-12-04T09:05')
  assert.equal(nombreDeArchivo('  Mesa: agua/desagüe? '), 'Mesa agua desagüe')
  assert.equal(nombreDeArchivo('///'), 'reunion')
})

test('el texto se descarga con sus minutos y como subtítulos', () => {
  const s = [{ d: 0, h: 2.5, t: 'Buenos días.' }, { d: 3661.25, h: 3661.3, t: 'Gracias.' }]
  assert.equal(comoTexto('Mesa', 'lun 21 dic', s), 'Mesa\nlun 21 dic\n\n[00:00] Buenos días.\n\n[1:01:01] Gracias.\n')
  assert.equal(comoSrt(s), '1\n00:00:00,000 --> 00:00:02,500\nBuenos días.\n\n2\n01:01:01,250 --> 01:01:01,750\nGracias.\n')
})

test('corregir guarda cada párrafo con su minuto y quita el que se vació', () => {
  const ps = [{ d: 0, h: 5, t: 'El alcalde de binchos.' }, { d: 9, h: 12, t: 'eh, este…' }, { d: 20, h: 22, t: 'Gracias.' }]
  assert.deepEqual(corregidos(ps, ['El alcalde  de Vinchos. ', '  ']), [{ d: 0, h: 5, t: 'El alcalde de Vinchos.' }, { d: 20, h: 22, t: 'Gracias.' }])
})

// --- el micrófono, las marcas y el control desde otro equipo (2026-12-24) ---

test('con un micrófono externo se graba sin los filtros de voz, y si no está se usa el que haya', () => {
  assert.deepEqual(restriccionesDe({ microfono: '', sala: false }), { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 })
  assert.deepEqual(restriccionesDe({ microfono: 'usb-1', sala: true }), { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1, deviceId: { ideal: 'usb-1' } })
  assert.deepEqual(leerAjustes(null), { microfono: '', sala: false })
  assert.deepEqual(leerAjustes('{"microfono":"usb-1","sala":true,"otro":1}'), { microfono: 'usb-1', sala: true })
  assert.deepEqual(leerAjustes('no es json'), { microfono: '', sala: false })
  assert.deepEqual([equipoDe('Mozilla/5.0 (Linux; Android 14) Mobile'), equipoDe('Mozilla/5.0 (X11; Linux x86_64)')], ['Celular', 'Computadora'])
})

test('los momentos marcados van en orden y dos toques seguidos son uno', () => {
  let m = conMarca([], 90_400, '  el  acuerdo ')
  m = conMarca(m, 5000)
  m = conMarca(m, 90_900, 'repetido')
  assert.deepEqual(m, [{ en_ms: 5000, nota: '' }, { en_ms: 90_400, nota: 'el acuerdo' }])
  assert.match(comoTexto('Mesa', 'hoy', [{ d: 0, h: 1, t: 'Hola.' }], m), /Momentos marcados\n\[00:05\] Momento marcado\n\[01:30\] el acuerdo\n\n\[00:00\] Hola\./)
})

test('el reloj de la grabación de otro equipo sigue corriendo entre latido y latido, salvo en pausa', () => {
  const v = { fase: 'grabando', ms: 60_000, hace_ms: 2000 } as Vivo
  assert.equal(msEnVivo(v, 1500), 63_500)
  assert.equal(msEnVivo({ ...v, fase: 'pausa' }, 1500), 60_000)
  assert.deepEqual(porCumplir([{ id: 9 }, { id: 4 }, { id: 7 }], 4).map((o) => o.id), [7, 9])
})
