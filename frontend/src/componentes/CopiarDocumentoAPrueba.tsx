/**
 * «Copiar a prueba» en el menú «Más acciones» del documento abierto (pieza `prueba.CopiarDocumento` del anfitrión;
 * Edison, 2026-11-28: «que cualquier documento de Qillqa pueda pasar a entorno de prueba… solo para mí», y que se haga
 * desde el propio documento). Qillqasqa solo pinta la pieza; quién la ve lo decide anfitrionWeb.ts (el dueño del sistema
 * y nunca en la instancia de prueba) y el servidor lo exige otra vez (backend/app/servicios/pasar_a_prueba.py).
 *
 * Copia: el original no cambia. Si el documento ya tiene copia, el ítem dice «Volver a copiar a prueba» y pide
 * confirmar, porque reemplaza la copia y lo que se cambió en ella. Al terminar ofrece abrir la copia.
 */
import { useEffect, useState } from 'react'
import ListItemIcon from '@mui/material/ListItemIcon'
import ListItemText from '@mui/material/ListItemText'
import MenuItem from '@mui/material/MenuItem'
import ScienceOutlinedIcon from '@mui/icons-material/ScienceOutlined'
import { api } from '../api'
import { avisar, confirmar } from './Dialogos'

interface Fila { id: number; copia: number | null }
interface Copiado { id: number; reemplazada: boolean; archivos: number; sin_carpeta: boolean; url: string }

export default function CopiarDocumentoAPrueba({ documentoId, alCerrarMenu }: {
  documentoId: number | string
  alCerrarMenu?: () => void
}) {
  const id = Number(documentoId)
  const [copia, setCopia] = useState<number | null | undefined>(undefined)

  useEffect(() => {
    if (!Number.isInteger(id)) return
    const control = new AbortController()
    // Con `signal`, la lectura no sale del caché: la copia cambia al copiar.
    api<Fila[]>(`/api/admin/entorno-prueba/documentos?q=${id}`, { signal: control.signal })
      .then(lista => setCopia(lista.find(f => f.id === id)?.copia ?? null))
      .catch(() => { if (!control.signal.aborted) setCopia(null) })
    return () => control.abort()
  }, [id])

  async function copiar() {
    alCerrarMenu?.()
    if (copia && !(await confirmar(
      'Trae lo último de producción y reemplaza la copia que ya está en Qillqa de prueba, con lo que cambiaste en ella. '
      + 'El original no cambia.',
      { titulo: 'Volver a copiar a prueba', aceptar: 'Reemplazar la copia', peligro: true },
    ))) return
    try {
      const r = await api<Copiado>(`/api/admin/entorno-prueba/documentos/${id}`, { method: 'POST' })
      setCopia(r.id)
      const archivos = r.sin_carpeta ? 'Su carpeta no se encontró: se copiaron solo los datos.'
        : `Con ${r.archivos === 1 ? '1 archivo' : `${r.archivos} archivos`}.`
      const abrir = await confirmar(`${r.reemplazada ? 'La copia se reemplazó' : 'El documento está en Qillqa de prueba'}. ${archivos}`,
        { titulo: 'Copiado a prueba', aceptar: 'Abrir la copia', cancelar: 'Cerrar' })
      if (abrir) window.open(r.url, '_blank', 'noopener,noreferrer')
    } catch (e) {
      await avisar(e instanceof Error ? e.message : 'No se pudo copiar el documento.', { titulo: 'Copiar a prueba' })
    }
  }

  return (
    <MenuItem onClick={() => void copiar()} disabled={copia === undefined}>
      <ListItemIcon><ScienceOutlinedIcon fontSize="small" /></ListItemIcon>
      <ListItemText primary={copia ? 'Volver a copiar a prueba' : 'Copiar a prueba'}
        secondary={copia ? 'Reemplaza la copia que ya está en Qillqa de prueba' : 'Una copia en Qillqa de prueba; el original no cambia'} />
    </MenuItem>
  )
}
