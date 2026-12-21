/**
 * AVISOS Y SONIDOS en Mi perfil (2026-10-13). Tres filas, como en los ajustes de Telegram:
 *   · «Avisos en este dispositivo»: activar o desactivar los avisos push (`avisosPush.ts`, de la plataforma), con
 *     el estado en palabras («Activos», «Bloqueados en el navegador…») y «Enviar uno de prueba».
 *   · «Qué avisos le llegan» (2026-12-21): las clases, una por línea, con su interruptor. Son de la CUENTA (valen en
 *     todos sus dispositivos) y solo deciden el aviso del teléfono: la campana los guarda todos.
 *   · «Sonidos de Qillqa»: el interruptor de los sonidos propios (`chat/sonidos.ts`); al encenderlo
 *     suena la firma de llegada para reconocerla.
 * Activar y los sonidos valen para ESTE dispositivo (el celular y la computadora se configuran cada uno).
 */
import { useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import CircularProgress from '@mui/material/CircularProgress'
import Collapse from '@mui/material/Collapse'
import Switch from '@mui/material/Switch'
import Typography from '@mui/material/Typography'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import FilterListIcon from '@mui/icons-material/FilterList'
import NotificationsActiveOutlinedIcon from '@mui/icons-material/NotificationsActiveOutlined'
import VolumeUpOutlinedIcon from '@mui/icons-material/VolumeUpOutlined'
import { alLlegarLecturaNueva, api } from '../../api'
import { resumenClases, type ClaseAvisoPush } from '../../clasesAvisos'
import { PALETA } from '../../paleta'
import { activarAvisos, desactivarAvisos, estadoAvisos, probarAvisos, TEXTO_ESTADO, type EstadoAvisos } from '../../avisosPush'
import { ponerSonidos, sonarLlegada, sonidosActivos } from '@qillqa/rimay/publico'

function Renglon({ icono, etiqueta, valor, children }: { icono: React.ReactNode; etiqueta: string; valor: string; children?: React.ReactNode }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, px: 2, py: 1.25, minHeight: 60, '& + &': { borderTop: '1px solid', borderColor: 'divider' } }}>
      <Box sx={{ color: PALETA.textoTenue, display: 'flex', flexShrink: 0 }}>{icono}</Box>
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Typography sx={{ fontSize: 16, lineHeight: 1.3 }}>{etiqueta}</Typography>
        <Typography variant="caption" color="text.secondary" component="div" sx={{ lineHeight: 1.35 }}>{valor}</Typography>
      </Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexShrink: 0 }}>{children}</Box>
    </Box>
  )
}

/** «Qué avisos le llegan»: el resumen a la vista y, al tocarlo, las clases. Cada interruptor guarda solo lo suyo. */
function QueAvisos({ alAviso }: { alAviso: (texto: string) => void }) {
  const [clases, setClases] = useState<ClaseAvisoPush[] | null>(null)
  const [abierto, setAbierto] = useState(false)
  useEffect(() => {
    const cargar = () => void api<ClaseAvisoPush[]>('/api/push/clases').then(setClases).catch(() => {})
    cargar()
    // Con señal débil `api()` muestra primero lo guardado en el equipo, que puede ser la elección anterior.
    return alLlegarLecturaNueva('/api/push/clases', cargar)
  }, [])
  // Sin red y sin nada guardado no hay qué elegir: la fila no aparece.
  if (!clases) return null
  const poner = (clave: string, activa: boolean) => setClases((l) => l && l.map((c) => (c.clave === clave ? { ...c, activa } : c)))
  const cambiar = (clave: string, activa: boolean) => {
    poner(clave, activa)
    api('/api/push/clases', { method: 'PUT', body: JSON.stringify({ [clave]: activa }) }).catch(() => {
      poner(clave, !activa)
      alAviso('No se pudo cambiar.')
    })
  }
  return (
    <Box sx={{ borderTop: '1px solid', borderBottom: '1px solid', borderColor: 'divider' }}>
      <ButtonBase onClick={() => setAbierto(!abierto)} aria-expanded={abierto} aria-controls="clases-de-avisos"
        sx={{ display: 'flex', width: '100%', alignItems: 'center', gap: 2, px: 2, py: 1.25, minHeight: 60, textAlign: 'left', '&:hover': { bgcolor: PALETA.superficieTenue } }}>
        <Box sx={{ color: PALETA.textoTenue, display: 'flex', flexShrink: 0 }}><FilterListIcon /></Box>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography sx={{ fontSize: 16, lineHeight: 1.3 }}>Qué avisos le llegan</Typography>
          <Typography variant="caption" color="text.secondary" component="div" sx={{ lineHeight: 1.35 }}>{resumenClases(clases)}</Typography>
        </Box>
        <ExpandMoreIcon sx={{ color: PALETA.apagado, flexShrink: 0, transform: abierto ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }} />
      </ButtonBase>
      <Collapse in={abierto} id="clases-de-avisos">
        {clases.map((c) => (
          <Box key={c.clave} component="label" sx={{ display: 'flex', alignItems: 'center', gap: 2, pl: 7, pr: 2, py: 0.75, minHeight: 56, cursor: 'pointer', '&:hover': { bgcolor: PALETA.superficieTenue } }}>
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Typography sx={{ fontSize: 15, lineHeight: 1.3 }}>{c.nombre}</Typography>
              <Typography variant="caption" color="text.secondary" component="div" sx={{ lineHeight: 1.35 }}>{c.detalle}</Typography>
            </Box>
            <Switch checked={c.activa} onChange={(e) => cambiar(c.clave, e.target.checked)} inputProps={{ 'aria-label': c.nombre }} />
          </Box>
        ))}
        <Typography variant="caption" color="text.secondary" component="div" sx={{ pl: 7, pr: 2, pt: 0.5, pb: 1.5, lineHeight: 1.4 }}>
          Vale en todos sus dispositivos. La campana los guarda todos.
        </Typography>
      </Collapse>
    </Box>
  )
}

export default function AvisosYSonidos({ alAviso }: { alAviso: (texto: string) => void }) {
  const [estado, setEstado] = useState<EstadoAvisos | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [sonidos, setSonidos] = useState(sonidosActivos())

  useEffect(() => {
    estadoAvisos().then(setEstado).catch(() => setEstado('no-soportado'))
  }, [])

  const cambiar = async () => {
    setOcupado(true)
    try {
      const e = estado === 'activo' ? await desactivarAvisos() : await activarAvisos()
      setEstado(e)
      alAviso(e === 'activo' ? 'Avisos activos en este dispositivo.' : e === 'inactivo' ? 'Avisos desactivados.' : TEXTO_ESTADO[e])
    } catch (err) {
      alAviso(err instanceof Error ? err.message : 'No se pudo cambiar.')
    } finally {
      setOcupado(false)
    }
  }
  const probar = async () => {
    setOcupado(true)
    try {
      const n = await probarAvisos()
      alAviso(n ? 'Aviso de prueba enviado.' : 'Ningún dispositivo aceptó el aviso: vuelva a activarlos.')
    } catch (err) {
      alAviso(err instanceof Error ? err.message : 'No se pudo enviar.')
    } finally {
      setOcupado(false)
    }
  }
  const alternarSonidos = (v: boolean) => {
    setSonidos(v)
    ponerSonidos(v)
    if (v) sonarLlegada()
  }
  const sePuede = estado === 'activo' || estado === 'inactivo'

  return (
    <>
      <Renglon icono={<NotificationsActiveOutlinedIcon />} etiqueta="Avisos en este dispositivo" valor={estado ? TEXTO_ESTADO[estado] : 'Revisando…'}>
        {ocupado && <CircularProgress size={18} />}
        {estado === 'activo' && <Button size="small" disabled={ocupado} onClick={() => void probar()} sx={{ textTransform: 'none', minWidth: 0 }}>Probar</Button>}
        {sePuede && (
          <Button size="small" variant={estado === 'activo' ? 'text' : 'contained'} disableElevation disabled={ocupado} onClick={() => void cambiar()}
            sx={{ textTransform: 'none', borderRadius: 999, px: 1.5, color: estado === 'activo' ? 'text.secondary' : undefined }}>
            {estado === 'activo' ? 'Desactivar' : 'Activar'}
          </Button>
        )}
      </Renglon>
      <QueAvisos alAviso={alAviso} />
      <Renglon icono={<VolumeUpOutlinedIcon />} etiqueta="Sonidos de Qillqa" valor={sonidos ? 'Al enviar y al llegar un mensaje' : 'Apagados en este dispositivo'}>
        <Switch checked={sonidos} onChange={(e) => alternarSonidos(e.target.checked)} inputProps={{ 'aria-label': 'Sonidos de Qillqa' }} />
      </Renglon>
    </>
  )
}
