/**
 * EL HISTORIAL DE TRATO en la ficha de un contacto (2026-12-13, Edison, con paneles de ejemplo a la vista: «el historial
 * de interacción»). Antes la ficha traía tres listas sueltas (visitas, enviados y recibidos); ahora es una sola línea de
 * tiempo, de lo más reciente a lo más antiguo, con todo lo que Qillqa ya sabe de la persona:
 *
 *   · los documentos que se le enviaron, como destinatario o con copia (Gestión documental);
 *   · lo que la Mesa de Partes recibió de ella;
 *   · sus visitas a la entidad (se quitan aquí, con «Deshacer»).
 *
 * Arriba, las cifras de cada clase llegan contando; tocar una deja solo esa clase y tocarla otra vez las devuelve todas.
 * Cada hecho dice su fecha en palabras y lleva a su documento. Los datos salen de la misma API de siempre
 * (`…/personas/{id}/documentos` y `…/personas/{id}/visitas`); la unión es pura (`historial.ts`).
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import VistazoDocumento from './VistazoDocumento'
import OpenInNewIcon from '@mui/icons-material/OpenInNew'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import CallMadeIcon from '@mui/icons-material/CallMade'
import CallReceivedIcon from '@mui/icons-material/CallReceived'
import CloseIcon from '@mui/icons-material/Close'
import HowToRegOutlinedIcon from '@mui/icons-material/HowToRegOutlined'
import { ETIQUETA_ESTADO } from '@qillqa/qillqasqa/publico'
import { idDelToken } from '@qillqa/rimay/publico'
import { Cuenta, entrada } from '@qillqa/tiqsi'
import { api } from '../../api'
import { avisoBreve } from '../../avisoBreve'
import { fechaLegible } from '../../directorio'
import { moduloActivo } from '../../modulos'
import { esAdmin } from '../../navegacion'
import { PALETA } from '../../paleta'
import { hoyLocal, registrarVisita } from './Visitas'
import { fechaEnPalabras, mesEnPalabras, unirHistorial, type ClaseHecho, type DocumentoDeFicha, type Hecho, type VisitaDeFicha } from './historial'

interface Lista { total: number; documentos: DocumentoDeFicha[] }
interface Documentos { enviados: Lista; recibidos: Lista; modulos: { documentos: boolean; recibidos: boolean } }

const MAXIMO = 10
// El tono del estado de un documento enviado (las mismas claves que la Agenda pinta junto a cada vínculo).
const TONO_ESTADO: Record<string, string> = {
  observado: PALETA.observado, borrador: PALETA.textoSecundario, en_revision: PALETA.enRevision, aprobado: PALETA.enRevision,
  por_firmar: PALETA.textoSecundario, firmado: PALETA.textoSecundario, enviado: PALETA.enRevision, recibido: PALETA.exito, completo: PALETA.exito,
  archivado: PALETA.textoTenue,
}
/** Lo que aún no salió lleva el punto hueco. */
const HUECO = new Set(['borrador', 'por_firmar', 'firmado'])
const estadoLegible = (e: string) => ETIQUETA_ESTADO[e] ?? (e ? e.charAt(0).toUpperCase() + e.slice(1).replace(/_/g, ' ') : '')
const CLASES: { v: ClaseHecho; uno: string; varios: string; palabra: string }[] = [
  { v: 'enviado', uno: 'enviado', varios: 'enviados', palabra: 'Enviado' },
  { v: 'recibido', uno: 'recibido', varios: 'recibidos', palabra: 'Recibido' },
  { v: 'visita', uno: 'visita', varios: 'visitas', palabra: 'Visita' },
]
const ICONO = { enviado: CallMadeIcon, recibido: CallReceivedIcon, visita: HowToRegOutlinedIcon } as const
// El ancho de la columna del icono: la línea vertical pasa por su centro.
const COLUMNA = 28

export default function HistorialDeTrato({ personaId, version, conDocumentos, alAvisar, acciones }: {
  /** Lo que se hace con el contacto (registrar una visita, crear una tarea): a la derecha del título. */
  acciones?: ReactNode
  personaId: number
  /** Cambia tras registrar una visita: se vuelve a leer. */
  version: number
  /** Un invitado no ve los documentos: solo las visitas. */
  conDocumentos: boolean
  alAvisar: (tipo: 'success' | 'error', texto: string) => void
}) {
  const navegar = useNavigate()
  // El enviado que se está viendo en el visor, con sus archivos (un clic en su fila).
  const [vistazo, setVistazo] = useState<{ id: number; titulo: string; ruta: string } | null>(null)
  const [docs, setDocs] = useState<Documentos | null>(null)
  const [errorDocs, setErrorDocs] = useState(false)
  const [visitas, setVisitas] = useState<VisitaDeFicha[] | null>(null)
  const [clase, setClase] = useState<ClaseHecho | ''>('')
  const [todos, setTodos] = useState(false)
  const yo = idDelToken(localStorage.getItem('qillqa_token'))
  const admin = esAdmin()
  const pideDocs = conDocumentos && (moduloActivo('documentos') || moduloActivo('recibidos'))

  const leerVisitas = useCallback(() => {
    api<VisitaDeFicha[]>(`/api/directorio/personas/${personaId}/visitas`).then(setVisitas).catch(() => setVisitas([]))
  }, [personaId])
  useEffect(() => { setVisitas(null); leerVisitas() }, [leerVisitas, version])
  useEffect(() => {
    setClase('')
    setTodos(false)
    setDocs(null)
    setErrorDocs(false)
    if (!pideDocs) return
    let vigente = true
    api<Documentos>(`/api/directorio/personas/${personaId}/documentos`)
      .then((r) => { if (vigente) setDocs(r) })
      .catch(() => { if (vigente) setErrorDocs(true) })
    return () => { vigente = false }
  }, [personaId, pideDocs])

  const hechos = useMemo(
    () => unirHistorial(docs?.enviados.documentos ?? [], docs?.recibidos.documentos ?? [], visitas ?? [], estadoLegible),
    [docs, visitas],
  )
  const cuantos: Record<ClaseHecho, number> = {
    enviado: docs?.enviados.total ?? 0, recibido: docs?.recibidos.total ?? 0, visita: visitas?.length ?? 0,
  }
  // «1 respondido · 1 sin respuesta · 1 por enviar», de lo que está a la vista.
  const deEnviados = useMemo(() => {
    const es = hechos.filter((x) => x.clase === 'enviado' && x.estado)
    const por = es.filter((x) => /falta enviarlo|aún no sale/.test(x.estado!.texto)).length
    const resp = es.filter((x) => x.estado!.clave === 'completo').length
    const sin = es.length - por - resp
    return [resp ? `${resp} con respuesta` : '', sin ? `${sin} sin respuesta` : '', por ? `${por} por enviar` : ''].filter(Boolean).join(' · ')
  }, [hechos])
  // Solo las clases que esta persona puede tener a la vista (un módulo apagado no deja su cifra en cero).
  const clases = CLASES.filter((c) => c.v === 'visita' || (pideDocs && (c.v === 'enviado' ? moduloActivo('documentos') : moduloActivo('recibidos'))))
  const cargando = visitas === null || (pideDocs && !docs && !errorDocs)
  const filtrados = clase ? hechos.filter((h) => h.clase === clase) : hechos
  const visibles = todos ? filtrados : filtrados.slice(0, MAXIMO)
  const hoy = hoyLocal()

  const quitarVisita = async (h: Hecho) => {
    const v = (visitas ?? []).find((x) => x.id === h.visitaId)
    if (!v) return
    try {
      await api(`/api/directorio/visitas/${v.id}`, { method: 'DELETE' })
      leerVisitas()
      // Lo quitado vuelve de un toque: se registra otra vez con su fecha, su motivo y su lugar.
      avisoBreve('Visita quitada.', {
        etiqueta: 'Deshacer',
        alHacer: () => { void registrarVisita(personaId, { fecha: v.fecha, motivo: v.motivo, donde: v.donde }).then(leerVisitas).catch(() => alAvisar('error', 'No se pudo devolver la visita.')) },
      })
    } catch (e) {
      alAvisar('error', e instanceof Error ? e.message : 'No se pudo quitar la visita.')
    }
  }

  let mesAnterior = ''
  return (
    // En su ficha, con las acciones en el encabezado (2026-12-24): antes el título, el vacío y los botones eran tres
    // textos sueltos al pie.
    <Box component="section" aria-label="Historial de trato" sx={{ mt: 2, p: { xs: 1.5, sm: 2 }, border: '1px solid', borderColor: 'divider', borderRadius: 3, bgcolor: 'background.paper' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', columnGap: 1, rowGap: 0.5, mb: 0.75 }}>
        <Typography component="h3" sx={{ m: 0, flex: 1, minWidth: 120, fontSize: 14, fontWeight: 600 }}>Historial de trato</Typography>
        {acciones}
      </Box>
      {/* Las cifras: una celda por clase, del mismo ancho; la elegida, sobre un velo de la tinta. Sin nada que contar, sobran. */}
      {(cargando || hechos.length > 0) && <Box role="group" aria-label="Resumen del trato" sx={{ display: 'grid', gridTemplateColumns: `repeat(${clases.length}, minmax(0, 1fr))`, border: '1px solid', borderColor: 'divider', borderRadius: 3, bgcolor: 'background.paper', overflow: 'hidden' }}>
        {clases.map((c, i) => {
          const n = cuantos[c.v]
          const activa = clase === c.v
          return (
            <ButtonBase key={c.v} disabled={!n} onClick={() => { setClase(activa ? '' : c.v); setTodos(false) }} aria-pressed={activa} focusRipple
              title={activa ? 'Verlo todo' : n ? `Ver solo ${c.varios}` : undefined}
              sx={{
                flexDirection: 'column', alignItems: 'flex-start', textAlign: 'left', px: 1.75, py: 1, minHeight: 56, borderLeft: i ? '1px solid' : 'none', borderColor: 'divider',
                bgcolor: activa ? PALETA.veloMedio : 'transparent', transition: 'background-color 120ms', '&:hover': { bgcolor: activa ? PALETA.veloMedio : 'action.hover' },
                '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: -2 },
              }}>
              <Typography component="span" sx={{ fontSize: 20, fontWeight: 700, lineHeight: 1.2, fontVariantNumeric: 'tabular-nums', color: n ? 'text.primary' : 'text.disabled' }}>
                <Cuenta n={n} />
              </Typography>
              <Typography component="span" sx={{ fontSize: 12, lineHeight: 1.3, color: 'text.secondary' }}>{n === 1 ? c.uno : c.varios}</Typography>
              {/* De lo enviado, lo que importa de un vistazo: cuántos respondieron y cuántos faltan salir. */}
              {c.v === 'enviado' && deEnviados && (
                <Typography component="span" sx={{ fontSize: 11.5, lineHeight: 1.3, color: 'text.secondary', mt: 0.25 }}>{deEnviados}</Typography>
              )}
            </ButtonBase>
          )
        })}
      </Box>}

      {cargando && <Typography sx={{ fontSize: 13, color: 'text.secondary', mt: 1 }}>Buscando lo que hay con este contacto…</Typography>}
      {errorDocs && <Typography sx={{ fontSize: 13, color: 'text.secondary', mt: 1 }}>No se pudieron leer sus documentos.</Typography>}
      {!cargando && hechos.length === 0 && !errorDocs && (
        <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>
          {pideDocs ? 'Sin documentos ni visitas todavía.' : 'Sin visitas todavía.'}
        </Typography>
      )}

      {visibles.length > 0 && (
        <Box component="ol" sx={{ listStyle: 'none', m: 0, mt: 1.25, p: 0 }}>
          {visibles.map((h, i) => {
            const mes = mesEnPalabras(h.fecha)
            const nuevoMes = mes !== mesAnterior
            mesAnterior = mes
            const Icono = ICONO[h.clase]
            const palabra = CLASES.find((c) => c.v === h.clase)!.palabra
            const puedeQuitar = h.clase === 'visita' && (admin || (yo !== null && h.registradoPor === yo))
            const ultimo = i === visibles.length - 1
            // Arriba el título y, a su derecha, la fecha; debajo, el detalle a todo el ancho (en el celular no se estrecha).
            const cuerpo = (
              <Box sx={{ minWidth: 0, flex: 1 }}>
                <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1.5 }}>
                  <Typography component="span" sx={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 600, lineHeight: 1.35, color: 'text.primary', overflowWrap: 'anywhere' }}>{h.titulo}</Typography>
                  <Typography component="time" dateTime={h.fecha || undefined} title={h.fecha ? fechaLegible(h.fecha) : undefined}
                    sx={{ flexShrink: 0, fontSize: 12, lineHeight: 1.35, color: 'text.secondary', whiteSpace: 'nowrap' }}>
                    {fechaEnPalabras(h.fecha, hoy)}
                  </Typography>
                </Box>
                <Typography component="span" sx={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', fontSize: 13, lineHeight: 1.35, color: 'text.secondary', overflowWrap: 'anywhere' }}>
                  {/* Un enviado con su estado no repite «Enviado»: lo dice su línea de abajo (puede estar aún por enviar). */}
                  {[h.estado ? '' : palabra, h.detalle].filter(Boolean).join(' · ')}
                </Typography>
                {h.estado && (
                  <Typography component="span" title={h.estado.ayuda || undefined} sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mt: 0.5, fontSize: 13, lineHeight: 1.35, color: TONO_ESTADO[h.estado.clave] ?? 'text.secondary', fontWeight: 600 }}>
                    <Box component="span" aria-hidden sx={{ width: 7, height: 7, borderRadius: '50%', flexShrink: 0, bgcolor: HUECO.has(h.estado.clave) ? 'transparent' : 'currentColor', boxShadow: 'inset 0 0 0 1.5px currentColor' }} />
                    {h.estado.texto}
                  </Typography>
                )}
              </Box>
            )
            return (
              <Box component="li" key={h.clave} sx={entrada(i)}>
                {nuevoMes && (
                  <Typography sx={{ fontSize: 11, fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase', color: 'text.secondary', pl: `${COLUMNA + 12}px`, pt: i ? 1 : 0, pb: 0.25 }}>
                    {mes}
                  </Typography>
                )}
                <Box sx={{ display: 'flex', alignItems: 'stretch', gap: 1.5 }}>
                  {/* El icono de la clase sobre la línea que une los hechos (no llega más abajo del último). */}
                  <Box aria-hidden sx={{ width: COLUMNA, flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', pt: 0.75 }}>
                    <Box sx={{ width: COLUMNA, height: COLUMNA, borderRadius: '50%', display: 'grid', placeItems: 'center', flexShrink: 0, bgcolor: PALETA.superficieMedia, color: 'text.secondary' }}>
                      <Icono sx={{ fontSize: 16 }} />
                    </Box>
                    {!ultimo && <Box sx={{ flex: 1, width: '1px', bgcolor: 'divider', mt: 0.5, mb: -0.25, minHeight: 8 }} />}
                  </Box>
                  {h.ruta ? (<>
                    <ButtonBase onClick={() => (h.clase === 'enviado' ? setVistazo({ id: Number(h.clave.slice(1)), titulo: h.titulo, ruta: h.ruta }) : navegar(h.ruta))}
                      aria-label={h.clase === 'enviado' ? `Ver ${h.titulo} y sus archivos` : `Abrir ${h.titulo}`} focusRipple
                      sx={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'flex-start', textAlign: 'left', px: 1, py: 0.75, mx: -1, borderRadius: 2, minHeight: 44, fontFamily: 'inherit',
                        '&:hover': { bgcolor: 'action.hover' }, '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: -2 } }}>
                      {cuerpo}
                    </ButtonBase>
                    {h.clase === 'enviado' && (
                      <Tooltip title="Abrir en Gestión documental">
                        <IconButton size="small" onClick={() => navegar(h.ruta)} aria-label={`Abrir ${h.titulo} en Gestión documental`} sx={{ alignSelf: 'flex-start', mt: 0.5, width: 28, height: 28, color: 'text.secondary' }}>
                          <OpenInNewIcon sx={{ fontSize: 16 }} />
                        </IconButton>
                      </Tooltip>
                    )}
                  </>) : (
                    <Box sx={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'flex-start', gap: 0.5, py: 0.75, minHeight: 44 }}>
                      {cuerpo}
                      {puedeQuitar && (
                        <Tooltip title="Quitar esta visita" disableInteractive>
                          <IconButton size="small" onClick={() => void quitarVisita(h)} aria-label={`Quitar la visita del ${fechaLegible(h.fecha)}`} sx={{ width: 24, height: 24, mt: '-2px', mr: -0.5 }}>
                            <CloseIcon sx={{ fontSize: 16 }} />
                          </IconButton>
                        </Tooltip>
                      )}
                    </Box>
                  )}
                </Box>
              </Box>
            )
          })}
        </Box>
      )}
      {filtrados.length > MAXIMO && (
        <ButtonBase onClick={() => setTodos(!todos)}
          sx={{ mt: 0.5, ml: `${COLUMNA + 4}px`, fontSize: 13, color: 'primary.main', borderRadius: 1, px: 1, minHeight: 28, '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main' } }}>
          {todos ? 'Ver menos' : `Ver los ${filtrados.length}`}
        </ButtonBase>
      )}
      <VistazoDocumento id={vistazo?.id ?? null} titulo={vistazo?.titulo ?? ''} alCerrar={() => setVistazo(null)}
        alFallar={() => { const r = vistazo?.ruta; setVistazo(null); if (r) navegar(r) }} />
    </Box>
  )
}
