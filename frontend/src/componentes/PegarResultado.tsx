/**
 * PEGAR EL RESULTADO DE UN PROMPT (2026-10-11): el componente único del mecanismo común
 * (`docs/plataforma/propuesta-automatizacion.md` §3.3). Una caja para pegar, el endpoint
 * de pegado del módulo (`ruta`), y la tabla de diferencias —valor actual, propuesto y
 * estado por campo— que la persona acepta fila por fila; «Aplicar» vuelca lo aceptado al
 * formulario del módulo (no guarda: el botón de guardar de siempre sigue mandando). Lo
 * `dudoso` (no casó con el vocabulario) exige elegir. En celular la tabla son tarjetas.
 *
 * QUÉ CAMBIÓ, A LA VISTA (2026-11-28, Edison sobre la revisión con IA: «dice que cambia; quiero que
 * resalte las palabras o frases que cambiaron, tipo GitHub… y que el propuesto sea editable»): cada
 * fila coteja los dos textos palabra por palabra (`textoComparado.ts`) y pinta en «Ahora» lo que se va
 * y en «Propuesto» lo que entra; el lápiz abre lo propuesto para corregirlo antes de aplicarlo, y lo
 * corregido a mano se aplica en lugar de lo que dijo la IA. Las listas se leen una por línea en los dos
 * lados, para que no parezca cambio lo que solo es forma de mostrar.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import Alert from '@mui/material/Alert'
import Checkbox from '@mui/material/Checkbox'
import Chip from '@mui/material/Chip'
import MenuItem from '@mui/material/MenuItem'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import Collapse from '@mui/material/Collapse'
import LinearProgress from '@mui/material/LinearProgress'
import Link from '@mui/material/Link'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import ContentPasteOutlinedIcon from '@mui/icons-material/ContentPasteOutlined'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import { api } from '../api'
import { PALETA } from '../paleta'
import { ESCALA, PESO, RADIO } from '../diseno'
import { compararTextos, textoEnLineas, valorComoOriginal, type Tramo } from '../textoComparado'
import {
  aceptadasPorOmision, aplicarDiferencias, mensajePegado, pegarEn, textoValor,
  type Diferencia, type Formato, type PegadoAplicado, type RespuestaPegado,
} from '../pegar'

const COLOR_ESTADO: Record<Diferencia['estado'], string> = {
  nuevo: PALETA.exito, distinto: PALETA.error, dudoso: PALETA.dorado, igual: PALETA.textoTenue,
}
const ROTULO_ESTADO: Record<Diferencia['estado'], string> = { nuevo: 'nuevo', distinto: 'cambia', dudoso: 'elija', igual: 'igual' }

/** Lo informativo que pinta el módulo por su cuenta (la agenda, las respuestas, las actuaciones). */
const INFORMATIVOS_PROPIOS = new Set(['agenda', 'respuestas', 'actuaciones'])

/** Lo que se va (en «Ahora») y lo que entra (en «Propuesto»), como en un diff: fondo tenue, sin gritar. */
function TextoComparado({ tramos, lado }: { tramos: Tramo[]; lado: 'antes' | 'despues' }) {
  const marca = lado === 'antes'
    ? { clase: 'quita' as const, sx: { bgcolor: `${PALETA.error}24`, textDecoration: 'line-through' } }
    : { clase: 'pone' as const, sx: { bgcolor: `${PALETA.exito}2E` } }
  return (
    <Typography variant="body2" component="div" color={lado === 'antes' ? 'text.secondary' : 'text.primary'}
      sx={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
      {tramos.length === 0 ? '—' : tramos.map((t, i) => (
        t.clase === marca.clase
          ? <Box key={i} component="span" sx={{ ...marca.sx, borderRadius: `${RADIO.pequeno / 2}px`, px: '2px', mx: '-2px' }}>{t.texto}</Box>
          : t.clase === 'igual' ? <Box key={i} component="span">{t.texto}</Box> : null
      ))}
    </Typography>
  )
}

/** Una observación de la revisión: la clave del campo al que apunta y su texto. */
interface Observacion { campo: string; texto: string; hecho: boolean }

const itemsDe = (v: unknown): string[] => {
  const crudos = Array.isArray(v) ? v.map(String) : typeof v === 'string' ? v.split('\n') : [textoValor(v)]
  return crudos.map((s) => s.trim().replace(/^[-•*]\s+/, '')).filter(Boolean)
}

const capitalizar = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s)

/** «cuerpo: corregido …» → {campo: 'cuerpo', texto: 'corregido …'}. Solo se toma por campo lo que lo es; lo
 *  que la IA citó con comillas rectas se lee con las angulares del sistema. */
function observacionesDe(items: string[], etiquetas: Record<string, string>): Observacion[] {
  return items.map((item) => {
    const m = /^([a-zA-Z_]+)\s*:\s*([\s\S]+)$/.exec(item)
    const clave = m ? m[1].toLowerCase() : ''
    const esCampo = !!clave && (clave in etiquetas || clave === 'general' || clave.includes('_'))
    const texto = (esCampo && m ? m[2] : item).trim().replace(/"([^"]*)"/g, '«$1»')
    return { campo: esCampo && clave !== 'general' ? clave : '', texto, hecho: /^corregid[oa]\b/i.test(texto) }
  })
}

/** Lo informativo del pegado (sobre todo las observaciones de la revisión con IA), agrupado por el campo al
 *  que apunta cada una: lo ya corregido en gris y lo que pide confirmar con su línea de atención
 *  (2026-11-28, Edison: «mejorar visualmente esta parte de observaciones»). */
function Informativos({ datos, etiquetas }: { datos: Record<string, unknown>; etiquetas: Record<string, string> }) {
  const bloques = Object.entries(datos).filter(([k, v]) => !INFORMATIVOS_PROPIOS.has(k) && v != null && v !== '' && !(Array.isArray(v) && !v.length))
  if (!bloques.length) return null
  return (
    <>
      {bloques.map(([clave, valor]) => {
        const obs = observacionesDe(itemsDe(valor), etiquetas)
        const campos = [...new Set(obs.map((o) => o.campo))].sort((a, b) => (a === '' ? 1 : 0) - (b === '' ? 1 : 0))
        return (
          <Box key={clave} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: `${RADIO.tarjeta}px`, p: 1.25, bgcolor: 'background.paper' }}>
            <Typography sx={{ fontSize: ESCALA.pequeno, fontWeight: PESO.destacado, color: 'text.secondary' }}>
              {capitalizar(clave.replace(/_/g, ' '))}{obs.length > 1 ? ` · ${obs.length}` : ''}
            </Typography>
            {campos.map((campo) => (
              <Box key={campo || 'general'} sx={{ mt: 1 }}>
                <Typography sx={{ fontSize: ESCALA.mini, fontWeight: PESO.destacado, color: 'text.secondary', letterSpacing: '.02em' }}>
                  {campo ? (etiquetas[campo] ?? capitalizar(campo.replace(/_/g, ' '))) : 'En general'}
                </Typography>
                <Box component="ul" sx={{ listStyle: 'none', m: 0, mt: 0.5, p: 0, display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                  {obs.filter((o) => o.campo === campo).map((o, i) => (
                    <Box component="li" key={i} sx={{ pl: 1, borderLeft: '2px solid', borderColor: o.hecho ? 'divider' : PALETA.doradoLinea }}>
                      <Typography sx={{ fontSize: ESCALA.nota, lineHeight: 1.5, color: o.hecho ? 'text.secondary' : 'text.primary', wordBreak: 'break-word' }}>
                        {capitalizar(o.texto)}
                      </Typography>
                    </Box>
                  ))}
                </Box>
              </Box>
            ))}
          </Box>
        )
      })}
    </>
  )
}

let formatosCache: Formato[] | null = null
async function formatosDe(tipos: string[]): Promise<Formato[]> {
  if (!formatosCache) {
    try {
      formatosCache = (await api<{ formatos: Formato[] }>('/api/pegar/formatos')).formatos
    } catch {
      return []
    }
  }
  return formatosCache.filter((f) => tipos.includes(f.tipo))
}

export default function PegarResultado<P = Record<string, unknown>>({
  ruta,
  tipos,
  actual,
  cuerpoExtra,
  alAplicar,
  propuestas,
  abiertoAlInicio = false,
  compacto = false,
  etiquetaBoton = 'Pegar el resultado del prompt',
  textoInicial,
}: {
  /** Endpoint de pegado del módulo (`/api/entradas/pegar`). */
  ruta: string
  /** Formatos que este formulario acepta (para el enlace al prompt). */
  tipos: string[]
  /** La ficha como está en pantalla: con ella se arma la tabla de diferencias. */
  actual: Record<string, unknown>
  cuerpoExtra?: Record<string, unknown>
  /** Recibe los campos con lo aceptado, la constancia y la respuesta entera (para las propuestas del módulo). */
  alAplicar: (campos: Record<string, unknown>, aplicado: PegadoAplicado, respuesta: RespuestaPegado<P>) => void
  /** Lo que el módulo pinta debajo de la tabla (crear el evento, vincular…), con la respuesta leída. */
  propuestas?: (respuesta: RespuestaPegado<P>) => ReactNode
  abiertoAlInicio?: boolean
  /** Solo el icono (en la cabecera de una fila de subida). */
  compacto?: boolean
  etiquetaBoton?: string
  /** Un texto que llega ya pegado (del chat, `?pegar=<id>`): abre la caja y lo lee de inmediato. */
  textoInicial?: string
}) {
  const tema = useTheme()
  const celular = useMediaQuery(tema.breakpoints.down('sm'))
  const [abierto, setAbierto] = useState(abiertoAlInicio)
  const [texto, setTexto] = useState('')
  const [leyendo, setLeyendo] = useState(false)
  const [error, setError] = useState('')
  const [r, setR] = useState<RespuestaPegado<P> | null>(null)
  const [aceptadas, setAceptadas] = useState<Set<string>>(new Set())
  const [elegidos, setElegidos] = useState<Record<string, string>>({})
  /** Lo propuesto que la persona corrigió a mano antes de aplicarlo (por clave, como texto). */
  const [editados, setEditados] = useState<Record<string, string>>({})
  const [editando, setEditando] = useState<string | null>(null)
  const [formatos, setFormatos] = useState<Formato[]>([])

  useEffect(() => {
    if (abierto) void formatosDe(tipos).then(setFormatos)
  }, [abierto, tipos])
  // Lo que llega ya pegado se lee solo: la persona ve de entrada la tabla de diferencias.
  const leidoInicial = useRef('')
  useEffect(() => {
    if (!textoInicial || leidoInicial.current === textoInicial) return
    leidoInicial.current = textoInicial
    setAbierto(true)
    setTexto(textoInicial)
    void leer(textoInicial)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [textoInicial])

  const propuestoTexto = (d: Diferencia) => editados[d.clave] ?? textoEnLineas(d.propuesto)
  /** El cotejo de cada fila, rehecho solo cuando llega otra lectura o se corrige lo propuesto. */
  const comparados = useMemo(() => {
    const salida: Record<string, { antes: Tramo[]; despues: Tramo[] }> = {}
    for (const d of r?.diferencias ?? []) {
      const antes = textoEnLineas(d.actual)
      const despues = editados[d.clave] ?? textoEnLineas(d.propuesto)
      salida[d.clave] = antes ? compararTextos(antes, despues) : { antes: [], despues: [{ clase: 'igual', texto: despues }] }
    }
    return salida
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r, editados])
  /** {campo: rótulo} para las observaciones: todo lo que el bloque trae (aunque ya no sea una diferencia,
   *  como el cuerpo recién aplicado) y, con su nombre bueno, lo que está en la tabla. */
  const etiquetasDeCampo = useMemo(
    () => ({
      ...Object.fromEntries(Object.keys(r?.campos ?? {}).map((k) => [k, capitalizar(k.replace(/_/g, ' '))])),
      ...Object.fromEntries((r?.diferencias ?? []).map((d) => [d.clave, d.etiqueta])),
    }),
    [r],
  )

  const leer = async (t: string = texto) => {
    setLeyendo(true)
    setError('')
    try {
      const resp = await pegarEn<P>(ruta, { texto: t, actual, ...(cuerpoExtra ?? {}) })
      setR(resp)
      setAceptadas(aceptadasPorOmision(resp.diferencias))
      setElegidos({})
      setEditados({})
      setEditando(null)
    } catch (e) {
      setR(null)
      setError(mensajePegado(e))
    } finally {
      setLeyendo(false)
    }
  }

  const alternar = (clave: string) =>
    setAceptadas((s) => {
      const n = new Set(s)
      if (n.has(clave)) n.delete(clave)
      else n.add(clave)
      return n
    })

  const corregir = (clave: string) => {
    setEditando((v) => (v === clave ? null : clave))
    setAceptadas((s) => new Set(s).add(clave))
  }

  const aplicar = () => {
    if (!r) return
    // Una duda resuelta, o lo corregido a mano, reemplaza el valor propuesto por la IA.
    const difs = r.diferencias.map((d) => {
      if (elegidos[d.clave]) return { ...d, propuesto: elegidos[d.clave] }
      if (editados[d.clave] !== undefined) return { ...d, propuesto: valorComoOriginal(d.propuesto, editados[d.clave]) }
      return d
    })
    const campos = aplicarDiferencias(difs, actual, aceptadas)
    const rechazadas = r.diferencias.filter((d) => !aceptadas.has(d.clave)).map((d) => d.clave)
    alAplicar(campos, {
      tipo: r.lectura.tipo, version: r.lectura.version, fuente: r.lectura.fuente, texto,
      campos_propuestos: r.campos, aceptadas, rechazadas,
    }, r)
    setAbierto(false)
    setTexto('')
    setR(null)
    setEditados({})
    setEditando(null)
  }

  const dudaDe = (d: Diferencia) => {
    const porClave = r?.lectura.dudas ?? {}
    return porClave[d.clave] ?? Object.entries(porClave).find(([k]) => k.split('.')[0] === d.clave)?.[1] ?? null
  }

  const boton = compacto ? (
    <Tooltip title={etiquetaBoton}>
      <IconButton size="small" onClick={() => setAbierto((v) => !v)} aria-label={etiquetaBoton}>
        <ContentPasteOutlinedIcon fontSize="small" color={abierto ? 'primary' : undefined} />
      </IconButton>
    </Tooltip>
  ) : (
    <Button size="small" variant={abierto ? 'contained' : 'outlined'} startIcon={<ContentPasteOutlinedIcon />} onClick={() => setAbierto((v) => !v)}>
      {etiquetaBoton}
    </Button>
  )

  const fila = (d: Diferencia) => {
    const duda = d.estado === 'dudoso' ? dudaDe(d) : null
    const marcada = aceptadas.has(d.clave)
    const editado = editados[d.clave] !== undefined
    const propuesto = duda ? (
      <TextField select size="small" fullWidth value={elegidos[d.clave] ?? ''} onChange={(e) => { setElegidos((x) => ({ ...x, [d.clave]: e.target.value })); if (e.target.value) setAceptadas((s) => new Set(s).add(d.clave)) }}
        label={`Decía «${duda.valor}»`}>
        {duda.opciones.map((o) => <MenuItem key={o} value={o}>{o}</MenuItem>)}
      </TextField>
    ) : editando === d.clave ? (
      <TextField size="small" fullWidth multiline minRows={2} maxRows={18} autoFocus
        value={propuestoTexto(d)}
        onChange={(e) => setEditados((x) => ({ ...x, [d.clave]: e.target.value }))}
        onBlur={() => setEditando(null)}
        helperText={Array.isArray(d.propuesto) ? 'Una entrada por línea' : undefined} />
    ) : (
      <TextoComparado tramos={comparados[d.clave]?.despues ?? []} lado="despues" />
    )
    const lapiz = !duda && (
      <Tooltip title={editado ? 'Corregido a mano: toque para seguir corrigiendo' : 'Corregir lo propuesto antes de aplicarlo'}>
        <IconButton size="small" onClick={() => corregir(d.clave)} aria-label={`Corregir lo propuesto en ${d.etiqueta}`}
          color={editado || editando === d.clave ? 'primary' : undefined}>
          <EditOutlinedIcon sx={{ fontSize: ESCALA.destacado }} />
        </IconButton>
      </Tooltip>
    )
    const estado = <Chip size="small" label={editado ? 'a mano' : ROTULO_ESTADO[d.estado]}
      sx={{ height: 20, fontSize: ESCALA.mini, fontWeight: PESO.destacado,
        color: editado ? PALETA.texto : COLOR_ESTADO[d.estado], bgcolor: `${editado ? PALETA.texto : COLOR_ESTADO[d.estado]}1A` }} />
    if (celular)
      return (
        <Box key={d.clave} sx={{ display: 'flex', gap: 0.5, p: 1, border: '1px solid', borderColor: 'divider', borderRadius: 1.5, opacity: marcada ? 1 : 0.6 }}>
          <Checkbox size="small" checked={marcada} onChange={() => alternar(d.clave)} sx={{ p: 0.25, alignSelf: 'flex-start' }} inputProps={{ 'aria-label': `Aceptar ${d.etiqueta}` }} />
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
              <Typography variant="caption" sx={{ fontWeight: PESO.destacado }}>{d.etiqueta}</Typography>{estado}
              <Box sx={{ flex: 1 }} />{lapiz}
            </Box>
            {d.actual != null && (
              <>
                <Typography sx={{ fontSize: ESCALA.mini, color: 'text.secondary', mt: 0.5 }}>Ahora</Typography>
                <TextoComparado tramos={comparados[d.clave]?.antes ?? []} lado="antes" />
                <Typography sx={{ fontSize: ESCALA.mini, color: 'text.secondary', mt: 0.5 }}>Propuesto</Typography>
              </>
            )}
            {propuesto}
          </Box>
        </Box>
      )
    return (
      <Box key={d.clave} component="tr" sx={{ opacity: marcada ? 1 : 0.6, '& td': { p: 0.75, borderBottom: '1px solid', borderColor: 'divider', verticalAlign: 'top' } }}>
        <td><Checkbox size="small" checked={marcada} onChange={() => alternar(d.clave)} sx={{ p: 0.25 }} inputProps={{ 'aria-label': `Aceptar ${d.etiqueta}` }} /></td>
        <td><Typography variant="body2" sx={{ fontWeight: PESO.destacado }}>{d.etiqueta}</Typography></td>
        <td><TextoComparado tramos={comparados[d.clave]?.antes ?? []} lado="antes" /></td>
        <td>{propuesto}</td>
        <td><Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25 }}>{estado}{lapiz}</Box></td>
      </Box>
    )
  }

  return (
    <Box>
      {boton}
      <Collapse in={abierto} unmountOnExit>
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, mt: 1, p: 1.25, borderRadius: 1.5, border: '1px solid', borderColor: 'divider', bgcolor: PALETA.superficieTenue }}>
          {!r && (
            <>
              <TextField size="small" multiline minRows={4} maxRows={14} autoFocus value={texto} onChange={(e) => setTexto(e.target.value)}
                label="Pegue aquí el resultado del prompt" placeholder="El bloque que empieza por «tipo: …» (o el mensaje del grupo)" />
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                <Button size="small" variant="contained" disabled={!texto.trim() || leyendo} onClick={() => void leer()}>Leer</Button>
                <Button size="small" color="inherit" onClick={() => { setAbierto(false); setError('') }}>Cancelar</Button>
                {formatos.map((f) => (
                  <Typography key={f.tipo} variant="caption" color="text.secondary">
                    Prompt: <Link href={`obsidian://open?file=${encodeURIComponent(f.prompt.replace(/\.md$/, ''))}`} underline="hover">{f.prompt.split('/').pop()?.replace(/\.md$/, '')}</Link>
                  </Typography>
                ))}
              </Box>
              {leyendo && <LinearProgress />}
              {error && <Alert severity="error" sx={{ py: 0 }}>{error}</Alert>}
            </>
          )}
          {r && (
            <>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                <Typography variant="subtitle2">{r.lectura.titulo || 'Lo leído'}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {r.lectura.fuente === 'rotulos' ? 'mensaje con rótulos' : `formato ${r.lectura.tipo} v${r.lectura.version ?? '?'}`} · marque lo que se aplica
                </Typography>
              </Box>
              {r.lectura.avisos.map((a) => <Alert key={a} severity="info" sx={{ py: 0 }}>{a}</Alert>)}
              {r.diferencias.length === 0 && <Alert severity="success" sx={{ py: 0 }}>La ficha ya dice lo mismo: nada que aplicar.</Alert>}
              {celular ? (
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>{r.diferencias.map(fila)}</Box>
              ) : (
                <Box component="table" sx={{ borderCollapse: 'collapse', width: '100%', tableLayout: 'fixed', '& th': { textAlign: 'left', p: 0.75, fontSize: ESCALA.pequeno, color: 'text.secondary', fontWeight: PESO.destacado, borderBottom: '1px solid', borderColor: 'divider' } }}>
                  <colgroup><col style={{ width: 36 }} /><col style={{ width: '14%' }} /><col style={{ width: '36%' }} /><col style={{ width: '36%' }} /><col style={{ width: 86 }} /></colgroup>
                  <thead><tr><th /><th>Campo</th><th>Ahora</th><th>Propuesto</th><th /></tr></thead>
                  <tbody>{r.diferencias.map(fila)}</tbody>
                </Box>
              )}
              <Informativos datos={r.informativos} etiquetas={etiquetasDeCampo} />
              {propuestas?.(r)}
              {r.resto && (
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                  <Typography variant="caption" color="text.secondary" sx={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    Mensaje para el grupo: {r.resto.split('\n').find((l) => l.trim())}
                  </Typography>
                  <Tooltip title="Copiar el mensaje">
                    <IconButton size="small" aria-label="Copiar el mensaje" onClick={() => void navigator.clipboard?.writeText(r.resto)}><ContentCopyIcon fontSize="small" /></IconButton>
                  </Tooltip>
                </Box>
              )}
              <Box sx={{ display: 'flex', gap: 1, justifyContent: 'flex-end' }}>
                <Button size="small" color="inherit" onClick={() => setR(null)}>Volver a pegar</Button>
                <Button size="small" variant="contained" onClick={aplicar} disabled={r.diferencias.some((d) => d.estado === 'dudoso' && aceptadas.has(d.clave) && !elegidos[d.clave])}>
                  Aplicar {aceptadas.size ? `(${aceptadas.size})` : ''}
                </Button>
              </Box>
            </>
          )}
        </Box>
      </Collapse>
    </Box>
  )
}
