/**
 * UN DOCUMENTO DEL HISTORIAL DE TRATO, A LA VISTA (2026-12-13). Edison: «cuando haga clic, que me abra el visualizador
 * del PDF que ya tenemos, y a la derecha sus demás archivos, como adjuntos y cargos». Es el visor completo de siempre
 * (`VisorAvanzado`) con la lista de archivos del documento: el firmado primero si lo hay, el que compone el sistema,
 * sus cargos y sus adjuntos. Para trabajarlo, «Abrir en Gestión documental» sigue en la fila del historial.
 */
import { useEffect, useState } from 'react'
import { api, apiPdf, descargarArchivo } from '../../api'
import VisorAvanzado from '../VisorAvanzado'
import type { ArchivoVisor } from '../PanelArchivosVisor'

interface Adjunto { id: number; nombre: string; categoria: string; etiqueta: string }

const SE_VE = /\.(pdf|png|jpe?g|webp|gif)$/i
const GRUPO: Record<string, string> = { firmado: 'Firmado', recepcion: 'Cargos de recepción', recepcion_copia: 'Cargos de las copias', respuesta: 'Respuesta', referencia: 'Referencia' }
const ORDEN = ['Firmado', 'Documento', 'Cargos de recepción', 'Cargos de las copias', 'Respuesta', 'Referencia', 'Adjuntos']

/** La lista de archivos de un documento para el visor: el firmado primero, luego el del sistema y lo demás (pura). */
export function archivosDeDocumento(id: number, titulo: string, adjuntos: readonly Adjunto[],
  obtener: (ruta: string) => Promise<string>, descargar: (ruta: string, nombre: string) => void): ArchivoVisor[] {
  const base = `/api/documentos/${id}`
  const lista: ArchivoVisor[] = [{
    clave: 'doc', nombre: `${titulo}.pdf`, grupo: 'Documento', detalle: 'PDF que compone el sistema',
    obtener: () => obtener(`${base}/pdf`), descargar: () => descargar(`${base}/pdf`, `${titulo}.pdf`),
  }]
  for (const a of adjuntos) {
    if (!SE_VE.test(a.nombre)) continue
    const ruta = `${base}/adjuntos/${a.id}`
    lista.push({
      clave: `a:${a.id}`, nombre: a.nombre, grupo: GRUPO[a.categoria] ?? 'Adjuntos', detalle: a.etiqueta && a.etiqueta !== a.nombre ? a.etiqueta : undefined,
      obtener: () => obtener(ruta), descargar: () => descargar(ruta, a.nombre),
    })
  }
  const peso = (g: string) => { const i = ORDEN.indexOf(g); return i < 0 ? ORDEN.length : i }
  return lista.map((x, i) => ({ x, i })).sort((p, q) => peso(p.x.grupo) - peso(q.x.grupo) || p.i - q.i).map((p) => p.x)
}

export default function VistazoDocumento({ id, titulo, alCerrar, alFallar }: {
  /** El documento a mostrar; `null` = cerrado. */
  id: number | null; titulo: string; alCerrar: () => void
  /** Si no hay PDF que mostrar (p. ej. un borrador sin compilar): quien llama decide (abrirlo en su módulo). */
  alFallar: () => void
}) {
  const [visto, setVisto] = useState<{ id: number; url: string; nombre: string; clave: string; archivos: ArchivoVisor[] } | null>(null)
  useEffect(() => {
    if (id === null) { setVisto(null); return }
    let vivo = true
    const urls: string[] = []
    const obtener = async (ruta: string) => { const u = await apiPdf(ruta); urls.push(u); return u }
    void (async () => {
      try {
        const adjuntos = await api<Adjunto[]>(`/api/documentos/${id}/adjuntos`).catch(() => [] as Adjunto[])
        const archivos = archivosDeDocumento(id, titulo, adjuntos, obtener, (r, n) => void descargarArchivo(r, n).catch(() => undefined))
        // Abre con lo que salió de verdad: el firmado si lo hay; si no, el que compone el sistema.
        let primero = archivos[0]
        let url: string
        try { url = await primero.obtener() } catch (e) {
          const otro = archivos.find((a) => a.clave === 'doc')
          if (!otro || otro === primero) throw e
          primero = otro
          url = await otro.obtener()
        }
        if (vivo) setVisto({ id, url, nombre: primero.nombre, clave: primero.clave, archivos })
      } catch {
        if (vivo) alFallar()
      }
    })()
    return () => { vivo = false; urls.forEach((u) => URL.revokeObjectURL(u)) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])
  if (id === null || !visto || visto.id !== id) return null
  return <VisorAvanzado url={visto.url} nombre={visto.nombre} abierto alCerrar={alCerrar} archivos={visto.archivos} claveInicial={visto.clave}
    alDescargar={visto.archivos.find((a) => a.clave === visto.clave)?.descargar} />
}
