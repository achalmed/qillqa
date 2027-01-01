/**
 * CONTACTOS del directorio (2026-10-13) — la lógica pura de la lista al estilo de Google Contacts:
 * la letra de cada nombre, los grupos por letra con «Favoritos» arriba, el color del avatar, la
 * búsqueda sin tildes y los enlaces de Llamar y WhatsApp. Sin React ni MUI: lo prueban
 * `pruebas/contactos.test.ts` con `node --test`. El lugar por ubigeo (2026-10-27) vive en `lugar.ts`.
 */
import { tipoUno } from '../../directorio.ts'
import { claveLugar, estructurado, lugarBreve, tituloLugar, type ConLugar } from './lugar.ts'

/** Lo mínimo de una persona que usa la lista (directorio.ts → Persona). */
export interface ContactoLista {
  id: number
  nombre: string
  cargo: string
  institucion_id: number | null
  celular: string
  telefono: string
  email: string
  email_alterno: string
  area?: string
  oficina?: string
  anexo?: string
  notas?: string
  activo: boolean
  etiquetas?: string[]
  favorito?: boolean
  /** Destacado de quien mira (2026-10-27): se resalta dentro de su grupo, sin subir a Favoritos. */
  destacado?: boolean
  /** Registro de visitas y gremios (2026-10-22): de dónde es, su organización fuera del directorio y sus visitas. */
  lugar?: string
  organizacion?: string
  /** Las siglas de la organización aparte de su nombre (2026-10-27). */
  organizacion_siglas?: string
  /** El cargo en la organización, aparte del de la institución (`cargo`; 2026-10-27). */
  organizacion_cargo?: string
  /** Lugar por ubigeo (2026-10-27): detrás de `lugar`; la lista agrupa y filtra por el distrito (lugar.ts). */
  departamento?: string
  provincia?: string
  distrito?: string
  centro_poblado?: string
  direccion?: string
  ubigeo?: string
  celular2?: string
  formacion?: string
  dni?: string
  visitas?: number
  ultima_visita?: string
}

/** Las ETIQUETAS PROPUESTAS (2026-10-22, la secretaria: «etiquetas como visita, representante estudiantil…, ya listas
 *  para elegir desde Agregar contacto, sutiles pero elegantes»). Se eligen con un toque; se puede crear otra. El color
 *  es un punto tenue, no un fondo.
 *
 *  Revisadas el 2026-10-27 (Edison: «etiquetas como Distrito Carmen Alto o Provincia Huamanga ya no sirven: eso lo
 *  cumple el lugar; deben ser las que realmente sirvan, pocas, no abrumar»): una etiqueta dice la RELACIÓN de la
 *  persona con el despacho o su papel, nunca dónde está (lugar), en qué sector ni en qué tipo de entidad (eso lo dicen
 *  el lugar y la institución, y la lista agrupa y filtra por ellos). Salieron «Educación» y «Salud» (sector de la
 *  institución) y «Ciudadano» (es «Sin organización»); entraron «Funcionario público» y «Por confirmar». */
export const ETIQUETAS_PROPUESTAS: { nombre: string; ayuda: string; color: string }[] = [
  { nombre: 'Visita a la entidad', ayuda: 'Vino a la entidad o a la oficina', color: '#806121' },
  { nombre: 'Semana de representación', ayuda: 'Lo conocimos en una semana de representación', color: '#806121' },
  { nombre: 'Autoridad local', ayuda: 'Alcaldes, regidores, gobernadores, tenientes gobernadores', color: '#7D6A60' },
  { nombre: 'Funcionario público', ayuda: 'Funcionarios y servidores de una entidad del Estado', color: '#6A7A94' },
  { nombre: 'Dirigente vecinal', ayuda: 'Barrios, asentamientos, juntas vecinales, comunidades', color: '#6F8A72' },
  { nombre: 'Gremio o sindicato', ayuda: 'Sindicatos, gremios, colegios profesionales', color: '#7A6A8C' },
  { nombre: 'Organización social', ayuda: 'Asociaciones, comedores, rondas, clubes de madres', color: '#5E7A7B' },
  { nombre: 'Representante estudiantil', ayuda: 'Consejos, centros y federaciones de estudiantes', color: '#6A7A94' },
  { nombre: 'Prensa', ayuda: 'Radios, periódicos y páginas', color: '#5E5E63' },
  { nombre: 'Por confirmar', ayuda: 'Algún dato de la ficha está por verificar', color: '#5E5E63' },
]

/** Una etiqueta que repite lo que ya dice el lugar («Distrito Carmen Alto», «Provincia Huamanga», «Región Ayacucho»):
 *  no se propone ni se muestra para elegir; el script `scripts/depurar_etiquetas.py` la pasa al lugar. */
export const esEtiquetaDeLugar = (nombre: string): boolean => /^(distrito|provincia|departamento|region|regi\u00f3n) /.test(plano(nombre))

/** El color de una etiqueta (las propuestas tienen el suyo; otra, el gris). */
export function colorEtiqueta(nombre: string): string {
  const k = plano(nombre)
  return ETIQUETAS_PROPUESTAS.find((e) => plano(e.nombre) === k)?.color ?? '#8A8A8E'
}

/** Sin tildes y en minúsculas, pero la «ñ» se queda (es otra letra en español). */
export function plano(texto: string): string {
  return (texto ?? '')
    .toLowerCase()
    .replace(/ñ/g, '\u0001')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\u0001/g, 'ñ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** La letra del encabezado: A…Z y Ñ; lo que no empieza con letra va en «#». */
export function letraDe(nombre: string): string {
  const c = plano(nombre).charAt(0)
  if (c === 'ñ') return 'Ñ'
  return /[a-z]/.test(c) ? c.toUpperCase() : '#'
}

/** La inicial del avatar (una sola letra, como Google). */
export function inicial(nombre: string): string {
  const c = (nombre ?? '').trim().charAt(0)
  return c ? c.toLocaleUpperCase('es') : '·'
}

/** Orden del español: «Ñ» después de «N», «#» al final. */
export function compararNombres(a: string, b: string): number {
  const la = letraDe(a)
  const lb = letraDe(b)
  if (la !== lb) {
    if (la === '#') return 1
    if (lb === '#') return -1
  }
  return a.localeCompare(b, 'es', { sensitivity: 'base' })
}

// Lo que no es el nombre de una persona: una institución, un número, «Contacto de…».
const NO_PERSONA = /\d|^(centro|consejo|federaci|instituto|instituci|i\.\s?e\.|escuela|colegio|copias|contacto|chofer|representante|licenciad|municipal|gobierno|direcci|red |sindicato|asociaci|frente|universidad|unidad|oficina|programa|buz[oó]n|cuentas)/i
const TITULOS = /^(dr|dra|mg|ing|prof|lic|abog|sr|sra|srta|cpc|arq|econ)\.?$/i
const TRATAMIENTO_DELANTE: [RegExp, string][] = [
  [/^(señorita|srta\.?)\s+/i, 'Señorita:'], [/^(señora|sra\.?)\s+/i, 'Señora:'], [/^(señores|sres\.?)\s+/i, 'Señores:'],
  [/^(señoras|sras\.?)\s+/i, 'Señoras:'], [/^(señor|sr\.?)\s+/i, 'Señor:'],
  // Títulos (2026-10-27): lo mismo que `contactos.separar_titulo` del servidor.
  [/^(dra\.?|doctora)\s+/i, 'Doctora:'], [/^(dr\.?|doctor)\s+/i, 'Doctor:'], [/^(mg\.?|mgtr\.?|mag\.?|mtr\.?|magíster|magister)\s+/i, 'Magíster:'],
  [/^(ing\.?|ingeniero)\s+/i, 'Ingeniero:'], [/^ingeniera\s+/i, 'Ingeniera:'], [/^(lic\.?|licenciado)\s+/i, 'Licenciado:'], [/^licenciada\s+/i, 'Licenciada:'],
  [/^(prof\.?|profesor)\s+/i, 'Profesor:'], [/^profesora\s+/i, 'Profesora:'], [/^(abog\.?|abg\.?|abogado)\s+/i, 'Abogado:'], [/^abogada\s+/i, 'Abogada:'],
  [/^(arq\.?|arquitecto)\s+/i, 'Arquitecto:'], [/^(econ\.?|economista)\s+/i, 'Economista:'], [/^(cpc\.?)\s+/i, 'Contador:'],
]

/** Un tratamiento escrito delante del nombre («Señora Ana Quispe», «Sr. Beto») se saca a su propio campo (2026-10-27,
 *  Edison: «su tratamiento no debe estar junto con su nombre»). Devuelve el tratamiento con dos puntos y el nombre limpio. */
export function separarTratamiento(texto: string): { tratamiento: string; nombre: string } {
  const t = (texto ?? '').trimStart()
  for (const [re, tratamiento] of TRATAMIENTO_DELANTE) {
    if (re.test(t)) return { tratamiento, nombre: t.replace(re, '') }
  }
  return { tratamiento: '', nombre: texto ?? '' }
}

/** Nombres y apellidos a partir del nombre completo de siempre (2026-10-23, para el formulario de dos campos): en el
 *  Perú, los dos últimos son los apellidos («Lourdes del Carmen Vigil Mamani» → «Lourdes del Carmen» · «Vigil Mamani»);
 *  con dos palabras, una y una; el título («Dr.») queda en los nombres. Lo que no parece una persona va entero en
 *  `nombres`. Solo propone: se guarda cuando la persona del equipo guarda la ficha. */
export function partirNombre(nombre: string): { nombres: string; apellidos: string } {
  const limpio = (nombre ?? '').replace(/\s+/g, ' ').trim()
  if (!limpio || NO_PERSONA.test(limpio) || limpio.includes(',')) {
    // «Pérez Quispe, Juan»: lo de antes de la coma son los apellidos.
    const coma = limpio.split(',').map((x) => x.trim())
    if (coma.length === 2 && coma[0] && coma[1] && !NO_PERSONA.test(limpio)) return { nombres: coma[1], apellidos: coma[0] }
    return { nombres: limpio, apellidos: '' }
  }
  const palabras = limpio.split(' ')
  const sinTitulo = palabras.filter((w, i) => !(i === 0 && TITULOS.test(w)))
  if (sinTitulo.length < 2) return { nombres: limpio, apellidos: '' }
  const n = sinTitulo.length >= 3 ? 2 : 1
  const apellidos = palabras.slice(-n).join(' ')
  return { nombres: palabras.slice(0, palabras.length - n).join(' '), apellidos }
}

/** Cómo se agrupa la lista: por letra (como Google), por institución, organización, lugar, etiqueta, carrera o por la
 *  última visita (2026-10-23: institución, etiqueta y carrera, a pedido de Edison); desde el 2026-10-27 también por
 *  departamento, provincia y distrito (los campos de ubigeo) y por el sector y el tipo de la institución, y en DOS
 *  niveles («Agrupar» y «Luego por»: lugares por organización, organizaciones por lugar, etiquetas por distrito…). */
export type Agrupacion = 'letra' | 'institucion' | 'organizacion' | 'lugar' | 'departamento' | 'provincia' | 'distrito'
  | 'sector' | 'tipo' | 'etiqueta' | 'formacion' | 'visita'

/** Lo que la lista sabe de una institución: el nombre (o las siglas) para «Por institución», y su sector y tipo para
 *  agrupar por ellos. Basta un texto si solo se quiere el nombre. */
export type InfoInstitucion = string | { nombre: string; siglas?: string; sector?: string; tipo?: string } | null | undefined
export type Instituciones = (id: number | null) => InfoInstitucion

/** Lo que `entidadDe` necesita de cada institución del directorio. */
export interface NodoInstitucion { id: number; nombre: string; siglas?: string; sector?: string; tipo?: string; parent_id: number | null; categoria?: string }

/** Las categorías del ROF que son una UNIDAD dentro de su entidad (una gerencia, una subgerencia, una oficina de apoyo):
 *  quien trabaja ahí es de la entidad. Lo adscrito, lo desconcentrado, los programas y los proyectos son entidades con
 *  nombre propio y se quedan como están. */
export const CATEGORIAS_UNIDAD = new Set(['alta_direccion', 'organo_linea', 'organo_apoyo', 'organo_asesoramiento', 'organo_control',
  'organo_resolutivo', 'organo_especializado', 'organo_defensa', 'unidad_organica', 'comision'])

/** La ENTIDAD de una institución (2026-11-14, Edison ante la lista «Por institución» llena de subgerencias sueltas: «moverlas a
 *  su respectiva institución»): se sube por `parent_id` mientras el nodo sea una unidad del organigrama. La Subgerencia de
 *  Desarrollo Humano da el Gobierno Regional de Ayacucho; una municipalidad distrital, ella misma. Pura. */
export function entidadDe<T extends NodoInstitucion>(id: number | null, porId: ReadonlyMap<number, T>): T | null {
  let actual = id ? porId.get(id) ?? null : null
  const vistos = new Set<number>()
  while (actual && actual.parent_id && CATEGORIAS_UNIDAD.has(actual.categoria ?? '') && !vistos.has(actual.id)) {
    vistos.add(actual.id)
    const padre = porId.get(actual.parent_id)
    if (!padre) break
    actual = padre
  }
  return actual
}

/** Lo que la lista agrupa de la institución de un contacto: su ENTIDAD (nombre, siglas, sector y tipo), para que «Por
 *  institución», «Por sector» y «Por tipo» no repartan a la gente de una misma entidad entre sus subgerencias. */
export function infoEntidad<T extends NodoInstitucion>(id: number | null, porId: ReadonlyMap<number, T>): InfoInstitucion {
  const e = entidadDe(id, porId)
  return e ? { nombre: e.nombre, siglas: e.siglas, sector: e.sector, tipo: e.tipo } : null
}

/** ¿La institución del contacto es una unidad de otra entidad? Entonces la línea gris la nombra aunque el grupo sea la
 *  entidad («Subgerente · Subgerencia de Desarrollo Humano»). */
export const esUnidad = (inst?: { parent_id?: number | null; categoria?: string } | null): boolean =>
  Boolean(inst?.parent_id && CATEGORIAS_UNIDAD.has(inst.categoria ?? ''))

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

/** «2026-10-16» → «Octubre de 2026». */
export function mesDe(iso: string): string {
  const m = /^(\d{4})-(\d{2})/.exec(iso ?? '')
  if (!m) return ''
  const mes = MESES[Number(m[2]) - 1] ?? ''
  return mes ? `${mes.charAt(0).toUpperCase()}${mes.slice(1)} de ${m[1]}` : ''
}

export interface Grupo<T> {
  clave: string
  titulo: string
  /** Todos los contactos del grupo (también cuando hay subgrupos: la vista pinta los subgrupos y cuenta con esto). */
  contactos: T[]
  /** El segundo nivel («Luego por»), si se pidió: cada contacto del grupo está en uno de ellos (en varios, por etiqueta). */
  subgrupos?: Grupo<T>[]
  /** Tras `recortar`: cuántos contactos tiene el grupo entero (aunque se pinten menos) y si está cerrado. */
  n?: number
  cerrado?: boolean
}

/** La clave con que se recuerda si un grupo o subgrupo está cerrado: la del grupo, «grupo›subgrupo» o, en el tercer
 *  nivel («Y por», 2026-11-14), «grupo›subgrupo›subsubgrupo». */
export const claveCierre = (...ruta: string[]): string => ruta.join('›')

// EL ORDEN POR JERARQUÍA dentro de una entidad (2026-12-13, Edison: «¿puedo ordenar de acuerdo a su jerarquía? Ahora
// están ordenados alfabéticamente; ese orden debe ser por cada entidad u organización»). El rango sale del cargo: quien
// encabeza va primero, después quien dirige una parte, y al final el personal. Un cargo que empieza por «sub», «vice» o
// «adjunto» baja medio escalón; uno «(e)» o encargado vale lo que su cargo.
const ESCALONES: [number, RegExp][] = [
  [10, /^(president[ea]|gobernador|alcalde|ministr[oa]|rector|congresista|contralor|fiscal de la nacion|defensor[a]? del pueblo|titular|obispo|arzobispo|prefect[oa])/],
  [20, /^(gerent[ea] general|director[a]? general|director[a]? ejecutiv[oa]|director[a]? regional|director[a]? nacional|secretari[oa] general|administrador[a]? general|comandante general|jef[ea] institucional|jef[ea] zonal|jef[ea] de la unidad zonal|superintendente|intendente|coordinador[a]? general)/],
  [30, /^(vicepresident[ea]|vicegobernador|teniente alcalde|vicerrector|viceministr[oa]|regidor|consejer[oa]|decan[oa]|comisari[oa]|juez|jueza|fiscal)/],
  [40, /^(gerent[ea]|director|procurador|secretari[oa] tecnic[oa]|jef[ea] de gabinete)/],
  [50, /^(subgerent[ea]|subdirector|jef[ea]|responsable|coordinador|administrador|secretari[oa]|tesorer[oa]|fiscalizador|vocal)/],
  [60, /^(especialista|asesor|analista|supervisor|residente|inspector|abogad[oa]|ingenier[oa]|medic[oa]|contador|economista|docente|profesor)/],
  [70, /^(asistente|tecnic[oa]|auxiliar|trabajador|operari[oa]|chofer|practicante|apoyo|miembro|integrante|delegad[oa])/],
]

/** El escalón de un cargo: menor = más arriba; 90 si no se reconoce o no hay cargo. Vale en masculino y en femenino,
 *  con «(e)» o «encargado de», y con «sub gerente» escrito en dos palabras. Pura. */
export function rangoDeCargo(cargo: string | null | undefined): number {
  const t = (cargo ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/\(e\)/g, ' ').replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/^encargad[oa] (de la|del|de) /, '').replace(/^(sub|vice) /, '$1')
  if (!t) return 90
  for (const [n, patron] of ESCALONES) if (patron.test(t)) return n
  return 90
}

/** Los contactos por jerarquía de su cargo; a igual escalón, como venían (por nombre). Pura. */
export function ordenarPorJerarquia<T extends { cargo: string; organizacion_cargo?: string }>(lista: readonly T[]): T[] {
  const rango = (c: T) => Math.min(rangoDeCargo(c.cargo), rangoDeCargo(c.organizacion_cargo))
  return lista.map((c, i) => ({ c, i, r: rango(c) })).sort((a, b) => a.r - b.r || a.i - b.i).map((x) => x.c)
}

/** Los grupos con sus contactos por jerarquía donde `aplica(clave del grupo)`; solo en los que no tienen subgrupos
 *  (ahí es donde se ven las filas). «Favoritos» queda como está. Pura. */
export function conJerarquia<T extends { cargo: string; organizacion_cargo?: string }>(grupos: Grupo<T>[], aplica: (clave: string) => boolean, ruta: string[] = []): Grupo<T>[] {
  return grupos.map((g) => {
    const r = [...ruta, g.clave]
    if (g.subgrupos) return { ...g, subgrupos: conJerarquia(g.subgrupos, aplica, r) }
    return g.clave !== 'favoritos' && aplica(claveCierre(...r)) ? { ...g, contactos: ordenarPorJerarquia(g.contactos) } : g
  })
}

/** Hasta cuántos contactos una lista se muestra abierta (2026-10-28, Edison: «cuando son muchos, como Huamanga, todo
 *  cerrado; cuando son pocos, abierto»): unas dos pantallas de filas. */
export const UMBRAL_ABIERTO = 30

/** Los grupos que empiezan cerrados: los de primer nivel si la lista pasa del umbral y hay más de uno («Favoritos»,
 *  nunca); los subgrupos de un grupo que pasa del umbral y tiene más de uno. Quien abre o cierra a mano manda sobre esto. */
export function cerradosDeFabrica<T extends ContactoLista>(grupos: Grupo<T>[], umbral = UMBRAL_ABIERTO): Set<string> {
  const s = new Set<string>()
  const propios = grupos.filter((g) => g.clave !== 'favoritos')
  const total = new Set(propios.flatMap((g) => g.contactos.map((c) => c.id))).size
  // En cada nivel de abajo, lo mismo: un grupo grande con varios subgrupos los muestra cerrados.
  const bajar = (g: Grupo<T>, ruta: string[]) => {
    if ((g.subgrupos?.length ?? 0) > 1 && g.contactos.length > umbral) for (const sub of g.subgrupos!) s.add(claveCierre(...ruta, sub.clave))
    for (const sub of g.subgrupos ?? []) bajar(sub, [...ruta, sub.clave])
  }
  for (const g of propios) {
    if (propios.length > 1 && total > umbral) s.add(claveCierre(g.clave))
    bajar(g, [g.clave])
  }
  return s
}



/** El rótulo del grupo de quien no tiene el dato (siempre al final de su nivel). */
export const SIN_DATO: Record<Exclude<Agrupacion, 'letra' | 'visita'>, string> = {
  lugar: 'Sin lugar', departamento: 'Sin departamento', provincia: 'Sin provincia', distrito: 'Sin distrito',
  organizacion: 'Sin organización', institucion: 'Sin institución', sector: 'Sin sector', tipo: 'Sin tipo de institución',
  etiqueta: 'Sin etiqueta', formacion: 'Sin carrera',
}

export const infoDe = (institucion: Instituciones, id: number | null) => {
  const i = institucion(id)
  return typeof i === 'string' ? { nombre: i } : i ?? null
}

/** El valor (o los valores: por etiqueta, uno por etiqueta) por el que un contacto cae en un grupo de ese modo; «» = sin dato. */
export function valoresDe<T extends ContactoLista>(c: T, modo: Exclude<Agrupacion, 'letra' | 'visita'>, institucion: Instituciones): string[] {
  if (modo === 'etiqueta') return c.etiquetas?.length ? c.etiquetas : ['']
  const inst = infoDe(institucion, c.institucion_id)
  const limpio = (s?: string) => (s ?? '').trim()
  // Provincia y distrito llevan el nivel de arriba porque se repiten entre departamentos («Lima, Lima»; tres «San Juan Bautista»).
  const con = (a?: string, b?: string) => (limpio(a) ? [limpio(a), limpio(b)].filter(Boolean).join(', ') : '')
  const v = modo === 'lugar' ? tituloLugar(c)
    : modo === 'departamento' ? limpio(c.departamento)
    : modo === 'provincia' ? con(c.provincia, c.departamento)
    : modo === 'distrito' ? con(c.distrito, c.provincia)
    // Sin organización, por mientras, su institución (2026-10-28, Edison): «Sin organización» queda solo para quien no tiene ninguna.
    : modo === 'organizacion' ? limpio(c.organizacion) || limpio(inst?.nombre)
    : modo === 'formacion' ? limpio(c.formacion)
    : modo === 'sector' ? limpio(inst?.sector)
    : modo === 'tipo' ? (limpio(inst?.tipo) ? tipoUno(limpio(inst?.tipo)) : '')
    : limpio(inst ? inst.siglas || inst.nombre : '')
  return [v]
}

/** Por un dato, en orden alfabético; lo que no lo tiene, al final. Por etiqueta, un contacto sale en cada una. */
function agruparPorDato<T extends ContactoLista>(ordenados: T[], modo: Exclude<Agrupacion, 'letra' | 'visita'>, institucion: Instituciones): Grupo<T>[] {
  const m = new Map<string, Grupo<T>>()
  for (const c of ordenados) {
    for (const t of valoresDe(c, modo, institucion)) {
      const k = plano(t) || '~'
      if (!m.has(k)) m.set(k, { clave: `${modo}-${k}`, titulo: t || SIN_DATO[modo], contactos: [] })
      m.get(k)!.contactos.push(c)
    }
  }
  return [...m.entries()].sort(([a], [b]) => (a === '~' ? 1 : b === '~' ? -1 : a.localeCompare(b, 'es'))).map(([, g]) => g)
}

function agruparPorVisita<T extends ContactoLista>(ordenados: T[]): Grupo<T>[] {
  // Lo más reciente arriba, por mes; sin visitas, al final.
  const conVisita = ordenados.filter((c) => c.ultima_visita).sort((a, b) => (b.ultima_visita ?? '').localeCompare(a.ultima_visita ?? ''))
  const grupos: Grupo<T>[] = []
  for (const c of conVisita) {
    const t = mesDe(c.ultima_visita ?? '')
    const ultimo = grupos[grupos.length - 1]
    if (ultimo && ultimo.titulo === t) ultimo.contactos.push(c)
    else grupos.push({ clave: `v-${t}`, titulo: t, contactos: [c] })
  }
  const sin = ordenados.filter((c) => !c.ultima_visita)
  if (sin.length) grupos.push({ clave: 'v-sin', titulo: 'Sin visitas registradas', contactos: sin })
  return grupos
}

/** «Favoritos» arriba (si hay) y luego los grupos: por letra, por un dato o por la última visita. Un favorito también
 *  sale en su grupo, como en Google Contacts; «Favoritos» va siempre primero, sea cual sea el modo o el filtro
 *  (2026-10-27, Edison), y no se subagrupa. Con `luego` (un modo de dato distinto de `modo`), cada grupo lleva sus `subgrupos`;
 *  con `ypor`, cada subgrupo lleva los suyos (2026-11-14). */
export function agrupar<T extends ContactoLista>(lista: T[], conFavoritos = true, modo: Agrupacion = 'letra', institucion: Instituciones = () => '', luego: Agrupacion | '' = '', ypor: Agrupacion | '' = ''): Grupo<T>[] {
  const ordenados = [...lista].sort((a, b) => compararNombres(a.nombre, b.nombre))
  const favoritos = conFavoritos ? ordenados.filter((c) => c.favorito) : []
  let grupos: Grupo<T>[]
  if (modo === 'visita') grupos = agruparPorVisita(ordenados)
  else if (modo !== 'letra') grupos = agruparPorDato(ordenados, modo, institucion)
  else {
    grupos = []
    let actual: Grupo<T> | null = null
    for (const c of ordenados) {
      const l = letraDe(c.nombre)
      if (!actual || actual.clave !== l) {
        actual = { clave: l, titulo: l, contactos: [] }
        grupos.push(actual)
      }
      actual.contactos.push(c)
    }
  }
  // Los niveles de abajo («Luego por» y «Y por», 2026-11-14): cada uno, un modo de dato que no repite uno de arriba.
  type Nivel = Exclude<Agrupacion, 'letra'>
  const niveles: Nivel[] = []
  for (const n of [luego, ypor]) if (n && n !== 'letra' && n !== modo && !niveles.includes(n)) niveles.push(n)
  const subdividir = (gs: Grupo<T>[], resto: Nivel[]) => {
    if (!resto.length) return
    const [n, ...demas] = resto
    for (const g of gs) {
      g.subgrupos = (n === 'visita' ? agruparPorVisita(g.contactos) : agruparPorDato(g.contactos, n, institucion))
        .map((s) => ({ ...s, clave: `${g.clave}/${s.clave}` }))
      subdividir(g.subgrupos, demas)
    }
  }
  subdividir(grupos, niveles)
  if (favoritos.length) grupos.unshift({ clave: 'favoritos', titulo: 'Favoritos', contactos: favoritos })
  return grupos
}

/** Lo que cabe en la página: los primeros `cuantos` CONTACTOS (filas), grupo a grupo y subgrupo a subgrupo; los
 *  encabezados no cuentan y un grupo que se queda sin filas no sale. Devuelve también cuántas filas hay en total. */
export function recortar<T extends ContactoLista>(grupos: Grupo<T>[], cuantos: number, cerrado: (clave: string) => boolean = () => false): { visibles: Grupo<T>[]; pintadas: number; total: number } {
  // Grupos que se abren y cierran (2026-10-27, Edison: «ver muchas listas de una provincia abruma; cerrar los distritos que
  // no quiero ver»): un grupo o subgrupo cerrado sale solo con su encabezado y su cuenta, y no gasta filas de la página.
  // Desde el 2026-11-14 vale para cualquier profundidad (hasta «Y por»).
  let restantes = Math.max(0, cuantos)
  const abiertas = (g: Grupo<T>, ruta: string[]): number => {
    const r = [...ruta, g.clave]
    if (cerrado(claveCierre(...r))) return 0
    return g.subgrupos ? g.subgrupos.reduce((x, s) => x + abiertas(s, r), 0) : g.contactos.length
  }
  const total = grupos.reduce((s, g) => s + abiertas(g, []), 0)
  // Un encabezado cerrado sale aunque ya no queden filas (no gasta ninguna); se corta al llegar a un grupo ABIERTO sin
  // filas disponibles, que es lo que «Mostrar más» trae después.
  let lleno = false
  const visitar = (g: Grupo<T>, ruta: string[]): Grupo<T> | null => {
    const r = [...ruta, g.clave]
    if (cerrado(claveCierre(...r))) return { ...g, n: g.contactos.length, cerrado: true, subgrupos: undefined }
    if (!g.subgrupos) {
      if (restantes <= 0) { lleno = true; return null }
      const contactos = g.contactos.slice(0, restantes)
      restantes -= contactos.length
      return contactos.length ? { ...g, contactos, n: g.contactos.length } : null
    }
    const subgrupos: Grupo<T>[] = []
    for (const s of g.subgrupos) {
      if (lleno) break
      const v = visitar(s, r)
      if (v) subgrupos.push(v)
    }
    return subgrupos.length ? { ...g, n: g.contactos.length, subgrupos } : null
  }
  const visibles: Grupo<T>[] = []
  for (const g of grupos) {
    if (lleno) break
    const v = visitar(g, [])
    if (v) visibles.push(v)
  }
  return { visibles, pintadas: Math.max(0, cuantos) - restantes, total }
}

/** Colores de los avatares sin foto: de la paleta (vino, dorado oscuro, petróleo, azul marino,
 *  azul, verde y gris cálido), sin naranja ni rosa. Siempre el mismo para la misma persona. */
// Tonos apagados (2026-10-19, rediseño tipo macOS): se distinguen sin colores vivos.
export const COLORES_AVATAR = ['#5E5E63', '#806121', '#5E7A7B', '#64748E', '#7A6A8C', '#5E7A62', '#7D6A60']

export function colorDe(id: number): string {
  return COLORES_AVATAR[Math.abs(id) % COLORES_AVATAR.length]
}

/** Los dígitos de un número peruano de 9 que empieza con 9 (quitando +51), o '' si no lo es. */
export function celularPeruano(numero: string): string {
  let d = (numero ?? '').replace(/\D/g, '')
  if (d.startsWith('0051')) d = d.slice(2)
  if (d.length === 11 && d.startsWith('51')) d = d.slice(2)
  return d.length === 9 && d.startsWith('9') ? d : ''
}

/** Lo que impide guardar un teléfono (2026-10-27, Edison al ver celulares de 18 y 36 dígitos): más de 15 dígitos son
 *  varios números pegados; menos de 6 no es un teléfono. Vacío si está bien (o vacío). La misma regla que el servidor. */
export function problemaTelefono(v: string): string {
  const d = (v ?? '').replace(/\D/g, '')
  if (!d) return ''
  if (d.length > 15) return 'Parecen varios números pegados: va uno por campo (celular, otro celular, teléfono fijo).'
  if (d.length < 6) return 'Un teléfono tiene al menos 6 dígitos.'
  return ''
}

/** Lo que impide guardar un DNI (2026-12-21): deben ser 8 dígitos. Vacío si está bien (o vacío). La regla del servidor. */
export function problemaDni(v: string | undefined): string {
  const d = (v ?? '').replace(/\D/g, '')
  return d && d.length !== 8 ? `El DNI tiene ${d.length} dígitos: deben ser 8.` : ''
}

/** «987654321» → «987 654 321»; otro número, tal cual. */
export function telefonoLegible(numero: string): string {
  const p = celularPeruano(numero)
  return p ? `${p.slice(0, 3)} ${p.slice(3, 6)} ${p.slice(6)}` : (numero ?? '').trim()
}

export function enlaceLlamada(numero: string): string {
  const p = celularPeruano(numero)
  if (p) return `tel:+51${p}`
  const d = (numero ?? '').replace(/[^\d+]/g, '')
  return d ? `tel:${d}` : ''
}

/** WhatsApp: un celular peruano (con +51) o un número internacional escrito con «+». */
export function enlaceWhatsapp(numero: string): string {
  const p = celularPeruano(numero)
  if (p) return `https://wa.me/51${p}`
  const t = (numero ?? '').trim()
  const d = t.replace(/\D/g, '')
  return t.startsWith('+') && d.length >= 8 ? `https://wa.me/${d}` : ''
}

export interface Filtro {
  q?: string
  etiqueta?: string
  soloFavoritos?: boolean
  /** Solo los que tienen visitas registradas. */
  soloVisitas?: boolean
  /** Solo los destacados de quien mira (2026-10-27). */
  soloDestacados?: boolean
  /** Un lugar: la clave de su grupo (`claveLugar`: hasta el distrito, sin tildes) o la de un departamento («ayacucho») o
   *  una provincia («ayacucho, huamanga») enteros, que abarcan todo lo que empieza por ella (2026-10-27, Edison: «¿y si
   *  quiero ver todo Ayacucho o una provincia con sus distritos?»). */
  lugar?: string
}

/** Si el lugar de un contacto cae dentro del filtro: el mismo nivel o uno de sus distritos y provincias. */
export const dentroDeLugar = (c: ConLugar, clave: string): boolean => {
  const k = claveLugar(c)
  return k === clave || k.startsWith(clave + ', ')
}

/** La raíz sin género ni número de una palabra de cargo («coordinadora» → «coordinador», «ministra» → «ministr»); «» si es
 *  corta o no los lleva. Pura. */
function raizDeCargo(palabra: string): string {
  if (palabra.length < 4 || !/^[a-zñ]+$/.test(palabra)) return ''
  const raiz = palabra.replace(/(as|os|es|a|o|e)$/, '')
  return raiz.length >= 3 ? raiz : ''
}

/** Un cargo para compararlo con otro sin mirar género ni número: «Viceministra de Economía» = «Viceministro de Economía». Pura. */
export const formaDeCargo = (cargo: string): string =>
  plano(cargo).replace(/\((a|o|e|as|os)\)/g, '').split(/[^a-z0-9ñ]+/).filter(Boolean).map((p) => raizDeCargo(p) || p).join(' ')

/** Búsqueda por palabras sin tildes en nombre, cargo, institución, contacto y etiquetas; todas las
 *  palabras deben aparecer (como la búsqueda del servidor). `institucion` da el nombre y las
 *  siglas de la institución de cada persona.
 *
 *  Cada palabra ha de EMPEZAR una palabra del contacto, no aparecer dentro de otra (2026-12-09, Edison, sobre los
 *  buscadores del sistema: «pongo una palabra y muestra documentos que nada tienen que ver»). Antes era
 *  `texto.includes`, así que «ana» traía a Juana, a Mariana y a Anaya, y con 1012 contactos eso es una lista
 *  inservible. Sigue siendo prefijo —«manri» encuentra a Manrique, «gob reg» al Gobierno Regional—, y un número de
 *  tres cifras o más se sigue buscando dentro del teléfono pegado, que es como se tipea.
 *
 *  En los CARGOS (y el área) vale el otro género y el plural (2026-12-22, Edison: «coordinadora mef» no hallaba a nadie,
 *  porque su cargo dice «Coordinador Parlamentario»): la palabra entera, nunca en los nombres —«mariana» no es Mariano—. */
export function filtrar<T extends ContactoLista>(lista: T[], f: Filtro, institucion: (id: number | null) => string = () => ''): T[] {
  // Los patrones se compilan UNA vez por búsqueda, no una por contacto: la lista pasa de mil.
  const patrones = plano(f.q ?? '').split(' ').filter(Boolean).map((p) => ({
    palabra: p,
    empieza: new RegExp(`(^|[^a-z0-9ñ])${p.replace(/[^a-z0-9ñ]/g, '\\$&')}`),
    esNumero: /^\d{3,}$/.test(p),
    cargo: raizDeCargo(p) ? new RegExp(`(^|[^a-z0-9ñ])${raizDeCargo(p)}(as|os|es|a|o|e)?(?![a-z0-9ñ])`) : null,
  }))
  const etiqueta = plano(f.etiqueta ?? '')
  const lugar = plano(f.lugar ?? '')
  return lista.filter((c) => {
    if (f.soloFavoritos && !c.favorito) return false
    if (f.soloVisitas && !c.visitas) return false
    if (f.soloDestacados && !c.destacado) return false
    if (lugar && !dentroDeLugar(c, lugar)) return false
    if (etiqueta && !(c.etiquetas ?? []).some((e) => plano(e) === etiqueta)) return false
    if (!patrones.length) return true
    const texto = plano([c.nombre, c.cargo, c.area, c.oficina, c.email, c.email_alterno, c.celular, c.celular2, c.telefono, c.anexo,
      institucion(c.institucion_id), c.organizacion, c.organizacion_siglas, c.organizacion_cargo, c.lugar, c.formacion, c.dni, ...(c.etiquetas ?? [])].filter(Boolean).join(' '))
    const soloDigitos = texto.replace(/\s/g, '')
    const cargos = plano([c.cargo, c.area, c.organizacion_cargo].filter(Boolean).join(' | '))
    return patrones.every((x) => x.empieza.test(texto) || x.cargo?.test(cargos) || (x.esNumero && soloDigitos.includes(x.palabra)))
  })
}

/** Las cifras de arriba de la lista (2026-12-13): un dato que la ficha tiene o le falta. Cada una es un filtro. */
export type Dato = 'celular' | 'correo' | 'sin_contacto' | 'sin_institucion'
const tiene = (v?: string | null) => Boolean((v ?? '').trim())
/** Si el contacto cumple la cifra: con celular, con correo, sin teléfono ni correo, o sin institución ni organización. */
export function cumpleDato(c: ContactoLista, dato: Dato): boolean {
  if (dato === 'celular') return tiene(c.celular) || tiene(c.celular2)
  if (dato === 'correo') return tiene(c.email) || tiene(c.email_alterno)
  if (dato === 'sin_contacto') return ![c.celular, c.celular2, c.telefono, c.email, c.email_alterno].some(tiene)
  return !c.institucion_id && !tiene(c.organizacion)
}
/** Cuántos de la lista cumplen cada cifra: se cuenta sobre lo mismo que se pinta, así la cifra y las filas cuadran. */
export function contarDatos(lista: readonly (ContactoLista)[]): Record<Dato, number> {
  const n: Record<Dato, number> = { celular: 0, correo: 0, sin_contacto: 0, sin_institucion: 0 }
  for (const c of lista) for (const d of Object.keys(n) as Dato[]) if (cumpleDato(c, d)) n[d] += 1
  return n
}

/** Las etiquetas en uso, con cuántos contactos activos tiene cada una, en orden alfabético. */
export function etiquetasEnUso(lista: ContactoLista[]): { nombre: string; n: number }[] {
  const m = new Map<string, { nombre: string; n: number }>()
  for (const c of lista) {
    if (!c.activo) continue
    for (const e of c.etiquetas ?? []) {
      const k = plano(e)
      const x = m.get(k) ?? { nombre: e, n: 0 }
      x.n += 1
      m.set(k, x)
    }
  }
  return [...m.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }))
}

/** Un lugar en uso para el filtro «Lugar»: su clave (la del grupo o la de un nivel entero), el nombre de su nivel
 *  («Huamanga»), el título completo («Ayacucho, Huamanga»), el nivel (0 departamento o lugar escrito a mano,
 *  1 provincia, 2 distrito) y cuántos contactos activos abarca. */
export interface LugarEnUso { clave: string; nombre: string; titulo: string; nivel: 0 | 1 | 2; n: number }

/** Los lugares en uso (contactos activos) como un árbol aplanado en orden alfabético: cada departamento con sus
 *  provincias y cada provincia con sus distritos (un distrito, una sola entrada aunque cambien el centro poblado o
 *  la dirección); un nivel cuenta todo lo que abarca, así se filtra «todo Ayacucho» o «toda la provincia de Huamanga»
 *  (2026-10-27). Un lugar aún escrito a mano (sin departamento) es una entrada suelta del primer nivel. */
export function lugaresEnUso(lista: ContactoLista[]): LugarEnUso[] {
  const m = new Map<string, LugarEnUso>()
  const sumar = (clave: string, nombre: string, titulo: string, nivel: 0 | 1 | 2) => {
    const x = m.get(clave) ?? { clave, nombre, titulo, nivel, n: 0 }
    x.n += 1
    m.set(clave, x)
  }
  for (const c of lista) {
    if (!c.activo || !tituloLugar(c)) continue
    if (!estructurado(c)) { sumar(claveLugar(c), tituloLugar(c), tituloLugar(c), 0); continue }
    const niveles = [c.departamento, c.provincia, c.distrito].map((x) => (x ?? '').trim()).filter(Boolean)
    niveles.forEach((nombre, i) => {
      const titulo = niveles.slice(0, i + 1).join(', ')
      sumar(plano(titulo), nombre, titulo, i as 0 | 1 | 2)
    })
  }
  // Orden alfabético por el título completo: cada nivel queda bajo su padre (el prefijo ordena antes que lo que sigue).
  return [...m.values()].sort((a, b) => a.titulo.localeCompare(b.titulo, 'es', { sensitivity: 'base' }))
}

/** Los niveles de la vista «Lugar y grupos» (2026-11-14, Edison: «al elegir Ayacucho deja Luego por: Departamento, que no
 *  tiene sentido»): el primero (`agrupar`, A–Z incluido) y hasta dos más (`luego`, `ypor`; «» = nada). */
export type Niveles = [Agrupacion, Agrupacion | '', Agrupacion | '']

/** Lo que un lugar elegido ya fija: −1 ninguno (Todos), 0 un departamento (o un lugar escrito a mano), 1 una provincia,
 *  2 un distrito. Pura. */
export function nivelDeLugar(clave: string, lugares: LugarEnUso[]): -1 | 0 | 1 | 2 {
  if (!clave) return -1
  return lugares.find((l) => l.clave === clave)?.nivel ?? -1
}

// Los modos de lugar de grueso a fino: con un lugar elegido no se ofrece el suyo ni uno más grueso (dentro de Ayacucho,
// «Por departamento» sería un solo grupo); «Por lugar» llega hasta el distrito, así que dentro de un distrito sobra.
const MODOS_LUGAR: Agrupacion[] = ['departamento', 'provincia', 'distrito']

/** ¿Este modo aún distingue algo dentro del lugar elegido (`nivelDeLugar`)? Pura. */
export function modoPermitido(modo: Agrupacion | '', nivelLugar: -1 | 0 | 1 | 2): boolean {
  if (!modo) return true
  const i = MODOS_LUGAR.indexOf(modo)
  if (i >= 0) return i > nivelLugar
  return !(modo === 'lugar' && nivelLugar >= 2)
}

/** Los niveles corregidos para un lugar: un modo de lugar que ya no distingue nada pasa al siguiente más fino que sí
 *  (departamento → provincia → distrito), o se quita; un nivel que repite otro de arriba se quita, y los que quedan suben
 *  para no dejar huecos. A–Z solo vale arriba; sin nada arriba, A–Z. Pura. */
export function corregirNiveles(niveles: Niveles, nivelLugar: -1 | 0 | 1 | 2): Niveles {
  const salida: Agrupacion[] = []
  niveles.forEach((n, i) => {
    if (!n || (n === 'letra' && i > 0)) return
    let m: Agrupacion | '' = n
    if (!modoPermitido(m, nivelLugar)) {
      m = MODOS_LUGAR.find((x) => MODOS_LUGAR.indexOf(x) > MODOS_LUGAR.indexOf(n) && modoPermitido(x, nivelLugar)) ?? ''
    }
    if (m && !salida.includes(m) && !(m === 'letra' && salida.length)) salida.push(m)
  })
  return [salida[0] ?? 'letra', salida[1] ?? '', salida[2] ?? '']
}

/** Los niveles sin los de lugar, para lo hallado fuera del lugar puesto (2026-12-22): sin él, muchos no tienen ninguno
 *  escrito y todo caería en «Sin provincia»; manda la institución. Pura. */
export function nivelesSinLugar(niveles: Niveles): Niveles {
  const n = niveles.filter((x) => x && x !== 'lugar' && !MODOS_LUGAR.includes(x as Agrupacion)) as Agrupacion[]
  // Bajo la institución, la organización de casi todos es la misma: el subgrupo repetiría el título; ya la dice la fila.
  const u = n.includes('institucion') || !n.length ? n.filter((x) => x !== 'organizacion') : n
  return [u[0] ?? 'institucion', u[1] ?? '', u[2] ?? '']
}

/** Los valores ya escritos de un dato (cargo, carrera, área, oficina, centro poblado, dirección…), sin repetir ni
 *  distinguir tildes, en orden alfabético: lo que los formularios sugieren mientras se escribe (2026-10-27, Edison:
 *  «que me recomienden a medida que escribo y autocompleten datos que ya están en la base»). */
export function enUso(lista: ContactoLista[], dato: (c: ContactoLista) => string | undefined): string[] {
  const m = new Map<string, string>()
  for (const c of lista) {
    const t = (dato(c) ?? '').trim()
    if (t && !m.has(plano(t))) m.set(plano(t), t)
  }
  return [...m.values()].sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }))
}

/** Las organizaciones escritas (fuera del directorio de instituciones), sin repetir, para sugerirlas al escribir. */
export const organizacionesEnUso = (lista: ContactoLista[]): string[] => enUso(lista, (c) => c.organizacion)

/** Las siglas que otro contacto ya le puso a esa organización (para completarlas solas), o vacío. */
export function siglasDeOrganizacion(lista: ContactoLista[], organizacion: string): string {
  const k = plano(organizacion)
  if (!k) return ''
  return lista.find((c) => plano(c.organizacion ?? '') === k && (c.organizacion_siglas ?? '').trim())?.organizacion_siglas?.trim() ?? ''
}

/** La organización que ya lleva esas siglas en otro contacto (para completarla sola), o vacío. */
export function organizacionPorSiglas(lista: ContactoLista[], siglas: string): string {
  const k = plano(siglas)
  if (!k) return ''
  return lista.find((c) => plano(c.organizacion_siglas ?? '') === k && (c.organizacion ?? '').trim())?.organizacion?.trim() ?? ''
}

/** La línea secundaria de la lista: «Cargo · Organización · SIGLAS» y, si lo tiene, el lugar en breve (el centro
 *  poblado y el distrito). `cubiertos` son los modos de los encabezados que ya están arriba (2026-10-27, Edison: «el
 *  subgrupo y la fila repiten la organización»): lo que ya dice un encabezado no se repite en la fila. Agrupada por
 *  organización, sale la organización y también la institución si su nombre está dentro del de la organización
 *  («Sindicato de Obreros de la Municipalidad…» ya dice la municipalidad); por institución, la institución; por lugar o
 *  distrito, el distrito (queda el centro poblado). Una institución que es la misma organización no se repite nunca. */
export function lineaSecundaria(c: ContactoLista, inst?: { nombre: string; siglas?: string; parent_id?: number | null; categoria?: string } | null, cubiertos: readonly string[] = []): string {
  const porOrg = cubiertos.includes('organizacion')
  const org = plano(c.organizacion ?? '')
  const instNombre = inst ? plano(inst.nombre) : ''
  const misma = Boolean(inst && org && (instNombre === org || (inst.siglas && plano(inst.siglas) === plano(c.organizacion_siglas ?? ''))))
  const dentro = Boolean(porOrg && org && instNombre && org.includes(instNombre))
  const tituloEsInst = porOrg && !org
  // Agrupado por institución, el encabezado es la ENTIDAD (`entidadDe`): si el contacto está en una unidad suya, la línea la
  // nombra (es lo que el encabezado no dice).
  const porInst = cubiertos.includes('institucion')
  const donde = inst && !misma && !dentro && !tituloEsInst && (!porInst || esUnidad(inst)) ? (porInst ? inst.nombre : inst.siglas || inst.nombre) : ''
  const lugar = cubiertos.some((m) => m === 'lugar' || m === 'distrito') ? (estructurado(c) ? (c.centro_poblado ?? '').trim() : '') : lugarBreve(c)
  // Cada cargo junto a su entidad (2026-10-27): «Secretario general · SUTEP Huamanga · Docente · UGEL-H». Si tiene cargo en
  // la organización, esa parte va primero (es por lo que se le busca); si no, la de la institución.
  const orgCargo = (c.organizacion_cargo ?? '').trim()
  const instCargo = (c.cargo ?? '').trim() === orgCargo ? '' : (c.cargo ?? '').trim()
  const parteOrg = [orgCargo, porOrg ? '' : c.organizacion]
  const parteInst = [instCargo, donde]
  return [...(orgCargo ? [...parteOrg, ...parteInst] : [...parteInst, ...parteOrg]), lugar].filter(Boolean).join(' · ')
}

/** El número que la lista muestra a la derecha (2026-10-27): el celular, o el otro celular, o el fijo; legible. */
export function numeroDeLista(c: ContactoLista): string {
  const n = [c.celular, c.celular2, c.telefono].map((x) => (x ?? '').trim()).find(Boolean) ?? ''
  return n ? telefonoLegible(n) : ''
}

/** Los datos de contacto que hay, una vez cada uno: sin mirar mayúsculas ni espacios (ni, en un teléfono, su formato). */
export function sinRepetir(datos: (string | null | undefined)[]): string[] {
  const vistos = new Set<string>()
  const salida: string[] = []
  for (const d of datos) {
    const texto = (d ?? '').trim()
    if (!texto) continue
    const clave = texto.includes('@') ? texto.toLowerCase() : texto.replace(/[^0-9a-z]/gi, '').toLowerCase()
    if (vistos.has(clave)) continue
    vistos.add(clave)
    salida.push(texto)
  }
  return salida
}
