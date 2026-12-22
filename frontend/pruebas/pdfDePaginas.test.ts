// Pruebas del PDF de varias páginas del Directorio (2026-12-21). Correr desde frontend/:
//   node --test pruebas/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pdfDePaginas } from '../src/componentes/directorio/pdfDePaginas.ts'

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9])
const texto = (b: Uint8Array) => new TextDecoder('latin1').decode(b)

test('una página por imagen, con su tamaño en puntos y la tabla de referencias al día', () => {
  const pdf = pdfDePaginas([
    { jpeg, ancho: 1588, alto: 2246, puntosAncho: 595.28, puntosAlto: 841.89 },
    { jpeg, ancho: 1588, alto: 2246, puntosAncho: 595.28, puntosAlto: 841.89 },
  ])
  const t = texto(pdf)
  assert.ok(t.startsWith('%PDF-1.4\n') && t.endsWith('%%EOF\n'))
  assert.match(t, /\/Kids \[3 0 R 6 0 R\] \/Count 2/)
  assert.equal(t.match(/\/MediaBox \[0 0 595\.28 841\.89\]/g)?.length, 2)
  assert.match(t, /\/Im 8 0 R/)
  // Cada entrada de la tabla apunta exactamente al «n 0 obj» de su objeto.
  const xref = Number(t.match(/startxref\n(\d+)/)![1])
  const entradas = t.slice(xref).split('\n').slice(3, 3 + 8).map((l) => Number(l.slice(0, 10)))
  entradas.forEach((pos, i) => assert.ok(t.startsWith(`${i + 1} 0 obj`, pos), `objeto ${i + 1}`))
})

test('sin páginas o con una vacía, un error que se entiende', () => {
  assert.throws(() => pdfDePaginas([]), /No hay páginas/)
  assert.throws(() => pdfDePaginas([{ jpeg: new Uint8Array(), ancho: 1, alto: 1, puntosAncho: 1, puntosAlto: 1 }]), /vacía/)
})
