/**
 * EL EXPEDIENTE CONSOLIDADO de un asunto (2026-11-08; `GET /api/consolidados/expediente?campo=&valor=`; rediseño del mismo día:
 * un buscador grande, la línea de tiempo y cada fuente en su sección plegable). Todas las fuentes que hablan de un CUI, un
 * proyecto de ley, una entidad, un distrito o un oficio, por su identificador exacto; todo junto en Excel (una hoja por
 * fuente), PDF o Markdown. Edison: «el expediente consolidado de un asunto cruzando recibidos, análisis, oficios enviados,
 * actividades de la Semana, seguimiento y la ficha del caso».
 */
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Collapse from '@mui/material/Collapse'
import InputAdornment from '@mui/material/InputAdornment'
import LinearProgress from '@mui/material/LinearProgress'
import Link from '@mui/material/Link'
import MenuItem from '@mui/material/MenuItem'
import Select from '@mui/material/Select'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import FolderOpenOutlinedIcon from '@mui/icons-material/FolderOpenOutlined'
import PictureAsPdfOutlinedIcon from '@mui/icons-material/PictureAsPdfOutlined'
import SearchIcon from '@mui/icons-material/Search'
import { PALETA, tablaMarkdown } from '@qillqa/tiqsi'
import { api } from '../../api'
import { copiarTexto } from '../../pegar'
import { descargarPost } from './descargas'
import { TablaConsolidado } from './Resultado'
import { FranjaCifras } from './piezas'
import { fechaCorta, formatear, tablaDe, type Ejecucion } from '../../consolidados'

interface Expediente { campo: string; asunto: string; valor: string; secciones: Ejecucion[]; total: number }
interface Hito { fecha: string; fuente: string; texto: string; enlace: string }

const AYUDA: Record<string, string> = {
  cui: 'CUI de siete dígitos, por ejemplo 2519492', pl: 'Número del proyecto de ley, por ejemplo 01234/2025-CR', entidad: 'Nombre exacto de la entidad',
  distrito: 'Nombre del distrito, por ejemplo Tambo', provincia: 'Nombre de la provincia, por ejemplo La Mar', oficio: 'Número del oficio de la entidad', norma: 'Clave de la norma, por ejemplo ley_27444',
}

/** La línea de tiempo: de cada fuente, la primera columna de fecha y la primera de texto de cada fila; lo más reciente arriba. */
export function hitosDe(secciones: Ejecucion[]): Hito[] {
  const salida: Hito[] = []
  for (const s of secciones) {
    const cols = s.resultado.columnas
    const iFecha = cols.findIndex((c) => c.tipo === 'fecha')
    const iTexto = cols.findIndex((c, i) => i !== iFecha && ['texto', 'lista'].includes(c.tipo))
    if (iFecha < 0) continue
    s.resultado.filas.forEach((f, k) => {
      const fecha = String(f[iFecha] ?? '').slice(0, 10)
      if (!/^\d{4}-\d{2}-\d{2}/.test(fecha)) return
      salida.push({ fecha, fuente: s.fuente.nombre, texto: iTexto >= 0 ? String(f[iTexto] ?? '') : '', enlace: s.resultado.enlaces[k] ?? '' })
    })
  }
  return salida.sort((a, b) => b.fecha.localeCompare(a.fecha))
}

export default function Expediente({ asuntos, campo, valor, alCambiar, alAvisar }: {
  asuntos: Record<string, string>
  campo: string
  valor: string
  alCambiar: (campo: string, valor: string) => void
  alAvisar: (t: string, error?: boolean) => void
}) {
  const navegar = useNavigate()
  const [borrador, setBorrador] = useState({ campo: campo || 'cui', valor })
  const [datos, setDatos] = useState<Expediente | null>(null)
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState('')
  const [abiertas, setAbiertas] = useState<Set<string>>(new Set())
  const [todos, setTodos] = useState(false)
  useEffect(() => { setBorrador({ campo: campo || 'cui', valor }) }, [campo, valor])
  useEffect(() => {
    if (!campo || !valor) { setDatos(null); return }
    setCargando(true)
    setError('')
    api<Expediente>(`/api/consolidados/expediente?campo=${encodeURIComponent(campo)}&valor=${encodeURIComponent(valor)}`)
      .then((d) => { setDatos(d); setAbiertas(new Set(d.secciones.slice(0, 1).map((s) => s.fuente.clave))) })
      .catch((e) => setError(e instanceof Error ? e.message : 'No se pudo armar el expediente.')).finally(() => setCargando(false))
  }, [campo, valor])
  const nombre = `expediente-${campo}-${valor.replace(/[^\w-]+/g, '_')}-${fechaCorta()}`
  const titulo = datos ? `${datos.asunto} ${datos.valor}` : ''
  const tablas = (datos?.secciones ?? []).map((s) => ({ s, t: tablaDe(s, s.fuente.nombre) }))
  const hitos = useMemo(() => hitosDe(datos?.secciones ?? []), [datos])
  const markdown = () => [`# Expediente consolidado · ${titulo}`, '', `${datos?.total ?? 0} registros en ${tablas.length} fuente(s), solo lo registrado en Qillqa.`, '',
    ...tablas.map(({ t }) => tablaMarkdown({ ...t, titulo: undefined }).replace(/^/, `## ${t.titulo}\n\n`))].join('\n')
  const buscar = () => { if (borrador.valor.trim()) alCambiar(borrador.campo, borrador.valor.trim()) }
  const alternar = (k: string) => setAbiertas((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n })
  const fallo = (e: unknown) => alAvisar(e instanceof Error ? e.message : 'No se pudo.', true)

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
      {/* El buscador: el tipo de asunto dentro del mismo campo; Enter arma el expediente. */}
      <Box sx={{ display: 'flex', gap: 1, flexWrap: { xs: 'wrap', sm: 'nowrap' } }}>
        <TextField fullWidth value={borrador.valor} onChange={(e) => setBorrador({ ...borrador, valor: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') buscar() }}
          placeholder={AYUDA[borrador.campo] ?? 'Valor exacto'} autoFocus={!valor} inputProps={{ 'aria-label': 'Asunto que se busca' }}
          InputProps={{
            sx: { fontSize: 16, bgcolor: 'background.paper', borderRadius: 2.5, pl: 0.5 },
            startAdornment: (
              <InputAdornment position="start" sx={{ mr: 0.5 }}>
                <Select variant="standard" disableUnderline value={borrador.campo} onChange={(e) => setBorrador({ ...borrador, campo: e.target.value })}
                  sx={{ fontSize: 14, fontWeight: 600, pr: 1, mr: 0.5, borderRight: '1px solid', borderColor: 'divider', maxWidth: { xs: 130, sm: 260 }, '& .MuiSelect-select': { overflow: 'hidden', textOverflow: 'ellipsis' } }}
                  inputProps={{ 'aria-label': 'Tipo de asunto' }}>
                  {Object.entries(asuntos).map(([k, v]) => <MenuItem key={k} value={k}>{v}</MenuItem>)}
                </Select>
              </InputAdornment>
            ),
          }} />
        <Button variant="contained" size="large" startIcon={<SearchIcon />} disabled={!borrador.valor.trim()} onClick={buscar} sx={{ flexShrink: 0, borderRadius: 2.5, px: 3, width: { xs: '100%', sm: 'auto' } }}>Buscar</Button>
      </Box>

      {error && <Alert severity="error">{error}</Alert>}
      {cargando && <LinearProgress />}

      {!datos && !cargando && !error && (
        <Box sx={{ textAlign: 'center', py: { xs: 4, sm: 6 }, color: 'text.secondary' }}>
          <FolderOpenOutlinedIcon sx={{ fontSize: 40, color: 'text.disabled', mb: 1 }} />
          <Typography sx={{ fontWeight: 600, color: 'text.primary' }}>Todo lo registrado sobre un asunto, en una sola vista</Typography>
          <Typography variant="body2" sx={{ mt: 0.5 }} title="La ficha del caso, los recibidos que lo nombran, los análisis, los oficios y sus respuestas, las actividades y pedidos de la Semana y las normas.">
            Escriba un CUI, un proyecto de ley, una entidad o un distrito.
          </Typography>
        </Box>
      )}

      {datos && !cargando && (
        <>
          <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between' }}>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="caption" color="text.secondary">{datos.asunto}</Typography>
              <Typography sx={{ fontSize: 24, fontWeight: 700, lineHeight: 1.2, mb: 1.25 }}>{datos.valor}</Typography>
              <FranjaCifras cifras={[{ etiqueta: 'registros', valor: datos.total }, ...datos.secciones.map((s) => ({ etiqueta: s.fuente.nombre, valor: s.resultado.total }))]} />
            </Box>
            {tablas.length > 0 && (
              <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>
                <Button size="small" variant="outlined" startIcon={<DownloadOutlinedIcon fontSize="small" />}
                  onClick={() => void descargarPost('/api/exportar/libro', { nombre, titulo: `Expediente consolidado · ${titulo}`, nota: `${datos.total} registros`, hojas: tablas.map(({ t }) => ({ nombre: t.nombre, titulo: t.titulo, nota: t.nota ?? '', cabecera: t.cabecera, filas: t.filas })) }, `${nombre}.xlsx`).catch(fallo)}>Excel</Button>
                <Button size="small" startIcon={<PictureAsPdfOutlinedIcon fontSize="small" />}
                  onClick={() => void descargarPost('/api/consolidados/pdf', { nombre, titulo: `Expediente consolidado · ${titulo}`, nota: `${datos.total} registros en ${tablas.length} fuente(s)`, indicadores: datos.secciones.map((s) => ({ etiqueta: s.fuente.nombre, valor: s.resultado.total })), tablas: tablas.map(({ t }) => ({ titulo: t.titulo, cabecera: t.cabecera, filas: t.filas })) }, `${nombre}.pdf`).catch(fallo)}>PDF</Button>
                <Button size="small" startIcon={<ContentCopyIcon fontSize="small" />} onClick={() => void copiarTexto(markdown()).then(() => alAvisar('Expediente copiado en Markdown.')).catch(fallo)}>Markdown</Button>
              </Box>
            )}
          </Box>

          {!datos.secciones.length && <Alert severity="info">Ningún módulo registró algo con {datos.asunto.toLowerCase()} «{datos.valor}».</Alert>}

          {hitos.length > 0 && (
            <Box>
              <Typography sx={{ fontWeight: 600, fontSize: 16, mb: 1.25 }}>Línea de tiempo</Typography>
              <Box component="ol" sx={{ listStyle: 'none', m: 0, p: 0, position: 'relative', '&::before': { content: '""', position: 'absolute', left: 5, top: 6, bottom: 6, width: '1px', bgcolor: 'divider' } }}>
                {(todos ? hitos : hitos.slice(0, 8)).map((h, i) => (
                  <Box component="li" key={i} sx={{ display: 'grid', gridTemplateColumns: '11px 92px minmax(0, 1fr)', columnGap: 1.5, alignItems: 'baseline', py: 0.75 }}>
                    <Box sx={{ width: 11, height: 11, borderRadius: '50%', bgcolor: i ? 'background.paper' : PALETA.acento, border: '2px solid', borderColor: i ? 'divider' : PALETA.acento, alignSelf: 'center', position: 'relative' }} />
                    <Typography variant="body2" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatear(h.fecha, 'fecha')}</Typography>
                    <Box sx={{ minWidth: 0 }}>
                      {h.enlace
                        ? <Link component="button" variant="body2" underline="hover" onClick={() => navegar(h.enlace)} sx={{ textAlign: 'left', fontWeight: 400 }}>{h.texto || h.fuente}</Link>
                        : <Typography variant="body2" sx={{ fontWeight: 400 }}>{h.texto || h.fuente}</Typography>}
                      <Typography variant="caption" color="text.secondary" component="div">{h.fuente}</Typography>
                    </Box>
                  </Box>
                ))}
              </Box>
              {hitos.length > 8 && <Button size="small" onClick={() => setTodos(!todos)} sx={{ ml: 3 }}>{todos ? 'Ver menos' : `Ver los ${hitos.length}`}</Button>}
            </Box>
          )}

          {tablas.length > 0 && (
            <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2.5, bgcolor: 'background.paper', overflow: 'hidden' }}>
              {tablas.map(({ s, t }, i) => (
                <Box key={s.fuente.clave} sx={{ borderTop: i ? '1px solid' : 'none', borderColor: 'divider' }}>
                  <ButtonBase onClick={() => alternar(s.fuente.clave)} focusRipple sx={{ width: '100%', justifyContent: 'flex-start', gap: 1.5, px: 2, py: 1.5, textAlign: 'left' }}>
                    <Typography sx={{ fontWeight: 600, fontSize: 14, flex: 1, minWidth: 0 }}>{s.fuente.nombre}</Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>{s.resultado.total}</Typography>
                    <ExpandMoreIcon fontSize="small" sx={{ color: 'text.secondary', transform: abiertas.has(s.fuente.clave) ? 'rotate(180deg)' : 'none', transition: '.2s' }} />
                  </ButtonBase>
                  <Collapse in={abiertas.has(s.fuente.clave)} unmountOnExit>
                    <Box sx={{ px: 2, pb: 2 }}>
                      <TablaConsolidado tabla={t} tipos={s.resultado.columnas.map((c) => c.tipo)} enlaces={s.resultado.enlaces} procedencias={s.resultado.procedencias} alAvisar={alAvisar} compacta />
                    </Box>
                  </Collapse>
                </Box>
              ))}
            </Box>
          )}
        </>
      )}
    </Box>
  )
}
