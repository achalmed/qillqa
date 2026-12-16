// Pruebas de los grupos de trabajo de la vista dividida (2026-12-13, src/grupos.ts). Correr desde frontend/:  node --test pruebas/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dividir, normalizar, anotarRuta } from '../src/division.ts'
import {
  GRUPOS_BASE, MAX_GRUPOS, anotar, baseQueFalta, conIdsDesde, crearGrupo, divisionDe, eliminarGrupo, grupoDe, normalizarGrupos, renombrarGrupo, cambioLaVista, fijarVista, vistaFijada,
} from '../src/grupos.ts'

test('la primera vez hay cinco grupos de base, cada uno una división válida que se sabe de su grupo', () => {
  const g = normalizarGrupos(null)
  assert.equal(g.lista.length, 5)
  for (const x of g.lista) {
    assert.deepEqual(normalizar(JSON.parse(JSON.stringify(x.division))), x.division, x.nombre)
    assert.equal(x.division.grupo, x.id)
    assert.equal(x.division.afuera, x.division.paneles[0].ruta)
  }
  assert.deepEqual(g.lista[0].division.paneles.map((p) => p.ruta), ['/agenda', '/documentos', '/hojas', '/directorio'])
})

test('lo guardado se sanea: sin nombre, repetido o roto no entra; una lista vacía se respeta', () => {
  const d = dividir('/a', 'columnas')
  const g = normalizarGrupos({ lista: [{ id: 'x', nombre: '  Uno   dos ', division: d }, { id: 'x', nombre: 'Otra', division: d }, { id: 'y', nombre: '', division: d }, { id: 'z', nombre: 'Rota', division: {} }] })
  assert.deepEqual(g.lista.map((x) => [x.id, x.nombre, x.division.grupo]), [['x', 'Uno dos', 'x']])
  assert.deepEqual(normalizarGrupos({ lista: [] }).lista, [])
})

test('lo que se mueve se guarda en su grupo; sin grupo, en la vista libre', () => {
  let g = normalizarGrupos(null)
  const enGrupo = anotarRuta(g.lista[2].division, 1, '/documentos/7')
  g = anotar(g, enGrupo)
  assert.equal(g.lista[2].division.paneles[0].ruta, '/documentos/7')
  assert.equal(g.libre, undefined)
  const libre = dividir('/chat', 'filas')
  g = anotar(g, libre)
  assert.deepEqual(g.libre, libre)
  // Un grupo eliminado: su vista pasa a ser la libre, sin la marca del grupo.
  g = anotar(eliminarGrupo(g, 'redaccion'), enGrupo)
  assert.equal(g.libre?.grupo, undefined)
  assert.equal(g.libre?.paneles[0].ruta, '/documentos/7')
})

test('entrar a un grupo: su división con paneles nuevos; sin grupo, la libre o dos paneles en el Inicio', () => {
  const g = normalizarGrupos(null)
  assert.deepEqual(divisionDe(g, null)?.paneles.map((p) => p.ruta), ['/', '/'])
  assert.equal(divisionDe(g, 'no-existe'), null)
  const d = { ...divisionDe(g, 'semana')!, maximizado: 2, junto: 4, activo: 4 }
  const n = conIdsDesde(d, 10)
  assert.deepEqual(n.paneles.map((p) => p.id), [11, 12, 13, 14])
  assert.deepEqual([n.maximizado, n.junto, n.activo, n.grupo], [12, 14, 14, 'semana'])
  assert.deepEqual(n.paneles.map((p) => p.ruta), d.paneles.map((p) => p.ruta))
})

test('crear, renombrar, eliminar y volver a traer los de base', () => {
  let g = normalizarGrupos(null)
  const r = crearGrupo(g, 'g1', '', dividir('/prensa', 'columnas'))
  g = r.grupos
  assert.equal(r.division.grupo, 'g1')
  assert.equal(grupoDe(g, r.division)?.nombre, 'Grupo 6')
  g = renombrarGrupo(g, 'g1', ' Prensa del día ')
  assert.equal(grupoDe(g, r.division)?.nombre, 'Prensa del día')
  assert.equal(renombrarGrupo(g, 'g1', '   '), g)
  g = eliminarGrupo(g, 'semana')
  assert.deepEqual(baseQueFalta(g).map((x) => x.id), ['semana'])
  assert.equal(GRUPOS_BASE.length, 5)
  let lleno = g
  for (let i = 0; i < 20; i++) lleno = crearGrupo(lleno, `n${i}`, `N ${i}`, dividir('/', 'filas')).grupos
  assert.equal(lleno.lista.length, MAX_GRUPOS)
})

test('guardar la vista en el grupo y volver a ella: lo movido después no la cambia', () => {
  let g = normalizarGrupos(null)
  const semana = () => g.lista.find((x) => x.id === 'semana')!
  // Un grupo de base sin guardar: su vista guardada es la de fábrica.
  assert.equal(cambioLaVista(semana(), semana().division), false)
  const ancha = { ...anotarRuta(semana().division, semana().division.paneles[1].id, '/documentos/7'), corte: { x: 0.7, y: 0.4 } }
  g = anotar(g, ancha)
  assert.equal(cambioLaVista(semana(), ancha), true)
  g = fijarVista(g, 'semana', ancha)
  assert.equal(cambioLaVista(semana(), ancha), false)
  assert.deepEqual(vistaFijada(semana())!.corte, { x: 0.7, y: 0.4 })
  // Se sigue moviendo: el grupo recuerda cómo quedó, y la guardada no se toca.
  const movida = anotarRuta(ancha, ancha.paneles[0].id, '/tareas')
  g = anotar(g, movida)
  assert.equal(semana().division.paneles[0].ruta, '/tareas')
  assert.equal(vistaFijada(semana())!.paneles[0].ruta, '/agenda')
  assert.equal(cambioLaVista(semana(), movida), true)
  // Sobrevive a guardarse y leerse; un grupo nuevo nace con su vista guardada.
  assert.deepEqual(vistaFijada(normalizarGrupos(JSON.parse(JSON.stringify(g))).lista.find((x) => x.id === 'semana')!)!.corte, { x: 0.7, y: 0.4 })
  const r = crearGrupo(g, 'g1', 'Pedidos', movida)
  assert.equal(cambioLaVista(r.grupos.lista.find((x) => x.id === 'g1')!, r.division), false)
})

test('entre este equipo y la cuenta gana el cambio más reciente', async () => {
  const { compararConLaCuenta } = await import('../src/grupos.ts')
  assert.equal(compararConLaCuenta(0, { grupos: null, en: 0 }), 'nada')
  assert.equal(compararConLaCuenta(0, { grupos: { lista: [] }, en: 50 }), 'adoptar')
  assert.equal(compararConLaCuenta(40, { grupos: { lista: [] }, en: 50 }), 'adoptar')
  assert.equal(compararConLaCuenta(60, { grupos: { lista: [] }, en: 50 }), 'subir')
  assert.equal(compararConLaCuenta(60, { grupos: null, en: 0 }), 'subir')
  assert.equal(compararConLaCuenta(50, { grupos: { lista: [] }, en: 50 }), 'nada')
})

test('del Inicio se vuelve a la vista que se dejó, si sigue existiendo', async () => {
  const { vistaParaVolver, normalizarGrupos } = await import('../src/grupos.ts')
  const d = { disposicion: 'columnas', paneles: [{ id: 1, ruta: '/agenda' }, { id: 2, ruta: '/documentos' }], partes: [1, 1], activo: 1 }
  const g = normalizarGrupos({ lista: [{ id: 'semana', nombre: 'Semana', division: d }], libre: d })
  assert.equal(vistaParaVolver(g, null), null)
  assert.deepEqual(vistaParaVolver(g, 'semana'), { id: 'semana', nombre: 'Semana' })
  assert.deepEqual(vistaParaVolver(g, ''), { id: null, nombre: '' })
  assert.equal(vistaParaVolver(g, 'borrado'), null)
  assert.equal(vistaParaVolver(normalizarGrupos({ lista: [] }), ''), null)
})
