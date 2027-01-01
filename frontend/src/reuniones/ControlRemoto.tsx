/**
 * LA GRABACIÓN QUE CORRE EN OTRO EQUIPO (2026-12-24): un teléfono en la mesa o una laptop con su micrófono, vista desde
 * aquí con su reloj y su nivel. Quien la grabó, además, la pausa, la reanuda, marca un momento o la termina: la orden viaja
 * al equipo que graba en su latido siguiente (unos segundos). Las reglas, en backend/app/servicios/reuniones_vivo.py.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, Box, Button, Typography } from '@mui/material'
import BookmarkAddOutlinedIcon from '@mui/icons-material/BookmarkAddOutlined'
import MicIcon from '@mui/icons-material/Mic'
import PauseIcon from '@mui/icons-material/Pause'
import StopIcon from '@mui/icons-material/Stop'
import { confirmar, pedirTexto } from '../componentes/Dialogos'
import { api } from '../api'
import { avisoBreve } from '../avisoBreve'
import { PALETA } from '../paleta'
import { Nivel } from './ElegirMicrofono'
import { msEnVivo, reloj, type Orden, type Vivo } from './puro.ts'

export default function ControlRemoto({ clave, vivo, esMia, alCambiar }: { clave: string; vivo: Vivo; esMia: boolean; alCambiar: () => void }) {
  const llego = useRef(performance.now())
  const [, setTic] = useState(0)
  const [enviada, setEnviada] = useState('')
  useEffect(() => { llego.current = performance.now() }, [vivo])
  useEffect(() => { const t = window.setInterval(() => setTic((x) => x + 1), 500); return () => window.clearInterval(t) }, [])
  useEffect(() => { if (!vivo.ordenes_pendientes) setEnviada('') }, [vivo.ordenes_pendientes, vivo.fase, vivo.marcas])
  const nivel = useRef(vivo)
  nivel.current = vivo
  const leerNivel = useCallback(() => (nivel.current.fase === 'grabando' && !nivel.current.callado ? nivel.current.nivel : 0), [])
  const recorta = useCallback(() => nivel.current.saturado, [])

  const ordenar = async (orden: Orden, nota = '') => {
    try {
      await api(`/api/reuniones/${clave}/orden`, { method: 'POST', body: JSON.stringify({ orden, nota }) })
      setEnviada({ pausar: 'Pausando', seguir: 'Reanudando', marcar: 'Marcando el momento', terminar: 'Terminando' }[orden])
      alCambiar()
    } catch (e) { avisoBreve((e as Error).message) }
  }
  const marcar = async () => {
    const en = msEnVivo(vivo, performance.now() - llego.current)
    const nota = await pedirTexto('Puede dejarlo vacío.', { titulo: `Marcar el minuto ${reloj(en)}`, aceptar: 'Marcar' })
    if (nota !== null && nota !== undefined) await ordenar('marcar', nota)
  }
  const terminar = async () => {
    if (await confirmar('El otro equipo dejará de grabar y enviará lo que tenga. Se transcribirá sola.', { titulo: '¿Terminar la grabación?', aceptar: 'Terminar', cancelar: 'Seguir grabando' })) await ordenar('terminar')
  }

  const grabando = vivo.fase === 'grabando'
  const palabra = grabando ? 'Grabando' : vivo.fase === 'pausa' ? 'En pausa' : vivo.fase === 'cerrando' ? 'Guardando' : 'Abriendo el micrófono'
  return (
    <Box sx={{ p: 2, borderRadius: '16px', bgcolor: PALETA.superficieMedia, display: 'grid', gap: 1.5 }}>
      <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1.5, flexWrap: 'wrap' }}>
        <Typography role="status" sx={{ fontSize: 15, fontWeight: 700, color: grabando ? PALETA.error : PALETA.textoSecundario }}>{palabra} en otro equipo</Typography>
        <Typography sx={{ fontSize: 32, lineHeight: 1, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{reloj(msEnVivo(vivo, performance.now() - llego.current))}</Typography>
      </Box>
      <Typography sx={{ fontSize: 13, color: 'text.secondary', overflowWrap: 'anywhere' }}>
        {[vivo.equipo, vivo.microfono, vivo.marcas ? (vivo.marcas === 1 ? '1 momento marcado' : `${vivo.marcas} momentos marcados`) : '',
          vivo.pendientes > 1 ? `${vivo.pendientes} minutos por enviar desde ese equipo` : ''].filter(Boolean).join(' · ')}
      </Typography>
      <Nivel leer={leerNivel} saturado={recorta} />
      {vivo.saturado && <Alert severity="warning">Está entrando demasiado fuerte y se recorta: aleje el micrófono o baje su ganancia.</Alert>}
      {vivo.callado && <Alert severity="warning">Otra aplicación tiene ocupado el micrófono de ese equipo. Hasta que lo suelte, no se graba nada.</Alert>}
      {vivo.problema && <Alert severity="warning">{vivo.problema}</Alert>}
      {esMia ? (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, '& .MuiButton-root': { minHeight: 44, borderRadius: 999, px: 2.25 } }}>
          {vivo.fase === 'pausa'
            ? <Button variant="outlined" startIcon={<MicIcon />} onClick={() => void ordenar('seguir')}>Seguir</Button>
            : <Button variant="outlined" startIcon={<PauseIcon />} disabled={!grabando} onClick={() => void ordenar('pausar')}>Pausar</Button>}
          <Button variant="outlined" startIcon={<BookmarkAddOutlinedIcon />} disabled={vivo.fase !== 'grabando' && vivo.fase !== 'pausa'} onClick={() => void marcar()}>Marcar momento</Button>
          <Button variant="contained" disableElevation startIcon={<StopIcon />} disabled={vivo.fase === 'cerrando'} onClick={() => void terminar()}>Terminar</Button>
        </Box>
      ) : <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>Solo quien la graba puede pausarla o terminarla desde otro equipo.</Typography>}
      {enviada && <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>{enviada}: el otro equipo lo aplica en unos segundos.</Typography>}
    </Box>
  )
}
