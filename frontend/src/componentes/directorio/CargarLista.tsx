/**
 * CARGAR UNA LISTA DE CONTACTOS (2026-12-14, Edison: «quiero poder subir contactos con prompt: una lista de contactos,
 * convertirla a YAML y subirla con sus datos correctos… al pegar tiene que identificar duplicidades, actualizar
 * información»). Tres pasos en una ventana:
 *   1. Se escribe la lista como salga y se copia el PROMPT (que la lleva dentro) a un asistente con búsqueda web: es
 *      él quien busca el nombre oficial de cada entidad y cita la fuente.
 *   2. Se pega aquí el YAML que devuelve, o se sube el archivo .yml en que se guardó (2026-12-21).
 *   3. REVISIÓN: cada contacto como quedaría, el que ya está en el directorio con lo que cambia en su ficha, los avisos
 *      (entidad que no está, lugar que no se reconoce, datos por confirmar) y su acción. Nada se guarda antes.
 * Desde la ficha de una entidad (2026-12-25) el prompt ya lleva sus órganos y lo que le falta, y el mismo YAML puede traer
 * los datos de contacto de la entidad: se eligen uno por uno, con lo que había y lo que queda.
 * Desde el 2026-12-31 (Edison: «como la de Agenda, como la Mesa de Partes»), cada contacto se corrige en la misma revisión
 * (CorregirFila.tsx) y la foto o el PDF de donde salió la lista se ve al lado para cotejar: solo en la pantalla, no se guarda.
 * La lectura, los duplicados y la validación son del servidor (servicios/lista_contactos.py y la ficha del Directorio).
 */
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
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
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined'
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined'
import { api } from '../../api'
import { ESCALA, PESO } from '../../diseno'
import { PALETA } from '../../paleta'
import { copiarTexto, descargarMd } from '../../pegar'
import AvatarContacto from './AvatarContacto'
import { telefonoLegible } from './contactos'
import { nombresDe } from './puesto'
import { accionesDe, conCorreccion, eleccionInicial, enviadoDe, resumenDeFila, trasCorregir, type Correccion, type Eleccion, type FilaLista } from './lista'
import CorregirFila from './CorregirFila'
import { Segmentado } from '@qillqa/tiqsi/estilo'

const VisorIncrustado = lazy(() => import('../VisorAvanzado').then((m) => ({ default: m.VisorIncrustado })))

/** Un dato de contacto de la entidad que trae el YAML. */
interface DatoEntidad { campo: string; rotulo: string; antes: string; despues: string; tipo: 'nuevo' | 'cambia'; problema: string; fuente: string; confirmar: boolean }
interface Analisis { entidad?: { id: number; nombre: string; datos: Record<string, unknown>; diferencias: DatoEntidad[] } | null; contactos: FilaLista[]; total: number; nuevos: number; con_cambios: number; iguales: number; con_problema: number }
interface Resultado { datos_entidad?: number; creados: number; actualizados: number; omitidos: number; errores: { nombre: string; motivo: string }[] }

const EJEMPLO = 'Pedro Condori, director INIA Canaán, 966 555 444\nIng. Santana, jefe de Agro Rural Ayacucho\nRosa Huamán, secretaria del sindicato de obreros de la muni de Huamanga'

const NINGUNA: string[] = []

export type QueCompletar = 'funcionarios' | 'contacto'

export default function CargarLista({ abierto, entidad, que = 'funcionarios', pegado = '', instituciones = NINGUNA, alCerrar, alTerminar }: {
  abierto: boolean
  /** Abierta desde la ficha de una entidad: qué se completa de ella. */
  entidad?: { id: number; nombre: string; siglas?: string } | null
  que?: QueCompletar
  /** Lo que ya viene escrito en el cuadro del YAML (una novedad detectada en su portal). */
  pegado?: string
  /** Los nombres de las entidades del directorio, para elegir una al corregir. */
  instituciones?: string[]
  alCerrar: () => void
  alTerminar: (resumen: string) => void
}) {
  const celular = useMediaQuery(useTheme().breakpoints.down('sm'))
  const [plantilla, setPlantilla] = useState<{ prompt: string; marca: string } | null>(null)
  const entrada = useRef<HTMLInputElement>(null)
  const [lista, setLista] = useState('')
  const [yaml, setYaml] = useState('')
  const [copiado, setCopiado] = useState(false)
  const [analisis, setAnalisis] = useState<Analisis | null>(null)
  const [elecciones, setElecciones] = useState<Record<number, Eleccion>>({})
  const [etiqueta, setEtiqueta] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const [errores, setErrores] = useState<Resultado['errores']>([])

  const [corrigiendo, setCorrigiendo] = useState<number | null>(null)
  const [documento, setDocumento] = useState<{ url: string; nombre: string } | null>(null)
  const [cara, setCara] = useState<'datos' | 'documento'>('datos')
  const entradaDoc = useRef<HTMLInputElement>(null)
  useEffect(() => () => { if (documento) URL.revokeObjectURL(documento.url) }, [documento])

  const [campos, setCampos] = useState<Set<string>>(new Set())
  const idEntidad = entidad?.id ?? null

  // El prompt depende de la entidad y de qué se completa: se pide cada vez que se abre, con sus datos de hoy.
  useEffect(() => {
    if (!abierto) return
    let vigente = true
    setPlantilla(null)
    if (pegado) setYaml(pegado)
    api<{ prompt: string; marca: string }>(`/api/directorio/lista/prompt${idEntidad ? `?institucion_id=${idEntidad}&que=${que}` : ''}`)
      .then((p) => { if (vigente) setPlantilla(p) })
      .catch(() => { if (vigente) setError('No se pudo preparar el prompt. Vuelva a abrir esta ventana.') })
    return () => { vigente = false }
  }, [abierto, idEntidad, que, pegado])

  const reiniciar = (todo: boolean) => {
    setAnalisis(null)
    setCorrigiendo(null)
    setCara('datos')
    setElecciones({})
    setCampos(new Set())
    setErrores([])
    setError('')
    if (todo) { setLista(''); setYaml(''); setEtiqueta(''); setCopiado(false); setDocumento(null) }
  }
  const cerrar = () => {
    if (ocupado) return
    reiniciar(true)
    alCerrar()
  }

  // Sin lista escrita, el prompt la pide en el chat: ahí se adjunta la foto de la tarjeta o la relación.
  const conMiLista = (p: { prompt: string; marca: string }) =>
    p.prompt.replace(p.marca, () => lista.trim() || (entidad ? '' : '(Está en las fotos o el archivo que adjunto en este chat.)'))

  const copiarPrompt = async () => {
    if (!plantilla) return
    try {
      await copiarTexto(conMiLista(plantilla))
      setCopiado(true)
      window.setTimeout(() => setCopiado(false), 2500)
    } catch {
      setError('No se pudo copiar: el navegador no dio permiso.')
    }
  }

  // El archivo solo llena el cuadro: se revisa y se guarda igual que lo pegado.
  const leerArchivo = async (archivo: File) => {
    try {
      setYaml(await archivo.text())
      setError('')
    } catch {
      setError('No se pudo leer el archivo.')
    }
  }

  const revisar = async () => {
    setOcupado(true)
    setError('')
    try {
      const r = await api<Analisis>('/api/directorio/lista/analizar', { method: 'POST', body: JSON.stringify({ texto: yaml, institucion_id: idEntidad }) })
      setAnalisis(r)
      setElecciones(Object.fromEntries(r.contactos.map((c) => [c.fila, eleccionInicial(c)])))
      // De entrada, lo que estaba vacío; lo que reemplaza un dato lo marca la persona.
      setCampos(new Set((r.entidad?.diferencias ?? []).filter((d) => !d.problema && d.tipo === 'nuevo').map((d) => d.campo)))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo leer la lista.')
    } finally {
      setOcupado(false)
    }
  }

  // Lo corregido se vuelve a cotejar entero: otro nombre u otra entidad pueden ser alguien que ya está, o que se repite en la lista.
  const corregir = async (c: FilaLista, r: Correccion) => {
    if (!analisis) return
    setOcupado(true)
    setError('')
    try {
      const n = await api<Analisis>('/api/directorio/lista/analizar', { method: 'POST',
        body: JSON.stringify({ contactos: analisis.contactos.map((x) => (x.fila === c.fila ? conCorreccion(c, r) : x.datos)), institucion_id: idEntidad }) })
      setAnalisis({ ...n, entidad: analisis.entidad })
      setElecciones((v) => trasCorregir(v, n.contactos, c.fila))
      setCorrigiendo(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo revisar la corrección.')
    } finally {
      setOcupado(false)
    }
  }

  const cuenta = useMemo(() => {
    const n = { crear: 0, actualizar: 0, omitir: 0 }
    for (const c of analisis?.contactos ?? []) n[enviadoDe(elecciones[c.fila] ?? 'omitir').accion] += 1
    return n
  }, [analisis, elecciones])

  const guardar = async () => {
    if (!analisis) return
    setOcupado(true)
    setError('')
    try {
      const r = await api<Resultado>('/api/directorio/lista/aplicar', {
        method: 'POST',
        body: JSON.stringify({
          etiqueta: etiqueta.trim(),
          institucion_id: idEntidad,
          entidad: analisis.entidad?.datos ?? null,
          campos_entidad: [...campos],
          contactos: analisis.contactos.map((c) => ({ datos: c.datos, persona_id: c.duplicado?.persona_id ?? null, ...enviadoDe(elecciones[c.fila] ?? 'omitir', c.ocupantes) })),
        }),
      })
      const partes = [r.datos_entidad ? `${r.datos_entidad} dato${r.datos_entidad === 1 ? '' : 's'} de la entidad` : '', ...(analisis.contactos.length ? [`${r.creados} nuevo${r.creados === 1 ? '' : 's'}`, `${r.actualizados} actualizado${r.actualizados === 1 ? '' : 's'}`, `${r.omitidos} omitido${r.omitidos === 1 ? '' : 's'}`] : [])].filter(Boolean)
      if (r.errores.length) {
        // Lo que no pasó se queda a la vista; lo demás ya se guardó.
        setErrores(r.errores)
        setError(`Guardado: ${partes.join(', ')}. ${r.errores.length} no se pudo guardar.`)
        return
      }
      reiniciar(true)
      alTerminar(`Guardado: ${partes.join(', ')}.`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar.')
    } finally {
      setOcupado(false)
    }
  }

  const verDocumento = (
    <>
      <Button size="small" startIcon={<UploadFileOutlinedIcon />} onClick={() => entradaDoc.current?.click()}>{documento ? 'Cambiar el documento' : 'Ver su foto o PDF al lado'}</Button>
      {documento && <Button size="small" color="inherit" onClick={() => { setDocumento(null); setCara('datos') }}>Quitarlo</Button>}
      <input ref={entradaDoc} hidden type="file" accept="image/*,application/pdf" aria-label="Foto o PDF para cotejar"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) setDocumento({ url: URL.createObjectURL(f), nombre: f.name }) }} />
    </>
  )
  const conDocumento = Boolean(documento)

  const paso = (n: number, titulo: string, nota: string) => (
    <Box>
      <Typography sx={{ fontSize: ESCALA.base, fontWeight: PESO.destacado }}>{n}. {titulo}</Typography>
      <Typography sx={{ fontSize: ESCALA.nota, color: 'text.secondary' }}>{nota}</Typography>
    </Box>
  )

  return (
    <Dialog open={abierto} onClose={cerrar} fullWidth maxWidth={conDocumento ? 'xl' : 'md'} fullScreen={celular}
      PaperProps={{ sx: conDocumento && !celular ? { height: 'calc(100% - 64px)' } : {} }}>
      <DialogTitle sx={{ lineHeight: 1.3 }}>{!entidad ? 'Cargar una lista de contactos' : `${que === 'contacto' ? 'Completar los datos' : 'Agregar funcionarios'}: ${entidad.siglas || entidad.nombre}`}</DialogTitle>
      <DialogContent dividers sx={conDocumento && !celular ? { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 2, overflow: 'hidden' } : { display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        {conDocumento && celular && <Segmentado etiqueta="Qué ver" valor={cara} alElegir={(v) => setCara(v as typeof cara)} opciones={[{ v: 'datos', t: 'Datos' }, { v: 'documento', t: 'Documento' }]} />}
        {documento && (!celular || cara === 'documento') && (
          <Box sx={{ display: 'flex', flexDirection: 'column', minHeight: 0, flex: 1 }}>
            <Suspense fallback={<LinearProgress />}><VisorIncrustado url={documento.url} nombre={documento.nombre} clave={documento.url} /></Suspense>
          </Box>
        )}
        <Box sx={{ display: celular && conDocumento && cara === 'documento' ? 'none' : 'flex', flexDirection: 'column', gap: 1.5, minWidth: 0, ...(conDocumento && !celular ? { overflowY: 'auto', pr: 0.5 } : {}) }}>
        {!analisis && (
          <>
            {entidad ? paso(1, 'Copie el prompt', que === 'contacto' ? 'Ya dice qué datos faltan y cuáles comprobar.' : 'Ya lleva sus órganos y quién figura hoy en cada uno. Puede añadir lo que usted sepa.')
              : paso(1, 'Escriba su lista', 'Como le salga: nombres a medias, siglas, cargos. Si la tiene en una foto o un archivo, déjelo vacío y adjúntelo en el chat de su IA.')}
            {(!entidad || que === 'funcionarios') && <TextField multiline minRows={entidad ? 2 : 4} maxRows={10} value={lista} onChange={(e) => setLista(e.target.value)} placeholder={entidad ? 'Opcional: el nuevo jefe es Pedro Condori' : EJEMPLO}
              inputProps={{ 'aria-label': entidad ? 'Lo que usted sabe (opcional)' : 'Su lista de contactos', maxLength: 20000 }} />}
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
              <Button variant="outlined" startIcon={<ContentCopyOutlinedIcon />} onClick={() => void copiarPrompt()} disabled={!plantilla}>
                {copiado ? 'Copiado' : entidad || !lista.trim() ? 'Copiar el prompt' : 'Copiar el prompt con mi lista'}
              </Button>
              <Button color="inherit" startIcon={<DownloadOutlinedIcon />} disabled={!plantilla} sx={{ color: 'text.secondary' }}
                onClick={() => plantilla && descargarMd('prompt-contactos.md', conMiLista(plantilla))}>Descargar .md</Button>
              <Typography sx={{ fontSize: ESCALA.nota, color: 'text.secondary', flex: 1, minWidth: 220 }}>
                {entidad ? 'Péguelo en un asistente con búsqueda en internet. Busca en fuentes oficiales y devuelve un YAML con la fuente de cada dato.'
                  : 'Péguelo en un asistente con búsqueda en internet. Busca el nombre oficial de cada entidad y devuelve la lista en YAML, con su fuente.'}
              </Typography>
            </Box>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.5, flexWrap: 'wrap' }}>
              {paso(2, 'Pegue aquí lo que le devolvió', `El bloque YAML completo. Antes de guardar verá ${que === 'contacto' && entidad ? 'cada dato' : 'cada contacto'} y lo que cambia.`)}
              <Button variant="outlined" startIcon={<UploadFileOutlinedIcon />} onClick={() => entrada.current?.click()}>Subir el archivo</Button>
              <input ref={entrada} hidden type="file" accept=".yml,.yaml,.txt" aria-label="Archivo YAML de la lista"
                onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void leerArchivo(f) }} />
            </Box>
            <TextField multiline minRows={6} maxRows={14} value={yaml} onChange={(e) => setYaml(e.target.value)} placeholder={que === 'contacto' && entidad ? 'entidad:\n  email: …' : 'contactos:\n  - nombres: …'}
              inputProps={{ 'aria-label': 'El YAML que devolvió el asistente', spellCheck: false, style: { fontFamily: 'ui-monospace, monospace', fontSize: ESCALA.nota } }} />
          </>
        )}
        {errores.length === 0 && <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
          {verDocumento}
          <Typography sx={{ fontSize: ESCALA.nota, color: 'text.secondary' }}>{documento ? documento.nombre : 'Solo para cotejar; no se guarda.'}</Typography>
        </Box>}
        {ocupado && <LinearProgress />}
        {error && <Alert severity={errores.length ? 'warning' : 'error'}>{error}</Alert>}
        {errores.length > 0 && (
          <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, px: 1.5, py: 1 }}>
            {errores.map((e, i) => (
              <Typography key={i} sx={{ fontSize: ESCALA.nota }}><b>{e.nombre || 'Sin nombre'}</b>: {e.motivo}</Typography>
            ))}
          </Box>
        )}
        {analisis?.entidad && errores.length === 0 && (
          <Box>
            <Typography sx={{ fontSize: ESCALA.base, fontWeight: PESO.destacado, mb: 0.75 }}>Datos de {analisis.entidad.nombre}</Typography>
            {analisis.entidad.diferencias.length === 0 && <Typography sx={{ fontSize: ESCALA.nota, color: 'text.secondary' }}>Sin novedades: es lo mismo que ya está en su ficha.</Typography>}
            {analisis.entidad.diferencias.length > 0 && (
              <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, bgcolor: 'background.paper' }}>
                {analisis.entidad.diferencias.map((d) => (
                  <Box component="label" key={d.campo} sx={{ display: 'flex', gap: 1, alignItems: 'flex-start', px: 1, py: 1, cursor: d.problema ? 'default' : 'pointer', '& + &': { borderTop: '1px solid', borderColor: 'divider' } }}>
                    <Checkbox size="small" checked={campos.has(d.campo)} disabled={Boolean(d.problema)} sx={{ p: 0.5 }} inputProps={{ 'aria-label': `Guardar ${d.rotulo}` }}
                      onChange={(e) => { const si = e.target.checked; setCampos((v) => { const n = new Set(v); if (si) n.add(d.campo); else n.delete(d.campo); return n }) }} />
                    <Box sx={{ minWidth: 0, flex: 1, overflowWrap: 'anywhere' }}>
                      <Typography sx={{ fontSize: ESCALA.nota, color: 'text.secondary' }}>{d.rotulo}</Typography>
                      <Typography sx={{ fontSize: ESCALA.base }}>
                        {d.antes && <Box component="span" sx={{ color: 'text.secondary', textDecoration: 'line-through' }}>{d.antes}</Box>}{d.antes ? ' → ' : ''}{d.despues}
                      </Typography>
                      {d.problema ? <Typography sx={{ fontSize: ESCALA.nota, color: 'error.main' }}>No se puede guardar: {d.problema}.</Typography>
                        : <Typography sx={{ fontSize: ESCALA.pequeno, color: d.fuente ? 'text.secondary' : PALETA.dorado }}>{d.fuente ? `Fuente: ${d.fuente}` : 'Sin una página oficial: quedará por confirmar'}</Typography>}
                    </Box>
                  </Box>
                ))}
              </Box>
            )}
          </Box>
        )}
        {analisis && analisis.contactos.length > 0 && errores.length === 0 && (
          <>
            <Typography sx={{ fontSize: ESCALA.base }}>
              <b>{analisis.total} contacto{analisis.total === 1 ? '' : 's'}</b>
              {[analisis.nuevos && `${analisis.nuevos} nuevo${analisis.nuevos === 1 ? '' : 's'}`,
                analisis.con_cambios && `${analisis.con_cambios} ya en el directorio, con novedades`,
                analisis.iguales && `${analisis.iguales} sin novedades`,
                analisis.con_problema && `${analisis.con_problema} con un dato que no pasa`].filter(Boolean).map((t) => ` · ${t}`).join('')}
            </Typography>
            <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, bgcolor: 'background.paper' }}>
              {analisis.contactos.map((c) => {
                const eleccion = elecciones[c.fila] ?? 'omitir'
                const f = c.ficha
                return (
                  <Box key={c.fila} sx={{ display: 'flex', gap: 1.25, alignItems: 'flex-start', px: 1.5, py: 1.25, flexWrap: 'wrap',
                    '& + &': { borderTop: '1px solid', borderColor: 'divider' }, opacity: eleccion === 'omitir' && corrigiendo !== c.fila ? 0.6 : 1 }}>
                    <AvatarContacto id={c.fila + 1} nombre={f.nombre} tamano={36} />
                    <Box sx={{ flex: '1 1 0', minWidth: { xs: 'calc(100% - 60px)', sm: 200 } }}>
                      <Typography sx={{ fontSize: ESCALA.destacado }}>{[f.tratamiento, f.nombre].filter(Boolean).join(' ') || 'Sin nombre'}</Typography>
                      <Typography sx={{ fontSize: ESCALA.nota, color: 'text.secondary' }}>{resumenDeFila(c) || 'Sin más datos'}</Typography>
                      {(f.celular || f.telefono || f.email) && (
                        <Typography sx={{ fontSize: ESCALA.nota, color: 'text.secondary' }}>
                          {[f.celular && telefonoLegible(f.celular), f.telefono && telefonoLegible(f.telefono), f.email].filter(Boolean).join(' · ')}
                        </Typography>
                      )}
                      {c.problema && <Typography sx={{ fontSize: ESCALA.nota, color: 'error.main' }}>No se puede guardar: {c.problema}</Typography>}
                      {c.duplicado && (
                        <Typography sx={{ fontSize: ESCALA.nota, color: PALETA.dorado }}>
                          Ya está en el directorio: {c.duplicado.nombre} ({c.duplicado.motivo}){c.diferencias.length ? '' : ', sin novedades'}
                        </Typography>
                      )}
                      {c.repetido_de !== null && (
                        <Typography sx={{ fontSize: ESCALA.nota, color: PALETA.dorado }}>
                          Repetido en la lista con «{analisis.contactos[c.repetido_de]?.ficha.nombre}»
                        </Typography>
                      )}
                      {(c.ocupantes?.length ?? 0) > 0 && (
                        <Typography sx={{ fontSize: ESCALA.nota, color: PALETA.dorado }}>
                          El cargo ya lo ocupa {nombresDe(c.ocupantes ?? [])}. Elija si entra en su lugar o es otro puesto.
                        </Typography>
                      )}
                      {c.diferencias.map((d) => (
                        <Typography key={d.campo} sx={{ fontSize: ESCALA.nota }}>
                          <Box component="span" sx={{ color: 'text.secondary' }}>{d.rotulo}: </Box>
                          {d.antes && <Box component="span" sx={{ color: 'text.secondary', textDecoration: 'line-through' }}>{d.antes}</Box>}
                          {d.antes ? ' → ' : ''}{d.despues}
                          {d.tipo === 'cambia' && eleccion === 'completar' && <Box component="span" sx={{ color: 'text.secondary' }}> (se conserva el actual)</Box>}
                        </Typography>
                      ))}
                      {c.avisos.map((a) => <Typography key={a} sx={{ fontSize: ESCALA.nota, color: PALETA.dorado }}>{a}</Typography>)}
                      {c.datos.fuente && (
                        <Typography sx={{ fontSize: ESCALA.pequeno, color: 'text.secondary', overflowWrap: 'anywhere' }}>Fuente: {c.datos.fuente}</Typography>
                      )}
                    </Box>
                    <Box sx={{ display: 'flex', flexDirection: { xs: 'row', sm: 'column' }, alignItems: { xs: 'center', sm: 'flex-end' }, gap: 0.5, width: { xs: '100%', sm: 190 }, flexShrink: 0 }}>
                    <TextField select size="small" fullWidth value={eleccion} disabled={Boolean(c.problema)}
                      onChange={(e) => setElecciones((v) => ({ ...v, [c.fila]: e.target.value as Eleccion }))}
                      inputProps={{ 'aria-label': `Qué hacer con ${f.nombre}` }}>
                      {accionesDe(c).map((a) => <MenuItem key={a.valor} value={a.valor}>{a.rotulo}</MenuItem>)}
                    </TextField>
                    {corrigiendo !== c.fila && <Button size="small" onClick={() => setCorrigiendo(c.fila)} disabled={ocupado} aria-label={`Corregir a ${f.nombre || 'este contacto'}`}>Corregir</Button>}
                    </Box>
                    {corrigiendo === c.fila && <CorregirFila fila={c} instituciones={instituciones} ocupado={ocupado} alCancelar={() => setCorrigiendo(null)} alAplicar={(r) => void corregir(c, r)} />}
                  </Box>
                )
              })}
            </Box>
            <TextField size="small" label="Etiqueta para toda la lista (opcional)" value={etiqueta} onChange={(e) => setEtiqueta(e.target.value)}
              placeholder="Semana de representación" inputProps={{ maxLength: 40 }} helperText="Se suma a las etiquetas de cada contacto." />
          </>
        )}
        </Box>
      </DialogContent>
      <DialogActions sx={{ px: 2, py: 1.25, flexWrap: 'wrap', gap: 1 }}>
        {analisis && errores.length === 0 && (
          <Typography sx={{ fontSize: ESCALA.pequeno, color: 'text.secondary', flex: 1, minWidth: 180 }}>
            {[campos.size && `Datos de la entidad: ${campos.size}`, cuenta.crear && `Crear: ${cuenta.crear}`, cuenta.actualizar && `Actualizar: ${cuenta.actualizar}`, cuenta.omitir && `Omitir: ${cuenta.omitir}`].filter(Boolean).join(' · ')}
          </Typography>
        )}
        {analisis && errores.length === 0 && <Button onClick={() => reiniciar(false)} disabled={ocupado}>Volver a pegar</Button>}
        <Button onClick={errores.length ? () => { reiniciar(true); alTerminar('Lista cargada; algunos contactos no pasaron.') } : cerrar} disabled={ocupado}>
          {errores.length ? 'Cerrar' : 'Cancelar'}
        </Button>
        {!analisis && <Button variant="contained" disableElevation onClick={() => void revisar()} disabled={ocupado || !yaml.trim()}>Revisar</Button>}
        {analisis && errores.length === 0 && (
          <Button variant="contained" disableElevation onClick={() => void guardar()} disabled={ocupado || corrigiendo !== null || cuenta.crear + cuenta.actualizar + campos.size === 0}>
            Guardar {cuenta.crear + cuenta.actualizar + campos.size}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  )
}
