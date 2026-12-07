/**
 * LOS MENSAJES DE ENVÍO (2026-10-31; Administración → Reglas). Edison: plantillas por finalidad (remisión, invitación,
 * coordinación, respuesta, interna) editables desde Administración, sin duplicar código. Las de fábrica viven en
 * Gestión documental (`qillqasqa/servicios/mensajes_envio.py`); aquí se cambian encima y cada cambio sube la versión,
 * que queda anotada en cada envío. Solo el administrador guarda (`PUT /api/ajustes/mensajes-envio/{finalidad}`).
 *
 * Entre llaves, las marcas: los datos que pone el sistema y los valores que la persona ajusta al enviar. Entre
 * corchetes, una frase que se omite si alguna de sus marcas queda vacía.
 */
import { useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import ChatOutlinedIcon from '@mui/icons-material/ChatOutlined'
import { api } from '../../api'
import Tarjeta from './Tarjeta'

interface Plantilla { clave: string; nombre: string; version: number; texto: string; valores: Record<string, string>; cambiada: boolean }
interface Respuesta { plantillas: Plantilla[]; datos?: string[]; editables?: string[]; etiquetas?: Record<string, string> }

// Los valores que trae cada plantilla (el saludo y el propósito se calculan al enviar).
const VALORES: [string, string][] = [
  ['presentacion', 'Presentación'],
  ['coordinacion', 'Coordinación'],
  ['coordinacion_con_reunion', 'Coordinación con reunión en la Agenda (puede usar {reunion})'],
  ['agradecimiento', 'Agradecimiento'],
  ['despedida', 'Despedida'],
]

export default function MensajesEnvio({ alAvisar }: { alAvisar: (tipo: 'success' | 'error', texto: string) => void }) {
  const [plantillas, setPlantillas] = useState<Plantilla[]>([])
  const [datos, setDatos] = useState<string[]>([])
  const [editables, setEditables] = useState<string[]>([])
  const [clave, setClave] = useState('remision')
  const [texto, setTexto] = useState('')
  const [valores, setValores] = useState<Record<string, string>>({})
  const [guardando, setGuardando] = useState(false)

  const tomar = (r: Respuesta, c = clave) => {
    setPlantillas(r.plantillas)
    if (r.datos) setDatos(r.datos)
    if (r.editables) setEditables(r.editables)
    const p = r.plantillas.find((x) => x.clave === c) ?? r.plantillas[0]
    if (p) {
      setClave(p.clave)
      setTexto(p.texto)
      setValores(p.valores)
    }
  }
  useEffect(() => {
    api<Respuesta>('/api/ajustes/mensajes-envio').then((r) => tomar(r, 'remision')).catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const actual = plantillas.find((p) => p.clave === clave)
  const elegir = (c: string) => {
    const p = plantillas.find((x) => x.clave === c)
    if (!p) return
    setClave(c)
    setTexto(p.texto)
    setValores(p.valores)
  }
  const sucia = !!actual && (texto !== actual.texto || VALORES.some(([k]) => (valores[k] ?? '') !== (actual.valores[k] ?? '')))

  const guardar = async () => {
    setGuardando(true)
    try {
      tomar(await api<Respuesta>(`/api/ajustes/mensajes-envio/${clave}`, { method: 'PUT', body: JSON.stringify({ texto, valores }) }))
      alAvisar('success', 'Plantilla guardada; los envíos nuevos usan esta versión.')
    } catch (e) {
      alAvisar('error', e instanceof Error ? e.message : 'No se pudo guardar.')
    } finally {
      setGuardando(false)
    }
  }

  const restaurar = async () => {
    setGuardando(true)
    try {
      tomar(await api<Respuesta>(`/api/ajustes/mensajes-envio/${clave}`, { method: 'DELETE' }))
      alAvisar('success', 'Plantilla de fábrica restaurada.')
    } catch (e) {
      alAvisar('error', e instanceof Error ? e.message : 'No se pudo restaurar.')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Tarjeta icono={<ChatOutlinedIcon />} titulo="Mensajes de envío"
      texto="El mensaje que el sistema prepara al enviar un documento por WhatsApp o correo, por finalidad.">
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, mt: 1 }}>
        <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
          <TextField select size="small" label="Finalidad" value={clave} onChange={(e) => elegir(e.target.value)} sx={{ minWidth: 200 }}>
            {plantillas.map((p) => <MenuItem key={p.clave} value={p.clave}>{p.nombre}</MenuItem>)}
          </TextField>
          {actual && (
            <Typography variant="caption" color="text.secondary">
              Versión {actual.version}{actual.cambiada ? ', cambiada aquí' : ', la de fábrica'}
            </Typography>
          )}
        </Box>
        <TextField size="small" label="Plantilla" value={texto} onChange={(e) => setTexto(e.target.value)} multiline minRows={6}
          inputProps={{ style: { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 13 } }} />
        <Typography variant="caption" color="text.secondary">
          Datos del sistema: {datos.map((d) => `{${d}}`).join(' ')}. Lo que se ajusta al enviar: {editables.map((d) => `{${d}}`).join(' ')}.
          Entre corchetes, una frase que se omite si le falta un dato. {'{documento}'} y {'{trabajador}'} van siempre.
        </Typography>
        {VALORES.map(([k, etiqueta]) => (
          <TextField key={k} size="small" label={etiqueta} value={valores[k] ?? ''} multiline={k.startsWith('coordinacion')}
            onChange={(e) => setValores((v) => ({ ...v, [k]: e.target.value }))} />
        ))}
        <Box sx={{ display: 'flex', gap: 1, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          {actual?.cambiada && <Button color="inherit" disabled={guardando} onClick={() => void restaurar()}>Restaurar la de fábrica</Button>}
          <Button variant="contained" disableElevation disabled={!sucia || guardando} onClick={() => void guardar()}>Guardar</Button>
        </Box>
      </Box>
    </Tarjeta>
  )
}
