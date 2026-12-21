/**
 * LA APP DE ANDROID QUE SE DESCARGA DE QILLQA (2026-12-21, docs/decisiones.md §Instalar la app desde Qillqa): qué versión hay
 * publicada (`GET /api/telefono/app`) y si la de este teléfono es anterior. La página: paginas/InstalarApp.tsx; el aviso
 * dentro de la app: componentes/AvisoAppNueva.tsx. Pruebas: pruebas/appAndroid.test.ts.
 */
export interface AppPublicada {
  version: string
  codigo: number
  bytes: number
  publicada: string
  /** La versión de Android más antigua en que se instala. */
  android: number
  novedades: string[]
}

export type Equipo = 'android' | 'iphone' | 'computadora'

/** En qué se está mirando (pura): solo en Android se puede instalar. */
export function equipoDe(agente: string): Equipo {
  if (/Android/i.test(agente)) return 'android'
  return /iPhone|iPad|iPod/i.test(agente) ? 'iphone' : 'computadora'
}

/** Fuera de la app, dentro con una anterior, o al día (pura). `instalada`: `versionDeLaApp()` de telefono.ts. */
export function situacion(publicada: number, instalada: number | null): 'fuera' | 'nueva' | 'al_dia' {
  if (instalada === null) return 'fuera'
  return publicada > instalada ? 'nueva' : 'al_dia'
}

export async function leerApp(): Promise<AppPublicada | null> {
  const { api } = await import('./api')   // aquí y no arriba: las funciones puras se prueban sin navegador
  return (await api<{ app: AppPublicada | null }>('/api/telefono/app')).app
}

const POSPUESTA = 'qillqa_app_pospuesta'
const DIA = 24 * 3600_000

/** ¿Toca ofrecer esta versión? (pura) «Luego» la calla un día; una más nueva se ofrece igual. */
export function tocaOfrecer(codigo: number, guardado: string | null, ahora: number): boolean {
  const [cual, cuando] = (guardado ?? '').split('@').map(Number)
  return cual !== codigo || !(ahora - cuando < DIA)
}

export const seOfrece = (codigo: number): boolean => {
  try { return tocaOfrecer(codigo, localStorage.getItem(POSPUESTA), Date.now()) } catch { return true }
}
export const posponer = (codigo: number): void => {
  try { localStorage.setItem(POSPUESTA, `${codigo}@${Date.now()}`) } catch { /* sin almacén: se ofrecerá otra vez */ }
}
