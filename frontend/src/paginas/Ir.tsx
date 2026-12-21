// La página `/ir?a=<entidad>` (2026-11-09): el botón «Abrir en Qillqa» de los avisos que el chat manda al grupo de
// Telegram lleva aquí, y esta página abre la ficha con la misma regla que el chat (`rutaVinculo`). Sin sesión, guarda el
// destino y pasa por el login, que vuelve a él al entrar.
import { Navigate, useSearchParams } from 'react-router'
import { rutaVinculo } from '@qillqa/minka/referencias'

const CLAVE = 'qillqa_ir_despues'

/** El destino guardado antes del login (una ruta interna), y lo borra; null si no hay. */
export function destinoDespuesDeEntrar(): string | null {
  try {
    const ruta = sessionStorage.getItem(CLAVE)
    sessionStorage.removeItem(CLAVE)
    return ruta && ruta.startsWith('/') && !ruta.startsWith('//') ? ruta : null
  } catch {
    return null
  }
}

/** Guarda una ruta interna para volver a ella al entrar (lo usa también «Compartir», 2026-12-16). */
export function recordarDestino(ruta: string): void {
  try {
    sessionStorage.setItem(CLAVE, ruta)
  } catch {
    /* sin almacenamiento: tras entrar, la portada */
  }
}

export default function Ir() {
  const [parametros] = useSearchParams()
  const ruta = rutaVinculo(parametros.get('a') ?? '') ?? '/'
  if (!localStorage.getItem('qillqa_token')) {
    recordarDestino(ruta)
    return <Navigate to="/login" replace />
  }
  return <Navigate to={ruta} replace />
}
