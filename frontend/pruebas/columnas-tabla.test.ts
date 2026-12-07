// Pruebas de las columnas de la tabla en Markdown del directorio (2026-10-28). Correr desde frontend/:
//   node --test pruebas/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { COLUMNAS, deModelo, leerGuardadas, lugarComun, mover, paraEnviar, tituloDeGrupo } from '../src/componentes/directorio/columnasTabla.ts'

test('un modelo pone sus columnas primero y deja el resto apagado', () => {
  const g = deModelo('Gremios')
  assert.equal(g.length, COLUMNAS.length)
  assert.deepEqual(g.filter((c) => c.activa).map((c) => c.clave), ['numero', 'institucion', 'organizacion', 'nombre', 'cargo', 'lugar', 'telefono'])
  assert.equal(g[2].rotulo, 'Gremio o sindicato')
  assert.ok(g[1].siglas && !g[2].siglas)
  assert.deepEqual(deModelo('no existe').filter((c) => c.activa).map((c) => c.clave), ['numero', 'nombre', 'cargo', 'telefono'])
})

test('mover y lo que viaja al servidor', () => {
  const g = deModelo('Básica')
  assert.deepEqual(mover(g, 1, -1).slice(0, 2).map((c) => c.clave), ['nombre', 'numero'])
  assert.equal(mover(g, 0, -1), g)
  const enviar = paraEnviar(mover(deModelo('Gremios'), 0, 1))
  assert.deepEqual(enviar.slice(0, 3), [
    { clave: 'institucion', rotulo: '', siglas: true }, { clave: 'numero', rotulo: '', siglas: false },
    { clave: 'organizacion', rotulo: 'Gremio o sindicato', siglas: false },
  ])
  // Las siglas solo en la institución y la organización.
  assert.equal(paraEnviar([{ clave: 'nombre', rotulo: 'Nombre', siglas: true, activa: true }])[0].siglas, false)
})

test('lo guardado en el navegador, con vuelta al modelo si falta o está roto', () => {
  const g = mover(deModelo('Completa'), 3, 1)
  assert.deepEqual(leerGuardadas(JSON.stringify(g)), g)
  assert.deepEqual(leerGuardadas(null), deModelo('Gremios'))
  assert.deepEqual(leerGuardadas('{roto'), deModelo('Gremios'))
  assert.deepEqual(leerGuardadas(JSON.stringify(g.slice(1))), deModelo('Gremios'))
})

test('el nivel del lugar que ya dice el título', () => {
  assert.equal(lugarComun(undefined), '')
  assert.equal(lugarComun(1), 'provincia')
})

test('el título de cada grupo por institución u organización', () => {
  const info = (id: number | null) => (id === 7 ? { nombre: 'Municipalidad Distrital de San Juan Bautista', siglas: 'MDSJB' } : id === 8 ? 'Sin siglas' : null)
  const c = (institucion_id: number | null, organizacion = '', organizacion_siglas = '') =>
    ({ id: 1, nombre: 'Cina', cargo: '', institucion_id, organizacion, organizacion_siglas, activo: true }) as never
  const g = (contacto: never, titulo = 'MDSJB') => ({ clave: 'x', titulo, contactos: [contacto] })
  assert.equal(tituloDeGrupo(g(c(7)), 'institucion', 'nombre_siglas', info), 'Municipalidad Distrital de San Juan Bautista (MDSJB)')
  assert.equal(tituloDeGrupo(g(c(7)), 'institucion', 'nombre', info), 'Municipalidad Distrital de San Juan Bautista')
  assert.equal(tituloDeGrupo(g(c(8), 'Sin siglas'), 'institucion', 'siglas', info), 'Sin siglas')
  assert.equal(tituloDeGrupo(g(c(7)), 'institucion', 'lista', info), 'MDSJB')
  // Por organización, las siglas escritas en el contacto; sin organización, las de su institución.
  assert.equal(tituloDeGrupo(g(c(7, 'Sindicato de Obreros', 'SO-MDSJB'), 'Sindicato de Obreros'), 'organizacion', 'nombre_siglas', info), 'Sindicato de Obreros (SO-MDSJB)')
  assert.equal(tituloDeGrupo(g(c(7), 'Municipalidad Distrital de San Juan Bautista'), 'organizacion', 'siglas', info), 'MDSJB')
  // Otro modo, o sin nada que decir, queda como estaba.
  assert.equal(tituloDeGrupo(g(c(7), 'Ayacucho'), 'departamento', 'nombre_siglas', info), 'Ayacucho')
  assert.equal(tituloDeGrupo(g(c(null), 'Sin institución'), 'institucion', 'nombre_siglas', info), 'Sin institución')
})
