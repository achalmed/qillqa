/**
 * FUENTES EN APA 7 (2026-11-16, Edison: «las fuentes deben ser estrictamente en sistema APA, en todo el sistema Qillqa
 * y sus brazos, sin excepción»; docs/decisiones.md §Toda fuente, en APA 7). Lleva los datos de procedencia que guarda
 * Qillqa (la fuente y la norma de una institución del Directorio, la procedencia de cada dato) a las partes que piden
 * los formateadores comunes de `@qillqa/tiqsi/apa` (`referenciaPagina`, `referenciaNorma`): aquí solo se leen los
 * datos, la forma APA es la de Tiqsi. Puro; pruebas en pruebas/fuentesApa.test.ts.
 *
 * El título va entre las marcas `CURSIVA` de Tiqsi: quien lo pinta las cambia por cursiva (`TextoApa`, el pie del
 * organigrama) o las quita (`llano`).
 */
import { CURSIVA, fechaLarga, pareceApa, referenciaNorma, referenciaPagina } from '@qillqa/tiqsi/apa'

/** El texto sin las marcas de cursiva (para un `title`, para copiar). */
export const llano = (t: string): string => t.split(CURSIVA[0]).join('').split(CURSIVA[1]).join('')

/** APA 7 para lo que cambia con el tiempo y no tiene fecha: «… Recuperado el 24 de agosto de 2026, de https://…».
 *  Sin fecha de consulta, la URL sola. */
export function conRecuperado(referencia: string, consulta: string, url: string): string {
  const u = (url ?? '').trim()
  const dia = fechaLarga(consulta)
  if (!u) return referencia
  return dia ? `${referencia} Recuperado el ${dia}, de ${u}` : `${referencia} ${u}`
}

export interface FuenteInstitucion { nombre: string; siglas?: string; fuente: string; url_fuente: string; fecha_consulta: string }

/** «gob.pe — MEF: Organigrama oficial» (la forma de las cargas del Directorio) → sitio, autor y título. Lo que no tiene
 *  esa forma es el título entero, a nombre de la institución. */
export function partesFuente(fuente: string): { sitio: string; autor: string; titulo: string } {
  const t = (fuente ?? '').trim().replace(/\s+/g, ' ')
  const m = /^(.{2,80}?)\s+[—–-]\s+(.+)$/.exec(t)
  const resto = m ? m[2] : t
  const sitio = m ? m[1] : ''
  const a = /^([^:]{2,120}):\s+(.+)$/.exec(resto)
  return a ? { sitio, autor: a[1].trim(), titulo: a[2].trim() } : { sitio, autor: '', titulo: resto }
}

/** El autor de la fuente: la institución con su nombre cuando la fuente la nombra por su sigla. */
function autorDe(autor: string, inst: Pick<FuenteInstitucion, 'nombre' | 'siglas'>): string {
  const a = autor.trim()
  if (!a) return inst.nombre
  return inst.siglas && a.toUpperCase() === inst.siglas.trim().toUpperCase() ? inst.nombre : a
}

/** La fuente general de una institución (su organigrama) como página consultada: «Autor. (s. f.). *Título*. Sitio.
 *  Recuperado el …, de URL». Vacío si no tiene fuente ni URL. */
export function referenciaFuente(inst: FuenteInstitucion, cursiva: [string, string] = CURSIVA): string {
  const texto = (inst.fuente ?? '').trim()
  if (!texto && !(inst.url_fuente ?? '').trim()) return ''
  if (texto && pareceApa(texto)) return texto   // ya escrita en APA: tal cual
  const p = partesFuente(texto)
  const titulo = p.titulo || 'Documento oficial'
  return conRecuperado(referenciaPagina(titulo, autorDe(p.autor, inst), '', p.sitio, '', null, cursiva), inst.fecha_consulta, inst.url_fuente)
}

/** La fuente de un dato de la ficha (su enlace y el día en que se consultó): una página sin título guardado, a nombre
 *  de la institución, con su descripción entre corchetes (APA 7, obra sin título). */
export function referenciaDato(inst: Pick<FuenteInstitucion, 'nombre'>, url: string, fecha: string): string {
  if (!(url ?? '').trim()) return ''
  return conRecuperado(referenciaPagina('[Página web]', inst.nombre, '', '', '', null), fecha, url)
}

const TIPOS_NORMA: [RegExp, string][] = [
  [/^D\.?\s?S\.?$/i, 'Decreto Supremo'], [/^D\.?\s?Leg\.?$|^D\.?\s?L\.?$/i, 'Decreto Legislativo'],
  [/^D\.?\s?U\.?$/i, 'Decreto de Urgencia'], [/^R\.?\s?M\.?$/i, 'Resolución Ministerial'], [/^R\.?\s?S\.?$/i, 'Resolución Suprema'],
  [/^R\.?\s?D\.?$/i, 'Resolución Directoral'], [/^R\.?\s?J\.?$/i, 'Resolución Jefatural'], [/^R\.?\s?L\.?$/i, 'Resolución Legislativa'],
]
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

/** «21/04/2001» o «17 de noviembre de 2023» → «2001-04-21»; lo demás, vacío. */
function fechaIso(t: string): string {
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t.trim())
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  m = /^(\d{1,2}) de ([a-záéíóú]+) de (\d{4})$/i.exec(t.trim())
  const mes = m ? MESES.indexOf(m[2].toLowerCase().replace('setiembre', 'septiembre')) : -1
  return m && mes >= 0 ? `${m[3]}-${String(mes + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''
}

/** La norma de una institución, escrita a mano («D.S. N.° 043-2001-PCM (21/04/2001), modificado por …»), como
 *  referencia APA de norma peruana (la forma de Yachay: «Decreto Supremo N.° 043-2001-PCM, modificado por …. (2001).
 *  *Diario Oficial El Peruano*, 21 de abril de 2001.»). Lo que no trae número ni año queda «(s. f.)»; lo que ya está en
 *  APA, tal cual. */
export function referenciaNormaTexto(norma: string, cursiva: [string, string] = CURSIVA): string {
  const t = (norma ?? '').trim().replace(/\s+/g, ' ')
  if (!t) return ''
  if (pareceApa(t)) return t
  const m = /^(.+?)\s+N\.?\s?[°º]\s*(\d[\w./-]*)(.*)$/.exec(t) ?? /^(RM|DS|DL|DU|RS|RD|RJ)\s+(\d[\w./-]*)(.*)$/i.exec(t)
  if (!m) return referenciaNorma(t, '', null, '', '', cursiva)
  const tipo = TIPOS_NORMA.find(([re]) => re.test(m[1].trim()))?.[1] ?? m[1].trim()
  const numero = m[2].replace(/[.,]+$/, '')
  const anio = /(?:^|-)((?:19|20)\d\d)(?:-|\/|$)/.exec(numero)?.[1] ?? null
  let resto = m[3].trim().replace(/^[,;]\s*/, '')
  let publicada = ''
  const par = /^\(([^()]*)\)\s*,?\s*(.*)$/.exec(resto)
  if (par) {
    const f = fechaIso(par[1])
    if (f) { publicada = f; resto = par[2] } else resto = [par[1], par[2]].filter(Boolean).join(', ')
  }
  return referenciaNorma(`${tipo} N.° ${numero}`, resto, anio ?? (publicada ? publicada.slice(0, 4) : null), publicada, '', cursiva)
}

const ORDINALES: Record<string, number> = { primer: 1, primero: 1, segundo: 2, tercer: 3, tercero: 3, cuarto: 4, quinto: 5, sexto: 6 }

/** La cita en el texto de una obra con su lugar exacto, en APA 7: la cita corta de la biblioteca («Congreso de la
 *  República, 2026») y lo que la `cita` de la nota dice después del título («artículo 159, literal e), segundo párrafo»)
 *  abreviado → «(Congreso de la República, 2026, art. 159, lit. e, párr. 2)». */
export function citaConLocalizador(citaCorta: string, cita: string, titulo: string): string {
  const t = (titulo ?? '').trim()
  let lugar = (cita ?? '').trim()
  if (t && lugar.toLowerCase().startsWith(t.toLowerCase())) lugar = lugar.slice(t.length)
  lugar = lugar.replace(/^[\s,;.]+/, '')
    .replace(/\bart[ií]culos?\s+/gi, 'art. ').replace(/\bliteral\s+(\w)\)?/gi, 'lit. $1').replace(/\bnumeral\s+/gi, 'num. ')
    .replace(/\b(primer|primero|segundo|tercer|tercero|cuarto|quinto|sexto)\s+p[aá]rrafo\b/gi, (_, o: string) => `párr. ${ORDINALES[o.toLowerCase()]}`)
    .replace(/\bp[aá]rrafo\s+/gi, 'párr. ')
  return `(${[citaCorta.trim(), lugar].filter(Boolean).join(', ')})`
}
