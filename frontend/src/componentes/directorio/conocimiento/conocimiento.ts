/**
 * CONOCIMIENTO INSTITUCIONAL del Directorio (2026-12-24): lo que se sabe de cada órgano (qué es, qué hace, con qué
 * norma, con quién se relaciona), dato por dato y cada uno con su fuente, su cita y su vigencia. Aquí, los tipos de lo
 * que responde `/api/directorio/conocimiento` y la lógica que no pinta nada (qué pestañas hay, cómo se cita, qué se
 * manda al aplicar una carga); lo prueba `pruebas/conocimiento.test.ts`.
 */

export type Calidad = 'extraido' | 'inferido' | 'por_verificar'

export interface Hecho {
  id: number
  institucion_id: number
  clase: string
  clave: string
  orden: number
  titulo: string
  texto: string
  datos: Record<string, unknown>
  destino_id: number | null
  /** La relación leída desde quien la declara («es entidad adscrita a»); la arma el servidor. */
  relacion?: string
  fuente_id: number | null
  cita: string
  pagina: string
  origen_normativo: string
  calidad: Calidad
  vigente_desde: string | null
  vigente_hasta: string | null
  anterior_id: number | null
}

export interface Fuente {
  id: number
  clave: string
  tipo: string
  tipo_nombre: string
  titulo: string
  norma: string
  norma_clave: string
  fecha_publicacion: string | null
  vigente_desde: string | null
  vigente_hasta: string | null
  url: string
  fecha_consulta: string | null
  calibre_id: number | null
}

export interface FichaSaber {
  institucion_id: number
  fecha: string | null
  /** grupo → clase → hechos vigentes (o los de la fecha pedida). */
  grupos: Record<string, Record<string, Hecho[]>>
  cuenta: Record<string, number>
  calidades: Partial<Record<Calidad, number>>
  /** Relaciones de otros órganos que apuntan a este. */
  entrantes: Hecho[]
  fuentes: Fuente[]
  /** Cuántos datos de este órgano dejaron de estar vigentes. */
  anteriores: number
  total: number
}

export interface Vocabulario {
  clases: Record<string, { grupo: string; etiqueta: string; unica: boolean }>
  grupos: string[]
  calidades: Record<string, string>
  fuentes: Record<string, string>
  relaciones: Record<string, string>
  documentos: Record<string, string>
}

export interface EstructuraGuardada { id: number; etiqueta: string; nodos: number; vigente_desde: string | null }
export interface CargaHecha {
  id: number; creada_en: string; fuente: string; revertida_en: string | null
  resumen: { alta?: number; baja?: number; cambio?: number; igual?: number; organos?: number; rechazados?: number }
}
export interface CambioDeHecho { antes: Hecho; despues: Hecho | null; fuente_antes: Fuente | null; fuente_despues: Fuente | null; hasta: string | null }
export interface HistoriaSaber { cambios: CambioDeHecho[]; estructuras: EstructuraGuardada[]; cargas: CargaHecha[]; fuentes: Fuente[] }

export interface Comparacion {
  antes: string; despues: string; iguales: number
  movidos: { nombre: string; de: string; a: string; institucion_id?: number | null }[]
  renombrados: { antes: string; ahora: string; bajo: string; institucion_id?: number | null }[]
  altas: { nombre: string; bajo: string; codigo?: string }[]
  bajas: { nombre: string; bajo: string; institucion_id?: number | null }[]
}

export type Operacion = 'alta' | 'cambio' | 'igual' | 'baja'
export interface OpDePlan {
  ref: string; op: Operacion; clase: string; clave: string; titulo: string; texto: string; cita: string; calidad: Calidad
  datos: Record<string, unknown>; anterior: { texto: string; cita: string } | null; solo_cita?: boolean
}
export interface OrganoDePlan { n: number; nombre: string; codigo: string; institucion_id: number | null; motivo: string; ruta: string; ops: OpDePlan[] }
export interface Analisis {
  entidad: { id: number; nombre: string; siglas: string }
  fuente: Partial<Fuente> & { paginas?: number | null }
  /** `fuera`: adscritos que el documento nombra y que en el Directorio son entidad propia (no se crean). `conservados`:
   *  las dependencias de un órgano que el documento nombra sin desarrollar; se quedan como están. */
  estructura: (Omit<Comparacion, 'antes' | 'despues'> & { nodos: number; contra: string; fuera?: string[]; conservados?: { organo: string; cuantos: number }[] }) | null
  /** El documento dice cómo traza su organigrama (líneas, bandas, órganos a la misma altura). */
  dibujo?: boolean
  /** Lo que la estructura del YAML dice mal de sí misma: un superior que no está, un código repetido. */
  incoherencias?: string[]
  avisos: string[]
  observaciones: string[]
  organos: OrganoDePlan[]
  resumen: { alta: number; cambio: number; igual: number; baja: number; sin_ubicar: number; organos: number }
  /** Lo que este documento no trae y se queda, porque lo sustenta otro. */
  otra_fuente?: number
}

/** Las pestañas de la ficha, en su orden; «identidad» no es pestaña: va arriba, como el párrafo que dice qué es. */
export const PESTANAS = ['funciones', 'normas', 'procedimientos', 'relaciones', 'recursos'] as const
export type Pestana = (typeof PESTANAS)[number] | 'historia'

export const NOMBRE_PESTANA: Record<Pestana, string> = {
  funciones: 'Funciones', normas: 'Base legal', procedimientos: 'Procedimientos', relaciones: 'Relaciones',
  recursos: 'Recursos', historia: 'Historia',
}

/** Las pestañas que tienen algo que mostrar; «Historia», solo si algo cambió o hay más de una fuente que contar. */
export function pestanasDe(f: Pick<FichaSaber, 'cuenta' | 'anteriores' | 'entrantes'>, conHistoria = false): Pestana[] {
  const l: Pestana[] = PESTANAS.filter((g) => (f.cuenta[g] ?? 0) > 0 || (g === 'relaciones' && f.entrantes.length > 0))
  if (conHistoria || f.anteriores > 0) l.push('historia')
  return l
}

/** «43 funciones · 52 normas»: lo que hay, en una línea tenue. */
export function resumenDeCuenta(cuenta: Record<string, number>): string {
  const uno: Record<string, [string, string]> = {
    funciones: ['función', 'funciones'], normas: ['norma', 'normas'], procedimientos: ['procedimiento', 'procedimientos'],
    relaciones: ['relación', 'relaciones'], recursos: ['dato de recursos', 'datos de recursos'],
  }
  return PESTANAS.filter((g) => (cuenta[g] ?? 0) > 0).map((g) => `${cuenta[g]} ${uno[g][cuenta[g] === 1 ? 0 : 1]}`).join(' · ')
}

/** La cita de un dato como se lee al pie: «art. 3, lit. a · pág. 4». */
export function citaDe(h: Pick<Hecho, 'cita' | 'pagina'>): string {
  return [h.cita, h.pagina ? `pág. ${h.pagina}` : ''].filter(Boolean).join(' · ')
}

// --- lo que un dato guarda además de su texto ------------------------------------------------------------------------

/** Las claves conocidas de `datos`, con su nombre y en el orden en que se leen. Las demás salen después, con el suyo. */
const ROTULOS: Record<string, string> = {
  nota: 'Nota', notas: 'Notas', estado: 'Estado',
  costo: 'Costo', tarifas: 'Tarifas', plazo: 'Plazo', calificacion: 'Calificación', requisitos: 'Requisitos', formulario: 'Formulario',
  canal: 'Canal de atención', inicia_en: 'Se inicia en', atiende: 'Lo atiende', resuelve: 'Lo resuelve', reconsideracion: 'Reconsideración',
  apelacion: 'Apelación', vigencia: 'Vigencia', base_legal: 'Base legal',
  linea_base: 'Línea de base', valor_actual: 'Valor actual', metas: 'Metas', unidad: 'Unidad de medida', responsable: 'Responsable',
  objetivo_del_plan: 'Objetivo del plan', objetivo: 'Objetivo', accion: 'Acción',
  anio: 'Año', pliego: 'Pliego', unidad_ejecutora: 'Unidad ejecutora', unidades_ejecutoras: 'Unidades ejecutoras', sec_ejec: 'SEC_EJEC',
  pia: 'PIA', pim: 'PIM', monto: 'Monto', cui: 'CUI', inicio: 'Inicio', fin: 'Fin', codigo: 'Código',
  unidad_funcional: 'Unidad funcional', fecha: 'Fecha', fecha_publicacion: 'Publicación',
}
const DINERO: ReadonlySet<string> = new Set(['pia', 'pim', 'monto'])

/** Lo que ya se lee en otra parte de la fila: `*`, en cualquier clase. */
const YA_SE_VE: Record<string, readonly string[]> = {
  '*': ['plan', 'anio_base'], relacion: ['tipo', 'destino', 'condicion'], sistema: ['rol', 'tipo'], norma: ['tipo', 'numero'],
}

export interface Detalle { clave: string; rotulo: string; texto?: string; lista?: string[]; anios?: { anio: string; valor: string }[] }

const enTexto = (v: unknown): string => {
  if (v === null || v === undefined) return ''
  if (typeof v === 'object') return Object.values(v as object).map(enTexto).filter(Boolean).join(' · ')
  const t = typeof v === 'boolean' ? (v ? 'Sí' : 'No') : String(v).trim()
  return /^\d{4}-\d{2}-\d{2}$/.test(t) ? fechaCorta(t) : t
}

/** Todo lo que un dato guarda y no se ve en su fila (costo, plazo, requisitos, metas, notas…). Una clave que nadie
 *  previó también sale: lo cargado no se queda escondido. */
export function detallesDe(h: Pick<Hecho, 'clase' | 'datos'>): Detalle[] {
  const datos = h.datos ?? {}
  const fuera = new Set([...YA_SE_VE['*'], ...(YA_SE_VE[h.clase] ?? [])])
  const orden = Object.keys(ROTULOS)
  const claves = Object.keys(datos).filter((k) => !fuera.has(k))
    .sort((a, b) => (orden.indexOf(a) + 1 || 999) - (orden.indexOf(b) + 1 || 999))
  const salida: Detalle[] = []
  for (const clave of claves) {
    const v = datos[clave]
    const libre = clave.replace(/_/g, ' ')
    const rotulo = ROTULOS[clave] ?? libre.charAt(0).toUpperCase() + libre.slice(1)
    if (Array.isArray(v)) {
      const anios = v.filter((x): x is { anio: unknown; valor: unknown } => !!x && typeof x === 'object' && 'anio' in x && 'valor' in x)
      if (v.length && anios.length === v.length) salida.push({ clave, rotulo, anios: anios.map((x) => ({ anio: enTexto(x.anio), valor: enTexto(x.valor) || 's. d.' })) })
      else {
        const lista = v.map(enTexto).filter(Boolean)
        if (lista.length) salida.push({ clave, rotulo, lista })
      }
      continue
    }
    let texto = DINERO.has(clave) && typeof v === 'number' ? `S/ ${v.toLocaleString('es-PE')}` : enTexto(v)
    if (texto && clave === 'linea_base' && datos.anio_base) texto += ` (${enTexto(datos.anio_base)})`
    if (texto) salida.push({ clave, rotulo, texto })
  }
  return salida
}

/** De un trámite, lo que se pregunta primero: «S/ 853.00 · 120 días hábiles». Un costo largo se deja para el detalle. */
export function resumenDeTramite(h: Pick<Hecho, 'clase' | 'datos'>): string {
  if (h.clase !== 'procedimiento' && h.clase !== 'servicio') return ''
  return [h.datos?.costo, h.datos?.plazo].map(enTexto).filter((t) => t && t.length <= 40).join(' · ')
}

/** La fuente en una línea: la norma que la aprueba o, si no la tiene, su título. */
export function fuenteBreve(f: Pick<Fuente, 'norma' | 'titulo' | 'tipo_nombre'> | null | undefined): string {
  if (!f) return ''
  return f.norma || f.titulo || f.tipo_nombre
}

const sinTildes = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Los hechos que dicen todas las palabras buscadas (sin tildes ni mayúsculas), en el texto, el título o la cita. */
export function filtrar<T extends Pick<Hecho, 'texto' | 'titulo' | 'cita'>>(hechos: T[], q: string): T[] {
  const palabras = sinTildes(q).split(/\s+/).filter((p) => p.length > 1)
  if (!palabras.length) return hechos
  return hechos.filter((h) => { const t = sinTildes(`${h.titulo} ${h.texto} ${h.cita}`); return palabras.every((p) => t.includes(p)) })
}

/** Lo que un documento numera: su orden solo vale dentro de él. */
const NUMERADAS: ReadonlySet<string> = new Set(['objetivo', 'indicador', 'meta', 'funcion', 'competencia'])

/** Los objetivos de cada plan y las funciones de cada norma, juntos y con su nombre (el orden de dos documentos no se
 *  intercala). Un solo grupo sin nombre si todo es de una fuente o la clase no va numerada. */
export function porDocumento<T extends Pick<Hecho, 'clase' | 'fuente_id'>>(hechos: T[], fuentes: ReadonlyMap<number, Pick<Fuente, 'titulo' | 'norma' | 'tipo_nombre'>>): { nombre: string; hechos: T[] }[] {
  if (!hechos.every((h) => NUMERADAS.has(h.clase))) return [{ nombre: '', hechos }]
  const grupos = new Map<number, T[]>()
  for (const h of hechos) {
    const k = h.fuente_id ?? 0
    grupos.set(k, [...(grupos.get(k) ?? []), h])
  }
  if (grupos.size < 2) return [{ nombre: '', hechos }]
  return [...grupos].sort(([a], [b]) => Number(a === 0) - Number(b === 0)).map(([k, hs]) => {
    const f = fuentes.get(k)
    return { nombre: f ? f.titulo || fuenteBreve(f) : 'Sin fuente anotada', hechos: hs }
  })
}

/** El literal como se escribe: «a)»; un número o una clave larga se dejan como están. */
export function marcaDe(clave: string): string {
  if (!clave) return ''
  return /^[a-zñ]{1,2}$/i.test(clave) ? `${clave})` : /^\d+(\.\d+)*$/.test(clave) ? `${clave}.` : ''
}

/** «2026-07-15» → «15/07/2026». */
export function fechaCorta(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '')
  return m ? `${m[3]}/${m[2]}/${m[1]}` : ''
}

// --- la carga: qué se propone y qué se manda --------------------------------------------------------------------------

/** Lo que una carga haría en un órgano, sin lo que ya está igual: es lo que se revisa. */
export function porRevisar(o: OrganoDePlan): OpDePlan[] {
  return o.ops.filter((x) => x.op !== 'igual')
}

/** Cuántas altas, cambios y bajas quedan después de quitar lo rechazado. */
export function cuentaDeCarga(organos: OrganoDePlan[], rechazados: ReadonlySet<string>): Record<Exclude<Operacion, 'igual'>, number> & { organos: number } {
  const c = { alta: 0, cambio: 0, baja: 0, organos: 0 }
  for (const o of organos) {
    if (o.institucion_id === null) continue
    const quedan = porRevisar(o).filter((x) => !rechazados.has(x.ref))
    if (quedan.length) c.organos += 1
    for (const x of quedan) c[x.op as 'alta' | 'cambio' | 'baja'] += 1
  }
  return c
}

/** Rechazar o aceptar de una vez todo lo de un órgano: el conjunto nuevo de rechazados. */
export function conmutarOrgano(o: OrganoDePlan, rechazados: ReadonlySet<string>): Set<string> {
  const refs = porRevisar(o).map((x) => x.ref)
  const s = new Set(rechazados)
  const todos = refs.length > 0 && refs.every((r) => s.has(r))
  for (const r of refs) { if (todos) s.delete(r); else s.add(r) }
  return s
}

/** La estructura que trae el documento, ¿es otra que la del Directorio? (entonces primero va el organigrama). */
export function estructuraCambia(e: Analisis['estructura']): boolean {
  return !!e && e.movidos.length + e.renombrados.length + e.altas.length + e.bajas.length > 0
}

/** «3 altas, 1 cambio»: el resumen de lo que hará la carga. */
export function fraseDeCarga(c: { alta: number; cambio: number; baja: number }): string {
  const p = (n: number, uno: string, varios: string) => (n ? `${n} ${n === 1 ? uno : varios}` : '')
  return [p(c.alta, 'dato nuevo', 'datos nuevos'), p(c.cambio, 'cambio', 'cambios'), p(c.baja, 'baja', 'bajas')].filter(Boolean).join(', ') || 'nada que cambiar'
}

/** Qué le observaría la revisión al organigrama ensayado que hoy no le observa. */
export function fraseDeEnsayo(e: { nuevas: { gravedad: string }[]; resueltas: number }): string {
  const n = e.nuevas.length, graves = e.nuevas.filter((o) => o.gravedad === 'grave').length
  const seVan = e.resueltas ? ` Se ${e.resueltas === 1 ? 'resuelve 1 que ya tenía' : `resuelven ${e.resueltas} que ya tenía`}.` : ''
  if (!n) return `La revisión no le observa nada nuevo.${seVan}`
  return `La revisión le observa ${n} ${n === 1 ? 'cosa nueva' : 'cosas nuevas'}${graves ? `, ${graves} ${graves === 1 ? 'grave' : 'graves'}` : ''}. Compruébalas en el documento antes de guardar.${seVan}`
}
