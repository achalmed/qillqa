// Pruebas de la vista dividida (2026-12-11, src/division.ts). Correr desde frontend/:  node --test pruebas/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  elegirEnFoco, intercambiarJuntos, moverCorteJunto, parALaVista, verJuntos,
  MAX_PANELES, alCargar, anadirPanel, anotarRuta, cambiarDisposicion, cerrarPanel, dividir, igualar, moverSeparador,
  normalizar, panelRelacionado, permutar, rotulo, rutaDeSalida, rutaDivisible, trazado,
  TIPO_RUTA, forma, intercambiar, maximizar, moverPanel, ponerGrande, origenDelArrastre, panelDeAlLado, rutaInterna, seDesvia, tipoOrigen,
} from '../src/division.ts'

test('dividir: la pantalla actual va al primer panel y los demás abren el Inicio', () => {
  const d = dividir('/documentos?ver=mios', 'columnas')
  assert.deepEqual(d.paneles, [{ id: 1, ruta: '/documentos?ver=mios' }, { id: 2, ruta: '/' }])
  assert.equal(d.activo, 1)
  assert.equal(dividir('/chat', 'cuadricula', 9).paneles.length, MAX_PANELES)
  assert.equal(dividir('/login', 'filas').paneles[0].ruta, '/')
})

test('el ingreso y lo público nunca van en un panel', () => {
  for (const r of ['/login', '/clave', '/bienvenida', '/mesa-de-partes', '/mesa-de-partes/seguimiento', '/login?volver=1']) assert.equal(rutaDivisible(r), false, r)
  for (const r of ['/', '/documentos', '/claves-publicas', '/chat?c=3']) assert.equal(rutaDivisible(r), true, r)
})

test('añadir hasta cuatro; cerrar deja a los demás como estaban y con dos acaba la división', () => {
  let d = dividir('/a', 'columnas')
  d = anadirPanel(anadirPanel(d, '/b'))
  assert.deepEqual(d.paneles.map((p) => p.id), [1, 2, 3, 4])
  assert.equal(d.activo, 4)
  assert.equal(anadirPanel(d), d)
  const sin2 = cerrarPanel(d, 2)!
  assert.deepEqual(sin2.paneles.map((p) => p.id), [1, 3, 4])
  assert.equal(sin2.partes.length, 3)
  // Un id nuevo nunca repite el de un panel vivo (es la clave del iframe).
  assert.equal(anadirPanel(sin2).paneles.at(-1)!.id, 5)
  // Cerrar el activo pasa el foco a su vecino.
  assert.equal(cerrarPanel(d, 4)!.activo, 3)
  assert.equal(cerrarPanel(dividir('/a', 'filas'), 1), null)
})

test('la ruta de salida es la del panel activo, y una ruta del ingreso no se anota', () => {
  let d = anotarRuta(dividir('/a', 'columnas'), 2, '/chat')
  assert.equal(rutaDeSalida(d), '/a')
  d = { ...d, activo: 2 }
  assert.equal(rutaDeSalida(d), '/chat')
  assert.equal(anotarRuta(d, 2, '/login'), d)
  assert.equal(anotarRuta(d, 2, '/chat'), d)
})

test('al cargar con otra dirección (un enlace), esa página va al panel activo', () => {
  const d = { ...anotarRuta(dividir('/a', 'columnas'), 2, '/chat'), activo: 2, afuera: '/chat' }
  assert.equal(alCargar(d, '/chat'), d)
  const n = alCargar(d, '/documentos/12')
  assert.deepEqual(n.paneles.map((p) => p.ruta), ['/a', '/documentos/12'])
  assert.equal(n.afuera, '/documentos/12')
  assert.equal(alCargar(d, '/login'), d)
  // La raíz no es un enlace: tras el ingreso, o al abrir el sitio, la vista sigue como se dejó.
  assert.equal(alCargar(d, '/'), d)
})

test('trazado: columnas, filas y cuadrícula de tres y de cuatro', () => {
  const c = trazado(dividir('/', 'columnas', 3))
  assert.equal(c.columnas, 'minmax(0, 1fr) 6px minmax(0, 1fr) 6px minmax(0, 1fr)')
  assert.deepEqual(c.paneles.map((p) => p.columna), ['1', '3', '5'])
  assert.deepEqual(c.separadores.map((s) => [s.columna, s.eje, s.indice]), [['2', 'x', 0], ['4', 'x', 1]])
  const f = trazado(dividir('/', 'filas'))
  assert.deepEqual(f.paneles.map((p) => p.fila), ['1', '3'])
  assert.equal(f.separadores[0].eje, 'y')
  const tres = trazado(dividir('/', 'cuadricula', 3))
  assert.deepEqual(tres.paneles[0], { columna: '1', fila: '1 / -1' })
  assert.equal(tres.separadores.length, 2)
  const cuatro = trazado(dividir('/', 'cuadricula', 4))
  // Cada fila de la cuadrícula reparte su ancho por su cuenta: dos paneles por fila, pegados a cada borde.
  assert.deepEqual(cuatro.paneles.map((p) => [p.fila, p.al]), [['1', 'start'], ['1', 'end'], ['3', 'start'], ['3', 'end']])
  assert.equal(cuatro.paneles[0].ancho, 'calc(50% - 3px)')
  assert.deepEqual(cuatro.separadores.map((s) => [s.fila, s.eje, s.indice]), [['1', 'x', 0], ['3', 'x', 1], ['2', 'y', 0]])
  // Cuadrícula con dos paneles (tras cerrar): lado a lado, con el corte vertical.
  const dos = trazado(cerrarPanel(dividir('/', 'cuadricula', 3), 3)!)
  assert.deepEqual(dos.paneles.map((p) => p.columna), ['1', '3'])
})

test('mover un separador: solo entre vecinos, sin bajar del mínimo; igualar lo deshace', () => {
  const d = dividir('/', 'columnas', 3)
  const m = moverSeparador(d, 'x', 0, 0.5)
  assert.ok(Math.abs(m.partes[0] - 1.5) < 1e-9 && Math.abs(m.partes[1] - 0.5) < 1e-9)
  assert.equal(m.partes[2], 1)
  const tope = moverSeparador(d, 'x', 0, 0.99)
  assert.ok(tope.partes[1] >= 3 * 0.15 - 1e-9)
  assert.ok(Math.abs(tope.partes[0] + tope.partes[1] - 2) < 1e-9)
  assert.deepEqual(igualar(tope).partes, [1, 1, 1])
  const q = moverSeparador(dividir('/', 'cuadricula', 4), 'y', 0, 0.02)
  assert.equal(q.corte.y, 0.15)
  assert.equal(q.corte.x, 0.5)
  // Cuadrícula: el corte vertical de abajo no mueve el de arriba, ni al revés; con Mayús vuelven a ir parejos.
  const c4 = dividir('/', 'cuadricula', 4)
  const abajo = moverSeparador(c4, 'x', 1, 0.3)
  assert.deepEqual(abajo.corte, { x: 0.5, y: 0.5, x2: 0.3 })
  assert.equal(trazado(abajo).paneles[0].ancho, 'calc(50% - 3px)')
  assert.equal(trazado(abajo).paneles[2].ancho, 'calc(30% - 3px)')
  const arriba = moverSeparador(c4, 'x', 0, 0.7)
  assert.deepEqual(arriba.corte, { x: 0.7, y: 0.5, x2: 0.5 })
  assert.deepEqual(moverSeparador(abajo, 'x', 0, 0.6, true).corte, { x: 0.6, y: 0.5 })
  assert.deepEqual(igualar(abajo).corte, { x: 0.5, y: 0.5 })
  assert.equal(normalizar({ ...abajo, corte: { x: 0.5, y: 0.5, x2: 0.01 } })!.corte.x2, 0.15)
  assert.equal(cambiarDisposicion(d, 'filas').disposicion, 'filas')
})

test('normalizar: lo guardado roto no rompe el arranque', () => {
  assert.equal(normalizar(null), null)
  assert.equal(normalizar({ paneles: [{ id: 1, ruta: '/a' }] }), null)
  const n = normalizar({ disposicion: 'diagonal', paneles: [{ id: 1, ruta: '/a' }, { id: 1, ruta: '/dup' }, { id: 2, ruta: '/login' }, { id: 3, ruta: 'https://otro.sitio' }], partes: [2, -1], corte: { x: 9 }, activo: 77 })!
  assert.equal(n.disposicion, 'columnas')
  assert.deepEqual(n.paneles, [{ id: 1, ruta: '/a' }, { id: 2, ruta: '/' }, { id: 3, ruta: '/' }])
  assert.deepEqual(n.partes, [2, 1, 1])
  assert.deepEqual(n.corte, { x: 0.85, y: 0.5 })
  assert.equal(n.activo, 1)
  const d = anadirPanel(dividir('/x', 'cuadricula', 3))
  assert.deepEqual(normalizar(JSON.parse(JSON.stringify(d))), d)
})

test('rótulo de un panel: sin la cola de la aplicación ni la marca de prueba', () => {
  assert.equal(rotulo('Bandeja · Gestión documental · Qillqa', 'Qillqa'), 'Bandeja · Gestión documental')
  assert.equal(rotulo('PRUEBA · Chat · Qillqa', 'Qillqa'), 'Chat')
  assert.equal(rotulo('Qillqa', 'Qillqa'), 'Inicio')
  assert.equal(rotulo('', 'Qillqa'), 'Inicio')
})

// --- entre paneles (2026-12-11, src/entrePaneles.ts) ---

test('intercambiar: cambian de lugar los paneles, no los tamaños, y los iframes conservan su id', () => {
  const d = { ...dividir('/documentos', 'columnas', 3), partes: [1, 2, 3] }
  const x = intercambiar(d, 'x', 1)
  assert.deepEqual(x.paneles.map((p) => p.id), [1, 3, 2])
  assert.deepEqual(x.partes, [1, 2, 3])
  assert.equal(x.paneles[0].ruta, '/documentos')
  // Cuadrícula de cuatro: el corte vertical cambia las columnas; el horizontal, las filas.
  const c = dividir('/', 'cuadricula', 4)
  assert.deepEqual(intercambiar(c, 'x', 0).paneles.map((p) => p.id), [2, 1, 3, 4])
  assert.deepEqual(intercambiar(c, 'x', 1).paneles.map((p) => p.id), [1, 2, 4, 3])
  assert.deepEqual(intercambiar(c, 'y', 0).paneles.map((p) => p.id), [3, 2, 1, 4])
  assert.deepEqual(intercambiar(c, 'y', 1).paneles.map((p) => p.id), [1, 4, 3, 2])
  assert.deepEqual(trazado(c).separadores[2].cambios, [{ indice: 0, en: '25%' }, { indice: 1, en: '75%' }])
  // De tres (el primero grande a la izquierda): el vertical lo pasa a la derecha; el horizontal cambia los de la tira.
  const t = dividir('/', 'cuadricula', 3)
  assert.equal(forma(t), 'izquierda')
  assert.equal(intercambiar(t, 'x', 0).disposicion, 'derecha')
  assert.deepEqual(intercambiar(t, 'x', 0).paneles.map((p) => p.id), [1, 2, 3])
  assert.deepEqual(intercambiar(t, 'y', 1).paneles.map((p) => p.id), [1, 3, 2])
  // Dos veces, como estaba.
  assert.deepEqual(intercambiar(intercambiar(c, 'x', 0), 'x', 0), c)
})

test('abrir al lado: va al panel con el que se trabajaba antes; si no, al siguiente', () => {
  const d = dividir('/', 'columnas', 3)
  assert.equal(panelDeAlLado(d, 1), 2)
  assert.equal(panelDeAlLado(d, 3), 1)
  assert.equal(panelDeAlLado(d, 1, 3), 3)
  assert.equal(panelDeAlLado(d, 1, 1), 2)
  assert.equal(panelDeAlLado(d, 1, 9), 2)
})

test('dividir con una pantalla al lado, y «enlazados» se recuerda', () => {
  const d = dividir('/documentos', 'columnas', 2, '/documentos/623')
  assert.deepEqual(d.paneles.map((p) => p.ruta), ['/documentos', '/documentos/623'])
  assert.equal(dividir('/', 'columnas', 2, '/login').paneles[1].ruta, '/')
  assert.equal(normalizar({ ...d, enlazados: true })?.enlazados, true)
  assert.equal(normalizar({ ...d, enlazados: 'sí' })?.enlazados, undefined)
})

test('una ruta interna es del mismo sitio y es una pantalla; lo demás no viaja entre paneles', () => {
  const o = 'https://qillqa.example'
  assert.equal(rutaInterna('/documentos/623?x=1#cuerpo', o), '/documentos/623?x=1#cuerpo')
  assert.equal(rutaInterna('https://qillqa.example/tareas', o), '/tareas')
  assert.equal(rutaInterna('https://otro.example/tareas', o), null)
  assert.equal(rutaInterna('//otro.example/tareas', o), null)
  assert.equal(rutaInterna('javascript:alert(1)', o), null)
  assert.equal(rutaInterna('/api/documentos/1/pdf', o), null)
  assert.equal(rutaInterna('/login', o), null)
  assert.equal(rutaInterna('', o), '/')
})

test('de qué panel sale un arrastre se lee de sus tipos, sin soltar', () => {
  assert.equal(origenDelArrastre([TIPO_RUTA, tipoOrigen(3), 'text/plain']), 3)
  assert.equal(origenDelArrastre([TIPO_RUTA, tipoOrigen(0)]), 0)
  assert.equal(origenDelArrastre(['text/uri-list']), null)
  assert.equal(origenDelArrastre([TIPO_RUTA]), null)
})

test('enlazados: se abre al lado lo que baja de la lista al detalle; con Alt, cualquier otra pantalla', () => {
  assert.equal(seDesvia('enlace', '/tareas', '/tareas/12'), true)
  assert.equal(seDesvia('enlace', '/inteligencia/normas/', '/inteligencia/normas/55?vista=texto'), true)
  assert.equal(seDesvia('enlace', '/tareas', '/agenda'), false)
  assert.equal(seDesvia('enlace', '/tareas/12', '/tareas'), false)
  assert.equal(seDesvia('enlace', '/tareas', '/tareas-viejas/1'), false)
  assert.equal(seDesvia('enlace', '/', '/documentos'), false)
  assert.equal(seDesvia('enlace', '/tareas', '/tareas?estado=hecha'), false)
  assert.equal(seDesvia('alt', '/tareas', '/agenda'), true)
  assert.equal(seDesvia('alt', '/', '/documentos'), true)
  assert.equal(seDesvia('alt', '/tareas', '/tareas#arriba'), false)
})

test('mixtas: el primero grande a un lado y los demás en tira', () => {
  // Arriba: el 1 a lo ancho; el 2 y el 3, lado a lado debajo.
  const a = trazado(dividir('/', 'arriba', 3))
  assert.deepEqual(a.paneles, [{ columna: '1 / -1', fila: '1' }, { columna: '1', fila: '3' }, { columna: '3', fila: '3' }])
  assert.deepEqual(a.separadores, [{ columna: '1 / -1', fila: '2', eje: 'y', indice: 0 }, { columna: '2', fila: '3', eje: 'x', indice: 1 }])
  // Derecha, con cuatro: el 1 a todo el alto en la tercera pista; los otros tres, apilados en la primera.
  const d = trazado(dividir('/', 'derecha', 4))
  assert.deepEqual(d.paneles, [{ columna: '3', fila: '1 / -1' }, { columna: '1', fila: '1' }, { columna: '1', fila: '3' }, { columna: '1', fila: '5' }])
  assert.deepEqual(d.separadores.map((s) => [s.eje, s.indice]), [['x', 0], ['y', 1], ['y', 2]])
  // Con dos, una mixta es lado a lado (o una sobre otra).
  assert.deepEqual(trazado(dividir('/', 'abajo', 2)).paneles, [{ columna: '1 / -1', fila: '3' }, { columna: '1', fila: '1' }])
  // El separador del grande mueve el corte; los de la tira, solo a sus dos vecinos.
  const m = dividir('/', 'arriba', 3)
  assert.equal(moverSeparador(m, 'y', 0, 0.3).corte.y, 0.3)
  assert.deepEqual(moverSeparador(m, 'x', 1, 0.25).partes, [1, 0.5, 1.5])
})

test('un panel grande de un toque, mover y maximizar', () => {
  const d = dividir('/a', 'columnas', 3)
  const g = ponerGrande(d, 3, 'arriba')
  assert.equal(g.disposicion, 'arriba')
  assert.deepEqual(g.paneles.map((p) => p.id), [3, 1, 2])
  assert.equal(g.activo, 3)
  assert.deepEqual(moverPanel(d, 1, 2).paneles.map((p) => p.id), [2, 3, 1])
  assert.equal(moverPanel(d, 1, 0), d)
  const m = maximizar(d, 2)
  assert.equal(m.maximizado, 2)
  assert.equal(m.activo, 2)
  assert.equal(normalizar(m)!.maximizado, 2)
  assert.equal(maximizar(m, null).maximizado, undefined)
  // Cerrar el que ocupaba todo deja a otro en su lugar; otra disposición o un panel más los devuelve a todos.
  assert.equal(cerrarPanel(m, 2)!.maximizado, cerrarPanel(m, 2)!.activo)
  assert.equal(cambiarDisposicion(m, 'filas').maximizado, undefined)
  assert.equal(anadirPanel(m).maximizado, undefined)
  assert.equal(normalizar({ ...m, maximizado: 99 })!.maximizado, undefined)
})

test('dos paneles juntos: un segundo split dentro de la división', () => {
  const d = dividir('/a', 'cuadricula', 4)
  const par = verJuntos(d, 2, 4)
  assert.deepEqual([par.maximizado, par.junto, par.activo], [2, 4, 2])
  assert.deepEqual(parALaVista(par)!.paneles.map((p) => p.id), [2, 4])
  assert.equal(trazado(parALaVista(par)!).separadores.length, 1)
  // Con dos paneles en total no hay a quién apartar; consigo mismo, tampoco.
  assert.equal(verJuntos(dividir('/a', 'columnas', 2), 1, 2).maximizado, undefined)
  assert.equal(verJuntos(d, 2, 2).maximizado, undefined)
  // Elegir otro por su nombre cambia al compañero del activo; elegir uno del par solo lo activa.
  assert.deepEqual([elegirEnFoco(par, 1).maximizado, elegirEnFoco(par, 1).junto], [2, 1])
  assert.equal(elegirEnFoco(par, 4).activo, 4)
  assert.deepEqual([elegirEnFoco({ ...par, activo: 4 }, 3).maximizado, elegirEnFoco({ ...par, activo: 4 }, 3).junto], [3, 4])
  // Con uno maximizado: elegir otro lo reemplaza; con Mayús, se pone a su lado.
  const uno = maximizar(d, 1)
  assert.deepEqual([elegirEnFoco(uno, 3).maximizado, elegirEnFoco(uno, 3).junto], [3, undefined])
  assert.deepEqual([elegirEnFoco(uno, 3, true).maximizado, elegirEnFoco(uno, 3, true).junto], [1, 3])
  // La línea entre los dos, el cambio de lado y lo que deshace el foco.
  assert.equal(moverCorteJunto(par, 0.01).corteJunto, 0.15)
  const vuelta = intercambiarJuntos(moverCorteJunto(par, 0.3))
  assert.deepEqual([vuelta.maximizado, vuelta.junto, vuelta.corteJunto], [4, 2, 0.7])
  assert.equal(maximizar(par, null).junto, undefined)
  assert.equal(cambiarDisposicion(par, 'filas').junto, undefined)
  // Cerrar uno del par deja al otro solo; cerrar uno de detrás no toca el par.
  const sinDos = cerrarPanel(par, 2)!
  assert.deepEqual([sinDos.maximizado, sinDos.junto], [4, undefined])
  const sinUno = cerrarPanel(par, 1)!
  assert.deepEqual([sinUno.maximizado, sinUno.junto], [2, 4])
  // Lo guardado: un `junto` que no existe o repite al maximizado se descarta.
  assert.equal(normalizar({ ...par, junto: 9 })!.junto, undefined)
  assert.equal(normalizar({ ...par, junto: 2 })!.junto, undefined)
  assert.equal(normalizar(par)!.junto, 4)
})

test('permutar: dos paneles cambian de lugar y los demás se quedan', () => {
  const d = dividir('/a', 'cuadricula', 4)
  const n = permutar(d, 4, 1)
  assert.deepEqual(n.paneles.map((p) => p.id), [4, 2, 3, 1])
  assert.equal(n.activo, 4)
  assert.deepEqual(n.partes, d.partes)
  assert.equal(permutar(d, 2, 2), d)
  assert.equal(permutar(d, 2, 9), d)
})

test('panelRelacionado: el panel que ya está en el módulo de la ruta, nunca el que avisa', () => {
  let d = dividir('/documentos/5', 'columnas', 3)
  d = anotarRuta(anotarRuta(d, 2, '/directorio?contacto=1'), 3, '/hojas/2')
  assert.equal(panelRelacionado(d, 1, '/directorio?contacto=9'), 2)
  assert.equal(panelRelacionado(d, 2, '/directorio?contacto=9'), null)
  assert.equal(panelRelacionado(d, 1, '/recibidos?ver=3'), null)
  assert.equal(panelRelacionado(d, 1, '/'), null)
})

test('panelRelacionado: no saca a un panel de un trabajo abierto, salvo que se pida', () => {
  let d = dividir('/recibidos?ver=3', 'columnas', 2)
  d = anotarRuta(d, 2, '/documentos/8')
  assert.equal(panelRelacionado(d, 1, '/documentos/9'), null)
  assert.equal(panelRelacionado(d, 1, '/documentos/9', true), 2)
  d = anotarRuta(d, 2, '/documentos?q=agua')
  assert.equal(panelRelacionado(d, 1, '/documentos/9'), 2)
})

test('panelRelacionado: una búsqueda no cierra la ficha que se lee en la lista', () => {
  let d = dividir('/directorio', 'columnas', 2)
  d = anotarRuta(d, 2, '/recibidos?ver=3')
  assert.equal(panelRelacionado(d, 1, '/recibidos?q=ana', false, true), null)
  assert.equal(panelRelacionado(d, 1, '/recibidos?ver=4'), 2)
  d = anotarRuta(d, 2, '/recibidos')
  assert.equal(panelRelacionado(d, 1, '/recibidos?q=ana', false, true), 2)
})

test('cada cosa en su módulo: va al único panel de ese módulo que está en su lista; si no, se proponen', async () => {
  const { cambiaDeModulo, destinoPorModulo } = await import('../src/division.ts')
  assert.equal(cambiaDeModulo('/directorio', '/documentos/289'), true)
  assert.equal(cambiaDeModulo('/documentos', '/documentos/289'), false)
  assert.equal(cambiaDeModulo('/', '/documentos'), false)
  assert.equal(cambiaDeModulo('/directorio', '/'), false)
  const d = (rutas: string[]) => ({ disposicion: 'cuadricula', paneles: rutas.map((ruta, i) => ({ id: i + 1, ruta })), partes: rutas.map(() => 1), activo: 1, afuera: rutas[0] }) as never
  // El de Edison: dos de Gestión documental y el Directorio pide abrir un documento.
  assert.deepEqual(destinoPorModulo(d(['/documentos/289', '/documentos?q=x', '/hojas/8', '/directorio']), 4, '/documentos/199'), { directo: null, propuestos: [1, 2] })
  assert.deepEqual(destinoPorModulo(d(['/documentos', '/hojas/8', '/directorio']), 3, '/documentos/199'), { directo: 1, propuestos: [1] })
  // Uno solo, pero con un documento abierto: no se le saca de su trabajo sin preguntar.
  assert.deepEqual(destinoPorModulo(d(['/documentos/289', '/directorio']), 2, '/documentos/199'), { directo: null, propuestos: [1] })
  assert.deepEqual(destinoPorModulo(d(['/hojas/8', '/directorio']), 2, '/documentos/199'), { directo: null, propuestos: [] })
})
