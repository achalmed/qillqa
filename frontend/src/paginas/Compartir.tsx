/**
 * COMPARTIR DESDE OTRA APLICACIÓN: la pantalla «¿A dónde va?» (2026-12-16, Edison: que Qillqa salga en el menú
 * «Compartir» del celular para mandar fotos, documentos, enlaces y textos desde la Galería, WhatsApp, Telegram o Archivos).
 *
 * Android manda lo compartido a POST /compartir; el service worker lo guarda en el equipo y abre esta pantalla con
 * `?envio=<id>` (public/sw.js §3). Aquí se ve qué llegó y se elige el destino, en una lista ordenada (nunca una nube de
 * pastillas). Cada destino lo recibe con SU ventana de siempre, sin un camino paralelo:
 *   · fotos y videos → la cola de subida de la Mediateca (`encolarSubida`): al abrirse los sube sola, con el original,
 *     sin duplicar lo que ya tiene, aunque el celular se suspenda;
 *   · PDF o Word → la ventana de revisión de la Mesa de Partes (`SubirEntradas`), con los archivos ya cargados: nada se
 *     registra sin ver la ficha;
 *   · un enlace o un texto → una tarea nueva de Minka (`DialogoTarea`), con el título y la nota puestos.
 * Documentos (incorporar con su número, importar un Word) y Yachay (guardar un enlace) quedan pendientes:
 * docs/decisiones.md §Compartir desde el celular.
 *
 * Un envío mezclado se reparte por partes: lo entregado sale y lo demás sigue aquí. Sin sesión, el ingreso vuelve aquí
 * (App.tsx): lo compartido espera en el equipo.
 */
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import CircularProgress from '@mui/material/CircularProgress'
import Typography from '@mui/material/Typography'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined'
import InsertDriveFileOutlinedIcon from '@mui/icons-material/InsertDriveFileOutlined'
import LinkIcon from '@mui/icons-material/Link'
import MovieOutlinedIcon from '@mui/icons-material/MovieOutlined'
import NotesIcon from '@mui/icons-material/Notes'
import PictureAsPdfOutlinedIcon from '@mui/icons-material/PictureAsPdfOutlined'
import IosShareIcon from '@mui/icons-material/IosShare'
import { DialogoTarea } from '@qillqa/minka/publico'
import { SubirEntradas, type MiembroEquipo } from '@qillqa/punku/publico'
import { encolarSubida } from '@qillqa/rikchay/publico'
import Marco from '../componentes/Marco'
import PantallaAviso, { Hoja, RotuloAviso } from '../componentes/PantallaAviso'
import { api } from '../api'
import { ESCALA, PESO, RADIO } from '../diseno'
import { DESDE_MENU, modulosVisibles } from '../navegacion'
import { PALETA } from '../paleta'
import {
  claseDe, cuantos, descartarEnvio, destinosPara, enlaceDe, enviosPendientes, esDocumento, esMedio, guardarRestante, leerEnvio,
  restante, tamanoLegible, textoSinEnlace, tituloSugerido, type ArchivoCompartido, type Destino, type Envio, type IdDestino,
} from '../compartir'

/**
 * Un archivo guardado, como File con su nombre y una fecha FIJA (la de llegada). Lo que Android manda en un formulario
 * multipart no trae fecha de modificación, y Chrome le pone «ahora» cada vez que lo lee de IndexedDB: la cola de la
 * Mediateca, que reconoce cada archivo por nombre, tamaño y esa fecha, no podía quitarlo al subirlo y lo retomaba en
 * cada apertura (visto en el ensayo, 2026-12-16).
 */
const comoFile = (a: ArchivoCompartido, recibido: number) =>
  new File([a.contenido], a.nombre, { type: a.tipo || a.contenido.type, lastModified: recibido })

const ICONO_CLASE = { imagen: null, video: MovieOutlinedIcon, pdf: PictureAsPdfOutlinedIcon, word: DescriptionOutlinedIcon, otro: InsertDriveFileOutlinedIcon }

/** Lo que llegó: miniaturas de las fotos, una fila por archivo, el enlace y el texto en una línea tenue. */
function LoCompartido({ envio }: { envio: Envio }) {
  const fotos = useMemo(() => envio.archivos.filter((a) => claseDe(a.nombre, a.tipo) === 'imagen').slice(0, 8), [envio])
  const [urls, setUrls] = useState<string[]>([])
  useEffect(() => {
    const lista = fotos.map((a) => URL.createObjectURL(a.contenido))
    setUrls(lista)
    return () => lista.forEach((u) => URL.revokeObjectURL(u))
  }, [fotos])
  const otros = envio.archivos.filter((a) => claseDe(a.nombre, a.tipo) !== 'imagen')
  const enlace = enlaceDe(envio)
  const texto = textoSinEnlace(envio)
  const fila = { display: 'flex', alignItems: 'center', gap: 1.5, px: 1.5, py: 1, minHeight: 44 }
  return (
    <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: `${RADIO.tarjeta}px`, bgcolor: 'background.paper', overflow: 'hidden',
      '& > * + *': { borderTop: '1px solid', borderColor: 'divider' } }}>
      {urls.length > 0 && (
        <Box sx={{ ...fila, flexWrap: 'wrap', gap: 0.75, py: 1.25 }}>
          {urls.map((u, i) => (
            <Box key={u} component="img" src={u} alt={fotos[i]?.nombre ?? ''}
              sx={{ width: 64, height: 64, objectFit: 'cover', borderRadius: `${RADIO.pequeno}px`, bgcolor: PALETA.superficieTenue }} />
          ))}
          {envio.archivos.filter((a) => claseDe(a.nombre, a.tipo) === 'imagen').length > urls.length && (
            <Typography sx={{ fontSize: ESCALA.nota, color: 'text.secondary', px: 0.5 }}>
              y {envio.archivos.filter((a) => claseDe(a.nombre, a.tipo) === 'imagen').length - urls.length} más
            </Typography>
          )}
        </Box>
      )}
      {otros.map((a, i) => {
        const Icono = ICONO_CLASE[claseDe(a.nombre, a.tipo)] ?? InsertDriveFileOutlinedIcon
        return (
          <Box key={`${a.nombre}-${i}`} sx={fila}>
            <Icono sx={{ fontSize: 24, color: 'text.secondary' }} />
            <Typography sx={{ flex: 1, minWidth: 0, fontSize: ESCALA.base }} noWrap>{a.nombre}</Typography>
            <Typography sx={{ fontSize: ESCALA.pequeno, color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>{tamanoLegible(a.tamano)}</Typography>
          </Box>
        )
      })}
      {enlace && (
        <Box sx={fila}>
          <LinkIcon sx={{ fontSize: 24, color: 'text.secondary' }} />
          <Box sx={{ flex: 1, minWidth: 0 }}>
            {envio.titulo && <Typography sx={{ fontSize: ESCALA.base }} noWrap>{envio.titulo}</Typography>}
            <Typography sx={{ fontSize: envio.titulo ? ESCALA.pequeno : ESCALA.base, color: envio.titulo ? 'text.secondary' : 'text.primary' }} noWrap>{enlace}</Typography>
          </Box>
        </Box>
      )}
      {texto && (
        <Box sx={{ ...fila, alignItems: 'flex-start' }}>
          <NotesIcon sx={{ fontSize: 24, color: 'text.secondary' }} />
          <Typography sx={{ flex: 1, minWidth: 0, fontSize: ESCALA.base, display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
            {texto}
          </Typography>
        </Box>
      )}
    </Box>
  )
}

/** La lista de destinos: el ícono del módulo, su nombre, qué lleva y para qué sirve, en una línea tenue. */
function ListaDestinos({ destinos, ocupado, alElegir }: { destinos: Destino[]; ocupado: IdDestino | null; alElegir: (d: Destino) => void }) {
  const modulos = useMemo(() => new Map(modulosVisibles().map((m) => [m.id as string, m])), [])
  return (
    <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: `${RADIO.tarjeta}px`, bgcolor: 'background.paper', overflow: 'hidden' }}>
      {destinos.map((d) => {
        const Icono = modulos.get(d.modulo)?.icono ?? IosShareIcon
        return (
          <ButtonBase key={d.id} onClick={() => alElegir(d)} disabled={ocupado !== null}
            sx={{ display: 'flex', width: '100%', alignItems: 'center', gap: 1.5, px: 1.5, py: 1.25, minHeight: 56, textAlign: 'left',
              '& + &': { borderTop: '1px solid', borderColor: 'divider' }, '&:hover, &:focus-visible': { bgcolor: 'action.hover' } }}>
            <Icono sx={{ fontSize: 24, color: 'text.secondary' }} />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography sx={{ fontSize: ESCALA.base }} noWrap>
                {d.titulo}
                <Box component="span" sx={{ color: 'text.secondary' }}> · {d.lleva}</Box>
              </Typography>
              <Typography sx={{ fontSize: ESCALA.pequeno, color: 'text.secondary' }} noWrap>{d.descripcion}</Typography>
            </Box>
            {ocupado === d.id ? <CircularProgress size={20} /> : <ChevronRightIcon sx={{ fontSize: 24, color: 'text.disabled' }} />}
          </ButtonBase>
        )
      })}
    </Box>
  )
}

const ERRORES: Record<string, string> = {
  'sin-worker': 'Qillqa todavía no estaba listo en este equipo para recibirlo. Ábralo una vez, espere a que cargue y vuelva a compartir.',
  guardar: 'No se pudo guardar lo compartido en este equipo (puede faltar espacio). Vuelva a compartirlo.',
}

export default function Compartir() {
  const navegar = useNavigate()
  const [consulta] = useSearchParams()
  const id = consulta.get('envio')
  const error = consulta.get('error')
  const [envio, setEnvio] = useState<Envio | null | undefined>(undefined)
  const [ocupado, setOcupado] = useState<IdDestino | null>(null)
  const [hecho, setHecho] = useState<{ texto: string; ruta: string; boton: string } | null>(null)
  const [fallo, setFallo] = useState('')
  const [mesa, setMesa] = useState<{ archivos: File[]; equipo: MiembroEquipo[]; campanas: string[] } | null>(null)
  const [tarea, setTarea] = useState<{ titulo: string; descripcion: string } | null>(null)

  // El envío pedido o, sin id (se volvió del ingreso o del menú), el más reciente que siga en el equipo.
  useEffect(() => {
    let vivo = true
    void (async () => {
      try {
        const e = id ? await leerEnvio(id) : (await enviosPendientes())[0] ?? null
        if (vivo) setEnvio(e)
      } catch {
        if (vivo) setEnvio(null)
      }
    })()
    return () => { vivo = false }
  }, [id])

  const destinos = useMemo(() => {
    if (!envio) return []
    const ve = new Set(modulosVisibles().map((m) => m.id as string))
    return destinosPara(envio, (m) => ve.has(m))
  }, [envio])

  /** Lo entregado sale del envío; si no queda nada, se va al destino; si queda, se sigue aquí con lo demás. */
  async function entregado(cual: IdDestino, texto: string, ruta: string, boton: string) {
    if (!envio) return
    const resto = restante(envio, cual)
    await guardarRestante(resto).catch(() => {})
    setOcupado(null)
    if (!destinosPara(resto).length) {
      navegar(ruta, { replace: true, ...DESDE_MENU })
      return
    }
    setEnvio(resto)
    setHecho({ texto, ruta, boton })
  }

  async function elegir(d: Destino) {
    if (!envio) return
    setFallo('')
    setHecho(null)
    setOcupado(d.id)
    try {
      if (d.id === 'mediateca') {
        const elegidos = envio.archivos.filter(esMedio)
        const medios = elegidos.map((a) => comoFile(a, envio.recibido))
        const guardado = await encolarSubida(`compartido-${envio.id}`, medios, {})
        if (!guardado) throw new Error('No cabe en el espacio libre de este equipo. Súbalo desde la Mediateca eligiendo los archivos.')
        await entregado('mediateca', `${cuantos(elegidos)} en camino a la Mediateca: se suben solas, aunque se corte la señal.`, '/fototeca', 'Abrir la Mediateca')
        return
      }
      if (d.id === 'recibidos') {
        const [equipo, campanas] = await Promise.all([
          api<MiembroEquipo[]>('/api/admin/equipo').catch(() => [] as MiembroEquipo[]),
          api<{ campana: string }[]>('/api/entradas/campanas').catch(() => [] as { campana: string }[]),
        ])
        setMesa({ archivos: envio.archivos.filter(esDocumento).map((a) => comoFile(a, envio.recibido)), equipo, campanas: campanas.map((c) => c.campana) })
        return
      }
      if (d.id === 'tarea') {
        const enlace = enlaceDe(envio)
        const nota = textoSinEnlace(envio)
        const titulo = tituloSugerido(envio)
        setTarea({ titulo, descripcion: [nota !== titulo ? nota : '', enlace].filter(Boolean).join('\n\n') })
        return
      }
    } catch (e) {
      setFallo(e instanceof Error ? e.message : 'No se pudo entregar.')
      setOcupado(null)
    }
  }

  async function descartar() {
    if (envio) await descartarEnvio(envio.id).catch(() => {})
    navegar('/', { replace: true, ...DESDE_MENU })
  }

  let contenido: React.ReactNode
  if (envio === undefined) {
    contenido = <Box sx={{ flex: 1, display: 'grid', placeItems: 'center', py: 8 }}><CircularProgress size={28} /></Box>
  } else if (!envio || (!destinos.length && !hecho)) {
    contenido = (
      <PantallaAviso
        ilustracion={<Hoja punteada />}
        titulo={error ? 'No llegó lo compartido' : envio ? 'Esto no tiene a dónde ir' : 'No hay nada compartido'}
        texto={error ? ERRORES[error] ?? ERRORES.guardar
          : envio ? 'Qillqa recibe fotos, videos, PDF, Word, enlaces y textos. Esto no es ninguno de ellos, o su módulo no está a su alcance.'
            : 'Desde la Galería, WhatsApp, Telegram o Archivos, toque «Compartir» y elija Qillqa: lo compartido aparece aquí para elegir a dónde va.'}
        acciones={(
          <>
            <Button variant="contained" disableElevation onClick={() => (envio ? void descartar() : navegar('/', DESDE_MENU))}>
              {envio ? 'Descartar' : 'Ir al inicio'}
            </Button>
          </>
        )}
      />
    )
  } else {
    contenido = (
      <Box sx={{ width: '100%', maxWidth: 560, mx: 'auto', px: { xs: 2, sm: 3 }, py: { xs: 2, sm: 4 }, display: 'flex', flexDirection: 'column', gap: 2.5 }}>
        <Box>
          <Typography component="h1" sx={{ fontSize: ESCALA.grande, fontWeight: PESO.titulo, letterSpacing: -0.3 }}>¿A dónde va?</Typography>
          <Typography sx={{ fontSize: ESCALA.nota, color: 'text.secondary', mt: 0.25 }}>
            {[cuantos(envio.archivos), enlaceDe(envio) ? 'un enlace' : '', textoSinEnlace(envio) ? 'un texto' : ''].filter(Boolean).join(' · ')}
            {' · llegó '}{new Date(envio.recibido).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}
          </Typography>
        </Box>
        {hecho && (
          <Box role="status" sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 1.5, py: 1, borderRadius: `${RADIO.tarjeta}px`, bgcolor: PALETA.superficieTenue }}>
            <Typography sx={{ flex: 1, fontSize: ESCALA.nota }}>{hecho.texto} Falta repartir lo demás.</Typography>
            <Button size="small" onClick={() => navegar(hecho.ruta, DESDE_MENU)}>{hecho.boton}</Button>
          </Box>
        )}
        <Box>
          <RotuloAviso>Lo compartido</RotuloAviso>
          <LoCompartido envio={envio} />
        </Box>
        <Box>
          <RotuloAviso>Destino</RotuloAviso>
          <ListaDestinos destinos={destinos} ocupado={ocupado} alElegir={(d) => void elegir(d)} />
          {fallo && <Typography role="alert" sx={{ fontSize: ESCALA.nota, color: 'error.main', mt: 1, px: 0.5 }}>{fallo}</Typography>}
        </Box>
        <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button color="inherit" onClick={() => void descartar()} sx={{ color: 'text.secondary' }}>Descartar</Button>
        </Box>
      </Box>
    )
  }

  return (
    <Marco modulo="inicio" titulo="Compartir en Qillqa" opciones={[]} fondo={PALETA.fondo}>
      {contenido}
      {mesa && (
        <SubirEntradas
          abierto
          archivos={mesa.archivos}
          equipo={mesa.equipo}
          campanas={mesa.campanas}
          alCerrar={() => { setMesa(null); setOcupado(null) }}
          alTerminar={(creadas) => {
            setMesa(null)
            if (!creadas.length) { setOcupado(null); return }
            const n = creadas.length
            void entregado('recibidos', `${n} documento${n === 1 ? '' : 's'} registrado${n === 1 ? '' : 's'} en la Mesa de Partes.`,
              n === 1 ? `/recibidos?ver=${creadas[0]}` : '/recibidos', 'Abrir la Mesa de Partes')
          }}
        />
      )}
      {tarea && (
        <DialogoTarea
          abierto
          inicial={tarea}
          alCerrar={() => { setTarea(null); setOcupado(null) }}
          alGuardar={(t) => {
            setTarea(null)
            void entregado('tarea', 'La tarea quedó creada.', `/tareas?abrir=${t.id}`, 'Abrir la tarea')
          }}
        />
      )}
    </Marco>
  )
}
