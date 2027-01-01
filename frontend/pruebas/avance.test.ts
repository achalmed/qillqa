// El avance por entidad: la frase, el orden, los filtros y el anillo (componentes/directorio/avance/avance.ts).
import test from 'node:test'
import assert from 'node:assert/strict'
import { agrupar, arco, cuentaDe, porAspecto, puntos, resumenDe, type AvanceDeEntidad, type Estado } from '../src/componentes/directorio/avance/avance.ts'

const ASPECTOS = ['Organigrama', 'Funciones', 'Trámites'].map((n) => ({ clave: n.toLowerCase(), nombre: n, que: '' }))
const ent = (id: number, estados: Estado[], grupo = 'ministerio'): AvanceDeEntidad => ({
  id, grupo, aspectos: Object.fromEntries(ASPECTOS.map((a, k) => [a.clave, { estado: estados[k], medido: estados[k], detalle: '', nota: '', a_mano: false }])),
})

test('la frase dice lo que falta y lo que va a medias', () => {
  assert.deepEqual(resumenDe(ent(1, ['listo', 'a_medias', 'falta']), ASPECTOS), { titulo: '1 de 3 listos', resto: 'Falta: trámites. A medias: funciones.' })
  assert.deepEqual(resumenDe(ent(1, ['listo', 'listo', 'listo']), ASPECTOS), { titulo: 'Todo listo', resto: '' })
  assert.equal(resumenDe(ent(1, ['falta', 'falta', 'falta']), ASPECTOS).resto, 'Falta: organigrama, funciones y trámites.')
})

test('lo que no corresponde no cuenta ni a favor ni en contra', () => {
  const e = ent(1, ['listo', 'listo', 'no_corresponde'])
  assert.deepEqual(cuentaDe(e), { listos: 2, de: 2 })
  assert.equal(resumenDe(e, ASPECTOS).titulo, 'Todo listo')
  assert.deepEqual(porAspecto([e, ent(2, ['listo', 'falta', 'falta'])], 'trámites'), { listos: 0, de: 1 })
})

test('el tablero agrupa, ordena por lo avanzado y filtra lo que falta', () => {
  const xs = [ent(1, ['falta', 'falta', 'falta']), ent(2, ['listo', 'listo', 'falta']), ent(3, ['listo', 'falta', 'listo'], 'poder'), ent(4, ['listo', 'a_medias', 'listo'])]
  const de = (f: Partial<Parameters<typeof agrupar>[1]>) => agrupar(xs, { grupo: '', aspecto: '', ...f }, String).map((g) => [g.clave, g.entidades.map((e) => e.id)])
  assert.deepEqual(de({}), [['ministerio', [4, 2, 1]], ['poder', [3]]])
  assert.deepEqual(de({ aspecto: 'funciones' }), [['ministerio', [4, 1]], ['poder', [3]]])
  assert.deepEqual(de({ grupo: 'poder' }), [['poder', [3]]])
  assert.deepEqual(de({ ids: new Set([2]) }), [['ministerio', [2]]])
  assert.ok(puntos(xs[3]) > puntos(xs[1]))
})

test('los tramos del anillo empiezan arriba y no se tocan', () => {
  assert.match(arco(0, 7, 1, 10, 12), /^M 1[23]\.\d+ 2\.\d+ A 10 10 0 0 1 /)
  assert.notEqual(arco(0, 7, 1, 10, 12).split(' 1 ')[1], arco(1, 7, 1, 10, 12).slice(2, 13))
  assert.match(arco(0, 1, 1, 10, 12), / 0 1 1 /)   // una sola: casi la vuelta entera, por el arco largo
})
