// Qinti: cuándo habla, qué ofrece y qué calla (2026-11-24).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { alSoltar, panelDeQinti, BOCADOS, comestible, contarTravesura, ENTRE_TRAVESURAS, puedeTraviesa, TOPE_DIARIO, TRAVESURAS, rutaSinTravesuras, siguienteTravesura, ayudasDe, callada, descartar, distinta, enConcentracion, mirada, moduloDeRuta, OMISION, puedeHablar, puedeSenalar, rutaSinQinti, saludoAlLlegar, sanear, textoSaludo, type Contexto, gestoTactil, partes, pxDe } from '../src/qinti.ts'
import { completaTexto, ROTULO_LARGO } from '../src/qintiLectura.ts'
import { frase, ORDEN, PERSONALIDADES, personalidadDe, type Ocasion } from '../src/qintiPersonalidad.ts'

const AHORA = new Date(2026, 10, 24, 14, 0)
const iso = (h: number, m = 0) => new Date(2026, 10, 24, h, m).toISOString()
const libre = { escribiendo: false, ventana: false, pantallaCompleta: false, concentracion: false }

test('nunca interrumpe: escribiendo, con una ventana, en pantalla completa o en concentración', () => {
  assert.ok(puedeHablar(libre, 'ayudante') && !puedeHablar(libre, 'atenta') && puedeSenalar(libre, 'atenta') && !puedeSenalar(libre, 'tranquila'))
  for (const k of Object.keys(libre)) assert.ok(!puedeSenalar({ ...libre, [k]: true }, 'ayudante') && !puedeHablar({ ...libre, [k]: true }, 'ayudante'), k)
})
test('lo descartado calla ese día aunque cambie la cuenta, y al siguiente vuelve', () => {
  const d = descartar({ vieja: '2026-11-20' }, 'recibidos:vencidas', '2026-11-24')
  const con = (n: number) => ayudasDe('recibidos', { recibidos: { vencidas: n, por_vencer: 0, mias: 0, sin_responsable: 0 } }, null, AHORA)[0]
  assert.ok(callada(con(90), d, '2026-11-24') && callada(con(91), d, '2026-11-24') && !callada(con(91), d, '2026-11-25'))
  assert.deepEqual(Object.keys(d), ['recibidos:vencidas'])
})
test('no inventa: sin datos no dice nada; lo que se hace va primero', () => {
  assert.deepEqual(ayudasDe('documentos', {}, null, AHORA), [])
  assert.deepEqual(ayudasDe(null, {}, null, AHORA), [])
  assert.deepEqual(ayudasDe('inicio', { dia: { eventos: [], tareas: [] } }, null, AHORA), [])
  const ctx: Contexto = { clave: 'doc:1', titulo: 'Oficio', notas: [{ id: 'doc:1:faltan', texto: 'Falta: asunto' }], herramientas: [] }
  assert.equal(ayudasDe('documentos', { borradores: [{ id: 2, asunto: 'Otro', faltan: ['cuerpo'] }] }, ctx, AHORA)[0].id, 'doc:1:faltan')
})
test('el día: lo que está en curso o lo que sigue, sin lo cancelado ni lo que pasó', () => {
  const dia = { eventos: [{ titulo: 'Foro', inicio: iso(10), fin: iso(11) }, { titulo: 'Pleno', inicio: iso(14, 30), estado: 'cancelado' }, { titulo: 'Comisión', inicio: iso(15) }],
    tareas: [{ titulo: 'a' }, { titulo: 'b', vencida: true }, { titulo: 'c', pasada: true }], por_confirmar: 12 }
  assert.deepEqual(ayudasDe('inicio', { dia }, null, AHORA).map((a) => a.texto), ['A las 15:00: Comisión', '1 tarea para hoy · 1 vencida', '12 por confirmar en la Agenda'])
  assert.equal(ayudasDe('tareas', { dia: { eventos: [{ titulo: 'Mesa', inicio: iso(13), fin: iso(16) }], tareas: [] } }, null, AHORA)[0].texto, 'Ahora: Mesa')
  assert.deepEqual(ayudasDe('chat', { dia }, null, AHORA), [])   // en el chat, callada
})
test('sus documentos: el que volvió observado y el que dejó a medias; los vacíos no cuentan', () => {
  const b = [{ id: 1, asunto: 'Agua', estado: 'OBSERVADO' }, { id: 2, asunto: 'Vía', estado: 'BORRADOR', faltan: ['cuerpo'] }, { id: 3, vacio: true, faltan: ['asunto'] }]
  assert.deepEqual(ayudasDe('documentos', { borradores: b }, null, AHORA).map((a) => a.ruta), ['/documentos/1', '/documentos/2'])
})
test('el saludo: con palabras una vez al día, con el ala tras dos horas, nada al cambiar de módulo', () => {
  const t = AHORA.getTime()
  assert.equal(saludoAlLlegar(null, AHORA), 'completo')
  assert.equal(saludoAlLlegar(t - 86_400_000, AHORA), 'completo')
  assert.equal(saludoAlLlegar(t - 3 * 3_600_000, AHORA), 'gesto')
  assert.equal(saludoAlLlegar(t - 60_000, AHORA), 'ninguno')
  assert.equal(textoSaludo('Ana', AHORA), 'Buenas tardes, Ana.')
})
test('el módulo de una dirección', () => {
  const m = (id: string, ruta: string, ...otras: string[]) => ({ id, ruta, opciones: otras.map((r) => ({ ruta: r, etiqueta: '', icono: null })), pantallas: [{ ruta: `${ruta}/:id` }] }) as never
  const ms = [m('documentos', '/documentos'), m('tareas', '/tareas', '/agenda?vista=dia'), m('representacion', '/informes')]
  assert.equal(moduloDeRuta('/', ms), 'inicio')
  assert.equal(moduloDeRuta('/documentos/123', ms), 'documentos')
  assert.equal(moduloDeRuta('/agenda', ms), 'tareas')
  assert.equal(moduloDeRuta('/documentosx', ms), null)
  assert.ok(rutaSinQinti('/login') && rutaSinQinti('/mesa-de-partes') && rutaSinQinti('/clave') && !rutaSinQinti('/mesas-de-partes') && !rutaSinQinti('/'))
})
test('lo guardado se sanea; la concentración dura su día; nada se repite; la mirada y el sitio', () => {
  assert.deepEqual(sanear({ nivel: 'gritona', altura: 7, sonido: 'si' }), OMISION)
  assert.equal(OMISION.sonido, false)
  assert.ok(enConcentracion({ ...OMISION, concentracion: '2026-11-24' }, AHORA) && !enConcentracion({ ...OMISION, concentracion: '2026-11-23' }, AHORA))
  for (const azar of [0, 0.5, 0.999]) assert.notEqual(distinta(['a', 'b', 'c'], 'b', azar), 'b')
  assert.ok(Math.hypot(mirada(900, 900).x, mirada(900, 900).y) <= 1.5001)
  assert.deepEqual(alSoltar(100, 840, 1600, 900), { lado: 'izq', altura: 0 })
  assert.deepEqual(alSoltar(1500, -50, 1600, 900), { lado: 'der', altura: 1 })
})

test('las travesuras: letras y nunca cifras; empieza comiendo y no repite; no donde hay claves', () => {
  assert.ok(comestible('a') && comestible('ñ') && comestible('É') && !comestible('7') && !comestible('.') && !comestible(' ') && !comestible('N°'))
  assert.equal(siguienteTravesura(null, 0.9), 'comer')
  for (const azar of [0, 0.4, 0.99]) assert.notEqual(siguienteTravesura('tumbar', azar), 'tumbar')
  assert.ok(rutaSinTravesuras('/contrasenas') && rutaSinTravesuras('/admin') && rutaSinTravesuras('/mesas-de-partes') && !rutaSinTravesuras('/tareas'))
  assert.ok(OMISION.travesuras && sanear({ travesuras: false }).travesuras === false)
})

test('las travesuras, con medida: pocas letras, pocas al día y espaciadas, aunque Qillqa quede abierto todo el día', () => {
  for (const x of TRAVESURAS) assert.ok(BOCADOS[x] <= 12, x)
  let c = null as ReturnType<typeof contarTravesura> | null
  let hechas = 0
  for (let min = 0; min < 14 * 60; min += 5) {
    const ahora = new Date(2026, 10, 24, 8, min)
    if (puedeTraviesa(c, ahora)) { c = contarTravesura(c, ahora); hechas++ }
  }
  assert.equal(hechas, TOPE_DIARIO)
  assert.ok(!puedeTraviesa(contarTravesura(null, AHORA), new Date(AHORA.getTime() + ENTRE_TRAVESURAS - 1)))
  assert.ok(puedeTraviesa(c, new Date(2026, 10, 25, 8)))   // al día siguiente, de nuevo
})
test('las personalidades: cambian con lo que se hace, o se queda la elegida', () => {
  const c = { modulo: 'inicio' as const, hora: 10, aMedias: false, logro: false }
  assert.equal(personalidadDe('segun', c), 'animada')
  assert.equal(personalidadDe('segun', { ...c, modulo: 'documentos' }), 'aplicada')
  assert.equal(personalidadDe('segun', { ...c, modulo: 'recibidos' }), 'ironica')
  assert.equal(personalidadDe('segun', { ...c, modulo: 'inteligencia' }), 'detective')
  assert.equal(personalidadDe('segun', { ...c, modulo: 'chat' }), 'conversadora')
  assert.equal(personalidadDe('segun', { ...c, modulo: 'prensa' }), 'artista')
  assert.equal(personalidadDe('segun', { ...c, hora: 22 }), 'sonadora')
  assert.equal(personalidadDe('segun', { ...c, modulo: 'documentos', hora: 23 }), 'aplicada')   // quien redacta de noche, sigue con ella
  assert.equal(personalidadDe('segun', { ...c, modulo: 'proyectos', logro: true }), 'animada')
  assert.equal(personalidadDe('segun', { ...c, modulo: 'recibidos', aMedias: true }), 'aplicada')
  assert.equal(personalidadDe('artista', { ...c, logro: true }), 'artista')
})
test('cada una tiene todo lo suyo, habla corto, no repite y no apura a nadie', () => {
  const vistas = new Set<string>()
  for (const k of ORDEN) {
    const f = PERSONALIDADES[k]
    assert.ok(f.nombre && f.como && f.gestos.length && f.parpado <= 0.5, k)
    for (const [o, fs] of Object.entries(f.frases)) {
      assert.ok(fs.length >= 2, `${k}.${o}`)
      for (const x of fs) {
        assert.ok(x.length <= 40, x)
        assert.ok(!/vencid|atrasad|tarde|apúr|rápido|deber[ií]a|[—–]/i.test(x), x)
        assert.ok(!vistas.has(`${o}|${x}`), `repetida: ${x}`)
        vistas.add(`${o}|${x}`)
      }
      for (const azar of [0, 0.5, 0.99]) assert.notEqual(frase(k, o as Ocasion, fs[0], azar), fs[0])
    }
  }
})
test('de fábrica va sin prendas; quien eligió una, la conserva', () => {
  assert.equal(sanear({}).accesorio, 'ninguno')
  assert.equal(sanear({ accesorio: 'segun', version: 2 }).accesorio, 'ninguno')
  assert.equal(sanear({ accesorio: 'segun', version: 3 }).accesorio, 'segun')
  assert.equal(sanear({ accesorio: 'lentes', version: 2 }).accesorio, 'lentes')
  assert.equal(sanear({ accesorio: 'gala' }).accesorio, 'gala')
})

test('con el dedo: un toque, una caricia, arrimarla a su borde o nada', () => {
  assert.equal(gestoTactil({ dx: 3, dy: 2, largo: 4, ms: 90, lado: 'izq' }), 'toque')
  assert.equal(gestoTactil({ dx: 5, dy: 8, largo: 160, ms: 700, lado: 'izq' }), 'caricia')
  assert.equal(gestoTactil({ dx: -60, dy: 6, largo: 64, ms: 180, lado: 'izq' }), 'arrimar')
  assert.equal(gestoTactil({ dx: 60, dy: 6, largo: 64, ms: 180, lado: 'der' }), 'arrimar')
  assert.equal(gestoTactil({ dx: 60, dy: 6, largo: 64, ms: 180, lado: 'izq' }), 'nada')
  assert.equal(gestoTactil({ dx: -60, dy: 6, largo: 64, ms: 900, lado: 'izq' }), 'nada')
})
test('en el celular, de un tamaño que se toca sin apuntar', () => {
  assert.ok(pxDe('chica', true) >= 48 && pxDe('grande', true) >= pxDe('mediana', true))
  assert.equal(pxDe('mediana', false), 46)
})
test('lo que dice, por partes: la hora o la cifra aparte', () => {
  assert.deepEqual(partes('A las 15:00: Sesión ordinaria: Trabajo'), { arriba: 'A las 15:00', texto: 'Sesión ordinaria: Trabajo' })
  assert.deepEqual(partes('12 por confirmar en la Agenda'), { cifra: '12', texto: 'por confirmar en la Agenda' })
  assert.deepEqual(partes('Falta: asunto'), { texto: 'Falta: asunto' })
})

test('los textos completos: los que completan algo cortado, no el rótulo de un botón', () => {
  assert.equal(completaTexto('Solicitud de audiencia de urgencia para abordar el convenio', 'Solicitud de audiencia de…'), true)
  assert.equal(completaTexto('Que se quede quieta y callada por hoy', ''), false)
  assert.equal(completaTexto('Actualizar', 'Actualizar la lista'), false)
  // Un icono no llega al mínimo de letras visibles: por eso la marca de observación pide `data-qinti`,
  // la vía por la que `loDiceQinti` deja hablar a Qinti igualmente (2026-11-28).
  assert.equal(completaTexto('1 pendiente(s) en «Referencia». Clic para observar esta parte.', '1'), false)
  assert.equal(sanear({}).textos, 'qinti')
  assert.equal(sanear({ textos: 'cursor' }).textos, 'cursor')
  assert.equal(sanear({ textos: 'otro' }).textos, 'qinti')
})

test('un rótulo largo sobre un icono ya no es un rótulo: lo dice ella', () => {
  // Edison, 2026-11-28, sobre el «+» del editor: «tanta cosa con ese mensaje de fondo negro, eso
  // debe decir la mascota Qinti». El recuadro negro se montaba sobre lo que el botón va a cambiar.
  const largo = (t: string) => t.trim().length >= ROTULO_LARGO
  assert.equal(largo('Insertar: lista, título, tabla, salto de página'), true)
  assert.equal(largo('Variedades de lista: números, letras, romanos, ordinales escritos y viñetas'), true)
  // Lo corto se queda al lado del botón, que es donde sirve.
  assert.equal(largo('Negrita (Ctrl+B)'), false)
  assert.equal(largo('Viñetas'), false)
  assert.equal(largo('Guardar'), false)
})

test('en la vista dividida va al panel que se usa, o se queda donde se la dejó', () => {
  assert.equal(panelDeQinti(true, 2, [1, 2, 3], 3), 3)
  assert.equal(panelDeQinti(false, 2, [1, 2, 3], 3), 2)
  // El panel donde se la dejó ya se cerró: vuelve a ir al que se usa.
  assert.equal(panelDeQinti(false, 7, [1, 2, 3], 1), 1)
  assert.equal(panelDeQinti(false, null, [1, 2], 2), 2)
  assert.equal(sanear({}).sigue, true)
  assert.equal(sanear({ sigue: false }).sigue, false)
})

test('panelBajo: el panel sobre el que se suelta, con el punto medido dentro de él', async () => {
  const { panelBajo } = await import('../src/qinti.ts')
  const cajas = [{ id: 1, x: 0, y: 40, ancho: 600, alto: 400 }, { id: 4, x: 610, y: 40, ancho: 600, alto: 400 }]
  assert.deepEqual(panelBajo(700, 100, cajas), { id: 4, x: 90, y: 60, ancho: 600, alto: 400 })
  assert.equal(panelBajo(605, 100, cajas), null)
  assert.equal(panelBajo(100, 10, cajas), null)
})

test('horaDeDormir: de las 23:00 a las 5:59', async () => {
  const { horaDeDormir } = await import('../src/qinti.ts')
  const a = (h: number, m = 0) => horaDeDormir(new Date(2026, 11, 14, h, m))
  assert.deepEqual([a(22, 59), a(23), a(0), a(3, 30), a(5, 59), a(6), a(12)], [false, true, true, true, true, false, false])
})

test('punto donde se la suelta: se guarda en fracción y se pinta sin salirse', async () => {
  const { puntoAlSoltar, sitioDePunto, sanear } = await import('../src/qinti.ts')
  assert.deepEqual(puntoAlSoltar(370, 212, 740, 424), { x: 0.5, y: 0.5 })
  assert.deepEqual(puntoAlSoltar(-20, 900, 740, 424), { x: 0, y: 1 })
  assert.deepEqual(sitioDePunto({ x: 0.5, y: 0.5 }, 1000, 800, 68, 54), { x: 500, y: 400 })
  assert.deepEqual(sitioDePunto({ x: 1, y: 0 }, 1000, 800, 68, 54), { x: 932, y: 48 })
  assert.deepEqual(sitioDePunto({ x: 0.5, y: 1 }, 1000, 800, 68, 54), { x: 500, y: 746 })
  assert.equal(sanear({}).punto, null)
  assert.equal(sanear({ punto: { x: 2, y: 0.1 } }).punto, null)
  assert.deepEqual(sanear({ punto: { x: 0.2, y: 0.1 } }).punto, { x: 0.2, y: 0.1 })
})
