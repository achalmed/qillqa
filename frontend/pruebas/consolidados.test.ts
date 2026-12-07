// Pruebas de lo puro de la página Consolidados (src/consolidados.ts). Desde frontend/: node --test pruebas/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { configConGraficos, enOrdenDeNombres, graficosDeConfig } from '../src/consolidados.ts'
import { asuntoDe, completar, configuracionAUrl, configuracionDeUrl, configuracionVacia, formatear, graficosDeCruce, indicadoresDe, operadoresPara, tablaDe, tablaDeCruce,
  tablaDeGrupos, textoFiltro, totalesDelCruce, type Ejecucion, type Fuente } from '../src/consolidados.ts'

const FUENTE: Fuente = {
  clave: 'casos', nombre: 'Fichas de caso', modulo: 'recibidos', descripcion: '', objeto: 'caso', ruta: '', capacidad: 'recibidos.v1',
  campos: [
    { clave: 'clave', etiqueta: 'CUI', tipo: 'texto', filtrable: true, agrupable: true },
    { clave: 'titulo', etiqueta: 'Proyecto', tipo: 'texto', filtrable: true, agrupable: false },
    { clave: 'monto', etiqueta: 'Monto', tipo: 'monto', filtrable: true, agrupable: false },
    { clave: 'fecha', etiqueta: 'Fecha', tipo: 'fecha', filtrable: true, agrupable: true },
  ],
  enlaces: { clave: 'cui' }, predeterminadas: ['clave', 'titulo'], orden: '-fecha',
}
const EJECUCION: Ejecucion = {
  fuente: FUENTE,
  resultado: {
    fuente: 'casos', configuracion: configuracionVacia(FUENTE), errores: [],
    columnas: [{ ...FUENTE.campos[0] }, { ...FUENTE.campos[2] }], filas: [['2519492', 31335705.2], ['2628243', null]], enlaces: ['/a', '/b'], procedencias: ['f1', 'f2'],
    total: 2, recortado: false, filtros_texto: 'Distrito es Tambo',
    indicadores: { total: 2, faltantes: { monto: 1 }, numericos: { monto: { suma: 31335705.2, promedio: 31335705.2, minimo: 31335705.2, maximo: 31335705.2, con_dato: 1 } }, procedencias: { f1: 1, f2: 1 } },
    grupos: { campo: 'clave', etiqueta: 'CUI', granularidad: '', sumar: ['monto'], items: [{ valor: '2519492', etiqueta: '2519492', total: 1, sumas: { monto: 31335705.2 }, promedios: { monto: 31335705.2 }, faltantes: { monto: 0 } }] },
    cruce: { filas_por: 'clave', columnas_por: 'fecha', etiqueta_filas: 'CUI', etiqueta_columnas: 'Fecha', filas: [{ valor: '2519492' }], columnas: [{ valor: '2026-11' }],
      celdas: { '2519492': { '2026-11': 1 } }, totales_filas: { '2519492': 1 }, totales_columnas: { '2026-11': 1 } },
  },
}

test('la configuración vacía toma lo predeterminado de la fuente y completar respeta lo que llega', () => {
  const c = configuracionVacia(FUENTE)
  assert.deepEqual(c.columnas, ['clave', 'titulo'])
  assert.deepEqual(c.orden, [{ campo: 'fecha', descendente: true }])
  const d = completar({ fuente: 'casos', filtros: [{ campo: 'clave', op: 'igual', valor: '1' }], agrupar: { campo: 'clave' } }, FUENTE)
  assert.deepEqual(d.columnas, ['clave', 'titulo'])
  assert.equal(d.filtros.length, 1)
  assert.deepEqual(d.agrupar, { campo: 'clave' })
  assert.equal(d.limite, 500)
})

test('las celdas se escriben según su tipo y lo que falta es un guion', () => {
  assert.equal(formatear(31335705.2, 'monto'), 'S/ 31,335,705.20')
  assert.equal(formatear(1234, 'numero'), '1,234')
  assert.equal(formatear('2026-11-08', 'fecha'), '08/11/2026')
  assert.equal(formatear(true, 'booleano'), 'Sí')
  assert.equal(formatear(null, 'texto'), '—')
  assert.equal(formatear('', 'texto'), '—')
})

test('la tabla exportable, los grupos y el cruce salen del resultado tal cual', () => {
  const t = tablaDe(EJECUCION)
  assert.deepEqual(t.cabecera, ['CUI', 'Monto'])
  assert.deepEqual(t.filas, [['2519492', 31335705.2], ['2628243', null]])
  assert.match(t.nota ?? '', /Filtros: Distrito es Tambo · 2 caso\(s\)/)
  const g = tablaDeGrupos(EJECUCION)!
  assert.deepEqual(g.cabecera, ['CUI', 'Registros', 'Suma de Monto', 'Promedio de Monto', 'Sin dato en Monto'])
  assert.deepEqual(g.filas, [['2519492', 1, 31335705.2, 31335705.2, 0]])
  const c = tablaDeCruce(EJECUCION)!
  assert.deepEqual(c.cabecera, ['CUI', '2026-11', 'Total'])
  assert.deepEqual(c.filas, [['2519492', 1, 1], ['Total', 1, 1]])
  const i = indicadoresDe(EJECUCION)
  assert.equal(i[0].valor, 2)
  assert.equal(i[1].valor, 'S/ 31,335,705.20')
  assert.equal(i[3].valor, 'Monto: 1')
})

test('la configuración va y vuelve de la URL; un texto roto no la rompe', () => {
  const c = configuracionVacia(FUENTE)
  assert.deepEqual(configuracionDeUrl(configuracionAUrl(c)), c)
  assert.equal(configuracionDeUrl('%7Bno-es-json'), null)
  assert.equal(configuracionDeUrl(null), null)
  assert.equal(configuracionDeUrl(encodeURIComponent('{"sin":"fuente"}')), null)
})

test('asuntos, operadores y el texto de un filtro', () => {
  assert.deepEqual(asuntoDe('cui:2519492'), { campo: 'cui', valor: '2519492' })
  assert.equal(asuntoDe('2519492'), null)
  assert.deepEqual(operadoresPara('monto').slice(0, 3), ['mayor_igual', 'menor_igual', 'entre'])
  assert.deepEqual(operadoresPara('booleano'), ['igual'])
  const etiquetas = { igual: 'es', entre: 'entre', vacio: 'sin dato' }
  assert.equal(textoFiltro({ campo: 'clave', op: 'igual', valor: '1' }, FUENTE, etiquetas), 'CUI es 1')
  assert.equal(textoFiltro({ campo: 'monto', op: 'vacio' }, FUENTE, etiquetas), 'Monto sin dato')
  assert.equal(textoFiltro({ campo: 'fecha', op: 'entre', valor: ['2026-01-01', '2026-12-31'] }, FUENTE, etiquetas), 'Fecha entre 2026-01-01 y 2026-12-31')
})

test('los CUI priorizados: semáforo, columnas fundidas, cortes de bloque y caso de la fila', async () => {
  const { colorSemaforo, columnasFundidas, cortesDeBloque, casoDeEnlace } = await import('../src/consolidados.ts')
  assert.equal(colorSemaforo('Verde'), 'verde')
  assert.equal(colorSemaforo('Ámbar'), 'ambar')
  assert.equal(colorSemaforo('rojo'), 'rojo')
  assert.equal(colorSemaforo('Abierto'), null)
  assert.equal(colorSemaforo(null), null)
  assert.deepEqual([...columnasFundidas(['prioridad', 'viabilidad', 'viabilidad_motivo', 'bloque'])], [2, 3])
  assert.deepEqual([...columnasFundidas(['viabilidad_motivo'])], [])        // sin el color, el motivo se ve aparte
  const columnas = [{ clave: 'prioridad' }, { clave: 'bloque' }] as never
  const filas = [[1, 'Ayacucho'], [2, 'Ayacucho'], [3, 'Otras regiones de interés']]
  const conOrden = cortesDeBloque({ columnas, filas, configuracion: { orden: [{ campo: 'prioridad' }] } as never })
  assert.deepEqual([...conOrden], [[0, 'Ayacucho · 2'], [2, 'Otras regiones de interés · 1']])
  assert.equal(cortesDeBloque({ columnas, filas, configuracion: { orden: [{ campo: 'titulo' }] } as never }).size, 0)
  assert.equal(casoDeEnlace('/recibidos?vista=casos&caso=22'), 22)
  assert.equal(casoDeEnlace('/recibidos?ver=4'), null)
  assert.equal(casoDeEnlace(undefined), null)
})

test('los CUI de la tabla para un oficio con varios CUI, en su orden', async () => {
  const { cuisDeResultado } = await import('../src/consolidados.ts')
  const columnas = [{ clave: 'clave' }, { clave: 'titulo' }, { clave: 'datos_estado_inversion' }, { clave: 'datos_situacion_viabilidad' },
    { clave: 'datos_fase_ciclo' }, { clave: 'distrito' }, { clave: 'bloque' }] as never
  const filas = [['2502788', 'Colegio', 'Activo', 'Viable', 'Ejecución', 'Carmen Alto', 'Ayacucho'], ['PL-1', 'Ley', null, null, null, null, null],
    ['2333003', 'Puente', 'Desactivado temporal', 'Viable', null, null, 'Ayacucho']]
  const enlaces = ['/recibidos?vista=casos&caso=5', '/recibidos?vista=casos&caso=9', '/recibidos?vista=casos&caso=8']
  assert.deepEqual(cuisDeResultado({ columnas, filas, enlaces }), [
    { id: 5, clave: '2502788', titulo: 'Colegio', detalle: 'Activo · Viable · Ejecución · Carmen Alto' },
    { id: 8, clave: '2333003', titulo: 'Puente', detalle: 'Desactivado temporal · Viable' },
  ])
  assert.deepEqual(cuisDeResultado({ columnas: [{ clave: 'clave' }] as never, filas, enlaces }), [])
})

test('agregar y ordenar a mano: mover una fila, agregar sin repetir, quitar también del orden', async () => {
  const { moverFila, conAgregado, sinAgregado, cortesDeBloque, completar } = await import('../src/consolidados.ts')
  assert.deepEqual(moverFila(['a', 'b', 'c', 'd'], 2, -1), ['a', 'c', 'b', 'd'])
  assert.deepEqual(moverFila(['a', 'b', 'c', 'd'], 0, -1), ['a', 'b', 'c', 'd'])          // la primera no sube más
  assert.deepEqual(moverFila(['a', 'b', 'c', 'd'], 3, 1), ['a', 'b', 'c', 'd'])
  assert.deepEqual(moverFila(['a', 'b', 'c', 'd'], 0, 3), ['b', 'c', 'd', 'a'])
  const base = completar({ fuente: 'casos' })
  const con = conAgregado(conAgregado(base, '12'), '12')
  assert.deepEqual(con.agregados, ['12'])
  const sin = sinAgregado({ ...con, orden_manual: ['3', '12', '4'] }, '12')
  assert.deepEqual([sin.agregados, sin.orden_manual], [[], ['3', '4']])
  // Ordenada a mano, una fila entre las de otro bloque: sin títulos de bloque (no se repiten).
  const columnas = [{ clave: 'prioridad' }, { clave: 'bloque' }] as never
  const mezcladas = [[1, 'Ayacucho'], [3, 'Otras regiones de interés'], [2, 'Ayacucho']]
  assert.equal(cortesDeBloque({ columnas, filas: mezcladas, configuracion: { orden: [{ campo: 'prioridad' }] } as never }).size, 0)
})

test('la tabla en el orden pedido mientras el motor recalcula', async () => {
  const { enOrden } = await import('../src/consolidados.ts')
  const r = { filas: [['a'], ['b'], ['c']], enlaces: ['/1', '/2', '/3'], procedencias: ['p1', 'p2', 'p3'], ids: ['1', '2', '3'] } as never
  const v = enOrden(r, ['3', '1', '9'])           // un id que ya no está se ignora; el que falta en el orden va al final
  assert.deepEqual([v.filas, v.enlaces, v.ids], [[['c'], ['a'], ['b']], ['/3', '/1', '/2'], ['3', '1', '2']])
  assert.equal(enOrden(r, null), r)
})

test('los códigos de lo que se pega en «Agregar»: lista, filas de un cuadro y texto suelto', async () => {
  const { codigosPegados } = await import('../src/consolidados.ts')
  assert.deepEqual(codigosPegados('2620966, 2194679;2620966\n326077'), [
    { codigo: '2620966', extra: {} }, { codigo: '2194679', extra: {} }, { codigo: '326077', extra: {} }])
  const cuadro = '17\tDISTRITO PUQUIO\tMEJORAMIENTO … I.E. 24054 …\t2620966\t11,326,318.46\n' +
    '01\tSAN JUAN BAUTISTA\tMEJORAMIENTO …\t2628243\t27,165,634.16.\n' +
    '06\tDISTRITO DE CORACORA\tMEJORAMIENTO …\t2333003\t27,323,826.81 Desactivado\n' +
    '26\tDISTRITO DE SANTO TOMAS-LUYA-AMAZONAS\tCREACION DE LOSA … Nº 18191 …\t326077\t448,865.04\n16\tDISTRITO DE SAURAMA\t\t\t'
  assert.deepEqual(codigosPegados(cuadro), [
    { codigo: '2620966', extra: { monto_despacho: '11,326,318.46' } },
    { codigo: '2628243', extra: { monto_despacho: '27,165,634.16' } },
    { codigo: '2333003', extra: { monto_despacho: '27,323,826.81' } },
    { codigo: '326077', extra: { monto_despacho: '448,865.04' } }])
  // En texto suelto, ni el número de la I. E. ni el código de un camino vecinal pasan por CUI.
  assert.deepEqual(codigosPegados('RENOVACION DE PUENTE EN EL CAMINO VECINAL R-0501262, I.E. N° 38582, CUI 2726352').map((c) => c.codigo), ['2726352'])
  assert.deepEqual(codigosPegados('  '), [])
})


// Los cuadros por año (2026-11-18, el consolidado de la educación pública): qué totales lleva el cruce y qué se dibuja.
const SERIES: Ejecucion = {
  ...EJECUCION,
  resultado: {
    ...EJECUCION.resultado,
    configuracion: { ...configuracionVacia(FUENTE), cruce: { filas: 'territorio', columnas: 'periodo', sumar: 'valor', totales: 'ninguno', graficar: ['Perú', '2023', 'Lima'] } },
    columnas: [{ clave: 'territorio', etiqueta: 'Territorio', tipo: 'texto', filtrable: true, agrupable: true }, { clave: 'unidad', etiqueta: 'Unidad', tipo: 'texto', filtrable: true, agrupable: true }],
    filas: [['Perú', '% de locales'], ['Ayacucho', '% de locales']],
    cruce: { filas_por: 'territorio', columnas_por: 'periodo', etiqueta_filas: 'Territorio', etiqueta_columnas: 'Periodo', filas: [{ valor: 'Perú' }, { valor: 'Ayacucho' }],
      columnas: [{ valor: '2023' }, { valor: '2024' }], celdas: { Perú: { 2023: 1, 2024: 1 }, Ayacucho: { 2023: 1 } }, totales_filas: { Perú: 2, Ayacucho: 1 },
      totales_columnas: { 2023: 2, 2024: 1 }, sumar: 'valor', etiqueta_sumar: 'Cifra', sumas: { Perú: { 2023: 33.1, 2024: 33.4 }, Ayacucho: { 2023: 27 } },
      totales_sumas_filas: { Perú: 66.5, Ayacucho: 27 }, totales_sumas_columnas: { 2023: 60.1, 2024: 33.4 }, suma_total: 93.5 },
  },
}

test('los totales del cruce se eligen y «ninguno» deja el cuadro sin sumar años', () => {
  assert.deepEqual(totalesDelCruce(undefined), [true, true])
  assert.deepEqual(totalesDelCruce({ filas: 'a', columnas: 'b', totales: 'filas' }), [true, false])
  assert.deepEqual(totalesDelCruce({ filas: 'a', columnas: 'b', totales: 'columnas' }), [false, true])
  const t = tablaDeCruce(SERIES)!
  assert.deepEqual(t.cabecera, ['Territorio', '2023', '2024'])
  assert.equal(t.titulo, 'Cifra: Territorio × Periodo')
  assert.deepEqual(t.filas, [['Perú', 33.1, 33.4], ['Ayacucho', 27, null]])
})

test('cruce.graficar dibuja una fila o una columna, con su unidad, y omite lo que no está', () => {
  const g = graficosDeCruce(SERIES)
  assert.deepEqual(g.map((x) => [x.titulo, x.etiquetas, x.valores]), [['Perú, por periodo', ['2023', '2024'], [33.1, 33.4]], ['2023, por territorio', ['Ayacucho'], [27]]])
  assert.equal(g[0].unidad, '% de locales')
  assert.deepEqual(graficosDeCruce(EJECUCION), [])
})


// La presentación (2026-11-18): los gráficos van y vienen de la configuración; los nombres cortos ordenan y renombran.
test('los gráficos de la configuración son una lista y vuelven a su forma', () => {
  const base = configuracionVacia(FUENTE)
  assert.deepEqual(graficosDeConfig(base), [])
  const dos = configConGraficos(base, [{ tipo: 'barras_apiladas', eje: 'columnas' }, { tipo: 'barras_h', series: ['2024'] }])
  assert.deepEqual(dos.grafico, { tipo: 'barras_apiladas', eje: 'columnas', mas: [{ tipo: 'barras_h', series: ['2024'] }] })
  assert.deepEqual(graficosDeConfig(dos).map((g) => g.tipo), ['barras_apiladas', 'barras_h'])
  assert.equal(configConGraficos(dos, []).grafico, null)
})

test('los nombres cortos ordenan las columnas y se ven en el cuadro', () => {
  assert.deepEqual(enOrdenDeNombres(['Devengado largo', 'PIA largo', 'Otra'], { 'PIA largo': 'PIA', 'Devengado largo': 'Devengado' }), ['PIA largo', 'Devengado largo', 'Otra'])
  const ej: Ejecucion = { ...SERIES, resultado: { ...SERIES.resultado, configuracion: { ...SERIES.resultado.configuracion,
    cruce: { filas: 'territorio', columnas: 'periodo', sumar: 'valor', totales: 'ninguno', titulo: 'Internet por departamento', nombres: { 2024: 'Año 2024', Perú: 'Total país' } } } } }
  const t = tablaDeCruce(ej)!
  assert.equal(t.titulo, 'Internet por departamento')
  assert.deepEqual(t.cabecera, ['Territorio', 'Año 2024', '2023'])
  assert.equal(t.filas[0][0], 'Total país')
})

test('lo elegido de un catálogo, el último periodo y el cuadro de cifras (2026-11-19)', () => {
  const etiquetas = { en: 'es uno de', ultimo: 'es el último disponible' }
  const series: Fuente = { ...FUENTE, series: ['clave', 'territorio'], periodo: 'periodo',
    campos: [{ clave: 'clave', etiqueta: 'Clave de la variable', etiqueta_filtro: 'Variable', tipo: 'texto', filtrable: true, agrupable: false, catalogo: 'variables' },
      { clave: 'periodo', etiqueta: 'Periodo', tipo: 'fecha', filtrable: true, agrupable: true }] }
  assert.equal(textoFiltro({ campo: 'clave', op: 'en', valor: ['a', 'b'], etiquetas: ['Anemia', 'Pobreza'] }, series, etiquetas), 'Variable: Anemia; Pobreza')
  assert.equal(textoFiltro({ campo: 'clave', op: 'en', valor: ['a', 'b', 'c', 'd'], etiquetas: ['A', 'B', 'C', 'D'] }, series, etiquetas), 'Variable: A; B; C y 1 más')
  assert.equal(textoFiltro({ campo: 'periodo', op: 'ultimo' }, series, etiquetas), 'Periodo: el último disponible de cada serie')
  assert.ok(operadoresPara('fecha').includes('ultimo') && !operadoresPara('numero').includes('ultimo'))
  // Cada celda es una cifra: sin totales por omisión; con totales pedidos, la calculada no suma.
  assert.deepEqual(totalesDelCruce(undefined, true), [false, false])
  assert.deepEqual(totalesDelCruce({ filas: 't', columnas: 'n', totales: 'ambos' }, true), [true, true])
  const ej = {
    fuente: series,
    resultado: {
      configuracion: { cruce: { filas: 'territorio', columnas: 'nombre', sumar: 'valor', totales: 'columnas', nota: 'Lima incluye el Callao.' } },
      filtros_texto: 'Periodo: el último disponible de cada serie',
      cruce: { filas_por: 'territorio', columnas_por: 'nombre', etiqueta_filas: 'Territorio', etiqueta_columnas: 'Variable', etiqueta_sumar: 'Cifra', cifras: true,
        titulo_cuadro: 'Total, Extrema y No extrema, por territorio', totales_cuadro: [false, true],
        filas: [{ valor: 'Perú', referencia: true }, { valor: 'Puno' }], columnas: [{ valor: 'Total' }, { valor: 'Extrema' }, { valor: 'No extrema', calculada: true }],
        celdas: {}, totales_filas: {}, totales_columnas: {},
        sumas: { 'Perú': { Total: 25.7, Extrema: 4.7, 'No extrema': 21 }, Puno: { Total: 37.5, Extrema: 11.8, 'No extrema': 25.7 } },
        totales_sumas_columnas: { Total: 63.2, Extrema: 16.5 } },
    },
  } as unknown as Ejecucion
  const t = tablaDeCruce(ej)!
  assert.equal(t.titulo, 'Total, Extrema y No extrema, por territorio')
  assert.deepEqual(t.cabecera, ['Territorio', 'Total', 'Extrema', 'No extrema'])
  assert.deepEqual(t.filas[2], ['Total', 63.2, 16.5, null])
  assert.ok(t.nota?.startsWith('Lima incluye el Callao.'))
})

test('el orden de columnas va en una lista que sobrevive al guardado (2026-11-19)', () => {
  const revuelto = { Extrema: 'Pobreza extrema', Total: 'Pobreza total' }
  assert.deepEqual(enOrdenDeNombres(['Extrema', 'Total', 'Otra'], revuelto, ['Total', 'Extrema']), ['Total', 'Extrema', 'Otra'])
  assert.deepEqual(enOrdenDeNombres(['Total', 'Extrema'], revuelto), ['Extrema', 'Total'])
})
