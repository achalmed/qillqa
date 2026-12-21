/**
 * Lo grabado, en el equipo, hasta que el servidor confirme cada trozo (IndexedDB). Aparte de la cola de la Mediateca
 * (rikchay, colaSubida.ts), de donde sale la idea: aquella guarda archivos que YA existen y todo lo que tenga lo sube a
 * la Mediateca; esto se escribe mientras se graba, cada tres segundos, y no debe terminar entre las fotos.
 *
 *   grabaciones  una por reunión, con su aviso confirmado
 *   rebanadas    los últimos segundos del trozo en curso: es lo que salva una pestaña que muere
 *   trozos       los minutos cerrados que faltan enviar
 */
import { trozoDeRebanadas, type Grabacion, type Rebanada, type Trozo } from './puro.ts'

const BASE = 'qillqa-reuniones'

function abrir(): Promise<IDBDatabase> {
  return new Promise((resolver, rechazar) => {
    const pedido = indexedDB.open(BASE, 1)
    pedido.onupgradeneeded = () => {
      const db = pedido.result
      db.createObjectStore('grabaciones', { keyPath: 'clave' })
      db.createObjectStore('rebanadas', { keyPath: ['clave', 'n', 'i'] })
      db.createObjectStore('trozos', { keyPath: ['clave', 'n'] })
    }
    pedido.onsuccess = () => resolver(pedido.result)
    pedido.onerror = () => rechazar(pedido.error)
  })
}

type Almacen = 'grabaciones' | 'rebanadas' | 'trozos'

async function en<T>(almacenes: Almacen[], modo: IDBTransactionMode, hacer: (a: (n: Almacen) => IDBObjectStore) => IDBRequest | void): Promise<T> {
  const db = await abrir()
  try {
    return await new Promise<T>((resolver, rechazar) => {
      const tx = db.transaction(almacenes, modo)
      const pedido = hacer((n) => tx.objectStore(n))
      tx.oncomplete = () => resolver((pedido ? pedido.result : undefined) as T)
      tx.onerror = () => rechazar(tx.error)
      tx.onabort = () => rechazar(tx.error)
    })
  } finally {
    db.close()
  }
}

/** Todas las filas de una reunión: la clave es el comienzo del índice, y `[]` ordena después de cualquier número. */
const deReunion = (clave: string) => IDBKeyRange.bound([clave], [clave, []])
const deTrozo = (clave: string, n: number) => IDBKeyRange.bound([clave, n], [clave, n, []])

export const guardarGrabacion = (g: Grabacion) => en<void>(['grabaciones'], 'readwrite', (a) => { a('grabaciones').put(g) })
export const guardarRebanada = (r: Rebanada) => en<void>(['rebanadas'], 'readwrite', (a) => { a('rebanadas').put(r) })
export const leerGrabacion = (clave: string) => en<Grabacion | undefined>(['grabaciones'], 'readonly', (a) => a('grabaciones').get(clave))
export const trozosDe = (clave: string) => en<Trozo[]>(['trozos'], 'readonly', (a) => a('trozos').getAll(deReunion(clave)))
export const quitarTrozo = (clave: string, n: number) => en<void>(['trozos'], 'readwrite', (a) => { a('trozos').delete([clave, n]) })
export const guardarTrozo = (t: Trozo) => en<void>(['trozos'], 'readwrite', (a) => { a('trozos').put(t) })

/** Las de esta cuenta, de la más vieja a la más nueva. Sin almacenamiento, ninguna. */
export async function grabacionesDe(cuenta: string): Promise<Grabacion[]> {
  if (typeof indexedDB === 'undefined') return []
  try {
    return (await en<Grabacion[]>(['grabaciones'], 'readonly', (a) => a('grabaciones').getAll()))
      .filter((g) => g.cuenta === cuenta).sort((x, y) => x.inicio_en.localeCompare(y.inicio_en))
  } catch {
    return []
  }
}

/** Cierra un trozo de golpe: entra entero, sus rebanadas salen y la reunión sabe por dónde va. Todo o nada: un corte en
 *  medio no deja el mismo minuto dos veces con contenidos distintos. */
export const cerrarTrozo = (t: Trozo, g: Grabacion) => en<void>(['grabaciones', 'rebanadas', 'trozos'], 'readwrite', (a) => {
  a('trozos').put(t)
  a('rebanadas').delete(deTrozo(t.clave, t.n))
  a('grabaciones').put(g)
})

/** Lo que quedó de una pestaña que murió grabando: las rebanadas sueltas pasan a ser un trozo. Devuelve la reunión al día. */
export async function rescatar(g: Grabacion): Promise<Grabacion> {
  const sueltas = await en<Rebanada[]>(['rebanadas'], 'readonly', (a) => a('rebanadas').getAll(deReunion(g.clave)))
  let actual = g
  for (const n of [...new Set(sueltas.map((r) => r.n))].sort((x, y) => x - y)) {
    const t = trozoDeRebanadas(sueltas.filter((r) => r.n === n))
    if (!t) continue
    const visto_en = sueltas.reduce((m, r) => (r.cuando && r.cuando > m ? r.cuando : m), actual.visto_en ?? '')
    actual = { ...actual, visto_en: visto_en || undefined, siguiente: Math.max(actual.siguiente, n + 1), duracion_ms: Math.max(actual.duracion_ms, t.desde_ms + t.duracion_ms) }
    await cerrarTrozo(t, actual)
  }
  return actual
}

/** Saca la reunión del equipo (ya está entera en el servidor, o se descartó). */
export const olvidar = (clave: string) => en<void>(['grabaciones', 'rebanadas', 'trozos'], 'readwrite', (a) => {
  a('grabaciones').delete(clave)
  a('rebanadas').delete(deReunion(clave))
  a('trozos').delete(deReunion(clave))
})

/** Cuánto audio falta enviar (bytes): para avisar si el equipo se queda sin sitio. */
export async function sitioLibre(): Promise<number> {
  try {
    void navigator.storage?.persist?.()
    const e = await navigator.storage?.estimate?.()
    return e?.quota != null && e.usage != null ? e.quota - e.usage : Infinity
  } catch {
    return Infinity
  }
}
