/**
 * EL TABLERO DE VIGENCIAS (`/directorio?pestana=vigencias`), en tres vistas: qué actualizar primero, lo que las fuentes
 * oficiales publicaron y nadie ha revisado, y qué documentos le tocan a cada clase de entidad.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import LinearProgress from '@mui/material/LinearProgress'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import ButtonBase from '@mui/material/ButtonBase'
import TaskAltOutlinedIcon from '@mui/icons-material/TaskAltOutlined'
import TuneOutlinedIcon from '@mui/icons-material/TuneOutlined'
import { FICHA, FilaTeselas, Tesela, VacioFicha } from '@qillqa/tiqsi'
import { Segmentado } from '@qillqa/tiqsi/estilo'
import { api } from '../../../api'
import { esAdmin } from '../../../navegacion'
import type { Institucion } from '../../../directorio'
import AccionesDeDato, { type AccionesDeVigencia } from './AccionesDeDato'
import AjustesVigencia from './AjustesVigencia'
import { MarcaFase } from './MarcaFase'
import MatrizDocumentos from './MatrizDocumentos'
import { ListaNovedades } from './Novedades'
import { lineaDe, NOMBRE_FASE, primero, sumar, type Fase, type Novedad, type Vigencias } from './vigencia'

type Vista = 'primero' | 'publicado' | 'documentos'
const TESELAS: Fase[] = ['vencido', 'por_vencer', 'por_revisar', 'sin_fecha', 'falta', 'al_dia']
const redondo = { '& .MuiInputBase-root': { borderRadius: 999, bgcolor: 'background.paper' } }

export default function TableroVigencias({ vigencias, porId, ids, version, alAbrir, accionesDe, alCambio, alAvisar }: {
  vigencias: Vigencias
  porId: Map<number, Institucion>
  /** Las que casan con el buscador; `null`, todas. */
  ids: Set<number> | null
  version: number
  alAbrir: (id: number) => void
  accionesDe: (i: Institucion) => AccionesDeVigencia
  alCambio: () => void
  alAvisar: (tipo: 'success' | 'error', texto: string) => void
}) {
  const [vista, setVista] = useState<Vista>(() => (new URLSearchParams(window.location.search).get('vista') === 'publicado' ? 'publicado' : 'primero'))
  const [fase, setFase] = useState<Fase | ''>('')
  const [clave, setClave] = useState('')
  const [cuantas, setCuantas] = useState(40)
  const [ajustes, setAjustes] = useState(false)
  const [novedades, setNovedades] = useState<Novedad[] | null>(null)
  const cargarNovedades = useCallback(() => {
    api<{ novedades: Novedad[] }>('/api/directorio/conocimiento/novedades').then((r) => setNovedades(r.novedades)).catch(() => setNovedades([]))
  }, [])
  useEffect(cargarNovedades, [cargarNovedades, version])
  useEffect(() => setCuantas(40), [fase, clave, ids])

  const conocidas = useMemo(() => vigencias.entidades.filter((e) => porId.has(e.id) && (!ids || ids.has(e.id))), [vigencias, porId, ids])
  const suma = useMemo(() => sumar(conocidas), [conocidas])
  const total = TESELAS.reduce((s, f) => s + suma[f], 0)
  const filas = useMemo(() => primero(conocidas, { fase, clave }, (id) => porId.get(id)?.nombre ?? ''), [conocidas, fase, clave, porId])
  // Los datos que tienen algo pendiente en la fase elegida, con cuántas entidades: la lista de «qué dato» no ofrece vacíos.
  const datos = useMemo(() => {
    const m = new Map<string, { nombre: string; n: number }>()
    for (const p of primero(conocidas, { fase, clave: '' }, () => '')) m.set(p.clave, { nombre: p.nombre, n: (m.get(p.clave)?.n ?? 0) + 1 })
    return [...m].sort((a, b) => b[1].n - a[1].n)
  }, [conocidas, fase])
  const visibles = (novedades ?? []).filter((n) => porId.has(n.institucion_id) && (!ids || ids.has(n.institucion_id)))
  const cambio = () => { alCambio(); cargarNovedades() }

  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1, mb: 1.5 }}>
        <Segmentado etiqueta="Vista" valor={vista} alElegir={(v) => setVista(v as Vista)}
          opciones={[{ v: 'primero', t: 'Qué actualizar' }, { v: 'publicado', t: visibles.length ? `Por revisar · ${visibles.length}` : 'Por revisar' }, { v: 'documentos', t: 'Documentos' }]} />
        <Button size="small" startIcon={<TuneOutlinedIcon />} onClick={() => setAjustes(true)}>Frecuencias</Button>
      </Box>

      {vista === 'primero' && (
        <>
          <FilaTeselas etiqueta="Datos de las entidades según su fase" minimo={118} sx={{ mb: { xs: 1.5, md: 2 } }}>
            {TESELAS.map((f, k) => (
              <Tesela key={f} orden={k + 1} n={suma[f]} etiqueta={NOMBRE_FASE[f]} parte={total ? suma[f] / total : 0} activa={fase === f} alerta={f === 'vencido' && suma[f] > 0}
                titulo={vigencias.fases.find((x) => x.clave === f)?.que} alPulsar={f === 'al_dia' ? undefined : () => { setFase((v) => (v === f ? '' : f)); setClave('') }} />
            ))}
          </FilaTeselas>
          <TextField select size="small" value={clave} onChange={(e) => setClave(e.target.value)} SelectProps={{ displayEmpty: true }} inputProps={{ 'aria-label': 'Dato' }} sx={{ mb: 1.5, width: { xs: '100%', sm: 380 }, ...redondo }}>
            <MenuItem value="">Todos los datos</MenuItem>
            {datos.map(([k, d]) => <MenuItem key={k} value={k} sx={{ whiteSpace: 'normal' }}>{d.nombre} · {d.n}</MenuItem>)}
          </TextField>
          <Box sx={{ ...FICHA, overflow: 'hidden' }}>
            {filas.length === 0 && <VacioFicha icono={<TaskAltOutlinedIcon />} titulo="Nada por actualizar con estos filtros." />}
            {filas.slice(0, cuantas).map((p, k) => {
              const i = porId.get(p.id)!
              return (
                <Box key={`${p.id}-${p.clave}`} sx={{ display: 'flex', alignItems: 'center', gap: 0.5, pr: { xs: 0.5, md: 1.5 }, borderTop: k ? '1px solid' : 'none', borderColor: 'divider' }}>
                  <ButtonBase onClick={() => alAbrir(p.id)} aria-label={`${i.nombre}: ${p.nombre}, ${NOMBRE_FASE[p.fase]}. Abrir su ficha`}
                    sx={{ flex: 1, minWidth: 0, display: 'grid', gridTemplateColumns: { xs: '18px 1fr', md: '18px minmax(0, 5fr) minmax(0, 4fr) minmax(0, 4fr)' }, columnGap: 1.5, alignItems: 'center', textAlign: 'left', px: { xs: 1.5, md: 2 }, py: 1, minHeight: 52, '&:hover': { bgcolor: 'action.hover' } }}>
                    <MarcaFase fase={p.fase} />
                    <Box sx={{ fontSize: 14, lineHeight: 1.35, minWidth: 0 }}>
                      <Box component="span" sx={{ fontWeight: 600 }}>{i.siglas || i.nombre}</Box>
                      {i.siglas && i.siglas !== i.nombre && <Box component="span" sx={{ color: 'text.secondary', display: { xs: 'none', md: 'inline' } }}> {i.nombre}</Box>}
                    </Box>
                    <Box sx={{ gridColumn: { xs: 2, md: 'auto' }, fontSize: { xs: 13, md: 14 }, lineHeight: 1.35 }}>{p.nombre}</Box>
                    <Box sx={{ gridColumn: { xs: 2, md: 'auto' }, fontSize: 13, color: 'text.secondary', lineHeight: 1.35 }}>{lineaDe(p)}</Box>
                  </ButtonBase>
                  <AccionesDeDato entidad={i} dato={p} {...accionesDe(i)} />
                </Box>
              )
            })}
          </Box>
          {filas.length > cuantas && <Button fullWidth onClick={() => setCuantas((n) => n + 60)} sx={{ mt: 1 }}>Mostrar más ({cuantas} de {filas.length.toLocaleString('es-PE')})</Button>}
        </>
      )}

      {vista === 'publicado' && (novedades === null ? <LinearProgress /> : (
        <>
          <Box sx={{ fontSize: 13, color: 'text.secondary', mb: 1, px: 0.5 }}>Encontrado en El Peruano, en gob.pe y en los documentos recibidos. Nada se cambió en las fichas: revíselo y cárguelo, o descártelo.</Box>
          <Box sx={{ ...FICHA, px: { xs: 1.5, md: 2 }, py: 0.5 }}>
            {visibles.length === 0
              ? <VacioFicha icono={<TaskAltOutlinedIcon />} titulo="No hay nada por revisar." />
              : <ListaNovedades novedades={visibles} conEntidad entidadDe={(id) => porId.get(id)} accionesDe={(id) => accionesDe(porId.get(id)!)} alCambio={cambio} alAvisar={alAvisar} />}
          </Box>
        </>
      ))}

      {vista === 'documentos' && <MatrizDocumentos />}
      {ajustes && <AjustesVigencia vigencias={vigencias} soloLeer={!esAdmin()} alCerrar={() => setAjustes(false)} alCambio={cambio} alAvisar={alAvisar} />}
    </Box>
  )
}
