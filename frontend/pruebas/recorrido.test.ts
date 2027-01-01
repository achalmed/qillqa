/** El recorrido que conduce Qinti (src/recorrido.ts) y su regla de no tapar (src/qinti.ts): lo puro. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { enLista, pasosDeModulo, pasosGenerales, sitioDelGlobo, textoDeModulo } from '../src/recorrido.ts'
import { sitioArrimada, sitioLibre, sitiosPosibles } from '../src/qinti.ts'

const m = (id: string, extra: object = {}) => ({ id, nombre: id.toUpperCase(), ruta: `/${id}`, descripcion: `desc ${id}`, opciones: [], ...extra }) as never

test('el recorrido general solo enseña lo que la cuenta ve, en su orden', () => {
  const pasos = pasosGenerales([m('inicio', { ruta: '/' }), m('directorio'), m('documentos'), m('mapa'), m('admin'), m('cuenta', { oculto: true })], 'Ana')
  const ids = pasos.map((p) => p.id)
  assert.deepEqual(ids, ['hola', 'inicio', 'menu', 'menu-abierto', 'modulo:documentos', 'modulo:directorio', 'otros', 'avisos', 'cuenta', 'plumaje', 'fin'])
  assert.match(pasos[0].titulo, /Ana/)
  // Lo de administración y lo oculto no se cuentan entre «los demás».
  assert.match(pasos.find((p) => p.id === 'otros')!.titulo, /uno más/)
})

test('sin más módulos no hay paso de «los demás», y ningún paso se queda sin texto', () => {
  const pasos = pasosGenerales([m('documentos')], '')
  assert.ok(!pasos.some((p) => p.id === 'otros'))
  assert.ok(pasos.every((p) => p.titulo && p.texto))
  // Solo se pide tocar algo que se deshace solo: el menú.
  assert.deepEqual(pasos.filter((p) => p.tocar).map((p) => p.id), ['menu'])
})

test('el recorrido de un módulo: sus secciones visibles y sus acciones, sin lo de administración', () => {
  const o = (etiqueta: string, extra: object = {}) => ({ etiqueta, ruta: `/x/${etiqueta}`, icono: null, ...extra })
  const mod = m('documentos', { opciones: [o('Bandeja', { ayuda: 'Todo lo de la entidad' }), o('Papelera', { soloAdmin: true }), o('Nuevo', { accion: true })] })
  const pasos = pasosDeModulo(mod, false)
  assert.deepEqual(pasos.map((p) => p.titulo), ['DOCUMENTOS', 'Bandeja', 'Lo que puede hacer aquí', 'Eso es todo aquí'])
  assert.equal(pasos[1].texto, 'Todo lo de la entidad')
  assert.ok(pasosDeModulo(mod, true).some((p) => p.titulo === 'Papelera'))
  assert.equal(textoDeModulo(m('otro')), 'desc otro')
})

test('enLista', () => {
  assert.equal(enLista(['A']), 'A')
  assert.equal(enLista(['A', 'B', 'C']), 'A, B y C')
})

test('el globo va debajo de lo señalado; si no cabe, encima, al costado o al centro; nunca fuera', () => {
  assert.deepEqual(sitioDelGlobo(null, 300, 200, 1000, 800), { x: 350, y: 300 })
  assert.equal(sitioDelGlobo({ x: 0, y: 0, ancho: 1000, alto: 56 }, 300, 200, 1000, 800).y, 70)
  assert.equal(sitioDelGlobo({ x: 400, y: 700, ancho: 100, alto: 80 }, 300, 200, 1000, 800).y, 486)
  // Un cajón a la izquierda, de alto entero: a su derecha.
  assert.equal(sitioDelGlobo({ x: 0, y: 0, ancho: 300, alto: 800 }, 300, 200, 1000, 800).x, 314)
  const s = sitioDelGlobo({ x: 0, y: 0, ancho: 1000, alto: 800 }, 300, 200, 1000, 800)
  assert.ok(s.x >= 14 && s.y >= 14 && s.x + 300 <= 1000 && s.y + 200 <= 800)
  // En una pantalla más angosta que el globo no se sale por la izquierda.
  assert.ok(sitioDelGlobo(null, 348, 200, 360, 640).x >= 0)
})

test('Qinti se queda en su sitio si no tapa; si tapa, va al libre más cercano; si todo tapa, no se mueve', () => {
  const sitios = sitiosPosibles(1200, 800, 66, 54)
  assert.ok(sitios.length > 10 && sitios.every((s) => s.y >= 56 && s.x >= 0 && s.x + 66 <= 1200 && s.y + 54 <= 800))
  const casa = { x: 8, y: 734 }
  assert.deepEqual(sitioLibre(casa, sitios, () => false), casa)
  // Un panel ocupa la columna izquierda: se va al pie, lo más cerca posible.
  const libre = sitioLibre(casa, sitios, (p) => p.x < 320)!
  assert.ok(libre.x >= 320 && libre.y === 734)
  assert.equal(sitioLibre(casa, sitios, () => true), null)
})

test('sin sitio libre en el celular, Qinti se arrima al borde y asoma medio cuerpo', () => {
  const sitios = sitiosPosibles(375, 812, 78, 64, 56, 92)
  const casa = { x: 279, y: 98 }
  // Nada tapa la mitad que asoma: al borde derecho, que es el más cercano, sin cambiar de altura.
  assert.deepEqual(sitioArrimada(casa, sitios, 375, 78, () => false), { x: 336, y: 98 })
  // Arriba hay un botón pegado al borde: baja a la primera altura donde la mitad visible queda libre.
  const a = sitioArrimada(casa, sitios, 375, 78, (p) => p.y < 200)
  assert.ok(a.y >= 200 && (a.x === -39 || a.x === 336))
  // A toda altura tapa algo: igual se arrima (media Qinti tapa menos que entera), en su misma altura.
  assert.deepEqual(sitioArrimada(casa, sitios, 375, 78, () => true), { x: 336, y: 98 })
  assert.deepEqual(sitioArrimada({ x: 20, y: 300 }, sitios, 375, 78, () => true), { x: -39, y: 300 })
})
