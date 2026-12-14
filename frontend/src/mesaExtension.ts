// Puente con la extensión de Qillqa (extension/, 2026-10-08, Edison: «que la ventana de apoyo
// aparezca sola en la página de la mesa de partes»). Una página no puede dibujar dentro de la
// página de otra entidad; la extensión sí. Al pulsar «Abrir mesa de partes», Qillqa abre la
// mesa y le pasa a la extensión los datos del documento (window.postMessage → su script en
// esta página); la extensión muestra el panel dentro de la mesa. Sin extensión, solo se abre
// la mesa y se avisa cómo instalarla.
import { api } from './api'

/** La extensión marca la página de Qillqa con su versión en data-qillqa-extension al cargar; la instalada antes del
 * 2026-10-22, con data-sgdp-extension (se deja de leer en la fase 7). null si no hay extensión. */
const marca = (d: Document): string | null => d.documentElement.dataset.qillqaExtension || d.documentElement.dataset.sgdpExtension || null

/** La ventana de afuera cuando esta página va dentro de un panel de la vista dividida (mismo sitio); si no, null. */
function ventanaDeAfuera(): Window | null {
  try {
    return window.top && window.top !== window.self && window.top.location.origin === location.origin ? window.top : null
  } catch {
    return null
  }
}

// La extensión solo marca y escucha la ventana de AFUERA (no entra a los marcos): dentro de un panel de la vista
// dividida se la daba por no instalada y la mesa se abría sin el documento (2026-12-13, Edison: «no está funcionando la
// extensión»). Un panel mira la marca de afuera y le pide a esa ventana que hable con la extensión.
export const versionInstalada = (): string | null => {
  const propia = marca(document)
  if (propia) return propia
  const afuera = ventanaDeAfuera()
  try {
    return afuera ? marca(afuera.document) : null
  } catch {
    return null
  }
}

const PEDIDO = 'qillqa:mesa-extension'
// Toda ventana de Qillqa atiende el pedido de sus paneles: el mensaje a la extensión tiene que salir de la propia
// ventana que ella escucha (la extensión descarta lo que viene de otro marco).
window.addEventListener(PEDIDO, (e) => {
  const datos = (e as CustomEvent).detail
  if (datos && datos.qillqa === 'mesa') window.postMessage(datos, location.origin)
})

export const extensionInstalada = (): boolean => versionInstalada() !== null

/** Abre la mesa de partes (desde un clic) y, si hay extensión, le pasa el documento. */
export async function abrirMesaDePartes(documentoId: number, url: string): Promise<'extension' | 'sin-extension'> {
  // Primero la pestaña, dentro del clic (si no, el navegador la bloquea).
  const pestana = window.open(url, '_blank')
  if (pestana) pestana.opener = null
  if (!extensionInstalada()) return 'sin-extension'
  const paquete = await api(`/api/mesa/documentos/${documentoId}`)
  const datos = { qillqa: 'mesa', url, paquete, token: localStorage.getItem('qillqa_token') ?? '', api: location.origin }
  const afuera = marca(document) ? null : ventanaDeAfuera()
  if (afuera) afuera.dispatchEvent(new CustomEvent(PEDIDO, { detail: datos }))
  else window.postMessage(datos, location.origin)
  return 'extension'
}

// --- La versión y su descarga, siempre a mano (2026-10-28, Edison: «siempre debería estar presente para descargar y
// actualizar en cualquier momento»). La vigente la dice el manifiesto en la API; la instalada, la marca de arriba.

/** ¿`a` es más nueva que `b`? Por números («1.10.0» > «1.9.2»). */
export function esMasNueva(a: string, b: string): boolean {
  const pa = a.split('.').map((x) => parseInt(x, 10) || 0)
  const pb = b.split('.').map((x) => parseInt(x, 10) || 0)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0)
  }
  return false
}

let vigente: Promise<string> | null = null
/** La versión vigente (`GET /api/mesa/extension`), pedida una vez por carga de la página. */
export function versionVigente(): Promise<string> {
  vigente ??= api<{ version: string }>('/api/mesa/extension')
    .then((r) => r.version)
    .catch(() => {
      vigente = null
      return ''
    })
  return vigente
}

/** En el celular no se instalan extensiones de escritorio: la opción se explica, no se descarga. */
export const esCelular = (): boolean => /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)

const EVENTO = 'qillqa:extension'
/** Abre la ventana de la extensión desde cualquier menú (la monta una sola vez el Marco). */
export const abrirExtension = (descargar = false) =>
  window.dispatchEvent(new CustomEvent<boolean>(EVENTO, { detail: descargar }))
export function alAbrirExtension(fn: (descargar: boolean) => void): () => void {
  const oir = (e: Event) => fn((e as CustomEvent<boolean>).detail)
  window.addEventListener(EVENTO, oir)
  return () => window.removeEventListener(EVENTO, oir)
}
