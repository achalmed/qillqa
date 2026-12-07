// La sección donde se está (2026-11-15, src/seccion.ts): qué pestaña queda marcada en cada pantalla, también en las
// fichas, sin mirar el título. Las opciones son las de los manifiestos (solo rutas). Correr desde frontend/:
//   node --test pruebas/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cumplePatron, opcionActiva, recordarSeccion, resolverSeccion, seccionAnterior, type DatosSeccion, type OpcionConRuta, moduloQueReune } from '../src/seccion.ts'

const INTELIGENCIA: OpcionConRuta[] = [
  { ruta: '/inteligencia', tambien: ['/inteligencia/seguimiento', '/inteligencia/novedades'] },
  { ruta: '/inteligencia/buscar', tambien: ['/inteligencia/explorador'] },
  { ruta: '/inteligencia/normas', tambien: ['/inteligencia/coleccion'] },
  { ruta: '/inteligencia/congreso', tambien: ['/inteligencia/ideas'] },
  { ruta: '/inteligencia/estudios', tambien: ['/inteligencia/temas', '/inteligencia/simulador', '/inteligencia/lab'] },
]
const DOCUMENTOS: OpcionConRuta[] = [
  { ruta: '/documentos' }, { ruta: '/documentos/mi-area' }, { ruta: '/documentos?nuevo=1', accion: true },
  { ruta: '/documentos?incorporar=1', accion: true }, { ruta: '/documentos?avanzada=1' }, { ruta: '/estadisticas' }, { ruta: '/sincronizar' },
]
const RAPHI: OpcionConRuta[] = [{ ruta: '/raphi' }, { ruta: '/raphi/mesa' }, { ruta: '/raphi/trabajos' }, { ruta: '/raphi/recetas' }, { ruta: '/raphi/sistema' }]
const RECIBIDOS: OpcionConRuta[] = [
  { ruta: '/recibidos?estado=nueva' }, { ruta: '/recibidos?estado=en_atencion' }, { ruta: '/recibidos?vista=casos' }, { ruta: '/recibidos?subir=1', accion: true },
]

const resolver = (opciones: OpcionConRuta[], raiz: string, direccion: string, extra: Partial<DatosSeccion> = {}) => {
  const [ruta, q = ''] = direccion.split('?')
  const r = resolverSeccion({ opciones, raiz, ruta, consulta: new URLSearchParams(q), ...extra })
  return r ? { ruta: opciones[r.indice].ruta, origen: r.origen } : null
}

test('patrones: «:x» vale por un segmento y «/*» por el resto; la barra final no cuenta', () => {
  assert.ok(cumplePatron('/inteligencia/norma/:clave', '/inteligencia/norma/ley_27506'))
  assert.ok(!cumplePatron('/inteligencia/norma/:clave', '/inteligencia/norma'))
  assert.ok(cumplePatron('/inteligencia/explorador/*', '/inteligencia/explorador/corpus'))
  assert.ok(cumplePatron('/inteligencia/explorador', '/inteligencia/explorador/'))
  assert.ok(cumplePatron('/', '/'))
  assert.ok(!cumplePatron('/', '/prompts'))
})

test('exacta: la ruta y la consulta de la pestaña, y sus subsecciones', () => {
  assert.deepEqual(resolver(INTELIGENCIA, '/inteligencia', '/inteligencia/normas'), { ruta: '/inteligencia/normas', origen: 'exacta' })
  assert.deepEqual(resolver(INTELIGENCIA, '/inteligencia', '/inteligencia/coleccion'), { ruta: '/inteligencia/normas', origen: 'exacta' })
  assert.equal(resolver(DOCUMENTOS, '/documentos', '/documentos?avanzada=1')?.ruta, '/documentos?avanzada=1')
  // «Bandeja» no se enciende junto con «Búsqueda avanzada», y sí con un filtro que nadie nombra.
  assert.equal(resolver(DOCUMENTOS, '/documentos', '/documentos?estado=borrador')?.ruta, '/documentos')
  assert.ok(opcionActiva(INTELIGENCIA[1], INTELIGENCIA, '/inteligencia/explorador', new URLSearchParams()))
})

test('la ficha de una norma marca Normas aunque su título sea otro (capturas 26 y 27 del 2026-11-15)', () => {
  // Sin saber de dónde vino: por su «volver».
  assert.deepEqual(resolver(INTELIGENCIA, '/inteligencia', '/inteligencia/norma/ley_27506', { volver: '/inteligencia/normas' }), { ruta: '/inteligencia/normas', origen: 'volver' })
  // Viniendo de Buscar, queda Buscar: la miga dice el camino real.
  assert.deepEqual(resolver(INTELIGENCIA, '/inteligencia', '/inteligencia/norma/ley_27506', { vino: '/inteligencia/buscar', volver: '/inteligencia/normas' }), { ruta: '/inteligencia/buscar', origen: 'vino' })
  // Declarada en el manifiesto, gana a «volver».
  assert.deepEqual(resolver(INTELIGENCIA, '/inteligencia', '/inteligencia/documento/9', { pantallas: [{ ruta: '/inteligencia/documento/:id', seccion: '/inteligencia/buscar' }], volver: '/inteligencia' }), { ruta: '/inteligencia/buscar', origen: 'pantalla' })
  // Las demás fichas de Inteligencia Legislativa, por su «volver».
  assert.equal(resolver(INTELIGENCIA, '/inteligencia', '/inteligencia/tema/4', { volver: '/inteligencia/temas' })?.ruta, '/inteligencia/estudios')
  assert.equal(resolver(INTELIGENCIA, '/inteligencia', '/inteligencia/explorador/corpus', { volver: '/inteligencia/explorador' })?.ruta, '/inteligencia/buscar')
  // Sin nada más: el prefijo más largo (un proyecto del Congreso).
  assert.deepEqual(resolver(INTELIGENCIA, '/inteligencia', '/inteligencia/congreso/1234'), { ruta: '/inteligencia/congreso', origen: 'prefijo' })
  assert.deepEqual(resolver(INTELIGENCIA, '/inteligencia', '/inteligencia/explorador/corpus'), { ruta: '/inteligencia/buscar', origen: 'prefijo' })
})

test('fichas de los otros módulos: el prefijo da la lista de la que salen', () => {
  assert.deepEqual(resolver(DOCUMENTOS, '/documentos', '/documentos/123'), { ruta: '/documentos', origen: 'prefijo' })
  assert.equal(resolver(RAPHI, '/raphi', '/raphi/trabajos/77')?.ruta, '/raphi/trabajos')
  assert.equal(resolver(RAPHI, '/raphi', '/raphi/h/pdf-unir')?.ruta, '/raphi')
  assert.equal(resolver([{ ruta: '/proyectos' }, { ruta: '/proyectos?ver=mias' }, { ruta: '/proyectos?nuevo=1', accion: true }], '/proyectos', '/proyectos/8')?.ruta, '/proyectos')
})

test('una acción nunca es la sección de una ficha, ni lo que se heredó si ya no existe', () => {
  assert.equal(resolver(DOCUMENTOS, '/documentos', '/documentos/5', { vino: '/documentos?nuevo=1' })?.ruta, '/documentos')
  assert.equal(resolver(DOCUMENTOS, '/documentos', '/documentos/5', { vino: '/ya-no-existe' })?.ruta, '/documentos')
})

test('una lista del módulo con una consulta que ninguna pestaña nombra no hereda nada; el menú principal tampoco', () => {
  assert.equal(resolver(RECIBIDOS, '/recibidos', '/recibidos?estado=archivada', { vino: '/recibidos?vista=casos' }), null)
  assert.equal(resolver([{ ruta: '/prompts' }, { ruta: '/consolidados' }], '/', '/', { vino: '/prompts' }), null)
})

test('de dónde vino: la pantalla anterior del mismo módulo; una pantalla que se monta dos veces no se hereda a sí misma', () => {
  const almacen = new Map<string, string>()
  ;(globalThis as { sessionStorage?: unknown }).sessionStorage = {
    getItem: (k: string) => almacen.get(k) ?? null,
    setItem: (k: string, v: string) => void almacen.set(k, v),
  }
  recordarSeccion({ modulo: 'inteligencia', desde: '/inteligencia/normas', ruta: '/inteligencia/normas', vino: null })
  assert.equal(seccionAnterior('inteligencia', '/inteligencia/norma/x'), '/inteligencia/normas')
  assert.equal(seccionAnterior('documentos', '/documentos/1'), null, 'otro módulo: cuenta la ruta')
  // La ficha, mientras carga, se recuerda con lo que heredó; al volver a montarse lee lo heredado, no su propia sección.
  recordarSeccion({ modulo: 'inteligencia', desde: '/inteligencia/norma/x', ruta: '/inteligencia', vino: null })
  assert.equal(seccionAnterior('inteligencia', '/inteligencia/norma/x'), null)
  // Sin almacenamiento, nada se rompe.
  ;(globalThis as { sessionStorage?: unknown }).sessionStorage = { getItem: () => { throw new Error('bloqueado') }, setItem: () => { throw new Error('bloqueado') } }
  assert.equal(seccionAnterior('inteligencia', '/inteligencia/norma/x'), null)
  recordarSeccion({ modulo: 'inteligencia', desde: '/', ruta: null, vino: null })
})

// --- el módulo bajo el que se muestra una pantalla (T3 del Taller, 2026-11-29) ---------------------------------

const TALLER = {
  id: 'inteligencia',
  opciones: [
    { ruta: '/inteligencia' },
    { ruta: '/inteligencia/buscar', tambien: ['/observatorio', '/observatorio?vista=explorar'] },
    { ruta: '/inteligencia/estudios', tambien: ['/observatorio?vista=macro'] },
    { ruta: '/proyectos?nuevo=1', accion: true },
  ],
}
const OBSERVATORIO = { id: 'observatorio', oculto: true, opciones: [{ ruta: '/observatorio' }] }
const MOD_DOCUMENTOS = { id: 'documentos', opciones: [{ ruta: '/documentos' }] }
const TODOS = [TALLER, OBSERVATORIO, MOD_DOCUMENTOS]

test('un módulo visible se muestra bajo sí mismo', () => {
  assert.equal(moduloQueReune('documentos', TODOS, '/documentos', new URLSearchParams()), 'documentos')
})

test('un módulo oculto se muestra bajo el que reúne su dirección', () => {
  // Entrar al Observatorio desde Acervo no saca al usuario del Taller.
  assert.equal(moduloQueReune('observatorio', TODOS, '/observatorio', new URLSearchParams()), 'inteligencia')
  assert.equal(moduloQueReune('observatorio', TODOS, '/observatorio', new URLSearchParams('vista=macro')), 'inteligencia')
})

test('si nadie la reúne, la pantalla se queda con su módulo', () => {
  // Una dirección que ninguna sección lista: su página sigue siendo suya.
  assert.equal(moduloQueReune('observatorio', TODOS, '/observatorio/ficha', new URLSearchParams()), 'observatorio')
  assert.equal(moduloQueReune('loquesea', TODOS, '/otra', new URLSearchParams()), 'loquesea')
})

test('«también» distingue la consulta, no solo la dirección', () => {
  // Desde el Taller (2026-11-29), dos secciones listan la misma dirección con distinta vista: Acervo «/observatorio»
  // y Laboratorio «/observatorio?vista=macro». Mirando solo la dirección se encendían las dos, y mandaba la primera.
  const buscar = TALLER.opciones[1]
  const laboratorio = TALLER.opciones[2]
  const macro = new URLSearchParams('vista=macro')
  assert.equal(opcionActiva(laboratorio, TALLER.opciones, '/observatorio', macro), true)
  assert.equal(opcionActiva(buscar, TALLER.opciones, '/observatorio', macro), false)
  // Sin vista, la entrada es de Acervo.
  assert.equal(opcionActiva(buscar, TALLER.opciones, '/observatorio', new URLSearchParams()), true)
  // Una vista que ninguna sección lista no es de nadie: la pantalla se queda con su módulo.
  assert.equal(moduloQueReune('observatorio', TODOS, '/observatorio', new URLSearchParams('vista=gestion')), 'observatorio')
})

test('una acción del menú no reúne a nadie', () => {
  // «Nuevo proyecto de ley» es una acción: que su dirección coincida no convierte la pantalla en suya.
  const soloAccion = [{ id: 'x', opciones: [{ ruta: '/proyectos?nuevo=1', accion: true }] }, OBSERVATORIO]
  assert.equal(moduloQueReune('observatorio', soloAccion, '/proyectos', new URLSearchParams('nuevo=1')), 'observatorio')
})
