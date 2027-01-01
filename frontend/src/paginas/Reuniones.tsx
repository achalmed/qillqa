/**
 * REUNIONES (2026-12-21, Fase 13, M1 paso 6): grabar una reunión desde el celular y leerla transcrita. Una lista y su
 * ficha; grabar es la acción principal. Mientras se graba manda PanelGrabando.tsx, que no depende de esta página. Dentro de la app
 * de Android, grabar abre su grabadora, que sigue con la pantalla apagada (telefono.ts).
 * Reglas de Edison (docs/decisiones.md §Grabar reuniones): se avisa y se confirma antes de grabar, la ve todo el equipo,
 * y el audio se borra a los 30 días aunque el texto se quede.
 * Desde el 2026-12-24 también se sube un audio ya grabado (Subir), el texto se corrige a mano y se descarga con sus subtítulos.
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { Alert, Box, Button, ButtonBase, Checkbox, CircularProgress, Dialog, FormControlLabel, IconButton, LinearProgress, Menu, MenuItem, TextField, Tooltip, Typography, useMediaQuery } from '@mui/material'
import { useTheme } from '@mui/material/styles'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import CloseIcon from '@mui/icons-material/Close'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import MicIcon from '@mui/icons-material/Mic'
import MicNoneOutlinedIcon from '@mui/icons-material/MicNoneOutlined'
import PlayArrowIcon from '@mui/icons-material/PlayArrow'
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined'
import { FICHA, FranjaTitulo, filaElegida, filaVelo } from '@qillqa/tiqsi'
import { Buscador, Vacio } from '@qillqa/tiqsi/estilo'
import Marco from '../componentes/Marco'
import { confirmar, pedirTexto } from '../componentes/Dialogos'
import { grabarConElTelefono } from '../abrirTelefono'
import { api, descargarBlob } from '../api'
import { avisoBreve } from '../avisoBreve'
import { copiarTexto } from '../copiar'
import { avisoSiCorresponde, guardarEn } from '../descargas'
import { PALETA } from '../paleta'
import { elTelefonoPuede } from '../telefono'
import { olvidar, trozosDe } from '../reuniones/almacen.ts'
import { alCambiarEnvio, cortadas, enviar, estadoEnvio } from '../reuniones/envio.ts'
import ControlRemoto from '../reuniones/ControlRemoto'
import ElegirMicrofono from '../reuniones/ElegirMicrofono'
import { alCambiarGrabadora, continuar, empezar, estadoGrabadora, finalizar, grabadoraDisponible } from '../reuniones/grabadora.ts'
import { EXTENSIONES_AUDIO, FRASE_AVISO, comoSrt, comoTexto, corregidos, duracionLarga, minutosFaltantes, nombreDeArchivo, paraCampoFecha, parrafos, reloj, reparoDeArchivo, tituloDeArchivo, tituloPropuesto, type Corte, type Grabacion, type Marca, type Segmento, type Vivo } from '../reuniones/puro.ts'
import { subirAudio } from '../reuniones/subida.ts'

type Estado = 'grabando' | 'incompleta' | 'por_unir' | 'por_transcribir' | 'transcribiendo' | 'lista' | 'fallida'
interface Reunion {
  clave: string; titulo: string; estado: Estado; grabada_por: string; es_mia: boolean; puede_borrar: boolean; origen: 'grabada' | 'archivo'
  inicio_en: string; duracion_ms: number; trozos_total: number | null; trozos_llegaron: number; faltantes: number[]
  cortes: Corte[]; marcas: Marca[]; vivo: Vivo | null
  audio: boolean; audio_bytes: number; audio_vence_en: string | null; audio_borrado_en: string | null
  tiene_texto: boolean; error: string; avance: number | null
}
interface Completa extends Reunion { texto: string; segmentos: Segmento[]; aviso_confirmado_en: string }
interface Lista { reuniones: Reunion[]; transcribe: boolean; dias_audio: number }

const CON_LA_APP = elTelefonoPuede('grabadora')
const EN_CURSO: Estado[] = ['grabando', 'incompleta', 'por_unir', 'por_transcribir', 'transcribiendo']
const fecha = (iso: string) => new Date(iso).toLocaleDateString('es-PE', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '')
const hora = (iso: string) => new Date(iso).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false })
const megas = (b: number) => (b < 100 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 ** 2).toLocaleString('es-PE', { maximumFractionDigits: 1 })} MB`)
const diasHasta = (iso: string) => Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000)

/** En qué va, en una frase; vacía si ya está lista y no hay nada que decir. */
function enQueVa(r: Reunion, porEnviar: number, transcribe: boolean): string {
  if (porEnviar) return `${porEnviar === 1 ? 'Falta enviar 1 minuto' : `Faltan enviar ${porEnviar} minutos`} desde este equipo`
  if (r.vivo) return r.vivo.fase === 'pausa' ? `En pausa a los ${reloj(r.vivo.ms)}, en otro equipo` : `Grabándose ahora: ${reloj(r.vivo.ms)}`
  if (r.estado === 'grabando') return r.trozos_llegaron ? `Grabándose: han llegado ${r.trozos_llegaron} min` : 'Grabándose'
  if (r.estado === 'incompleta') return 'Esperando lo que falta del teléfono'
  if (r.estado === 'por_unir') return r.origen === 'archivo' ? 'Preparando el audio' : 'Uniendo el audio'
  if (r.estado === 'por_transcribir') return transcribe ? 'En espera para transcribir' : 'Guardada; el servidor aún no puede transcribir'
  if (r.estado === 'transcribiendo') return `Transcribiendo${r.avance ? `, ${Math.round(r.avance * 100)} %` : ''}`
  if (r.estado === 'fallida') return r.origen === 'archivo' && !r.audio ? 'El archivo no trae audio' : 'No se pudo transcribir'
  if (r.audio_vence_en && r.audio && diasHasta(r.audio_vence_en) <= 3) return `El audio se borra el ${fecha(r.audio_vence_en)}`
  return ''
}

const lineaDatos = (r: Reunion) => [`${fecha(r.inicio_en)}, ${hora(r.inicio_en)}`, r.duracion_ms ? duracionLarga(r.duracion_ms) : '', r.grabada_por].filter(Boolean).join(' · ')

export default function Reuniones() {
  const navegar = useNavigate()
  const [consulta] = useSearchParams()
  const ver = consulta.get('ver') ?? ''
  const preparar = consulta.get('grabar') === '1'
  const subiendo = consulta.get('subir') === '1'
  const celular = useMediaQuery(useTheme().breakpoints.down('md'))
  const envio = useSyncExternalStore(alCambiarEnvio, estadoEnvio)
  const { fase } = useSyncExternalStore(alCambiarGrabadora, estadoGrabadora)
  const [lista, setLista] = useState<Lista | null>(null)
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  const [abiertas, setAbiertas] = useState<Grabacion[]>([])

  const cargar = useCallback(async () => {
    try {
      setLista(await api<Lista>(`/api/reuniones${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`))
      setError('')
    } catch (e) { setError((e as Error).message) }
  }, [q])
  useEffect(() => { const t = window.setTimeout(() => void cargar(), q ? 300 : 0); return () => window.clearTimeout(t) }, [cargar, q])

  // Lo que quedó abierto en este equipo (la pestaña se cerró grabando) y lo que falta enviar.
  const revisar = useCallback(() => { void cortadas().then(setAbiertas) }, [])
  useEffect(() => { if (fase === 'inactiva') { revisar(); void enviar() } }, [fase, revisar])
  // Al terminar de enviarse algo, y mientras algo se una o se transcriba, la lista se pone al día sola.
  useEffect(() => { if (!envio.enviando) void cargar() }, [envio.enviando]) // eslint-disable-line react-hooks/exhaustive-deps
  const enCurso = lista?.reuniones.some((r) => EN_CURSO.includes(r.estado)) ?? false
  useEffect(() => {
    if (!enCurso) return
    const t = window.setInterval(() => { if (!document.hidden) void cargar() }, 8000)
    return () => window.clearInterval(t)
  }, [enCurso, cargar])

  const ir = (a: string) => navegar(a ? `/reuniones?${a}` : '/reuniones')
  // «Grabar una reunión» del menú llega como `?grabar=1`: en la app abre lo mismo que el botón.
  useEffect(() => {
    if (!preparar || !CON_LA_APP) return
    navegar('/reuniones', { replace: true })
    void grabarConElTelefono()
  }, [preparar, navegar])
  const reuniones = lista?.reuniones ?? []
  const grabar = (
    <Button variant="contained" disableElevation startIcon={<MicIcon />} disabled={fase !== 'inactiva'} onClick={() => { if (CON_LA_APP) void grabarConElTelefono(); else ir('grabar=1') }}
      sx={{ height: { xs: 56, md: 44 }, px: 3, borderRadius: 999, fontSize: { xs: 16, md: 14 }, width: { xs: '100%', md: 'auto' }, whiteSpace: 'nowrap' }}>
      Grabar una reunión
    </Button>
  )
  const subir = (
    <Button variant="outlined" startIcon={<UploadFileOutlinedIcon />} onClick={() => ir('subir=1')}
      sx={{ height: { xs: 48, md: 44 }, px: 2.5, borderRadius: 999, fontSize: { xs: 15, md: 14 }, width: { xs: '100%', md: 'auto' }, whiteSpace: 'nowrap' }}>
      Subir un audio
    </Button>
  )

  return (
    <Marco modulo="reuniones" titulo="Reuniones" sinReservaFlotante>
      {(!celular || !ver) && (
        <FranjaTitulo titulo="Reuniones" sx={{ m: { xs: 1.5, md: 2 }, mb: 0, flexShrink: 0 }}
          contexto={`Grabadas por el equipo. El audio se borra a los ${lista?.dias_audio ?? 30} días; el texto se queda.`}>
          {grabar}
          {subir}
          {(reuniones.length > 4 || q) && <Buscador valor={q} alCambiar={setQ} placeholder="Buscar en lo que se dijo" sx={{ width: { xs: '100%', md: 260 } }} />}
        </FranjaTitulo>
      )}
      <Box sx={{ flex: '1 1 0', minHeight: 0, display: 'flex', alignItems: 'flex-start', gap: 2, p: { xs: 1.5, md: 2 }, bgcolor: PALETA.fondo }}>
        {(!celular || !ver) && (
          <Box sx={{ width: { xs: '100%', md: 400 }, flexShrink: 0, display: 'grid', gap: 1.5 }}>
            {fase === 'inactiva' && abiertas.map((g) => <Abierta key={g.clave} g={g} alResolver={revisar} />)}
            {error && <Alert severity="warning">{error}</Alert>}
            {envio.problema && fase === 'inactiva' && <Alert severity="info">{envio.problema}</Alert>}
            {!lista && !error && <Box sx={{ py: 6, display: 'grid', placeItems: 'center' }}><CircularProgress size={28} /></Box>}
            {lista && !reuniones.length && (
              <Box sx={{ ...FICHA }}>
                <Vacio icono={<MicNoneOutlinedIcon />} titulo={q ? 'Nada con esas palabras' : 'Todavía no hay reuniones'}
                  texto={q ? undefined : 'Ponga el celular en la mesa y grabe, o suba un audio que ya tenga: el texto aparecerá aquí.'} />
              </Box>
            )}
            {reuniones.length > 0 && (
              <Box component="ul" sx={{ ...FICHA, m: 0, p: 0.75, listStyle: 'none' }}>
                {reuniones.map((r) => {
                  const estado = enQueVa(r, envio.pendientes[r.clave] ?? 0, lista?.transcribe ?? true)
                  const elegida = !celular && r.clave === ver
                  return (
                    <Box component="li" key={r.clave}>
                      <ButtonBase onClick={() => ir(`ver=${r.clave}`)} focusRipple sx={{ width: '100%', display: 'block', textAlign: 'left', px: 1.5, py: 1.25, borderRadius: '14px', ...(elegida ? filaElegida : filaVelo) }}>
                        <Typography sx={{ fontSize: 15, fontWeight: 600, lineHeight: 1.35 }}>{r.titulo}</Typography>
                        <Typography className="fila-tenue" sx={{ fontSize: 13, color: 'text.secondary' }}>{lineaDatos(r)}</Typography>
                        {estado && <Typography className="fila-tenue" sx={{ fontSize: 13, color: r.estado === 'fallida' ? PALETA.error : PALETA.aviso }}>{estado}</Typography>}
                        {r.estado === 'transcribiendo' && <LinearProgress variant={r.avance ? 'determinate' : 'indeterminate'} value={(r.avance ?? 0) * 100} sx={{ mt: 0.75, height: 3, borderRadius: 2 }} />}
                      </ButtonBase>
                    </Box>
                  )
                })}
              </Box>
            )}
          </Box>
        )}
        {ver && <Ficha key={ver} clave={ver} porEnviar={envio.pendientes[ver] ?? 0} version={lista?.reuniones.find((r) => r.clave === ver)} transcribe={lista?.transcribe ?? true}
          celular={celular} alVolver={() => ir('')} alCambiar={() => void cargar()} />}
        {!ver && !celular && reuniones.length > 0 && <Box sx={{ ...FICHA, flex: 1 }}><Vacio titulo="Elija una reunión" texto="Aquí se lee lo que se dijo, con su minuto." /></Box>}
      </Box>
      {preparar && !CON_LA_APP && (fase === 'inactiva' || fase === 'abriendo') && <Preparar celular={celular} alCerrar={() => navegar('/reuniones', { replace: true })} />}
      {subiendo && <Subir celular={celular} dias={lista?.dias_audio ?? 30} alCerrar={() => navegar('/reuniones', { replace: true })}
        alSubir={(clave) => { navegar(`/reuniones?ver=${clave}`, { replace: true }); void cargar() }} />}
    </Marco>
  )
}

/** Una que quedó abierta en este equipo: nadie decide por la persona si se sigue o se termina. */
function Abierta({ g, alResolver }: { g: Grabacion; alResolver: () => void }) {
  const [error, setError] = useState('')
  const seguir = () => continuar(g).catch((e: Error) => setError(e.message))
  const acabar = async () => { await finalizar(g); alResolver() }
  const descartar = async () => { await olvidar(g.clave); alResolver() }
  const vacia = g.siguiente <= 1
  return (
    <Box sx={{ ...FICHA, p: 2, borderColor: PALETA.avisoBorde, bgcolor: PALETA.superficie }}>
      <Typography sx={{ fontWeight: 600, fontSize: 15 }}>Una grabación quedó abierta</Typography>
      <Typography sx={{ fontSize: 14, color: 'text.secondary', mt: 0.25 }}>
        {vacia ? `«${g.titulo}» se cerró antes de grabar nada.` : `«${g.titulo}» se cortó a los ${reloj(g.duracion_ms)}. Lo grabado hasta ahí está a salvo.`}
      </Typography>
      {error && <Alert severity="warning" sx={{ mt: 1 }}>{error}</Alert>}
      <Box sx={{ display: 'flex', gap: 1, mt: 1.5 }}>
        <Button variant="contained" disableElevation onClick={() => void seguir()} sx={{ flex: 1, minHeight: 44 }}>Seguir grabando</Button>
        <Button variant="outlined" onClick={() => void (vacia ? descartar() : acabar())} sx={{ flex: 1, minHeight: 44 }}>{vacia ? 'Descartar' : 'Terminarla'}</Button>
      </Box>
    </Box>
  )
}

/** Antes de grabar: se avisa en voz alta y se confirma. Sin la casilla, no se graba. */
function Preparar({ celular, alCerrar }: { celular: boolean; alCerrar: () => void }) {
  const [titulo, setTitulo] = useState('')
  const [avise, setAvise] = useState(false)
  const [error, setError] = useState('')
  const [abriendo, setAbriendo] = useState(false)
  const propuesto = useMemo(() => tituloPropuesto(new Date()), [])
  const grabar = async () => {
    setAbriendo(true)
    setError('')
    try {
      await empezar(titulo || propuesto)
      alCerrar()
    } catch (e) { setError((e as Error).message) } finally { setAbriendo(false) }
  }
  return (
    <Dialog open fullScreen={celular} maxWidth="sm" fullWidth onClose={abriendo ? undefined : alCerrar} aria-labelledby="preparar-titulo">
      <Box sx={{ minHeight: celular ? '100%' : 0, display: 'flex', flexDirection: 'column', gap: 2.5, p: { xs: 2, sm: 3 }, pt: { xs: 'calc(12px + env(safe-area-inset-top, 0px))', sm: 3 }, pb: { xs: 'calc(20px + env(safe-area-inset-bottom, 0px))', sm: 3 } }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Typography id="preparar-titulo" component="h2" sx={{ flex: 1, fontSize: 20, fontWeight: 700 }}>Grabar una reunión</Typography>
          <IconButton onClick={alCerrar} aria-label="Cerrar" sx={{ width: 44, height: 44, mr: -1 }}><CloseIcon /></IconButton>
        </Box>
        <TextField label="De qué trata" placeholder={propuesto} value={titulo} onChange={(e) => setTitulo(e.target.value)} inputProps={{ maxLength: 200 }} InputLabelProps={{ shrink: true }} fullWidth />
        <Box>
          <Typography sx={{ fontSize: 14, fontWeight: 600, mb: 1 }}>Léales esto a los presentes</Typography>
          <Typography component="blockquote" sx={{ m: 0, p: 2, borderRadius: '16px', bgcolor: PALETA.superficieMedia, fontSize: { xs: 20, sm: 18 }, lineHeight: 1.45 }}>“{FRASE_AVISO}”</Typography>
        </Box>
        <FormControlLabel sx={{ alignItems: 'flex-start', mx: 0, gap: 1, '& .MuiFormControlLabel-label': { fontSize: 16, pt: 1 } }}
          control={<Checkbox checked={avise} onChange={(e) => setAvise(e.target.checked)} sx={{ ml: -1 }} />} label="Avisé a los presentes y están de acuerdo" />
        <Box sx={{ flex: 1 }} />
        {error && <Alert severity="warning">{error}</Alert>}
        {!grabadoraDisponible() && <Alert severity="warning">Este navegador no puede grabar. Abra Qillqa por su dirección segura (https) en Chrome o Safari al día.</Alert>}
        <ElegirMicrofono />
        <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>
          {celular ? 'Deje el celular en la mesa, con esta pantalla abierta y, si puede, cargando. Si entra una llamada o se bloquea la pantalla, la grabación puede detenerse.'
            : 'Puede conectar un micrófono externo a esta computadora y elegirlo arriba. Deje la pestaña abierta y la computadora enchufada; podrá pausarla o terminarla también desde su celular.'}
        </Typography>
        <Button variant="contained" disableElevation size="large" startIcon={abriendo ? <CircularProgress size={18} color="inherit" /> : <MicIcon />} disabled={!avise || abriendo || !grabadoraDisponible()} onClick={() => void grabar()}
          sx={{ height: 56, borderRadius: 999, fontSize: 16 }}>
          {abriendo ? 'Abriendo el micrófono' : 'Empezar a grabar'}
        </Button>
      </Box>
    </Dialog>
  )
}

/** Un audio (o un video) grabado con otra cosa: se elige, se dice de qué trata y cuándo fue, y se confirma el aviso. */
function Subir({ celular, dias, alCerrar, alSubir }: { celular: boolean; dias: number; alCerrar: () => void; alSubir: (clave: string) => void }) {
  const [archivo, setArchivo] = useState<File | null>(null)
  const [titulo, setTitulo] = useState('')
  const [cuando, setCuando] = useState('')
  const [sabian, setSabian] = useState(false)
  const [error, setError] = useState('')
  const [avance, setAvance] = useState<number | null>(null)
  const [encima, setEncima] = useState(false)
  const entrada = useRef<HTMLInputElement>(null)
  const corte = useRef<AbortController | null>(null)
  // La clave nace con el diálogo: reintentar la misma subida no crea otra reunión.
  const clave = useMemo(() => crypto.randomUUID(), [])
  const enviando = avance !== null
  useEffect(() => () => corte.current?.abort(), [])

  const elegir = (f: File | undefined | null) => {
    if (!f) return
    const reparo = reparoDeArchivo(f.name, f.size)
    setError(reparo)
    if (reparo) return
    setArchivo(f)
    setTitulo((t) => t || tituloDeArchivo(f.name))
    setCuando(paraCampoFecha(new Date(f.lastModified || Date.now())))
  }
  const enviar = async () => {
    if (!archivo) return
    setError('')
    setAvance(0)
    corte.current = new AbortController()
    try {
      const inicio = cuando ? new Date(cuando) : new Date()
      await subirAudio(clave, archivo, { titulo: titulo.trim() || tituloDeArchivo(archivo.name), inicio_en: (Number.isNaN(inicio.getTime()) ? new Date() : inicio).toISOString(), confirmado: sabian },
        setAvance, corte.current.signal)
      avisoBreve('Subido. Se está transcribiendo.')
      alSubir(clave)
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError((e as Error).message)
      setAvance(null)
    }
  }
  const cerrar = () => { corte.current?.abort(); alCerrar() }
  return (
    <Dialog open fullScreen={celular} maxWidth="sm" fullWidth onClose={enviando ? undefined : cerrar} aria-labelledby="subir-titulo">
      <Box sx={{ minHeight: celular ? '100%' : 0, display: 'flex', flexDirection: 'column', gap: 2.5, p: { xs: 2, sm: 3 }, pt: { xs: 'calc(12px + env(safe-area-inset-top, 0px))', sm: 3 }, pb: { xs: 'calc(20px + env(safe-area-inset-bottom, 0px))', sm: 3 } }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Typography id="subir-titulo" component="h2" sx={{ flex: 1, fontSize: 20, fontWeight: 700 }}>Subir un audio</Typography>
          <IconButton onClick={cerrar} aria-label="Cerrar" sx={{ width: 44, height: 44, mr: -1 }}><CloseIcon /></IconButton>
        </Box>
        <input ref={entrada} type="file" hidden accept={['audio/*', 'video/*', ...EXTENSIONES_AUDIO.map((e) => `.${e}`)].join(',')}
          onChange={(e) => { elegir(e.target.files?.[0]); e.target.value = '' }} />
        <ButtonBase disabled={enviando} onClick={() => entrada.current?.click()} focusRipple
          onDragOver={(e) => { e.preventDefault(); setEncima(true) }} onDragLeave={() => setEncima(false)}
          onDrop={(e) => { e.preventDefault(); setEncima(false); elegir(e.dataTransfer.files?.[0]) }}
          sx={{ display: 'grid', justifyItems: 'center', gap: 0.5, p: 2.5, borderRadius: '16px', border: '1.5px dashed', borderColor: encima ? PALETA.acento : 'divider', bgcolor: encima ? PALETA.superficieMedia : 'transparent', textAlign: 'center' }}>
          <UploadFileOutlinedIcon sx={{ color: PALETA.acento }} />
          <Typography sx={{ fontSize: 15, fontWeight: 600, overflowWrap: 'anywhere' }}>{archivo ? archivo.name : 'Elegir el archivo'}</Typography>
          <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>
            {archivo ? `${megas(archivo.size)} · toque para cambiarlo` : 'Un audio o un video: mp3, m4a, wav, ogg, opus (WhatsApp), mp4… hasta 1 GB'}
          </Typography>
        </ButtonBase>
        <TextField label="De qué trata" value={titulo} onChange={(e) => setTitulo(e.target.value)} inputProps={{ maxLength: 200 }} InputLabelProps={{ shrink: true }} disabled={enviando} fullWidth />
        <TextField label="Cuándo fue" type="datetime-local" value={cuando} onChange={(e) => setCuando(e.target.value)} InputLabelProps={{ shrink: true }} disabled={enviando} fullWidth />
        <FormControlLabel sx={{ alignItems: 'flex-start', mx: 0, gap: 1, '& .MuiFormControlLabel-label': { fontSize: 16, pt: 1 } }}
          control={<Checkbox checked={sabian} disabled={enviando} onChange={(e) => setSabian(e.target.checked)} sx={{ ml: -1 }} />} label="Quienes se oyen sabían que se grababa y estuvieron de acuerdo" />
        <Box sx={{ flex: 1 }} />
        {error && <Alert severity="warning">{error}</Alert>}
        <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>
          Lo verá y lo oirá todo el equipo. El audio se borra a los {dias} días; el texto se queda.
        </Typography>
        {enviando && (
          <Box>
            <LinearProgress variant="determinate" value={Math.round((avance ?? 0) * 100)} sx={{ height: 4, borderRadius: 2 }} />
            <Typography sx={{ mt: 0.75, fontSize: 13, color: 'text.secondary' }}>Subiendo, {Math.round((avance ?? 0) * 100)} %. No cierre esta ventana.</Typography>
          </Box>
        )}
        <Button variant="contained" disableElevation size="large" startIcon={enviando ? <CircularProgress size={18} color="inherit" /> : <UploadFileOutlinedIcon />} disabled={!archivo || !sabian || enviando} onClick={() => void enviar()}
          sx={{ height: 56, borderRadius: 999, fontSize: 16 }}>
          {enviando ? 'Subiendo' : 'Subir y transcribir'}
        </Button>
      </Box>
    </Dialog>
  )
}

function Ficha({ clave, version, porEnviar, transcribe, celular, alVolver, alCambiar }: {
  clave: string; version?: Reunion; porEnviar: number; transcribe: boolean; celular: boolean; alVolver: () => void; alCambiar: () => void
}) {
  const [r, setR] = useState<Completa | null>(null)
  const [error, setError] = useState('')
  const [audio, setAudio] = useState('')
  const [bajando, setBajando] = useState(false)
  const [rechazados, setRechazados] = useState(0)
  const [borrador, setBorrador] = useState<string[] | null>(null)   // el texto mientras se corrige, un párrafo por casilla
  const [guardando, setGuardando] = useState(false)
  const [menu, setMenu] = useState<HTMLElement | null>(null)
  const aqui = useSyncExternalStore(alCambiarGrabadora, estadoGrabadora).clave === clave   // la graba este mismo equipo: manda su panel
  const reproductor = useRef<HTMLAudioElement>(null)
  const leer = useCallback(() => api<Completa>(`/api/reuniones/${clave}`).then((x) => { setR(x); setError('') }, (e: Error) => setError(e.message)), [clave])
  // La lista se pone al día sola; la ficha vuelve a leer cuando allí cambió algo suyo.
  const marca = version ? `${version.estado}|${version.trozos_llegaron}|${version.audio}|${version.titulo}` : ''
  useEffect(() => { void leer() }, [leer, marca, porEnviar])
  // Mientras se graba en otro equipo, su reloj y su nivel se piden cada pocos segundos.
  const enVivo = r?.estado === 'grabando' || r?.estado === 'incompleta'
  useEffect(() => {
    if (!enVivo || aqui) return
    const t = window.setInterval(() => { if (!document.hidden) void leer() }, 2500)
    return () => window.clearInterval(t)
  }, [enVivo, aqui, leer])
  useEffect(() => { void trozosDe(clave).then((t) => setRechazados(t.filter((x) => x.rechazado).length), () => undefined) }, [clave, porEnviar])
  useEffect(() => () => { if (audio) URL.revokeObjectURL(audio) }, [audio])
  const texto = useMemo(() => parrafos(r?.segmentos ?? []), [r])

  const escuchar = async (desde?: number) => {
    try {
      if (!audio) {
        setBajando(true)
        setAudio(URL.createObjectURL(await descargarBlob(`/api/reuniones/${clave}/audio`)))
      }
      window.setTimeout(() => {
        const a = reproductor.current
        if (!a) return
        if (desde !== undefined) a.currentTime = desde
        void a.play().catch(() => undefined)
      }, 60)
    } catch (e) { avisoBreve((e as Error).message) } finally { setBajando(false) }
  }
  const hacer = async (ruta: string, opciones: RequestInit, dicho: string) => {
    try {
      await api(ruta, opciones)
      avisoBreve(dicho)
      alCambiar()
      return true
    } catch (e) { avisoBreve((e as Error).message); return false }
  }
  const renombrar = async () => {
    const t = await pedirTexto('', { titulo: 'De qué trata', inicial: r?.titulo, aceptar: 'Guardar' })
    if (t?.trim() && await hacer(`/api/reuniones/${clave}`, { method: 'PATCH', body: JSON.stringify({ titulo: t }) }, 'Guardado.')) void leer()
  }
  const borrarAudio = async () => {
    if (await confirmar('El texto se queda. El audio no se puede recuperar.', { titulo: '¿Borrar el audio?', aceptar: 'Borrar el audio', peligro: true })
      && await hacer(`/api/reuniones/${clave}?solo_audio=true`, { method: 'DELETE' }, 'Se borró el audio.')) { setAudio(''); void leer() }
  }
  const borrar = async () => {
    if (await confirmar('Se borran el audio y el texto, para todo el equipo. No se pueden recuperar.', { titulo: '¿Borrar la reunión?', aceptar: 'Borrar', peligro: true })
      && await hacer(`/api/reuniones/${clave}`, { method: 'DELETE' }, 'Se borró la reunión.')) { await olvidar(clave).catch(() => undefined); alVolver() }
  }
  const guardarTexto = async () => {
    if (!borrador) return
    setGuardando(true)
    try {
      await api(`/api/reuniones/${clave}/texto`, { method: 'PUT', body: JSON.stringify({ segmentos: corregidos(texto, borrador) }) })
      await leer()
      setBorrador(null)
      avisoBreve('Texto guardado.')
      alCambiar()
    } catch (e) { avisoBreve((e as Error).message) } finally { setGuardando(false) }
  }
  const guardar = async (que: 'txt' | 'srt' | 'm4a') => {
    setMenu(null)
    if (!r) return
    const nombre = `${nombreDeArchivo(r.titulo)}.${que}`
    try {
      const blob = que === 'm4a' ? await descargarBlob(`/api/reuniones/${clave}/audio`)
        : new Blob([que === 'txt' ? comoTexto(r.titulo, lineaDatos(r), texto, r.marcas) : comoSrt(r.segmentos)], { type: 'text/plain;charset=utf-8' })
      const dicho = avisoSiCorresponde(await guardarEn(blob, nombre, true), nombre)
      if (dicho) avisoBreve(dicho)
    } catch (e) { if ((e as Error).name !== 'AbortError') avisoBreve((e as Error).message) }
  }
  const cerrarla = async () => {
    if (await confirmar('Se unirá y transcribirá lo que llegó. Si el teléfono envía después lo que falta, se añade solo.', { titulo: '¿Terminar con lo que hay?', aceptar: 'Terminar' })
      && await hacer(`/api/reuniones/${clave}/cerrar`, { method: 'POST' }, 'Empieza a unirse.')) void leer()
  }

  const estado = r ? enQueVa({ ...r, ...(version ? { avance: version.avance } : {}) }, porEnviar, transcribe) : ''
  return (
    <Box component="article" sx={{ ...FICHA, flex: 1, width: '100%', p: { xs: 2, md: 3 } }}>
      {celular && <Button startIcon={<ArrowBackIcon />} onClick={alVolver} sx={{ ml: -1, mb: 0.5, minHeight: 44 }}>Reuniones</Button>}
      {error && <Alert severity="warning">{error}</Alert>}
      {!r && !error && <Box sx={{ py: 6, display: 'grid', placeItems: 'center' }}><CircularProgress size={28} /></Box>}
      {r && (
        <>
          <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
            <Typography component="h2" sx={{ flex: 1, minWidth: 0, fontSize: { xs: 22, md: 24 }, fontWeight: 700, lineHeight: 1.25, overflowWrap: 'anywhere' }}>{r.titulo}</Typography>
            {r.es_mia && <Tooltip title="Cambiar el título"><IconButton onClick={() => void renombrar()} aria-label="Cambiar el título" sx={{ width: 44, height: 44, mt: -0.75 }}><EditOutlinedIcon fontSize="small" /></IconButton></Tooltip>}
          </Box>
          <Typography sx={{ mt: 0.5, fontSize: 14, color: 'text.secondary' }}>{lineaDatos(r)}</Typography>

          <Box sx={{ mt: 2, display: 'grid', gap: 1 }}>
            {r.vivo && !aqui && <ControlRemoto clave={clave} vivo={r.vivo} esMia={r.es_mia} alCambiar={() => void leer()} />}
            {estado && r.estado !== 'lista' && r.estado !== 'fallida' && !(r.vivo && !aqui) && (
              <Box>
                <Typography sx={{ fontSize: 14, color: PALETA.aviso }}>{estado}</Typography>
                {['por_unir', 'transcribiendo'].includes(r.estado) && <LinearProgress variant={version?.avance ? 'determinate' : 'indeterminate'} value={(version?.avance ?? 0) * 100} sx={{ mt: 1, height: 4, borderRadius: 2 }} />}
                {r.estado === 'incompleta' && !porEnviar && r.es_mia && r.trozos_llegaron > 0 && (
                  <Box sx={{ mt: 1 }}>
                    <Typography sx={{ fontSize: 14, color: 'text.secondary', mb: 1 }}>Han llegado {r.trozos_llegaron} de {r.trozos_total ?? '?'} minutos. Abra Qillqa en el teléfono con que grabó para que envíe el resto.</Typography>
                    <Button variant="outlined" onClick={() => void cerrarla()} sx={{ minHeight: 44 }}>Terminar con lo que llegó</Button>
                  </Box>
                )}
              </Box>
            )}
            {r.estado === 'fallida' && (
              <Alert severity="error" action={r.audio || (!r.audio_borrado_en && r.origen !== 'archivo') ? <Button color="inherit" onClick={() => void hacer(`/api/reuniones/${clave}/transcribir`, { method: 'POST' }, 'Se volverá a intentar.')}>Reintentar</Button> : undefined}>
                {r.origen === 'archivo' && !r.audio ? 'El archivo no trae audio que se pueda leer. Borre esta reunión y suba otro.' : r.audio ? 'No se pudo transcribir. El audio está guardado.' : 'No se pudo armar el audio.'}
              </Alert>
            )}
            {r.cortes.length > 0 && (
              <Alert severity="warning">
                El teléfono dejó de grabar {r.cortes.map((c) => `de ${hora(c.desde)} a ${hora(c.hasta)} (en ${reloj(c.en_ms)})`).join(', ')}. Lo dicho en ese rato no está.
              </Alert>
            )}
            {r.faltantes.length > 0 && <Alert severity="warning">Falta {minutosFaltantes(r.faltantes)}: no llegó completo desde el teléfono, y en el audio es un silencio.</Alert>}
            {rechazados > 0 && (
              <Alert severity="warning" action={<Button color="inherit" onClick={() => void olvidar(clave).then(() => setRechazados(0))}>Quitar</Button>}>
                {rechazados === 1 ? 'El servidor no aceptó un minuto' : `El servidor no aceptó ${rechazados} minutos`} de esta grabación; sigue en este equipo.
              </Alert>
            )}
          </Box>

          {r.audio && (
            <Box sx={{ mt: 2 }}>
              {audio
                ? <Box component="audio" ref={reproductor} src={audio} controls sx={{ width: '100%', height: 44 }} />
                : (
                  <Button variant="outlined" startIcon={bajando ? <CircularProgress size={16} /> : <PlayArrowIcon />} disabled={bajando} onClick={() => void escuchar()} sx={{ minHeight: 44, borderRadius: 999, px: 2.5 }}>
                    Escuchar ({megas(r.audio_bytes)})
                  </Button>
                )}
              {r.audio_vence_en && <Typography sx={{ mt: 0.75, fontSize: 13, color: 'text.secondary' }}>El audio se borra el {fecha(r.audio_vence_en)}.</Typography>}
            </Box>
          )}
          {r.audio_borrado_en && <Typography sx={{ mt: 1, fontSize: 13, color: 'text.secondary' }}>El audio se borró el {fecha(r.audio_borrado_en)}; queda el texto.</Typography>}

          {r.marcas.length > 0 && (
            <Box sx={{ mt: 2.5 }}>
              <Typography sx={{ fontSize: 14, fontWeight: 600, mb: 0.5 }}>Momentos marcados</Typography>
              <Box component="ul" sx={{ m: 0, p: 0, listStyle: 'none' }}>
                {r.marcas.map((m) => (
                  <Box component="li" key={m.en_ms}>
                    <ButtonBase disabled={!r.audio} onClick={() => void escuchar(m.en_ms / 1000)} focusRipple aria-label={`Escuchar desde ${reloj(m.en_ms)}`}
                      sx={{ width: '100%', display: 'flex', gap: 1.5, alignItems: 'baseline', justifyContent: 'flex-start', textAlign: 'left', minHeight: 36, px: 1, borderRadius: '10px', ...filaVelo }}>
                      <Typography component="span" sx={{ width: 56, flexShrink: 0, fontSize: 13, fontVariantNumeric: 'tabular-nums', color: r.audio ? PALETA.acento : PALETA.textoTenue }}>{reloj(m.en_ms)}</Typography>
                      <Typography component="span" sx={{ fontSize: 15, overflowWrap: 'anywhere', color: m.nota ? 'text.primary' : 'text.secondary' }}>{m.nota || 'Momento marcado'}</Typography>
                    </ButtonBase>
                  </Box>
                ))}
              </Box>
            </Box>
          )}
          {texto.length > 0 && (
            <Box sx={{ mt: 2.5, display: 'grid', gap: 1.5 }}>
              {texto.map((p, i) => (
                <Box key={p.d} sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '64px 1fr' }, columnGap: 1.5 }}>
                  <ButtonBase disabled={!r.audio} onClick={() => void escuchar(p.d)} aria-label={`Escuchar desde ${reloj(p.d * 1000)}`}
                    sx={{ justifySelf: 'start', alignSelf: 'start', minHeight: 24, '@media (pointer: coarse)': { minHeight: { xs: 36, sm: 24 } }, fontSize: 13, fontVariantNumeric: 'tabular-nums', color: r.audio ? PALETA.acento : PALETA.textoTenue }}>
                    {reloj(p.d * 1000)}
                  </ButtonBase>
                  {borrador
                    ? <TextField multiline fullWidth size="small" value={borrador[i] ?? ''} disabled={guardando} inputProps={{ 'aria-label': `Texto desde ${reloj(p.d * 1000)}` }}
                        onChange={(e) => setBorrador((b) => (b ? b.map((t, k) => (k === i ? e.target.value : t)) : b))} sx={{ '& textarea': { fontSize: 16, lineHeight: 1.6 } }} />
                    : <Typography sx={{ fontSize: 16, lineHeight: 1.6, overflowWrap: 'anywhere' }}>{p.t}</Typography>}
                </Box>
              ))}
              <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>
                {borrador ? 'Toque un minuto para oírlo mientras corrige. Un párrafo que deje vacío se quita.' : 'Texto automático: revise nombres y cifras con el audio antes de citarlo.'}
              </Typography>
            </Box>
          )}
          {r.estado === 'lista' && !texto.length && <Typography sx={{ mt: 2.5, color: 'text.secondary' }}>No se reconoció ninguna voz.</Typography>}

          <Box sx={{ mt: 3, pt: 1.5, borderTop: '1px solid', borderColor: 'divider', display: 'flex', flexWrap: 'wrap', gap: 1, '& .MuiButton-root': { minHeight: 44 } }}>
            {borrador ? (
              <>
                <Button variant="contained" disableElevation disabled={guardando} onClick={() => void guardarTexto()}>Guardar el texto</Button>
                <Button color="inherit" disabled={guardando} onClick={() => setBorrador(null)}>Cancelar</Button>
              </>
            ) : (
              <>
                {texto.length > 0 && <Button onClick={() => void copiarTexto(comoTexto(r.titulo, lineaDatos(r), texto, r.marcas)).then(() => avisoBreve('Texto copiado.'))}>Copiar el texto</Button>}
                {texto.length > 0 && r.es_mia && r.estado === 'lista' && <Button onClick={() => setBorrador(texto.map((p) => p.t))}>Corregir el texto</Button>}
                {(texto.length > 0 || r.audio) && <Button onClick={(e) => setMenu(e.currentTarget)} aria-haspopup="menu">Descargar</Button>}
                {r.puede_borrar && r.audio && r.estado === 'lista' && <Button color="inherit" onClick={() => void borrarAudio()}>Borrar el audio</Button>}
                {r.puede_borrar && <Button color="error" onClick={() => void borrar()}>Borrar la reunión</Button>}
              </>
            )}
          </Box>
          <Menu anchorEl={menu} open={Boolean(menu)} onClose={() => setMenu(null)}>
            {texto.length > 0 && <MenuItem onClick={() => void guardar('txt')}>El texto, con sus minutos (.txt)</MenuItem>}
            {texto.length > 0 && <MenuItem onClick={() => void guardar('srt')}>Subtítulos para un video (.srt)</MenuItem>}
            {r.audio && <MenuItem onClick={() => void guardar('m4a')}>El audio (.m4a)</MenuItem>}
          </Menu>
        </>
      )}
    </Box>
  )
}
