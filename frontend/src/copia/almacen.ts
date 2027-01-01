/**
 * Lo que la copia del equipo sabe de cada ruta: la huella con que llegó, el sello de su fila y cuándo (2026-12-25).
 * En su propia base, `qillqa-copia`: subir la versión de `qillqa-sin-conexion` la bloquearía mientras quede abierta
 * una pestaña con la versión anterior, y esa pestaña es donde alguien está trabajando.
 */
import type { Conocida } from './plan.ts'

export interface EstadoCopia {
  cuenta: string
  rutas: Record<string, Conocida>
  /** Archivos guardados y la versión con que se guardaron. */
  archivos: Record<string, string>
  /** Cuándo terminó la última pasada de datos y cuántos archivos caben y faltan. */
  datos_en: number
  archivos_en: number
  archivos_faltan: number
}

export const vacio = (cuenta: string): EstadoCopia => ({ cuenta, rutas: {}, archivos: {}, datos_en: 0, archivos_en: 0, archivos_faltan: 0 })

const conBase = <T>(modo: IDBTransactionMode, fn: (t: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> =>
  new Promise((resolver, rechazar) => {
    const p = indexedDB.open('qillqa-copia', 1)
    p.onupgradeneeded = () => p.result.createObjectStore('estado', { keyPath: 'cuenta' })
    p.onerror = () => rechazar(p.error)
    p.onsuccess = () => {
      const bd = p.result
      const t = bd.transaction('estado', modo)
      const r = fn(t.objectStore('estado'))
      t.oncomplete = () => { bd.close(); resolver(r.result) }
      t.onerror = t.onabort = () => { bd.close(); rechazar(t.error) }
    }
  })

export const leerEstado = async (cuenta: string): Promise<EstadoCopia> =>
  ({ ...vacio(cuenta), ...((await conBase<EstadoCopia>('readonly', (s) => s.get(cuenta) as IDBRequest<EstadoCopia>).catch(() => undefined)) ?? {}) })
export const guardarEstado = async (e: EstadoCopia): Promise<void> => { await conBase('readwrite', (s) => s.put(e)).catch(() => undefined) }
export const olvidarEstado = async (): Promise<void> => { await conBase('readwrite', (s) => s.clear() as IDBRequest<undefined>).catch(() => undefined) }
