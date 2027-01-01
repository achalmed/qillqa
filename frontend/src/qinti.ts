/**
 * QINTI, LA COMPAÑERA DE TRABAJO (2026-11-24, Edison: «que no sea una mascota tradicional, que sea un compañero más de trabajo,
 * que vive dentro de Qillqa, que aparezca cuando se necesite»). Un colibrí («qinti» en quechua): amable, atenta, discreta y útil.
 * Aquí lo puro: sus preferencias, cuándo habla, qué ayudas ofrece y cuáles calla. El dibujo y los gestos, en componentes/qinti/.
 *
 * Reglas que no se negocian (pruebas/qinti.test.ts):
 *   - Solo dice lo que el sistema sabe (agenda, tareas, recibidos, lo que anuncia la pantalla): no inventa problemas ni usa IA.
 *   - Nunca interrumpe a quien escribe, ni con una ventana abierta, ni en pantalla completa, ni en concentración.
 *   - Lo que se descarta no vuelve ese día. No hace nada por su cuenta: abre el lugar exacto y decide la persona.
 *   - No mide ni premia el trabajo: ni puntos, ni niveles, ni rachas.
 */
import type { IdModulo, Modulo } from './navegacion'
import { ORDEN, type Personalidad, type Prenda } from './qintiPersonalidad.ts'

export type Lugar = 'siempre' | 'inicio' | 'oculta'
export type Nivel = 'tranquila' | 'atenta' | 'ayudante'
export type Plumaje = 'salvia' | 'arena' | 'pizarra' | 'vino'
export type Accesorio = 'segun' | Exclude<Prenda, 'cresta'>
export type Tamano = 'chica' | 'mediana' | 'grande'
export type Textos = 'qinti' | 'cursor'
export type Lado = 'izq' | 'der'

export interface Preferencias {
  lugar: Lugar
  nivel: Nivel
  plumaje: Plumaje
  accesorio: Accesorio
  /** Su manera de ser: según lo que se hace, o una fija. */
  personalidad: Personalidad | 'segun'
  tamano: Tamano
  sonido: boolean
  /** Los textos completos de lo cortado: los dice ella, o el recuadro junto al cursor. */
  textos: Textos
  /** Sin actividad, hace de las suyas (se come letras, las deja caer…); con la primera acción todo vuelve. */
  travesuras: boolean
  /** 2: ya conoce las personalidades (antes, «nada» era lo de fábrica y no una elección). */
  version: 3
  /** Día (AAAA-MM-DD) en que se pidió concentración: dura ese día. */
  concentracion: string
  lado: Lado
  /** Altura desde abajo, de 0 (el pie) a 1. */
  altura: number
  /** En la vista dividida: va al panel que se usa, o se queda en el panel donde se la dejó (`CLAVE_CASA`). */
  sigue: boolean
  /** Donde se la dejó con el ratón: la esquina de arriba a la izquierda, en fracción (0 a 1) de la pantalla o del panel.
   *  Con él, ni la percha de la página ni el borde la mueven; `null` es su sitio de siempre. */
  punto: { x: number; y: number } | null
}

export const OMISION: Preferencias = {
  lugar: 'siempre', nivel: 'atenta', plumaje: 'salvia', accesorio: 'ninguno', personalidad: 'segun', tamano: 'mediana', sonido: false, textos: 'qinti', travesuras: true, version: 3, concentracion: '', lado: 'izq', altura: 0, sigue: true, punto: null,
}

export const LUGARES: [Lugar, string][] = [['siempre', 'En todo Qillqa'], ['inicio', 'Solo en el Inicio'], ['oculta', 'Oculta']]
export const NIVELES: [Nivel, string, string][] = [
  ['tranquila', 'Tranquila', 'Solo acompaña. Ayuda si la toca.'],
  ['atenta', 'Atenta', 'Un punto le avisa que tiene algo útil.'],
  ['ayudante', 'Ayudante', 'Además, se lo dice en una línea.'],
]
export const PLUMAJES: [Plumaje, string][] = [['salvia', 'Salvia'], ['arena', 'Arena'], ['pizarra', 'Pizarra'], ['vino', 'Vino']]
export const ACCESORIOS: [Accesorio, string][] = [['ninguno', 'Nada'], ['segun', 'Según su ánimo'], ['lentes', 'Lentes'], ['chalina', 'Chalina'], ['lupa', 'Lupa'], ['boina', 'Boina'], ['gorro', 'Gorro'], ['chullo', 'Chullo'], ['poncho', 'Poncho'], ['gala', 'Chullo y poncho'], ['sombrero', 'Sombrero'], ['corbata', 'Corbata']]
export const TAMANOS: [Tamano, string][] = [['chica', 'Chica'], ['mediana', 'Mediana'], ['grande', 'Grande']]
export const TEXTOS: [Textos, string][] = [['qinti', 'Los dice Qinti'], ['cursor', 'Junto al cursor']]
export const PX: Record<Tamano, number> = { chica: 38, mediana: 46, grande: 60 }
/** En el celular, un poco más grande: se toca sin apuntar. */
export const pxDe = (t: Tamano, celular: boolean): number => (celular ? { chica: 48, mediana: 56, grande: 66 }[t] : PX[t])

const de = <T extends string>(v: unknown, lista: readonly (readonly [T, ...unknown[]])[], omision: T): T => (lista.some(([k]) => k === v) ? (v as T) : omision)

/** Las preferencias guardadas, saneadas: lo que no vale vuelve a lo normal. */
export function sanear(g: unknown): Preferencias {
  const p = (g && typeof g === 'object' ? g : {}) as Partial<Record<keyof Preferencias, unknown>>
  return {
    lugar: de(p.lugar, LUGARES, OMISION.lugar), nivel: de(p.nivel, NIVELES, OMISION.nivel), plumaje: de(p.plumaje, PLUMAJES, OMISION.plumaje),
    // De fábrica va sin prendas (2026-12-24, Edison: «se ve feo… a decisión del usuario después puede poner prendas»): el
    // «según su ánimo» de antes, que nadie eligió, se quita una vez; quien eligió una prenda la conserva.
    accesorio: p.version !== 3 && p.accesorio === 'segun' ? 'ninguno' : de(p.accesorio, ACCESORIOS, OMISION.accesorio),
    personalidad: ORDEN.includes(p.personalidad as Personalidad) ? (p.personalidad as Personalidad) : 'segun', version: 3, tamano: de(p.tamano, TAMANOS, OMISION.tamano), sonido: p.sonido === true, textos: p.textos === 'cursor' ? 'cursor' : 'qinti', travesuras: p.travesuras !== false,
    concentracion: typeof p.concentracion === 'string' ? p.concentracion : '', lado: p.lado === 'der' ? 'der' : 'izq',
    altura: typeof p.altura === 'number' && p.altura >= 0 && p.altura <= 1 ? p.altura : 0, sigue: p.sigue !== false, punto: puntoSano(p.punto),
  }
}

const CLAVE = 'qillqa_qinti'
/** El panel de la vista dividida donde se la dejó (2026-12-13, Edison: «moverla a un lugar seguro para que no me esté
 *  siguiendo a todos lados»): con `sigue` apagado se queda ahí; si ese panel ya no existe, vuelve a ir al que se usa. */
export const CLAVE_CASA = 'qillqa_qinti_panel'
export function panelDeQinti(sigue: boolean, casa: number | null, paneles: readonly number[], activo: number): number {
  return !sigue && casa !== null && paneles.includes(casa) ? casa : activo
}
/** El panel sobre el que cae un punto de la ventana de afuera, y ese punto medido dentro de él. Sirve para soltar a
 *  Qinti en otro panel: se la arrastra fuera del suyo y se queda en el que está debajo (2026-12-14, Edison). */
export interface CajaPanel { id: number; x: number; y: number; ancho: number; alto: number }
export function panelBajo(x: number, y: number, cajas: readonly CajaPanel[]): { id: number; x: number; y: number; ancho: number; alto: number } | null {
  const c = cajas.find((k) => x >= k.x && x < k.x + k.ancho && y >= k.y && y < k.y + k.alto)
  return c ? { id: c.id, x: x - c.x, y: y - c.y, ancho: c.ancho, alto: c.alto } : null
}
export const leerCasa = (): number | null => { try { const n = Number(globalThis.localStorage?.getItem(CLAVE_CASA)); return Number.isInteger(n) && n > 0 ? n : null } catch { return null } }
export function ponerCasa(panel: number): void { try { localStorage.setItem(CLAVE_CASA, String(panel)) } catch { /* sin almacenamiento */ } }
export const EVENTO_QINTI = 'qillqa:qinti'
/** Algo terminado (una tarea hecha, un documento numerado): lo anuncian los módulos y Qinti lo celebra con una vuelta. */
export const EVENTO_LOGRO = 'qillqa:logro'
/** Lo que una pantalla abierta sabe de lo que se está haciendo (`Contexto`, o null al salir). Sin dependencia entre módulos. */
export const EVENTO_CONTEXTO = 'qillqa:contexto'

export function leer(): Preferencias {
  try { return sanear(JSON.parse(globalThis.localStorage?.getItem(CLAVE) ?? '{}')) } catch { return OMISION }
}
export function guardar(cambio: Partial<Preferencias>): void {
  const v = sanear({ ...leer(), ...cambio })
  try { localStorage.setItem(CLAVE, JSON.stringify(v)) } catch { /* sin almacenamiento: vale para esta página */ }
  window.dispatchEvent(new CustomEvent(EVENTO_QINTI, { detail: v }))
}

const CLAVE_PERMISO = 'qillqa_qinti_permitida'
/** Si Administración la dejó para esta cuenta: lo último que dijo el servidor (`GET /api/cuenta/qinti`); sin dato, sí. */
export const permitida = (): boolean => { try { return globalThis.localStorage?.getItem(CLAVE_PERMISO) !== 'no' } catch { return true } }
export function recordarPermiso(si: boolean): void {
  if (permitida() === si) return
  try { if (si) localStorage.removeItem(CLAVE_PERMISO); else localStorage.setItem(CLAVE_PERMISO, 'no') } catch { /* sin almacenamiento */ }
  window.dispatchEvent(new CustomEvent(EVENTO_QINTI, { detail: leer() }))
}

export const diaDe = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const enConcentracion = (p: Preferencias, ahora: Date): boolean => p.concentracion === diaDe(ahora)

// --- dónde está la persona ------------------------------------------------------------------------------------------------

const camino = (ruta: string) => ruta.split(/[?#]/)[0].replace(/\/:.*$/, '')

/** El módulo de una dirección: el que tiene la ruta (suya, de una opción o de una pantalla) más larga que la empieza. */
export function moduloDeRuta(pathname: string, modulos: Pick<Modulo, 'id' | 'ruta' | 'opciones' | 'pantallas'>[]): IdModulo | null {
  if (pathname === '/') return 'inicio'
  let mejor: { id: IdModulo; largo: number } | null = null
  for (const m of modulos) {
    for (const r of [m.ruta, ...m.opciones.map((o) => o.ruta), ...(m.pantallas ?? []).map((p) => p.ruta)].map(camino)) {
      if (r === '/' || !r) continue
      if ((pathname === r || pathname.startsWith(`${r}/`)) && r.length > (mejor?.largo ?? 0)) mejor = { id: m.id, largo: r.length }
    }
  }
  return mejor?.id ?? null
}

/** Donde no está: sin sesión, en lo público y al elegir la contraseña. */
export const rutaSinQinti = (pathname: string): boolean => /^\/(login|clave|bienvenida|mesa-de-partes|firma|ir)(\/|$)/.test(pathname)
/** El editor de fotos de Prensa ocupa toda la pantalla (2026-12-16, Edison: tapaba los controles y las fotos). */
export const enEditorDeFotos = (pathname: string, search: string): boolean =>
  pathname === '/prensa' && /[?&]vista=(foto|capas)(&|$)/.test(search)

// --- con el dedo (2026-11-25, Edison: «más en el celular… debe ser fácil interactuar») -----------------------------------------
//
// Un toque abre lo que hay; frotarla, la acaricia; mantenerla pulsada la levanta para llevarla; un golpe hacia su borde la arrima
// (queda asomada, y un toque la trae de vuelta). Con el ratón sigue como siempre.

/** Cuánto se la mantiene pulsada para levantarla (ms). */
export const PULSACION = 380
export type GestoTactil = 'toque' | 'caricia' | 'arrimar' | 'nada'
/** Qué fue un gesto del dedo ya terminado. `largo`: todo lo recorrido (frotar va y vuelve: recorre mucho y no llega lejos). Pura. */
export function gestoTactil({ dx, dy, largo, ms, lado }: { dx: number; dy: number; largo: number; ms: number; lado: Lado }): GestoTactil {
  const neto = Math.hypot(dx, dy)
  if (largo < 10) return 'toque'
  if (largo >= 100 && largo > neto * 1.6) return 'caricia'
  if (ms < 400 && Math.abs(dx) > 34 && Math.abs(dx) > Math.abs(dy) * 1.5 && (lado === 'izq' ? dx < 0 : dx > 0)) return 'arrimar'
  return 'nada'
}

// --- lo que ofrece --------------------------------------------------------------------------------------------------------

export interface Ayuda {
  /** Estable (sin cuentas dentro): es lo que se calla al descartarla. */
  id: string
  texto: string
  ruta?: string
  alAbrir?: () => void
}

/** Una ayuda por partes, para leerla de un vistazo: la hora o la cifra, aparte. Pura. */
export function partes(texto: string): { arriba?: string; cifra?: string; texto: string } {
  const hora = /^(A las \d\d:\d\d|Ahora): (.+)$/.exec(texto)
  if (hora) return { arriba: hora[1], texto: hora[2] }
  const cifra = /^(\d+) (.+)$/.exec(texto)
  return cifra ? { cifra: cifra[1], texto: cifra[2] } : { texto }
}

/** Lo que anuncia una pantalla: lo que le falta a lo que se hace y las herramientas que ya tiene. */
export interface Contexto {
  clave: string
  titulo: string
  notas: Ayuda[]
  herramientas: Ayuda[]
}

export interface DiaQinti {
  eventos: { titulo: string; inicio: string; fin?: string | null; todo_el_dia?: boolean; estado?: string }[]
  choques?: unknown[]
  tareas: { titulo: string; vencida?: boolean; pasada?: boolean }[]
  por_confirmar?: number
}
export interface RecibidosQinti { vencidas: number; por_vencer: number; mias: number; sin_responsable: number }
export interface BorradorQinti { id: number; asunto?: string; faltan?: string[]; vacio?: boolean; estado?: string }

export interface Datos {
  dia?: DiaQinti
  recibidos?: RecibidosQinti
  borradores?: BorradorQinti[]
}

/** Lo que hay que leer para ayudar en cada módulo (nada, si no tiene ayudas propias). */
export const DATOS_DE: Partial<Record<IdModulo, (keyof Datos)[]>> = {
  inicio: ['dia', 'recibidos'], tareas: ['dia'], recibidos: ['recibidos'], documentos: ['borradores'],
}

const cuantas = (n: number, una: string, varias: string) => (n === 1 ? `1 ${una}` : `${n} ${varias}`)
export const horaLocal = (iso: string) => {
  const d = new Date(iso)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** Las ayudas de ahora, la más pertinente primero: lo que se está haciendo, lo inminente, lo del módulo. Pura. */
export function ayudasDe(modulo: IdModulo | null, datos: Datos, contexto: Contexto | null, ahora: Date): Ayuda[] {
  const salida: Ayuda[] = [...(contexto?.notas ?? [])]
  const { dia, recibidos, borradores } = datos
  if (dia && (modulo === 'inicio' || modulo === 'tareas')) {
    const vivos = dia.eventos.filter((e) => e.estado !== 'cancelado' && e.estado !== 'suspendido' && !e.todo_el_dia)
    const curso = vivos.find((e) => new Date(e.inicio) <= ahora && e.fin && new Date(e.fin) > ahora)
    const sigue = vivos.filter((e) => new Date(e.inicio) > ahora).sort((a, b) => a.inicio.localeCompare(b.inicio))[0]
    if (curso) salida.push({ id: 'agenda:ahora', texto: `Ahora: ${curso.titulo}`, ruta: '/agenda?vista=dia' })
    else if (sigue) salida.push({ id: 'agenda:sigue', texto: `A las ${horaLocal(sigue.inicio)}: ${sigue.titulo}`, ruta: '/agenda?vista=dia' })
    if (dia.choques?.length) salida.push({ id: 'agenda:choques', texto: `${cuantas(dia.choques.length, 'cruce', 'cruces')} de horario hoy`, ruta: '/agenda?vista=dia' })
    const pendientes = dia.tareas.filter((t) => !t.pasada)
    const vencidas = pendientes.filter((t) => t.vencida).length
    const partes = [pendientes.length - vencidas ? `${cuantas(pendientes.length - vencidas, 'tarea', 'tareas')} para hoy` : '', vencidas ? (pendientes.length === vencidas ? cuantas(vencidas, 'tarea vencida', 'tareas vencidas') : cuantas(vencidas, 'vencida', 'vencidas')) : ''].filter(Boolean)
    if (partes.length) salida.push({ id: 'tareas:hoy', texto: partes.join(' · '), ruta: '/tareas?ver=hoy' })
    if (dia.por_confirmar) salida.push({ id: 'agenda:por-confirmar', texto: `${dia.por_confirmar} por confirmar en la Agenda`, ruta: '/agenda?vista=por_confirmar' })
  }
  if (recibidos && (modulo === 'inicio' || modulo === 'recibidos')) {
    if (recibidos.por_vencer) salida.push({ id: 'recibidos:por-vencer', texto: `${cuantas(recibidos.por_vencer, 'recibido', 'recibidos')} por vencer`, ruta: '/recibidos?estado=nueva' })
    if (recibidos.vencidas) salida.push({ id: 'recibidos:vencidas', texto: `${cuantas(recibidos.vencidas, 'recibido vencido', 'recibidos vencidos')} sin atender`, ruta: '/recibidos?vencidas=1' })
    if (modulo === 'recibidos' && recibidos.sin_responsable) salida.push({ id: 'recibidos:sin-responsable', texto: `${recibidos.sin_responsable} sin responsable`, ruta: '/recibidos?estado=nueva' })
  }
  if (borradores && modulo === 'documentos') {
    const observados = borradores.filter((b) => b.estado === 'OBSERVADO')
    if (observados.length) salida.push({ id: 'documentos:observados', texto: observados.length === 1 ? `Volvió con observaciones: ${observados[0].asunto || 'su documento'}` : `${observados.length} documentos suyos con observaciones`, ruta: observados.length === 1 ? `/documentos/${observados[0].id}` : '/documentos/mi-area' })
    const aMedias = borradores.filter((b) => !b.vacio && b.faltan?.length)
    if (aMedias.length) salida.push({ id: 'documentos:a-medias', texto: aMedias.length === 1 ? `A medias: ${aMedias[0].asunto || 'un borrador suyo'}` : `${aMedias.length} borradores suyos a medias`, ruta: aMedias.length === 1 ? `/documentos/${aMedias[0].id}` : '/documentos/mi-area' })
  }
  const vistos = new Set<string>()
  return salida.filter((a) => !vistos.has(a.id) && vistos.add(a.id))
}

// --- sus travesuras (2026-11-24, Edison: «un comportamiento medio loco… que comience a comerse las letras») ----------------
//
// Solo cuando nadie está usando la pantalla, y sin tocar nada de verdad: las letras no se borran del documento, dejan de verse (CSS
// Highlight), y vuelven todas cuando la persona hace algo (un clic, una tecla, desplazar). Nunca lo que se escribe, ni tablas, ni cifras, ni claves, ni con una ventana.

export type Travesura = 'comer' | 'tumbar' | 'columpio' | 'voltear' | 'barajar' | 'globo' | 'nido' | 'domino'
export const TRAVESURAS: Travesura[] = ['comer', 'tumbar', 'columpio', 'voltear', 'barajar', 'globo', 'nido', 'domino']
/** Las que se llevan letras: piden que el navegador sepa esconderlas (CSS Highlight). */
export const conLetras = (t: Travesura): boolean => t !== 'columpio'
/** Sin tocar nada durante este tiempo, hace UNA; y ahí se queda hasta que vuelvan (Edison: «una sola por periodo, hasta que
 *  vuelva, pero sin exagerar»). */
export const OCIO = 240_000
/** Cuántas al día y cada cuánto, como mucho: hay quien deja Qillqa abierto todo el día. */
export const TOPE_DIARIO = 4
export const ENTRE_TRAVESURAS = 25 * 60_000
/** Las letras que se come o tumba: unas pocas, nunca una pantalla entera. */
export const BOCADOS: Record<Travesura, number> = { comer: 10, tumbar: 7, columpio: 0, voltear: 12, barajar: 9, globo: 1, nido: 7, domino: 10 }

/** Lo hecho hoy: cuántas y cuándo la última (ms). */
export interface CuentaTravesuras { dia: string; hechas: number; ultima: number }
export function puedeTraviesa(c: CuentaTravesuras | null, ahora: Date): boolean {
  if (!c || c.dia !== diaDe(ahora)) return true
  return c.hechas < TOPE_DIARIO && ahora.getTime() - c.ultima >= ENTRE_TRAVESURAS
}
export const contarTravesura = (c: CuentaTravesuras | null, ahora: Date): CuentaTravesuras =>
  ({ dia: diaDe(ahora), hechas: (c && c.dia === diaDe(ahora) ? c.hechas : 0) + 1, ultima: ahora.getTime() })

/** Se come letras, nunca cifras ni signos: un número a medias podría leerse como un dato. */
export const comestible = (c: string): boolean => /^\p{L}$/u.test(c)
/** La primera vez se come las letras (es su favorita); después, otra distinta de la última. */
export const siguienteTravesura = (anterior: Travesura | null, azar: number): Travesura => (anterior === null ? 'comer' : distinta(TRAVESURAS, anterior, azar))
/** Dónde no hace travesuras: donde se guardan claves. */
export const rutaSinTravesuras = (pathname: string): boolean => /^\/(contrasenas|mesas-de-partes|admin|perfil)(\/|$)/.test(pathname)

// --- lo que se descarta, y cuándo se calla --------------------------------------------------------------------------------

export type Descartes = Record<string, string>
export const callada = (a: Ayuda, d: Descartes, hoy: string): boolean => d[a.id] === hoy
export const descartar = (d: Descartes, id: string, hoy: string): Descartes =>
  ({ ...Object.fromEntries(Object.entries(d).filter(([, dia]) => dia === hoy)), [id]: hoy })

export interface Momento {
  escribiendo: boolean
  ventana: boolean
  pantallaCompleta: boolean
  concentracion: boolean
}
/** ¿Puede hablar sin que la toquen? */
export const puedeHablar = (m: Momento, nivel: Nivel): boolean => nivel === 'ayudante' && puedeSenalar(m, nivel)
/** ¿Puede encender su punto? */
export const puedeSenalar = (m: Momento, nivel: Nivel): boolean => nivel !== 'tranquila' && !m.escribiendo && !m.ventana && !m.pantallaCompleta && !m.concentracion

// --- su carácter ----------------------------------------------------------------------------------------------------------

export type Saludo = 'completo' | 'gesto' | 'ninguno'
const DOS_HORAS = 2 * 3_600_000
/** Al llegar: la primera vez del día saluda con palabras; tras dos horas fuera, con el ala; si no, nada. */
export function saludoAlLlegar(ultima: number | null, ahora: Date): Saludo {
  if (!ultima || diaDe(new Date(ultima)) !== diaDe(ahora)) return 'completo'
  return ahora.getTime() - ultima > DOS_HORAS ? 'gesto' : 'ninguno'
}

export const textoSaludo = (nombre: string, ahora: Date): string => {
  const h = ahora.getHours()
  const base = h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches'
  return nombre ? `${base}, ${nombre}.` : `${base}.`
}

/** De madrugada Qinti descansa (2026-12-14, Edison: «cuando sea altas horas de la noche quiero que ya esté descansando,
 *  o sea durmiendo»): de las 23:00 a las 5:59 duerme, y solo quien la toca la despierta un momento. */
export const horaDeDormir = (ahora: Date): boolean => { const h = ahora.getHours(); return h >= 23 || h < 6 }

/** Con quien la acaricia seguido se acurruca: cambia el gesto, nada más. */
export const encarinada = (caricias: number): boolean => caricias >= 12

/** Una elección que no repite la anterior (`azar` de 0 a 1). */
export function distinta<T>(lista: readonly T[], anterior: T | null, azar: number): T {
  const resto = lista.length > 1 ? lista.filter((x) => x !== anterior) : lista
  return resto[Math.min(resto.length - 1, Math.floor(azar * resto.length))]
}

/** Adónde mira la pupila (px en el dibujo, hasta `max`). */
export function mirada(dx: number, dy: number, max = 1.5): { x: number; y: number } {
  const d = Math.hypot(dx, dy)
  if (d < 1) return { x: 0, y: 0 }
  const fuerza = Math.min(1, d / 160) * max
  return { x: (dx / d) * fuerza, y: (dy / d) * fuerza }
}

const enUno = (n: unknown): n is number => typeof n === 'number' && n >= 0 && n <= 1
function puntoSano(v: unknown): { x: number; y: number } | null {
  const q = v as { x?: unknown; y?: unknown } | null | undefined
  return q && enUno(q.x) && enUno(q.y) ? { x: q.x, y: q.y } : null
}
/** El punto donde se la soltó, como fracción del espacio (la pantalla o el panel) para que valga si cambia de tamaño. */
export function puntoAlSoltar(x: number, y: number, ancho: number, alto: number): { x: number; y: number } {
  const f = (v: number, t: number) => Math.min(1, Math.max(0, v / Math.max(1, t)))
  return { x: f(x, ancho), y: f(y, alto) }
}
/** Dónde se pinta ese punto, sin salirse: ni bajo la barra de arriba ni fuera de los bordes. */
export function sitioDePunto(p: { x: number; y: number }, ancho: number, alto: number, w: number, h: number, arriba = 48): { x: number; y: number } {
  return { x: Math.round(Math.min(Math.max(0, ancho - w), Math.max(0, p.x * ancho))), y: Math.round(Math.min(Math.max(arriba, alto - h), Math.max(arriba, p.y * alto))) }
}

/** Al soltarla: al lado más cercano y a esa altura (de 0 a 1 entre el pie y la barra de arriba). */
export function alSoltar(x: number, y: number, ancho: number, alto: number, arriba = 70, abajo = 60): { lado: Lado; altura: number } {
  const util = Math.max(1, alto - arriba - abajo)
  return { lado: x < ancho / 2 ? 'izq' : 'der', altura: Math.min(1, Math.max(0, (alto - abajo - y) / util)) }
}

// --- no tapar (2026-12-24, Edison: «acaba de tapar información; que vuele a un lugar donde no tape, de forma automática») -----
//
// Si donde está hay algo que leer o que tocar, se aparta sola al sitio libre más cercano, y vuelve cuando su sitio se despeja.
// Aquí lo puro: qué sitios prueba y cuál elige. Qué es «información» lo mira Qinti.tsx en la pantalla.

export interface Punto { x: number; y: number }
/** Los sitios donde puede posarse: los dos bordes de arriba abajo y el pie, sin meterse bajo la barra de arriba. Pura. */
export function sitiosPosibles(ancho: number, alto: number, w: number, h: number, arriba = 56, abajo = 12, borde = 8): Punto[] {
  const salida: Punto[] = []
  const maxY = alto - h - abajo
  const paso = Math.max(24, Math.round(h * 0.8))
  for (let y = maxY; y >= arriba; y -= paso) for (const x of [borde, ancho - w - borde]) salida.push({ x: Math.round(x), y: Math.round(y) })
  const pasoX = Math.max(40, Math.round(w * 1.2))
  for (let x = borde + pasoX; x < ancho - w - borde; x += pasoX) salida.push({ x: Math.round(x), y: Math.round(maxY) })
  return salida.filter((p) => p.x >= 0 && p.y >= arriba)
}
/** Adónde va: se queda en `casa` si ahí no tapa; si tapa, al sitio libre más cercano; si todos tapan, se queda (null). Pura. */
export function sitioLibre(casa: Punto, sitios: readonly Punto[], tapa: (p: Punto) => boolean): Punto | null {
  if (!tapa(casa)) return casa
  const d = (p: Punto) => Math.hypot(p.x - casa.x, p.y - casa.y)
  return [...sitios].sort((a, b) => d(a) - d(b)).find((p) => !tapa(p)) ?? null
}
/** En el celular, cuando ningún sitio queda libre: arrimada a un borde, asomando medio cuerpo, a la altura más cercana
 *  a `casa` donde esa mitad no tapa nada; si a toda altura tapa, al borde más cercano sin cambiar de altura. Pura. */
export function sitioArrimada(casa: Punto, sitios: readonly Punto[], ancho: number, w: number, tapa: (p: Punto) => boolean): Punto {
  const bordes = [Math.round(-w / 2), Math.round(ancho - w / 2)]
  const alturas = [...new Set([casa.y, ...sitios.map((p) => p.y)])]
  const d = (p: Punto) => Math.hypot(p.x - casa.x, p.y - casa.y)
  const todos = alturas.flatMap((y) => bordes.map((x) => ({ x, y }))).sort((a, b) => d(a) - d(b))
  return todos.find((p) => !tapa(p)) ?? { x: casa.x + w / 2 < ancho / 2 ? bordes[0] : bordes[1], y: casa.y }
}
