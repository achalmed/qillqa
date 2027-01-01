/**
 * EL ORGANIGRAMA QUE SE PUEDE LEER (2026-12-24): tocar un órgano ya no cierra el organigrama para ir a su ficha; lo
 * elige y abre a su lado qué es, qué hace, con qué norma y con quién se relaciona. Los órganos con conocimiento
 * cargado llevan un punto. En el celular el panel sube desde abajo y deja ver el organigrama encima. La revisión del
 * organigrama ocupa el mismo lugar (2026-12-25): tocar una observación marca su órgano sin cerrarla.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import IconButton from '@mui/material/IconButton'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import CloseIcon from '@mui/icons-material/Close'
import { api } from '../../../api'
import { PanelOrganigrama } from '../../Organigrama'
import type { InstitucionDet } from '../../DetalleInstitucion'
import { recorrer, type OrganoApi, type Vista } from '../../organigrama/datos'
import Revision from '../../organigrama/Revision'
import { useOrganigrama } from '../../organigrama/usarOrganigrama'
import type { OtraEntidad } from '../../organigrama/vistas'
import RelacionConOtra from '../../organigrama/RelacionConOtra'
import SaberDeInstitucion from './SaberDeInstitucion'

type Cobertura = Record<string, Record<string, number>>

export default function OrganigramaConSaber({ raiz, todas, version: cargas = 0, abrirRevision = false, alCerrar, alFicha, alOrganigrama, alAvisar, etiquetaDe }: {
  raiz: InstitucionDet | null
  todas: InstitucionDet[]
  /** Cambia tras una carga: se vuelve a pedir la cobertura. */
  version?: number
  /** Se llegó desde «Revisión de organigramas»: abre con ella. */
  abrirRevision?: boolean
  alCerrar: () => void
  /** «Ficha completa»: cierra el organigrama y abre la ficha de siempre (contacto, autoridades, documentos). */
  alFicha: (id: number) => void
  /** El de otra entidad: una adscrita o una que quedó fuera de este. */
  alOrganigrama: (id: number) => void
  alAvisar?: (tipo: 'success' | 'error', texto: string) => void
  /** «Órgano de línea», «Organismo adscrito»… */
  etiquetaDe?: (i: InstitucionDet) => string
}) {
  const celular = useMediaQuery(useTheme().breakpoints.down('sm'))
  // Al costado, el panel deja al dibujo menos de la mitad de una ventana mediana: ahí también sube desde abajo.
  const conHoja = useMediaQuery(useTheme().breakpoints.down('md'))
  const [elegido, setElegido] = useState<number | null>(null)
  // En la interinstitucional la caja tocada es de otra entidad: lo que la une a esta va primero.
  const [otra, setOtra] = useState<OtraEntidad | null>(null)
  const [vista, setVista] = useState<Vista>('oficial')
  const [cobertura, setCobertura] = useState<Cobertura>({})
  const [revisando, setRevisando] = useState(false)
  const [anotando, setAnotando] = useState(false)
  const [pasos, setPasos] = useState(0)
  const version = cargas + pasos
  const raizId = raiz?.id ?? null

  useEffect(() => {
    setElegido(null)
    setOtra(null)
    setRevisando(abrirRevision)
  }, [raizId, abrirRevision])
  useEffect(() => {
    setCobertura({})
    if (raizId === null) return
    let vivo = true
    api<{ organos: Cobertura }>(`/api/directorio/conocimiento/instituciones/${raizId}/cobertura`).then((r) => { if (vivo) setCobertura(r.organos ?? {}) }).catch(() => {})
    return () => { vivo = false }
  }, [raizId, cargas])

  const conFicha = useMemo(() => new Set(Object.keys(cobertura).map(Number)), [cobertura])
  // Una entidad que está en dos franjas tiene una sola ficha, aunque cada caja lleve su propio id.
  const inst = elegido !== null ? todas.find((i) => i.id === (otra?.con_ficha ? otra.id : elegido)) ?? null : null
  // Con quién se une lo dice el organigrama, no la carpeta en la que está en el Directorio: un organismo adscrito se une a la
  // entidad aunque cuelgue de un despacho.
  const { datos } = useOrganigrama(raizId, version)
  const lugar = useMemo(() => new Map((datos ? recorrer(datos.cabezas) : []).map((x) => [x.o.id, x])), [datos])
  const { o, padre } = (elegido !== null ? lugar.get(elegido) : undefined) ?? { o: null, padre: null }
  const adscrito = !!datos?.adscritos.some((a) => a.id === elegido), fuera = datos?.fuera.find((f) => f.id === elegido)
  const hijos = o ? o.hijos.length : 0
  const suyo = !o && inst && (adscrito || !!fuera || !!otra) && todas.some((i) => i.parent_id === inst.id && i.activo)
  const union = (x: OrganoApi) => (x.vinculo === 'jerarquica' ? (padre ? `Depende de ${padre.siglas || padre.nombre}` : 'Encabeza el organigrama') : datos?.vinculos[x.vinculo] ?? '')
  const linea = !inst || !datos || otra ? (inst && etiquetaDe?.(inst)) || '' : o
    ? [etiquetaDe?.(inst) ?? '', union(o), hijos ? `${hijos} ${hijos === 1 ? 'órgano' : 'órganos'} debajo` : ''].filter(Boolean).join(' · ')
    : adscrito ? datos.vinculos.adscripcion : fuera ? datos.motivos[fuera.motivo] : etiquetaDe?.(inst) ?? ''

  // Con la revisión abierta, el órgano elegido solo se marca en el dibujo; mientras se anota, es de quien se anota.
  const alTocar = (id: number, de?: OtraEntidad) => {
    if (!anotando) setRevisando(false)
    setOtra(elegido === id && !revisando ? null : de ?? null)
    setElegido((v) => (v === id && !revisando ? null : id))
  }
  const cerrar = () => { setElegido(null); setOtra(null) }
  const alCambio = useCallback(() => setPasos((n) => n + 1), [])
  const marco = conHoja
    ? { position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '62%', zIndex: 5, bgcolor: 'background.paper', borderTop: '1px solid', borderColor: 'divider', borderRadius: '18px 18px 0 0', boxShadow: '0 -6px 24px rgba(0,0,0,.18)', display: 'flex', flexDirection: 'column' } as const
    : { width: { md: 380, lg: 440 }, flexShrink: 0, borderLeft: '1px solid', borderColor: 'divider', display: 'flex', flexDirection: 'column', minHeight: 0, bgcolor: 'background.paper' } as const

  return (
    <Dialog open={raiz !== null} onClose={alCerrar} maxWidth={false} fullWidth fullScreen={celular}
      PaperProps={{ sx: celular ? {} : { width: '96vw', maxWidth: '96vw', height: '92vh' } }}>
      <Box sx={{ display: 'flex', height: '100%', minHeight: 0, position: 'relative' }}>
        <Box sx={{ flex: 1, minWidth: 0, minHeight: 0 }}>
          <PanelOrganigrama raiz={raiz} version={version} alCerrar={alCerrar} alAbrir={alTocar} alCambiarVista={(v) => { setVista(v); setElegido(null); setOtra(null) }} elegido={elegido} conFicha={conFicha}
            revisando={revisando} alRevisar={() => { setElegido(null); setRevisando(!revisando) }} />
        </Box>
        {revisando && datos && (
          <Box role="complementary" aria-label="Revisión del organigrama" sx={marco}>
            <Box sx={{ px: 2, pt: 1.5, pb: 0.5, display: 'flex', alignItems: 'flex-start', gap: 1 }}>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography component="h3" sx={{ fontSize: 16, fontWeight: 700, lineHeight: 1.3 }}>{datos.estado_nombre}</Typography>
                {datos.entidad !== raizId && <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>La revisión es de toda la entidad: {todas.find((i) => i.id === datos.entidad)?.nombre}</Typography>}
              </Box>
              <IconButton onClick={() => { setRevisando(false); setElegido(null) }} aria-label="Cerrar la revisión" sx={{ mt: -0.5, mr: -0.5 }}><CloseIcon /></IconButton>
            </Box>
            <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto', px: 2, pb: 2 }}>
              <Revision key={datos.entidad} entidadId={datos.entidad} version={cargas} fuera={(id) => { const f = datos.fuera.find((x) => x.id === id); return f ? datos.motivos[f.motivo] : '' }} señalado={inst ? { id: inst.id, nombre: inst.nombre } : null} alSeñalar={setElegido} alCambio={alCambio} alAnotando={setAnotando} alAvisar={alAvisar} />
            </Box>
          </Box>
        )}
        {otra && !inst && !revisando && (
          <Box role="complementary" aria-label={`Qué la une a ${otra.nombre}`} sx={marco}>
            <Box sx={{ px: 2, pt: 1.5, pb: 1, display: 'flex', alignItems: 'flex-start', gap: 1 }}>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography component="h3" sx={{ fontSize: 16, fontWeight: 700, lineHeight: 1.3, overflowWrap: 'anywhere' }}>{otra.nombre}</Typography>
                <Typography sx={{ fontSize: 12, color: 'text.secondary', mt: 0.25 }}>{otra.con_ficha ? '' : 'La nombra la norma y no tiene ficha en el Directorio'}</Typography>
              </Box>
              <IconButton onClick={cerrar} aria-label="Cerrar el panel" sx={{ mt: -0.5, mr: -0.5 }}><CloseIcon /></IconButton>
            </Box>
            <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto', px: 2, pb: 2 }}><RelacionConOtra otra={otra} /></Box>
          </Box>
        )}
        {inst && !revisando && (
          <Box role="complementary" aria-label={`Lo que se sabe de ${inst.nombre}`}
            sx={marco}>
            <Box sx={{ px: 2, pt: 1.5, pb: 1, display: 'flex', alignItems: 'flex-start', gap: 1 }}>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography component="h3" sx={{ fontSize: 16, fontWeight: 700, lineHeight: 1.3, overflowWrap: 'anywhere' }}>
                  {inst.siglas && <Box component="span" sx={{ color: 'primary.main' }}>{inst.siglas} · </Box>}{inst.nombre}
                </Typography>
                <Typography sx={{ fontSize: 12, color: 'text.secondary', mt: 0.25 }}>
                  {vista === 'historica' && linea ? `Hoy: ${linea}` : linea}
                </Typography>
                {!otra && [...(o?.ademas ?? []).map((a) => `${a.vinculo === 'funcional' ? 'En lo técnico depende de' : 'También depende de'} ${a.nombre}${a.cita ? ` (${a.cita})` : ''}`),
                  o?.otra_norma ? `Lo organiza otra norma: ${o.otra_norma}` : '', o?.sin_sustento ? 'Por verificar: ningún documento cargado dice de quién depende' : '', o?.dudosa ? 'Su clase salió del nombre: falta confirmarla' : ''].filter(Boolean).map((x) => (
                  <Typography key={x} sx={{ fontSize: 12, color: 'text.secondary', mt: 0.25, overflowWrap: 'anywhere' }}>{x}</Typography>
                ))}
              </Box>
              <IconButton onClick={cerrar} aria-label="Cerrar el panel" sx={{ mt: -0.5, mr: -0.5 }}><CloseIcon /></IconButton>
            </Box>
            <Box sx={{ px: 2, pb: 1, display: 'flex', gap: 1 }}>
              <Button size="small" variant="outlined" onClick={() => alFicha(inst.id)}>Ficha completa</Button>
              {suyo && <Button size="small" variant="outlined" onClick={() => alOrganigrama(inst.id)}>Su organigrama</Button>}
            </Box>
            <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto', px: 2, pb: 2 }}>
              {otra && <RelacionConOtra otra={otra} />}
              <SaberDeInstitucion institucionId={inst.id} version={version} alNavegar={(id) => (todas.some((t) => t.id === id && t.activo) ? (setOtra(null), setElegido(id)) : alFicha(id))} alAvisar={alAvisar}
                vacio={<Typography variant="body2" color="text.secondary" sx={{ py: 1 }}>Todavía no se cargaron las funciones ni la base legal de este órgano. Su contacto y sus autoridades están en la ficha completa.</Typography>} />
            </Box>
          </Box>
        )}
      </Box>
    </Dialog>
  )
}
