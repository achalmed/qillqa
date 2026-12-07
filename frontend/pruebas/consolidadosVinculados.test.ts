// Pruebas de los consolidados vinculados a un documento (src/consolidados.ts, 2026-11-12). Desde frontend/: node --test pruebas/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { consolidadoDelOficio, tablaAtrasada, type Configuracion } from '../src/consolidados.ts'

const CONFIG: Configuracion = {
  fuente: 'casos', columnas: ['clave', 'titulo', 'datos_estado_inversion'], filtros: [{ campo: 'tipo', op: 'igual', valor: 'proyecto_inversion' }],
  orden: [{ campo: 'prioridad' }], agrupar: { campo: 'datos_fase_ciclo' }, cruce: null, limite: 500, presentacion: 'tabla', agregados: ['9'],
}
const CAMPOS = ['clave', 'titulo', 'proyecto_oficio', 'distrito', 'provincia', 'monto_oficio', 'entidad_oficio', 'datos_estado_inversion']

test('el consolidado del oficio lleva las columnas del cuadro y quita lo que no fue', () => {
  const r = consolidadoDelOficio(CONFIG, ['1', '2', '3', '9'], ['3', '1', '7'], ['distrito', 'proyecto', 'cui', 'monto', 'pim'], CAMPOS)
  // «pim» no está en la fuente: se omite; el resto, en el orden del cuadro.
  assert.deepEqual(r.configuracion.columnas, ['distrito', 'proyecto_oficio', 'clave', 'monto_oficio'])
  assert.deepEqual(r.excluidos, ['2', '9'])
  // El 7 fue al oficio sin estar en la tabla: agregado; el orden es el del oficio.
  assert.deepEqual(r.configuracion.agregados, ['9', '7'])
  assert.deepEqual(r.configuracion.orden_manual, ['3', '1', '7'])
  assert.equal(r.configuracion.agrupar, null)
  assert.equal(r.rotulos.clave, 'Código único de inversión')
  assert.equal(r.rotulos.monto_oficio, 'Monto (S/)')
  // Los filtros de la plantilla se conservan: si cambian en Consolidados, cambia la tabla.
  assert.deepEqual(r.configuracion.filtros, CONFIG.filtros)
})

test('sin columnas elegidas, las del cuadro de siempre', () => {
  const r = consolidadoDelOficio(CONFIG, [], ['1'], [], CAMPOS)
  assert.deepEqual(r.configuracion.columnas, ['distrito', 'proyecto_oficio', 'clave', 'monto_oficio'])
  // La entidad del cuadro es la unidad ejecutora o la entidad (la misma regla de la Mesa de Partes).
  assert.deepEqual(consolidadoDelOficio(CONFIG, [], ['1'], ['distrito', 'entidad', 'cui'], CAMPOS).configuracion.columnas, ['distrito', 'entidad_oficio', 'clave'])
})

test('una tabla está atrasada solo si su consolidado tiene una versión más nueva', () => {
  assert.equal(tablaAtrasada('2', 3), true)
  assert.equal(tablaAtrasada('3', 3), false)
  assert.equal(tablaAtrasada('', 1), true)
  assert.equal(tablaAtrasada(4, 3), false)
})
