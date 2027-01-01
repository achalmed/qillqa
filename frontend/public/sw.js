/**
 * Service worker de Qillqa. Dos secciones independientes, cada una con su dueño:
 *
 *   1. CACHÉ Y MODO SIN CONEXIÓN: que el sistema ABRA siempre, con o sin servidor, y que una
 *      publicación nunca deje la aplicación en blanco.
 *   2. NOTIFICACIONES (push y notificationclick: las de la campana y las del chat).
 *   3. COMPARTIR DESDE OTRA APLICACIÓN (Web Share Target): al final del archivo.
 *
 * El build antepone `self.__QILLQA_PUBLICACION__` con la versión y la lista exacta de archivos
 * (vite.publicacion.ts): cada publicación produce un sw.js distinto y el navegador instala el
 * nuevo solo, que guarda la aplicación COMPLETA antes de tomar el control.
 */

/* ==========================================================================================
 * 1. CACHÉ Y MODO SIN CONEXIÓN
 *
 * Pedido de Edison (2026-09-05): «que los usuarios puedan continuar trabajando aunque el
 * servidor principal deje de estar disponible». Y el 2026-10-12, desde el celular, tras una
 * publicación: «no carga el sistema, no puedo acceder» — la aplicación se quedó en la pantalla
 * de inicio. La causa (docs/arquitectura.md §31): el `vite preview` contesta un archivo
 * inexistente de /assets/ con el index.html y un 200, y este worker lo guardaba como si fuera
 * el JS; como sirve /assets/ desde su caché primero, quedaba en blanco en cada apertura.
 *
 * Reglas, todas aprendidas de ese día:
 *
 *   · Al instalarse se guarda el NÚCLEO de la versión (`qillqa-app-<versión>`: la entrada, lo que
 *     ella importa sin esperar, su CSS, los íconos) con el index.html de ESA versión. Si algo del
 *     núcleo falla, la instalación falla y sigue la anterior: nunca se activa una versión que no abre.
 *   · Red lenta (2026-11-20, la secretaria en Lima «no puede ni descargar»): antes se guardaba la
 *     aplicación ENTERA al instalarse, con todas sus peticiones a la vez. Como los nombres llevan
 *     hash y un cambio pequeño renombra casi todo, cada publicación hacía bajar a cada equipo unos
 *     180 de los 226 archivos (4,7 MB), compitiendo con lo que la persona intentaba abrir. Ahora:
 *       - lo que ya está guardado de una versión anterior se copia sin red, como siempre;
 *       - lo que falta del núcleo se baja de a SIMULTANEAS_NUCLEO;
 *       - las páginas se guardan al usarse (asset()) y el resto se COMPLETA después, cuando la
 *         aplicación lo pide (src/sinconexion.ts, ya abierta y quieta), de a SIMULTANEAS_COMPLETAR
 *         y solo con red para eso (sin «ahorro de datos» ni 2G; redParaCopia(), la misma regla que
 *         la de la aplicación). Con señal débil, una página nunca usada no abre sin conexión:
 *         es el precio de no ahogar la red.
 *   · Un archivo de /assets/ solo se guarda si es lo que dice ser: nunca un HTML en lugar de un
 *     JS. Si no existe, 404 (la página recarga una vez y toma la versión nueva; src/arranque.ts).
 *   · La NAVEGACIÓN va a la red con un plazo (ESPERA_NAVEGACION_MS): si el servidor no contesta,
 *     contesta mal o tarda, se abre el index.html guardado. El index de la red jamás se guarda
 *     encima: nombraría archivos que esta versión no tiene.
 *   · Se conservan las dos últimas versiones y la última completa: una pestaña abierta antes de publicar sigue
 *     encontrando sus trozos.
 *   · La API (/api/) NO pasa por aquí: «lo último visto» lo guarda la aplicación en IndexedDB,
 *     separado por cuenta y borrado al cerrar sesión (src/cachelecturas.ts). Así este worker no
 *     guarda datos de nadie, ni tokens, ni nada de la mesa de partes pública.
 *   · Las ESCRITURAS no se interceptan: fallan y la aplicación decide qué encolar. Numerar,
 *     cambiar de estado o subir un archivo jamás ocurren sin servidor.
 * ======================================================================================== */

const PUBLICACION = self.__QILLQA_PUBLICACION__ || { version: 'desarrollo', entrada: '', archivos: [] }
/** Sin publicación inyectada el worker corre sobre el servidor de DESARROLLO, y ahí no debe
 * guardar nada (2026-11-28): su copia de un módulo que Vite ya reoptimizó deja la pantalla
 * pegada a algo que en el servidor no existe, y se ve «Esta pantalla no se pudo mostrar». Se
 * retira solo; el servidor de desarrollo además sirve en su lugar un worker de despedida. */
const DESARROLLO = PUBLICACION.version === 'desarrollo'
const PREFIJO_APP = 'qillqa-app-'
const CACHE_APP = PREFIJO_APP + PUBLICACION.version
const CACHE_OBS = 'qillqa-obs'
/** Versiones de la aplicación que se conservan (la actual y la anterior). */
const VERSIONES_CONSERVADAS = 2
/** Lo que se espera a la red al abrir antes de abrir con lo guardado. */
const ESPERA_NAVEGACION_MS = 4000
/** Lo que se guarda al instalarse. Un sw.js generado antes del 2026-11-20 no trae `nucleo`: todo. */
const NUCLEO = PUBLICACION.nucleo || PUBLICACION.archivos
/** Peticiones a la vez: al instalar el núcleo (hace falta para abrir) y al completar (de fondo). */
const SIMULTANEAS_NUCLEO = 4
const SIMULTANEAS_COMPLETAR = 3

/** Aplica `fn` a cada elemento con como mucho `simultaneas` a la vez; el primer error hace fallar el conjunto. */
async function enTandas(lista, simultaneas, fn) {
  let i = 0
  const obrero = async () => {
    while (i < lista.length) await fn(lista[i++])
  }
  await Promise.all(Array.from({ length: Math.min(simultaneas, lista.length) }, obrero))
}

/**
 * ¿Hay red para bajar lo que todavía no hace falta? No con «ahorro de datos» ni con 2G. Un «3g» sí (2026-12-25): Chrome lo
 * estima por la demora, y la del enlace de la entidad basta para que todo equipo remoto quede en «3g»; con la regla de
 * antes, esos equipos no completaban nunca la aplicación. La MISMA regla que `redParaCopia` de src/red.ts.
 */
function redParaCopia() {
  const c = self.navigator && self.navigator.connection
  if (!c) return true
  if (c.saveData) return false
  return !['slow-2g', '2g'].includes(c.effectiveType)
}

/** ¿La respuesta es de verdad el archivo pedido? (un 200 con HTML en lugar de un JS, no). */
function esValida(respuesta, ruta) {
  if (!respuesta || !respuesta.ok || respuesta.type === 'opaque') return false
  const tipo = (respuesta.headers.get('content-type') || '').toLowerCase()
  if (ruta === '/index.html' || ruta === '/') return tipo.includes('text/html')
  return !tipo.includes('text/html')
}

async function guardarVersion() {
  const cache = await caches.open(CACHE_APP)
  // 1. El index.html de esta versión (el build lo escribe antes que este sw.js) y comprobado: debe
  //    nombrar la entrada de esta versión, o sería el de otra publicación.
  const index = await fetch('/index.html', { cache: 'reload' })
  if (!esValida(index, '/index.html')) throw new Error('index.html no disponible')
  const html = await index.clone().text()
  if (PUBLICACION.entrada && !html.includes(PUBLICACION.entrada)) throw new Error('index.html de otra publicación')
  // 2. Lo que ya está guardado de una versión anterior, de TODA la publicación, se copia sin red: los
  //    de /assets/ llevan hash, así que el mismo nombre es el mismo archivo (las bibliotecas y las
  //    páginas ya usadas no se vuelven a bajar en cada publicación).
  const copiados = new Set()
  await Promise.all(
    PUBLICACION.archivos.map(async (ruta) => {
      if (!ruta.startsWith('/assets/')) return
      const previa = await caches.match(ruta)
      if (previa && esValida(previa, ruta)) {
        await cache.put(ruta, previa)
        copiados.add(ruta)
      }
    }),
  )
  // 3. Lo que falta del NÚCLEO, de la red y de a pocos. El resto, después (completar()).
  await enTandas(
    NUCLEO.filter((ruta) => !copiados.has(ruta)),
    SIMULTANEAS_NUCLEO,
    async (ruta) => {
      const inmutable = ruta.startsWith('/assets/')
      const respuesta = await fetch(ruta, { cache: inmutable ? 'default' : 'reload' })
      if (!esValida(respuesta, ruta)) {
        if (inmutable) throw new Error(`falta ${ruta}`)
        return // un ícono que falta no impide abrir el sistema
      }
      await cache.put(ruta, respuesta)
    },
  )
  // El index, al final: con él guardado, la versión abre.
  await cache.put('/index.html', index)
  await marcarSiCompleta(cache)
}

/**
 * LA ÚLTIMA VERSIÓN COMPLETA (2026-12-25). Una versión recién instalada solo tiene su núcleo. Si el servidor se va antes de
 * completarla, abrir con ella deja casi todas las pantallas sin su código, aunque la anterior esté entera en el equipo;
 * con varias publicaciones al día, pasaba a menudo. Cada versión se marca al tener TODO su código y, sin servidor, se abre
 * la última marcada, que se conserva hasta que haya otra.
 */
const COMPLETA = '/__completa'
async function marcarSiCompleta(cache) {
  const guardados = new Set((await cache.keys()).map((p) => new URL(p.url, self.location.origin).pathname))
  // Un ícono que falta no cuenta: ninguna pantalla deja de abrir por él.
  if (PUBLICACION.archivos.every((ruta) => !ruta.startsWith('/assets/') || guardados.has(ruta))) await cache.put(COMPLETA, new Response('sí'))
}
async function ultimaCompleta() {
  for (const v of (await caches.keys()).filter((k) => k.startsWith(PREFIJO_APP)).sort().reverse()) {
    if (await (await caches.open(v)).match(COMPLETA)) return v
  }
  return undefined
}

/**
 * Completa la versión con lo que no se guardó al instalarse, de fondo y de a poco. Se puede llamar
 * cuantas veces se quiera: salta lo que ya está, y si el navegador corta el worker a medias, la
 * próxima vez sigue donde quedó. Se detiene en cuanto la red deja de ser holgada.
 */
let completando = null
function completar() {
  if (PUBLICACION.version === 'desarrollo' || !redParaCopia()) return Promise.resolve()
  if (completando) return completando
  completando = (async () => {
    const cache = await caches.open(CACHE_APP)
    // Solo la versión ya instalada: si aún no tiene su index, el núcleo no terminó.
    if (!(await cache.match('/index.html'))) return
    const faltan = []
    for (const ruta of PUBLICACION.archivos) if (!(await cache.match(ruta))) faltan.push(ruta)
    await enTandas(faltan, SIMULTANEAS_COMPLETAR, async (ruta) => {
      if (!redParaCopia()) return
      const previa = await caches.match(ruta)
      if (previa && esValida(previa, ruta)) return cache.put(ruta, previa)
      try {
        const respuesta = await fetch(ruta)
        if (esValida(respuesta, ruta)) await cache.put(ruta, respuesta)
      } catch {
        /* sin red: la próxima vez */
      }
    })
    await marcarSiCompleta(cache)
  })().finally(() => {
    completando = null
  })
  return completando
}

async function cuantoFalta() {
  const cache = await caches.open(CACHE_APP)
  const guardados = new Set((await cache.keys()).map((p) => new URL(p.url).pathname))
  return { total: PUBLICACION.archivos.length, guardados: PUBLICACION.archivos.filter((r) => guardados.has(r)).length }
}

/** Se borra a sí mismo: borra lo guardado, se desregistra y recarga las pestañas que llevaba. */
async function retirarse() {
  const claves = await caches.keys()
  await Promise.all(claves.filter((k) => k.startsWith('qillqa-') || k.startsWith('sgdp-')).map((k) => caches.delete(k)))
  await self.registration.unregister()
  for (const cliente of await self.clients.matchAll({ type: 'window' })) cliente.navigate(cliente.url)
}

self.addEventListener('install', (evento) => {
  evento.waitUntil(
    (async () => {
      if (DESARROLLO) return self.skipWaiting()
      await guardarVersion()
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    (async () => {
      if (DESARROLLO) return retirarse()
      const claves = await caches.keys()
      const versiones = claves.filter((k) => k.startsWith(PREFIJO_APP)).sort().reverse()
      const conservar = new Set([CACHE_APP, ...versiones.filter((k) => k <= CACHE_APP).slice(0, VERSIONES_CONSERVADAS), await ultimaCompleta(), CACHE_OBS])
      await Promise.all(
        claves
          // Las de este worker: las versiones viejas y el caché anterior a 2026-10-13 (qillqa-v1-*,
          // que guardaba /api sin separar por cuenta). Otras cachés no son de esta sección.
          // y las del nombre viejo (sgdp-app-*, sgdp-v1-*, hasta el 2026-10-22).
          .filter((k) => (k.startsWith(PREFIJO_APP) || k.startsWith('qillqa-v1') || k.startsWith('sgdp-')) && !conservar.has(k))
          .map((k) => caches.delete(k)),
      )
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('message', (evento) => {
  // Compatibilidad: la aplicación lo manda al cerrar sesión. Desde 2026-10-13 este worker no
  // guarda /api; se borra el caché viejo por si quedó de antes.
  // Con el nombre viejo lo manda una pestaña abierta antes del 2026-10-22 (sgdp:limpiar-api, caché sgdp-v1-api).
  if (evento.data === 'qillqa:limpiar-api' || evento.data === 'sgdp:limpiar-api') {
    evento.waitUntil(Promise.all([caches.delete('qillqa-v1-api'), caches.delete('sgdp-v1-api')]))
  }
  // La aplicación, ya abierta y quieta, pide completar la versión (src/sinconexion.ts).
  if (evento.data === 'qillqa:completar') evento.waitUntil(completar())
  // Mi perfil pregunta cuánto de la aplicación está guardado; contesta por el puerto que trae el mensaje.
  if (evento.data === 'qillqa:cuanto-falta' && evento.ports[0]) evento.waitUntil(cuantoFalta().then((r) => evento.ports[0].postMessage(r)))
})

/** El index.html guardado: el de la última versión completa; si no hay ninguna, el de esta o el más reciente que haya. */
async function indexGuardado() {
  const completa = await ultimaCompleta()
  const entera = completa && (await (await caches.open(completa)).match('/index.html'))
  if (entera) return entera
  const propio = await (await caches.open(CACHE_APP)).match('/index.html')
  if (propio) return propio
  const versiones = (await caches.keys()).filter((k) => k.startsWith(PREFIJO_APP)).sort().reverse()
  for (const v of versiones) {
    const r = await (await caches.open(v)).match('/index.html')
    if (r) return r
  }
  return undefined
}

/** Navegación: la red con plazo; si no contesta, contesta mal o tarda, lo guardado. */
function navegar(peticion) {
  return new Promise((resolver) => {
    let resuelto = false
    const fin = (respuesta) => {
      if (resuelto) return
      resuelto = true
      resolver(respuesta)
    }
    // Pasado el plazo se abre lo guardado; sin nada guardado (primera visita) se sigue esperando.
    const plazo = setTimeout(async () => {
      const guardado = await indexGuardado()
      if (guardado) fin(guardado)
    }, ESPERA_NAVEGACION_MS)
    fetch(peticion)
      .then(async (respuesta) => {
        clearTimeout(plazo)
        if (respuesta.ok && (respuesta.headers.get('content-type') || '').includes('text/html')) return fin(respuesta)
        // 404/500 de un servidor a medio publicar o de un proxy sin aplicación: lo guardado y, si
        // no hay nada guardado, lo que dijo el servidor.
        fin((await indexGuardado()) || respuesta)
      })
      .catch(async () => {
        clearTimeout(plazo)
        fin((await indexGuardado()) || new Response('Sin conexión y sin copia guardada del sistema.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }))
      })
  })
}

/** /assets/: lo guardado (en cualquier versión conservada) y, si no, la red, validada. */
async function asset(peticion, ruta) {
  const guardada = await caches.match(ruta)
  if (guardada) return guardada
  try {
    const respuesta = await fetch(peticion)
    if (esValida(respuesta, ruta)) {
      const copia = respuesta.clone()
      caches.open(CACHE_APP).then((c) => c.put(ruta, copia))
      return respuesta
    }
  } catch {
    /* sin red: abajo */
  }
  // Nunca un HTML en lugar del JS: un 404 claro, que la aplicación sabe manejar (recarga una vez).
  return new Response('', { status: 404, statusText: 'No existe en esta versión' })
}

/** Lo demás estático (manifiesto, íconos, favicon): lo guardado al instante, refrescado detrás. */
async function estatico(peticion, ruta) {
  const guardada = await caches.match(ruta)
  const enRed = fetch(peticion)
    .then((respuesta) => {
      if (esValida(respuesta, ruta)) {
        const copia = respuesta.clone()
        caches.open(CACHE_APP).then((c) => c.put(ruta, copia))
      }
      return respuesta
    })
    .catch(() => guardada || new Response('', { status: 504 }))
  return guardada || enRed
}

self.addEventListener('fetch', (evento) => {
  if (DESARROLLO) return
  const peticion = evento.request
  if (peticion.method !== 'GET') return
  const url = new URL(peticion.url)
  if (url.origin !== self.location.origin) return

  // OBSERVATORIO (/api/observatorio/, desde Qhawana Q1; antes /obs/): la página de datos y su estado.
  // Va antes que la API y que la navegación porque su marco pide la página como una: sin red se
  // devolvería la aplicación DENTRO del marco. Red primero y, sin conexión, la última copia (una
  // sola, por ruta, sin ?v=).
  if (url.pathname.startsWith('/api/observatorio/') || url.pathname.startsWith('/obs/')) {
    evento.respondWith(
      caches.open(CACHE_OBS).then((cache) =>
        fetch(peticion)
          .then((respuesta) => {
            if (respuesta.ok) cache.put(url.pathname, respuesta.clone())
            return respuesta
          })
          .catch(async () => (await cache.match(url.pathname)) || new Response('Sin conexión.', { status: 503 })),
      ),
    )
    return
  }

  // API: la resuelve la aplicación («lo último visto», por cuenta, en IndexedDB). Incluye la mesa
  // de partes pública (/api/publico/), que jamás se guarda en el equipo.
  if (url.pathname.startsWith('/api/')) return
  // Edición simultánea (WebSocket; por si algún navegador lo pasara por aquí).
  if (url.pathname.startsWith('/colab')) return

  // NAVEGACIÓN: el router vive en el cliente («/documentos/148» no es un archivo); sin red se
  // devuelve el index guardado y el router resuelve la ruta en el navegador.
  if (peticion.mode === 'navigate') {
    evento.respondWith(navegar(peticion))
    return
  }

  if (url.pathname.startsWith('/assets/')) {
    evento.respondWith(asset(peticion, url.pathname))
    return
  }

  if (url.pathname === '/sw.js' || url.pathname === '/version.json') return
  evento.respondWith(estatico(peticion, url.pathname))
})

/* ==========================================================================================
 * 2. NOTIFICACIONES (push y notificationclick)
 * Sección del chat: va aquí, debajo, sin tocar la sección 1.
 * ======================================================================================== */

// Sección del chat (2026-10-13; servidor en backend/app/servicios/push.py, suscripción en
// src/componentes/chat/avisosPush.ts). El aviso llega cifrado y trae su propio aspecto: título,
// cuerpo, la ruta que abre, la etiqueta que lo agrupa (`chat-<canal>`: una conversación, un aviso
// que se renueva), la vibración propia de Qillqa, el ícono y la insignia. El SONIDO lo pone el
// sistema operativo (en Android, el canal de notificaciones de Chrome): la Web no puede elegirlo.
//
// Botones (2026-12-21): «Abrir» en todos y «Marcar visto» en los de la campana, que traen su firma (`visto`: {u, a, f}).
// Este worker no tiene la sesión: la firma vale solo para marcar leído ese aviso. Cuando un aviso renueva a otro de la
// misma cosa (la misma tarea, el mismo recibido) se lleva también las firmas anteriores: marcar visto el que se ve los
// marca todos, como en la campana. El iPhone no muestra botones: ahí se toca el aviso.

const VIBRACION_QILLQA = [90, 60, 90, 60, 220] // la misma de servicios/push.py, por si el aviso no la trae
const MAX_VISTOS = 20

/** Las firmas de «Marcar visto» de los avisos que este renueva y la suya, sin repetir. */
function juntarVistos(previos, propio) {
  const porAviso = new Map()
  for (const n of previos) for (const v of (n.data && n.data.vistos) || []) porAviso.set(v.a, v)
  if (propio && propio.a) porAviso.set(propio.a, propio)
  return [...porAviso.values()].slice(-MAX_VISTOS)
}

const botonesDe = (vistos) => [{ action: 'abrir', title: 'Abrir' }, ...(vistos.length ? [{ action: 'visto', title: 'Marcar visto' }] : [])]

/** Marca leídos en la campana esos avisos. → los que no llegaron al servidor (sin red, o caído). */
async function marcarVistos(vistos) {
  const llegaron = await Promise.all(
    vistos.map((v) =>
      fetch('/api/push/visto', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(v), keepalive: true })
        .then((r) => r.status < 500)
        .catch(() => false),
    ),
  )
  return vistos.filter((_, i) => !llegaron[i])
}

self.addEventListener('push', (evento) => {
  let d = {}
  try {
    d = evento.data ? evento.data.json() : {}
  } catch {
    d = { cuerpo: evento.data ? evento.data.text() : '' }
  }
  const tag = d.tag || 'qillqa'
  evento.waitUntil(
    (async () => {
      // Varios mensajes de la misma conversación: un solo aviso que cuenta cuántos van.
      const previos = await self.registration.getNotifications({ tag })
      const n = previos.reduce((m, x) => Math.max(m, (x.data && x.data.n) || 1), 0) + 1
      const vistos = juntarVistos(previos, d.visto)
      const titulo = (d.titulo || 'Qillqa') + (d.clase === 'chat' && n > 1 ? ` · ${n} mensajes` : '')
      await self.registration.showNotification(titulo, {
        body: d.cuerpo || '',
        icon: d.icono || '/notificaciones/icono-192.png',
        badge: d.insignia || '/notificaciones/insignia-96.png',
        tag,
        renotify: true,
        vibrate: d.vibrar || VIBRACION_QILLQA,
        timestamp: d.enviado_en ? Date.parse(d.enviado_en) : Date.now(),
        lang: 'es-PE',
        actions: botonesDe(vistos),
        data: { url: d.url || '/', clase: d.clase || 'aviso', n, vistos },
      })
      if (self.navigator && 'setAppBadge' in self.navigator) self.navigator.setAppBadge().catch(() => {})
      // Acuse de llegada al dispositivo (el segundo ✓ de quien escribió): sin sesión, con la firma del aviso.
      if (d.acuse) {
        await fetch('/api/push/recibido', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d.acuse) }).catch(() => {})
      }
    })(),
  )
})

self.addEventListener('notificationclick', (evento) => {
  evento.notification.close()
  if (evento.action === 'visto') {
    const { title, body, icon, badge, tag, lang, data } = evento.notification
    evento.waitUntil(
      (async () => {
        const faltan = await marcarVistos((data && data.vistos) || [])
        // Sin red no se dio por visto: el aviso vuelve a su sitio, sin sonar, para marcarlo después.
        if (faltan.length) {
          await self.registration.showNotification(title, { body, icon, badge, tag, lang, silent: true, actions: botonesDe(faltan), data: { ...data, vistos: faltan } })
          return
        }
        const quedan = await self.registration.getNotifications()
        if (!quedan.length && self.navigator && 'clearAppBadge' in self.navigator) self.navigator.clearAppBadge().catch(() => {})
      })(),
    )
    return
  }
  const url = new URL((evento.notification.data && evento.notification.data.url) || '/', self.location.origin).href
  evento.waitUntil(
    (async () => {
      if (self.navigator && 'clearAppBadge' in self.navigator) self.navigator.clearAppBadge().catch(() => {})
      const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const propia = ventanas.find((v) => new URL(v.url).origin === self.location.origin)
      if (propia) {
        // Qillqa ya está abierto: se trae al frente y la propia aplicación va a la conversación
        // (sin recargar: ContadorChat escucha `qillqa:abrir`).
        await propia.focus().catch(() => undefined)
        propia.postMessage({ tipo: 'qillqa:abrir', url })
        return
      }
      await self.clients.openWindow(url)
    })(),
  )
})

/* ==========================================================================================
 * 3. COMPARTIR DESDE OTRA APLICACIÓN (Web Share Target, 2026-12-16)
 *
 * Edison: que Qillqa salga en el menú «Compartir» del celular (Galería, WhatsApp, Telegram, Archivos). El
 * manifiesto declara `share_target`: Android ENVÍA un formulario multipart a POST /compartir (título, texto, url y
 * los archivos). No lo atiende el servidor: lo recibe este worker, lo guarda en IndexedDB tal cual llegó (los
 * archivos enteros, sin achicar) y redirige a GET /compartir?envio=<id>, donde la página «¿A dónde va?»
 * (src/paginas/Compartir.tsx, src/compartir.ts) lo lee y lo entrega al módulo que la persona elige.
 *
 *   · Va en su propio `fetch`: la sección 1 deja pasar todo lo que no es GET, y aquí solo se toma ESTE POST.
 *   · Lo guardado vive en el equipo hasta que se entrega o se descarta; lo que pase de VIDA_COMPARTIDO_MS se borra
 *     en el próximo envío (nadie lo va a usar y ocupa el disco del celular).
 *   · Sin worker (servidor de desarrollo, o un POST que llega antes de instalarse) el servidor contesta con la misma
 *     página y `?error=sin-worker` (vite.config.ts, compartirSinWorker): nunca un 404 en blanco.
 * ======================================================================================== */

const BASE_COMPARTIDO = 'qillqa-compartido'
const ALMACEN_COMPARTIDO = 'envios'
const VIDA_COMPARTIDO_MS = 7 * 24 * 60 * 60 * 1000

function abrirCompartido() {
  return new Promise((resolver, rechazar) => {
    const pedido = indexedDB.open(BASE_COMPARTIDO, 1)
    pedido.onupgradeneeded = () => pedido.result.createObjectStore(ALMACEN_COMPARTIDO, { keyPath: 'id' })
    pedido.onsuccess = () => resolver(pedido.result)
    pedido.onerror = () => rechazar(pedido.error)
  })
}

const textoDe = (v) => (typeof v === 'string' ? v.trim() : '')

async function guardarCompartido(datos) {
  const archivos = datos.getAll('archivos').filter((a) => a && typeof a === 'object' && a.size > 0)
  const id = self.crypto && self.crypto.randomUUID ? self.crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2)
  const envio = {
    id,
    recibido: Date.now(),
    titulo: textoDe(datos.get('titulo')),
    texto: textoDe(datos.get('texto')),
    url: textoDe(datos.get('url')),
    archivos: archivos.map((a) => ({ nombre: a.name || 'archivo', tipo: a.type || '', tamano: a.size, contenido: a })),
  }
  const base = await abrirCompartido()
  try {
    await new Promise((resolver, rechazar) => {
      const tx = base.transaction(ALMACEN_COMPARTIDO, 'readwrite')
      const almacen = tx.objectStore(ALMACEN_COMPARTIDO)
      const limite = Date.now() - VIDA_COMPARTIDO_MS
      almacen.openCursor().onsuccess = (e) => {
        const cursor = e.target.result
        if (!cursor) return
        if (cursor.value.recibido < limite) cursor.delete()
        cursor.continue()
      }
      almacen.put(envio)
      tx.oncomplete = () => resolver()
      tx.onerror = () => rechazar(tx.error)
      tx.onabort = () => rechazar(tx.error)
    })
  } finally {
    base.close()
  }
  return id
}

self.addEventListener('fetch', (evento) => {
  const peticion = evento.request
  if (peticion.method !== 'POST') return
  const url = new URL(peticion.url)
  if (url.origin !== self.location.origin || url.pathname !== '/compartir') return
  evento.respondWith(
    (async () => {
      let destino
      try {
        destino = '/compartir?envio=' + encodeURIComponent(await guardarCompartido(await peticion.formData()))
      } catch {
        destino = '/compartir?error=guardar'
      }
      return Response.redirect(new URL(destino, self.location.origin).href, 303)
    })(),
  )
})
