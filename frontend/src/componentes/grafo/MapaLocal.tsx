/**
 * MapaLocal — la ventanita del mapa de relaciones dentro de una página (Edison
 * 2026-10-05: «como la ventanita de Obsidian, para casos específicos»): el
 * elemento al centro y lo que está conectado con él, a 1 salto, con los
 * archivos de sus documentos (firmado, cargos de recepción, adjuntos,
 * expediente). Pasar el cursor muestra una tarjeta con qué es; pulsar un punto
 * abre su menú, con «Ver» primero (su PDF o su ficha, en una ventana tipo Zen
 * encima de la página) y «Abrir» (su módulo) después; un archivo se ve al
 * pulsarlo; arrastrar un punto lo deja fijo donde se suelta (doble clic o
 * «Reordenar» lo sueltan). «Ampliar» abre este mismo mapa, grande, en una
 * ventana tipo Zen (2026-11-14, Edison: «que no saque a la persona de donde
 * está»); desde ahí, «Mapa completo» lleva a /mapa?foco=… para quien lo quiera.
 *
 * Pide solo la vecindad (`GET /api/grafo?foco=`); el dibujo y la interacción
 * son los del mapa completo (componentes/grafo/estilo.ts e Interaccion.tsx),
 * en el tema claro.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import ForceGraph2D, { type ForceGraphMethods, type LinkObject, type NodeObject } from 'react-force-graph-2d'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import CircularProgress from '@mui/material/CircularProgress'
import OpenInFullIcon from '@mui/icons-material/OpenInFull'
import HubOutlinedIcon from '@mui/icons-material/HubOutlined'
import RestartAltIcon from '@mui/icons-material/RestartAlt'
import CloseIcon from '@mui/icons-material/Close'
import { api } from '../../api'
import { MODO } from '../../paleta'
import {
  ARCHIVOS,
  LIENZO,
  MODOS_LOCALES,
  clavarEnPuestos,
  puestosDe,
  atraccionAlCentro,
  coloresDe,
  dibujarColumnas,
  dibujarEtiquetas,
  dibujarNodo,
  disponerRecorrido,
  fijado,
  guardarModo,
  enlacesDelRecorrido,
  modoGuardado,
  soltar,
  zonaNodo,
  curvaDe,
  dibujarTrama,
  idDe,
  type Arista,
  type Columna,
  type DatosGrafo,
  type ModoMapa,
  type Nodo,
  type TipoNodo,
} from './estilo'
import { Segmentado } from '@qillqa/tiqsi/estilo'
import IconoForma from './IconoForma'
import {
  EVENTO_REFERENCIAS,
  EVENTO_RELACIONES,
  nodoDe,
  type AtributosReferencia,
  type DetalleReferencias,
} from '../../extensiones/consultaReferencias'

// Tipo de punto y rótulo de una cita aún sin guardar, según a qué apunta.
const TIPO_DE: Record<string, TipoNodo> = {
  documento: 'documento', proyecto: 'proyecto', semana: 'semana', pedido: 'pedido',
  persona: 'persona', institucion: 'institucion', norma: 'norma', libro: 'libro', entrada: 'entrada',
}
const SUBTIPO: Record<string, string> = {
  documento: 'Documento', proyecto: 'Proyecto de ley', semana: 'Semana de representación', pedido: 'Pedido',
  persona: 'Persona', institucion: 'Institución', norma: 'Norma', libro: 'Libro (biblioteca)', entrada: 'Documento recibido',
}
import { MenuNodo, TarjetaNodo, urlArchivo, useArchivos, useClicNodo, type MenuAbierto } from './Interaccion'

// El mapa local va en el modo de la aplicación (2026-10-19, apariencia oscura).
const L = LIENZO[MODO]
const COLORES = coloresDe(MODO)

/** «gobierno_regional» → «Gobierno regional» (la leyenda nunca muestra una clave). */
const legible = (t: string) => {
  const s = t.replace(/_/g, ' ').trim()
  return s ? s[0].toUpperCase() + s.slice(1) : s
}

export default function MapaLocal({ foco, alto: altoBase = 220, titulo = 'Relaciones', ampliado = false, alSalir }: {
  foco: string
  alto?: number
  titulo?: string
  /** Dentro de la ventana de «Ampliar»: llena la ventana, se acerca y se arrastra, y ofrece el mapa completo. */
  ampliado?: boolean
  /** Ampliado: cerrar la ventana (antes de ir a otra página, para que no quede abierta encima). */
  alSalir?: () => void
}) {
  const ir = useNavigate()
  const navegar = (ruta: string) => {
    alSalir?.()
    ir(ruta)
  }
  const [grande, setGrande] = useState(false)
  const [datos, setDatos] = useState<DatosGrafo | null>(null)
  const [encima, setEncima] = useState<Nodo | null>(null)
  const [tarjeta, setTarjeta] = useState<{ nodo: Nodo; x: number; y: number } | null>(null)
  const [menu, setMenu] = useState<MenuAbierto>(null)
  const [fijados, setFijados] = useState(0)
  const caja = useRef<HTMLDivElement>(null)
  const [ancho, setAncho] = useState(300)
  // Ampliado, el alto es el de la ventana (lo mide el mismo observador del ancho).
  const [altoCaja, setAltoCaja] = useState(0)
  const grafo = useRef<ForceGraphMethods<NodeObject<Nodo>, LinkObject<Nodo, Arista>>>()
  const ajustado = useRef(false)
  const { ver, verNodo, descargar, aviso } = useArchivos()
  // Recorrido (ordenado, por defecto) o Libre (como Obsidian), recordado en este navegador (2026-11-08).
  // La ventanita ofrece tres modos; si en el mapa grande quedó otro (columnas, tiempo…), aquí se abre en el recorrido.
  const [modo, setModo] = useState<ModoMapa>(() => { const m = modoGuardado(); return MODOS_LOCALES.some((x) => x.v === m) ? m : 'recorrido' })
  const elegirModo = (m: ModoMapa) => {
    setModo(m)
    guardarModo(m)
  }

  useEffect(() => {
    setDatos(null)
    setFijados(0)
    setPendientes(new Map())
    ajustado.current = false
    api<DatosGrafo>(`/api/grafo?foco=${encodeURIComponent(foco)}`)
      .then(setDatos)
      .catch(() => setDatos({ nodos: [], aristas: [] }))
  }, [foco])

  // TIEMPO REAL (2026-10-06): al guardar, la página avisa (EVENTO_RELACIONES) y el mapa
  // vuelve a pedir sus relaciones sin parpadear: los puntos que ya estaban conservan su
  // lugar. Mientras se escribe, las citas aún sin guardar (EVENTO_REFERENCIAS) se dibujan
  // como relaciones pendientes, punteadas y tenues.
  const [pendientes, setPendientes] = useState<Map<string, AtributosReferencia[]>>(new Map())
  const datosRef = useRef<DatosGrafo | null>(null)
  datosRef.current = datos
  useEffect(() => {
    let t: number | undefined
    const recargar = (e: Event) => {
      if ((e as CustomEvent<{ foco: string }>).detail?.foco !== foco) return
      window.clearTimeout(t)
      t = window.setTimeout(() => {
        api<DatosGrafo>(`/api/grafo?foco=${encodeURIComponent(foco)}`, { cache: 'no-store' } as RequestInit)
          .then((nuevos) => {
            const antes = new Map((datosRef.current?.nodos ?? []).map((n) => [n.id, n]))
            for (const n of nuevos.nodos) {
              const v = antes.get(n.id)
              if (v) Object.assign(n, { x: v.x, y: v.y, vx: 0, vy: 0, fx: v.fx, fy: v.fy })
            }
            setDatos(nuevos)
          })
          .catch(() => {})
      }, 300)
    }
    const citas = (e: Event) => {
      const d = (e as CustomEvent<DetalleReferencias>).detail
      if (!d || d.foco !== foco) return
      setPendientes((m) => new Map(m).set(d.clave, d.referencias))
    }
    window.addEventListener(EVENTO_RELACIONES, recargar)
    window.addEventListener(EVENTO_REFERENCIAS, citas)
    return () => {
      window.clearTimeout(t)
      window.removeEventListener(EVENTO_RELACIONES, recargar)
      window.removeEventListener(EVENTO_REFERENCIAS, citas)
    }
  }, [foco])
  // Los nodos pendientes se conservan por id (la física no los reubica en cada tecla).
  const nodosPendientes = useRef(new Map<string, Nodo>())

  useEffect(() => {
    const el = caja.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => {
      setAncho(e.contentRect.width)
      setAltoCaja(e.contentRect.height)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // La física: más suave que la de fábrica, con una atracción leve al centro
  // para que lo que se aparta a mano no se salga de la ventanita.
  useEffect(() => {
    const g = grafo.current
    if (!g) return
    g.d3Force('charge')?.strength(-70)
    g.d3Force('link')?.distance((l: Arista) => (l.fiable ? 32 : 42))
    g.d3Force('atraer', atraccionAlCentro(0.06))
  }, [datos])

  const grafoDatos = useMemo(() => {
    const nodos = [...(datos?.nodos ?? [])]
    const aristas = [...(datos?.aristas ?? [])]
    if (datos) {
      const ids = new Set(nodos.map((n) => n.id))
      const unidos = new Set(
        aristas.flatMap((a) => [idDe(a.source), idDe(a.target)]).filter(Boolean),
      )
      const vistos = new Set<string>()
      for (const r of [...pendientes.values()].flat()) {
        const id = nodoDe(r.tipo, r.id)
        if (!id || id === foco || vistos.has(id)) continue
        vistos.add(id)
        // Ya relacionado y guardado: nada que agregar.
        if (ids.has(id) && unidos.has(id)) continue
        if (!ids.has(id)) {
          let n = nodosPendientes.current.get(id)
          if (!n) {
            n = {
              id, tipo: TIPO_DE[r.tipo] ?? 'documento', subtipo: SUBTIPO[r.tipo] ?? 'Referencia',
              etiqueta: r.texto.split(',')[0].slice(0, 60), titulo: r.texto, grado: 1, pendiente: true,
            }
            nodosPendientes.current.set(id, n)
          }
          nodos.push(n)
          ids.add(id)
        }
        aristas.push({ source: foco, target: id, tipo: 'pendiente', fiable: false, etiqueta: 'citado (sin guardar)' })
      }
    }
    let columnas: Columna[] = []
    let enlaces = aristas
    if (modo === 'recorrido' && nodos.length > 1) {
      columnas = disponerRecorrido(nodos, aristas)
      enlaces = enlacesDelRecorrido(nodos, aristas)
    } else {
      for (const n of nodos) if (n.dispuesto) soltar(n)
      // «Anillos»: el documento al centro y lo suyo alrededor, un círculo por tipo (las disposiciones comunes de Tiqsi).
      const puestos = puestosDe(modo, nodos, aristas, foco)
      if (puestos) clavarEnPuestos(nodos, puestos)
    }
    return { nodes: nodos, links: enlaces, columnas, originales: aristas } as { nodes: NodeObject<Nodo>[]; links: LinkObject<Nodo, Arista>[]; columnas: Columna[]; originales: Arista[] }
  }, [datos, pendientes, foco, modo])
  const vecinos = datos ? grafoDatos.nodes.length - 1 : 0
  // En «Recorrido», la caja crece con la columna más larga (2026-11-14, Edison: «esa parte podemos ordenar mejor»): con diez
  // documentos en una columna, 220 px y 64 de margen dejaban el mapa a la cuarta parte, ilegible en el celular.
  const alto = useMemo(() => {
    if (ampliado) return Math.max(240, altoCaja)
    if (modo !== 'recorrido' || !grafoDatos.columnas.length) return altoBase
    const porColumna = new Map<number, number>()
    for (const n of grafoDatos.nodes) porColumna.set(Math.round(n.fx ?? 0), (porColumna.get(Math.round(n.fx ?? 0)) ?? 0) + 1)
    const filas = Math.max(1, ...porColumna.values())
    return Math.min(440, Math.max(altoBase, filas * 26 + 90))
  }, [modo, grafoDatos, altoBase, ampliado, altoCaja])

  const contarFijados = () => setFijados(grafoDatos.nodes.filter((n) => fijado(n as Nodo)).length)
  const soltarNodo = (n: Nodo) => {
    soltar(n)
    contarFijados()
    grafo.current?.d3ReheatSimulation()
  }
  const reordenar = () => {
    if (modo === 'recorrido') disponerRecorrido(grafoDatos.nodes as Nodo[], grafoDatos.originales)
    else {
      grafoDatos.nodes.forEach((n) => soltar(n as Nodo))
      const puestos = puestosDe(modo, grafoDatos.nodes as Nodo[], grafoDatos.originales, foco)
      if (puestos) clavarEnPuestos(grafoDatos.nodes as Nodo[], puestos)
    }
    setFijados(0)
    ajustado.current = false   // al asentarse, la vista se vuelve a encajar
    grafo.current?.d3ReheatSimulation()
  }
  // Al cambiar de modo, la vista se vuelve a encajar CUANDO LOS PUNTOS SE ASIENTAN (`onEngineStop`): en «Libre» se
  // mueven un rato y encajar antes dejaba la vista enorme sin volver (2026-11-08, Edison).
  useEffect(() => {
    ajustado.current = false
    grafo.current?.d3ReheatSimulation()
  }, [modo])
  // Al instante y después el tope: con animación, el tope leía el acercamiento de ANTES y deshacía el encuadre.
  const encajar = (_ms: number) => {
    const g = grafo.current
    if (!g) return
    // El margen, proporcional a la caja (en una de 220 px, 64 arriba y abajo dejaban menos de la mitad para el mapa).
    g.zoomToFit(0, modo === 'recorrido' ? Math.min(64, Math.round(Math.min(ancho, alto) * 0.14)) : 36)
    if (g.zoom() > 2.2) g.zoom(2.2, 0)
  }
  // Si el panel cambia de ancho (al abrirse, al girar el celular) o la caja de alto (el Recorrido crece con su columna), la
  // vista se vuelve a encajar.
  useEffect(() => {
    if (!ajustado.current) return
    const t = window.setTimeout(() => encajar(0), 60)
    return () => window.clearTimeout(t)
  }, [ancho, alto])  // eslint-disable-line react-hooks/exhaustive-deps

  // Pulsar: un archivo se ve; lo demás abre su menú, con «Ver» (su PDF o su ficha, encima de la página) primero y
  // «Abrir» (su módulo) después. Antes, pulsar llevaba a su página y sacaba a la persona de donde estaba (2026-11-14).
  const { alClic, marcarArrastre } = useClicNodo((nodo, e) => {
    const url = urlArchivo(nodo)
    if (nodo.tipo === 'archivo' && url) {
      void ver(url, nodo.nombre ?? '')
      return
    }
    setMenu({ nodo, x: e.clientX, y: e.clientY })
  }, soltarNodo)

  // La leyenda: cada tipo y, de los archivos, cada clase con su forma (firmado, cargo de recepción, expediente…).
  const leyenda = useMemo(() => {
    if (!datos) return []
    const nodos = (grafoDatos.nodes as Nodo[]).filter((n) => n.id !== foco)
    const tipos = [...new Set(nodos.filter((n) => n.tipo !== 'archivo').map((n) => n.tipo))].map((t) => ({
      clave: t, tipo: t as TipoNodo, categoria: '', nombre: legible(nodos.find((n) => n.tipo === t)?.subtipo ?? t),
    }))
    const clases = [...new Set(nodos.filter((n) => n.tipo === 'archivo').map((n) => n.categoria || 'adjunto'))].map((c) => ({
      clave: `archivo:${c}`, tipo: 'archivo' as TipoNodo, categoria: c, nombre: ARCHIVOS.find((a) => a.categoria === c)?.nombre ?? 'Archivo',
    }))
    return [...tipos, ...clases]
  }, [datos, grafoDatos, foco])

  return (
    <Box sx={{ overflow: 'hidden', bgcolor: L.fondo, ...(ampliado ? { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' } : { border: '1px solid', borderColor: 'divider', borderRadius: 2.5 }) }}>
      {/* El título en su línea y, si no caben al lado, los controles en la de abajo a la derecha (2026-11-13, Edison: en el
          celular «Relaciones de este documento» se partía en tres líneas y el número de conectados se montaba). */}
      <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', columnGap: 1, rowGap: 0.5, px: 1.5, py: 0.75, borderBottom: '1px solid', borderColor: 'divider', bgcolor: 'background.paper' }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flex: '1 1 auto', minWidth: 0 }}>
          <HubOutlinedIcon sx={{ fontSize: 17, color: 'primary.main', flexShrink: 0 }} />
          <Typography sx={{ fontSize: 13, fontWeight: 600, minWidth: 0 }}>
            {titulo}
            {datos && <Box component="span" sx={{ color: 'text.secondary', fontWeight: 400, whiteSpace: 'nowrap' }}> · {vecinos} conectado{vecinos === 1 ? '' : 's'}</Box>}
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, ml: 'auto' }}>
        {datos && vecinos > 1 && (
          <Segmentado valor={modo} alElegir={elegirModo} etiqueta="Cómo ver el mapa" opciones={MODOS_LOCALES} />
        )}
        {fijados > 0 && (
          <Tooltip title={`Soltar ${fijados === 1 ? 'el punto fijado' : `los ${fijados} puntos fijados`} y reacomodar`}>
            <IconButton size="small" onClick={reordenar} sx={{ p: 0.25 }} aria-label="Reordenar">
              <RestartAltIcon sx={{ fontSize: 17 }} />
            </IconButton>
          </Tooltip>
        )}
        {ampliado ? (
          <Button size="small" startIcon={<HubOutlinedIcon sx={{ fontSize: '15px !important' }} />} data-ruta={`/mapa?foco=${encodeURIComponent(foco)}`} onClick={() => navegar(`/mapa?foco=${encodeURIComponent(foco)}`)} sx={{ textTransform: 'none', py: 0, minHeight: 24 }}>
            Mapa completo
          </Button>
        ) : (
          <Button size="small" startIcon={<OpenInFullIcon sx={{ fontSize: '15px !important' }} />} onClick={() => setGrande(true)} sx={{ textTransform: 'none', py: 0, minHeight: 24 }}>
            Ampliar
          </Button>
        )}
        {ampliado && alSalir && (
          <Tooltip title="Cerrar (Esc)">
            <IconButton size="small" onClick={alSalir} aria-label="Cerrar" sx={{ p: 0.5 }}><CloseIcon sx={{ fontSize: 18 }} /></IconButton>
          </Tooltip>
        )}
        </Box>
      </Box>
      <Box ref={caja} onContextMenu={(e) => e.preventDefault()} sx={{ position: 'relative', ...(ampliado ? { flex: 1, minHeight: 0 } : { height: alto }) }}>
        {!datos && (
          <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>
            <CircularProgress size={20} />
          </Box>
        )}
        {datos && vecinos === 0 && (
          <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', px: 3, textAlign: 'center' }}>
            <Typography variant="caption" color="text.secondary">
              Sin relaciones todavía.
            </Typography>
          </Box>
        )}
        {datos && vecinos > 0 && (
          <ForceGraph2D
            ref={grafo}
            width={ancho}
            height={alto}
            graphData={grafoDatos}
            backgroundColor="rgba(0,0,0,0)"
            nodeId="id"
            nodeCanvasObject={(n, ctx, escala) =>
              dibujarNodo(n as Nodo, ctx, escala, {
                colores: COLORES,
                lienzo: L,
                apagado: encima !== null && encima.id !== (n as Nodo).id && (n as Nodo).id !== foco,
                elegido: (n as Nodo).id === foco,
                tema: MODO,
              })
            }
            onRenderFramePost={(ctx, escala) => {
              if (modo === 'recorrido') dibujarColumnas(grafoDatos.columnas, ctx, escala, L)
              dibujarEtiquetas(grafoDatos.nodes as Nodo[], ctx, escala, {
                lienzo: L,
                rotular: (n) => encima === null || n.id === encima.id || n.id === foco,
                siempre: new Set([foco, ...(encima ? [encima.id] : [])]),
              })
            }}
            linkDirectionalArrowLength={modo === 'recorrido' ? 3.4 : 0}
            linkDirectionalArrowRelPos={0.94}
            linkDirectionalArrowColor={() => L.lineaViva}
            nodePointerAreaPaint={(n, color, ctx) => zonaNodo(n as Nodo, color, ctx)}
            nodeLabel={() => ''}
            linkColor={() => L.linea}
            linkCurvature={curvaDe(modo, grafoDatos.links.length)}
            onRenderFramePre={(ctx, escala) => {
              const g = grafo.current
              if (g) dibujarTrama(ctx, escala, g.screen2GraphCoords(0, 0), g.screen2GraphCoords(ancho, alto), L)
            }}
            linkWidth={(l) => ((l as Arista).fiable ? 1 : 0.7)}
            linkLineDash={(l) => ((l as Arista).tipo === 'pendiente' ? [1.5, 2.5] : (l as Arista).fiable ? null : [3, 3])}
            cooldownTicks={modo === 'libre' ? 120 : 2}
            onEngineStop={() => {
              // Encajar la primera vez, sin acercar de más cuando hay pocos
              // puntos; después de un arrastre la vista se queda donde está.
              if (!grafo.current || ajustado.current) return
              ajustado.current = true
              encajar(300)
            }}
            onNodeHover={(n) => {
              const nodo = (n as Nodo) ?? null
              setEncima(nodo)
              const p = nodo && grafo.current?.graph2ScreenCoords(nodo.x ?? 0, nodo.y ?? 0)
              setTarjeta(nodo && p ? { nodo, x: p.x, y: p.y } : null)
              if (caja.current) caja.current.style.cursor = n ? 'pointer' : 'default'
            }}
            onNodeClick={(n, e) => alClic(n as Nodo, e)}
            onNodeRightClick={(n, e) => setMenu({ nodo: n as Nodo, x: e.clientX, y: e.clientY })}
            onNodeDrag={() => {
              marcarArrastre()
              setTarjeta(null)
            }}
            onNodeDragEnd={(n) => {
              // Donde se suelta, se queda; los vecinos se acomodan alrededor.
              n.fx = n.x
              n.fy = n.y
              ;(n as Nodo).dispuesto = false
              marcarArrastre()
              contarFijados()
            }}
            enableNodeDrag
            enableZoomInteraction={ampliado}
            enablePanInteraction={ampliado}
          />
        )}
        {tarjeta && !menu && (
          <TarjetaNodo
            nodo={tarjeta.nodo}
            x={tarjeta.x}
            y={tarjeta.y}
            ancho={ancho}
            lienzo={L}
            pista={tarjeta.nodo.tipo === 'archivo' ? 'Clic: ver · clic derecho: más' : 'Clic: ver o abrir'}
          />
        )}
      </Box>
      {datos && datos.aristas.length > 0 && (
        <Box sx={{ display: 'flex', gap: 1.5, px: 1.5, py: 0.6, borderTop: '1px solid', borderColor: 'divider', bgcolor: 'background.paper', flexWrap: 'wrap' }}>
          {leyenda.map((t) => (
            <Box key={t.clave} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, fontSize: 11, color: 'text.secondary' }}>
              <IconoForma tipo={t.tipo} categoria={t.categoria} colores={COLORES} tema={MODO} />
              {t.nombre}
            </Box>
          ))}
        </Box>
      )}
      <MenuNodo
        menu={menu}
        cerrar={() => setMenu(null)}
        navegar={navegar}
        verNodo={verNodo}
        descargar={(u, nombre) => void descargar(u, nombre)}
        alSoltar={soltarNodo}
      />
      {aviso}
      {/* «Ampliar»: este mismo mapa, grande, en una ventana tipo Zen encima de la página (2026-11-14). */}
      {grande && (
        <Dialog open onClose={() => setGrande(false)} maxWidth={false} aria-label={`${titulo}, ampliado`}
          PaperProps={{ sx: { width: 'min(1280px, calc(100vw - 48px))', height: 'calc(100dvh - 64px)', maxHeight: 'calc(100dvh - 64px)', m: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden', bgcolor: L.fondo } }}>
          <MapaLocal foco={foco} titulo={titulo} ampliado alSalir={() => setGrande(false)} />
        </Dialog>
      )}
    </Box>
  )
}
