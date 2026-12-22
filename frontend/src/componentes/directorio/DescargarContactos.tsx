/**
 * DESCARGAR CONTACTOS (2026-10-27) — la ventana que pregunta QUÉ bajar antes de bajarlo (Edison: «que me deje elegir
 * antes: todo, por departamento, por institución u organización, solo los destacados…, en Excel o en un .md bien
 * ordenado para compartir en grupos de Telegram o por chat»). Filtra y agrupa con la misma lógica de la lista
 * (`contactos.ts`) y manda al servidor los grupos con los ids en su orden (`POST /api/directorio/contactos/descargar`),
 * que arma el Excel, el Markdown o el vCard. Llega con lo que la lista tiene filtrado y agrupado; se cambia lo que haga
 * falta y la cuenta de abajo dice cuántos saldrán. En Markdown en tabla o en fichas (2026-10-28) se eligen los datos, su
 * orden, su rótulo y las siglas con su leyenda al pie, todos seguidos o por grupo, el título de cada grupo y una nota al
 * final (`columnasTabla.ts`); el título del archivo se puede reescribir. En imagen o PDF (2026-12-21, Edison: «como la
 * Agenda») sale esa misma tabla a medida, dibujada en el equipo (`cuadroContactos.ts`); la imagen también se copia.
 */
import { useMemo, useState } from 'react'
import Autocomplete from '@mui/material/Autocomplete'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import Chip from '@mui/material/Chip'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import FormControlLabel from '@mui/material/FormControlLabel'
import IconButton from '@mui/material/IconButton'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Typography from '@mui/material/Typography'
import CheckIcon from '@mui/icons-material/Check'
import KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp'
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown'
import { api, descargarConCuerpo } from '../../api'
import { guardarEn } from '../../descargas'
import type { Institucion, Persona } from '../../directorio'
import { CON_SIGLAS, FORMAS_TITULO, MODELOS, ROTULO, deModelo, leerGuardadas, lugarComun, mover, paraEnviar, tituloDeGrupo, type Columna, type FormaTitulo } from './columnasTabla'
import { copiarCuadro, cuadroPdf, cuadroPng, type Cuadro } from './cuadroContactos'
import { agrupar, enUso, esEtiquetaDeLugar, etiquetasEnUso, filtrar, lugaresEnUso, plano, type Agrupacion, type Instituciones } from './contactos'

type Formato = 'xlsx' | 'md' | 'vcf' | 'png' | 'pdf'

const FORMATOS: { v: Formato; t: string; ayuda: string }[] = [
  { v: 'xlsx', t: 'Excel', ayuda: 'Una fila por contacto, con su grupo; filtros y columnas listas.' },
  { v: 'md', t: 'Markdown', ayuda: 'Secciones por grupo, listo para pegar o compartir en Telegram o un chat.' },
  { v: 'vcf', t: 'vCard', ayuda: 'Para importar en el celular o en Google Contacts.' },
  { v: 'png', t: 'Imagen', ayuda: 'Un cuadro para mandar por chat o pegar en un mensaje; con muchos contactos, mejor el PDF.' },
  { v: 'pdf', t: 'PDF', ayuda: 'El cuadro en hojas A4 para imprimir o compartir, con los títulos de columna en cada hoja.' },
]
const AGRUPAR: { v: Agrupacion | ''; t: string }[] = [
  { v: '', t: 'Sin grupos (A–Z)' }, { v: 'lugar', t: 'Lugar' }, { v: 'departamento', t: 'Departamento' }, { v: 'provincia', t: 'Provincia' },
  { v: 'distrito', t: 'Distrito' }, { v: 'institucion', t: 'Institución' }, { v: 'organizacion', t: 'Organización' }, { v: 'sector', t: 'Sector' },
  { v: 'etiqueta', t: 'Etiqueta' },
]
const NIVEL = ['departamento', 'provincia', 'distrito'] as const
// Las columnas elegidas se recuerdan en este navegador: la próxima tabla sale igual sin volver a armarla.
const CLAVE_COLUMNAS = 'qillqa_descarga_columnas'

interface Inicial { lugar: string; etiqueta: string; soloFavoritos: boolean; soloDestacados: boolean; modo: Agrupacion; segundo: Agrupacion | '' }

export default function DescargarContactos({ personas: todas, instituciones, nombreInst, infoInst, inicial, alCerrar, alAvisar, soloIds }: {
  personas: Persona[]
  instituciones: Institucion[]
  nombreInst: (id: number | null) => string
  infoInst: Instituciones
  inicial: Inicial
  alCerrar: () => void
  alAvisar: (tipo: 'success' | 'error', texto: string) => void
  /** Solo estos contactos (los marcados en la lista; 2026-10-28). */
  soloIds?: Set<number>
}) {
  const personas = useMemo(() => (soloIds ? todas.filter((p) => soloIds.has(p.id)) : todas), [todas, soloIds])
  const [formato, setFormato] = useState<Formato>('xlsx')
  const [lugar, setLugar] = useState(inicial.lugar)
  const [institucion, setInstitucion] = useState<Institucion | null>(null)
  const [organizacion, setOrganizacion] = useState('')
  // Varias etiquetas a la vez (2026-10-27, Edison): sale quien tenga al menos una; solo filtran, no se escriben en el archivo.
  const [etiquetasElegidas, setEtiquetasElegidas] = useState<string[]>(inicial.etiqueta ? [inicial.etiqueta] : [])
  const [soloFavoritos, setSoloFavoritos] = useState(inicial.soloFavoritos)
  const [soloDestacados, setSoloDestacados] = useState(inicial.soloDestacados)
  const [modo, setModo] = useState<Agrupacion | ''>(inicial.modo === 'letra' ? '' : inicial.modo)
  const [segundo, setSegundo] = useState<Agrupacion | ''>(inicial.segundo)
  const [conNotas, setConNotas] = useState(false)
  // El Markdown en lista, en fichas a medida o en tabla (2026-10-28, Edison: «unos la quieren en lista, otros en tabla»;
  // y «para formato lista, varias variedades similares»).
  const [estilo, setEstilo] = useState<'lista' | 'fichas' | 'tabla'>('lista')
  const [columnas, setColumnasEstado] = useState<Columna[]>(() => {
    try { return leerGuardadas(localStorage.getItem(CLAVE_COLUMNAS)) } catch { return leerGuardadas(null) }
  })
  const setColumnas = (c: Columna[]) => {
    setColumnasEstado(c)
    try { localStorage.setItem(CLAVE_COLUMNAS, JSON.stringify(c)) } catch { /* sin almacenamiento: dura lo que la ventana */ }
  }
  const cambiarColumna = (i: number, cambio: Partial<Columna>) => setColumnas(columnas.map((c, j) => (j === i ? { ...c, ...cambio } : c)))
  const [seguido, setSeguido] = useState(true)
  const [formaTitulo, setFormaTitulo] = useState<FormaTitulo>('lista')
  const [conteoTitulos, setConteoTitulos] = useState(true)
  const [abreviaturas, setAbreviaturas] = useState(true)
  const [nota, setNota] = useState('')
  // El título que se escribe a mano manda sobre el que sale de los filtros.
  const [tituloPropio, setTituloPropio] = useState<string | null>(null)
  const [bajando, setBajando] = useState(false)

  const lugares = useMemo(() => lugaresEnUso(personas), [personas])
  const organizaciones = useMemo(() => enUso(personas, (c) => c.organizacion), [personas])
  const etiquetas = useMemo(() => etiquetasEnUso(personas).filter((e) => !esEtiquetaDeLugar(e.nombre)), [personas])
  const instOrdenadas = useMemo(() => [...instituciones].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' })), [instituciones])

  // Lo elegido, con la misma lógica de la lista; la institución y la organización se afinan aquí.
  const lista = useMemo(() => {
    let l = filtrar(personas, { lugar, soloFavoritos, soloDestacados }, nombreInst)
    if (etiquetasElegidas.length) {
      const k = new Set(etiquetasElegidas.map(plano))
      l = l.filter((p) => (p.etiquetas ?? []).some((e) => k.has(plano(e))))
    }
    if (institucion) l = l.filter((p) => p.institucion_id === institucion.id)
    if (organizacion) l = l.filter((p) => plano(p.organizacion ?? '') === plano(organizacion))
    return l
  }, [personas, lugar, etiquetasElegidas, soloFavoritos, soloDestacados, institucion, organizacion, nombreInst])
  const luego = segundo && segundo !== modo ? segundo : ''
  const grupos = useMemo(() => agrupar(lista, false, modo || 'letra', infoInst, modo ? luego : ''), [lista, modo, luego, infoInst])

  const lugarElegido = lugares.find((l) => l.clave === lugar)
  const tituloAuto = [soloIds ? 'Contactos seleccionados' : 'Contactos', lugarElegido?.titulo, institucion ? institucion.siglas || institucion.nombre : '', organizacion, etiquetasElegidas.join(', ')]
    .filter(Boolean).join(' · ')
  const titulo = tituloPropio ?? tituloAuto
  // «solo destacados» ya lo dice el conteo («10 contactos destacados»).
  const descripcion = soloFavoritos ? 'solo favoritos' : ''
  // La imagen y el PDF son siempre la tabla a medida: las mismas columnas, grupos y siglas que el Markdown en tabla.
  const esCuadro = formato === 'png' || formato === 'pdf'
  const conTexto = formato === 'md' || esCuadro
  const tablaAMedida = (formato === 'md' && estilo !== 'lista') || esCuadro
  const fichas = !esCuadro && estilo === 'fichas'
  const conTitulos = !!modo && !(tablaAMedida && seguido)
  const porEntidad = [modo, luego].some((m) => m === 'institucion' || m === 'organizacion')
  const conSiglas = tablaAMedida && columnas.some((c) => c.activa && c.siglas && CON_SIGLAS.has(c.clave))
  const nombreArchivo = (plano(titulo).replace(/[^a-z0-9ñ]+/g, '-').replace(/^-|-$/g, '') || 'contactos') + '.' + formato

  const [copiando, setCopiando] = useState(false)
  const cuerpo = () => ({
        formato: esCuadro ? 'cuadro' : formato, titulo, descripcion, con_notas: conNotas && !tablaAMedida, solo_destacados: soloDestacados,
        estilo: esCuadro ? 'tabla' : fichas ? 'lista' : estilo,
        columnas: tablaAMedida ? paraEnviar(columnas) : [], seguido: tablaAMedida && seguido, lugar_comun: lugarComun(lugarElegido?.nivel),
        conteo_titulos: conteoTitulos, abreviaturas, nota: conTexto ? nota : '',
        // Los modos de los títulos: lo que ya dicen no se repite en cada contacto del Markdown.
        agrupar: modo ? [modo, luego].filter(Boolean) : [],
        grupos: modo
          ? grupos.map((g) => ({
            titulo: tituloDeGrupo(g, modo, formaTitulo, infoInst), ids: g.subgrupos ? [] : g.contactos.map((p) => p.id),
            subgrupos: (g.subgrupos ?? []).map((s) => ({ titulo: tituloDeGrupo(s, luego, formaTitulo, infoInst), ids: s.contactos.map((p) => p.id), subgrupos: [] })),
          }))
          : [{ titulo: '', ids: grupos.flatMap((g) => g.contactos.map((p) => p.id)), subgrupos: [] }],
  })
  // El cuadro lo resuelve el servidor (las celdas, como en el Markdown) y aquí se dibuja.
  const traerCuadro = () => api<Cuadro>('/api/directorio/contactos/descargar', { method: 'POST', body: JSON.stringify(cuerpo()) })
  const bajar = async () => {
    setBajando(true)
    try {
      let destino: string
      if (esCuadro) {
        const cuadro = await traerCuadro()
        const blob = formato === 'png' ? await cuadroPng(cuadro) : await cuadroPdf(cuadro)
        try { destino = await guardarEn(blob, nombreArchivo) } catch (e) {
          if (e instanceof DOMException && e.name === 'AbortError') destino = 'cancelado'
          else throw e
        }
      } else {
        destino = await descargarConCuerpo('/api/directorio/contactos/descargar', cuerpo(), nombreArchivo)
      }
      if (destino !== 'cancelado') { alAvisar('success', `Descargado ${nombreArchivo} (${lista.length} contacto${lista.length === 1 ? '' : 's'}).`); alCerrar() }
    } catch (e) {
      alAvisar('error', e instanceof Error ? e.message : 'No se pudo descargar.')
    } finally {
      setBajando(false)
    }
  }
  const copiar = async () => {
    setCopiando(true)
    try {
      await copiarCuadro(await traerCuadro())
      alAvisar('success', `Imagen copiada (${lista.length} contacto${lista.length === 1 ? '' : 's'}): péguela en el chat.`)
    } catch (e) {
      alAvisar('error', e instanceof Error ? e.message : 'No se pudo copiar la imagen.')
    } finally {
      setCopiando(false)
    }
  }

  const dos = { display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'minmax(0, 1fr) minmax(0, 1fr)' }, gap: 2 }
  return (
    <Dialog open onClose={alCerrar} fullWidth maxWidth="sm">
      <DialogTitle>Descargar contactos</DialogTitle>
      <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '8px !important' }}>
        <Box>
          <ToggleButtonGroup exclusive value={formato} onChange={(_, v: Formato | null) => { if (v) setFormato(v) }} size="small" fullWidth>
            {FORMATOS.map((f) => <ToggleButton key={f.v} value={f.v} sx={{ textTransform: 'none' }}>{f.t}</ToggleButton>)}
          </ToggleButtonGroup>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>{FORMATOS.find((f) => f.v === formato)?.ayuda}</Typography>
        </Box>
        {formato !== 'vcf' && (
          <TextField label="Título" value={titulo} onChange={(e) => setTituloPropio(e.target.value)} size="small"
            helperText={tituloPropio === null ? 'Sale de lo elegido; se puede reescribir' : undefined}
            InputProps={tituloPropio !== null ? { endAdornment: <Button size="small" onClick={() => setTituloPropio(null)} sx={{ textTransform: 'none', whiteSpace: 'nowrap' }}>Automático</Button> } : undefined} />
        )}
        {conTexto && (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center' }}>
            {formato === 'md' && <ToggleButtonGroup exclusive value={estilo} onChange={(_, v: 'lista' | 'fichas' | 'tabla' | null) => { if (v) setEstilo(v) }} size="small">
              <ToggleButton value="lista" sx={{ textTransform: 'none', px: 1.5 }}>Lista</ToggleButton>
              <ToggleButton value="fichas" sx={{ textTransform: 'none', px: 1.5 }}>Fichas</ToggleButton>
              <ToggleButton value="tabla" sx={{ textTransform: 'none', px: 1.5 }}>Tabla</ToggleButton>
            </ToggleButtonGroup>}
            {tablaAMedida && (
              <ToggleButtonGroup exclusive value={seguido ? 'una' : 'grupos'} onChange={(_, v: string | null) => { if (v) setSeguido(v === 'una') }} size="small">
                <ToggleButton value="una" sx={{ textTransform: 'none', px: 1.5 }}>{fichas ? 'Seguidas' : 'Una sola'}</ToggleButton>
                <ToggleButton value="grupos" sx={{ textTransform: 'none', px: 1.5 }}>{fichas ? 'Por grupo' : 'Una por grupo'}</ToggleButton>
              </ToggleButtonGroup>
            )}
            <Typography variant="caption" color="text.secondary" sx={{ flexBasis: '100%' }}>
              {!tablaAMedida ? 'Un contacto por línea, con sus datos debajo.'
                : fichas ? (seguido ? 'Cada contacto con los datos elegidos debajo, «Rótulo: valor», en el orden de «Ordenar por».'
                  : 'Cada grupo con su título y sus contactos, numerados de corrido; lo que dice el título no se repite.')
                  : seguido ? 'Todos en una tabla numerada, en el orden de «Ordenar por»; las siglas, explicadas al pie.'
                    : 'Una tabla por grupo, con su título; lo que dice el título no se repite en las columnas.'}
            </Typography>
          </Box>
        )}
        {tablaAMedida && (
          <Box>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, alignItems: 'center', mb: 1 }}>
              <Typography variant="body2" color="text.secondary" sx={{ mr: 0.5 }}>{fichas ? 'Datos' : 'Columnas'}</Typography>
              {MODELOS.map((m) => <Chip key={m.nombre} label={m.nombre} size="small" variant="outlined" onClick={() => setColumnas(deModelo(m.nombre))} />)}
            </Box>
            <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 1.5, py: 0.5 }}>
              {columnas.map((c, i) => (
                <Box key={c.clave} sx={{ display: 'flex', alignItems: 'center', gap: 0.5, pl: 0.5, pr: 0.5, minHeight: 40 }}>
                  <Checkbox size="small" checked={c.activa} onChange={(e) => cambiarColumna(i, { activa: e.target.checked })}
                    inputProps={{ 'aria-label': `Incluir ${ROTULO[c.clave]}` }} />
                  <TextField variant="standard" size="small" value={c.rotulo} disabled={!c.activa} placeholder={ROTULO[c.clave]}
                    onChange={(e) => cambiarColumna(i, { rotulo: e.target.value })}
                    onBlur={() => { if (!c.rotulo.trim()) cambiarColumna(i, { rotulo: ROTULO[c.clave] }) }}
                    inputProps={{ 'aria-label': `Título de ${ROTULO[c.clave]}`, maxLength: 60 }}
                    sx={{ flex: 1, minWidth: 0, '& .MuiInput-underline:before': { borderBottomColor: 'transparent' } }} />
                  {CON_SIGLAS.has(c.clave) && c.activa && (
                    <Chip label="Siglas" size="small" variant={c.siglas ? 'filled' : 'outlined'} onClick={() => cambiarColumna(i, { siglas: !c.siglas })}
                      icon={c.siglas ? <CheckIcon sx={{ fontSize: '14px !important' }} /> : undefined} aria-pressed={c.siglas}
                      sx={{ height: 22, fontSize: 12, color: c.siglas ? 'text.primary' : 'text.secondary' }} />
                  )}
                  <IconButton size="small" onClick={() => setColumnas(mover(columnas, i, -1))} disabled={i === 0} aria-label={`Subir ${ROTULO[c.clave]}`}>
                    <KeyboardArrowUpIcon fontSize="small" />
                  </IconButton>
                  <IconButton size="small" onClick={() => setColumnas(mover(columnas, i, 1))} disabled={i === columnas.length - 1} aria-label={`Bajar ${ROTULO[c.clave]}`}>
                    <KeyboardArrowDownIcon fontSize="small" />
                  </IconButton>
                </Box>
              ))}
            </Box>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
              {fichas ? 'El rótulo de cada dato se puede cambiar; un dato vacío no sale.'
                : 'El título de cada columna se puede cambiar; una columna que nadie llena no sale.'}
            </Typography>
          </Box>
        )}

        {/* El alcance: lo que se combina (un lugar entero, una institución, una organización, una etiqueta, solo marcados). */}
        <Box sx={dos}>
          <TextField select label="Lugar" value={lugar} onChange={(e) => setLugar(e.target.value)} size="small" helperText="Un departamento o una provincia abarcan todo lo suyo">
            <MenuItem value="">Todos los lugares</MenuItem>
            {lugares.map((l) => (
              <MenuItem key={l.clave} value={l.clave} sx={{ pl: 2 + l.nivel * 2, fontWeight: l.nivel === 0 ? 600 : 400 }}>
                {l.nombre}{lugares.some((o) => o !== l && plano(o.nombre) === plano(l.nombre)) ? ` (${NIVEL[l.nivel]})` : ''} · {l.n}
              </MenuItem>
            ))}
          </TextField>
          <Autocomplete options={instOrdenadas} value={institucion} onChange={(_, v) => setInstitucion(v)} size="small"
            getOptionLabel={(i) => (i.siglas ? `${i.siglas} · ${i.nombre}` : i.nombre)}
            renderInput={(params) => <TextField {...params} label="Institución" helperText="Vacío: todas" />} />
          <Autocomplete freeSolo options={organizaciones} value={organizacion} onInputChange={(_, v) => setOrganizacion(v)} size="small"
            renderInput={(params) => <TextField {...params} label="Organización" helperText="Vacío: todas" />} />
          <TextField select label="Etiquetas" value={etiquetasElegidas} size="small" helperText="Vacío: todas. Solo filtran; no salen en el archivo"
            SelectProps={{ multiple: true, renderValue: (v) => (v as string[]).join(', ') }}
            onChange={(e) => { const v = e.target.value as unknown; setEtiquetasElegidas(typeof v === 'string' ? v.split(',') : (v as string[])) }}>
            {etiquetas.map((e) => (
              <MenuItem key={e.nombre} value={e.nombre} dense>
                <Checkbox size="small" checked={etiquetasElegidas.includes(e.nombre)} sx={{ p: 0.5, mr: 1 }} />
                {e.nombre} · {e.n}
              </MenuItem>
            ))}
          </TextField>
        </Box>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 2 }}>
          <FormControlLabel control={<Checkbox checked={soloFavoritos} onChange={(e) => setSoloFavoritos(e.target.checked)} size="small" />} label="Solo favoritos" />
          <FormControlLabel control={<Checkbox checked={soloDestacados} onChange={(e) => setSoloDestacados(e.target.checked)} size="small" />} label="Solo destacados" />
          {formato !== 'vcf' && !tablaAMedida && <FormControlLabel control={<Checkbox checked={conNotas} onChange={(e) => setConNotas(e.target.checked)} size="small" />} label="Con las notas" />}
        </Box>

        {/* El orden del archivo: como la lista, en uno o dos niveles. */}
        {formato !== 'vcf' && (
          <Box sx={dos}>
            <TextField select label={tablaAMedida && seguido ? 'Ordenar por' : 'Agrupar por'} value={modo} onChange={(e) => setModo(e.target.value as Agrupacion | '')} size="small">
              {AGRUPAR.map((a) => <MenuItem key={a.v} value={a.v}>{a.t}</MenuItem>)}
            </TextField>
            <TextField select label="Luego por" value={modo ? segundo : ''} onChange={(e) => setSegundo(e.target.value as Agrupacion | '')} size="small" disabled={!modo}>
              <MenuItem value="">Nada</MenuItem>
              {AGRUPAR.filter((a) => a.v && a.v !== modo).map((a) => <MenuItem key={a.v} value={a.v}>{a.t}</MenuItem>)}
            </TextField>
          </Box>
        )}
        {conTexto && (conTitulos || conSiglas) && (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 2, rowGap: 1 }}>
            {conTitulos && porEntidad && (
              <TextField select label="Títulos de grupo" value={formaTitulo} onChange={(e) => setFormaTitulo(e.target.value as FormaTitulo)} size="small" sx={{ minWidth: 200 }}>
                {FORMAS_TITULO.map((f) => <MenuItem key={f.v} value={f.v}>{f.t}</MenuItem>)}
              </TextField>
            )}
            {conTitulos && <FormControlLabel control={<Checkbox checked={conteoTitulos} onChange={(e) => setConteoTitulos(e.target.checked)} size="small" />} label="Cuántos en cada título" />}
            {conSiglas && <FormControlLabel control={<Checkbox checked={abreviaturas} onChange={(e) => setAbreviaturas(e.target.checked)} size="small" />} label="Abreviaturas al pie" />}
          </Box>
        )}
        {conTexto && (
          <TextField label="Nota al final" value={nota} onChange={(e) => setNota(e.target.value)} size="small" multiline minRows={1} maxRows={5}
            inputProps={{ maxLength: 1500 }} placeholder="Nota: las siglas son referenciales…" helperText={`Opcional; sale tal como se escribe, al pie ${esCuadro ? 'del cuadro' : 'del archivo'}`} />
        )}
        <Typography variant="body2" color="text.secondary">
          {lista.length === 0 ? 'Nadie coincide con lo elegido.'
            : `${lista.length} contacto${lista.length === 1 ? '' : 's'}${modo ? ` en ${grupos.length} grupo${grupos.length === 1 ? '' : 's'}` : ', de la A a la Z'} → ${nombreArchivo}`}
        </Typography>
      </DialogContent>
      <DialogActions>
        <Button onClick={alCerrar}>Cancelar</Button>
        {formato === 'png' && (
          <Button onClick={() => void copiar()} disabled={copiando || bajando || lista.length === 0}>{copiando ? 'Copiando…' : 'Copiar imagen'}</Button>
        )}
        <Button variant="contained" disableElevation onClick={() => void bajar()} disabled={bajando || lista.length === 0}>{bajando ? 'Descargando…' : 'Descargar'}</Button>
      </DialogActions>
    </Dialog>
  )
}
