/** El tablero de vigencias (componentes/directorio/vigencia/vigencia.ts): qué va primero, cómo se dice y el sobre del formulario. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cada, fraseDeCuenta, fraseDeOrgano, lineaDe, primero, promptDe, sobreDeDocumento, sumar, type Pendiente, type VigenciaDeEntidad } from '../src/componentes/directorio/vigencia/vigencia.ts'

const p = (clave: string, fase: Pendiente['fase'], toca: string | null = null, novedades = 0): Pendiente => ({ clave, nombre: clave.toUpperCase(), fase, toca, motivo: '', novedades })
const E: VigenciaDeEntidad[] = [
  { id: 1, fase: 'por_revisar', cuenta: { por_revisar: 1, falta: 2, al_dia: 3 }, pendientes: [p('funcionarios', 'por_revisar'), p('tupa', 'falta'), p('pei', 'falta')] },
  { id: 2, fase: 'vencido', cuenta: { vencido: 1, por_vencer: 1, sin_fecha: 1 }, pendientes: [p('pei', 'vencido', '2026-06-30'), p('poi', 'por_vencer', '2026-12-31'), p('rof', 'sin_fecha')] },
  { id: 3, fase: 'vencido', cuenta: { vencido: 1 }, pendientes: [p('pei', 'vencido', '2025-12-31')] },
]
const nombre = (id: number) => `E${id}`

test('lo vencido va primero y, entre lo vencido, lo que venció antes; lo que falta no tapa', () => {
  const f = primero(E, { fase: '', clave: '' }, nombre)
  assert.deepEqual(f.map((x) => `${x.id}${x.clave}`), ['3pei', '2pei', '2poi', '1funcionarios', '2rof'])
})
test('se filtra por fase, por dato y por el buscador', () => {
  assert.deepEqual(primero(E, { fase: 'falta', clave: '' }, nombre).map((x) => x.clave), ['tupa', 'pei'])
  assert.deepEqual(primero(E, { fase: '', clave: 'pei' }, nombre).map((x) => x.id), [3, 2])
  assert.deepEqual(primero(E, { fase: '', clave: '', ids: new Set([1]) }, nombre).length, 1)
})
test('las sumas y las frases', () => {
  assert.equal(sumar(E).vencido, 2)
  assert.equal(sumar(E).falta, 2)
  assert.equal(fraseDeCuenta(E[1].cuenta), '1 vencido, 1 por vencer, 1 sin fecha')
  assert.equal(fraseDeCuenta({ al_dia: 2 }), 'Todo lo cargado está al día')
  assert.equal(fraseDeCuenta({ falta: 4 }), 'Sin datos cargados que revisar')
  assert.deepEqual([1, 3, 12, 24].map(cada), ['cada mes', 'cada 3 meses', 'cada año', 'cada 2 años'])
  assert.equal(lineaDe({ fase: 'por_vencer', motivo: '', toca: '2026-12-31' }), 'Vence el 31/12/2026')
  assert.equal(lineaDe({ fase: 'al_dia', motivo: 'Le faltan datos', toca: '2027-01-01' }), 'Le faltan datos')
})
test('el formulario arma el sobre del cargador y no inventa fechas', () => {
  const s = JSON.parse(sobreDeDocumento({ id: 8, nombre: 'X' }, 'pei', { titulo: ' PEI 2025-2030 ', norma: '', url: 'https://x.pe/a.pdf', publicado: '', desde: '2025-01-01', hasta: '' }, '2026-12-26'))
  assert.equal(s.solo_documento, true)
  assert.deepEqual(s.fuente, { tipo: 'pei', titulo: 'PEI 2025-2030', norma: '', url: 'https://x.pe/a.pdf', fecha_publicacion: null, vigente_desde: '2025-01-01', vigente_hasta: null, fecha_consulta: '2026-12-26' })
  assert.equal(JSON.parse(sobreDeDocumento({ id: 8, nombre: 'X' }, 'norma_organizacion', { titulo: 'Ley', norma: '', url: '', publicado: '', desde: '', hasta: '' }, '')).fuente.tipo, 'ley')
  assert.equal(promptDe('poi'), 'planes')
  assert.equal(promptDe('pac'), 'general')
})

test('la oficina que propone un documento dice qué hay que revisar', () => {
  const o = { que: 'falta' as const, nombre: 'Unidad de Telemedicina', superior: '', superior_id: 1, organo_id: null, organo: '', superior_hoy: '', fuente: '' }
  assert.equal(fraseDeOrgano(o), 'No está en el organigrama.')
  assert.equal(fraseDeOrgano({ ...o, que: 'parecido', organo: 'Oficina de Telemedicina', superior: 'Gerencia' }), 'No está con ese nombre; se parece a «Oficina de Telemedicina». El documento la pone dentro de Gerencia.')
  assert.equal(fraseDeOrgano({ ...o, que: 'lugar', superior: 'Gerencia', superior_hoy: 'Dirección' }), 'El documento la pone dentro de Gerencia; el organigrama, dentro de Dirección.')
})
