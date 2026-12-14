/**
 * CUÁNDO SE AGREGÓ Y CUÁNDO CAMBIÓ una ficha del Directorio, y su HISTORIAL DE CAMBIOS (2026-12-13). Edison: «sería
 * bueno que aquí me muestre la fecha y hora de la última actualización de los datos, como su número, su nombre…»,
 * «la fecha de cuando se agregó y su opción de historial de cambios». En la ficha va una línea tenue; al tocarla se abre
 * la lista: quién cambió qué, con el valor de antes y el de ahora. El historial se anota desde el 2026-12-13.
 */
import { useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import Typography from '@mui/material/Typography'
import { api } from '../../api'
import { fechaEnPalabras } from './historial'
import { hoyLocal } from './Visitas'

interface Cambio { en: string | null; por: string; campos: { campo: string; etiqueta: string; antes: string; despues: string }[] }
interface Respuesta { creado_en: string | null; actualizado_en: string | null; cambios: Cambio[] }

const LIMA = 'America/Lima'
/** El día de una fecha con hora, en la hora del Perú (AAAA-MM-DD). */
export const diaEnLima = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: LIMA })
const hora = (iso: string) => new Date(iso).toLocaleTimeString('es-PE', { timeZone: LIMA, hour: 'numeric', minute: '2-digit' })
/** «Hoy, 3:40 p. m.», «12 de noviembre, 9:05 a. m.». */
export const fechaConHora = (iso: string, hoy: string) => `${fechaEnPalabras(diaEnLima(iso), hoy)}, ${hora(iso)}`

/** La línea de la ficha: «Agregado el 28 de octubre · Actualizado hoy, 3:40 p. m.» (pura). */
export function lineaDeFechas(creado: string | null | undefined, actualizado: string | null | undefined, hoy: string): string {
  const partes: string[] = []
  if (creado) partes.push(`Agregado ${articulo(fechaEnPalabras(diaEnLima(creado), hoy))}`)
  // Recién creada, «actualizado» repite la fecha de alta: no se dice dos veces.
  if (actualizado && (!creado || Math.abs(Date.parse(actualizado) - Date.parse(creado)) > 60_000)) partes.push(`Actualizado ${articulo(fechaConHora(actualizado, hoy))}`)
  return partes.join(' · ')
}
const articulo = (t: string) => (/^\d/.test(t) ? `el ${t}` : t.charAt(0).toLowerCase() + t.slice(1))

export default function HistorialDeCambios({ personaId, creado, actualizado }: { personaId: number; creado?: string | null; actualizado?: string | null }) {
  const [abierto, setAbierto] = useState(false)
  const [datos, setDatos] = useState<Respuesta | null>(null)
  const [error, setError] = useState('')
  const hoy = hoyLocal()
  useEffect(() => {
    if (!abierto) return
    setDatos(null)
    setError('')
    api<Respuesta>(`/api/directorio/personas/${personaId}/cambios`).then(setDatos).catch(() => setError('No se pudo leer el historial.'))
  }, [abierto, personaId, actualizado])
  const linea = lineaDeFechas(creado, actualizado, hoy)
  if (!linea) return null
  return (
    <>
      <ButtonBase onClick={() => setAbierto(true)} aria-label={`${linea}. Ver el historial de cambios`}
        sx={{ mt: 0.75, px: 1, minHeight: 24, borderRadius: 1, fontSize: 12, lineHeight: 1.4, color: 'text.secondary', textAlign: 'center', '&:hover': { color: 'text.primary', bgcolor: 'action.hover' } }}>
        {linea}
      </ButtonBase>
      <Dialog open={abierto} onClose={() => setAbierto(false)} fullWidth maxWidth="sm" scroll="paper">
        <DialogTitle sx={{ pb: 0.5 }}>
          Historial de cambios
          <Typography variant="body2" color="text.secondary">{linea}</Typography>
        </DialogTitle>
        <DialogContent>
          {error && <Typography variant="body2" color="error">{error}</Typography>}
          {!error && !datos && <Typography variant="body2" color="text.secondary">Leyendo…</Typography>}
          {datos && datos.cambios.length === 0 && (
            <Typography variant="body2" color="text.secondary">
              Aún no hay cambios anotados. El historial guarda lo que se cambie desde ahora: quién, cuándo, y el dato de antes y el nuevo.
            </Typography>
          )}
          {datos?.cambios.map((c, i) => (
            <Box key={i} sx={{ py: 1.25, '& + &': { borderTop: '1px solid', borderColor: 'divider' } }}>
              <Typography sx={{ fontSize: 13, fontWeight: 600 }}>
                {c.en ? fechaConHora(c.en, hoy) : 'Sin fecha'}
                {c.por && <Typography component="span" sx={{ fontSize: 13, fontWeight: 400, color: 'text.secondary' }}> · {c.por}</Typography>}
              </Typography>
              {c.campos.map((x) => (
                <Box key={x.campo} sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '132px 1fr' }, columnGap: 1.5, mt: 0.5 }}>
                  <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>{x.etiqueta}</Typography>
                  <Typography sx={{ fontSize: 13, overflowWrap: 'anywhere' }}>
                    {x.antes ? <Box component="span" sx={{ color: 'text.secondary', textDecoration: 'line-through' }}>{x.antes}</Box> : <Box component="span" sx={{ color: 'text.secondary' }}>vacío</Box>}
                    {' → '}
                    {x.despues || <Box component="span" sx={{ color: 'text.secondary' }}>vacío</Box>}
                  </Typography>
                </Box>
              ))}
            </Box>
          ))}
        </DialogContent>
        <DialogActions><Button onClick={() => setAbierto(false)}>Cerrar</Button></DialogActions>
      </Dialog>
    </>
  )
}
