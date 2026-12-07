// Pruebas de la comparación palabra por palabra del pegado (src/textoComparado.ts). Correr desde frontend/:
//   node --test pruebas/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compararTextos, textoEnLineas, valorComoOriginal } from '../src/textoComparado.ts'

const lado = (tramos: { clase: string; texto: string }[], fuera: string) =>
  tramos.filter((t) => t.clase !== fuera).map((t) => t.texto).join('')
const resaltado = (tramos: { clase: string; texto: string }[], clase: string) =>
  tramos.filter((t) => t.clase === clase).map((t) => t.texto.trim()).filter(Boolean)

test('una lista se lee una por línea, como la guarda el formulario', () => {
  assert.equal(textoEnLineas(['Hugo Rovira · Oficial Mayor', 'Óscar Reto · Presidente']), 'Hugo Rovira · Oficial Mayor\nÓscar Reto · Presidente')
  assert.equal(textoEnLineas(null), '')
  assert.equal(textoEnLineas(true), 'sí')
})

test('lo editado a mano vuelve con el tipo que tenía lo propuesto', () => {
  assert.deepEqual(valorComoOriginal(['a'], 'uno\n\ndos  '), ['uno', 'dos'])
  assert.equal(valorComoOriginal('x', 'uno\ndos'), 'uno\ndos')
  assert.equal(valorComoOriginal(3, ' 7 '), 7)
})

test('los dos lados reconstruyen su texto entero', () => {
  const antes = 'Señor:\nHugo Fernando Rovira Zagal\nOficial mayor'
  const despues = 'Hugo Fernando Rovira Zagal\nOficial Mayor'
  const r = compararTextos(antes, despues)
  assert.equal(lado(r.antes, 'pone'), antes)
  assert.equal(lado(r.despues, 'quita'), despues)
})

test('solo se resalta lo que cambió, no el párrafo entero', () => {
  const antes = 'Es grato dirigirme a usted para saludarlo y, en ejercicio de las funciones de representación'
  const despues = 'Es grato dirigirme a usted para saludarlo cordialmente y, en ejercicio de las funciones de representación'
  const r = compararTextos(antes, despues)
  assert.deepEqual(resaltado(r.antes, 'quita'), [])
  assert.deepEqual(resaltado(r.despues, 'pone'), ['cordialmente'])
})

test('la línea que se retira se marca entera y la que queda no se toca', () => {
  const r = compararTextos('Señor:\nHugo Fernando Rovira Zagal', 'Hugo Fernando Rovira Zagal')
  assert.deepEqual(resaltado(r.antes, 'quita'), ['Señor:'])
  assert.deepEqual(resaltado(r.despues, 'pone'), [])
})

test('dos textos iguales no resaltan nada', () => {
  const r = compararTextos('Oficio\nmúltiple', 'Oficio\nmúltiple')
  assert.deepEqual(r.antes, [{ clase: 'igual', texto: 'Oficio\nmúltiple' }])
  assert.deepEqual(r.despues, [{ clase: 'igual', texto: 'Oficio\nmúltiple' }])
})

test('un cuerpo largo no cuelga la pantalla', () => {
  const base = Array.from({ length: 400 }, (_, i) => `Párrafo ${i} con bastantes palabras para medir el costo del cotejo.`).join('\n\n')
  const otro = base.replace('Párrafo 200', 'Párrafo doscientos')
  const inicio = Date.now()
  const r = compararTextos(base, otro)
  assert.ok(Date.now() - inicio < 2000, 'la comparación debe ser inmediata')
  assert.deepEqual(resaltado(r.despues, 'pone'), ['doscientos'])
})

test('la línea corregida se empareja con la que se le parece, no con la de su posición', () => {
  // El caso de «Con copia» (2026-11-28): se retiran los «Señor:» y cada nombre se une con su cargo.
  const antes = 'Señor:\nHugo Fernando Rovira Zagal\nOficial mayor\nSeñor:\nElena Gutiérrez Salas\nPresidente de la Mesa Directiva'
  const despues = 'Hugo Fernando Rovira Zagal · Oficial Mayor\nElena Gutiérrez Salas · Presidente de la Mesa Directiva'
  const r = compararTextos(antes, despues)
  // Los nombres quedan intactos a los dos lados; solo se marcan los tratamientos y lo que se les suma.
  assert.deepEqual(resaltado(r.antes, 'quita'), ['Señor:', 'Oficial mayor', 'Señor:', 'Presidente de la Mesa Directiva'])
  assert.deepEqual(resaltado(r.despues, 'pone'), ['· Oficial Mayor', '· Presidente de la Mesa Directiva'])
  assert.equal(lado(r.antes, 'pone'), antes)
  assert.equal(lado(r.despues, 'quita'), despues)
})
