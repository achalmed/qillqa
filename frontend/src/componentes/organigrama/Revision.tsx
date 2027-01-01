/**
 * LA REVISIÓN DE UN ORGANIGRAMA (2026-12-25): con qué documento se mira, en qué estado está, qué le falta, qué se le observa y
 * quién lo cotejó. Tocar una observación lleva a su órgano en el dibujo. Solo quien administra coteja, anota o decide; una
 * decisión no borra la observación: queda guardada con su motivo.
 */
import { useCallback, useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import LinearProgress from '@mui/material/LinearProgress'
import Link from '@mui/material/Link'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { Segmentado } from '@qillqa/tiqsi/estilo'
import { alLlegarLecturaNueva, api } from '../../api'
import { fechaCorta } from '../directorio/conocimiento/conocimiento'
import { GRAVEDAD, type Gravedad, type Observacion, type RevisionApi } from './datos'

const tenue = { fontSize: 12, color: 'text.secondary', lineHeight: 1.45, overflowWrap: 'anywhere' } as const
const fila = { py: 1, borderTop: '1px solid', borderColor: 'divider' } as const
const PRIMERAS = 6

const Rotulo = ({ children }: { children: React.ReactNode }) => (
  <Typography component="h4" sx={{ fontSize: 14, fontWeight: 650, mt: 2.5, mb: 0.5 }}>{children}</Typography>
)

/** Una lista que se abre al pedirla: lo ya decidido, lo que cambió, el historial. */
function Plegable({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <Box component="details" sx={{ mt: 2, '& > summary': { fontSize: 14, fontWeight: 650, cursor: 'pointer', py: 0.75 } }}>
      <summary>{titulo}</summary>
      {children}
    </Box>
  )
}

/** Pide el motivo antes de decidir: sin él no se guarda. */
function Motivo({ etiqueta, boton, alGuardar, alCancelar, ocupado }: {
  etiqueta: string; boton: string; alGuardar: (motivo: string) => void; alCancelar: () => void; ocupado: boolean
}) {
  const [m, setM] = useState('')
  return (
    <Box sx={{ mt: 1, display: 'grid', gap: 1 }}>
      <TextField size="small" label={etiqueta} value={m} onChange={(e) => setM(e.target.value)} multiline minRows={2} autoFocus inputProps={{ maxLength: 600 }} />
      <Box sx={{ display: 'flex', gap: 1 }}>
        <Button size="small" variant="contained" disabled={ocupado || m.trim().length < 5} onClick={() => alGuardar(m.trim())}>{boton}</Button>
        <Button size="small" onClick={alCancelar}>Cancelar</Button>
      </Box>
    </Box>
  )
}

function UnaObservacion({ o, señalada, nota, alSeñalar, alDecidir, ocupado, decidida = false }: {
  o: Observacion; señalada: boolean; nota?: string; alSeñalar: () => void; alDecidir?: (motivo: string) => void; ocupado: boolean; decidida?: boolean
}) {
  const [pide, setPide] = useState(false)
  return (
    <Box sx={fila}>
      <ButtonBase onClick={alSeñalar} aria-pressed={señalada}
        sx={{ display: 'block', width: '100%', textAlign: 'left', fontFamily: 'inherit', borderRadius: '8px', px: 1, mx: -1, py: 0.5, boxSizing: 'content-box', bgcolor: señalada ? 'action.selected' : 'transparent', '&:hover': { bgcolor: 'action.hover' } }}>
        <Box sx={{ fontSize: 13, fontWeight: 600, overflowWrap: 'anywhere' }}>{o.nombre}</Box>
        <Box sx={{ fontSize: 13, lineHeight: 1.45, overflowWrap: 'anywhere' }}>{o.dice}</Box>
        {decidida ? <Box sx={tenue}>Motivo: {o.motivo}</Box> : <>
          {o.correccion && <Box sx={tenue}>{o.correccion}</Box>}
          <Box sx={tenue}>Sustento: {o.sustento}</Box>
        </>}
        {señalada && nota && <Box sx={{ ...tenue, fontWeight: 600 }}>No está en el dibujo. {nota}.</Box>}
      </ButtonBase>
      {alDecidir && (pide
        ? <Motivo etiqueta={decidida ? 'Por qué se vuelve a abrir' : 'Por qué está bien, y dónde lo dice'} boton={decidida ? 'Volver a abrir' : 'Guardar'} ocupado={ocupado}
            alCancelar={() => setPide(false)} alGuardar={alDecidir} />
        : <Button size="small" onClick={() => setPide(true)} sx={{ mt: 0.25, ml: -0.625 }}>{decidida ? 'Volver a abrir' : 'Está bien así'}</Button>)}
    </Box>
  )
}

function Grupo({ g, lista, ...resto }: { g: Gravedad; lista: Observacion[]; pintar: (o: Observacion) => React.ReactNode }) {
  const [todas, setTodas] = useState(false)
  if (!lista.length) return null
  return (
    <>
      <Rotulo>{GRAVEDAD[g].varias} · {lista.length}</Rotulo>
      {(todas ? lista : lista.slice(0, PRIMERAS)).map(resto.pintar)}
      {lista.length > PRIMERAS && <Button size="small" onClick={() => setTodas(!todas)}>{todas ? 'Ver menos' : `Ver las ${lista.length}`}</Button>}
    </>
  )
}

type Formulario = 'cotejo' | 'observacion' | null

function Cotejar({ r, alGuardar, alCancelar, ocupado }: { r: RevisionApi; alGuardar: (x: object) => void; alCancelar: () => void; ocupado: boolean }) {
  const [documento, setDocumento] = useState(r.referencia.documento), [url, setUrl] = useState(r.referencia.url), [nota, setNota] = useState('')
  const [alcance, setAlcance] = useState<'todo' | 'parte'>('parte')
  const malUrl = !!url && !/^https?:\/\/\S+$/.test(url)
  return (
    <Box sx={{ display: 'grid', gap: 1.5, pt: 1 }}>
      <Typography sx={{ fontSize: 13 }}>Compara el dibujo con el organigrama oficial: que estén todos los órganos, de quién depende cada uno y con qué línea.</Typography>
      <TextField size="small" label="Documento con el que lo comparaste" value={documento} onChange={(e) => setDocumento(e.target.value)} multiline inputProps={{ maxLength: 400 }} />
      <TextField size="small" label="Dirección del documento" value={url} onChange={(e) => setUrl(e.target.value)} error={malUrl} helperText={malUrl ? 'Empieza con https://' : ''} />
      <Segmentado etiqueta="Cuánto comparaste" valor={alcance} alElegir={setAlcance} opciones={[{ v: 'parte', t: 'Una parte' }, { v: 'todo', t: 'Todo el organigrama' }]} />
      <TextField size="small" label="Nota (opcional)" placeholder="Qué parte viste, en qué página" value={nota} onChange={(e) => setNota(e.target.value)} multiline minRows={2} inputProps={{ maxLength: 1000 }} />
      <Box sx={{ display: 'flex', gap: 1 }}>
        <Button variant="contained" size="small" disabled={ocupado || malUrl || documento.trim().length < 3}
          onClick={() => alGuardar({ tipo: 'cotejo', documento: documento.trim(), url: url.trim(), completo: alcance === 'todo', nota: nota.trim() })}>Guardar el cotejo</Button>
        <Button size="small" onClick={alCancelar}>Cancelar</Button>
      </Box>
    </Box>
  )
}

function Anotar({ organo, alGuardar, alCancelar, ocupado }: {
  organo: { id: number; nombre: string }; alGuardar: (x: object) => void; alCancelar: () => void; ocupado: boolean
}) {
  const [g, setG] = useState<Gravedad>('media'), [dice, setDice] = useState(''), [sustento, setSustento] = useState(''), [correccion, setCorreccion] = useState('')
  return (
    <Box sx={{ display: 'grid', gap: 1.5, pt: 1 }}>
      <Typography sx={{ fontSize: 13 }}>Sobre <b>{organo.nombre}</b>. Para otro órgano, tócalo en el dibujo.</Typography>
      <Segmentado etiqueta="Qué tan grave es" valor={g} alElegir={setG} opciones={(Object.keys(GRAVEDAD) as Gravedad[]).map((v) => ({ v, t: GRAVEDAD[v].una, titulo: GRAVEDAD[v].ayuda }))} />
      <Typography sx={tenue}>{GRAVEDAD[g].ayuda}</Typography>
      <TextField size="small" label="Qué está mal" value={dice} onChange={(e) => setDice(e.target.value)} multiline minRows={2} inputProps={{ maxLength: 600 }} />
      <TextField size="small" label="Dónde lo dice" placeholder="ROF, artículo 24, página 18" value={sustento} onChange={(e) => setSustento(e.target.value)} inputProps={{ maxLength: 400 }} />
      <TextField size="small" label="Cómo debería quedar (opcional)" value={correccion} onChange={(e) => setCorreccion(e.target.value)} multiline inputProps={{ maxLength: 600 }} />
      <Box sx={{ display: 'flex', gap: 1 }}>
        <Button variant="contained" size="small" disabled={ocupado || dice.trim().length < 5 || sustento.trim().length < 3}
          onClick={() => alGuardar({ tipo: 'observacion', institucion_id: organo.id, gravedad: g, dice: dice.trim(), sustento: sustento.trim(), correccion: correccion.trim() })}>Guardar</Button>
        <Button size="small" onClick={alCancelar}>Cancelar</Button>
      </Box>
    </Box>
  )
}

export default function Revision({ entidadId, version, fuera, señalado, alSeñalar, alCambio, alAnotando, alAvisar }: {
  entidadId: number
  version: number
  /** Por qué un órgano no está en el dibujo que se ve. */
  fuera: (id: number) => string
  /** El órgano marcado en el dibujo: la observación nueva es sobre él. */
  señalado: { id: number; nombre: string } | null
  alSeñalar: (id: number) => void
  /** Se guardó un paso: el estado del organigrama puede ser otro. */
  alCambio: () => void
  /** Mientras se anota, tocar un órgano lo elige para la observación en vez de abrir su ficha. */
  alAnotando: (si: boolean) => void
  alAvisar?: (tipo: 'success' | 'error', texto: string) => void
}) {
  const esAdmin = localStorage.getItem('qillqa_rol') === 'administrador'
  const ruta = `/api/directorio/conocimiento/instituciones/${entidadId}/organigrama/revision`
  const [r, setR] = useState<RevisionApi | null>(null)
  const [error, setError] = useState('')
  const [form, setForm] = useState<Formulario>(null)
  const [ocupado, setOcupado] = useState(false)

  const leer = useCallback(() => { setError(''); api<RevisionApi>(ruta).then(setR).catch((e: unknown) => setError(e instanceof Error ? e.message : 'No se pudo leer la revisión.')) }, [ruta])
  useEffect(() => { leer(); return alLlegarLecturaNueva(ruta, leer) }, [leer, ruta, version])
  useEffect(() => { alAnotando(form === 'observacion'); return () => alAnotando(false) }, [form, alAnotando])

  const guardar = async (paso: object, listo: string) => {
    setOcupado(true)
    try {
      setR(await api<RevisionApi>(ruta, { method: 'POST', body: JSON.stringify(paso) }))
      setForm(null); alCambio(); alAvisar?.('success', listo)
    } catch (e) { alAvisar?.('error', e instanceof Error ? e.message : 'No se pudo guardar.') } finally { setOcupado(false) }
  }

  if (error && !r) return <Box sx={{ py: 2 }}><Typography sx={{ fontSize: 13, mb: 1 }}>{error}</Typography><Button size="small" onClick={leer}>Volver a intentar</Button></Box>
  if (!r) return <LinearProgress aria-label="Leyendo la revisión" />

  const ref = r.referencia, fecha = (f: string) => (f ? fechaCorta(f) : '')
  const datos: [string, React.ReactNode][] = [
    ['Documento', ref.url ? <Link href={ref.url} target="_blank" rel="noopener">{ref.documento || 'Ver el documento'}</Link> : ref.documento],
    ['Norma', ref.norma === ref.documento ? '' : ref.norma], ['Aprobada', fecha(ref.aprobado)],
    ['Vigente', ref.desde ? `Desde el ${fecha(ref.desde)}${ref.hasta ? ` hasta el ${fecha(ref.hasta)}` : ''}` : ''], ['Consultada', fecha(ref.consultado)],
  ]
  const pintar = (decidida: boolean) => (o: Observacion) => (
    <UnaObservacion key={o.clave} o={o} decidida={decidida} señalada={señalado?.id === o.institucion_id} nota={fuera(o.institucion_id)} alSeñalar={() => alSeñalar(o.institucion_id)} ocupado={ocupado}
      alDecidir={esAdmin ? (motivo) => void guardar({ tipo: decidida ? 'reabrir' : 'conforme', clave: o.clave, motivo }, decidida ? 'La observación vuelve a estar abierta.' : 'Quedó dada por buena.') : undefined} />
  )

  if (form === 'cotejo') return <Cotejar r={r} ocupado={ocupado} alCancelar={() => setForm(null)} alGuardar={(x) => void guardar(x, 'Cotejo guardado.')} />
  if (form === 'observacion') return <Anotar key={entidadId} organo={señalado ?? { id: r.entidad, nombre: r.nombre }} ocupado={ocupado} alCancelar={() => setForm(null)} alGuardar={(x) => void guardar(x, 'Observación guardada.')} />

  return (
    <Box>
      <Typography sx={{ fontSize: 13, overflowWrap: 'anywhere' }}>{r.por_que}</Typography>
      {esAdmin && (
        <Box sx={{ display: 'flex', gap: 1, mt: 1.5, flexWrap: 'wrap' }}>
          <Button size="small" variant="contained" disabled={!r.organos} onClick={() => setForm('cotejo')}>Cotejar con el oficial</Button>
          <Button size="small" variant="outlined" onClick={() => setForm('observacion')}>Anotar algo</Button>
        </Box>
      )}
      <Box component="dl" sx={{ display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: 1.5, rowGap: 0.5, m: 0, mt: 2, fontSize: 13, '& dt': { color: 'text.secondary' }, '& dd': { m: 0, minWidth: 0, overflowWrap: 'anywhere' } }}>
        {datos.filter(([, v]) => v).map(([k, v]) => [<dt key={k}>{k}</dt>, <dd key={`${k}-v`}>{v}</dd>])}
      </Box>
      {r.pendientes.length > 0 && <>
        <Rotulo>Lo que falta</Rotulo>
        <Box component="ul" sx={{ m: 0, pl: 2.25, fontSize: 13, lineHeight: 1.5 }}>{r.pendientes.map((p) => <li key={p}>{p}</li>)}</Box>
      </>}
      {r.cambios.length > 0 && (
        <Plegable titulo={`Cambió desde el cotejo · ${r.cambios.length}`}>
          <Box component="ul" sx={{ m: 0, pl: 2.25, fontSize: 13, lineHeight: 1.5, overflowWrap: 'anywhere' }}>{r.cambios.map((c) => <li key={c}>{c}</li>)}</Box>
        </Plegable>
      )}
      {(Object.keys(GRAVEDAD) as Gravedad[]).map((g) => <Grupo key={g} g={g} lista={r.observaciones.filter((o) => o.gravedad === g)} pintar={pintar(false)} />)}
      {r.conformes.length > 0 && <Plegable titulo={`Dadas por buenas · ${r.conformes.length}`}>{r.conformes.map(pintar(true))}</Plegable>}
      {r.historial.length > 0 && (
        <Plegable titulo={`Historial · ${r.historial.length}`}>
          {r.historial.map((h, i) => (
            <Box key={`${h.cuando}-${i}`} sx={fila}>
              <Box sx={{ fontSize: 13 }}>{h.que}{h.asistido ? ' (con un asistente)' : ''}</Box>
              {h.detalle && <Box sx={{ ...tenue, color: 'text.primary' }}>{h.detalle}</Box>}
              <Box sx={tenue}>{[fechaCorta(h.cuando), h.quien].filter(Boolean).join(', ')}</Box>
            </Box>
          ))}
        </Plegable>
      )}
    </Box>
  )
}
