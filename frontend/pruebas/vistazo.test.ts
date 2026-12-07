// La institución del destinatario de un documento, desde su texto libre, y su entidad (2026-10-28, la ventana del
// directorio sobre un documento). Correr desde frontend/: node --test pruebas/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { entidadDe, institucionPorNombre } from '../src/directorio.ts'

const lista = [
  { id: 1, nombre: 'Congreso de la República', siglas: 'CR', activo: true, parent_id: null },
  { id: 2, nombre: 'Fondo Editorial del Congreso de la República', siglas: '', activo: true, parent_id: 1 },
  { id: 3, nombre: 'Ministerio de Educación', siglas: 'MINEDU', activo: true, parent_id: null },
  { id: 4, nombre: 'Ministerio de Educación', siglas: '', activo: false, parent_id: null },
  { id: 5, nombre: 'UGEL Huamanga', siglas: '', activo: true, parent_id: 3 },
]

test('el nombre o las siglas exactos, sin tildes ni mayúsculas', () => {
  assert.equal(institucionPorNombre('Fondo Editorial del Congreso de la República', lista)?.id, 2)
  assert.equal(institucionPorNombre('  fondo editorial del congreso de la republica ', lista)?.id, 2)
  assert.equal(institucionPorNombre('MINEDU', lista)?.id, 3)
})

test('la activa antes que la inactiva del mismo nombre', () => {
  assert.equal(institucionPorNombre('Ministerio de Educación', lista)?.id, 3)
})

test('el nombre más largo que el texto contiene', () => {
  assert.equal(institucionPorNombre('Ministerio de Educación - MINEDU', lista)?.id, 3)
  assert.equal(institucionPorNombre('Fondo Editorial del Congreso de la República, Lima', lista)?.id, 2)
})

test('sin coincidencia, nada', () => {
  assert.equal(institucionPorNombre('', lista), null)
  assert.equal(institucionPorNombre('Municipalidad de Ayna', lista), null)
  // Una palabra suelta no basta: «Congreso» no es «Congreso de la República».
  assert.equal(institucionPorNombre('Congreso', lista), null)
})

test('la entidad de una dependencia es su raíz', () => {
  const porId = new Map(lista.map((i) => [i.id, i]))
  assert.equal(entidadDe(lista[1], porId).id, 1)
  assert.equal(entidadDe(lista[4], porId).id, 3)
  assert.equal(entidadDe(lista[0], porId).id, 1)
})
