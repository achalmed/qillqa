// «Cargar una lista de contactos»: qué se ofrece y qué se propone por fila (componentes/directorio/lista.ts).
import test from 'node:test'
import assert from 'node:assert/strict'
import { accionesDe, conCorreccion, correccionDe, eleccionInicial, enviadoDe, trasCorregir, resumenDeFila, type FilaLista } from '../src/componentes/directorio/lista.ts'

const fila = (x: Partial<FilaLista>): FilaLista => ({
  fila: 0, datos: {}, ficha: { nombre: 'Ana Pérez' }, institucion: null, institucion_fuera: '', avisos: [], problema: '',
  duplicado: null, diferencias: [], repetido_de: null, accion: 'crear', ...x,
})
const dup = { persona_id: 7, nombre: 'Ana Pérez', cargo: '', motivo: 'mismo celular' }

test('lo nuevo se crea y solo ofrece crear u omitir', () => {
  const c = fila({})
  assert.equal(eleccionInicial(c), 'crear')
  assert.deepEqual(accionesDe(c).map((a) => a.valor), ['crear', 'omitir'])
})

test('lo que ya está y trae novedades se completa; reemplazar solo si algo cambia', () => {
  const soloNuevo = fila({ accion: 'actualizar', duplicado: dup, diferencias: [{ campo: 'email', rotulo: 'Correo', antes: '', despues: 'a@b.pe', tipo: 'nuevo' }] })
  assert.equal(eleccionInicial(soloNuevo), 'completar')
  assert.deepEqual(accionesDe(soloNuevo).map((a) => a.valor), ['completar', 'crear', 'omitir'])
  const cambia = fila({ accion: 'actualizar', duplicado: dup, diferencias: [{ campo: 'cargo', rotulo: 'Cargo', antes: 'Jefe', despues: 'Director', tipo: 'cambia' }] })
  assert.deepEqual(accionesDe(cambia).map((a) => a.valor), ['completar', 'reemplazar', 'crear', 'omitir'])
})

test('lo igual, lo repetido y lo que no pasa se omite', () => {
  assert.equal(eleccionInicial(fila({ accion: 'omitir', duplicado: dup })), 'omitir')
  const malo = fila({ problema: 'El celular no es un número.', accion: 'omitir' })
  assert.equal(eleccionInicial(malo), 'omitir')
  assert.deepEqual(accionesDe(malo).map((a) => a.valor), ['omitir'])
})

test('la elección viaja como acción y modo', () => {
  assert.deepEqual(enviadoDe('reemplazar'), { accion: 'actualizar', modo: 'reemplazar' })
  assert.deepEqual(enviadoDe('completar'), { accion: 'actualizar', modo: 'completar' })
  assert.deepEqual(enviadoDe('crear'), { accion: 'crear', modo: 'completar' })
})

test('el resumen prefiere la institución del directorio', () => {
  const c = fila({ ficha: { nombre: 'Ana', cargo: 'Directora', organizacion: 'Otra', lugar: 'Ayacucho' }, institucion: { id: 1, nombre: 'INIA' } })
  assert.equal(resumenDeFila(c), 'Directora · INIA · Ayacucho')
})

test('corregir: el nombre entero va en «Nombres» y solo viaja lo que cambió', () => {
  const c = fila({ datos: { nombre: 'Ana Pérez', cargo: 'Jefa', institucion: 'Muni', institucion_siglas: 'MPH', organo: '5' }, institucion: { id: 5, nombre: 'Municipalidad Provincial de Huamanga' } })
  const r = correccionDe(c)
  assert.deepEqual([r.nombres, r.apellidos, r.institucion], ['Ana Pérez', '', 'Municipalidad Provincial de Huamanga'])
  assert.deepEqual(conCorreccion(c, r), c.datos)
  assert.deepEqual(conCorreccion(c, { ...r, cargo: 'Directora' }), { ...c.datos, cargo: 'Directora' })
})

test('corregir: otra entidad suelta la sigla y el órgano; otro nombre rehace el completo', () => {
  const c = fila({ datos: { nombre: 'Ana Pérez', nombres: 'Ana', apellidos: 'Pérez', institucion: 'A', institucion_siglas: 'AA', organo: '5' } })
  const d = conCorreccion(c, { ...correccionDe(c), institucion: 'B', apellidos: 'Pérez Ríos ' })
  assert.deepEqual([d.institucion, d.institucion_siglas, d.organo, d.nombre], ['B', '', '', 'Ana Pérez Ríos'])
})

test('tras corregir, las demás conservan lo elegido si aún vale', () => {
  const filas = [fila({ fila: 0 }), fila({ fila: 1 }), fila({ fila: 2, problema: 'x', accion: 'omitir' })]
  assert.deepEqual(trasCorregir({ 0: 'omitir', 1: 'omitir', 2: 'crear' }, filas, 0), { 0: 'crear', 1: 'omitir', 2: 'omitir' })
})
