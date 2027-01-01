/**
 * QUÉ MÓDULOS SE GUARDAN EN ESTE EQUIPO (2026-12-25). Edison: «me gustaría elegir qué módulo tener offline».
 *
 * Se recuerdan los APAGADOS, por equipo y por cuenta: lo que nadie eligió se guarda, y un módulo que se sume mañana
 * también. El marco (menú, inicio, avisos, catálogos chicos) va siempre: sin él no abre ninguna pantalla.
 * Puro salvo `apagados` y `recordarApagados` (pruebas/copiaEquipo.test.ts).
 */
export const MODULOS_COPIA = [
  { id: 'documentos', nombre: 'Gestión documental' },
  { id: 'pdf', nombre: 'Los PDF y archivos', ayuda: 'Es lo que más ocupa. Se bajan solos con wifi.' },
  { id: 'tareas', nombre: 'Tareas y Agenda' },
  { id: 'mesa', nombre: 'Mesa de Partes' },
  { id: 'proyectos', nombre: 'Proyectos de ley' },
  { id: 'semana', nombre: 'Semana de representación' },
  { id: 'chat', nombre: 'Chat', ayuda: 'Los últimos mensajes de cada conversación.' },
  { id: 'hojas', nombre: 'Hojas' },
  { id: 'rendiciones', nombre: 'Rendición de cuentas' },
  { id: 'directorio', nombre: 'Directorio' },
  { id: 'inteligencia', nombre: 'Investigación y escritura', ayuda: 'Los resúmenes, no el acervo entero.' },
] as const satisfies readonly { id: string; nombre: string; ayuda?: string }[]
export type ModuloCopia = (typeof MODULOS_COPIA)[number]['id']

const REGLAS: [RegExp, ModuloCopia][] = [
  // Lo de la ficha de un documento va con él, aunque lo sirva otro módulo.
  [/[?&](entidad|nodo)=doc(%3A|:)|^\/api\/semanas\/origen\//, 'documentos'],
  [/^\/api\/(documentos|matriz|estadisticas|consolidados)(\/|\?|$)/, 'documentos'],
  [/^\/api\/(tareas|agenda)(\/|\?|$)/, 'tareas'],
  [/^\/api\/entradas(\/|\?|$)/, 'mesa'],
  [/^\/api\/proyectos(\/|\?|$)/, 'proyectos'],
  [/^\/api\/(semanas|informes-sr)(\/|\?|$)/, 'semana'],
  [/^\/api\/chat\//, 'chat'],
  [/^\/api\/hojas(\/|\?|$)/, 'hojas'],
  [/^\/api\/rendiciones(\/|\?|$)/, 'rendiciones'],
  [/^\/api\/directorio(\/|\?|$)/, 'directorio'],
  [/^\/api\/(inteligencia|grafo)(\/|\?|$)/, 'inteligencia'],
]
/** Lo que pide el inicio aunque sea de un módulo: siempre. */
const DEL_MARCO = /^\/api\/(tareas\/resumen|agenda\/hoy|entradas\/resumen|proyectos\/mis-tareas|chat\/no-leidos)(\?|$)/

/** ¿De qué módulo es esta lectura? `null`: del marco, o de algo que no se elige. */
export function moduloDe(ruta: string): ModuloCopia | null {
  if (DEL_MARCO.test(ruta)) return null
  return REGLAS.find(([r]) => r.test(ruta))?.[1] ?? null
}

/** ¿Se guarda por adelantado esta ruta, con estos módulos apagados? */
export const seGuarda = (ruta: string, fuera: ReadonlySet<string>): boolean => !fuera.has(moduloDe(ruta) ?? '')

const clave = (cuenta: string) => `qillqa_copia_fuera:${cuenta}`

export function apagados(cuenta: string): Set<string> {
  try {
    const l = JSON.parse(localStorage.getItem(clave(cuenta)) || '[]') as unknown
    return new Set(Array.isArray(l) ? l.filter((x) => MODULOS_COPIA.some((m) => m.id === x)) : [])
  } catch {
    return new Set()
  }
}

export function recordarApagados(cuenta: string, fuera: ReadonlySet<string>): void {
  try {
    localStorage.setItem(clave(cuenta), JSON.stringify([...fuera]))
  } catch {
    /* sin sitio: queda como estaba */
  }
}
