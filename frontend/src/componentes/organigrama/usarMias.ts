/* Las vistas del organigrama que cada persona guarda (2026-12-25): cuál está abierta, qué ajuste lleva y guardarla. Lo que se
   ajusta se ve al momento; solo se guarda cuando se pide. */
import { useState } from 'react'
import { api } from '../../api'
import { NUEVO, ordenado, type Ajuste, type VistaMia } from './personalizada'
import { useLectura } from './usarOrganigrama'

export function useMias(base: string | null, activa: boolean) {
  const ruta = base && `${base}/mias`
  const lectura = useLectura<{ vistas: VistaMia[] }>(activa ? ruta : null)
  // Lo que respondió la última escritura manda sobre la lectura, que puede venir de la copia de este equipo.
  const [escrito, setEscrito] = useState<{ ruta: string | null; vistas: VistaMia[] }>({ ruta: null, vistas: [] })
  const vistas = escrito.ruta === ruta ? escrito.vistas : lectura.datos?.vistas ?? null
  // `n` cambia al abrir otra vista, no al guardarla: guardar no mueve el dibujo.
  const [abierta, setAbierta] = useState<{ ruta: string | null; n: number; id: number; ajuste: Ajuste }>({ ruta: null, n: 0, id: 0, ajuste: NUEVO })
  const mia = abierta.ruta === ruta ? abierta : { ruta, n: 0, id: vistas?.[0]?.id ?? 0, ajuste: vistas?.[0]?.ajuste ?? NUEVO }
  const abrir = (id: number) => setAbierta({ ruta, n: mia.n + 1, id, ajuste: vistas?.find((v) => v.id === id)?.ajuste ?? NUEVO })
  const ajustar = (cambio: Partial<Ajuste>) => setAbierta({ ...mia, ajuste: { ...mia.ajuste, ...cambio } })

  /** `id` 0 crea otra. */
  const guardar = async (id: number, nombre: string, ajuste: Ajuste) => {
    const listo = ordenado(ajuste)
    const r = await api<{ id: number; vistas: VistaMia[] }>(id ? `${ruta}/${id}` : `${ruta}`, { method: id ? 'PUT' : 'POST', body: JSON.stringify({ nombre, ajuste: listo }) })
    setEscrito({ ruta, vistas: r.vistas })
    setAbierta({ ...mia, id: r.id, ajuste: listo })
  }
  const eliminar = async (id: number) => {
    const r = await api<{ vistas: VistaMia[] }>(`${ruta}/${id}`, { method: 'DELETE' })
    setEscrito({ ruta, vistas: r.vistas })
    setAbierta({ ruta, n: mia.n + 1, id: 0, ajuste: NUEVO })
  }
  return { vistas, id: mia.id, n: mia.n, ajuste: mia.ajuste, guardada: vistas?.find((v) => v.id === mia.id) ?? null, abrir, ajustar, guardar, eliminar, error: vistas ? '' : lectura.error, reintentar: lectura.reintentar }
}
export type Mias = ReturnType<typeof useMias>
