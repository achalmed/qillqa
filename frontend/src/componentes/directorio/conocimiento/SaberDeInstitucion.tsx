/**
 * LO QUE SE SABE DE UN ÓRGANO (2026-12-24): qué es, qué hace, con qué norma, con quién se relaciona y cómo cambió.
 * Va dentro de la ficha de la institución y en el panel que se abre al lado del organigrama.
 *
 * Divulgación progresiva: arriba, el párrafo que dice qué es; debajo, una pestaña por lo que hay (nunca una vacía);
 * en cada una, los primeros datos y «Ver los N». Un dato se despliega al tocarlo: su norma de origen, su fuente con
 * enlace y desde cuándo rige. Lo que no salió literal de la fuente lo dice («Inferido», «Por verificar»).
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Collapse from '@mui/material/Collapse'
import LinearProgress from '@mui/material/LinearProgress'
import Link from '@mui/material/Link'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { Segmentado } from '@qillqa/tiqsi/estilo'
import { api } from '../../../api'
import { confirmar } from '../../Dialogos'
import {
  citaDe, detallesDe, fechaCorta, filtrar, fraseDeCarga, fuenteBreve, marcaDe, NOMBRE_PESTANA, pestanasDe, porDocumento, resumenDeTramite, type Comparacion, type Detalle, type FichaSaber, type Fuente,
  type Hecho, type HistoriaSaber, type Pestana, type Vocabulario,
} from './conocimiento'

let vocabulario: Promise<Vocabulario> | null = null
/** El vocabulario (clases, calidades, relaciones) se pide una vez por sesión. */
export function pedirVocabulario(): Promise<Vocabulario> {
  vocabulario ??= api<Vocabulario>('/api/directorio/conocimiento/vocabulario').catch((e) => { vocabulario = null; throw e })
  return vocabulario
}

const PRIMEROS = 8
const tenue = { fontSize: 12, color: 'text.secondary', lineHeight: 1.4 } as const

const LARGA = 5

/** Una línea del detalle: un texto, una lista (los requisitos, primero cinco) o lo de cada año (las metas). */
function LineaDeDetalle({ d }: { d: Detalle }) {
  const [toda, setToda] = useState(false)
  if (d.texto) return <Box sx={{ overflowWrap: 'anywhere' }}><Box component="span" sx={{ color: 'text.secondary' }}>{d.rotulo}: </Box>{d.texto}</Box>
  if (d.anios) {
    return (
      <Box>
        <Box sx={{ color: 'text.secondary' }}>{d.rotulo}</Box>
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(76px, 1fr))', gap: 0.75, mt: 0.25 }}>
          {d.anios.map((a) => (
            <Box key={a.anio}>
              <Box sx={{ fontSize: 12, color: 'text.secondary' }}>{a.anio}</Box>
              <Box sx={{ fontWeight: 600, overflowWrap: 'anywhere', fontVariantNumeric: 'tabular-nums' }}>{a.valor}</Box>
            </Box>
          ))}
        </Box>
      </Box>
    )
  }
  const lista = d.lista ?? []
  return (
    <Box>
      <Box sx={{ color: 'text.secondary' }}>{d.rotulo}{lista.length > 1 ? ` · ${lista.length}` : ''}</Box>
      {(toda ? lista : lista.slice(0, LARGA)).map((t, k) => <Box key={k} sx={{ mt: 0.5, overflowWrap: 'anywhere' }}>{t}</Box>)}
      {lista.length > LARGA && <Link component="button" onClick={() => setToda((v) => !v)} sx={{ mt: 0.5, fontSize: 13 }}>{toda ? 'Ver menos' : `Ver los ${lista.length}`}</Link>}
    </Box>
  )
}

/** Un dato: su literal, su texto y, tenue, de dónde sale. Al tocarlo, el detalle de la fuente. */
function Dato({ h, fuente, voc, alNavegar }: { h: Hecho & { destino_nombre?: string; origen_nombre?: string }; fuente?: Fuente; voc: Vocabulario | null; alNavegar?: (id: number) => void }) {
  const [abierto, setAbierto] = useState(false)
  const marca = marcaDe(h.clave)
  const tramite = resumenDeTramite(h)
  const relacion = h.clase === 'relacion' ? h.relacion ?? voc?.relaciones[String(h.datos.tipo ?? '')] ?? '' : ''
  const principal = h.clase === 'norma' || h.clase === 'sistema' ? h.titulo || h.texto : h.texto || h.titulo
  const secundario = h.clase === 'sistema' && h.titulo ? [h.datos.rol ? `Rol: ${String(h.datos.rol)}` : '', h.texto].filter(Boolean).join('. ') : h.clase === 'norma' && h.titulo ? h.texto : ''
  return (
    <Box sx={{ borderTop: '1px solid', borderColor: 'divider', '&:first-of-type': { borderTop: 'none' } }}>
      <ButtonBase onClick={() => setAbierto((v) => !v)} aria-expanded={abierto}
        sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, width: '100%', textAlign: 'left', py: 0.875, px: 0.5, borderRadius: '8px', '&:hover': { bgcolor: 'action.hover' } }}>
        {marca && <Box sx={{ width: 22, flexShrink: 0, fontSize: 13, color: 'text.secondary', pt: '1px' }}>{marca}</Box>}
        <Box sx={{ flex: 1, minWidth: 0 }}>
          {h.titulo && h.titulo !== principal && <Box sx={{ fontSize: 13, fontWeight: 600 }}>{h.titulo}</Box>}
          <Box sx={{ fontSize: 14, lineHeight: 1.45, overflowWrap: 'anywhere' }}>
            {h.origen_nombre ? (
              <>{h.origen_nombre}<Box component="span" sx={{ color: 'text.secondary' }}> {relacion || 'se relaciona con'} este órgano</Box></>
            ) : (
              <>
                {relacion && <Box component="span" sx={{ color: 'text.secondary' }}>{relacion.charAt(0).toUpperCase() + relacion.slice(1)} </Box>}
                {h.clase === 'relacion' && h.destino_nombre ? h.destino_nombre : principal}
              </>
            )}
          </Box>
          {h.clase === 'relacion' && (h.destino_nombre || h.origen_nombre) && h.datos.condicion ? <Box sx={tenue}>{String(h.datos.condicion)}</Box> : null}
          {secundario && <Box sx={{ ...tenue, fontSize: 13, mt: 0.25 }}>{secundario}</Box>}
          {tramite && <Box sx={{ fontSize: 13, mt: 0.25 }}>{tramite}</Box>}
          <Box sx={{ ...tenue, mt: 0.25 }}>
            {citaDe(h)}
            {h.calidad !== 'extraido' && (
              <Box component="span" sx={{ color: h.calidad === 'por_verificar' ? 'warning.dark' : 'text.secondary', fontWeight: 600 }}>
                {citaDe(h) ? ' · ' : ''}{voc?.calidades[h.calidad] ?? h.calidad}
              </Box>
            )}
          </Box>
        </Box>
      </ButtonBase>
      <Collapse in={abierto} unmountOnExit>
        <Box sx={{ pl: marca ? 4 : 1, pr: 1, pb: 1.25, display: 'grid', gap: 0.75, fontSize: 13 }}>
          {detallesDe(h).map((d) => <LineaDeDetalle key={d.clave} d={d} />)}
          {h.origen_normativo && <Box><Box component="span" sx={{ color: 'text.secondary' }}>Texto según: </Box>{h.origen_normativo}</Box>}
          {fuente && (
            <Box>
              <Box component="span" sx={{ color: 'text.secondary' }}>Fuente: </Box>
              {fuente.url ? <Link href={fuente.url} target="_blank" rel="noopener">{fuenteBreve(fuente)}</Link> : fuenteBreve(fuente)}
              {fuente.fecha_consulta && <Box component="span" sx={{ color: 'text.secondary' }}> (consultada el {fechaCorta(fuente.fecha_consulta)})</Box>}
            </Box>
          )}
          {h.vigente_desde && <Box><Box component="span" sx={{ color: 'text.secondary' }}>Vigente desde </Box>{fechaCorta(h.vigente_desde)}{h.vigente_hasta ? ` hasta ${fechaCorta(h.vigente_hasta)}` : ''}</Box>}
          {h.origen_nombre && alNavegar
            ? <Box><Link component="button" onClick={() => alNavegar(h.institucion_id)}>Abrir {h.origen_nombre}</Link></Box>
            : h.destino_id && alNavegar && <Box><Link component="button" onClick={() => alNavegar(h.destino_id!)}>Abrir {h.destino_nombre || 'el órgano'}</Link></Box>}
        </Box>
      </Collapse>
    </Box>
  )
}

/** Una clase de datos (funciones, competencias…): su rótulo, un filtro si son muchos y la lista, primero corta. */
function Lista({ rotulo, hechos, fuentes, voc, alNavegar }: { rotulo?: string; hechos: Hecho[]; fuentes: Map<number, Fuente>; voc: Vocabulario | null; alNavegar?: (id: number) => void }) {
  const [todos, setTodos] = useState(false)
  const [q, setQ] = useState('')
  const vistos = useMemo(() => filtrar(hechos, q), [hechos, q])
  const grupos = useMemo(() => porDocumento(vistos, fuentes), [vistos, fuentes])
  const tope = todos || q ? Infinity : Math.max(3, Math.floor(PRIMEROS / grupos.length))   // de cada documento, los primeros
  const hayMas = grupos.some((g) => g.hechos.length > Math.max(3, Math.floor(PRIMEROS / grupos.length)))
  return (
    <Box sx={{ mb: 1.5, '&:last-of-type': { mb: 0 } }}>
      <Box sx={{ display: rotulo || hechos.length > 12 ? 'flex' : 'none', alignItems: 'center', gap: 1, mb: 0.25, minHeight: 32 }}>
        {rotulo && <Typography sx={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase', color: 'text.secondary', flex: 1 }}>{rotulo} · {hechos.length}</Typography>}
        {hechos.length > 12 && (
          <TextField size="small" type="search" placeholder="Filtrar" value={q} onChange={(e) => setQ(e.target.value)}
            inputProps={{ 'aria-label': `Filtrar ${rotulo ?? 'la lista'}` }} sx={{ width: { xs: 130, sm: 180 }, ml: 'auto', '& input': { py: 0.5, fontSize: 13 } }} />
        )}
      </Box>
      {grupos.map((g, k) => (
        <Box key={g.nombre || k} sx={{ mt: g.nombre && k > 0 ? 1.5 : 0 }}>
          {g.nombre && <Box sx={{ fontSize: 13, fontWeight: 600, px: 0.5, pt: 0.5, overflowWrap: 'anywhere' }}>{g.nombre}<Box component="span" sx={{ color: 'text.secondary', fontWeight: 400 }}> · {g.hechos.length}</Box></Box>}
          <Box>{g.hechos.slice(0, tope).map((h) => <Dato key={h.id} h={h} fuente={h.fuente_id ? fuentes.get(h.fuente_id) : undefined} voc={voc} alNavegar={alNavegar} />)}</Box>
        </Box>
      ))}
      {q && vistos.length === 0 && <Box sx={{ ...tenue, py: 1 }}>Nada dice «{q}».</Box>}
      {!q && hayMas && (
        <Button size="small" onClick={() => setTodos((v) => !v)} sx={{ mt: 0.5 }}>{todos ? 'Ver menos' : `Ver los ${vistos.length}`}</Button>
      )}
    </Box>
  )
}

/** Dos estructuras, lado a lado en palabras: qué se creó, qué se retiró, qué cambió de nombre o de lugar. */
function Diferencias({ c }: { c: Comparacion }) {
  const bloque = (titulo: string, filas: string[]) => filas.length === 0 ? null : (
    <Box sx={{ mb: 1 }}>
      <Box sx={{ fontSize: 12, fontWeight: 700, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{titulo} · {filas.length}</Box>
      {filas.map((f, k) => <Box key={k} sx={{ fontSize: 13, py: 0.25, overflowWrap: 'anywhere' }}>{f}</Box>)}
    </Box>
  )
  const sinCambios = c.altas.length + c.bajas.length + c.renombrados.length + c.movidos.length === 0
  return (
    <Box sx={{ mt: 1, p: 1.25, borderRadius: '12px', bgcolor: 'action.hover' }}>
      <Box sx={{ fontSize: 13, mb: 1 }}>De «{c.antes}» a «{c.despues}»: {c.iguales} órganos siguen igual{sinCambios ? ' y no hay diferencias.' : '.'}</Box>
      {bloque('Nuevos', c.altas.map((a) => `${a.nombre}${a.bajo ? ` (en ${a.bajo})` : ''}`))}
      {bloque('Ya no están', c.bajas.map((a) => `${a.nombre}${a.bajo ? ` (estaba en ${a.bajo})` : ''}`))}
      {bloque('Cambiaron de nombre', c.renombrados.map((a) => `${a.antes} → ${a.ahora}`))}
      {bloque('Cambiaron de lugar', c.movidos.map((a) => `${a.nombre}: de ${a.de || 'la entidad'} a ${a.a || 'la entidad'}`))}
    </Box>
  )
}

/** La pestaña «Historia»: cómo estaba en una fecha, qué dejó de regir, las estructuras guardadas, las fuentes y las cargas. */
function Historia({ id, fecha, alFecha, esAdmin, alCambio, alAvisar }: {
  id: number; fecha: string; alFecha: (f: string) => void; esAdmin: boolean; alCambio: () => void; alAvisar?: (t: 'success' | 'error', x: string) => void
}) {
  const [h, setH] = useState<HistoriaSaber | null>(null)
  const [comp, setComp] = useState<Comparacion | null>(null)
  const cargar = useCallback(() => { api<HistoriaSaber>(`/api/directorio/conocimiento/instituciones/${id}/historia`).then(setH).catch(() => setH({ cambios: [], estructuras: [], cargas: [], fuentes: [] })) }, [id])
  useEffect(() => { setH(null); setComp(null); cargar() }, [cargar])
  if (!h) return <LinearProgress />
  const revertir = async (cargaId: number) => {
    if (!(await confirmar('¿Deshacer esta carga? Se quitan los datos que creó y vuelve a regir lo que había reemplazado.', { aceptar: 'Deshacer la carga', peligro: true }))) return
    try {
      await api(`/api/directorio/conocimiento/importaciones/${cargaId}/revertir`, { method: 'POST' })
      alAvisar?.('success', 'Carga deshecha.')
      cargar(); alCambio()
    } catch (e) { alAvisar?.('error', e instanceof Error ? e.message : 'No se pudo deshacer.') }
  }
  const rotulo = (t: string) => <Typography sx={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase', color: 'text.secondary', mt: 2, mb: 0.5 }}>{t}</Typography>
  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <TextField size="small" type="date" label="Ver como estaba el" value={fecha} onChange={(e) => alFecha(e.target.value)} InputLabelProps={{ shrink: true }} sx={{ width: 190 }} />
        {fecha && <Button size="small" onClick={() => alFecha('')}>Volver a hoy</Button>}
      </Box>
      {h.cambios.length > 0 && rotulo(`Lo que cambió · ${h.cambios.length}`)}
      {h.cambios.map((c) => (
        <Box key={c.antes.id} sx={{ py: 0.75, borderTop: '1px solid', borderColor: 'divider', fontSize: 13 }}>
          <Box sx={{ color: 'text.secondary', textDecoration: c.despues ? 'none' : 'line-through' }}>{marcaDe(c.antes.clave)} {c.antes.texto || c.antes.titulo}</Box>
          {c.despues && <Box sx={{ mt: 0.25 }}>→ {c.despues.texto || c.despues.titulo}</Box>}
          <Box sx={tenue}>
            {c.despues ? 'Cambió' : 'Dejó de regir'}{c.hasta ? ` el ${fechaCorta(c.hasta)}` : ''}
            {c.fuente_despues ? ` por ${fuenteBreve(c.fuente_despues)}` : ''}{c.fuente_antes && c.fuente_antes.id !== c.fuente_despues?.id ? ` · antes, ${fuenteBreve(c.fuente_antes)}` : ''}
          </Box>
        </Box>
      ))}
      {h.estructuras.length > 0 && rotulo('Estructuras guardadas')}
      {h.estructuras.map((e) => (
        <Box key={e.id} sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.5, borderTop: '1px solid', borderColor: 'divider' }}>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Box sx={{ fontSize: 13, overflowWrap: 'anywhere' }}>{e.etiqueta || 'Sin norma declarada'}</Box>
            <Box sx={tenue}>{e.nodos} órganos{e.vigente_desde ? ` · desde el ${fechaCorta(e.vigente_desde)}` : ''}</Box>
          </Box>
          <Button size="small" onClick={() => api<Comparacion>(`/api/directorio/conocimiento/estructuras/comparar?a=${e.id}`).then(setComp).catch(() => alAvisar?.('error', 'No se pudo comparar.'))}>Comparar con la actual</Button>
        </Box>
      ))}
      {comp && <Diferencias c={comp} />}
      {h.fuentes.length > 0 && rotulo('Fuentes')}
      {h.fuentes.map((f) => (
        <Box key={f.id} sx={{ py: 0.5, borderTop: '1px solid', borderColor: 'divider' }}>
          <Box sx={{ fontSize: 13, overflowWrap: 'anywhere' }}>{f.url ? <Link href={f.url} target="_blank" rel="noopener">{fuenteBreve(f)}</Link> : fuenteBreve(f)}</Box>
          <Box sx={tenue}>{[f.tipo_nombre, f.fecha_publicacion ? `publicada el ${fechaCorta(f.fecha_publicacion)}` : '', f.fecha_consulta ? `consultada el ${fechaCorta(f.fecha_consulta)}` : ''].filter(Boolean).join(' · ')}</Box>
        </Box>
      ))}
      {esAdmin && h.cargas.length > 0 && rotulo('Cargas')}
      {esAdmin && h.cargas.map((c) => (
        <Box key={c.id} sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.5, borderTop: '1px solid', borderColor: 'divider' }}>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Box sx={{ fontSize: 13 }}>Carga del {fechaCorta(c.creada_en)}{c.fuente ? `, ${c.fuente}` : ''}</Box>
            <Box sx={tenue}>
              {fraseDeCarga({ alta: c.resumen.alta ?? 0, cambio: c.resumen.cambio ?? 0, baja: c.resumen.baja ?? 0 })}{c.resumen.rechazados ? ` · ${c.resumen.rechazados} sin incluir` : ''}
              {c.revertida_en ? ` · deshecha el ${fechaCorta(c.revertida_en)}` : ''}
            </Box>
          </Box>
          {!c.revertida_en && <Button size="small" color="error" onClick={() => void revertir(c.id)}>Deshacer</Button>}
        </Box>
      ))}
    </Box>
  )
}

export default function SaberDeInstitucion({ institucionId, version = 0, alNavegar, alAvisar, alContar, vacio = null }: {
  institucionId: number
  /** Cambia tras una carga: se vuelve a pedir. */
  version?: number
  alNavegar?: (id: number) => void
  alAvisar?: (tipo: 'success' | 'error', texto: string) => void
  /** Avisa cuántos datos hay (la ficha decide si pinta la sección). */
  alContar?: (total: number) => void
  /** Lo que se pinta cuando no se sabe nada de este órgano. */
  vacio?: React.ReactNode
}) {
  const esAdmin = localStorage.getItem('qillqa_rol') === 'administrador'
  const [f, setF] = useState<FichaSaber | null>(null)
  const [voc, setVoc] = useState<Vocabulario | null>(null)
  const [fecha, setFecha] = useState('')
  const [pestana, setPestana] = useState<Pestana | null>(null)
  const [entero, setEntero] = useState(false)
  const [propia, setPropia] = useState(0)

  useEffect(() => { pedirVocabulario().then(setVoc).catch(() => {}) }, [])
  useEffect(() => { setFecha(''); setPestana(null); setEntero(false) }, [institucionId])
  useEffect(() => {
    let vivo = true
    api<FichaSaber>(`/api/directorio/conocimiento/instituciones/${institucionId}${fecha ? `?fecha=${fecha}` : ''}`)
      .then((r) => { if (vivo) { setF(r); if (!fecha) alContar?.(r.total + r.anteriores) } })
      .catch(() => { if (vivo) setF(null) })
    return () => { vivo = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [institucionId, fecha, version, propia])

  const fuentes = useMemo(() => new Map((f?.fuentes ?? []).map((x) => [x.id, x])), [f])
  if (!f || f.institucion_id !== institucionId) return null
  if (f.total + f.anteriores === 0 && !fecha) return <>{vacio}</>

  const pestanas = pestanasDe(f, true)
  const actual: Pestana = pestana && pestanas.includes(pestana) ? pestana : pestanas[0]
  const identidad = f.grupos.identidad ?? {}
  const queEs = identidad.naturaleza?.[0]
  // Otro documento la define también (el reglamento de su entidad y su propio manual): la segunda, en lista (2026-12-25).
  const otros = Object.entries(identidad).map(([c, hs]) => [c, c === 'naturaleza' ? hs.slice(1) : hs] as const).filter(([, hs]) => hs.length > 0)
  const clases = Object.entries(f.grupos[actual] ?? {})

  return (
    <Box>
      {fecha && (
        <Box sx={{ mb: 1, px: 1.25, py: 0.75, borderRadius: '10px', bgcolor: 'action.hover', fontSize: 13, display: 'flex', alignItems: 'center', gap: 1 }}>
          <Box sx={{ flex: 1 }}>Como estaba el {fechaCorta(fecha)}{f.total === 0 ? ': no hay datos de esa fecha.' : ''}</Box>
          <Button size="small" onClick={() => setFecha('')}>Volver a hoy</Button>
        </Box>
      )}
      {queEs && (
        <Box sx={{ mb: 1.25 }}>
          <Box sx={{ fontSize: 14, lineHeight: 1.5, ...(entero ? {} : { display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }) }}>{queEs.texto}</Box>
          <Box sx={{ ...tenue, mt: 0.25 }}>
            {citaDe(queEs)}{queEs.fuente_id && fuentes.get(queEs.fuente_id) ? ` · ${fuenteBreve(fuentes.get(queEs.fuente_id))}` : ''}
            {queEs.texto.length > 140 && <Link component="button" onClick={() => setEntero((v) => !v)} sx={{ ml: 1, fontSize: 12 }}>{entero ? 'Menos' : 'Leer completo'}</Link>}
          </Box>
        </Box>
      )}
      {otros.map(([clase, hs]) => <Lista key={clase} rotulo={voc?.clases[clase]?.etiqueta ?? clase} hechos={hs} fuentes={fuentes} voc={voc} alNavegar={alNavegar} />)}
      {pestanas.length > 1 && (
        <Box sx={{ mb: 1 }}>
          <Segmentado etiqueta="Qué ver de este órgano" valor={actual} alElegir={setPestana}
            opciones={pestanas.map((p) => ({ v: p, t: p === 'historia' ? NOMBRE_PESTANA[p] : `${NOMBRE_PESTANA[p]} ${f.cuenta[p] ?? 0}` }))} />
        </Box>
      )}
      {actual === 'historia' ? (
        <Historia id={institucionId} fecha={fecha} alFecha={setFecha} esAdmin={esAdmin} alCambio={() => setPropia((v) => v + 1)} alAvisar={alAvisar} />
      ) : (
        <>
          {clases.map(([clase, hs]) => (
            <Lista key={`${actual}-${clase}`} rotulo={clases.length > 1 || pestanas.length === 1 ? voc?.clases[clase]?.etiqueta ?? clase : undefined} hechos={hs} fuentes={fuentes} voc={voc} alNavegar={alNavegar} />
          ))}
          {actual === 'relaciones' && f.entrantes.length > 0 && (
            <Lista rotulo="Lo que otros órganos dicen de este" hechos={f.entrantes} fuentes={fuentes} voc={voc} alNavegar={alNavegar} />
          )}
        </>
      )}
    </Box>
  )
}
