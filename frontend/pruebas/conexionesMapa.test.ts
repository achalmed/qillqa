// Las conexiones de una ficha del mapa, agrupadas (2026-12-08, src/componentes/grafo/conexiones.ts).
// Correr desde frontend/:  node --test --experimental-strip-types pruebas/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agruparConexiones, esInferida, relacionImplicita, textoVinculos, unirPorNodo, type Cruda } from '../src/componentes/grafo/conexiones.ts'
import type { Arista, Nodo, TipoNodo } from '../src/componentes/grafo/estilo.ts'

const nodo = (id: string, tipo: TipoNodo, extra: Partial<Nodo> = {}): Nodo => ({
  id, tipo, subtipo: '', etiqueta: id, titulo: '', grado: 1, ...extra,
})
const arista = (tipo: string, etiqueta = tipo, fiable = true): Arista => ({ source: 'a', target: 'b', tipo, etiqueta, fiable })

const GRA = nodo('inst:7', 'institucion', { etiqueta: 'GRA' })

test('el mismo oficio unido por dos relaciones es UN vínculo, no dos', () => {
  const of1 = nodo('doc:1', 'documento', { fecha: '2026-09-01' })
  const unidas = unirPorNodo([
    { otro: of1, arista: arista('destinatario', 'dirigido a', false), sale: false },
    { otro: of1, arista: arista('menciona', 'menciona'), sale: false },
  ])
  assert.equal(unidas.length, 1)
  assert.equal(textoVinculos(unidas[0]), 'dirigido a · menciona')
  assert.equal(unidas[0].sentido, 'entra')
})

test('una relación de ida y otra de vuelta se dicen «ambos»', () => {
  const otro = nodo('doc:2', 'documento')
  const [c] = unirPorNodo([
    { otro, arista: arista('responde', 'responde a'), sale: true },
    { otro, arista: arista('menciona'), sale: false },
  ])
  assert.equal(c.sentido, 'ambos')
})

test('lo inferido se marca solo cuando NINGUNA relación está guardada', () => {
  const otro = nodo('doc:3', 'documento')
  const [soloInferida] = unirPorNodo([{ otro, arista: arista('destinatario', 'dirigido a', false), sale: false }])
  assert.equal(textoVinculos(soloInferida), 'dirigido a · inferida')
  const [conGuardada] = unirPorNodo([
    { otro, arista: arista('destinatario', 'dirigido a', false), sale: false },
    { otro, arista: arista('responde', 'responde a'), sale: true },
  ])
  assert.equal(textoVinculos(conGuardada), 'dirigido a · responde a')
})

const crudasDelGra: Cruda[] = [
  // Enviados: uno sin respuesta hace 120 días, uno sin respuesta hace 30, uno respondido, uno aún sin enviar.
  { otro: nodo('doc:1', 'documento', { fecha: '2026-08-01', respuesta: { respondido: false, dias: null, espera: 120 } }), arista: arista('destinatario', 'dirigido a', false), sale: false },
  { otro: nodo('doc:2', 'documento', { fecha: '2026-11-01', respuesta: { respondido: false, dias: null, espera: 30 } }), arista: arista('destinatario', 'dirigido a', false), sale: false },
  { otro: nodo('doc:3', 'documento', { fecha: '2026-10-01', respuesta: { respondido: true, dias: 12, espera: null } }), arista: arista('destinatario', 'dirigido a', false), sale: false },
  { otro: nodo('doc:4', 'documento', { fecha: '2026-12-01' }), arista: arista('destinatario', 'dirigido a', false), sale: false },
  // Con copia y una mención.
  { otro: nodo('doc:5', 'documento', { fecha: '2026-07-01' }), arista: arista('copia', 'con copia a', false), sale: false },
  { otro: nodo('doc:6', 'documento', { fecha: '2026-07-02' }), arista: arista('menciona', 'menciona'), sale: false },
  // Recibidos: uno por responder, uno respondido, uno de conocimiento.
  { otro: nodo('entrada:1', 'entrada', { fecha: '2026-11-20', respuesta: { respondido: false, dias: null, espera: 18, requiere: true } }), arista: arista('emitido_por', 'emitido por'), sale: true },
  { otro: nodo('entrada:2', 'entrada', { fecha: '2026-10-20', respuesta: { respondido: true, dias: 8, espera: null, requiere: true } }), arista: arista('emitido_por', 'emitido por'), sale: true },
  { otro: nodo('entrada:3', 'entrada', { fecha: '2026-10-21', respuesta: { respondido: false, dias: null, espera: 48, requiere: false } }), arista: arista('emitido_por', 'emitido por'), sale: true },
  // Lo demás: una persona del directorio y una respuesta externa.
  { otro: nodo('persona:9', 'persona'), arista: arista('trabaja_en', 'trabaja en'), sale: false },
  { otro: nodo('ext:4', 'externo', { fecha: '2026-09-09' }), arista: arista('emitido_por', 'emitido por'), sale: true },
]

test('la ficha de una institución separa las dos direcciones y cuadra las cuentas', () => {
  const grupos = agruparConexiones(GRA, crudasDelGra)
  const cuenta = Object.fromEntries(grupos.map((g) => [g.clave, g.items.length]))
  assert.deepEqual(cuenta, {
    'enviados-pendientes': 2, 'enviados-respondidos': 1, 'enviados-tramite': 1, copias: 1,
    'recibidos-pendientes': 1, 'recibidos-respondidos': 1, 'recibidos-conocimiento': 1,
    menciones: 1, 'tipo:externo': 1, 'tipo:persona': 1,
  })
  // Nada se pierde ni se cuenta dos veces: los grupos suman los vínculos.
  assert.equal(grupos.reduce((n, g) => n + g.items.length, 0), crudasDelGra.length)
})

test('los grupos van en orden y lo que espera, arriba', () => {
  const grupos = agruparConexiones(GRA, crudasDelGra)
  assert.deepEqual(grupos.slice(0, 4).map((g) => g.titulo),
    ['Enviados sin respuesta', 'Enviados con respuesta', 'Dirigidos, aún sin enviar', 'Enviados con copia'])
  assert.deepEqual(grupos[0].items.map((c) => c.nodo.id), ['doc:1', 'doc:2'])
  assert.equal(grupos[0].nota, 'el más antiguo, hace 120 días')
  assert.equal(grupos.find((g) => g.clave === 'enviados-respondidos')!.nota, '12 días en promedio')
})

test('los grupos de los demás tipos llevan el nombre de la leyenda del mapa', () => {
  const grupos = agruparConexiones(GRA, crudasDelGra)
  assert.equal(grupos.find((g) => g.clave === 'tipo:externo')!.titulo, 'Documentos externos')
  assert.equal(grupos.find((g) => g.clave === 'tipo:persona')!.titulo, 'Personas')
})

test('desde un documento, sus respuestas van juntas y el resto por tipo', () => {
  const doc = nodo('doc:1', 'documento')
  const grupos = agruparConexiones(doc, [
    { otro: nodo('ext:4', 'externo'), arista: arista('respondido', 'respondido por'), sale: true },
    { otro: nodo('entrada:1', 'entrada'), arista: arista('responde', 'responde a'), sale: false },
    { otro: GRA, arista: arista('destinatario', 'dirigido a', false), sale: true },
    { otro: nodo('norma:ley-27444', 'norma'), arista: arista('referencia_normativa', 'cita la norma'), sale: true },
  ])
  assert.deepEqual(grupos.map((g) => [g.titulo, g.items.length]),
    [['Respuestas', 2], ['Normas citadas', 1], ['Instituciones', 1]])
})

test('el grupo de correspondencia ya dice la relación; los demás, no', () => {
  assert.equal(relacionImplicita('enviados-pendientes'), true)
  assert.equal(relacionImplicita('recibidos-respondidos'), true)
  assert.equal(relacionImplicita('copias'), true)
  assert.equal(relacionImplicita('menciones'), false)
  assert.equal(relacionImplicita('tipo:norma'), false)
})

test('un vínculo es inferido solo si NINGUNA de sus relaciones está guardada', () => {
  const otro = nodo('doc:9', 'documento')
  assert.equal(esInferida(unirPorNodo([{ otro, arista: arista('destinatario', 'dirigido a', false), sale: false }])[0]), true)
  assert.equal(esInferida(unirPorNodo([
    { otro, arista: arista('destinatario', 'dirigido a', false), sale: false },
    { otro, arista: arista('responde', 'responde a'), sale: true },
  ])[0]), false)
})

test('un recibido sin el dato de respuesta no se da por pendiente', () => {
  const grupos = agruparConexiones(GRA, [
    { otro: nodo('entrada:9', 'entrada', { fecha: '2026-11-20' }), arista: arista('emitido_por', 'emitido por'), sale: true },
  ])
  assert.deepEqual(grupos.map((g) => g.titulo), ['Recibidos'])
})

test('un recibido de OTRA entidad que solo la menciona no es correspondencia suya', () => {
  const grupos = agruparConexiones(GRA, [
    // El que ella nos mandó: cuenta como recibido suyo.
    { otro: nodo('entrada:1', 'entrada', { fecha: '2026-11-20', respuesta: { respondido: false, dias: null, espera: 18, requiere: true } }), arista: arista('emitido_por', 'emitido por'), sale: true },
    // El de otra entidad cuyo texto la nombra: solo una mención (en la ficha del GRA eran 35 de 45).
    { otro: nodo('entrada:2', 'entrada', { fecha: '2026-11-21', respuesta: { respondido: false, dias: null, espera: 17, requiere: true } }), arista: arista('menciona', 'menciona'), sale: true },
    // Un oficio ajeno que la nombra sin ir dirigido a ella.
    { otro: nodo('doc:7', 'documento', { fecha: '2026-11-22' }), arista: arista('menciona', 'menciona'), sale: false },
  ])
  assert.deepEqual(grupos.map((g) => [g.clave, g.items.length]), [['recibidos-pendientes', 1], ['menciones', 2]])
})

test('lo que ella emitió sigue siendo suyo aunque además la mencione', () => {
  const otro = nodo('entrada:3', 'entrada', { fecha: '2026-11-20', respuesta: { respondido: true, dias: 5, espera: null, requiere: true } })
  const grupos = agruparConexiones(GRA, [
    { otro, arista: arista('emitido_por', 'emitido por'), sale: true },
    { otro, arista: arista('menciona', 'menciona'), sale: true },
  ])
  assert.deepEqual(grupos.map((g) => [g.clave, g.items.length]), [['recibidos-respondidos', 1]])
})
