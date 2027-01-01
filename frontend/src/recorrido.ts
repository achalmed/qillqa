/**
 * EL RECORRIDO DE QILLQA, QUE CONDUCE QINTI (2026-12-24, Edison: «dar la bienvenida a uno nuevo de forma interactiva,
 * enseñando las funcionalidades, tipo tutorial… ese tour debe hacerlo nuestra mascota»). Aquí lo puro: los pasos del
 * recorrido general y del de cada módulo, dónde se pone el globo y cuándo se ofrece. La pantalla, en
 * componentes/qinti/Recorrido.tsx; quién lo debe y quién ya lo vio lo guarda el servidor (servicios/recorrido.py).
 *
 * Reglas (pruebas/recorrido.test.ts):
 *   - Los pasos salen de lo que la cuenta VE (navegacion.ts): no se enseña un módulo apagado ni uno de otro rol.
 *   - Ningún paso crea, numera ni envía nada: se mira y, cuando se pide tocar, es algo que se deshace solo (abrir el menú).
 *   - Un paso cuya ancla no está en la pantalla (otra vista, el celular) se dice igual, al centro: nunca deja a nadie atascado.
 *   - La primera vez no se salta; después se abre desde Qinti cuando se quiera, entero o solo el del módulo donde se está.
 */
import type { IdModulo, Modulo } from './navegacion'

export interface Paso {
  id: string
  titulo: string
  texto: string
  /** Adónde va Qillqa antes de decirlo. */
  ruta?: string
  /** Lo que se señala: el primer selector que esté a la vista. Sin ninguno, el paso va al centro. */
  ancla?: string[]
  /** La persona toca lo señalado para seguir (solo si el ancla está). */
  tocar?: boolean
  /** Al dejar el paso se cierra lo que se abrió al tocar (el menú). */
  cierra?: boolean
  /** El gesto de Qinti mientras lo dice. */
  gesto?: 'saluda' | 'curiosa' | 'contenta' | 'celebra' | 'lee'
  /** Algo que se elige ahí mismo. */
  elegir?: 'plumaje'
}

export interface Pedido {
  /** `general`, o `modulo:<id>`. */
  clave: string
  pasos: Paso[]
  /** La primera vez: sin salir hasta el final. */
  obligatorio: boolean
}

export const EVENTO_RECORRIDO = 'qillqa:recorrido'
/** Empieza un recorrido (lo oye Recorrido.tsx, montado una vez en App). */
export function empezarRecorrido(p: Pedido): void {
  window.dispatchEvent(new CustomEvent<Pedido>(EVENTO_RECORRIDO, { detail: p }))
}

const BARRA = ['header.MuiAppBar-root']
/** El botón del menú; en el celular es «Más», en la barra de abajo (abre el mismo cajón). */
const MENU = ['[aria-label="Abrir el menú"]', '[aria-label="Más"]']

/** Lo que Qinti dice de cada módulo: qué se hace ahí, en una o dos frases. Donde no hay una propia, la del módulo. */
const DE_MODULO: Partial<Record<IdModulo, string>> = {
  documentos: 'Aquí se redacta, se numera y se firma cada documento. El número oficial lo pone el sistema, nunca a mano.',
  recibidos: 'La Mesa de Partes: todo lo que llega a la entidad, con su plazo y su responsable. Lo que vence primero, arriba.',
  tareas: 'Sus tareas y la agenda. Lo que le asignan aparece aquí con su fecha, y lo que usted termina, se marca.',
  chat: 'El chat del equipo. Aquí se conversa y también llegan los avisos de lo que pasa en Qillqa.',
  directorio: 'Personas e instituciones, con su cargo, su teléfono y su correo. De aquí salen los destinatarios de los documentos.',
  representacion: 'La Semana de Representación: las actividades, sus fotos y el informe que se arma solo.',
  proyectos: 'Los proyectos de ley de la entidad: cada uno con su texto, su estado y su trámite.',
  inteligencia: 'El Taller: cada trabajo de fondo, de principio a fin, con las normas y los libros a mano.',
  prensa: 'Las piezas de Prensa: publicaciones, fotos y videos con la marca de la entidad.',
  fototeca: 'La Mediateca: las fotos y los videos de la entidad, ordenados por fecha, lugar y persona.',
  hojas: 'Hojas de trabajo: cuadros y matrices que se llenan entre varios y se vinculan a un documento.',
  rendicion: 'La rendición de viáticos: comprobantes, movilidad y la liquidación lista para presentar.',
  mapa: 'El mapa de relaciones: cómo se conectan documentos, personas e instituciones.',
  contrasenas: 'Las claves compartidas de la entidad. Se guardan cifradas y queda anotado quién las vio.',
}

/** Los que se enseñan en el recorrido general, en este orden y solo si la cuenta los ve. */
export const PRINCIPALES: IdModulo[] = ['documentos', 'recibidos', 'tareas', 'chat', 'directorio']

type Visible = Pick<Modulo, 'id' | 'nombre' | 'ruta' | 'descripcion' | 'opciones' | 'oculto'>

export const textoDeModulo = (m: Pick<Modulo, 'id' | 'descripcion'>): string => DE_MODULO[m.id] ?? m.descripcion

/** El recorrido general: lo principal de Qillqa, en unos dos minutos. Pura. */
export function pasosGenerales(modulos: readonly Visible[], nombre: string): Paso[] {
  const visibles = modulos.filter((m) => !m.oculto && m.id !== 'inicio' && m.id !== 'admin')
  const principales = PRINCIPALES.map((id) => visibles.find((m) => m.id === id)).filter((m): m is Visible => Boolean(m))
  const otros = visibles.filter((m) => !principales.includes(m))
  return [
    { id: 'hola', ruta: '/', gesto: 'saluda', titulo: nombre ? `Hola, ${nombre}. Soy Qinti` : 'Hola. Soy Qinti',
      texto: 'Vivo en Qillqa y trabajo con usted. En dos minutos le muestro lo principal; después puede repetirlo cuando quiera.' },
    { id: 'inicio', ruta: '/', gesto: 'curiosa', titulo: 'El Inicio',
      texto: 'Cada día empieza aquí: su agenda, sus tareas y lo que llegó. Desde cualquier pantalla, el botón de la casita lo trae de vuelta.' },
    { id: 'menu', ruta: '/', ancla: MENU, tocar: true, titulo: 'Todo está en el menú',
      texto: 'Ábralo: tóquelo ahora.' },
    { id: 'menu-abierto', ancla: ['.MuiDrawer-paper'], cierra: true, gesto: 'lee', titulo: 'Los módulos',
      texto: 'Cada módulo es un trabajo de la entidad. En el Inicio, «Ir a un módulo…» lo lleva más rápido: escriba lo que busca.' },
    ...principales.map((m): Paso => ({ id: `modulo:${m.id}`, ruta: camino(m.ruta), ancla: BARRA, gesto: 'curiosa', titulo: m.nombre, texto: textoDeModulo(m) })),
    ...(otros.length ? [{ id: 'otros', ancla: MENU, gesto: 'contenta' as const, titulo: otros.length === 1 ? 'Y uno más' : `Y ${otros.length} más`,
      texto: `${enLista(otros.slice(0, 4).map((m) => m.nombre))}${otros.length > 4 ? ' y otros' : ''}. En cada uno, tóqueme y se lo enseño.` }] : []),
    { id: 'avisos', ruta: '/', ancla: ['.barra-global', '[aria-label^="Actividad"]'], gesto: 'curiosa', titulo: 'Lo que le toca',
      texto: 'Aquí ve quién está en línea, el chat y la campana. La campana le avisa lo que le asignan y lo que está por vencer.' },
    { id: 'cuenta', ancla: ['[aria-label="Mi cuenta"]'], titulo: 'Su cuenta',
      texto: 'Su foto, su contraseña, la apariencia clara u oscura y la huella para entrar sin escribir. Complete su perfil cuando termine.' },
    { id: 'plumaje', elegir: 'plumaje', gesto: 'contenta', titulo: '¿Cómo me prefiere?',
      texto: 'Elija mi plumaje. Lo demás (mi tamaño, mi ropa, mi manera de ser) lo cambia después en mi panel.' },
    { id: 'fin', gesto: 'celebra', titulo: 'Listo. ¡A volar!',
      texto: 'Tóqueme cuando quiera: le digo qué hay pendiente y qué puede hacer en cada pantalla. Si le estorbo, me aparto sola o me arrastra.' },
  ]
}

/** El recorrido de un módulo: qué es y sus secciones. Pura. */
export function pasosDeModulo(m: Visible, esAdmin: boolean): Paso[] {
  const secciones = m.opciones.filter((o) => !o.accion && (esAdmin || !o.soloAdmin) && !o.soloDuenoPrompts && !o.soloDuenoPersonal)
  const acciones = m.opciones.filter((o) => o.accion && (esAdmin || !o.soloAdmin) && !o.soloDuenoPrompts && !o.soloDuenoPersonal)
  return [
    { id: `modulo:${m.id}`, ruta: camino(m.ruta), ancla: BARRA, gesto: 'saluda', titulo: m.nombre, texto: textoDeModulo(m) },
    ...secciones.slice(0, 6).map((o, i): Paso => ({ id: `seccion:${i}`, ruta: o.ruta, ancla: ['header .MuiTab-root.Mui-selected', ...BARRA], gesto: 'curiosa', titulo: o.etiqueta, texto: o.ayuda || `Una sección de ${m.nombre}.` })),
    ...(acciones.length ? [{ id: 'acciones', ruta: camino(m.ruta), gesto: 'lee' as const, titulo: 'Lo que puede hacer aquí',
      texto: `${enLista(acciones.slice(0, 4).map((o) => o.etiqueta))}. Tóqueme en este módulo y se lo abro.` }] : []),
    { id: 'fin', gesto: 'celebra', titulo: 'Eso es todo aquí', texto: 'Pruebe con calma. Si algo no se entiende, vuelva a tocarme.' },
  ]
}

const camino = (ruta: string) => ruta.replace(/\/:.*$/, '') || '/'
/** «A, B y C». Pura. */
export const enLista = (v: readonly string[]): string => (v.length <= 1 ? v.join('') : `${v.slice(0, -1).join(', ')} y ${v[v.length - 1]}`)

// --- dónde va el globo ------------------------------------------------------------------------------------------------

export interface Caja { x: number; y: number; ancho: number; alto: number }

/** Dónde se pone el globo (ancho × alto) respecto de lo señalado: debajo, encima, a la derecha o a la izquierda, lo primero
 *  que quepa entero; si nada cabe (o no hay nada señalado), al centro. Pura. */
export function sitioDelGlobo(hueco: Caja | null, ancho: number, alto: number, vw: number, vh: number, margen = 14): { x: number; y: number } {
  const dentro = (v: number, max: number) => Math.round(Math.min(Math.max(margen, v), Math.max(margen, max - margen)))
  const centro = { x: dentro((vw - ancho) / 2, vw - ancho + margen), y: dentro((vh - alto) / 2, vh - alto + margen) }
  if (!hueco) return centro
  const cx = hueco.x + hueco.ancho / 2 - ancho / 2
  const cy = hueco.y + hueco.alto / 2 - alto / 2
  const x = dentro(cx, vw - ancho + margen)
  const y = dentro(cy, vh - alto + margen)
  if (hueco.y + hueco.alto + margen + alto <= vh - margen) return { x, y: Math.round(hueco.y + hueco.alto + margen) }
  if (hueco.y - margen - alto >= margen) return { x, y: Math.round(hueco.y - margen - alto) }
  if (hueco.x + hueco.ancho + margen + ancho <= vw - margen) return { x: Math.round(hueco.x + hueco.ancho + margen), y }
  if (hueco.x - margen - ancho >= margen) return { x: Math.round(hueco.x - margen - ancho), y }
  return centro
}

// --- cuándo --------------------------------------------------------------------------------------------------------------

export interface EstadoRecorrido { visto_en: string | null; obligatorio: boolean }
const CLAVE_PASO = 'qillqa_recorrido_paso'
const CLAVE_OFRECIDO = 'qillqa_recorrido_ofrecido'

/** Por dónde iba (si se recargó a medias): solo vale para el mismo recorrido. */
export function pasoGuardado(clave: string, total: number): number {
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE_PASO) ?? 'null') as { clave?: string; paso?: number } | null
    return v && v.clave === clave && Number.isInteger(v.paso) && v.paso! > 0 && v.paso! < total ? v.paso! : 0
  } catch { return 0 }
}
export function guardarPaso(clave: string, paso: number | null): void {
  try { if (paso === null) localStorage.removeItem(CLAVE_PASO); else localStorage.setItem(CLAVE_PASO, JSON.stringify({ clave, paso })) } catch { /* sin almacenamiento */ }
}
/** A quien ya trabajaba en Qillqa no se le obliga: Qinti se lo ofrece una vez en cada equipo. */
export const tocaOfrecer = (e: EstadoRecorrido): boolean => { try { return !e.obligatorio && !e.visto_en && localStorage.getItem(CLAVE_OFRECIDO) !== 'si' } catch { return false } }
export function yaOfrecido(): void { try { localStorage.setItem(CLAVE_OFRECIDO, 'si') } catch { /* sin almacenamiento */ } }

// --- en marcha ----------------------------------------------------------------------------------------------------------

/** Mientras dura, la Qinti de siempre se aparta: la que guía es la misma, en grande. */
export const EVENTO_RECORRIDO_ESTADO = 'qillqa:recorrido-estado'
/** A quien ya trabajaba en Qillqa, Qinti se lo ofrece (lo oye Qinti.tsx). */
export const EVENTO_RECORRIDO_OFRECER = 'qillqa:recorrido-ofrecer'
let enMarcha = false
export const enRecorrido = (): boolean => enMarcha
export function marcarRecorrido(si: boolean): void {
  if (enMarcha === si) return
  enMarcha = si
  window.dispatchEvent(new CustomEvent(EVENTO_RECORRIDO_ESTADO, { detail: si }))
}
