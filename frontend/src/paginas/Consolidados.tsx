/**
 * CONSOLIDADOS (2026-11-08; `/consolidados`, `GET/POST /api/consolidados/*`, servicios/consolidados.py). Edison: «generación
 * automática de consolidados… un motor universal de consolidación»; el mismo día, el rediseño: «más agradables, intuitivos,
 * interactivos y fáciles de manejar… elegantes y modernos».
 *
 * Cuatro vistas: CONSOLIDADOS (buscar y abrir de un clic: los guardados primero, luego los predefinidos por tema, cada uno con
 * una línea), el GENERADOR (cinco pasos a la izquierda y el resultado en vivo a la derecha: se recalcula solo al cambiar algo;
 * se guarda con nombre y se comparte por la URL), el EXPEDIENTE de un asunto (un buscador grande, la línea de tiempo y cada
 * fuente plegable) y las SUGERENCIAS (lo que los datos ya permiten, sin modelo alguno). Las fuentes las aportan los módulos
 * por su capacidad; Qillqa no calcula nada que no esté registrado y marca lo que falta.
 *
 * Los LABORATORIOS (2026-11-12, Edison: «la caja "Proyectos de inversión" debe ser una entrada… dentro, un laboratorio que
 * genera consolidados únicos por documento»): Proyectos de inversión y Proyectos de ley son una entrada cada uno, que abre
 * su laboratorio (`vista=laboratorio&tema=`): sus plantillas y los consolidados de sus documentos. El Generador con `&d=<id>`
 * edita el consolidado de un documento: «Guardar» lo cambia (con su versión) y la tabla del documento se pone al día.
 *
 * Fase 3 del plan de los filtros (2026-11-10): el TÍTULO sigue a la fuente mientras no se escriba a mano (al cambiar de
 * fuente, el nombre de la plantilla o del guardado anterior ya no la describe); «GUARDAR» actualiza el guardado abierto
 * (`&g=<id>` en la URL) si es de quien lo abre, y «Guardar como nuevo» crea otro; tocar un grupo filtra por esa faceta.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import FormControlLabel from '@mui/material/FormControlLabel'
import IconButton from '@mui/material/IconButton'
import InputAdornment from '@mui/material/InputAdornment'
import LinearProgress from '@mui/material/LinearProgress'
import Switch from '@mui/material/Switch'
import TextField from '@mui/material/TextField'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import AddIcon from '@mui/icons-material/Add'
import AccountTreeOutlinedIcon from '@mui/icons-material/AccountTreeOutlined'
import BarChartOutlinedIcon from '@mui/icons-material/BarChartOutlined'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import FolderSpecialOutlinedIcon from '@mui/icons-material/FolderSpecialOutlined'
import LightbulbOutlinedIcon from '@mui/icons-material/LightbulbOutlined'
import LinkIcon from '@mui/icons-material/Link'
import SaveAsOutlinedIcon from '@mui/icons-material/SaveAsOutlined'
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined'
import SearchIcon from '@mui/icons-material/Search'
import TableChartOutlinedIcon from '@mui/icons-material/TableChartOutlined'
import TuneIcon from '@mui/icons-material/Tune'
import Marco from '../componentes/Marco'
import { api } from '../api'
import { PALETA } from '../paleta'
import { confirmar } from '../componentes/Dialogos'
import { copiarTexto } from '../pegar'
import Generador from '../componentes/consolidados/Generador'
import Resultado from '../componentes/consolidados/Resultado'
import Expediente from '../componentes/consolidados/Expediente'
import Laboratorio from '../componentes/consolidados/Laboratorio'
import ScienceOutlinedIcon from '@mui/icons-material/ScienceOutlined'
import { BotonRecoger, Desplazable, FICHA, FranjaTitulo, PestanaPanel, VacioFicha, usePanelRecogido } from '@qillqa/tiqsi'
import { EncabezadoGrupo, FichaConsolidado, FilaConsolidado, ICONO_CASO, RESUMEN, RejillaFichas, TarjetaGrupo, TituloSeccion, breve } from '../componentes/consolidados/piezas'
import { CASOS, TEMAS_LABORATORIO, asuntoDe, completar, configuracionAUrl, configuracionDeUrl, configuracionVacia, type Configuracion, type Ejecucion, type Fuente,
  type Guardado, type Predefinido, type RespuestaVinculado, type Sugerencia, type Vinculado } from '../consolidados'

type Vista = 'predefinidos' | 'generador' | 'expediente' | 'sugerencias' | 'laboratorio'
interface Fuentes { fuentes: Fuente[]; asuntos: Record<string, string>; operadores: string[]; etiqueta_operador: Record<string, string>; granularidades: string[] }

const plano = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
/** Una configuración en texto con las claves ordenadas y sin lo vacío: dos iguales dan el mismo texto (¿hay cambios sin guardar?). */
function canonico(v: unknown): string {
  const orden = (x: unknown): unknown => Array.isArray(x) ? x.map(orden)
    : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort()
      .filter((k) => { const y = (x as Record<string, unknown>)[k]; return y !== undefined && y !== null && y !== false && !(Array.isArray(y) && !y.length) && !(typeof y === 'object' && !Array.isArray(y) && !Object.keys(y as object).length) })
      .map((k) => [k, orden((x as Record<string, unknown>)[k])])) : x
  return JSON.stringify(orden(v))
}

export default function Consolidados() {
  const [consulta, setConsulta] = useSearchParams()
  const vista = (consulta.get('vista') as Vista) || (consulta.get('expediente') ? 'expediente' : consulta.get('c') || consulta.get('d') ? 'generador' : 'predefinidos')
  const [info, setInfo] = useState<Fuentes | null>(null)
  const [predefinidos, setPredefinidos] = useState<Predefinido[]>([])
  const [guardados, setGuardados] = useState<Guardado[]>([])
  const [sugerencias, setSugerencias] = useState<{ sugerencias: Sugerencia[]; contexto: string } | null>(null)
  const [config, setConfig] = useState<Configuracion | null>(null)
  const [consultaInicial] = useState(() => new URLSearchParams(location.search))
  const [titulo, setTitulo] = useState(consultaInicial.get('n') ?? '')
  // ¿El título lo escribió la persona? Si no (vacío, o el de una plantilla o guardado), al cambiar de fuente se deja el de ella.
  const [tituloAMano, setTituloAMano] = useState(false)
  const [ej, setEj] = useState<Ejecucion | null>(null)
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState<{ texto: string; error?: boolean } | null>(null)
  // Lo que contiene el consolidado abierto (su predefinido o su guardado): va bajo el título de su PDF (2026-11-18).
  const [descripcion, setDescripcion] = useState('')
  const [guardar, setGuardar] = useState<{ nombre: string; descripcion: string; compartido: boolean; id?: number } | null>(null)
  const [q, setQ] = useState('')
  // El consolidado de un documento abierto en el Generador (`&d=<id>`): su versión manda al guardar.
  const [vinc, setVinc] = useState<Vinculado | null>(null)
  const [vinculados, setVinculados] = useState<Vinculado[]>([])
  const avisar = useCallback((texto: string, err?: boolean) => setAviso({ texto, error: err }), [])
  const puedeEscribir = localStorage.getItem('qillqa_rol') !== 'invitado'

  const cargarGuardados = useCallback(() => api<{ guardados: Guardado[] }>('/api/consolidados/guardados').then((r) => setGuardados(r.guardados)).catch(() => undefined), [])
  useEffect(() => {
    api<Fuentes>('/api/consolidados/fuentes').then(setInfo).catch((e) => setError(e instanceof Error ? e.message : 'No se pudieron leer las fuentes.'))
    api<{ predefinidos: Predefinido[] }>('/api/consolidados/predefinidos').then((r) => setPredefinidos(r.predefinidos)).catch(() => undefined)
    void cargarGuardados()
    api<{ consolidados: Vinculado[] }>('/api/consolidados/documentos').then((r) => setVinculados(r.consolidados)).catch(() => undefined)
  }, [cargarGuardados])
  useEffect(() => {
    if (vista === 'sugerencias' && !sugerencias) api<{ sugerencias: Sugerencia[]; contexto: string }>('/api/consolidados/sugerencias').then(setSugerencias).catch((e) => setError(e instanceof Error ? e.message : 'No se pudo.'))
  }, [vista, sugerencias])
  useEffect(() => { if (!aviso || aviso.error) return; const t = setTimeout(() => setAviso(null), 4000); return () => clearTimeout(t) }, [aviso])

  const ir = useCallback((v: Vista, extra?: Record<string, string | null>) => setConsulta((p) => {
    p.set('vista', v)
    for (const [k, val] of Object.entries(extra ?? {})) { if (val) p.set(k, val); else p.delete(k) }
    return p
  }), [setConsulta])

  // La ejecución: la respuesta de una petición vieja no pisa a la nueva (la vista en vivo pide varias seguidas).
  const turno = useRef(0)
  const ejecutar = useCallback(async (c: Configuracion) => {
    const mio = ++turno.current
    setCargando(true)
    setError('')
    try {
      const r = await api<Ejecucion>('/api/consolidados/ejecutar', { method: 'POST', body: JSON.stringify(c) })
      if (mio === turno.current) setEj(r)
    } catch (e) {
      if (mio === turno.current) setError(e instanceof Error ? e.message : 'No se pudo ejecutar el consolidado.')
    } finally {
      if (mio === turno.current) setCargando(false)
    }
  }, [])

  // La configuración de la URL (compartida o un predefinido), una vez que se conocen las fuentes.
  const enUrl = consulta.get('c')
  const enD = consulta.get('d')
  useEffect(() => {
    if (!info || config) return
    if (enD) {
      api<RespuestaVinculado>(`/api/consolidados/documentos/${enD}`).then((r) => {
        const fuente = info.fuentes.find((f) => f.clave === r.consolidado.configuracion.fuente)
        setVinc(r.consolidado)
        setConfig({ ...completar(r.consolidado.configuracion, fuente), excluidos: r.consolidado.excluidos })
        setTitulo(r.consolidado.nombre)
      }).catch((e) => { setError(e instanceof Error ? e.message : 'Ese consolidado ya no está vinculado a un documento.'); setConfig(configuracionVacia(undefined)) })
      return
    }
    const parcial = configuracionDeUrl(enUrl)
    const fuente = parcial ? info.fuentes.find((f) => f.clave === parcial.fuente) : undefined
    setConfig(parcial && fuente ? completar(parcial, fuente) : configuracionVacia(undefined))
  }, [info, config, enUrl, enD])

  // La vista en vivo: medio segundo después del último cambio, se recalcula (y no se repite lo ya calculado).
  const clave = config?.fuente ? JSON.stringify(config) : ''
  const ultima = useRef('')
  useEffect(() => {
    if (!clave || vista !== 'generador' || clave === ultima.current) return
    const t = setTimeout(() => { ultima.current = clave; void ejecutar(JSON.parse(clave) as Configuracion) }, 450)
    return () => clearTimeout(t)
  }, [clave, vista, ejecutar])

  // `guardado`: el id del guardado que se abre (con él, «Guardar» lo actualiza); una plantilla o una sugerencia no lo tienen.
  const usar = (parcial: Partial<Configuracion> & { fuente: string }, nombre: string, guardado?: number, descripcion = '') => {
    const fuente = info?.fuentes.find((f) => f.clave === parcial.fuente)
    if (!fuente) return avisar(`La fuente «${parcial.fuente}» no está montada en este Qillqa.`, true)
    const c = completar(parcial, fuente)
    setConfig(c)
    setTitulo(nombre)
    setTituloAMano(false)
    setDescripcion(descripcion)
    setEj(null)
    setVinc(null)
    ir('generador', { c: configuracionAUrl(c), n: nombre, g: guardado ? String(guardado) : null, d: null, expediente: null })
  }
  const abrirVinculado = (v: Vinculado) => {
    const fuente = info?.fuentes.find((f) => f.clave === v.configuracion.fuente)
    if (!fuente) return avisar(`La fuente «${v.configuracion.fuente}» no está montada en este Qillqa.`, true)
    const c = { ...completar(v.configuracion, fuente), excluidos: v.excluidos }
    setConfig(c)
    setTitulo(v.nombre)
    setTituloAMano(false)
    setVinc(v)
    setEj(null)
    ir('generador', { c: null, n: null, g: null, d: String(v.id), expediente: null })
  }
  const [guardandoVinc, setGuardandoVinc] = useState(false)
  const guardarVinculado = async () => {
    if (!vinc || !config || guardandoVinc) return
    setGuardandoVinc(true)
    try {
      const r = await api<RespuestaVinculado>(`/api/consolidados/documentos/${vinc.id}`, { method: 'PUT',
        body: JSON.stringify({ nombre: titulo.trim(), configuracion: config, version_base: vinc.version }) })
      setVinc(r.consolidado)
      avisar(`«${r.consolidado.nombre}» guardado (versión ${r.consolidado.version}). ${r.documento?.mensaje ?? ''}`.trim())
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'No se pudo guardar.', true)
    } finally {
      setGuardandoVinc(false)
    }
  }
  const nuevo = () => { setConfig(configuracionVacia(undefined)); setTitulo(''); setTituloAMano(false); setEj(null); setVinc(null); ir('generador', { c: null, n: null, g: null, d: null, expediente: null }) }
  const cambiarConfig = (c: Configuracion) => {
    // Otra fuente: el título heredado ya no la describe; se deja el de la fuente (el que se ve en gris) hasta que se escriba uno.
    const otraFuente = Boolean(config && c.fuente !== config.fuente)
    if (otraFuente && !tituloAMano) setTitulo('')
    setConfig(c)
    // El de un documento no viaja en la URL (`&d=` basta); un cambio sin guardar se ve en «Guardar».
    if (!vinc) setConsulta((p) => { p.set('c', configuracionAUrl(c)); if (otraFuente && !tituloAMano) p.delete('n'); return p }, { replace: true })
  }
  const filtrarPorGrupo = (campo: string, valor: string) => {
    if (!config) return
    // Si el campo está en el panel de filtros, se elige ahí (y se quita de un toque); si no, una condición fija.
    const faceta = ej?.resultado.facetas?.find((f) => f.clave === campo && f.tipo === 'categoria')
    if (faceta) return cambiarConfig({ ...config, facetas: { ...(config.facetas ?? {}), [campo]: { valores: [valor === '(sin dato)' ? '' : valor] } } })
    cambiarConfig({ ...config, filtros: [...config.filtros, valor === '(sin dato)' ? { campo, op: 'vacio' } : { campo, op: 'igual', valor }] })
  }
  // El guardado abierto (`&g=`): «Guardar» lo actualiza si quien lo abre puede cambiarlo.
  const abiertoG = guardados.find((g) => String(g.id) === consulta.get('g')) ?? null
  const actualizable = Boolean(abiertoG?.puede_cambiar)
  const sinGuardar = Boolean(abiertoG && config && (canonico(config) !== canonico(completar(abiertoG.configuracion, info?.fuentes.find((f) => f.clave === abiertoG.configuracion.fuente))) || (titulo.trim() && titulo.trim() !== abiertoG.nombre)))
  const enviarGuardado = async (datos: { nombre: string; descripcion: string; compartido: boolean }, id?: number) => {
    if (!config) return
    const cuerpo = { nombre: datos.nombre.trim(), descripcion: datos.descripcion.trim(), configuracion: config, compartido: datos.compartido, predefinido: '' }
    try {
      const g = id
        ? await api<Guardado>(`/api/consolidados/guardados/${id}`, { method: 'PUT', body: JSON.stringify(cuerpo) })
        : await api<Guardado>('/api/consolidados/guardados', { method: 'POST', body: JSON.stringify(cuerpo) })
      setGuardar(null)
      setTitulo(cuerpo.nombre)
      setTituloAMano(false)
      setConsulta((p) => { p.set('g', String(g.id)); p.set('n', cuerpo.nombre); return p }, { replace: true })
      avisar(id ? `«${cuerpo.nombre}» actualizado.` : `«${cuerpo.nombre}» guardado.`)
      void cargarGuardados()
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'No se pudo guardar.', true)
    }
  }
  const guardarAhora = () => guardar && enviarGuardado(guardar, guardar.id)
  const actualizarAbierto = () => abiertoG && enviarGuardado({ nombre: titulo.trim() || abiertoG.nombre, descripcion: abiertoG.descripcion, compartido: abiertoG.compartido }, abiertoG.id)
  const quitarGuardado = async (g: Guardado) => {
    if (!(await confirmar(`¿Quitar «${g.nombre}» de los guardados?`, { peligro: true, aceptar: 'Quitar' }))) return
    try {
      await api(`/api/consolidados/guardados/${g.id}`, { method: 'DELETE' })
      void cargarGuardados()
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'No se pudo quitar.', true)
    }
  }

  const asunto = asuntoDe(consulta.get('expediente'))
  const nombreFuente = (k: string) => info?.fuentes.find((f) => f.clave === k)?.nombre ?? k
  const coincide = (...textos: (string | undefined)[]) => !q.trim() || plano(textos.filter(Boolean).join(' ')).includes(plano(q.trim()))
  const guardadosVisibles = guardados.filter((g) => coincide(g.nombre, g.descripcion, nombreFuente(g.configuracion.fuente)))
  const porCaso = useMemo(() => {
    const m = new Map<string, Predefinido[]>()
    for (const p of predefinidos) {
      if (!coincide(p.nombre, RESUMEN[p.clave], p.descripcion, CASOS[String(p.caso)])) continue
      m.set(String(p.caso), [...(m.get(String(p.caso)) ?? []), p])
    }
    return [...m.entries()].sort(([a], [b]) => Number(a) - Number(b))
  }, [predefinidos, q]) // eslint-disable-line react-hooks/exhaustive-deps
  const fuenteActual = info?.fuentes.find((f) => f.clave === config?.fuente)
  // Los temas que son UNA ENTRADA a su laboratorio (2026-11-12, Edison: la caja «Proyectos de inversión» es una entrada, no tres
  // listas; los cuadros siguen independientes, cada uno en su lugar): cuántos consolidados tiene y cuántos de documentos.
  const esLaboratorio = (caso: string) => (TEMAS_LABORATORIO as readonly string[]).includes(caso)
  const documentosDe = (caso: string) => vinculados.filter((v) => v.tema === caso).length
  const temaLab = consulta.get('tema') ?? '1'
  // Se recoge (2026-12-11, Edison: «ocultar y mostrar secciones» en todos los módulos). Solo en el escritorio (lg).
  const [generadorOculto, alternarGenerador] = usePanelRecogido('consolidados_generador')
  const sinGuardarVinc = Boolean(vinc && config && (canonico({ ...config, excluidos: undefined }) !== canonico(completar(vinc.configuracion, fuenteActual)) || canonico(config.excluidos ?? []) !== canonico(vinc.excluidos) || (titulo.trim() && titulo.trim() !== vinc.nombre)))

  const opciones = [
    { clave: 'predefinidos', etiqueta: 'Consolidados', icono: <FolderSpecialOutlinedIcon fontSize="small" />, activa: vista === 'predefinidos', alPulsar: () => ir('predefinidos') },
    { clave: 'generador', etiqueta: 'Generador', icono: <TuneIcon fontSize="small" />, activa: vista === 'generador', alPulsar: () => ir('generador') },
    { clave: 'expediente', etiqueta: 'Expediente', icono: <TableChartOutlinedIcon fontSize="small" />, activa: vista === 'expediente', alPulsar: () => ir('expediente') },
    { clave: 'sugerencias', etiqueta: 'Sugerencias', icono: <LightbulbOutlinedIcon fontSize="small" />, activa: vista === 'sugerencias', alPulsar: () => ir('sugerencias') },
    ...(vista === 'laboratorio' ? [{ clave: 'laboratorio', etiqueta: 'Laboratorio', icono: <ScienceOutlinedIcon fontSize="small" />, activa: true, alPulsar: () => undefined }] : []),
  ]

  return (
    <Marco modulo="inicio" titulo="Consolidados" opciones={opciones}>
      <Box sx={{ px: { xs: 2, md: 3 }, py: { xs: 2, md: 3 }, display: 'flex', flexDirection: 'column', gap: 2.5, maxWidth: 1360, mx: 'auto', width: '100%', boxSizing: 'border-box' }}>
        {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}
        {aviso && <Alert severity={aviso.error ? 'error' : 'success'} onClose={() => setAviso(null)}>{aviso.texto}</Alert>}
        {!info && !error && <LinearProgress />}

        {vista === 'predefinidos' && info && (
          <>
            {/* LA FRANJA: cuántos consolidados hay y de qué; a la derecha, el buscador y la acción principal. */}
            <FranjaTitulo titulo="Consolidados" vacio="Aún no hay consolidados: arme el primero con «Nuevo»."
              contexto={[
                { n: predefinidos.length, texto: 'predefinidos', uno: 'predefinido' },
                { n: guardados.length, texto: 'guardados', uno: 'guardado' },
                { n: vinculados.length, texto: 'de documentos', uno: 'de un documento' },
                { n: new Set(predefinidos.map((p) => String(p.caso))).size, texto: 'temas', uno: 'tema' },
              ]}>
              <TextField size="small" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar un consolidado" type="search"
                inputProps={{ 'aria-label': 'Buscar un consolidado' }} sx={{ flex: '1 1 160px', width: { md: 280 }, minWidth: 0 }}
                InputProps={{ sx: { bgcolor: PALETA.fondo, borderRadius: '22px', height: 44, '& fieldset': { borderColor: 'transparent' } }, startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> }} />
              <Button variant="contained" disableElevation startIcon={<AddIcon />} onClick={nuevo} sx={{ flexShrink: 0, borderRadius: '22px', height: 44, px: 2.5 }}>Nuevo</Button>
            </FranjaTitulo>
            {/* EL ÍNDICE, en fichas: cada consolidado con el ícono de su tema, su nombre y una línea de qué cuenta. */}
            {guardadosVisibles.length > 0 && (
              <Box component="section" aria-label="Guardados" sx={{ display: 'grid', gap: 1.25 }}>
                <TituloSeccion titulo="Guardados" cuenta={guardadosVisibles.length} />
                <RejillaFichas>
                  {guardadosVisibles.map((g, i) => (
                    <FichaConsolidado key={g.id} orden={i} icono={ICONO_CASO.guardados} titulo={g.nombre} linea={g.descripcion ? breve(g.descripcion) : undefined} detalle={g.descripcion}
                      meta={[nombreFuente(g.configuracion.fuente), g.compartido ? '' : 'solo yo'].filter(Boolean).join(' · ')} alAbrir={() => usar(g.configuracion, g.nombre, g.id, g.descripcion)}
                      extra={puedeEscribir ? <Tooltip title="Quitar de los guardados"><IconButton size="small" onClick={() => void quitarGuardado(g)} aria-label={`Quitar ${g.nombre}`}><DeleteOutlineIcon fontSize="small" /></IconButton></Tooltip> : undefined} />
                  ))}
                </RejillaFichas>
              </Box>
            )}
            {/* Los predefinidos, tema por tema: cada sección con su título y su cuenta, y dentro su rejilla de fichas. Proyectos de
                inversión y Proyectos de ley son una entrada a su laboratorio (sin cuenta en el título, como siempre). */}
            {porCaso.map(([caso, lista]) => (
              <Box key={caso} component="section" aria-label={CASOS[caso] ?? 'Otros'} sx={{ display: 'grid', gap: 1.25 }}>
                <TituloSeccion titulo={CASOS[caso] ?? 'Otros'} cuenta={esLaboratorio(caso) ? undefined : lista.length} />
                <RejillaFichas>
                  {esLaboratorio(caso) ? (
                    <FichaConsolidado orden={0} icono={<ScienceOutlinedIcon />} titulo="Laboratorio"
                      linea={`${lista.length} consolidado${lista.length === 1 ? '' : 's'} · ${documentosDe(caso)} de documentos`}
                      detalle={`Sus consolidados (${lista.map((p) => p.nombre).join('; ')}) y uno propio por cada documento que usa una tabla vinculada.`}
                      alAbrir={() => ir('laboratorio', { tema: caso })} />
                  ) : lista.map((p, i) => (
                    <FichaConsolidado key={p.clave} orden={i} icono={ICONO_CASO[caso]} titulo={p.nombre} linea={RESUMEN[p.clave] ?? breve(p.descripcion)} detalle={p.descripcion}
                      deshabilitado={!p.disponible} alAbrir={() => usar(p.configuracion, p.nombre, undefined, p.descripcion)} />
                  ))}
                </RejillaFichas>
              </Box>
            ))}
            {!guardadosVisibles.length && !porCaso.length && (
              <Box sx={{ ...FICHA }}>
                <VacioFicha icono={<SearchIcon />} titulo={q.trim() ? `Ningún consolidado con «${q}»` : 'Aún no hay consolidados'}
                  accion={<Button startIcon={<AddIcon />} onClick={nuevo}>Armar uno nuevo</Button>} />
              </Box>
            )}
          </>
        )}

        {vista === 'generador' && info && config && (
          <Box sx={{ display: 'grid', gap: { xs: 2.5, lg: 3 }, gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: generadorOculto ? 'minmax(0, 1fr)' : '400px minmax(0, 1fr)' }, alignItems: 'start' }}>
            <Desplazable sx={{ ...(generadorOculto ? { display: { lg: 'none' } } : {}), position: { xs: 'relative', lg: 'sticky' }, top: { lg: 16 }, maxHeight: { lg: 'calc(100vh - 140px)' }, minHeight: { xs: 'auto', lg: 0 }, borderRadius: { xs: '20px', sm: '24px' }, overflow: 'hidden' }}>
              <Generador fuentes={info.fuentes} config={config} etiquetaOperador={info.etiqueta_operador} granularidades={info.granularidades} alCambiar={cambiarConfig}
                ej={ej} plantillas={predefinidos} alUsarPlantilla={(p) => usar(p.configuracion, p.nombre, undefined, p.descripcion)} />
            </Desplazable>
            <Box sx={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
              {/* LA FRANJA del consolidado: su nombre (se escribe ahí mismo), de qué fuente sale y, a la derecha, guardar y compartir.
                  El generador no tiene encabezado propio: el botón que lo recoge y la pestaña que lo devuelve van delante. */}
              <Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-start' }}>
                {generadorOculto
                  ? <PestanaPanel flotante={false} lado="izquierda" alPulsar={alternarGenerador} rotulo="Mostrar el generador" sx={{ display: { xs: 'none', lg: 'inline-flex' }, flexShrink: 0, mt: 2.5 }} />
                  : <BotonRecoger lado="izquierda" alPulsar={alternarGenerador} rotulo="Ocultar el generador" sx={{ display: { xs: 'none', lg: 'inline-flex' }, flexShrink: 0, mt: 2.5 }} />}
                <FranjaTitulo sx={{ flex: 1 }} rotulo={vinc ? 'Consolidado de un documento' : abiertoG ? 'Consolidado guardado' : 'Consolidado'}
                  titulo={(
                    <TextField variant="standard" multiline value={titulo} sx={{ width: 2000, maxWidth: '100%' }} placeholder={fuenteActual?.nombre ?? 'Consolidado sin nombre'}
                      onChange={(e) => { const v = e.target.value.replace(/\s*\n\s*/g, ' '); setTitulo(v); setTituloAMano(Boolean(v.trim())) }}
                      onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault() }}
                      inputProps={{ 'aria-label': 'Nombre del consolidado' }}
                      InputProps={{ disableUnderline: true, sx: { p: 0, fontSize: { xs: 20, sm: 24, xl: 28 }, fontWeight: 600, lineHeight: 1.2, letterSpacing: '-0.025em' } }} />
                  )}
                  contexto={vinc
                    ? <>Tabla de un documento{vinc.documento_numero ? ` (${vinc.documento_numero})` : ''} · versión {vinc.version}: lo que guarde aquí llega a su tabla.</>
                    : fuenteActual ? breve(fuenteActual.descripcion) : 'Elija una fuente para empezar.'}>
                  {fuenteActual && (
                    <Box sx={{ display: 'flex', gap: 0.5, flexShrink: 0, alignItems: 'center' }}>
                      {/* Con un guardado propio abierto, «Guardar» lo actualiza y el icono guarda otro; si no, «Guardar» pide el nombre. */}
                      {puedeEscribir && vinc ? (
                        <Button size="small" variant={sinGuardarVinc ? 'contained' : 'outlined'} startIcon={<SaveOutlinedIcon />} onClick={() => void guardarVinculado()}
                          disabled={!sinGuardarVinc || vinc.congelado || guardandoVinc}>{vinc.congelado ? 'Firmado' : guardandoVinc ? 'Guardando…' : sinGuardarVinc ? 'Guardar' : 'Guardado'}</Button>
                      ) : puedeEscribir && (actualizable ? (
                        <>
                          <Button size="small" variant={sinGuardar ? 'contained' : 'outlined'} startIcon={<SaveOutlinedIcon />} onClick={() => void actualizarAbierto()} disabled={!sinGuardar}>
                            {sinGuardar ? 'Guardar' : 'Guardado'}
                          </Button>
                          <Tooltip title="Guardar como un consolidado nuevo">
                            <IconButton size="small" aria-label="Guardar como un consolidado nuevo" onClick={() => setGuardar({ nombre: `${titulo || abiertoG?.nombre || fuenteActual.nombre} (copia)`, descripcion: abiertoG?.descripcion ?? '', compartido: abiertoG?.compartido ?? true })}>
                              <SaveAsOutlinedIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        </>
                      ) : (
                        <Button size="small" variant="outlined" startIcon={<SaveOutlinedIcon />} onClick={() => setGuardar({ nombre: titulo || fuenteActual.nombre, descripcion: '', compartido: true })}>Guardar</Button>
                      ))}
                      <Tooltip title="Copiar el enlace de este consolidado tal como está armado">
                        <IconButton size="small" aria-label="Copiar el enlace" onClick={() => void copiarTexto(`${location.origin}/consolidados?vista=generador&c=${configuracionAUrl(config)}`).then(() => avisar('Enlace copiado.'))}><LinkIcon fontSize="small" /></IconButton>
                      </Tooltip>
                    </Box>
                  )}
                </FranjaTitulo>
              </Box>
              {fuenteActual
                ? <Resultado ej={ej} cargando={cargando} alAvisar={avisar} titulo={titulo || undefined} descripcion={descripcion || undefined} alFiltrarPorGrupo={filtrarPorGrupo}
                    config={config} alCambiarConfig={cambiarConfig} alRepetir={() => { if (config?.fuente) void ejecutar(config) }} />
                : (
                  <Box sx={{ ...FICHA }}>
                    <VacioFicha icono={<TableChartOutlinedIcon />} titulo="Elija una fuente para empezar" texto="La tabla aparece aquí y se actualiza sola con cada cambio." />
                  </Box>
                )}
            </Box>
          </Box>
        )}

        {vista === 'laboratorio' && info && (
          <Laboratorio tema={temaLab} plantillas={predefinidos.filter((p) => String(p.caso) === temaLab)} alAvisar={avisar}
            alUsarPlantilla={(p) => usar(p.configuracion, p.nombre)} alAbrirVinculado={abrirVinculado} />
        )}

        {vista === 'expediente' && info && (
          <Expediente asuntos={info.asuntos} campo={asunto?.campo ?? consulta.get('asunto') ?? ''} valor={asunto?.valor ?? ''}
            alCambiar={(campo, valor) => ir('expediente', { expediente: `${campo}:${valor}`, asunto: null })} alAvisar={avisar} />
        )}

        {vista === 'sugerencias' && (
          <>
            <Box sx={{ display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap' }}>
              <Typography variant="body2" color="text.secondary" sx={{ flex: '1 1 260px' }}
                title="Por cada fuente: las dimensiones con dos a treinta valores, los montos sumables y los cruces por identificador. El contexto lleva solo estructura y conteos, ningún dato.">
                Lo que los datos ya permiten, calculado por el sistema, sin inteligencia artificial.
              </Typography>
              {sugerencias && <Button size="small" variant="outlined" startIcon={<ContentCopyIcon fontSize="small" />} onClick={() => void copiarTexto(sugerencias.contexto).then(() => avisar('Contexto copiado: péguelo en su IA y pídale consolidados.'))}>Copiar contexto para la IA</Button>}
            </Box>
            {!sugerencias && <LinearProgress />}
            {sugerencias && (
              <Box sx={{ columnCount: { xs: 1, md: 2 }, columnGap: 2 }}>
                {[{ titulo: 'Expedientes', icono: <AccountTreeOutlinedIcon fontSize="small" />, lista: sugerencias.sugerencias.filter((s) => s.configuracion.expediente) },
                  { titulo: 'Cuadros por dimensión', icono: <BarChartOutlinedIcon fontSize="small" />, lista: sugerencias.sugerencias.filter((s) => !s.configuracion.expediente) }]
                  .filter((g) => g.lista.length).map((g) => (
                    <TarjetaGrupo key={g.titulo}>
                      <EncabezadoGrupo icono={g.icono} titulo={g.titulo} cuenta={g.lista.length} />
                      {g.lista.map((s, i) => (
                        <FilaConsolidado key={i} titulo={s.titulo} linea={breve(s.motivo)} detalle={s.motivo}
                          alAbrir={() => (s.configuracion.expediente ? ir('expediente', { expediente: null, asunto: s.configuracion.expediente }) : usar(s.configuracion as Partial<Configuracion> & { fuente: string }, s.titulo))} />
                      ))}
                    </TarjetaGrupo>
                  ))}
              </Box>
            )}
          </>
        )}
      </Box>

      <Dialog open={Boolean(guardar)} onClose={() => setGuardar(null)} fullWidth maxWidth="sm">
        <DialogTitle>Guardar el consolidado</DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, pt: '8px !important' }}>
          <TextField autoFocus label="Nombre" value={guardar?.nombre ?? ''} onChange={(e) => setGuardar((g) => g && { ...g, nombre: e.target.value })} />
          <TextField label="Descripción (una frase)" value={guardar?.descripcion ?? ''} inputProps={{ maxLength: 160 }} onChange={(e) => setGuardar((g) => g && { ...g, descripcion: e.target.value })} />
          <FormControlLabel control={<Switch checked={guardar?.compartido ?? true} onChange={(e) => setGuardar((g) => g && { ...g, compartido: e.target.checked })} />} label="Compartido con todo el despacho" />
          <Typography variant="caption" color="text.secondary">Se guarda la configuración, no los datos: cada vez que se abre se calcula de nuevo.</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setGuardar(null)}>Cancelar</Button>
          <Button variant="contained" disabled={!guardar?.nombre.trim()} onClick={() => void guardarAhora()}>Guardar</Button>
        </DialogActions>
      </Dialog>
    </Marco>
  )
}
