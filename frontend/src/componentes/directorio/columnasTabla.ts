/**
 * LOS DATOS DE LA TABLA Y DE LAS FICHAS EN MARKDOWN (2026-10-28) — Edison: «que pueda generar tablas como esta, en
 * varias combinaciones» (N.º · Municipalidad · Gremio o sindicato · Nombre · Cargo · Lugar · Teléfono y las abreviaturas
 * al pie) y, «para formato lista, varias variedades similares» (grupos con su título, «1. Nombre» y debajo «Gremio: …»,
 * «Cargo: …», «Teléfono: …»). Puro: el catálogo de datos, los modelos de un toque, mover un dato, lo que se guarda en el
 * navegador y el título de cada grupo. El servidor arma el archivo (`a_markdown` de `servicios/contactos.py`, con las
 * mismas claves que `ELEGIBLES_MD`).
 */
import { infoDe, type Agrupacion, type ContactoLista, type Grupo, type Instituciones } from './contactos.ts'

export type ClaveColumna = 'numero' | 'institucion' | 'organizacion' | 'nombre' | 'cargo' | 'cargo_institucion' | 'cargo_organizacion'
  | 'lugar' | 'telefono' | 'correo' | 'notas'

export interface Columna { clave: ClaveColumna; rotulo: string; siglas: boolean; activa: boolean }

/** El título por omisión de cada columna, en el orden de partida. */
export const COLUMNAS: { clave: ClaveColumna; rotulo: string }[] = [
  { clave: 'numero', rotulo: 'N.º' }, { clave: 'institucion', rotulo: 'Institución' }, { clave: 'organizacion', rotulo: 'Organización' },
  { clave: 'nombre', rotulo: 'Nombre' }, { clave: 'cargo', rotulo: 'Cargo' }, { clave: 'cargo_institucion', rotulo: 'Cargo en la institución' },
  { clave: 'cargo_organizacion', rotulo: 'Cargo en la organización' }, { clave: 'lugar', rotulo: 'Lugar' },
  { clave: 'telefono', rotulo: 'Teléfono' }, { clave: 'correo', rotulo: 'Correo' }, { clave: 'notas', rotulo: 'Notas' },
]
export const ROTULO = Object.fromEntries(COLUMNAS.map((c) => [c.clave, c.rotulo])) as Record<ClaveColumna, string>
/** Las que pueden salir en siglas, con su leyenda al pie. */
export const CON_SIGLAS: ReadonlySet<ClaveColumna> = new Set(['institucion', 'organizacion'])

/** Los modelos de un toque: qué columnas, en qué orden y con qué títulos; el resto queda apagado debajo. */
export const MODELOS: { nombre: string; columnas: { clave: ClaveColumna; rotulo?: string; siglas?: boolean }[] }[] = [
  { nombre: 'Básica', columnas: [{ clave: 'numero' }, { clave: 'nombre' }, { clave: 'cargo' }, { clave: 'telefono' }] },
  {
    nombre: 'Gremios', columnas: [{ clave: 'numero' }, { clave: 'institucion', siglas: true }, { clave: 'organizacion', rotulo: 'Gremio o sindicato' },
      { clave: 'nombre' }, { clave: 'cargo' }, { clave: 'lugar' }, { clave: 'telefono' }],
  },
  {
    nombre: 'Gremio breve', columnas: [{ clave: 'numero' }, { clave: 'nombre' }, { clave: 'organizacion', rotulo: 'Gremio', siglas: true },
      { clave: 'cargo' }, { clave: 'telefono' }],
  },
  {
    nombre: 'Completa', columnas: [{ clave: 'numero' }, { clave: 'nombre' }, { clave: 'cargo_institucion' }, { clave: 'institucion', siglas: true },
      { clave: 'cargo_organizacion' }, { clave: 'organizacion', siglas: true }, { clave: 'lugar' }, { clave: 'telefono' }, { clave: 'correo' }],
  },
]

/** Las columnas de un modelo: primero las suyas, encendidas y en su orden; luego las demás, apagadas. */
export function deModelo(nombre: string): Columna[] {
  const m = MODELOS.find((x) => x.nombre === nombre) ?? MODELOS[0]
  const suyas = m.columnas.map((c) => ({ clave: c.clave, rotulo: c.rotulo ?? ROTULO[c.clave], siglas: !!c.siglas, activa: true }))
  const resto = COLUMNAS.filter((c) => !m.columnas.some((x) => x.clave === c.clave)).map((c) => ({ ...c, siglas: false, activa: false }))
  return [...suyas, ...resto]
}

/** Sube (−1) o baja (+1) una columna un lugar; en el borde no hace nada. */
export function mover(cols: Columna[], i: number, paso: -1 | 1): Columna[] {
  const j = i + paso
  if (j < 0 || j >= cols.length) return cols
  const otra = [...cols]
  ;[otra[i], otra[j]] = [otra[j], otra[i]]
  return otra
}

/** Lo que viaja al servidor: solo las encendidas, con el título vacío si es el de siempre. */
export function paraEnviar(cols: Columna[]): { clave: ClaveColumna; rotulo: string; siglas: boolean }[] {
  return cols.filter((c) => c.activa).map((c) => ({ clave: c.clave, rotulo: c.rotulo.trim() === ROTULO[c.clave] ? '' : c.rotulo.trim(), siglas: CON_SIGLAS.has(c.clave) && c.siglas }))
}

/** Lee lo guardado en el navegador; si falta, está roto o le falta alguna columna, vuelve al modelo «Gremios». */
export function leerGuardadas(texto: string | null): Columna[] {
  try {
    const v = JSON.parse(texto ?? '') as Columna[]
    const claves = new Set(v.map((c) => c.clave))
    if (Array.isArray(v) && v.length === COLUMNAS.length && COLUMNAS.every((c) => claves.has(c.clave))) {
      return v.map((c) => ({ clave: c.clave, rotulo: String(c.rotulo ?? ROTULO[c.clave]), siglas: !!c.siglas, activa: !!c.activa }))
    }
  } catch { /* vacío o roto: el modelo de partida */ }
  return deModelo('Gremios')
}

/** El nivel del lugar elegido como filtro, que el título ya dice: la columna Lugar muestra solo lo de debajo. */
export function lugarComun(nivel: 0 | 1 | 2 | undefined): '' | 'departamento' | 'provincia' | 'distrito' {
  return nivel === undefined ? '' : (['departamento', 'provincia', 'distrito'] as const)[nivel]
}

/** Cómo se titula un grupo por institución u organización en el archivo. */
export type FormaTitulo = 'lista' | 'siglas' | 'nombre' | 'nombre_siglas'
export const FORMAS_TITULO: { v: FormaTitulo; t: string }[] = [
  { v: 'lista', t: 'Como en la lista' }, { v: 'siglas', t: 'Siglas' }, { v: 'nombre', t: 'Nombre' }, { v: 'nombre_siglas', t: 'Nombre (siglas)' },
]

/** El título de un grupo por institución u organización con la forma pedida, con las siglas que tenga la ficha (las de
 *  la institución, o las de la organización escrita en el contacto); otro modo, o sin nombre, queda como estaba. */
export function tituloDeGrupo<T extends ContactoLista & { organizacion_siglas?: string }>(g: Grupo<T>, modo: Agrupacion | '', forma: FormaTitulo,
  institucion: Instituciones): string {
  const c = g.contactos[0]
  if (forma === 'lista' || !c || (modo !== 'institucion' && modo !== 'organizacion')) return g.titulo
  const inst = infoDe(institucion, c.institucion_id)
  const org = modo === 'organizacion' ? (c.organizacion ?? '').trim() : ''
  const nombre = (org || inst?.nombre || '').trim()
  const siglas = ((org ? c.organizacion_siglas : inst?.siglas) ?? '').trim()
  if (!nombre) return g.titulo
  if (forma === 'siglas') return siglas || nombre
  if (forma === 'nombre') return nombre
  return siglas && siglas.toLocaleLowerCase('es') !== nombre.toLocaleLowerCase('es') ? `${nombre} (${siglas})` : nombre
}
