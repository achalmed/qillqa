// Qué extremo de la selección se mueve (src/componentes/seleccionPdf.ts, 2026-12-31). Desde frontend/: node --test pruebas/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { seMueveElComienzo } from '../src/componentes/seleccionPdf.ts'

const [a, b, c] = ['a', 'b', 'c'] as unknown as Node[]
const r = (startContainer: Node, startOffset: number, endContainer: Node, endOffset: number) => ({ startContainer, startOffset, endContainer, endOffset })

test('hacia abajo se mueve el final; hacia arriba, el comienzo', () => {
  assert.equal(seMueveElComienzo(r(b, 0, b, 4), null), false)
  assert.equal(seMueveElComienzo(r(b, 0, c, 2), r(b, 0, b, 4)), false)
  assert.equal(seMueveElComienzo(r(a, 3, b, 4), r(b, 0, b, 4)), true)
  assert.equal(seMueveElComienzo(r(a, 3, b, 2), r(b, 2, c, 1)), true)      // cruzó el punto donde empezó
})
