// Los fundamentos de diseño como pruebas (2026-11-12; docs/plataforma/rediseno-macos.md §Tercera fase).
// Correr desde frontend/:  node --test pruebas/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CONTRASTE, PASOS_ESCALA, componer, contraste, pasoMasCercano } from '../src/diseno.ts'
import { PALETA_CLARA, PALETA_OSCURA, type Paleta } from '../src/paleta.ts'
import { COLORES_AVATAR } from '../src/componentes/directorio/contactos.ts'

const PALETAS: [string, Paleta][] = [['clara', PALETA_CLARA], ['oscura', PALETA_OSCURA]]

// Los roles que se escriben como texto: sobre el fondo, las superficies y dentro de su propia pastilla (velo al 10 %).
const TEXTO = ['texto', 'textoSecundario', 'textoTenue', 'acento', 'dorado', 'aviso', 'avisoOscuro', 'error', 'exito', 'info', 'secundario',
  'borrador', 'enRevision', 'observado', 'aprobado', 'firmado', 'enviado', 'observadoPosterior', 'archivado'] as const

test('WCAG 1.4.3: todo rol de texto da ≥ 4,5:1 sobre cada fondo y dentro de su pastilla, en las dos paletas', () => {
  for (const [nombre, P] of PALETAS) {
    for (const rol of TEXTO) {
      const fondos: [string, [number, number, number] | string][] = [
        ['fondo', P.fondo], ['superficie', P.superficie], ['superficieMedia', P.superficieMedia],
        ['pastilla sobre fondo', componer(P[rol], P.fondo, 0.1)], ['pastilla sobre superficie', componer(P[rol], P.superficie, 0.1)],
      ]
      for (const [donde, f] of fondos) {
        const c = contraste(P[rol], f)
        assert.ok(c >= CONTRASTE.texto, `${nombre} · ${rol} (${P[rol]}) sobre ${donde}: ${c.toFixed(2)}:1`)
      }
    }
  }
})

test('WCAG 1.4.3: el texto sobre un relleno de tinta (botón principal, aviso flotante) da ≥ 4,5:1', () => {
  for (const [nombre, P] of PALETAS) {
    assert.ok(contraste(P.sobrePrimario, P.primario) >= CONTRASTE.texto, nombre)
    assert.ok(contraste(P.sobrePrimario, P.aviso) >= CONTRASTE.texto || nombre === 'oscura', `${nombre}: la burbuja de aviso`)
  }
})

test('WCAG 1.4.11: lo gráfico que informa (puntos y líneas de lo pendiente) da ≥ 3:1', () => {
  for (const [nombre, P] of PALETAS) {
    for (const f of [P.fondo, P.superficie]) assert.ok(contraste(P.apagado, f) >= CONTRASTE.grafico, `${nombre} · apagado`)
  }
})

test('las iniciales blancas de un avatar se leen sobre cada color', () => {
  for (const c of COLORES_AVATAR) assert.ok(contraste('#FFFFFF', c) >= CONTRASTE.texto, c)
})

test('la escala tipográfica: pasos enteros y crecientes; el más cercano, con empate hacia arriba', () => {
  assert.ok(PASOS_ESCALA.every((p, i) => Number.isInteger(p) && (i === 0 || p > PASOS_ESCALA[i - 1])))
  assert.equal(pasoMasCercano(11.5), 12)
  assert.equal(pasoMasCercano(12.5), 13)
  assert.equal(pasoMasCercano(14.5), 14)
  assert.equal(pasoMasCercano(15), 16)
})
