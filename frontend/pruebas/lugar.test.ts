// Pruebas del lugar por ubigeo (2026-10-27). Correr desde frontend/:
//   node --test pruebas/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { claveLugar, lugarBreve, lugarDe, tituloLugar } from '../src/componentes/directorio/lugar.ts'
import { agrupar, filtrar, lineaSecundaria, lugaresEnUso, type ContactoLista } from '../src/componentes/directorio/contactos.ts'

const c = (id: number, nombre: string, extra: Partial<ContactoLista> = {}): ContactoLista => ({
  id, nombre, cargo: '', institucion_id: null, celular: '', telefono: '', email: '', email_alterno: '', activo: true, ...extra,
})
const caceres = { departamento: 'Ayacucho', provincia: 'Huamanga', distrito: 'Andrés Avelino Cáceres Dorregaray' }
const ayna = { departamento: 'Ayacucho', provincia: 'La Mar', distrito: 'Ayna', centro_poblado: 'San Francisco', direccion: 'Av. Principal s/n' }

test('el texto derivado es el del servidor; sin dirección cuando se pide', () => {
  assert.equal(lugarDe(ayna), 'Ayacucho, La Mar, Ayna, San Francisco, Av. Principal s/n')
  assert.equal(lugarDe(ayna, false), 'Ayacucho, La Mar, Ayna, San Francisco')
  assert.equal(lugarDe({ departamento: ' Lima ', provincia: '', distrito: '' }), 'Lima')
  assert.equal(lugarDe({}), '')
})

test('el título agrupa hasta el distrito; un texto sin estructurar agrupa por sí mismo', () => {
  assert.equal(tituloLugar(ayna), 'Ayacucho, La Mar, Ayna')
  assert.equal(tituloLugar({ lugar: 'Comunidad de Occollo' }), 'Comunidad de Occollo')
  assert.equal(claveLugar(caceres), claveLugar({ ...caceres, centro_poblado: 'Jardín', direccion: 'Mz. B' }))
  assert.equal(claveLugar({ lugar: 'ANDRÉS avelino' }), 'andres avelino')
})

test('la línea de la lista lleva el centro poblado y el distrito', () => {
  assert.equal(lugarBreve(ayna), 'San Francisco, Ayna')
  assert.equal(lugarBreve(caceres), 'Andrés Avelino Cáceres Dorregaray')
  assert.equal(lugarBreve({ departamento: 'Ayacucho' }), 'Ayacucho')
  assert.equal(lugarBreve({ lugar: 'Huanta' }), 'Huanta')
  assert.equal(lineaSecundaria(c(1, 'Ana', { cargo: 'Presidenta', ...ayna })), 'Presidenta · San Francisco, Ayna')
})

test('un distrito es un solo grupo aunque cambien el centro poblado o la dirección', () => {
  const lista = [
    c(1, 'Ana', caceres), c(2, 'Beto', { ...caceres, direccion: 'Jr. Lima 123' }), c(3, 'Carla', { ...caceres, centro_poblado: 'Jardín' }),
    c(4, 'Dante', ayna), c(5, 'Eva', { lugar: 'Comunidad de Occollo' }), c(6, 'Fito'),
  ]
  const grupos = agrupar(lista, false, 'lugar')
  assert.deepEqual(grupos.map((g) => [g.titulo, g.contactos.length]), [
    ['Ayacucho, Huamanga, Andrés Avelino Cáceres Dorregaray', 3], ['Ayacucho, La Mar, Ayna', 1], ['Comunidad de Occollo', 1], ['Sin lugar', 1],
  ])
  // El filtro «Lugar» es un árbol: el departamento y la provincia cuentan todo lo que abarcan (2026-10-27).
  assert.deepEqual(lugaresEnUso(lista).map((l) => [l.nivel, l.nombre, l.clave, l.n]), [
    [0, 'Ayacucho', 'ayacucho', 4],
    [1, 'Huamanga', 'ayacucho, huamanga', 3],
    [2, 'Andrés Avelino Cáceres Dorregaray', 'ayacucho, huamanga, andres avelino caceres dorregaray', 3],
    [1, 'La Mar', 'ayacucho, la mar', 1],
    [2, 'Ayna', 'ayacucho, la mar, ayna', 1],
    [0, 'Comunidad de Occollo', 'comunidad de occollo', 1],
  ])
  assert.equal(lugaresEnUso(lista)[2].titulo, 'Ayacucho, Huamanga, Andrés Avelino Cáceres Dorregaray')
  // El filtro «Lugar» usa la clave del grupo y encuentra a los tres; la de la provincia o el departamento, a todos los suyos.
  assert.deepEqual(filtrar(lista, { lugar: 'ayacucho, huamanga, andres avelino caceres dorregaray' }).map((x) => x.id), [1, 2, 3])
  assert.deepEqual(filtrar(lista, { lugar: 'ayacucho, huamanga' }).map((x) => x.id), [1, 2, 3])
  assert.deepEqual(filtrar(lista, { lugar: 'ayacucho' }).map((x) => x.id), [1, 2, 3, 4])
  assert.deepEqual(filtrar(lista, { lugar: 'ayacucho, la mar' }).map((x) => x.id), [4])
  assert.deepEqual(filtrar(lista, { lugar: 'comunidad de occollo' }).map((x) => x.id), [5])
  // «Ayacucho» no abarca «Ayacuchano» ni un lugar escrito a mano que empiece igual.
  assert.deepEqual(filtrar([c(9, 'Zoe', { lugar: 'Ayacucho norte' })], { lugar: 'ayacucho' }).map((x) => x.id), [])
})
