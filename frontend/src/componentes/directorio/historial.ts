/**
 * EL HISTORIAL DE TRATO CON UN CONTACTO (2026-12-13), puro. La ficha tenía las visitas en una lista y los documentos en
 * otras dos (enviados y recibidos); aquí se unen en una sola línea de tiempo, de lo más reciente a lo más antiguo, sin
 * perder nada: cada hecho conserva su fecha, su título, su detalle y a dónde lleva.
 */

export type ClaseHecho = 'enviado' | 'recibido' | 'visita'

export interface Hecho {
  clave: string
  clase: ClaseHecho
  /** AAAA-MM-DD ('' si el hecho no tiene fecha: va al final). */
  fecha: string
  titulo: string
  detalle: string
  /** La ruta de Qillqa que lo abre ('' si no lleva a ninguna parte, como una visita). */
  ruta: string
  /** El id de la visita, para poder quitarla. */
  visitaId?: number
  registradoPor?: number | null
  /** En qué va (un documento enviado): la clave elige el tono del punto; el texto ya dice por dónde salió. */
  estado?: { clave: string; texto: string; ayuda: string }
}

export interface DocumentoDeFicha {
  id: number; numero: string; fecha: string; asunto: string; estado: string; rol?: 'destinatario' | 'copia'
  /** Del dueño del documento (2026-12-13): en qué va, por qué medios salió y si tiene respuesta. */
  situacion?: { clave: string; texto: string; ayuda: string }
  medios?: string[]
  respondido?: boolean
}
export interface VisitaDeFicha { id: number; fecha: string; motivo: string; donde: string; registro: string; registrado_por: number | null }

const dia = (iso: string) => (/^\d{4}-\d{2}-\d{2}/.test(iso ?? '') ? iso.slice(0, 10) : '')

const COMO_MEDIO: Record<string, string> = { mesa_partes: 'por mesa de partes', correo: 'por correo', whatsapp: 'por WhatsApp', presencial: 'en físico' }
const AUN_NO_SALE = new Set(['borrador', 'en_revision', 'aprobado', 'observado', 'por_firmar', 'firmado'])
const enLista = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`)

/**
 * En qué va un documento enviado, en una línea (2026-12-13, Edison: «que me indique sutil y elegantemente el estado del
 * documento y por qué medios se envió»): «Firmado», «Enviado por WhatsApp», «Enviado por mesa de partes y por correo ·
 * con cargo · respondido». `undefined` si el dueño del documento no lo dice (un servidor de antes).
 */
export function estadoDeEnviado(d: DocumentoDeFicha): Hecho['estado'] {
  if (!d.situacion) return undefined
  const medios = enLista((d.medios ?? []).map((m) => COMO_MEDIO[m]).filter(Boolean))
  // Una respuesta solo cuenta en lo que ya salió (un borrador enlazado a otro documento no está «respondido»).
  const respondido = !!d.respondido && !AUN_NO_SALE.has(d.situacion.clave)
  // Lo que falta también se dice (2026-12-13, Edison: «¿fue respondida o no? ¿Puedo darme cuenta solo viendo?»).
  const cola = AUN_NO_SALE.has(d.situacion.clave) ? (d.situacion.clave === 'firmado' ? 'falta enviarlo' : 'aún no sale') : respondido ? 'respondido' : 'sin respuesta'
  // «Recibido» es del destinatario, y en la ficha de un contacto se leía como si lo hubiera recibido uno (2026-12-13,
  // Edison: «¿no tendría que decir enviado por mesa de partes?»): aquí es «Enviado … · con cargo».
  const conCargo = d.situacion.clave === 'recibido'
  const texto = [[conCargo ? 'Enviado' : d.situacion.texto, medios].filter(Boolean).join(' '), conCargo ? 'con cargo' : '', cola].filter(Boolean).join(' · ')
  return { clave: respondido ? 'completo' : d.situacion.clave, texto, ayuda: d.situacion.ayuda }
}

/** Todo en una lista, lo más reciente primero; a igual fecha, en el orden en que llegó (enviados, recibidos, visitas). */
export function unirHistorial(enviados: readonly DocumentoDeFicha[], recibidos: readonly DocumentoDeFicha[], visitas: readonly VisitaDeFicha[],
  estado: (e: string) => string = (e) => e): Hecho[] {
  const hechos: Hecho[] = [
    ...enviados.map((d): Hecho => ({
      clave: `e${d.id}`, clase: 'enviado', fecha: dia(d.fecha), titulo: d.numero || 'Documento sin número',
      // Con la situación que da su dueño, el estado va en su propia línea (con su punto); sin ella, al final del detalle.
      detalle: [d.asunto || 'Sin asunto', d.rol === 'copia' ? 'con copia' : '', d.situacion ? '' : estado(d.estado)].filter(Boolean).join(' · '), ruta: `/documentos/${d.id}`,
      estado: estadoDeEnviado(d),
    })),
    ...recibidos.map((d): Hecho => ({
      clave: `r${d.id}`, clase: 'recibido', fecha: dia(d.fecha), titulo: d.numero || 'Recibido sin número',
      detalle: [d.asunto || 'Sin asunto', estado(d.estado)].filter(Boolean).join(' · '), ruta: `/recibidos?ver=${d.id}`,
    })),
    ...visitas.map((v): Hecho => ({
      clave: `v${v.id}`, clase: 'visita', fecha: dia(v.fecha), titulo: v.motivo || 'Visita sin motivo anotado',
      detalle: [v.donde, v.registro && `anotó ${v.registro}`].filter(Boolean).join(' · '), ruta: '', visitaId: v.id, registradoPor: v.registrado_por,
    })),
  ]
  return hechos.map((h, i) => ({ h, i })).sort((a, b) => (a.h.fecha === b.h.fecha ? a.i - b.i : a.h.fecha < b.h.fecha ? 1 : -1)).map((x) => x.h)
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre']

/** La fecha en palabras: «hoy», «ayer», «hace 5 días», «12 de noviembre» y, de otro año, «12 de noviembre de 2025».
 *  `hoy` es AAAA-MM-DD (la hora del Perú la pone quien llama). */
export function fechaEnPalabras(iso: string, hoy: string): string {
  const f = dia(iso)
  if (!f) return 'Sin fecha'
  const dias = Math.round((Date.parse(`${hoy}T00:00:00Z`) - Date.parse(`${f}T00:00:00Z`)) / 86_400_000)
  if (dias === 0) return 'Hoy'
  if (dias === 1) return 'Ayer'
  if (dias > 1 && dias < 7) return `Hace ${dias} días`
  if (dias === -1) return 'Mañana'
  const texto = `${Number(f.slice(8, 10))} de ${MESES[Number(f.slice(5, 7)) - 1] ?? ''}`
  return f.slice(0, 4) === hoy.slice(0, 4) ? texto : `${texto} de ${f.slice(0, 4)}`
}

/** El rótulo del mes de un hecho, para separar la línea de tiempo: «Diciembre de 2026». */
export function mesEnPalabras(iso: string): string {
  const f = dia(iso)
  if (!f) return 'Sin fecha'
  const m = MESES[Number(f.slice(5, 7)) - 1] ?? ''
  return `${m.charAt(0).toUpperCase()}${m.slice(1)} de ${f.slice(0, 4)}`
}

/** El trato con un contacto, como lo resume el servidor para la lista (`GET /api/directorio/trato`, `detalle`). */
export interface TratoDeContacto { n: number; por_enviar: number; enviados: number; respondidos: number; medios: string[]; recibidos: number }

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`
const NOMBRE_MEDIO: Record<string, string> = { mesa_partes: 'mesa de partes', correo: 'correo', whatsapp: 'WhatsApp', presencial: 'en físico' }

/** Lo que dice el indicador de la lista al pasar el cursor o al leerlo en voz: «2 documentos: 1 enviado (respondido),
 *  1 por enviar · por mesa de partes · 1 recibido de él». Pura. */
export function rotuloDeTrato(t: TratoDeContacto): string {
  const partes: string[] = []
  if (t.n > 0) {
    const sin = t.enviados - t.respondidos
    const de: string[] = []
    if (t.respondidos > 0) de.push(plural(t.respondidos, 'respondido', 'respondidos'))
    if (sin > 0) de.push(`${sin} sin respuesta`)
    if (t.por_enviar > 0) de.push(`${t.por_enviar} por enviar`)
    partes.push(`${plural(t.n, 'documento para este contacto', 'documentos para este contacto')}: ${de.join(', ')}`)
    const medios = t.medios.map((m) => NOMBRE_MEDIO[m]).filter(Boolean)
    if (medios.length) partes.push(`enviado por ${enLista(medios)}`)
  }
  if (t.recibidos > 0) partes.push(plural(t.recibidos, 'documento recibido de este contacto', 'documentos recibidos de este contacto'))
  return partes.join(' · ')
}
