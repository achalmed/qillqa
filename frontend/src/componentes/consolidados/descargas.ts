/** Descargar lo que el anfitrión arma a partir de lo que la pantalla muestra (PDF, Excel de varias hojas): un POST con el
 *  token y el archivo que vuelve, guardado con su nombre (2026-11-08). */
import { token } from '@qillqa/tiqsi'

export async function descargarPost(ruta: string, cuerpo: unknown, nombre: string): Promise<void> {
  const r = await fetch(ruta, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token() ? { Authorization: `Bearer ${token()}` } : {}) },
    body: JSON.stringify(cuerpo),
  })
  if (!r.ok) throw new Error(`No se pudo armar el archivo (${r.status}).`)
  const blob = await r.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
