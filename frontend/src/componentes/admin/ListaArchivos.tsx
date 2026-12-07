/**
 * Una lista de archivos con casillas (2026-11-23, Edison: «casillas por elemento, elegir todo, filtros por tipo, fecha y
 * tamaño, y una barra fija con “n elegidos · X MB”»). La usan Archivos del chat, la Mediateca, Recibidos sin ficha y la
 * Papelera de Datos y almacenamiento. Los filtros son una fila de listas (nada de nubes de pastillas); «Elegir todo» toma lo
 * que se ve con los filtros puestos. La barra de abajo queda fija al bajar por la lista y lleva las acciones de quien la usa.
 * Lo puro, en filtrosArchivos.ts.
 */
import { useEffect, useMemo, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import LinearProgress from '@mui/material/LinearProgress'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import InsertDriveFileOutlinedIcon from '@mui/icons-material/InsertDriveFileOutlined'
import { ESCALA, PESO, RADIO } from '../../diseno'
import { PALETA } from '../../paleta'
import { SIN_FILTROS, TIPOS, alternarTodos, filtrar, ordenar, sumaElegidos, type FiltrosArchivos, type Orden, type Tipo } from './filtrosArchivos'
import { legible } from './tamanos'

export interface FilaArchivo { id: string; nombre: string; bytes: number; fecha: string | null; miniatura: string | null; detalle: string }

const fechaCorta = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('es-PE', { day: 'numeric', month: 'short', year: 'numeric' }) : 'sin fecha')

/** La miniatura de un archivo (las imágenes piden la sesión: se traen como blob, con el caché de la Mediateca). */
export function Miniatura({ ruta }: { ruta: string | null }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!ruta) return
    let vivo = true
    import('@qillqa/rikchay/publico').then((m) => m.traerImagen(ruta)).then((u) => vivo && setUrl(u)).catch(() => {})
    return () => { vivo = false }
  }, [ruta])
  return (
    <Box sx={{ width: 48, height: 48, flex: '0 0 48px', borderRadius: `${RADIO.pequeno}px`, bgcolor: PALETA.superficieMedia, overflow: 'hidden',
      display: 'flex', alignItems: 'center', justifyContent: 'center', color: PALETA.textoTenue }}>
      {url ? <img src={url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <InsertDriveFileOutlinedIcon fontSize="small" />}
    </Box>
  )
}

export default function ListaArchivos({ filas, elegidos, alElegir, acciones, ordenable = false, vacio = 'Nada aquí.' }: {
  filas: FilaArchivo[] | null
  elegidos: Set<string>
  alElegir: (s: Set<string>) => void
  /** Los botones de la barra fija (reciben cuántos y cuánto hay elegido). */
  acciones: (n: number, bytes: number) => React.ReactNode
  ordenable?: boolean
  vacio?: string
}) {
  const [f, setF] = useState<FiltrosArchivos>(SIN_FILTROS)
  const [orden, setOrden] = useState<Orden>('recientes')
  const visibles = useMemo(() => {
    const xs = filtrar(filas ?? [], f)
    return ordenable ? ordenar(xs, orden) : xs
  }, [filas, f, orden, ordenable])
  const { n, bytes } = sumaElegidos(filas ?? [], elegidos)
  const todos = visibles.length > 0 && visibles.every((x) => elegidos.has(x.id))
  const alternar = (id: string) => { const s = new Set(elegidos); if (s.has(id)) s.delete(id); else s.add(id); alElegir(s) }
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 1, mb: 1 }}>
        {ordenable && (
          <TextField select size="small" label="Ordenar" value={orden} onChange={(e) => setOrden(e.target.value as Orden)}>
            <MenuItem value="recientes">Más recientes primero</MenuItem>
            <MenuItem value="antiguos">Más antiguos primero</MenuItem>
            <MenuItem value="grandes">Más grandes primero</MenuItem>
          </TextField>
        )}
        <TextField select size="small" label="Tipo" value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value as Tipo })}>
          {TIPOS.map((t) => <MenuItem key={t.id} value={t.id}>{t.nombre}</MenuItem>)}
        </TextField>
        <TextField size="small" type="date" label="Anteriores al" value={f.antesDe} onChange={(e) => setF({ ...f, antesDe: e.target.value })} InputLabelProps={{ shrink: true }} />
        <TextField select size="small" label="Tamaño" value={f.minMb} onChange={(e) => setF({ ...f, minMb: Number(e.target.value) })}>
          {[0, 1, 5, 10, 50, 100].map((mb) => <MenuItem key={mb} value={mb}>{mb ? `${mb} MB o más` : 'Cualquiera'}</MenuItem>)}
        </TextField>
      </Box>
      {!filas && <LinearProgress />}
      {filas && visibles.length === 0 && <Typography variant="body2" color="text.secondary" sx={{ py: 1 }}>{filas.length ? 'Nada con estos filtros.' : vacio}</Typography>}
      {visibles.length > 0 && (
        <Box component="label" sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.25, borderBottom: '1px solid', borderColor: PALETA.borde, cursor: 'pointer' }}>
          <Checkbox checked={todos} indeterminate={!todos && visibles.some((x) => elegidos.has(x.id))} onChange={() => alElegir(alternarTodos(visibles, elegidos))}
            inputProps={{ 'aria-label': 'Elegir todo lo que se ve' }} />
          <Typography sx={{ fontSize: ESCALA.nota, fontWeight: PESO.destacado }}>Elegir todo ({visibles.length} · {legible(visibles.reduce((s, x) => s + x.bytes, 0))})</Typography>
        </Box>
      )}
      {visibles.map((x) => (
        <Box key={x.id} component="label" sx={{ display: 'flex', gap: 1.25, alignItems: 'center', py: 0.75, borderBottom: '1px solid', borderColor: PALETA.borde, cursor: 'pointer' }}>
          <Checkbox checked={elegidos.has(x.id)} onChange={() => alternar(x.id)} inputProps={{ 'aria-label': `Elegir ${x.nombre}` }} />
          <Miniatura ruta={x.miniatura} />
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography sx={{ fontSize: ESCALA.base, overflowWrap: 'anywhere' }}>{x.nombre}</Typography>
            <Typography sx={{ fontSize: ESCALA.pequeno, color: PALETA.textoSecundario }}>{legible(x.bytes)} · {fechaCorta(x.fecha)} · {x.detalle}</Typography>
          </Box>
        </Box>
      ))}
      {/* La barra fija: lo elegido y sus acciones, siempre a la vista al bajar por la lista. */}
      <Box sx={{ position: 'sticky', bottom: 0, mt: 1, py: 1, px: 1.5, display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap',
        bgcolor: 'background.paper', borderTop: '1px solid', borderColor: PALETA.borde, zIndex: 1 }}>
        <Typography sx={{ fontSize: ESCALA.nota, fontWeight: PESO.destacado, mr: 'auto' }}>{n ? `${n} elegido${n === 1 ? '' : 's'} · ${legible(bytes)}` : 'Nada elegido'}</Typography>
        {n > 0 && <Button size="small" color="inherit" onClick={() => alElegir(new Set())}>Quitar la selección</Button>}
        {acciones(n, bytes)}
      </Box>
    </Box>
  )
}
