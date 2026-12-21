/**
 * COMPARTIR DESDE OTRA APLICACIÓN (2026-12-16): leer y retirar lo que el service worker guardó al recibirlo
 * (`public/sw.js` §3, la misma base y el mismo almacén). La parte pura, en `compartido.ts`; la pantalla, en
 * `paginas/Compartir.tsx`.
 */
import type { Envio } from './compartido'

export * from './compartido'

const BASE = 'qillqa-compartido'
const ALMACEN = 'envios'

function abrir(): Promise<IDBDatabase> {
  return new Promise((resolver, rechazar) => {
    const pedido = indexedDB.open(BASE, 1)
    pedido.onupgradeneeded = () => pedido.result.createObjectStore(ALMACEN, { keyPath: 'id' })
    pedido.onsuccess = () => resolver(pedido.result)
    pedido.onerror = () => rechazar(pedido.error)
  })
}

async function conAlmacen<T>(modo: IDBTransactionMode, fn: (almacen: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const base = await abrir()
  try {
    return await new Promise<T>((resolver, rechazar) => {
      const tx = base.transaction(ALMACEN, modo)
      const pedido = fn(tx.objectStore(ALMACEN))
      tx.oncomplete = () => resolver(pedido.result)
      tx.onerror = () => rechazar(tx.error)
      tx.onabort = () => rechazar(tx.error)
    })
  } finally {
    base.close()
  }
}

/** Un envío por su id; null si ya se entregó o se descartó. */
export async function leerEnvio(id: string): Promise<Envio | null> {
  return (await conAlmacen<Envio | undefined>('readonly', (a) => a.get(id))) ?? null
}

/** Los envíos que siguen en el equipo, el más reciente primero (para retomar uno que quedó a medias). */
export async function enviosPendientes(): Promise<Envio[]> {
  const todos = await conAlmacen<Envio[]>('readonly', (a) => a.getAll())
  return todos.sort((x, y) => y.recibido - x.recibido)
}

/** Guarda lo que queda por entregar (tras mandar una parte) o lo retira si ya no queda nada. */
export async function guardarRestante(envio: Envio): Promise<void> {
  const vacio = !envio.archivos.length && !envio.url && !envio.texto
  await conAlmacen<unknown>('readwrite', (a) => (vacio ? a.delete(envio.id) : a.put(envio)) as IDBRequest<unknown>)
}

export async function descartarEnvio(id: string): Promise<void> {
  await conAlmacen<unknown>('readwrite', (a) => a.delete(id) as IDBRequest<unknown>)
}
