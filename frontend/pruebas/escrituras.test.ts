// Lo que se cambia sin servidor (2026-12-25). Correr desde frontend/: node --test pruebas/escrituras.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agregarEvento, conVersionAlDia, escrituraQueEspera, nuevoComo, parchar, sumarCambios } from '../src/copia/escrituras.ts'

const almacen = new Map<string, string>()
Object.assign(globalThis, {
  localStorage: { getItem: (k: string) => almacen.get(k) ?? null, setItem: (k: string, v: string) => void almacen.set(k, v), removeItem: (k: string) => void almacen.delete(k) },
  window: Object.assign(new EventTarget(), { setTimeout, clearTimeout, location: { pathname: '/tareas' } }),
})
const { cuerpoDe, encolarCambio, noEnviados, pendientes, sincronizar, textoLegible } = await import('../src/sinconexion.ts')

test('qué espera y qué exige servidor', () => {
  assert.ok(escrituraQueEspera('/api/tareas/3', 'PATCH', { estado: 'hecha' }))
  assert.ok(escrituraQueEspera('/api/hojas/3', 'PUT', { titulo: 'x', version_base: 1 }))
  assert.ok(escrituraQueEspera('/api/agenda/eventos', 'POST', { titulo: 'x' }, '/agenda'))
  assert.equal(escrituraQueEspera('/api/agenda/eventos', 'POST', { titulo: 'x' }, '/chat/3'), null)
  for (const [r, m] of [['/api/documentos/3/generar', 'POST'], ['/api/documentos/3/estado', 'PUT'], ['/api/tareas/3', 'DELETE'], ['/api/hojas/3/pdf', 'POST'],
    ['/api/agenda/eventos/3/confirmar', 'POST'], ['/api/tareas/3/atencion', 'PATCH'], ['/api/entradas/3', 'PUT']]) assert.equal(escrituraQueEspera(r, m, {}), null, `${m} ${r}`)
})

test('dos cambios de la misma tarea se suman, con la primera versión y sin contradecirse', () => {
  assert.deepEqual(sumarCambios({ estado: 'hecha', vence_fecha: '2026-12-26', vence_hora: '10:00', version: 4 }, { quitar_plazo: true, version: 4 }, 'version'), { estado: 'hecha', quitar_plazo: true, version: 4 })
  assert.deepEqual(sumarCambios({ quitar_lista: true }, { lista_id: 2 }), { lista_id: 2 })
})

test('lo guardado se cambia donde aparece; lo demás queda igual', () => {
  const e = escrituraQueEspera('/api/tareas/3', 'PATCH', { estado: 'hecha', quitar_plazo: true, version: 1 })!
  const r = parchar({ tareas: [{ id: 2, estado: 'por_hacer' }, { id: 3, estado: 'por_hacer', vence_fecha: '2026-01-01' }], total: 2 }, 3, e.parche) as { tareas: Record<string, unknown>[] }
  assert.equal(r.tareas[0].estado, 'por_hacer')
  assert.equal(r.tareas[1].estado, 'hecha')
  assert.equal(r.tareas[1].vence_fecha, null)
  assert.equal(parchar({ tareas: [{ id: 2 }] }, 3, e.parche), null)
  // En la lista de hojas no se mete el cuerpo entero.
  const h = escrituraQueEspera('/api/hojas/5', 'PUT', { titulo: 'Nuevo', cuerpo: { type: 'doc' }, version_base: 2 })!
  assert.deepEqual(parchar([{ id: 5, titulo: 'Viejo' }], 5, h.parche), [{ id: 5, titulo: 'Nuevo' }])
})

test('un evento nuevo aparece con la forma de los demás, solo en los días que le tocan', () => {
  const muestra = { id: 9, titulo: 'a', participantes: [{ id: 1 }], privado: true, version: 5, fin: null }
  assert.deepEqual(nuevoComo(muestra, -1, { titulo: 'b', participantes: [{ nombre: 'x' }] }), { id: -1, titulo: 'b', participantes: [], privado: false, version: 1, fin: null })
  const inicio = new Date(2026, 11, 26, 10).toISOString()
  assert.equal((agregarEvento({ eventos: [muestra] }, '/api/agenda/eventos?desde=2026-12-25&hasta=2026-12-27', -1, { titulo: 'b', inicio }, muestra) as { eventos: unknown[] }).eventos.length, 2)
  assert.equal(agregarEvento({ eventos: [muestra] }, '/api/agenda/eventos?desde=2026-12-28&hasta=2026-12-29', -1, { titulo: 'b', inicio }, muestra), null)
  // Unos días sin actividades: la forma viene de otro rango; sin ninguna, no se inventa.
  assert.equal((agregarEvento([], '/api/agenda/eventos?desde=2026-12-25&hasta=2026-12-27', -1, { titulo: 'b', inicio }, muestra) as unknown[]).length, 1)
  assert.equal(agregarEvento([], '/api/agenda/eventos?desde=2026-12-25&hasta=2026-12-27', -1, { titulo: 'b', inicio }, null), null)
})

test('la cola: se junta, sube con un nombre propio y la pantalla abierta no choca con su propio cambio', async () => {
  almacen.set('qillqa_usuario', 'ana'); almacen.set('qillqa_token', 't')
  const ruta = '/api/hojas/5'
  for (const titulo of ['uno', 'dos']) { const c = { titulo, version_base: 2 }; encolarCambio(ruta, c, escrituraQueEspera(ruta, 'PUT', c)!) }
  assert.equal(pendientes().length, 1)
  assert.equal(cuerpoDe(pendientes()[0]).titulo, 'dos')
  const enviados: { cuerpo: string; nombre: string }[] = []
  globalThis.fetch = (async (_r: string, o: { body: string; headers: Record<string, string> }) => {
    enviados.push({ cuerpo: o.body, nombre: o.headers['X-Qillqa-Cambio'] })
    // Mientras viaja, la persona sigue escribiendo: ese cambio no se puede perder.
    if (enviados.length === 1) { const c = { titulo: 'tres', version_base: 2 }; encolarCambio(ruta, c, escrituraQueEspera(ruta, 'PUT', c)!) }
    return Response.json({ id: 5, version: enviados.length + 2 })
  }) as unknown as typeof fetch
  assert.equal((await sincronizar()).subidos, 1)
  assert.equal(cuerpoDe(pendientes()[0]).titulo, 'tres')
  await sincronizar()
  assert.deepEqual(JSON.parse(enviados[1].cuerpo), { titulo: 'tres', version_base: 3 })
  assert.notEqual(enviados[0].nombre, enviados[1].nombre)
  assert.equal(pendientes().length + noEnviados().length, 0)
  assert.deepEqual(conVersionAlDia({ version_base: 9 }, { de: 2, a: 3 }), { version_base: 9 })
})

test('una hoja no enviada se puede copiar entera', () => {
  const cuerpo = JSON.stringify({ titulo: 'Acta', cuerpo: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Uno ' }, { type: 'text', text: 'dos' }] }, { type: 'paragraph', content: [{ type: 'text', text: 'tres' }] }] } })
  assert.equal(textoLegible({ cuerpo }), 'Acta\nUno dos\ntres')
})
