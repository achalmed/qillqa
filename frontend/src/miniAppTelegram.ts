/**
 * LA MINI APP DE TELEGRAM (2026-12-09, `docs/plataforma/propuesta-mini-app-telegram.md`).
 *
 * Qillqa se abre DENTRO de Telegram sin que nadie escriba una contraseña: Telegram entrega su `initData` firmado y
 * la API lo canjea por la sesión de siempre (`POST /api/auth/telegram`). Para quien lo usa no es «entrar al
 * sistema», es seguir leyendo el mensaje.
 *
 * Se detecta por el FRAGMENTO con que Telegram abre la Mini App (`#tgWebAppData=…`), no por el script de Telegram:
 * así la web normal no carga nada de telegram.org y el canje no espera a un recurso externo. El script se trae
 * después, solo aquí dentro, para lo que sí hace falta (el botón Atrás de Telegram, ocupar toda la altura).
 *
 * El botón Atrás de Telegram se traduce a `history.back()`: `atras.ts` ya convierte eso en «cierra primero el
 * diálogo abierto», así que no hay que tocarlo ni enseñarle qué es Telegram.
 *
 * Lo puro se prueba en `pruebas/miniAppTelegram.test.ts`.
 */

/** El `initData` que viaja en el fragmento, o '' si ese fragmento no es de Telegram (pura). */
export function initDataDeHash(hash: string): string {
  const crudo = (hash || '').replace(/^#/, '')
  if (!crudo.includes('tgWebAppData=')) return ''
  // URLSearchParams lo decodifica UNA vez y queda la cadena de consulta que el servidor espera tal cual
  // (`user` sigue codificado dentro, como lo firmó Telegram: decodificarlo de más rompería la firma).
  return new URLSearchParams(crudo).get('tgWebAppData') ?? ''
}

const MARCA_WEBVIEW = 'qillqa_en_telegram'

/**
 * ¿Esta pantalla está dentro de Telegram? Lo dice el fragmento al abrir, y se recuerda mientras viva ese WebView
 * (`sessionStorage`): el fragmento se quita al entrar, y si la persona recarga la página desde el menú de Telegram
 * tiene que seguir sin service worker y con su botón Atrás.
 */
export function enTelegram(): boolean {
  try {
    if (initDataDeHash(window.location.hash) !== '') {
      sessionStorage.setItem(MARCA_WEBVIEW, '1')
      return true
    }
    return sessionStorage.getItem(MARCA_WEBVIEW) === '1'
  } catch {
    return initDataDeHash(window.location.hash) !== ''
  }
}

/**
 * ¿Hay una pantalla o un diálogo de Qillqa DETRÁS de esta? (pura). Solo entonces se muestra el botón Atrás de
 * Telegram; en la primera pantalla, la que abrió el enlace, se deja el de Telegram, que cierra y vuelve al chat.
 * `indice` es el de la Navigation API; donde falta (WebView de iOS anterior a 26.2) se lee el estado del historial:
 * el router numera sus entradas (`idx`) y `atras.ts` marca las de sus diálogos (`qillqaAbierto`).
 */
export function hayAdondeVolver(indice: number | undefined, estado: Record<string, unknown> | null): boolean {
  if (typeof indice === 'number') return indice > 0
  const e = estado ?? {}
  return (typeof e.idx === 'number' && e.idx > 0) || 'qillqaAbierto' in e
}

/** La ruta a la que lleva la entidad que pedía el enlace: `/ir?a=…` ya es la página que lo resuelve (pura). */
export function rutaDeEntidad(entidad: string): string {
  return entidad ? `/ir?a=${encodeURIComponent(entidad)}` : '/'
}

interface Respuesta {
  token: string
  entidad?: string
  usuario: { nombre: string; cuenta?: string; rol: string; debe_completar_datos?: boolean; generador_prompts?: boolean }
}

/** Guarda la sesión como la guarda el ingreso de siempre (`paginas/Login.tsx`), para que la web no note la diferencia. */
function guardar(datos: Respuesta): void {
  localStorage.setItem('qillqa_token', datos.token)
  localStorage.setItem('qillqa_usuario', datos.usuario.cuenta ?? '')
  localStorage.setItem('qillqa_nombre', datos.usuario.nombre)
  localStorage.setItem('qillqa_rol', datos.usuario.rol)
  localStorage.setItem('qillqa_generador_prompts', datos.usuario.generador_prompts ? 'si' : 'no')
  localStorage.setItem('qillqa_pasos_ingreso', '1')
  localStorage.removeItem('qillqa_clave_temporal')
  if (datos.usuario.debe_completar_datos) localStorage.setItem('qillqa_datos_pendientes', 'si')
  else localStorage.removeItem('qillqa_datos_pendientes')
}

/**
 * Canjea el `initData` por la sesión y devuelve a dónde ir, o null si no se pudo (y entonces la pantalla sigue su
 * camino de siempre: el ingreso). No lanza: dentro de Telegram no hay dónde ver un error de arranque.
 */
export async function ingresar(): Promise<string | null> {
  const initData = initDataDeHash(window.location.hash)
  if (!initData) return null
  try {
    const r = await fetch('/api/auth/telegram', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ init_data: initData }),
    })
    if (!r.ok) {
      // 403: esta cuenta de Telegram no está vinculada, o su clave es temporal y toca el navegador. El detalle lo
      // escribió el servidor en palabras; se guarda para que el ingreso lo muestre en vez de pedir una contraseña.
      const cuerpo = (await r.json().catch(() => null)) as { detail?: string } | null
      // Con una sesión ya guardada (la página se recargó y el `initData` del fragmento es el de antes) no hay nada
      // que explicar: se sigue con ella.
      if (cuerpo?.detail && !localStorage.getItem('qillqa_token')) sessionStorage.setItem('qillqa_telegram_motivo', cuerpo.detail)
      return null
    }
    const datos = (await r.json()) as Respuesta
    guardar(datos)
    return rutaDeEntidad(datos.entidad ?? '')
  } catch {
    return null   // sin red o la laptop apagada: el aviso lo da el vigía de index.html
  }
}

/** El motivo por el que no se pudo entrar desde Telegram, una sola vez (lo muestra el ingreso). */
export function motivoGuardado(): string {
  const motivo = sessionStorage.getItem('qillqa_telegram_motivo') ?? ''
  if (motivo) sessionStorage.removeItem('qillqa_telegram_motivo')
  // Dentro de Telegram nadie escribe una contraseña: si se llega al ingreso sin otro motivo, la sesión (dos horas)
  // terminó, y Telegram solo entrega una identidad nueva al volver a abrir.
  return motivo || (enTelegram() ? 'La sesión terminó. Cierre esta ventana y vuelva a abrir Qillqa desde Telegram.' : '')
}

/** Lo más que el arranque espera al script de Telegram antes de pintar sin él. */
const ESPERA_SDK_MS = 3000

type WebApp = {
  ready?: () => void
  expand?: () => void
  onEvent?: (evento: string, fn: () => void) => void
  BackButton?: { show?: () => void; hide?: () => void }
}

/** Conecta el WebView ya cargado: pantalla lista, toda la altura y el botón Atrás al historial de Qillqa. */
function conectar(wa: WebApp): void {
  wa.ready?.()
  wa.expand?.()
  wa.onEvent?.('backButtonClicked', () => window.history.back())
  const alDia = () => {
    const nav = (window as unknown as { navigation?: { currentEntry?: { index: number } | null } }).navigation
    const estado = window.history.state as Record<string, unknown> | null
    if (hayAdondeVolver(nav?.currentEntry?.index, estado)) wa.BackButton?.show?.()
    else wa.BackButton?.hide?.()
  }
  alDia()
  window.addEventListener('popstate', alDia)
  // El router y `atras.ts` apilan y reemplazan entradas sin que el navegador avise (`popstate` solo llega al
  // retroceder): se envuelven las dos órdenes del historial, solo aquí dentro, para enterarse en todos los WebView.
  for (const orden of ['pushState', 'replaceState'] as const) {
    const original = window.history[orden].bind(window.history)
    window.history[orden] = (...args: Parameters<History['pushState']>) => {
      original(...args)
      queueMicrotask(alDia)
    }
  }
}

/**
 * Prepara el WebView: trae el script de Telegram y lo conecta. Resuelve cuando el script ya se ejecutó (o falló, o
 * tardó demasiado), y el arranque NO quita el fragmento antes: el script lee de ahí la versión del cliente y, si
 * llega cuando ya no está, se cree un Telegram antiguo y deja la Mini App sin botón Atrás (visto en el ensayo del
 * 2026-12-09). Nada de esto es imprescindible para ver Qillqa, así que ningún fallo detiene el arranque.
 */
export function prepararWebView(): Promise<void> {
  return new Promise((listo) => {
    const plazo = window.setTimeout(listo, ESPERA_SDK_MS)
    const fin = () => {
      window.clearTimeout(plazo)
      listo()
    }
    const guion = document.createElement('script')
    guion.src = 'https://telegram.org/js/telegram-web-app.js'
    guion.async = true
    guion.onerror = fin
    guion.onload = () => {
      try {
        const wa = (window as unknown as { Telegram?: { WebApp?: WebApp } }).Telegram?.WebApp
        if (wa) conectar(wa)
      } catch {
        /* un cliente de Telegram muy viejo: se ve Qillqa igual, sin su botón Atrás */
      }
      fin()
    }
    document.head.appendChild(guion)
  })
}
