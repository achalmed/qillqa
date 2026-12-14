/**
 * MAPA DE RELACIONES (Edison 2026-10-05: «como el gráfico de Obsidian, pero
 * más completo, interactivo, moderno y útil»). Todo lo que el sistema sabe que
 * está conectado —documentos, proyectos de ley, semanas de representación,
 * personas e instituciones del directorio y el equipo— en un lienzo vivo.
 *
 * Cómo se usa:
 *   - Pasar el cursor (o tocar) ilumina un nodo y sus vecinos; las conexiones
 *     muestran partículas en el sentido de la relación.
 *   - Pulsar abre su ficha: qué es, con qué se conecta (cada conexión lleva a
 *     su nodo), «Abrir» va a la página y «Enfocar» deja solo su vecindad a 1 o
 *     2 saltos (el «mapa local» de Obsidian). `/mapa?foco=doc:278` llega ya
 *     enfocado (desde el editor de un documento).
 *   - Arrastrar un punto lo deja FIJO donde se suelta (Edison 2026-10-06:
 *     «permitir cierto nivel de separación dinámica y limitada»); sus vecinos
 *     se siguen acomodando. Doble clic lo suelta; «Reordenar» suelta todos.
 *   - Clic derecho (o clic sobre el nodo ya elegido): menú de acciones (abrir,
 *     ver o descargar su PDF, enfocar). Pasar el cursor muestra una tarjeta.
 *   - Enfocado en un documento, se suman sus archivos (firmado, cargos,
 *     adjuntos, expediente), que se abren desde el mapa.
 *   - Capas: tipos de nodo y de relación. Las relaciones FIABLES están
 *     guardadas en la base; las INFERIDAS salen del texto (destinatario, copia,
 *     referencia) y van punteadas. Datos y reglas: backend/app/servicios/grafo.py.
 *
 * Dibujo: react-force-graph-2d (canvas y física de fuerzas de d3).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import ForceGraph2D, { type ForceGraphMethods, type LinkObject, type NodeObject } from 'react-force-graph-2d'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import Autocomplete from '@mui/material/Autocomplete'
import TextField from '@mui/material/TextField'
import InputAdornment from '@mui/material/InputAdornment'
import CircularProgress from '@mui/material/CircularProgress'
import Switch from '@mui/material/Switch'
import ButtonBase from '@mui/material/ButtonBase'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import SearchIcon from '@mui/icons-material/Search'
import AddIcon from '@mui/icons-material/Add'
import RemoveIcon from '@mui/icons-material/Remove'
import CenterFocusStrongOutlinedIcon from '@mui/icons-material/CenterFocusStrongOutlined'
import LayersOutlinedIcon from '@mui/icons-material/LayersOutlined'
import CloseIcon from '@mui/icons-material/Close'
import OpenInNewIcon from '@mui/icons-material/OpenInNew'
import HubOutlinedIcon from '@mui/icons-material/HubOutlined'
import DarkModeOutlinedIcon from '@mui/icons-material/DarkModeOutlined'
import LightModeOutlinedIcon from '@mui/icons-material/LightModeOutlined'
import ArrowForwardIcon from '@mui/icons-material/ArrowForward'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import SwapHorizIcon from '@mui/icons-material/SwapHoriz'
import { api } from '../api'
import Marco from '../componentes/Marco'
import { Cuenta, FranjaTitulo } from '@qillqa/tiqsi'
import RestartAltIcon from '@mui/icons-material/RestartAlt'
import PictureAsPdfOutlinedIcon from '@mui/icons-material/PictureAsPdfOutlined'
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined'
import BadgeOutlinedIcon from '@mui/icons-material/BadgeOutlined'
import {
  LIENZO,
  TIPOS,
  atraccionAlCentro,
  coloresDe,
  dibujarEtiquetas,
  dibujarNodo as dibujar,
  dibujarColumnas,
  disponerRecorrido,
  fijado,
  guardarModo,
  enlacesDelRecorrido,
  idDe,
  modoGuardado,
  MODOS_MAPA,
  soltar,
  zonaNodo,
  radio,
  type Arista,
  type Columna,
  type DatosGrafo,
  type ModoMapa,
  type Nodo,
  type TemaMapa,
  type TipoNodo,
} from '../componentes/grafo/estilo'
import { MenuNodo, TarjetaNodo, focoDe, urlArchivo, useArchivos, useClicNodo, verDe, type MenuAbierto } from '../componentes/grafo/Interaccion'
import { ETIQUETA_ESTADO_PROYECTO } from '@qillqa/qillqasqa/publico'
import { RUTA_ESTADISTICAS, textoCorrespondencia, textoRecibidos, textoRespuesta, textoRespuestaRecibido } from '../correspondencia'
import { agruparConexiones, relacionImplicita, textoVinculos, type Conexion } from '../componentes/grafo/conexiones'
import InsightsOutlinedIcon from '@mui/icons-material/InsightsOutlined'

// Tipos, colores y dibujo: los comunes con la ventanita del mapa local.
const TEMA_GUARDADO = 'qillqa_mapa_tema'
// Cuántos vecinos se ven de un grupo antes de «Ver los N» (la ficha del Gobierno Regional tenía 72 seguidos).
const TOPE_GRUPO = 5

// --- página ----------------------------------------------------------------

export default function Mapa() {
  const navegar = useNavigate()
  const [consulta, setConsulta] = useSearchParams()
  const muiTema = useTheme()
  const celular = useMediaQuery(muiTema.breakpoints.down('md'))

  const [datosApi, setDatosApi] = useState<DatosGrafo | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    api<DatosGrafo>('/api/grafo')
      .then(setDatosApi)
      .catch((e) => setError(e instanceof Error ? e.message : 'No se pudo cargar el mapa.'))
  }, [])

  // Enfocado: los archivos de los documentos cercanos (firmado, cargos,
  // adjuntos, expediente) solo vienen con la vecindad (`?foco=`); se suman al
  // mapa mientras dure el enfoque. En el mapa completo serían miles de puntos.
  const foco = consulta.get('foco')
  const [archivosFoco, setArchivosFoco] = useState<DatosGrafo | null>(null)
  useEffect(() => {
    setArchivosFoco(null)
    if (!foco) return
    let vivo = true
    api<DatosGrafo>(`/api/grafo?foco=${encodeURIComponent(foco)}&saltos=2`)
      .then((v) => {
        if (!vivo) return
        const archivos = new Set(v.nodos.filter((n) => n.tipo === 'archivo').map((n) => n.id))
        setArchivosFoco({
          nodos: v.nodos.filter((n) => archivos.has(n.id)),
          aristas: v.aristas.filter((a) => archivos.has(idDe(a.target)) || archivos.has(idDe(a.source))),
        })
      })
      .catch(() => {})
    return () => {
      vivo = false
    }
  }, [foco])
  const datos = useMemo(() => {
    if (!datosApi || !archivosFoco) return datosApi
    return { nodos: [...datosApi.nodos, ...archivosFoco.nodos], aristas: [...datosApi.aristas, ...archivosFoco.aristas] }
  }, [datosApi, archivosFoco])

  // Arranca OSCURO aunque la aplicación esté en claro (Edison, 2026-10-28: «el Mapa de relaciones, de forma
  // predeterminada en modo oscuro»); si la persona eligió uno aquí, se respeta el suyo.
  const [tema, setTema] = useState<TemaMapa>(() => {
    try {
      const guardado = localStorage.getItem(TEMA_GUARDADO)
      return guardado === 'oscuro' || guardado === 'claro' ? guardado : 'oscuro'
    } catch {
      return 'oscuro'
    }
  })
  const L = LIENZO[tema]
  const colores = coloresDe(tema)

  // Capas (lo que se ve).
  const [tiposVisibles, setTiposVisibles] = useState<Set<TipoNodo>>(
    () => new Set(['proyecto', 'documento', 'externo', 'entrada', 'archivo', 'semana', 'persona', 'institucion', 'rendicion', 'caso']),
  )
  const [inferidas, setInferidas] = useState(true)
  const [copias, setCopias] = useState(false)
  const [sueltos, setSueltos] = useState(false)
  const [capasAbiertas, setCapasAbiertas] = useState(!celular)

  // Selección, cursor y enfoque (mapa local).
  const [seleccion, setSeleccion] = useState<Nodo | null>(null)
  const [encima, setEncima] = useState<Nodo | null>(null)
  const [tarjeta, setTarjeta] = useState<{ nodo: Nodo; x: number; y: number } | null>(null)
  const [menu, setMenu] = useState<MenuAbierto>(null)
  const [fijados, setFijados] = useState(0)
  const { ver, verNodo, descargar, aviso } = useArchivos()
  const [saltos, setSaltos] = useState<1 | 2>(1)
  // Enfocado en algo, «Recorrido» (ordenado, por defecto) o «Libre» (como Obsidian; 2026-11-08). Sin foco, siempre libre.
  const [modo, setModo] = useState<ModoMapa>(modoGuardado)

  // Lo visible, según capas y enfoque.
  const visible = useMemo(() => {
    if (!datos) return { nodes: [] as Nodo[], links: [] as Arista[], columnas: [] as Columna[], dibujo: [] as Arista[] }
    const equipo = tiposVisibles.has('usuario')
    let links = datos.aristas.filter(
      (a) =>
        (a.fiable || inferidas) &&
        (a.tipo !== 'copia' || copias) &&
        (a.tipo !== 'equipo' || equipo),
    )
    const porId = new Map(datos.nodos.map((n) => [n.id, n]))
    links = links.filter((a) => {
      const s = porId.get(idDe(a.source))
      const t = porId.get(idDe(a.target))
      return s && t && tiposVisibles.has(s.tipo) && tiposVisibles.has(t.tipo)
    })
    // «Trabaja en» solo acompaña: una persona cuya única relación visible es
    // su institución (p. ej. llegó por una copia, y las copias están ocultas)
    // quedaba flotando en pareja con ella.
    const conAlgoMas = new Set<string>()
    links.forEach((a) => {
      if (a.tipo !== 'trabaja_en') {
        conAlgoMas.add(idDe(a.source))
        conAlgoMas.add(idDe(a.target))
      }
    })
    links = links.filter((a) => a.tipo !== 'trabaja_en' || conAlgoMas.has(idDe(a.source)))
    let ids = new Set<string>()
    links.forEach((a) => {
      ids.add(idDe(a.source))
      ids.add(idDe(a.target))
    })
    if (foco && porId.has(foco)) {
      // Mapa local: el nodo y sus vecinos a 1 o 2 saltos.
      let frontera = new Set([foco])
      const cerca = new Set([foco])
      for (let i = 0; i < saltos; i++) {
        const nueva = new Set<string>()
        links.forEach((a) => {
          const s = idDe(a.source)
          const t = idDe(a.target)
          if (frontera.has(s) && !cerca.has(t)) nueva.add(t)
          if (frontera.has(t) && !cerca.has(s)) nueva.add(s)
        })
        nueva.forEach((x) => cerca.add(x))
        frontera = nueva
      }
      // Cada respuesta con su persona y su institución, aunque estén más allá de los saltos (2026-11-08).
      const respuestas = [...cerca].filter((x) => x.startsWith('entrada:') || x.startsWith('ext:'))
      links.forEach((a) => {
        const [s, t] = [idDe(a.source), idDe(a.target)]
        for (const [r, o] of [[s, t], [t, s]]) {
          if (respuestas.includes(r) && (o.startsWith('persona:') || o.startsWith('inst:'))) cerca.add(o)
        }
      })
      ids = cerca
      links = links.filter((a) => cerca.has(idDe(a.source)) && cerca.has(idDe(a.target)))
    }
    const nodes = datos.nodos.filter(
      (n) => tiposVisibles.has(n.tipo) && (ids.has(n.id) || (sueltos && !foco && (n.tipo === 'documento' || n.tipo === 'proyecto'))),
    )
    let columnas: Columna[] = []
    // Lo que se DIBUJA en el recorrido es la cadena (documento → firmado → cargo → respuesta); las conexiones de la ficha
    // siguen siendo las de los datos (`links`).
    let dibujo = links
    if (foco && porId.has(foco) && modo === 'recorrido' && nodes.length > 1) {
      columnas = disponerRecorrido(nodes, links, { dx: 130, dy: 34 })
      dibujo = enlacesDelRecorrido(nodes, links)
    } else {
      for (const n of datos.nodos) if (n.dispuesto) soltar(n)
    }
    return { nodes, links, columnas, dibujo }
  }, [datos, tiposVisibles, inferidas, copias, sueltos, foco, saltos, modo])
  const recorrido = visible.columnas.length > 0
  useEffect(() => {
    ajustado.current = false
    grafo.current?.d3ReheatSimulation()
    const t = window.setTimeout(() => grafo.current?.zoomToFit(400, 80), 120)
    return () => window.clearTimeout(t)
  }, [modo])  // eslint-disable-line react-hooks/exhaustive-deps

  // Vecinos de cada nodo visible (para iluminar y para la ficha).
  const vecinos = useMemo(() => {
    const m = new Map<string, { nodo: string; arista: Arista; sale: boolean }[]>()
    visible.links.forEach((a) => {
      const s = idDe(a.source)
      const t = idDe(a.target)
      if (!m.has(s)) m.set(s, [])
      if (!m.has(t)) m.set(t, [])
      m.get(s)!.push({ nodo: t, arista: a, sale: true })
      m.get(t)!.push({ nodo: s, arista: a, sale: false })
    })
    return m
  }, [visible])
  const porId = useMemo(() => new Map((datos?.nodos ?? []).map((n) => [n.id, n])), [datos])

  const activo = encima ?? seleccion
  const iluminados = useMemo(() => {
    if (!activo) return null
    return new Set([activo.id, ...(vecinos.get(activo.id) ?? []).map((v) => v.nodo)])
  }, [activo, vecinos])

  // Tamaño del lienzo: el del contenedor.
  const contenedor = useRef<HTMLDivElement>(null)
  const [tam, setTam] = useState({ ancho: 800, alto: 600 })
  // En el recorrido los puntos ya están en su lugar: la vista se encaja cuando cambian los datos o el lienzo.
  useEffect(() => {
    if (!recorrido) return
    const t = window.setTimeout(() => grafo.current?.zoomToFit(400, 90), 150)
    return () => window.clearTimeout(t)
  }, [recorrido, visible, tam.ancho, tam.alto])
  useEffect(() => {
    const el = contenedor.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setTam({ ancho: e.contentRect.width, alto: e.contentRect.height }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const grafo = useRef<ForceGraphMethods<NodeObject<Nodo>, LinkObject<Nodo, Arista>>>()
  // La física: un poco más de separación que la de fábrica, para que respire;
  // la repulsión no alcanza lejos y una atracción leve al centro sujeta lo
  // suelto: lo que se aparta a mano no arrastra todo ni sale volando.
  useEffect(() => {
    const g = grafo.current
    if (!g) return
    g.d3Force('charge')?.strength(-42).distanceMax(320)
    g.d3Force('link')?.distance((l: Arista) => (l.fiable ? 34 : 46))
    g.d3Force('atraer', atraccionAlCentro(0.02))
  }, [datos])
  const ajustado = useRef(false)
  useEffect(() => {
    ajustado.current = false
  }, [foco, tiposVisibles, inferidas, copias])

  const irA = useCallback((n: Nodo, zoom = 2.6) => {
    setSeleccion(n)
    if (n.x !== undefined && n.y !== undefined) {
      grafo.current?.centerAt(n.x, n.y, 700)
      grafo.current?.zoom(zoom, 700)
    }
  }, [])

  const enfocar = (id: string | null) => {
    const c = new URLSearchParams(consulta)
    if (id) c.set('foco', id)
    else c.delete('foco')
    setConsulta(c, { replace: true })
  }

  // Llega con ?foco: seleccionarlo cuando haya datos.
  useEffect(() => {
    if (foco && porId.has(foco)) setSeleccion(porId.get(foco)!)
  }, [foco, porId])

  const cambiarTema = () => {
    const t = tema === 'oscuro' ? 'claro' : 'oscuro'
    setTema(t)
    try {
      localStorage.setItem(TEMA_GUARDADO, t)
    } catch {
      /* solo esta vez */
    }
  }

  // --- dibujo de cada nodo y, aparte, de los rótulos ------------------------
  const dibujarNodo = useCallback(
    (nodo: NodeObject<Nodo>, ctx: CanvasRenderingContext2D, escala: number) => {
      const n = nodo as Nodo
      dibujar(n, ctx, escala, {
        colores,
        lienzo: L,
        apagado: iluminados !== null && !iluminados.has(n.id),
        elegido: seleccion?.id === n.id,
        tema,
      })
    },
    [iluminados, seleccion, colores, L, tema],
  )
  const dibujarRotulos = useCallback(
    (ctx: CanvasRenderingContext2D, escala: number) => {
      if (visible.columnas.length) dibujarColumnas(visible.columnas, ctx, escala, L)
      dibujarEtiquetas(visible.nodes, ctx, escala, {
        lienzo: L,
        rotular: (n) =>
          (iluminados === null || iluminados.has(n.id)) &&
          (escala > 1.7 || iluminados !== null || n.grado >= 12 || n.tipo === 'proyecto'),
        siempre: new Set([seleccion?.id, encima?.id, foco].filter((x): x is string => !!x)),
      })
    },
    [visible, iluminados, seleccion, encima, foco, L],
  )

  // --- puntos fijados a mano ---------------------------------------------------
  const contarFijados = () => setFijados(visible.nodes.filter(fijado).length)
  const soltarNodo = (n: Nodo) => {
    soltar(n)
    contarFijados()
    grafo.current?.d3ReheatSimulation()
  }
  const reordenar = () => {
    if (recorrido) disponerRecorrido(visible.nodes, visible.links, { dx: 130, dy: 34 })
    else datos?.nodos.forEach(soltar)
    setFijados(0)
    grafo.current?.d3ReheatSimulation()
  }
  // Pulsar elige el nodo (su ficha); pulsar el ya elegido abre sus acciones.
  const { alClic, marcarArrastre } = useClicNodo((n, e) => {
    if (seleccion?.id === n.id) setMenu({ nodo: n, x: e.clientX, y: e.clientY })
    else irA(n, Math.max(grafo.current?.zoom() ?? 1, 2))
  }, soltarNodo)

  const resaltada = (a: Arista) => activo !== null && (idDe(a.source) === activo.id || idDe(a.target) === activo.id)

  // --- ficha del nodo elegido -------------------------------------------------
  const conexiones = useMemo(() => {
    if (!seleccion) return []
    return (vecinos.get(seleccion.id) ?? [])
      .map((v) => ({ ...v, otro: porId.get(v.nodo)! }))
      .filter((v) => v.otro)
      .sort((p, q) => Number(q.arista.fiable) - Number(p.arista.fiable) || p.otro.tipo.localeCompare(q.otro.tipo))
  }, [seleccion, vecinos, porId])

  // Agrupadas (2026-12-08, Edison: «agrupar esas conexiones de manera sistemática… contabilidad exacta de ambas
  // partes»): un vínculo por nodo, en grupos con su cuenta (componentes/grafo/conexiones.ts).
  const grupos = useMemo(() => (seleccion ? agruparConexiones(seleccion, conexiones) : []), [seleccion, conexiones])
  const vinculos = useMemo(() => grupos.reduce((n, g) => n + g.items.length, 0), [grupos])
  const [abiertos, setAbiertos] = useState<string[]>([])
  useEffect(() => setAbiertos([]), [seleccion?.id])

  const cuenta = useMemo(() => {
    const c: Record<string, number> = {}
    datos?.nodos.forEach((n) => {
      c[n.tipo] = (c[n.tipo] ?? 0) + 1
    })
    return c
  }, [datos])

  // En qué anda cada vecino: un oficio, si lo respondieron; un recibido, si ya se respondió; y, si aún no se
  // envía, su estado. Una línea tenue, sin pastillas (docs/decisiones.md §Nada de nubes de pastillas).
  const situacionDe = (n: Nodo) =>
    n.tipo === 'entrada'
      ? textoRespuestaRecibido(n.respuesta)
      : n.respuesta
        ? textoRespuesta(n.respuesta)
        : n.tipo === 'documento' && n.estado
          ? n.estado.replace(/_/g, ' ').toLowerCase()
          : ''
  const filaConexion = (c: Conexion, grupo = '') => (
    <ButtonBase
      key={c.nodo.id}
      onClick={() => irA(c.nodo)}
      onMouseEnter={() => setEncima(c.nodo)}
      onMouseLeave={() => setEncima(null)}
      sx={{ display: 'flex', width: '100%', justifyContent: 'flex-start', alignItems: 'flex-start', gap: 1, py: 0.75, px: 0.75, borderRadius: 1.5, textAlign: 'left', '&:hover': { bgcolor: L.borde } }}
    >
      {c.sentido === 'sale' ? (
        <ArrowForwardIcon sx={{ fontSize: 14, color: L.tenue, mt: 0.4 }} />
      ) : c.sentido === 'entra' ? (
        <ArrowBackIcon sx={{ fontSize: 14, color: L.tenue, mt: 0.4 }} />
      ) : (
        <SwapHorizIcon sx={{ fontSize: 14, color: L.tenue, mt: 0.4 }} />
      )}
      <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: colores[c.nodo.tipo], mt: 0.7, flexShrink: 0 }} />
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Typography sx={{ fontSize: 13, fontWeight: 600 }} noWrap>{c.nodo.etiqueta}</Typography>
        <Typography sx={{ fontSize: 12, color: L.tenue }} noWrap>
          {/* El destinatario y la copia SIEMPRE salen del texto: decir «inferida» en cada fila de esos grupos no
              distingue nada y le quita sitio al asunto (la línea punteada del mapa ya lo dice). */}
          {(relacionImplicita(grupo)
            ? [situacionDe(c.nodo), c.nodo.titulo]
            : [situacionDe(c.nodo), textoVinculos(c), c.nodo.titulo]
          ).filter(Boolean).join(' · ')}
        </Typography>
      </Box>
    </ButtonBase>
  )

  const panel = {
    bgcolor: L.panel,
    color: L.texto,
    border: '1px solid',
    borderColor: L.borde,
    borderRadius: '16px',
    backdropFilter: 'blur(14px) saturate(140%)',
    WebkitBackdropFilter: 'blur(14px) saturate(140%)',
    boxShadow: L.sombra,
  } as const

  return (
    <Marco modulo="mapa" sinBarraInferior={false}>
      <Box ref={contenedor} onContextMenu={(e) => e.preventDefault()} sx={{ flex: 1, position: 'relative', overflow: 'hidden', background: L.fondo, minHeight: 360 }}>
        {!datos && !error && (
          <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: L.tenue }}>
            <Box sx={{ textAlign: 'center' }}>
              <CircularProgress size={28} sx={{ color: L.acento }} />
              <Typography sx={{ mt: 1.5, fontSize: 13 }}>Trazando las relaciones…</Typography>
            </Box>
          </Box>
        )}
        {error && (
          <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: L.texto, p: 3 }}>
            <Typography>{error}</Typography>
          </Box>
        )}
        {datos && (
          <ForceGraph2D
            ref={grafo}
            width={tam.ancho}
            height={tam.alto}
            graphData={{ nodes: visible.nodes, links: visible.dibujo } as { nodes: NodeObject<Nodo>[]; links: LinkObject<Nodo, Arista>[] }}
            backgroundColor="rgba(0,0,0,0)"
            nodeId="id"
            nodeRelSize={4}
            nodeVal={(n) => radio(n as Nodo) / 2}
            nodeCanvasObject={dibujarNodo}
            onRenderFramePost={dibujarRotulos}
            nodePointerAreaPaint={(n, color, ctx) => zonaNodo(n as Nodo, color, ctx)}
            nodeLabel={() => ''}
            linkColor={(l) => (resaltada(l as Arista) ? L.lineaViva : iluminados ? `${L.texto}0D` : L.linea)}
            linkWidth={(l) => (resaltada(l as Arista) ? 1.6 : (l as Arista).fiable ? 0.9 : 0.6)}
            linkLineDash={(l) => ((l as Arista).fiable ? null : [3, 3])}
            linkDirectionalParticles={(l) => (resaltada(l as Arista) ? 2 : 0)}
            linkDirectionalParticleWidth={1.6}
            linkDirectionalParticleSpeed={0.005}
            linkDirectionalParticleColor={() => L.particula}
            linkDirectionalArrowLength={recorrido ? 4 : 0}
            linkDirectionalArrowRelPos={0.94}
            linkDirectionalArrowColor={() => L.lineaViva}
            cooldownTicks={recorrido ? 2 : 180}
            onEngineStop={() => {
              if (!ajustado.current) {
                ajustado.current = true
                grafo.current?.zoomToFit(600, foco ? 80 : 50)
              }
            }}
            onNodeHover={(n) => {
              const nodo = (n as Nodo) ?? null
              setEncima(nodo)
              const p = nodo && grafo.current?.graph2ScreenCoords(nodo.x ?? 0, nodo.y ?? 0)
              setTarjeta(nodo && p ? { nodo, x: p.x, y: p.y } : null)
              if (contenedor.current) contenedor.current.style.cursor = n ? 'pointer' : 'grab'
            }}
            onNodeClick={(n, e) => alClic(n as Nodo, e)}
            onNodeRightClick={(n, e) => setMenu({ nodo: n as Nodo, x: e.clientX, y: e.clientY })}
            onNodeDrag={() => {
              marcarArrastre()
              setTarjeta(null)
            }}
            onNodeDragEnd={(n) => {
              // Donde se suelta, se queda; sus vecinos se siguen acomodando.
              n.fx = n.x
              n.fy = n.y
              ;(n as Nodo).dispuesto = false
              marcarArrastre()
              contarFijados()
            }}
            // d3-zoom avisa al instante cuando cambian width/height (force-graph
            // reencuadra con translateBy) y react-kapsule aplica esas props DURANTE
            // el render de ForceGraph2D: un setState aquí daba «Cannot update a
            // component (Mapa) while rendering…». Se difiere al terminar el render.
            onZoom={() => queueMicrotask(() => setTarjeta(null))}
            onBackgroundClick={() => setSeleccion(null)}
            enableNodeDrag
          />
        )}

        {/* Arriba: la franja del módulo (su nombre, lo que hay a la vista, el buscador y las capas) y, debajo, las capas.
            Va con la paleta del lienzo, que tiene su propio modo claro y oscuro. */}
        {datos && (
          <Box sx={{ position: 'absolute', top: 12, left: 12, right: { xs: 12, md: seleccion ? 384 : 12 }, bottom: { xs: 76, md: 16 }, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 1, zIndex: 2, pointerEvents: 'none', '& > *': { pointerEvents: 'auto' } }}>
          <FranjaTitulo titulo="Mapa de relaciones"
            contexto={<Box component="span" sx={{ color: L.tenue, '& b': { color: L.texto, fontWeight: 600 } }}>
              <b><Cuenta n={visible.nodes.length} /></b> nodos · <b><Cuenta n={visible.links.length} /></b> conexiones a la vista
            </Box>}
            sx={{ ...panel, borderRadius: { xs: '20px', md: '28px' }, alignSelf: 'stretch', flexShrink: 0, py: { xs: 1.25, md: 1.5 }, '& h2': { fontSize: { xs: 22, sm: 26, md: 30 } } }}>
          <Box sx={{ display: 'flex', gap: 1, width: { xs: '100%', md: 400 } }}>
            <Autocomplete
              sx={{ flex: 1 }}
              size="small"
              options={datos.nodos}
              getOptionLabel={(n) => n.etiqueta}
              filterOptions={(ops, { inputValue }) => {
                const q = inputValue.trim().toLowerCase()
                if (q.length < 2) return []
                return ops.filter((n) => `${n.etiqueta} ${n.titulo}`.toLowerCase().includes(q)).slice(0, 12)
              }}
              onChange={(_, n) => {
                if (!n) return
                if (!visible.nodes.includes(n)) {
                  // Fuera de lo visible: se enfoca su vecindad.
                  enfocar(n.id)
                  setSeleccion(n)
                } else irA(n)
              }}
              noOptionsText="Escriba al menos dos letras"
              renderOption={(props, n) => (
                <Box component="li" {...props} key={n.id} sx={{ display: 'flex', gap: 1, alignItems: 'flex-start !important' }}>
                  <Box sx={{ width: 9, height: 9, borderRadius: '50%', bgcolor: colores[n.tipo], mt: 0.75, flexShrink: 0 }} />
                  <Box sx={{ minWidth: 0 }}>
                    <Typography sx={{ fontSize: 14, fontWeight: 600 }} noWrap>{n.etiqueta}</Typography>
                    <Typography sx={{ fontSize: 12, color: 'text.secondary' }} noWrap>{n.subtipo}{n.titulo ? ` · ${n.titulo}` : ''}</Typography>
                  </Box>
                </Box>
              )}
              renderInput={(p) => (
                <TextField
                  {...p}
                  placeholder="Buscar un documento, persona, institución…"
                  InputProps={{ ...p.InputProps, startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" sx={{ color: L.tenue }} /></InputAdornment> }}
                  sx={{ '& .MuiOutlinedInput-root': { ...panel, boxShadow: 'none', borderRadius: '24px', color: L.texto }, '& fieldset': { border: 'none' }, '& input::placeholder': { color: L.tenue, opacity: 1 } }}
                />
              )}
            />
            <Tooltip title={capasAbiertas ? 'Ocultar capas' : 'Capas: qué se ve'}>
              <IconButton onClick={() => setCapasAbiertas((v) => !v)} aria-pressed={capasAbiertas} sx={{ ...panel, boxShadow: 'none', borderRadius: '50%', width: 40, height: 40, color: L.texto }}>
                <LayersOutlinedIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Box>
          </FranjaTitulo>

        {/* Capas. */}
        {capasAbiertas && (
          <Box sx={{ ...panel, width: { xs: '100%', sm: 290 }, p: 2, minHeight: 0, overflowY: 'auto' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
              <HubOutlinedIcon sx={{ fontSize: 18, color: L.acento }} />
              <Typography sx={{ fontSize: 13, fontWeight: 700, flex: 1 }}>Capas: qué se ve</Typography>
              {celular && (
                <IconButton size="small" onClick={() => setCapasAbiertas(false)} sx={{ color: L.tenue }}><CloseIcon fontSize="small" /></IconButton>
              )}
            </Box>
            {TIPOS.filter((t) => cuenta[t.tipo]).map((t) => {
              const on = tiposVisibles.has(t.tipo)
              return (
                <ButtonBase
                  key={t.tipo}
                  onClick={() =>
                    setTiposVisibles((prev) => {
                      const s = new Set(prev)
                      if (s.has(t.tipo)) s.delete(t.tipo)
                      else s.add(t.tipo)
                      return s
                    })
                  }
                  sx={{ display: 'flex', width: '100%', justifyContent: 'flex-start', gap: 1.25, py: 0.6, px: 0.75, borderRadius: 1.5, opacity: on ? 1 : 0.45, '&:hover': { bgcolor: L.borde } }}
                >
                  <Box sx={{ width: 10, height: 10, borderRadius: t.tipo === 'institucion' ? 0.5 : '50%', transform: t.tipo === 'institucion' ? 'rotate(45deg)' : 'none', bgcolor: colores[t.tipo], boxShadow: 'none' }} />
                  <Typography sx={{ fontSize: 13, flex: 1, textAlign: 'left' }}>{t.nombre}</Typography>
                  <Typography sx={{ fontSize: 12, color: L.tenue }}>{cuenta[t.tipo]}</Typography>
                </ButtonBase>
              )
            })}
            <Box sx={{ height: '1px', bgcolor: L.borde, my: 1.25 }} />
            {[
              { v: inferidas, set: setInferidas, t: 'Relaciones inferidas', d: 'Destinatario, copia o referencia que coinciden con el directorio u otro documento.' },
              { v: copias, set: setCopias, t: 'Copias (c.c.)', d: 'Las copias de rutina (Oficialía, Mesa Directiva) unen casi todo con casi todo.' },
              { v: sueltos, set: setSueltos, t: 'Mostrar lo que no se conecta', d: 'Documentos y proyectos sin ninguna relación todavía.' },
            ].map((o) => (
              <Tooltip key={o.t} title={o.d} placement="right">
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', pl: 0.75 }}>
                  <Typography sx={{ fontSize: 13 }}>{o.t}</Typography>
                  <Switch
                    size="small"
                    checked={o.v}
                    onChange={(e) => o.set(e.target.checked)}
                    sx={{
                      '& .MuiSwitch-switchBase.Mui-checked': { color: L.acento },
                      '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': { bgcolor: L.acento, opacity: 0.5 },
                      '& .MuiSwitch-track': { bgcolor: L.tenue },
                    }}
                  />
                </Box>
              </Tooltip>
            ))}
            <Typography sx={{ fontSize: 12, color: L.tenue, mt: 1, lineHeight: 1.45 }} title="Arrastre un punto para fijarlo; doble clic lo suelta. Clic derecho: acciones.">
              Continua: relación guardada; punteada: inferida; tamaño: cuántas conexiones tiene.
            </Typography>
          </Box>
        )}
          </Box>
        )}

        {/* Mapa local activo. */}
        {foco && datos && porId.has(foco) && (
          <Box sx={{ ...panel, position: 'absolute', bottom: { xs: 76, md: 16 }, left: '50%', transform: 'translateX(-50%)', display: 'flex', alignItems: 'center', gap: 1, px: 1.5, py: 0.75, zIndex: 3, borderRadius: '24px' }}>
            <CenterFocusStrongOutlinedIcon sx={{ fontSize: 18, color: L.acento }} />
            <Typography sx={{ fontSize: 13, whiteSpace: 'nowrap', maxWidth: { xs: 120, sm: 280 }, overflow: 'hidden', textOverflow: 'ellipsis' }}>Vecindad de {porId.get(foco)?.etiqueta}</Typography>
            <ToggleButtonGroup size="small" exclusive value={saltos} onChange={(_, v) => v && setSaltos(v)} sx={{ bgcolor: 'transparent', '& .MuiToggleButton-root': { color: L.tenue, borderColor: L.borde, py: 0.1, px: 1, fontSize: 12 }, '& .Mui-selected': { color: `${L.texto} !important`, bgcolor: `${L.acento}2E !important` } }}>
              <ToggleButton value={1}>1 salto</ToggleButton>
              <ToggleButton value={2}>2 saltos</ToggleButton>
            </ToggleButtonGroup>
            <ToggleButtonGroup size="small" exclusive value={modo} onChange={(_, v: ModoMapa | null) => { if (v) { setModo(v); guardarModo(v) } }}
              sx={{ bgcolor: 'transparent', '& .MuiToggleButton-root': { color: L.tenue, borderColor: L.borde, py: 0.1, px: 1, fontSize: 12, textTransform: 'none' }, '& .Mui-selected': { color: `${L.texto} !important`, bgcolor: `${L.acento}2E !important` } }}>
              {MODOS_MAPA.map((m) => <ToggleButton key={m.v} value={m.v} title={m.titulo}>{m.t}</ToggleButton>)}
            </ToggleButtonGroup>
            <Button size="small" onClick={() => enfocar(null)} sx={{ color: L.acento, textTransform: 'none' }}>Ver todo</Button>
          </Box>
        )}

        {/* Zoom y tema. */}
        {datos && (
          <Box sx={{ ...panel, position: 'absolute', right: 12, bottom: { xs: seleccion ? 'calc(52vh + 12px)' : 76, md: 16 }, display: 'flex', flexDirection: 'column', p: 0.5, zIndex: 2, borderRadius: '20px' }}>
            {[
              { t: 'Acercar', i: <AddIcon fontSize="small" />, f: () => grafo.current?.zoom((grafo.current?.zoom() ?? 1) * 1.4, 300) },
              { t: 'Alejar', i: <RemoveIcon fontSize="small" />, f: () => grafo.current?.zoom((grafo.current?.zoom() ?? 1) / 1.4, 300) },
              { t: 'Ver todo el mapa', i: <CenterFocusStrongOutlinedIcon fontSize="small" />, f: () => grafo.current?.zoomToFit(500, 50) },
              ...(fijados > 0
                ? [{ t: `Reordenar: soltar ${fijados === 1 ? 'el punto fijado' : `los ${fijados} puntos fijados`}`, i: <RestartAltIcon fontSize="small" />, f: reordenar }]
                : []),
              { t: tema === 'oscuro' ? 'Modo claro' : 'Modo oscuro', i: tema === 'oscuro' ? <LightModeOutlinedIcon fontSize="small" /> : <DarkModeOutlinedIcon fontSize="small" />, f: cambiarTema },
            ].map((b) => (
              <Tooltip key={b.t} title={b.t} placement="left">
                <IconButton size="small" onClick={b.f} sx={{ color: L.texto }}>{b.i}</IconButton>
              </Tooltip>
            ))}
          </Box>
        )}

        {/* Ficha del nodo elegido: a la derecha en escritorio, abajo en el celular. */}
        {seleccion && (
          <Box
            sx={{
              ...panel,
              position: 'absolute', zIndex: 3, p: 2, overflowY: 'auto',
              ...(celular
                ? { left: 8, right: 8, bottom: 8, maxHeight: '52vh', borderRadius: '20px' }
                : { top: 12, right: 12, width: 360, maxHeight: 'calc(100% - 24px)', borderRadius: '20px' }),
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
              <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: colores[seleccion.tipo], mt: 0.7, flexShrink: 0 }} />
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography sx={{ fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase', color: L.tenue, fontWeight: 600 }}>
                  {seleccion.subtipo}
                  {seleccion.estado ? ` · ${ETIQUETA_ESTADO_PROYECTO[seleccion.estado] ?? seleccion.estado.replace(/_/g, ' ').toLowerCase()}` : ''}
                </Typography>
                <Typography sx={{ fontSize: 16, fontWeight: 700, lineHeight: 1.3, mt: 0.25 }}>{seleccion.etiqueta}</Typography>
              </Box>
              <IconButton size="small" onClick={() => setSeleccion(null)} sx={{ color: L.tenue, mt: -0.5 }}><CloseIcon fontSize="small" /></IconButton>
            </Box>
            {seleccion.titulo && <Typography sx={{ fontSize: 14, color: L.texto, opacity: 0.85, mt: 1, lineHeight: 1.5 }}>{seleccion.titulo}</Typography>}
            {(seleccion.fecha || seleccion.institucion) && (
              <Typography sx={{ fontSize: 12, color: L.tenue, mt: 0.75 }}>
                {[seleccion.institucion, seleccion.fecha].filter(Boolean).join(' · ')}
              </Typography>
            )}
            {/* Correspondencia: lo mismo que Estadísticas (src/correspondencia.ts). Desde el 2026-12-08, las DOS
                direcciones: lo que se le envió y lo que mandó, cada una en su línea. */}
            {[
              textoCorrespondencia(seleccion.correspondencia),
              textoRecibidos(seleccion.recibidos),
              seleccion.tipo === 'entrada' ? textoRespuestaRecibido(seleccion.respuesta) : textoRespuesta(seleccion.respuesta),
            ].filter(Boolean).map((linea) => (
              <Typography key={linea} sx={{ fontSize: 13, color: L.texto, mt: 0.75 }}>{linea}</Typography>
            ))}
            <Box sx={{ display: 'flex', gap: 1, mt: 1.5, flexWrap: 'wrap' }}>
              {seleccion.tipo === 'archivo' && seleccion.archivo && (
                <>
                  <Button size="small" variant="contained" startIcon={<PictureAsPdfOutlinedIcon />} onClick={() => void ver(seleccion.archivo!)} sx={{ textTransform: 'none', bgcolor: L.acento, color: L.sobreAcento, '&:hover': { bgcolor: L.acento, filter: 'brightness(1.08)' } }}>
                    Ver
                  </Button>
                  <Button size="small" variant="outlined" startIcon={<DownloadOutlinedIcon />} onClick={() => void descargar(seleccion.archivo!, seleccion.nombre ?? '')} sx={{ textTransform: 'none', color: L.texto, borderColor: L.borde }}>
                    Descargar
                  </Button>
                  {seleccion.documento && (
                    <Button size="small" variant="outlined" startIcon={<OpenInNewIcon />} data-ruta={`/documentos/${seleccion.documento}`} onClick={() => navegar(`/documentos/${seleccion.documento}`)} sx={{ textTransform: 'none', color: L.texto, borderColor: L.borde }}>
                      Su documento
                    </Button>
                  )}
                </>
              )}
              {/* «Ver» primero, en una ventana encima del mapa (2026-11-14): el PDF de un oficio o de un recibido, la ficha de
                  una persona o de una institución. «Abrir» lleva a su módulo; es la acción rellena solo si no hay qué ver. */}
              {seleccion.tipo !== 'archivo' && verDe(seleccion) && (
                <Button size="small" variant="contained" startIcon={verDe(seleccion)!.tipo === 'pdf' ? <PictureAsPdfOutlinedIcon /> : <BadgeOutlinedIcon />} onClick={() => verNodo(seleccion)} sx={{ textTransform: 'none', bgcolor: L.acento, color: L.sobreAcento, '&:hover': { bgcolor: L.acento, filter: 'brightness(1.08)' } }}>
                  {verDe(seleccion)!.texto}
                </Button>
              )}
              {seleccion.ruta && (
                <Button size="small" variant={seleccion.tipo !== 'archivo' && verDe(seleccion) ? 'outlined' : 'contained'} startIcon={<OpenInNewIcon />} onClick={() => navegar(seleccion.ruta!)}
                  sx={seleccion.tipo !== 'archivo' && verDe(seleccion)
                    ? { textTransform: 'none', color: L.texto, borderColor: L.borde }
                    : { textTransform: 'none', bgcolor: L.acento, color: L.sobreAcento, '&:hover': { bgcolor: L.acento, filter: 'brightness(1.08)' } }}>
                  Abrir
                </Button>
              )}
              {seleccion.tipo === 'entrada' && urlArchivo(seleccion) && (
                <Button size="small" variant="outlined" startIcon={<DownloadOutlinedIcon />} onClick={() => void descargar(urlArchivo(seleccion)!)} sx={{ textTransform: 'none', color: L.texto, borderColor: L.borde }}>
                  Descargar
                </Button>
              )}
              {(seleccion.correspondencia?.enviados || seleccion.recibidos?.recibidos || seleccion.respuesta) && (
                <Button size="small" variant="outlined" startIcon={<InsightsOutlinedIcon />} onClick={() => navegar(RUTA_ESTADISTICAS)} sx={{ textTransform: 'none', color: L.texto, borderColor: L.borde }}>
                  Estadísticas
                </Button>
              )}
              {foco !== seleccion.id && seleccion.tipo !== 'archivo' && (
                <Button size="small" variant="outlined" startIcon={<CenterFocusStrongOutlinedIcon />} onClick={() => enfocar(seleccion.id)} sx={{ textTransform: 'none', color: L.texto, borderColor: L.borde }}>
                  Enfocar
                </Button>
              )}
            </Box>
            <Typography sx={{ fontSize: 12, fontWeight: 700, color: L.tenue, mt: 2, mb: 0.5, letterSpacing: 0.4, textTransform: 'uppercase' }}>
              Conexiones ({vinculos})
            </Typography>
            {vinculos === 0 && (
              <Typography sx={{ fontSize: 13, color: L.tenue }}>Sin conexiones con las capas que están a la vista.</Typography>
            )}
            {/* Por grupos (2026-12-08): cada uno con su cuenta y, si es largo, los primeros; «Ver los N» abre el
                resto sin salir de la ficha. El grupo entero cabe si son pocos más que el tope. */}
            {grupos.map((g, i) => {
              const abierto = abiertos.includes(g.clave)
              const todos = abierto || g.items.length <= TOPE_GRUPO + 2
              return (
                <Box key={g.clave} sx={{ mt: 1.25, pt: i ? 1.25 : 0, borderTop: i ? '1px solid' : 0, borderColor: L.borde }}>
                  <Typography sx={{ fontSize: 11, fontWeight: 700, color: L.tenue, letterSpacing: 0.4, px: 0.75 }}>
                    {g.titulo} ({g.items.length}){g.nota ? ` · ${g.nota}` : ''}
                  </Typography>
                  {(todos ? g.items : g.items.slice(0, TOPE_GRUPO)).map((c) => filaConexion(c, g.clave))}
                  {!todos && (
                    <ButtonBase
                      onClick={() => setAbiertos((x) => [...x, g.clave])}
                      sx={{ display: 'block', width: '100%', textAlign: 'left', px: 0.75, py: 0.5, borderRadius: 1.5, fontSize: 12, color: L.acento, '&:hover': { bgcolor: L.borde } }}
                    >
                      Ver los {g.items.length}
                    </ButtonBase>
                  )}
                </Box>
              )
            })}
          </Box>
        )}

        {/* Tarjeta del nodo bajo el cursor (no la del elegido: ya tiene su ficha). */}
        {tarjeta && !menu && tarjeta.nodo.id !== seleccion?.id && (
          <TarjetaNodo
            nodo={tarjeta.nodo}
            x={tarjeta.x}
            y={tarjeta.y}
            ancho={tam.ancho}
            lienzo={L}
            formatoEstado={(e) => ETIQUETA_ESTADO_PROYECTO[e] ?? e.replace(/_/g, ' ').toLowerCase()}
            pista="Clic: ficha · clic derecho: acciones"
          />
        )}
        <MenuNodo
          menu={menu}
          cerrar={() => setMenu(null)}
          navegar={navegar}
          verNodo={verNodo}
          descargar={(u, nombre) => void descargar(u, nombre)}
          alEnfocar={(n) => enfocar(focoDe(n))}
          enMapaCompleto
          alSoltar={soltarNodo}
        />
        {aviso}
      </Box>
    </Marco>
  )
}
