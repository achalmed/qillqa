// Conocimiento institucional del Directorio: pestañas, citas y lo que se manda al aplicar una carga
// (componentes/directorio/conocimiento/conocimiento.ts).
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  citaDe, conmutarOrgano, cuentaDeCarga, detallesDe, estructuraCambia, fechaCorta, filtrar, fraseDeCarga, fraseDeEnsayo, marcaDe, pestanasDe, porDocumento, porRevisar,
  resumenDeCuenta, resumenDeTramite, type OpDePlan, type OrganoDePlan,
} from '../src/componentes/directorio/conocimiento/conocimiento.ts'

const op = (ref: string, o: OpDePlan['op']): OpDePlan => ({ ref, op: o, clase: 'funcion', clave: 'a', titulo: '', texto: 'x', cita: '', calidad: 'extraido', datos: {}, anterior: null })
const organo = (n: number, ops: OpDePlan[], id: number | null = 10 + n): OrganoDePlan => ({ n, nombre: `Órgano ${n}`, codigo: '', institucion_id: id, motivo: '', ruta: '', ops })

test('solo hay pestaña de lo que tiene datos, y en su orden', () => {
  assert.deepEqual(pestanasDe({ cuenta: { normas: 2, funciones: 5, identidad: 1 }, anteriores: 0, entrantes: [] }), ['funciones', 'normas'])
})

test('lo que apunta a un órgano le abre la pestaña de relaciones aunque él no declare ninguna', () => {
  assert.deepEqual(pestanasDe({ cuenta: {}, anteriores: 0, entrantes: [{} as never] }), ['relaciones'])
})

test('la historia aparece cuando algo dejó de estar vigente o cuando se pide', () => {
  assert.deepEqual(pestanasDe({ cuenta: { funciones: 1 }, anteriores: 3, entrantes: [] }), ['funciones', 'historia'])
  assert.deepEqual(pestanasDe({ cuenta: {}, anteriores: 0, entrantes: [] }, true), ['historia'])
})

test('el resumen cuenta en singular y en plural', () => {
  assert.equal(resumenDeCuenta({ funciones: 1, normas: 52, identidad: 1 }), '1 función · 52 normas')
  assert.equal(resumenDeCuenta({}), '')
})

test('la cita lleva la página solo si la hay', () => {
  assert.equal(citaDe({ cita: 'art. 3, lit. a', pagina: '4' }), 'art. 3, lit. a · pág. 4')
  assert.equal(citaDe({ cita: 'art. 3', pagina: '' }), 'art. 3')
})

test('el literal se escribe con paréntesis y el numeral con punto', () => {
  assert.equal(marcaDe('a'), 'a)')
  assert.equal(marcaDe('ñ'), 'ñ)')
  assert.equal(marcaDe('3.1'), '3.1.')
  assert.equal(marcaDe('pp-0001'), '')
})

test('filtrar no distingue tildes ni mayúsculas y pide todas las palabras', () => {
  const h = [{ titulo: '', texto: 'Disponer la habilitación de viáticos', cita: 'art. 70' }, { titulo: '', texto: 'Formular la política', cita: 'art. 3' }]
  assert.equal(filtrar(h, 'VIATICOS habilitacion').length, 1)
  assert.equal(filtrar(h, 'viaticos politica').length, 0)
  assert.equal(filtrar(h, ' ').length, 2)
  assert.equal(filtrar(h, 'art. 70').length, 1)
})

test('la fecha se lee día, mes y año', () => {
  assert.equal(fechaCorta('2026-07-15'), '15/07/2026')
  assert.equal(fechaCorta('2026-12-25T01:33:21+00:00'), '25/12/2026')
  assert.equal(fechaCorta(null), '')
})

test('lo que ya está igual no se revisa ni se cuenta', () => {
  const o = organo(0, [op('0.0', 'igual'), op('0.1', 'alta'), op('0.2', 'cambio')])
  assert.deepEqual(porRevisar(o).map((x) => x.ref), ['0.1', '0.2'])
  assert.deepEqual(cuentaDeCarga([o], new Set()), { alta: 1, cambio: 1, baja: 0, organos: 1 })
})

test('lo rechazado y lo de un órgano sin ubicar no entran en la cuenta', () => {
  const a = organo(0, [op('0.0', 'alta'), op('0.1', 'baja')])
  const b = organo(1, [op('1.0', 'alta')], null)
  assert.deepEqual(cuentaDeCarga([a, b], new Set(['0.1'])), { alta: 1, cambio: 0, baja: 0, organos: 1 })
  assert.deepEqual(cuentaDeCarga([a], new Set(['0.0', '0.1'])), { alta: 0, cambio: 0, baja: 0, organos: 0 })
})

test('conmutar un órgano rechaza todo lo suyo y, si ya estaba todo rechazado, lo acepta', () => {
  const o = organo(0, [op('0.0', 'alta'), op('0.1', 'alta'), op('0.2', 'igual')])
  const r1 = conmutarOrgano(o, new Set(['0.0', '9.9']))
  assert.deepEqual([...r1].sort(), ['0.0', '0.1', '9.9'])
  assert.deepEqual([...conmutarOrgano(o, r1)], ['9.9'])
})

test('una estructura sin diferencias no pide cargar el organigrama', () => {
  assert.equal(estructuraCambia(null), false)
  assert.equal(estructuraCambia({ nodos: 3, contra: '', iguales: 3, movidos: [], renombrados: [], altas: [], bajas: [] }), false)
  assert.equal(estructuraCambia({ nodos: 3, contra: '', iguales: 2, movidos: [], renombrados: [], altas: [{ nombre: 'X', bajo: '' }], bajas: [] }), true)
})

test('la frase de la carga dice solo lo que hay', () => {
  assert.equal(fraseDeCarga({ alta: 3, cambio: 1, baja: 0 }), '3 datos nuevos, 1 cambio')
  assert.equal(fraseDeCarga({ alta: 0, cambio: 0, baja: 0 }), 'nada que cambiar')
})

test('los objetivos de dos planes van cada uno con el suyo, no intercalados', () => {
  const f = new Map([[96, { titulo: 'PEI', norma: '', tipo_nombre: '' }], [97, { titulo: 'PESEM', norma: '', tipo_nombre: '' }]])
  const o = (titulo: string, fuente_id: number | null, clase = 'objetivo') => ({ titulo, fuente_id, clase })
  const g = porDocumento([o('OES.1', 97), o('suelto', null), o('OEI.01', 96), o('AES.1.1', 97), o('OEI.02', 96)], f)
  assert.deepEqual(g.map((x) => [x.nombre, x.hechos.map((h) => h.titulo)]),
    [['PESEM', ['OES.1', 'AES.1.1']], ['PEI', ['OEI.01', 'OEI.02']], ['Sin fuente anotada', ['suelto']]])
  assert.equal(porDocumento([o('a', 96), o('b', 96)], f)[0].nombre, '')                              // un solo plan: sin rótulo
  assert.equal(porDocumento([o('3', 96, 'funcion'), o('o', 97, 'funcion'), o('4', 96, 'funcion')], f)[0].hechos.length, 2)   // la ley y el reglamento
  assert.equal(porDocumento([o('a', 96, 'norma'), o('b', 97, 'norma')], f).length, 1)                // la base legal no se parte
})

test('todo lo que un dato guarda se ve: lo conocido en su orden, lo no previsto también', () => {
  const d = detallesDe({ clase: 'procedimiento', datos: { requisitos: ['1. Solicitud', ''], plazo: '10 días', costo: 'S/ 5', algo_nuevo: true, nota: 'Ojo', canal: '' } })
  assert.deepEqual(d.map((x) => [x.rotulo, x.texto ?? x.lista]), [['Nota', 'Ojo'], ['Costo', 'S/ 5'], ['Plazo', '10 días'], ['Requisitos', ['1. Solicitud']], ['Algo nuevo', 'Sí']])
  const i = detallesDe({ clase: 'indicador', datos: { plan: 'PEI', anio_base: 2022, linea_base: '0%', metas: [{ anio: 2026, valor: '30%' }, { anio: 2027, valor: null }] } })
  assert.equal(i[0].texto, '0% (2022)')
  assert.deepEqual(i[1].anios, [{ anio: '2026', valor: '30%' }, { anio: '2027', valor: 's. d.' }])
  assert.deepEqual(detallesDe({ clase: 'relacion', datos: { tipo: 'coordina', destino: 'X', condicion: 'y' } }), [])   // ya va en la fila
  assert.equal(detallesDe({ clase: 'presupuesto', datos: { pia: 0, fecha: '2026-01-02' } }).map((x) => x.texto).join('|'), 'S/ 0|02/01/2026')
})

test('de un trámite se ve primero el costo y el plazo; un costo largo, en el detalle', () => {
  assert.equal(resumenDeTramite({ clase: 'procedimiento', datos: { costo: 'S/ 853.00', plazo: '120 días hábiles' } }), 'S/ 853.00 · 120 días hábiles')
  assert.equal(resumenDeTramite({ clase: 'servicio', datos: { costo: 'x'.repeat(60), plazo: '1 día' } }), '1 día')
  assert.equal(resumenDeTramite({ clase: 'funcion', datos: { plazo: '1 día' } }), '')
})

test('el ensayo dice cuántas observaciones trae la carga y cuántas se lleva', () => {
  assert.equal(fraseDeEnsayo({ nuevas: [], resueltas: 0 }), 'La revisión no le observa nada nuevo.')
  assert.match(fraseDeEnsayo({ nuevas: [{ gravedad: 'grave' }, { gravedad: 'leve' }], resueltas: 1 }), /2 cosas nuevas, 1 grave\..*Se resuelve 1 que ya tenía\./)
})
