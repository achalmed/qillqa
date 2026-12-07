// Pruebas de los filtros del Generador de prompts (2026-11-10, src/componentes/prompts/facetasPrompts.ts) con el motor común
// de Tiqsi. Correr desde frontend/:  node --test pruebas/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  BORRADOR_VACIO, EN_EQUIPO, FAVORITO, PANTALLAS, faltaEnBorrador, FUERA_DEL_EQUIPO, RECOMENDADO, agrupar, buscar, facetasDePrompts, registroDePrompt, seleccionAUrl, seleccionDeUrl,
  type CategoriaPrompts, type EntradaPrompt,
} from '../src/componentes/prompts/facetasPrompts.ts'
import { filtrar, opciones } from '../node_modules/@qillqa/tiqsi/src/facetas.ts'

const e = (clave: string, x: Partial<EntradaPrompt>): EntradaPrompt =>
  ({ clave, nombre: clave, categoria: 'recepcion', finalidad: '', objeto: '', formato: clave, variante: '', prompt: '', modulo: 'agenda', ...x })

const ENTRADAS = [
  e('analisis-documental:pedido', { nombre: 'Pedido de información', finalidad: 'Analiza la respuesta de una entidad sobre un CUI', categoria: 'pedidos', modulo: 'entradas', objeto: 'recibido', tipos_documentales: ['pedido_informacion'], necesita: ['ficha', 'caso'] }),
  e('analisis-documental:inversion', { nombre: 'Proyecto de inversión', finalidad: 'Expediente técnico y obra', categoria: 'inversion', modulo: 'entradas', objeto: 'recibido', tipos_documentales: ['proyecto_inversion', 'obra_publica'], necesita: ['mef'] }),
  e('estudio-normativo:fiscal', { nombre: 'Estudio presupuestal y fiscal', categoria: 'legislativo', modulo: 'inteligencia', objeto: 'norma', estado: 'estable', area: 'Laboratorio económico y social' }),
  e('agenda-actividades', { nombre: 'Actividades de agenda', categoria: 'recepcion', modulo: 'agenda', objeto: 'recibido', disponible: false }),
]
const CATS: CategoriaPrompts[] = [
  { clave: 'recepcion', nombre: 'Recepción y registro', descripcion: '', entradas: [ENTRADAS[3]] },
  { clave: 'inversion', nombre: 'Inversión pública', descripcion: '', entradas: [ENTRADAS[1]] },
  { clave: 'legislativo', nombre: 'Inteligencia Legislativa', descripcion: '', entradas: [ENTRADAS[2]] },
  { clave: 'pedidos', nombre: 'Pedidos de información y respuestas', descripcion: '', entradas: [ENTRADAS[0]] },
]
const NOMBRES = Object.fromEntries(CATS.map((c) => [c.clave, c.nombre]))
const registros = (fav: string[] = [], rec: string[] = [], lista = ENTRADAS) => lista.map((x) => registroDePrompt(x, NOMBRES, new Set(fav), new Set(rec)))

test('el registro lleva los rótulos que se ven: categoría, módulo real, objeto, tipos y lo que necesita', () => {
  const [r] = registros(['analisis-documental:pedido'])
  assert.equal(r.categoria, 'Pedidos de información y respuestas')
  assert.equal(r.modulo, 'Mesa de Partes')
  assert.equal(r.objeto, 'Un documento recibido')
  assert.deepEqual(r.tipo_documental, ['Pedido informacion'])
  assert.deepEqual(r.necesita, ['La ficha', 'El caso'])
  assert.equal(r.favorito, FAVORITO)
  assert.equal(r.disponible, EN_EQUIPO)
  assert.equal(registros()[3].disponible, FUERA_DEL_EQUIPO)
  assert.equal(registros()[2].estado, 'Estable')
})

test('el módulo tiene los que hay, no tres fijos; cada cuenta aplica los demás filtros y no el propio', () => {
  const facetas = facetasDePrompts(CATS.map((c) => c.nombre), false)
  const mod = facetas.find((f) => f.clave === 'modulo')!
  const regs = registros()
  const sel = { modulo: { valores: ['Mesa de Partes'] } }
  const op = opciones(regs, facetas, sel, mod)
  assert.deepEqual(op.map((o) => [o.valor, o.cuenta]), [['Mesa de Partes', 2], ['Yachay', 1], ['Agenda', 1]])
  // La categoría sí cuenta con el módulo puesto.
  const cat = opciones(regs, facetas, sel, facetas.find((f) => f.clave === 'categoria')!)
  assert.equal(cat.find((o) => o.valor === 'Inversión pública')?.cuenta, 1)
  assert.equal(cat.find((o) => o.valor === 'Recepción y registro')?.cuenta, 0)
  assert.equal(filtrar(regs, facetas, sel).length, 2)
})

test('la búsqueda va antes que las facetas: las cuentas la tienen en cuenta', () => {
  const facetas = facetasDePrompts(CATS.map((c) => c.nombre), false)
  const mod = facetas.find((f) => f.clave === 'modulo')!
  const regs = registros([], [], buscar(ENTRADAS, 'expediente'))
  const op = opciones(regs, facetas, {}, mod)
  assert.deepEqual(op.map((o) => [o.valor, o.cuenta]), [['Mesa de Partes', 1]])
})

test('buscar: sin tildes, palabra por palabra, también en los tipos de documento y el área', () => {
  assert.deepEqual(buscar(ENTRADAS, 'informacion cui').map((x) => x.clave), ['analisis-documental:pedido'])
  assert.deepEqual(buscar(ENTRADAS, 'obra publica').map((x) => x.clave), ['analisis-documental:inversion'])
  assert.deepEqual(buscar(ENTRADAS, 'económico').map((x) => x.clave), ['estudio-normativo:fiscal'])
  assert.equal(buscar(ENTRADAS, '  ').length, 4)
})

test('un tipo de documento cuenta en cada uno que nombra; lo que no nombra ninguno es «(sin dato)»', () => {
  const facetas = facetasDePrompts([], false)
  const op = opciones(registros(), facetas, {}, facetas.find((f) => f.clave === 'tipo_documental')!)
  assert.deepEqual(op.map((o) => [o.valor, o.cuenta]), [['Obra publica', 1], ['Pedido informacion', 1], ['Proyecto inversion', 1], ['', 2]])
})

test('recomendados: la faceta solo existe cuando se llega con un documento', () => {
  assert.ok(!facetasDePrompts([], false).some((f) => f.clave === 'recomendado'))
  const facetas = facetasDePrompts([], true)
  const regs = registros([], ['analisis-documental:inversion'])
  assert.deepEqual(filtrar(regs, facetas, { recomendado: { valores: [RECOMENDADO] } }).map((r) => r.id), ['analisis-documental:inversion'])
})

test('la selección viaja en &f=; sin ella, los enlaces de antes (?categoria=, ?modulo=) se traducen', () => {
  const sel = { categoria: { valores: ['Inversión pública'] } }
  assert.deepEqual(seleccionDeUrl(new URLSearchParams({ f: seleccionAUrl(sel) }), NOMBRES), sel)
  assert.deepEqual(seleccionDeUrl(new URLSearchParams({ f: '{roto' }), NOMBRES), {})
  assert.deepEqual(seleccionDeUrl(new URLSearchParams({ categoria: 'inversion', modulo: 'entradas' }), NOMBRES),
    { categoria: { valores: ['Inversión pública'] }, modulo: { valores: ['Mesa de Partes'] } })
  const otros = seleccionDeUrl(new URLSearchParams({ modulo: 'otros' }), NOMBRES).modulo?.valores ?? []
  assert.ok(otros.includes('Agenda') && !otros.includes('Mesa de Partes') && !otros.includes('Yachay'))
})

test('agrupar deja las categorías con algo que ver, en su orden', () => {
  const g = agrupar(CATS, new Set(['estudio-normativo:fiscal', 'agenda-actividades']))
  assert.deepEqual(g.map((c) => c.clave), ['recepcion', 'legislativo'])
})

test('un prompt del equipo tiene el módulo «Del equipo»', () => {
  const r = registroDePrompt(e('propio:4', { modulo: 'equipo', categoria: 'pedidos', fuente: 'propio', propio_id: 4 }), NOMBRES, new Set(), new Set())
  assert.equal(r.modulo, 'Del equipo')
  assert.equal(r.categoria, 'Pedidos de información y respuestas')
})

test('el borrador dice lo que le falta; las pantallas son rutas de Qillqa con su nombre', () => {
  assert.deepEqual(faltaEnBorrador(BORRADOR_VACIO), ['la categoría', 'el nombre', 'el texto del prompt'])
  assert.deepEqual(faltaEnBorrador({ ...BORRADOR_VACIO, categoria: 'pedidos', nombre: 'x', texto: '  ' }), ['el texto del prompt'])
  assert.deepEqual(faltaEnBorrador({ categoria: 'pedidos', nombre: 'x', finalidad: '', texto: 'y', ruta: '' }), [])
  assert.ok(PANTALLAS.every((p) => p.ruta.startsWith('/') && p.nombre))
  assert.ok(PANTALLAS.some((p) => p.ruta === '/recibidos' && p.nombre === 'Mesa de Partes'))
})
