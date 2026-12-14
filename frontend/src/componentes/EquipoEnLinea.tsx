/**
 * EQUIPO EN LÍNEA (Edison 2026-10-01: «una función similar a Messenger: poner
 * en línea a las personas que están trabajando en el sistema»).
 *
 * En la barra superior, junto a la campana: las iniciales de quienes están
 * trabajando AHORA, cada una con su punto de estado —verde en línea, ámbar
 * ausente—, y un clic abre la lista completa del equipo con qué documento
 * tiene abierto cada uno y cuándo se le vio por última vez. Sin colores
 * chillones: el punto señala, como en las etiquetas de estado.
 *
 * El mismo componente MANDA el latido de esta pestaña (cada 30 s y al
 * mostrarla u ocultarla; api/presencia.py) y recibe la lista en la misma
 * respuesta: no hay un segundo sondeo. En el editor recibe `documentoId`, que
 * va en el latido (la lista dice quién tiene abierto cada documento). La
 * pastilla «También aquí: …» de la barra se retiró (Edison 2026-11-16): la
 * edición en vivo ya junta a quienes escriben en el mismo documento.
 */
import { useCallback, useEffect, useState } from 'react'
import Avatar from '@mui/material/Avatar'
import Badge from '@mui/material/Badge'
import { usarPaleta } from '@qillqa/tiqsi'
import { cadaTanto, intervaloPresencia, redHolgadaAhora } from '../ritmo.ts'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import Divider from '@mui/material/Divider'
import Popover from '@mui/material/Popover'
import GroupsOutlinedIcon from '@mui/icons-material/GroupsOutlined'
import Portal from '@mui/material/Portal'
import Snackbar from '@mui/material/Snackbar'
import Alert from '@mui/material/Alert'
import Switch from '@mui/material/Switch'
import Button from '@mui/material/Button'
import FormControlLabel from '@mui/material/FormControlLabel'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import { useNavigate } from 'react-router'
import { api } from '../api'
import {
  avisoActivo, campanilla, esAdministrador, fijarAviso, llegadas, notificarEscritorio,
  pedirPermisoEscritorio, textoLlegada, yaAnunciado,
} from '../avisoLlegadas'
import { abrirTarjeta, useFotoDe } from './perfil/fotos'
import { publicarCuenta, registrarApertura } from '../actividad'
import { pasoMasCercano } from '../diseno'
import { enEspacioPersonal } from '../contextoEmisor.ts'

export interface Persona {
  id: number
  nombre: string
  cargo: string
  rol: string
  yo: boolean
  estado: 'en_linea' | 'ausente' | 'desconectado'
  /** Apagó «mostrar mi estado» (solo llega al administrador y a ella misma). */
  oculto?: boolean
  ultima_actividad: string | null
  documento_id: number | null
  documento: string
  proyecto_id?: number | null
  proyecto?: string
  seccion?: string
  seccion_titulo?: string
}

/** Dónde trabaja esta pestaña dentro de un proyecto (para la presencia). */
export interface LugarProyecto {
  proyecto_id: number
  seccion?: string
}

// En línea en verde; ausente y desconectado en los grises de la marca (paleta.ts): no son avisos.
const COLOR = { en_linea: 'exito', ausente: 'apagado', desconectado: 'bordeFuerte' } as const   // tonos de la paleta
const ETIQUETA = { en_linea: 'En línea', ausente: 'Ausente', desconectado: 'Desconectado' } as const

export function iniciales(nombre: string): string {
  const partes = nombre.trim().split(/\s+/).filter(Boolean)
  if (partes.length === 0) return '?'
  const a = partes[0][0] ?? ''
  // Nombre + primer apellido («María Quispe Rojas» → MQ), no dos nombres.
  const b = partes.length >= 3 ? partes[partes.length - 2][0] : partes[1]?.[0] ?? ''
  return (a + b).toUpperCase()
}

/** «hace 3 min», «hace 2 h», «ayer», «el 28/09». */
export function haceCuanto(iso: string | null, ahora = Date.now()): string {
  if (!iso) return 'sin actividad registrada'
  const s = Math.max(0, (ahora - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'hace un momento'
  if (s < 3600) return `hace ${Math.round(s / 60)} min`
  if (s < 86400) return `hace ${Math.round(s / 3600)} h`
  if (s < 2 * 86400) return 'ayer'
  return `el ${new Date(iso).toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit' })}`
}

/** El último latido (2026-11-13): cada pantalla monta su barra y antes cada cambio de pantalla latía de nuevo; si el
 *  lugar es el mismo y pasaron menos de 10 s, se reusa la lista sin pedirla. */
let ULTIMO_LATIDO: { clave: string; en: number; lista: Persona[] } | null = null

/** Latido de esta pestaña + lista del equipo. */
export function usePresencia(documentoId?: number, lugar?: LugarProyecto, activo = true): Persona[] {
  const clave = `${documentoId ?? ''}|${lugar?.proyecto_id ?? ''}|${lugar?.seccion ?? ''}`
  const [equipo, setEquipo] = useState<Persona[]>(() => ULTIMO_LATIDO?.lista ?? [])
  const latir = useCallback(() => {
    if (!activo || !localStorage.getItem('qillqa_token')) return
    api<Persona[]>('/api/presencia', {
      method: 'POST',
      body: JSON.stringify({
        // Lo que se tiene abierto en el espacio personal no se cuenta al equipo (2026-11-18).
        documento_id: enEspacioPersonal() ? null : documentoId ?? null,
        visible: !document.hidden,
        proyecto_id: lugar?.proyecto_id ?? null,
        seccion: lugar?.seccion ?? '',
      }),
    })
      .then((lista) => {
        ULTIMO_LATIDO = { clave, en: Date.now(), lista }
        setEquipo(lista)
        // El rol puede haber cambiado desde el último inicio de sesión (lo
        // cambia el administrador): la pantalla lo adopta sin volver a entrar.
        const yo = lista.find((p) => p.yo)
        if (yo && yo.rol && localStorage.getItem('qillqa_rol') !== yo.rol) {
          localStorage.setItem('qillqa_rol', yo.rol)
        }
      })
      .catch(() => {})
  }, [documentoId, lugar?.proyecto_id, lugar?.seccion, activo, clave])
  useEffect(() => {
    if (!ULTIMO_LATIDO || ULTIMO_LATIDO.clave !== clave || Date.now() - ULTIMO_LATIDO.en > 10_000) latir()
    // El ritmo según la red y si la pestaña se ve (ritmo.ts): con red lenta u oculta, menos latidos.
    const ritmo = cadaTanto(latir, () => intervaloPresencia(!document.hidden, redHolgadaAhora()))
    document.addEventListener('visibilitychange', ritmo.ahora)
    return () => {
      ritmo.detener()
      document.removeEventListener('visibilitychange', ritmo.ahora)
    }
  }, [latir])
  return equipo
}

function Punto({ estado, borde }: { estado: Persona['estado']; borde: string }) {
  const PALETA = usarPaleta()  // la de la página, o la oscura dentro de un Marco oscuro
  return (
    <Box
      component="span"
      sx={{
        width: 9,
        height: 9,
        borderRadius: '50%',
        bgcolor: PALETA[COLOR[estado]],
        border: `1.5px solid ${borde}`,
        display: 'block',
      }}
    />
  )
}

function Inicial({ p, tam = 26, borde: bordePedido }: { p: Persona; tam?: number; borde?: string }) {
  const PALETA = usarPaleta()
  const borde = bordePedido ?? PALETA.superficie
  // La foto de perfil, si la tiene (2026-10-12); si no, las iniciales.
  const foto = useFotoDe(p.id)
  return (
    <Badge
      overlap="circular"
      anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      badgeContent={p.estado === 'desconectado' ? null : <Punto estado={p.estado} borde={borde} />}
    >
      <Avatar
        src={foto ?? undefined}
        sx={{
          width: tam,
          height: tam,
          fontSize: pasoMasCercano(tam * 0.42),
          fontWeight: 600,
          bgcolor: PALETA.superficieMedia,
          color: p.estado === 'desconectado' ? PALETA.textoTenue : 'text.primary',
        }}
      >
        {iniciales(p.nombre)}
      </Avatar>
    </Badge>
  )
}

export default function EquipoEnLinea({
  documentoId,
  lugar,
  equipoExterno,
}: {
  documentoId?: number
  lugar?: LugarProyecto
  /** Si la página ya late (p. ej. el proyecto, que necesita la lista), se
   *  pasa aquí para no mandar dos latidos. */
  equipoExterno?: Persona[]
}) {
  const PALETA = usarPaleta()  // la de la página, o la oscura dentro de un Marco oscuro
  const propio = usePresencia(documentoId, lugar, !equipoExterno)
  const equipo = equipoExterno ?? propio
  const navegar = useNavigate()
  const [ancla, setAncla] = useState<HTMLElement | null>(null)
  const activos = equipo.filter((p) => p.estado !== 'desconectado' && !p.yo)
  const enLinea = equipo.filter((p) => p.estado === 'en_linea').length
  // El botón único del celular (src/actividad.ts): la cuenta y cómo abrir esta lista.
  useEffect(() => { publicarCuenta('equipo', enLinea) }, [enLinea])
  useEffect(() => { registrarApertura('equipo', (a) => setAncla(a)); return () => registrarApertura('equipo', null) }, [])
  const visibles = activos.slice(0, 4)

  // Aviso de llegadas: solo la cuenta administradora (avisoLlegadas.ts).
  const admin = esAdministrador()
  const [conAviso, setConAviso] = useState(avisoActivo)
  const [llegada, setLlegada] = useState('')
  useEffect(() => {
    if (!admin || equipo.length === 0) return
    const nuevos = llegadas(equipo)
    if (nuevos.length === 0 || !avisoActivo() || yaAnunciado(nuevos)) return
    const texto = textoLlegada(nuevos)
    campanilla()
    setLlegada(texto)
    notificarEscritorio(texto)
  }, [admin, equipo])

  return (
    <>
      <Tooltip title={`Equipo: ${enLinea} en línea. Clic para ver quién está trabajando.`}>
        <ButtonBase
          onClick={(e) => setAncla(e.currentTarget)}
          aria-label="Equipo en línea"
          sx={{ borderRadius: '10px', px: 1, height: { sm: 36 }, mr: 0.5, gap: 0.75, '&:hover': { bgcolor: 'action.hover' } }}
        >
          {visibles.length > 0 ? (
            <Box sx={{ display: 'flex', '& > *:not(:first-of-type)': { ml: -0.75 }, '& > *:nth-of-type(n+3)': { display: { xs: 'none', sm: 'flex' } } }}>
              {visibles.map((p) => (
                <Inicial key={p.id} p={p} tam={24} borde={PALETA.superficie} />
              ))}
            </Box>
          ) : null}
          {/* En el celular, solo los rostros o un icono con el número: el texto no cabe. */}
          {visibles.length === 0 && (
            <Badge badgeContent={enLinea} color="success" sx={{ display: { xs: 'inline-flex', sm: 'none' }, '& .MuiBadge-badge': { fontSize: 11, height: 16, minWidth: 16 } }}>
              <GroupsOutlinedIcon sx={{ fontSize: 22 }} />
            </Badge>
          )}
          {/* Sin rostros que mostrar (solo uno mismo), un punto verde dice lo que la palabra: hay alguien en línea. */}
          {visibles.length === 0 && enLinea > 0 && <Box component="span" aria-hidden sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: 'success.main', flexShrink: 0, display: { xs: 'none', sm: 'block' } }} />}
          <Typography component="span" sx={{ fontSize: 13, color: 'inherit', whiteSpace: 'nowrap', display: { xs: 'none', sm: 'inline' } }}>
            {activos.length > visibles.length ? `+${activos.length - visibles.length} · ` : ''}
            {enLinea} en línea
          </Typography>
        </ButtonBase>
      </Tooltip>
      <Popover
        open={ancla !== null}
        anchorEl={ancla}
        onClose={() => setAncla(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ paper: { sx: { width: 320, maxWidth: 'calc(100vw - 24px)', maxHeight: '70vh', py: 1 } } }}
      >
        <Typography variant="subtitle2" sx={{ px: 2, pb: 0.5 }}>
          Equipo de la entidad
        </Typography>
        {admin && (
          <Box sx={{ display: 'flex', alignItems: 'center', px: 2, pb: 0.5 }}>
            <Tooltip title="Solo en su cuenta: un tono suave cuando alguien entra a Qillqa. Nadie más lo oye ni lo ve.">
              <FormControlLabel
                sx={{ flex: 1, mr: 0, '& .MuiFormControlLabel-label': { fontSize: 13 } }}
                control={
                  <Switch
                    size="small"
                    checked={conAviso}
                    onChange={(e) => {
                      fijarAviso(e.target.checked)
                      setConAviso(e.target.checked)
                      if (e.target.checked) {
                        pedirPermisoEscritorio()
                        campanilla()
                      }
                    }}
                  />
                }
                label="Avisarme cuando alguien entre"
              />
            </Tooltip>
            <Button size="small" onClick={() => campanilla()} sx={{ minWidth: 0, fontSize: 12 }}>
              Probar
            </Button>
          </Box>
        )}
        {(['en_linea', 'ausente', 'desconectado'] as const).map((estado) => {
          const grupo = equipo.filter((p) => p.estado === estado)
          if (grupo.length === 0) return null
          return (
            <Box key={estado}>
              <Divider sx={{ my: 0.5 }} />
              <Typography variant="caption" sx={{ px: 2, color: PALETA[COLOR[estado]], fontWeight: 600 }}>
                {ETIQUETA[estado]} ({grupo.length})
              </Typography>
              {grupo.map((p) => (
                <Box key={p.id} sx={{ display: 'flex', alignItems: 'center', gap: 1.25, px: 2, py: 0.6 }}>
                  {/* La foto y el nombre abren la tarjeta de contacto (2026-10-12). */}
                  <Box onClick={() => { setAncla(null); abrirTarjeta(p.id) }} sx={{ display: 'flex', cursor: 'pointer' }}>
                    <Inicial p={p} />
                  </Box>
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Typography variant="body2" noWrap onClick={() => { setAncla(null); abrirTarjeta(p.id) }} sx={{ fontWeight: p.yo ? 600 : 400, cursor: 'pointer', '&:hover': { textDecoration: 'underline' } }}>
                      {p.nombre}
                      {p.oculto && <Box component="span" title="Apagó «mostrar mi estado»: los demás la ven desconectada" sx={{ ml: 0.75, fontSize: 11, color: 'text.secondary' }}>oculta</Box>}
                      {p.yo ? ' (usted)' : ''}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" noWrap component="div">
                      {estado === 'desconectado'
                        ? `Visto ${haceCuanto(p.ultima_actividad)}`
                        : p.proyecto
                          ? `En ${p.proyecto}${p.seccion_titulo ? ` · ${p.seccion_titulo}` : ''}`
                          : p.documento
                            ? 'En '
                            : p.cargo || 'En la bandeja'}
                      {estado !== 'desconectado' && p.documento && (
                        <Box
                          component="span"
                          onClick={() => {
                            setAncla(null)
                            if (p.documento_id) navegar(`/documentos/${p.documento_id}`)
                          }}
                          sx={{ color: 'primary.main', cursor: 'pointer', '&:hover': { textDecoration: 'underline' } }}
                        >
                          {p.documento}
                        </Box>
                      )}
                      {estado === 'ausente' && ` · ${haceCuanto(p.ultima_actividad)}`}
                    </Typography>
                  </Box>
                </Box>
              ))}
            </Box>
          )
        })}
      </Popover>
      {/* Fuera de la barra (2026-11-11): su backdrop-filter dejaba este aviso «abajo a la izquierda» de la BARRA, encima
          del título. Por un portal sale a la ventana; en el celular, sobre la barra inferior. */}
      <Portal>
        <Snackbar
          open={llegada !== ''}
          autoHideDuration={8000}
          onClose={() => setLlegada('')}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
          sx={{ bottom: { xs: 'calc(76px + env(safe-area-inset-bottom))', sm: 24 } }}
        >
          <Alert severity="info" variant="filled" onClose={() => setLlegada('')} sx={{ bgcolor: PALETA.texto }}>
            {llegada}
          </Alert>
        </Snackbar>
      </Portal>
    </>
  )
}
