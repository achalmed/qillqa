// La capa de lectura del visor (src/componentes/visorLectura.ts, 2026-11-17): los rectángulos de un resaltado en
// fracciones de la hoja sin girar. Correr desde frontend/: node --test pruebas/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lugarDeLaBarra, marcaEn, marcasPorHoja, puntoSinGiro, rectGirado, rectSinGiro, rectsDeSeleccion, tonoDeMarca, trazosDeMarca, type RectHoja } from '../src/componentes/visorLectura.ts'

test('girar y desgirar un rectángulo vuelve al mismo', () => {
  const r: RectHoja = [3, 0.1, 0.2, 0.5, 0.05]
  for (const giro of [0, 90, 180, 270]) {
    const g = rectGirado(r, giro)
    assert.deepEqual(rectSinGiro(3, g.x, g.y, g.w, g.h, giro).map((v) => Math.round(v * 1e6) / 1e6), r)
  }
  assert.deepEqual(rectGirado(r, 90), { x: 0.75, y: 0.1, w: 0.05, h: 0.5 })
})

test('un punto como se ve vuelve a la hoja sin girar', () => {
  assert.deepEqual(puntoSinGiro(0.25, 0.5, 0), [0.25, 0.5])
  assert.deepEqual(puntoSinGiro(0.25, 0.5, 180), [0.75, 0.5])
  // Con 90°, la esquina de arriba a la derecha de lo que se ve es la de arriba a la izquierda de la hoja.
  assert.deepEqual(puntoSinGiro(1, 0, 90), [0, 0])
})

test('los trozos de una línea se unen y lo vacío o de fuera no cuenta', () => {
  const caja = { left: 100, top: 50, width: 600, height: 800 }
  const rects = [
    { left: 160, top: 130, width: 120, height: 16 }, { left: 280, top: 131, width: 200, height: 15 },   // la misma línea
    { left: 160, top: 150, width: 300, height: 16 },                                                       // la siguiente
    { left: 160, top: 170, width: 0, height: 16 },                                                         // vacío
    { left: 900, top: 130, width: 40, height: 16 },                                                        // fuera de la hoja
  ]
  assert.deepEqual(rectsDeSeleccion(4, rects, caja), [[4, 0.1, 0.1, 0.53333, 0.02], [4, 0.1, 0.125, 0.5, 0.02]])
})

test('la marca tocada: la más chica si se pisan', () => {
  const marcas = [{ id: 'a', color: '#f00', rects: [[2, 0.1, 0.1, 0.8, 0.3]] as RectHoja[] }, { id: 'b', color: '#0f0', rects: [[2, 0.2, 0.2, 0.1, 0.02]] as RectHoja[] }]
  assert.equal(marcaEn(marcas, 2, 0.25, 0.21)?.id, 'b')
  assert.equal(marcaEn(marcas, 2, 0.5, 0.35)?.id, 'a')
  assert.equal(marcaEn(marcas, 3, 0.25, 0.21), null)
  assert.deepEqual([...marcasPorHoja([{ id: 'c', color: '', rects: [[1, 0, 0, 0.1, 0.1], [2, 0, 0, 0.1, 0.1], [2, 0, 0.2, 0.1, 0.1]] }]).keys()], [1, 2])
})

test('los trazos de una marca: uno por línea, sin pisarse ni saltar de columna', () => {
  const t = trazosDeMarca([[1, 0.3, 0.1, 0.2, 0.02], [1, 0.1, 0.1, 0.2, 0.02], [1, 0.1, 0.118, 0.4, 0.02], [2, 0.1, 0.1, 0.1, 0.02]], 1)
  assert.equal(t.length, 2)
  assert.deepEqual([t[0][1], t[0][3]], [0.1, 0.4])
  assert.ok(t[1][2] > t[0][2] + t[0][4])
  assert.equal(trazosDeMarca([[1, 0.1, 0.1, 0.35, 0.02], [1, 0.55, 0.1, 0.35, 0.02]], 1).length, 2)
})

test('el tono de una marca se aclara hacia el blanco', () => {
  assert.equal(tonoDeMarca('#000000', 0.2), '#cccccc')
  assert.equal(tonoDeMarca('#E8B33A', 1), '#e8b33a')
})

test('la barra va encima de la selección y no se sale de la ventana', () => {
  const v = { ancho: 1440, alto: 900 }
  assert.deepEqual(lugarDeLaBarra({ left: 600, top: 300, width: 200, height: 16 }, { left: 600, top: 340, width: 200, height: 16 }, v), { left: 520, top: 242 })
  assert.deepEqual(lugarDeLaBarra({ left: 0, top: 20, width: 100, height: 16 }, { left: 0, top: 60, width: 100, height: 16 }, v), { left: 8, top: 86 })
  // Con el panel a la derecha (el PDF termina en 1015) y la barra medida de 640: no lo pisa.
  assert.deepEqual(lugarDeLaBarra({ left: 700, top: 300, width: 200, height: 16 }, { left: 700, top: 340, width: 200, height: 16 }, { izquierda: 150, ancho: 1015, alto: 900 }, { ancho: 640, alto: 48 }),
    { left: 367, top: 242 })
})
