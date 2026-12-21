// Pruebas de los avisos por clase (2026-12-21): el resumen de Mi perfil (src/clasesAvisos.ts) y los botones del aviso en
// el service worker (public/sw.js), que se corre aquí con un navegador simulado. Desde frontend/:  node --test pruebas/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { resumenClases } from '../src/clasesAvisos.ts'

const clases = (activas: string) => [...activas].map((x, i) => ({ clave: `c${i}`, nombre: `N${i}`, detalle: '', activa: x === '1' }))

test('el resumen dice lo que llega sin abrir la lista', () => {
  assert.equal(resumenClases(clases('11111')), 'Todos')
  assert.equal(resumenClases(clases('00000')), 'Ninguno')
  assert.equal(resumenClases(clases('10111')), 'Todos, menos “N1”')
  assert.equal(resumenClases(clases('10011')), 'Todos, menos “N1” y “N2”')
  assert.equal(resumenClases(clases('10001')), 'Solo “N0” y “N4”')
  assert.equal(resumenClases(clases('1110000')), '3 de 7')
})

type Aviso = { title: string; tag: string; data: { url: string; vistos: { a: number }[] }; actions: { action: string }[]; silent?: boolean; close: () => void }

/** El service worker con un `self` de mentira: qué avisos hay a la vista y qué se pidió al servidor. */
function trabajador(responder: () => Promise<{ status: number }>) {
  const oyentes: Record<string, ((e: unknown) => void)[]> = {}
  let avisos: Aviso[] = []
  const pedidos: { ruta: string; cuerpo: unknown }[] = []
  const abiertas: string[] = []
  const self = {
    location: { origin: 'https://qillqa.test' },
    navigator: {},
    addEventListener: (t: string, f: (e: unknown) => void) => { (oyentes[t] ??= []).push(f) },
    registration: {
      getNotifications: async ({ tag }: { tag?: string } = {}) => avisos.filter((a) => !tag || a.tag === tag),
      showNotification: async (title: string, o: Omit<Aviso, 'title' | 'close'>) => {
        avisos = avisos.filter((a) => a.tag !== o.tag)
        const a: Aviso = { ...o, title, close: () => { avisos = avisos.filter((x) => x !== a) } }
        avisos.push(a)
      },
    },
    clients: { matchAll: async () => [], openWindow: async (u: string) => { abiertas.push(u) } },
  }
  const fetch = async (ruta: string, o: { body: string }) => { pedidos.push({ ruta, cuerpo: JSON.parse(o.body) }); return responder() }
  vm.runInNewContext(readFileSync(fileURLToPath(new URL('../public/sw.js', import.meta.url)), 'utf8'), { self, fetch, URL, console, caches: {}, setTimeout, Response, indexedDB: {} })
  const emitir = async (tipo: string, evento: object) => {
    const esperas: Promise<unknown>[] = []
    for (const f of oyentes[tipo]) f({ ...evento, waitUntil: (p: Promise<unknown>) => esperas.push(p) })
    await Promise.all(esperas)
  }
  return {
    pedidos, abiertas,
    aLaVista: () => avisos,
    llega: (d: object) => emitir('push', { data: { json: () => d } }),
    tocar: (a: Aviso, action = '') => emitir('notificationclick', { action, notification: a }),
  }
}
// JSON: lo que sale del worker nació en otro contexto y `deepEqual` estricto compara también el prototipo.
const llano = (x: unknown) => JSON.parse(JSON.stringify(x))
const visto = (a: number) => ({ u: 3, a, f: `firma-${a}` })

test('el aviso de la campana trae «Abrir» y «Marcar visto»; el del chat y el de prueba, solo «Abrir»', async () => {
  const w = trabajador(async () => ({ status: 200 }))
  await w.llega({ titulo: 'Qillqa', cuerpo: 'Vence 21/12', url: '/tareas?abrir=5', tag: 'aviso-tarea:5', clase: 'plazo', visto: visto(10) })
  await w.llega({ titulo: 'Ana', cuerpo: 'Hola', url: '/chat?canal=1', tag: 'chat-1', clase: 'chat' })
  assert.deepEqual(w.aLaVista().map((a) => llano(a.actions.map((x) => x.action))), [['abrir', 'visto'], ['abrir']])
})

test('«Marcar visto» manda la firma de ese aviso, sin abrir Qillqa', async () => {
  const w = trabajador(async () => ({ status: 200 }))
  await w.llega({ cuerpo: 'Uno', tag: 'aviso-doc:1', visto: visto(10) })
  await w.llega({ cuerpo: 'Dos', tag: 'aviso-doc:2', visto: visto(11) })
  await w.tocar(w.aLaVista()[0], 'visto')
  assert.deepEqual(w.pedidos, [{ ruta: '/api/push/visto', cuerpo: visto(10) }])
  assert.deepEqual(w.aLaVista().map((a) => a.tag), ['aviso-doc:2'])
  assert.deepEqual(w.abiertas, [])
})

test('un aviso que renueva a otro de la misma cosa los marca a los dos', async () => {
  const w = trabajador(async () => ({ status: 200 }))
  await w.llega({ cuerpo: 'Vence', tag: 'aviso-tarea:5', visto: visto(10) })
  await w.llega({ cuerpo: 'Venció', tag: 'aviso-tarea:5', visto: visto(12) })
  assert.equal(w.aLaVista().length, 1)
  await w.tocar(w.aLaVista()[0], 'visto')
  assert.deepEqual(w.pedidos.map((p) => (p.cuerpo as { a: number }).a), [10, 12])
})

test('sin red, el aviso vuelve a su sitio sin sonar y se puede marcar después', async () => {
  let hayRed = false
  const w = trabajador(async () => { if (!hayRed) throw new Error('sin red'); return { status: 200 } })
  await w.llega({ titulo: 'Qillqa', cuerpo: 'Vence', url: '/tareas?abrir=5', tag: 'aviso-tarea:5', visto: visto(10) })
  await w.tocar(w.aLaVista()[0], 'visto')
  const [a] = w.aLaVista()
  assert.equal(a.silent, true)
  assert.equal(a.data.url, '/tareas?abrir=5')
  hayRed = true
  await w.tocar(a, 'visto')
  assert.equal(w.aLaVista().length, 0)
})

test('una firma que el servidor rechaza no deja el aviso pegado', async () => {
  const w = trabajador(async () => ({ status: 403 }))
  await w.llega({ cuerpo: 'Vence', tag: 'aviso-tarea:5', visto: visto(10) })
  await w.tocar(w.aLaVista()[0], 'visto')
  assert.equal(w.aLaVista().length, 0)
})

test('«Abrir» y tocar el aviso hacen lo mismo', async () => {
  const w = trabajador(async () => ({ status: 200 }))
  for (const accion of ['abrir', '']) {
    await w.llega({ cuerpo: 'Vence', url: '/tareas?abrir=5', tag: 'aviso-tarea:5', visto: visto(10) })
    await w.tocar(w.aLaVista()[0], accion)
  }
  assert.deepEqual(w.abiertas, ['https://qillqa.test/tareas?abrir=5', 'https://qillqa.test/tareas?abrir=5'])
  assert.equal(w.pedidos.length, 0)
})
