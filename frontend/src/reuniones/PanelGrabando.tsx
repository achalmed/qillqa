/**
 * Lo que se ve mientras se graba (2026-12-21): la pantalla completa con el reloj, el volumen y los dos botones, y, si la
 * persona sigue usando Qillqa, una franja que lo recuerda en todas las pantallas. Montado una sola vez en App.tsx: la
 * grabadora no depende de ninguna página (grabadora.ts).
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useNavigate } from 'react-router'
import { Alert, Box, Button, ButtonBase, Dialog, IconButton, Tooltip, Typography, useMediaQuery } from '@mui/material'
import { useTheme } from '@mui/material/styles'
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown'
import MicIcon from '@mui/icons-material/Mic'
import PauseIcon from '@mui/icons-material/Pause'
import StopIcon from '@mui/icons-material/Stop'
import { RESERVA_BARRA } from '../componentes/BarraInferior'
import { confirmar } from '../componentes/Dialogos'
import { PALETA } from '../paleta'
import { alCambiarEnvio, estadoEnvio } from './envio.ts'
import { alCambiarGrabadora, estadoGrabadora, pausar, seguir, terminar, transcurrido, volumen, type EstadoGrabadora } from './grabadora.ts'
import { reloj } from './puro.ts'

const hora = (iso: string) => new Date(iso).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false })
/** Por debajo de esto el micrófono no está oyendo nada: ni siquiera el ruido de una sala. */
const SILENCIO = 0.02
const SILENCIO_AVISO_MS = 25_000

function useReloj(cada: number): number {
  const [ms, setMs] = useState(transcurrido)
  useEffect(() => {
    const t = window.setInterval(() => setMs(transcurrido()), cada)
    return () => window.clearInterval(t)
  }, [cada])
  return ms
}

/** El halo que crece con la voz: se ve de lejos que está escuchando. Se pinta sin pasar por React. */
function Halo({ activo, alCallar }: { activo: boolean; alCallar: (callado: boolean) => void }) {
  const caja = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!activo) { alCallar(false); return }
    let vivo = true
    let suave = 0
    let desdeOido = performance.now()
    let avisado = false
    const pintar = () => {
      if (!vivo) return
      const v = volumen()
      suave = Math.max(v, suave * 0.88)
      if (caja.current) caja.current.style.transform = `scale(${1 + suave * 0.55})`
      const ahora = performance.now()
      if (v > SILENCIO) desdeOido = ahora
      const callado = ahora - desdeOido > SILENCIO_AVISO_MS
      if (callado !== avisado) { avisado = callado; alCallar(callado) }
      requestAnimationFrame(pintar)
    }
    requestAnimationFrame(pintar)
    return () => { vivo = false }
  }, [activo, alCallar])
  return (
    <Box sx={{ position: 'relative', width: 132, height: 132, display: 'grid', placeItems: 'center' }}>
      <Box ref={caja} aria-hidden sx={{ position: 'absolute', inset: 14, borderRadius: '50%', bgcolor: `${PALETA.error}24`, opacity: activo ? 1 : 0, transition: 'opacity .3s' }} />
      <Box sx={{ position: 'relative', width: 84, height: 84, borderRadius: '50%', display: 'grid', placeItems: 'center', bgcolor: activo ? PALETA.error : PALETA.superficieMedia, color: activo ? PALETA.superficie : PALETA.textoTenue, transition: 'background-color .3s' }}>
        {activo ? <MicIcon sx={{ fontSize: 40 }} /> : <PauseIcon sx={{ fontSize: 40 }} />}
      </Box>
    </Box>
  )
}

function BotonRedondo({ icono, texto, alPulsar, lleno, desactivado }: { icono: React.ReactNode; texto: string; alPulsar: () => void; lleno?: boolean; desactivado?: boolean }) {
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1, width: 112 }}>
      <ButtonBase onClick={alPulsar} disabled={desactivado} aria-label={texto} focusRipple
        sx={{ width: 76, height: 76, borderRadius: '50%', border: '1px solid', borderColor: lleno ? 'transparent' : PALETA.bordeFuerte,
          bgcolor: lleno ? PALETA.primario : PALETA.superficie, color: lleno ? PALETA.sobrePrimario : PALETA.texto, opacity: desactivado ? 0.4 : 1 }}>
        {icono}
      </ButtonBase>
      <Typography sx={{ fontSize: 14, fontWeight: 600 }}>{texto}</Typography>
    </Box>
  )
}

/** Dónde está lo grabado, en una línea. */
function lineaEnvio(pendientes: number, problema: string, ms: number): string {
  if (problema) return problema
  if (pendientes > 1) return `${pendientes} minutos guardados en este equipo, por enviar.`
  return ms < 65_000 ? 'Se guarda en este equipo y se envía cada minuto.' : 'Al día: cada minuto se envía a la computadora de la entidad.'
}

function Avisos({ e, sinVoz }: { e: EstadoGrabadora; sinVoz: boolean }) {
  const corte = e.cortes[e.cortes.length - 1]
  return (
    <Box sx={{ width: '100%', maxWidth: 420, display: 'grid', gap: 1 }}>
      {e.problema && <Alert severity="warning">{e.problema}</Alert>}
      {e.callado && <Alert severity="warning">Otra aplicación tiene ocupado el micrófono (una llamada, por ejemplo). Hasta que lo suelte, no se graba nada.</Alert>}
      {!e.callado && sinVoz && <Alert severity="warning">Hace rato que no se oye nada. Revise que el micrófono no esté tapado.</Alert>}
      {corte && (
        <Alert severity="warning">
          No se grabó de {hora(corte.desde)} a {hora(corte.hasta)}{e.cortes.length > 1 ? `, y antes otras ${e.cortes.length - 1}` : ''}. La grabación estuvo detenida o cerrada en este equipo.
        </Alert>
      )}
    </Box>
  )
}

export default function PanelGrabando() {
  const e = useSyncExternalStore(alCambiarGrabadora, estadoGrabadora)
  const envio = useSyncExternalStore(alCambiarEnvio, estadoEnvio)
  const navegar = useNavigate()
  const celular = useMediaQuery(useTheme().breakpoints.down('sm'))
  const [chica, setChica] = useState(false)
  const [sinVoz, setSinVoz] = useState(false)
  const activa = e.fase !== 'inactiva'
  const ms = useReloj(500)
  useEffect(() => { if (e.fase === 'inactiva') setChica(false) }, [e.fase])
  if (!activa || (e.fase === 'abriendo' && ms === 0)) return null
  const grabando = e.fase === 'grabando'
  const palabra = grabando ? 'Grabando' : e.fase === 'pausa' ? 'En pausa' : e.fase === 'cerrando' ? 'Guardando…' : 'Abriendo el micrófono…'

  const acabar = async () => {
    if (!(await confirmar('Se guardará y se transcribirá en la computadora de la entidad.', { titulo: '¿Terminar la grabación?', aceptar: 'Terminar', cancelar: 'Seguir grabando' }))) return
    const clave = await terminar()
    if (clave) navegar(`/reuniones?ver=${clave}`)
  }

  if (chica) {
    return (
      <ButtonBase data-ocupada onClick={() => setChica(false)} focusRipple aria-label={`${palabra}: volver a la grabación`}
        sx={{ position: 'fixed', zIndex: 1290, left: '50%', transform: 'translateX(-50%)', bottom: { xs: `calc(${RESERVA_BARRA + 8}px + env(safe-area-inset-bottom, 0px))`, md: 20 },
          display: 'flex', alignItems: 'center', gap: 1.25, height: 48, px: 2.25, borderRadius: 999, bgcolor: grabando ? PALETA.error : PALETA.primario, color: grabando ? PALETA.superficie : PALETA.sobrePrimario, boxShadow: PALETA.sombraFlotante, whiteSpace: 'nowrap' }}>
        {grabando ? <MicIcon fontSize="small" /> : <PauseIcon fontSize="small" />}
        <Typography sx={{ fontSize: 14, fontWeight: 600 }}>{palabra}</Typography>
        <Typography sx={{ fontSize: 14, fontVariantNumeric: 'tabular-nums' }}>{reloj(ms)}</Typography>
      </ButtonBase>
    )
  }

  return (
    <Dialog open fullScreen={celular} maxWidth="xs" fullWidth aria-labelledby="grabando-titulo" PaperProps={{ sx: { bgcolor: PALETA.fondo, ...(celular ? {} : { borderRadius: '24px' }) } }}>
      <Box sx={{ minHeight: celular ? '100%' : 620, display: 'flex', flexDirection: 'column', alignItems: 'center', p: 2, pt: 'calc(16px + env(safe-area-inset-top, 0px))', pb: 'calc(28px + env(safe-area-inset-bottom, 0px))' }}>
        <Box sx={{ width: '100%', display: 'flex', alignItems: 'center', gap: 1 }}>
          <Tooltip title="Seguir usando Qillqa; la grabación continúa">
            <IconButton onClick={() => setChica(true)} aria-label="Seguir usando Qillqa mientras graba" sx={{ width: 44, height: 44 }}><KeyboardArrowDownIcon /></IconButton>
          </Tooltip>
          <Typography id="grabando-titulo" noWrap sx={{ flex: 1, textAlign: 'center', fontSize: 14, color: PALETA.textoSecundario }}>{e.titulo}</Typography>
          <Box sx={{ width: 44 }} />
        </Box>

        <Box sx={{ flex: 1, width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 1.5, py: 3 }}>
          <Halo activo={grabando && !e.callado} alCallar={setSinVoz} />
          <Typography role="status" sx={{ fontSize: 16, fontWeight: 700, color: grabando ? PALETA.error : PALETA.textoSecundario }}>{palabra}</Typography>
          <Typography aria-hidden sx={{ fontSize: 60, lineHeight: 1, fontWeight: 600, letterSpacing: '-.02em', fontVariantNumeric: 'tabular-nums' }}>{reloj(ms)}</Typography>
          <Typography sx={{ fontSize: 14, color: PALETA.textoTenue, textAlign: 'center', maxWidth: 320, minHeight: 42 }}>
            {lineaEnvio(envio.pendientes[e.clave] ?? 0, envio.problema, ms)}
          </Typography>
          <Avisos e={e} sinVoz={sinVoz} />
        </Box>

        <Box sx={{ display: 'flex', justifyContent: 'center', gap: 3 }}>
          {e.fase === 'pausa' || e.fase === 'abriendo'
            ? <BotonRedondo icono={<MicIcon sx={{ fontSize: 32 }} />} texto="Seguir" alPulsar={() => void seguir()} desactivado={e.fase === 'abriendo'} />
            : <BotonRedondo icono={<PauseIcon sx={{ fontSize: 32 }} />} texto="Pausar" alPulsar={() => void pausar()} desactivado={!grabando} />}
          <BotonRedondo lleno icono={<StopIcon sx={{ fontSize: 36 }} />} texto="Terminar" alPulsar={() => void acabar()} desactivado={e.fase === 'cerrando'} />
        </Box>
        <Typography sx={{ mt: 3, fontSize: 13, color: PALETA.textoTenue, textAlign: 'center', maxWidth: 340 }}>
          {e.fase === 'pausa' ? 'El micrófono está apagado mientras dura la pausa.'
            : e.pantalla === 'encendida' ? 'La pantalla no se apagará sola. Si la bloquea o cambia de aplicación, el equipo puede detener la grabación.'
            : 'Este equipo no deja mantener la pantalla encendida: tóquela de vez en cuando, porque si se apaga puede detenerse la grabación.'}
        </Typography>
        {!celular && <Button size="small" sx={{ mt: 1 }} onClick={() => setChica(true)}>Seguir usando Qillqa</Button>}
      </Box>
    </Dialog>
  )
}
