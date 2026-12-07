// Pruebas de la regla que retira de dist/assets lo que ya no puede pedir nadie (2026-11-10, retiro-de-assets.ts).
// Correr desde frontend/:  node --test pruebas/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, utimesSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  type Archivo, delRegistro, inventariar, main, nombradosPorIndex, nombradosPorSw, original, planear, vigentesDe,
} from '../retiro-de-assets.ts'

const HORA = 3_600_000
const AHORA = Date.UTC(2026, 10, 10, 22)
const archivo = (rel: string, horas: number, tam = 100): Archivo => ({ rel, tam, mtimeMs: AHORA - horas * HORA })
const regla = { builds: 5, horas: 24 }
const nombres = (xs: Archivo[]) => xs.map((a) => a.rel).sort()

test('lo vigente se queda con sus .br y .gz, por viejo que sea', () => {
  const vigentes = new Set(['assets/index-Ab12.js'])
  const plan = planear(
    [archivo('assets/index-Ab12.js', 500), archivo('assets/index-Ab12.js.br', 500), archivo('assets/index-Ab12.js.gz', 500)],
    vigentes, AHORA, regla,
  )
  assert.equal(plan.retirar.length, 0)
  assert.equal(plan.conservar.length, 3)
})

test('lo no vigente se va solo si pasó el margen de horas', () => {
  const plan = planear(
    [archivo('assets/viejo-Zz99.js', 30, 400), archivo('assets/viejo-Zz99.js.br', 30, 100), archivo('assets/reciente-Yy88.js', 2, 50)],
    new Set(), AHORA, regla,
  )
  assert.deepEqual(nombres(plan.retirar), ['assets/viejo-Zz99.js', 'assets/viejo-Zz99.js.br'])
  assert.deepEqual(nombres(plan.conservar), ['assets/reciente-Yy88.js'])
  assert.equal(plan.bytesRetirar, 500)
  assert.equal(plan.bytesConservar, 50)
})

test('justo en el límite se queda; un minuto después, se va', () => {
  const casi = { rel: 'assets/a.js', tam: 1, mtimeMs: AHORA - 24 * HORA + 60_000 }
  const pasado = { rel: 'assets/b.js', tam: 1, mtimeMs: AHORA - 24 * HORA - 60_000 }
  const plan = planear([casi, pasado], new Set(), AHORA, regla)
  assert.deepEqual(nombres(plan.conservar), ['assets/a.js'])
  assert.deepEqual(nombres(plan.retirar), ['assets/b.js'])
})

test('nunca menos de una hora: lo que un build en curso acaba de escribir no se toca', () => {
  const plan = planear([archivo('assets/nuevo.js', 0.5)], new Set(), AHORA, { builds: 0, horas: 0 })
  assert.equal(plan.retirar.length, 0)
})

test('los restos de una escritura a medias (.tmp) siguen la regla de la edad', () => {
  const plan = planear([archivo('assets/x.js.br.1234.tmp', 48), archivo('assets/x.js', 48)], new Set(['assets/x.js']), AHORA, regla)
  assert.deepEqual(nombres(plan.retirar), ['assets/x.js.br.1234.tmp'])
})

test('original: quita solo la compresión', () => {
  assert.equal(original('assets/a-1.js.br'), 'assets/a-1.js')
  assert.equal(original('assets/a-1.css.gz'), 'assets/a-1.css')
  assert.equal(original('assets/a-1.js'), 'assets/a-1.js')
  assert.equal(original('assets/brote.js'), 'assets/brote.js')
})

test('del registro, los últimos N builds (el primero es el más reciente)', () => {
  const registro = { publicaciones: [
    { version: '3', fecha: '', archivos: ['assets/c.js'] },
    { version: '2', fecha: '', archivos: ['assets/b.js'] },
    { version: '1', fecha: '', archivos: ['assets/a.js'] },
  ] }
  assert.deepEqual(delRegistro(registro, 2), ['assets/c.js', 'assets/b.js'])
  assert.deepEqual(delRegistro(registro, 9), ['assets/c.js', 'assets/b.js', 'assets/a.js'])
  assert.deepEqual(delRegistro(registro, 0), [])
})

const INDEX = `<!doctype html><script type="module" crossorigin src="/assets/index-Ab12.js"></script>
<link rel="modulepreload" crossorigin href="/assets/react-Cd34.js"><link rel="stylesheet" crossorigin href="/assets/index-Ef56.css">
<link rel="icon" href="/favicon.svg">`
const SW = `// GENERADO por vite.publicacion.ts en cada build; la fuente es public/sw.js.
self.__QILLQA_PUBLICACION__ = {"version":"20261110-Ab12","entrada":"/assets/index-Ab12.js","archivos":["/assets/index-Ab12.js","/assets/Bandeja-Gh78.js","/iconos/192.png"]};
const PUBLICACION = self.__QILLQA_PUBLICACION__ || {}`

test('lo que nombran el index.html y el sw.js publicados', () => {
  assert.deepEqual(nombradosPorIndex(INDEX), ['assets/index-Ab12.js', 'assets/react-Cd34.js', 'assets/index-Ef56.css'])
  assert.deepEqual(nombradosPorSw(SW), ['assets/index-Ab12.js', 'assets/index-Ab12.js', 'assets/Bandeja-Gh78.js'])
})

test('un sw.js sin lista (crudo o roto) no dice qué es lo actual', () => {
  assert.equal(nombradosPorSw('const PUBLICACION = self.__QILLQA_PUBLICACION__ || {}'), null)
  assert.equal(nombradosPorSw('self.__QILLQA_PUBLICACION__ = {roto};\n'), null)
})

// Una dist/ de juguete en disco: la orden de punta a punta, simulando y aplicando (borrado; la papelera, en el ensayo).
function distDeJuguete(): string {
  const dist = mkdtempSync(path.join(tmpdir(), 'retiro-'))
  mkdirSync(path.join(dist, 'assets'))
  writeFileSync(path.join(dist, 'index.html'), INDEX)
  writeFileSync(path.join(dist, 'sw.js'), SW)
  writeFileSync(path.join(dist, '.publicaciones.json'), JSON.stringify({ publicaciones: [
    { version: '2', fecha: '', archivos: ['assets/index-Ab12.js'] },
    { version: '1', fecha: '', archivos: ['assets/anterior-Ij90.js'] },
  ] }))
  const viejo = (Date.now() - 72 * HORA) / 1000
  for (const nombre of ['index-Ab12.js', 'index-Ab12.js.br', 'react-Cd34.js', 'index-Ef56.css', 'Bandeja-Gh78.js', 'anterior-Ij90.js', 'olvidado-Kl12.js', 'olvidado-Kl12.js.gz']) {
    writeFileSync(path.join(dist, 'assets', nombre), 'x'.repeat(10))
    utimesSync(path.join(dist, 'assets', nombre), viejo, viejo)
  }
  writeFileSync(path.join(dist, 'assets', 'en-curso-Mn34.js'), 'x') // recién escrito, aún sin registrar
  return dist
}

test('vigentesDe une index.html, sw.js y registro; sin sw.js con lista, error', () => {
  const dist = distDeJuguete()
  try {
    const v = vigentesDe(dist, 5)
    for (const r of ['assets/index-Ab12.js', 'assets/react-Cd34.js', 'assets/index-Ef56.css', 'assets/Bandeja-Gh78.js', 'assets/anterior-Ij90.js']) assert.ok(v.has(r), r)
    assert.ok(!vigentesDe(dist, 1).has('assets/anterior-Ij90.js'))
    writeFileSync(path.join(dist, 'sw.js'), '// crudo')
    assert.throws(() => vigentesDe(dist, 5), /no trae la lista/)
  } finally {
    rmSync(dist, { recursive: true })
  }
})

test('la orden simula por omisión y, con --aplicar --borrar, retira solo lo olvidado', () => {
  const dist = distDeJuguete()
  const log = console.log
  console.log = () => undefined
  try {
    assert.equal(main(['--dist', dist]), 0)
    assert.equal(inventariar(dist).length, 9, 'la simulación no toca nada')
    assert.equal(main(['--dist', dist, '--aplicar', '--borrar']), 0)
    assert.ok(!existsSync(path.join(dist, 'assets', 'olvidado-Kl12.js')))
    assert.ok(!existsSync(path.join(dist, 'assets', 'olvidado-Kl12.js.gz')))
    assert.equal(inventariar(dist).length, 7)
    assert.ok(existsSync(path.join(dist, 'assets', 'en-curso-Mn34.js')))
    assert.equal(main(['--dist', dist, '--horas', 'muchas']), 2)
    assert.equal(main(['--dist', path.join(dist, 'no-existe')]), 1)
  } finally {
    console.log = log
    rmSync(dist, { recursive: true })
  }
})
