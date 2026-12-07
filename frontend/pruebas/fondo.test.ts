// La luz del fondo (2026-11-25): cae desde arriba, se apaga antes del contenido y deja leer.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { aLch, cielo, degradado, DE_FABRICA, DIA, esSobrio, FONDOS, leerFondo, LUCES, luzDeHora, momento, sanearFondo, SOBRIOS, type Luz, type Sobrio } from '../src/fondo.ts'
import { PALETA_CLARA, PALETA_OSCURA, type Paleta } from '../src/paleta.ts'

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
const L = (c: number[]) => { const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
const contraste = (a: number[], b: number[]) => { const [x, y] = [L(a), L(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }
type Focos = (typeof LUCES)['claro']['azul']
const NOMBRES = Object.keys(LUCES.claro) as Luz[]
/** Todo lo que puede verse: cada luz y, según la hora, el día de diez en diez minutos. */
const TODAS = (modo: 'claro' | 'oscuro'): [string, Focos][] => [
  ...NOMBRES.map((k): [string, Focos] => [k, LUCES[modo][k]]),
  ...Array.from({ length: 144 }, (_, i): [string, Focos] => [`minuto ${i * 10}`, luzDeHora(i * 10, modo)]),
]
/** Lo que se ve en un punto (% del ancho y del alto de la pantalla) con los tres focos. */
const color = (p: Paleta, luz: Focos, x: number, y: number) =>
  [...luz].reverse().reduce((c, f) => {
    const d = Math.hypot((x - f.x) / f.ancho, (y + 6) / f.alto)
    const a = d >= 1 ? 0 : f.fuerza * (0.5 + 0.5 * Math.cos(Math.PI * d))
    const h = f.rgb.split(',').map(Number)
    return c.map((v, i) => h[i] * a + v * (1 - a))
  }, hex(p.fondo))

test('el texto se lee en toda la pantalla, también en lo más alto', () => {
  for (const [modo, p] of [['claro', PALETA_CLARA], ['oscuro', PALETA_OSCURA]] as ['claro' | 'oscuro', Paleta][]) {
    for (const [k, luz] of TODAS(modo)) for (let x = 0; x <= 100; x += 5) for (let y = 5; y <= 60; y += 5) {
      const f = color(p, luz, x, y)
      for (const texto of [p.texto, p.textoSecundario, p.textoTenue]) assert.ok(contraste(hex(texto), f) >= 4.5, `${modo} ${k} ${texto} en ${x},${y}: ${contraste(hex(texto), f).toFixed(2)}`)
    }
  }
})
test('de la mitad de la pantalla para abajo, el fondo de siempre', () => {
  for (const [modo, p] of [['claro', PALETA_CLARA], ['oscuro', PALETA_OSCURA]] as ['claro' | 'oscuro', Paleta][]) {
    for (const [k, luz] of TODAS(modo)) for (let x = 0; x <= 100; x += 10) assert.deepEqual(color(p, luz, x, 50), hex(p.fondo), `${modo} ${k} ${x}`)
  }
})
test('la caída es continua y llega a cero', () => {
  const a = [...degradado(LUCES.claro.azul[0]).matchAll(/rgba\(150, 196, 255, ([\d.]+)\)/g)].map((m) => Number(m[1]))
  assert.ok(a[0] > 0 && a[a.length - 1] === 0 && a.every((x, i) => i === 0 || x < a[i - 1]))
  assert.equal(cielo('rojo', 'oscuro').split('radial-gradient').length - 1, 3)
})
test('lo raro vuelve a ninguno; todo lo que existe se ofrece', () => {
  assert.deepEqual([null, 'verde', 'rojo', 'acero', 'ninguno'].map(sanearFondo), ['ninguno', 'ninguno', 'rojo', 'acero', 'ninguno'])
  for (const k of [...NOMBRES, ...Object.keys(SOBRIOS.claro)]) assert.ok(FONDOS.some(([c]) => c === k), k)
})
test('los sobrios: casi sin color, se lee encima y no se alejan del gris de siempre', () => {
  for (const [modo, p] of [['claro', PALETA_CLARA], ['oscuro', PALETA_OSCURA]] as ['claro' | 'oscuro', Paleta][]) for (const k of Object.keys(SOBRIOS[modo]) as Sobrio[]) {
    assert.ok(esSobrio(k))
    for (const [h] of SOBRIOS[modo][k].tramos) {
      const [l, c] = aLch(hex(h).join(', '))
      assert.ok(c < (modo === 'claro' ? 0.02 : 0.05), `${modo} ${k} ${h}: croma ${c.toFixed(3)}`)
      assert.ok(Math.abs(l - aLch(hex(p.fondo).join(', '))[0]) < 0.06, `${modo} ${k} ${h}: luz`)
      for (const texto of [p.texto, p.textoSecundario, p.textoTenue]) assert.ok(contraste(hex(texto), hex(h)) >= 4.5, `${modo} ${k} ${texto} en ${h}: ${contraste(hex(texto), hex(h)).toFixed(2)}`)
    }
    assert.ok(cielo(k, modo).includes('linear-gradient'))
  }
})
test('el día: cada luz a su hora, y la medianoche sin salto', () => {
  assert.deepEqual([3, 7, 10, 12.5, 16.25, 18, 19, 22].map((h) => momento(h * 60)), ['noche', 'rojo', 'azul', 'laguna', 'miel', 'atardecer', 'lavanda', 'noche'])
  assert.equal(DIA[0][1], DIA[DIA.length - 1][1])
  for (const modo of ['claro', 'oscuro'] as const) for (const [m, k] of DIA.slice(0, -1)) luzDeHora(m, modo).forEach((f, i) => {
    f.rgb.split(',').forEach((v, j) => assert.ok(Math.abs(Number(v) - Number(LUCES[modo][k][i].rgb.split(',')[j])) < 1, `${modo} ${k}`))
  })
})
test('de un minuto al otro no se llega a ver el cambio', () => {
  for (const [modo, p] of [['claro', PALETA_CLARA], ['oscuro', PALETA_OSCURA]] as ['claro' | 'oscuro', Paleta][]) for (let m = 0; m < 1439; m++) {
    const a = luzDeHora(m, modo), b = luzDeHora(m + 1, modo)
    for (const x of [10, 50, 88]) color(p, a, x, 0).forEach((v, i) => assert.ok(Math.abs(v - color(p, b, x, 0)[i]) < 1.6, `${modo} ${m} en ${x}`))
  }
})
test('ninguna mezcla del día se apaga en gris ni pasa por verde', () => {
  for (const modo of ['claro', 'oscuro'] as const) {
    for (let m = 0; m < 1440; m += 5) for (const f of luzDeHora(m, modo)) { const [, C, h] = aLch(f.rgb); assert.ok(C > 0.05 && h > 165, `${modo} ${m}: croma ${C.toFixed(3)}, tono ${h.toFixed(0)}`) }
  }
})

test('en prueba: de fábrica solo su dueño lo ve; para los demás manda el servidor', () => {
  const previo = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const con = (v: Record<string, string>) => Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k: string) => v[k] ?? null }, configurable: true })
  con({}); assert.equal(leerFondo(), 'ninguno')
  con({ qillqa_generador_prompts: 'no', qillqa_fondo: 'rojo' }); assert.equal(leerFondo(), 'ninguno')   // lo elegido antes, sin efecto
  con({ qillqa_generador_prompts: 'si' }); assert.equal(leerFondo(), DE_FABRICA)
  con({ qillqa_generador_prompts: 'no', qillqa_fondo_vigente: 'acero' }); assert.equal(leerFondo(), 'acero')
  if (previo) Object.defineProperty(globalThis, 'localStorage', previo)
  else delete (globalThis as { localStorage?: unknown }).localStorage
})
