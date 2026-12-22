/**
 * LO QUE PROPONE EL TELÉFONO (2026-12-21, Edison: contactos en los dos sentidos; docs/decisiones.md §Contactos y calendario en el
 * teléfono). Quien tiene la app Qillqa con «El Directorio en sus contactos» puede agregar o corregir un contacto en la cuenta
 * «Qillqa» de su teléfono; eso llega aquí POR REVISAR y no toca el Directorio hasta que alguien lo acepta. Aceptar lo escribe por el
 * mismo camino que el formulario (validación, duplicados y bitácora; backend/app/servicios/contactos_telefono.py); rechazar lo
 * deja fuera, y el teléfono vuelve a lo del Directorio.
 */
import { useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import { api } from '../../api'
import type { Persona } from '../../directorio'
import { telefonoLegible } from './contactos'

type Contacto = Partial<Record<'nombres' | 'apellidos' | 'nombre' | 'cargo' | 'institucion', string>> & { telefonos?: string[]; correos?: string[] }

export interface PropuestaTelefono {
  id: number
  de: string
  cuando: string | null
  persona_id: number | null
  persona: Persona | null
  cambios: Contacto
  antes: Contacto
}

export async function cuantasPropuestas(): Promise<number> {
  return (await api<{ n: number }>('/api/directorio/propuestas/cuantas', { signal: AbortSignal.timeout(15000) })).n
}

const ROTULOS: [keyof Contacto, string][] = [
  ['nombres', 'Nombres'], ['apellidos', 'Apellidos'], ['nombre', 'Nombre'], ['cargo', 'Cargo'], ['institucion', 'Institución'],
  ['telefonos', 'Teléfonos'], ['correos', 'Correos'],
]

/** Un valor del contacto en una línea (pura). */
export function enTexto(v: string | string[] | undefined, telefonos = false): string {
  if (Array.isArray(v)) return v.map((x) => (telefonos ? telefonoLegible(x) : x)).join(', ')
  return v ?? ''
}

function Propuesta({ p, alResuelta, alAvisar }: {
  p: PropuestaTelefono
  alResuelta: (texto: string) => void
  alAvisar: (tipo: 'success' | 'error', texto: string) => void
}) {
  const [ocupado, setOcupado] = useState(false)
  const pedir = async (accion: 'aceptar' | 'rechazar') => {
    setOcupado(true)
    try {
      await api(`/api/directorio/propuestas/${p.id}/${accion}`, { method: 'POST', body: JSON.stringify({}) })
      alResuelta(accion === 'aceptar' ? 'Listo: ya está en el Directorio.' : 'Rechazada: el teléfono vuelve a lo del Directorio.')
    } catch (e) {
      alAvisar('error', e instanceof Error ? e.message : 'No se pudo guardar.')
    } finally {
      setOcupado(false)
    }
  }
  const nueva = p.persona_id === null
  const filas = ROTULOS.filter(([k]) => p.cambios[k] !== undefined)
  return (
    <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 3, p: 1.5, bgcolor: 'background.paper' }}>
      <Typography sx={{ fontSize: 14, fontWeight: 600, overflowWrap: 'anywhere' }}>
        {nueva ? `Contacto nuevo: ${p.cambios.nombre || `${p.cambios.nombres ?? ''} ${p.cambios.apellidos ?? ''}`.trim()}` : `Corrige a ${p.persona?.nombre ?? `#${p.persona_id}`}`}
      </Typography>
      <Typography variant="caption" color="text.secondary" component="div">
        Desde el teléfono de {p.de || 'alguien del equipo'}{p.cuando ? ` · ${new Date(p.cuando).toLocaleString('es-PE', { dateStyle: 'medium', timeStyle: 'short' })}` : ''}
      </Typography>
      <Box component="dl" sx={{ display: 'grid', gridTemplateColumns: 'minmax(84px, auto) minmax(0, 1fr)', columnGap: 1.5, rowGap: 0.5, my: 1 }}>
        {filas.map(([k, rotulo]) => {
          const tel = k === 'telefonos'
          const antes = enTexto(p.antes[k], tel)
          return (
            <Box key={k} sx={{ display: 'contents' }}>
              <Typography component="dt" variant="body2" color="text.secondary">{rotulo}</Typography>
              <Box component="dd" sx={{ m: 0, minWidth: 0 }}>
                {!nueva && antes && (
                  <Typography variant="body2" color="text.secondary" sx={{ textDecoration: 'line-through', overflowWrap: 'anywhere' }}>{antes}</Typography>
                )}
                <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>{enTexto(p.cambios[k], tel) || '(vacío)'}</Typography>
              </Box>
            </Box>
          )
        })}
      </Box>
      <Box sx={{ display: 'flex', gap: 1, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        <Button size="small" color="inherit" onClick={() => void pedir('rechazar')} disabled={ocupado}>Rechazar</Button>
        <Button size="small" variant="contained" disableElevation onClick={() => void pedir('aceptar')} disabled={ocupado}>
          {nueva ? 'Agregar al Directorio' : 'Aplicar la corrección'}
        </Button>
      </Box>
    </Box>
  )
}

export default function PropuestasTelefono({ abierto, alCerrar, alCambio, alAvisar }: {
  abierto: boolean
  alCerrar: () => void
  /** Algo se aceptó o se rechazó: recargar la lista y el conteo. */
  alCambio: () => void
  alAvisar: (tipo: 'success' | 'error', texto: string) => void
}) {
  const celular = useMediaQuery(useTheme().breakpoints.down('sm'))
  const [lista, setLista] = useState<PropuestaTelefono[] | null>(null)
  useEffect(() => {
    if (!abierto) return
    setLista(null)
    api<PropuestaTelefono[]>('/api/directorio/propuestas', { signal: AbortSignal.timeout(20000) }).then(setLista).catch(() => setLista([]))
  }, [abierto])
  return (
    <Dialog open={abierto} onClose={alCerrar} fullWidth maxWidth="sm" fullScreen={celular}>
      <DialogTitle sx={{ pb: 0.5 }}>Del teléfono, por revisar</DialogTitle>
      <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        <Typography variant="body2" color="text.secondary">
          El Directorio admite solo datos de fuentes oficiales y actuales: acepte lo que pudo confirmar. Lo rechazado no entra.
        </Typography>
        {lista === null && <Typography variant="body2" color="text.secondary">Buscando…</Typography>}
        {lista?.length === 0 && <Typography variant="body2" color="text.secondary">No hay nada por revisar.</Typography>}
        {lista?.map((p) => (
          <Propuesta key={p.id} p={p} alAvisar={alAvisar}
            alResuelta={(t) => { alAvisar('success', t); setLista((x) => (x ?? []).filter((y) => y !== p)); alCambio() }} />
        ))}
      </DialogContent>
    </Dialog>
  )
}
