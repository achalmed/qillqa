/**
 * Lo puro de la página CONSOLIDADOS (2026-11-08; `/consolidados`, `GET/POST /api/consolidados/*`): los tipos que viajan con
 * el motor, cómo se escribe cada celda según su tipo, cómo un resultado se vuelve una tabla exportable (la misma para
 * copiar, Markdown, CSV, Excel y PDF) y cómo la configuración va y viene de la URL. Pruebas: pruebas/consolidados.test.ts.
 */
import type { Celda, ConteosServidor, Faceta, Seleccion, TablaExportable } from '@qillqa/tiqsi'

export interface Campo { clave: string; etiqueta: string; tipo: string; filtrable: boolean; agrupable: boolean; descripcion?: string; procedencia?: string
  /** El nombre como filtro, si no es el de la columna. */
  etiqueta_filtro?: string
  /** Si su cifra se suma (una serie mezcla años o variables: no). */
  sumable?: boolean
  /** De qué fuente se ELIGEN sus valores (2026-11-19: las variables del Observatorio, con buscador): su valor, su nombre y su grupo. */
  catalogo?: string; catalogo_valor?: string; catalogo_etiqueta?: string; catalogo_grupo?: string }
export interface Fuente {
  clave: string; nombre: string; modulo: string; descripcion: string; campos: Campo[]; enlaces: Record<string, string>
  objeto: string; ruta: string; predeterminadas: string[]; orden: string; capacidad?: string
  /** Qué se escribe para agregar a mano un registro («CUI»); vacío: esta fuente no agrega a mano. */
  agregar?: string
  /** Las SERIES (2026-11-19): qué campos identifican una serie y cuál es su periodo; con ellas, «el último disponible» de cada una. */
  series?: string[]
  periodo?: string
}
/** Un filtro; `etiquetas`, los nombres de lo elegido de un catálogo (se describe por ellos, no por sus claves). */
export interface Filtro { campo: string; op: string; valor?: unknown; etiquetas?: string[] }
/** Una columna calculada del cruce (2026-11-19): a − b, a + b, a ÷ b o la variación % de a respecto de b. */
export interface Calculada { nombre: string; op: 'resta' | 'suma' | 'cociente' | 'variacion'; a: string; b: string }
export const OPERACIONES: { valor: Calculada['op']; etiqueta: string }[] = [
  { valor: 'resta', etiqueta: 'A menos B' }, { valor: 'suma', etiqueta: 'A más B' },
  { valor: 'cociente', etiqueta: 'A entre B' }, { valor: 'variacion', etiqueta: 'Variación de A respecto de B (%)' },
]
export interface Configuracion {
  fuente: string
  columnas: string[]
  filtros: Filtro[]
  orden: { campo: string; descendente?: boolean }[]
  agrupar: { campo: string; granularidad?: string; sumar?: string[]; limite?: number } | null
  /** Con `sumar` (un monto o número), cada celda del cruce es su suma (2026-11-10, fase 3 del plan de los filtros). */
  cruce: { filas: string; columnas: string; granularidad?: string; sumar?: string
    /** Qué totales lleva el cuadro (2026-11-18): «ambos» (o vacío), «filas» (la columna Total), «columnas» (la fila Total) o «ninguno»:
     *  sumar años o variables distintas no dice nada. */
    totales?: 'ambos' | 'filas' | 'columnas' | 'ninguno'
    /** (La forma anterior) las filas o columnas que se dibujan en barras; hoy, `grafico`. */
    graficar?: string[]
    /** Cuántos valores por dimensión (25; hasta 60), el título del cuadro y los nombres cortos de filas y columnas (2026-11-18). */
    limite?: number
    titulo?: string
    nombres?: Record<string, string>
    /** El orden de las columnas (2026-11-19): una lista, porque la base (JSONB) no conserva el orden de las claves de `nombres`. */
    orden_columnas?: string[]
    /** La presentación del cuadro (2026-11-19): ordenar sus filas por una columna (o «_total»), la fila de referencia fija
     *  (el Perú) arriba o abajo, columnas calculadas, la unidad, los decimales y la nota del cuadro. */
    ordenar_por?: string
    descendente?: boolean
    referencia?: string
    referencia_lugar?: 'arriba' | 'abajo'
    calculadas?: Calculada[]
    unidad?: string
    decimales?: number | null
    nota?: string } | null
  /** La presentación (2026-11-18): el gráfico que se dibuja (el mismo en pantalla y en el PDF; servicios/graficos.py) y los
   *  registros como anexo del PDF. */
  grafico?: Grafico | null
  anexo?: boolean
  limite: number
  presentacion: string
  /** Los ids de fila agregados a mano (se ven aunque no cumplan los filtros) y el orden a mano (2026-11-10). */
  agregados?: string[]
  orden_manual?: string[]
  /** Lo elegido en el panel común de filtros (facetas de Tiqsi) y si sus conteos son sobre todo (2026-11-10, fase 3). */
  facetas?: Seleccion
  facetas_universo?: boolean
  /** Las filas quitadas a mano desde un documento (2026-11-12; solo el consolidado vinculado que se abre con `&d=`). */
  excluidos?: string[]
}
/** Las clases de figura de datafw (`datafw/resultados/esquema.py`: CLASES_FIGURA): el idioma de Data Studio (2026-11-18). */
export type TipoGrafico = 'barras' | 'barras_agrupadas' | 'barras_apiladas' | 'linea' | 'combinado' | 'barras_h'
export interface Referencia { valor: number | string; etiqueta?: string }
/** Un gráfico: su tipo, de dónde salen las series (las columnas o las filas del cruce), cuáles, qué categorías se quitan, cuáles
 *  van al eje derecho, sus líneas de referencia y su título; `mas`, los demás gráficos. */
export interface Grafico {
  tipo: TipoGrafico; desde?: 'cruce' | 'grupos'; eje?: 'columnas' | 'filas'; series?: string[]; excluir?: string[]
  segundo_eje?: string[]; unidad2?: string; referencias?: Referencia[]; titulo?: string; mas?: Grafico[]
}
export const TIPOS_GRAFICO: { valor: TipoGrafico; etiqueta: string }[] = [
  { valor: 'barras', etiqueta: 'Barras' }, { valor: 'barras_agrupadas', etiqueta: 'Barras agrupadas' }, { valor: 'barras_apiladas', etiqueta: 'Barras apiladas' }, { valor: 'linea', etiqueta: 'Líneas' },
  { valor: 'combinado', etiqueta: 'Barras y líneas (combinado)' }, { valor: 'barras_h', etiqueta: 'Barras horizontales, de mayor a menor' },
]

/** Los gráficos de la configuración como lista (el primero y sus `mas`) y de vuelta (puro). */
export function graficosDeConfig(c: Configuracion): Grafico[] {
  if (!c.grafico) return []
  const { mas, ...primero } = c.grafico
  return [primero, ...(mas ?? [])]
}
export function configConGraficos(c: Configuracion, lista: Grafico[]): Configuracion {
  if (!lista.length) return { ...c, grafico: null }
  const [primero, ...resto] = lista
  return { ...c, grafico: resto.length ? { ...primero, mas: resto } : { ...primero } }
}

/** Los valores con nombre corto primero, en el orden en que se escribieron (PIA, PIM, Devengado); el criterio del servidor. */
export function enOrdenDeNombres(valores: string[], nombres?: Record<string, string>, ordenColumnas?: string[]): string[] {
  // La lista manda (2026-11-19): un guardado vuelve de la base (JSONB) con las claves de `nombres` reordenadas.
  const orden = ordenColumnas?.length ? ordenColumnas : Object.keys(nombres ?? {})
  const pos = (v: string) => (orden.includes(v) ? orden.indexOf(v) : orden.length)
  return [...valores].sort((a, b) => pos(a) - pos(b))
}

export interface Grupo { valor: string; etiqueta: string; total: number; sumas: Record<string, number>; promedios?: Record<string, number | null>; faltantes?: Record<string, number> }
export interface Resultado {
  fuente: string
  configuracion: Configuracion
  errores: string[]
  columnas: (Campo & { clave: string })[]
  filas: Celda[][]
  enlaces: string[]
  procedencias: string[]
  /** El id de cada fila (para agregar, quitar y ordenar a mano). */
  ids?: string[]
  /** Las filas que están solo porque se agregaron a mano (los filtros las dejarían fuera). */
  fuera_de_filtros?: string[]
  total: number
  recortado: boolean
  indicadores: { total: number; faltantes: Record<string, number>; numericos: Record<string, { suma: number; promedio: number; minimo: number; maximo: number; con_dato: number; periodo?: string; de_otro_periodo?: number }>; procedencias: Record<string, number> }
  filtros_texto: string
  grupos?: { campo: string; etiqueta: string; granularidad: string; sumar: string[]; periodos?: Record<string, string>; items: Grupo[] }
  cruce?: { filas_por: string; columnas_por: string; etiqueta_filas: string; etiqueta_columnas: string
    /** `referencia`: la fila fija y destacada (el Perú); `calculada`: una columna calculada (2026-11-19). */
    filas: { valor: string; referencia?: boolean }[]; columnas: { valor: string; calculada?: boolean }[]
    /** Cada celda es una cifra que no se suma; el título y los totales del cuadro, como los calcula el servidor (2026-11-19). */
    cifras?: boolean; referencia?: string; titulo_cuadro?: string; totales_cuadro?: [boolean, boolean]
    celdas: Record<string, Record<string, number>>; totales_filas: Record<string, number>; totales_columnas: Record<string, number>
    sumar?: string; etiqueta_sumar?: string; sumas?: Record<string, Record<string, number>>; totales_sumas_filas?: Record<string, number>
    totales_sumas_columnas?: Record<string, number>; suma_total?: number; sin_dato?: number; periodo?: string }
  /** Las facetas de las columnas que se muestran y sus conteos (tiqsi/facetas.py): el panel común de filtros. */
  facetas?: Faceta[]
  conteos?: ConteosServidor
}
export interface Ejecucion { fuente: Fuente; resultado: Resultado }
export interface Predefinido { clave: string; nombre: string; descripcion: string; caso: number | string; configuracion: Partial<Configuracion> & { fuente: string }; presentacion: string; disponible: boolean }
export interface Guardado { id: number; nombre: string; descripcion: string; configuracion: Configuracion; predefinido: string; compartido: boolean; creado_por: number | null; creado_por_nombre: string; actualizado_en: string | null
  /** Si quien lo abre puede actualizarlo (lo guardó o es administrador): «Guardar» lo actualiza; si no, guarda otro. */
  puede_cambiar?: boolean }
export interface Sugerencia { titulo: string; fuente: string; peso: number; motivo: string; configuracion: Partial<Configuracion> & { expediente?: string } }

export const CASOS: Record<string, string> = {
  '1': 'Proyectos de inversión', '2': 'Oficios de la entidad', '3': 'Pedidos de información', '4': 'Semana de representación',
  '5': 'Proyectos de ley', '6': 'Documentos recibidos por entidad', '7': 'Pendientes y seguimiento',
  '8': 'Educación pública', '9': 'Pedidos ciudadanos y autoridades',
}
export const MODULO: Record<string, string> = {
  recibidos: 'Mesa de Partes', documentos: 'Gestión documental', proyectos: 'Proyectos de ley', representacion: 'Semana de representación',
  inteligencia: 'Yachay', observatorio: 'Observatorio de datos',
}

export function configuracionVacia(fuente?: Fuente): Configuracion {
  return {
    fuente: fuente?.clave ?? '', columnas: fuente ? [...fuente.predeterminadas] : [], filtros: [],
    orden: fuente?.orden ? [{ campo: fuente.orden.replace(/^-/, ''), descendente: fuente.orden.startsWith('-') }] : [],
    agrupar: null, cruce: null, limite: 500, presentacion: 'tabla',
  }
}

/** Una configuración parcial (un predefinido, una sugerencia, lo de la URL) completada con lo que la fuente da por defecto. */
export function completar(parcial: Partial<Configuracion> & { fuente?: string }, fuente?: Fuente): Configuracion {
  const base = configuracionVacia(fuente)
  return {
    ...base, ...parcial, fuente: parcial.fuente ?? base.fuente,
    columnas: parcial.columnas?.length ? parcial.columnas : base.columnas,
    filtros: parcial.filtros ?? [], orden: parcial.orden?.length ? parcial.orden : base.orden,
    agrupar: parcial.agrupar ?? null, cruce: parcial.cruce ?? null, limite: parcial.limite ?? 500, presentacion: parcial.presentacion ?? 'tabla',
  }
}

const FORMATO_NUMERO = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 })
const FORMATO_MONTO = new Intl.NumberFormat('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** Cómo se escribe una celda en pantalla según el tipo de su campo; lo que falta es «—». */
export function formatear(valor: Celda, tipo: string): string {
  if (valor === null || valor === undefined || valor === '') return '—'
  if (typeof valor === 'boolean') return valor ? 'Sí' : 'No'
  if (tipo === 'monto' && typeof valor === 'number') return `S/ ${FORMATO_MONTO.format(valor)}`
  if (tipo === 'numero' && typeof valor === 'number') return FORMATO_NUMERO.format(valor)
  if (tipo === 'fecha') {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(valor))
    return m ? `${m[3]}/${m[2]}/${m[1]}` : String(valor)
  }
  return String(valor)
}

export const esFaltante = (valor: Celda): boolean => valor === null || valor === undefined || valor === ''

/** La tabla exportable de un resultado: cabecera con las etiquetas y las filas tal como el motor las normalizó (los montos
 *  como número, para que Excel sume). `nota` lleva los filtros, para la hoja «Acerca de» y la cabecera del Markdown. */
export function tablaDe(ej: Ejecucion, titulo?: string): TablaExportable {
  const r = ej.resultado
  return {
    nombre: `${ej.fuente.clave}-${fechaCorta()}`, titulo: titulo ?? ej.fuente.nombre,
    cabecera: r.columnas.map((c) => c.etiqueta), filas: r.filas,
    nota: [r.filtros_texto ? `Filtros: ${r.filtros_texto}` : '', `${r.total} ${ej.fuente.objeto}(s)${r.recortado ? ' (tabla recortada)' : ''}`].filter(Boolean).join(' · '),
  }
}

export function tablaDeGrupos(ej: Ejecucion): TablaExportable | null {
  const g = ej.resultado.grupos
  if (!g) return null
  // Un monto de un año fiscal dice cuál se suma (los de otros años no entran: tiqsi `Campo.periodo`).
  const etiqueta = (k: string) => conPeriodo(ej.fuente.campos.find((c) => c.clave === k)?.etiqueta ?? k, g.periodos?.[k])
  return {
    nombre: `${ej.fuente.clave}-por-${g.campo}-${fechaCorta()}`, titulo: `${ej.fuente.nombre} por ${g.etiqueta.toLowerCase()}`,
    cabecera: [g.etiqueta, 'Registros', ...g.sumar.flatMap((s) => [`Suma de ${etiqueta(s)}`, `Promedio de ${etiqueta(s)}`, `Sin dato en ${etiqueta(s)}`])],
    filas: g.items.map((i) => [i.etiqueta, i.total, ...g.sumar.flatMap((s) => [i.sumas[s] ?? null, i.promedios?.[s] ?? null, i.faltantes?.[s] ?? 0])]),
    nota: ej.resultado.filtros_texto ? `Filtros: ${ej.resultado.filtros_texto}` : '',
  }
}

/** El rótulo de un monto de un periodo, con el periodo que se suma: «PIM del año (según el MEF)» y 2026 → «PIM del año 2026
 *  (según el MEF)». Sin periodo, el rótulo tal cual. */
export function conPeriodo(etiqueta: string, periodo?: string): string {
  if (!periodo) return etiqueta
  const m = etiqueta.match(/^(.*?)(\s*\(.*\))?$/)
  return `${m?.[1] ?? etiqueta} ${periodo}${m?.[2] ?? ''}`
}

/** Un rótulo dentro de una frase: la primera letra en minúscula, salvo si es una sigla («PIM del año fiscal», «CUI») o un
 *  nombre propio; lo que va entre paréntesis («(MEF)») se queda como está. */
export function enFrase(t: string): string {
  return /^[A-ZÁÉÍÓÚÑ][a-záéíóúñ]/.test(t) && !/^(Ayacucho|Lima|Perú)\b/.test(t) ? t[0].toLowerCase() + t.slice(1) : t
}

/** (columna Total por fila, fila Total por columna) según `cruce.totales` (el mismo criterio que `totales_del_cruce` del servidor). */
export function totalesDelCruce(cfg: Configuracion['cruce'] | undefined, cifras = false): [boolean, boolean] {
  // Sin decirlo, los dos; salvo que cada celda sea una cifra que no se suma (2026-11-19): el criterio del servidor.
  const t = cfg?.totales || (cifras ? 'ninguno' : 'ambos')
  return [t === 'ambos' || t === 'filas', t === 'ambos' || t === 'columnas']
}

export interface GraficoCruce { titulo: string; etiquetas: string[]; valores: (number | null)[]; unidad: string }

/** Los gráficos que pide `cruce.graficar` (2026-11-18): cada valor nombrado es una fila (sus cifras a lo largo de las columnas)
 *  o una columna (a lo largo de las filas) del cruce con suma; lo que no está se omite. Mismo criterio que `graficos_del_cruce`. */
export function graficosDeCruce(ej: Ejecucion): GraficoCruce[] {
  const c = ej.resultado.cruce
  const cfg = ej.resultado.configuracion?.cruce
  if (!c || !c.sumas || !cfg?.graficar?.length) return []
  const sumas = c.sumas
  const filas = c.filas.map((f) => f.valor)
  const cols = c.columnas.map((x) => x.valor)
  const iu = ej.resultado.columnas.findIndex((x) => x.clave === 'unidad')
  const unidades = new Set(iu < 0 ? [] : ej.resultado.filas.map((f) => f[iu]).filter((u) => u !== null && u !== undefined && u !== '').map(String))
  const unidad = unidades.size === 1 ? [...unidades][0] : ''
  const salida: GraficoCruce[] = []
  for (const nombre of cfg.graficar.map(String)) {
    if (filas.includes(nombre)) {
      salida.push({ titulo: `${nombre}, por ${c.etiqueta_columnas.toLowerCase()}`, etiquetas: cols, valores: cols.map((k) => sumas[nombre]?.[k] ?? null), unidad })
    } else if (cols.includes(nombre)) {
      // Las filas que ya tienen su propio gráfico (el Perú) no entran: aplastarían a las demás (los departamentos).
      const de = filas.filter((f) => !cfg.graficar!.map(String).includes(f))
      salida.push({ titulo: `${nombre}, por ${c.etiqueta_filas.toLowerCase()}`, etiquetas: de, valores: de.map((f) => sumas[f]?.[nombre] ?? null), unidad })
    }
  }
  return salida
}

export function tablaDeCruce(ej: Ejecucion): TablaExportable | null {
  const c = ej.resultado.cruce
  if (!c) return null
  const ccfg = ej.resultado.configuracion?.cruce
  const corto = (v: string) => ccfg?.nombres?.[v] || v
  const cols = enOrdenDeNombres(c.columnas.map((x) => x.valor), ccfg?.nombres, ccfg?.orden_columnas)
  const [conColumna, conFila] = c.totales_cuadro ?? totalesDelCruce(ccfg, Boolean(c.cifras))
  const total = conColumna ? ['Total'] : []
  // Las columnas calculadas no tienen total por columna (2026-11-19).
  const calculadas = new Set(c.columnas.filter((x) => x.calculada).map((x) => x.valor))
  // Con `sumar`, cada celda es la suma del monto (una celda sin registros queda vacía, no en 0); sin él, cuántos registros.
  if (c.sumas) {
    const sumas = c.sumas
    return {
      nombre: `${ej.fuente.clave}-cruce-suma-${fechaCorta()}`,
      // Sin totales, cada celda es una cifra: no se dice «suma» (el mismo criterio que el PDF).
      titulo: c.titulo_cuadro || ccfg?.titulo || (conColumna || conFila ? `Suma de ${enFrase(conPeriodo(c.etiqueta_sumar ?? '', c.periodo))}: ${c.etiqueta_filas} × ${c.etiqueta_columnas}` : `${c.etiqueta_sumar ?? ''}: ${c.etiqueta_filas} × ${c.etiqueta_columnas}`),
      cabecera: [c.etiqueta_filas, ...cols.map(corto), ...total],
      filas: [...c.filas.map((f) => [corto(f.valor), ...cols.map((k) => (k in (sumas[f.valor] ?? {}) ? sumas[f.valor][k] : null)), ...(conColumna ? [c.totales_sumas_filas?.[f.valor] ?? 0] : [])]),
        ...(conFila ? [['Total', ...cols.map((k) => (calculadas.has(k) ? null : c.totales_sumas_columnas?.[k] ?? 0)), ...(conColumna ? [c.suma_total ?? 0] : [])]] : [])],
      nota: [ccfg?.nota ?? '', ej.resultado.filtros_texto ? `Filtros: ${ej.resultado.filtros_texto}` : '',
        c.sin_dato ? `${c.sin_dato} registro(s) sin ${enFrase(conPeriodo(c.etiqueta_sumar ?? '', c.periodo))}: no entran en la suma` : ''].filter(Boolean).join(' · '),
    }
  }
  return {
    nombre: `${ej.fuente.clave}-cruce-${fechaCorta()}`, titulo: c.titulo_cuadro || `${c.etiqueta_filas} × ${c.etiqueta_columnas}`,
    cabecera: [c.etiqueta_filas, ...cols, ...total],
    filas: [...c.filas.map((f) => [f.valor, ...cols.map((k) => c.celdas[f.valor]?.[k] ?? 0), ...(conColumna ? [c.totales_filas[f.valor] ?? 0] : [])]),
      ...(conFila ? [['Total', ...cols.map((k) => c.totales_columnas[k] ?? 0), ...(conColumna ? [Object.values(c.totales_filas).reduce((a, b) => a + b, 0)] : [])]] : [])],
    nota: ej.resultado.filtros_texto ? `Filtros: ${ej.resultado.filtros_texto}` : '',
  }
}

/** Los indicadores que se muestran y van al PDF: registros, sumas, faltantes. */
export function indicadoresDe(ej: Ejecucion): { etiqueta: string; valor: string | number }[] {
  const r = ej.resultado
  const etiqueta = (k: string) => r.columnas.find((c) => c.clave === k)?.etiqueta ?? k
  const salida: { etiqueta: string; valor: string | number }[] = [{ etiqueta: ej.fuente.objeto.endsWith('n') || ej.fuente.objeto.endsWith('s') ? `${ej.fuente.objeto}(es)` : `${ej.fuente.objeto}(s)`, valor: r.total }]
  for (const [k, n] of Object.entries(r.indicadores.numericos)) {
    const tipo = r.columnas.find((c) => c.clave === k)?.tipo ?? 'numero'
    const rotulo = conPeriodo(etiqueta(k), n.periodo)
    salida.push({ etiqueta: `Suma de ${rotulo}`, valor: formatear(n.suma, tipo) })
    salida.push({ etiqueta: `Promedio de ${rotulo} (${n.con_dato} con dato${n.de_otro_periodo ? `; ${n.de_otro_periodo} de otro periodo, sin sumar` : ''})`, valor: formatear(n.promedio, tipo) })
  }
  const faltan = Object.entries(r.indicadores.faltantes)
  if (faltan.length) salida.push({ etiqueta: 'Sin dato', valor: faltan.map(([k, n]) => `${etiqueta(k)}: ${n}`).join(' · ') })
  return salida
}

/** La configuración en la URL (`?c=`), para compartir un consolidado tal cual se armó. */
export function configuracionAUrl(c: Configuracion): string {
  return encodeURIComponent(JSON.stringify(c))
}
export function configuracionDeUrl(texto: string | null): Partial<Configuracion> | null {
  if (!texto) return null
  try {
    const c = JSON.parse(decodeURIComponent(texto)) as Partial<Configuracion>
    return c && typeof c === 'object' && typeof c.fuente === 'string' ? c : null
  } catch {
    return null
  }
}

/** «cui:2519492» → {campo, valor}; lo que no tenga esa forma, null. */
export function asuntoDe(texto: string | null): { campo: string; valor: string } | null {
  const m = /^([a-z_]+):(.+)$/.exec((texto ?? '').trim())
  return m ? { campo: m[1], valor: m[2].trim() } : null
}

/** Los operadores que caben en un campo según su tipo. */
export function operadoresPara(tipo: string): string[] {
  // «El último disponible» (2026-11-19): el periodo más reciente de cada serie; avanza solo cuando llega el siguiente.
  if (tipo === 'fecha') return ['mayor_igual', 'menor_igual', 'entre', 'igual', 'ultimo', 'vacio', 'no_vacio']
  if (tipo === 'numero' || tipo === 'monto') return ['mayor_igual', 'menor_igual', 'entre', 'igual', 'vacio', 'no_vacio']
  if (tipo === 'booleano') return ['igual']
  return ['contiene', 'igual', 'distinto', 'en', 'no_contiene', 'vacio', 'no_vacio']
}

export const fechaCorta = (d: Date = new Date()): string => d.toISOString().slice(0, 10)

/** El texto de un filtro para la persona (las pastillas del generador). */
export function textoFiltro(f: Filtro, fuente: Fuente | undefined, etiquetas: Record<string, string>): string {
  const c = fuente?.campos.find((x) => x.clave === f.campo)
  const campo = (f.etiquetas?.length && c?.etiqueta_filtro) || c?.etiqueta || f.campo
  const op = etiquetas[f.op] ?? f.op
  if (f.op === 'ultimo') return `${campo}: el último disponible${fuente?.series?.length ? ' de cada serie' : ''}`
  if (f.op === 'vacio' || f.op === 'no_vacio') return `${campo} ${op}`
  // Lo elegido de un catálogo, por sus nombres (no por sus claves).
  if (f.etiquetas?.length) return `${campo}: ${f.etiquetas.length > 3 ? `${f.etiquetas.slice(0, 3).join('; ')} y ${f.etiquetas.length - 3} más` : f.etiquetas.join('; ')}`
  if (f.op === 'entre' && Array.isArray(f.valor)) return `${campo} entre ${String(f.valor[0] ?? '')} y ${String(f.valor[1] ?? '')}`
  return `${campo} ${op} ${Array.isArray(f.valor) ? f.valor.join(', ') : String(f.valor ?? '')}`
}

// --- Los CUI priorizados (2026-11-08; punku/priorizacion.py, el predefinido `cui_priorizados`) ---------------------------

/** El color del semáforo de viabilidad por su etiqueta («Verde», «Ámbar», «Rojo»); null si no es un semáforo. */
export function colorSemaforo(valor: Celda): 'verde' | 'ambar' | 'rojo' | null {
  const t = String(valor ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim()
  return t === 'verde' || t === 'ambar' || t === 'rojo' ? t : null
}

/** Las columnas que la tabla en pantalla no pinta aparte (sí se exportan): el motivo del semáforo, que va bajo el color, y
 *  el bloque, que se vuelve una fila de título. Solo si la columna que las acompaña está. */
export function columnasFundidas(claves: string[]): Set<number> {
  const s = new Set<number>()
  if (claves.includes('viabilidad') && claves.includes('viabilidad_motivo')) s.add(claves.indexOf('viabilidad_motivo'))
  if (claves.includes('bloque')) s.add(claves.indexOf('bloque'))
  return s
}

/** Dónde empieza cada bloque de la tabla (la región, «Otras regiones de interés»): {fila: «Ayacucho · 16»}. Solo cuando la
 *  tabla lleva la columna `bloque` y va ordenada por prioridad o por bloque (si no, los cortes serían ruido). */
export function cortesDeBloque(r: Pick<Resultado, 'columnas' | 'filas' | 'configuracion'>): Map<number, string> {
  const cortes = new Map<number, string>()
  const i = r.columnas.findIndex((c) => c.clave === 'bloque')
  if (i < 0 || !['prioridad', 'bloque'].includes(r.configuracion.orden?.[0]?.campo ?? '')) return cortes
  const cuenta = new Map<string, number>()
  r.filas.forEach((f) => { const b = String(f[i] ?? ''); cuenta.set(b, (cuenta.get(b) ?? 0) + 1) })
  let anterior: string | null = null
  const vistos = new Set<string>()
  for (const [n, f] of r.filas.entries()) {
    const b = String(f[i] ?? '')
    if (b !== anterior) {
      // Ordenada a mano, una fila puede quedar entre las de otro bloque: entonces no hay bloques que titular.
      if (vistos.has(b)) return new Map()
      vistos.add(b)
      cortes.set(n, `${b || 'Sin bloque'} · ${cuenta.get(b)}`)
    }
    anterior = b
  }
  return cortes
}

/** ORDENAR A MANO (2026-11-10; un asesor: «permitiendo ordenar manualmente por el usuario»): el orden de los ids de la tabla
 *  con la fila `i` movida `delta` puestos (−1 sube, +1 baja), acotado a la tabla. Lo que vuelve es el `orden_manual`
 *  entero: el motor reparte esos puestos (tiqsi `con_orden_manual`). */
export function moverFila(ids: string[], i: number, delta: number): string[] {
  const j = Math.max(0, Math.min(ids.length - 1, i + delta))
  const salida = [...ids]
  if (i < 0 || i >= ids.length || i === j) return salida
  const [x] = salida.splice(i, 1)
  salida.splice(j, 0, x)
  return salida
}

/** El resultado con sus filas en otro orden (los ids dados primero, en ese orden; las que no estén, después): mientras el
 *  motor recalcula un orden a mano, la tabla ya se ve como quedó (sin esperar a cada flecha). */
export function enOrden(r: Resultado, orden: string[] | null): Resultado {
  const ids = r.ids
  if (!orden || !ids) return r
  const pos = new Map(ids.map((id, i) => [id, i]))
  const pedidos = new Set(orden)
  const idx = [...orden.filter((id) => pos.has(id)).map((id) => pos.get(id)!), ...ids.map((_, i) => i).filter((i) => !pedidos.has(ids[i]))]
  return { ...r, filas: idx.map((i) => r.filas[i]), enlaces: idx.map((i) => r.enlaces[i]), procedencias: idx.map((i) => r.procedencias[i]), ids: idx.map((i) => ids[i]) }
}

/** La configuración con un registro AGREGADO A MANO (sin repetirlo) o sin él (también fuera del orden a mano). */
export function conAgregado(c: Configuracion, id: string): Configuracion {
  return { ...c, agregados: [...(c.agregados ?? []).filter((x) => x !== id), id] }
}
export function sinAgregado(c: Configuracion, id: string): Configuracion {
  return { ...c, agregados: (c.agregados ?? []).filter((x) => x !== id), orden_manual: (c.orden_manual ?? []).filter((x) => x !== id) }
}

/** El id de la ficha de caso de una fila, por su enlace (`/recibidos?vista=casos&caso=12`); null si no es un caso. */
export function casoDeEnlace(enlace?: string | null): number | null {
  const m = /[?&]vista=casos&caso=(\d+)/.exec(enlace ?? '') ?? /[?&]caso=(\d+)/.exec(enlace ?? '')
  return m ? Number(m[1]) : null
}

/** La columna que marca las filas de proyecto de inversión en una tabla de fichas de caso: `bloque` (la región o «otras
 *  regiones de interés»; vacío en lo que no es CUI) o, en un consolidado guardado antes del 2026-11-10, `viabilidad`. */
export function columnaCui(claves: string[]): number {
  const b = claves.indexOf('bloque')
  return b >= 0 ? b : claves.indexOf('viabilidad')
}

/** Los CUI de una tabla de fichas de caso, en su orden (el de prioridad), para un oficio con varios CUI (2026-11-09): solo
 *  las filas de proyecto de inversión y con su ficha en el enlace. `detalle`: con los términos del MEF (estado, situación,
 *  fase) y el distrito, en una línea (2026-11-10, sin los colores del semáforo). */
export function cuisDeResultado(r: Pick<Resultado, 'columnas' | 'filas' | 'enlaces'>): { id: number; clave: string; titulo: string; detalle: string }[] {
  const i = (k: string) => r.columnas.findIndex((c) => c.clave === k)
  const marca = columnaCui(r.columnas.map((c) => c.clave))
  const [iClave, iTitulo, iDistrito] = [i('clave'), i('titulo'), i('distrito')]
  const iMef = [i('datos_estado_inversion'), i('datos_situacion_viabilidad'), i('datos_fase_ciclo')]
  if (marca < 0) return []
  const salida: { id: number; clave: string; titulo: string; detalle: string }[] = []
  r.filas.forEach((f, n) => {
    const id = casoDeEnlace(r.enlaces[n])
    if (id === null || esFaltante(f[marca])) return
    const texto = (k: number) => (k >= 0 && !esFaltante(f[k]) ? String(f[k]) : '')
    salida.push({ id, clave: texto(iClave), titulo: texto(iTitulo), detalle: [...iMef.map(texto), texto(iDistrito)].filter(Boolean).join(' · ') })
  })
  return salida
}

/** Un código para agregar a mano y lo que su fila trae (el monto de la relación de la entidad). */
export interface CodigoPegado { codigo: string; extra: Record<string, string> }

// Un monto al comienzo de la celda (lo que siga, como «Desactivado», es una nota).
const RE_MONTO = /^(?:S\/\s*)?((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)(?:\.?\s|\.?$)/

/** LOS CÓDIGOS DE LO QUE SE PEGA en «Agregar» (2026-11-10; un asesor pasó su relación de CUI en un Word): una lista
 *  escrita a mano («2620966, 2194679») o filas copiadas de un cuadro (celdas separadas por tabuladores: N°, distrito,
 *  proyecto, CUI, monto). En las filas del cuadro, el código es la celda de cinco a ocho cifras y, si la fila trae un solo
 *  código, su monto va con él. En texto suelto solo cuentan los números de siete cifras que no son parte de otra cosa
 *  («R-0501262» no es un CUI), salvo que la línea sea solo números. Sin repetidos, en su orden. */
export function codigosPegados(texto: string): CodigoPegado[] {
  const salida: CodigoPegado[] = []
  const vistos = new Set<string>()
  const poner = (codigo: string, extra: Record<string, string> = {}) => {
    if (vistos.has(codigo)) return
    vistos.add(codigo)
    salida.push({ codigo, extra })
  }
  for (const linea of texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
    if (linea.includes('\t')) {
      const celdas = linea.split('\t').map((c) => c.trim())
      const codigos = celdas.filter((c) => /^\d{5,8}$/.test(c))
      const monto = celdas.filter((c) => !/^\d{5,8}$/.test(c)).map((c) => RE_MONTO.exec(c)?.[1]).find((m) => m && /[.,]/.test(m))
      for (const c of codigos) poner(c, codigos.length === 1 && monto ? { monto_despacho: monto } : {})
    } else if (!/[A-Za-zÁÉÍÓÚÑáéíóúñ]/.test(linea)) {
      for (const c of linea.split(/[\s,;/]+/).filter((t) => /^\d{5,8}$/.test(t))) poner(c)
    } else {
      for (const m of linea.matchAll(/(?<![\w-])\d{7}(?![\w-])/g)) poner(m[0])
    }
  }
  return salida
}

// --- los consolidados VINCULADOS A UN DOCUMENTO (2026-11-12; `/api/consolidados/documentos/*`) ----------------------------

/** Los TEMAS que en «Consolidados» son una sola entrada con su laboratorio (Edison, 2026-11-12: «la caja Proyectos de
 *  inversión debe ser una entrada… dentro, un laboratorio que genera consolidados únicos por documento»). */
export const TEMAS_LABORATORIO = ['1', '5'] as const

export interface TablaDocumento { rotulos: Record<string, string>; total: boolean; numerar: boolean; titulo: string; fuente: string }
export interface Vinculado {
  id: number; documento: string; nombre: string; configuracion: Configuracion; tabla: TablaDocumento; excluidos: string[]
  origen: string; tema: string; version: number; congelado: boolean; actualizado_en: string | null
  actualizado_por_nombre?: string; documento_numero?: string; documento_asunto?: string; documento_estado?: string; documento_existe?: boolean
  ids?: string[]; total?: number
}
/** Un nodo `table` del editor (el formato de Gestión documental). */
export interface NodoTabla { type: 'table'; attrs: Record<string, unknown>; content: unknown[] }
export interface FilaVinculada { id: string; rotulo: string; quitada: boolean }
export interface RespuestaVinculado {
  consolidado: Vinculado; nodo: NodoTabla; filas: FilaVinculada[]
  fuente: { clave: string; nombre: string; campos: { clave: string; etiqueta: string; tipo: string }[]; agregar?: string }
  documento?: { estado: string; mensaje: string }
}

/** Las columnas del cuadro de un oficio con varios CUI (punku/oficios_cui.py `COLUMNAS_CUADRO`) en los campos de la fuente
 *  «casos»: así el consolidado del oficio arma la misma tabla. Las que la fuente no tenga se omiten. */
// El monto, la entidad y el proyecto, con la regla del cuadro (2026-11-12; punku/consolidados.py `columnas_oficio`): el monto del
// despacho o, si falta, el costo según el MEF; la unidad ejecutora o la entidad; el nombre del MEF o el título.
export const COLUMNA_OFICIO_A_CAMPO: Record<string, string> = {
  distrito: 'distrito', provincia: 'provincia', proyecto: 'proyecto_oficio', cui: 'clave', monto: 'monto_oficio', monto_mef: 'datos_monto_inversion',
  pim: 'datos_pim_anio', entidad: 'entidad_oficio', fase: 'datos_fase_ciclo', situacion: 'datos_situacion_invierte', expediente: 'datos_expediente_tecnico',
  viabilidad: 'semaforo',
}
export const ROTULOS_OFICIO: Record<string, string> = {
  clave: 'Código único de inversión', proyecto_oficio: 'Proyecto de inversión', distrito: 'Distrito', provincia: 'Provincia', monto_oficio: 'Monto (S/)',
  datos_monto_inversion: 'Costo actualizado según el MEF (S/)', datos_pim_anio: 'PIM del año (S/)', entidad_oficio: 'Entidad o unidad ejecutora',
  datos_fase_ciclo: 'Fase', datos_situacion_invierte: 'Situación en Invierte.pe', datos_expediente_tecnico: 'Expediente técnico', semaforo: 'Semáforo',
}

/** El consolidado del oficio con varios CUI que acaba de crearse (puro): la configuración del Generador con las columnas del
 *  cuadro y, como quitadas, las filas de la tabla que no fueron al oficio; las del oficio que la tabla no tenía, agregadas. */
export function consolidadoDelOficio(config: Configuracion, idsTabla: string[], idsOficio: string[], columnasOficio: string[], campos: string[]):
  { configuracion: Configuracion; excluidos: string[]; rotulos: Record<string, string> } {
  const validos = new Set(campos)
  const columnas = (columnasOficio.length ? columnasOficio : ['distrito', 'proyecto', 'cui', 'monto'])
    .map((c) => COLUMNA_OFICIO_A_CAMPO[c]).filter((c): c is string => Boolean(c) && validos.has(c))
  const enOficio = new Set(idsOficio)
  const enTabla = new Set(idsTabla)
  const agregados = [...new Set([...(config.agregados ?? []), ...idsOficio.filter((i) => !enTabla.has(i))])]
  const rotulos = Object.fromEntries(columnas.filter((c) => ROTULOS_OFICIO[c]).map((c) => [c, ROTULOS_OFICIO[c]]))
  return {
    configuracion: { ...config, columnas: columnas.length ? columnas : config.columnas, agregados, orden_manual: idsOficio, agrupar: null, cruce: null },
    excluidos: idsTabla.filter((i) => !enOficio.has(i)), rotulos,
  }
}

/** ¿El documento debe poner al día su tabla? (puro) Solo si el consolidado tiene una versión más nueva que la que muestra. */
export const tablaAtrasada = (versionEnDocumento: unknown, versionConsolidado: number): boolean =>
  Number(versionEnDocumento || 0) < versionConsolidado
