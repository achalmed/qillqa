// AnuncioCentral — aviso a todos en el centro de la pantalla (2026-10-05).
//
// Pregunta cada 30 s (y al volver a la pestaña) por el aviso vigente
// (`GET /api/anuncios/vigente`). Si este navegador aún no lo vio, lo muestra
// breve y con UN botón: «Recargar ahora» (recarga la página con la versión
// nueva) o «Entendido». «Más tarde» lo deja para dentro de 10 minutos.
import { useEffect, useRef, useState } from 'react'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import Typography from '@mui/material/Typography'
import CampaignOutlinedIcon from '@mui/icons-material/CampaignOutlined'
import { api } from '../api'
import { cadaTanto, intervaloAvisos, redHolgadaAhora } from '../ritmo.ts'

interface Anuncio { id: number; texto: string; accion: 'recargar' | 'entendido'; creado_en: string | null }

const CLAVE_VISTO = 'qillqa_anuncio_visto'
const POSPONER_MS = 10 * 60 * 1000
// Una página cargada DESPUÉS de un «recargar» ya tiene la versión nueva: no se le pide.
const CARGADA_EN = Date.now()

function leerVisto(): number {
  try { return Number(localStorage.getItem(CLAVE_VISTO) || 0) } catch { return 0 }
}

/** Cuándo se preguntó por última vez (2026-11-13): no se repite en cada cambio de pantalla. */
let PREGUNTADO_EN = 0
/** Lo que se mostraba, para que un aviso no desaparezca al cambiar de pantalla. */
let VISIBLE: Anuncio | null = null

export default function AnuncioCentral() {
  const [anuncio, setAnuncioEstado] = useState<Anuncio | null>(() => (VISIBLE && VISIBLE.id > leerVisto() ? VISIBLE : null))
  const setAnuncio = (a: Anuncio | null) => { VISIBLE = a; setAnuncioEstado(a) }
  const pospuesto = useRef(0)

  useEffect(() => {
    let vivo = true
    const cargar = () => {
      if (Date.now() < pospuesto.current || document.hidden || Date.now() - PREGUNTADO_EN < 15_000) return
      PREGUNTADO_EN = Date.now()
      api<{ anuncio: Anuncio | null }>('/api/anuncios/vigente')
        .then((r) => {
          if (!vivo) return
          const a = r.anuncio
          const yaAlDia = a?.accion === 'recargar' && a.creado_en !== null && Date.parse(a.creado_en) < CARGADA_EN
          setAnuncio(a && a.id > leerVisto() && !yaAlDia ? a : null)
        })
        .catch(() => undefined)
    }
    cargar()
    const { detener } = cadaTanto(cargar, () => intervaloAvisos(redHolgadaAhora()))  // ritmo.ts
    window.addEventListener('focus', cargar)
    return () => { vivo = false; detener(); window.removeEventListener('focus', cargar) }
  }, [])

  if (!anuncio) return null

  const marcarVisto = () => {
    try { localStorage.setItem(CLAVE_VISTO, String(anuncio.id)) } catch { /* sin almacenamiento: se verá otra vez */ }
  }
  const actuar = () => {
    marcarVisto()
    if (anuncio.accion === 'recargar') window.location.reload()
    else setAnuncio(null)
  }
  const posponer = () => { pospuesto.current = Date.now() + POSPONER_MS; setAnuncio(null) }

  return (
    <Dialog open maxWidth="xs" fullWidth onClose={anuncio.accion === 'recargar' ? undefined : actuar}>
      <DialogContent sx={{ textAlign: 'center', pt: 3 }}>
        <CampaignOutlinedIcon color="primary" sx={{ fontSize: 40, mb: 1 }} />
        <Typography variant="body1" sx={{ fontWeight: 400 }}>{anuncio.texto}</Typography>
      </DialogContent>
      <DialogActions sx={{ justifyContent: 'center', pb: 2.5, gap: 1 }}>
        {anuncio.accion === 'recargar' && <Button onClick={posponer}>Más tarde</Button>}
        <Button variant="contained" onClick={actuar} autoFocus>
          {anuncio.accion === 'recargar' ? 'Recargar ahora' : 'Entendido'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
