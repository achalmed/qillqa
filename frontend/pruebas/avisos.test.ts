// Pruebas de la campana de avisos (2026-10-19, src/avisos.ts). Correr desde frontend/:  node --test pruebas/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agruparAvisos, horaBreve, limpiarAsunto, partirChat, partirRecordatorio, partirRegla, porSecciones } from '../src/avisos.ts'

const chat = (id: number, texto: string, leida = false, canal = 7) => ({ id, tipo: 'chat', texto, leida, destino: `chat:${canal}:${id}`, creado_en: null })

test('los mensajes seguidos de la misma persona en el mismo canal son UNA entrada', () => {
  const g = agruparAvisos([
    chat(5, 'María Quispe Rojas: HASTA EL MOMENTO, todo all right'),
    chat(4, 'María Quispe Rojas: JEJE'),
    chat(3, 'María Quispe Rojas: oky doky', true),
    { id: 2, tipo: 'recordatorio', texto: 'Recordatorio: 19/10 08:45 · Décima Segunda Sesión · Hemiciclo del Congreso', leida: true, destino: 'evento:9', creado_en: null },
    chat(1, 'María Quispe Rojas: ok', true, 8),
  ])
  assert.equal(g.length, 3)
  assert.equal(g[0].titulo, 'María Quispe Rojas')
  assert.equal(g[0].detalle, '3 mensajes · HASTA EL MOMENTO, todo all right')
  assert.equal(g[0].sinLeer, 2)
  assert.deepEqual(g[0].avisos.map((a) => a.id), [5, 4, 3])
  assert.equal(g[1].titulo, 'Décima Segunda Sesión')
  assert.equal(g[1].detalle, '19/10 08:45 · Hemiciclo del Congreso')
  assert.equal(g[2].titulo, 'María Quispe Rojas')
  assert.equal(g[2].detalle, 'ok')
})

test('el documento que ya dice el texto no se repite', () => {
  const g = agruparAvisos([{ id: 9, tipo: 'plazo', texto: 'Venció 14/10: Firmas de adhesión', leida: false, destino: 'tarea:3', creado_en: null, documento: 'Tarea: Firmas de adhesión' }])
  assert.deepEqual([g[0].titulo, g[0].detalle], ['Firmas de adhesión', 'Venció 14/10'])
})

test('partir un chat y un recordatorio', () => {
  assert.deepEqual(partirChat('Ana: hola: qué tal'), ['Ana', 'hola: qué tal'])
  assert.deepEqual(partirChat('sin nombre'), ['sin nombre', ''])
  assert.deepEqual(partirRecordatorio('Recordatorio: 19/10 todo el día · Feria'), ['Feria', '19/10 todo el día'])
  assert.equal(partirRecordatorio('Le observaron el oficio'), null)
})

test('la hora breve: hoy la hora, ayer «ayer», antes día/mes', () => {
  const ahora = new Date(2026, 9, 19, 10, 0)
  assert.match(horaBreve(new Date(2026, 9, 19, 9, 33).toISOString(), ahora), /9:33/)
  assert.equal(horaBreve(new Date(2026, 9, 18, 18, 42).toISOString(), ahora), 'ayer')
  assert.equal(horaBreve(new Date(2026, 9, 10, 8, 0).toISOString(), ahora), '10/10')
  assert.equal(horaBreve(null, ahora), '')
})

const regla = (id: number, texto: string, documento: string, leida = false) => ({ id, tipo: 'regla', texto, leida, destino: `entrada:${id}`, creado_en: null, documento })

test('un recibido vencido: su asunto, de qué documento y el plazo, sin repetir nada', () => {
  const [a, b] = agruparAvisos([
    regla(1, 'Venció sin respuesta: «Solicitamos REUNIÓN.» (plazo 2026-11-24).', 'Recibido: Oficio N° 1046-2026-COMITÉ NACIONAL — Solicitamos REUNIÓN.'),
    regla(2, 'Venció sin respuesta: «1.- Denuncia por abuso funcional (Expediente N° 03723) contra funcionarios. 2.- Solicitud de audiencia.» (plaz', 'Recibido: Oficio N° 294-2026 — 1.- Denuncia por abuso'),
  ])
  assert.deepEqual([a.titulo, a.detalle], ['Solicitamos REUNIÓN.', 'Oficio N° 1046-2026-COMITÉ NACIONAL · plazo 24/11'])
  assert.deepEqual([b.titulo, b.detalle], ['Denuncia por abuso funcional (Expediente N° 03723) contra funcionarios. 2.- Solicitud de audiencia.', 'Oficio N° 294-2026'])
})
test('la tarea vencida dice el título y, debajo, cuándo venció', () => {
  const [g] = agruparAvisos([{ id: 1, tipo: 'plazo', texto: 'Venció 18/11: Revisar el trámite de Oficio N°0214', leida: false, destino: 'tarea:4', creado_en: null, documento: 'Tarea: Revisar el trámite de Oficio N°0214' }])
  assert.deepEqual([g.titulo, g.detalle], ['Revisar el trámite de Oficio N°0214', 'Venció 18/11'])
})
test('el asunto, limpio; lo que no es de una regla no se parte', () => {
  assert.equal(limpiarAsunto('1.- Pedido   urgente (caso de la'), 'Pedido urgente')
  assert.equal(limpiarAsunto('Ley (texto) completa'), 'Ley (texto) completa')
  assert.equal(partirRegla('Le observaron el oficio'), null)
  assert.equal(partirRegla('Se numeró OF-0123: «Pide informe».')?.etiqueta, 'Se numeró OF-0123')
})
test('por secciones: lo no leído junto por lo que es; lo leído, aparte', () => {
  const { secciones, leidos } = porSecciones([
    regla(9, 'Venció sin respuesta: «A» (plazo 2026-11-24).', ''), chat(8, 'Ana: hola'), regla(7, 'Venció sin respuesta: «B» (plazo 2026-11-23).', ''),
    regla(6, 'Nuevo recibido: «C» de Juan (urgente).', ''), regla(5, 'Venció sin respuesta: «D».', '', true),
  ])
  assert.deepEqual(secciones.map((x) => [x.clase, x.sinLeer]), [['recibidos-vencidos', 2], ['mensajes', 1], ['recibidos', 1]])
  assert.deepEqual(leidos.map((g) => g.titulo), ['D'])
})

test('la misma cosa avisada varias veces es una sola línea, y leerla los lee todos', () => {
  const t = (id: number, texto: string) => ({ id, tipo: 'plazo', texto, leida: false, destino: 'tarea:138', creado_en: null, documento: '' })
  const { secciones } = porSecciones([t(9, 'Venció 14/11: Informe'), t(5, 'Venció 14/11: Informe'), { ...t(4, 'Venció 29/10: Otro'), destino: 'tarea:9' }, t(3, 'Vence 14/11: Informe'),
    regla(8, 'Venció sin respuesta: «Pedido» (plazo 2026-11-17).', ''), { ...regla(8, 'Sin respuesta: venció el plazo (2026-11-17) de «Pedido».', 'Recibido: Carta 15 — Pedido'), id: 2, tipo: 'entrada' }])
  assert.deepEqual(secciones.map((s) => [s.clase, s.grupos.map((g) => [g.titulo, g.avisos.map((a) => a.id)])]), [
    ['tareas', [['Informe', [9, 5, 3]], ['Otro', [4]]]], ['recibidos-vencidos', [['Pedido', [8, 2]]]],
  ])
  assert.equal(secciones[1].grupos[0].detalle, 'plazo 17/11')
})
