// AvisoVersion — la versión nueva llega sola o se ofrece (2026-12-15; la regla y el porqué, en src/versionNueva.ts).
// Una sola para toda la aplicación (App.tsx), en la ventana de afuera: los paneles de la vista dividida no preguntan.
import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import Button from '@mui/material/Button'
import Snackbar from '@mui/material/Snackbar'
import { enTelegram } from '../miniAppTelegram.ts'
import { cadaTanto, intervaloAvisos, redHolgadaAhora } from '../ritmo.ts'
import { decidir, esOtra, marcaDeEntrada } from '../versionNueva.ts'

const CLAVE_INTENTADA = 'qillqa_version_intentada'
const POSPONER_MS = 30 * 60_000

const propia = (): string | null =>
  marcaDeEntrada(document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/"]')?.getAttribute('src'))

const intentada = (): string | null => { try { return sessionStorage.getItem(CLAVE_INTENTADA) } catch { return null } }

/** Algo abierto, embebido, con el cursor dentro, sonando o grabando (`data-ocupada`). */
function ocupada(): boolean {
  const foco = document.activeElement
  return document.querySelector('[role="dialog"], iframe, [data-ocupada]') !== null
    || (foco instanceof HTMLElement && (foco.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(foco.tagName)))
    || [...document.querySelectorAll<HTMLMediaElement>('video, audio')].some((m) => !m.paused)
}

function recargar(version: string): void {
  try { sessionStorage.setItem(CLAVE_INTENTADA, version) } catch { /* sin almacenamiento: se recarga igual */ }
  window.location.reload()
}

export default function AvisoVersion() {
  const { pathname } = useLocation()
  const [nueva, setNueva] = useState<string | null>(null)
  const ruta = useRef(pathname)
  const tocada = useRef(false)
  // Lo subido sigue viajando al cambiar de pantalla: con un archivo elegido, ya no se recarga sola.
  const subio = useRef(false)
  useEffect(() => { ruta.current = pathname; tocada.current = false }, [pathname])

  useEffect(() => {
    if (import.meta.env.DEV || window.top !== window || enTelegram()) return
    const mia = propia()
    if (!mia) return
    let vivo = true
    let oculta = document.hidden ? Date.now() : 0
    let pospuesta = 0
    const tocar = (e: Event) => {
      tocada.current = true
      if (e.type === 'drop' || e.type === 'paste' || (e.target instanceof HTMLInputElement && e.target.type === 'file')) subio.current = true
    }
    const mirar = (ausenteMs = 0) => {
      if (!navigator.onLine) return
      fetch('/version.json', { cache: 'no-store' })
        .then((r) => (r.ok ? (r.json() as Promise<{ version?: string }>) : null))
        .then((v) => {
          if (!vivo || !v?.version || !esOtra(mia, v.version)) return
          const situacion = { ruta: ruta.current, tocada: tocada.current || subio.current, ocupada: ocupada() }
          if (decidir(situacion, !document.hidden, ausenteMs, intentada() === v.version) === 'recargar') return recargar(v.version)
          if (Date.now() >= pospuesta) setNueva(v.version)
        })
        .catch(() => undefined)   // sin red no hay nada que ofrecer
    }
    const cambio = () => {
      if (document.hidden) { oculta = Date.now(); return }
      const ausente = oculta ? Date.now() - oculta : 0
      oculta = 0
      mirar(ausente)
    }
    const alVolverRed = () => mirar()
    const alPosponer = () => { pospuesta = Date.now() + POSPONER_MS; setNueva(null) }
    for (const t of ['input', 'change', 'drop', 'paste']) document.addEventListener(t, tocar, true)
    document.addEventListener('visibilitychange', cambio)
    window.addEventListener('online', alVolverRed)
    window.addEventListener('qillqa:version-luego', alPosponer)
    mirar()
    const { detener } = cadaTanto(() => mirar(), () => 2 * intervaloAvisos(redHolgadaAhora()))
    return () => {
      vivo = false
      detener()
      for (const t of ['input', 'change', 'drop', 'paste']) document.removeEventListener(t, tocar, true)
      document.removeEventListener('visibilitychange', cambio)
      window.removeEventListener('online', alVolverRed)
      window.removeEventListener('qillqa:version-luego', alPosponer)
    }
  }, [])

  return (
    <Snackbar open={nueva !== null} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }} message="Hay una versión nueva"
      action={(
        <>
          <Button size="small" color="inherit" onClick={() => window.dispatchEvent(new Event('qillqa:version-luego'))} sx={{ opacity: 0.75 }}>Luego</Button>
          <Button size="small" color="inherit" onClick={() => nueva && recargar(nueva)} sx={{ fontWeight: 700 }}>Actualizar</Button>
        </>
      )} />
  )
}
