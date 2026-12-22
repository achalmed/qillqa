/**
 * LA FICHA DE UN CONTACTO (2026-10-13), como la de Google Contacts: arriba la foto, el nombre, el
 * cargo y la institución (enlace a su ficha, con su organigrama); debajo las acciones grandes
 * —Llamar, WhatsApp, Correo y Mensaje (si tiene cuenta en el chat)— y una fila por dato con
 * «Copiar». La estrella marca el favorito de quien mira; «Editar» abre el formulario.
 *
 * Debajo, su HISTORIAL DE TRATO (2026-12-13, HistorialDeTrato.tsx): en una sola línea de tiempo, sus visitas a la entidad
 * (2026-10-22), lo que se le envió, como destinatario o con copia, y lo recibido de él (2026-11-14), con las cifras de cada
 * cosa arriba. La cabecera (2026-12-13): el retrato grande y una fila de acciones redondas de un toque, la primera rellena.
 *
 * Quien tiene cuenta en Qillqa: su nombre, cargo, correo y celular se cambian en Mi perfil o en
 * Administración (docs/arquitectura.md §27); la ficha lo dice y el resto se edita aquí.
 */
import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Chip from '@mui/material/Chip'
import IconButton from '@mui/material/IconButton'
import Link from '@mui/material/Link'
import ListItemIcon from '@mui/material/ListItemIcon'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import CheckIcon from '@mui/icons-material/Check'
import CloseIcon from '@mui/icons-material/Close'
import ContentCopyOutlinedIcon from '@mui/icons-material/ContentCopyOutlined'
import CallOutlinedIcon from '@mui/icons-material/CallOutlined'
import ChatOutlinedIcon from '@mui/icons-material/ChatOutlined'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined'
import MailOutlineIcon from '@mui/icons-material/MailOutline'
import MoreVertIcon from '@mui/icons-material/MoreVert'
import StarIcon from '@mui/icons-material/Star'
import StarBorderIcon from '@mui/icons-material/StarBorder'
import BookmarkIcon from '@mui/icons-material/Bookmark'
import BookmarkBorderIcon from '@mui/icons-material/BookmarkBorder'
import WhatsAppIcon from '@mui/icons-material/WhatsApp'
import { api, descargarArchivo } from '../../api'
import { PALETA } from '../../paleta'
import { tratamientoLegible, type Institucion, type Persona } from '../../directorio'
import { idDelToken } from '@qillqa/rimay/publico'
import { FilaDato } from '../perfil/TarjetaContacto'
import { BotonCrearTarea } from '@qillqa/minka/publico'
import AvatarContacto from './AvatarContacto'
import { PastillaEtiqueta } from './Visitas'
import HistorialDeTrato from './HistorialDeTrato'
import HistorialDeCambios from './HistorialDeCambios'
import DialogoRelevo from './Relevo'
import SwapHorizIcon from '@mui/icons-material/SwapHoriz'
import { copiarTexto } from '../../copiar'
import { entrada } from '@qillqa/tiqsi'
import NotasAdhesivas from '@qillqa/tiqsi/adhesivas'
import HowToRegOutlinedIcon from '@mui/icons-material/HowToRegOutlined'
import { enlaceLlamada, enlaceWhatsapp, telefonoLegible } from './contactos'
import { moduloActivo } from '../../modulos'

/** Una acción de un toque: un círculo con su icono y, debajo, su nombre. La `principal` va rellena (una sola por ficha). */
function Accion({ texto, icono, href, alPulsar, principal }: { texto: string; icono: ReactNode; href?: string; alPulsar?: () => void; principal?: boolean }) {
  const externo = href?.startsWith('http')
  const destino = href ? { component: 'a' as const, href, target: externo ? '_blank' : undefined, rel: externo ? 'noopener noreferrer' : undefined } : { onClick: alPulsar }
  return (
    <ButtonBase
      {...destino}
      focusRipple
      sx={{
        flexDirection: 'column', gap: 0.5, width: 68, flexShrink: 0, py: 0.5, borderRadius: 2, fontFamily: 'inherit', color: 'text.primary',
        '& .accion-circulo': {
          width: 48, height: 48, borderRadius: '50%', display: 'grid', placeItems: 'center', border: '1px solid',
          borderColor: principal ? 'primary.main' : 'divider', bgcolor: principal ? 'primary.main' : 'background.paper', color: principal ? 'primary.contrastText' : 'text.primary',
          transition: 'transform 180ms, box-shadow 180ms, border-color 180ms', '& svg': { fontSize: 20 },
        },
        '&:hover .accion-circulo': { transform: 'translateY(-2px)', boxShadow: PALETA.sombra, borderColor: principal ? 'primary.main' : PALETA.bordeFuerte },
        '&:active .accion-circulo': { transform: 'none' },
        '&:focus-visible .accion-circulo': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
        '@media (prefers-reduced-motion: reduce)': { '& .accion-circulo': { transition: 'none' }, '&:hover .accion-circulo': { transform: 'none' } },
      }}
    >
      <Box component="span" className="accion-circulo">{icono}</Box>
      <Box component="span" sx={{ maxWidth: '100%', fontSize: 12, lineHeight: 1.2, color: 'text.secondary', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{texto}</Box>
    </ButtonBase>
  )
}

export default function FichaContacto({
  p,
  inst,
  esAdmin,
  alEditar,
  alFavorito, alDestacar,
  alVerInstitucion,
  alDesactivar,
  alRelevar,
  alEtiqueta,
  alCerrar,
  cerrarConEquis,
  alAvisar,
  alVisita,
  versionVisitas = 0,
}: {
  p: Persona
  inst?: Institucion
  esAdmin: boolean
  alEditar: () => void
  alFavorito: (favorito: boolean) => void
  /** El destacado (2026-10-27): resalta dentro de su grupo sin subir a Favoritos. */
  alDestacar: (destacado: boolean) => void
  alVerInstitucion: (id: number) => void
  alDesactivar: () => void
  /** Tras un relevo de personal: la ficha de quien entró (2026-12-13). */
  alRelevar?: (nueva: Persona) => void
  /** Tocar una etiqueta filtra la lista por ella. */
  alEtiqueta?: (etiqueta: string) => void
  /** En el celular, la flecha de volver; en escritorio, sin ella (la ficha va al lado). */
  alCerrar?: () => void
  /** Con la ficha al lado de las tarjetas, cerrar es una equis y no la flecha de volver. */
  cerrarConEquis?: boolean
  alAvisar: (tipo: 'success' | 'error', texto: string) => void
  /** «Registrar visita» (2026-10-22): abre la ventanita de la visita. */
  alVisita?: () => void
  /** Cambia tras registrar una visita: la lista de visitas se vuelve a leer. */
  versionVisitas?: number
}) {
  const navegar = useNavigate()
  const [menu, setMenu] = useState<HTMLElement | null>(null)
  const [relevo, setRelevo] = useState(false)
  const [copiado, setCopiado] = useState(false)
  const yo = idDelToken(localStorage.getItem('qillqa_token'))
  const invitado = localStorage.getItem('qillqa_rol') === 'invitado'
  const celular = p.celular || ''
  const correo = p.email || p.email_alterno
  const whatsapp = enlaceWhatsapp(celular)
  const puedeChatear = Boolean(p.usuario_id && p.usuario_id !== yo && !invitado && p.activo && moduloActivo('chat'))

  const enviarMensaje = async () => {
    try {
      const c = await api<{ id: number }>(`/api/chat/directo/${p.usuario_id}`, { method: 'POST' })
      navegar(`/chat?canal=${c.id}`)
    } catch {
      navegar(`/chat?directo=${p.usuario_id}`)
    }
  }
  const exportar = async () => {
    setMenu(null)
    try {
      await descargarArchivo(`/api/directorio/contactos/exportar?ids=${p.id}`, `${p.nombre.replace(/[^\p{L}\p{N} ]/gu, '').trim() || 'contacto'}.vcf`)
    } catch (e) {
      alAvisar('error', e instanceof Error ? e.message : 'No se pudo exportar.')
    }
  }

  // Lo que se copia de un toque: el celular, o el correo si no hay número.
  const paraCopiar = celular || p.celular2 || p.telefono || correo || ''
  const copiar = () => {
    void copiarTexto(paraCopiar).then(() => { setCopiado(true); window.setTimeout(() => setCopiado(false), 1600) }).catch(() => alAvisar('error', 'No se pudo copiar.'))
  }
  // La primera que la persona tenga es la principal (rellena); las demás, delineadas.
  const acciones = [
    celular && { k: 'l', texto: 'Llamar', icono: <CallOutlinedIcon />, href: enlaceLlamada(celular) },
    whatsapp && { k: 'w', texto: 'WhatsApp', icono: <WhatsAppIcon />, href: whatsapp },
    correo && { k: 'c', texto: 'Correo', icono: <MailOutlineIcon />, href: `mailto:${correo}` },
    puedeChatear && { k: 'm', texto: 'Mensaje', icono: <ChatOutlinedIcon />, alPulsar: () => void enviarMensaje() },
    paraCopiar && { k: 'p', texto: copiado ? 'Copiado' : 'Copiar', icono: copiado ? <CheckIcon /> : <ContentCopyOutlinedIcon />, alPulsar: copiar },
  ].filter(Boolean) as { k: string; texto: string; icono: ReactNode; href?: string; alPulsar?: () => void }[]

  const filas: { etiqueta: string; valor: string; copia?: string }[] = [
    celular && { etiqueta: 'Celular', valor: telefonoLegible(celular), copia: celular },
    p.celular2 && { etiqueta: 'Otro celular', valor: telefonoLegible(p.celular2), copia: p.celular2 },
    p.telefono && { etiqueta: 'Teléfono', valor: telefonoLegible(p.telefono) + (p.anexo ? ` · anexo ${p.anexo}` : ''), copia: p.telefono },
    !p.telefono && p.anexo && { etiqueta: 'Anexo', valor: p.anexo },
    p.email && { etiqueta: 'Correo', valor: p.email },
    p.email_alterno && { etiqueta: 'Correo alterno', valor: p.email_alterno },
    p.organizacion && { etiqueta: 'Organización', valor: p.organizacion },
    p.organizacion_siglas && { etiqueta: 'Siglas de la organización', valor: p.organizacion_siglas },
    p.organizacion_cargo && { etiqueta: 'Cargo en la organización', valor: p.organizacion_cargo },
    p.formacion && { etiqueta: 'Carrera o formación', valor: p.formacion },
    p.dni && { etiqueta: 'DNI', valor: p.dni, copia: p.dni },
    p.lugar && { etiqueta: 'Lugar', valor: p.lugar },
    p.area && { etiqueta: 'Área', valor: p.area },
    p.oficina && { etiqueta: 'Oficina o sede', valor: p.oficina },
  ].filter(Boolean) as { etiqueta: string; valor: string; copia?: string }[]

  return (
    // `width: 100%` y `minWidth: 0` (2026-11-13): el panel del celular pone a sus hijos en fila, y la fila de acciones no bajaba
    // de 461 px; la ficha medía 477 en una pantalla de 375 y se salía por la derecha (Edison: «no se ajusta a la ventana»).
    <Box sx={{ px: { xs: 2, sm: 2.5 }, pb: 3, pt: 1, maxWidth: 680, width: '100%', minWidth: 0, boxSizing: 'border-box', mx: 'auto' }}>
      {/* Barra de la ficha: volver (celular), favorito, editar y «⋮». */}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mx: -1 }}>
        {alCerrar && (
          <IconButton onClick={alCerrar} aria-label={cerrarConEquis ? 'Cerrar la ficha' : 'Volver a la lista'}>{cerrarConEquis ? <CloseIcon /> : <ArrowBackIcon />}</IconButton>
        )}
        <Box sx={{ flex: 1 }} />
        <Tooltip title={p.favorito ? 'Quitar de favoritos' : 'Agregar a favoritos'}>
          <IconButton onClick={() => alFavorito(!p.favorito)} aria-label={p.favorito ? 'Quitar de favoritos' : 'Agregar a favoritos'} aria-pressed={Boolean(p.favorito)}>
            {p.favorito ? <StarIcon sx={{ color: PALETA.dorado }} /> : <StarBorderIcon />}
          </IconButton>
        </Tooltip>
        <Tooltip title={p.destacado ? 'Quitar el destacado' : 'Destacar en su grupo'}>
          <IconButton onClick={() => alDestacar(!p.destacado)} aria-label={p.destacado ? 'Quitar el destacado' : 'Destacar en su grupo'} aria-pressed={Boolean(p.destacado)}>
            {p.destacado ? <BookmarkIcon sx={{ color: PALETA.guinda }} /> : <BookmarkBorderIcon />}
          </IconButton>
        </Tooltip>
        {!invitado && (
          <Button startIcon={<EditOutlinedIcon />} onClick={alEditar} sx={{ textTransform: 'none' }}>Editar</Button>
        )}
        <IconButton onClick={(e) => setMenu(e.currentTarget)} aria-label="Más acciones del contacto"><MoreVertIcon /></IconButton>
        <Menu anchorEl={menu} open={Boolean(menu)} onClose={() => setMenu(null)}>
          {!invitado && (
            <MenuItem onClick={() => void exportar()}>
              <ListItemIcon><FileDownloadOutlinedIcon fontSize="small" /></ListItemIcon>
              Exportar (.vcf)
            </MenuItem>
          )}
          {!invitado && p.activo && alRelevar && (
            <MenuItem onClick={() => { setMenu(null); setRelevo(true) }}>
              <ListItemIcon><SwapHorizIcon fontSize="small" /></ListItemIcon>
              Relevo: entra otra persona
            </MenuItem>
          )}
          {esAdmin && p.activo && (
            <MenuItem onClick={() => { setMenu(null); alDesactivar() }} sx={{ color: 'error.main' }}>
              <ListItemIcon sx={{ color: 'inherit' }}><DeleteOutlineIcon fontSize="small" /></ListItemIcon>
              Desactivar
            </MenuItem>
          )}
        </Menu>
        {alRelevar && <DialogoRelevo p={p} inst={inst} abierto={relevo} alCerrar={() => setRelevo(false)} alRelevar={(n) => { setRelevo(false); alRelevar(n) }} />}
      </Box>

      {/* `key`: al pasar de una ficha a otra, la cabecera vuelve a entrar. */}
      <Box key={p.id} sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 0.25, mt: 0.5, ...entrada(0) }}>
        {/* El destacado, como en la lista: un anillo de tinta alrededor del retrato. */}
        <Box sx={{ borderRadius: '50%', lineHeight: 0, mb: 1.5, boxShadow: p.destacado ? `0 0 0 3px ${PALETA.superficie}, 0 0 0 5px ${PALETA.guinda}` : 'none' }}>
          <AvatarContacto id={p.id} nombre={p.nombre} foto={p.foto} usuarioId={p.usuario_id} tamano={120} sx={{ fontSize: 48 }} />
        </Box>
        <Typography component="h2" sx={{ fontSize: 24, fontWeight: 600, lineHeight: 1.25, letterSpacing: '-0.01em', overflowWrap: 'anywhere' }}>
          {p.nombre}
        </Typography>
        {/* Los dos cargos (2026-10-27): el de la organización con su sigla, y el de la institución sobre su enlace. */}
        {p.organizacion_cargo && (
          <Typography sx={{ fontSize: 14, color: 'text.secondary', lineHeight: 1.35 }}>
            {p.organizacion_cargo}{(p.organizacion_siglas || p.organizacion) ? ` · ${p.organizacion_siglas || p.organizacion}` : ''}
          </Typography>
        )}
        {(p.cargo || (!p.organizacion_cargo && p.tratamiento)) && (
          <Typography sx={{ fontSize: 14, color: 'text.secondary', lineHeight: 1.35 }}>
            {p.cargo || tratamientoLegible(p.tratamiento)}
          </Typography>
        )}
        {inst && (
          <Link component="button" onClick={() => alVerInstitucion(inst.id)} sx={{ fontSize: 14, lineHeight: 1.35, overflowWrap: 'anywhere' }}>
            {inst.nombre}
          </Link>
        )}
        {inst?.siglas && <Typography variant="caption" color="text.secondary" component="p">Siglas: {inst.siglas}</Typography>}
        {!p.activo && <Chip size="small" label="Inactivo: no se sugiere al redactar" sx={{ mt: 0.75 }} />}
        {!invitado && <HistorialDeCambios personaId={p.id} creado={p.creado_en} actualizado={p.actualizado_en} />}
      </Box>

      {acciones.length > 0 && (
        <Box key={`a${p.id}`} sx={{ display: 'flex', gap: { xs: 0.25, sm: 1 }, mt: 2, justifyContent: 'center', ...entrada(1) }}>
          {acciones.map((a, i) => <Accion key={a.k} texto={a.texto} icono={a.icono} href={a.href} alPulsar={a.alPulsar} principal={i === 0} />)}
        </Box>
      )}

      {filas.length > 0 ? (
        <Box sx={{ mt: 2.25, border: '1px solid', borderColor: 'divider', borderRadius: 3, bgcolor: 'background.paper' }}>
          {filas.map((f) => <FilaDato key={f.etiqueta} etiqueta={f.etiqueta} valor={f.valor} copia={f.copia} />)}
        </Box>
      ) : (
        <Box sx={{ mt: 2.25, p: 2, border: '1px dashed', borderColor: 'divider', borderRadius: 3, textAlign: 'center' }}>
          <Typography variant="body2" color="text.secondary">Sin celular ni correo todavía.</Typography>
          {!invitado && <Button size="small" onClick={alEditar} sx={{ mt: 0.5 }}>Agregar</Button>}
        </Box>
      )}

      {(p.etiquetas?.length ?? 0) > 0 && (
        <Box sx={{ mt: 2 }}>
          <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 0.5 }}>Etiquetas</Typography>
          <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap' }}>
            {p.etiquetas!.map((e) => <PastillaEtiqueta key={e} nombre={e} alPulsar={alEtiqueta ? () => alEtiqueta(e) : undefined} />)}
          </Box>
        </Box>
      )}

      {/* Las notas adhesivas de la ficha (2026-12-13): apuntes de cada quien o compartidos, sin tocar los datos del contacto. */}
      <NotasAdhesivas entidad={`persona:${p.id}`} rotulo={p.nombre} sx={{ mt: 2 }} />

      <HistorialDeTrato personaId={p.id} version={versionVisitas} conDocumentos={!invitado} alAvisar={alAvisar} />

      {p.notas && (
        <Box sx={{ mt: 2 }}>
          <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 0.25 }}>Notas</Typography>
          <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{p.notas}</Typography>
        </Box>
      )}

      {p.usuario_id && (
        <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 2 }}>
          Tiene cuenta en Qillqa: su nombre, cargo, correo y celular se cambian en Mi perfil o en Administración.
        </Typography>
      )}

      {p.activo && !invitado && (
        <Box sx={{ mt: 2, display: 'flex', justifyContent: 'center' }}>
          {alVisita && <Button variant="outlined" startIcon={<HowToRegOutlinedIcon />} onClick={alVisita} sx={{ mr: 1, textTransform: 'none' }}>Registrar visita</Button>}
          <BotonCrearTarea vinculo={`persona:${p.id}`} texto={p.nombre} />
        </Box>
      )}
    </Box>
  )
}
