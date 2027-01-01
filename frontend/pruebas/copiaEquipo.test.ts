// La copia del equipo (2026-12-25): qué se pide, cuándo se vuelve a pedir, qué archivos caben, la regla de red y la
// sesión sin servidor. Correr desde frontend/: node --test pruebas/copiaEquipo.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { apagados, MODULOS_COPIA, moduloDe, recordarApagados, seGuarda } from '../src/copia/modulos.ts'
import { alFinal, archivosPorTraer, fichasDe, hayQuePedir, listasEnOrden, listasSueltas, LISTAS, rangosDeAgenda, selloDe, VIGENCIA_FICHA_MS, VIGENCIA_LISTA_MS, vigenciaDe } from '../src/copia/plan.ts'
import { almacenEnMemoria, cacheable, clavesGuardadas, configurar, guardar, guardarLote, recuperar, usadasHacePoco } from '../src/cachelecturas.ts'
import { redParaArchivos, redParaCopia } from '../src/red.ts'
import { DIAS_SIN_SERVIDOR, sirveSinServidor } from '../src/sesion.ts'

const HOY = new Date(2026, 11, 25)

test('las listas son las mismas rutas que piden las pantallas (registradas al abrirlas)', () => {
  const todas = new Set([...listasSueltas(HOY), ...LISTAS.map((l) => l.ruta)])
  for (const r of [
    '/api/entradas?limite=100&orden=documento&f=%7B%22estado_etiqueta%22%3A%7B%22valores%22%3A%5B%22Nueva%22%2C%22En+atenci%C3%B3n%22%2C%22Respondida%22%5D%7D%7D',
    '/api/entradas?estado=nueva&desde=2026-12-19&limite=1', '/api/agenda/feriados?desde=2026-12-25&hasta=2027-01-24',
    '/api/agenda/gestion-publica/fechas?desde=2026-12-25&hasta=2027-01-15', '/api/agenda/eventos?desde=2026-12-25&hasta=2026-12-27',
    '/api/tareas?vista=mias&cerradas_dias=14', '/api/tareas?vista=todas&incluir_cerradas=true', '/api/directorio/personas?q=&inactivos=true&limite=20000',
  ]) assert.ok(todas.has(r), r)
  assert.equal(todas.size, listasSueltas(HOY).length + LISTAS.length, 'sin repetidas')
  assert.deepEqual([...todas].filter(alFinal).length > 5 && alFinal('/api/documentos'), false) // lo pesado, al final; los documentos, no
  for (const r of todas) assert.equal(cacheable(r), true, r)
})

test('Gestión documental va en el primer lote; los rangos de la Agenda, después de todas las listas', () => {
  const orden = listasEnOrden(HOY)
  assert.deepEqual([...orden].sort(), [...new Set([...listasSueltas(HOY), ...LISTAS.map((l) => l.ruta)])].sort(), 'no falta ni sobra ninguna')
  for (const r of ['/api/documentos', '/api/documentos/mis-borradores', '/api/etiquetas', '/api/tipos/etapas', '/api/ajustes/bandeja-columnas']) {
    assert.ok(orden.indexOf(r) >= 0 && orden.indexOf(r) < 20, r)
  }
  const rango = orden.findIndex((r) => r.startsWith('/api/agenda/eventos?'))
  for (const l of LISTAS) assert.ok(orden.indexOf(l.ruta) < rango, l.ruta)
})

test('agenda: el mes en seis semanas desde su lunes, y mañana también abre', () => {
  const r = rangosDeAgenda(HOY).map((x) => x.join(' '))
  assert.ok(r.includes('2026-11-30 2027-01-10')) // la cuadrícula de diciembre
  assert.ok(r.includes('2026-12-21 2026-12-27')) // la semana
  assert.ok(r.includes('2026-12-26 2026-12-28') && r.includes('2026-12-26 2026-12-26'))
})

test('fichas: lo más nuevo primero, con su sello; una lista que no llegó no rompe', () => {
  const docs = LISTAS.find((l) => l.ruta === '/api/documentos')!
  const f = fichasDe(docs, [{ id: 1, estado: 'a' }, { id: 9, estado: 'a' }, { sin: 'id' }])
  assert.equal(f.length, 2)
  assert.equal(f[0].rutas[0], '/api/documentos/9')
  assert.notEqual(f[0].sello, selloDe({ id: 9, estado: 'b' }))
  assert.equal(LISTAS.find((l) => l.ruta === '/api/hojas')!.filas([{ id: 4 }]).length, 1) // la lista, sin envoltura
  for (const malo of [null, undefined, {}, 'x']) for (const l of LISTAS) assert.deepEqual(fichasDe(l, malo), [])
})

test('una ficha se vuelve a pedir si falta, si su fila cambió o si ya tiene días', () => {
  const c = { huella: 'h', sello: 's', en: 1000 }
  assert.equal(hayQuePedir(c, true, 's', 2000), false)
  assert.equal(hayQuePedir(undefined, true, 's', 2000), true)
  assert.equal(hayQuePedir(c, false, 's', 2000), true) // se podó
  assert.equal(hayQuePedir(c, true, 'otro', 2000), true)
  assert.equal(hayQuePedir(c, true, 's', 1001 + VIGENCIA_FICHA_MS + 48 * 3600_000), true)
  // Nunca 0: cada apertura lo pediría todo otra vez y una copia cortada no terminaría nunca.
  assert.equal(vigenciaDe('/api/tareas?vista=mias'), VIGENCIA_LISTA_MS)
  assert.ok(vigenciaDe('/api/directorio/personas?q=') > 0 && vigenciaDe('/api/agenda/feriados?desde=a') > 0)
})

test('archivos: primero los PDF de documentos, dentro del tope, y no lo que ya está', () => {
  const a = (url: string, tamano: number, fecha: number) => ({ url, tamano, version: `${tamano}-${fecha}` })
  const todos = [a('/api/entradas/1/archivo', 10, 99), a('/api/documentos/1/pdf', 10, 1), a('/api/documentos/2/pdf', 10, 2), a('/api/documentos/3/pdf', 90, 3)]
  const urls = (t: { bytes: number; uno: number; cuantos: number }, tiene: (u: string) => string | undefined = () => undefined) => archivosPorTraer(todos, tiene, t).faltan.map((x) => x.url)
  assert.deepEqual(urls({ bytes: 25, uno: 50, cuantos: 9 }), ['/api/documentos/2/pdf', '/api/documentos/1/pdf'])
  assert.deepEqual(urls({ bytes: 30, uno: 50, cuantos: 9 }, (u) => (u.includes('/2/') ? '10-2' : '10-vieja')), ['/api/documentos/1/pdf', '/api/entradas/1/archivo'])
})

test('el lote no pisa lo que se guardó después de pedirlo, ni cuenta como abierto por la persona', async () => {
  configurar(almacenEnMemoria(), () => 'ana')
  const inicio = Date.now() - 50
  await guardar('/api/tareas', { v: 'propia' })
  await guardarLote([{ ruta: '/api/tareas', datos: { v: 'vieja' } }, { ruta: '/api/hojas', datos: [1] }, { ruta: '/api/auth/x', datos: 1 }], inicio)
  assert.deepEqual((await recuperar('/api/tareas'))?.datos, { v: 'propia' })
  assert.deepEqual([...(await clavesGuardadas())].sort(), ['/api/hojas', '/api/tareas'])
  assert.deepEqual(await usadasHacePoco(9), ['/api/tareas'])
})

test('red: la demora del enlace («3g») no impide guardar; 2G y el ahorro de datos, sí; los PDF, no con datos del celular', () => {
  assert.equal(redParaCopia(undefined), true)
  assert.equal(redParaCopia({ effectiveType: '3g' }), true)
  assert.equal(redParaCopia({ effectiveType: '2g' }), false)
  assert.equal(redParaCopia({ effectiveType: '4g', saveData: true }), false)
  assert.equal(redParaArchivos({ effectiveType: '3g', type: 'wifi' }), true)
  assert.equal(redParaArchivos({ effectiveType: '4g', type: 'cellular' }), false)
  // El worker no puede importarla: se compara que diga lo mismo.
  const sw = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8')
  const regla = sw.slice(sw.indexOf('function redParaCopia'), sw.indexOf('/** ¿La respuesta es de verdad'))
  assert.match(regla, /\['slow-2g', '2g'\]/)
  assert.doesNotMatch(regla, /3g/)
})

test('sin servidor, la sesión vencida abre lo guardado hasta el tope; sin token, no', () => {
  const jwt = (exp: number) => `a.${btoa(JSON.stringify({ sub: 1, exp }))}.c`
  const ahora = Date.now()
  assert.equal(sirveSinServidor(jwt(ahora / 1000 - 3600), ahora), true)
  assert.equal(sirveSinServidor(jwt(ahora / 1000 - (DIAS_SIN_SERVIDOR + 1) * 86400), ahora), false)
  assert.equal(sirveSinServidor(null, ahora), false)
  assert.equal(sirveSinServidor('ilegible', ahora), false)
})

test('elegir módulos: cada lectura del plan va con el suyo, el marco va siempre y se recuerda por cuenta', () => {
  const orden = listasEnOrden(HOY)
  // Cada módulo que se puede apagar tiene algo que guardar (los PDF salen del manifiesto, no del plan).
  for (const m of MODULOS_COPIA) if (m.id !== 'pdf') assert.ok(orden.some((r) => moduloDe(r) === m.id), m.id)
  for (const r of ['/api/modulos', '/api/agenda/hoy', '/api/tareas/resumen', '/api/entradas/resumen', '/api/chat/no-leidos', '/api/proyectos/mis-tareas', '/api/emisores']) assert.equal(moduloDe(r), null, r)
  // La ficha de cada lista es del módulo de su lista: apagarlo no deja nada suelto.
  for (const l of LISTAS) for (const r of l.ficha({ id: 7 }, 0)) assert.equal(moduloDe(r), moduloDe(l.ruta), r)
  const fuera = new Set(['documentos'])
  assert.equal(seGuarda('/api/documentos/7/pdf', fuera), false)
  assert.equal(seGuarda('/api/tareas?vista=mias', fuera), true)
  assert.equal(seGuarda('/api/modulos', fuera), true)
  const m = new Map<string, string>()
  const antes = globalThis.localStorage
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, v) } })
  try {
    assert.equal(apagados('ana').size, 0, 'sin elegir, todo')
    recordarApagados('ana', new Set(['chat', 'ya-no-existe']))
    assert.deepEqual([...apagados('ana')], ['chat'])
    assert.equal(apagados('luis').size, 0)
  } finally {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: antes, writable: true })
  }
})
