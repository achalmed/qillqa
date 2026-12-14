/**
 * EL HISTORIAL DE UN PANEL de la vista dividida (2026-12-11; src/division.ts, componentes/MarcoDividido.tsx).
 *
 * Edison, con tres paneles: «cuando hago clic en abrir al lado, no abre, o abre en el segundo o tercer intento, o
 * está abriendo y luego regresa a la situación anterior, o abre otro a veces». Reproducido: el documento abría en el
 * otro panel y a los 200 ms ese panel volvía a lo que tenía.
 *
 * La causa: cada panel es un `iframe`, y todos los de una pestaña comparten UN historial. `history.back()` dentro de
 * un panel no deshace lo último de ESE panel: deshace lo último que empujó cualquiera. El menú de la bandeja apilaba
 * su entrada (`atras.ts`) y al cerrarse la sacaba con un `back()`; entre medio, «Abrir al lado» ya había hecho navegar
 * al otro panel, y el retroceso se llevaba esa navegación. Lo mismo le pasa a la flecha «Atrás» de una pantalla y al
 * visor rápido: retroceden en el panel que navegó por último, no en el suyo.
 *
 * Por eso, dentro de un panel, el historial se lleva APARTE: una pila propia con cada dirección y su estado. Volver
 * (`back`, `go(-1)`) ya no recorre el historial compartido: vuelve a poner la entrada anterior de la pila (se empuja
 * otra vez, con su mismo estado) y avisa con un `popstate`, que es lo que el enrutador y cada pantalla ya escuchan.
 * Para quien está adentro es un retroceso de verdad (misma dirección, mismo estado, mismo `idx`); para los demás
 * paneles, no pasó nada. En el primer paso de la pila, volver no hace nada: la flecha «Atrás» de una pantalla lo sabe
 * por el `idx` del enrutador, que aquí arranca en 0, y va a su ruta de arriba.
 *
 * Fuera de un panel nada de esto corre. Lo puro (la pila) se prueba en pruebas/historialPanel.test.ts.
 */
import { enPanel } from './division.ts'

export interface Entrada {
  /** Ruta, consulta y fragmento. */
  url: string
  /** El `history.state` con que se empujó (del enrutador: `usr`, `key`, `idx`). */
  estado: unknown
}

export interface Pila {
  entradas: Entrada[]
  /** Dónde se está. */
  i: number
}

/** Lo que se recuerda de un panel: de sobra para una sesión de trabajo. */
export const TOPE = 200

export const nueva = (e: Entrada): Pila => ({ entradas: [e], i: 0 })

/** Se navegó a otra pantalla: lo que había adelante se pierde, como en cualquier historial. */
export function empujada(p: Pila, e: Entrada): Pila {
  const entradas = [...p.entradas.slice(0, p.i + 1), e]
  const sobra = Math.max(0, entradas.length - TOPE)
  return { entradas: entradas.slice(sobra), i: entradas.length - 1 - sobra }
}

/** La pantalla en la que se está cambió su dirección o su estado, sin apilar otra. */
export const reemplazada = (p: Pila, e: Entrada): Pila => ({ ...p, entradas: p.entradas.map((x, k) => (k === p.i ? e : x)) })

/** Moverse `delta` pasos: a dónde se llega, o `null` si no hay tanto que recorrer (o `delta` es 0). */
export function desplazada(p: Pila, delta: number): { pila: Pila; destino: Entrada } | null {
  const j = p.i + Math.trunc(delta)
  if (!delta || j === p.i || j < 0 || j >= p.entradas.length) return null
  return { pila: { ...p, i: j }, destino: p.entradas[j] }
}

const huella = (e: Entrada | undefined): string | null => {
  if (!e) return null
  try { return `${e.url}\n${JSON.stringify(e.estado ?? null)}` } catch { return e.url }
}

/** El NAVEGADOR movió este panel (su flecha de atrás o adelante): la pila lo sigue, o toma nota de dónde quedó. */
export function llegada(p: Pila, e: Entrada): Pila {
  const h = huella(e)
  if (huella(p.entradas[p.i - 1]) === h) return { ...p, i: p.i - 1 }
  if (huella(p.entradas[p.i + 1]) === h) return { ...p, i: p.i + 1 }
  return reemplazada(p, e)
}

/** El estado con que nace la pila: lo del enrutador, con `idx` 0 y sin las marcas de un diálogo o un visor de antes. */
export function estadoInicial(crudo: unknown): { usr: unknown; key: string; idx: 0 } {
  const s = (crudo && typeof crudo === 'object' ? crudo : {}) as { usr?: unknown; key?: unknown }
  return { usr: s.usr ?? null, key: typeof s.key === 'string' ? s.key : 'default', idx: 0 }
}

let iniciado = false

/** Se llama una vez al arrancar (main.tsx), antes de montar el enrutador. Fuera de un panel no hace nada. */
export function iniciarHistorialDePanel(): void {
  if (iniciado || typeof window === 'undefined' || !enPanel()) return
  iniciado = true
  const h = window.history
  const empujar = h.pushState.bind(h)
  const reemplazar = h.replaceState.bind(h)
  const aqui = (): Entrada => ({ url: window.location.pathname + window.location.search + window.location.hash, estado: h.state })

  // Al recargar la ventana el navegador le devuelve a cada iframe su estado de antes: se limpia para empezar de cero.
  reemplazar(estadoInicial(h.state), '')
  let pila = nueva(aqui())
  // Los `popstate` que se avisan desde aquí no son un movimiento del navegador.
  let propios = 0

  h.pushState = function (estado: unknown, sinUso: string, url?: string | URL | null) {
    empujar(estado, sinUso, url)
    pila = empujada(pila, aqui())
  }
  h.replaceState = function (estado: unknown, sinUso: string, url?: string | URL | null) {
    reemplazar(estado, sinUso, url)
    pila = reemplazada(pila, aqui())
  }

  const mover = (delta: number) => {
    const r = desplazada(pila, delta)
    if (!r) return
    // La pila se mueve ya (dos `back()` seguidos son dos pasos); la pantalla, enseguida, como en el navegador.
    pila = r.pila
    window.setTimeout(() => {
      empujar(r.destino.estado, '', r.destino.url)
      propios += 1
      try {
        window.dispatchEvent(new PopStateEvent('popstate', { state: h.state }))
      } finally {
        propios -= 1
      }
    }, 0)
  }
  h.back = () => mover(-1)
  h.forward = () => mover(1)
  const ir = h.go.bind(h)
  h.go = (delta?: number) => { if (delta) mover(delta); else ir(0) }

  // Antes que nadie: cuando el enrutador lea la dirección, la pila ya sabe dónde quedó.
  window.addEventListener('popstate', () => { if (!propios) pila = llegada(pila, aqui()) }, true)
}
