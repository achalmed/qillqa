/**
 * EL ÁRBOL DEL ESTADO, en filas (2026-12-25, Edison: «organizar mejor esto visualmente, que se note las jerarquías»).
 *
 * Lo puro: de miles de fichas a las filas que se ven. Nada se dibuja aquí. Reglas:
 *  - cada entidad raíz va en su grupo (ministerios, gobiernos regionales…), plegada de entrada;
 *  - los hijos de una entidad van juntos por su clase de órgano, en el orden de un reglamento;
 *  - al buscar o filtrar se ven los que casan CON SU RUTA hasta la entidad; la ruta va atenuada;
 *  - un nodo que casa se puede abrir para ver todo lo suyo, aunque eso no case.
 */
import { ORDEN_TIPOS, esEntidad, normal, tipoVarios, type Institucion } from '../../directorio.ts'

/** Las clases de órgano en el orden de un reglamento de organización, con su nombre en plural. */
export const CLASES: [string, string][] = [
  ['alta_direccion', 'Alta dirección'], ['organo_resolutivo', 'Órganos resolutivos'], ['organo_consultivo', 'Órganos consultivos'],
  ['organo_control', 'Control institucional'], ['organo_defensa', 'Defensa jurídica'], ['organo_asesoramiento', 'Órganos de asesoramiento'],
  ['organo_apoyo', 'Órganos de apoyo'], ['organo_linea', 'Órganos de línea'], ['organo_especializado', 'Órganos especializados'],
  ['organo_desconcentrado', 'Órganos desconcentrados'], ['unidad_organica', 'Unidades orgánicas'], ['comision', 'Comisiones y comités'],
  ['programa', 'Programas'], ['proyecto', 'Proyectos'], ['', 'Otras dependencias'], ['adscrito', 'Organismos adscritos'],
]
const PUESTO = new Map(CLASES.map(([c], k) => [c, k]))
const NOMBRE = new Map(CLASES)
const puestoDe = (c: string) => PUESTO.get(c) ?? PUESTO.get('')!

export interface Indice {
  porId: Map<number, Institucion>
  hijos: Map<number, Institucion[]>
  raices: Institucion[]
  /** Cuántas dependencias tiene debajo, a cualquier nivel. */
  debajo: Map<number, number>
  /** Lo que se busca de cada una, ya sin tildes ni mayúsculas (se calcula una vez, no en cada tecla). */
  texto: Map<number, string>
}

export function indexar(todas: readonly Institucion[]): Indice {
  const porId = new Map(todas.map((i) => [i.id, i]))
  const hijos = new Map<number, Institucion[]>()
  const raices: Institucion[] = []
  for (const i of todas) {
    if (i.parent_id !== null && porId.has(i.parent_id)) {
      const l = hijos.get(i.parent_id)
      if (l) l.push(i)
      else hijos.set(i.parent_id, [i])
    } else raices.push(i)
  }
  const compara = new Intl.Collator('es').compare
  for (const l of hijos.values()) l.sort((a, b) => puestoDe(a.categoria) - puestoDe(b.categoria) || a.orden - b.orden || compara(a.nombre, b.nombre))
  raices.sort((a, b) => ORDEN_TIPOS.indexOf(a.tipo) - ORDEN_TIPOS.indexOf(b.tipo) || compara(a.nombre, b.nombre))
  const debajo = new Map<number, number>()
  const vistos = new Set<number>()
  const contar = (id: number): number => {
    if (vistos.has(id)) return debajo.get(id) ?? 0      // un ciclo en los datos no cuelga la página
    vistos.add(id)
    const n = (hijos.get(id) ?? []).reduce((s, h) => s + 1 + contar(h.id), 0)
    debajo.set(id, n)
    return n
  }
  for (const r of raices) contar(r.id)
  return { porId, hijos, raices, debajo, texto: new Map(todas.map((i) => [i.id, normal(`${i.nombre} ${i.siglas} ${i.region}`)])) }
}

/** De la raíz a la ficha (sin ella). */
export function rutaDe(ind: Pick<Indice, 'porId'>, id: number): Institucion[] {
  const ruta: Institucion[] = []
  const vistos = new Set([id])
  let p = ind.porId.get(id)?.parent_id ?? null
  while (p !== null && !vistos.has(p)) {
    const i = ind.porId.get(p)
    if (!i) break
    vistos.add(p)
    ruta.unshift(i)
    p = i.parent_id
  }
  return ruta
}

export type Fila =
  | { clase: 'grupo'; clave: string; texto: string; n: number }
  | { clase: 'apartado'; clave: string; texto: string; nivel: number; n: number }
  | { clase: 'nodo'; clave: string; inst: Institucion; nivel: number; hijos: number; debajo: number; abierto: boolean
      /** Casa con lo buscado (sin búsqueda, siempre): el resto es la ruta que lleva a ella. */
      casa: boolean }

export interface Vista {
  /** Los que la persona abrió: enseñan todo lo suyo. */
  abiertos: ReadonlySet<number>
  /** Los que la persona cerró durante una búsqueda (la ruta se abre sola). */
  cerrados: ReadonlySet<number>
}

/** Las filas a la vista, en orden. `casa` es null cuando no se busca ni se filtra nada. */
export function filasDe(ind: Indice, vista: Vista, casa: ((i: Institucion) => boolean) | null): { filas: Fila[]; hallados: number } {
  let hallados = 0
  const halladas = new Set<number>()
  const enRuta = new Set<number>()
  if (casa) {
    for (const i of ind.porId.values()) {
      if (!casa(i)) continue
      hallados += 1
      halladas.add(i.id)
      let p = i.parent_id
      while (p !== null && !enRuta.has(p) && ind.porId.has(p)) { enRuta.add(p); p = ind.porId.get(p)!.parent_id }
    }
  }
  const seVe = (i: Institucion) => !casa || halladas.has(i.id) || enRuta.has(i.id)
  const filas: Fila[] = []
  const vistos = new Set<number>()
  const poner = (i: Institucion, nivel: number, unico = false) => {
    if (vistos.has(i.id)) return
    vistos.add(i.id)
    const suyos = ind.hijos.get(i.id) ?? []
    // El único hijo se abre con su padre (un ministerio cuyo ROF empieza en el Despacho Ministerial): si no, habría que tocar dos veces.
    const todoLoSuyo = vista.abiertos.has(i.id) || (unico && !vista.cerrados.has(i.id))
    const porRuta = !todoLoSuyo && enRuta.has(i.id) && !vista.cerrados.has(i.id)
    const abierto = suyos.length > 0 && (todoLoSuyo || porRuta)
    filas.push({ clase: 'nodo', clave: `n${i.id}`, inst: i, nivel, hijos: suyos.length, debajo: ind.debajo.get(i.id) ?? 0, abierto, casa: !casa || halladas.has(i.id) })
    if (!abierto) return
    const alaVista = todoLoSuyo ? suyos : suyos.filter(seVe)
    // Los apartados ordenan a los hijos de una ENTIDAD; más abajo casi todo es unidad orgánica y el rótulo se repetiría.
    const conApartados = esEntidad(i) && new Set(alaVista.map((h) => puestoDe(h.categoria))).size > 1
    let previo = -1
    for (const h of alaVista) {
      const k = puestoDe(h.categoria)
      if (conApartados && k !== previo) {
        previo = k
        const [clave, texto] = CLASES[k]
        filas.push({ clase: 'apartado', clave: `a${i.id}-${clave}`, texto: NOMBRE.get(clave) ?? texto, nivel: nivel + 1, n: alaVista.filter((x) => puestoDe(x.categoria) === k).length })
      }
      poner(h, nivel + 1, todoLoSuyo && suyos.length === 1)
    }
  }
  let grupo = ''
  for (const r of ind.raices) {
    if (!seVe(r)) continue
    const tipo = ORDEN_TIPOS.includes(r.tipo) ? r.tipo : 'otro'
    if (tipo !== grupo) {
      grupo = tipo
      filas.push({ clase: 'grupo', clave: `g${tipo}`, texto: tipoVarios(tipo), n: ind.raices.filter((x) => (ORDEN_TIPOS.includes(x.tipo) ? x.tipo : 'otro') === tipo && seVe(x)).length })
    }
    poner(r, 0)
  }
  return { filas, hallados }
}

/** Cómo queda la vista al tocar la flecha de un nodo: abierto se cierra; cerrado se abre con todo lo suyo. */
export function alternar(vista: Vista, id: number, estabaAbierto: boolean): Vista {
  const abiertos = new Set(vista.abiertos)
  const cerrados = new Set(vista.cerrados)
  if (estabaAbierto) { abiertos.delete(id); cerrados.add(id) } else { abiertos.add(id); cerrados.delete(id) }
  return { abiertos, cerrados }
}

/** El nombre en trozos, con los que casan marcados (sin tildes ni mayúsculas): para resaltarlos. */
export function trozos(nombre: string, q: string): { t: string; marca: boolean }[] {
  const palabras = normal(q).split(' ').filter((p) => p.length > 1)
  if (!palabras.length) return [{ t: nombre, marca: false }]
  const llano = [...nombre].map((c) => normal(c) || ' ').join('')
  if (llano.length !== [...nombre].length) return [{ t: nombre, marca: false }]
  const marcas = new Array<boolean>(llano.length).fill(false)
  for (const p of palabras) for (let k = llano.indexOf(p); k >= 0; k = llano.indexOf(p, k + 1)) marcas.fill(true, k, k + p.length)
  const salida: { t: string; marca: boolean }[] = []
  ;[...nombre].forEach((c, k) => {
    const u = salida[salida.length - 1]
    if (u && u.marca === marcas[k]) u.t += c
    else salida.push({ t: c, marca: marcas[k] })
  })
  return salida
}
