/**
 * LA SESIÓN DE ESTE NAVEGADOR (2026-11-28).
 *
 * Qillqa guarda el token con la clave `qillqa_token`: leerlo de ahí es cosa de este archivo, y entenderlo, de
 * `@qillqa/tiqsi/sesion`, que lo hace una sola vez para todos los módulos y tiene sus pruebas. Esta es la única
 * puerta: quien necesite saber quién está en sesión la importa, en vez de volver a decodificar el token a mano
 * (se había escrito seis veces, y tres de esas copias se saltaban la conversión de base64url).
 *
 * Nada de esto da permiso: la firma la verifica el servidor en cada petición. Sirve para decidir qué mostrar y
 * para no preguntar en vano.
 */
import { caducidadDeJWT, idDeJWT, tokenVigente } from '@qillqa/tiqsi/sesion'

const token = () => localStorage.getItem('qillqa_token')

/**
 * SIN SERVIDOR, UNA SESIÓN VENCIDA SIGUE ABRIENDO LO GUARDADO (2026-12-25; docs/decisiones.md §Concurrencia y sin
 * conexión). La sesión dura doce horas: a la mañana siguiente, con el servidor apagado, no se podía ni entrar aunque
 * todo estuviera en el equipo. Con el servidor presente se pide ingresar, como siempre. No abre nada nuevo: el servidor
 * sigue rechazando ese token, y en el equipo solo se lee lo que esa misma cuenta ya había guardado. Quien cierra su
 * sesión se queda sin token, y entonces sí hace falta el servidor.
 */
export const DIAS_SIN_SERVIDOR = 30
let ausente = false
/** Lo dice quien habla con el servidor (`api.ts::marcarCache`) y la comprobación al abrir. */
export const marcarAusencia = (valor: boolean): void => { ausente = valor }

/** Pura: ¿sirve este token para ver lo guardado sin servidor? */
export function sirveSinServidor(jwt: string | null, ahora = Date.now()): boolean {
  if (!jwt) return false
  const vence = caducidadDeJWT(jwt)
  return vence !== null && ahora - vence < DIAS_SIN_SERVIDOR * 86_400_000
}

/** ¿Hay un token vencido que todavía serviría sin servidor? Entonces conviene preguntar si el servidor está. */
export const convieneComprobar = (): boolean => !tokenVigente(token()) && sirveSinServidor(token())

/** Pregunta al servidor si está; con la respuesta, `sesionVigente` ya sabe qué decir. Devuelve si falta. */
export async function comprobarServidor(espera = 4000): Promise<boolean> {
  if (!navigator.onLine) ausente = true
  else {
    const corte = new AbortController()
    const plazo = window.setTimeout(() => corte.abort(), espera)
    ausente = await fetch('/api/health', { cache: 'no-store', signal: corte.signal })
      // El proxy sin API contesta 500 sin la firma de uvicorn: tampoco hay servidor.
      .then((r) => !/uvicorn/i.test(r.headers.get('server') ?? ''), () => true)
    window.clearTimeout(plazo)
  }
  return ausente
}

/**
 * La sesión guardada todavía sirve: hay token y, si declara caducidad, no ha pasado (o pasó, y no hay servidor).
 *
 * El guardia de rutas miraba solo que el token EXISTIERA, así que con uno vencido la aplicación arrancaba como si
 * hubiera sesión: el fondo y la compañera eran los primeros en preguntar y descubrían el 401 (dos peticiones
 * perdidas en cada ingreso; en noviembre, un bucle de ingreso: `claves.ts`).
 */
export const sesionVigente = (): boolean => tokenVigente(token()) || (ausente && sirveSinServidor(token()))

/** La sesión ya venció y solo se está viendo lo guardado: al volver el servidor hay que ingresar. */
export const sesionVencida = (): boolean => token() !== null && !tokenVigente(token())

/** El id de mi cuenta, o null si no hay sesión legible. Nunca empata con un id real cuando no se pudo leer. */
export const miId = (): number | null => idDeJWT(token())
