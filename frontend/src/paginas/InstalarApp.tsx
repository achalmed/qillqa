/**
 * INSTALAR LA APP DE ANDROID (2026-12-21): se llega desde Mi perfil y desde el aviso de versión nueva. Dice qué versión hay, la
 * descarga y explica los pasos, que no son los de una tienda: el teléfono pregunta más. En un iPhone y en la computadora
 * dice dónde abrirla. La versión la publica `chaski/scripts/publicar.sh`; docs/decisiones.md §Instalar la app desde Qillqa.
 */
import { useEffect, useState } from 'react'
import { Alert, Box, Button, LinearProgress, Typography } from '@mui/material'
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined'
import { FranjaTitulo } from '@qillqa/tiqsi'
import { Vacio } from '@qillqa/tiqsi/estilo'
import Marco from '../componentes/Marco'
import { descargarDirecto } from '../api'
import { equipoDe, leerApp, situacion, type AppPublicada } from '../appAndroid'
import { PALETA } from '../paleta'
import { versionDeLaApp } from '../telefono'

const megas = (b: number) => `${(b / 1024 ** 2).toLocaleString('es-PE', { maximumFractionDigits: 1 })} MB`
const fecha = (iso: string) => (iso ? new Date(`${iso}T12:00:00`).toLocaleDateString('es-PE', { day: 'numeric', month: 'long', year: 'numeric' }) : '')

/** Los pasos, en el orden en que el teléfono los pide. Al actualizar no hace falta volver a ingresar. */
function pasos(actualiza: boolean): { que: string; como: string }[] {
  return [
    { que: 'Si su teléfono es Samsung, apague el bloqueador', como: 'Ajustes → Seguridad y privacidad → Bloqueador automático. Sin apagarlo, el teléfono no deja instalar.' },
    { que: 'Descargue la app', como: 'Si Chrome dice que el archivo puede ser dañino, toque “Descargar de todos modos”: lo dice de toda app que no viene de la tienda.' },
    { que: 'Abra el archivo descargado y toque “Instalar”', como: 'La primera vez, el teléfono pide permitir que Chrome instale aplicaciones: actívelo y vuelva atrás.' },
    actualiza
      ? { que: 'Abra Qillqa', como: 'La nueva reemplaza a la anterior: su sesión y sus ajustes se quedan como estaban.' }
      : { que: 'Abra Qillqa e ingrese con su usuario', como: 'Lo que haga en la app es lo mismo que ve en la computadora.' },
    { que: 'Vuelva a encender el bloqueador', como: 'La app sigue funcionando.' },
  ]
}

export default function InstalarApp() {
  const [app, setApp] = useState<AppPublicada | null | undefined>(undefined)
  const [error, setError] = useState('')
  const [descarga, setDescarga] = useState<'' | 'bajando' | 'lista'>('')
  useEffect(() => { leerApp().then(setApp).catch((e: unknown) => { setApp(null); setError(e instanceof Error ? e.message : 'No se pudo leer la versión.') }) }, [])

  const equipo = equipoDe(navigator.userAgent)
  const como = app ? situacion(app.codigo, versionDeLaApp()) : 'fuera'
  const descargar = async () => {
    setDescarga('bajando')
    setError('')
    try {
      await descargarDirecto('/api/telefono/app/apk', `Qillqa-${app?.version}.apk`)
      setDescarga('lista')
    } catch (e) {
      setDescarga('')
      setError(e instanceof Error ? e.message : 'No se pudo descargar.')
    }
  }

  return (
    <Marco modulo="cuenta" titulo="App para Android" volver="/perfil" opciones={[]} fondo={PALETA.fondo}>
      {app === undefined && <LinearProgress />}
      <Box sx={{ width: '100%', maxWidth: 560, mx: 'auto', px: { xs: 1.5, sm: 0 }, py: { xs: 1.5, sm: 3 }, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <FranjaTitulo titulo="App para Android" contexto="Qillqa en su teléfono, con el escáner, la grabadora, el widget del día y el nombre de quien llama." />
        {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}
        {app === null && !error && <Vacio titulo="Todavía no hay una versión para descargar" />}
        {app && (
          <>
            <Box component="section" sx={{ bgcolor: 'background.paper', border: '1px solid', borderColor: 'divider', borderRadius: '20px', p: 2.5 }}>
              <Typography component="h2" sx={{ fontSize: 20, fontWeight: 600, lineHeight: 1.25 }}>
                {como === 'nueva' ? `Hay una versión nueva: ${app.version}` : como === 'al_dia' ? 'Tiene la última versión' : `Versión ${app.version}`}
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
                {[como === 'al_dia' && app.version, fecha(app.publicada), megas(app.bytes), app.android > 0 && `Android ${app.android} o más reciente`].filter(Boolean).join(' · ')}
              </Typography>
              {app.novedades.length > 0 && (
                <Box component="ul" sx={{ m: 0, mt: 1.5, pl: 2.5 }}>
                  {app.novedades.map((n) => <Typography component="li" variant="body2" key={n} sx={{ py: 0.25 }}>{n}</Typography>)}
                </Box>
              )}
              {equipo === 'android' && como !== 'al_dia' && (
                <Button fullWidth variant="contained" disableElevation size="large" startIcon={<DownloadOutlinedIcon />} disabled={descarga === 'bajando'} onClick={() => void descargar()} sx={{ mt: 2 }}>
                  {descarga === 'bajando' ? 'Descargando…' : descarga === 'lista' ? 'Descargar otra vez' : 'Descargar'}
                </Button>
              )}
              {descarga === 'lista' && <Typography variant="body2" role="status" sx={{ mt: 1 }}>Descargada. Ábrala desde el aviso de Chrome o desde Descargas.</Typography>}
              {equipo === 'computadora' && <Typography variant="body2" sx={{ mt: 1.5 }}>Se instala desde el teléfono: abra allí Qillqa, vaya a Mi perfil y toque “App para Android”.</Typography>}
              {equipo === 'iphone' && <Typography variant="body2" sx={{ mt: 1.5 }}>Es solo para Android. En el iPhone, Qillqa se sigue usando desde el navegador.</Typography>}
            </Box>
            {equipo !== 'iphone' && como !== 'al_dia' && (
              <Box component="section" sx={{ bgcolor: 'background.paper', border: '1px solid', borderColor: 'divider', borderRadius: '20px', p: 2.5 }}>
                <Typography component="h2" sx={{ fontSize: 16, fontWeight: 600 }}>{como === 'nueva' ? 'Cómo actualizarla' : 'Cómo instalarla'}</Typography>
                <Box component="ol" sx={{ listStyle: 'none', m: 0, p: 0 }}>
                  {pasos(como === 'nueva').map((p, i) => (
                    <Box component="li" key={p.que} sx={{ display: 'flex', gap: 1.5, pt: 1.75 }}>
                      <Typography aria-hidden sx={{ fontSize: 16, fontWeight: 600, color: 'primary.main', width: 16, flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>{i + 1}</Typography>
                      <Box sx={{ minWidth: 0 }}>
                        <Typography sx={{ fontSize: 15, fontWeight: 500, lineHeight: 1.35 }}>{p.que}</Typography>
                        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>{p.como}</Typography>
                      </Box>
                    </Box>
                  ))}
                </Box>
              </Box>
            )}
          </>
        )}
      </Box>
    </Marco>
  )
}
