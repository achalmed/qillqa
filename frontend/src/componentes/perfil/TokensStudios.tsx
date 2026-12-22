/**
 * TOKENS DE LOS STUDIOS (2026-11-17, `api/tokens_studios.py`): lo que Biblioteca Studio, LaTeX Studio y Datafw Studio
 * presentan para hablar con Yachay a nombre de quien lo emite. Vale en Yachay y, para Data Studio, en la lectura de Consolidados
 * (2026-11-18, el puente con datafw); dura un año y se revoca aquí; cambiar
 * la contraseña también lo revoca. El token se ve una sola vez, al emitirlo: la fila con «Copiar» desaparece al cerrar.
 *
 * Desde el 2026-12-15 (Edison: «que suba solas las fotos marcadas como favoritas en la galería del celular») hay otro
 * alcance, «mediateca», que solo sube fotos: lo usa un Atajo del iPhone, y al emitirlo se muestran los pasos para armarlo.
 * En Android (2026-12-16) lo usa chaski, la app que lee las favoritas de la galería (`../chaski`): mismo token, otros pasos.
 */
import { useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import KeyOutlinedIcon from '@mui/icons-material/KeyOutlined'
import { api } from '../../api'
import { PALETA } from '../../paleta'

// «escaner», «recorrido», «hoy», «grabadora», «llamadas», «galeria», «contactos» y «agenda» no se emiten aquí: los pide sola la app Qillqa del teléfono (src/telefono.ts); aquí
// se ven y se revocan.
type Alcance = 'yachay' | 'mediateca' | 'escaner' | 'recorrido' | 'hoy' | 'grabadora' | 'llamadas' | 'galeria' | 'contactos' | 'agenda'
const ROTULO: Partial<Record<Alcance, string>> = {
  mediateca: 'Favoritas · ', escaner: 'Escáner · ', recorrido: 'Recorrido · ', hoy: 'Widget «Hoy» · ', grabadora: 'Grabadora · ',
  llamadas: 'Quién llama · ', galeria: 'Galería · ', contactos: 'Contactos · ', agenda: 'Calendario · ',
}
// «Para» elige los pasos que se muestran; iPhone y Android emiten el mismo alcance «mediateca».
type Para = 'yachay' | 'iphone' | 'android'
const PARA: Record<Para, string> = { yachay: 'Los studios', iphone: 'Favoritas del iPhone', android: 'Favoritas de Android' }
const alcanceDe = (p: Para): Alcance => (p === 'yachay' ? 'yachay' : 'mediateca')

type Token = {
  id: number
  nombre: string
  alcance: Alcance
  prefijo: string
  escritura: boolean
  estado: 'vigente' | 'vencido' | 'revocado'
  vence_en: string
  usos: number
  ultimo_uso: string | null
}

const fecha = (iso: string) => new Date(iso).toLocaleDateString('es-PE', { day: 'numeric', month: 'short', year: 'numeric' })
const hora = (iso: string) => new Date(iso).toLocaleString('es-PE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

/** La fila del perfil y su ventana: emitir, copiar (una vez) y revocar. */
export default function TokensStudios({ Fila, alAviso }: {
  Fila: (p: { icono: React.ReactNode; etiqueta: string; valor: string; alPulsar?: () => void }) => React.ReactElement
  alAviso: (t: string) => void
}) {
  const [abierto, setAbierto] = useState(false)
  const [lista, setLista] = useState<Token[]>([])
  const [nombre, setNombre] = useState('')
  const [nuevo, setNuevo] = useState('')
  const [para, setPara] = useState<Para>('yachay')
  const [nuevoPara, setNuevoPara] = useState<Para>('yachay')
  const alcance = alcanceDe(para)
  const [direccion, setDireccion] = useState('')
  const [ocupado, setOcupado] = useState(false)

  const cargar = () => api<Token[]>('/api/cuenta/tokens-studios').then(setLista).catch(() => setLista([]))
  useEffect(() => { void cargar() }, [])
  const vigentes = lista.filter((t) => t.estado === 'vigente').length

  const emitir = async () => {
    setOcupado(true)
    try {
      const r = await api<Token & { token: string; direccion?: string }>('/api/cuenta/tokens-studios', {
        method: 'POST', body: JSON.stringify({ nombre: nombre || (para === 'iphone' ? 'iPhone' : para === 'android' ? 'Android' : ''), alcance }),
      })
      setNuevo(r.token)
      setNuevoPara(para)
      setDireccion(r.direccion || `${window.location.origin}/api/fototeca/subir`)
      setNombre('')
      void cargar()
    } catch (e) {
      alAviso(e instanceof Error ? e.message : 'No se pudo emitir el token.')
    }
    setOcupado(false)
  }
  const copiar = async (texto: string, que: string) => {
    try {
      await navigator.clipboard.writeText(texto)
      alAviso(`${que} copiado.`)
    } catch {
      alAviso('No se pudo copiar: selecciónelo y cópielo a mano.')
    }
  }
  const revocar = async (t: Token) => {
    try {
      await api(`/api/cuenta/tokens-studios/${t.id}`, { method: 'DELETE' })
      alAviso('Token revocado.')
      void cargar()
    } catch (e) {
      alAviso(e instanceof Error ? e.message : 'No se pudo revocar.')
    }
  }
  const cerrar = () => { setAbierto(false); setNuevo('') }

  return (
    <>
      <Fila icono={<KeyOutlinedIcon />} etiqueta="Tokens de los studios" valor={vigentes ? `${vigentes} vigente${vigentes === 1 ? '' : 's'}` : 'Emitir un token'} alPulsar={() => setAbierto(true)} />
      <Dialog open={abierto} onClose={cerrar} maxWidth="xs" fullWidth>
        <Box sx={{ p: 2.5, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          <Typography sx={{ fontSize: 17, fontWeight: 600 }}>Tokens de los studios</Typography>
          <Typography variant="body2" color="text.secondary">
            {para === 'iphone'
              ? 'Un Atajo del iPhone lo usa para subir solas a la Mediateca las fotos que marque como favoritas. Solo sube fotos: no ve ni borra nada. Dura un año; cambiar la contraseña lo revoca.'
              : para === 'android'
              ? 'La app Chaski lo usa para subir solas a la Mediateca las fotos y videos que marque con el corazón en la galería. Solo sube fotos: no ve ni borra nada. Dura un año; cambiar la contraseña lo revoca.'
              : 'Biblioteca Studio, LaTeX Studio y Datafw Studio lo usan para leer y guardar en Yachay a su nombre; Data Studio, además, para traer los consolidados. Dura un año; cambiar la contraseña lo revoca.'}
          </Typography>
          <TextField select size="small" label="Para" value={para} onChange={(e) => setPara(e.target.value as Para)}>
            {(Object.keys(PARA) as Para[]).map((k) => <MenuItem key={k} value={k}>{PARA[k]}</MenuItem>)}
          </TextField>
          <Box sx={{ display: 'flex', gap: 1 }}>
            <TextField size="small" label="Para qué equipo" value={nombre} onChange={(e) => setNombre(e.target.value)}
              placeholder={para === 'iphone' ? 'iPhone' : para === 'android' ? 'Android' : 'Laptop'} sx={{ flex: 1 }} inputProps={{ maxLength: 120 }} />
            <Button variant="contained" onClick={() => void emitir()} disabled={ocupado}>Emitir</Button>
          </Box>

          {nuevo && (
            <Box sx={{ p: 1.25, border: 1, borderColor: PALETA.borde, borderRadius: 1.5 }}>
              <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                <Typography sx={{ flex: 1, minWidth: 0, fontFamily: 'monospace', fontSize: 13, overflowWrap: 'anywhere' }}>{nuevo}</Typography>
                <Button size="small" onClick={() => void copiar(nuevoPara === 'iphone' ? `Bearer ${nuevo}` : nuevo, 'Token')}>Copiar</Button>
              </Box>
              {nuevoPara === 'iphone' ? (
                <PasosAtajo direccion={direccion} alCopiar={() => void copiar(direccion, 'Dirección')} />
              ) : nuevoPara === 'android' ? (
                <PasosAndroid direccion={raiz(direccion)} alCopiar={() => void copiar(raiz(direccion), 'Dirección')} />
              ) : (
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
                  Se muestra solo esta vez. Guárdelo en el llavero con <code>yachay_cliente.py guardar</code> (en <code>yachay/cliente/</code>).
                </Typography>
              )}
            </Box>
          )}

          {lista.length > 0 && (
            <Box>
              {lista.map((t) => (
                <Box key={t.id} sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.75, borderTop: 1, borderColor: PALETA.borde }}>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography variant="body2" noWrap>{t.nombre || t.prefijo}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {ROTULO[t.alcance] ?? ''}
                      {t.estado === 'vigente' ? `Vence el ${fecha(t.vence_en)}` : t.estado === 'vencido' ? 'Vencido' : 'Revocado'}
                      {t.escritura ? '' : ' · solo lectura'}
                      {t.ultimo_uso ? ` · usado ${hora(t.ultimo_uso)}` : ' · sin usar'}
                    </Typography>
                  </Box>
                  {t.estado === 'vigente' && <Button size="small" color="error" onClick={() => void revocar(t)}>Revocar</Button>}
                </Box>
              ))}
            </Box>
          )}
          <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Button onClick={cerrar}>Cerrar</Button>
          </Box>
        </Box>
      </Dialog>
    </>
  )
}

/** Cómo se arma el Atajo del iPhone que sube solas las favoritas (2026-12-15). «Copiar» del token ya copia «Bearer …»,
 *  el valor entero del encabezado. El álbum «En Qillqa» marca lo ya subido: el Atajo no vuelve a mandarlo. */
function PasosAtajo({ direccion, alCopiar }: { direccion: string; alCopiar: () => void }) {
  return (
    <Box sx={{ mt: 1, display: 'flex', flexDirection: 'column', gap: 0.75 }}>
      <Typography variant="caption" color="text.secondary">
        Se muestra solo esta vez. «Copiar» lo copia ya con «Bearer» delante, listo para el encabezado.
      </Typography>
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
        <Typography sx={{ flex: 1, minWidth: 0, fontFamily: 'monospace', fontSize: 12, overflowWrap: 'anywhere' }}>{direccion}</Typography>
        <Button size="small" onClick={alCopiar}>Copiar</Button>
      </Box>
      <Box component="ol" sx={{ m: 0, pl: 2.25, fontSize: 13, lineHeight: 1.5, '& li': { mb: 0.5 } }}>
        <li>En <b>Fotos</b>, cree un álbum vacío llamado «En Qillqa».</li>
        <li>
          En <b>Atajos</b>, cree un atajo nuevo con estas acciones:
          <Box component="ul" sx={{ m: 0, pl: 2 }}>
            <li><b>Buscar fotos</b> donde «Es favorito» es verdadero y «Álbum» no es «En Qillqa».</li>
            <li><b>Repetir con cada elemento</b>, y dentro:</li>
            <li><b>Obtener contenido de URL</b> con la dirección de arriba; método POST; encabezado <code>Authorization</code> con el token copiado; cuerpo «Formulario» con <code>archivos</code> (Archivo: Elemento repetido) y <code>favorita</code> (Texto: <code>true</code>).</li>
            <li><b>Si</b> «Contenido de URL» contiene <code>nuevas</code>: <b>Añadir al álbum</b> «En Qillqa».</li>
          </Box>
        </li>
        <li>En <b>Automatización</b>, elija «Cargador: está conectado» (o una hora del día), «Ejecutar inmediatamente» y este atajo.</li>
      </Box>
      <Typography variant="caption" color="text.secondary">
        Llegan como favoritas y con su original. Si una ya estaba en la Mediateca no se vuelve a guardar.
      </Typography>
    </Box>
  )
}

/** La dirección pública sin la ruta de subida: chaski pide solo la raíz de Qillqa. */
const raiz = (direccion: string) => direccion.replace(/\/api\/fototeca\/subir$/, '')

/** Cómo se conecta Chaski, la app Android de las favoritas (2026-12-16). Aquí «Copiar» copia el token solo, sin «Bearer». */
function PasosAndroid({ direccion, alCopiar }: { direccion: string; alCopiar: () => void }) {
  return (
    <Box sx={{ mt: 1, display: 'flex', flexDirection: 'column', gap: 0.75 }}>
      <Typography variant="caption" color="text.secondary">Se muestra solo esta vez.</Typography>
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
        <Typography sx={{ flex: 1, minWidth: 0, fontFamily: 'monospace', fontSize: 12, overflowWrap: 'anywhere' }}>{direccion}</Typography>
        <Button size="small" onClick={alCopiar}>Copiar</Button>
      </Box>
      <Box component="ol" sx={{ m: 0, pl: 2.25, fontSize: 13, lineHeight: 1.5, '& li': { mb: 0.5 } }}>
        <li>Abra <b>Chaski</b> y pegue la dirección de arriba y el token en «Conexión con Qillqa»; toque «Guardar y probar».</li>
        <li>Permita ver <b>todas</b> las fotos y videos, la ubicación de las fotos y el funcionamiento en segundo plano.</li>
        <li>Marque fotos con el corazón en la galería: con wifi llegan solas en un momento, o toque «Subir ahora».</li>
      </Box>
      <Typography variant="caption" color="text.secondary">
        Llegan como favoritas y con su original. Si una ya estaba en la Mediateca no se vuelve a guardar.
      </Typography>
    </Box>
  )
}
