/** Las autoridades por jerarquía (2026-12-22): grupos, secretarías bajo su jefe y subgrupos por área. Datos inventados. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { gruposDeAutoridades, lugarDeCargo } from '../src/componentes/directorio/autoridades.ts'
import type { ContactoLista } from '../src/componentes/directorio/contactos.ts'

const c = (id: number, nombre: string, cargo: string, area = ''): ContactoLista => ({
  id, nombre, cargo, area, institucion_id: 1, celular: '', telefono: '', email: '', email_alterno: '', activo: true,
})
const forma = (l: ContactoLista[]) => gruposDeAutoridades(l).map((g) => [g.clave, g.n, g.subgrupos.map((s) => [s.titulo, s.puestos.map((p) => [p.persona.id, p.asisten.map((a) => a.id)])])])

test('un ministerio: el titular primero, cada secretaría bajo su jefe (aunque cambie el género)', () => {
  assert.deepEqual(forma([
    c(1, 'Ana', 'Secretaría', 'Secretaría de: Ministro de Prueba'),
    c(2, 'Beto', 'Coordinador(a) parlamentario(a)'),
    c(3, 'Carla', 'Viceministra de Ensayos'),
    c(4, 'Darío', 'Secretaría', 'Secretaría de: Viceministro de Ensayos'),
    c(5, 'Elsa', 'Director de la Dirección General de Muestras'),
    c(6, 'Fidel', 'Ministra de Prueba', 'Despacho ministerial'),
    c(7, 'Gina', 'Secretaria General'),
    c(8, 'Hugo', 'Jefe de Gabinete de Asesores'),
    c(9, 'Iris', 'Director de Política de Muestras'),
  ]), [
    ['alta', 6, [['', [[6, [1]], [8, []], [3, [4]], [7, []]]]]],
    ['generales', 1, [['', [[5, []]]]]],
    ['jefaturas', 1, [['', [[9, []]]]]],
    ['coordinacion', 1, [['', [[2, []]]]]],
  ])
})

test('la secretaría de un jefe que no está va al grupo de él', () => {
  assert.deepEqual(forma([c(1, 'Ana', 'Secretaría', 'Secretaría de: Ministro de Prueba')]), [['alta', 1, [['', [[1, []]]]]]])
})

test('sin titular, encabeza el director ejecutivo; con él, no', () => {
  assert.equal(lugarDeCargo('Directora Ejecutiva', false).grupo, 'alta')
  assert.equal(lugarDeCargo('Directora Ejecutiva', true).grupo, 'generales')
  assert.equal(lugarDeCargo('Director General de Muestras', false).grupo, 'generales')
  assert.equal(lugarDeCargo('Regidora', true).grupo, 'representantes')
  assert.equal(lugarDeCargo('', true).grupo, 'otros')
})

test('un grupo grande se parte por área y nadie se pierde', () => {
  const l = Array.from({ length: 12 }, (_, i) => c(i + 1, `Persona ${i}`, 'Técnico', i < 2 ? '' : i % 2 ? 'Seguridad' : 'Archivo'))
  const [g] = gruposDeAutoridades(l)
  assert.deepEqual(g.subgrupos.map((s) => [s.titulo, s.n]), [['', 2], ['Archivo', 5], ['Seguridad', 5]])
  assert.equal(g.n, 12)
})

test('si cada quien tiene su propia área, no se parte: serían subgrupos de una persona', () => {
  const [g] = gruposDeAutoridades(Array.from({ length: 12 }, (_, i) => c(i + 1, `Persona ${i}`, 'Jefe', `Área ${i}`)))
  assert.deepEqual(g.subgrupos.map((s) => [s.titulo, s.n]), [['', 12]])
})
