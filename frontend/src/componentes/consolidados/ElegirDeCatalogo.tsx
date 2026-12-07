/**
 * ELEGIR DE UN CATÁLOGO (2026-11-19). Edison: «que los usuarios puedan generar ese tipo de tablas y gráficos de manera
 * sencilla». Un campo que declara su catálogo (Tiqsi `Campo.catalogo`: la clave de una serie del Observatorio se elige entre
 * las variables) se elige de una lista con buscador y por grupo, sin escribir su nombre exacto. Lo elegido se guarda como
 * el filtro `en` por su VALOR (la clave, que no cambia si datafw renombra la variable) con sus nombres en `etiquetas`, para
 * leerlo y describirlo. La lista sale del motor de siempre (`POST /api/consolidados/ejecutar` sobre la fuente del catálogo).
 */
import { useEffect, useMemo, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import LinearProgress from '@mui/material/LinearProgress'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import { ListaCatalogo } from '@qillqa/tiqsi'
import { api } from '../../api'
import type { Campo, Ejecucion, Filtro, Fuente } from '../../consolidados'

interface Opcion { valor: string; nombre: string; grupo: string; meta: string }

// Lo que se muestra de cada opción, si el catálogo lo tiene (la unidad, hasta cuándo hay dato, en cuántos territorios).
const DETALLE = ['unidad', 'hasta', 'n_territorios']

export default function ElegirDeCatalogo({ campo, fuentes, filtro, alCambiar }: {
  campo: Campo
  fuentes: Fuente[]
  /** El filtro `en` sobre este campo que ya está puesto, si lo hay. */
  filtro?: Filtro
  /** El filtro nuevo (o null: no filtrar por este campo). */
  alCambiar: (f: Filtro | null) => void
}) {
  const celular = useMediaQuery(useTheme().breakpoints.down('sm'))
  const [abierto, setAbierto] = useState(false)
  const [opciones, setOpciones] = useState<Opcion[] | null>(null)
  const [error, setError] = useState('')
  const elegidos = useMemo(() => (Array.isArray(filtro?.valor) ? (filtro!.valor as unknown[]).map(String) : []), [filtro])
  const [marca, setMarca] = useState<string[]>(elegidos)
  const catalogo = fuentes.find((f) => f.clave === campo.catalogo)
  const valor = campo.catalogo_valor || 'clave'
  const etiqueta = campo.catalogo_etiqueta || 'nombre'
  const grupo = campo.catalogo_grupo || ''
  const nombreDe = useMemo(() => {
    const m = new Map<string, string>()
    ;(filtro?.etiquetas ?? []).forEach((n, i) => { if (elegidos[i]) m.set(elegidos[i], n) })
    for (const o of opciones ?? []) m.set(o.valor, o.nombre)
    return m
  }, [filtro, elegidos, opciones])
  const titulo = campo.etiqueta_filtro || campo.etiqueta

  useEffect(() => {
    if (!abierto || opciones || !catalogo) return
    const detalle = DETALLE.filter((k) => catalogo.campos.some((c) => c.clave === k))
    const columnas = [valor, etiqueta, ...(grupo ? [grupo] : []), ...detalle]
    api<Ejecucion>('/api/consolidados/ejecutar', {
      method: 'POST',
      body: JSON.stringify({ fuente: catalogo.clave, columnas, filtros: [], orden: [...(grupo ? [{ campo: grupo }] : []), { campo: etiqueta }], limite: 5000 }),
    }).then((r) => {
      const i = (k: string) => columnas.indexOf(k)
      setOpciones(r.resultado.filas.map((f) => ({
        valor: String(f[i(valor)] ?? ''), nombre: String(f[i(etiqueta)] ?? ''), grupo: grupo ? String(f[i(grupo)] ?? '') : '',
        meta: [detalle.includes('unidad') ? String(f[i('unidad')] ?? '') : '', detalle.includes('hasta') && f[i('hasta')] ? `hasta ${String(f[i('hasta')])}` : '',
          detalle.includes('n_territorios') && Number(f[i('n_territorios')]) > 1 ? `${String(f[i('n_territorios')])} territorios` : ''].filter(Boolean).join(' · '),
      })).filter((o) => o.valor && o.nombre))
    }).catch((e) => setError(e instanceof Error ? e.message : 'No se pudo leer la lista.'))
  }, [abierto, opciones, catalogo, valor, etiqueta, grupo])

  const abrir = () => { setMarca(elegidos); setAbierto(true) }
  const usar = () => {
    setAbierto(false)
    alCambiar(marca.length ? { campo: campo.clave, op: 'en', valor: marca, etiquetas: marca.map((v) => nombreDe.get(v) ?? v) } : null)
  }
  const alternar = (v: string) => setMarca((m) => (m.includes(v) ? m.filter((x) => x !== v) : [...m, v]))
  if (!catalogo) return null

  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap', py: 0.5 }}>
      <Box sx={{ flex: '1 1 220px', minWidth: 0 }}>
        <Typography sx={{ fontWeight: 600, fontSize: 13 }}>{titulo}</Typography>
        <Typography variant="caption" color="text.secondary" component="div">
          {elegidos.length ? elegidos.map((v) => nombreDe.get(v) ?? v).join(' · ') : `Elija de la lista de ${catalogo.nombre.toLowerCase()}`}
        </Typography>
      </Box>
      <Box sx={{ display: 'flex', gap: 1 }}>
        {elegidos.length > 0 && <Button size="small" color="inherit" onClick={() => alCambiar(null)}>Quitar</Button>}
        <Button size="small" variant="outlined" onClick={abrir}>{elegidos.length ? 'Cambiar' : 'Elegir'}</Button>
      </Box>

      <Dialog open={abierto} onClose={() => setAbierto(false)} fullWidth maxWidth="sm" fullScreen={celular}>
        <DialogTitle>Elegir {titulo.toLowerCase()}</DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
          <Typography variant="caption" color="text.secondary" component="div">
            {marca.length ? `${marca.length} elegida${marca.length === 1 ? '' : 's'}: ${marca.map((v) => nombreDe.get(v) ?? v).join(' · ')}` : 'Busque por nombre o por categoría y marque las que entran en el cuadro.'}
          </Typography>
          {!opciones && !error && <LinearProgress />}
          {error && <Typography variant="body2" color="error">{error}</Typography>}
          {opciones && (
            <ListaCatalogo buscar gruposCerrados placeholder={`Buscar entre ${opciones.length} ${catalogo.objeto === 'variable' ? 'variables' : 'opciones'}`}
              alElegir={(i) => alternar(i.clave)}
              // El nombre entero (las variables se distinguen al final: «… 6 a 35 meses» y «… 6 a 59 meses»); el detalle, debajo.
              items={opciones.map((o) => ({ clave: o.valor, titulo: o.nombre, grupo: o.grupo || undefined, activo: marca.includes(o.valor),
                descripcion: [marca.includes(o.valor) ? 'Elegida' : '', o.meta].filter(Boolean).join(' · ') }))} />
          )}
        </DialogContent>
        <DialogActions>
          {marca.length > 0 && <Button color="inherit" onClick={() => setMarca([])} sx={{ mr: 'auto' }}>Desmarcar todas</Button>}
          <Button color="inherit" onClick={() => setAbierto(false)}>Cancelar</Button>
          <Button variant="contained" onClick={usar} disabled={!opciones}>{marca.length ? `Usar ${marca.length}` : 'Sin elegir'}</Button>
        </DialogActions>
      </Dialog>
    </Box>
  )
}
