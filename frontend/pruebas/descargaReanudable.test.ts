// Pruebas de las descargas que se retoman (red lenta, 2026-11-20; src/descargaReanudable.ts). Correr desde frontend/:
//   node --test pruebas/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  type Avance, continuaDesde, esperaPorIntento, leerConReanudacion, textoDescarga, totalDe, validadorDe,
} from '../src/descargaReanudable.ts'

const bytes = (texto: string) => new TextEncoder().encode(texto)
const ARCHIVO = 'abcdefghijklmnopqrstuvwxyz'
const ETAG = '"v1"'

/** Un cuerpo que entrega `partes` y luego termina, se corta (error) o se queda callado (nunca termina). */
function cuerpo(partes: string[], fin: 'termina' | 'corta' | 'calla' = 'termina'): ReadableStream<Uint8Array> {
  let i = 0
  return new ReadableStream<Uint8Array>({
    pull(control) {
      if (i < partes.length) return control.enqueue(bytes(partes[i++]))
      if (fin === 'termina') return control.close()
      if (fin === 'corta') return control.error(new TypeError('network error'))
      return new Promise<void>(() => undefined) // callado
    },
  })
}

function respuesta(partes: string[], fin: 'termina' | 'corta' | 'calla', cabeceras: Record<string, string>, estado = 200): Response {
  return new Response(cuerpo(partes, fin), { status: estado, headers: cabeceras })
}

const ENTERA = { 'accept-ranges': 'bytes', etag: ETAG, 'content-length': String(ARCHIVO.length), 'content-type': 'application/pdf' }
const sinEspera = () => 0

test('sin cortes: el archivo entero y el avance hasta el total', async () => {
  const avances: Avance[] = []
  const blob = await leerConReanudacion(respuesta(['abcdefghij', 'klmnopqrstuvwxyz'], 'termina', ENTERA), {
    reanudar: () => assert.fail('no debía retomar'),
    alAvanzar: (a) => avances.push(a),
  })
  assert.equal(await blob.text(), ARCHIVO)
  assert.equal(blob.type, 'application/pdf')
  assert.deepEqual(avances.at(-1), { recibidos: 26, total: 26, reintentos: 0, reintentando: false })
})

test('un corte a mitad: se pide el resto desde lo recibido, con el ETag, y se completa', async () => {
  const pedidos: [number, string][] = []
  const avances: Avance[] = []
  const blob = await leerConReanudacion(respuesta(['abcdefghij'], 'corta', ENTERA), {
    reanudar: async (desde, validador) => {
      pedidos.push([desde, validador])
      return respuesta([ARCHIVO.slice(desde)], 'termina', { ...ENTERA, 'content-range': `bytes ${desde}-25/26` }, 206)
    },
    alAvanzar: (a) => avances.push(a),
    esperaMs: sinEspera,
  })
  assert.equal(await blob.text(), ARCHIVO)
  assert.deepEqual(pedidos, [[10, ETAG]])
  assert.ok(avances.some((a) => a.reintentando && a.recibidos === 10))
  assert.equal(avances.at(-1)?.reintentos, 1)
})

test('si el archivo cambió en el servidor (200 en vez de 206), se empieza de cero: nunca se pegan dos versiones', async () => {
  const blob = await leerConReanudacion(respuesta(['abcdefghij'], 'corta', ENTERA), {
    reanudar: async () => respuesta(['NUEVO'], 'termina', { ...ENTERA, etag: '"v2"', 'content-length': '5' }),
    esperaMs: sinEspera,
  })
  assert.equal(await blob.text(), 'NUEVO')
})

test('sin Accept-Ranges no se puede retomar: el corte es un error, como antes', async () => {
  const { 'accept-ranges': _sinRangos, ...sinRangos } = ENTERA
  await assert.rejects(
    leerConReanudacion(respuesta(['abc'], 'corta', sinRangos), { reanudar: () => assert.fail('no debía retomar'), esperaMs: sinEspera }),
    /network error/,
  )
})

test('una red callada se da por cortada y se retoma', async () => {
  const blob = await leerConReanudacion(respuesta(['abcdefghij'], 'calla', ENTERA), {
    reanudar: async (desde) => respuesta([ARCHIVO.slice(desde)], 'termina', { ...ENTERA, 'content-range': `bytes ${desde}-25/26` }, 206),
    silencioMs: 30,
    esperaMs: sinEspera,
  })
  assert.equal(await blob.text(), ARCHIVO)
})

test('sin red al retomar, lo intenta las veces previstas y se rinde', async () => {
  let pedidos = 0
  await assert.rejects(
    leerConReanudacion(respuesta(['abc'], 'corta', ENTERA), {
      reanudar: async () => {
        pedidos++
        throw new TypeError('Failed to fetch')
      },
      intentos: 3,
      esperaMs: sinEspera,
    }),
  )
  assert.equal(pedidos, 3)
})

test('un 206 que no empieza donde quedamos no se pega: error', async () => {
  await assert.rejects(
    leerConReanudacion(respuesta(['abcdefghij'], 'corta', ENTERA), {
      reanudar: async () => respuesta(['zz'], 'termina', { ...ENTERA, 'content-range': 'bytes 0-1/26' }, 206),
      esperaMs: sinEspera,
    }),
    /No se pudo retomar/,
  )
})

test('cabeceras: total, validador y continuidad', () => {
  assert.equal(totalDe(new Response('', { headers: { 'content-length': '500' } })), 500)
  assert.equal(totalDe(new Response('', { headers: { 'content-length': '120', 'content-encoding': 'gzip' } })), null)
  assert.equal(totalDe(new Response('', { status: 206, headers: { 'content-range': 'bytes 10-499/500' } })), 500)
  assert.equal(validadorDe(new Response('', { headers: { 'accept-ranges': 'bytes', etag: '"x"' } })), '"x"')
  assert.equal(validadorDe(new Response('', { headers: { 'accept-ranges': 'bytes', etag: 'W/"x"', 'last-modified': 'ayer' } })), 'ayer')
  assert.equal(validadorDe(new Response('', { headers: { etag: '"x"' } })), '')
  assert.equal(continuaDesde(new Response('', { status: 206, headers: { 'content-range': 'bytes 10-25/26' } }), 10), true)
  assert.equal(continuaDesde(new Response('', { status: 206, headers: { 'content-range': 'bytes 100-125/126' } }), 10), false)
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(esperaPorIntento), [1000, 2000, 4000, 8000, 15000, 15000])
})

test('el texto del aviso', () => {
  const base = { etiqueta: 'Descargando', reintentando: false }
  assert.equal(textoDescarga({ ...base, recibidos: 1.2 * 1024 * 1024, total: 4.8 * 1024 * 1024 }), 'Descargando · 1.2 de 4.8 MB')
  assert.equal(textoDescarga({ ...base, recibidos: 300 * 1024, total: null }), 'Descargando · 300 KB')
  assert.equal(textoDescarga({ ...base, recibidos: 0, total: null }), 'Descargando')
  assert.equal(textoDescarga({ ...base, reintentando: true, recibidos: 2 * 1024 * 1024, total: 5e6 }), 'Se cortó la señal; retomando desde 2.0 MB')
})
