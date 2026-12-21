// Compartir desde otra aplicación: qué llegó y a dónde puede ir (src/compartido.ts).
import test from 'node:test'
import assert from 'node:assert/strict'
import { claseDe, cuantos, destinosPara, enlaceDe, restante, tamanoLegible, textoSinEnlace, tituloSugerido } from '../src/compartido.ts'

const archivo = (nombre: string, tipo = '') => ({ nombre, tipo, tamano: 10, contenido: new Blob(['x']) })
const envio = (cambios: Partial<{ titulo: string; texto: string; url: string; archivos: ReturnType<typeof archivo>[] }> = {}) =>
  ({ titulo: '', texto: '', url: '', archivos: [], ...cambios })

test('la clase sale del tipo y, si Android no lo dice, de la extensión', () => {
  assert.equal(claseDe('IMG_1.jpg', 'image/jpeg'), 'imagen')
  assert.equal(claseDe('VID.mp4', 'video/mp4'), 'video')
  assert.equal(claseDe('oficio.pdf', 'application/octet-stream'), 'pdf')
  assert.equal(claseDe('Informe.DOCX', ''), 'word')
  assert.equal(claseDe('foto.HEIC', ''), 'imagen')
  assert.equal(claseDe('nota.txt', 'text/plain'), 'otro')
})

test('el enlace viene en url o dentro del texto, sin el signo final', () => {
  assert.equal(enlaceDe({ url: 'https://a.pe/x', texto: '' }), 'https://a.pe/x')
  assert.equal(enlaceDe({ url: '', texto: 'Miren esto: https://elperuano.pe/nota/123.' }), 'https://elperuano.pe/nota/123')
  assert.equal(enlaceDe({ url: 'no es enlace', texto: 'nada' }), '')
  assert.equal(textoSinEnlace({ url: '', texto: 'Ley nueva https://a.pe/ley' }), 'Ley nueva')
  assert.equal(textoSinEnlace({ url: '', texto: 'Revisar la nota https://a.pe/nota.' }), 'Revisar la nota.')
})

test('el título sugerido: el compartido, la primera oración o el enlace', () => {
  assert.equal(tituloSugerido({ titulo: 'Nota de prensa', texto: 'x', url: '' }), 'Nota de prensa')
  assert.equal(tituloSugerido({ titulo: '', texto: 'Revisar el dictamen. Y luego llamar.', url: '' }), 'Revisar el dictamen.')
  assert.equal(tituloSugerido({ titulo: '', texto: '', url: 'https://a.pe' }), 'https://a.pe')
  assert.equal(tituloSugerido({ titulo: 'a'.repeat(200), texto: '', url: '' }, 10).length, 10)
})

test('cuántos, en palabras', () => {
  assert.equal(cuantos([archivo('a.jpg'), archivo('b.jpg'), archivo('c.mp4')]), '2 fotos y 1 video')
  assert.equal(cuantos([archivo('a.pdf'), archivo('b.docx'), archivo('c.jpg')]), '1 foto, 1 PDF y 1 Word')
  assert.equal(cuantos([]), '')
})

test('fotos y videos van primero a la Mediateca', () => {
  const d = destinosPara(envio({ archivos: [archivo('a.jpg'), archivo('b.mp4')] }))
  assert.deepEqual(d.map((x) => x.id), ['mediateca'])
  assert.equal(d[0].lleva, '1 foto y 1 video')
})

test('un PDF o un Word va a la Mesa de Partes (Documentos, pendiente)', () => {
  assert.deepEqual(destinosPara(envio({ archivos: [archivo('oficio.pdf')] })).map((x) => x.id), ['recibidos'])
  assert.deepEqual(destinosPara(envio({ archivos: [archivo('nota.txt', 'text/plain')] })).map((x) => x.id), [])
})

test('un enlace o un texto va a una tarea (Yachay, pendiente)', () => {
  assert.deepEqual(destinosPara(envio({ texto: 'Lean https://a.pe/x' })).map((x) => x.id), ['tarea'])
  assert.deepEqual(destinosPara(envio({ texto: 'Llamar al alcalde' })).map((x) => x.id), ['tarea'])
  assert.deepEqual(destinosPara(envio()).map((x) => x.id), [])
})

test('un envío mezclado ofrece cada destino con solo lo suyo, y lo entregado sale', () => {
  const e = envio({ archivos: [archivo('a.jpg'), archivo('o.pdf')], texto: 'https://a.pe' })
  const d = destinosPara(e)
  assert.deepEqual(d.map((x) => x.id), ['mediateca', 'recibidos', 'tarea'])
  assert.equal(d.find((x) => x.id === 'mediateca')!.lleva, '1 foto')
  assert.equal(d.find((x) => x.id === 'recibidos')!.lleva, '1 PDF')
  const sinFotos = restante(e, 'mediateca')
  assert.deepEqual(sinFotos.archivos.map((a) => a.nombre), ['o.pdf'])
  assert.deepEqual(destinosPara(restante(sinFotos, 'recibidos')).map((x) => x.id), ['tarea'])
  assert.deepEqual(destinosPara(restante(restante(sinFotos, 'recibidos'), 'tarea')).map((x) => x.id), [])
})

test('solo los módulos que la cuenta ve', () => {
  const d = destinosPara(envio({ archivos: [archivo('o.pdf')], texto: 'ver' }), (m) => m !== 'recibidos')
  assert.deepEqual(d.map((x) => x.id), ['tarea'])
})

test('el tamaño legible', () => {
  assert.equal(tamanoLegible(500), '500 B')
  assert.equal(tamanoLegible(860 * 1024), '860 kB')
  assert.equal(tamanoLegible(12.44 * 1024 * 1024), '12,4 MB')
})
