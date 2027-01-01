/**
 * El MARCO de la VISTA DIVIDIDA (2026-12-11; src/division.ts). Como el de la vista elegida (MarcoVista.tsx), la
 * ventana de afuera no carga el sistema: pinta una barra delgada y reparte el resto en dos a cuatro paneles; en cada
 * uno va Qillqa entero, en un iframe del mismo sitio. Al ser del mismo sitio, la ventana de afuera lee la dirección y
 * el título de cada panel sin que el de adentro tenga que avisar: con eso recuerda dónde iba cada uno y la dirección
 * de la ventana sigue al panel con el que se trabaja.
 *
 * Entre paneles (2026-12-11, src/entrePaneles.ts): cada separador lleva una flecha que INTERCAMBIA los paneles que
 * separa; un panel puede pedir «abrir al lado» y aquí se le dice al otro a dónde ir; y «Enlazar» hace que lo que se
 * elige en la lista de un panel se abra en el de al lado. Los iframes se pintan siempre en el orden de su `id`, no en
 * el de los paneles: mover un iframe en el documento lo recarga, y el lugar de cada uno lo pone la rejilla.
 *
 * Sin división guardada, sin sesión o con la ventana angosta (< 900 px) devuelve la aplicación de siempre.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import IconButton from '@mui/material/IconButton'
import InputBase from '@mui/material/InputBase'
import ListItemText from '@mui/material/ListItemText'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import AddIcon from '@mui/icons-material/Add'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import CheckIcon from '@mui/icons-material/Check'
import { avisoBreve } from '../avisoBreve'
import AvisoBreve from './AvisoBreve'
import { api } from '../api'
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined'
import RestoreIcon from '@mui/icons-material/Restore'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown'
import WorkspacesOutlinedIcon from '@mui/icons-material/WorkspacesOutlined'
import CloseIcon from '@mui/icons-material/Close'
import Divider from '@mui/material/Divider'
import ListItemIcon from '@mui/material/ListItemIcon'
import ListSubheader from '@mui/material/ListSubheader'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import CloseFullscreenIcon from '@mui/icons-material/CloseFullscreen'
import FullscreenIcon from '@mui/icons-material/Fullscreen'
import FullscreenExitIcon from '@mui/icons-material/FullscreenExit'
import LinkIcon from '@mui/icons-material/Link'
import OpenInFullIcon from '@mui/icons-material/OpenInFull'
import OpenInNewIcon from '@mui/icons-material/OpenInNew'
import RefreshIcon from '@mui/icons-material/Refresh'
import SwapHorizIcon from '@mui/icons-material/SwapHoriz'
import SwapVertIcon from '@mui/icons-material/SwapVert'
import { MemoryRouter, useLocation, useNavigate } from 'react-router'
import { QILLQA } from '../acercaDe'
import { GlobalDerecha, GlobalIzquierda } from './Marco'
import { sesionVigente } from '../sesion.ts'
import { buscarEnModulo } from '../buscarModulo'
import { ESCALA, OBJETIVO, PESO, RADIO } from '../diseno'
import { PALETA } from '../paleta'
import { alternarPantallaCompleta, comoAplicacion, usePantallaCompleta } from '../pantalla'
import {
  ANCHO_MINIMO, ATRAS_PANEL, DISPOSICIONES, MAX_PANELES, NOMBRE_PANEL, SEPARADOR,
  alCargar, destinoPorModulo, dividir, permutar, panelRelacionado, anadirPanel, anotarRuta, cambiarDisposicion, cerrarPanel, forma, guardarDivision, igualar, leerDivision,
  elegirEnFoco, intercambiar, intercambiarJuntos, maximizar, moverCorteJunto, moverPanel, parALaVista, verJuntos, moverSeparador, panelDeAlLado, ponerGrande, rotulo, rutaDeSalida, rutaDivisible, rutaInterna, trazado,
  type Disposicion, type Division, type Lado,
} from '../division'
import {
  MAX_GRUPOS, recordarSalida, anotar, baseQueFalta, cambioLaVista, conIdsDesde, crearGrupo, divisionDe, eliminarGrupo, fijarVista, grupoDe, vistaFijada, guardarGrupos, leerGrupos, renombrarGrupo, resumenDe,
  type Grupos,
  cambiaronLosGrupos, compararConLaCuenta, guardarCuando, leerCuando, normalizarGrupos,
} from '../grupos'

const ALTO_BARRA = 40

// El dibujo de cada disposición: los paneles como cajitas, con el primero (el grande de las mixtas) relleno. Un
// dibujo dice dónde va cada cosa mejor que un ícono genérico.
const CAJAS: Record<Disposicion, [number, number, number, number][]> = {
  columnas: [[1, 1, 4.6, 12], [6.7, 1, 4.6, 12], [12.4, 1, 4.6, 12]],
  filas: [[1, 1, 16, 3.3], [1, 5.35, 16, 3.3], [1, 9.7, 16, 3.3]],
  izquierda: [[1, 1, 8.5, 12], [10.5, 1, 6.5, 5.5], [10.5, 7.5, 6.5, 5.5]],
  arriba: [[1, 1, 16, 6], [1, 8, 7.5, 5], [9.5, 8, 7.5, 5]],
  derecha: [[8.5, 1, 8.5, 12], [1, 1, 6.5, 5.5], [1, 7.5, 6.5, 5.5]],
  abajo: [[1, 7, 16, 6], [1, 1, 7.5, 5], [9.5, 1, 7.5, 5]],
  cuadricula: [[1, 1, 7.5, 5.5], [9.5, 1, 7.5, 5.5], [1, 7.5, 7.5, 5.5], [9.5, 7.5, 7.5, 5.5]],
}
const MIXTAS: readonly Disposicion[] = ['izquierda', 'arriba', 'derecha', 'abajo']
const DOS: [number, number, number, number][] = [[1, 1, 7.5, 12], [9.5, 1, 7.5, 12]]
function Esquema({ de }: { de: Disposicion | 'columnas2' }) {
  return (
    <Box component="svg" viewBox="0 0 18 14" aria-hidden sx={{ width: 20, height: 16, display: 'block' }}>
      {(de === 'columnas2' ? DOS : CAJAS[de]).map(([x, y, w, h], i) => (
        <rect key={i} x={x} y={y} width={w} height={h} rx={1} stroke="currentColor" strokeWidth={1.1}
          fill={i === 0 && de !== 'columnas2' && MIXTAS.includes(de) ? 'currentColor' : 'none'} fillOpacity={0.35} />
      ))}
    </Box>
  )
}
const LADOS: { lado: Lado; nombre: string }[] = [
  { lado: 'izquierda', nombre: 'Grande, a la izquierda' },
  { lado: 'arriba', nombre: 'A lo ancho, arriba' },
  { lado: 'derecha', nombre: 'Grande, a la derecha' },
  { lado: 'abajo', nombre: 'A lo ancho, abajo' },
]

// El menú, el inicio, el chat, los avisos y la cuenta van UNA vez, en esta barra (Marco.tsx, GlobalIzquierda y
// GlobalDerecha). Navegan con un enrutador que no es el de ninguna pantalla: cada destino se entrega al panel activo y
// el enrutador vuelve a su sitio quieto, para que pedir dos veces lo mismo vuelva a contar.
const QUIETO = '/__barra'
function Puente({ alIr }: { alIr: (ruta: string) => void }) {
  const l = useLocation()
  const navegar = useNavigate()
  useEffect(() => {
    if (l.pathname === QUIETO) return
    alIr(l.pathname + l.search + l.hash)
    navegar(QUIETO, { replace: true })
  }, [l, alIr, navegar])
  return null
}

const direccion = (l: Location) => l.pathname + l.search + l.hash

/** La división con la que arranca esta carga: la guardada, con la dirección de la ventana ya puesta en su panel. */
function inicial(): Division | null {
  if (!sesionVigente() || !rutaDivisible(window.location.pathname)) return null
  const d = leerDivision()
  return d ? alCargar(d, direccion(window.location)) : null
}

export default function MarcoDividido({ sinMarco }: { sinMarco: React.ReactElement }) {
  const [division, setDivision] = useState<Division | null>(inicial)
  const [ancho, setAncho] = useState(() => window.innerWidth)
  const [titulos, setTitulos] = useState<Record<number, string>>({})
  // Qué paneles tienen «atrás» en la pantalla en la que van: la flecha de la barra se apaga si el activo no lo tiene.
  const [conAtras, setConAtras] = useState<Record<number, boolean>>({})
  const [arrastrando, setArrastrando] = useState(false)
  // Un panel que se lleva a otro lugar arrastrando su barra (Marco.tsx): cuál va y sobre cuál está el puntero.
  const [llevando, setLlevando] = useState<{ id: number; sobre: number | null } | null>(null)
  const completa = usePantallaCompleta()
  // Los grupos de trabajo (src/grupos.ts): el de la pantalla lo dice `division.grupo`. `nombrando` es el nombre que se
  // está escribiendo en la barra (al crear uno o al cambiárselo).
  const [grupos, setGrupos] = useState<Grupos>(leerGrupos)
  const [menuGrupos, setMenuGrupos] = useState<HTMLElement | null>(null)
  const [nombrando, setNombrando] = useState<string | null>(null)
  const porNombrar = useRef<string | null>(null)
  // El menú de un panel (clic derecho en su nombre): maximizar, ponerlo grande a un lado, moverlo, recargarlo, cerrarlo.
  const [menu, setMenu] = useState<{ id: number; x: number; y: number } | null>(null)
  const marcos = useRef(new Map<number, HTMLIFrameElement>())
  // La dirección con la que NACE cada panel: después la lleva su iframe, y cambiar `src` lo recargaría.
  const origenes = useRef(new Map<number, string>())
  const rejilla = useRef<HTMLDivElement | null>(null)
  // Lo que medía cada panel la última vez que estuvo a la vista: escondido conserva esa medida. Con `display: none` su
  // ventana pasaba a medir 0, la pantalla de adentro se armaba para un ancho de nada y al volver estaba al comienzo.
  const medidas = useRef(new Map<number, { ancho: number; alto: number }>())
  useLayoutEffect(() => {
    for (const [id, el] of marcos.current) {
      const r = el.getBoundingClientRect()
      if (r.width && r.height && getComputedStyle(el).visibility !== 'hidden') medidas.current.set(id, { ancho: r.width, alto: r.height })
    }
  })
  // El panel con el que se trabajaba antes del activo: ahí se abre lo que el activo manda «al lado».
  const anterior = useRef<number | undefined>(undefined)
  // «Abrir al lado» con tres o cuatro paneles (2026-12-13, Edison: «se abre donde sea; que me dé opción para colocarlo en
  // el lugar correcto»): la primera vez se pregunta sobre los propios paneles; lo elegido se recuerda para ese panel de
  // origen y el aviso de después deja elegir otro (y devuelve al equivocado lo que tenía).
  const [eligiendo, setEligiendo] = useState<{ desde: number; ruta: string; sugerido: number; aqui?: boolean; propuestos?: number[] } | null>(null)
  const preferido = useRef(new Map<number, number>())
  const numeroDe = (id: number) => (leerDivision()?.paneles.findIndex((x) => x.id === id) ?? -1) + 1
  const abrirEn = useCallback((desde: number, destino: number, ruta: string, delPar = false) => {
    marcos.current.get(destino)?.contentWindow?.postMessage({ qillqa: 'ir', ruta }, window.location.origin)
    // El que pidió sigue siendo el activo: quien recorre una lista sigue en ella.
    setDivision((x) => {
      if (!x) return x
      const n = anotarRuta(x, destino, ruta)
      if (n.maximizado === undefined || delPar) return n
      return n.paneles.length > 2 ? { ...verJuntos(n, desde, destino), activo: desde } : maximizar(n, null)
    })
  }, [])
  const elegirPanel = (destino: number) => {
    const e = eligiendo
    if (!e) return
    setEligiendo(null)
    // «Aquí mismo» (cada cosa en su módulo): el panel que lo pidió va él; en «abrir al lado», tocarlo es cancelar.
    if (destino === e.desde) { if (e.aqui) marcos.current.get(destino)?.contentWindow?.postMessage({ qillqa: 'ir', ruta: e.ruta }, window.location.origin); return }
    if (!e.aqui) preferido.current.set(e.desde, destino)
    abrirEn(e.desde, destino, e.ruta)
  }
  useEffect(() => {
    if (!eligiendo) return
    const tecla = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') { setEligiendo(null); return }
      const d = leerDivision()
      const elegido = ev.key === 'Enter' ? eligiendo.sugerido : d?.paneles[Number(ev.key) - 1]?.id
      if (elegido === undefined || !/^(Enter|[1-9])$/.test(ev.key)) return
      ev.preventDefault()
      elegirPanel(elegido)
    }
    window.addEventListener('keydown', tecla)
    window.focus()
    return () => window.removeEventListener('keydown', tecla)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eligiendo])
  const activoVisto = useRef<number | undefined>(undefined)

  useEffect(() => {
    const f = () => setAncho(window.innerWidth)
    window.addEventListener('resize', f)
    return () => window.removeEventListener('resize', f)
  }, [])

  const dividida = division !== null && ancho >= ANCHO_MINIMO

  // Con la ventana angosta los paneles se desmontan: al volver, cada uno reabre donde iba y no donde nació.
  useEffect(() => { if (!dividida) origenes.current.clear() }, [dividida])

  // Lo que cambia se recuerda; la dirección de la ventana es la del panel activo.
  useEffect(() => {
    if (!division) return
    guardarDivision(division)
    if (direccion(window.location) !== division.afuera) window.history.replaceState(null, '', division.afuera)
    // Y en su grupo de trabajo (o en la vista libre): cada grupo queda como se dejó.
    setGrupos((g) => anotar(g, division))
  }, [division])
  // Solo se escribe lo que cambió AQUÍ: este componente también se monta dentro de cada panel y en la ventana sin
  // dividir, y una copia vieja de la lista no debe pisar la guardada. Lo que cambia otra ventana se recibe y no se reescribe.
  const gruposGuardados = useRef(grupos)
  useEffect(() => {
    if (grupos === gruposGuardados.current) return
    gruposGuardados.current = grupos
    const cambio = cambiaronLosGrupos(grupos)
    guardarGrupos(grupos)
    // Un cambio de verdad lleva su hora y sube a la cuenta, para los otros equipos (abajo).
    if (cambio) { guardarCuando(Date.now()); subirPronto.current() }
  }, [grupos])
  // LOS GRUPOS EN LA CUENTA (src/grupos.ts): solo la ventana de afuera habla con el servidor (los paneles comparten su
  // almacén). Al abrir y al volver a la ventana se compara: lo más nuevo gana; lo de aquí sube un momento después del
  // último cambio, para no escribir en cada paso.
  const subirPronto = useRef<() => void>(() => {})
  useEffect(() => {
    if (window.self !== window.top || !localStorage.getItem('qillqa_token')) return
    let espera: number | undefined
    let ultima = 0
    const subir = () => {
      const en = leerCuando()
      if (!en) return
      api<{ grupos: unknown; en: number; guardado?: boolean }>('/api/vista/grupos', { method: 'PUT', body: JSON.stringify({ grupos: leerGrupos(), en }) })
        .then((r) => { if (r.guardado === false) adoptar(r) })
        .catch(() => { /* sin red: sube al volver */ })
    }
    const adoptar = (r: { grupos: unknown; en: number }) => {
      const traidos = normalizarGrupos(r.grupos)
      guardarGrupos(traidos)
      guardarCuando(r.en)
      gruposGuardados.current = traidos
      setGrupos(traidos)
    }
    const comparar = () => {
      if (Date.now() - ultima < 20_000) return
      ultima = Date.now()
      api<{ grupos: unknown; en: number }>('/api/vista/grupos')
        .then((r) => {
          const que = compararConLaCuenta(leerCuando(), r)
          if (que === 'adoptar') adoptar(r)
          else if (que === 'subir') subir()
          // La primera vez: la cuenta aún no tiene nada y este equipo ya tenía sus grupos de antes; suben tal como están.
          else if (!leerCuando() && (r.grupos === null || r.grupos === undefined) && localStorage.getItem('qillqa_grupos')) { guardarCuando(Date.now()); subir() }
        })
        .catch(() => { /* sin red o servidor de antes: sigue la copia del equipo */ })
    }
    subirPronto.current = () => { window.clearTimeout(espera); espera = window.setTimeout(subir, 2500) }
    const alVolver = () => { if (document.visibilityState === 'visible') comparar() }
    comparar()
    window.addEventListener('focus', alVolver)
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      window.clearTimeout(espera)
      subirPronto.current = () => {}
      window.removeEventListener('focus', alVolver)
      document.removeEventListener('visibilitychange', alVolver)
    }
  }, [])
  useEffect(() => {
    const alGuardar = (e: StorageEvent) => {
      if (e.key !== 'qillqa_grupos') return
      const leidos = leerGrupos()
      gruposGuardados.current = leidos
      setGrupos(leidos)
    }
    window.addEventListener('storage', alGuardar)
    return () => window.removeEventListener('storage', alGuardar)
  }, [])

  /** Salir: la ventana vuelve a ser una sola, en la dirección que se diga (la del panel activo). */
  const salir = useCallback((ruta: string) => {
    guardarDivision(null)
    window.location.assign(ruta)
  }, [])

  // Mirar los paneles: dónde va cada uno, cómo se titula y cuál tiene el foco.
  const mirar = useCallback(() => {
    const vistos: { id: number; ruta: string; titulo: string; foco: boolean; atras: boolean }[] = []
    for (const [id, marco] of marcos.current) {
      try {
        const w = marco.contentWindow
        if (!w || w.location.origin !== window.location.origin) continue
        // Un panel que cayó en el ingreso (sesión cerrada o vencida): toda la ventana va al ingreso.
        if (w.location.pathname === '/login') { window.location.replace('/login'); return }
        vistos.push({ id, ruta: direccion(w.location), titulo: rotulo(w.document.title, QILLQA.nombre), foco: document.activeElement === marco, atras: w.document.querySelector(`[${ATRAS_PANEL}]`) !== null })
      } catch {
        /* el panel salió del sitio: no se le lee nada */
      }
    }
    setDivision((d) => {
      if (!d) return d
      let n = d
      for (const v of vistos) {
        n = anotarRuta(n, v.id, v.ruta)
        if (v.foco && n.activo !== v.id && n.paneles.some((p) => p.id === v.id)) n = { ...n, activo: v.id }
      }
      const afuera = rutaDeSalida(n)
      return afuera === n.afuera ? n : { ...n, afuera }
    })
    setTitulos((t) => (vistos.some((v) => t[v.id] !== v.titulo) ? { ...t, ...Object.fromEntries(vistos.map((v) => [v.id, v.titulo])) } : t))
    setConAtras((t) => (vistos.some((v) => (t[v.id] ?? false) !== v.atras) ? { ...t, ...Object.fromEntries(vistos.map((v) => [v.id, v.atras])) } : t))
  }, [])

  useEffect(() => {
    if (!dividida) return
    const reloj = window.setInterval(mirar, 800)
    // El foco pasa a un iframe: la ventana de afuera lo pierde. Se mira enseguida para marcar el panel activo.
    const alPerderFoco = () => window.setTimeout(mirar, 0)
    window.addEventListener('blur', alPerderFoco)
    return () => { window.clearInterval(reloj); window.removeEventListener('blur', alPerderFoco) }
  }, [dividida, mirar])

  const activo = division?.activo
  useEffect(() => {
    if (activo === undefined || activo === activoVisto.current) return
    anterior.current = activoVisto.current
    activoVisto.current = activo
  }, [activo])

  // Un panel pide abrir una pantalla AL LADO: va al panel con el que se trabajaba antes (o al siguiente), sin recargarlo.
  useEffect(() => {
    if (!dividida) return
    const alMensaje = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return
      const m = e.data as { qillqa?: string; ruta?: string; fase?: string; x?: number; y?: number; abrir?: boolean; lista?: boolean } | null
      const desde = [...marcos.current].find(([, marco]) => marco.contentWindow === e.source)?.[0]
      if (desde === undefined) return
      // La barra de un panel se arrastra (Marco.tsx): el puntero viene en las medidas del panel; aquí, en las de la ventana.
      if (m?.qillqa === 'mover-panel') {
        if (m.fase === 'cancelar') { setLlevando(null); return }
        const origen = marcos.current.get(desde)?.getBoundingClientRect()
        if (!origen) return
        const x = origen.left + (m.x ?? 0), y = origen.top + (m.y ?? 0)
        let sobre: number | null = null
        for (const [id, marco] of marcos.current) {
          const r = marco.getBoundingClientRect()
          if (id !== desde && r.width > 0 && r.height > 0 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) sobre = id
        }
        if (m.fase === 'fin') {
          setLlevando(null)
          if (sobre !== null) { const a = sobre; setDivision((d) => (d ? permutar(d, desde, a) : d)) }
        } else setLlevando((v) => (v && v.id === desde && v.sobre === sobre ? v : { id: desde, sobre }))
        return
      }
      // El botón de la esquina de un panel (Marco.tsx): ponerlo en toda la ventana, o volver a verlos todos.
      if (m?.qillqa === 'maximizar') {
        setDivision((x) => (x ? maximizar(x, x.maximizado !== undefined && (x.maximizado === desde || x.junto === desde) ? null : desde) : x))
        return
      }
      // Lo relacionado con lo que se trabaja en un panel (entrePaneles.ts): va al panel que ya está en ese módulo, sin
      // recargarlo ni quitarle el foco al que avisa. Sin ninguno, solo si se pidió abrirlo sigue como «al lado».
      if (m?.qillqa === 'relacionado' && typeof m.ruta === 'string') {
        const ruta = rutaInterna(m.ruta, window.location.origin)
        const d = leerDivision()
        if (!ruta || !d) return
        const destino = panelRelacionado(d, desde, ruta, Boolean(m.abrir), Boolean(m.lista))
        if (destino !== null) {
          if (d.paneles.find((p) => p.id === destino)?.ruta !== ruta) {
            // Si el panel de destino aún está cargando no oye el aviso: se le repite hasta que esté en esa pantalla.
            // (solo mientras siga donde estaba: si ya se movió, el aviso llegó o la persona siguió por su cuenta).
            let antes: string | null = null
            const llevar = (intento: number) => {
              const w = marcos.current.get(destino)?.contentWindow
              try {
                if (!w) return
                const aqui = direccion(w.location)
                if (aqui === ruta || (antes !== null && aqui !== antes)) return
                antes = aqui
              } catch { return }
              w.postMessage({ qillqa: 'ir', ruta, siguiendo: true }, window.location.origin)
              if (intento < 4) window.setTimeout(() => llevar(intento + 1), 1500)
            }
            llevar(0)
            setDivision((x) => (x ? anotarRuta(x, destino, ruta) : x))
          }
          return
        }
        if (!m.abrir) return
      } else if (m?.qillqa === 'a-su-modulo' && typeof m.ruta === 'string') {
        // Cada cosa en su módulo (division.ts): al panel que ya está en ese módulo; con varios, con uno ocupado en un
        // trabajo o sin ninguno, se pregunta, y el propio panel que lo pidió también es una respuesta.
        const ruta = rutaInterna(m.ruta, window.location.origin)
        const d = leerDivision()
        if (!ruta || !d) return
        const aqui = () => marcos.current.get(desde)?.contentWindow?.postMessage({ qillqa: 'ir', ruta }, window.location.origin)
        const { directo, propuestos } = destinoPorModulo(d, desde, ruta)
        // Con uno en grande los demás no se ven: no hay dónde elegir; va al único de ese módulo o sigue en el suyo.
        if (d.maximizado !== undefined) { if (directo !== null) abrirEn(desde, directo, ruta); else aqui(); return }
        if (directo === null) { setEligiendo({ desde, ruta, sugerido: propuestos[0] ?? desde, aqui: true, propuestos }); return }
        const antes = d.paneles.find((p) => p.id === directo)?.ruta
        abrirEn(desde, directo, ruta)
        avisoBreve(`Abierto en el panel ${numeroDe(directo)}, que ya estaba en ese módulo`, { etiqueta: 'Elegir otro', alHacer: () => {
          if (antes && antes !== ruta) abrirEn(desde, directo, antes)
          setEligiendo({ desde, ruta, sugerido: desde, aqui: true, propuestos: [] })
        } })
        return
      } else if (m?.qillqa !== 'abrir-al-lado' || typeof m.ruta !== 'string') return
      const ruta = rutaInterna(m.ruta, window.location.origin)
      const d = leerDivision()
      if (!ruta || !d) return
      // Con un par a la vista, «al lado» es el otro del par; con uno solo en grande, el destino se pone a su lado
      // (o se vuelve a verlos todos, si solo hay dos): lo que se abre nunca queda detrás, sin verse.
      const delPar = d.junto !== undefined && (desde === d.maximizado || desde === d.junto)
      const sugerido = panelDeAlLado(d, desde, anterior.current)
      // Con tres o cuatro a la vista hay más de un «al lado»: va al que se eligió antes desde este panel o se pregunta.
      const varios = !delPar && d.maximizado === undefined && d.paneles.length > 2
      const recordado = preferido.current.get(desde)
      const vale = recordado !== undefined && recordado !== desde && d.paneles.some((p) => p.id === recordado)
      if (varios && !vale) { setEligiendo({ desde, ruta, sugerido }); return }
      const destino = delPar ? (desde === d.maximizado ? d.junto! : d.maximizado!) : varios ? recordado! : sugerido
      if (varios) {
        const antes = d.paneles.find((p) => p.id === destino)?.ruta
        avisoBreve(`Abierto en el panel ${numeroDe(destino)}`, { etiqueta: 'Elegir otro', alHacer: () => {
          preferido.current.delete(desde)
          if (antes && antes !== ruta) abrirEn(desde, destino, antes)
          setEligiendo({ desde, ruta, sugerido: destino })
        } })
      }
      abrirEn(desde, destino, ruta, delPar)
    }
    window.addEventListener('message', alMensaje)
    return () => window.removeEventListener('message', alMensaje)
  }, [dividida])

  // Ctrl+F con el foco en esta barra: el buscador del panel activo (buscarModulo.ts); dentro de un panel lo atiende él.
  useEffect(() => {
    if (!dividida) return
    const tecla = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'f') return
      const d = leerDivision()
      const marco = d ? marcos.current.get(d.activo) : undefined
      try {
        const doc = marco?.contentDocument
        if (!doc) return
        marco.focus()
        if (buscarEnModulo(doc)) e.preventDefault()
      } catch { /* el panel salió del sitio */ }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [dividida])

  // El título de la ventana, el del panel activo.
  const tituloActivo = division ? titulos[division.activo] : undefined
  useEffect(() => {
    if (dividida && tituloActivo) document.title = `${tituloActivo} · Vista dividida · ${QILLQA.nombre}`
  }, [dividida, tituloActivo])

  /** Lo que se elige en la barra (un módulo, un aviso, el perfil) se abre en el panel activo, sin recargarlo. */
  const irEnActivo = useCallback((destino: string) => {
    const ruta = rutaInterna(destino, window.location.origin)
    const d = leerDivision()
    if (!ruta || !d) return
    marcos.current.get(d.activo)?.contentWindow?.postMessage({ qillqa: 'ir', ruta }, window.location.origin)
    setDivision((x) => (x ? anotarRuta(x, x.activo, ruta) : x))
  }, [])

  /** «Atrás» va una vez, en esta barra: pulsa la flecha (oculta) de la cabecera del panel activo, con lo que ella haga. */
  const atrasEnActivo = useCallback(() => {
    const d = leerDivision()
    if (!d) return
    try {
      marcos.current.get(d.activo)?.contentWindow?.document.querySelector<HTMLElement>(`[${ATRAS_PANEL}]`)?.click()
    } catch {
      /* el panel salió del sitio: no hay a dónde volver */
    }
    window.setTimeout(mirar, 150)
  }, [mirar])

  if (!division || !dividida) return sinMarco

  // Dos a la vista y los demás detrás (un segundo split dentro de la división): se trazan como dos columnas.
  const par = parALaVista(division)
  const t = trazado(par ?? division)
  const unoSolo = division.maximizado
  const enRejilla = unoSolo === undefined || par !== null
  const aLaVista = (id: number) => unoSolo === undefined || id === unoSolo || id === division.junto
  // Con uno maximizado, los nombres de arriba hacen de pestañas: elegir otro lo pone a él en toda la ventana y, con
  // Mayús, a su lado. Con un par a la vista, el elegido toma el lugar del que no se estaba usando.
  const enfocar = (id: number, sumar = false) => {
    setDivision((d) => (d ? elegirEnFoco(d, id, sumar) : d))
    marcos.current.get(id)?.focus()
  }
  /** Mover la línea, igualar e intercambiar: en el par a la vista o en la disposición entera. */
  const mover = (eje: 'x' | 'y', indice: number, f: number, juntas = false) =>
    setDivision((d) => (d ? (d.junto !== undefined ? moverCorteJunto(d, f) : moverSeparador(d, eje, indice, f, juntas)) : d))
  const alternarMaximizado = (id: number) => setDivision((d) => (d ? maximizar(d, d.maximizado === id ? null : id) : d))
  const delMenu = menu ? division.paneles.findIndex((p) => p.id === menu.id) : -1
  /** Hacer algo desde el menú del panel y cerrarlo. */
  const conMenu = (f: (id: number) => void) => () => { const id = menu?.id; setMenu(null); if (id !== undefined) f(id) }
  const cerrar = (id: number) => {
    const queda = cerrarPanel(division, id)
    if (queda) { origenes.current.delete(id); marcos.current.delete(id); setDivision(queda) }
    else salir((division.paneles.find((p) => p.id !== id) ?? division.paneles[0]).ruta)
  }

  // --- grupos de trabajo ---
  const grupo = grupoDe(grupos, division)
  /** Pasar a otro grupo (`null`: sin grupo). El de ahora queda guardado; los paneles del nuevo nacen con otro `id`. */
  const irAGrupo = (id: string | null) => {
    setMenuGrupos(null)
    if ((grupo?.id ?? null) === id) return
    const guardados = anotar(grupos, division)
    const destino = divisionDe(guardados, id)
    if (!destino) return
    const nueva = conIdsDesde(destino, Math.max(...division.paneles.map((p) => p.id)))
    origenes.current.clear()
    setTitulos({})
    setConAtras({})
    setGrupos(guardados)
    setDivision({ ...nueva, afuera: rutaDeSalida(nueva) })
  }
  /** Un grupo nuevo con lo que hay en pantalla; enseguida se le escribe el nombre en la barra. */
  const nuevoGrupo = () => {
    setMenuGrupos(null)
    const r = crearGrupo(anotar(grupos, division), `g${Date.now().toString(36)}`, '', division)
    setGrupos(r.grupos)
    setDivision(r.division)
    porNombrar.current = grupoDe(r.grupos, r.division)?.nombre ?? ''
  }
  /** Un grupo nuevo que empieza de cero, en el Inicio (2026-12-13, Edison: uno que no sea copia de la vista de ahora):
   *  el de ahora queda guardado y los paneles del nuevo nacen con otro `id`. */
  const nuevoGrupoEnBlanco = () => {
    setMenuGrupos(null)
    const blanca = conIdsDesde(dividir('/', 'columnas'), Math.max(...division.paneles.map((p) => p.id)))
    const r = crearGrupo(anotar(grupos, division), `g${Date.now().toString(36)}`, '', { ...blanca, afuera: rutaDeSalida(blanca) })
    if (r.division.grupo === undefined) return
    origenes.current.clear()
    setTitulos({})
    setConAtras({})
    setGrupos(r.grupos)
    setDivision(r.division)
    porNombrar.current = grupoDe(r.grupos, r.division)?.nombre ?? ''
  }
  /** La vista de la pantalla pasa a ser la guardada del grupo: paneles, disposición, tamaños y dónde va cada uno. */
  const guardarVista = () => {
    setMenuGrupos(null)
    if (!grupo) return
    setGrupos((g) => fijarVista(g, grupo.id, division))
    avisoBreve(`Vista guardada en «${grupo.nombre}».`)
  }
  /** Volver a la vista guardada del grupo (se desordenó, o se abrió algo de paso). */
  const volverAGuardada = () => {
    setMenuGrupos(null)
    const fijada = grupo && vistaFijada(grupo)
    if (!fijada) return
    const nueva = conIdsDesde(fijada, Math.max(...division.paneles.map((p) => p.id)))
    origenes.current.clear()
    setTitulos({})
    setConAtras({})
    setDivision({ ...nueva, grupo: grupo.id, afuera: rutaDeSalida(nueva) })
  }
  const vistaCambiada = Boolean(grupo && cambioLaVista(grupo, division))
  const terminarNombre = (guardar: boolean) => {
    if (guardar && grupo && nombrando !== null) setGrupos((g) => renombrarGrupo(g, grupo.id, nombrando))
    setNombrando(null)
  }
  const quitarGrupo = () => {
    setMenuGrupos(null)
    if (!grupo) return
    setGrupos((g) => eliminarGrupo(g, grupo.id))
    setDivision((d) => { if (!d) return d; const { grupo: _g, ...resto } = d; return resto })
  }

  /** A qué fracción de la rejilla cae un punto de la pantalla, en el eje del separador. */
  const fraccion = (eje: 'x' | 'y', x: number, y: number): number => {
    const r = rejilla.current?.getBoundingClientRect()
    if (!r) return 0.5
    // Sin el relleno de la rejilla (a los lados y abajo): el corte cae justo bajo el puntero.
    return eje === 'x' ? (x - r.left - SEPARADOR) / Math.max(1, r.width - 2 * SEPARADOR) : (y - r.top) / Math.max(1, r.height - SEPARADOR)
  }

  return (
    <MemoryRouter initialEntries={[QUIETO]}>
    <Puente alIr={irEnActivo} />
    <Box sx={{ height: '100dvh', display: 'flex', flexDirection: 'column', bgcolor: PALETA.fondo, overflow: 'hidden' }}>
      <Box component="nav" aria-label="Vista dividida"
        sx={{ height: ALTO_BARRA, flex: '0 0 auto', display: 'flex', alignItems: 'center', gap: 0.5, pl: 0.75, pr: 1, color: PALETA.textoSecundario,
          // Los botones de toda la ventana caben en el alto de esta barra: se achican, no la hacen crecer.
          '& > .MuiIconButton-root, & > .MuiBadge-root > .MuiIconButton-root': { p: 0.5 } }}>
        <GlobalIzquierda />
        {/* La flecha de atrás de los paneles, una sola (Edison, 2026-12-11): vuelve un paso en el panel activo. */}
        <Tooltip title={conAtras[division.activo] ? 'Atrás, en el panel activo' : 'El panel activo está en la pantalla principal de su módulo'}>
          <Box component="span" sx={{ display: 'inline-flex' }}>
            <IconButton color="inherit" size="small" disabled={!conAtras[division.activo]} onClick={atrasEnActivo} aria-label="Atrás, en el panel activo" sx={{ p: 0.5 }}>
              <ArrowBackIcon fontSize="small" />
            </IconButton>
          </Box>
        </Tooltip>
        <Box sx={{ width: '1px', height: 20, bgcolor: 'divider', mx: 0.5, flexShrink: 0 }} />
        {/* El grupo de trabajo (2026-12-13): cuál es este, y de un toque a otro. Al crear o renombrar, el nombre se escribe aquí. */}
        {nombrando !== null ? (
          <InputBase autoFocus value={nombrando} onChange={(e) => setNombrando(e.target.value)} onFocus={(e) => e.target.select()}
            onBlur={() => terminarNombre(true)} placeholder="Nombre del grupo"
            onKeyDown={(e) => { if (e.key === 'Enter') terminarNombre(true); else if (e.key === 'Escape') terminarNombre(false) }}
            inputProps={{ 'aria-label': 'Nombre del grupo de trabajo', maxLength: 40 }}
            sx={{ width: 200, height: 28, px: 1, fontSize: ESCALA.nota, borderRadius: `${RADIO.control}px`, boxShadow: `0 0 0 1.5px ${PALETA.acento}`, bgcolor: PALETA.superficie }} />
        ) : (
          <Tooltip title="Grupos de trabajo: cada uno recuerda sus paneles y dónde iba cada uno">
            <ButtonBase onClick={(e) => setMenuGrupos(e.currentTarget)} aria-haspopup="menu" aria-label={`Grupo de trabajo: ${grupo?.nombre ?? 'sin grupo'}`}
              sx={{ height: 28, pl: 0.75, pr: 0.25, gap: 0.5, flexShrink: 0, maxWidth: 220, borderRadius: `${RADIO.control}px`, fontFamily: 'inherit', color: grupo ? PALETA.texto : PALETA.textoSecundario, '&:hover': { bgcolor: PALETA.velo } }}>
              <WorkspacesOutlinedIcon sx={{ fontSize: 16 }} />
              <Typography component="span" noWrap sx={{ fontSize: ESCALA.nota, fontWeight: grupo ? PESO.destacado : PESO.normal }}>{grupo?.nombre ?? 'Sin grupo'}</Typography>
              <KeyboardArrowDownIcon sx={{ fontSize: 16, color: PALETA.textoTenue }} />
            </ButtonBase>
          </Tooltip>
        )}
        <Box sx={{ width: '1px', height: 20, bgcolor: 'divider', mx: 0.5, flexShrink: 0 }} />
        {/* Los paneles, en su orden: el nombre lleva a él y la equis lo cierra. */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minWidth: 0, flex: '0 1 auto', overflow: 'hidden' }}>
          {division.paneles.map((p, i) => {
            const activo = p.id === division.activo
            const nombre = titulos[p.id] ?? 'Abriendo…'
            return (
              <Box key={p.id} sx={{ display: 'flex', alignItems: 'center', minWidth: 0, borderRadius: `${RADIO.control}px`,
                // Con algunos detrás, los que están a la vista se distinguen de los que esperan.
                bgcolor: activo ? PALETA.veloMedio : unoSolo !== undefined && aLaVista(p.id) ? PALETA.velo : 'transparent', '&:hover': { bgcolor: activo ? PALETA.veloMedio : PALETA.velo } }}>
                <ButtonBase onClick={(e) => enfocar(p.id, e.shiftKey)} aria-current={activo ? 'true' : undefined} aria-label={`Panel ${i + 1}: ${nombre}`}
                  aria-haspopup="menu" title={unoSolo !== undefined && !aLaVista(p.id) && par === null && division.paneles.length > 2 ? 'Clic: verlo en grande. Mayús + clic: verlo junto al que está a la vista. Clic derecho: más opciones' : 'Clic derecho: más opciones. Doble clic: maximizar'}
                  onDoubleClick={() => alternarMaximizado(p.id)}
                  onContextMenu={(e) => { e.preventDefault(); setMenu({ id: p.id, x: e.clientX, y: e.clientY }) }}
                  sx={{ minWidth: 0, height: 28, pl: 1, pr: 0.5, gap: 0.75, borderRadius: `${RADIO.control}px`, fontFamily: 'inherit' }}>
                  <Typography component="span" sx={{ fontSize: ESCALA.pequeno, color: PALETA.textoTenue, fontVariantNumeric: 'tabular-nums' }}>{i + 1}</Typography>
                  <Typography component="span" noWrap sx={{ fontSize: ESCALA.nota, maxWidth: 220, fontWeight: activo ? PESO.destacado : PESO.normal, color: activo ? PALETA.texto : PALETA.textoSecundario }}>
                    {nombre}
                  </Typography>
                </ButtonBase>
                <Tooltip title={division.paneles.length === 2 ? 'Cerrar el panel y salir de la vista dividida' : 'Cerrar el panel'}>
                  <IconButton size="small" onClick={() => cerrar(p.id)} aria-label={`Cerrar el panel ${i + 1}`} sx={{ width: OBJETIVO.minimo, height: OBJETIVO.minimo, mr: 0.25, color: PALETA.textoTenue }}>
                    <CloseIcon sx={{ fontSize: 14 }} />
                  </IconButton>
                </Tooltip>
              </Box>
            )
          })}
        </Box>
        {division.paneles.length < MAX_PANELES && (
          <Tooltip title="Añadir un panel">
            <IconButton size="small" onClick={() => setDivision((d) => (d ? anadirPanel(d) : d))} aria-label="Añadir un panel" sx={{ color: PALETA.textoSecundario }}>
              <AddIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        )}
        <Box sx={{ flex: 1 }} />
        <Tooltip title={division.enlazados ? 'Paneles enlazados: lo que elige en una lista se abre en el panel de al lado. Pulse para soltarlos' : 'Enlazar los paneles: lo que elija en una lista se abrirá en el panel de al lado'}>
          <ToggleButton value="enlazados" size="small" selected={division.enlazados === true} aria-label="Enlazar los paneles"
            onChange={() => setDivision((d) => (d ? { ...d, enlazados: !d.enlazados } : d))}
            sx={{ px: 1, py: 0.25, mr: 0.5, gap: 0.5, textTransform: 'none', fontSize: ESCALA.nota }}>
            <LinkIcon fontSize="small" />
            {division.enlazados ? 'Enlazados' : 'Enlazar'}
          </ToggleButton>
        </Tooltip>
        {unoSolo !== undefined && (
          <Button size="small" color="inherit" startIcon={<CloseFullscreenIcon sx={{ fontSize: '16px !important' }} />}
            onClick={() => setDivision((d) => (d ? maximizar(d, null) : d))} sx={{ mr: 0.5, fontSize: ESCALA.nota, whiteSpace: 'nowrap' }}>
            Ver todos
          </Button>
        )}
        {/* Las mixtas piden tres paneles (con dos son lado a lado) y la cuadrícula, cuatro. Con uno maximizado ninguna está puesta. */}
        <ToggleButtonGroup size="small" exclusive value={unoSolo === undefined ? forma(division) : null} aria-label="Disposición de los paneles"
          onChange={(_, v: Disposicion | null) => v && setDivision((d) => (d ? cambiarDisposicion(d, v) : d))}>
          {DISPOSICIONES.filter((x) => (x.id === 'cuadricula' ? division.paneles.length === 4 : !MIXTAS.includes(x.id) || division.paneles.length > 2)).map((x) => (
            <Tooltip key={x.id} title={x.nombre}>
              <ToggleButton value={x.id} aria-label={x.nombre} sx={{ px: 0.75, py: 0.5 }}><Esquema de={x.id} /></ToggleButton>
            </Tooltip>
          ))}
        </ToggleButtonGroup>
        {!comoAplicacion() && (
          <Tooltip title={completa ? 'Salir de pantalla completa (Esc)' : 'Pantalla completa: sin las barras del navegador'}>
            <IconButton size="small" onClick={() => void alternarPantallaCompleta()} aria-label={completa ? 'Salir de pantalla completa' : 'Pantalla completa'} sx={{ ml: 0.5, color: PALETA.textoSecundario }}>
              {completa ? <FullscreenExitIcon fontSize="small" /> : <FullscreenIcon fontSize="small" />}
            </IconButton>
          </Tooltip>
        )}
        <Button size="small" color="inherit" onClick={() => { recordarSalida(grupo?.id ?? null); salir('/') }} title="Va al Inicio; desde ahí se vuelve a esta vista de un toque" sx={{ ml: 0.5, fontSize: ESCALA.nota, whiteSpace: 'nowrap' }}>
          Salir de la vista dividida
        </Button>
        <Box sx={{ width: '1px', height: 20, bgcolor: 'divider', mx: 0.5, flexShrink: 0 }} />
        <GlobalDerecha />
      </Box>

      {/* El nombre se escribe en la barra recién cuando el menú terminó de cerrarse: antes, el menú le quita el foco. */}
      <Menu anchorEl={menuGrupos} open={menuGrupos !== null} onClose={() => setMenuGrupos(null)} MenuListProps={{ dense: true }}
        TransitionProps={{ onExited: () => { if (porNombrar.current !== null) { setNombrando(porNombrar.current); porNombrar.current = null } } }}>
        <ListSubheader sx={{ lineHeight: '28px', fontSize: ESCALA.pequeno, bgcolor: 'transparent' }}>Grupos de trabajo</ListSubheader>
        {grupos.lista.map((g) => (
          <MenuItem key={g.id} selected={g.id === grupo?.id} onClick={() => irAGrupo(g.id)}>
            <ListItemIcon>{g.id === grupo?.id && <CheckIcon fontSize="small" />}</ListItemIcon>
            <ListItemText primary={g.nombre} secondary={resumenDe(g.id === grupo?.id ? division : g.division)}
              primaryTypographyProps={{ fontSize: ESCALA.nota }} secondaryTypographyProps={{ fontSize: ESCALA.pequeno, noWrap: true, sx: { maxWidth: 280 } }} />
          </MenuItem>
        ))}
        <MenuItem selected={!grupo} onClick={() => irAGrupo(null)}>
          <ListItemIcon>{!grupo && <CheckIcon fontSize="small" />}</ListItemIcon>
          <ListItemText primary="Sin grupo" secondary="La vista libre, como la dejó" primaryTypographyProps={{ fontSize: ESCALA.nota }} secondaryTypographyProps={{ fontSize: ESCALA.pequeno }} />
        </MenuItem>
        <Divider />
        {grupos.lista.length < MAX_GRUPOS && (
          <MenuItem onClick={nuevoGrupo}><ListItemIcon><AddIcon fontSize="small" /></ListItemIcon> Nuevo grupo con esta vista</MenuItem>
        )}
        {grupos.lista.length < MAX_GRUPOS && (
          <MenuItem onClick={nuevoGrupoEnBlanco}>
            <ListItemIcon><AddIcon fontSize="small" /></ListItemIcon>
            <ListItemText primary="Nuevo grupo en blanco" secondary="Empieza en el Inicio; esta vista queda guardada" primaryTypographyProps={{ fontSize: 'inherit' }} secondaryTypographyProps={{ fontSize: ESCALA.pequeno }} />
          </MenuItem>
        )}
        {/* Guardar lo personalizado (anchos, paneles, pantallas) y volver a ello: solo cuando la pantalla ya no es la guardada. */}
        {grupo && vistaCambiada && (
          <MenuItem onClick={guardarVista}>
            <ListItemIcon><SaveOutlinedIcon fontSize="small" /></ListItemIcon>
            <ListItemText primary="Guardar esta vista en el grupo" secondary="Paneles, tamaños y la pantalla de cada uno" primaryTypographyProps={{ fontSize: ESCALA.nota }} secondaryTypographyProps={{ fontSize: ESCALA.pequeno }} />
          </MenuItem>
        )}
        {grupo && vistaCambiada && vistaFijada(grupo) && <MenuItem onClick={volverAGuardada}><ListItemIcon><RestoreIcon fontSize="small" /></ListItemIcon> Volver a la vista guardada</MenuItem>}
        {grupo && !vistaCambiada && <MenuItem disabled><ListItemIcon><CheckIcon fontSize="small" /></ListItemIcon> Vista guardada</MenuItem>}
        {grupo && <MenuItem onClick={() => { porNombrar.current = grupo.nombre; setMenuGrupos(null) }}><ListItemIcon><EditOutlinedIcon fontSize="small" /></ListItemIcon> Cambiar el nombre</MenuItem>}
        {grupo && <MenuItem onClick={quitarGrupo}><ListItemIcon><DeleteOutlineIcon fontSize="small" /></ListItemIcon> Eliminar este grupo (la vista se queda)</MenuItem>}
        {baseQueFalta(grupos).length > 0 && (
          <MenuItem onClick={() => { setMenuGrupos(null); setGrupos((g) => ({ ...g, lista: [...g.lista, ...baseQueFalta(g)] })) }}><ListItemIcon /> Volver a traer los grupos de base</MenuItem>
        )}
      </Menu>

      <Menu open={menu !== null && delMenu >= 0} onClose={() => setMenu(null)} anchorReference="anchorPosition"
        anchorPosition={menu ? { top: menu.y, left: menu.x } : undefined} MenuListProps={{ dense: true }}>
        <MenuItem onClick={conMenu(alternarMaximizado)}>
          <ListItemIcon>{unoSolo === menu?.id ? <CloseFullscreenIcon fontSize="small" /> : <OpenInFullIcon fontSize="small" />}</ListItemIcon>
          {unoSolo === menu?.id ? 'Volver a ver todos' : 'Maximizar este panel'}
        </MenuItem>
        {/* Dos a la vista y los demás detrás: con tres o cuatro paneles, trabajar un rato con dos sin cerrar ninguno. */}
        {division.paneles.length > 2 && <ListSubheader sx={{ lineHeight: '28px', fontSize: ESCALA.pequeno, bgcolor: 'transparent' }}>Verlo solo junto a</ListSubheader>}
        {division.paneles.length > 2 && division.paneles.map((p, i) => p.id !== menu?.id && (
          <MenuItem key={p.id} selected={par !== null && aLaVista(p.id) && menu !== null && aLaVista(menu.id)}
            onClick={conMenu((id) => { setDivision((d) => (d ? verJuntos(d, id, p.id) : d)); marcos.current.get(id)?.focus() })}>
            <ListItemIcon><Esquema de="columnas2" /></ListItemIcon>
            <Typography component="span" noWrap sx={{ fontSize: 'inherit', maxWidth: 260 }}>{i + 1} · {titulos[p.id] ?? 'Abriendo…'}</Typography>
          </MenuItem>
        ))}
        <Divider />
        <ListSubheader sx={{ lineHeight: '28px', fontSize: ESCALA.pequeno, bgcolor: 'transparent' }}>Ponerlo</ListSubheader>
        {LADOS.map((l) => (
          <MenuItem key={l.lado} onClick={conMenu((id) => setDivision((d) => (d ? ponerGrande(d, id, l.lado) : d)))}>
            <ListItemIcon><Esquema de={l.lado} /></ListItemIcon>
            {l.nombre}
          </MenuItem>
        ))}
        {delMenu > 0 && <MenuItem onClick={conMenu((id) => setDivision((d) => (d ? moverPanel(d, id, delMenu - 1) : d)))}><ListItemIcon /> Un lugar antes</MenuItem>}
        {delMenu < division.paneles.length - 1 && <MenuItem onClick={conMenu((id) => setDivision((d) => (d ? moverPanel(d, id, delMenu + 1) : d)))}><ListItemIcon /> Un lugar después</MenuItem>}
        <Divider />
        <MenuItem onClick={conMenu((id) => marcos.current.get(id)?.contentWindow?.location.reload())}>
          <ListItemIcon><RefreshIcon fontSize="small" /></ListItemIcon> Recargar
        </MenuItem>
        <MenuItem onClick={conMenu((id) => { const p = division.paneles.find((x) => x.id === id); if (p) window.open(p.ruta, '_blank', 'noopener') })}>
          <ListItemIcon><OpenInNewIcon fontSize="small" /></ListItemIcon> Abrir en otra pestaña del navegador
        </MenuItem>
        <Divider />
        <MenuItem onClick={conMenu(cerrar)}><ListItemIcon><CloseIcon fontSize="small" /></ListItemIcon> Cerrar el panel</MenuItem>
        <MenuItem onClick={conMenu((id) => { const p = division.paneles.find((x) => x.id === id); if (p) salir(p.ruta) })}>
          <ListItemIcon /> Cerrar los demás y salir de la vista dividida
        </MenuItem>
      </Menu>

      <AvisoBreve />
      <Box ref={rejilla}
        sx={{ flex: 1, minHeight: 0, position: 'relative', overflow: 'hidden', display: 'grid', px: `${SEPARADOR}px`, pb: `${SEPARADOR}px`,
          ...(enRejilla ? { gridTemplateColumns: t.columnas, gridTemplateRows: t.filas } : { gridTemplateColumns: 'minmax(0, 1fr)', gridTemplateRows: 'minmax(0, 1fr)' }) }}>
        {[...division.paneles].sort((a, b) => a.id - b.id).map((p) => {
          const i = division.paneles.indexOf(p)
          // Su lugar en lo que se traza: la disposición entera o el par a la vista (-1: espera detrás).
          const lugar = (par ?? division).paneles.findIndex((x) => x.id === p.id)
          if (!origenes.current.has(p.id)) origenes.current.set(p.id, p.ruta)
          const activo = p.id === division.activo
          const escondido = enRejilla ? lugar < 0 : p.id !== unoSolo
          return (
            <Box key={p.id}
              // Con uno maximizado los demás siguen montados y con su medida, sin pintarse: al volver están donde se dejaron.
              sx={{ ...(enRejilla && lugar >= 0 ? { gridColumn: t.paneles[lugar].columna, gridRow: t.paneles[lugar].fila, ...(t.paneles[lugar].ancho ? { width: t.paneles[lugar].ancho, justifySelf: t.paneles[lugar].al } : {}) } : !enRejilla && p.id === unoSolo ? { gridColumn: '1', gridRow: '1' } : { visibility: 'hidden', pointerEvents: 'none', zIndex: -1, top: 0, left: 0, width: medidas.current.get(p.id)?.ancho ?? '100%', height: medidas.current.get(p.id)?.alto ?? '100%' }), minWidth: 0, minHeight: 0, borderRadius: `${RADIO.tarjeta}px`, overflow: 'hidden',
                bgcolor: PALETA.superficie, boxShadow: `0 0 0 ${activo ? 1.5 : 1}px ${activo ? PALETA.acento : PALETA.borde}`,
                // Mientras se lleva un panel: el que va se atenúa y aquel sobre el que se soltaría se marca.
                position: escondido ? 'absolute' : 'relative', opacity: llevando?.id === p.id ? 0.55 : 1, transition: 'opacity .12s',
                ...(llevando?.sobre === p.id ? { boxShadow: `0 0 0 3px ${PALETA.acento}`, '&::after': { content: '"Soltar aquí: cambian de lugar"', position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', bgcolor: 'rgba(255,255,255,.72)', color: PALETA.texto, fontSize: ESCALA.nota, fontWeight: PESO.destacado, borderRadius: 'inherit', pointerEvents: 'none' } } : {}) }}>
              {eligiendo && lugar >= 0 && (
                <ButtonBase onClick={() => elegirPanel(p.id)} aria-label={p.id === eligiendo.desde ? (eligiendo.aqui ? 'Abrir aquí mismo' : 'Cancelar') : `Abrir en el panel ${i + 1}: ${titulos[p.id] ?? ''}`}
                  sx={{ position: 'absolute', inset: 0, zIndex: 2, flexDirection: 'column', gap: 0.5, px: 2, textAlign: 'center', backdropFilter: 'blur(3px)',
                    bgcolor: p.id === eligiendo.desde ? 'rgba(255,255,255,.55)' : 'rgba(255,255,255,.86)', color: p.id === eligiendo.desde ? PALETA.textoTenue : PALETA.texto,
                    boxShadow: p.id === eligiendo.sugerido || eligiendo.propuestos?.includes(p.id) ? `inset 0 0 0 2px ${PALETA.acento}` : 'none', transition: 'background-color .12s',
                    '&:hover': p.id === eligiendo.desde ? {} : { bgcolor: 'rgba(255,255,255,.96)', boxShadow: `inset 0 0 0 3px ${PALETA.acento}` } }}>
                  {p.id === eligiendo.desde ? (
                    <Typography sx={{ fontSize: ESCALA.base }}>{eligiendo.aqui ? `Abrir aquí mismo${p.id === eligiendo.sugerido ? ' · Intro' : ''} · Esc cancela` : 'Desde aquí · Esc cancela'}</Typography>
                  ) : (<>
                    <Typography sx={{ fontSize: 40, lineHeight: 1, fontWeight: PESO.titulo }}>{i + 1}</Typography>
                    <Typography noWrap sx={{ fontSize: ESCALA.base, color: PALETA.textoSecundario, maxWidth: '100%' }}>{titulos[p.id] ?? 'Abriendo…'}</Typography>
                    {eligiendo.propuestos?.includes(p.id) && <Typography sx={{ fontSize: ESCALA.pequeno, color: PALETA.acento, fontWeight: PESO.destacado }}>Ya está en ese módulo</Typography>}
                    <Typography sx={{ fontSize: ESCALA.base, fontWeight: PESO.destacado }}>Abrir aquí{p.id === eligiendo.sugerido ? ' · Intro' : ''}</Typography>
                  </>)}
                </ButtonBase>
              )}
              <Box component="iframe" name={NOMBRE_PANEL + p.id} src={origenes.current.get(p.id)} title={`Panel ${i + 1}: ${titulos[p.id] ?? QILLQA.nombre}`}
                ref={(el: HTMLIFrameElement | null) => { if (el) marcos.current.set(p.id, el); else marcos.current.delete(p.id) }}
                onLoad={mirar}
                // Mientras se arrastra un separador el puntero no debe caer dentro de un panel.
                sx={{ width: '100%', height: '100%', border: 0, display: 'block', pointerEvents: arrastrando ? 'none' : 'auto' }} />
            </Box>
          )
        })}
        {enRejilla && t.separadores.map((s) => (
          <Tooltip key={`${s.eje}${s.indice}`} title={s.desde ? 'Arrastre para cambiar el tamaño de esta fila (con Mayús, el de las dos); doble clic los iguala' : 'Arrastre para cambiar el tamaño; doble clic los iguala'} enterDelay={900} placement={s.eje === 'x' ? 'right' : 'bottom'}>
            <Box role="separator" tabIndex={0} aria-orientation={s.eje === 'x' ? 'vertical' : 'horizontal'} aria-label="Tamaño de los paneles"
              onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); setArrastrando(true) }}
              onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) mover(s.eje, s.indice, fraccion(s.eje, e.clientX, e.clientY), e.shiftKey) }}
              onPointerUp={(e) => { e.currentTarget.releasePointerCapture(e.pointerId); setArrastrando(false) }}
              onPointerCancel={() => setArrastrando(false)}
              onDoubleClick={() => setDivision((d) => (d ? (d.junto !== undefined ? { ...d, corteJunto: 0.5 } : igualar(d)) : d))}
              onKeyDown={(e) => {
                const paso = (s.eje === 'x' ? { ArrowLeft: -1, ArrowRight: 1 } : { ArrowUp: -1, ArrowDown: 1 } as Record<string, number>)[e.key as 'ArrowLeft']
                if (!paso) return
                e.preventDefault()
                const r = e.currentTarget.getBoundingClientRect()
                const aqui = fraccion(s.eje, r.left + r.width / 2, r.top + r.height / 2)
                mover(s.eje, s.indice, aqui + paso * 0.02)
              }}
              sx={{ gridColumn: s.columna, gridRow: s.fila, ...(s.desde ? { width: SEPARADOR, ml: s.desde, justifySelf: 'start' } : {}), cursor: s.eje === 'x' ? 'col-resize' : 'row-resize', touchAction: 'none', position: 'relative', overflow: 'visible', display: 'flex', alignItems: 'center', justifyContent: 'center', outline: 'none', zIndex: 1,
                '&::after': { content: '""', borderRadius: 1, bgcolor: 'transparent', transition: 'background-color .15s', ...(s.eje === 'x' ? { width: 2, height: 40 } : { width: 40, height: 2 }) },
                '&:hover::after, &:focus-visible::after': { bgcolor: PALETA.acento } }}>
              {/* Intercambiar los paneles que separa: se asoma sobre el separador, a media altura; en la cuadrícula, uno
                  por cada par de vecinos. */}
              {(s.cambios ?? [{ indice: s.indice, en: '' }]).map((c) => (
              <IconButton key={c.indice} size="small" aria-label="Intercambiar estos dos paneles" title="Intercambiar estos dos paneles"
                onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}
                onClick={(e) => { e.stopPropagation(); setDivision((d) => (d ? (d.junto !== undefined ? intercambiarJuntos(d) : intercambiar(d, s.eje, c.indice)) : d)) }}
                sx={{ position: 'absolute', ...(c.en ? { left: c.en, transform: 'translateX(-50%)' } : {}), width: OBJETIVO.minimo, height: OBJETIVO.minimo, p: 0, cursor: 'pointer',
                  color: PALETA.textoSecundario, bgcolor: PALETA.superficie, boxShadow: `0 0 0 1px ${PALETA.borde}, 0 1px 3px rgba(0,0,0,.12)`, '&:hover': { bgcolor: PALETA.superficie, color: PALETA.texto } }}>
                {s.eje === 'x' ? <SwapHorizIcon sx={{ fontSize: 16 }} /> : <SwapVertIcon sx={{ fontSize: 16 }} />}
              </IconButton>
              ))}
            </Box>
          </Tooltip>
        ))}
      </Box>
    </Box>
    </MemoryRouter>
  )
}
