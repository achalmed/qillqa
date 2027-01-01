/**
 * LOS CONTACTOS RELACIONADOS DEL DESTINATARIO (2026-10-31). Edison: «el botón "Ficha del destinatario" debería mostrar
 * también los contactos relacionados, de la misma organización (o de la institución si no tiene organización), y
 * permitir editar y actualizar sus datos de manera rápida».
 *
 * Bajo la ficha de la persona en la ventana del directorio sobre un documento (`Vistazo.tsx`): las demás personas
 * activas de su organización o, sin ella, de su institución. Cada una con su cargo, su celular y su correo con
 * «Copiar»; «Editar» abre el formulario del Directorio (`FormularioContacto`, el mismo de la página) y, si quien monta la
 * ventana lo permite, «Usar» la pone como destinatario o como copia del documento, por su institución o por su
 * organización (Qillqasqa, `cambiosAlUsar`).
 */
import { useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import IconButton from '@mui/material/IconButton'
import ListSubheader from '@mui/material/ListSubheader'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import { normal, type Institucion, type Persona } from '../../directorio'
import { telefonoLegible } from './contactos'
import { copiarTexto } from '../perfil/TarjetaContacto'
import { PALETA } from '../../paleta'

export type Por = 'institucion' | 'organizacion'
export type Como = 'destinatario' | 'copia'
/** Lo que vuelve a quien monta la ventana: la persona con el nombre de su institución, por dónde y cómo. */
export interface PersonaUso {
  id: number
  nombre: string
  tratamiento: string
  cargo: string
  institucion_nombre: string
  organizacion: string
  organizacion_cargo: string
}
export type AlUsar = (p: PersonaUso, por: Por, como: Como) => void

/** Las demás personas activas de su organización o, sin ella, de su institución, por nombre; y cómo se llama el grupo. */
export function relacionados(p: Persona, personas: readonly Persona[], porId: ReadonlyMap<number, Institucion>):
  { titulo: string; porOrganizacion: boolean; lista: Persona[] } {
  const org = normal(p.organizacion ?? '')
  const otros = personas.filter((x) => x.activo && x.id !== p.id)
  const orden = (a: Persona, b: Persona) => a.nombre.localeCompare(b.nombre, 'es')
  if (org) {
    return { titulo: p.organizacion_siglas || p.organizacion || '', porOrganizacion: true,
             lista: otros.filter((x) => normal(x.organizacion ?? '') === org).sort(orden) }
  }
  const inst = p.institucion_id ? porId.get(p.institucion_id) : undefined
  return { titulo: inst ? inst.siglas || inst.nombre : '', porOrganizacion: false,
           lista: inst ? otros.filter((x) => x.institucion_id === inst.id).sort(orden) : [] }
}

/** Un teléfono o un correo que se copia al tocarlo (Edison 2026-12-24: «basta con hacer clic en el número o correo»). */
function Copiable({ valor, copia }: { valor: string; copia: string }) {
  const [copiado, setCopiado] = useState(false)
  return (
    <Tooltip title={copiado ? 'Copiado' : 'Copiar'}>
      <ButtonBase
        onClick={() => void copiarTexto(copia).then(() => { setCopiado(true); window.setTimeout(() => setCopiado(false), 1600) }).catch(() => {})}
        sx={{ minHeight: { xs: 44, sm: 28 }, minWidth: 0, px: 0.75, mx: -0.75, borderRadius: 1, fontFamily: 'inherit', fontSize: 14, textAlign: 'left',
          overflowWrap: 'anywhere', color: copiado ? PALETA.exito : 'text.primary', '&:hover': { bgcolor: 'action.hover' } }}>
        {copiado ? 'Copiado' : valor}
      </ButtonBase>
    </Tooltip>
  )
}

export default function Relacionados({ persona, personas, porId, alVer, alEditar, alUsar, alAvisar }: {
  persona: Persona
  personas: readonly Persona[]
  porId: ReadonlyMap<number, Institucion>
  alVer: (p: Persona) => void
  alEditar: (p: Persona) => void
  alUsar?: AlUsar
  alAvisar: (tipo: 'success' | 'error', texto: string) => void
}) {
  const [menu, setMenu] = useState<{ ancla: HTMLElement; p: Persona } | null>(null)
  const { titulo, porOrganizacion, lista } = relacionados(persona, personas, porId)
  if (!titulo) return null

  const uso = (p: Persona): PersonaUso => ({
    id: p.id, nombre: p.nombre, tratamiento: p.tratamiento ?? '', cargo: p.cargo ?? '',
    institucion_nombre: p.institucion_id ? porId.get(p.institucion_id)?.nombre ?? '' : '',
    organizacion: p.organizacion ?? '', organizacion_cargo: p.organizacion_cargo ?? '',
  })
  // Las vías de la persona del menú: por su institución, por su organización (las que tenga; sin ninguna, la primera).
  const vias = (p: PersonaUso): { por: Por; entidad: string }[] => {
    const v = [
      { por: 'institucion' as const, entidad: p.institucion_nombre },
      { por: 'organizacion' as const, entidad: p.organizacion },
    ].filter((x) => x.entidad)
    return v.length ? v : [{ por: 'institucion', entidad: '' }]
  }
  const usar = (p: PersonaUso, por: Por, como: Como) => {
    setMenu(null)
    alUsar?.(p, por, como)
    alAvisar('success', como === 'destinatario' ? `«${p.nombre}» es ahora el destinatario.` : `«${p.nombre}» va con copia.`)
  }

  return (
    <Box sx={{ mt: 1, mb: 3, maxWidth: 680, mx: 'auto', px: { xs: 2, sm: 2.5 } }}>
      <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 0.5 }}>
        {porOrganizacion ? 'De la misma organización' : 'De la misma institución'} · {titulo} · {lista.length}
      </Typography>
      {lista.length === 0 ? (
        <Typography variant="body2" color="text.secondary">No hay más contactos de {titulo} en el directorio.</Typography>
      ) : (
        <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', border: '1px solid', borderColor: 'divider', borderRadius: 3, bgcolor: 'background.paper', overflow: 'hidden' }}>
          {lista.map((p, i) => {
            const cargo = (porOrganizacion ? p.organizacion_cargo || p.cargo : p.cargo || p.organizacion_cargo) ?? ''
            const correo = p.email || p.email_alterno
            return (
              <Box key={p.id} sx={{ px: 1.75, py: 1, borderTop: i ? '1px solid' : 'none', borderColor: 'divider' }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minWidth: 0 }}>
                  <ButtonBase onClick={() => alVer(p)} sx={{ flex: 1, minWidth: 0, justifyContent: 'flex-start', textAlign: 'left', fontFamily: 'inherit', borderRadius: 1 }}>
                    <Box sx={{ minWidth: 0 }}>
                      <Typography sx={{ fontSize: 14, fontWeight: 600, overflowWrap: 'anywhere' }}>{p.nombre}</Typography>
                      {cargo && <Typography variant="caption" color="text.secondary" component="div">{cargo}</Typography>}
                    </Box>
                  </ButtonBase>
                  <Tooltip title="Editar sus datos">
                    <IconButton size="small" onClick={() => alEditar(p)} aria-label={`Editar a ${p.nombre}`}><EditOutlinedIcon fontSize="small" /></IconButton>
                  </Tooltip>
                  {alUsar && (
                    <Button size="small" variant="outlined" onClick={(e) => setMenu({ ancla: e.currentTarget, p })} sx={{ flexShrink: 0 }}>Usar</Button>
                  )}
                </Box>
                {(p.celular || correo) && (
                  <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 2.5, mt: 0.25 }}>
                    {p.celular && <Copiable valor={telefonoLegible(p.celular)} copia={p.celular} />}
                    {correo && <Copiable valor={correo} copia={correo} />}
                  </Box>
                )}
              </Box>
            )
          })}
        </Box>
      )}
      <Menu anchorEl={menu?.ancla} open={menu !== null} onClose={() => setMenu(null)}>
        {menu && (['destinatario', 'copia'] as const).flatMap((como) => [
          <ListSubheader key={`t-${como}`} sx={{ lineHeight: '30px' }}>{como === 'destinatario' ? 'Como destinatario' : 'Con copia'}</ListSubheader>,
          ...vias(uso(menu.p)).map((v) => (
            <MenuItem key={`${como}-${v.por}`} onClick={() => usar(uso(menu.p), v.por, como)} sx={{ fontSize: 14, whiteSpace: 'normal', maxWidth: 360 }}>
              {v.entidad ? `Por ${v.entidad}` : 'Sin entidad'}
            </MenuItem>
          )),
        ])}
      </Menu>
    </Box>
  )
}
