/**
 * LO QUE EL TELÉFONO SUMA (2026-12-21, docs/plataforma/propuesta-app-android.md §2.5): Qillqa abierta dentro de su app de
 * Android (chaski) puede pedirle lo que un navegador no hace. La página no llama a código nativo: abre un enlace
 * `qillqa://…` que solo esa app atiende, y la app devuelve el resultado por el servidor.
 *
 * La app dice qué sabe hacer al abrir la web: `?telefono=escaner` (varias, con coma). Se recuerda mientras viva la
 * pestaña (`sessionStorage`), y no en `localStorage`, porque Chrome comparte ese almacén con la app: el botón saldría
 * también en el navegador suelto. Una función nueva es una palabra más aquí y en `Lanzador.kt`.
 */
const MARCA = 'qillqa_telefono'
const PARAMETRO = 'telefono'
const MARCA_VERSION = 'qillqa_telefono_version'
const PARAMETRO_VERSION = 'app'

export type FuncionTelefono = 'escaner' | 'recorrido' | 'hoy' | 'grabadora' | 'galeria' | 'llamadas' | 'centro' | 'contactos' | 'agenda'

/** Las funciones que declara un `?telefono=…` (pura): palabras en minúscula, sin repetir. */
export function funcionesDe(consulta: string): string[] {
  const valor = new URLSearchParams(consulta).get(PARAMETRO) ?? ''
  return [...new Set(valor.split(',').filter((x) => /^[a-z]{3,20}$/.test(x)))]
}

/** El `versionCode` de `?app=13` (pura); 0 si no viene, como en las versiones que aún no lo dicen (hasta la 0.9.0). */
export function versionDe(consulta: string): number {
  const valor = new URLSearchParams(consulta).get(PARAMETRO_VERSION) ?? ''
  return /^[1-9]\d{0,5}$/.test(valor) ? Number(valor) : 0
}

/** Un enlace que abre una pantalla de la app (pura). Con `package`, Android no lo ofrece a ninguna otra. */
function enlace(pantalla: string, datos: Record<string, string>): string {
  const consulta = new URLSearchParams(datos).toString()
  return `intent://${pantalla}${consulta ? `?${consulta}` : ''}#Intent;scheme=qillqa;package=qillqa.chaski;end`
}

/** El que abre el escáner. */
export const enlaceEscaner = (cuenta: number, codigo = ''): string =>
  enlace('escanear', { cuenta: String(cuenta), ...(codigo ? { codigo } : {}) })

/** El que abre el modo recorrido de una Semana (2026-12-21): la app lo explica y solo se enciende tocando allí. */
export const enlaceRecorrido = (semana: number, cuenta: number, codigo = ''): string =>
  enlace('recorrido', { semana: String(semana), cuenta: String(cuenta), ...(codigo ? { codigo } : {}) })

/** El que abre la pantalla del widget «Hoy» (2026-12-21): la app dice qué se verá y solo se enciende tocando allí. */
export const enlaceHoy = (cuenta: number, codigo = ''): string =>
  enlace('hoy', { cuenta: String(cuenta), ...(codigo ? { codigo } : {}) })

/** El que abre la grabadora de reuniones (2026-12-21): lleva al aviso y a confirmarlo; ningún enlace empieza a grabar. */
export const enlaceGrabar = (cuenta: number, codigo = ''): string =>
  enlace('grabar', { cuenta: String(cuenta), ...(codigo ? { codigo } : {}) })

/** El que abre lo pedido desde la Mediateca para la galería del teléfono (2026-12-21): qué se hará y el botón para hacerlo. */
export const enlaceGaleria = (cuenta: number, codigo = ''): string =>
  enlace('galeria', { cuenta: String(cuenta), ...(codigo ? { codigo } : {}) })

/** El que abre «Saber quién llama» (2026-12-21): la app dice qué copia guarda y solo se enciende tocando allí. */
export const enlaceLlamadas = (cuenta: number, codigo = ''): string =>
  enlace('llamadas', { cuenta: String(cuenta), ...(codigo ? { codigo } : {}) })

/**
 * El que abre el centro de control de la app (2026-12-21): cómo está cada función, lo que necesita de Android y los accesos
 * guardados. No lleva código ni cuenta, porque no conecta nada; solo la versión publicada (`GET /api/telefono/app`), que la app
 * no puede preguntar por sí misma y muestra junto a la suya.
 */
export const enlaceCentro = (publicada = 0): string =>
  enlace('centro', publicada > 0 ? { publicada: String(publicada) } : {})

/** El que abre «El Directorio en sus contactos» (2026-12-21): la app dice qué baja, qué sube y quién lo ve; se enciende tocando allí. */
export const enlaceContactos = (cuenta: number, codigo = ''): string =>
  enlace('contactos', { cuenta: String(cuenta), ...(codigo ? { codigo } : {}) })

/** El que abre «La Agenda en su calendario» (2026-12-21): lo mismo, para el calendario del teléfono. */
export const enlaceAgenda = (cuenta: number, codigo = ''): string =>
  enlace('agenda', { cuenta: String(cuenta), ...(codigo ? { codigo } : {}) })

function leer(): { funciones: string[]; version: number } {
  const enUrl = funcionesDe(window.location.search)
  const guardar = () => {
    try {
      sessionStorage.setItem(MARCA, funciones.join(','))
      sessionStorage.setItem(MARCA_VERSION, String(version))
    } catch { /* sin almacén: vale para esta carga */ }
  }
  let funciones = enUrl
  let version = enUrl.length ? versionDe(window.location.search) : 0
  if (enUrl.length) {
    // Fuera de la barra: un enlace copiado de aquí no debe llevarla.
    const url = new URL(window.location.href)
    url.searchParams.delete(PARAMETRO)
    url.searchParams.delete(PARAMETRO_VERSION)
    window.history.replaceState(window.history.state, '', url)
  } else {
    try {
      funciones = funcionesDe(`?${PARAMETRO}=${sessionStorage.getItem(MARCA) ?? ''}`)
      version = versionDe(`?${PARAMETRO_VERSION}=${sessionStorage.getItem(MARCA_VERSION) ?? ''}`)
    } catch { /* sin almacén */ }
  }
  if (funciones.length) {
    guardar()
    // Cerrar sesión vacía el `sessionStorage` y recarga: se vuelve a anotar al irse, que la app sigue siendo la misma.
    window.addEventListener('pagehide', guardar)
  }
  return { funciones, version }
}

const { funciones: FUNCIONES, version: VERSION } = typeof window === 'undefined' ? { funciones: [], version: 0 } : leer()

/** El `versionCode` de la app en que está abierta Qillqa; 0 si es anterior a decirlo, y `null` fuera de la app. */
export const versionDeLaApp = (): number | null => (FUNCIONES.length ? VERSION : null)

/** ¿La app en que está abierta Qillqa sabe hacer esto? En un navegador, en el iPhone y en la computadora, nunca. */
export const elTelefonoPuede = (f: FuncionTelefono): boolean => FUNCIONES.includes(f)
