// Instalar la extensión de Qillqa (2026-10-08, Edison: «pedir al usuario que instale la extensión
// cuando comienza a usar Mesa de Partes… una vez instalada, dejar de salir esa notificación»).
// Reconoce el navegador (Chrome/Edge o Zen/Firefox) y ofrece primero su descarga, con los pasos.
// Sin la extensión, el panel de apoyo no puede aparecer DENTRO de la página de la mesa.
import { useState } from 'react'
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Link, Typography } from '@mui/material'
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined'
import ExtensionOutlinedIcon from '@mui/icons-material/ExtensionOutlined'
import PictureInPictureAltOutlinedIcon from '@mui/icons-material/PictureInPictureAltOutlined'
import { descargarDirecto } from '../api'
import { extensionInstalada } from '../mesaExtension'
import { PALETA } from '../paleta'

export const esFirefox = () => /firefox|zen/i.test(navigator.userAgent)

// Dos líneas por navegador (2026-10-28): instalar la primera vez y actualizar después. Chrome reconoce la extensión
// descomprimida por la ruta de su carpeta: actualizar es reemplazarla en el mismo lugar, o quedan dos.
const PASOS = {
  chrome: [
    ['Instalar', 'descomprima el archivo en una carpeta fija; en chrome://extensions (edge://extensions) active «Modo de desarrollador» y pulse «Cargar descomprimida» sobre qillqa-mesa-de-partes.'],
    ['Actualizar', 'descomprima el nuevo encima de esa misma carpeta (reemplazar), pulse ↻ en la extensión y recargue Qillqa (F5).'],
  ],
  firefox: [
    ['Instalar', 'en about:config ponga xpinstall.signatures.required en false; en about:addons, ⚙ → «Instalar complemento desde archivo», y permita el acceso a todos los sitios.'],
    ['Actualizar', 'instale el archivo nuevo de la misma forma, encima del anterior, y recargue Qillqa (F5).'],
  ],
}

/** Baja la extensión para Chrome o Edge (.zip) o para Zen o Firefox (.xpi); devuelve el nombre del archivo.
 * Directo a Descargas (2026-10-18): la cascada de carpetas de los PDF fallaba con el mensaje crudo del navegador si
 * la carpeta recordada ya no existía, y Chrome descomprime el zip desde Descargas. */
export const descargarExtension = (firefox: boolean) =>
  descargarDirecto(
    firefox ? '/api/mesa/extension.zip?navegador=firefox' : '/api/mesa/extension.zip',
    firefox ? 'qillqa-mesa-de-partes.xpi' : 'qillqa-mesa-de-partes.zip',
  )

/** Botón de descarga para este navegador, el enlace para el otro y los pasos. */
export function InstalarExtension({ alError, alDescargar }: { alError?: (texto: string) => void; alDescargar?: (nombre: string) => void }) {
  const [otro, setOtro] = useState(false)
  const ff = esFirefox() !== otro
  const descargar = () =>
    void descargarExtension(ff)
      .then((nombre) => alDescargar?.(nombre))
      .catch((e) => alError?.(e instanceof Error ? e.message : 'No se pudo descargar.'))
  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
        <Button variant="contained" startIcon={<DownloadOutlinedIcon />} onClick={descargar}>
          Descargar para {ff ? 'Zen o Firefox' : 'Chrome o Edge'}
        </Button>
        <Link component="button" type="button" variant="body2" onClick={() => setOtro((v) => !v)}>
          ¿Usa {ff ? 'Chrome o Edge' : 'Zen o Firefox'}?
        </Link>
      </Box>
      <Box sx={{ mt: 1.5, color: PALETA.textoSecundario, fontSize: 14, display: 'grid', gap: 0.5 }}>
        {(ff ? PASOS.firefox : PASOS.chrome).map(([accion, texto]) => (
          <Box key={accion}><Box component="b" sx={{ color: 'text.primary', fontWeight: 600 }}>{accion}:</Box> {texto}</Box>
        ))}
      </Box>
    </Box>
  )
}

/** Aviso que aparece al abrir una mesa de partes sin la extensión. «Usar la ventana de apoyo»
 *  abre la ventana flotante como respaldo (el clic permite abrirla). */
export function DialogoInstalarExtension({ abierto, alCerrar, alUsarVentana }: { abierto: boolean; alCerrar: () => void; alUsarVentana?: () => void }) {
  const [error, setError] = useState('')
  return (
    <Dialog open={abierto} onClose={alCerrar} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <ExtensionOutlinedIcon color="primary" /> Instale la extensión de Qillqa (una sola vez)
      </DialogTitle>
      <DialogContent>
        <Typography sx={{ mb: 2 }}>
          Con ella, los datos y el acceso aparecen <b>dentro de la página de la mesa</b>, listos para usar.
        </Typography>
        <InstalarExtension alError={setError} />
        {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap', gap: 1 }}>
        {alUsarVentana && (
          <Button startIcon={<PictureInPictureAltOutlinedIcon />} onClick={() => { alUsarVentana(); alCerrar() }}>
            Por ahora, usar la ventana de apoyo
          </Button>
        )}
        <Button onClick={() => (extensionInstalada() ? alCerrar() : window.location.reload())}>Ya la instalé</Button>
        <Button onClick={alCerrar}>Ahora no</Button>
      </DialogActions>
    </Dialog>
  )
}
