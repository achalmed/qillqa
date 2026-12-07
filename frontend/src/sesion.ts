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
import { idDeJWT, tokenVigente } from '@qillqa/tiqsi/sesion'

const token = () => localStorage.getItem('qillqa_token')

/**
 * La sesión guardada todavía sirve: hay token y, si declara caducidad, no ha pasado.
 *
 * El guardia de rutas miraba solo que el token EXISTIERA, así que con uno vencido la aplicación arrancaba como si
 * hubiera sesión: el fondo y la compañera eran los primeros en preguntar y descubrían el 401 (dos peticiones
 * perdidas en cada ingreso; en noviembre, un bucle de ingreso: `claves.ts`).
 */
export const sesionVigente = (): boolean => tokenVigente(token())

/** El id de mi cuenta, o null si no hay sesión legible. Nunca empata con un id real cuando no se pudo leer. */
export const miId = (): number | null => idDeJWT(token())
