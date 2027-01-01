/**
 * LO QUE SE PUEDE CAMBIAR SIN SERVIDOR (2026-12-25; docs/arquitectura.md §31).
 *
 * Hasta hoy cada pantalla decidía si su cambio esperaba en la cola, y casi ninguna lo hacía: marcar una tarea o escribir
 * en una hoja sin servidor daba error y se perdía. Aquí está la lista de lo que `api()` deja en la cola por sí sola, con
 * tres datos por escritura: cómo se junta con otra que ya espera, qué versión declara y qué se cambia en lo guardado para
 * que la pantalla lo muestre ya hecho.
 *
 * Lo que NO está aquí exige servidor a propósito: numerar, generar o firmar un documento, cambiar su estado, subir un
 * archivo, avisar por Telegram. Eso no se puede prometer desde un equipo solo.
 *
 * Puro: sin red ni almacén (pruebas/escrituras.test.ts).
 */
import { selloDe } from './plan.ts'

type Datos = Record<string, unknown>
export interface Escritura {
  metodo: 'PUT' | 'POST' | 'PATCH'
  rotulo: string
  /** El campo con la versión que se leyó, si la escritura la declara. */
  version?: 'version' | 'version_base'
  /** Se suma a la que ya espera para la misma ruta (un cambio parcial) o la reemplaza (viaja completa). */
  juntar: 'sumar' | 'reemplazar' | 'aparte'
  /** Las lecturas guardadas donde aparece esto (por prefijo de ruta) y lo que cambia en ellas. */
  donde: string[]
  id: number
  parche: (previo: Datos) => Datos
}

const texto = (v: unknown, tope = 40) => String(v ?? '').trim().slice(0, tope)

/** Campos que se anulan entre sí: poner un plazo deja sin efecto el «quitar plazo» que esperaba, y al revés. */
const OPUESTOS: Record<string, string[]> = {
  vence_fecha: ['quitar_plazo'], quitar_plazo: ['vence_fecha', 'vence_hora'],
  responsable_id: ['quitar_responsable'], quitar_responsable: ['responsable_id'],
  lista_id: ['quitar_lista'], quitar_lista: ['lista_id'],
}

/** Un cambio parcial sobre otro que ya esperaba: gana lo nuevo, y se conserva la versión que se leyó primero. */
export function sumarCambios(antes: Datos, despues: Datos, version?: string): Datos {
  const r = { ...antes }
  for (const k of Object.keys(despues)) for (const o of OPUESTOS[k] ?? []) delete r[o]
  Object.assign(r, despues)
  if (version && antes[version] != null) r[version] = antes[version]
  return r
}

function parcheTarea(c: Datos): (t: Datos) => Datos {
  return (t) => {
    const { version: _v, quitar_plazo, quitar_responsable, quitar_lista, vinculos: _vinculos, clase: _clase, ...campos } = c
    const r: Datos = { ...t, ...campos }
    if ('vence_fecha' in campos) {
      const hora = (campos.vence_hora as string | null | undefined) ?? null
      r.vence_hora = hora
      r.con_hora = !!hora
      r.vence_en = campos.vence_fecha ? new Date(`${campos.vence_fecha as string}T${hora ?? '23:59'}`).toISOString() : null
      r.vencida = false
    }
    if (quitar_plazo) Object.assign(r, { vence_fecha: null, vence_hora: null, vence_en: null, con_hora: false, vencida: false })
    if (quitar_responsable) Object.assign(r, { responsable_id: null, responsable: '' })
    if (quitar_lista) Object.assign(r, { lista_id: null, lista: '' })
    return r
  }
}

/** ¿Esta escritura puede esperar? Devuelve cómo, o null si necesita al servidor. `pagina`: dónde se está. */
export function escrituraQueEspera(ruta: string, metodo: string, cuerpo: Datos, pagina = ''): Escritura | null {
  const m = /^\/api\/(tareas|hojas|agenda\/eventos|entradas)\/(\d+)(\/atencion)?$/.exec(ruta)
  const id = Number(m?.[2] ?? 0)
  if (m?.[1] === 'tareas' && metodo === 'PATCH' && !m[3]) {
    return { metodo, id, version: 'version', juntar: 'sumar', rotulo: `Tarea: ${texto(cuerpo.titulo) || `n.º ${id}`}`, donde: ['/api/tareas?', ruta], parche: parcheTarea(cuerpo) }
  }
  if (m?.[1] === 'hojas' && metodo === 'PUT' && !m[3]) {
    const { version_base: _b, ...campos } = cuerpo
    return { metodo, id, version: 'version_base', juntar: 'sumar', rotulo: `Hoja: ${texto(cuerpo.titulo) || `n.º ${id}`}`, donde: [ruta, '/api/hojas'], parche: (h) => (
      // En la lista, la hoja no lleva su cuerpo: no se le añade.
      { ...h, ...Object.fromEntries(Object.entries(campos).filter(([k]) => k in h)) }) }
  }
  if (m?.[1] === 'agenda/eventos' && metodo === 'PUT' && !m[3]) {
    const { version: _v, vinculos: _vi, participantes: _p, ...campos } = cuerpo
    return { metodo, id, version: 'version', juntar: 'reemplazar', rotulo: `Agenda: ${texto(cuerpo.titulo)}`, donde: ['/api/agenda/eventos', '/api/agenda/hoy'], parche: (e) => ({ ...e, ...campos }) }
  }
  if (m?.[1] === 'entradas' && metodo === 'PUT' && m[3]) {
    const { valor } = cuerpo
    return { metodo, id, juntar: 'reemplazar', rotulo: `Recibido: requiere atención, ${valor ? 'sí' : 'no'}`, donde: [`/api/entradas/${id}`],
      parche: (e) => ({ ...e, requiere_atencion_fijada: valor, ...(typeof valor === 'boolean' ? { requiere_atencion: valor } : {}) }) }
  }
  // Un evento nuevo. No desde el chat: ahí se anuncia por su número, y todavía no lo tiene.
  if (ruta === '/api/agenda/eventos' && metodo === 'POST' && !pagina.startsWith('/chat')) {
    return { metodo, id: -(parseInt(selloDe(cuerpo).slice(0, 7), 36) || 1), juntar: 'aparte', rotulo: `Agenda: ${texto(cuerpo.titulo)}`, donde: ['/api/agenda/eventos?'], parche: (e) => ({ ...e, ...cuerpo }) }
  }
  return null
}

/** Cambia dentro de una lectura guardada el elemento `id`: la lectura misma, o el que esté en una de sus listas.
 *  Devuelve null si no aparece (nada que volver a guardar). */
export function parchar(datos: unknown, id: number, parche: (d: Datos) => Datos): unknown {
  const es = (x: unknown): x is Datos => !!x && typeof x === 'object' && (x as Datos).id === id
  if (es(datos)) return parche(datos)
  const enLista = (l: unknown[]): unknown[] | null => (l.some(es) ? l.map((x) => (es(x) ? parche(x) : x)) : null)
  if (Array.isArray(datos)) return enLista(datos)
  if (!datos || typeof datos !== 'object') return null
  let cambio = false
  const r = Object.fromEntries(Object.entries(datos).map(([k, v]) => {
    const l = Array.isArray(v) ? enLista(v) : null
    if (l) cambio = true
    return [k, l ?? v]
  }))
  return cambio ? r : null
}

/** El primer elemento con número de una lectura, para saber qué forma tiene. */
export function muestraDe(datos: unknown): Datos | null {
  const listas = Array.isArray(datos) ? [datos] : datos && typeof datos === 'object' ? Object.values(datos).filter(Array.isArray) : []
  return (listas.flat().find((x) => x && typeof x === 'object' && typeof (x as Datos).id === 'number') as Datos | undefined) ?? null
}

/** Un elemento nuevo con la MISMA forma que los que ya hay (la pantalla no se topa con un campo que falta): lo que se
 *  escribió y, en lo demás, su valor vacío. */
export function nuevoComo(muestra: Datos, id: number, cuerpo: Datos): Datos {
  const neutro = (v: unknown) => (Array.isArray(v) ? [] : typeof v === 'string' ? '' : typeof v === 'boolean' ? false : typeof v === 'number' ? 0 : null)
  const r = Object.fromEntries(Object.entries(muestra).map(([k, v]) => [k, k in cuerpo && !['vinculos', 'participantes'].includes(k) ? cuerpo[k] : neutro(v)]))
  return { ...r, id, version: 1 }
}

/** Añade un evento a la lista de una lectura, si su fecha cae en el rango que pide la ruta. `muestra`: uno de los que ya
 *  hay, de este rango o de otro (unos días sin actividades no tienen de dónde copiar la forma). */
export function agregarEvento(datos: unknown, ruta: string, id: number, cuerpo: Datos, muestra: Datos | null): unknown {
  const q = new URLSearchParams(ruta.split('?')[1] ?? '')
  const d = new Date(String(cuerpo.inicio))
  const dia = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  if (!muestra || dia < (q.get('desde') ?? '') || dia > (q.get('hasta') ?? '9')) return null
  const nuevo = nuevoComo(muestra, id, cuerpo)
  if (Array.isArray(datos)) return [...datos, nuevo]
  const eventos = (datos as Datos | null)?.eventos
  return Array.isArray(eventos) ? { ...(datos as Datos), eventos: [...eventos, nuevo] } : null
}

// --- La versión después de subir ----------------------------------------------------------
// Lo que esperaba subió y el servidor pasó de la versión N a la N+1, pero la pantalla abierta sigue en la N: su próximo
// guardado chocaría con su propio cambio («otra persona guardó antes»). Se recuerda el salto y se traduce al enviar.
const CLAVE_SALTOS = 'qillqa_versiones_subidas'
export type Saltos = Record<string, { de: number; a: number }>

/** El cuerpo con la versión al día, si la que declara es la de antes de un cambio propio que ya subió. */
export function conVersionAlDia(cuerpo: Datos, salto: { de: number; a: number } | undefined): Datos {
  if (!salto) return cuerpo
  for (const k of ['version', 'version_base']) if (cuerpo[k] === salto.de) return { ...cuerpo, [k]: salto.a }
  return cuerpo
}
export function leerSaltos(): Saltos {
  try {
    return JSON.parse(localStorage.getItem(CLAVE_SALTOS) || '{}') as Saltos
  } catch {
    return {}
  }
}
export function anotarSalto(ruta: string, de: unknown, a: unknown): void {
  if (typeof de !== 'number' || typeof a !== 'number' || de === a) return
  try {
    const todos = Object.entries({ ...leerSaltos(), [ruta]: { de, a } }).slice(-60)
    localStorage.setItem(CLAVE_SALTOS, JSON.stringify(Object.fromEntries(todos)))
  } catch {
    /* sin sitio: a lo sumo, un aviso de versión de más */
  }
}
