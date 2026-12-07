// «Recientes» de Prensa (2026-11-21, src/recientesPrensa.ts): lo último de los tres editores, mezclado por fecha, y
// la ruta que abre cada cosa en su editor. Correr desde frontend/:  node --test pruebas/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { recientes, rutaDe, nombreProyecto, type DatosRecientes } from '../src/recientesPrensa.ts'

const DATOS: DatosRecientes = {
  ediciones: [
    { id: 'e2', nombre: 'Pronunciamiento', fecha: 300, paginas: 2, w: 1080, h: 1350, mini: 'edicion-mini/e2.jpg?v=1' },
    { id: 'e1', nombre: 'Fiscalización', fecha: 100, paginas: 1, w: 794, h: 1123, mini: '' },
  ],
  fotos: [{ nombre: 'retrato', fecha: 250 }],
  medios: [{ nombre: 'marco-plaza', fecha: 50 }],
  videos: [{ nombre: 'video-entrevista-alcalde', fecha: 400 }],
}

test('mezcla los tres editores de lo más nuevo a lo más viejo', () => {
  assert.deepEqual(recientes(DATOS).map((r) => r.clave), ['video:video-entrevista-alcalde', 'pieza:e2', 'foto:retrato', 'pieza:e1', 'medio:marco-plaza'])
})

test('una pieza lleva su miniatura bajo el editor y su tamaño en una línea', () => {
  const [, pieza] = recientes(DATOS)
  assert.equal(pieza.mini, '/api/piezas/editor/edicion-mini/e2.jpg?v=1')
  assert.equal(pieza.detalle, '1080 × 1350 · 2 páginas')
  assert.equal(recientes(DATOS, 'pieza')[1].mini, undefined)   // sin miniatura todavía
})

test('el filtro deja solo un tipo', () => {
  assert.deepEqual(recientes(DATOS, 'foto').map((r) => r.nombre), ['retrato'])
})

test('cada cosa se abre en su editor', () => {
  assert.equal(rutaDe('pieza', 'e1795-7'), '/prensa?edicion=e1795-7')
  assert.equal(rutaDe('foto', 'mi foto'), '/prensa?vista=foto&proyecto=mi%20foto')
  assert.equal(rutaDe('medio', 'marco'), '/prensa?vista=media&proyecto=marco')
  assert.equal(rutaDe('video', 'video-x'), '/prensa?vista=video&proyecto=video-x')
})

test('el nombre de un proyecto se lee sin guiones ni el prefijo de video', () => {
  assert.equal(nombreProyecto('video-entrevista-alcalde', 'video'), 'entrevista alcalde')
  assert.equal(nombreProyecto('marco_plaza', 'medio'), 'marco plaza')
})
