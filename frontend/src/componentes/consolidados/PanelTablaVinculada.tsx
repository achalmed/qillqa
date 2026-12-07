/**
 * EL PANEL DE UNA TABLA VINCULADA (2026-11-12; pieza del anfitrión `consolidados.PanelTabla`; `/api/consolidados/documentos/*`).
 *
 * Edison: «desde el documento también se puede agregar filas por CUI, reordenar, quitar y agregar columnas (en los dos
 * sentidos, complementarios)». Lo abre el editor de Gestión documental desde una tabla con `consolidado`: cada cambio es una
 * OPERACIÓN sobre la última versión del consolidado del documento (no pisa lo que otro cambió en Consolidados) y vuelve la
 * tabla nueva, que el editor pone en el lugar de la vieja (`alCambiar`). Las filas y las columnas son listas ordenadas con
 * flechas (nada de nubes de pastillas); lo quitado se ve aparte y se devuelve de un toque. «Abrir en Consolidados» lleva al
 * Generador del mismo consolidado (filtros, orden, todo lo demás). Firmado el documento, se ve pero no se cambia.
 */
import { useCallback, useEffect, useState } from 'react'
import Alert from '@mui/material/Alert'
import Autocomplete from '@mui/material/Autocomplete'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import FormControlLabel from '@mui/material/FormControlLabel'
import IconButton from '@mui/material/IconButton'
import LinearProgress from '@mui/material/LinearProgress'
import Switch from '@mui/material/Switch'
import TextField from '@mui/material/TextField'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward'
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward'
import CloseIcon from '@mui/icons-material/Close'
import OpenInNewIcon from '@mui/icons-material/OpenInNew'
import { ListaCatalogo } from '@qillqa/tiqsi'
import { api } from '../../api'
import { confirmar, pedirTexto } from '../Dialogos'
import Agregar from './Agregar'
import type { NodoTabla, RespuestaVinculado } from '../../consolidados'

type Op = { op: string; id?: string; a?: number; columnas?: string[]; campo?: string; texto?: string; valor?: boolean }

const titulo = (t: string) => <Typography variant="overline" color="text.secondary" sx={{ letterSpacing: 0.6, display: 'block', mt: 1.5, mb: 0.5 }}>{t}</Typography>

function Fila({ n, texto, linea, acciones }: { n?: number; texto: string; linea?: string; acciones: React.ReactNode }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.5, borderBottom: '1px solid', borderColor: 'divider', minHeight: 40 }}>
      {n !== undefined && <Typography variant="body2" color="text.secondary" sx={{ width: 24, textAlign: 'right', flexShrink: 0 }}>{n}</Typography>}
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="body2" noWrap title={texto}>{texto}</Typography>
        {linea && <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>{linea}</Typography>}
      </Box>
      <Box sx={{ display: 'flex', flexShrink: 0 }}>{acciones}</Box>
    </Box>
  )
}

export default function PanelTablaVinculada({ consolidado, abierto, alCerrar, alCambiar, alDesvincular, alAvisar }: {
  /** El id del consolidado del documento (el atributo `consolidado` de la tabla). */
  consolidado: string | number
  abierto: boolean
  alCerrar: () => void
  /** La tabla nueva y su versión: el editor la pone en lugar de la vieja. */
  alCambiar: (nodo: NodoTabla, version: number) => void
  /** Desvinculado (o ya no existe): el editor quita el vínculo y la tabla queda como foto. */
  alDesvincular: () => void
  alAvisar?: (texto: string, error?: boolean) => void
}) {
  const tema = useTheme()
  const celular = useMediaQuery(tema.breakpoints.down('sm'))
  const [datos, setDatos] = useState<RespuestaVinculado | null>(null)
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const avisar = useCallback((t: string, e?: boolean) => (alAvisar ? alAvisar(t, e) : e ? setError(t) : undefined), [alAvisar])
  const puedeEscribir = localStorage.getItem('qillqa_rol') !== 'invitado'

  useEffect(() => {
    if (!abierto) return
    setError('')
    api<RespuestaVinculado>(`/api/consolidados/documentos/${consolidado}`).then(setDatos).catch((e) => {
      if (e instanceof Error && /no está vinculado/.test(e.message)) { alDesvincular(); alCerrar(); avisar('Esa tabla ya no está vinculada: queda como está.') } else setError(e instanceof Error ? e.message : 'No se pudo leer el consolidado.')
    })
  }, [abierto, consolidado]) // eslint-disable-line react-hooks/exhaustive-deps

  const operar = async (op: Op) => {
    setOcupado(true)
    setError('')
    try {
      const r = await api<RespuestaVinculado>(`/api/consolidados/documentos/${consolidado}/operar`, { method: 'POST', body: JSON.stringify(op) })
      setDatos(r)
      alCambiar(r.nodo, r.consolidado.version)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cambiar la tabla.')
    } finally {
      setOcupado(false)
    }
  }
  const desvincular = async () => {
    if (!(await confirmar('¿Desvincular la tabla? Queda como está y ya no se pone al día con su consolidado.', { aceptar: 'Desvincular' }))) return
    try {
      await api(`/api/consolidados/documentos/${consolidado}`, { method: 'DELETE' })
      alDesvincular()
      alCerrar()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo desvincular.')
    }
  }

  const c = datos?.consolidado
  const congelado = Boolean(c?.congelado) || !puedeEscribir
  const visibles = datos?.filas.filter((f) => !f.quitada) ?? []
  const quitadas = datos?.filas.filter((f) => f.quitada) ?? []
  const columnas = c?.configuracion.columnas ?? []
  const campos = datos?.fuente.campos ?? []
  const etiqueta = (k: string) => c?.tabla.rotulos[k] || campos.find((x) => x.clave === k)?.etiqueta || k
  const mover = (lista: string[], i: number, d: number) => { const l = [...lista]; const [x] = l.splice(i, 1); l.splice(i + d, 0, x); return l }
  const sinCongelar = (n: React.ReactNode) => (congelado ? null : n)

  return (
    <Dialog open={abierto} onClose={alCerrar} fullWidth maxWidth="sm" fullScreen={celular}>
      <DialogTitle sx={{ pr: 6 }}>
        {c?.nombre ?? 'Tabla vinculada'}
        {c && <Typography variant="body2" color="text.secondary">{datos?.fuente.nombre} · versión {c.version}{c.congelado ? ' · documento firmado, la tabla no cambia' : ''}</Typography>}
        <IconButton aria-label="Cerrar" onClick={alCerrar} sx={{ position: 'absolute', right: 8, top: 8 }}><CloseIcon /></IconButton>
      </DialogTitle>
      {(ocupado || !datos) && !error && <LinearProgress />}
      <DialogContent dividers sx={{ px: { xs: 2, sm: 3 } }}>
        {error && <Alert severity="error" onClose={() => setError('')} sx={{ mb: 1 }}>{error}</Alert>}
        {datos && c && (
          <>
            <Typography variant="body2" color="text.secondary">
              La tabla sale de este consolidado: lo que cambie aquí o en Consolidados llega a la tabla. Lo escrito a mano en sus celdas se reemplaza.
            </Typography>

            {titulo(`Filas (${visibles.length})`)}
            {visibles.map((f, i) => (
              <Fila key={f.id} n={i + 1} texto={f.rotulo} acciones={sinCongelar(<>
                <Tooltip title="Subir"><span><IconButton size="small" aria-label={`Subir ${f.rotulo}`} disabled={ocupado || i === 0} onClick={() => void operar({ op: 'mover', id: f.id, a: i - 1 })}><ArrowUpwardIcon fontSize="small" /></IconButton></span></Tooltip>
                <Tooltip title="Bajar"><span><IconButton size="small" aria-label={`Bajar ${f.rotulo}`} disabled={ocupado || i === visibles.length - 1} onClick={() => void operar({ op: 'mover', id: f.id, a: i + 1 })}><ArrowDownwardIcon fontSize="small" /></IconButton></span></Tooltip>
                <Tooltip title="Quitar de la tabla"><span><IconButton size="small" aria-label={`Quitar ${f.rotulo}`} disabled={ocupado} onClick={() => void operar({ op: 'quitar', id: f.id })}><CloseIcon fontSize="small" /></IconButton></span></Tooltip>
              </>)} />
            ))}
            {!visibles.length && <Typography variant="body2" color="text.secondary">Ninguna fila con estos filtros.</Typography>}
            {!congelado && datos.fuente.agregar && (
              <Box sx={{ mt: 1.5 }}>
                <Agregar fuente={datos.fuente.clave} etiqueta={datos.fuente.agregar} presentes={visibles.map((f) => f.id)} alAvisar={avisar}
                  alAgregar={(id) => void operar({ op: 'agregar', id })} />
              </Box>
            )}

            {quitadas.length > 0 && (
              <>
                {titulo(`Quitadas (${quitadas.length})`)}
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.5 }}>
                  Las de la plantilla que no van en este documento. {congelado ? '' : 'Toque una para devolverla a la tabla.'}
                </Typography>
                <ListaCatalogo compacto placeholder="Buscar entre las quitadas" vacio="Ninguna."
                  items={quitadas.map((f) => ({ clave: f.id, titulo: f.rotulo, deshabilitado: congelado || ocupado }))}
                  alElegir={(item) => { if (!congelado) void operar({ op: 'devolver', id: item.clave }) }} />
              </>
            )}

            {titulo(`Columnas (${columnas.length})`)}
            {columnas.map((k, i) => (
              <Fila key={k} texto={etiqueta(k)} linea={c.tabla.rotulos[k] ? campos.find((x) => x.clave === k)?.etiqueta : undefined} acciones={sinCongelar(<>
                <Tooltip title="Cambiar el rótulo en este documento">
                  <Button size="small" disabled={ocupado} onClick={async () => {
                    const t = await pedirTexto('Rótulo de la columna en este documento (vacío: el de siempre)', { inicial: c.tabla.rotulos[k] ?? etiqueta(k) })
                    if (t !== null) await operar({ op: 'rotulo', campo: k, texto: t })
                  }}>Rótulo</Button>
                </Tooltip>
                <Tooltip title="A la izquierda"><span><IconButton size="small" aria-label={`Mover ${etiqueta(k)} a la izquierda`} disabled={ocupado || i === 0} onClick={() => void operar({ op: 'columnas', columnas: mover(columnas, i, -1) })}><ArrowUpwardIcon fontSize="small" /></IconButton></span></Tooltip>
                <Tooltip title="A la derecha"><span><IconButton size="small" aria-label={`Mover ${etiqueta(k)} a la derecha`} disabled={ocupado || i === columnas.length - 1} onClick={() => void operar({ op: 'columnas', columnas: mover(columnas, i, 1) })}><ArrowDownwardIcon fontSize="small" /></IconButton></span></Tooltip>
                <Tooltip title="Quitar la columna"><span><IconButton size="small" aria-label={`Quitar la columna ${etiqueta(k)}`} disabled={ocupado || columnas.length < 2} onClick={() => void operar({ op: 'columnas', columnas: columnas.filter((x) => x !== k) })}><CloseIcon fontSize="small" /></IconButton></span></Tooltip>
              </>)} />
            ))}
            {!congelado && (
              <Autocomplete size="small" sx={{ mt: 1.5 }} disabled={ocupado} value={null} blurOnSelect
                options={campos.filter((x) => !columnas.includes(x.clave))} getOptionLabel={(x) => x.etiqueta}
                onChange={(_, x) => { if (x) void operar({ op: 'columnas', columnas: [...columnas, x.clave] }) }}
                renderInput={(p) => <TextField {...p} placeholder="Agregar una columna" inputProps={{ ...p.inputProps, 'aria-label': 'Agregar una columna' }} />} />
            )}

            {titulo('Presentación')}
            <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
              <FormControlLabel control={<Switch checked={c.tabla.numerar} disabled={congelado || ocupado} onChange={(e) => void operar({ op: 'numerar', valor: e.target.checked })} />} label="Columna N°" />
              <FormControlLabel control={<Switch checked={c.tabla.total} disabled={congelado || ocupado} onChange={(e) => void operar({ op: 'total', valor: e.target.checked })} />} label="Fila del total" />
            </Box>
          </>
        )}
      </DialogContent>
      <DialogActions sx={{ px: { xs: 2, sm: 3 }, flexWrap: 'wrap', gap: 1 }}>
        {c && !congelado && <Button color="inherit" onClick={() => void desvincular()} sx={{ mr: 'auto' }}>Desvincular</Button>}
        {c && <Button startIcon={<OpenInNewIcon fontSize="small" />} href={`/consolidados?vista=generador&d=${c.id}`} target="_blank" rel="noopener">Filtros y orden en Consolidados</Button>}
        <Button variant="contained" disableElevation onClick={alCerrar}>Listo</Button>
      </DialogActions>
    </Dialog>
  )
}
