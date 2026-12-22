// Un cargo, una persona: el aviso del servidor y cómo se repite el pedido (componentes/directorio/puesto.ts y lista.ts).
import test from 'node:test'
import assert from 'node:assert/strict'
import { cargoOcupadoDe, consultaDe, nombresDe } from '../src/componentes/directorio/puesto.ts'
import { accionesDe, eleccionInicial, enviadoDe, type FilaLista } from '../src/componentes/directorio/lista.ts'

const o = { cargo: 'Jefa', ocupantes: [{ id: 3, nombre: 'Luis Paz' }, { id: 8, nombre: 'Eva Sosa' }] }

test('solo el rechazo de cargo ocupado abre la pregunta', () => {
  assert.deepEqual(cargoOcupadoDe({ codigo: 'cargo_ocupado', mensaje: 'x', ...o }), o)
  for (const otro of [null, undefined, 'El nombre es obligatorio.', { codigo: 'parecidos' }, { codigo: 'cargo_ocupado', ocupantes: [] }]) assert.equal(cargoOcupadoDe(otro), null)
})

test('la respuesta viaja con los números que se vieron', () => {
  assert.equal(consultaDe('relevo', o), '?releva=3&releva=8')
  assert.equal(consultaDe('otro_puesto', o), '?otro_puesto=true')
  assert.equal(nombresDe(o.ocupantes), 'Luis Paz y Eva Sosa')
})

test('en la lista, un cargo ocupado no se guarda sin elegir', () => {
  const c: FilaLista = { fila: 0, datos: {}, ficha: { nombre: 'Ana' }, institucion: null, institucion_fuera: '', avisos: [], problema: '',
    duplicado: null, ocupantes: o.ocupantes, diferencias: [], repetido_de: null, accion: 'omitir' }
  assert.equal(eleccionInicial(c), 'omitir')
  assert.deepEqual(accionesDe(c).map((a) => a.valor), ['relevar', 'otro_puesto', 'omitir'])
  assert.deepEqual(enviadoDe('relevar', c.ocupantes), { accion: 'crear', modo: 'completar', releva: [3, 8] })
  assert.deepEqual(enviadoDe('otro_puesto', c.ocupantes), { accion: 'crear', modo: 'completar', otro_puesto: true })
})
