/* El organigrama de una entidad tal como lo arma el servidor (2026-12-25). Lo piden la ventana y su panel: la segunda
   lectura sale de la caché de api(). Las demás vistas se piden igual, cada una al abrirla. */
import { useCallback, useEffect, useState } from 'react'
import { alLlegarLecturaNueva, api } from '../../api'
import type { OrganigramaApi } from './datos'

/** Una lectura de la API que se renueva sola. Sin `ruta`, no pide nada. */
export function useLectura<T>(ruta: string | null, version = 0) {
  const [estado, setEstado] = useState<{ ruta: string | null; datos: T | null; error: string }>({ ruta: null, datos: null, error: '' })
  const [intento, setIntento] = useState(0)
  useEffect(() => {
    if (ruta === null) return
    let vivo = true
    const leer = () => api<T>(ruta)
      .then((datos) => { if (vivo) setEstado({ ruta, datos, error: '' }) })
      .catch((e: unknown) => { if (vivo) setEstado({ ruta, datos: null, error: e instanceof Error ? e.message : 'No se pudo leer el organigrama.' }) })
    void leer()
    // Con la red lenta, api() da primero la copia del equipo: lo fresco se relee al llegar.
    const dejar = alLlegarLecturaNueva(ruta, () => void leer())
    return () => { vivo = false; dejar() }
  }, [ruta, version, intento])
  const reintentar = useCallback(() => setIntento((n) => n + 1), [])
  const suyo = ruta !== null && estado.ruta === ruta
  return { datos: suyo ? estado.datos : null, error: suyo ? estado.error : '', reintentar }
}

export const rutaOrganigrama = (id: number) => `/api/directorio/conocimiento/instituciones/${id}/organigrama`
export const useOrganigrama = (id: number | null, version = 0) => useLectura<OrganigramaApi>(id === null ? null : rutaOrganigrama(id), version)
