/**
 * La extensión del navegador, siempre a mano (2026-10-28, Edison: «no veo para descargar la extensión de navegador de
 * qillqa; siempre debería estar presente para descargar y actualizar en cualquier momento»).
 *
 * - En el menú de la cuenta y en el cajón: «Descargar la extensión» con su versión. Un clic la baja y abre esta
 *   ventana con las dos líneas de instalar y actualizar; dos clics desde cualquier pantalla.
 * - Si la instalada es más vieja que la vigente: un punto en la cuenta, «Actualizar la extensión» y un aviso breve,
 *   una vez por versión.
 * - En el celular no se instala: la ventana lo explica y no descarga.
 *
 * La vigente sale del manifiesto (`GET /api/mesa/extension`) y el paquete se arma al pedirlo
 * (`GET /api/mesa/extension.zip`): una versión nueva no pide subir nada. La monta una vez el Marco.
 */
import { useEffect, useState } from 'react'
import Alert from '@mui/material/Alert'
import Badge from '@mui/material/Badge'
import Box from '@mui/material/Box'
import Dialog from '@mui/material/Dialog'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import ListItemButton from '@mui/material/ListItemButton'
import ListItemIcon from '@mui/material/ListItemIcon'
import ListItemText from '@mui/material/ListItemText'
import MenuItem from '@mui/material/MenuItem'
import Typography from '@mui/material/Typography'
import ExtensionOutlinedIcon from '@mui/icons-material/ExtensionOutlined'
import { abrirExtension, alAbrirExtension, esCelular, esMasNueva, versionInstalada, versionVigente } from '../mesaExtension'
import { avisoBreve } from '../avisoBreve'
import { InstalarExtension, descargarExtension, esFirefox } from './InstalarExtension'

const AVISADA = 'qillqa_extension_avisada'

/** La instalada (sigue a la marca que pone la extensión, que llega después de cargar) y la vigente. */
export function useExtension() {
  const [instalada, setInstalada] = useState(versionInstalada)
  const [vigente, setVigente] = useState('')
  useEffect(() => {
    let vivo = true
    void versionVigente().then((v) => vivo && setVigente(v))
    // Sin filtro de atributos: la marca tiene dos nombres (versionInstalada) y el <html> casi no cambia.
    const obs = new MutationObserver(() => setInstalada(versionInstalada()))
    obs.observe(document.documentElement, { attributes: true })
    return () => {
      vivo = false
      obs.disconnect()
    }
  }, [])
  const nueva = Boolean(vigente && instalada && esMasNueva(vigente, instalada))
  return { instalada, vigente, nueva }
}

/** Los invitados no la descargan (la API se lo niega). */
export const conExtension = () => localStorage.getItem('qillqa_rol') !== 'invitado'

/** La entrada del menú de la cuenta (o del cajón, `enCajon`). */
export function ItemExtension({ alPulsar, enCajon = false }: { alPulsar: () => void; enCajon?: boolean }) {
  const { instalada, vigente, nueva } = useExtension()
  if (!conExtension()) return null
  const celular = esCelular()
  const titulo = celular ? 'Extensión del navegador' : nueva ? 'Actualizar la extensión' : 'Descargar la extensión'
  const detalle = vigente ? `Versión ${vigente}${nueva ? ' · nueva' : instalada ? ' · instalada' : ''}` : undefined
  const pulsar = () => {
    alPulsar()
    abrirExtension(!celular)
  }
  const icono = (
    <Badge variant="dot" color="primary" invisible={!nueva}>
      <ExtensionOutlinedIcon fontSize="small" />
    </Badge>
  )
  const texto = (
    <ListItemText
      primary={titulo}
      secondary={detalle}
      primaryTypographyProps={{ fontSize: 14, color: nueva ? 'primary.main' : undefined, fontWeight: nueva ? 600 : undefined }}
      secondaryTypographyProps={{ fontSize: 12 }}
    />
  )
  return enCajon ? (
    <ListItemButton onClick={pulsar}>
      <ListItemIcon sx={{ minWidth: 40 }}>{icono}</ListItemIcon>
      {texto}
    </ListItemButton>
  ) : (
    <MenuItem onClick={pulsar}>
      <ListItemIcon>{icono}</ListItemIcon>
      {texto}
    </MenuItem>
  )
}

export default function ExtensionNavegador() {
  const { instalada, vigente, nueva } = useExtension()
  const [abierta, setAbierta] = useState(false)
  const [descargada, setDescargada] = useState('')
  const [error, setError] = useState('')
  const celular = esCelular()

  useEffect(
    () =>
      alAbrirExtension((descargar) => {
        setAbierta(true)
        setDescargada('')
        setError('')
        if (descargar && !esCelular()) {
          void descargarExtension(esFirefox())
            .then(setDescargada)
            .catch((e) => setError(e instanceof Error ? e.message : 'No se pudo descargar.'))
        }
      }),
    [],
  )

  // Una versión nueva se avisa una vez, sin interrumpir; la entrada del menú la sigue señalando.
  useEffect(() => {
    if (!nueva || celular || !conExtension()) return
    try {
      if (localStorage.getItem(AVISADA) === vigente) return
      localStorage.setItem(AVISADA, vigente)
    } catch {
      return
    }
    avisoBreve(`Hay una versión nueva de la extensión (${vigente}): está en el menú de su cuenta.`)
  }, [nueva, vigente, celular])

  const estado = !instalada
    ? 'No instalada en este navegador'
    : nueva
      ? `En este navegador: ${instalada}. Actualícela.`
      : 'Instalada y al día'

  return (
    <Dialog open={abierta} onClose={() => setAbierta(false)} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1, pb: 0.5 }}>
        <ExtensionOutlinedIcon color="primary" /> Extensión del navegador
      </DialogTitle>
      <DialogContent>
        <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>
          {vigente ? `Versión ${vigente}` : 'Versión vigente'}
          {!celular && <Box component="span" sx={{ fontWeight: 400, color: nueva ? 'primary.main' : 'text.secondary' }}> · {estado}</Box>}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Pone los datos del documento dentro de la página de la mesa de partes y autocompleta los accesos guardados.
        </Typography>
        {celular ? (
          <Alert severity="info" icon={false} title="En Chrome, Edge o Zen: abra allí Qillqa y, en el menú de su cuenta, «Descargar la extensión».">
            Se instala en la computadora, desde el menú de su cuenta; en el celular no hace falta.
          </Alert>
        ) : (
          <>
            <InstalarExtension alError={setError} alDescargar={setDescargada} />
            {descargada && (
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
                Descargada en Descargas: {descargada}
              </Typography>
            )}
          </>
        )}
        {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
      </DialogContent>
    </Dialog>
  )
}
