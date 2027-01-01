/**
 * CON QUÉ MICRÓFONO SE GRABA (2026-12-24): el del equipo o uno externo conectado a la laptop (de mesa, de solapa, una
 * interfaz de audio). «Probar» lo abre un momento para ver cuánto entra antes de empezar. La elección queda en este equipo
 * (grabadora.ts, `ponerAjustes`); si se está grabando, el cambio se aplica sin cortar la reunión.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Box, Button, Checkbox, FormControlLabel, MenuItem, TextField, Typography } from '@mui/material'
import { PALETA } from '../paleta'
import { ajustesMicrofono, ponerAjustes } from './grabadora.ts'
import { motivoMicrofono, restriccionesDe, type AjustesMicrofono } from './puro.ts'

/** La barra de nivel: cuánto entra ahora, y en rojo si se recorta. Se pinta sin pasar por React. */
export function Nivel({ leer, saturado }: { leer: () => number; saturado?: () => boolean }) {
  const barra = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let vivo = true
    let suave = 0
    const pintar = () => {
      if (!vivo) return
      suave = Math.max(leer(), suave * 0.9)
      if (barra.current) {
        barra.current.style.transform = `scaleX(${Math.max(0.01, suave)})`
        barra.current.style.backgroundColor = saturado?.() ? PALETA.error : PALETA.acento
      }
      requestAnimationFrame(pintar)
    }
    requestAnimationFrame(pintar)
    return () => { vivo = false }
  }, [leer, saturado])
  return (
    <Box role="img" aria-label="Nivel del micrófono" sx={{ height: 8, borderRadius: 4, bgcolor: PALETA.superficieMedia, overflow: 'hidden' }}>
      <Box ref={barra} sx={{ height: '100%', transformOrigin: 'left', transform: 'scaleX(0.01)', bgcolor: PALETA.acento }} />
    </Box>
  )
}

export default function ElegirMicrofono({ sinPrueba, alCambiar }: { sinPrueba?: boolean; alCambiar?: () => void }) {
  const [ajustes, setAjustes] = useState<AjustesMicrofono>(ajustesMicrofono)
  const [equipos, setEquipos] = useState<MediaDeviceInfo[]>([])
  const [probando, setProbando] = useState(false)
  const [error, setError] = useState('')
  const prueba = useRef<{ flujo: MediaStream; ctx: AudioContext; analizador: AnalyserNode; datos: Uint8Array<ArrayBuffer>; tope: number } | null>(null)

  const listar = useCallback(async () => {
    const todos = await navigator.mediaDevices?.enumerateDevices().catch(() => [])
    setEquipos((todos ?? []).filter((d) => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications'))
  }, [])
  const detener = useCallback(() => {
    prueba.current?.flujo.getTracks().forEach((p) => p.stop())
    void prueba.current?.ctx.close().catch(() => undefined)
    prueba.current = null
    setProbando(false)
  }, [])
  const probar = useCallback(async (a: AjustesMicrofono) => {
    detener()
    setError('')
    try {
      const flujo = await navigator.mediaDevices.getUserMedia({ audio: restriccionesDe(a) })
      const ctx = new AudioContext()
      const analizador = ctx.createAnalyser()
      analizador.fftSize = 512
      ctx.createMediaStreamSource(flujo).connect(analizador)
      prueba.current = { flujo, ctx, analizador, datos: new Uint8Array(analizador.fftSize), tope: 0 }
      setProbando(true)
      await listar()   // con el permiso dado, el navegador ya dice cómo se llama cada micrófono
    } catch (e) { setError(motivoMicrofono((e as { name?: string } | null)?.name ?? '', window.isSecureContext)) }
  }, [detener, listar])

  useEffect(() => {
    void listar()
    navigator.mediaDevices?.addEventListener?.('devicechange', listar)
    return () => { navigator.mediaDevices?.removeEventListener?.('devicechange', listar); detener() }
  }, [listar, detener])

  const cambiar = (a: AjustesMicrofono) => {
    setAjustes(a)
    void ponerAjustes(a).then(() => alCambiar?.())
    if (probando) void probar(a)
  }
  const leer = useCallback(() => {
    const p = prueba.current
    if (!p) return 0
    p.analizador.getByteTimeDomainData(p.datos)
    let pico = 0
    for (const x of p.datos) pico = Math.max(pico, Math.abs(x - 128))
    if (pico >= 126) p.tope = performance.now()
    return Math.min(1, pico / 64)
  }, [])
  const recorta = useCallback(() => !!prueba.current && prueba.current.tope > 0 && performance.now() - prueba.current.tope < 1500, [])
  const conNombre = equipos.filter((d) => d.label)
  const elegido = conNombre.some((d) => d.deviceId === ajustes.microfono) ? ajustes.microfono : ''

  return (
    <Box sx={{ display: 'grid', gap: 1.25 }}>
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
        <TextField select label="Micrófono" value={elegido} onChange={(e) => cambiar({ ...ajustes, microfono: e.target.value })} InputLabelProps={{ shrink: true }}
          SelectProps={{ displayEmpty: true }} fullWidth>
          <MenuItem value="">El predeterminado de este equipo</MenuItem>
          {conNombre.map((d) => <MenuItem key={d.deviceId} value={d.deviceId}>{d.label}</MenuItem>)}
        </TextField>
        {!sinPrueba && <Button variant="outlined" onClick={() => (probando ? detener() : void probar(ajustes))} sx={{ minHeight: 56, flexShrink: 0, borderRadius: '14px' }}>{probando ? 'Detener' : 'Probar'}</Button>}
      </Box>
      {probando && (
        <Box>
          <Nivel leer={leer} saturado={recorta} />
          <Typography sx={{ mt: 0.75, fontSize: 13, color: 'text.secondary' }}>Hable como en la reunión: la barra debe moverse sin ponerse roja. Si se pone roja, aleje el micrófono o baje su ganancia.</Typography>
        </Box>
      )}
      {!conNombre.length && !probando && !sinPrueba && <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>Toque «Probar» para ver los micrófonos conectados y cuánto se oye.</Typography>}
      {error && <Typography sx={{ fontSize: 13, color: PALETA.error }}>{error}</Typography>}
      <FormControlLabel sx={{ alignItems: 'flex-start', mx: 0, gap: 1, '& .MuiFormControlLabel-label': { fontSize: 15, pt: 1 } }}
        control={<Checkbox checked={ajustes.sala} onChange={(e) => cambiar({ ...ajustes, sala: e.target.checked })} sx={{ ml: -1 }} />}
        label={<>Micrófono externo o de sala<Typography component="span" sx={{ display: 'block', fontSize: 13, color: 'text.secondary' }}>Graba sin los filtros de voz del navegador, que recortan a quien habla lejos. Déjelo sin marcar con el micrófono propio del celular o de la laptop.</Typography></>} />
    </Box>
  )
}
