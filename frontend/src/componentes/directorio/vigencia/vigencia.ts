/**
 * QUÉ TAN AL DÍA ESTÁ CADA DATO (2026-12-25, Edison: «cuáles debo actualizar, con qué frecuencia, un indicador visual de
 * ello, sus vencimientos, fechas, fases»). Lo calcula el servidor (backend/app/servicios/conocimiento/seguimiento.py); aquí
 * va lo que no pinta nada: tipos, frases, orden y el YAML que arma el formulario de un documento. Lo prueba
 * `pruebas/vigencia.test.ts`.
 */
import { fechaLegible } from '../../../directorio.ts'

export type Fase = 'vencido' | 'por_vencer' | 'por_revisar' | 'sin_fecha' | 'falta' | 'al_dia' | 'reemplazado'
export interface FaseInfo { clave: Fase; nombre: string; que: string }
export interface Frecuencia { clave: string; nombre: string; propuesto: number; meses: number; razon: string }
export interface Pendiente { clave: string; nombre: string; fase: Fase; toca: string | null; motivo: string; novedades: number }
export interface VigenciaDeEntidad { id: number; fase: Fase | ''; cuenta: Partial<Record<Fase, number>>; pendientes: Pendiente[] }
export interface Automatica { elperuano: boolean; gobpe: boolean; ultima: string; resultado: string }
export interface Vigencias { fases: FaseInfo[]; frecuencias: Frecuencia[]; automatica: Automatica; entidades: VigenciaDeEntidad[] }

export interface Dicho { corresponde?: boolean; revisado_en?: string; cada_meses?: number; vence?: string }
export interface Item {
  clave: string; nombre: string; toca_seguro: 'si' | 'puede' | 'no'; cuenta: boolean; cada_meses: number; fase: Fase | ''
  toca: string | null; motivo: string; por_que?: string; titulo?: string; url?: string; publicado?: string | null; desde?: string | null
  hasta?: string | null; deducido?: boolean; revisado?: string | null; reemplazados?: number; novedades: number; a_mano: boolean; nota: string; dicho: Dicho
}
/** Una oficina que nombró un documento recibido y el organigrama no tiene igual (servicios/conocimiento/propuestas_organos.py). */
export interface OrganoPropuesto {
  que: 'falta' | 'parecido' | 'lugar'; nombre: string; superior: string; superior_id: number | null
  /** El órgano que ya está: el que se le parece o el mismo, dentro de otro. */
  organo_id: number | null; organo: string; superior_hoy: string; fuente: string
}
export interface Novedad { id: number; institucion_id: number; asunto: string; origen: 'elperuano' | 'gobpe' | 'documento'; titulo: string; pegado: string; url: string; fecha: string | null; organo?: OrganoPropuesto }

/** Qué hay que revisar de esa oficina, en una frase. */
export function fraseDeOrgano(o: OrganoPropuesto): string {
  if (o.que === 'lugar') return `El documento la pone dentro de ${o.superior}; el organigrama, dentro de ${o.superior_hoy}.`
  const donde = o.superior ? ` El documento la pone dentro de ${o.superior}.` : ''
  return o.que === 'parecido' ? `No está con ese nombre; se parece a «${o.organo}».${donde}` : `No está en el organigrama.${donde}`
}
export interface Seguimiento { clase: string; items: Item[]; novedades: Novedad[] }

export type Toca = 'si' | 'puede' | 'no'
export interface DocumentoDeGestion {
  clave: string; sigla: string; nombre: string; que_es: string; norma: string; articulo: string; url: string; aprueba: string; dura: string
  plazo: string; cada_meses: number; razon: string; prioritario: boolean; verificado: boolean; tipos: Record<string, [Toca, string]>
}
export interface Matriz { clases: { clave: string; nombre: string }[]; documentos: DocumentoDeGestion[] }

/** De lo que más apura a lo que menos. `falta` va aparte: un dato que no está no envejece. */
export const URGENTES: Fase[] = ['vencido', 'por_vencer', 'por_revisar', 'sin_fecha']
export const NOMBRE_FASE: Record<Fase, string> = {
  vencido: 'Vencido', por_vencer: 'Por vencer', por_revisar: 'Por revisar', sin_fecha: 'Sin fecha', falta: 'Falta', al_dia: 'Al día', reemplazado: 'Reemplazado',
}

export const esDocumento = (clave: string) => clave !== 'funcionarios' && clave !== 'contacto'

/** «cada mes», «cada 3 meses», «cada año», «cada 2 años». */
export function cada(meses: number): string {
  if (meses % 12 === 0) return meses === 12 ? 'cada año' : `cada ${meses / 12} años`
  return meses === 1 ? 'cada mes' : `cada ${meses} meses`
}

/** La línea de un ítem: el motivo si lo hay y, si no, cuándo toca volver a mirarlo. */
export function lineaDe(i: Pick<Item, 'fase' | 'motivo' | 'toca'>): string {
  if (i.motivo) return i.motivo
  if (i.fase === 'vencido' && i.toca) return `Venció el ${fechaLegible(i.toca)}`
  if (i.fase === 'por_vencer' && i.toca) return `Vence el ${fechaLegible(i.toca)}`
  return i.toca ? `Toca revisarlo el ${fechaLegible(i.toca)}` : ''
}

/** «1 por vencer, 2 por revisar» de una entidad; lo que falta no entra: lo dice el avance. */
export function fraseDeCuenta(cuenta: Partial<Record<Fase, number>>): string {
  const partes = URGENTES.filter((f) => cuenta[f]).map((f) => `${cuenta[f]} ${NOMBRE_FASE[f].toLowerCase()}`)
  return partes.join(', ') || (cuenta.al_dia ? 'Todo lo cargado está al día' : 'Sin datos cargados que revisar')
}

/** Suma de fases de varias entidades. */
export function sumar(entidades: readonly VigenciaDeEntidad[]): Record<Fase, number> {
  const s: Record<Fase, number> = { vencido: 0, por_vencer: 0, por_revisar: 0, sin_fecha: 0, falta: 0, al_dia: 0, reemplazado: 0 }
  for (const e of entidades) for (const f of Object.keys(e.cuenta) as Fase[]) s[f] += e.cuenta[f] ?? 0
  return s
}

export interface Fila extends Pendiente { id: number }
/** «Qué actualizar primero»: una fila por dato, lo más urgente arriba y, a igual urgencia, lo que vence antes. Sin fase elegida
 *  no entra lo que falta, que son cientos y taparían lo que está envejeciendo. */
export function primero(entidades: readonly VigenciaDeEntidad[], f: { fase: Fase | ''; clave: string; ids?: ReadonlySet<number> | null }, nombre: (id: number) => string): Fila[] {
  const orden = (x: Fase) => { const k = URGENTES.indexOf(x); return k < 0 ? URGENTES.length : k }
  return entidades.filter((e) => !f.ids || f.ids.has(e.id))
    .flatMap((e) => e.pendientes.map((p) => ({ ...p, id: e.id })))
    .filter((p) => (f.fase ? p.fase === f.fase : URGENTES.includes(p.fase)) && (!f.clave || p.clave === f.clave))
    .sort((a, b) => orden(a.fase) - orden(b.fase) || (a.toca ?? '9999').localeCompare(b.toca ?? '9999')
      || Number(b.novedades > 0) - Number(a.novedades > 0) || nombre(a.id).localeCompare(nombre(b.id), 'es'))
}

const PROMPT: Record<string, string> = {
  rof: 'rof', mop: 'rof', tupa: 'tupa', tusne: 'tupa', pei: 'planes', poi: 'planes', pesem: 'planes', pdrc: 'planes', pdlc: 'planes', plan_empresa: 'planes',
  cpe: 'personal', cap: 'personal', pap: 'personal', mpp: 'personal', mcc: 'personal', norma_organizacion: 'norma', politica_nacional: 'norma',
}
/** Qué prompt lee cada documento (las claves de `DOCUMENTOS`, en prompt.py); los demás, el general. */
export const promptDe = (clave: string) => PROMPT[clave] ?? 'general'

export interface DatosDocumento { titulo: string; norma: string; url: string; publicado: string; desde: string; hasta: string }
/** El mismo sobre que devuelve la IA, solo con el documento: JSON es YAML válido, y así entra por el cargador de siempre. */
export function sobreDeDocumento(entidad: { id: number; nombre: string }, clave: string, d: DatosDocumento, hoy: string): string {
  // «Norma de organización» no es un tipo de fuente: es la ley o el estatuto que la organiza.
  const tipo = clave === 'norma_organizacion' ? 'ley' : clave
  return JSON.stringify({
    tipo: 'conocimiento-institucional', version: 1, solo_documento: true, entidad: { id: entidad.id, nombre: entidad.nombre },
    fuente: { tipo, titulo: d.titulo.trim(), norma: d.norma.trim(), url: d.url.trim(), fecha_publicacion: d.publicado || null, vigente_desde: d.desde || null, vigente_hasta: d.hasta || null, fecha_consulta: hoy },
  })
}

/** La fecha de hoy en Lima, como la guarda el servidor. */
export const hoyIso = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date())
