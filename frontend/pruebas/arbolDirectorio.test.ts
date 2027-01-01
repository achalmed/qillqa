// El árbol del Directorio en filas (2026-12-25). Correr desde frontend/: node --test pruebas/arbolDirectorio.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { alternar, filasDe, indexar, rutaDe, trozos, type Fila, type Vista } from '../src/componentes/directorio/arbol.ts'
import { INST_VACIA, normal, type Institucion } from '../src/directorio.ts'

const i = (id: number, parent_id: number | null, nombre: string, mas: Partial<Institucion> = {}): Institucion => ({ ...INST_VACIA, id, parent_id, nombre, ...mas })
const BASE = [
  i(1, null, 'Ministerio de Pruebas', { tipo: 'ministerio' }),
  i(2, 1, 'Despacho Ministerial', { categoria: 'alta_direccion' }),
  i(3, 1, 'Dirección General de Semillas', { categoria: 'organo_linea' }),
  i(4, 3, 'Dirección de Educación Rural', { categoria: 'unidad_organica' }),
  i(5, 1, 'Instituto Adscrito', { tipo: 'organismo', categoria: 'adscrito' }),
  i(6, 5, 'Jefatura', { categoria: 'alta_direccion' }),
  i(7, null, 'Gobierno Regional de Prueba', { tipo: 'region' }),
  i(8, 4, 'Área de Libros', { categoria: 'unidad_organica' }),
]
const NADA: Vista = { abiertos: new Set(), cerrados: new Set() }
const pinta = (fs: Fila[]) => fs.map((f) => (f.clase === 'nodo' ? `${'  '.repeat(f.nivel)}${f.inst.id}${f.casa ? '' : '~'}` : `[${f.texto} ${f.n}]`))

test('de entrada, las entidades por grupo y plegadas, con cuántas tienen debajo', () => {
  const { filas } = filasDe(indexar(BASE), NADA, null)
  assert.deepEqual(pinta(filas), ['[Ministerios 1]', '1', '[Gobiernos regionales 1]', '7'])
  const n = filas[1]
  assert.ok(n.clase === 'nodo' && n.debajo === 6 && n.hijos === 3 && !n.abierto)
})

test('abierta, sus hijos van por clase de órgano, en el orden de un reglamento y los adscritos al final', () => {
  const { filas } = filasDe(indexar(BASE), { abiertos: new Set([1]), cerrados: new Set() }, null)
  assert.deepEqual(pinta(filas).slice(1, 8), ['1', '[Alta dirección 1]', '  2', '[Órganos de línea 1]', '  3', '[Organismos adscritos 1]', '  5'])
})

test('al buscar se ve lo hallado con su ruta, abierta sola y atenuada', () => {
  const { filas, hallados } = filasDe(indexar(BASE), NADA, (x) => normal(x.nombre).includes('educacion'))
  assert.equal(hallados, 1)
  assert.deepEqual(pinta(filas), ['[Ministerios 1]', '1~', '  3~', '    4'])
})

test('lo hallado se abre con todo lo suyo, y la ruta se puede cerrar', () => {
  const ind = indexar(BASE)
  const casa = (x: Institucion) => normal(x.nombre).includes('educacion')
  const abierta = alternar(NADA, 4, false)
  assert.deepEqual(pinta(filasDe(ind, abierta, casa).filas).slice(-2), ['    4', '      8~'])
  const cerrada = alternar(abierta, 1, true)
  assert.deepEqual(pinta(filasDe(ind, cerrada, casa).filas), ['[Ministerios 1]', '1~'])
})

test('el único hijo se abre con su padre, y se puede cerrar', () => {
  const ind = indexar([i(1, null, 'Ministerio'), i(2, 1, 'Despacho'), i(3, 2, 'Oficina A'), i(4, 2, 'Oficina B')])
  const abierta = alternar(NADA, 1, false)
  assert.deepEqual(pinta(filasDe(ind, abierta, null).filas).slice(1), ['1', '  2', '    3', '    4'])
  assert.deepEqual(pinta(filasDe(ind, alternar(abierta, 2, true), null).filas).slice(1), ['1', '  2'])
})

test('la ruta va de la entidad a la ficha, y un ciclo en los datos no la cuelga', () => {
  assert.deepEqual(rutaDe(indexar(BASE), 8).map((x) => x.id), [1, 3, 4])
  const ciclo = indexar([i(1, 2, 'A'), i(2, 1, 'B')])
  assert.deepEqual(rutaDe(ciclo, 1).map((x) => x.id), [2])
  assert.deepEqual(filasDe(ciclo, NADA, () => true).filas, [])
})

test('las palabras buscadas se resaltan sin mirar tildes', () => {
  assert.deepEqual(trozos('Dirección de Educación', 'educacion'), [{ t: 'Dirección de ', marca: false }, { t: 'Educación', marca: true }])
  assert.deepEqual(trozos('Jefatura', ''), [{ t: 'Jefatura', marca: false }])
})

test('siete mil fichas se ordenan y se filtran en menos de un segundo', () => {
  const muchas = Array.from({ length: 7000 }, (_, k) => i(k + 1, k < 100 ? null : (k % 100) + 1, `Oficina de prueba ${k}`, { tipo: k < 100 ? 'ministerio' : 'oficina' }))
  const t = performance.now()
  filasDe(indexar(muchas), NADA, (x) => x.nombre.includes('9'))
  assert.ok(performance.now() - t < 1000)
})
