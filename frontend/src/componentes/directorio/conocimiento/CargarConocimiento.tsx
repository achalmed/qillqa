/**
 * CARGAR CONOCIMIENTO de una institución desde un documento oficial (2026-12-24): se elige qué documento es, se copia
 * el prompt que Qillqa arma (lleva los órganos del Directorio con su id), un asistente lee el documento y devuelve un
 * YAML, y aquí se revisa antes de guardar: qué es nuevo, qué cambia (con el texto anterior), qué se retira y qué
 * órganos no se ubicaron. Cada dato se acepta o se rechaza; lo aplicado se puede deshacer desde «Historia».
 *
 * Si el documento trae otra estructura que la del Directorio (un ROF nuevo), primero se actualiza el organigrama por
 * su cargador de siempre, con el dibujo de cómo quedaría y lo que la revisión le observa (2026-12-25); después se revisa de nuevo y los órganos ya se ubican.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Checkbox from '@mui/material/Checkbox'
import Collapse from '@mui/material/Collapse'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import LinearProgress from '@mui/material/LinearProgress'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import ContentCopyOutlinedIcon from '@mui/icons-material/ContentCopyOutlined'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined'
import { api } from '../../../api'
import { copiarTexto } from '../../../pegar'
import { PanelOrganigrama } from '../../Organigrama'
import { GRAVEDAD, type Observacion, type OrganigramaApi } from '../../organigrama/datos'
import { pedirVocabulario } from './SaberDeInstitucion'
import {
  conmutarOrgano, cuentaDeCarga, estructuraCambia, fraseDeCarga, fraseDeEnsayo, fuenteBreve, marcaDe, porRevisar, type Analisis, type OpDePlan,
  type OrganoDePlan, type Vocabulario,
} from './conocimiento'

interface PlanOrganigrama { creados: number; actualizados: number; desactivados: number; trasladados: number; absorbidos: number; dudas?: unknown[]; plan?: { accion: string; de?: string; padre?: string; personas?: number }[] }
interface Ensayo { institucion_id: number; fuera: string[]; sobre: Record<string, unknown>; plan: PlanOrganigrama; organigrama: OrganigramaApi; nuevas: Observacion[]; quedan: number; resueltas: number }

const NOMBRE_OP: Record<OpDePlan['op'], string> = { alta: 'Nuevo', cambio: 'Cambia', baja: 'Se retira', igual: 'Igual' }
const tenue = { fontSize: 12, color: 'text.secondary', lineHeight: 1.4 } as const

/** Un órgano de la carga: su nombre, lo que trae y, al abrirlo, cada dato con su casilla. */
function Organo({ o, voc, rechazados, alCambiar }: { o: OrganoDePlan; voc: Vocabulario | null; rechazados: ReadonlySet<string>; alCambiar: (s: Set<string>) => void }) {
  const [abierto, setAbierto] = useState(false)
  const ops = porRevisar(o)
  const quedan = ops.filter((x) => !rechazados.has(x.ref))
  const c = { alta: 0, cambio: 0, baja: 0 }
  for (const x of quedan) c[x.op as keyof typeof c] += 1
  const conmutar = (ref: string) => { const s = new Set(rechazados); if (s.has(ref)) s.delete(ref); else s.add(ref); alCambiar(s) }
  return (
    <Box sx={{ borderTop: '1px solid', borderColor: 'divider' }}>
      <Box sx={{ display: 'flex', alignItems: 'center' }}>
        <Checkbox size="small" checked={quedan.length === ops.length} indeterminate={quedan.length > 0 && quedan.length < ops.length}
          onChange={() => alCambiar(conmutarOrgano(o, rechazados))} inputProps={{ 'aria-label': `Incluir todo lo de ${o.nombre}` }} />
        <ButtonBase onClick={() => setAbierto((v) => !v)} aria-expanded={abierto} sx={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 1, textAlign: 'left', py: 0.875, pr: 0.5, borderRadius: '8px' }}>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Box sx={{ fontSize: 14, fontWeight: 600, overflowWrap: 'anywhere' }}>{o.nombre}</Box>
            <Box sx={tenue}>{fraseDeCarga(c)}{quedan.length < ops.length ? ` · ${ops.length - quedan.length} sin incluir` : ''}{o.ruta ? ` · ${o.ruta}` : ''}</Box>
          </Box>
          <ExpandMoreIcon fontSize="small" sx={{ color: 'text.secondary', transform: abierto ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }} />
        </ButtonBase>
      </Box>
      <Collapse in={abierto} unmountOnExit>
        <Box sx={{ pl: { xs: 1, sm: 4.5 }, pb: 1 }}>
          {ops.map((x) => (
            <Box key={x.ref} sx={{ display: 'flex', alignItems: 'flex-start', opacity: rechazados.has(x.ref) ? 0.5 : 1 }}>
              <Checkbox size="small" checked={!rechazados.has(x.ref)} onChange={() => conmutar(x.ref)} inputProps={{ 'aria-label': 'Incluir este dato' }} sx={{ mt: -0.25 }} />
              <Box sx={{ flex: 1, minWidth: 0, py: 0.5 }}>
                <Box sx={tenue}>
                  <Box component="span" sx={{ fontWeight: 700, color: x.op === 'baja' ? 'error.main' : x.op === 'cambio' ? 'warning.dark' : 'text.secondary' }}>{NOMBRE_OP[x.op]}</Box>
                  {' · '}{voc?.clases[x.clase]?.etiqueta ?? x.clase}{x.cita ? ` · ${x.cita}` : ''}
                  {x.calidad !== 'extraido' && <Box component="span" sx={{ fontWeight: 600, color: x.calidad === 'por_verificar' ? 'warning.dark' : 'text.secondary' }}> · {voc?.calidades[x.calidad] ?? x.calidad}</Box>}
                </Box>
                <Box sx={{ fontSize: 13, lineHeight: 1.45, overflowWrap: 'anywhere' }}>{marcaDe(x.clave)} {x.titulo && x.texto ? `${x.titulo}: ` : ''}{x.texto || x.titulo}</Box>
                {x.op === 'cambio' && x.anterior && <Box sx={{ fontSize: 13, color: 'text.secondary', mt: 0.25, overflowWrap: 'anywhere' }}>{x.solo_cita ? `Dice lo mismo; cambia la cita.${x.anterior.cita ? ` Antes: ${x.anterior.cita}` : ''}` : `Antes: ${x.anterior.texto}`}</Box>}
              </Box>
            </Box>
          ))}
        </Box>
      </Collapse>
    </Box>
  )
}

export default function CargarConocimiento({ entidad, documentoInicial = 'rof', alCerrar, alTerminar }: {
  /** La entidad (la raíz del organigrama) a la que se le carga; `null` cierra la ventana. */
  entidad: { id: number; nombre: string; siglas?: string } | null
  /** El documento ya elegido al abrir (el del aspecto que falta). */
  documentoInicial?: string
  alCerrar: () => void
  /** Tras guardar (el conocimiento o el organigrama): quien lo abre recarga. */
  alTerminar: (resumen: string, cambioEstructura: boolean) => void
}) {
  const celular = useMediaQuery(useTheme().breakpoints.down('sm'))
  const entrada = useRef<HTMLInputElement>(null)
  const [voc, setVoc] = useState<Vocabulario | null>(null)
  const [documento, setDocumento] = useState('rof')
  const [copiado, setCopiado] = useState(false)
  const [yaml, setYaml] = useState('')
  const [analisis, setAnalisis] = useState<Analisis | null>(null)
  const [rechazados, setRechazados] = useState<Set<string>>(new Set())
  const [ensayo, setEnsayo] = useState<Ensayo | null>(null)
  // El dibujo del ensayo, abierto en un órgano (0: sin ninguno elegido).
  const [mirando, setMirando] = useState<number | null>(null)
  const bajas = ensayo?.plan.plan?.filter((x) => x.accion === 'desactivar') ?? []
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const [masNotas, setMasNotas] = useState(false)

  useEffect(() => { if (entidad) setDocumento(documentoInicial) }, [entidad, documentoInicial])
  useEffect(() => { if (entidad) pedirVocabulario().then(setVoc).catch(() => setError('Esta función llega con el próximo reinicio del servidor.')) }, [entidad])

  const limpiar = (todo: boolean) => { setAnalisis(null); setRechazados(new Set()); setEnsayo(null); setMirando(null); setError(''); setMasNotas(false); if (todo) { setYaml(''); setCopiado(false) } }
  const cerrar = () => { if (ocupado) return; limpiar(true); alCerrar() }
  const con = async <T,>(tarea: () => Promise<T>, fallo: string): Promise<T | null> => {
    setOcupado(true); setError('')
    try { return await tarea() } catch (e) { setError(e instanceof Error ? e.message : fallo); return null } finally { setOcupado(false) }
  }

  const copiarPrompt = () => con(async () => {
    const r = await api<{ prompt: string }>(`/api/directorio/conocimiento/prompt?institucion_id=${entidad!.id}&documento=${documento}`)
    await copiarTexto(r.prompt)
    setCopiado(true)
    window.setTimeout(() => setCopiado(false), 2500)
  }, 'No se pudo copiar el prompt.')

  const revisar = () => con(async () => {
    const r = await api<Analisis>('/api/directorio/conocimiento/analizar', { method: 'POST', body: JSON.stringify({ texto: yaml }) })
    if (r.entidad.id !== entidad!.id) throw new Error(`El YAML es de «${r.entidad.nombre}», no de esta institución.`)
    setAnalisis(r); setRechazados(new Set()); setEnsayo(null)
  }, 'No se pudo leer el YAML.')

  // El servidor carga todo de verdad, mira cómo quedó y lo deshace: lo que se ve aquí es lo que habrá.
  const ensayar = () => con(async () => {
    setEnsayo(await api<Ensayo>('/api/directorio/conocimiento/ensayar-organigrama', { method: 'POST', body: JSON.stringify({ texto: yaml }) }))
  }, 'No se pudo preparar el organigrama.')

  const aplicarOrganigrama = () => con(async () => {
    const p = ensayo!
    await api(`/api/directorio/instituciones/${p.institucion_id}/organigrama`, { method: 'POST', body: JSON.stringify({ ...p.sobre, simular: false }) })
    alTerminar('Organigrama actualizado; la estructura anterior quedó guardada.', true)
    const r = await api<Analisis>('/api/directorio/conocimiento/analizar', { method: 'POST', body: JSON.stringify({ texto: yaml }) })
    setAnalisis(r); setEnsayo(null)
  }, 'No se pudo actualizar el organigrama.')

  const cuenta = useMemo(() => cuentaDeCarga(analisis?.organos ?? [], rechazados), [analisis, rechazados])
  const guardar = () => con(async () => {
    const r = await api<{ alta: number; cambio: number; baja: number }>('/api/directorio/conocimiento/aplicar', { method: 'POST', body: JSON.stringify({ texto: yaml, rechazados: [...rechazados] }) })
    limpiar(true)
    alTerminar(`Conocimiento cargado: ${fraseDeCarga(r)}.`, false)
    alCerrar()
  }, 'No se pudo guardar.')

  if (!entidad) return null
  const ubicados = (analisis?.organos ?? []).filter((o) => o.institucion_id !== null && porRevisar(o).length > 0)
  const sinUbicar = (analisis?.organos ?? []).filter((o) => o.institucion_id === null)
  const e = analisis?.estructura ?? null
  const otraEstructura = estructuraCambia(e)
  const sinDatos = cuenta.alta + cuenta.cambio + cuenta.baja === 0
  const soloDibujo = sinDatos && !!analisis?.dibujo && !otraEstructura
  const notas = [
    ...(e?.fuera?.length ? [`Adscritos que el documento nombra y que en el Directorio son entidad propia (no se crean ni se mueven): ${e.fuera.join(', ')}.`] : []),
    ...(analisis?.avisos ?? []), ...(analisis?.observaciones ?? []),
  ]

  return (
    <Dialog open onClose={cerrar} maxWidth="md" fullWidth fullScreen={celular}>
      <DialogTitle sx={{ pb: 0.5 }}>
        Cargar conocimiento
        <Typography variant="body2" color="text.secondary">{entidad.siglas ? `${entidad.siglas} · ` : ''}{entidad.nombre}</Typography>
      </DialogTitle>
      {ocupado && <LinearProgress />}
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 1.5 }} onClose={() => setError('')}>{error}</Alert>}
        {!analisis ? (
          <Box sx={{ display: 'grid', gap: 2 }}>
            <Box>
              <Typography sx={{ fontSize: 14, fontWeight: 600, mb: 0.5 }}>1. El prompt para el asistente</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                Elige qué documento oficial vas a darle. El prompt ya lleva los órganos de esta institución y pide cita, página y norma de cada dato; lo que no esté en el documento no se inventa.
              </Typography>
              <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
                <TextField select size="small" label="Documento" value={documento} onChange={(ev) => setDocumento(ev.target.value)} fullWidth
                  SelectProps={{ MenuProps: { PaperProps: { sx: { maxWidth: 'min(640px, 92vw)' } } } }} sx={{ '& .MuiSelect-select': { whiteSpace: 'normal' } }}>
                  {Object.entries(voc?.documentos ?? { rof: 'Reglamento de Organización y Funciones' }).map(([k, v]) => (
                    <MenuItem key={k} value={k} sx={{ whiteSpace: 'normal' }}>{v.charAt(0).toUpperCase() + v.slice(1)}</MenuItem>
                  ))}
                </TextField>
                <Button variant="outlined" startIcon={<ContentCopyOutlinedIcon />} onClick={() => void copiarPrompt()} disabled={ocupado}>{copiado ? 'Copiado' : 'Copiar el prompt'}</Button>
              </Box>
            </Box>
            <Box>
              <Typography sx={{ fontSize: 14, fontWeight: 600, mb: 0.5 }}>2. El YAML que devolvió</Typography>
              <TextField multiline minRows={7} maxRows={16} fullWidth value={yaml} onChange={(ev) => setYaml(ev.target.value)} placeholder="tipo: conocimiento-institucional"
                inputProps={{ 'aria-label': 'YAML de conocimiento institucional', spellCheck: false, style: { fontFamily: 'ui-monospace, monospace', fontSize: 12.5 } }} />
              <input ref={entrada} type="file" accept=".yml,.yaml,.txt" hidden onChange={(ev) => { const a = ev.target.files?.[0]; ev.target.value = ''; if (a) void a.text().then(setYaml).catch(() => setError('No se pudo leer el archivo.')) }} />
              <Button size="small" startIcon={<UploadFileOutlinedIcon />} onClick={() => entrada.current?.click()} sx={{ mt: 0.5 }}>Subir el archivo</Button>
            </Box>
          </Box>
        ) : (
          <Box>
            <Box sx={{ fontSize: 14 }}>
              <Box component="span" sx={{ color: 'text.secondary' }}>Fuente: </Box>{fuenteBreve({ norma: analisis.fuente.norma ?? '', titulo: analisis.fuente.titulo ?? '', tipo_nombre: analisis.fuente.tipo_nombre ?? '' })}
              {analisis.fuente.paginas ? <Box component="span" sx={{ color: 'text.secondary' }}> · {analisis.fuente.paginas} páginas</Box> : null}
            </Box>
            <Box sx={{ ...tenue, fontSize: 13, mb: 1.5 }}>
              {fraseDeCarga(cuenta)} en {cuenta.organos} {cuenta.organos === 1 ? 'órgano' : 'órganos'}
              {analisis.resumen.igual ? ` · ${analisis.resumen.igual} ya estaban igual` : ''}{analisis.otra_fuente ? ` · ${analisis.otra_fuente} de otro documento se quedan` : ''}
            </Box>

            {!!analisis.incoherencias?.length && (
              <Alert severity="warning" sx={{ mb: 1.5 }}>
                <Box sx={{ fontWeight: 600 }}>La estructura del YAML no cuadra consigo misma. Corrígela y revisa otra vez:</Box>
                <Box component="ul" sx={{ m: 0, pl: 2.25 }}>{analisis.incoherencias.map((x) => <li key={x}>{x}</li>)}</Box>
              </Alert>
            )}
            {e && (
              <Alert severity={otraEstructura ? 'warning' : 'info'} sx={{ mb: 1.5 }}>
                {otraEstructura ? (
                  <>
                    El documento trae otra estructura que {e.contra || 'el organigrama del Directorio'}: {[e.altas.length ? `${e.altas.length} órganos nuevos` : '', e.renombrados.length ? `${e.renombrados.length} con otro nombre` : '', e.movidos.length ? `${e.movidos.length} en otro lugar` : '', e.bajas.length ? `${e.bajas.length} que ya no están` : ''].filter(Boolean).join(', ')}.
                    Conviene actualizar primero el organigrama: lo que no se ubica no se carga.
                  </>
                ) : `La estructura es la misma del Directorio.${analisis.dibujo ? ' El documento dice además cómo la dibuja: se guarda con lo demás.' : ''}`}
                {!!e.conservados?.length && <Box sx={{ mt: 0.5 }}>El documento no detalla las dependencias de {e.conservados.map((x) => `${x.organo} (${x.cuantos})`).join(', ')}: se quedan como están.</Box>}
                {!ensayo && <Box sx={{ mt: 1 }}><Button color="inherit" variant="outlined" size="small" onClick={() => void ensayar()} disabled={ocupado}>Ver cómo quedaría</Button></Box>}
                {ensayo && (
                  <Box sx={{ mt: 1 }}>
                    {otraEstructura && (
                      <Box>Al actualizar: {ensayo.plan.creados} se crean, {ensayo.plan.actualizados} se conservan, {ensayo.plan.trasladados} cambian de lugar o de nombre y {ensayo.plan.desactivados} se desactivan (no se borran).
                        {ensayo.plan.dudas?.length ? ` Hay ${ensayo.plan.dudas.length} dudas: revísalas en el cargador de organigramas.` : ''}
                      </Box>
                    )}
                    {bajas.length > 0 && (
                      <Box sx={{ mt: 1 }}>
                        <Box sx={{ fontWeight: 600 }}>Se desactivarían, porque el documento no las nombra:</Box>
                        <Box component="ul" sx={{ m: 0, pl: 2.25, maxHeight: 220, overflowY: 'auto' }}>
                          {bajas.map((b, i) => <li key={i}>{b.de}{b.padre ? `, de ${b.padre}` : ''}{b.personas ? ` (${b.personas} ${b.personas === 1 ? 'persona' : 'personas'})` : ''}</li>)}
                        </Box>
                        <Box sx={{ mt: 0.5 }}>Si alguna sigue vigente, añádela a «estructura» y revisa otra vez.</Box>
                      </Box>
                    )}
                    {ensayo.fuera.length > 0 && <Box sx={{ mt: 0.5 }}>No se tocan, porque no cuelgan de esta entidad en el Directorio: {ensayo.fuera.join(', ')}.</Box>}
                    <Box sx={{ mt: 1, fontWeight: 600 }}>{fraseDeEnsayo(ensayo)}</Box>
                    {ensayo.nuevas.length > 0 && (
                      <Box sx={{ maxHeight: 260, overflowY: 'auto' }}>
                        {ensayo.nuevas.map((o) => (
                          <ButtonBase key={o.clave} onClick={() => setMirando(o.institucion_id)} sx={{ display: 'block', width: '100%', textAlign: 'left', py: 0.75, borderRadius: '8px', '&:hover': { bgcolor: 'action.hover' } }}>
                            <Box sx={{ fontSize: 13, fontWeight: 600, overflowWrap: 'anywhere' }}>{o.nombre}</Box>
                            <Box sx={{ fontSize: 13, overflowWrap: 'anywhere' }}>{GRAVEDAD[o.gravedad].una}: {o.dice} {o.sustento && <Box component="span" sx={{ color: 'text.secondary' }}>({o.sustento})</Box>}</Box>
                          </ButtonBase>
                        ))}
                      </Box>
                    )}
                    <Box sx={{ mt: 1, display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                      <Button color="inherit" variant="outlined" size="small" onClick={() => setMirando(0)}>Ver el dibujo</Button>
                      {otraEstructura && <Button variant="contained" color="warning" size="small" disableElevation onClick={() => void aplicarOrganigrama()} disabled={ocupado || !!ensayo.plan.dudas?.length}>Actualizar el organigrama</Button>}
                    </Box>
                  </Box>
                )}
              </Alert>
            )}

            {ubicados.map((o) => <Organo key={o.n} o={o} voc={voc} rechazados={rechazados} alCambiar={setRechazados} />)}
            {ubicados.length === 0 && <Typography variant="body2" color="text.secondary" sx={{ py: 1 }}>Todo lo que trae el documento ya está cargado igual.</Typography>}

            {sinUbicar.length > 0 && (
              <Box sx={{ mt: 2 }}>
                <Typography sx={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase', color: 'warning.dark' }}>No se ubicaron en el Directorio · {sinUbicar.length}</Typography>
                <Typography sx={{ ...tenue, mb: 0.5 }}>Sus datos no se cargan. Si son órganos nuevos, actualiza el organigrama y revisa otra vez.</Typography>
                {sinUbicar.map((o) => <Box key={o.n} sx={{ fontSize: 13, py: 0.25 }}>{o.nombre}<Box component="span" sx={{ color: 'text.secondary' }}>{o.motivo ? ` · ${o.motivo}` : ''} · {o.ops.length} datos</Box></Box>)}
              </Box>
            )}
            {notas.length > 0 && (
              <Box sx={{ mt: 2 }}>
                <Button size="small" onClick={() => setMasNotas((v) => !v)}>{masNotas ? 'Ocultar' : 'Ver'} las {notas.length} observaciones de la lectura</Button>
                <Collapse in={masNotas} unmountOnExit>{notas.map((n, k) => <Box key={k} sx={{ fontSize: 13, py: 0.25, color: 'text.secondary', overflowWrap: 'anywhere' }}>{n}</Box>)}</Collapse>
              </Box>
            )}
          </Box>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 1.5 }}>
        {analisis ? (
          <>
            <Button onClick={() => limpiar(false)} disabled={ocupado}>Volver</Button>
            <Box sx={{ flex: 1 }} />
            <Button variant="contained" disableElevation onClick={() => void guardar()} disabled={ocupado || (sinDatos && !soloDibujo)}>Guardar {soloDibujo ? 'cómo se dibuja' : fraseDeCarga(cuenta)}</Button>
          </>
        ) : (
          <>
            <Button onClick={cerrar} disabled={ocupado}>Cancelar</Button>
            <Box sx={{ flex: 1 }} />
            <Button variant="contained" disableElevation onClick={() => void revisar()} disabled={ocupado || !yaml.trim()}>Revisar</Button>
          </>
        )}
      </DialogActions>
      {ensayo && mirando !== null && (
        <Dialog open onClose={() => setMirando(null)} maxWidth={false} fullWidth fullScreen={celular} PaperProps={{ sx: celular ? {} : { width: '94vw', maxWidth: '94vw', height: '90vh' } }}>
          <PanelOrganigrama raiz={{ ...entidad, siglas: entidad.siglas ?? '' }} dado={ensayo.organigrama} elegido={mirando || null} alAbrir={(id) => setMirando((v) => (v === id ? 0 : id))} alCerrar={() => setMirando(null)} />
        </Dialog>
      )}
    </Dialog>
  )
}
