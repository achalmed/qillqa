/**
 * LA TARJETA DE UNA PERSONA (2026-12-13, Edison, con paneles de ejemplo a la vista: «tarjetas de persona»). La otra forma
 * de ver los contactos, junto a la lista: retrato o inicial, nombre, cargo e institución (la misma línea que la fila, sin
 * lo que ya dice el encabezado de su grupo) y, abajo, el teléfono y el correo en una línea tenue.
 *
 * La tarjeta entera abre la ficha. Arriba a la derecha, tres acciones que no la abren: WhatsApp, copiar el teléfono y
 * copiar el correo; aparecen al pasar el cursor o al llegar con el teclado y están siempre a la vista donde no hay cursor
 * (el celular). El destacado es un anillo en la foto y el favorito, una estrella junto al nombre: sin barras ni fondos.
 * Mientras se selecciona (`marca` definida), la foto es el círculo de marcar, como en la lista.
 *
 * Con el mosaico (2026-12-13): radio 16, la tarjeta pasa a tinta al acercar el cursor (`aTinta`) y la elegida, con su ficha
 * al lado, se queda en tinta.
 */
import type { MouseEvent, ReactNode } from 'react'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import AlternateEmailIcon from '@mui/icons-material/AlternateEmail'
import CheckIcon from '@mui/icons-material/Check'
import ContentCopyOutlinedIcon from '@mui/icons-material/ContentCopyOutlined'
import StarIcon from '@mui/icons-material/Star'
import WhatsAppIcon from '@mui/icons-material/WhatsApp'
import { aTinta, entrada, levantar } from '@qillqa/tiqsi'
import { PALETA } from '../../paleta'
import type { Persona } from '../../directorio'
import AvatarContacto from './AvatarContacto'
import { enlaceWhatsapp, numeroDeLista } from './contactos'

function Accion({ titulo, alPulsar, href, children }: { titulo: string; alPulsar?: () => void; href?: string; children: ReactNode }) {
  const sx = { width: 28, height: 28, color: 'inherit', opacity: 0.72, '&:hover': { opacity: 1 }, '& svg': { fontSize: 16 } } as const
  return (
    <Tooltip title={titulo} disableInteractive>
      {href ? (
        <IconButton component="a" size="small" aria-label={titulo} href={href} target="_blank" rel="noopener noreferrer" onClick={(e: MouseEvent) => e.stopPropagation()} sx={sx}>{children}</IconButton>
      ) : (
        <IconButton size="small" aria-label={titulo} onClick={(e) => { e.stopPropagation(); alPulsar?.() }} sx={sx}>{children}</IconButton>
      )}
    </Tooltip>
  )
}

export default function TarjetaPersona({ p, linea, elegido, alElegir, alCopiar, orden = 0, marca }: {
  p: Persona
  /** Cargo e institución, ya sin lo que dice el encabezado del grupo (`lineaSecundaria`). */
  linea: string
  elegido: boolean
  alElegir: () => void
  alCopiar: (valor: string) => void
  /** El lugar de la tarjeta en su grupo: entran una tras otra. */
  orden?: number
  marca?: boolean
}) {
  const numero = numeroDeLista(p)
  const correo = p.email || p.email_alterno || ''
  const whatsapp = enlaceWhatsapp(p.celular || p.celular2 || '')
  const contacto = [numero, correo].filter(Boolean).join(' · ')
  const seleccionando = marca !== undefined
  const resaltada = seleccionando ? Boolean(marca) : elegido
  // La elegida (su ficha está al lado) va en tinta; mientras se marca, la tarjeta no cambia de color: manda el círculo.
  const enTinta = elegido && !seleccionando
  return (
    // La entrada va en la caja de fuera y el levantarse en la de dentro: una animación que termina deja fijo su último
    // cuadro (`transform: none`) y la tarjeta ya no se levantaría al pasar el cursor.
    <Box sx={{ minWidth: 0, display: 'flex', ...entrada(orden) }}>
      <Box sx={{
        position: 'relative', flex: 1, minWidth: 0, display: 'flex', borderRadius: '16px', bgcolor: 'background.paper', opacity: p.activo ? 1 : 0.6,
        border: '1px solid', borderColor: resaltada ? 'text.primary' : 'divider',
        ...(seleccionando
          ? { ...levantar, '&:hover': { transform: 'translateY(-2px)', boxShadow: PALETA.sombra, borderColor: resaltada ? 'text.primary' : PALETA.bordeFuerte } }
          : aTinta),
        ...(enTinta ? {
          bgcolor: 'text.primary', color: 'background.paper', borderColor: 'transparent',
          '& .ficha-nota': { color: 'inherit', opacity: 0.72 },
        } : {}),
      }}>
        <ButtonBase
          onClick={alElegir}
          aria-current={!seleccionando && elegido ? true : undefined}
          aria-pressed={seleccionando ? marca : undefined}
          aria-label={seleccionando ? `${marca ? 'Desmarcar' : 'Marcar'} a ${p.nombre}` : `Abrir la ficha de ${p.nombre}`}
          sx={{
            flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'stretch', justifyContent: 'flex-start', textAlign: 'left',
            gap: 0.5, p: 1.5, borderRadius: 'inherit', fontFamily: 'inherit', color: 'inherit',
            '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
          }}
        >
          <Box sx={{ mb: 0.75, lineHeight: 0 }}>
            {seleccionando ? (
              <Box sx={{
                width: 48, height: 48, borderRadius: '50%', display: 'grid', placeItems: 'center', transition: 'background-color 120ms',
                bgcolor: marca ? PALETA.guinda : 'background.paper', border: '2px solid', borderColor: marca ? PALETA.guinda : 'divider',
              }}>
                {marca && <CheckIcon sx={{ fontSize: 24, color: PALETA.sobrePrimario }} />}
              </Box>
            ) : (
              <Box sx={{ display: 'inline-block', borderRadius: '50%', lineHeight: 0, outline: p.destacado ? '1.5px solid currentColor' : 'none', outlineOffset: '2px' }}>
                <AvatarContacto id={p.id} nombre={p.nombre} foto={p.foto} usuarioId={p.usuario_id} tamano={48} />
              </Box>
            )}
          </Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minWidth: 0 }}>
            <Typography sx={{ minWidth: 0, fontSize: 16, fontWeight: 600, lineHeight: 1.3, color: 'inherit', overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflowWrap: 'anywhere' }}>
              {p.nombre}
            </Typography>
            {p.favorito && <StarIcon sx={{ fontSize: 16, color: PALETA.dorado, flexShrink: 0 }} aria-label="Favorito" />}
          </Box>
          {linea && (
            <Typography className="ficha-nota" sx={{ fontSize: 13, lineHeight: 1.35, color: 'text.secondary', overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflowWrap: 'anywhere' }}>
              {linea}
            </Typography>
          )}
          {/* Abajo siempre: en una misma hilera de tarjetas, los datos de contacto quedan a la misma altura. */}
          <Typography noWrap className="ficha-nota" sx={{ mt: 'auto', pt: 0.75, fontSize: 12, lineHeight: 1.35, color: contacto ? 'text.secondary' : 'text.disabled', fontVariantNumeric: 'tabular-nums' }}>
            {contacto || 'Sin teléfono ni correo'}{!p.activo ? ' · inactivo' : ''}
          </Typography>
        </ButtonBase>
        {!seleccionando && (whatsapp || numero || correo) && (
          <Box className="ficha-accesos" sx={{ position: 'absolute', top: 8, right: 8, display: 'flex' }}>
            {whatsapp && <Accion titulo="WhatsApp" href={whatsapp}><WhatsAppIcon /></Accion>}
            {numero && <Accion titulo={`Copiar ${numero}`} alPulsar={() => alCopiar(numero)}><ContentCopyOutlinedIcon /></Accion>}
            {correo && <Accion titulo={`Copiar ${correo}`} alPulsar={() => alCopiar(correo)}><AlternateEmailIcon /></Accion>}
          </Box>
        )}
      </Box>
    </Box>
  )
}
