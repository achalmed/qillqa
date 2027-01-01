/**
 * Estilo del MAPA DE RELACIONES, común al mapa completo (paginas/Mapa.tsx) y a
 * la ventanita del mapa local (componentes/grafo/MapaLocal.tsx).
 *
 * Paleta sobria (Edison 2026-10-05: «los colores parecen neón»): tonos
 * apagados, sin halos salvo en lo elegido; el fondo claro es el de omisión y
 * el oscuro, una opción. Desde el rediseño tipo macOS (2026-10-19) los colores
 * salen de las dos paletas de `paleta.ts` (clara y oscura) y de hex neutros
 * apagados; el vino y el dorado de la marca ya no se usan en la web.
 *
 * Dibujo en DOS PASADAS (Edison 2026-10-06: «que las etiquetas no interfieran
 * visualmente con los nodos»): `dibujarNodo` pinta solo el punto y
 * `dibujarEtiquetas`, al final de cada cuadro, los rótulos con un halo del
 * color del fondo; un rótulo que taparía otro punto u otro rótulo prueba otra
 * posición (abajo, arriba, a la derecha, a la izquierda) y, si ninguna cabe,
 * no se dibuja. Los puntos arrastrados quedan FIJOS donde se sueltan (marca
 * pequeña) hasta que se sueltan con doble clic o «Reordenar».
 */
import type { CorrespondenciaNodo, RecibidosNodo, RespuestaDoc } from '../../correspondencia.ts'
import { PALETA_CLARA, PALETA_OSCURA } from '../../paleta.ts'
import { DISPOSICIONES, disponer, type Disposicion, type OpcionesDisposicion, type Puestos } from '@qillqa/tiqsi/disposiciones'

export type TipoNodo =
  | 'documento'
  | 'externo'
  | 'entrada'
  | 'archivo'
  | 'proyecto'
  | 'semana'
  | 'pedido'
  | 'norma'
  | 'libro'
  | 'persona'
  | 'institucion'
  | 'usuario'
  | 'rendicion'
  | 'congreso'
  | 'tema'
  | 'idea'
  | 'tarea'
  | 'evento'
  | 'caso'

export interface Nodo {
  id: string
  tipo: TipoNodo
  subtipo: string
  etiqueta: string
  titulo: string
  estado?: string
  fecha?: string
  ruta?: string
  institucion?: string
  grado: number
  /** Archivos (solo en el mapa local): su URL de la API, nombre, categoría y
   * documento al que pertenecen (backend/app/servicios/grafo.py). */
  archivo?: string
  nombre?: string
  categoria?: string
  documento?: number
  /** Cargo de recepción: el destinatario al que pertenece (su etiqueta; vacío si no lo dice, y entonces no se le
   * cuelga ninguna respuesta por parecido). */
  destinatario?: string
  /** Norma: su enlace oficial, si el catálogo lo tiene. Libro: su cita APA. */
  url?: string
  cita?: string
  /** Citada en el texto en pantalla, aún sin guardar (mapa local). */
  pendiente?: boolean
  /** Correspondencia (2026-10-19; la misma que Estadísticas, src/correspondencia.ts): en
   * instituciones y personas, lo que se les envió y respondieron; en un oficio enviado, su respuesta. */
  correspondencia?: CorrespondenciaNodo
  respuesta?: RespuestaDoc
  /** En una institución o persona: lo que ELLA nos mandó (2026-12-08, la otra mitad de la correspondencia). */
  recibidos?: RecibidosNodo
  /** En un documento recibido: qué pide (punku, `atencion`); vacío o «conocimiento» no pide respuesta. */
  atencion?: string
  x?: number
  y?: number
  vx?: number
  vy?: number
  /** Fijado por la persona al arrastrarlo. */
  fx?: number
  fy?: number
  /** Puesto en su columna por el modo «Recorrido» (no lleva la marca de fijado a mano). */
  dispuesto?: boolean
  /** Recorrido: el cargo de recepción del destinatario del que viene esta respuesta (de él sale su flecha). */
  pista?: string
}
export interface Arista {
  source: string | Nodo
  target: string | Nodo
  tipo: string
  fiable: boolean
  etiqueta: string
}
export interface DatosGrafo {
  nodos: Nodo[]
  aristas: Arista[]
}

export const idDe = (extremo: string | Nodo) => (typeof extremo === 'string' ? extremo : extremo.id)

export type TemaMapa = 'claro' | 'oscuro'

// Un color apagado por tipo (2026-10-19, rediseño macOS): los roles de la paleta
// (tinta, grises, arena, azul apagado) y, para el resto, neutros de la misma
// familia (taupe, salvia, piedra, lavanda gris, pizarra, petróleo, malva), cada
// uno con su versión oscura más luminosa.
const C = PALETA_CLARA
const O = PALETA_OSCURA
export const TIPOS: { tipo: TipoNodo; nombre: string; claro: string; oscuro: string }[] = [
  { tipo: 'proyecto', nombre: 'Proyectos de ley', claro: C.primario, oscuro: O.primario },
  { tipo: 'documento', nombre: 'Documentos', claro: C.textoSecundario, oscuro: O.textoSecundario },
  { tipo: 'externo', nombre: 'Documentos externos', claro: C.textoTenue, oscuro: O.textoTenue },
  // Bandeja de entrada (2026-10-06): lo recibido, en el arena de atención.
  { tipo: 'entrada', nombre: 'Documentos recibidos', claro: C.aviso, oscuro: O.aviso },
  { tipo: 'archivo', nombre: 'Archivos (firmado, cargos, adjuntos)', claro: '#8C7B6B', oscuro: '#B5A696' }, // taupe
  { tipo: 'semana', nombre: 'Semanas de representación', claro: '#5F8A6B', oscuro: '#8FB79B' }, // salvia
  { tipo: 'pedido', nombre: 'Pedidos de la semana', claro: '#7E9470', oscuro: '#AEBE9F' }, // oliva apagado
  // Citas del texto (2026-10-06): normas y obras (de Zotero; las antiguas, de Calibre).
  { tipo: 'norma', nombre: 'Normas citadas', claro: '#6F7260', oscuro: '#A8AB97' }, // piedra
  { tipo: 'libro', nombre: 'Obras citadas', claro: '#6F6A8A', oscuro: '#A8A3C4' }, // lavanda gris
  { tipo: 'persona', nombre: 'Personas', claro: '#5B6B85', oscuro: '#9FB0C9' }, // pizarra
  { tipo: 'institucion', nombre: 'Instituciones', claro: '#4A7378', oscuro: '#8AB1B5' }, // petróleo apagado
  { tipo: 'usuario', nombre: 'Equipo', claro: C.info, oscuro: O.info },
  // Rendición de cuentas (2026-10-18): unida a su semana, su memorando, su comisionado y la otra de su comisión.
  { tipo: 'rendicion', nombre: 'Rendiciones de cuentas', claro: '#8E6B74', oscuro: '#C19AA3' }, // malva apagado
  // Inteligencia Legislativa (Yachay Y2, 2026-10-28): los proyectos de ley del Congreso que tocan una norma.
  { tipo: 'congreso', nombre: 'Proyectos del Congreso', claro: '#7A6F55', oscuro: '#B8AD92' }, // arena oscura
  // Los temas de los cuadernos (Yachay Y4, 2026-10-28), unidos a las normas que estudian.
  { tipo: 'tema', nombre: 'Temas de los cuadernos', claro: '#6B7F8E', oscuro: '#A3B5C2' }, // gris azulado
  // Las ideas de ley de Inteligencia Legislativa (2026-11-15), unidas al proyecto de la entidad que nació de cada una.
  { tipo: 'idea', nombre: 'Ideas de ley', claro: '#8A7A5E', oscuro: '#C2B395' }, // ocre apagado
  // Tareas y Agenda (2026-11-12): las tareas y los eventos que vinculan algo de lo dibujado.
  { tipo: 'tarea', nombre: 'Tareas', claro: '#7D7466', oscuro: '#B3AA9B' }, // topo
  { tipo: 'evento', nombre: 'Eventos de la Agenda', claro: '#66788A', oscuro: '#A0B0C0' }, // azul pizarra claro
  // Las fichas de caso de la Mesa de Partes (2026-11-14): de cualquier tipo, unidas a lo que reúnen.
  { tipo: 'caso', nombre: 'Fichas de caso', claro: '#7A6A86', oscuro: '#B3A3C0' }, // ciruela apagado
]

export const coloresDe = (tema: TemaMapa) =>
  Object.fromEntries(TIPOS.map((t) => [t.tipo, t[tema]])) as Record<TipoNodo, string>

// El lienzo toma los roles de cada paleta; los velos son hex + alfa
// (1A ≈ 10 %, 33 ≈ 20 %, 8C ≈ 55 %, EB ≈ 92 %) para no escribir rgba a mano.
export const LIENZO = {
  claro: {
    fondo: C.fondo,
    texto: C.texto,
    tenue: C.textoTenue,
    linea: `${C.texto}33`,
    lineaViva: `${C.primario}8C`,
    particula: `${C.primario}B3`,
    panel: `${C.superficie}EB`,
    borde: C.borde,
    acento: C.primario,
    sobreAcento: C.sobrePrimario,
    sombra: C.sombraFlotante,
  },
  oscuro: {
    fondo: O.fondo,
    texto: O.texto,
    tenue: O.textoTenue,
    linea: `${O.texto}33`,
    lineaViva: `${O.primario}8C`,
    particula: `${O.primario}B3`,
    panel: `${O.superficie}E6`,
    borde: O.borde,
    acento: O.primario,
    sobreAcento: O.sobrePrimario,
    sombra: O.sombraFlotante,
  },
} as const

export const radio = (n: Nodo) =>
  n.tipo === 'archivo' ? 3.6 : 3 + Math.sqrt(n.grado || 0) * 1.5 + (n.tipo === 'proyecto' ? 2 : 0)

/** La silueta de un archivo según lo que es: el firmado, una hoja (con su visto); el cargo de recepción, un ticket con
 *  dientes abajo; el expediente, dos hojas apiladas; lo demás, una hoja con la esquina doblada. Solo traza el camino. */
export function formaArchivo(ctx: CanvasRenderingContext2D, categoria: string, x: number, y: number, r: number) {
  const w = r * 0.85
  const h = r * 1.1
  if (categoria === 'recepcion') {
    const dientes = 3
    ctx.moveTo(x - w, y - h)
    ctx.lineTo(x + w, y - h)
    ctx.lineTo(x + w, y + h * 0.7)
    for (let i = dientes; i > 0; i--) {
      const x1 = x - w + ((i - 0.5) / dientes) * 2 * w
      const x0 = x - w + ((i - 1) / dientes) * 2 * w
      ctx.lineTo(x1, y + h)
      ctx.lineTo(x0, y + h * 0.7)
    }
    ctx.closePath()
    return
  }
  if (categoria === 'expediente') {
    const o = r * 0.35
    ctx.rect(x - w + o, y - h - o, 2 * w, 2 * h)
    ctx.moveTo(x - w, y - h)
    ctx.rect(x - w, y - h, 2 * w, 2 * h)
    return
  }
  if (categoria === 'firmado') {
    ctx.rect(x - w, y - h, 2 * w, 2 * h)
    return
  }
  // Hoja con la esquina superior derecha doblada.
  const d = r * 0.5
  ctx.moveTo(x - w, y - h)
  ctx.lineTo(x + w - d, y - h)
  ctx.lineTo(x + w, y - h + d)
  ctx.lineTo(x + w, y + h)
  ctx.lineTo(x - w, y + h)
  ctx.closePath()
}

export const fijado = (n: Nodo) => n.fx !== undefined && n.fx !== null && !n.dispuesto

/** Suelta un punto fijado: vuelve a moverse con la física. */
export function soltar(n: Nodo) {
  n.fx = undefined
  n.fy = undefined
  n.dispuesto = false
}

// --- dos maneras de ver el mapa (2026-11-08) -------------------------------------------------------------------------
// Edison: «que el mapa me permita ver el orden o el flujo que siguieron los documentos…; dos formas de ver: una como
// Obsidian y otra ordenada, la ordenada por defecto». «Recorrido»: columnas de izquierda a derecha en el orden en que
// circula un documento (lo que lo originó → el documento → sus archivos → lo recibido o respondido → quién → su
// institución) y, en cada columna, por fecha. «Libre»: la física de siempre (el modo Obsidian).

// Las disposiciones del grafo del Taller (2026-12-24, Edison: «todo esto y los implicados deben adoptar el formato de la
// derecha… aplica para gestión documental y otros donde haya grafos»): además del recorrido, propio de este mapa, las
// cinco comunes de `@qillqa/tiqsi` (libre, anillos por tipo, columnas, línea de tiempo y espiral).
export type ModoMapa = 'recorrido' | Disposicion
export const MODOS_MAPA: { v: ModoMapa; t: string; titulo: string }[] = [
  { v: 'recorrido', t: 'Recorrido', titulo: 'Ordenado de izquierda a derecha: la ruta que siguieron los documentos' },
  ...DISPOSICIONES.map((d) => ({ v: d.v as ModoMapa, t: d.c, titulo: d.ayuda })),
]
/** En la ventanita de un documento caben tres: su ruta, la física y los anillos alrededor de él. */
export const MODOS_LOCALES = MODOS_MAPA.filter((m) => m.v === 'recorrido' || m.v === 'libre' || m.v === 'anillos')
const CLAVE_MODO = 'qillqa_mapa_modo'
export const modoGuardado = (): ModoMapa => {
  try {
    const v = localStorage.getItem(CLAVE_MODO)
    return MODOS_MAPA.some((m) => m.v === v) ? (v as ModoMapa) : 'recorrido'
  } catch {
    return 'recorrido'
  }
}
/** El recorrido es la ruta de UN documento: sin foco no hay ruta y el mapa va libre. */
export const modoEfectivo = (modo: ModoMapa, conFoco: boolean): ModoMapa => (modo === 'recorrido' && !conFoco ? 'libre' : modo)

/** Lo propio de este mapa para las disposiciones comunes: los tipos en el orden de la leyenda; en la vista por
 * bloques, los documentos por su clase (oficio, carta, informe…). */
export const OPCIONES_DISPOSICION: OpcionesDisposicion<Nodo> = {
  ordenTipos: TIPOS.map((t) => t.tipo),
  nombreTipo: (t) => TIPOS.find((x) => x.tipo === t)?.nombre ?? t,
  bloqueDe: (n) => (n.tipo === 'documento' && n.subtipo ? n.subtipo : TIPOS.find((x) => x.tipo === n.tipo)?.nombre ?? n.tipo),
}

/** Pone cada punto en su puesto y lo deja ahí (como el recorrido: `dispuesto`, que no cuenta como fijado a mano). */
export function clavarEnPuestos(nodos: Nodo[], puestos: Puestos) {
  for (const n of nodos) {
    const p = puestos.obj.get(n.id)
    if (!p) continue
    n.x = p.x; n.y = p.y; n.fx = p.x; n.fy = p.y; n.vx = 0; n.vy = 0
    n.dispuesto = true
  }
}

/** Los puestos de la disposición elegida (o `null` en libre y en el recorrido, que tiene su propio camino). */
export const puestosDe = (modo: ModoMapa, nodos: Nodo[], aristas: Arista[], foco: string | null | undefined): Puestos | null =>
  modo === 'recorrido' ? null : disponer(modo, nodos, aristas, foco, OPCIONES_DISPOSICION)
export const guardarModo = (m: ModoMapa) => {
  try {
    localStorage.setItem(CLAVE_MODO, m)
  } catch {
    /* sin almacenamiento: solo esta vez */
  }
}

// El lugar de cada tipo en el recorrido; un archivo va justo después de lo que lo contiene.
const RANGO: Partial<Record<TipoNodo, number>> = {
  semana: 0, pedido: 1, proyecto: 1, congreso: 1, norma: 1, libro: 1, tema: 1, rendicion: 1,
  documento: 2, caso: 4, externo: 5, entrada: 5, persona: 7, usuario: 7, institucion: 8,
}
const NOMBRE_COLUMNA: Partial<Record<TipoNodo, string>> = {
  semana: 'Semana', pedido: 'Pedido', proyecto: 'Proyecto de ley', congreso: 'Proyectos del Congreso', norma: 'Normas', libro: 'Obras',
  tema: 'Temas', rendicion: 'Rendición', documento: 'Documentos', externo: 'Respuestas', entrada: 'Recibidos', archivo: 'Archivos',
  persona: 'Personas', usuario: 'Equipo', institucion: 'Instituciones', caso: 'Casos',
}

export interface Columna { x: number; nombre: string }

/** Pone cada punto en su columna y lo fija ahí (modo «Recorrido»); devuelve las columnas para rotularlas. */
// Palabras que no distinguen a un destinatario de otro (para emparejar una respuesta con el cargo de recepción de su
// destinatario: «Director de la UGEL Huanta» ↔ «UGEL Huanta»).
const GENERICAS = new Set(('director directora presidente presidenta gerente jefe jefa secretario secretaria regional general ' +
  'gobierno ugel unidad gestion educativa local ministerio oficina direccion despacho oficio informe memorando respuesta ' +
  'senor senora cargo recepcion para del los las ayacucho peru republica educacion').split(' '))
const plano = (t: string) => (t ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
const distintivas = (t: string) => new Set(plano(t).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !GENERICAS.has(w) && !/^\d+$/.test(w)))

/**
 * Pone cada punto en su columna y lo fija ahí (modo «Recorrido»); devuelve las columnas para rotularlas.
 *
 * Para que las flechas no se enreden (2026-11-08, Edison: «más ordenado, sin un entrelazamiento exagerado de
 * flechas»), el dibujo por capas de Sugiyama: (1) el ORDEN de cada columna se ajusta en varias pasadas de ida y vuelta
 * con el baricentro de sus vecinos (cada punto junto a aquello con lo que se conecta); (2) la ALTURA: la columna más
 * poblada queda pareja y las demás se acercan a la altura media de sus vecinos sin pisarse, de modo que una cadena
 * (recibido → persona → institución) va en línea recta; (3) PISTAS: una respuesta se alinea con el cargo de recepción de
 * su destinatario cuando comparten un nombre propio («Huanta», «Sucre», «Páucar del Sara Sara»).
 */
export function disponerRecorrido(nodos: Nodo[], aristas: Arista[], o: { dx?: number; dy?: number } = {}): Columna[] {
  const dx = o.dx ?? 96
  const dy = o.dy ?? 30
  const porId = new Map(nodos.map((n) => [n.id, n]))
  const vecinos = new Map<string, Map<string, number>>(nodos.map((n) => [n.id, new Map()]))
  const unir = (a: string, b: string, peso = 1) => {
    if (a === b || !vecinos.has(a) || !vecinos.has(b)) return
    vecinos.get(a)!.set(b, Math.max(vecinos.get(a)!.get(b) ?? 0, peso))
    vecinos.get(b)!.set(a, Math.max(vecinos.get(b)!.get(a) ?? 0, peso))
  }
  for (const a of aristas) unir(idDe(a.source), idDe(a.target))

  // Las columnas.
  const rango = new Map<string, number>()
  for (const n of nodos) if (n.tipo !== 'archivo') rango.set(n.id, RANGO[n.tipo] ?? 3)
  for (const n of nodos) {
    if (n.tipo !== 'archivo') continue
    const dueno = [...vecinos.get(n.id)!.keys()].map((id) => porId.get(id)).find((m) => m && m.tipo !== 'archivo')
    // Del documento sale su firmado (y sus adjuntos y su expediente); del firmado, los cargos de recepción (2026-11-08,
    // Edison: «firmado es aparte y constancias de recepción es aparte»).
    const base = dueno ? rango.get(dueno.id) ?? 2 : 2
    rango.set(n.id, base + (n.categoria === 'recepcion' && dueno?.tipo === 'documento' ? 2 : 1))
  }
  const usados = [...new Set(rango.values())].sort((a, b) => a - b)
  const col = new Map(nodos.map((n) => [n.id, usados.indexOf(rango.get(n.id)!)]))
  const capas: Nodo[][] = usados.map((r) => nodos.filter((n) => rango.get(n.id) === r))

  // (3) Pistas: cada punto de las columnas de la derecha (respuestas, personas, instituciones) se empareja con el
  // cargo de recepción cuyo destinatario comparte con su cadena más palabras propias.
  const cargos = nodos.filter((n) => n.tipo === 'archivo' && n.categoria === 'recepcion')
  if (cargos.length > 1) {
    const textoCadena = (n: Nodo) => {
      const visto = new Set([n.id])
      const cola = [n]
      const partes = [n.etiqueta, n.titulo, n.institucion ?? '']
      while (cola.length) {
        const m = cola.shift()!
        for (const v of vecinos.get(m.id)!.keys()) {
          const w = porId.get(v)
          if (!w || visto.has(v) || (col.get(v) ?? 0) <= (col.get(n.id) ?? 0)) continue
          visto.add(v)
          cola.push(w)
          partes.push(w.etiqueta, w.titulo, w.institucion ?? '')
        }
      }
      return partes.join(' ')
    }
    const colCargos = col.get(cargos[0].id) ?? 0
    const conCargoReal = new Set(aristas.filter((a) => a.tipo === 'respuesta_destinatario').map((a) => idDe(a.target)))
    for (const n of nodos) {
      if (conCargoReal.has(n.id)) {
        // El dato manda: la Mesa de Partes sabe de qué destinatario es esta respuesta.
        n.pista = aristas.filter((a) => a.tipo === 'respuesta_destinatario' && idDe(a.target) === n.id).map((a) => idDe(a.source))[0]
        continue
      }
      if ((col.get(n.id) ?? 0) <= colCargos || n.tipo === 'archivo' || n.tipo === 'persona' || n.tipo === 'institucion') continue
      const propias = distintivas(textoCadena(n))
      let mejor: Nodo | null = null
      let puntos = 0
      let empate = false
      for (const c of cargos) {
        // Solo el destinatario del cargo: su nombre de archivo lleva el asunto del oficio, el mismo en todos los cargos de
        // un múltiple y en sus respuestas, y empataba (2026-11-08, OM-0013: Sucre y Huanta colgaban del mismo cargo).
        const suyo = c.destinatario ?? `${c.etiqueta} ${c.titulo}`
        const comunes = [...distintivas(suyo)].filter((w) => propias.has(w)).length
        if (comunes > puntos) [mejor, puntos, empate] = [c, comunes, false]
        else if (comunes && comunes === puntos) empate = true
      }
      // Entre dos cargos igual de parecidos no se elige: la respuesta sale del firmado.
      if (mejor && !empate) {
        unir(n.id, mejor.id, 2)
        n.pista = mejor.id
      } else n.pista = undefined
    }
  }

  // El firmado de cada documento, unido a sus cargos (la cadena documento → firmado → cargo).
  for (const c of cargos) {
    const doc = [...vecinos.get(c.id)!.keys()].map((id) => porId.get(id)).find((m) => m?.tipo === 'documento')
    const firmado = doc && firmadoDe(doc.id, vecinos, porId)
    if (firmado) unir(firmado.id, c.id, 1)
  }

  // (1) El orden: primero por fecha y nombre; después, pasadas de baricentro de ida y vuelta.
  for (const capa of capas) capa.sort((a, b) => (a.fecha || '9999').localeCompare(b.fecha || '9999') || a.etiqueta.localeCompare(b.etiqueta))
  const posicion = new Map<string, number>()
  const medir = () => capas.forEach((capa) => capa.forEach((n, i) => posicion.set(n.id, capa.length > 1 ? i / (capa.length - 1) : 0.5)))
  const baricentro = (n: Nodo, lado: (k: number) => boolean) => {
    let suma = 0
    let peso = 0
    for (const [v, w] of vecinos.get(n.id)!) {
      if (!lado(col.get(v) ?? 0)) continue
      suma += (posicion.get(v) ?? 0.5) * w
      peso += w
    }
    return peso ? suma / peso : null
  }
  const reordenar = (k: number, lado: (j: number) => boolean) => {
    const capa = capas[k]
    const clave = new Map(capa.map((n, i) => [n.id, baricentro(n, lado) ?? (capa.length > 1 ? i / (capa.length - 1) : 0.5)]))
    capa.sort((a, b) => clave.get(a.id)! - clave.get(b.id)!)
    medir()
  }
  medir()
  for (let vuelta = 0; vuelta < 6; vuelta++) {
    for (let k = 1; k < capas.length; k++) reordenar(k, (j) => j < k)
    for (let k = capas.length - 2; k >= 0; k--) reordenar(k, (j) => j > k)
  }

  // (2) La altura: la columna más poblada, pareja; las demás, junto a sus vecinos y sin pisarse.
  const paso = (capa: Nodo[]) => (capa.every((n) => n.tipo === 'archivo') ? dy * 0.8 : dy)
  const y = new Map<string, number>()
  const ancla = capas.reduce((m, c, k) => (c.length > capas[m].length ? k : m), 0)
  capas.forEach((capa) => capa.forEach((n, i) => y.set(n.id, (i - (capa.length - 1) / 2) * paso(capa))))
  const acomodar = (k: number) => {
    const capa = capas[k]
    const gap = paso(capa)
    // La altura deseada: de cada lado, los vecinos de la columna MÁS CERCANA donde los haya (una respuesta, junto al
    // cargo de su destinatario y a su persona, no a medio camino del oficio que está dos columnas atrás).
    const deseado = capa.map((n) => {
      const lados: [number, number][][] = [[], []]
      for (const [v, w] of vecinos.get(n.id)!) {
        const d = (col.get(v) ?? 0) - k
        if (d !== 0) lados[d < 0 ? 0 : 1].push([Math.abs(d), (y.get(v) ?? 0) * 1e6 + w])
      }
      let suma = 0
      let peso = 0
      for (const lado of lados) {
        if (!lado.length) continue
        const cerca = Math.min(...lado.map(([d]) => d))
        for (const [v, w] of vecinos.get(n.id)!) {
          const d = Math.abs((col.get(v) ?? 0) - k)
          if (d !== cerca || Math.sign((col.get(v) ?? 0) - k) !== (lado === lados[0] ? -1 : 1)) continue
          suma += (y.get(v) ?? 0) * w
          peso += w
        }
      }
      return peso ? suma / peso : y.get(n.id)!
    })
    // Lo más cerca posible de lo deseado respetando el orden y la separación (regresión isótona, PAVA): un punto sin
    // vecinos que estorben queda EXACTAMENTE a la altura de su vecino (una línea sola va recta, a 180°).
    const puesto = isotona(deseado.map((d, i) => d - i * gap)).map((v, i) => v + i * gap)
    capa.forEach((n, i) => y.set(n.id, puesto[i]))
  }
  for (let vuelta = 0; vuelta < 8; vuelta++) {
    for (let k = 0; k < capas.length; k++) if (k !== ancla) acomodar(k)
    for (let k = capas.length - 1; k >= 0; k--) if (k !== ancla) acomodar(k)
  }

  const columnas: Columna[] = []
  capas.forEach((capa, k) => {
    const x = (k - (capas.length - 1) / 2) * dx
    for (const n of capa) {
      n.fx = x
      n.fy = y.get(n.id) ?? 0
      n.x = n.fx
      n.y = n.fy
      n.vx = 0
      n.vy = 0
      n.dispuesto = true
    }
    const tipos = [...new Set(capa.map((n) => n.tipo))]
    const nombre = tipos.length === 1 && tipos[0] === 'archivo' ? nombreDeArchivos(capa)
      : tipos.map((t, i) => { const x = NOMBRE_COLUMNA[t] ?? t; return i ? x[0].toLowerCase() + x.slice(1) : x }).slice(0, 2).join(' y ')
    columnas.push({ x, nombre })
  })
  return columnas
}

/** Regresión isótona (no decreciente) por mínimos cuadrados, con el algoritmo de bloques adyacentes (PAVA). */
function isotona(v: number[]): number[] {
  const bloques: { suma: number; n: number }[] = []
  for (const x of v) {
    bloques.push({ suma: x, n: 1 })
    while (bloques.length > 1 && bloques[bloques.length - 2].suma / bloques[bloques.length - 2].n > bloques[bloques.length - 1].suma / bloques[bloques.length - 1].n) {
      const b = bloques.pop()!
      bloques[bloques.length - 1].suma += b.suma
      bloques[bloques.length - 1].n += b.n
    }
  }
  return bloques.flatMap((b) => Array(b.n).fill(b.suma / b.n))
}

function firmadoDe(doc: string, vecinos: Map<string, Map<string, number>>, porId: Map<string, Nodo>): Nodo | undefined {
  return [...(vecinos.get(doc)?.keys() ?? [])].map((id) => porId.get(id)).find((m) => m?.tipo === 'archivo' && m.categoria === 'firmado')
}

function nombreDeArchivos(capa: Nodo[]): string {
  const cats = new Set(capa.map((n) => n.categoria || 'adjunto'))
  if (cats.size === 1 && cats.has('recepcion')) return 'Cargos de recepción'
  if (cats.has('firmado')) return cats.size === 1 ? 'Firmado' : 'Firmado y adjuntos'
  return 'Archivos'
}

/**
 * Las flechas del recorrido, como CADENA (2026-11-08, Edison: «del documento debe salir al firmado, del firmado la
 * constancia de recepción, y de la constancia recién salen los recibidos»): documento → firmado → cada cargo de
 * recepción → la respuesta de ese destinatario. Solo cambia el DIBUJO: los datos y las conexiones de la ficha son los
 * de siempre. Sin firmado, los cargos salen del documento; una respuesta sin su cargo sale del firmado (o del documento).
 */
export function enlacesDelRecorrido<A extends Arista>(nodos: Nodo[], aristas: A[]): A[] {
  const porId = new Map(nodos.map((n) => [n.id, n]))
  const vecinos = new Map<string, Map<string, number>>(nodos.map((n) => [n.id, new Map()]))
  for (const a of aristas) {
    vecinos.get(idDe(a.source))?.set(idDe(a.target), 1)
    vecinos.get(idDe(a.target))?.set(idDe(a.source), 1)
  }
  const cargosDe = (doc: string) => [...(vecinos.get(doc)?.keys() ?? [])].map((id) => porId.get(id)!).filter((m) => m?.tipo === 'archivo' && m.categoria === 'recepcion')
  const conCargo = new Set(aristas.filter((a) => a.tipo === 'respuesta_destinatario').map((a) => idDe(a.target)))
  const salida: A[] = []
  const vistas = new Set<string>()
  // Recibido → persona que se dibujan desde los archivos del recibido: siguen contando como camino (abajo), para que la
  // flecha recibido → institución de esa persona no reaparezca.
  const porArchivos: [string, string][] = []
  const sumar = (a: A, origen: string, destino: string) => {
    const clave = `${origen}>${destino}`
    if (vistas.has(clave)) return
    vistas.add(clave)
    salida.push({ ...a, source: origen, target: destino })
  }
  // Los archivos de cada recibido a la vista (sus anexos; 2026-11-08, Edison: con 2 saltos, de esos archivos sale la
  // flecha a la persona que firma, no del recibido).
  const archivosDe = new Map<string, string[]>()
  for (const a of aristas) {
    const s = porId.get(idDe(a.source))
    const t = porId.get(idDe(a.target))
    if (s && t && (s.tipo === 'entrada' || s.tipo === 'externo') && t.tipo === 'archivo' && t.categoria !== 'recepcion') {
      archivosDe.set(s.id, [...(archivosDe.get(s.id) ?? []), t.id])
    }
  }
  for (const a of aristas) {
    const s = porId.get(idDe(a.source))
    const t = porId.get(idDe(a.target))
    if (!s || !t) continue
    const recibido = s.tipo === 'entrada' || s.tipo === 'externo' ? s : t.tipo === 'entrada' || t.tipo === 'externo' ? t : null
    const persona = recibido && (recibido === s ? t : s)
    if (recibido && persona?.tipo === 'persona' && archivosDe.has(recibido.id)) {
      for (const archivo of archivosDe.get(recibido.id)!) sumar(a, archivo, persona.id)
      porArchivos.push([recibido.id, persona.id])
      continue
    }
    const [doc, otro] = s.tipo === 'documento' ? [s, t] : t.tipo === 'documento' ? [t, s] : [null, null]
    if (doc && otro) {
      const firmado = firmadoDe(doc.id, vecinos, porId)
      if (otro.tipo === 'archivo' && otro.categoria === 'recepcion' && firmado) {
        sumar(a, firmado.id, otro.id)
        continue
      }
      if (otro.tipo === 'entrada' || otro.tipo === 'externo') {
        // Si el dato dice de qué cargo es (una o varias respuestas por cargo), esa flecha ya está: esta no se dibuja.
        if (conCargo.has(otro.id)) continue
        const cargos = cargosDe(doc.id)
        const cargo = (otro.pista && cargos.find((c) => c.id === otro.pista)) || (cargos.length === 1 ? cargos[0] : undefined)
        sumar(a, (cargo ?? firmado ?? doc).id, otro.id)
        continue
      }
    }
    sumar(a, idDe(a.source), idDe(a.target))
  }
  // Sin flechas que repiten un camino (2026-11-08, Edison: «estas líneas no son necesarias, ya pasan por la persona»):
  // si van A → B y B → C, la A → C directa no se dibuja.
  const dirigidas = haciaLaDerecha(salida, nodos)
  const sale = new Map<string, Set<string>>()
  for (const a of dirigidas) {
    if (!sale.has(idDe(a.source))) sale.set(idDe(a.source), new Set())
    sale.get(idDe(a.source))!.add(idDe(a.target))
  }
  for (const [r, p] of porArchivos) {
    if (!sale.has(r)) sale.set(r, new Set())
    sale.get(r)!.add(p)
  }
  return dirigidas.filter((a) => {
    const [s, t] = [idDe(a.source), idDe(a.target)]
    return ![...(sale.get(s) ?? [])].some((b) => b !== t && sale.get(b)?.has(t))
  })
}

/** Los rótulos de las columnas del recorrido, arriba del lienzo y tenues. */
export function dibujarColumnas(columnas: Columna[], ctx: CanvasRenderingContext2D, escala: number, lienzo: (typeof LIENZO)[TemaMapa]) {
  const t = ctx.getTransform()
  const yArriba = (8 - t.f) / t.d
  ctx.save()
  ctx.font = `600 ${10 / escala}px Inter, system-ui, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  ctx.fillStyle = lienzo.tenue
  // En un panel angosto los títulos no se pisan: el que no cabe se acorta a su primera palabra y, si aún no, se omite.
  let borde = -Infinity
  const separacion = 6 / escala
  for (const c of columnas) {
    for (const texto of [c.nombre.toUpperCase(), c.nombre.split(' ')[0].toUpperCase()]) {
      const w = ctx.measureText(texto).width
      if (c.x - w / 2 >= borde + separacion) {
        ctx.fillText(texto, c.x, yArriba)
        borde = c.x + w / 2
        break
      }
    }
  }
  ctx.restore()
}

/** Las aristas del recorrido van de izquierda a derecha (para la flecha del flujo): la que va al revés se da vuelta. */
export function haciaLaDerecha<A extends Arista>(aristas: A[], nodos: Nodo[]): A[] {
  const x = new Map(nodos.map((n) => [n.id, n.fx ?? n.x ?? 0]))
  return aristas.map((a) => ((x.get(idDe(a.source)) ?? 0) > (x.get(idDe(a.target)) ?? 0)
    ? ({ ...a, source: idDe(a.target), target: idDe(a.source) } as A)
    : ({ ...a, source: idDe(a.source), target: idDe(a.target) } as A)))
}

// --- la forma de cada archivo (2026-11-08, Edison: «el cargo de recepción y el documento firmado deben tener formas
// diferentes») -----------------------------------------------------------------------------------------------------
export const ARCHIVOS: { categoria: string; nombre: string; claro: string; oscuro: string }[] = [
  { categoria: 'firmado', nombre: 'Documento firmado', claro: '#4F7A63', oscuro: '#8FBBA2' },    // verde apagado, con su visto
  { categoria: 'recepcion', nombre: 'Cargo de recepción', claro: '#8C6B4F', oscuro: '#C4A487' },  // tierra, ticket con dientes
  { categoria: 'expediente', nombre: 'Expediente', claro: '#5B6B85', oscuro: '#9FB0C9' },        // pizarra, hojas apiladas
  { categoria: 'respuesta', nombre: 'Archivo de la respuesta', claro: '#8C7B6B', oscuro: '#B5A696' },
  { categoria: 'adjunto', nombre: 'Adjunto', claro: '#8C7B6B', oscuro: '#B5A696' },
  { categoria: 'anexo', nombre: 'Anexo del recibido', claro: '#8C7B6B', oscuro: '#B5A696' },
]
export const colorArchivo = (n: Nodo, tema: TemaMapa, otro: string) =>
  ARCHIVOS.find((a) => a.categoria === n.categoria)?.[tema] ?? otro

/** Una atracción suave hacia el centro: con ella los puntos pueden apartarse
 * a mano con libertad, pero lo suelto no se va lejos ni se dispersa. Es una
 * fuerza de d3 (función de `alpha` con `initialize`). */
export function atraccionAlCentro(k = 0.035) {
  let nodos: Nodo[] = []
  const fuerza = (alpha: number) => {
    for (const n of nodos) {
      if (fijado(n)) continue
      n.vx = (n.vx ?? 0) - (n.x ?? 0) * k * alpha
      n.vy = (n.vy ?? 0) - (n.y ?? 0) * k * alpha
    }
  }
  fuerza.initialize = (ns: Nodo[]) => {
    nodos = ns
  }
  return fuerza
}

/** Dibuja un nodo: círculo (rombo las instituciones, cuadrado los externos,
 * hoja con la esquina doblada los archivos), anillo si está elegido y una
 * marca pequeña si está fijado. El rótulo va aparte (`dibujarEtiquetas`). */
export function dibujarNodo(
  n: Nodo,
  ctx: CanvasRenderingContext2D,
  escala: number,
  o: {
    colores: Record<TipoNodo, string>
    lienzo: (typeof LIENZO)[TemaMapa]
    apagado: boolean
    elegido: boolean
    tema?: TemaMapa
  },
) {
  const r = radio(n)
  const x = n.x ?? 0
  const y = n.y ?? 0
  ctx.save()
  // Lo citado en pantalla y aún sin guardar, más tenue (mapa local).
  ctx.globalAlpha = o.apagado ? 0.12 : n.pendiente ? 0.5 : 1
  if (o.elegido) {
    // El halo del elegido (2026-12-24, el mismo del grafo del Taller): luz de su color que se apaga hacia afuera.
    const color = o.colores[n.tipo]
    const R = r * 1.6 + 14 / escala
    const luz = ctx.createRadialGradient(x, y, r * 0.5, x, y, R)
    luz.addColorStop(0, `${color}66`)
    luz.addColorStop(1, `${color}00`)
    ctx.fillStyle = luz
    ctx.beginPath()
    ctx.arc(x, y, R, 0, 2 * Math.PI)
    ctx.fill()
  }
  ctx.beginPath()
  if (n.tipo === 'institucion') {
    ctx.moveTo(x, y - r * 1.15)
    ctx.lineTo(x + r * 1.15, y)
    ctx.lineTo(x, y + r * 1.15)
    ctx.lineTo(x - r * 1.15, y)
    ctx.closePath()
  } else if (n.tipo === 'externo') {
    ctx.rect(x - r * 0.85, y - r * 0.85, r * 1.7, r * 1.7)
  } else if (n.tipo === 'archivo') {
    formaArchivo(ctx, n.categoria ?? '', x, y, r)
  } else {
    ctx.arc(x, y, r, 0, 2 * Math.PI)
  }
  ctx.fillStyle = n.tipo === 'archivo' ? colorArchivo(n, o.tema ?? 'claro', o.colores.archivo) : o.colores[n.tipo]
  ctx.fill()
  if (n.tipo === 'archivo' && n.categoria === 'firmado') {
    // El visto de la firma, del color del fondo.
    ctx.beginPath()
    ctx.moveTo(x - r * 0.45, y + r * 0.05)
    ctx.lineTo(x - r * 0.1, y + r * 0.45)
    ctx.lineTo(x + r * 0.5, y - r * 0.4)
    ctx.lineWidth = Math.max(r * 0.28, 0.6 / escala)
    ctx.strokeStyle = o.lienzo.fondo
    ctx.lineCap = 'round'
    ctx.stroke()
    ctx.beginPath()
    formaArchivo(ctx, 'firmado', x, y, r)
  }
  // Borde del color del fondo: separa los puntos que se tocan.
  ctx.lineWidth = 1.3 / escala
  ctx.strokeStyle = o.lienzo.fondo
  ctx.stroke()
  if (o.elegido) {
    ctx.lineWidth = 1.5 / escala
    ctx.strokeStyle = o.lienzo.acento
    ctx.beginPath()
    ctx.arc(x, y, r + 3.5 / escala + 1.5, 0, 2 * Math.PI)
    ctx.stroke()
  }
  if (fijado(n)) {
    // Fijado a mano: un punto pequeño del color de acento arriba a la derecha.
    const m = Math.max(1.6 / escala, 0.9)
    ctx.beginPath()
    ctx.arc(x + r * 0.85, y - r * 0.85, m, 0, 2 * Math.PI)
    ctx.fillStyle = o.lienzo.acento
    ctx.fill()
    ctx.lineWidth = 0.8 / escala
    ctx.strokeStyle = o.lienzo.fondo
    ctx.stroke()
  }
  ctx.restore()
}

/**
 * El suelo del lienzo (2026-12-24): una trama de puntos que acompaña al zoom y da escala al mapa. El paso se duplica o
 * se parte al alejar o acercar, así en pantalla los puntos quedan siempre entre 26 y 52 px. `a` y `b` son las esquinas
 * de lo que se ve, en coordenadas del grafo (`screen2GraphCoords`). Se llama desde `onRenderFramePre`.
 */
export function dibujarTrama(ctx: CanvasRenderingContext2D, escala: number, a: { x: number; y: number }, b: { x: number; y: number }, lienzo: (typeof LIENZO)[TemaMapa]) {
  if (!(escala > 0)) return
  const paso = 26 * Math.pow(2, Math.ceil(Math.log2(1 / escala)))
  const t = 1.2 / escala
  ctx.save()
  ctx.fillStyle = `${lienzo.texto}1A`
  for (let x = Math.floor(a.x / paso) * paso; x < b.x; x += paso) for (let y = Math.floor(a.y / paso) * paso; y < b.y; y += paso) ctx.fillRect(x - t / 2, y - t / 2, t, t)
  ctx.restore()
}

/** Las líneas en arco suave en el modo libre (se distinguen las que comparten extremos); rectas en el recorrido y con
 * cientos de líneas, donde el arco cuesta y no ayuda. */
export const curvaDe = (modo: ModoMapa, lineas: number) => ((modo === 'libre' || modo === 'anillos') && lineas <= 400 ? 0.16 : 0)

/** Tamaño del rótulo EN PANTALLA (px): el mismo con cualquier acercamiento. */
const TAM_ROTULO = 11

type Caja = { x0: number; y0: number; x1: number; y1: number }
const chocan = (a: Caja, b: Caja) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0

/**
 * Segunda pasada: los rótulos, encima de todo pero sin tapar ningún punto.
 * Prioridad: el elegido y el que está bajo el cursor (siempre se dibujan),
 * luego los proyectos y después los de más conexiones. Se llama desde
 * `onRenderFramePost` con los nodos visibles.
 */
export function dibujarEtiquetas(
  nodos: Nodo[],
  ctx: CanvasRenderingContext2D,
  escala: number,
  o: {
    lienzo: (typeof LIENZO)[TemaMapa]
    /** ¿Lleva rótulo este nodo? (según acercamiento, iluminación, tamaño…) */
    rotular: (n: Nodo) => boolean
    /** Los que se rotulan siempre (elegido, bajo el cursor, el foco). */
    siempre?: Set<string>
  },
) {
  // Lo que se ve del lienzo, en coordenadas del grafo: fuera no se rotula.
  const t = ctx.getTransform()
  const vx0 = -t.e / t.a
  const vy0 = -t.f / t.d
  const vx1 = (ctx.canvas.width - t.e) / t.a
  const vy1 = (ctx.canvas.height - t.f) / t.d
  const margen = 40 / escala
  const enVista = nodos.filter((n) => {
    const x = n.x ?? 0
    const y = n.y ?? 0
    return x > vx0 - margen && x < vx1 + margen && y > vy0 - margen && y < vy1 + margen
  })

  // Cajas de los puntos, en una rejilla para no compararlas todas con todas.
  const celda = 60 / escala
  const rejilla = new Map<string, { id: string; c: Caja }[]>()
  const clave = (i: number, j: number) => `${i},${j}`
  for (const n of enVista) {
    const r = radio(n) + 1.5 / escala
    const c = { x0: (n.x ?? 0) - r, y0: (n.y ?? 0) - r, x1: (n.x ?? 0) + r, y1: (n.y ?? 0) + r }
    const k = clave(Math.floor((n.x ?? 0) / celda), Math.floor((n.y ?? 0) / celda))
    if (!rejilla.has(k)) rejilla.set(k, [])
    rejilla.get(k)!.push({ id: n.id, c })
  }
  const tapaUnPunto = (c: Caja, propio: string) => {
    for (let i = Math.floor(c.x0 / celda) - 1; i <= Math.floor(c.x1 / celda) + 1; i++) {
      for (let j = Math.floor(c.y0 / celda) - 1; j <= Math.floor(c.y1 / celda) + 1; j++) {
        for (const p of rejilla.get(clave(i, j)) ?? []) if (p.id !== propio && chocan(c, p.c)) return true
      }
    }
    return false
  }

  const siempre = o.siempre ?? new Set<string>()
  const candidatos = enVista
    .filter((n) => siempre.has(n.id) || o.rotular(n))
    .sort(
      (a, b) =>
        Number(siempre.has(b.id)) - Number(siempre.has(a.id)) ||
        Number(b.tipo === 'proyecto') - Number(a.tipo === 'proyecto') ||
        (b.grado || 0) - (a.grado || 0),
    )

  const tam = TAM_ROTULO / escala
  const pad = 2 / escala
  const puestas: Caja[] = []
  // Lo que se ve del lienzo, en coordenadas del grafo (2026-11-14, Edison: en el celular los rótulos del mapa de
  // relaciones se salían por los bordes, «-2026-2027-ABC-CD/…», «Luis Williams Dyer Fernán»). Un rótulo prefiere una
  // posición que quepa entera; si ninguna cabe, se corre hacia adentro.
  const m = ctx.getTransform()
  const vista = m.a > 0 && m.d > 0
    ? { x0: -m.e / m.a, x1: (ctx.canvas.width - m.e) / m.a, y0: -m.f / m.d, y1: (ctx.canvas.height - m.f) / m.d }
    : null
  const dentro = (c: Caja) => !vista || (c.x0 >= vista.x0 && c.x1 <= vista.x1 && c.y0 >= vista.y0 && c.y1 <= vista.y1)
  ctx.save()
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  for (const n of candidatos) {
    const texto = n.etiqueta.length > 34 ? `${n.etiqueta.slice(0, 32)}…` : n.etiqueta
    const fuerte = n.tipo === 'proyecto' || siempre.has(n.id)
    ctx.font = `${fuerte ? 600 : 500} ${tam}px Inter, system-ui, sans-serif`
    const w = ctx.measureText(texto).width
    const h = tam * 1.2
    const r = radio(n)
    const x = n.x ?? 0
    const y = n.y ?? 0
    const sep = 3 / escala
    // Posiciones a probar: abajo, arriba, derecha, izquierda (x = borde izquierdo).
    const opciones = [
      { x: x - w / 2, y: y + r + sep + h / 2 },
      { x: x - w / 2, y: y - r - sep - h / 2 },
      { x: x + r + sep, y },
      { x: x - r - sep - w, y },
    ]
    const caja = (p: { x: number; y: number }): Caja => ({ x0: p.x - pad, y0: p.y - h / 2 - pad, x1: p.x + w + pad, y1: p.y + h / 2 + pad })
    const libre = (c: Caja) => !puestas.some((q) => chocan(c, q)) && !tapaUnPunto(c, n.id)
    const hacia_adentro = (p: { x: number; y: number }) =>
      vista ? { x: Math.max(vista.x0 + pad, Math.min(p.x, vista.x1 - w - pad)), y: p.y } : p
    let elegida = opciones.find((p) => dentro(caja(p)) && libre(caja(p)))
      ?? opciones.map(hacia_adentro).find((p) => libre(caja(p)))
    if (!elegida && siempre.has(n.id)) elegida = hacia_adentro(opciones[0])
    if (!elegida) continue
    puestas.push(caja(elegida))
    // Halo del color del fondo: el texto se lee aunque cruce una línea.
    ctx.textAlign = 'left'
    ctx.globalAlpha = 1
    ctx.lineWidth = 3.5 / escala
    ctx.strokeStyle = o.lienzo.fondo
    ctx.strokeText(texto, elegida.x, elegida.y)
    ctx.globalAlpha = 0.9
    ctx.fillStyle = o.lienzo.texto
    ctx.fillText(texto, elegida.x, elegida.y)
  }
  ctx.restore()
}

/** Zona sensible al cursor: un poco más grande que el punto. */
export function zonaNodo(n: Nodo, color: string, ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(n.x ?? 0, n.y ?? 0, radio(n) + 3, 0, 2 * Math.PI)
  ctx.fill()
}
