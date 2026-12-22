// Pruebas de la maqueta de la imagen y el PDF del Directorio (2026-12-21). Correr desde frontend/:
//   node --test pruebas/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { altoDe, maquetar, paginar, partir, repartir, type Cuadro } from '../src/componentes/directorio/cuadroContactos.ts'

// Cada letra mide 7 píxeles, sin importar la fuente.
const medir = (t: string) => t.length * 7

test('partir: por palabras y, la que no cabe, por letras; el vacío es un renglón', () => {
  assert.deepEqual(partir('Secretario general del sindicato', 100, '', medir), ['Secretario', 'general del', 'sindicato'])
  assert.deepEqual(partir('abcdefghijklmnopqrstuvwxyz', 70, '', medir), ['abcdefghij', 'klmnopqrst', 'uvwxyz'])
  assert.deepEqual(partir('  ', 70, '', medir), [''])
})

test('repartir: lo que sobra se estira salvo el N.º; lo que falta lo pierden las anchas', () => {
  assert.deepEqual(repartir([30, 100, 100], 330, new Set([0])), [30, 150, 150])
  const justo = repartir([30, 400, 600, 80], 600)
  assert.deepEqual(justo, [30, 245, 245, 80])
  assert.equal(justo.reduce((a, b) => a + b, 0), 600)
})

const cuadro = (filas: number): Cuadro => ({
  titulo: 'Contactos', subtitulo: '21/12/2026 · 2 contactos',
  columnas: [{ clave: 'numero', rotulo: 'N.º' }, { clave: 'nombre', rotulo: 'Nombre' }, { clave: 'telefono', rotulo: 'Teléfono' }],
  bloques: [
    { titulo: 'Grupo A (1)', nivel: 2 },
    { filas: [['1', 'Ana Ejemplo', 'Cel. 987 654 321']] },
    { titulo: 'Grupo B', nivel: 2 },
    { filas: Array.from({ length: filas }, (_, i) => [String(i + 2), `Persona ${i}`, '']) },
  ],
  abreviaturas: '', nota: 'Una nota.',
})

test('la imagen: una sola página con todo, en orden y numeradas de corrido para el fondo alterno', () => {
  const m = maquetar(cuadro(3), 600, medir)
  const [unica, ...resto] = paginar(m.piezas, Infinity)
  assert.equal(resto.length, 0)
  assert.deepEqual(unica.map((p) => p.tipo), ['cabecera', 'grupo', 'encabezado', 'fila', 'grupo', 'encabezado', 'fila', 'fila', 'fila', 'parrafo'])
  assert.deepEqual(unica.flatMap((p) => (p.tipo === 'fila' ? [p.fila.n] : [])), [0, 1, 2, 3])
  assert.equal(Math.round(m.anchos.reduce((a, b) => a + b, 0)), 600)
})

test('el PDF: encabezado repetido, ninguna página se pasa y el título de grupo no queda solo al pie', () => {
  const m = maquetar(cuadro(60), 700, medir)
  const alto = 500
  const paginas = paginar(m.piezas, alto)
  assert.ok(paginas.length > 2)
  for (const p of paginas) {
    assert.ok(altoDe(p) <= alto, 'cabe en la hoja')
    const ultimo = p[p.length - 1]
    assert.notEqual(ultimo.tipo, 'grupo', 'un título no cierra la página')
    assert.notEqual(ultimo.tipo, 'encabezado', 'un encabezado no cierra la página')
  }
  for (const p of paginas.slice(1)) assert.ok(['encabezado', 'grupo', 'parrafo'].includes(p[0].tipo))
  // Ninguna fila se pierde ni se repite.
  assert.equal(paginas.flat().filter((p) => p.tipo === 'fila').length, 61)
})
