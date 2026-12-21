/**
 * QINTI, LA COMPAÑERA (2026-11-24, Edison). Una sola para todo Qillqa (se monta en App): en el Inicio se posa junto al saludo y al
 * entrar a un módulo vuela a su sitio, que cada uno elige arrastrándola. Mira, se ladea, se acicala, duerme; se deja acariciar,
 * juega un momento y celebra lo terminado. Ayuda sin conversación: un punto (o una línea, si se eligió) cuando tiene algo
 * verdadero que decir, y al tocarla, la herramienta. Con quien escribe se queda quieta y, si le tapa, se desvanece.
 * Sus reglas y lo que ofrece, en src/qinti.ts; el dibujo, en Dibujo.tsx; el panel, en PanelQinti.tsx.
 */
import { Component, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import IconButton from '@mui/material/IconButton'
import Popover, { type PopoverActions } from '@mui/material/Popover'
import useMediaQuery from '@mui/material/useMediaQuery'
import { keyframes, useTheme } from '@mui/material/styles'
import CloseIcon from '@mui/icons-material/Close'
import { api, sesionVigente } from '../../api'
import { moduloActivo } from '../../modulos'
import { modulosVisibles } from '../../navegacion'
import { PALETA } from '../../paleta'
import HojaDeslizable from '../HojaDeslizable'
import { useGestoOcultar } from '../useGestoOcultar'
import {
  alSoltar, gestoTactil, PULSACION, pxDe, ayudasDe, callada, DATOS_DE, descartar, diaDe, distinta, encarinada, enConcentracion, EVENTO_CONTEXTO, EVENTO_LOGRO, EVENTO_QINTI, guardar,
  leer, leerCasa, panelDeQinti, ponerCasa, horaDeDormir, puntoAlSoltar, sitioDePunto, panelBajo, type CajaPanel, conLetras, contarTravesura, permitida, puedeTraviesa, recordarPermiso, mirada, OCIO, rutaSinTravesuras, siguienteTravesura, type CuentaTravesuras, type Travesura, moduloDeRuta, puedeHablar, puedeSenalar, rutaSinQinti, enEditorDeFotos, saludoAlLlegar, textoSaludo, type Ayuda, type Contexto, type Datos, type Descartes, type Preferencias,
} from '../../qinti'
import { EVENTO_LECTURA_QINTI, oirTitulos, qintiPuedeLeer } from '../../qintiLectura'
import { frase, PERSONALIDADES, personalidadDe, type Ocasion } from '../../qintiPersonalidad'
import Dibujo, { type Gesto } from './Dibujo'
import PanelQinti from './PanelQinti'
import { hacer as hacerTravesura, sabeEsconder } from './travesuras'
import { leerDivision } from '../../division'
import { miPanel } from '../../entrePaneles'

const aparecer = keyframes`from { opacity: 0; transform: translateY(4px) } to { opacity: 1; transform: none }`
const esconder = keyframes`0%, 100% { transform: none } 18%, 60% { transform: translateX(var(--fuera)) } 72% { transform: translateX(calc(var(--fuera) * 0.55)) }`

const CLAVES = { descartes: 'qillqa_qinti_descartes', visita: 'qillqa_qinti_visita', caricias: 'qillqa_qinti_caricias', travesuras: 'qillqa_qinti_travesuras', entradas: 'qillqa_qinti_entradas', arrimada: 'qillqa_qinti_arrimada', consejo: 'qillqa_qinti_consejo_tactil' }
const leerJson = <T,>(clave: string, omision: T): T => { try { return (JSON.parse(localStorage.getItem(clave) ?? 'null') as T) ?? omision } catch { return omision } }
const ponerJson = (clave: string, v: unknown) => { try { localStorage.setItem(clave, JSON.stringify(v)) } catch { /* sin almacenamiento */ } }

/** Sin actividad, a los tres minutos se duerme. */
const SUENO = 180_000
/** Tras la última tecla, lo que espera antes de considerar que ya no se escribe. */
const PAUSA_ESCRITURA = 6_000
/** Cada cuánto se vuelve a leer lo del módulo (ms). */
const RELEER = 300_000
const DATO: Record<keyof Datos, { ruta: string; modulo: 'tareas' | 'recibidos' | 'documentos' }> = {
  dia: { ruta: '/api/agenda/hoy', modulo: 'tareas' }, recibidos: { ruta: '/api/entradas/resumen', modulo: 'recibidos' }, borradores: { ruta: '/api/documentos/mis-borradores', modulo: 'documentos' },
}

const editable = (e: Element | null): e is HTMLElement => {
  const h = e as HTMLElement | null
  return Boolean(h && (h.isContentEditable || h.tagName === 'TEXTAREA' || (h.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|range|color|file)$/.test((h as HTMLInputElement).type))))
}

/** El trino: dos notas muy suaves, sin archivo. Solo si se pidió, y siempre tras un toque. */
function trinar() {
  try {
    const a = new AudioContext()
    ;[[1900, 0], [2500, 0.09]].forEach(([f, t]) => {
      const o = a.createOscillator()
      const g = a.createGain()
      o.frequency.setValueAtTime(f, a.currentTime + t)
      o.frequency.exponentialRampToValueAtTime(f * 1.35, a.currentTime + t + 0.07)
      g.gain.setValueAtTime(0.0001, a.currentTime + t)
      g.gain.exponentialRampToValueAtTime(0.03, a.currentTime + t + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + t + 0.09)
      o.connect(g).connect(a.destination)
      o.start(a.currentTime + t)
      o.stop(a.currentTime + t + 0.1)
    })
    window.setTimeout(() => void a.close(), 400)
  } catch { /* sin audio */ }
}

/** La percha: donde se posa en una página (el Inicio, junto al saludo). */
export function PerchaQinti() {
  const celular = useMediaQuery(useTheme().breakpoints.down('md'))
  const [p, setP] = useState(leer)
  useEffect(() => {
    const cambio = (e: Event) => setP((e as CustomEvent<Preferencias>).detail)
    // Lo que se cambia en otro panel u otra pestaña (dónde se la dejó, su tamaño) llega por `storage`.
    const deFuera = (e: StorageEvent) => { if (!e.key || e.key === 'qillqa_qinti') setP(leer()) }
    window.addEventListener(EVENTO_QINTI, cambio)
    window.addEventListener('storage', deFuera)
    return () => { window.removeEventListener(EVENTO_QINTI, cambio); window.removeEventListener('storage', deFuera) }
  }, [])
  if (p.lugar === 'oculta' || !permitida()) return null
  return <Box data-percha-qinti aria-hidden sx={{ width: pxDe(p.tamano, celular) * 1.25 + 8, height: pxDe(p.tamano, celular) + 8, flexShrink: 0 }} />
}

/** Si algo de Qinti falla, desaparece ella: nunca la página. */
class Red extends Component<{ children: React.ReactNode }, { cayo: boolean }> {
  state = { cayo: false }
  static getDerivedStateFromError() { return { cayo: true } }
  render() { return this.state.cayo ? null : this.props.children }
}

export default function Qinti() {
  return <Red><SegunDonde /></Red>
}

/** En la vista dividida cada panel es un documento con su Qinti: se queda solo la del panel activo (Edison, 2026-12-11).
 *  La ventana de afuera guarda cuál es en `qillqa_division`; el navegador lo avisa a los paneles con `storage`. */
/** Si el punto (medido en este panel) cae fuera de él, el panel de la vista dividida que está debajo. */
function panelAlSoltar(x: number, y: number): ReturnType<typeof panelBajo> {
  if (x >= 0 && y >= 0 && x < window.innerWidth && y < window.innerHeight) return null
  try {
    const marco = window.frameElement?.getBoundingClientRect()
    if (!marco) return null
    const cajas: CajaPanel[] = [...window.parent.document.querySelectorAll<HTMLIFrameElement>('iframe[name^="qillqa-panel-"]')].map((f) => {
      const r = f.getBoundingClientRect()
      return { id: Number(f.name.replace('qillqa-panel-', '')), x: r.left, y: r.top, ancho: r.width, alto: r.height }
    }).filter((c) => c.ancho > 0 && c.alto > 0)
    return panelBajo(marco.left + x, marco.top + y, cajas)
  } catch { return null }
}

function useEnPanelActivo(): boolean {
  const yo = miPanel()
  // Va al panel que se usa, salvo que se la haya dejado en uno (arrastrándola): ahí se queda, sin ir de panel en panel.
  const aqui = () => { const d = leerDivision(); return !yo || !d || panelDeQinti(leer().sigue, leerCasa(), d.paneles.map((x) => x.id), d.activo) === yo }
  const [activo, setActivo] = useState(aqui)
  useEffect(() => {
    if (!yo) return
    const mirar = () => setActivo(aqui())
    const alGuardar = (e: StorageEvent) => { if (!e.key || e.key === 'qillqa_division' || e.key.startsWith('qillqa_qinti')) mirar() }
    window.addEventListener('storage', alGuardar)
    window.addEventListener('focus', mirar)
    window.addEventListener(EVENTO_QINTI, mirar)
    mirar()
    return () => { window.removeEventListener('storage', alGuardar); window.removeEventListener('focus', mirar); window.removeEventListener(EVENTO_QINTI, mirar) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [yo])
  return activo
}

function SegunDonde() {
  const enPanelActivo = useEnPanelActivo()
  const { pathname, search } = useLocation()
  const [p, setP] = useState<Preferencias>(leer)
  useEffect(() => {
    const cambio = (e: Event) => setP((e as CustomEvent<Preferencias>).detail)
    // Lo que se cambia en otro panel u otra pestaña (dónde se la dejó, su tamaño) llega por `storage`.
    const deFuera = (e: StorageEvent) => { if (!e.key || e.key === 'qillqa_qinti') setP(leer()) }
    window.addEventListener(EVENTO_QINTI, cambio)
    window.addEventListener('storage', deFuera)
    return () => { window.removeEventListener(EVENTO_QINTI, cambio); window.removeEventListener('storage', deFuera) }
  }, [])
  const sesion = sesionVigente() && localStorage.getItem('qillqa_clave_temporal') !== 'si'
  // Administración decide quién la ve: se pregunta al entrar y, como mucho, cada diez minutos.
  const preguntado = useRef({ token: '', en: 0 })
  useEffect(() => {
    const token = localStorage.getItem('qillqa_token') ?? ''
    // Nunca donde no hay sesión que valga (el ingreso, la mesa pública): ahí un 401 sería «cerrar sesión» y volver al ingreso, en bucle.
    if (!sesion || rutaSinQinti(pathname) || (preguntado.current.token === token && Date.now() - preguntado.current.en < 600_000)) return
    preguntado.current = { token, en: Date.now() }
    api<{ activa: boolean }>('/api/cuenta/qinti').then((r) => recordarPermiso(r.activa)).catch(() => {})
  }, [sesion, pathname])
  if (!permitida() || !enPanelActivo) return null
  if (!sesion || rutaSinQinti(pathname) || enEditorDeFotos(pathname, search) || p.lugar === 'oculta' || (p.lugar === 'inicio' && pathname !== '/')) return null
  return <Companera p={p} pathname={pathname} />
}

function Companera({ p, pathname }: { p: Preferencias; pathname: string }) {
  const celular = useMediaQuery(useTheme().breakpoints.down('md'))
  const modulos = useMemo(() => modulosVisibles(), [])
  const modulo = moduloDeRuta(pathname, modulos)
  const boton = useRef<HTMLButtonElement | null>(null)
  const caja = useRef<HTMLDivElement | null>(null)
  const px = pxDe(p.tamano, celular)
  const ancho = px * 1.25 + 8
  const alto = px + 8
  const quieta = enConcentracion(p, new Date())
  const nombre = (localStorage.getItem('qillqa_nombre') ?? '').split(' ')[0]

  // ── Dónde está: en la percha de la página, si se ve; si no, en su sitio ──────────────────────────────────────────────
  const [pos, setPos] = useState<{ x: number; y: number; percha: boolean } | null>(null)
  const [volando, setVolando] = useState(false)
  const arrastre = useRef<{ x: number; y: number; dx: number; dy: number; movio: boolean } | null>(null)
  // Lo que está haciendo de las suyas (null: nada), y con cuánta prisa se mueve.
  const enTravesura = useRef<AbortController | null>(null)
  const [prisa, setPrisa] = useState(0)
  // En el celular, arrimada a su borde (un golpe de dedo): asoma un poco y no estorba.
  const [arrimada, setArrimada] = useState(() => leerJson<boolean>(CLAVES.arrimada, false))
  const arrimar = (si: boolean) => { setArrimada(si); ponerJson(CLAVES.arrimada, si) }
  const ubicar = useCallback(() => {
    if (arrastre.current?.movio || enTravesura.current) return
    const r = document.querySelector('[data-percha-qinti]')?.getBoundingClientRect()
    const enPercha = r && r.top > 48 && r.bottom < window.innerHeight
    // En el celular, por encima de la barra flotante (cápsula de 60 px a 12 del borde).
    const abajo = celular ? 92 : 12
    const util = Math.max(1, window.innerHeight - 70 - 60 - alto)
    const borde = celular ? (arrimada ? -ancho * 0.5 : 6) : p.lado === 'izq' ? 8 : 16
    const x = p.lado === 'izq' ? borde : window.innerWidth - ancho - borde
    const nueva = p.punto ? { ...sitioDePunto(p.punto, window.innerWidth, window.innerHeight, ancho, alto), percha: false } : enPercha ? { x: r.left, y: r.top, percha: true } : { x, y: window.innerHeight - alto - abajo - p.altura * util, percha: false }
    setPos((v) => {
      if (v && v.x === nueva.x && v.y === nueva.y && v.percha === nueva.percha) return v
      if (v && v.percha !== nueva.percha) setVolando(true)
      return nueva
    })
  }, [p.lado, p.altura, p.punto, alto, ancho, celular, arrimada])
  useLayoutEffect(() => {
    ubicar()
    // La página nueva llega después de la ruta (cada una es un trozo): se mira un momento más, sin vigilar siempre.
    const ts = [120, 400, 900, 1800].map((t) => window.setTimeout(ubicar, t))
    let cuadro = 0
    const mover = () => { cancelAnimationFrame(cuadro); cuadro = requestAnimationFrame(ubicar) }
    window.addEventListener('resize', mover)
    window.addEventListener('scroll', mover, { capture: true, passive: true })
    return () => {
      ts.forEach((t) => window.clearTimeout(t))
      cancelAnimationFrame(cuadro)
      window.removeEventListener('resize', mover)
      window.removeEventListener('scroll', mover, { capture: true })
    }
  }, [ubicar, pathname])
  useEffect(() => {
    if (!volando) return
    const t = window.setTimeout(() => setVolando(false), 900)
    return () => window.clearTimeout(t)
  }, [volando])

  // ── Qué hace: un gesto a la vez, y dura poco ─────────────────────────────────────────────────────────────────────────
  const [gesto, setGesto] = useState<Gesto>('quieta')
  const actual = useRef<Gesto>('quieta')
  useEffect(() => { actual.current = gesto }, [gesto])
  const finGesto = useRef(0)
  const hacer = useCallback((g: Gesto, ms: number) => {
    window.clearTimeout(finGesto.current)
    setGesto(g)
    finGesto.current = window.setTimeout(() => setGesto('quieta'), ms)
  }, [])
  useEffect(() => () => window.clearTimeout(finGesto.current), [])
  const [dormida, setDormida] = useState(false)
  // De madrugada duerme aunque se trabaje a su lado; tocarla la desvela un momento y vuelve a dormirse.
  const [noche, setNoche] = useState(() => horaDeDormir(new Date()))
  const [desvelada, setDesvelada] = useState(false)
  const finDesvelo = useRef(0)
  const desvelar = useCallback(() => {
    setDesvelada(true)
    window.clearTimeout(finDesvelo.current)
    finDesvelo.current = window.setTimeout(() => setDesvelada(false), 25_000)
  }, [])
  useEffect(() => {
    const t = window.setInterval(() => setNoche(horaDeDormir(new Date())), 60_000)
    return () => { window.clearInterval(t); window.clearTimeout(finDesvelo.current) }
  }, [])
  const duerme = noche && !desvelada
  const duermeYa = useRef(duerme)
  useEffect(() => { duermeYa.current = duerme }, [duerme])
  const [ojo, setOjo] = useState({ x: 0, y: 0 })
  const [encima, setEncima] = useState(false)
  const [escondida, setEscondida] = useState(false)

  // ── Lo que está pasando: si se escribe, si hay una ventana, si se presenta ───────────────────────────────────────────
  const [escribiendo, setEscribiendo] = useState(false)
  const [tapa, setTapa] = useState(false)
  useEffect(() => {
    let cuadro = 0
    let sueno = 0
    let pausa = 0
    const activa = () => {
      setDormida(false)
      window.clearTimeout(sueno)
      sueno = window.setTimeout(() => setDormida(true), SUENO)
    }
    const mover = (e: PointerEvent) => {
      if (cuadro) return
      cuadro = requestAnimationFrame(() => {
        cuadro = 0
        activa()
        const r = boton.current?.getBoundingClientRect()
        if (r && !quieta) setOjo(mirada(e.clientX - (r.left + r.width * 0.31), e.clientY - (r.top + r.height * 0.3)))
      })
    }
    // ¿Está encima de donde se escribe? Solo entonces se desvanece: acompañar no es estorbar.
    const medir = () => {
      const e = document.activeElement
      const a = editable(e) ? e.getBoundingClientRect() : null
      const b = boton.current?.getBoundingClientRect()
      setTapa(Boolean(a && b && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top))
    }
    const tecla = () => {
      activa()
      if (!editable(document.activeElement)) return
      setEscribiendo(true)
      medir()
      window.clearTimeout(pausa)
      pausa = window.setTimeout(() => setEscribiendo(false), PAUSA_ESCRITURA)
    }
    const foco = () => {
      medir()
      if (!editable(document.activeElement)) { window.clearTimeout(pausa); setEscribiendo(false) }
    }
    activa()
    window.addEventListener('pointermove', mover, { passive: true })
    window.addEventListener('keydown', tecla, true)
    window.addEventListener('focusin', foco)
    window.addEventListener('focusout', foco)
    return () => {
      cancelAnimationFrame(cuadro)
      window.clearTimeout(sueno)
      window.clearTimeout(pausa)
      window.removeEventListener('pointermove', mover)
      window.removeEventListener('keydown', tecla, true)
      window.removeEventListener('focusin', foco)
      window.removeEventListener('focusout', foco)
    }
  }, [quieta])
  const momento = useCallback(() => ({
    escribiendo, concentracion: quieta, pantallaCompleta: Boolean(document.fullscreenElement),
    ventana: Boolean(document.querySelector('.MuiDialog-root, .MuiDrawer-modal, .MuiModal-root:not([data-qinti]) .MuiBackdrop-root:not(.MuiBackdrop-invisible)')),
  }), [escribiendo, quieta])

  // ── Lo que dice en una línea, y solo cuando puede ────────────────────────────────────────────────────────────────────
  const [globo, setGlobo] = useState<{ texto: string; ayuda?: Ayuda } | null>(null)
  const decir = useCallback((texto: string, ayuda?: Ayuda, ms = 5000) => {
    if (duermeYa.current) return
    setGlobo({ texto, ayuda })
    window.setTimeout(() => setGlobo((g) => (g?.texto === texto ? null : g)), ms)
  }, [])

  // Al llegar: con palabras una vez al día, con el ala si se estuvo fuera, nada al cambiar de módulo.
  useEffect(() => {
    const ahora = new Date()
    const saludo = saludoAlLlegar(leerJson<number | null>(CLAVES.visita, null), ahora)
    const t = window.setTimeout(() => {
      ponerJson(CLAVES.visita, Date.now())
      if (saludo === 'ninguno' || quieta) return
      hacer('saluda', 1900)
      // En el Inicio la página ya saluda con palabras: Qinti, con el ala.
      if (saludo === 'completo' && p.nivel !== 'tranquila' && !momento().ventana && !document.querySelector('[data-percha-qinti]')) decir(textoSaludo(nombre, ahora), undefined, 4000)
    }, 1400)
    const latido = window.setInterval(() => { if (document.visibilityState === 'visible') ponerJson(CLAVES.visita, Date.now()) }, 60_000)
    return () => { window.clearTimeout(t); window.clearInterval(latido) }
    // Solo al llegar (esta pieza se monta una vez por carga).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Lo terminado se celebra; lo que anuncia la pantalla se escucha.
  const [contexto, setContexto] = useState<Contexto | null>(null)
  const [logro, setLogro] = useState(false)
  // Quién es ahora: según el módulo, la hora y lo que pasa, o la que la persona fijó.
  const quien = personalidadDe(p.personalidad, { modulo, hora: new Date().getHours(), aMedias: Boolean(contexto?.notas.length), logro })
  const ficha = PERSONALIDADES[quien]
  const ultimaFrase = useRef<string | null>(null)
  const dichoDe = useCallback((o: Ocasion) => { ultimaFrase.current = frase(quien, o, ultimaFrase.current, Math.random()); return ultimaFrase.current }, [quien])
  // Al cambiar de ánimo, una vueltita; y una vez al día por cada uno, una palabra.
  const antes = useRef(quien)
  useEffect(() => {
    if (antes.current === quien) return
    antes.current = quien
    if (quieta || enTravesura.current) return
    const t = window.setTimeout(() => {
      const m = momento()
      if (m.escribiendo || m.ventana || m.pantallaCompleta) return
      hacer('celebra', 900)
      const dia = diaDe(new Date())
      const v = leerJson<{ dia: string; quienes: string[] }>(CLAVES.entradas, { dia: '', quienes: [] })
      const quienes = v.dia === dia ? v.quienes : []
      if (p.nivel === 'tranquila' || quienes.includes(quien)) return
      ponerJson(CLAVES.entradas, { dia, quienes: [...quienes, quien] })
      decir(dichoDe(logro ? 'logro' : 'entrar'), undefined, 3200)
    }, 1600)
    return () => window.clearTimeout(t)
  }, [quien, quieta, momento, hacer, decir, dichoDe, logro, p.nivel])
  useEffect(() => {
    const logro = () => {
      setDormida(false)
      setLogro(true)
      window.setTimeout(() => setLogro(false), 45_000)
      if (!quieta) hacer('celebra', 1200)
    }
    const oir = (e: Event) => setContexto((e as CustomEvent<Contexto | null>).detail)
    window.addEventListener(EVENTO_LOGRO, logro)
    window.addEventListener(EVENTO_CONTEXTO, oir)
    return () => {
      window.removeEventListener(EVENTO_LOGRO, logro)
      window.removeEventListener(EVENTO_CONTEXTO, oir)
    }
  }, [hacer, quieta])

  // Sus pequeños gestos, de vez en cuando y nunca mientras se escribe.
  const ultimo = useRef<Gesto | null>(null)
  useEffect(() => {
    if (quieta || escribiendo || dormida || encima) return
    const t = window.setInterval(() => {
      if (document.visibilityState !== 'visible' || Math.random() < 0.4) return
      const g = distinta<Gesto>(ficha.gestos, ultimo.current, Math.random())
      ultimo.current = g
      if (actual.current === 'quieta') hacer(g, g === 'bosteza' ? 1100 : 2200)
    }, ficha.ritmo)
    return () => window.clearInterval(t)
  }, [quieta, escribiendo, dormida, encima, hacer, ficha])

  // ── Lo que ofrece ────────────────────────────────────────────────────────────────────────────────────────────────────
  const [datos, setDatos] = useState<Datos>({})
  const [cargando, setCargando] = useState(false)
  const leido = useRef<Partial<Record<keyof Datos, number>>>({})
  const leerDatos = useCallback(async (forzar = false) => {
    const faltan = (modulo ? DATOS_DE[modulo] ?? [] : []).filter((k) => moduloActivo(DATO[k].modulo) && (forzar || Date.now() - (leido.current[k] ?? 0) > RELEER))
    if (!faltan.length) return
    faltan.forEach((k) => { leido.current[k] = Date.now() })
    const r = await Promise.all(faltan.map((k) => api<unknown>(DATO[k].ruta).then((v) => [k, v] as const).catch(() => null)))
    setDatos((d) => ({ ...d, ...Object.fromEntries(r.filter((x) => x !== null)) }))
  }, [modulo])
  // Con la página ya a la vista y solo si puede señalar algo: no compite con la carga.
  useEffect(() => {
    if (quieta || p.nivel === 'tranquila') return
    const t = window.setTimeout(() => void leerDatos(), 3500)
    return () => window.clearTimeout(t)
  }, [leerDatos, quieta, p.nivel, pathname])
  const [descartes, setDescartes] = useState<Descartes>(() => leerJson<Descartes>(CLAVES.descartes, {}))
  const hoy = diaDe(new Date())
  const ayudas = useMemo(() => ayudasDe(modulo, datos, contexto, new Date()).filter((a) => !callada(a, descartes, hoy)), [modulo, datos, contexto, descartes, hoy])
  const apartar = (id: string) => { const n = descartar(descartes, id, hoy); setDescartes(n); ponerJson(CLAVES.descartes, n) }
  // Lo que ya vio en esta página no vuelve a señalarse.
  const [vistas, setVistas] = useState<string[]>([])
  const nueva = ayudas.find((a) => !vistas.includes(`${pathname}|${a.id}`)) ?? null
  const senala = Boolean(nueva) && puedeSenalar(momento(), p.nivel)
  useEffect(() => {
    if (!nueva || !puedeHablar(momento(), p.nivel)) return
    const t = window.setTimeout(() => {
      if (!puedeHablar(momento(), p.nivel)) return
      hacer('curiosa', 2600)
      decir(nueva.texto, nueva, 8000)
      setVistas((v) => [...v, `${pathname}|${nueva.id}`])
    }, 2500)
    return () => window.clearTimeout(t)
  }, [nueva, momento, p.nivel, hacer, decir, pathname])

  // ── Sus travesuras: solo si nadie usa la pantalla; al primer movimiento, todo vuelve ────────────────────────────────
  const [travesura, setTravesura] = useState<Travesura | null>(null)
  const ultimaTravesura = useRef<Travesura | null>(null)
  const traviesa = useCallback(async (pedida = false) => {
    const cuenta = leerJson<CuentaTravesuras | null>(CLAVES.travesuras, null)
    if (enTravesura.current || document.visibilityState !== 'visible' || rutaSinTravesuras(pathname) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    if (!pedida && (duermeYa.current || !puedeTraviesa(cuenta, new Date()))) return
    const m = momento()
    if (m.ventana || m.pantallaCompleta || m.concentracion) return
    let cual = siguienteTravesura(ultimaTravesura.current, Math.random())
    if (!sabeEsconder() && conLetras(cual)) cual = 'columpio'
    ultimaTravesura.current = cual
    if (!pedida) ponerJson(CLAVES.travesuras, contarTravesura(cuenta, new Date()))
    // Dos señales: alguien se asomó (movió el ratón): se queda quieta, con cara de yo no fui. Hizo algo: recién ahí lo arregla.
    const asomo = new AbortController()
    const fin = new AbortController()
    let golpe = false
    enTravesura.current = fin
    setDormida(false)
    setGlobo(null)
    setTravesura(cual)
    const empezo = Date.now()
    let camino = 0
    const actuar = () => {
      if (pedida && Date.now() - empezo < 800) return
      fin.abort()
      asomo.abort()
    }
    // Si cambia la página misma (su tamaño, se imprime), no hay nada que mostrar: todo de golpe a su sitio.
    const cambia = () => { golpe = true; fin.abort(); asomo.abort() }
    const mover = (e: PointerEvent) => {
      if (pedida && Date.now() - empezo < 1500) return
      camino += Math.hypot(e.movementX, e.movementY)
      if (camino > 24) asomo.abort()
    }
    const opciones = { capture: true, passive: true } as const
    const acciones = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const
    const cambios = ['beforeprint', 'resize', 'popstate'] as const
    window.addEventListener('pointermove', mover, opciones)
    acciones.forEach((x) => window.addEventListener(x, actuar, opciones))
    cambios.forEach((x) => window.addEventListener(x, cambia, opciones))
    fin.signal.addEventListener('abort', () => asomo.abort(), { once: true })
    const w = px * 1.25
    const h = px
    const comio = await hacerTravesura(cual, {
      senal: asomo.signal,
      gesto: (g) => { window.clearTimeout(finGesto.current); setGesto(g) },
      boca: () => { const r = caja.current?.getBoundingClientRect(); return { x: (r?.left ?? 0) + 4, y: (r?.top ?? 0) + h * 0.24 } },
      // La punta del pico está a un 2 % del ancho y un 24 % del alto del dibujo (más los 4 px del botón).
      irA: (x, y, ms) => { setPrisa(ms); setPos({ x: x - 4 - w * 0.02, y: y - 4 - h * 0.24, percha: false }) },
    }, fin.signal, () => golpe || fin.signal.reason === 'ruta', () => {
      window.clearTimeout(finGesto.current)
      setGesto('pillada')
      finGesto.current = window.setTimeout(() => setGesto('curiosa'), 1000)
    })
    window.removeEventListener('pointermove', mover, opciones)
    acciones.forEach((x) => window.removeEventListener(x, actuar, opciones))
    cambios.forEach((x) => window.removeEventListener(x, cambia, opciones))
    enTravesura.current = null
    setPrisa(0)
    setTravesura(null)
    hacer('pillada', 900)
    if (comio && !golpe && fin.signal.reason !== 'ruta') decir(dichoDe('pillada'), undefined, 2400)
    window.setTimeout(() => { setVolando(true); ubicar() }, 950)
  }, [pathname, momento, px, hacer, decir, dichoDe, ubicar])
  useEffect(() => () => enTravesura.current?.abort('ruta'), [pathname])
  // La espera no se reinicia cuando la travesura cambia de forma (un dato nuevo, un gesto): se llama a la última.
  const traviesaYa = useRef(traviesa)
  useEffect(() => { traviesaYa.current = traviesa }, [traviesa])
  useEffect(() => {
    if (!p.travesuras || quieta || p.nivel === 'tranquila') return
    // Una por periodo sin uso: no se vuelve a armar hasta que la persona haga algo.
    let espera = 0
    const armar = () => {
      if (enTravesura.current) return
      window.clearTimeout(espera)
      espera = window.setTimeout(() => void traviesaYa.current(), OCIO)
    }
    armar()
    const tipos = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'] as const
    tipos.forEach((x) => window.addEventListener(x, armar, { capture: true, passive: true }))
    return () => {
      window.clearTimeout(espera)
      tipos.forEach((x) => window.removeEventListener(x, armar, { capture: true }))
    }
  }, [p.travesuras, p.nivel, quieta])

  // ── Tocarla, acariciarla, jugar, llevarla ────────────────────────────────────────────────────────────────────────────
  const [abierto, setAbierto] = useState(false)
  const toque = useRef(0)
  const abrir = () => {
    setGlobo(null)
    setAbierto(true)
    hacer('curiosa', 1600)
    setVistas((v) => [...new Set([...v, ...ayudas.map((a) => `${pathname}|${a.id}`)])])
    setCargando(true)
    void leerDatos(true).finally(() => setCargando(false))
  }
  const tocar = () => {
    desvelar()
    if (arrastre.current?.movio) return
    if (arrimada && celular) arrimar(false)
    // Con el dedo, al instante: no se espera por si hay un segundo toque.
    if (dedo.current) { abrir(); return }
    // Dos toques seguidos: juega (se esconde tras el borde y se asoma). Uno: abre.
    if (toque.current) {
      window.clearTimeout(toque.current)
      toque.current = 0
      jugar()
      return
    }
    toque.current = window.setTimeout(() => { toque.current = 0; abrir() }, 230)
  }
  const jugar = () => {
    if (quieta) return
    setEscondida(true)
    window.setTimeout(() => { setEscondida(false); hacer('celebra', 1100) }, 2600)
  }
  const roce = useRef({ x: 0, y: 0, largo: 0, en: 0 })
  const [caricias, setCaricias] = useState(() => leerJson<number>(CLAVES.caricias, 0))
  const mimar = () => {
    setDormida(false)
    desvelar()
    hacer('contenta', 2000)
    if (p.sonido) trinar()
    const n = Math.min(caricias + 1, 99)
    setCaricias(n)
    ponerJson(CLAVES.caricias, n)
    // Una palabra de vez en cuando; lo demás lo dice el gesto.
    if (n % 4 === 2 && !abierto) decir(dichoDe('caricia'), undefined, 2200)
  }
  const acariciar = (e: React.PointerEvent) => {
    const r = roce.current
    const ahora = Date.now()
    if (ahora - r.en > 500) r.largo = 0
    else r.largo += Math.hypot(e.clientX - r.x, e.clientY - r.y)
    Object.assign(r, { x: e.clientX, y: e.clientY, en: ahora })
    if (r.largo < 150 || arrastre.current || quieta) return
    r.largo = 0
    mimar()
  }
  // El dedo no arrastra de entrada: un toque abre, frotar acaricia, y solo si se la mantiene pulsada se la lleva.
  const dedo = useRef<{ t: number; x: number; y: number; ux: number; uy: number; largo: number; mimada: boolean; pulso: number } | null>(null)
  const vibrar = (ms: number) => { try { navigator.vibrate?.(ms) } catch { /* sin vibración */ } }
  // Lo último de llevar y soltar, para los oyentes de la ventana que nacen al pulsar.
  const gestoYa = useRef<{ llevar: (e: React.PointerEvent) => void; soltar: (e: React.PointerEvent) => void }>({ llevar: () => {}, soltar: () => {} })
  const levantar = (e: { currentTarget: Element; pointerId: number }) => {
    arrastre.current!.movio = true
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* ya se soltó */ }
    setGlobo(null)
    desvelar()
    setGesto('vuela')
  }
  const bajar = (e: React.PointerEvent) => {
    const r = caja.current!.getBoundingClientRect()
    arrastre.current = { x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, movio: false }
    dedo.current = null
    if (e.pointerType === 'mouse') {
      // Un arrastre rápido sale de Qinti (y hasta de su panel) antes de que ella llegue a retener el puntero: el resto
      // del gesto ya no pasa por su botón y se quedaba donde estaba (2026-12-14, Edison: «arrastrar a Qinti a otro
      // módulo no está funcionando»). Mientras dure el botón pulsado, el gesto se sigue también desde la ventana.
      const id = e.pointerId
      const como = (n: PointerEvent) => ({ clientX: n.clientX, clientY: n.clientY, pointerType: n.pointerType, buttons: n.buttons, type: n.type, pointerId: id, currentTarget: boton.current! }) as unknown as React.PointerEvent
      const fuera = (n: PointerEvent) => !(n.target instanceof Node && boton.current?.contains(n.target))
      const mover = (n: PointerEvent) => { if (fuera(n) && boton.current) gestoYa.current.llevar(como(n)) }
      const fin = (n: PointerEvent) => {
        window.removeEventListener('pointermove', mover, true)
        window.removeEventListener('pointerup', fin, true)
        window.removeEventListener('pointercancel', fin, true)
        if (fuera(n) && boton.current) gestoYa.current.soltar(como(n))
      }
      window.addEventListener('pointermove', mover, true)
      window.addEventListener('pointerup', fin, true)
      window.addEventListener('pointercancel', fin, true)
      return
    }
    const agarre = { currentTarget: e.currentTarget, pointerId: e.pointerId }
    dedo.current = { t: Date.now(), x: e.clientX, y: e.clientY, ux: e.clientX, uy: e.clientY, largo: 0, mimada: false, pulso: window.setTimeout(() => {
      if (!dedo.current || !arrastre.current || dedo.current.largo > 12) return
      vibrar(12)
      levantar(agarre)
    }, PULSACION) }
  }
  const llevar = (e: React.PointerEvent) => {
    let a = arrastre.current
    // Un arrastre que quedó a medias (se pulsó sobre ella y se soltó fuera: ese soltar no llega aquí) dejaba a Qinti
    // aleteando sin fin y sorda a las caricias (2026-12-13, Edison). Con el ratón sin botón pulsado, ya terminó.
    if (a && e.pointerType === 'mouse' && e.buttons === 0) {
      const iba = a.movio
      arrastre.current = null
      a = null
      if (iba) { setGesto('quieta'); setVolando(true); window.setTimeout(ubicar, 0) }
    }
    if (!a) return acariciar(e)
    const d = dedo.current
    if (d && !a.movio) {
      d.largo += Math.hypot(e.clientX - d.ux, e.clientY - d.uy)
      d.ux = e.clientX
      d.uy = e.clientY
      if (!d.mimada && !quieta && gestoTactil({ dx: e.clientX - d.x, dy: e.clientY - d.y, largo: d.largo, ms: Date.now() - d.t, lado: p.lado }) === 'caricia') { d.mimada = true; vibrar(6); mimar() }
      return
    }
    if (!a.movio && Math.hypot(e.clientX - a.x, e.clientY - a.y) < 8) return
    if (!a.movio) levantar(e)
    setPos({ x: e.clientX - a.dx, y: e.clientY - a.dy, percha: false })
  }
  const soltar = (e: React.PointerEvent) => {
    const a = arrastre.current
    const d = dedo.current
    if (d) window.clearTimeout(d.pulso)
    if (a?.movio) {
      // Soltada fuera de su panel, se queda en el que está debajo: cada panel es otro documento, así que no cruza
      // volando; desaparece de este y aparece en aquel, en el punto donde se la dejó.
      const otro = panelAlSoltar(e.clientX, e.clientY)
      const lado = otro ? alSoltar(otro.x, otro.y, otro.ancho, otro.alto, 70 + alto / 2, 60) : alSoltar(e.clientX, e.clientY, window.innerWidth, window.innerHeight, 70 + alto / 2, 60)
      // Con el ratón se queda en el punto exacto donde se la dejó (2026-12-14, Edison); con el dedo, arrimada al borde.
      // No se mira si la pantalla es angosta: un panel de la vista dividida lo es y se maneja con ratón.
      const punto = e.pointerType === 'mouse' ? (otro ? puntoAlSoltar(otro.x - a.dx, otro.y - a.dy, otro.ancho, otro.alto) : puntoAlSoltar(e.clientX - a.dx, e.clientY - a.dy, window.innerWidth, window.innerHeight)) : null
      const nuevo = { ...lado, punto }
      window.setTimeout(() => { arrastre.current = null; setGesto('quieta'); setVolando(true); arrimar(false); const panel = otro?.id ?? miPanel(); if (panel) ponerCasa(panel); guardar(panel ? { ...nuevo, sigue: false } : nuevo); ubicar() }, 0)
      return
    }
    if (d && a && e.type !== 'pointercancel') {
      const fue = gestoTactil({ dx: e.clientX - d.x, dy: e.clientY - d.y, largo: d.largo, ms: Date.now() - d.t, lado: p.lado })
      if (fue !== 'toque') {
        // Fue un gesto: el clic que sigue no abre nada.
        a.movio = true
        window.setTimeout(() => { arrastre.current = null }, 0)
        if (fue === 'arrimar' && celular && !pos?.percha) { setVolando(true); arrimar(true) }
        return
      }
    }
    arrastre.current = null
  }
  gestoYa.current = { llevar, soltar }
  // La primera vez con el dedo, cómo se la trata.
  useEffect(() => {
    if (!celular || quieta || p.nivel === 'tranquila' || leerJson<boolean>(CLAVES.consejo, false) || !window.matchMedia('(pointer: coarse)').matches) return
    const t = window.setTimeout(() => {
      const m = momento()
      if (m.escribiendo || m.ventana || m.pantallaCompleta) return
      ponerJson(CLAVES.consejo, true)
      decir('Tóqueme y le digo qué hay. Manténgame pulsada para llevarme.', undefined, 7000)
    }, 6000)
    return () => window.clearTimeout(t)
  }, [celular, quieta, p.nivel, momento, decir])
  const gestoGlobo = useGestoOcultar(() => setGlobo(null), {})

  // El panel cambia de alto (los ajustes, lo leído): se vuelve a colocar para que quepa.
  const accionPanel = useRef<PopoverActions | null>(null)
  const medirPanel = useCallback(() => { requestAnimationFrame(() => accionPanel.current?.updatePosition()) }, [])

  // ── Los textos completos: lo que se ve cortado lo dice ella (src/qintiLectura.ts) ────────────────────────────────────
  const [lectura, setLectura] = useState<string | null>(null)
  const muda = p.textos !== 'qinti' || quieta || celular || tapa || escondida || abierto || travesura !== null
  useEffect(() => {
    if (muda) return
    qintiPuedeLeer(true)
    const dejar = oirTitulos()
    const oir = (e: Event) => setLectura((e as CustomEvent<string | null>).detail)
    window.addEventListener(EVENTO_LECTURA_QINTI, oir)
    return () => {
      dejar()
      qintiPuedeLeer(false)
      window.removeEventListener(EVENTO_LECTURA_QINTI, oir)
      setLectura(null)
    }
  }, [muda])
  useEffect(() => setLectura(null), [pathname])

  if (!pos) return null
  const visto: Gesto = travesura ? gesto : volando ? 'vuela' : duerme ? 'dormida' : lectura ? 'curiosa' : gesto !== 'quieta' ? gesto : quieta ? 'quieta' : escribiendo ? 'lee' : dormida && !encima ? 'dormida' : 'quieta'
  const aLaIzquierda = pos.x < window.innerWidth / 2
  // Desde la izquierda mira hacia la página; en la percha, hacia el saludo.
  const mira = aLaIzquierda && !pos.percha && !travesura && gesto !== 'pillada'
  const enChatCelular = celular && pathname.startsWith('/chat')
  if (enChatCelular || (celular && escribiendo && !pos.percha)) return null
  const panel = <PanelQinti preferencias={p} personalidad={quien} nada={ficha.frases.nada[0]} ayudas={ayudas} contexto={contexto} modulo={modulos.find((m) => m.id === modulo) ?? null} celular={celular} cargando={cargando && !ayudas.length} alCerrar={() => setAbierto(false)} alDescartar={apartar} alMedir={medirPanel} alTravesura={rutaSinTravesuras(pathname) ? undefined : () => window.setTimeout(() => void traviesa(true), 500)} alJugar={() => window.setTimeout(jugar, 350)} />
  return (
    <>
      <Box
        ref={caja}
        sx={{
          position: 'fixed', left: 0, top: 0, width: ancho, height: alto, zIndex: (t) => t.zIndex.appBar - 1, pointerEvents: 'none',
          transition: prisa ? `transform ${prisa}ms cubic-bezier(.4, .1, .3, 1)` : volando ? 'transform .85s cubic-bezier(.45, .05, .25, 1)' : 'none',
          opacity: tapa && !abierto ? 0.12 : 1, '@media print': { display: 'none' },
        }}
        style={{ transform: `translate(${pos.x}px, ${pos.y}px)` }}
      >
        <Box sx={{ width: '100%', height: '100%', animation: escondida ? `${esconder} 2.6s ease-in-out` : 'none', }} style={{ '--fuera': `${aLaIzquierda ? -(pos.x + ancho + 10) : window.innerWidth - pos.x + 10}px` } as React.CSSProperties}>
          <ButtonBase
            ref={boton} disableRipple onClick={tocar} aria-label={senala ? 'Qinti: tiene algo útil para usted' : 'Qinti, su compañera de trabajo'} aria-haspopup="dialog" aria-expanded={abierto}
            onPointerDown={bajar} onPointerMove={llevar} onPointerUp={soltar} onPointerCancel={soltar}
            onContextMenu={(e) => e.preventDefault()}
            onPointerEnter={(e) => { if (e.pointerType === 'mouse') setEncima(true) }} onPointerLeave={() => setEncima(false)}
            sx={{ p: 0.5, borderRadius: 3, touchAction: 'none', userSelect: 'none', WebkitTouchCallout: 'none', cursor: 'grab', pointerEvents: tapa && !abierto ? 'none' : 'auto', '&:active': { cursor: 'grabbing' }, transform: mira ? 'scaleX(-1)' : 'none' }}
          >
            <Dibujo tamano={px} gesto={visto} ojo={mira ? { x: -ojo.x, y: ojo.y } : ojo} plumaje={p.plumaje} prenda={p.accesorio === 'segun' ? ficha.prenda : p.accesorio} parpado={ficha.parpado} encarinada={encarinada(caricias)} />
          </ButtonBase>
          {senala && !globo && !abierto && <Box aria-hidden sx={{ position: 'absolute', top: 4, [aLaIzquierda ? 'right' : 'left']: 22, width: 9, height: 9, borderRadius: '50%', bgcolor: PALETA.doradoLinea, boxShadow: `0 0 0 2px ${PALETA.superficie}`, animation: `${aparecer} .4s ease-out` }} />}
        </Box>
        {lectura && !abierto && (
          <Box role="status" sx={{
            position: 'absolute', bottom: pos.percha ? 'auto' : '72%', top: pos.percha ? '18%' : 'auto', [aLaIzquierda ? 'left' : 'right']: '88%', width: 'max-content', maxWidth: 'min(380px, 60vw)', pointerEvents: 'none',
            px: 1.75, py: 1, borderRadius: 3, bgcolor: 'background.paper', border: '1px solid', borderColor: 'divider', boxShadow: PALETA.sombraFlotante, fontSize: 14, lineHeight: 1.4, overflowWrap: 'anywhere', whiteSpace: 'pre-line', animation: `${aparecer} .18s ease-out`,
          }}>
            <Box component="span" sx={{ display: '-webkit-box', WebkitLineClamp: 10, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{lectura}</Box>
          </Box>
        )}
        {globo && !lectura && !abierto && (
          <Box role="status" {...gestoGlobo} sx={{
            position: 'absolute', bottom: pos.percha ? 'auto' : '72%', top: pos.percha ? '18%' : 'auto', [aLaIzquierda ? 'left' : 'right']: '88%', width: 'max-content', maxWidth: 'min(260px, 70vw)', display: 'flex', alignItems: 'center', gap: 0.5,
            px: 1.5, py: 0.75, borderRadius: 3, bgcolor: 'background.paper', border: '1px solid', borderColor: 'divider', boxShadow: PALETA.sombra, fontSize: { xs: 14, md: 13 }, lineHeight: 1.35, pointerEvents: 'auto', touchAction: 'none', animation: `${aparecer} .25s ease-out`,
          }}>
            {globo.ayuda ? <ButtonBase onClick={abrir} sx={{ textAlign: 'left', fontSize: 'inherit', lineHeight: 1.35 }}>{globo.texto}</ButtonBase> : globo.texto}
            {globo.ayuda && <IconButton size="small" aria-label="No decírmelo más hoy" onClick={() => { apartar(globo.ayuda!.id); setGlobo(null) }} sx={{ mr: -0.75 }}><CloseIcon sx={{ fontSize: 15 }} /></IconButton>}
          </Box>
        )}
      </Box>
      {celular ? (
        <HojaDeslizable abierta={abierto} alCerrar={() => setAbierto(false)} etiqueta="Qinti">{panel}</HojaDeslizable>
      ) : (
        <Popover
          action={accionPanel} open={abierto} anchorEl={boton.current} onClose={() => setAbierto(false)} data-qinti
          anchorOrigin={{ vertical: pos.y > window.innerHeight / 2 ? 'top' : 'bottom', horizontal: aLaIzquierda ? 'left' : 'right' }}
          transformOrigin={{ vertical: pos.y > window.innerHeight / 2 ? 'bottom' : 'top', horizontal: aLaIzquierda ? 'left' : 'right' }}
          slotProps={{ paper: { sx: { width: 360, maxWidth: '92vw', maxHeight: 'calc(100dvh - 32px)', borderRadius: 3 } } }}
        >
          {panel}
        </Popover>
      )}
    </>
  )
}
