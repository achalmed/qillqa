// Pruebas del historial de trato de un contacto (2026-12-13). Correr desde frontend/:
//   node --test pruebas/historial.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fechaEnPalabras, mesEnPalabras, unirHistorial } from '../src/componentes/directorio/historial.ts'
import { contarDatos, cumpleDato, type ContactoLista } from '../src/componentes/directorio/contactos.ts'

const doc = (id: number, fecha: string, extra = {}) => ({ id, numero: `OF-${id}`, fecha, asunto: 'Asunto', estado: 'enviado', ...extra })
const visita = (id: number, fecha: string) => ({ id, fecha, motivo: 'Pedido', donde: 'Despacho', registro: 'Ana', registrado_por: 3 })

test('el historial une enviados, recibidos y visitas sin perder ninguno, lo más reciente primero', () => {
  const h = unirHistorial([doc(1, '2026-11-02'), doc(2, '2026-12-01', { rol: 'copia' })], [doc(7, '2026-11-20')], [visita(4, '2026-12-01'), visita(5, '2025-03-09')])
  assert.deepEqual(h.map((x) => x.clave), ['e2', 'v4', 'r7', 'e1', 'v5'])
  assert.equal(h.length, 5)
  assert.equal(h[0].ruta, '/documentos/2')
  assert.match(h[0].detalle, /con copia/)
  assert.equal(h[2].ruta, '/recibidos?ver=7')
  assert.equal(h[1].ruta, '')
  assert.equal(h[1].visitaId, 4)
})

test('un hecho sin fecha va al final y no rompe el orden', () => {
  const h = unirHistorial([doc(1, ''), doc(2, '2026-01-05')], [], [])
  assert.deepEqual(h.map((x) => x.clave), ['e2', 'e1'])
})

test('la fecha en palabras', () => {
  const hoy = '2026-12-13'
  assert.equal(fechaEnPalabras('2026-12-13', hoy), 'Hoy')
  assert.equal(fechaEnPalabras('2026-12-12T10:00:00', hoy), 'Ayer')
  assert.equal(fechaEnPalabras('2026-12-09', hoy), 'Hace 4 días')
  assert.equal(fechaEnPalabras('2026-11-02', hoy), '2 de noviembre')
  assert.equal(fechaEnPalabras('2025-09-30', hoy), '30 de setiembre de 2025')
  assert.equal(fechaEnPalabras('', hoy), 'Sin fecha')
  assert.equal(mesEnPalabras('2026-12-01'), 'Diciembre de 2026')
})

test('las cifras de la lista cuentan lo mismo que filtran', () => {
  const c = (id: number, extra: Partial<ContactoLista> = {}): ContactoLista => ({
    id, nombre: `P${id}`, cargo: '', institucion_id: null, celular: '', telefono: '', email: '', email_alterno: '', activo: true, ...extra,
  })
  const lista = [c(1, { celular: '987654321', institucion_id: 4 }), c(2, { email_alterno: 'a@b.pe', organizacion: 'Gremio' }), c(3, { telefono: '066 123456' }), c(4, { celular2: ' 912345678 ' }), c(5)]
  const n = contarDatos(lista)
  assert.deepEqual(n, { celular: 2, correo: 1, sin_contacto: 1, sin_institucion: 3 })
  for (const d of ['celular', 'correo', 'sin_contacto', 'sin_institucion'] as const) assert.equal(lista.filter((x) => cumpleDato(x, d)).length, n[d])
})

test('un enviado dice en qué va y por dónde salió; sin ese dato, el estado sigue al final del detalle', async () => {
  const { estadoDeEnviado, unirHistorial } = await import('../src/componentes/directorio/historial.ts')
  const base = { id: 7, numero: 'OF-7', fecha: '2026-12-11', asunto: 'Pide reunión', estado: 'ENVIADO' }
  const sit = (clave: string, texto: string) => ({ clave, texto, ayuda: '' })
  assert.equal(estadoDeEnviado(base), undefined)
  assert.equal(estadoDeEnviado({ ...base, situacion: sit('firmado', 'Firmado') })!.texto, 'Firmado · falta enviarlo')
  assert.equal(estadoDeEnviado({ ...base, situacion: sit('enviado', 'Enviado'), medios: ['whatsapp'] })!.texto, 'Enviado por WhatsApp · sin respuesta')
  const r = estadoDeEnviado({ ...base, situacion: sit('recibido', 'Recibido'), medios: ['mesa_partes', 'correo', 'whatsapp'], respondido: true })!
  assert.equal(r.texto, 'Enviado por mesa de partes, por correo y por WhatsApp · con cargo · respondido')
  assert.equal(r.clave, 'completo')
  assert.equal(estadoDeEnviado({ ...base, situacion: sit('borrador', 'Borrador'), respondido: true })!.texto, 'Borrador · aún no sale')
  const [con] = unirHistorial([{ ...base, situacion: sit('enviado', 'Enviado') }], [], [], () => 'Enviado')
  assert.equal(con.detalle, 'Pide reunión')
  assert.equal(con.estado!.texto, 'Enviado · sin respuesta')
  const [sin] = unirHistorial([base], [], [], () => 'Enviado')
  assert.equal(sin.detalle, 'Pide reunión · Enviado')
  assert.equal(sin.estado, undefined)
})

test('la jerarquía ordena por cargo dentro del grupo y vale en femenino', async () => {
  const { rangoDeCargo, ordenarPorJerarquia, conJerarquia } = await import('../src/componentes/directorio/contactos.ts')
  assert.ok(rangoDeCargo('Gerenta General (e)') < rangoDeCargo('Gerente Comercial'))
  assert.ok(rangoDeCargo('Gerente Comercial') < rangoDeCargo('Jefa de la Oficina de Integridad'))
  assert.equal(rangoDeCargo('Sub Gerente de Obras'), rangoDeCargo('Subgerente de Obras'))
  assert.ok(rangoDeCargo('Alcaldesa') < rangoDeCargo('Trabajadora'))
  assert.equal(rangoDeCargo(''), 90)
  const gente = [{ nombre: 'Ana', cargo: 'Trabajadora' }, { nombre: 'Beto', cargo: 'Gerente General' }, { nombre: 'Caro', cargo: 'Gerente Comercial' }, { nombre: 'Dani', cargo: 'Gerente de Ingeniería' }]
  assert.deepEqual(ordenarPorJerarquia(gente).map((x) => x.nombre), ['Beto', 'Caro', 'Dani', 'Ana'])
  const grupos = [{ clave: 'a', titulo: 'A', contactos: gente }, { clave: 'b', titulo: 'B', contactos: gente }]
  const r = conJerarquia(grupos, (k) => k === 'b')
  assert.equal(r[0].contactos[0].nombre, 'Ana')
  assert.equal(r[1].contactos[0].nombre, 'Beto')
})

test('el correo repetido de la entidad y de la persona sale una sola vez', async () => {
  const { sinRepetir } = await import('../src/componentes/directorio/contactos.ts')
  assert.deepEqual(sinRepetir(['a@x.pe', '(066) 313848', 'A@X.pe ', '966555444', null, '966 555 444', '']), ['a@x.pe', '(066) 313848', '966555444'])
})

test('el indicador de la lista dice cuántos, si respondieron y por dónde salieron', async () => {
  const { rotuloDeTrato } = await import('../src/componentes/directorio/historial.ts')
  assert.equal(rotuloDeTrato({ n: 2, por_enviar: 1, enviados: 1, respondidos: 1, medios: ['mesa_partes'], recibidos: 0 }),
    '2 documentos para este contacto: 1 respondido, 1 por enviar · enviado por mesa de partes')
  assert.equal(rotuloDeTrato({ n: 0, por_enviar: 0, enviados: 0, respondidos: 0, medios: [], recibidos: 3 }), '3 documentos recibidos de este contacto')
  assert.equal(rotuloDeTrato({ n: 1, por_enviar: 0, enviados: 1, respondidos: 0, medios: ['whatsapp', 'correo'], recibidos: 1 }),
    '1 documento para este contacto: 1 sin respuesta · enviado por WhatsApp y correo · 1 documento recibido de este contacto')
})

test('el visor de un documento del historial abre por el firmado y agrupa sus archivos', async () => {
  const { archivosDeDocumento } = await import('../src/componentes/directorio/VistazoDocumento.tsx').catch(() => ({ archivosDeDocumento: null as never }))
  if (!archivosDeDocumento) return   // sin cargador de TSX en esta corrida
  const lista = archivosDeDocumento(9, 'Oficio 1', [
    { id: 1, nombre: 'cargo.pdf', categoria: 'recepcion', etiqueta: 'Mesa de partes' }, { id: 2, nombre: 'datos.xlsx', categoria: '', etiqueta: '' },
    { id: 3, nombre: 'FIRM-oficio.pdf', categoria: 'firmado', etiqueta: '' }, { id: 4, nombre: 'anexo.png', categoria: '', etiqueta: 'Anexo 1' },
  ], async (r) => r, () => undefined)
  assert.deepEqual(lista.map((x) => [x.clave, x.grupo]), [['a:3', 'Firmado'], ['doc', 'Documento'], ['a:1', 'Cargos de recepción'], ['a:4', 'Adjuntos']])
})
