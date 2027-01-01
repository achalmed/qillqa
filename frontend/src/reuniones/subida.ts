/**
 * SUBIR UN AUDIO YA GRABADO (2026-12-24): el archivo va entero en el cuerpo, a `POST /api/reuniones/{clave}/archivo`. La clave
 * la inventa este equipo, así que repetir el envío no crea dos reuniones (el servidor contesta 409). Usa XMLHttpRequest
 * porque `fetch` no dice cuánto va de lo que sube, y un audio de una hora tarda.
 */
export interface DatosSubida { titulo: string; inicio_en: string; confirmado: boolean }

export function subirAudio(clave: string, archivo: File, datos: DatosSubida, alAvanzar: (fraccion: number) => void, senal?: AbortSignal): Promise<void> {
  const consulta = new URLSearchParams({ nombre: archivo.name, titulo: datos.titulo, inicio_en: datos.inicio_en, confirmado: String(datos.confirmado) })
  return new Promise((listo, fallo) => {
    const x = new XMLHttpRequest()
    x.open('POST', `/api/reuniones/${clave}/archivo?${consulta}`)
    x.setRequestHeader('Authorization', `Bearer ${localStorage.getItem('qillqa_token') ?? ''}`)
    x.setRequestHeader('Content-Type', 'application/octet-stream')
    x.upload.onprogress = (e) => { if (e.lengthComputable) alAvanzar(e.loaded / e.total) }
    x.onerror = () => fallo(new Error('Se cortó la conexión mientras subía. Vuelva a intentarlo.'))
    x.onabort = () => fallo(new DOMException('Cancelado', 'AbortError'))
    x.onload = () => {
      if (x.status >= 200 && x.status < 300) return listo()
      let detalle = ''
      try { detalle = (JSON.parse(x.responseText) as { detail?: unknown }).detail as string } catch { /* un error del proxy, sin cuerpo */ }
      if (x.status === 401) return fallo(new Error('La sesión venció. Ingrese de nuevo y vuelva a subirlo.'))
      fallo(new Error(typeof detalle === 'string' && detalle ? detalle : x.status >= 500 ? 'El servidor no responde. Inténtelo en un momento.' : `No se pudo subir (${x.status}).`))
    }
    senal?.addEventListener('abort', () => x.abort())
    x.send(archivo)
  })
}
