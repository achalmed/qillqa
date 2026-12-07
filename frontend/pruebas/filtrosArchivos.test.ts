// Los filtros de las listas de Datos y almacenamiento (2026-11-23). Correr: node --test --experimental-strip-types pruebas/filtrosArchivos.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SIN_FILTROS, alternarTodos, filtrar, ordenar, sumaElegidos, tipoDe } from '../src/componentes/admin/filtrosArchivos.ts'

const MB = 1024 * 1024
const xs = [
  { id: 'a', nombre: 'IMG_1.JPG', bytes: 3 * MB, fecha: '2026-09-01T10:00:00Z' },
  { id: 'b', nombre: 'informe.pdf', bytes: 1 * MB, fecha: '2026-11-20T10:00:00Z' },
  { id: 'c', nombre: 'video.mp4', bytes: 50 * MB, fecha: '2026-10-10T10:00:00Z' },
  { id: 'd', nombre: 'notas', bytes: 10, fecha: null },
]

test('el tipo sale de la extensión', () => {
  assert.deepEqual(xs.map((x) => tipoDe(x.nombre)), ['imagen', 'pdf', 'video', 'otro'])
  assert.equal(tipoDe('cuadro.xlsx'), 'documento')
})

test('tipo, fecha y tamaño se suman', () => {
  assert.equal(filtrar(xs, SIN_FILTROS).length, 4)
  assert.deepEqual(filtrar(xs, { ...SIN_FILTROS, tipo: 'imagen' }).map((x) => x.id), ['a'])
  assert.deepEqual(filtrar(xs, { ...SIN_FILTROS, minMb: 2 }).map((x) => x.id), ['a', 'c'])
  assert.deepEqual(filtrar(xs, { ...SIN_FILTROS, antesDe: '2026-11-01' }).map((x) => x.id), ['a', 'c'])   // sin fecha, fuera
  assert.deepEqual(filtrar(xs, { tipo: 'video', antesDe: '2026-11-01', minMb: 10 }).map((x) => x.id), ['c'])
})

test('elegir todo lo visible y la suma de lo elegido', () => {
  const visibles = filtrar(xs, { ...SIN_FILTROS, minMb: 2 })
  const e = alternarTodos(visibles, new Set(['b']))
  assert.deepEqual([...e].sort(), ['a', 'b', 'c'])
  assert.deepEqual(sumaElegidos(xs, e), { n: 3, bytes: 54 * MB })
  assert.deepEqual([...alternarTodos(visibles, e)], ['b'])   // otra vez: quita los visibles, deja lo demás
})

test('el orden de la papelera', () => {
  assert.deepEqual(ordenar(xs, 'grandes').map((x) => x.id), ['c', 'a', 'b', 'd'])
  assert.equal(ordenar(xs, 'recientes')[0].id, 'b')
  assert.equal(ordenar(xs, 'antiguos')[0].id, 'd')
})
