// Sin servidor se abre la última versión COMPLETA de la aplicación, no la recién instalada a medias (public/sw.js, 2026-12-25).
// Correr desde frontend/: node --test pruebas/versionCompleta.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const CODIGO = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8')
const ORIGEN = 'https://qillqa.test'

/** Los cachés del navegador, compartidos entre versiones del worker. */
function cachesDePrueba() {
  const todos = new Map<string, Map<string, Response>>()
  const ruta = (p: string | { url: string }) => (typeof p === 'string' ? p : new URL(p.url).pathname)
  const abrir = (n: string) => {
    if (!todos.has(n)) todos.set(n, new Map())
    const c = todos.get(n)!
    return {
      match: async (p: string) => c.get(ruta(p))?.clone(), put: async (p: string, r: Response) => void c.set(ruta(p), r),
      keys: async () => [...c.keys()].map((k) => ({ url: ORIGEN + k })),
    }
  }
  return {
    open: async (n: string) => abrir(n), keys: async () => [...todos.keys()], delete: async (n: string) => todos.delete(n),
    match: async (p: string) => { for (const c of todos.values()) if (c.has(ruta(p))) return c.get(ruta(p))!.clone(); return undefined },
  }
}

function version(n: number, caches: ReturnType<typeof cachesDePrueba>, red: { hay: boolean }) {
  const oyentes: Record<string, ((e: unknown) => void)[]> = {}
  const pub = { version: `2026122500000${n}-v${n}`, entrada: `/assets/index-${n}.js`, nucleo: [`/assets/index-${n}.js`], archivos: [`/assets/index-${n}.js`, `/assets/Pagina-${n}.js`, '/icono.png'] }
  const self = {
    __QILLQA_PUBLICACION__: pub, location: { origin: ORIGEN }, navigator: { connection: { effectiveType: '3g' } }, skipWaiting: async () => undefined,
    clients: { claim: async () => undefined, matchAll: async () => [] }, registration: {},
    addEventListener: (t: string, f: (e: unknown) => void) => { (oyentes[t] ??= []).push(f) },
  }
  const fetch = async (p: string | { url: string }) => {
    if (!red.hay) throw new TypeError('sin red')
    const r = typeof p === 'string' ? p : new URL(p.url).pathname
    if (r === '/icono.png') return new Response('', { status: 404 })
    return r.startsWith('/assets/') ? new Response('js', { headers: { 'content-type': 'text/javascript' } }) : new Response(`<script src="${pub.entrada}">`, { headers: { 'content-type': 'text/html' } })
  }
  vm.runInNewContext(CODIGO, { self, fetch, URL, console, caches, setTimeout, clearTimeout, Response, indexedDB: {} })
  const emitir = async (t: string, e: object = {}) => {
    const esperas: Promise<unknown>[] = []
    for (const f of oyentes[t]) f({ ...e, waitUntil: (p: Promise<unknown>) => esperas.push(p) })
    await Promise.all(esperas)
  }
  return {
    instalar: async () => { await emitir('install'); await emitir('activate') },
    completar: () => emitir('message', { data: 'qillqa:completar', ports: [] }),
    abrir: async () => {
      let r: Promise<Response> | undefined
      for (const f of oyentes.fetch) f({ request: { method: 'GET', url: `${ORIGEN}/tareas`, mode: 'navigate' }, respondWith: (p: Promise<Response>) => { r = p } })
      return /index-(\d)/.exec(await (await r!).text())?.[1]
    },
  }
}

test('sin servidor abre la última completa; se conserva aunque se publique varias veces, y la nueva toma su lugar al completarse', async () => {
  const caches = cachesDePrueba(), red = { hay: true }
  const [uno, dos, tres, cuatro] = [1, 2, 3, 4].map((n) => version(n, caches, red))
  await uno.instalar()
  red.hay = false
  assert.equal(await uno.abrir(), '1', 'la primera, aun a medias: es lo único que hay')
  red.hay = true
  await uno.completar()
  // Tres publicaciones seguidas sin tiempo de completarse.
  for (const v of [dos, tres, cuatro]) await v.instalar()
  assert.equal(await cuatro.abrir(), '4', 'con servidor, la nueva')
  red.hay = false
  assert.equal(await cuatro.abrir(), '1')
  assert.ok(await caches.match('/assets/Pagina-1.js'), 'con el código de sus páginas')
  red.hay = true
  await cuatro.completar()
  red.hay = false
  assert.equal(await cuatro.abrir(), '4')
})
