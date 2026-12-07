/**
 * ACTUACIONES del seguimiento (2026-10-12): lo que pasó entre los hitos fijos del trámite de un
 * documento propio (`doc:N`) o en la atención de un recibido (`entrada:M`): llamadas,
 * reiteraciones, compromisos, respuestas, derivaciones. Lista con fecha, clase y origen; alta
 * a mano; una actuación que vino de un pegado se ve en gris hasta que alguien la confirma.
 * API: `/api/actuaciones` (api/actuaciones.py).
 *
 * 2026-11-07: la RUTA del documento enviado (Edison: «en qué oficina se encuentra, qué funcionario está a cargo, cuándo
 * fue derivado, cuánto tiempo permaneció en cada etapa»): al anotar una recepción, un registro, una derivación o una
 * atención se guardan la oficina, el funcionario, el código de seguimiento y el enlace de consulta; arriba, el flujograma
 * con los días de cada etapa (`GET /api/actuaciones/ruta`). Sin actuaciones dice que falta la información: nada se supone.
 */
import { useCallback, useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import MenuItem from '@mui/material/MenuItem'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import AddIcon from '@mui/icons-material/Add'
import CheckIcon from '@mui/icons-material/Check'
import CloseIcon from '@mui/icons-material/Close'
import { api, esSinServidor } from '../../api'
import { encolarEscritura } from '../../sinconexion'
import { avisoBreve, SE_GUARDARA } from '../../avisoBreve'
import EnEsperaLista, { useEnEspera } from '../EnEsperaLista'
import { PALETA } from '../../paleta'
import { hoyIso } from '../../fechas'
import { confirmar as preguntar } from '../Dialogos'

export interface Actuacion {
  id: number
  entidad: string
  fecha: string
  clase: string
  clase_texto: string
  texto: string
  fuente: string
  origen: 'persona' | 'pegado' | 'sistema'
  confirmada: boolean
  confirmada_por: string
  creado_por: string
  creado_en: string | null
  oficina?: string
  funcionario?: string
  codigo?: string
  enlace?: string
  /** A quién del documento se refiere: el destinatario o la copia (2026-11-12); vacío = el documento entero. */
  destino?: string
}

interface Etapa { clase: string; etiqueta: string; fecha: string; oficina: string; funcionario: string; codigo: string; dias: number | null; actual: boolean }
interface Ruta { etapas: Etapa[]; respondido: boolean; codigos: string[]; enlaces: string[]; dias_total: number | null; dias_sin_novedad: number | null; sin_informacion: boolean }
// Las clases que llevan los datos de la ruta dentro de la entidad.
const DE_RUTA = new Set(['recepcion', 'registro', 'derivacion', 'atencion', 'consulta', 'envio'])

/** El flujograma de la ruta: una etapa tras otra, con su fecha, dónde y cuántos días. */
function FlujoRuta({ ruta }: { ruta: Ruta }) {
  if (ruta.sin_informacion) {
    return (
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1 }}>
        Ruta pendiente: anote la recepción, el registro y las derivaciones según el cargo.
      </Typography>
    )
  }
  return (
    <Box sx={{ mb: 1.25 }}>
      <Box sx={{ display: 'flex', alignItems: 'stretch', gap: 0.5, overflowX: 'auto', pb: 0.5 }}>
        {ruta.etapas.map((e, i) => (
          <Box key={`${e.clase}-${i}`} sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexShrink: 0 }}>
            <Box sx={{ px: 1, py: 0.75, borderRadius: 1.5, minWidth: 120, maxWidth: 200, border: '1px solid', borderColor: e.actual ? 'primary.main' : 'divider',
              bgcolor: e.actual ? PALETA.guindaSuave : 'background.paper' }}>
              <Typography variant="caption" sx={{ fontWeight: 700, display: 'block' }}>{e.etiqueta}</Typography>
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>{fechaCorta(e.fecha)}{e.dias !== null ? ` · ${e.dias} d` : ''}</Typography>
              {(e.oficina || e.funcionario) && <Typography variant="caption" sx={{ display: 'block', lineHeight: 1.25 }}>{[e.oficina, e.funcionario].filter(Boolean).join(' · ')}</Typography>}
              {e.codigo && <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>Código {e.codigo}</Typography>}
            </Box>
            {i < ruta.etapas.length - 1 && <Typography color="text.secondary">→</Typography>}
          </Box>
        ))}
        {!ruta.respondido && <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexShrink: 0 }}><Typography color="text.secondary">→</Typography>
          <Box sx={{ px: 1, py: 0.75, borderRadius: 1.5, border: '1px dashed', borderColor: 'divider' }}><Typography variant="caption" color="text.secondary">Respuesta pendiente</Typography></Box></Box>}
      </Box>
      <Typography variant="caption" color="text.secondary">
        {[ruta.dias_total !== null ? `${ruta.dias_total} días desde el primer paso` : '', ruta.dias_sin_novedad !== null ? `${ruta.dias_sin_novedad} sin novedades` : '',
          ruta.codigos.length ? `códigos: ${ruta.codigos.join(', ')}` : ''].filter(Boolean).join(' · ')}
        {ruta.enlaces.map((u) => <span key={u}> · <a href={u} target="_blank" rel="noopener noreferrer">consultar en la entidad</a></span>)}
      </Typography>
    </Box>
  )
}

const fechaCorta = (iso: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '')

export default function Actuaciones({ entidad, soloLectura = false, compacto = false, version = 0, acciones }: {
  entidad: string
  soloLectura?: boolean
  compacto?: boolean
  /** Súbalo para recargar (tras un pegado aplicado). */
  version?: number
  /** Botones extra a la derecha del título (p. ej. «Pegar seguimiento»). */
  acciones?: React.ReactNode
}) {
  const [lista, setLista] = useState<Actuacion[]>([])
  const [clases, setClases] = useState<{ v: string; t: string }[]>([])
  const [error, setError] = useState('')
  const [nueva, setNueva] = useState<{ fecha: string; clase: string; texto: string; fuente: string; oficina: string; funcionario: string; codigo: string; enlace: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [ruta, setRuta] = useState<Ruta | null>(null)

  const cargar = useCallback(async () => {
    try {
      const r = await api<{ actuaciones: Actuacion[]; clases: { v: string; t: string }[] }>(`/api/actuaciones?entidad=${encodeURIComponent(entidad)}`)
      setLista(r.actuaciones)
      setClases(r.clases)
      setError('')
      // La ruta, solo para un documento propio (lo enviado); un recibido no tiene ruta en otra entidad.
      if (entidad.startsWith('doc:')) api<Ruta>(`/api/actuaciones/ruta?entidad=${encodeURIComponent(entidad)}`).then(setRuta).catch(() => setRuta(null))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron leer las actuaciones.')
    }
  }, [entidad])
  useEffect(() => { void cargar() }, [cargar, version])
  // Sin servidor, lo anotado espera en la cola (2026-10-18) y se ve aquí hasta que sale.
  const enEspera = useEnEspera('/api/actuaciones', (c) => c.entidad === entidad, () => void cargar())

  const guardar = async () => {
    if (!nueva || !nueva.texto.trim()) return
    setOcupado(true)
    try {
      await api('/api/actuaciones', { method: 'POST', body: JSON.stringify({ entidad, ...nueva }) })
      setNueva(null)
      await cargar()
    } catch (e) {
      if (esSinServidor(e)) {
        encolarEscritura('/api/actuaciones', JSON.stringify({ entidad, ...nueva }), `Actuación: ${nueva.texto.trim().slice(0, 40)}`, 'actuacion')
        setNueva(null)
        avisoBreve(SE_GUARDARA)
        return
      }
      setError(e instanceof Error ? e.message : 'No se pudo registrar.')
    } finally {
      setOcupado(false)
    }
  }
  const confirmarUna = async (a: Actuacion) => {
    try { await api(`/api/actuaciones/${a.id}/confirmar`, { method: 'POST' }); await cargar() } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo confirmar.') }
  }
  const retirar = async (a: Actuacion) => {
    if (!(await preguntar(`¿Retirar «${a.texto.slice(0, 80)}»? Queda apartada, no se borra.`, { aceptar: 'Retirar', peligro: true }))) return
    try { await api(`/api/actuaciones/${a.id}`, { method: 'DELETE' }); await cargar() } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo retirar.') }
  }

  return (
    <Box>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.75 }} flexWrap="wrap">
        {/* `1 1 auto` + nowrap: en el celular bajan los botones, no se parte el título. */}
        <Typography variant="body2" sx={{ fontWeight: 600, flex: '1 1 auto', whiteSpace: 'nowrap' }}>Actuaciones{lista.length ? ` (${lista.length})` : ''}</Typography>
        {acciones}
        {!soloLectura && !nueva && (
          <Button size="small" startIcon={<AddIcon />} onClick={() => setNueva({ fecha: hoyIso(), clase: 'nota', texto: '', fuente: '', oficina: '', funcionario: '', codigo: '', enlace: '' })}>Anotar</Button>
        )}
      </Stack>
      {error && <Typography variant="caption" color="error" sx={{ display: 'block', mb: 0.5 }}>{error}</Typography>}
      {ruta && !compacto && <FlujoRuta ruta={ruta} />}
      {nueva && (
        <Box sx={{ display: 'grid', gap: 1, gridTemplateColumns: { xs: '1fr', sm: '150px 160px 1fr' }, mb: 1, p: 1, borderRadius: 1.5, bgcolor: PALETA.superficieTenue, border: '1px solid', borderColor: 'divider' }}>
          <TextField size="small" type="date" label="Fecha" value={nueva.fecha} onChange={(e) => setNueva({ ...nueva, fecha: e.target.value })} InputLabelProps={{ shrink: true }} />
          <TextField size="small" select label="Qué fue" value={nueva.clase} onChange={(e) => setNueva({ ...nueva, clase: e.target.value })}>
            {clases.map((c) => <MenuItem key={c.v} value={c.v}>{c.t}</MenuItem>)}
          </TextField>
          <TextField size="small" label="Fuente (cargo, correo, llamada…)" value={nueva.fuente} onChange={(e) => setNueva({ ...nueva, fuente: e.target.value })} />
          <TextField size="small" multiline minRows={1} maxRows={4} label="Qué pasó" value={nueva.texto} onChange={(e) => setNueva({ ...nueva, texto: e.target.value })} autoFocus sx={{ gridColumn: '1 / -1' }} />
          {DE_RUTA.has(nueva.clase) && (
            <Box sx={{ gridColumn: '1 / -1', display: 'grid', gap: 1, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' } }}>
              <TextField size="small" label="Oficina o unidad" value={nueva.oficina} onChange={(e) => setNueva({ ...nueva, oficina: e.target.value })} />
              <TextField size="small" label="Funcionario a cargo" value={nueva.funcionario} onChange={(e) => setNueva({ ...nueva, funcionario: e.target.value })} />
              <TextField size="small" label="Código de seguimiento o n.º de registro" value={nueva.codigo} onChange={(e) => setNueva({ ...nueva, codigo: e.target.value })} />
              <TextField size="small" label="Enlace de consulta (https://…)" value={nueva.enlace} onChange={(e) => setNueva({ ...nueva, enlace: e.target.value })} />
            </Box>
          )}
          <Stack direction="row" spacing={1} justifyContent="flex-end" sx={{ gridColumn: '1 / -1' }}>
            <Button size="small" color="inherit" onClick={() => setNueva(null)}>Cancelar</Button>
            <Button size="small" variant="contained" disabled={ocupado || !nueva.texto.trim()} onClick={() => void guardar()}>Registrar</Button>
          </Stack>
        </Box>
      )}
      <EnEsperaLista lista={enEspera} />
      {lista.length === 0 && !nueva && enEspera.length === 0 && (
        <Typography variant="caption" color="text.secondary">Sin actuaciones: anote llamadas y compromisos, o pegue el resultado del seguimiento.</Typography>
      )}
      {/* Una rejilla (2026-11-14, Edison: «alinear verticalmente esas informaciones»): la fecha en su columna de ancho
          fijo, el tipo de actuación en la suya, el texto con la misma sangría en todas las filas y los botones de
          confirmar y retirar en su columna a la derecha (con o sin «confirmar», en el mismo lugar). A 375 px el tipo
          sube sobre el texto y la fecha y los botones conservan su columna. Sin pastillas: el tipo y «por confirmar»
          son texto (Edison 2026-11-08). */}
      {lista.map((a) => (
        <Box key={a.id} sx={{ display: 'grid', columnGap: 1.5, rowGap: 0.25, alignItems: 'start', py: compacto ? 0.5 : 0.75,
          borderBottom: '1px solid', borderColor: 'divider',
          gridTemplateColumns: { xs: '76px minmax(0, 1fr) 64px', sm: '84px 152px minmax(0, 1fr) 64px' },
          gridTemplateAreas: { xs: '"fecha tipo acciones" "fecha cuerpo acciones"', sm: '"fecha tipo cuerpo acciones"' } }}>
          <Typography variant="caption" sx={{ gridArea: 'fecha', color: 'text.secondary', lineHeight: '20px', fontVariantNumeric: 'tabular-nums' }}>{fechaCorta(a.fecha)}</Typography>
          <Typography variant="caption" sx={{ gridArea: 'tipo', fontWeight: 600, lineHeight: '20px', color: a.confirmada ? 'text.primary' : 'text.secondary', overflowWrap: 'anywhere' }}>{a.clase_texto}</Typography>
          <Box sx={{ gridArea: 'cuerpo', minWidth: 0 }}>
            {(a.destino || a.fuente || !a.confirmada) && (
              <Typography variant="caption" component="div" sx={{ lineHeight: '20px', color: 'text.secondary', overflowWrap: 'anywhere' }}>
                {a.destino && <Box component="span" sx={{ fontWeight: 600, color: 'text.primary' }}>{a.destino}</Box>}
                {a.destino && (a.fuente || !a.confirmada) ? ' · ' : ''}
                {!a.confirmada && <Box component="span" sx={{ color: PALETA.dorado }}>del prompt, por confirmar</Box>}
                {!a.confirmada && a.fuente ? ' · ' : ''}
                {a.fuente}
              </Typography>
            )}
            <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', color: a.confirmada ? 'text.primary' : 'text.secondary' }}>{a.texto}</Typography>
            {(a.oficina || a.funcionario || a.codigo || a.enlace) && (
              <Typography variant="caption" color="text.secondary" component="div" sx={{ overflowWrap: 'anywhere' }}>
                {[a.oficina, a.funcionario, a.codigo && `código ${a.codigo}`].filter(Boolean).join(' · ')}
                {a.enlace && <>{(a.oficina || a.funcionario || a.codigo) ? ' · ' : ''}<a href={a.enlace} target="_blank" rel="noopener noreferrer">consultar</a></>}
              </Typography>
            )}
            {!compacto && (a.creado_por || a.confirmada_por) && (
              <Typography variant="caption" color="text.secondary" component="div">{a.confirmada && a.origen === 'pegado' ? `confirmada por ${a.confirmada_por}` : `registrada por ${a.creado_por}`}</Typography>
            )}
          </Box>
          {!soloLectura && (
            <Stack direction="row" spacing={0} justifyContent="flex-end" sx={{ gridArea: 'acciones', mt: -0.5 }}>
              {!a.confirmada && (
                <Tooltip title="Confirmar: cuenta en el seguimiento"><IconButton size="small" onClick={() => void confirmarUna(a)} aria-label="Confirmar"><CheckIcon fontSize="small" /></IconButton></Tooltip>
              )}
              <Tooltip title="Retirar"><IconButton size="small" onClick={() => void retirar(a)} aria-label="Retirar"><CloseIcon fontSize="small" /></IconButton></Tooltip>
            </Stack>
          )}
        </Box>
      ))}
    </Box>
  )
}
