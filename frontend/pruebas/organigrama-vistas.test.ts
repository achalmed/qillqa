import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { OrganigramaApi, OrganoApi } from '../src/componentes/organigrama/datos.ts'
import { abrirHasta, notasFuncionales, resumenDeCambios, trazarRelaciones, type OtraEntidad, type RelacionesApi } from '../src/componentes/organigrama/vistas.ts'

const o = (id: number, hijos: OrganoApi[] = []): OrganoApi => ({ id, nombre: `Órgano ${id}`, siglas: '', clase: '', vinculo: 'jerarquica', trazo: 'continua', dudosa: false, hijos })
const e = (id: number, con_ficha = true, calidad = 'extraido'): OtraEntidad => ({ id, titulo: 'Coordina con', nombre: `Entidad ${id}`, siglas: '', con_ficha, de: '', relaciones: [{ tipo: 'coordina_con', organo_id: 1, organo: '', dice: '', condicion: '', cita: 'art. 1', calidad }] })
const r = (grupos: RelacionesApi['grupos'], internas: [number, number][] = []): RelacionesApi => ({ grupos, encargos: { 2: { texto: 'Conducir los planes', cita: '' } }, internas: internas.map(([de, a]) => ({ de, a, tipo: 'coordina_con', inversa: false, cita: '', calidad: '' })) })
const raiz = { id: 1, nombre: 'Instituto', siglas: '' }

test('la funcional escribe el encargo y lee la relación desde los dos lados', () => {
  const n = notasFuncionales({ cabezas: [o(2, [o(3), o(4), o(5)])] } as unknown as OrganigramaApi, r([], [[2, 3], [2, 4], [5, 2]]))
  assert.deepEqual(n.get(2), ['Conducir los planes', 'Se relaciona con 3 órganos'])
  assert.deepEqual(n.get(3), ['Se relaciona con Órgano 2'])
})

test('la interinstitucional no repite ids ni encima cajas, y dice cuál es deducida', () => {
  const { t, cajas } = trazarRelaciones(raiz, r([{ clave: 'a', titulo: 'A', entidades: [e(7), e(8, true, 'inferido'), e(-3, false)] }, { clave: 'b', titulo: 'B', entidades: [e(7)] }]), 2)
  assert.equal(new Set(t.cajas.map((c) => c.id)).size, 5)
  assert.equal([...cajas.values()].filter((x) => x.id === 7).length, 2)
  assert.deepEqual(t.cajas.find((c) => c.id === 8)?.notas, ['Deducida'])
  assert.deepEqual(t.cajas.filter((c) => c.sinFicha).map((c) => c.lineas.join(' ')), ['Entidad -3'])
  for (const a of t.cajas) {
    assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= t.w && a.y + a.h <= t.h)
    for (const b of t.cajas) if (a !== b) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y)
  }
})

test('se abre la rama de lo que cambió y se cuenta', () => {
  assert.deepEqual([...abrirHasta([o(1, [o(2, [o(3)]), o(4, [o(5)])])], new Set([2, 4]), [3])], [4])
  const c = { contra: '', iguales: 1, parcial: false, titulo_faltan: '', faltan: [{ nombre: 'X', bajo: '', institucion_id: null }], notas: { 1: { tipo: 'alta' as const, texto: 'Nuevo' } } }
  assert.equal(resumenDeCambios(c), '1 solo está en esta, 1 solo está en la otra')
})
