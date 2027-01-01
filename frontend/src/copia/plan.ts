/**
 * QUÉ SE GUARDA POR ADELANTADO EN CADA EQUIPO (2026-12-25; docs/arquitectura.md §31).
 *
 * Edison: «cuando sincroniza, que sincronice todo lo necesario para que funcione de manera offline». Hasta hoy solo
 * quedaba en el equipo lo que se había abierto. Este plan dice qué lecturas pide cada pantalla, para traerlas antes de
 * que hagan falta: las LISTAS (siempre) y, de cada elemento de una lista, las de su FICHA.
 *
 * Las rutas deben ser LAS MISMAS que pide la pantalla, con sus parámetros y en su orden: la copia se busca por la ruta
 * (cachelecturas.ts::claveDe). Se tomaron registrando lo que pide cada pantalla al abrirse, no de memoria. Si una
 * pantalla cambia su consulta, se cambia aquí; lo que ya se abrió en el equipo se renueva igual, esté o no en el plan.
 *
 * Puro: sin red ni almacén (pruebas/copiaEquipo.test.ts).
 */

export interface Fila { id?: number | string; [campo: string]: unknown }
/** Lo que hay que traer de un elemento: sus rutas y el `sello` de su fila (si no cambió, no se vuelve a pedir). */
export interface Ficha { rutas: string[]; sello: string }
export interface ListaConFichas {
  ruta: string
  /** De la respuesta de la lista, sus filas. */
  filas: (datos: unknown) => Fila[]
  /** De una fila y su puesto en la lista, las rutas de su ficha. */
  ficha: (f: Fila, puesto: number) => string[]
}

const p2 = (n: number) => String(n).padStart(2, '0')
export const isoDia = (d: Date): string => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
export const masDias = (d: Date, n: number): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
const lunes = (d: Date): Date => masDias(d, -((d.getDay() + 6) % 7))

/** Los rangos con que la Agenda pide sus días (minka: rangoDias.ts): mes en cuadrícula de seis semanas, semana, tres
 *  días y día; los de hoy y los que siguen, para que mañana sin servidor también abra. */
export function rangosDeAgenda(hoy: Date): [string, string][] {
  const r: [Date, Date][] = []
  for (const n of [0, 1, -1]) {
    const inicio = lunes(new Date(hoy.getFullYear(), hoy.getMonth() + n, 1))
    r.push([inicio, masDias(inicio, 41)])
  }
  for (const n of [0, 1, -1]) r.push([masDias(lunes(hoy), 7 * n), masDias(lunes(hoy), 7 * n + 6)])
  for (let n = 0; n < 7; n++) r.push([masDias(hoy, n), masDias(hoy, n + 2)], [masDias(hoy, n), masDias(hoy, n)])
  return r.map(([a, b]) => [isoDia(a), isoDia(b)])
}

const ABIERTAS = encodeURIComponent(JSON.stringify({ estado_etiqueta: { valores: ['Nueva', 'En atención', 'Respondida'] } })).replace(/%20/g, '+')

/** Las lecturas sueltas de cada pantalla, en el orden en que conviene tenerlas: primero lo del día. */
export function listasSueltas(hoy: Date): string[] {
  const dias = Array.from({ length: 4 }, (_, n) => masDias(hoy, n))
  const agenda = rangosDeAgenda(hoy)
  return [
    // El marco y el inicio.
    '/api/modulos', '/api/cuenta/fondo', '/api/cuenta/qinti', '/api/cuenta/recorrido', '/api/cuenta/perfil', '/api/vista/grupos',
    '/api/ajustes/preferencias', '/api/usuarios/fotos', '/api/anuncios/vigente', '/api/notificaciones', '/api/chat/no-leidos',
    '/api/mesa/extension', '/api/openproject/config', '/api/agenda/hoy', '/api/entradas/resumen', '/api/tareas/resumen',
    '/api/proyectos/mis-tareas', '/api/territorio/aniversarios?dias=15',
    ...dias.flatMap((d) => [
      `/api/entradas?estado=nueva&desde=${isoDia(masDias(d, -6))}&limite=1`,
      `/api/agenda/feriados?desde=${isoDia(d)}&hasta=${isoDia(masDias(d, 30))}`,
      `/api/agenda/gestion-publica/fechas?desde=${isoDia(d)}&hasta=${isoDia(masDias(d, 21))}`,
    ]),
    // Gestión documental.
    '/api/documentos/mis-borradores', '/api/etiquetas', '/api/tipos', '/api/tipos/etapas', '/api/ajustes/bandeja-columnas',
    '/api/ajustes/tipos-externos', '/api/documentos/equipo', '/api/emisores', '/api/matriz', '/api/estadisticas',
    // Tareas y Agenda.
    '/api/tareas/opciones', '/api/tareas/preferencias', '/api/agenda/opciones', '/api/agenda/por-confirmar', '/api/agenda/gestion-publica',
    '/api/tareas?vista=mias', '/api/tareas?vista=mias&cerradas_dias=14', '/api/tareas?vista=todas', '/api/territorio/distritos',
    ...agenda.flatMap(([a, b]) => [
      `/api/agenda/eventos?desde=${a}&hasta=${b}`, `/api/agenda/feriados?desde=${a}&hasta=${b}`,
      `/api/agenda/gestion-publica/fechas?desde=${a}&hasta=${b}`,
    ]),
    // Mesa de Partes.
    '/api/entradas/escaneos', '/api/entradas/estadisticas?periodo=semana', '/api/entradas/campanas', '/api/entradas/etiquetas',
    '/api/entradas/tipologia', '/api/entradas/casos?estado=todos&limite=5000', '/api/entradas?estado=abiertas&limite=1',
    '/api/entradas?estado=en_atencion&limite=1', '/api/entradas?vencidas=true&limite=1', '/api/entradas?estado=abiertas&responsable=yo&limite=1',
    // Proyectos, Semana, chat, hojas y lo demás.
    '/api/proyectos/catalogos', '/api/semanas/vocabularios', '/api/informes-sr', '/api/chat/equipo', '/api/hojas/trabajos', '/api/hojas/formatos',
    '/api/consolidados/fuentes', '/api/consolidados/predefinidos', '/api/consolidados/guardados', '/api/consolidados/documentos',
    '/api/inteligencia/hoy', '/api/inteligencia/congreso/panorama', '/api/inteligencia/estudios/resumen',
    // El Directorio entero, al final: es lo que más pesa.
    '/api/directorio/trato', '/api/directorio/ubigeos?v=2',
    '/api/directorio/instituciones?q=&inactivos=true&limite=20000', '/api/directorio/personas?q=&inactivos=true&limite=20000',
    '/api/grafo',
  ]
}

/**
 * Lo primero que se guarda (2026-12-25): el marco, Gestión documental entera y las listas principales. En la primera copia
 * de un teléfono la lista de documentos iba detrás de sesenta lecturas (la Agenda sola pide medio centenar de rangos) y,
 * sin servidor, la bandeja no abría. 0, abrir y ver los documentos; 1, las demás listas y lo suelto liviano; 2, los rangos
 * por fecha y lo pesado.
 */
export function prioridadDe(ruta: string): 0 | 1 | 2 {
  if (/^\/api\/(modulos|cuenta\/|vista\/grupos|ajustes\/|usuarios\/fotos|etiquetas|tipos|emisores|documentos)/.test(ruta)) return 0
  if (/[?&]desde=|^\/api\/(matriz|territorio|agenda\/gestion-publica|entradas\/(casos|tipologia))/.test(ruta)) return 2
  return 1
}

/** Todas las lecturas de lista, en el orden en que se traen. */
export const listasEnOrden = (hoy: Date): string[] =>
  [...new Set([...LISTAS.map((l) => l.ruta), ...listasSueltas(hoy)])].sort((a, b) => prioridadDe(a) - prioridadDe(b))

const HORA = 3600_000
/** Lo del día no se vuelve a pedir antes de esto. Con 0, cada apertura de la página lo pedía todo otra vez, y un teléfono
 *  que se bloquea o se cierra a cada rato empezaba siempre de cero y no llegaba nunca a las fichas. */
export const VIGENCIA_LISTA_MS = 20 * 60_000
/** Cada cuánto se vuelve a preguntar una lista: lo del día, cada veinte minutos; lo que casi no cambia o le cuesta al
 *  servidor (el Directorio entero, el mapa, los feriados), una o dos veces al día. */
export function vigenciaDe(ruta: string): number {
  if (/^\/api\/(territorio|directorio\/(trato|ubigeos)|grafo|consolidados|estadisticas|inteligencia)|\/feriados\?|gestion-publica|vocabularios|catalogos|tipologia|\/tipos/.test(ruta)) return 24 * HORA
  if (/^\/api\/(directorio|matriz|informes-sr|entradas\/casos)/.test(ruta)) return 8 * HORA
  return VIGENCIA_LISTA_MS
}

/** Las que más le cuestan al servidor y menos se necesitan de urgencia: después de las fichas. */
export const alFinal = (ruta: string): boolean => /^\/api\/(inteligencia|grafo|estadisticas|consolidados|informes-sr|directorio\/(instituciones|personas))/.test(ruta)

const lista = (campo?: string) => (datos: unknown): Fila[] => {
  const l = campo ? (datos as Record<string, unknown> | null)?.[campo] : datos
  return Array.isArray(l) ? (l as Fila[]).filter((f) => f && typeof f === 'object' && f.id != null) : []
}

/** De cuántos documentos se guarda la ficha entera; de los demás, lo esencial para leerlos. */
export const FICHAS_ENTERAS = 150

export const LISTAS: ListaConFichas[] = [
  {
    ruta: '/api/documentos', filas: lista(),
    ficha: ({ id }, puesto) => {
      const d = `/api/documentos/${id}`
      const esencial = [d, `${d}/adjuntos`, `${d}/relaciones`, `${d}/comentarios`, `${d}/destinos`]
      if (puesto >= FICHAS_ENTERAS) return esencial
      return [...esencial, `${d}/envios`, `${d}/tramite`, `${d}/asignaciones`, `${d}/telegram`, `${d}/copias/cargos`, `/api/semanas/origen/${id}`,
        `/api/actuaciones?entidad=doc%3A${id}`, `/api/adhesivas?entidad=doc%3A${id}`, `/api/hojas/vinculadas?nodo=doc%3A${id}`]
    },
  },
  {
    ruta: `/api/entradas?limite=100&orden=documento&f=${ABIERTAS}`, filas: lista('items'),
    ficha: ({ id }) => [`/api/entradas/${id}`, ...['archivos', 'hilo', 'relacionados', 'casos', 'aviso/mensajes'].map((x) => `/api/entradas/${id}/${x}`)],
  },
  { ruta: '/api/proyectos', filas: lista(), ficha: ({ id }) => [`/api/proyectos/${id}`, `/api/proyectos/${id}/actividad`, `/api/proyectos/${id}/ruta`] },
  { ruta: '/api/tareas?vista=todas&incluir_cerradas=true', filas: lista('tareas'), ficha: ({ id }, puesto) => (puesto < 300 ? [`/api/tareas/${id}`] : []) },
  { ruta: '/api/chat/canales', filas: lista('canales'), ficha: ({ id }) => [`/api/chat/canales/${id}`, `/api/chat/canales/${id}/mensajes?limite=50`] },
  { ruta: '/api/hojas', filas: lista(), ficha: ({ id }) => [`/api/hojas/${id}`] },
  { ruta: '/api/semanas', filas: lista('semanas'), ficha: ({ id }) => [`/api/semanas/${id}`] },
  { ruta: '/api/rendiciones', filas: lista('rendiciones'), ficha: ({ id }) => [`/api/rendiciones/${id}`] },
]

/** Una huella corta de lo que dice una fila (no es criptografía: solo sirve para saber si cambió). */
export function selloDe(valor: unknown): string {
  const t = JSON.stringify(valor) ?? ''
  let a = 5381, b = 52711
  for (let i = 0; i < t.length; i++) {
    const c = t.charCodeAt(i)
    a = (a * 33) ^ c
    b = (b * 33) ^ c
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36)
}

/** Las fichas de una lista ya leída. Primero lo más nuevo (id mayor): es lo que más se abre. */
export function fichasDe(l: ListaConFichas, datos: unknown): Ficha[] {
  return l.filas(datos)
    .sort((a, b) => Number(b.id) - Number(a.id))
    .map((f, i) => ({ rutas: l.ficha(f, i), sello: selloDe(f) }))
    .filter((f) => f.rutas.length > 0)
}

export interface Conocida { huella: string; sello: string; en: number }
/** Aunque su fila no cambie, una ficha se vuelve a preguntar cada tanto: un comentario no siempre toca la lista. */
export const VIGENCIA_FICHA_MS = 3 * 24 * 3600_000
/** De tres a cinco días según la ruta: si todas vencieran a la vez, un equipo volvería a pedir miles de golpe. */
const vigenciaDeFicha = (ruta: string) => VIGENCIA_FICHA_MS + (parseInt(selloDe(ruta).slice(0, 4), 36) % 48) * HORA

/** ¿Hay que pedir esta ruta? Sí si no está en el equipo, si su fila cambió o si ya pasó su vigencia. */
export function hayQuePedir(c: Conocida | undefined, guardada: boolean, sello: string, ahora: number, ruta = ''): boolean {
  return !c || !guardada || c.sello !== sello || ahora - c.en > vigenciaDeFicha(ruta)
}

/** Los archivos que se traen, dentro de lo que cabe: primero los PDF de los documentos y, después, lo más reciente. La
 *  versión del manifiesto es «tamaño-fecha». `tiene` dice con qué versión está ya en el equipo. */
export interface ArchivoManifiesto { url: string; tamano: number; version: string }
export function archivosPorTraer(
  todos: ArchivoManifiesto[], tiene: (url: string) => string | undefined, tope: { bytes: number; uno: number; cuantos: number },
): { faltan: ArchivoManifiesto[]; dentro: number } {
  const fecha = (a: ArchivoManifiesto) => Number(a.version.split('-')[1] ?? 0)
  const esDocumento = (a: ArchivoManifiesto) => (/^\/api\/documentos\/\d+\/pdf/.test(a.url) ? 0 : 1)
  let bytes = 0
  const caben = todos.filter((a) => a.tamano <= tope.uno).sort((a, b) => esDocumento(a) - esDocumento(b) || fecha(b) - fecha(a))
    .slice(0, tope.cuantos).filter((a) => (bytes += a.tamano) <= tope.bytes)
  return { faltan: caben.filter((a) => tiene(a.url) !== a.version), dentro: caben.length }
}
