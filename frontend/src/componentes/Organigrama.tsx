/**
 * EL ORGANIGRAMA DE UNA ENTIDAD (rehecho el 2026-12-25; docs/organigramas.md §Qué representa un organigrama). El servidor dice
 * qué es cada órgano y qué lo une a los demás; organigrama/trazado.ts reparte cajas y líneas, y organigrama/Dibujo.tsx las
 * pinta. Aquí van el lienzo (mover, acercar, plegar, buscar), las vistas y la leyenda.
 *
 * Seis vistas de los mismos datos (organigrama/usarLamina.ts): la OFICIAL, con todos los órganos y la línea de cada vínculo; la
 * JERÁRQUICA, solo con la línea de mando; la FUNCIONAL, con lo que la norma encarga a cada uno; la INTERINSTITUCIONAL, con las
 * demás entidades; la HISTÓRICA, con cada estructura guardada y lo que cambió; y la PERSONALIZADA, con lo que cada persona
 * elige ver y guarda para sí (organigrama/Personalizar.tsx). Lo que cuelga de la entidad en el Directorio sin
 * ser parte de ella no se dibuja: se nombra, con su motivo.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import CircularProgress from '@mui/material/CircularProgress'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import IconButton from '@mui/material/IconButton'
import InputBase from '@mui/material/InputBase'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import CenterFocusStrongIcon from '@mui/icons-material/CenterFocusStrong'
import CloseIcon from '@mui/icons-material/Close'
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown'
import KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp'
import LegendToggleIcon from '@mui/icons-material/LegendToggle'
import PrintIcon from '@mui/icons-material/Print'
import SearchIcon from '@mui/icons-material/Search'
import UnfoldLessIcon from '@mui/icons-material/UnfoldLess'
import UnfoldMoreIcon from '@mui/icons-material/UnfoldMore'
import ZoomInIcon from '@mui/icons-material/ZoomIn'
import ZoomOutIcon from '@mui/icons-material/ZoomOut'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import { normal } from '../directorio'
import { fechaLarga } from '../fechas'
import { PALETA } from '../paleta'
import Dibujo, { TRAZOS } from './organigrama/Dibujo'
import { conSiglas, recorrer, type OrganigramaApi, type Vista } from './organigrama/datos'
import { descargarSvg, imprimir, trazosDe, type DeQuien, type Papel } from './organigrama/imprimir'
import type { Trazado } from './organigrama/trazado'
import Personalizar from './organigrama/Personalizar'
import { useLamina } from './organigrama/usarLamina'
import { useOrganigrama } from './organigrama/usarOrganigrama'
import { resumenDeCambios, VISTAS, type CambiosApi, type OtraEntidad, type VersionApi } from './organigrama/vistas'

const ESCALA_MIN = 0.12, ESCALA_MAX = 2.5
/** Por debajo de esto los nombres no se leen: se abre más cerca, en quien encabeza, y se recorre. */
const LEGIBLE = 0.72
/** En la funcional se lee lo escrito bajo el nombre, que va en letra más chica. */
const LEGIBLE_NOTAS = 1
const RESERVA_SUP = 52 // la barra de herramientas flota arriba
const limitar = (e: number) => Math.min(ESCALA_MAX, Math.max(ESCALA_MIN, e))
type Pendiente = { tipo: 'abrir' } | { tipo: 'fijar'; id: number; sx: number; sy: number } | { tipo: 'centrar'; id: number }

/** Lo que el Directorio guarda bajo la entidad y no va en el dibujo, agrupado por su motivo. */
function Fuera({ d, alAbrir }: { d: OrganigramaApi; alAbrir: (id: number) => void }) {
  return (
    <>
      {[...new Set(d.fuera.map((f) => f.motivo))].map((m) => (
        <Box key={m} sx={{ pt: 0.5 }}>
          <Box sx={{ color: 'text.secondary' }}>{d.motivos[m]}.</Box>
          {d.fuera.filter((f) => f.motivo === m).map((f) => (
            <ButtonBase key={f.id} onClick={() => alAbrir(f.id)} sx={{ display: 'block', width: '100%', textAlign: 'left', fontSize: 12, py: 0.4, px: 0.5, mx: -0.5, borderRadius: '4px', '&:hover': { bgcolor: 'action.hover' } }}>{f.nombre}</ButtonBase>
          ))}
        </Box>
      ))}
    </>
  )
}

/** Lo que la otra estructura tiene y la dibujada no: sin caja en el dibujo, se nombra. */
function Cambios({ c }: { c: CambiosApi }) {
  return (
    <Box sx={{ pb: 0.5 }}>
      <Box sx={{ fontWeight: 600 }}>{resumenDeCambios(c) || 'No cambió ningún órgano'}</Box>
      {c.parcial && <Box sx={{ color: 'text.secondary', pt: 0.5 }}>Uno de los dos documentos nombra solo una parte de la entidad: que un órgano no salga ahí no quiere decir que se haya suprimido.</Box>}
      {c.faltan.length > 0 && (
        <Box component="details" sx={{ mt: 0.5 }}>
          <Box component="summary" sx={{ cursor: 'pointer', fontWeight: 600, py: 0.25 }}>{c.titulo_faltan}: {c.faltan.length}</Box>
          {c.faltan.map((f, i) => <Box key={i} sx={{ pt: 0.5 }}>{f.nombre}{f.bajo && <Box component="span" sx={{ color: 'text.secondary' }}>, de {f.bajo}</Box>}</Box>)}
        </Box>
      )}
    </Box>
  )
}

const cuando = (v: VersionApi) => (v.vigente_desde ? `Desde el ${fechaLarga(v.vigente_desde)}` : 'No dice desde cuándo rige')

/** Qué estructura se ve y contra cuál se compara. */
function Versiones({ versiones, cual, contra, elegir }: { versiones: VersionApi[]; cual: number; contra: number | null; elegir: (cual: number, contra: number | null) => void }) {
  const nombre = (id: number) => (id ? versiones.find((v) => v.id === id)?.etiqueta ?? '' : 'La de hoy')
  const opciones = (sin: number | null) => [
    sin === 0 ? null : <MenuItem key={0} value={0}><Box><Box sx={{ fontSize: 14 }}>La de hoy</Box><Box sx={{ fontSize: 12, color: 'text.secondary' }}>El organigrama del Directorio</Box></Box></MenuItem>,
    ...versiones.filter((v) => v.id !== sin).map((v) => (
      <MenuItem key={v.id} value={v.id} sx={{ whiteSpace: 'normal' }}>
        <Box><Box sx={{ fontSize: 14, lineHeight: 1.35 }}>{v.etiqueta}</Box><Box sx={{ fontSize: 12, color: 'text.secondary' }}>{cuando(v)} · {v.organos} {v.organos === 1 ? 'órgano' : 'órganos'}</Box></Box>
      </MenuItem>
    ))]
  const campo = { flex: '1 1 220px', minWidth: 0, '& .MuiSelect-select': { fontSize: 14 } } as const
  const menu = { MenuProps: { PaperProps: { sx: { maxWidth: 420, maxHeight: '60vh' } } } }
  return (
    <Box sx={{ display: 'flex', gap: 1.25, flexWrap: 'wrap', px: { xs: 1.5, sm: 2.5 }, pb: 1.25, pt: 1 }}>
      <TextField select size="small" label="Estructura" value={cual} sx={campo} onChange={(e) => elegir(Number(e.target.value), contra)} SelectProps={{ ...menu, renderValue: (x) => nombre(Number(x)) }}>{opciones(null)}</TextField>
      <TextField select size="small" label="Comparada con" value={contra ?? -1} sx={campo} onChange={(e) => elegir(cual, Number(e.target.value) < 0 ? null : Number(e.target.value))} SelectProps={{ ...menu, renderValue: (x) => (Number(x) < 0 ? 'Ninguna' : nombre(Number(x))) }}>
        <MenuItem value={-1} sx={{ fontSize: 14 }}>Ninguna</MenuItem>
        {opciones(cual)}
      </TextField>
    </Box>
  )
}

function Lienzo({ d, t, clave, plegados, alPlegar, alAbrir, elegido, conFicha, resaltadas, enlaces, cajasLibres = false, legible = LEGIBLE, nota }: {
  d: OrganigramaApi
  t: Trazado
  /** Cambia con la entidad o la vista: se vuelve a encuadrar. */
  clave: string
  plegados: ReadonlySet<number>
  alPlegar: (s: Set<number>) => void
  alAbrir: (id: number) => void
  elegido: number | null
  conFicha?: ReadonlySet<number>
  resaltadas?: ReadonlySet<number>
  enlaces?: readonly (readonly [number, number])[]
  /** No es un árbol: no hay qué plegar, y las cajas sin ficha también se tocan. */
  cajasLibres?: boolean
  legible?: number
  /** Lo que la vista dice antes de la leyenda. */
  nota?: React.ReactNode
}) {
  const celular = useMediaQuery(useTheme().breakpoints.down('sm'))
  const porId = useMemo(() => new Map(t.cajas.map((c) => [c.id, c])), [t])
  const organos = useMemo(() => recorrer(d.cabezas), [d])
  const padreDe = useMemo(() => new Map(organos.map((x) => [x.o.id, x.padre?.id ?? null])), [organos])
  const abiertos = useMemo(() => new Set(organos.filter((x) => x.nivel > 0 && x.o.hijos.length && !plegados.has(x.o.id)).map((x) => x.o.id)), [organos, plegados])

  // Escala y desplazamiento en un solo estado: el zoom alrededor de un punto cambia los tres a la vez.
  const [vista, setVista] = useState({ e: 1, x: 20, y: RESERVA_SUP })
  const vistaRef = useRef(vista)
  vistaRef.current = vista
  const ultimo = useRef({ t, porId, plegados, alAbrir })
  ultimo.current = { t, porId, plegados, alAbrir }
  const pendiente = useRef<Pendiente | null>(null)
  const cont = useRef<HTMLDivElement>(null)
  const [verLeyenda, setVerLeyenda] = useState(!celular)

  // Gestos con eventos de PUNTERO (ratón, dedo y lápiz por igual; Edison
  // 2026-10-01: «el diputado usa casi siempre el celular»): un puntero
  // arrastra, dos pellizcan (zoom alrededor del punto medio).
  const punteros = useRef(new Map<number, { x: number; y: number }>())
  const gesto = useRef<
    | { tipo: 'mover'; x: number; y: number; dx: number; dy: number }
    | { tipo: 'pellizco'; dist: number; mx: number; my: number; escala: number; dx: number; dy: number }
    | null
  >(null)
  // Si hubo arrastre, el clic que sigue no abre la ficha de la caja.
  const movido = useRef(false)
  const [arrastrando, setArrastrando] = useState(false)

  const local = (e: { clientX: number; clientY: number }) => {
    const r = cont.current?.getBoundingClientRect()
    return { x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) }
  }
  const iniciarGesto = () => {
    const ps = [...punteros.current.values()]
    const v = vistaRef.current
    if (ps.length >= 2) {
      const [a, b] = ps
      gesto.current = {
        tipo: 'pellizco',
        dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
        mx: (a.x + b.x) / 2,
        my: (a.y + b.y) / 2,
        escala: v.e,
        dx: v.x,
        dy: v.y,
      }
    } else if (ps.length === 1) {
      gesto.current = { tipo: 'mover', x: ps[0].x, y: ps[0].y, dx: v.x, dy: v.y }
    } else {
      gesto.current = null
    }
  }
  const alBajar = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    punteros.current.set(e.pointerId, local(e))
    movido.current = false
    setArrastrando(true)
    iniciarGesto()
  }
  const alMover = (e: React.PointerEvent) => {
    if (!punteros.current.has(e.pointerId)) return
    punteros.current.set(e.pointerId, local(e))
    const g = gesto.current
    if (!g) return
    const ps = [...punteros.current.values()]
    if (g.tipo === 'mover' && ps.length === 1) {
      const ddx = ps[0].x - g.x
      const ddy = ps[0].y - g.y
      if (Math.abs(ddx) + Math.abs(ddy) > 4) movido.current = true
      setVista((v) => ({ ...v, x: g.dx + ddx, y: g.dy + ddy }))
    } else if (g.tipo === 'pellizco' && ps.length >= 2) {
      const [a, b] = ps
      const dist = Math.hypot(a.x - b.x, a.y - b.y)
      const mx = (a.x + b.x) / 2
      const my = (a.y + b.y) / 2
      const nueva = limitar(g.escala * (dist / g.dist))
      const k = nueva / g.escala
      movido.current = true
      // El punto del organigrama que estaba bajo los dedos sigue bajo ellos.
      setVista({ e: nueva, x: mx - (g.mx - g.dx) * k, y: my - (g.my - g.dy) * k })
    }
  }
  const alSoltar = (e: React.PointerEvent) => {
    punteros.current.delete(e.pointerId)
    if (punteros.current.size === 0) setArrastrando(false)
    iniciarGesto()
  }

  // Zoom alrededor de un punto del contenedor (por omisión, su centro).
  const zoomEn = useCallback((f: number, px?: number, py?: number) => {
    const c = cont.current
    if (!c) return
    const cx = px ?? c.clientWidth / 2
    const cy = py ?? c.clientHeight / 2
    setVista((v) => {
      const e = limitar(v.e * f)
      const k = e / v.e
      return { e, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k }
    })
  }, [])
  // La rueda acerca hacia el cursor. Escucha nativa (no pasiva) para poder
  // impedir que la página se desplace.
  useEffect(() => {
    const c = cont.current
    if (!c) return
    const rueda = (ev: WheelEvent) => {
      ev.preventDefault()
      const r = c.getBoundingClientRect()
      zoomEn(Math.exp(-ev.deltaY * 0.0015), ev.clientX - r.left, ev.clientY - r.top)
    }
    c.addEventListener('wheel', rueda, { passive: false })
    return () => c.removeEventListener('wheel', rueda)
  }, [zoomEn])

  const encuadre = useCallback((minimo: number) => {
    const c = cont.current
    if (!c) return
    const l = ultimo.current.t, aw = c.clientWidth - 24, ah = c.clientHeight - RESERVA_SUP - 16
    const cabe = Math.min(1, aw / l.w, ah / l.h)
    if (cabe >= minimo || !l.cajas.length) {
      const e = limitar(cabe)
      setVista({ e, x: (c.clientWidth - l.w * e) / 2, y: RESERVA_SUP + Math.max(0, (ah - l.h * e) / 2) })
      return
    }
    const e = Math.max(minimo, Math.min(1, ah / l.h)), cabeza = l.cajas.find((x) => x.nivel === 1) ?? l.cajas[0]
    setVista({ e, x: c.clientWidth / 2 - (cabeza.x + cabeza.w / 2) * e, y: RESERVA_SUP + 8 - Math.min(0, cabeza.y) * e })
  }, [])
  const ajustar = useCallback(() => encuadre(0), [encuadre])
  // Bajo 900 px, el panel del elegido tapa la parte de abajo.
  const conHoja = useMediaQuery(useTheme().breakpoints.down('md'))
  const libreRef = useRef(1)
  libreRef.current = conHoja && elegido !== null ? 0.3 : 1
  const centrar = useCallback((id: number) => {
    const c = cont.current, caja = ultimo.current.porId.get(id)
    if (!c || !caja) return
    setVista((v) => {
      const e = Math.max(v.e, 0.8)
      return { e, x: c.clientWidth / 2 - (caja.x + caja.w / 2) * e, y: (c.clientHeight * libreRef.current + RESERVA_SUP) / 2 - (caja.y + caja.h / 2) * e }
    })
  }, [])
  useLayoutEffect(() => { encuadre(legible) }, [encuadre, clave, legible])
  useLayoutEffect(() => {
    const p = pendiente.current
    if (!p) return
    pendiente.current = null
    if (p.tipo === 'abrir') encuadre(legible)
    else if (p.tipo === 'centrar') centrar(p.id)
    else {
      // La caja que se plegó o abrió se queda donde estaba en pantalla.
      const caja = porId.get(p.id)
      if (caja) setVista((v) => ({ ...v, x: p.sx - caja.x * v.e, y: p.sy - caja.y * v.e }))
    }
  }, [porId, encuadre, centrar, legible])

  // El elegido, siempre a la vista: el panel lo tapaba en el celular, y al seguir una relación puede estar fuera de cuadro
  // o dentro de una rama plegada.
  useEffect(() => {
    const c = cont.current, caja = elegido === null ? undefined : ultimo.current.porId.get(elegido)
    if (elegido !== null && !caja) mostrarRef.current(elegido)
    if (!c || !caja) return
    const libre = c.clientHeight * libreRef.current
    setVista((v) => {
      const x = v.x + (caja.x + caja.w / 2) * v.e, y = v.y + (caja.y + caja.h / 2) * v.e
      if (x > 60 && x < c.clientWidth - 60 && y > RESERVA_SUP + 10 && y < libre - 20) return v
      return { ...v, x: v.x + c.clientWidth / 2 - x, y: v.y + (libre + RESERVA_SUP) / 2 - y }
    })
  }, [elegido, conHoja])

  const alPulsar = useCallback((id: number) => { if (!movido.current) ultimo.current.alAbrir(id) }, [])
  const alConmutar = useCallback((id: number) => {
    if (movido.current) return
    const caja = ultimo.current.porId.get(id), v = vistaRef.current, s = new Set(ultimo.current.plegados)
    if (caja) pendiente.current = { tipo: 'fijar', id, sx: v.x + caja.x * v.e, sy: v.y + caja.y * v.e }
    if (!s.delete(id)) s.add(id)
    alPlegar(s)
  }, [alPlegar])
  const poner = (s: Set<number>) => { pendiente.current = { tipo: 'abrir' }; alPlegar(s) }

  /** Lo lleva al centro; si está en ramas plegadas, las abre. */
  const mostrar = (id: number) => {
    const s = new Set(plegados)
    for (let p = padreDe.get(id) ?? null; p !== null; p = padreDe.get(p) ?? null) s.delete(p)
    if (s.size !== plegados.size) { pendiente.current = { tipo: 'centrar', id }; alPlegar(s) } else centrar(id)
  }
  const mostrarRef = useRef(mostrar)
  mostrarRef.current = mostrar

  // --- Búsqueda ---
  const [q, setQ] = useState('')
  const [cursor, setCursor] = useState(0)
  const coincidencias = useMemo(() => {
    const b = normal(q)
    if (b.length < 2) return [] as number[]
    const dentroDe = organos.flatMap((x) => (x.o.dentro ?? []).filter((n) => normal(n.nombre).includes(b)).map(() => x.o.id))
    const suyos = [...organos.map((x) => x.o), ...d.adscritos].filter((o) => normal(`${o.nombre} ${o.siglas}`).includes(b)).map((o) => o.id)
    return [...new Set([...suyos, ...dentroDe])]
  }, [q, organos, d])
  const marcadas = useMemo(() => new Set(coincidencias), [coincidencias])
  const ir = (k: number) => {
    if (!coincidencias.length) return
    const i = ((k % coincidencias.length) + coincidencias.length) % coincidencias.length
    setCursor(i)
    mostrar(coincidencias[i])
  }
  const irRef = useRef(ir)
  irRef.current = ir
  useEffect(() => { setCursor(0); irRef.current(0) }, [coincidencias])
  const actual = coincidencias.length ? coincidencias[Math.min(cursor, coincidencias.length - 1)] : null

  const boton = (titulo: string, icono: React.ReactNode, accion: () => void, deshabilitado = false) => (
    <Tooltip title={titulo}>
      <span><IconButton size="small" onClick={accion} disabled={deshabilitado} aria-label={titulo}>{icono}</IconButton></span>
    </Tooltip>
  )
  const panel = { bgcolor: 'background.paper', border: '1px solid', borderColor: 'divider', borderRadius: '8px', boxShadow: PALETA.sombra } as const
  const trazos = trazosDe(t), conNorma = organos.some((x) => x.o.otra_norma)

  return (
    <Box ref={cont} onPointerDown={alBajar} onPointerMove={alMover} onPointerUp={alSoltar} onPointerCancel={alSoltar}
      onPointerLeave={(e) => { if (e.pointerType === 'mouse') alSoltar(e) }}
      // touch-action none: el navegador no desplaza ni amplía la página mientras se mueve el organigrama con el dedo.
      sx={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden', touchAction: 'none', userSelect: 'none', bgcolor: PALETA.fondo, cursor: arrastrando ? 'grabbing' : 'grab' }}>
      <Box onPointerDown={(e) => e.stopPropagation()}
        sx={{ position: 'absolute', top: 8, left: 8, right: 8, zIndex: 2, display: 'flex', gap: 1, alignItems: 'flex-start', justifyContent: 'space-between', pointerEvents: 'none', '& > *': { pointerEvents: 'auto' } }}>
        <Box sx={{ ...panel, display: 'flex', alignItems: 'center', pl: 1, pr: 0.25, minWidth: 0, minHeight: 34, flexShrink: 1 }}>
          <SearchIcon fontSize="small" sx={{ color: 'text.secondary', mr: 0.5 }} />
          <InputBase value={q} onChange={(e) => setQ(e.target.value)} placeholder={celular ? 'Buscar' : cajasLibres ? 'Buscar una entidad…' : 'Buscar un órgano…'} inputProps={{ 'aria-label': cajasLibres ? 'Buscar una entidad' : 'Buscar un órgano en el organigrama' }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); ir(cursor + (e.shiftKey ? -1 : 1)) }
              if (e.key === 'Escape' && q) { e.stopPropagation(); setQ('') }
            }}
            sx={{ width: { xs: 112, sm: 210 }, fontSize: { xs: 16, sm: 13 }, py: 0.25 }} />
          {normal(q).length >= 2 && (
            <>
              <Typography variant="caption" sx={{ color: 'text.secondary', whiteSpace: 'nowrap', mx: 0.5 }}>
                {coincidencias.length ? `${cursor + 1} de ${coincidencias.length}` : 'Ninguno'}
              </Typography>
              {!celular && boton('Anterior (Mayús + Intro)', <KeyboardArrowUpIcon fontSize="small" />, () => ir(cursor - 1), !coincidencias.length)}
              {boton('Siguiente (Intro)', <KeyboardArrowDownIcon fontSize="small" />, () => ir(cursor + 1), !coincidencias.length)}
              {boton('Limpiar la búsqueda', <CloseIcon fontSize="small" />, () => setQ(''))}
            </>
          )}
        </Box>
        {!(celular && normal(q).length >= 2) && (
          <Box sx={{ ...panel, display: 'flex', alignItems: 'center', gap: 0.25, px: 0.25, flexShrink: 0 }}>
            {!celular && boton('Alejar', <ZoomOutIcon fontSize="small" />, () => zoomEn(1 / 1.2))}
            {!celular && (
              <Tooltip title="Tamaño real">
                <Box component="button" type="button" onClick={() => zoomEn(1 / vista.e)}
                  sx={{ border: 0, bgcolor: 'transparent', color: 'text.secondary', fontFamily: 'inherit', fontSize: 12, fontWeight: 600, cursor: 'pointer', minWidth: 42, p: 0 }}>
                  {Math.round(vista.e * 100)} %
                </Box>
              </Tooltip>
            )}
            {!celular && boton('Acercar', <ZoomInIcon fontSize="small" />, () => zoomEn(1.2))}
            {boton('Ver entero', <CenterFocusStrongIcon fontSize="small" />, ajustar)}
            {!cajasLibres && boton('Abrir todo', <UnfoldMoreIcon fontSize="small" />, () => poner(new Set()), plegados.size === 0)}
            {!cajasLibres && boton('Solo los dos primeros niveles', <UnfoldLessIcon fontSize="small" />, () => poner(new Set(organos.filter((x) => x.nivel === 2 && x.o.hijos.length).map((x) => x.o.id))))}
            {boton(verLeyenda ? 'Ocultar la leyenda' : 'Ver la leyenda', <LegendToggleIcon fontSize="small" color={verLeyenda ? 'primary' : 'inherit'} />, () => setVerLeyenda((x) => !x))}
          </Box>
        )}
      </Box>

      {verLeyenda && (trazos.length > 0 || d.fuera.length > 0 || nota) && (
        <Box onPointerDown={(e) => e.stopPropagation()}
          sx={{ ...panel, position: 'absolute', left: 8, bottom: 8, zIndex: 2, px: 1.25, py: 1, maxWidth: { xs: 'calc(100% - 16px)', sm: 300 }, maxHeight: '45%', overflowY: 'auto', cursor: 'default', touchAction: 'pan-y', fontSize: 12 }}>
          {nota}
          {trazos.map(([v, texto]) => (
            <Box key={v} sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.2 }}>
              <svg width="28" height="6" aria-hidden style={{ flexShrink: 0 }}><line x1="1" x2="27" y1="3" y2="3" stroke={PALETA.apagado} strokeWidth={TRAZOS[v][1]} strokeDasharray={TRAZOS[v][0]} strokeLinecap="round" /></svg>
              {texto}
            </Box>
          ))}
          {t.cajas.some((c) => c.sinFicha) && (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.2 }}>
              <svg width="28" height="14" aria-hidden style={{ flexShrink: 0 }}><rect x="1" y="1" width="26" height="12" rx="3" fill="none" stroke={PALETA.apagado} strokeDasharray="4 3" /></svg>
              La nombra la norma y no tiene ficha en el Directorio
            </Box>
          )}
          {conNorma && <Box sx={{ color: 'text.secondary', pt: 0.5 }}>Lo que organiza otra norma se abre plegado.</Box>}
          {d.leyenda.length > 0 && (
            <Box component="details" sx={{ mt: 0.5 }}>
              <Box component="summary" sx={{ cursor: 'pointer', fontWeight: 600, py: 0.25 }}>Cómo lo dibuja el oficial</Box>
              {d.leyenda.map((x) => <Box key={x} sx={{ color: 'text.secondary', pt: 0.5 }}>{x}</Box>)}
            </Box>
          )}
          {d.fuera.length > 0 && (
            <Box component="details" sx={{ mt: 0.5 }}>
              <Box component="summary" sx={{ cursor: 'pointer', fontWeight: 600, py: 0.25 }}>Fuera del organigrama: {d.fuera.length}</Box>
              <Fuera d={d} alAbrir={alAbrir} />
            </Box>
          )}
        </Box>
      )}

      <Box sx={{ position: 'absolute', transformOrigin: '0 0', width: t.w, height: t.h }} style={{ transform: `translate(${vista.x}px, ${vista.y}px) scale(${vista.e})` }}>
        <Dibujo t={t} p={PALETA} abiertos={abiertos} marcadas={marcadas} actual={actual} elegido={elegido} conFicha={conFicha} resaltadas={resaltadas} enlaces={enlaces} todasVivas={cajasLibres} alPulsar={alPulsar} alConmutar={alConmutar} />
      </Box>
    </Box>
  )
}

/** El organigrama con sus controles y su cabecera, dentro de la ventana que lo monta (directorio/Vistazo.tsx,
 *  directorio/conocimiento/OrganigramaConSaber.tsx). Ocupa el alto que le den. */
export function PanelOrganigrama({ raiz, dado, version = 0, alCerrar, alAbrir, alCambiarVista, elegido = null, conFicha, alRevisar, revisando = false }: {
  raiz: DeQuien | null
  /** El ensayo de una carga: se dibuja esto en vez de pedir el que está guardado. No se imprime, porque todavía no es. */
  dado?: OrganigramaApi
  /** Cambia tras una carga: se vuelve a pedir. */
  version?: number
  /** La «×» de la cabecera; sin ella, no se pinta (quien lo monta cierra). */
  alCerrar?: () => void
  /** `otra`: la caja es de otra entidad, con lo que la une a esta. Sin ficha en el Directorio, su `id` es negativo. */
  alAbrir: (id: number, otra?: OtraEntidad) => void
  alCambiarVista?: (v: Vista) => void
  /** El órgano con su panel abierto al lado y los que tienen conocimiento cargado (directorio/conocimiento). */
  elegido?: number | null
  conFicha?: ReadonlySet<number>
  /** Abre o cierra la revisión de la entidad; sin ella, no hay botón. */
  alRevisar?: () => void
  revisando?: boolean
}) {
  const { datos: guardado, error, reintentar } = useOrganigrama(dado ? null : raiz?.id ?? null, version)
  const datos = dado ?? guardado
  const celular = useMediaQuery(useTheme().breakpoints.down('sm'))
  const [vista, setVista] = useState<Vista>('oficial')
  const [menu, setMenu] = useState<null | HTMLElement>(null)
  const [menuVista, setMenuVista] = useState<null | HTMLElement>(null)
  const l = useLamina({ raiz, datos, vista, version, elegido, columnas: celular ? 2 : undefined })
  const { t, d, cajas } = l
  const tocar = useCallback((id: number) => { const otra = cajas?.get(id); alAbrir(id, otra) }, [cajas, alAbrir])
  const cambiarVista = (v: Vista) => { setMenuVista(null); if (v !== vista) { setVista(v); alCambiarVista?.(v) } }

  const sacar = (papel: Papel | 'svg') => {
    setMenu(null)
    if (!raiz || !datos || !t) return
    const estructura = l.versiones?.find((v) => v.id === l.cual)
    const que = vista === 'oficial' ? '' : vista === 'personalizada' ? `Vista personalizada${l.mias.guardada ? ` “${l.mias.guardada.nombre}”` : ''}, no es el organigrama oficial completo. ${l.dice}` : vista !== 'historica' ? `Vista ${l.nombre[1].toLowerCase()}: ${l.nombre[2][0].toLowerCase()}${l.nombre[2].slice(1)}`
      : [estructura ? `${estructura.etiqueta}. ${cuando(estructura)}` : 'La estructura de hoy', l.cambios ? `Comparada con ${l.cambios.contra === 'Hoy' ? 'la de hoy' : l.cambios.contra}: ${resumenDeCambios(l.cambios) || 'no cambió ningún órgano'}` : ''].filter(Boolean).join('. ')
    if (papel === 'svg') return descargarSvg(raiz, t, vista === 'oficial' ? '' : l.nombre[1], que)
    // La norma vigente de la entidad no es la que aprobó una estructura anterior ni la que dice cada relación: ahí no se cita.
    const deQuien = vista === 'historica' || vista === 'interinstitucional' ? { id: raiz.id, nombre: raiz.nombre, siglas: raiz.siglas } : raiz
    imprimir(deQuien, t, datos, papel, [t.cajas.some((c) => c.sinFicha) ? 'Con borde discontinuo, las que nombra la norma y no tienen ficha en el Directorio' : '', t.cajas.some((c) => c.plegados) ? '«+ n» son órganos plegados' : ''].filter(Boolean), que)
  }

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      <DialogTitle component="div" sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 1, px: { xs: 1.5, sm: 2.5 }, flexWrap: { xs: 'wrap', lg: 'nowrap' } }}>
        <Box sx={{ flex: '1 1 0', minWidth: { xs: 'calc(100% - 48px)', lg: 0 }, order: 0 }}>
          <Box sx={{ fontSize: { xs: 16, sm: 18 }, fontWeight: 650, lineHeight: 1.3, overflowWrap: 'anywhere' }}>{raiz ? conSiglas(raiz) : ''}</Box>
          {datos && vista !== 'historica' && vista !== 'interinstitucional' && vista !== 'personalizada' ? (
            <Typography component="div" title={datos.por_que} sx={{ fontSize: 12, color: 'text.secondary', lineHeight: 1.4, overflow: 'hidden', display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: { xs: 2, sm: 1 } }}>
              {[`${datos.organos} ${datos.organos === 1 ? 'órgano' : 'órganos'}`, datos.adscritos.length ? `${datos.adscritos.length} ${datos.adscritos.length === 1 ? 'entidad adscrita' : 'entidades adscritas'}` : '',
                dado ? 'Así quedaría. Todavía no se guardó nada' : datos.estado_nombre].filter(Boolean).join(' · ')}{!dado && datos.por_que ? `. ${datos.por_que}` : ''}
            </Typography>
          ) : datos && <Typography component="div" sx={{ fontSize: 12, color: 'text.secondary', lineHeight: 1.4 }}>{l.dice || l.nombre[2]}</Typography>}
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, order: { xs: 2, lg: 1 }, width: { xs: '100%', lg: 'auto' }, justifyContent: 'space-between', flexShrink: 0 }}>
          <Button size="small" variant="outlined" endIcon={<KeyboardArrowDownIcon />} aria-haspopup="menu" aria-label={`Vista: ${l.nombre[1]}. Cambiar`} onClick={(e) => setMenuVista(e.currentTarget)}>{l.nombre[1]}</Button>
          {alRevisar && <Button size="small" variant={revisando ? 'contained' : 'outlined'} disableElevation aria-pressed={revisando} disabled={!datos} onClick={alRevisar}>Revisión</Button>}
          {!dado && <Button size="small" variant="outlined" startIcon={<PrintIcon />} disabled={!t} onClick={(e) => setMenu(e.currentTarget)}>{celular ? 'Imprimir' : 'Imprimir o guardar'}</Button>}
        </Box>
        <Menu anchorEl={menuVista} open={menuVista !== null} onClose={() => setMenuVista(null)}>
          {/* Un ensayo todavía no tiene relaciones ni versiones que mirar. */}
          {VISTAS.filter(([v]) => !dado || v === 'oficial' || v === 'jerarquica').map(([v, nombre, que]) => (
            <MenuItem key={v} selected={v === vista} onClick={() => cambiarVista(v)} sx={{ whiteSpace: 'normal', maxWidth: 340 }}>
              <Box><Box sx={{ fontSize: 14, fontWeight: 600 }}>{nombre}</Box><Box sx={{ fontSize: 12, color: 'text.secondary', lineHeight: 1.35 }}>{que}</Box></Box>
            </MenuItem>
          ))}
        </Menu>
        <Menu anchorEl={menu} open={menu !== null} onClose={() => setMenu(null)}>
          <MenuItem onClick={() => sacar('A4')}>Hoja A4 o PDF</MenuItem>
          <MenuItem onClick={() => sacar('A3')}>Hoja A3 o PDF</MenuItem>
          <MenuItem onClick={() => sacar('oficio')}>Hoja oficio o PDF</MenuItem>
          <MenuItem onClick={() => sacar('svg')}>Archivo SVG</MenuItem>
        </Menu>
        {alCerrar && <IconButton onClick={alCerrar} aria-label="Cerrar" sx={{ order: { xs: 1, lg: 2 } }}><CloseIcon /></IconButton>}
      </DialogTitle>
      {vista === 'historica' && !!l.versiones?.length && <Versiones versiones={l.versiones} cual={l.cual} contra={l.contra} elegir={l.elegir} />}
      {vista === 'personalizada' && datos && l.mias.vistas && <Personalizar d={datos} mias={l.mias} plegados={l.plegados} elegido={elegido} alSoltar={() => elegido !== null && alAbrir(elegido)} />}
      <DialogContent dividers sx={{ '&&': { p: 0 }, flex: 1, minHeight: 0 }}>
        {error || l.error ? (
          <Box sx={{ p: 3, textAlign: 'center' }}><Typography sx={{ mb: 1 }}>{error || l.error}</Typography><Button onClick={error ? reintentar : l.reintentar}>Volver a intentar</Button></Box>
        ) : vista === 'historica' && l.versiones?.length === 0 ? (
          <Typography sx={{ p: 3, maxWidth: 560, mx: 'auto', fontSize: 14 }}>
            {datos && raiz && datos.entidad !== raiz.id ? 'Las estructuras se guardan por entidad: ábrela en el organigrama de la entidad a la que pertenece.' : 'Todavía no hay una estructura guardada. Se guarda sola al cargar el documento que la aprueba.'}
          </Typography>
        ) : cajas?.size === 0 ? (
          <Typography sx={{ p: 3, maxWidth: 560, mx: 'auto', fontSize: 14 }}>Ningún documento cargado dice todavía con qué otras entidades se relaciona.</Typography>
        ) : !datos || !t || !d ? (
          <Box sx={{ height: '100%', display: 'grid', placeItems: 'center' }}><CircularProgress size={28} aria-label="Leyendo el organigrama" /></Box>
        ) : !t.cajas.length ? (
          <Box sx={{ p: 3, maxWidth: 560, mx: 'auto', fontSize: 13 }}>
            <Typography sx={{ mb: 1.5 }}>Todavía no se cargó su estructura.</Typography>
            <Fuera d={{ ...datos, fuera: [...datos.adscritos.map((a) => ({ id: a.id, nombre: a.nombre, motivo: 'adscrita' })), ...datos.fuera], motivos: { ...datos.motivos, adscrita: 'Está adscrita a la entidad' } }} alAbrir={alAbrir} />
          </Box>
        ) : (
          <Lienzo d={d} t={t} clave={l.clave} plegados={l.plegados} alPlegar={l.plegar} alAbrir={tocar} elegido={elegido} conFicha={vista === 'interinstitucional' ? undefined : conFicha}
            resaltadas={l.resaltadas} enlaces={l.enlaces} cajasLibres={cajas !== null} legible={l.conNotas ? LEGIBLE_NOTAS : LEGIBLE}
            nota={l.cambios ? <Cambios c={l.cambios} /> : l.sinEncargo > 0 ? <Box sx={{ pb: 0.5 }}>{l.sinEncargo} de los que se ven {l.sinEncargo === 1 ? 'no tiene' : 'no tienen'} funciones cargadas.</Box> : undefined} />
        )}
      </DialogContent>
    </Box>
  )
}
