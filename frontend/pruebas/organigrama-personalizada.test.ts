import assert from 'node:assert/strict'
import { test } from 'node:test'
import { recorrer, type OrganigramaApi, type OrganoApi } from '../src/componentes/organigrama/datos.ts'
import { dicePersonalizado, gruposDe, mismoAjuste, notasPersonalizadas, NUEVO, personalizar, type Ajuste } from '../src/componentes/organigrama/personalizada.ts'
import type { RelacionesApi } from '../src/componentes/organigrama/vistas.ts'

const o = (id: number, clase = '', hijos: OrganoApi[] = []): OrganoApi => ({ id, nombre: `Órgano ${id}`, siglas: '', clase, vinculo: 'jerarquica', trazo: 'continua', dudosa: false, hijos })
const d = { cabezas: [o(1, 'alta_direccion', [o(2, 'organo_apoyo', [o(3, 'organo_linea')]), o(4, 'organo_linea', [o(5), o(6)])])], adscritos: [{ id: 9, nombre: 'Instituto', siglas: '', propio: true }], entre: [], fuera: [] } as unknown as OrganigramaApi
const con = (a: Partial<Ajuste>) => personalizar(d, { ...NUEVO, ...a }), ids = (p: { d: OrganigramaApi }) => recorrer(p.d.cabezas).map((x) => x.o.id)

test('sin elegir nada es el organigrama completo', () => {
  assert.deepEqual(ids(con({})), [1, 2, 3, 4, 5, 6])
  assert.equal(dicePersonalizado(con({})), '6 órganos')
})

test('ocultar un órgano o una clase se lleva su rama: nadie sube de lugar', () => {
  assert.deepEqual(ids(con({ ocultos: [4] })), [1, 2, 3])
  const p = con({ sin: ['apoyo', 'adscritos'] })
  assert.deepEqual(ids(p), [1, 4, 5, 6])
  assert.equal(dicePersonalizado(p), '4 de 6 órganos · sin 1 organismo adscrito')
})

test('una rama dice de quién depende y no trae a los adscritos; quien encabeza no se quita', () => {
  const p = con({ desde: 4, sin: ['linea'], ocultos: [4, 5] })
  assert.deepEqual(ids(p), [4, 6])
  assert.deepEqual(p.d.adscritos, [])
  assert.match(dicePersonalizado(p), /^Solo la rama de Órgano 4, que depende de Órgano 1 · 2 de 6 órganos/)
})

test('un órgano que ya no está se ignora', () => assert.deepEqual(ids(con({ desde: 77, ocultos: [88] })), [1, 2, 3, 4, 5, 6]))

test('no se cambia el organigrama del que sale', () => { const antes = JSON.stringify(d); con({ ocultos: [2], sin: ['linea'] }); assert.equal(JSON.stringify(d), antes) })

test('cuenta las clases que hay y lo de abajo no depende de lo oculto', () => {
  assert.deepEqual(gruposDe(d).map((g) => [g[0], g[2]]), [['linea', 2], ['apoyo', 1], ['adscritos', 1]])
  const r = { grupos: [], encargos: { 2: { texto: 'Administrar', cita: '' } }, internas: [{ de: 2, a: 4, tipo: '', inversa: false, cita: '', calidad: '' }] } as RelacionesApi
  assert.deepEqual(notasPersonalizadas(d, r, 'encargo')?.get(2), ['Administrar'])
  assert.deepEqual(notasPersonalizadas(d, r, 'relaciones')?.get(2), ['Se relaciona con Órgano 4'])
  assert.equal(notasPersonalizadas(d, r, 'nada'), undefined)
})

test('dos ajustes iguales en otro orden son el mismo', () => assert.ok(mismoAjuste({ ...NUEVO, ocultos: [2, 1, 2] }, { ...NUEVO, ocultos: [1, 2] })))

test('lo resolutivo y lo especializado se quitan juntos', () => {
  const x = { ...d, cabezas: [o(1, 'alta_direccion', [o(2, 'organo_resolutivo'), o(3, 'organo_especializado', [o(4, 'unidad_organica')]), o(5, 'organo_linea')])] }
  assert.deepEqual(gruposDe(x).find((g) => g[0] === 'resolutivos'), ['resolutivos', 'Resolutivos y especializados', 2])
  assert.deepEqual(ids(personalizar(x, { ...NUEVO, sin: ['resolutivos'] })), [1, 5])
})
