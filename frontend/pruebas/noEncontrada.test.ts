// La página que no existe: qué pantallas se parecen a lo escrito (src/noEncontrada.ts).
import test from 'node:test'
import assert from 'node:assert/strict'
import { distancia, parecidos, primerTramo, rutaLegible } from '../src/noEncontrada.ts'

const DESTINOS = [
  { nombre: 'Gestión documental', ruta: '/documentos' },
  { nombre: 'Directorio', ruta: '/directorio' },
  { nombre: 'Mesa de Partes', ruta: '/recibidos' },
  { nombre: 'Chat', ruta: '/chat' },
]

test('la distancia cuenta letras cambiadas, puestas o quitadas', () => {
  assert.equal(distancia('directorio', 'directorio'), 0)
  assert.equal(distancia('directori', 'directorio'), 1)
  assert.equal(distancia('docmuentos', 'documentos'), 2)
})

test('el primer tramo, sin signos ni consulta', () => {
  assert.equal(primerTramo('/Directori/12?x=1'), 'directori')
  assert.equal(primerTramo('/'), '')
})

test('una letra de menos o cambiada encuentra su pantalla', () => {
  assert.deepEqual(parecidos('/directori', DESTINOS).map((d) => d.ruta), ['/directorio'])
  assert.deepEqual(parecidos('/docmuentos/45', DESTINOS).map((d) => d.ruta), ['/documentos'])
})

test('también por el nombre del módulo', () => {
  assert.deepEqual(parecidos('/mesa-de-partes-x', DESTINOS).map((d) => d.ruta), ['/recibidos'])
})

test('lo que no se parece a nada no propone nada', () => {
  assert.deepEqual(parecidos('/zzzzzzzz', DESTINOS), [])
  assert.deepEqual(parecidos('/ab', DESTINOS), [])
})

test('una dirección muy larga se recorta', () => {
  assert.equal(rutaLegible('/' + 'a'.repeat(100)).length, 60)
  assert.equal(rutaLegible('/corta'), '/corta')
})
