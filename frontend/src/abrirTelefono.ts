/**
 * LO QUE LA WEB LE PIDE A LA APP DE ANDROID (2026-12-21; telefono.ts): «Escanear con el teléfono», «Subir solas desde el
 * teléfono», el widget «Hoy», «Grabar una reunión», «Saber quién llama», el Directorio en los contactos, la Agenda en el calendario y «También en el celular» de la Mediateca. Cada una abre su pantalla de la app con un código de un solo
 * uso con que la app consigue su token (backend/app/api/tokens_studios.py), así nadie lo copia a mano. Sin señal se abre igual: la app ya puede tener su token
 * y, si no, espera a que se vuelva a tocar con señal.
 */
import { api } from './api'
import { miId } from './sesion'
import {
  enlaceAgenda, enlaceContactos, enlaceEscaner, enlaceGaleria, enlaceGrabar, enlaceHoy, enlaceLlamadas, enlaceRecorrido, type FuncionTelefono,
} from './telefono'

/** Lo que se espera el código antes de abrir la app sin él: Chrome solo deja abrir otra app poco después del toque. */
const ESPERA_CODIGO = 3000

async function abrir(alcance: FuncionTelefono, enlace: (cuenta: number, codigo: string) => string): Promise<void> {
  const cuenta = miId()
  if (!cuenta) return
  let codigo = ''
  try {
    const r = await api<{ codigo: string }>('/api/cuenta/tokens-studios/codigo', {
      method: 'POST', body: JSON.stringify({ alcance }), signal: AbortSignal.timeout(ESPERA_CODIGO),
    })
    codigo = r.codigo
  } catch { /* sin código: la app usa el token que ya tiene */ }
  window.location.href = enlace(cuenta, codigo)
}

export const escanearConElTelefono = (): Promise<void> => abrir('escaner', enlaceEscaner)

export const grabarConElTelefono = (): Promise<void> => abrir('grabadora', enlaceGrabar)

export const galeriaDelTelefono = (): Promise<void> => abrir('galeria', enlaceGaleria)

export const widgetEnElTelefono = (): Promise<void> => abrir('hoy', enlaceHoy)

export const llamadasEnElTelefono = (): Promise<void> => abrir('llamadas', enlaceLlamadas)

export const contactosEnElTelefono = (): Promise<void> => abrir('contactos', enlaceContactos)

export const agendaEnElTelefono = (): Promise<void> => abrir('agenda', enlaceAgenda)

export const recorridoEnElTelefono = (semana: number): Promise<void> =>
  abrir('recorrido', (cuenta, codigo) => enlaceRecorrido(semana, cuenta, codigo))
