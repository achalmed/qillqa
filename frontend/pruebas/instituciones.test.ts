// Lo obvio de una institución por su nombre (2026-10-27). Correr desde frontend/: node --test pruebas/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nivelPorTipo, siglasPropuestas, tipoPropuesto } from '../src/directorio.ts'

test('siglas propuestas desde el nombre', () => {
  assert.equal(siglasPropuestas('Gobierno Regional de Ayacucho'), 'GRA')
  assert.equal(siglasPropuestas('Cámara de Diputados'), 'CD')
  assert.equal(siglasPropuestas('UGEL Huamanga'), 'UGEL')
  assert.equal(siglasPropuestas('Municipalidad Distrital de Ayna'), 'MDA')
  assert.equal(siglasPropuestas('Sunass'), '')
})

test('tipo y nivel de gobierno propuestos', () => {
  assert.equal(tipoPropuesto('Municipalidad Distrital de Ayna'), 'municipalidad')
  assert.equal(tipoPropuesto('Gobierno Regional de Ayacucho'), 'region')
  assert.equal(tipoPropuesto('Cámara de Diputados'), 'poder')
  assert.equal(tipoPropuesto('UGEL Huanta'), 'unidad')
  assert.equal(tipoPropuesto('Dirección Regional de Educación'), 'direccion')
  assert.equal(tipoPropuesto('Radio Estación Wari'), '')
  assert.deepEqual(['municipalidad', 'region', 'ministerio', 'universidad'].map(nivelPorTipo), ['local', 'regional', 'nacional', ''])
})

test('pendientes, rótulos y fechas de la procedencia (2026-10-28)', async () => {
  const { pendientesDe, tienePendientes, rotuloCampo, fechaLegible } = await import('../src/directorio.ts')
  assert.deepEqual(pendientesDe({}), { falta: [], confirmar: [], nota: '' })
  assert.equal(tienePendientes({ pendientes: { nota: 'solo una nota' } }), false)
  assert.equal(tienePendientes({ pendientes: { falta: ['horario'] } }), true)
  assert.equal(tienePendientes({ pendientes: { confirmar: ['telefono'] } }), true)
  assert.equal(rotuloCampo('email_mesa_partes'), 'Correo de mesa de partes')
  assert.equal(rotuloCampo('jefe_de_prensa'), 'Jefe de prensa')
  assert.equal(fechaLegible('2026-10-28'), '28/10/2026')
  assert.equal(fechaLegible('octubre de 2026'), 'octubre de 2026')
})
