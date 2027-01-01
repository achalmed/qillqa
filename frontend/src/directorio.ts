/**
 * DIRECTORIO — el modelo común de la página, la ficha y los formularios
 * (Edison 2026-10-01: «el directorio es una base estructural del sistema: debe
 * estar bien organizado, ser fácil de administrar y servir a los procesos»).
 *
 * Aquí viven los tipos, las etiquetas legibles y, sobre todo, QUÉ DATOS USA EL
 * SISTEMA de cada ficha: una entidad sin mesa de partes no se puede enviar por
 * vía virtual; una persona sin tratamiento sale «Señor/Señora» a ciegas en el
 * oficio. Esas reglas dicen qué está «por completar» en el resumen y en cada
 * ficha; no bloquean nada (el backend acepta la ficha incompleta, como antes).
 */

export interface Institucion {
  id: number
  nombre: string
  siglas: string
  tipo: string
  sector: string
  nivel_gobierno: string
  parent_id: number | null
  region: string
  // Lugar por ubigeo (2026-10-27, componentes/directorio/lugar.ts): `region` queda como el departamento y `lugar` es el
  // texto derivado que manda el servidor (sin la dirección, que va aparte).
  departamento: string
  provincia: string
  distrito: string
  centro_poblado: string
  ubigeo: string
  lugar?: string
  url_oficial: string
  url_mesa_partes: string
  email: string
  telefono: string
  direccion: string
  ruc: string
  activo: boolean
  notas: string
  origen: string
  categoria: string
  /** Qué clase de poder u organismo es, según su norma (`CLASES_INST`); vacío si no se dijo. */
  clase?: string
  orden: number
  fuente: string
  url_fuente: string
  fecha_consulta: string
  norma: string
  /** El directorio completo de las entidades (2026-10-28): horario de atención (sede y mesa de partes presencial),
   *  correo de la mesa de partes virtual, procedencia de cada dato y pendientes. Los dos últimos llegan por la API. */
  horario?: string
  email_mesa_partes?: string
  procedencia?: ProcedenciaDato[]
  pendientes?: PendientesInstitucion
}

/** De dónde salió un dato de la institución y cuándo; `confirmar` si falta confirmarlo. */
export interface ProcedenciaDato { campo: string; url: string; fecha: string; confirmar: boolean }
/** Lo que falta y lo que está por confirmar en la institución. */
export interface PendientesInstitucion { falta?: string[]; confirmar?: string[]; nota?: string }

/** Cómo se lee cada campo de la institución en la procedencia y en los pendientes. */
export const ROTULO_CAMPO: Record<string, string> = {
  direccion: 'Dirección', telefono: 'Teléfono', email: 'Correo', url_oficial: 'Portal oficial', url_mesa_partes: 'Mesa de partes virtual',
  email_mesa_partes: 'Correo de mesa de partes', horario: 'Horario', titular: 'Titular', ruc: 'RUC', siglas: 'Siglas', nombre: 'Nombre',
  lugar: 'Lugar', organigrama: 'Organigrama', sector: 'Sector',
}
export const rotuloCampo = (campo: string): string => ROTULO_CAMPO[campo] ?? (campo.charAt(0).toUpperCase() + campo.slice(1).replace(/_/g, ' '))

/** Los pendientes de la institución, con listas siempre presentes. */
export function pendientesDe(i: Pick<Institucion, 'pendientes'>): { falta: string[]; confirmar: string[]; nota: string } {
  const p = i.pendientes ?? {}
  return { falta: p.falta ?? [], confirmar: p.confirmar ?? [], nota: p.nota ?? '' }
}
/** Si la institución tiene algo que falta o por confirmar (el filtro «Con pendientes»). */
export const tienePendientes = (i: Pick<Institucion, 'pendientes'>): boolean => { const p = pendientesDe(i); return p.falta.length + p.confirmar.length > 0 }

/** «28/10/2026» desde «2026-10-28»; otra cosa, tal cual. */
export const fechaLegible = (iso: string): string => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso)

export interface Persona {
  id: number
  /** Cuándo se agregó al Directorio y cuándo cambió por última vez (ISO; 2026-12-13). */
  creado_en?: string | null
  actualizado_en?: string | null
  nombre: string
  cargo: string
  tratamiento: string
  institucion_id: number | null
  email: string
  // Contacto ampliado (Edison 2026-09-04): el celular es el dato de uso
  // diario y el ANEXO es la vía interna del Congreso.
  email_alterno: string
  telefono: string
  celular: string
  anexo: string
  oficina: string
  area: string
  activo: boolean
  notas: string
  origen: string
  // Contactos (2026-10-13): versión de la foto ('' = sin foto), etiquetas o grupos, la cuenta del
  // Qillqa si la tiene (Mensaje; su ficha se cambia en Mi perfil) y si es favorito de quien mira.
  foto?: string
  etiquetas?: string[]
  usuario_id?: number | null
  favorito?: boolean
  /** Destacado de quien mira (2026-10-27): resalta dentro de su grupo sin subir a Favoritos ni moverse del orden. */
  destacado?: boolean
  // Registro de visitas y gremios (2026-10-22): de dónde es, su organización fuera del directorio y sus visitas.
  lugar?: string
  organizacion?: string
  // Lugar por ubigeo (2026-10-27): los campos de verdad detrás de `lugar`, que el servidor deriva de ellos.
  departamento?: string
  provincia?: string
  distrito?: string
  centro_poblado?: string
  direccion?: string
  ubigeo?: string
  // Ficha más fina (2026-10-23): nombres y apellidos aparte (`nombre` es el completo), otro celular y la formación.
  nombres?: string
  apellidos?: string
  celular2?: string
  formacion?: string
  /** El DNI (2026-12-21): 8 dígitos o vacío. Dato personal: se ve en la ficha, no sale en PDF ni listados. */
  dni?: string
  /** Las siglas de la organización aparte de su nombre (2026-10-27). */
  organizacion_siglas?: string
  /** El cargo en la organización, aparte del cargo en la institución (2026-10-27). */
  organizacion_cargo?: string
  visitas?: number
  ultima_visita?: string
}

export const INST_VACIA: Institucion = {
  id: 0, nombre: '', siglas: '', tipo: 'otro', sector: '', nivel_gobierno: '',
  parent_id: null, region: '', departamento: '', provincia: '', distrito: '', centro_poblado: '', ubigeo: '', url_oficial: '', url_mesa_partes: '', email: '',
  telefono: '', direccion: '', ruc: '', activo: true, notas: '', origen: 'manual',
  categoria: '', clase: '', orden: 0, fuente: '', url_fuente: '', fecha_consulta: '', norma: '', horario: '', email_mesa_partes: '',
}
export const PERS_VACIA: Persona = {
  id: 0, nombre: '', cargo: '', tratamiento: '', institucion_id: null,
  email: '', email_alterno: '', telefono: '', celular: '', anexo: '',
  oficina: '', area: '', activo: true, notas: '', origen: 'manual', etiquetas: [], lugar: '', organizacion: '',
  nombres: '', apellidos: '', celular2: '', formacion: '', dni: '', organizacion_siglas: '', organizacion_cargo: '', departamento: '', provincia: '', distrito: '', centro_poblado: '', direccion: '', ubigeo: '',
}

/** Tipo de institución: el valor guardado (no cambia) y cómo se lee. */
export const TIPO_INST: Record<string, { uno: string; varios: string }> = {
  poder: { uno: 'Poder del Estado', varios: 'Poderes del Estado' },
  autonomo: { uno: 'Organismo autónomo', varios: 'Organismos autónomos' },
  ministerio: { uno: 'Ministerio', varios: 'Ministerios' },
  organismo: { uno: 'Organismo público', varios: 'Organismos públicos' },
  // Solo los cuatro de la Ley 27332 (2026-12-25): una superintendencia es un organismo público.
  regulador: { uno: 'Organismo regulador', varios: 'Organismos reguladores' },
  region: { uno: 'Gobierno regional', varios: 'Gobiernos regionales' },
  municipalidad: { uno: 'Municipalidad', varios: 'Municipalidades' },
  universidad: { uno: 'Universidad', varios: 'Universidades' },
  empresa: { uno: 'Empresa pública', varios: 'Empresas públicas' },
  organo: { uno: 'Órgano', varios: 'Órganos' },
  direccion: { uno: 'Dirección', varios: 'Direcciones' },
  oficina: { uno: 'Oficina', varios: 'Oficinas' },
  unidad: { uno: 'Unidad orgánica', varios: 'Unidades orgánicas' },
  programa: { uno: 'Programa', varios: 'Programas' },
  proyecto: { uno: 'Proyecto', varios: 'Proyectos' },
  // Sindicatos, asociaciones y gremios: sin su tipo aquí salían primero en la lista, antes que los poderes del Estado.
  organizacion: { uno: 'Organización', varios: 'Organizaciones' },
  otro: { uno: 'Otro', varios: 'Otros' },
}
/** Las clases dentro de un tipo (las mismas de backend/app/servicios/clasificacion_estado.py): `tipo` es a quién se le ofrece. */
export const CLASES_INST: Record<string, { uno: string; varios: string; corto: string; tipo: string }> = {
  legislativo: { uno: 'Poder Legislativo', varios: 'Poder Legislativo', corto: 'Poder Legislativo', tipo: 'poder' },
  ejecutivo: { uno: 'Poder Ejecutivo', varios: 'Poder Ejecutivo', corto: 'Poder Ejecutivo', tipo: 'poder' },
  judicial: { uno: 'Poder Judicial', varios: 'Poder Judicial', corto: 'Poder Judicial', tipo: 'poder' },
  ejecutor: { uno: 'Organismo público ejecutor', varios: 'Ejecutores', corto: 'Organismo ejecutor', tipo: 'organismo' },
  tecnico: { uno: 'Organismo técnico especializado', varios: 'Técnicos especializados', corto: 'Organismo técnico especializado', tipo: 'organismo' },
}
/** Lo que es, en una línea: la clase si se sabe («Organismo ejecutor») y si no, el tipo. */
export const queEs = (i: { tipo: string; clase?: string }) => (i.clase && CLASES_INST[i.clase]?.corto) || tipoUno(i.tipo)
/** El filtro de tipo de la lista: un tipo («organismo») o una de sus clases («organismo:ejecutor»). */
export const casaTipo = (i: { tipo: string; clase?: string }, filtro: string) => {
  const [tipo, clase] = filtro.split(':')
  return !filtro || (i.tipo === tipo && (!clase || i.clase === clase))
}
/** Orden de presentación (del Estado hacia sus dependencias). */
export const ORDEN_TIPOS = Object.keys(TIPO_INST)
export const tipoUno = (t: string) => TIPO_INST[t]?.uno ?? t
export const tipoVarios = (t: string) => TIPO_INST[t]?.varios ?? t

export const NIVELES: Record<string, string> = { nacional: 'Nacional', regional: 'Regional', local: 'Local' }

/**
 * Tratamientos: los MISMOS del oficio (backend/app/tipos.py `_TRATAMIENTOS`),
 * con dos puntos, porque el generador los pone solos en su línea («Señor:»)
 * y el formulario del documento los elige de esa lista. Se puede escribir
 * otro; `conDosPuntos` le añade los dos puntos al guardar.
 */
export const TRATAMIENTOS = ['Señor:', 'Señora:', 'Señorita:', 'Señores:', 'Señoras:',
  // Los mismos del oficio (`qillqasqa/tipos.py`, `_TRATAMIENTOS`, ampliados el 2026-10-26); con títulos (2026-10-27, Edison:
  // «Mg., Doctor… van en el tratamiento, no en el nombre») y «Otro…» para escribir cualquiera.
  'Doctor:', 'Doctora:', 'Ingeniero:', 'Ingeniera:', 'Licenciado:', 'Licenciada:', 'Magíster:', 'Abogado:', 'Abogada:',
  'Profesor:', 'Profesora:', 'Arquitecto:', 'Arquitecta:', 'Economista:', 'Contador:', 'Contadora:', 'General:', 'Coronel:',
  'Monseñor:', 'Padre:']
export const conDosPuntos = (t: string) => {
  const v = t.trim().replace(/[.:;,]+$/, '')
  return v ? `${v}:` : ''
}
/** Para leerlo junto al nombre: «Señor Óscar…», sin los dos puntos. */
export const tratamientoLegible = (t: string) => t.trim().replace(/:$/, '')

/** Cuál queda elegida cuando la lista cambia. La que se abrió a propósito (`abierta`: un enlace, una ruta) no se pisa aunque
 *  la lista no la enseñe, por más veces que se relea; si no, sigue la que estaba o entra la primera. */
export function elegidaEn(lista: readonly { id: number }[], actual: number | null, abierta: number | null): number | null {
  if (!lista.length) return null
  return actual !== null && (actual === abierta || lista.some((i) => i.id === actual)) ? actual : lista[0].id
}

/** Una entidad es la que no depende de nadie o un ORGANISMO ADSCRITO, que tiene su propia mesa de partes, su RUC y su
 *  reglamento; el resto son dependencias. La misma regla del servidor (`avance.es_entidad`): antes aquí solo contaban las
 *  sin padre y el filtro decía que había una sola reguladora (2026-12-25). */
export const esEntidad = (i: Pick<Institucion, 'parent_id' | 'categoria'>) => i.parent_id === null || i.categoria === 'adscrito'

export interface Requisito {
  clave: string
  texto: string
  /** Para qué lo usa el sistema (se muestra en la ficha). */
  uso: string
  ok: boolean
}

const RE_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const RE_URL = /^https?:\/\/\S+\.\S+/i

/**
 * Lo que el sistema usa de una ENTIDAD. Las dependencias (direcciones,
 * oficinas) tramitan por la mesa de partes de su entidad, así que solo se les
 * mide lo que es suyo (autoridad).
 */
export function requisitosInstitucion(i: Institucion, autoridades: number | null): Requisito[] {
  const r: Requisito[] = []
  if (esEntidad(i)) {
    r.push(
      { clave: 'mesa', texto: 'Mesa de partes virtual', uso: 'Envío de documentos por la vía virtual', ok: RE_URL.test(i.url_mesa_partes) },
      { clave: 'correo', texto: 'Correo institucional', uso: 'Envío por correo y constancias', ok: RE_CORREO.test(i.email) },
      { clave: 'direccion', texto: 'Dirección', uso: 'Oficios en papel y cargo de recepción', ok: Boolean(i.direccion.trim()) },
      { clave: 'ruc', texto: 'RUC', uso: 'Trámites administrativos', ok: /^\d{11}$/.test(i.ruc.trim()) },
    )
  }
  if (autoridades !== null) {
    r.push({ clave: 'autoridad', texto: 'Autoridad registrada', uso: 'Destinatario sugerido al redactar un documento', ok: autoridades > 0 })
  }
  return r
}

/** Lo que el sistema usa de una PERSONA (destinatario de un oficio). */
export function requisitosPersona(p: Persona): Requisito[] {
  return [
    { clave: 'tratamiento', texto: 'Tratamiento', uso: 'Encabezado del oficio («Señor…»)', ok: Boolean(p.tratamiento.trim()) },
    { clave: 'cargo', texto: 'Cargo', uso: 'Destinatario del documento', ok: Boolean(p.cargo.trim()) },
    { clave: 'institucion', texto: 'Institución', uso: 'Entidad destino y su mesa de partes', ok: p.institucion_id !== null },
    { clave: 'contacto', texto: 'Una vía de contacto', uso: 'Celular, anexo o correo', ok: Boolean(p.celular || p.anexo || p.email || p.email_alterno || p.telefono) },
  ]
}

export const faltan = (r: Requisito[]) => r.filter((x) => !x.ok)

/** Avisos de formato al escribir (no impiden guardar). */
export const avisoRuc = (v: string) => (v.trim() && !/^\d{11}$/.test(v.trim()) ? 'El RUC tiene 11 dígitos' : '')
export const avisoCorreo = (v: string) => (v.trim() && !RE_CORREO.test(v.trim()) ? 'Revise el correo (falta @ o el dominio)' : '')
export const avisoUrl = (v: string) => (v.trim() && !RE_URL.test(v.trim()) ? 'Debe empezar con https://' : '')

/** Para comparar nombres sin tildes, mayúsculas ni signos. */
export const normal = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9ñ ]/g, ' ').replace(/\s+/g, ' ').trim()

/**
 * Posibles duplicados al crear: fichas cuyo nombre (o siglas) coincide o
 * contiene al escrito. Una base con duplicados reparte las autoridades y
 * los enlaces entre dos fichas y el autocompletado ofrece las dos.
 */
export function parecidas<T extends { id: number; nombre: string; siglas?: string }>(lista: T[], nombre: string, siglas = '', id = 0): T[] {
  const n = normal(nombre)
  const s = normal(siglas)
  if (n.length < 5 && !s) return []
  return lista
    .filter((x) => x.id !== id)
    .filter((x) => {
      const xn = normal(x.nombre)
      return (n.length >= 5 && (xn === n || xn.includes(n) || (xn.length >= 5 && n.includes(xn)))) || (s.length >= 2 && normal(x.siglas ?? '') === s)
    })
    .slice(0, 4)
}

// Lo OBVIO de una institución por su nombre (2026-10-27): las siglas, el tipo y el nivel de gobierno se proponen al
// escribir el nombre y se pueden corregir; nada se impone.
const NEXOS = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'e', 'el', 'en', 'para', 'por', 'al', 'a'])

/** «Gobierno Regional de Ayacucho» → «GRA»; «Cámara de Diputados» → «CD»; «UGEL Huamanga» → «UGEL» (la sigla ya está
 *  en el nombre). Vacío si el nombre no da para siglas (una sola palabra). */
export function siglasPropuestas(nombre: string): string {
  const palabras = nombre.trim().split(/\s+/).filter(Boolean)
  const sigla = palabras.find((p) => /^[A-ZÁÉÍÓÚÑ]{2,6}$/.test(p))
  if (sigla) return sigla
  const utiles = palabras.filter((p) => !NEXOS.has(p.toLowerCase()) && /^[\p{L}]/u.test(p))
  return utiles.length >= 2 ? utiles.map((p) => p[0].toUpperCase()).join('') : ''
}

const TIPOS_POR_NOMBRE: [RegExp, string][] = [
  [/^municipalidad/, 'municipalidad'], [/^gobierno regional/, 'region'], [/^universidad/, 'universidad'],
  [/^ministerio/, 'ministerio'], [/^(congreso|poder judicial|presidencia de la republica)/, 'poder'], [/^(camara|senado)/, 'organo'],
  // Reguladores, solo los cuatro de la Ley 27332: las demás superintendencias son organismos públicos (la SBS, autónoma).
  [/^(organismo regulador|osinergmin|osiptel|sunass|ositran|superintendencia nacional de servicios de saneamiento|organismo supervisor de (la inversion|inversion))/, 'regulador'],
  [/^(superintendencia de banca|tribunal constitucional|junta nacional de justicia|oficina nacional de procesos|registro nacional de identificacion)/, 'autonomo'],
  [/^(superintendencia|organismo supervisor|procuraduria general)/, 'organismo'],
  [/^(defensoria|contraloria|jurado nacional|onpe|reniec|ministerio publico|fiscalia|banco central)/, 'autonomo'],
  [/^(direccion|gerencia|subgerencia|departamento)/, 'direccion'], [/^(oficina|secretaria)/, 'oficina'],
  [/^(unidad|ugel|area|division)/, 'unidad'], [/^programa/, 'programa'], [/^proyecto/, 'proyecto'],
  [/^(empresa|electro|sedapal|petroperu|essalud)/, 'empresa'], [/^(organismo|instituto nacional|autoridad nacional|servicio nacional|agencia)/, 'organismo'],
]
/** El tipo que sugiere el nombre («Municipalidad Distrital de Ayna» → municipalidad), o vacío. */
export function tipoPropuesto(nombre: string): string {
  const n = normal(nombre)
  return TIPOS_POR_NOMBRE.find(([re]) => re.test(n))?.[1] ?? ''
}

/** El nivel de gobierno que va con el tipo, o vacío si no es obvio (una universidad o una empresa pueden ser de cualquiera). */
export const nivelPorTipo = (tipo: string): string =>
  ({ municipalidad: 'local', region: 'regional', ministerio: 'nacional', poder: 'nacional', autonomo: 'nacional', organismo: 'nacional', regulador: 'nacional' } as Record<string, string>)[tipo] ?? ''

export const iniciales = (n: string) =>
  n.split(/\s+/).filter((p) => p.length > 2 || /^[A-ZÁÉÍÓÚ]/.test(p)).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || '·'

/**
 * La institución que nombra un texto libre (la «Institución o entidad del destinatario» de un documento; 2026-10-28):
 * el nombre o las siglas exactos (sin tildes ni mayúsculas) y, si no, el nombre más largo que el texto contiene
 * («Ministerio de Educación - MINEDU»). Las activas antes que las inactivas; sin coincidencia, null.
 */
export function institucionPorNombre<T extends { nombre: string; siglas?: string; activo: boolean }>(texto: string, lista: readonly T[]): T | null {
  const t = normal(texto)
  if (!t) return null
  const activasPrimero = [...lista].sort((a, b) => Number(b.activo) - Number(a.activo))
  const exacta = activasPrimero.find((i) => normal(i.nombre) === t || (i.siglas && normal(i.siglas) === t))
  if (exacta) return exacta
  const contenidas = activasPrimero.filter((i) => {
    const n = normal(i.nombre)
    return n.length >= 8 && ` ${t} `.includes(` ${n} `)
  })
  return contenidas.sort((a, b) => Number(b.activo) - Number(a.activo) || normal(b.nombre).length - normal(a.nombre).length)[0] ?? null
}

/** La entidad de una dependencia (su raíz en el directorio): de ella sale el organigrama. */
export function entidadDe<T extends { id: number; parent_id: number | null }>(inst: T, porId: ReadonlyMap<number, T>): T {
  let actual = inst
  const vistos = new Set<number>([inst.id])
  while (actual.parent_id !== null) {
    const padre = porId.get(actual.parent_id)
    if (!padre || vistos.has(padre.id)) break
    vistos.add(padre.id)
    actual = padre
  }
  return actual
}
