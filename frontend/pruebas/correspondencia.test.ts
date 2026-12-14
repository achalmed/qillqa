// Pruebas de la correspondencia que comparten Estadísticas y el Mapa (2026-10-19, src/correspondencia.ts).
// Correr desde frontend/:  node --test pruebas/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RUTA_ESTADISTICAS, rutaEstado, rutaMapa, textoCorrespondencia, textoEspera, textoRecibidos, textoRespuesta, textoRespuestaRecibido } from '../src/correspondencia.ts'

test('cada cifra lleva a su lista o a su nodo del mapa', () => {
  assert.equal(rutaEstado('APROBADO'), '/documentos?estado=APROBADO')
  assert.equal(rutaMapa('inst:7'), '/mapa?foco=inst%3A7')
  assert.equal(rutaMapa(''), null)
  assert.equal(rutaMapa(undefined), null)
  assert.equal(RUTA_ESTADISTICAS, '/estadisticas#correspondencia')
})

test('la respuesta de un oficio se dice igual en las dos pantallas', () => {
  assert.equal(textoRespuesta({ respondido: true, dias: 10, espera: null }), 'Respondido en 10 días')
  assert.equal(textoRespuesta({ respondido: true, dias: 1, espera: null }), 'Respondido en 1 día')
  assert.equal(textoRespuesta({ respondido: true, dias: null, espera: null }), 'Respondido')
  assert.equal(textoRespuesta({ respondido: false, dias: null, espera: 39 }), 'Sin respuesta hace 39 días')
  assert.equal(textoRespuesta(undefined), '')
  assert.equal(textoEspera(39), 'hace 39 días')
  assert.equal(textoEspera(null), '')
})

test('la correspondencia de una institución, breve y completa', () => {
  assert.equal(
    textoCorrespondencia({ enviados: 22, respondidos: 3, sin_respuesta: 19, dias_promedio: 9 }),
    '22 oficios enviados · 3 con respuesta · respuesta en 9 días en promedio',
  )
  assert.equal(textoCorrespondencia({ enviados: 1, respondidos: 0, sin_respuesta: 1, dias_promedio: null }), '1 oficio enviado · ninguno con respuesta')
  assert.equal(textoCorrespondencia({ enviados: 0, respondidos: 0, sin_respuesta: 0, dias_promedio: null }), '')
})

// --- la otra mitad: lo que NOS mandaron (2026-12-08) --------------------------

test('lo recibido de una institución se cuenta aparte de lo que se le envió', () => {
  assert.equal(textoRecibidos({ recibidos: 12, respondidos: 9, por_responder: 3, dias_promedio: 6 }),
    '12 documentos recibidos · 9 respondidos · 3 por responder')
  assert.equal(textoRecibidos({ recibidos: 1, respondidos: 1, por_responder: 0, dias_promedio: null }),
    '1 documento recibido · 1 respondido')
  assert.equal(textoRecibidos({ recibidos: 2, respondidos: 0, por_responder: 2, dias_promedio: null }),
    '2 documentos recibidos · ninguno respondido · 2 por responder')
  assert.equal(textoRecibidos({ recibidos: 0, respondidos: 0, por_responder: 0, dias_promedio: null }), '')
})

test('un recibido se dice desde el despacho: lo contestamos nosotros', () => {
  assert.equal(textoRespuestaRecibido({ respondido: true, dias: 8, espera: null, requiere: true }), 'Respondido en 8 días')
  assert.equal(textoRespuestaRecibido({ respondido: false, dias: null, espera: 61, requiere: true }), 'Por responder hace 61 días')
  // Lo que llegó solo de conocimiento no está «sin responder»: no espera nada.
  assert.equal(textoRespuestaRecibido({ respondido: false, dias: null, espera: 64, requiere: false }), 'De conocimiento')
  assert.equal(textoRespuestaRecibido(undefined), '')
})
