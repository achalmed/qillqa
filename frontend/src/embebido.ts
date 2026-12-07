/**
 * ¿La pantalla se está pintando DENTRO de otra? (2026-11-29, el banco del Taller.) Lo pone `PantallaEmbebida` y lo lee
 * el marco, que entonces no pinta su barra ni toca el título de la pestaña. `null`: la pantalla es la de siempre.
 *
 * `acciones` es el sitio que la pantalla anfitriona ofrece para los botones de la herramienta (la ventana del Taller
 * los sube a su barra de arriba, 2026-11-30): si viene, el marco los pinta ahí en vez de abrir una franja propia.
 */
import { createContext } from 'react'

export const Embebido = createContext<{ ruta: string; acciones?: HTMLElement | null } | null>(null)
