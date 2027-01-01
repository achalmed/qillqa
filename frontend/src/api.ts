// Cliente de la API: agrega el token de sesión y traduce errores.

import * as cache from './cachelecturas'
import { abrirDeCarpeta, enLaCarpeta, versionDeRespuesta } from './sync/carpetaLocal'
import { guardarEn, prepararCarpeta, type Destino } from './descargas'
import { marcarApagado, moduloApagadoDe } from './modulos'
import { ErrorApi } from '@qillqa/tiqsi'
import { erroresEnPalabras } from './erroresEnPalabras'
import { leerConReanudacion, seguirDescarga } from './descargaReanudable.ts'
import { agregarEvento, conVersionAlDia, escrituraQueEspera, leerSaltos, muestraDe, parchar } from './copia/escrituras.ts'
import { encolarCambio } from './sinconexion.ts'
import { avisoBreve } from './avisoBreve.ts'
import { marcarAusencia, sesionVencida } from './sesion.ts'

/**
 * Error de la API que CONSERVA el detalle estructurado del servidor.
 *
 * Algunos rechazos no son solo un mensaje: el 409 de «verifique las copias»
 * viene con la lista de copias a confirmar, y la interfaz necesita esos datos
 * para abrir el diálogo en vez de limitarse a mostrar un texto rojo.
 */
// Es la clase del contrato de Tiqsi (fase 10.2b): la MISMA en Qillqa y en los módulos aislados, para que
// `e instanceof ErrorApi` valga en ambos lados.
export { ErrorApi }

const token = () => localStorage.getItem('qillqa_token')

// La sesión guardada se lee en `sesion.ts` (la única puerta al token); se reexporta porque media aplicación
// la pide como `from './api'`.
export { sesionVigente } from './sesion.ts'

// «Lo último visto» (cachelecturas.ts): las copias de antes vivían en localStorage y se retiran. Lo guardado
// en este equipo se conserva aunque se abra sin sesión (2026-11-13): solo «Borrar los datos de este equipo» lo borra.
cache.retirarCopiasViejas()

// Clave TEMPORAL con la que se acaba de entrar, guardada SOLO en memoria (nunca
// en localStorage): la pantalla de cambio la trae ya escrita y la persona solo
// elige la nueva (Edison 2026-10-01: «no debería ser necesario realizar pasos
// adicionales»). Se pierde con un refresco, y entonces se vuelve a pedir.
let claveTemporal = ''
export const recordarClaveTemporal = (clave: string) => {
  claveTemporal = clave
}
export const claveTemporalRecordada = () => claveTemporal

export function cerrarSesion(): void {
  // Fuera de línea en el acto para el resto del equipo (api/presencia.py);
  // si el servidor no contesta, la presencia caduca sola en 10 minutos.
  const t = token()
  if (t) {
    void fetch('/api/presencia', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${t}` },
      keepalive: true,
    }).catch(() => {})
  }
  // Las sesiones de los editores de Prensa son cookies aparte (Tullpu, Kuyuy y Awana, solo en su carpeta): se borran también.
  void fetch('/api/fotos/sesion', { method: 'DELETE', keepalive: true }).catch(() => {})
  void fetch('/api/videos/sesion', { method: 'DELETE', keepalive: true }).catch(() => {})
  void fetch('/api/piezas/editor/sesion', { method: 'DELETE', keepalive: true }).catch(() => {})
  claveTemporal = ''
  localStorage.removeItem('qillqa_token')
  localStorage.removeItem('qillqa_usuario')
  localStorage.removeItem('qillqa_nombre')
  localStorage.removeItem('qillqa_rol')
  localStorage.removeItem('qillqa_generador_prompts')
  localStorage.removeItem('qillqa_fondo_vigente')
  localStorage.removeItem('qillqa_espacio_personal')
  // El emisor activo (contextoEmisor.ts) también: si no, la cuenta siguiente en este equipo abriría con el emisor de la
  // anterior. El servidor ignora la cabecera que no le corresponde (`personal.entrar` exige el dueño), pero el
  // indicador de la barra alcanzaría a decir «Personal» en la pantalla de otro, y eso insinúa que el espacio existe.
  localStorage.removeItem('qillqa_emisor')
  localStorage.removeItem('qillqa_clave_temporal')
  localStorage.removeItem('qillqa_datos_pendientes')
  localStorage.removeItem('qillqa_preferencias')
  localStorage.removeItem('qillqa_pasos_ingreso')
  // Lo guardado en este equipo (cachelecturas.ts) NO se borra al cerrar sesión (Edison 2026-11-13: «que los datos
  // siempre se guarden en el equipo, justamente para que sea liviano»): al volver a entrar, todo abre al instante.
  // Cada cuenta lee solo lo suyo. Para un equipo prestado está `borrarDatosDeEsteEquipo` (Mi perfil).
  // La bandeja guarda sus filas en sessionStorage (solo esta pestaña, sin cuenta en la clave): eso sí se
  // limpia, para que no se asomen a quien entre después en la misma pestaña.
  try {
    sessionStorage.clear()
  } catch {
    /* sin sessionStorage */
  }
  // Ya en el ingreso no se recarga (2026-11-25): una ficha vencida y una consulta de fondo lo refrescaban sin parar.
  if (window.location.pathname !== '/login') window.location.href = '/login'
}

/** La sesión venció: se ingresa otra vez y se vuelve a la misma pantalla (la clave es la de paginas/Ir.tsx). */
function pedirIngreso(): void {
  const { pathname, search } = window.location
  cerrarSesion()
  try {
    if (!/^\/(login|clave|bienvenida)/.test(pathname)) sessionStorage.setItem('qillqa_ir_despues', pathname + search)
  } catch {
    /* sin almacenamiento: tras entrar, la portada */
  }
}

/** «Borrar los datos de este equipo» (Mi perfil): la copia local de todas las cuentas, la del service worker y la
 *  de esta pestaña. Para un equipo prestado o compartido; no cierra la sesión. */
export async function borrarDatosDeEsteEquipo(): Promise<void> {
  navigator.serviceWorker?.controller?.postMessage('qillqa:limpiar-api')
  navigator.serviceWorker?.controller?.postMessage('sgdp:limpiar-api')   // un worker de antes del 2026-10-22 aún activo
  recientes.clear()
  await cache.limpiar()
  await import('./copia/copiaEquipo.ts').then((c) => c.olvidarCopia()).catch(() => undefined)
  try {
    sessionStorage.clear()
  } catch {
    /* sin sessionStorage */
  }
}

/**
 * Última lectura servida desde el caché local en vez del servidor.
 *
 * `navigator.onLine` no sirve para esto: dice si hay interfaz de red, no si el
 * servidor contesta —y el caso típico de la entidad es tener wifi pero la
 * laptop-servidor apagada—. Esta marca la pone el service worker en la
 * respuesta (`X-Qillqa-Cache`), así que es la señal fiable.
 */
export const EVENTO_CACHE = 'qillqa:cache'
let sirviendoDeCache = false
/** Cuándo se guardó la copia que se está mostrando (para «mostrando lo guardado a las HH:MM»). */
let guardadoDeLaCopia: number | null = null

export function leyendoDeCache(): boolean {
  return sirviendoDeCache
}

/** Hora en que se guardó la última copia mostrada sin servidor (null si no se sabe). */
export function momentoDeLaCopia(): number | null {
  return guardadoDeLaCopia
}

/** ¿Se puede contar con el servidor ahora mismo? Lo usan las acciones que NO
 *  admiten trabajar a ciegas: numerar y cambiar de estado. */
export function hayServidor(): boolean {
  return navigator.onLine && !sirviendoDeCache
}

function marcarCache(deCache: boolean, guardadoEn?: number): void {
  marcarAusencia(deCache)
  const momento = deCache ? (guardadoEn ?? guardadoDeLaCopia) : null
  if (deCache === sirviendoDeCache && momento === guardadoDeLaCopia) return
  sirviendoDeCache = deCache
  guardadoDeLaCopia = momento
  window.dispatchEvent(new CustomEvent(EVENTO_CACHE))
}

/** El servidor volvió a contestar (lo comprueba la franja de «sin conexión» con /api/health). */
export function confirmarServidor(): void {
  marcarCache(false)
  // Se entró sin servidor con la sesión ya vencida (sesion.ts): ahora hay que ingresar. Lo escrito sigue en la cola,
  // a nombre de su cuenta, y sube al entrar.
  if (sesionVencida()) pedirIngreso()
}

function marcarOrigen(respuesta: Response): void {
  // El service worker marca lo que sirvió de su propio caché; una respuesta
  // sin esa marca vino del servidor de verdad.
  // `X-SGDP-Cache`: la pone un worker de antes del 2026-10-22 hasta que el navegador lo cambie por el nuevo.
  marcarCache(respuesta.headers.get('X-Qillqa-Cache') !== null || respuesta.headers.get('X-SGDP-Cache') !== null)
}

// El servidor responde 428 `clave_temporal` mientras la cuenta siga usando la
// clave que entregó el administrador: no hay nada que hacer en el sistema
// hasta elegir una propia, así que se manda a esa pantalla. La marca en
// localStorage es solo para que la pantalla sepa que NO puede cancelarse; la
// que manda de verdad es la respuesta del servidor.
function exigirClavePropia(): void {
  localStorage.setItem('qillqa_clave_temporal', 'si')
  if (!window.location.pathname.startsWith('/clave')) {
    window.location.href = '/clave'
  }
}

// 428 `datos_pendientes` (2026-10-18): la contraseña ya es propia, pero falta el paso de bienvenida.
function exigirDatos(): void {
  localStorage.setItem('qillqa_datos_pendientes', 'si')
  if (!/^\/(bienvenida|clave)/.test(window.location.pathname)) {
    window.location.href = '/bienvenida'
  }
}

/**
 * ¿Esta respuesta significa «el servidor no está», y no «el servidor dice que
 * no»?
 *
 * No basta con capturar el fallo de red: la web se sirve con un proxy delante,
 * y cuando la API está caída el proxy contesta 500 en vez de dejar morir la
 * conexión. Para el usuario es el mismo caso —no hay servidor— y debe ver sus
 * datos guardados igual. Un 4xx, en cambio, SÍ es el servidor hablando (sesión
 * vencida, permiso, documento inexistente) y no se disimula con una copia.
 */
function servidorCaido(estado: number, respuesta?: Response): boolean {
  if (estado === 502 || estado === 503 || estado === 504) return true
  // Un 500 solo cuenta como «sin servidor» si NO lo emitió la API: uvicorn firma sus
  // respuestas con `server: uvicorn`; el proxy, cuando no alcanza la API, contesta un 500
  // vacío sin esa cabecera. Un 500 de la API es un error del servidor, no una
  // desconexión: tratarlo como «sin conexión» ponía la barra «Sin servidor» y encolaba
  // el guardado con internet perfecto (Edison 2026-10-10, segunda vuelta).
  if (estado !== 500) return false
  const servidor = respuesta?.headers.get('server') ?? ''
  return !/uvicorn/i.test(servidor)
}

/** El mismo criterio para quien ya tiene un `ErrorApi`: ¿fue «sin servidor» o el servidor hablando? Vive en Tiqsi
 *  web (los módulos aislados lo usan igual, fase 10.2b). */
export { esSinServidor } from '@qillqa/tiqsi'

/**
 * PRIMERO LO GUARDADO (2026-11-13; antes esperaba 6 s). Lo que se espera al servidor en una LECTURA antes de
 * mostrar la copia de este equipo, si la hay. Con wifi o el servidor cerca la respuesta llega antes y se ve lo
 * fresco; con la señal de la calle (Edison: «trabajar desde el celular fue horrible») se ve lo guardado casi al
 * instante y la respuesta, al llegar, deja la copia al día y avisa con `EVENTO_LECTURA` si trajo algo distinto,
 * para que la pantalla se vuelva a pintar sola. Mostrar lo guardado por lentitud NO enciende la franja de «sin
 * conexión»: eso solo lo hace un fallo real (`pedir`).
 */
const ESPERA_LECTURA_MS = 900
/** Una lectura recién traída del servidor se reusa sin volver a pedirla (la pantalla que se repinta tras
 *  `EVENTO_LECTURA`, dos componentes que piden lo mismo al abrir). */
const RECIENTE_MS = 5000
/** Volver a una pantalla vista hace poco (2026-11-13, fase 4): hasta 30 s, la lectura se pinta AL INSTANTE con lo de
 *  esta sesión y se pregunta al servidor por detrás; si trae algo distinto, `EVENTO_LECTURA` avisa a la pantalla. Una
 *  escritura propia borra todo (`recientes.clear()`), así que nunca se ve lo de antes de un cambio hecho aquí. */
const VIGENTE_MS = 30_000
const recientes = new Map<string, { en: number; datos: unknown }>()
const revalidando = new Set<string>()
// Un editor abierto (la mesa LaTeX) no puede leer una copia: ni la reciente ni la del equipo. Mientras alguno lo pida,
// toda lectura va al servidor (2026-12-27: un borrador abría su código con la lista vacía de un rato antes).
let enVivo = 0
/** Mientras no se suelte, ninguna lectura sale de una copia guardada. → cómo soltarlo. */
export function lecturasEnVivo(): () => void {
  enVivo += 1
  let suelto = false
  return () => { if (!suelto) { suelto = true; enVivo -= 1 } }
}

/** Una lectura mostrada desde lo guardado acaba de llegar del servidor y es distinta: `detail.ruta`. */
export const EVENTO_LECTURA = 'qillqa:lectura-nueva'

/** Volver a cargar cuando llega del servidor algo nuevo de una lectura que se mostró desde lo guardado. `prefijo`:
 *  la ruta o su comienzo (`/api/documentos`). Devuelve la baja (para el `return` de un efecto). */
export function alLlegarLecturaNueva(prefijo: string | string[], f: () => void): () => void {
  const prefijos = Array.isArray(prefijo) ? prefijo : [prefijo]
  const oir = (e: Event) => {
    const ruta = (e as CustomEvent<{ ruta: string }>).detail?.ruta ?? ''
    if (prefijos.some((p) => ruta.startsWith(p))) f()
  }
  window.addEventListener(EVENTO_LECTURA, oir)
  return () => window.removeEventListener(EVENTO_LECTURA, oir)
}
/** Sin copia, una lectura no espera más que esto: «sin conexión» en vez de cargar sin fin. */
const ESPERA_MAXIMA_MS = 45_000

export async function api<T>(ruta: string, opciones: RequestInit = {}): Promise<T> {
  const esLectura = (opciones.method ?? 'GET').toUpperCase() === 'GET'
  if (!esLectura || enVivo > 0 || !cache.cacheable(ruta) || opciones.signal) return pedir<T>(ruta, opciones, esLectura)
  const clave = cache.rutaEstable(ruta)
  const reciente = recientes.get(clave)
  if (reciente && Date.now() - reciente.en < RECIENTE_MS) return reciente.datos as T
  if (reciente && Date.now() - reciente.en < VIGENTE_MS) {
    if (!revalidando.has(clave)) {
      revalidando.add(clave)
      let mostrado = ''
      try {
        mostrado = JSON.stringify(reciente.datos)
      } catch {
        /* sin comparar: se avisa */
      }
      void pedir<T>(ruta, opciones, true)
        .then((fresco) => {
          let nuevo = ''
          try {
            nuevo = JSON.stringify(fresco)
          } catch {
            /* idem */
          }
          if (nuevo !== mostrado) window.dispatchEvent(new CustomEvent(EVENTO_LECTURA, { detail: { ruta } }))
        })
        .catch(() => undefined)
        .finally(() => revalidando.delete(clave))
    }
    return reciente.datos as T
  }
  const corte = new AbortController()
  const tope = window.setTimeout(() => corte.abort(), ESPERA_MAXIMA_MS)
  const peticion = pedir<T>(ruta, { ...opciones, signal: corte.signal }, true).finally(() => window.clearTimeout(tope))
  let plazo = 0
  let mostrada: string | null = null
  const respaldo = new Promise<T>((resolver) => {
    plazo = window.setTimeout(() => {
      void cache.recuperar<T>(ruta).then((guardado) => {
        if (!guardado) return
        try {
          mostrada = JSON.stringify(guardado.datos)
        } catch {
          mostrada = ''
        }
        resolver(guardado.datos)
      })
    }, ESPERA_LECTURA_MS)
  })
  // Si ganó lo guardado, la respuesta del servidor deja la copia al día (en `pedir`) y, si trae algo distinto,
  // avisa para que la pantalla se vuelva a pintar con lo fresco (que `recientes` sirve sin pedirlo de nuevo).
  peticion.then(
    (fresco) => {
      if (mostrada === null) return
      let nuevo = ''
      try {
        nuevo = JSON.stringify(fresco)
      } catch {
        /* sin comparar: se avisa */
      }
      if (nuevo !== mostrada) window.dispatchEvent(new CustomEvent(EVENTO_LECTURA, { detail: { ruta } }))
    },
    () => undefined, // si ya ganó la copia, el fallo de la red no queda suelto
  )
  try {
    return await Promise.race([peticion, respaldo])
  } finally {
    window.clearTimeout(plazo)
  }
}

let avisadoEn = 0
/**
 * Sin servidor, lo que puede esperar queda en la cola y se ve hecho (2026-12-25, copia/escrituras.ts). Devuelve lo que
 * habría contestado el servidor: el elemento ya cambiado. Null si esta escritura necesita al servidor.
 */
async function dejarEnEspera(ruta: string, opciones: RequestInit): Promise<unknown | null> {
  // «Componer el PDF de la hoja si hace falta»: sin servidor no se puede, y se ve el último que quedó guardado.
  if (/^\/api\/hojas\/\d+\/pdf\?.*si_hace_falta=1/.test(ruta)) return { ok: true, marca: 0 }
  if (typeof opciones.body !== 'string') return null
  try {
    const cuerpo = JSON.parse(opciones.body) as Record<string, unknown>
    const e = escrituraQueEspera(ruta, (opciones.method ?? '').toUpperCase(), cuerpo, window.location.pathname)
    if (!e) return null
    encolarCambio(ruta, cuerpo, e)
    let quedo: Record<string, unknown> | null = null
    let muestra: Record<string, unknown> | null = null
    if (e.juntar === 'aparte') await cache.modificar(e.donde, (datos) => { muestra ??= muestraDe(datos); return null }).catch(() => undefined)
    await cache.modificar(e.donde, (datos, clave) => {
      if (e.juntar === 'aparte') return agregarEvento(datos, clave, e.id, cuerpo, muestra)
      return parchar(datos, e.id, (previo) => {
        const nuevo = e.parche(previo)
        if (!quedo || clave === ruta) quedo = nuevo
        return nuevo
      })
    }).catch(() => undefined)
    recientes.clear()
    // Una hoja se guarda sola cada pocos segundos: se dice una vez, no en cada guardado.
    if (Date.now() - avisadoEn > 5 * 60_000) window.setTimeout(() => avisoBreve('Sin servidor: su cambio quedó en este equipo y se enviará solo.'), 1500)
    avisadoEn = Date.now()
    return quedo ?? { ...cuerpo, id: e.id, version: cuerpo.version ?? cuerpo.version_base ?? 1 }
  } catch {
    return null // sin sitio para la cola: que la pantalla diga que no se pudo
  }
}

async function pedir<T>(ruta: string, opciones: RequestInit, esLectura: boolean): Promise<T> {
  if (!esLectura && typeof opciones.body === 'string' && leerSaltos()[ruta]) {
    // Un cambio propio de esta ruta ya subió desde la cola: la pantalla puede traer la versión de antes.
    opciones = { ...opciones, body: JSON.stringify(conVersionAlDia(JSON.parse(opciones.body) as Record<string, unknown>, leerSaltos()[ruta])) }
  }
  let respuesta: Response
  try {
    respuesta = await fetch(ruta, {
      ...opciones,
      headers: {
        'Content-Type': 'application/json',
        ...(token() ? { Authorization: `Bearer ${token()}` } : {}),
      },
    })
  } catch (fallo) {
    // El servidor no contestó. En una LECTURA se devuelve la última copia
    // conocida —es lo que permite seguir viendo los documentos sin servidor—;
    // en una escritura se propaga, para que quien llama decida si encola.
    if (esLectura) {
      const guardado = await cache.recuperar<T>(ruta)
      if (guardado) {
        marcarCache(true, guardado.guardado_en)
        return guardado.datos
      }
    }
    marcarCache(true)
    const enEspera = esLectura ? null : await dejarEnEspera(ruta, opciones)
    if (enEspera) return enEspera as T
    // «Failed to fetch» es el texto crudo del navegador y ha costado horas al
    // despacho dos veces: al verlo bajo el campo de contraseña se lee como
    // «clave incorrecta» y se pide restablecerla, cuando lo que pasa es que no
    // se llegó al servidor (si la clave estuviera mal, la API contestaría 401
    // con su propio mensaje). Se traduce a algo que diga qué hacer. El estado
    // 503 NO es decorativo: `EditorDocumento` encola el guardado sin conexión
    // cuando el error no es un ErrorApi «o» su estado es >= 500, así que un 0
    // aquí dejaría de encolar y se perderia el trabajo escrito sin servidor.
    throw new ErrorApi(
      'No se pudo conectar con el servidor. Revise su conexión; si sigue igual, ' +
        'la computadora que hace de servidor puede estar apagada o sin internet. ' +
        'No es un problema de su contraseña.',
      { codigo: 'sin_conexion', causa: String((fallo as Error)?.message ?? fallo) },
      503,
    )
  }
  // El proxy contesta 5xx cuando la API no responde: mismo caso, misma salida.
  if (esLectura && servidorCaido(respuesta.status, respuesta)) {
    const guardado = await cache.recuperar<T>(ruta)
    marcarCache(true, guardado?.guardado_en)
    if (guardado) return guardado.datos
    throw new ErrorApi(
      'El servidor no responde y no hay copia guardada de estos datos.',
      { codigo: 'sin_servidor' },
      respuesta.status,
    )
  }
  // Una ESCRITURA que topa con el proxy sin API es «sin servidor», no un error del servidor: así
  // quien la hizo puede encolarla (el chat, el editor) en vez de mostrar «error inesperado (500)».
  if (!esLectura && servidorCaido(respuesta.status, respuesta)) {
    marcarCache(true)
    const enEspera = await dejarEnEspera(ruta, opciones)
    if (enEspera) return enEspera as T
    throw new ErrorApi(
      'No se pudo conectar con el servidor: la computadora que hace de servidor puede estar ' +
        'apagada o sin internet. Inténtelo de nuevo cuando vuelva.',
      { codigo: 'sin_servidor' },
      503,
    )
  }
  marcarOrigen(respuesta)
  if (respuesta.status === 401 && !ruta.includes('/auth/')) {
    pedirIngreso()
    throw new Error('Sesión vencida')
  }
  if (respuesta.status === 428) {
    const cuerpo = await respuesta.json().catch(() => null)
    if ((cuerpo as { detail?: { codigo?: string } } | null)?.detail?.codigo === 'datos_pendientes') {
      exigirDatos()
      throw new Error('Complete sus datos para empezar.')
    }
    exigirClavePropia()
    throw new Error('Debe elegir una contraseña propia antes de continuar.')
  }
  if (!respuesta.ok) {
    const cuerpo = await respuesta.json().catch(() => null)
    const detalle = (cuerpo as { detail?: unknown } | null)?.detail
    // Un módulo apagado en Administración (2026-10-18): el menú se pone al día y el error dice su mensaje.
    const apagado = respuesta.status === 403 ? moduloApagadoDe(detalle) : null
    if (apagado) marcarApagado(apagado.modulo, apagado.mensaje)
    throw new ErrorApi(
      typeof detalle === 'string'
        ? detalle
        : ((detalle as { mensaje?: string } | undefined)?.mensaje ??
            erroresEnPalabras(detalle) ??
            // Un 500 sin explicación es un fallo del servidor, no algo que la persona hizo mal.
            (respuesta.status >= 500
              ? `El servidor tuvo un error inesperado (${respuesta.status}). Lo escrito no se perdió en esta pantalla; si se repite, avise al administrador.`
              : `Error ${respuesta.status}`)),
      detalle,
      respuesta.status,
    )
  }
  const texto = await respuesta.text()
  const datos = JSON.parse(texto) as T
  if (esLectura) {
    void cache.guardar(ruta, datos, texto.length)
    if (cache.cacheable(ruta)) recientes.set(cache.rutaEstable(ruta), { en: Date.now(), datos })
  } else {
    // Una escritura deja viejas las lecturas recientes: la próxima vuelve a preguntar al servidor.
    recientes.clear()
  }
  return datos
}

// Sube un archivo (multipart). NO fija Content-Type: fetch pone el boundary
// solo cuando el body es FormData.
export async function subirArchivo<T>(
  ruta: string,
  datos: FormData,
  metodo: 'POST' | 'PUT' = 'POST',
): Promise<T> {
  recientes.clear() // lo que se sube cambia lo que se lea después
  let respuesta: Response
  try {
    respuesta = await fetch(ruta, {
      method: metodo,
      headers: token() ? { Authorization: `Bearer ${token()}` } : {},
      body: datos,
    })
  } catch {
    respuesta = new Response(null, { status: 503 })
  }
  // Sin servidor, una subida no se puede encolar (un archivo no cabe en la cola): se dice en una
  // línea, con el código que permite ofrecer «hacerlo al volver» (alvolver.ts), en vez del
  // «Failed to fetch» del navegador o un «Error 500» del proxy.
  if (servidorCaido(respuesta.status, respuesta)) {
    marcarCache(true)
    throw new ErrorApi('Subir archivos necesita el servidor; inténtelo cuando vuelva la conexión.', { codigo: 'sin_servidor' }, 503)
  }
  if (respuesta.status === 401) {
    cerrarSesion()
    throw new Error('Sesión vencida')
  }
  if (!respuesta.ok) {
    const cuerpo = await respuesta.json().catch(() => null)
    const detalle = (cuerpo as { detail?: unknown } | null)?.detail
    // ErrorApi (es un Error): conserva el detalle estructurado, p. ej. el 409
    // `anula_firma` con sus consecuencias (vigencia.ts).
    throw new ErrorApi(
      typeof detalle === 'string'
        ? detalle
        : ((detalle as { mensaje?: string } | undefined)?.mensaje ?? erroresEnPalabras(detalle) ?? `Error ${respuesta.status}`),
      detalle,
      respuesta.status,
    )
  }
  return respuesta.json() as Promise<T>
}

// Los archivos de la entidad se piden SIEMPRE revalidando (Edison 2026-09-08:
// el visor mostraba la hora vieja de un oficio ya corregido). El servidor ya
// manda `Cache-Control: private, no-cache` (backend/app/api/archivos.py), y
// esto lo refuerza desde el cliente: `cache: 'no-cache'` obliga al navegador a
// preguntar con el ETag en vez de servir su copia. No es `no-store`: cuando el
// archivo no cambió, la respuesta es un 304 de unos bytes.
const SIN_CACHE: RequestInit = { cache: 'no-cache' }

/** Lo que se espera a un PDF antes de abrir la copia guardada (si la hay). */
const ESPERA_ARCHIVO_MS = 12_000

/**
 * El cuerpo de un archivo, por partes: dice cuánto va y, si la señal se corta, retoma desde lo recibido en vez de
 * empezar de cero (descargaReanudable.ts; red lenta, 2026-11-20). Con `etiqueta`, el marco muestra el avance
 * (componentes/AvanceDescarga.tsx); sin ella (la sincronización de fondo), solo retoma.
 */
function leerArchivo(ruta: string, respuesta: Response, etiqueta: string | null): Promise<Blob> {
  const seguidor = etiqueta ? seguirDescarga(etiqueta) : null
  return leerConReanudacion(respuesta, {
    // `no-store`: el tramo va directo al servidor, sin mezclarse con lo que el navegador tenga guardado.
    reanudar: (desde, validador, senal) =>
      fetch(ruta, {
        cache: 'no-store',
        signal: senal,
        headers: { ...(token() ? { Authorization: `Bearer ${token()}` } : {}), Range: `bytes=${desde}-`, 'If-Range': validador },
      }),
    alAvanzar: seguidor?.avance,
  }).finally(() => seguidor?.fin())
}

/**
 * Un archivo autenticado, con «lo último visto»: si sale bien se guarda (cachelecturas.ts, con
 * límite); si no hay servidor, contesta 5xx o tarda, se devuelve la copia de la última vez.
 *
 * Carpeta sincronizada (2026-10-18): si el archivo está en la carpeta que la persona sincronizó,
 * sin servidor se abre de ahí (sync/carpetaLocal.ts) y no se guarda otra vez en el navegador; solo
 * si el servidor tiene una versión más nueva que la de la carpeta, esa se guarda.
 */
async function archivoConRespaldo(ruta: string, guardar: boolean, etiqueta: string | null): Promise<{ blob: Blob; respuesta: Response | null }> {
  const desdeCopia = async (): Promise<{ blob: Blob; respuesta: null } | null> => {
    // Lo guardado en el navegador (solo lo que se guarda: una descarga no) y, si no, la carpeta.
    const g = guardar ? await cache.recuperarArchivo(ruta) : null
    const copia = g ? { blob: g.blob, momento: g.guardado_en } : await abrirDeCarpeta(ruta).then((c) => c && { blob: c.blob, momento: c.hecho_en })
    if (!copia) return null
    marcarCache(true, copia.momento)
    return { blob: copia.blob, respuesta: null }
  }
  const red = (async () => {
    let respuesta: Response
    try {
      respuesta = await fetch(ruta, { ...SIN_CACHE, headers: token() ? { Authorization: `Bearer ${token()}` } : {} })
    } catch {
      const copia = await desdeCopia()
      if (copia) return copia
      throw new ErrorApi('Sin conexión, y este archivo no se abrió antes en este equipo.', { codigo: 'sin_conexion' }, 503)
    }
    if (servidorCaido(respuesta.status, respuesta)) {
      const copia = await desdeCopia()
      if (copia) return copia
    }
    if (respuesta.status === 401) {
      cerrarSesion()
      throw new Error('Sesión vencida')
    }
    if (!respuesta.ok) throw new ErrorApi(`No se pudo obtener el archivo (${respuesta.status}).`, null, respuesta.status)
    const blob = await leerArchivo(ruta, respuesta, etiqueta)
    if (guardar) {
      const version = versionDeRespuesta(blob.size, respuesta.headers.get('last-modified'))
      void enLaCarpeta(ruta, version).then((ya) => (ya ? undefined : cache.guardarArchivo(ruta, blob)))
    }
    return { blob, respuesta }
  })()
  if (!guardar) return red
  red.catch(() => undefined)
  let plazo = 0
  const respaldo = new Promise<{ blob: Blob; respuesta: null }>((resolver) => {
    plazo = window.setTimeout(() => void desdeCopia().then((c) => c && resolver(c)), ESPERA_ARCHIVO_MS)
  })
  try {
    return await Promise.race([red, respaldo])
  } finally {
    window.clearTimeout(plazo)
  }
}

// Descarga el PDF autenticado y devuelve una URL local para el visor. Lo ya abierto se puede ver
// sin red (2026-10-13).
export async function apiPdf(ruta: string): Promise<string> {
  try {
    const { blob } = await archivoConRespaldo(ruta, true, 'Abriendo el PDF')
    return URL.createObjectURL(blob)
  } catch (e) {
    if (e instanceof ErrorApi && e.estado === 503) throw e
    throw new Error('No se pudo obtener el PDF.')
  }
}

/** Nombre de archivo de una cabecera Content-Disposition (RFC 5987 o simple). */
function nombreDeCabecera(cd: string | null): string {
  if (!cd) return ''
  const m = /filename\*=UTF-8''([^;]+)/i.exec(cd)
  if (m) {
    try {
      return decodeURIComponent(m[1])
    } catch {
      /* sigue con el simple */
    }
  }
  const s = /filename="?([^";]+)"?/i.exec(cd)
  return s ? s[1] : ''
}

/**
 * El archivo REAL del servidor: su contenido y su nombre oficial (el que
 * manda en Content-Disposition). Base de la descarga y de la copia.
 */
export async function traerArchivo(
  ruta: string,
  nombre = '',
): Promise<{ blob: Blob; nombre: string }> {
  // Las imágenes y archivos del chat se guardan para verlos sin red (2026-10-13); las descargas
  // de documentos, no: van a la carpeta de la persona y deben ser las del servidor.
  const guardar = ruta.startsWith('/api/chat/archivos/')
  const { blob, respuesta } = await archivoConRespaldo(ruta, guardar, 'Descargando')
  return {
    blob,
    nombre:
      nombre || nombreDeCabecera(respuesta?.headers.get('content-disposition') ?? null) || 'documento.pdf',
  }
}

/**
 * Descarga un archivo autenticado y lo guarda DONDE el usuario haya elegido
 * (descargas.ts): su carpeta recordada, un «Guardar como…», o la carpeta de
 * descargas del navegador. Todos los botones de descarga del sistema pasan por
 * aquí, así que la preferencia vale en la bandeja y dentro del documento sin
 * tener que repetir la lógica en cada pantalla.
 *
 * Cancelar el diálogo del sistema devuelve 'cancelado': no es un error y no
 * debe pintarse como tal.
 */
export async function descargarArchivo(
  ruta: string,
  nombre = '',
): Promise<Destino | 'cancelado'> {
  // El permiso de la carpeta, mientras dura el clic: con señal débil la descarga tarda más que él (2026-11-23).
  await prepararCarpeta()
  const archivo = await traerArchivo(ruta, nombre)
  try {
    return await guardarEn(archivo.blob, archivo.nombre)
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return 'cancelado'
    throw e
  }
}

/** Descarga un archivo que el servidor arma a partir de un cuerpo JSON (POST, como la descarga de contactos con
 *  alcance; 2026-10-27) y lo guarda donde la persona eligió, igual que `descargarArchivo`. */
export async function descargarConCuerpo(ruta: string, cuerpo: unknown, nombre: string): Promise<Destino | 'cancelado'> {
  const respuesta = await fetch(ruta, {
    method: 'POST', body: JSON.stringify(cuerpo),
    headers: { 'Content-Type': 'application/json', ...(token() ? { Authorization: `Bearer ${token()}` } : {}) },
  })
  if (!respuesta.ok) {
    let mensaje = `Error ${respuesta.status}`
    try { const d = await respuesta.json(); mensaje = typeof d.detail === 'string' ? d.detail : d.detail?.mensaje ?? mensaje } catch { /* sin cuerpo */ }
    throw new Error(mensaje)
  }
  const blob = await respuesta.blob()
  try {
    return await guardarEn(blob, nombre)
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return 'cancelado'
    throw e
  }
}

// Descarga el PDF del documento (añade .pdf si el nombre no lo trae).
export async function descargarPdf(
  ruta: string,
  nombre: string,
): Promise<Destino | 'cancelado'> {
  return descargarArchivo(ruta, nombre.endsWith('.pdf') ? nombre : `${nombre}.pdf`)
}

// Descarga un archivo autenticado como Blob, para escribirlo en el disco del
// dispositivo con la File System Access API (sincronización a carpeta local).
export async function descargarBlob(ruta: string): Promise<Blob> {
  // Sin esto, la sincronización a la carpeta local (y al USB) podía escribir
  // los bytes viejos del caché del navegador aunque el manifiesto ya dijera
  // que el archivo cambió.
  const respuesta = await fetch(ruta, {
    ...SIN_CACHE,
    headers: token() ? { Authorization: `Bearer ${token()}` } : {},
  })
  if (respuesta.status === 401) {
    cerrarSesion()
    throw new Error('Sesión vencida')
  }
  if (!respuesta.ok) throw new Error(`No se pudo descargar (${respuesta.status}).`)
  return leerArchivo(ruta, respuesta, null)
}

/** Descarga un archivo que NO es de la entidad (un .md generado, el .zip de la extensión) directo
 *  a la carpeta de descargas del navegador: no pasa por la carpeta recordada ni por «Guardar
 *  como» (2026-10-05; 2026-10-18 también la extensión, que Chrome descomprime desde Descargas).
 *  Devuelve el nombre con que se guardó. */
export async function descargarDirecto(ruta: string, nombreSugerido = ''): Promise<string> {
  const { blob, nombre } = await traerArchivo(ruta, nombreSugerido)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 2000)
  return nombre
}

/** Nombre histórico de `descargarDirecto` (los .md de la Semana). */
export const descargarTexto = descargarDirecto

