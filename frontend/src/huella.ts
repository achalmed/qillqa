/**
 * ENTRAR CON LA HUELLA (llaves de acceso WebAuthn, 2026-12-21, fase 13 M1.5; servidor en `backend/app/api/llaves_acceso.py`).
 *
 * El navegador guarda la llave y pide la huella, el rostro o el PIN del equipo; a Qillqa solo llega una firma. Aquí se
 * traduce entre lo que habla la API (JSON con los bytes en base64url) y lo que pide el navegador (bytes): se hace a mano
 * porque `parseCreationOptionsFromJSON` y `toJSON` faltan en teléfonos con un navegador de antes de 2025.
 */
import { api, ErrorApi } from './api'
import { describirDispositivo } from './avisosPush'
import { enTelegram } from './miniAppTelegram.ts'

/** Una llave de la persona, como la da `GET /api/cuenta/llaves`. */
export type Llave = {
  id: number
  nombre: string
  credencial: string
  respaldada: boolean
  vigente: boolean
  creada_en: string | null
  ultimo_uso: string | null
}

export type MisLlaves = { configurada: boolean; rp_id: string; llaves: Llave[] }

// Lo que manda la API: lo mismo que pide el navegador, con los bytes en base64url.
type OpcionesDeActivar = Omit<PublicKeyCredentialCreationOptions, 'challenge' | 'user' | 'excludeCredentials'> & {
  challenge: string
  user: { id: string; name: string; displayName: string }
  excludeCredentials?: { id: string; type: 'public-key' }[]
}
type OpcionesDeEntrar = Omit<PublicKeyCredentialRequestOptions, 'challenge'> & { challenge: string }

const aBytes = (texto: string): Uint8Array<ArrayBuffer> => {
  const crudo = atob(texto.replace(/-/g, '+').replace(/_/g, '/'))
  const bytes = new Uint8Array(crudo.length)
  for (let i = 0; i < crudo.length; i++) bytes[i] = crudo.charCodeAt(i)
  return bytes
}

const aTexto = (datos: ArrayBuffer | null): string =>
  btoa(Array.from(new Uint8Array(datos ?? new ArrayBuffer(0)), (b) => String.fromCharCode(b)).join(''))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

/** ¿Este navegador puede pedir la huella (o el rostro, o el PIN) de este equipo? */
async function elEquipoLaTiene(): Promise<boolean> {
  if (!window.isSecureContext || enTelegram() || typeof PublicKeyCredential === 'undefined') return false
  return PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(() => false)
}

/** ¿Se ofrece la huella aquí? El equipo la tiene y Qillqa la admite en esta dirección. La consulta es pública y va bajo
 *  `/auth/`: en el ingreso, una que pidiera sesión respondería 401 y recargaría la página sin parar. */
export async function huellaDisponible(): Promise<boolean> {
  if (!(await elEquipoLaTiene())) return false
  return api<{ disponible: boolean }>(`/api/auth/llaves?origen=${encodeURIComponent(window.location.origin)}`)
    .then((r) => r.disponible)
    .catch(() => false)
}

/** Activa la huella en este equipo. `clave`: la contraseña actual. */
export async function activarHuella(clave: string): Promise<Llave> {
  const o = await api<OpcionesDeActivar>('/api/cuenta/llaves/opciones', { method: 'POST', body: JSON.stringify({ clave }) })
  const llave = (await navigator.credentials.create({
    publicKey: {
      ...o,
      challenge: aBytes(o.challenge),
      user: { ...o.user, id: aBytes(o.user.id) },
      excludeCredentials: (o.excludeCredentials ?? []).map((c) => ({ ...c, id: aBytes(c.id) })),
    },
  })) as PublicKeyCredential
  const r = llave.response as AuthenticatorAttestationResponse
  return api<Llave>('/api/cuenta/llaves', {
    method: 'POST',
    body: JSON.stringify({
      nombre: describirDispositivo(),
      credencial: {
        id: llave.id, rawId: aTexto(llave.rawId), type: llave.type,
        response: { clientDataJSON: aTexto(r.clientDataJSON), attestationObject: aTexto(r.attestationObject) },
      },
    }),
  })
}

/** Entra con la huella: devuelve lo mismo que `/api/auth/login`. */
export async function entrarConHuella<T>(): Promise<T> {
  const o = await api<OpcionesDeEntrar>('/api/auth/llaves/opciones', { method: 'POST' })
  const llave = (await navigator.credentials.get({
    publicKey: { ...o, challenge: aBytes(o.challenge), allowCredentials: [] },
  })) as PublicKeyCredential
  const r = llave.response as AuthenticatorAssertionResponse
  return api<T>('/api/auth/llaves/entrar', {
    method: 'POST',
    body: JSON.stringify({
      id: llave.id, rawId: aTexto(llave.rawId), type: llave.type,
      response: {
        clientDataJSON: aTexto(r.clientDataJSON), authenticatorData: aTexto(r.authenticatorData),
        signature: aTexto(r.signature), userHandle: aTexto(r.userHandle),
      },
    }),
  })
}

/** Quita una llave de la cuenta y, si el navegador sabe, también del llavero del equipo: si no, el teléfono seguiría
 *  ofreciendo una que ya no abre. Solo aquí, donde la persona lo pidió: nunca al fallar un ingreso, porque el Qillqa
 *  de prueba comparte dominio con el de verdad y borraría una llave buena. */
export async function quitarHuella(llave: Llave, rpId: string): Promise<void> {
  await api(`/api/cuenta/llaves/${llave.id}`, { method: 'DELETE' })
  const avisar = (window.PublicKeyCredential as unknown as {
    signalUnknownCredential?: (d: { rpId: string; credentialId: string }) => Promise<void>
  } | undefined)?.signalUnknownCredential
  await avisar?.call(window.PublicKeyCredential, { rpId, credentialId: llave.credencial }).catch(() => undefined)
}

/** Por qué no se pudo, en palabras. El navegador no distingue «cancelé» de «este equipo no tiene ninguna llave». */
export function motivoHuella(e: unknown, al: 'activar' | 'entrar'): string {
  if (e instanceof ErrorApi) return e.message
  const nombre = e instanceof Error ? e.name : ''
  if (nombre === 'InvalidStateError') return 'La huella ya está activada en este equipo.'
  if (nombre === 'NotAllowedError' || nombre === 'AbortError') {
    return al === 'activar'
      ? 'No se activó: se canceló o pasó el tiempo.'
      : 'No se usó la huella. Si aún no la activó en este equipo, entre con su contraseña y actívela en Mi perfil.'
  }
  return al === 'activar' ? 'Este equipo no pudo guardar la llave.' : 'No se pudo usar la huella. Entre con su contraseña.'
}
