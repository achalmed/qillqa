/**
 * EL RESULTADO de un consolidado (2026-11-08): los indicadores con sus faltantes, la tabla (con enlace a cada registro y su
 * procedencia), los grupos como gráfico y tabla, el cruce y el informe. Toda tabla lleva el `MenuTabla` de Tiqsi (copiar con
 * columnas, Markdown, CSV, Excel) y el PDF lo arma el anfitrión con lo que se ve (`POST /api/consolidados/pdf`); los
 * gráficos se copian o descargan como imagen. Nada se recalcula aquí: lo que se exporta es lo que la tabla muestra.
 *
 * Los CUI priorizados (2026-11-08, el predefinido `cui_priorizados`): el semáforo de viabilidad va como un punto de color con
 * su motivo debajo, en una línea tenue; cada bloque (la región, «Otras regiones de interés») abre con una fila de título; y
 * cada CUI lleva «Oficio», que abre los modelos de oficio de la Mesa de Partes (`OficioCui`). En la exportación, las
 * columnas van tal cual (el motivo y el bloque, como columnas).
 *
 * Agregar y ordenar a mano (2026-11-10, un asesor): sobre la tabla, «Agregar un CUI» (`Agregar`, si la fuente sabe
 * agregar) suma el registro aunque los filtros lo dejen fuera y el motor lo pone en su puesto de prioridad; «Ordenar»
 * cambia la columna de acciones por flechas para subir y bajar filas. Lo agregado y el orden viajan en la configuración
 * (`agregados`, `orden_manual`) y se guardan con el consolidado; la tabla se reordena al instante (`enOrden`) mientras el
 * motor recalcula. Lo agregado a mano lleva su «quitar».
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import LinearProgress from '@mui/material/LinearProgress'
import Link from '@mui/material/Link'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import Tabs from '@mui/material/Tabs'
import Tab from '@mui/material/Tab'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import IconButton from '@mui/material/IconButton'
import CloseIcon from '@mui/icons-material/Close'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown'
import KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp'
import SwapVertIcon from '@mui/icons-material/SwapVert'
import LibraryAddOutlinedIcon from '@mui/icons-material/LibraryAddOutlined'
import PostAddOutlinedIcon from '@mui/icons-material/PostAddOutlined'
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined'
import PictureAsPdfOutlinedIcon from '@mui/icons-material/PictureAsPdfOutlined'
import NoteAddOutlinedIcon from '@mui/icons-material/NoteAddOutlined'
import { FICHA, GraficoBarras, GraficoTemporal, MenuTabla, TablaDesplazable, type TablaExportable } from '@qillqa/tiqsi'
import { EstadoTerritorio, LaboratorioPresupuesto, OficioCui, OficioVariosCui, TableroCuis, TableroRegistros } from '@qillqa/punku/publico'
import OpenInNewIcon from '@mui/icons-material/OpenInNew'
import { api } from '../../api'
import { esAdmin } from '../../navegacion'
import { copiarTexto, descargarMd } from '../../pegar'
import { descargarPost } from './descargas'
import { fuenteDeConsolidado, llevarAHojas, type PiezaParaHojas } from '../../llevarAHojas'
import { FranjaCifras } from './piezas'
import Agregar from './Agregar'
import { casoDeEnlace, colorSemaforo, columnaCui, conAgregado, consolidadoDelOficio, cuisDeResultado, columnasFundidas, cortesDeBloque, enOrden, esFaltante, formatear, indicadoresDe, moverFila,
  conPeriodo, sinAgregado, tablaDe, tablaDeCruce, tablaDeGrupos, type Configuracion, type Ejecucion } from '../../consolidados'

const COLOR = { verde: 'success.main', ambar: 'warning.main', rojo: 'error.main' } as const

/** El semáforo de un CUI: un punto de color, su nombre y, debajo, el porqué en una línea tenue. */
function Semaforo({ valor, motivo }: { valor: string; motivo?: string }) {
  const color = colorSemaforo(valor)
  return (
    <Box sx={{ minWidth: 150 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
        {color && <Box component="span" aria-hidden sx={{ width: 9, height: 9, borderRadius: '50%', bgcolor: COLOR[color], flexShrink: 0 }} />}
        <span>{valor}</span>
      </Box>
      {motivo && <Typography variant="caption" color="text.secondary" sx={{ display: 'block', lineHeight: 1.3, mt: 0.25 }}>{motivo}</Typography>}
    </Box>
  )
}

type Vista = 'tabla' | 'tablero' | 'grupos' | 'cruce' | 'informe'

/** Ancho (px) de una cabecera para que su rótulo quepa en TRES líneas: un tercio de sus caracteres, con holgura porque las
 *  palabras no se parten donde conviene, a ~7,6 px por letra seminegrita de 14 px, más el relleno de la celda (32 px).
 *  Un rótulo corto (≤ 16) va en una línea, sin ancho fijo. */
export function anchoCabecera(rotulo: string): number | undefined {
  if (rotulo.length <= 16) return undefined
  return Math.min(320, Math.ceil((rotulo.length / 3) * 1.25) * 7.6 + 32)
}

/** «Llevar a Hojas» (2026-12-07): la tabla o el gráfico, con sus datos, nace como hoja (figura y cuadro que se editan ahí) y
 *  se abre. */
export function BotonLlevarAHojas({ pieza, alAvisar, etiqueta = 'Llevar a Hojas' }: { pieza: () => PiezaParaHojas; alAvisar: (t: string, error?: boolean) => void; etiqueta?: string }) {
  const navegar = useNavigate()
  const [ocupado, setOcupado] = useState(false)
  return (
    <Tooltip title="Abrirla en Hojas con sus datos: la figura y el cuadro se editan ahí y salen en PDF en papel de la Cámara.">
      <span>
        <Button size="small" disabled={ocupado} startIcon={<NoteAddOutlinedIcon fontSize="small" />}
          onClick={() => {
            setOcupado(true)
            llevarAHojas(pieza()).then((r) => navegar(r.ruta), (e) => { setOcupado(false); alAvisar(e instanceof Error ? e.message : 'No se pudo llevar a Hojas.', true) })
          }}>{etiqueta}</Button>
      </span>
    </Tooltip>
  )
}

/** Una tabla del consolidado: cabecera fija, celdas por tipo, el guion de lo faltante, el enlace del registro en la primera columna. */
export function TablaConsolidado({ tabla, tipos, claves, enlaces, procedencias, alAvisar, titulo, compacta, sinPdf, cortes, accion }: {
  tabla: TablaExportable
  tipos?: string[]
  /** Las claves de las columnas (para el semáforo y las columnas que se funden en pantalla). */
  claves?: string[]
  /** Filas de título antes de ciertas filas: {fila: «Ayacucho · 16»}. */
  cortes?: Map<number, string>
  /** Una acción por fila, en la primera columna (null: esa fila no la lleva). */
  accion?: (fila: number) => ReactNode
  enlaces?: string[]
  procedencias?: string[]
  alAvisar: (t: string, error?: boolean) => void
  titulo?: string
  compacta?: boolean
  /** Sin su botón PDF (cuando la vista ya ofrece el PDF de todo). */
  sinPdf?: boolean
}) {
  const navegar = useNavigate()
  const ocultas = columnasFundidas(claves ?? [])
  const iMotivo = claves?.indexOf('viabilidad_motivo') ?? -1
  const visibles = tabla.cabecera.map((_, j) => j).filter((j) => !ocultas.has(j))
  const anchoTotal = visibles.length + (accion ? 1 : 0)
  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
        {titulo && <Typography variant="subtitle2" sx={{ flex: 1 }}>{titulo}</Typography>}
        {!titulo && <Box sx={{ flex: 1 }} />}
        <Typography variant="caption" color="text.secondary">{tabla.filas.length} filas</Typography>
        <MenuTabla tabla={() => tabla} alAvisar={alAvisar} />
        <BotonLlevarAHojas alAvisar={alAvisar} pieza={() => ({ titulo: titulo || tabla.titulo || tabla.nombre, fuente: fuenteDeConsolidado(tabla.nombre || titulo || tabla.titulo || ''), nota: tabla.nota ?? '', tabla: { columnas: visibles.map((j) => tabla.cabecera[j]), filas: tabla.filas.map((f) => visibles.map((j) => f[j])) } })} />
        {!sinPdf && <Tooltip title="Descargar esta tabla en PDF">
          <Button size="small" startIcon={<PictureAsPdfOutlinedIcon fontSize="small" />} onClick={() => void descargarPost('/api/consolidados/pdf', { nombre: tabla.nombre, titulo: tabla.titulo ?? '', nota: tabla.nota ?? '', tablas: [{ titulo: '', cabecera: tabla.cabecera, filas: tabla.filas }] }, `${tabla.nombre}.pdf`).catch((e) => alAvisar(e instanceof Error ? e.message : 'No se pudo armar el PDF.', true))}>PDF</Button>
        </Tooltip>}
      </Box>
      {/* Barra horizontal arriba, flechas a los lados y teclado (2026-11-09; TablaDesplazable de Tiqsi). */}
      <TablaDesplazable etiqueta={titulo ?? tabla.titulo ?? 'Tabla'} sx={{ maxHeight: compacta ? 360 : 560, border: '1px solid', borderColor: 'divider', borderRadius: '16px', bgcolor: 'background.paper' }}>
        <Table size="small" stickyHeader>
          <TableHead>
            <TableRow>
              {accion && <TableCell sx={{ width: 1 }} />}
              {/* Un rótulo largo («Clave (CUI, proyecto de ley, oficio del pedido)») va en dos o tres líneas (2026-11-09,
                  Edison: «el encabezado… de dos a tres líneas para mejorar los espacios»): en una sola dejaba la columna
                  ancha y vacía y, en el celular, empujaba las demás fuera de la pantalla. */}
              {/* TRES líneas como máximo y centradas de arriba abajo (2026-11-09, Edison: «como máximo 3 niveles»; «los
                  encabezados deben estar centrados de arriba y abajo»): el ancho sale del largo del rótulo (`anchoCabecera`)
                  y, si aun así no cupiera, se corta en la tercera línea con el rótulo entero al pasar el ratón. */}
              {visibles.map((j) => {
                const rotulo = tabla.cabecera[j]
                const ancho = anchoCabecera(rotulo)
                return (
                  <TableCell key={j} title={rotulo.length > 16 ? rotulo : undefined}
                    sx={{ fontWeight: 600, whiteSpace: ancho ? 'normal' : 'nowrap', minWidth: ancho, maxWidth: ancho, lineHeight: 1.25, verticalAlign: 'middle' }}>
                    <Box component="span" sx={{ display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 3, overflow: 'hidden' }}>{rotulo}</Box>
                  </TableCell>
                )
              })}
            </TableRow>
          </TableHead>
          <TableBody>
            {tabla.filas.map((f, i) => [
              cortes?.has(i) && (
                <TableRow key={`corte-${i}`}>
                  <TableCell colSpan={anchoTotal} sx={{ bgcolor: 'action.hover', py: 0.75, fontSize: 13, fontWeight: 600 }}>{cortes.get(i)}</TableCell>
                </TableRow>
              ),
              <TableRow key={i} hover>
                {accion && <TableCell sx={{ verticalAlign: 'top', px: 0.5 }}>{accion(i)}</TableCell>}
                {visibles.map((j) => {
                  const v = f[j]
                  const texto = formatear(v, tipos?.[j] ?? 'texto')
                  const faltante = esFaltante(v)
                  const enlace = j === 0 ? enlaces?.[i] : ''
                  const semaforo = claves?.[j] === 'viabilidad' && !faltante
                  return (
                    <TableCell key={j} sx={{ color: faltante ? 'text.disabled' : undefined, verticalAlign: 'top', fontSize: 13,
                      // Ancho por tipo: el texto largo respira (título, asunto), los números y fechas no se parten.
                      minWidth: ['texto', 'lista'].includes(tipos?.[j] ?? 'texto') && texto.length > 40 ? 260 : 96, maxWidth: 420,
                      whiteSpace: ['monto', 'numero', 'fecha'].includes(tipos?.[j] ?? '') ? 'nowrap' : 'normal' }}
                      title={j === 0 && procedencias?.[i] ? `Procedencia: ${procedencias[i]}` : undefined}>
                      {/* Un enlace de fuera (la consulta del MEF de una inversión sin ficha) se abre en otra pestaña. */}
                      {enlace ? <Link component="button" underline="hover" onClick={() => (/^https?:/.test(enlace) ? window.open(enlace, '_blank', 'noopener') : navegar(enlace))}
                        sx={{ textAlign: 'left', fontSize: 13 }}>{texto}</Link>
                        : semaforo ? <Semaforo valor={texto} motivo={iMotivo >= 0 && !esFaltante(f[iMotivo]) ? String(f[iMotivo]) : undefined} /> : texto}
                    </TableCell>
                  )
                })}
              </TableRow>,
            ])}
            {!tabla.filas.length && <TableRow><TableCell colSpan={anchoTotal}><Typography variant="body2" color="text.secondary">Sin registros con estos filtros.</Typography></TableCell></TableRow>}
          </TableBody>
        </Table>
      </TablaDesplazable>
    </Box>
  )
}

/** Las fuentes con pestaña «Tablero»: las fichas (el de los CUI) y los oficios enviados y los recibidos (el de los registros). */
const CON_TABLERO = ['casos', 'enviados_seguimiento', 'recibidos']

/** Los gráficos que dibuja el servidor (2026-11-18; servicios/graficos.py): el mismo dibujo que el PDF, cada uno con su título y
 *  su descarga en SVG. */
function GraficosServidor({ graficos, cargando, alAvisar }: { graficos: { titulo: string; svg: string; especificacion?: unknown }[]; cargando: boolean; alAvisar: (t: string, error?: boolean) => void }) {
  if (!graficos.length) return <Typography variant="body2" color="text.secondary">{cargando ? 'Dibujando el gráfico…' : 'Nada que dibujar con esta configuración.'}</Typography>
  const bajar = (g: { titulo: string; svg: string }) => {
    const url = URL.createObjectURL(new Blob([g.svg], { type: 'image/svg+xml' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `${g.titulo.replace(/[^\wáéíóúñÁÉÍÓÚÑ -]+/g, '').slice(0, 80) || 'grafico'}.svg`
    a.click()
    URL.revokeObjectURL(url)
  }
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
      {graficos.map((g) => (
        <Box key={g.titulo} component="figure" sx={{ ...FICHA, m: 0, p: { xs: 1.5, md: 2 } }}>
          <Typography component="figcaption" sx={{ fontWeight: 600, fontSize: 14, mb: 0.75 }}>{g.titulo}</Typography>
          <Box component="img" alt={g.titulo} src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(g.svg)}`}
            sx={{ width: '100%', maxWidth: 900, height: 'auto', display: 'block', bgcolor: '#fff', borderRadius: 1.5 }} />
          <Box sx={{ display: 'flex', gap: 1, mt: 0.5 }}>
            <Button size="small" startIcon={<DownloadOutlinedIcon fontSize="small" />} onClick={() => bajar(g)}>Descargar SVG</Button>
            {g.especificacion != null && <BotonLlevarAHojas alAvisar={alAvisar} pieza={() => ({ titulo: g.titulo, fuente: fuenteDeConsolidado(g.titulo), grafico: g.especificacion })} />}
          </Box>
        </Box>
      ))}
    </Box>
  )
}

export default function Resultado({ ej: ejCalculada, cargando, alAvisar, titulo, descripcion, alFiltrarPorGrupo, config, alCambiarConfig, alRepetir }: {
  ej: Ejecucion | null
  cargando: boolean
  alAvisar: (t: string, error?: boolean) => void
  titulo?: string
  /** Lo que contiene el consolidado, para quien lee (la del predefinido o la del guardado): va bajo el título del PDF. */
  descripcion?: string
  alFiltrarPorGrupo?: (campo: string, valor: string) => void
  /** La configuración que manda (la de la página) y cómo cambiarla: para agregar y ordenar a mano. Sin ellas, no se ofrece. */
  config?: Configuracion
  alCambiarConfig?: (c: Configuracion) => void
  /** Volver a calcular lo mismo (tras traer datos nuevos, como las inversiones del territorio). */
  alRepetir?: () => void
}) {
  // Con gráfico propio, se abre en el gráfico; con cruce, en el cruce (2026-11-18: lo que el consolidado quiere mostrar).
  const [vista, setVista] = useState<Vista>(config?.grafico ? 'grupos' : config?.cruce && config?.presentacion === 'cruce' ? 'cruce' : 'tabla')
  // Los gráficos del servidor (servicios/graficos.py): el mismo dibujo que el PDF.
  const [svgs, setSvgs] = useState<{ titulo: string; svg: string; especificacion?: unknown }[]>([])
  const [informe, setInforme] = useState<{ markdown: string; nombre: string } | null>(null)
  // «Generar oficio» de un CUI (2026-11-08): la ficha de caso de la fila elegida.
  const [oficioCaso, setOficioCaso] = useState<number | null>(null)
  // Un oficio con varios CUI (2026-11-09): los de la tabla, en su orden.
  const [oficioVarios, setOficioVarios] = useState(false)
  // Ordenar a mano: las flechas a la vista y el orden que se ve mientras el motor recalcula (se suelta cuando el motor ya
  // calculó ese mismo orden).
  const [ordenando, setOrdenando] = useState(false)
  const [ordenLocal, setOrdenLocal] = useState<string[] | null>(null)
  // Lo quitado a mano que sigue en la tabla porque cumple los filtros (un CUI de fuera ya marcado de interés): se avisa.
  const [quitado, setQuitado] = useState<string | null>(null)
  // La configuración más nueva: agregar varios seguidos (una lista pegada) no debe pisar lo que agregó el anterior aunque
  // el anfitrión aún no haya vuelto a pintar.
  const configRef = useRef(config)
  if (config !== configRef.current && config) configRef.current = config
  const navegar = useNavigate()
  useEffect(() => {
    if (ordenLocal && JSON.stringify(ejCalculada?.resultado.configuracion.orden_manual ?? []) === JSON.stringify(ordenLocal)) setOrdenLocal(null)
    const rc = ejCalculada?.resultado
    if (quitado && rc && !(rc.configuracion.agregados ?? []).includes(quitado)) {
      if ((rc.ids ?? []).includes(quitado)) alAvisar('Sigue en la tabla porque cumple los filtros (por ejemplo, ya es de interés de la entidad). Para sacarlo, cambie su ficha o los filtros.')
      setQuitado(null)
    }
  }, [ejCalculada]) // eslint-disable-line react-hooks/exhaustive-deps
  const ej = ejCalculada && ordenLocal ? { ...ejCalculada, resultado: enOrden(ejCalculada.resultado, ordenLocal) } : ejCalculada
  useEffect(() => { setInforme(null) }, [ejCalculada])
  useEffect(() => {
    if (ej && vista === 'grupos' && !ej.resultado.grupos && !ej.resultado.configuracion?.grafico) setVista('tabla')
    if (ej && vista === 'tablero' && !CON_TABLERO.includes(ej.fuente.clave)) setVista('tabla')
    if (ej && vista === 'cruce' && !ej.resultado.cruce) setVista('tabla')
  }, [ej, vista])
  // Los gráficos propios los dibuja el servidor con la configuración ejecutada (antes del return: los ganchos van siempre).
  const claveGrafico = ej?.resultado.configuracion?.grafico ? JSON.stringify(ej.resultado.configuracion) : ''
  useEffect(() => {
    if (!claveGrafico) { setSvgs([]); return }
    let vivo = true
    api<{ graficos: { titulo: string; svg: string; especificacion?: unknown }[] }>('/api/consolidados/grafico', { method: 'POST', body: JSON.stringify({ configuracion: JSON.parse(claveGrafico), ancho: 760 }) })
      .then((d) => { if (vivo) setSvgs(d.graficos) })
      .catch(() => { if (vivo) setSvgs([]) })
    return () => { vivo = false }
  }, [claveGrafico])
  // En la vista en vivo, lo anterior sigue a la vista mientras se recalcula: solo una línea fina arriba.
  if (!ej) return cargando ? <LinearProgress /> : null
  const r = ej.resultado
  const tabla = tablaDe(ej, titulo)
  const grupos = tablaDeGrupos(ej)
  const cruce = tablaDeCruce(ej)
  const conGraficoPropio = Boolean(r.configuracion?.grafico)
  const tipos = r.columnas.map((c) => c.tipo)
  const claves = r.columnas.map((c) => c.clave)
  // Los oficios por CUI: en las fichas de caso que traen su semáforo (solo los proyectos de inversión lo tienen).
  // Las filas de proyecto de inversión se reconocen por su bloque (o, en un consolidado guardado antes, por su semáforo).
  const marcaCui = columnaCui(claves)
  const conOficio = ej.fuente.clave === 'casos' && marcaCui >= 0
  const cuisTabla = conOficio ? cuisDeResultado(r) : []
  // El laboratorio de varios CUI (2026-11-11, pestaña «Tablero»): las fichas de la tabla; punku toma los proyectos de
  // inversión y los demás se ignoran.
  // El tablero (2026-11-11): el de los CUI en las fichas; el de los registros en los oficios enviados y los recibidos.
  const conTablero = CON_TABLERO.includes(ej.fuente.clave)
  // Los pedidos de articulado para la Ley de Presupuesto (2026-11-12): su propio laboratorio, con el oficio a la Comisión
  // de Presupuesto y la ayuda memoria (punku/presupuesto.py). Se reconocen por el filtro del tipo o por sus columnas.
  const esPresupuesto = ej.fuente.clave === 'casos' && (
    r.configuracion.filtros.some((f) => f.campo === 'tipo' && f.valor === 'articulo_presupuesto')
    || claves.includes('datos_titulo_articulo') || claves.includes('datos_monto_pedido'))
  const idsFichas = conTablero ? [...new Set(r.enlaces.map((e) => casoDeEnlace(e)).filter((x): x is number => x !== null))] : []
  const nombreTitulo = titulo ?? ej.fuente.nombre
  // La tabla del oficio con varios CUI queda VINCULADA a este consolidado (2026-11-12): uno propio del documento, con las
  // columnas del cuadro y sin las filas que no fueron; Gestión documental cambia el cuadro-foto por la tabla vinculada.
  const vincularOficio = async (documentoId: number, cuadro?: { ids: number[]; columnas: string[] }) => {
    if (!config || !cuadro) return
    const { configuracion, excluidos, rotulos } = consolidadoDelOficio(config, r.ids ?? [], cuadro.ids.map(String), cuadro.columnas, ej.fuente.campos.map((c) => c.clave))
    const g = new URLSearchParams(location.search).get('g')
    try {
      await api('/api/consolidados/documentos', { method: 'POST', body: JSON.stringify({
        documento: `doc:${documentoId}`, nombre: nombreTitulo, configuracion, excluidos, tabla: { rotulos }, tema: '1',
        origen: g ? `guardado:${g}` : 'generador', adoptar: true }) })
    } catch (e) {
      alAvisar(`El borrador se creó, pero su tabla no quedó vinculada: ${e instanceof Error ? e.message : 'error'}`, true)
    }
  }
  const ids = r.ids ?? []
  const aMano = Boolean(config && alCambiarConfig && ids.length)
  const agregados = new Set(config?.agregados ?? [])
  const ordenManual = (config?.orden_manual ?? []).length > 0
  const mover = (i: number, delta: number) => {
    if (!config || !alCambiarConfig) return
    const nuevo = moverFila(ids, i, delta)
    setOrdenLocal(nuevo)
    alCambiarConfig({ ...config, orden_manual: nuevo })
  }
  const ordenAutomatico = () => {
    if (!config || !alCambiarConfig) return
    setOrdenLocal(null)
    alCambiarConfig({ ...config, orden_manual: [] })
  }
  // La columna de acciones: las flechas al ordenar; si no, el oficio del CUI y el «quitar» de lo agregado a mano.
  const conAcciones = ordenando || conOficio || agregados.size > 0
  const accionDe = (i: number): ReactNode => {
    if (ordenando) {
      return (
        <Box sx={{ display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, alignItems: 'center' }}>
          <IconButton size="small" aria-label="Subir esta fila" disabled={i === 0} onClick={() => mover(i, -1)}><KeyboardArrowUpIcon fontSize="small" /></IconButton>
          <IconButton size="small" aria-label="Bajar esta fila" disabled={i === ids.length - 1} onClick={() => mover(i, 1)}><KeyboardArrowDownIcon fontSize="small" /></IconButton>
        </Box>
      )
    }
    const caso = conOficio && !esFaltante(r.filas[i]?.[marcaCui]) ? casoDeEnlace(r.enlaces[i]) : null
    // La «x» solo en lo que está por haberse agregado a mano: lo que cumple los filtros no se quita desde aquí.
    const agregado = agregados.has(ids[i]) && (r.fuera_de_filtros ? r.fuera_de_filtros.includes(ids[i]) : true)
    if (!caso && !agregado) return null
    return (
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25 }}>
        {caso && (
          <Tooltip title="Generar un oficio de este CUI con uno de los modelos">
            <Button size="small" startIcon={<PostAddOutlinedIcon fontSize="small" />} onClick={() => setOficioCaso(caso)} sx={{ whiteSpace: 'nowrap', minWidth: 0 }}>Oficio</Button>
          </Tooltip>
        )}
        {agregado && config && alCambiarConfig && (
          <Tooltip title="Agregado a mano: quitarlo de esta tabla">
            <IconButton size="small" aria-label="Quitar de la tabla" onClick={() => { setQuitado(ids[i]); alCambiarConfig(sinAgregado(config, ids[i])) }}><CloseIcon fontSize="small" /></IconButton>
          </Tooltip>
        )}
      </Box>
    )
  }
  const pedirInforme = async () => {
    const i = await api<{ markdown: string; nombre: string }>('/api/consolidados/informe?formato=md', { method: 'POST', body: JSON.stringify({ configuracion: r.configuracion, titulo: nombreTitulo }) })
    setInforme(i)
    return i
  }
  // El PDF lo arma el servidor con la configuración (2026-11-18): el mismo motor y los mismos gráficos que se ven, sus tablas y
  // figuras numeradas con sus fuentes APA, y la descripción del consolidado bajo el título.
  const pdfEntero = () => descargarPost('/api/consolidados/informe?formato=pdf', { configuracion: r.configuracion, titulo: nombreTitulo, nota: descripcion ?? '' },
    `${tabla.nombre}.pdf`).catch((e) => alAvisar(e instanceof Error ? e.message : 'No se pudo armar el PDF.', true))
  const campoGrupo = r.grupos ? ej.fuente.campos.find((c) => c.clave === r.grupos!.campo) : undefined
  const datosGrupo = r.grupos ? r.grupos.items.map((i) => ({ valor: i.valor, etiqueta: i.etiqueta, total: i.total,
    detalle: r.grupos!.sumar[0] && i.sumas[r.grupos!.sumar[0]] ? formatear(i.sumas[r.grupos!.sumar[0]], ej.fuente.campos.find((c) => c.clave === r.grupos!.sumar[0])?.tipo ?? 'numero') : undefined })) : []

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, position: 'relative', opacity: cargando ? 0.6 : 1, transition: 'opacity .2s' }}>
      {cargando && <LinearProgress sx={{ position: 'absolute', top: -8, left: 0, right: 0, height: 2 }} />}
      {r.errores.length > 0 && <Alert severity="warning">{r.errores.join(' · ')}</Alert>}
      {/* Las inversiones del territorio (datos abiertos del MEF, 2026-11-11): de qué fecha son y cómo ponerlas al día. */}
      {ej.fuente.clave === 'inversiones_territorio' && <EstadoTerritorio alActualizado={alRepetir} />}
      {/* El total y las sumas; el promedio de cada suma, en su tooltip; lo que falta, en una línea tenue. */}
      <FranjaCifras cifras={[{ etiqueta: indicadoresDe(ej)[0].etiqueta, valor: r.total },
        ...Object.entries(r.indicadores.numericos).map(([k, n]) => {
          const c = r.columnas.find((x) => x.clave === k)
          // Un monto de un año fiscal suma solo ese año (el más reciente de lo filtrado) y lo dice.
          // La suma llega contando: en céntimos, para que la cuenta (que va en enteros) termine en la cifra exacta.
          const exacta = typeof n.suma === 'number' && Math.abs(n.suma) < 9e12 && formatear(Math.round(n.suma * 100) / 100, c?.tipo ?? 'numero') === formatear(n.suma, c?.tipo ?? 'numero')
          return { etiqueta: `Suma de ${conPeriodo((c?.etiqueta ?? k).replace(/\s*\(.*\)$/, '').toLowerCase(), n.periodo)}`,
            valor: exacta ? Math.round((n.suma as number) * 100) : formatear(n.suma, c?.tipo ?? 'numero'), formato: exacta ? (v: number) => formatear(v / 100, c?.tipo ?? 'numero') : undefined,
            detalle: `${conPeriodo(c?.etiqueta ?? k, n.periodo)}: promedio ${formatear(n.promedio, c?.tipo ?? 'numero')} en ${n.con_dato} con dato${n.de_otro_periodo ? `; ${n.de_otro_periodo} de otro periodo, sin sumar` : ''}` }
        })]}
        nota={indicadoresDe(ej).find((i) => i.etiqueta === 'Sin dato') ? `Sin dato: ${indicadoresDe(ej).find((i) => i.etiqueta === 'Sin dato')!.valor}` : undefined} />
      {r.recortado && <Alert severity="info">Se muestran {r.filas.length} de {r.total} filas. Filtre más o suba el límite en el paso «Orden».</Alert>}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <Tabs value={vista} onChange={(_, v: Vista) => setVista(v)} variant="scrollable" allowScrollButtonsMobile sx={{ minHeight: 36, flex: { xs: '1 1 100%', md: 1 }, minWidth: 0 }}>
          <Tab value="tabla" label="Tabla" sx={{ minHeight: 36 }} />
          {conTablero && <Tab value="tablero" label="Tablero" sx={{ minHeight: 36 }} />}
          <Tab value="grupos" label="Gráfico" disabled={!r.grupos && !conGraficoPropio} sx={{ minHeight: 36 }} />
          <Tab value="cruce" label="Cruce" disabled={!r.cruce} sx={{ minHeight: 36 }} />
          <Tab value="informe" label="Informe" sx={{ minHeight: 36 }} />
        </Tabs>
        {aMano && vista === 'tabla' && (
          <Tooltip title={ordenando ? 'Dejar de ordenar' : 'Subir y bajar filas a mano; el orden se guarda con el consolidado'}>
            <Button size="small" variant={ordenando ? 'contained' : 'text'} disableElevation startIcon={<SwapVertIcon fontSize="small" />}
              onClick={() => setOrdenando((o) => !o)} aria-pressed={ordenando}>{ordenando ? 'Listo' : 'Ordenar'}</Button>
          </Tooltip>
        )}
        {conOficio && vista === 'tabla' && (
          <Tooltip title="Un solo oficio con los CUI que elija de esta tabla, con el cuadro de los proyectos y su total">
            <Button size="small" startIcon={<LibraryAddOutlinedIcon fontSize="small" />} onClick={() => setOficioVarios(true)}>Oficio con varios CUI</Button>
          </Tooltip>
        )}
        <Tooltip title="Las cifras, el gráfico, el cruce y la tabla en un PDF"><Button size="small" startIcon={<PictureAsPdfOutlinedIcon fontSize="small" />} onClick={() => void pdfEntero()}>PDF</Button></Tooltip>
        {/* El puente con Data Studio (2026-11-18): abre este consolidado en la mesa de datafw de la laptop (el enlace datafw://
            lo atiende Datafw Studio, que lo trae con el token de los studios y lo abre como base y gráfico editable). */}
        {esAdmin() && (
          <Tooltip title="Abrir este consolidado en Data Studio (en la laptop): sus datos como base y su gráfico, para analizarlo y mejorarlo">
            <Button size="small" startIcon={<OpenInNewIcon fontSize="small" />} component="a"
              href={`datafw://qillqa?c=${encodeURIComponent(JSON.stringify(r.configuracion))}&n=${encodeURIComponent(nombreTitulo)}&d=${encodeURIComponent(descripcion ?? '')}`}>
              Data Studio
            </Button>
          </Tooltip>
        )}
      </Box>
      {vista === 'tabla' && aMano && ej.fuente.agregar && config && alCambiarConfig && (
        <Agregar fuente={ej.fuente.clave} etiqueta={ej.fuente.agregar} presentes={ids} alAvisar={alAvisar}
          alAgregar={(id) => {
            const actual = configRef.current ?? config
            const nueva = conAgregado(actual, id)
            configRef.current = nueva
            alCambiarConfig(nueva)
          }} />
      )}
      {vista === 'tabla' && (ordenando || ordenManual) && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
          <Typography variant="caption" color="text.secondary" sx={{ flex: '1 1 220px' }}>
            {ordenando ? 'Suba o baje cada fila con sus flechas. El orden se guarda con el consolidado.' : 'Ordenada a mano.'}
          </Typography>
          {ordenManual && <Button size="small" color="inherit" onClick={ordenAutomatico}>Volver al orden automático</Button>}
        </Box>
      )}
      {vista === 'tabla' && <TablaConsolidado tabla={tabla} tipos={tipos} claves={claves} enlaces={r.enlaces} procedencias={r.procedencias} alAvisar={alAvisar} sinPdf
        cortes={cortesDeBloque(r)} accion={conAcciones ? accionDe : undefined} />}
      {/* El oficio con varios CUI lleva lo que deja el panel de filtros de la izquierda (2026-11-12, Edison: «uno solo, no dos
          lugares»): no filtra otra vez, solo se desmarca a mano. Y nace vinculado a este consolidado (vincularOficio). */}
      {conOficio && <OficioVariosCui cuis={cuisTabla} filtros={r.filtros_texto} abierto={oficioVarios} alCerrar={() => setOficioVarios(false)} alAvisar={alAvisar}
        alCrear={(id: number, ruta: string | null, cuadro?: { ids: number[]; columnas: string[] }) => { setOficioVarios(false); void vincularOficio(id, cuadro).finally(() => { if (ruta) navegar(ruta) }) }} />}
      <OficioCui casoId={oficioCaso} abierto={oficioCaso !== null} alCerrar={() => setOficioCaso(null)} alAvisar={alAvisar}
        alCrear={(_, ruta) => { setOficioCaso(null); if (ruta) navegar(ruta) }} />
      {vista === 'grupos' && conGraficoPropio && <GraficosServidor graficos={svgs} cargando={!svgs.length} alAvisar={alAvisar} />}
      {vista === 'grupos' && !conGraficoPropio && r.grupos && grupos && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          {/* El marco del gráfico, una ficha del mosaico; el dibujo y lo que se descarga de él no cambian. */}
          <Box sx={{ ...FICHA, p: { xs: 1.5, md: 2 }, display: 'flex', flexDirection: 'column', gap: 1 }}>
            {campoGrupo?.tipo === 'fecha'
              ? <GraficoTemporal datos={datosGrupo} titulo={grupos.titulo ?? ''} alAvisar={alAvisar} alElegir={alFiltrarPorGrupo ? (b) => alFiltrarPorGrupo(r.grupos!.campo, b.valor) : undefined} />
              : <GraficoBarras datos={datosGrupo.slice(0, 40)} titulo={grupos.titulo ?? ''} alAvisar={alAvisar} alElegir={alFiltrarPorGrupo ? (b) => alFiltrarPorGrupo(r.grupos!.campo, b.valor) : undefined} />}
            {alFiltrarPorGrupo && <Typography variant="caption" color="text.secondary">Pulse una barra para filtrar por ese valor.</Typography>}
          </Box>
          <TablaConsolidado tabla={grupos} tipos={['texto', 'numero', ...r.grupos.sumar.flatMap((s) => { const t = ej.fuente.campos.find((c) => c.clave === s)?.tipo ?? 'numero'; return [t, t, 'numero'] })]} alAvisar={alAvisar} compacta />
        </Box>
      )}
      {vista === 'cruce' && conGraficoPropio && <GraficosServidor graficos={svgs} cargando={!svgs.length} alAvisar={alAvisar} />}
      {vista === 'cruce' && cruce && (
        // Con suma, las celdas son montos (o números) del campo sumado; sin ella, cuántos registros.
        <TablaConsolidado tabla={cruce} alAvisar={alAvisar}
          tipos={r.cruce?.sumas ? ['texto', ...cruce.cabecera.slice(1).map(() => ej.fuente.campos.find((c) => c.clave === r.cruce?.sumar)?.tipo ?? 'numero')] : undefined} />
      )}
      {vista === 'tablero' && conTablero && ej.fuente.clave !== 'casos' && (
        // Los oficios enviados y los recibidos: el campo de la barra es el de la fuente, tal cual.
        <TableroRegistros fuente={ej.fuente.clave} ids={r.ids ?? []} alAbrir={(e) => navegar(e)} alFiltrar={alFiltrarPorGrupo} />
      )}
      {vista === 'tablero' && esPresupuesto && (
        <LaboratorioPresupuesto ids={idsFichas} alAvisar={alAvisar} alAbrirFicha={(id) => navegar(`/recibidos?vista=casos&caso=${id}`)}
          alCrear={(_, ruta) => { if (ruta) navegar(ruta) }} alFiltrar={alFiltrarPorGrupo} />
      )}
      {vista === 'tablero' && ej.fuente.clave === 'casos' && !esPresupuesto && (
        // Tocar una barra filtra este consolidado por ese valor (el campo de la ficha va como `datos_<campo>` en la fuente).
        <TableroCuis ids={idsFichas} alAbrirFicha={(id) => navegar(`/recibidos?vista=casos&caso=${id}`)}
          alFiltrar={alFiltrarPorGrupo ? (campo, valor) => alFiltrarPorGrupo(campo === 'provincia' || campo === 'distrito' ? campo : `datos_${campo}`, valor) : undefined} />
      )}
      {vista === 'informe' && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
            <Button size="small" variant="outlined" startIcon={<ContentCopyIcon fontSize="small" />} onClick={() => void (informe ? Promise.resolve(informe) : pedirInforme()).then((i) => copiarTexto(i.markdown)).then(() => alAvisar('Informe copiado en Markdown.')).catch((e) => alAvisar(e instanceof Error ? e.message : 'No se pudo.', true))}>Copiar en Markdown</Button>
            <Button size="small" startIcon={<DownloadOutlinedIcon fontSize="small" />} onClick={() => void (informe ? Promise.resolve(informe) : pedirInforme()).then((i) => descargarMd(i.nombre, i.markdown)).catch((e) => alAvisar(e instanceof Error ? e.message : 'No se pudo.', true))}>Descargar .md</Button>
            <Button size="small" startIcon={<PictureAsPdfOutlinedIcon fontSize="small" />} onClick={() => void descargarPost('/api/consolidados/informe?formato=pdf', { configuracion: r.configuracion, titulo: nombreTitulo }, `${tabla.nombre}.pdf`).catch((e) => alAvisar(e instanceof Error ? e.message : 'No se pudo armar el PDF.', true))}>Descargar PDF</Button>
            {!informe && <Button size="small" onClick={() => void pedirInforme().catch((e) => alAvisar(e instanceof Error ? e.message : 'No se pudo.', true))}>Ver el informe</Button>}
          </Box>
          {informe && <Box component="pre" sx={{ m: 0, p: 1.5, fontSize: 13, whiteSpace: 'pre-wrap', border: '1px solid', borderColor: 'divider', borderRadius: '16px', bgcolor: 'background.paper', maxHeight: 560, overflow: 'auto' }}>{informe.markdown}</Box>}
        </Box>
      )}
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}
        title={Object.entries(r.indicadores.procedencias).map(([k, n]) => `${k} (${n})`).join('\n')}>
        Procedencia: {Object.keys(r.indicadores.procedencias).length} fuente(s) de registro. Pase el puntero por la primera columna de una fila para ver la suya.
      </Typography>
    </Box>
  )
}
