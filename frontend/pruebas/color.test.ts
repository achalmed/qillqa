// El tema de color, medido (2026-12-24; src/color.ts). Correr desde frontend/:  node --test pruebas/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CONTRASTE, componer, contraste } from '../src/diseno.ts'
import { ACENTO, MATIZ, TINTAS, aOklch, cromaMaximo, oklch, paletaDeModulo } from '../src/color.ts'
import { PALETA_CLARA, PALETA_OSCURA } from '../src/paleta.ts'

const MODOS = [['claro', PALETA_CLARA], ['oscuro', PALETA_OSCURA]] as const
const TEXTO = ['texto', 'textoSecundario', 'textoTenue', 'acento', 'primario', 'dorado', 'aviso', 'error', 'exito', 'info',
  'borrador', 'enRevision', 'observado', 'aprobado', 'firmado', 'enviado', 'observadoPosterior', 'archivado'] as const

test('ida y vuelta por OKLCH: un gris vuelve a ser el mismo gris', () => {
  for (const hex of ['#F5F5F7', '#1E1E20', '#88888C']) { const [L, C, h] = aOklch(hex); assert.equal(oklch(L, C, h), hex) }
})

test('WCAG 1.4.3: en cada módulo, todo texto da ≥ 4,5:1 sobre sus fondos teñidos y dentro de su pastilla', () => {
  for (const [modo, base] of MODOS) for (const modulo of Object.keys(MATIZ)) {
    const P = paletaDeModulo(base, modo, modulo)
    for (const rol of TEXTO) {
      for (const [donde, f] of [['fondo', P.fondo], ['superficie', P.superficie], ['superficieMedia', P.superficieMedia],
        ['pastilla', componer(P[rol], P.fondo, 0.1)], ['pastilla sobre superficie', componer(P[rol], P.superficie, 0.1)]] as const) {
        const c = contraste(P[rol], f)
        assert.ok(c >= CONTRASTE.texto, `${modo} · ${modulo} · ${rol} (${P[rol]}) sobre ${donde}: ${c.toFixed(2)}:1`)
      }
    }
    assert.ok(contraste(P.sobrePrimario, P.primario) >= CONTRASTE.texto, `${modo} · ${modulo}: el texto de la acción principal`)
    for (const f of [P.fondo, P.superficie]) assert.ok(contraste(P.apagado, f) >= CONTRASTE.grafico, `${modo} · ${modulo} · apagado`)
  }
})

test('todos los acentos pesan lo mismo: misma luz (±0,02; el burdeos, más hondo) y ningún croma por encima del tema', () => {
  for (const [modo, base] of MODOS) for (const modulo of Object.keys(MATIZ)) {
    const [L, C] = aOklch(paletaDeModulo(base, modo, modulo).primario)
    assert.ok(Math.abs(L - ACENTO[modo].L + (modo === 'claro' ? MATIZ[modulo].hondo ?? 0 : 0)) <= 0.02, `${modo} · ${modulo}: luz ${L.toFixed(3)}`)
    assert.ok(C <= ACENTO[modo].C + 0.01, `${modo} · ${modulo}: croma ${C.toFixed(3)}`)
  }
})

test('el dominante no se nota como color: el fondo teñido tiene croma ≤ 0,014 (0,018 en oscuro) y la luz del neutro de siempre', () => {
  for (const [modo, base] of MODOS) for (const modulo of Object.keys(MATIZ)) {
    const [L, C] = aOklch(paletaDeModulo(base, modo, modulo).fondo)
    assert.ok(C <= (modo === 'oscuro' ? 0.018 : 0.014) && Math.abs(L - aOklch(base.fondo)[0]) <= 0.01, `${modo} · ${modulo}: L ${L.toFixed(3)} C ${C.toFixed(3)}`)
  }
})

const lab = (hex: string) => { const [L, C, h] = aOklch(hex); return [L, C * Math.cos((h * Math.PI) / 180), C * Math.sin((h * Math.PI) / 180)] }
const distancia = (a: string, b: string) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]))

test('un acento nunca se confunde con un estado: ≥ 0,04 en OKLab de error, aviso y hecho, en los dos modos', () => {
  for (const [modo, base] of MODOS) for (const modulo of Object.keys(MATIZ)) {
    const P = paletaDeModulo(base, modo, modulo)
    for (const rol of ['error', 'aviso', 'exito'] as const) {
      const d = distancia(P.primario, P[rol])
      assert.ok(d >= 0.04, `${modo} · ${modulo} (${P.primario}) y ${rol} (${P[rol]}): ${d.toFixed(3)}`)
    }
  }
})

test('ningún acento va al borde de la gama (≤ 80 % del croma que la pantalla puede dar): no hay chillones', () => {
  for (const [modo, base] of MODOS) for (const modulo of Object.keys(MATIZ)) {
    const [L, C, h] = aOklch(paletaDeModulo(base, modo, modulo).primario)
    assert.ok(C <= 0.8 * cromaMaximo(L, h) + 0.006, `${modo} · ${modulo}: ${C.toFixed(3)} de ${cromaMaximo(L, h).toFixed(3)}`)
  }
})

test('las familias se distinguen: entre dos tintas con color, al menos 22° de matiz', () => {
  const hs = Object.values(TINTAS).filter((t) => t.c >= 0.9).map((t) => t.h).sort((a, b) => a - b)
  for (let i = 0; i < hs.length; i++) { const sep = i ? hs[i] - hs[i - 1] : hs[0] + 360 - hs[hs.length - 1]; assert.ok(sep >= 22, `${hs[i]}: ${sep}°`) }
})

test('lo que la casa rechazó no entra: ni naranja ni amarillo; y los estados no cambian con el módulo', () => {
  for (const [modulo, { h }] of Object.entries(MATIZ)) assert.ok(!(h >= 30 && h <= 100), `${modulo}: matiz ${h}`)
  const P = paletaDeModulo(PALETA_CLARA, 'claro', 'proyectos')
  for (const rol of ['error', 'exito', 'aviso', 'enviado', 'observado', 'superficie'] as const) assert.equal(P[rol], PALETA_CLARA[rol])
})
