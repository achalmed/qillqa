/**
 * QUÉ ESTÁ Y QUÉ FALTA DE UNA ENTIDAD: una línea con su anillo, que se abre en sus aspectos. Cada uno dice lo que
 * hay y, si no está listo, lleva a completarlo. El administrador puede dar uno por listo o decir que no corresponde (una
 * entidad sin TUPA); quitar la marca devuelve lo medido. Va en la ficha y, ya abierto, en el tablero.
 */
import { useState } from 'react'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import Collapse from '@mui/material/Collapse'
import IconButton from '@mui/material/IconButton'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import MoreHorizIcon from '@mui/icons-material/MoreHoriz'
import { api } from '../../../api'
import { pedirTexto } from '../../Dialogos'
import DosVias from '../DosVias'
import { DOCUMENTO_DE, NOMBRE_ESTADO, resumenDe, type Aspecto, type AvanceDeEntidad } from './avance'
import { Anillo, Punto } from './Marcas'

export interface AccionesDeAvance {
  /** Cargar desde un documento oficial (solo el administrador). */
  alCargar?: (documento: string) => void
  alAgregarPersona?: () => void
  alEditar?: () => void
  /** Lo mismo con ayuda de IA: copiar un prompt y pegar el resultado. */
  alCompletarConIa?: (que: 'funcionarios' | 'contacto') => void
  alCambio: () => void
  alAvisar?: (tipo: 'success' | 'error', texto: string) => void
}

export function ListaDeAspectos({ e, aspectos, alCargar, alAgregarPersona, alEditar, alCompletarConIa, alCambio, alAvisar }: { e: AvanceDeEntidad; aspectos: Aspecto[] } & AccionesDeAvance) {
  const esAdmin = localStorage.getItem('qillqa_rol') === 'administrador'
  const [menu, setMenu] = useState<{ ancla: HTMLElement; aspecto: Aspecto } | null>(null)
  const accionDe = (clave: string): { texto: string; hacer?: () => void; conIa?: () => void } | null => {
    if (clave === 'funcionarios') return { texto: 'Agregar', hacer: alAgregarPersona, conIa: alCompletarConIa && (() => alCompletarConIa('funcionarios')) }
    if (clave === 'contacto') return { texto: 'Completar', hacer: alEditar, conIa: alCompletarConIa && (() => alCompletarConIa('contacto')) }
    return esAdmin && alCargar ? { texto: 'Cargar', hacer: () => alCargar(DOCUMENTO_DE[clave]) } : null
  }
  const marcar = async (aspecto: Aspecto, estado: 'listo' | 'no_corresponde' | '') => {
    setMenu(null)
    let nota = ''
    if (estado) {
      const r = await pedirTexto(estado === 'listo' ? `${aspecto.nombre}: ¿por qué se da por listo?` : `${aspecto.nombre}: ¿por qué no corresponde?`, { inicial: e.aspectos[aspecto.clave].nota })
      if (r === null) return
      nota = r.slice(0, 300)
    }
    try {
      await api(`/api/directorio/conocimiento/instituciones/${e.id}/avance/${aspecto.clave}`, { method: 'PUT', body: JSON.stringify({ estado, nota }) })
      alCambio()
    } catch (x) {
      alAvisar?.('error', x instanceof Error ? x.message : 'No se pudo marcar.')
    }
  }
  return (
    <Box>
      {aspectos.map((a, k) => {
        const m = e.aspectos[a.clave]
        const accion = m.estado === 'listo' || m.estado === 'no_corresponde' ? null : accionDe(a.clave)
        return (
          <Box key={a.clave} sx={{ display: 'grid', gridTemplateColumns: { xs: '20px 1fr auto', sm: '20px 112px 1fr auto' }, columnGap: 1, alignItems: 'center', minHeight: 40, py: 0.5, borderTop: k ? '1px solid' : 'none', borderColor: 'divider' }}>
            <Punto estado={m.estado} tamano={18} />
            <Box sx={{ fontSize: 14 }} title={a.que}>{a.nombre}</Box>
            <Box sx={{ gridColumn: { xs: '2 / 3', sm: 'auto' }, gridRow: { xs: 2, sm: 'auto' }, fontSize: 13, color: 'text.secondary', overflowWrap: 'anywhere' }}>
              {m.a_mano ? `${NOMBRE_ESTADO[m.estado]}, marcado a mano${m.nota ? `: ${m.nota}` : ''}` : m.detalle}
            </Box>
            <Box sx={{ gridColumn: { xs: 3, sm: 'auto' }, gridRow: { xs: '1 / 3', sm: 'auto' }, display: 'flex', alignItems: 'center', justifyContent: 'flex-end' }}>
              {accion && <DosVias texto={accion.texto} rotulo={`${accion.texto}: ${a.nombre}`} alFormulario={accion.hacer} alIa={accion.conIa} />}
              {esAdmin && (m.a_mano || m.estado !== 'listo') && (
                <IconButton size="small" aria-label={`Marcar ${a.nombre} a mano`} onClick={(ev) => setMenu({ ancla: ev.currentTarget, aspecto: a })}><MoreHorizIcon fontSize="small" /></IconButton>
              )}
            </Box>
          </Box>
        )
      })}
      <Menu open={menu !== null} anchorEl={menu?.ancla} onClose={() => setMenu(null)}>
        {menu && e.aspectos[menu.aspecto.clave].estado !== 'listo' && <MenuItem onClick={() => void marcar(menu.aspecto, 'listo')}>Dar por listo</MenuItem>}
        {menu && e.aspectos[menu.aspecto.clave].estado !== 'no_corresponde' && <MenuItem onClick={() => void marcar(menu.aspecto, 'no_corresponde')}>No corresponde a esta entidad</MenuItem>}
        {menu && e.aspectos[menu.aspecto.clave].a_mano && <MenuItem onClick={() => void marcar(menu.aspecto, '')}>Quitar la marca</MenuItem>}
      </Menu>
    </Box>
  )
}

export default function AvanceDeFicha({ e, aspectos, ...acciones }: { e: AvanceDeEntidad; aspectos: Aspecto[] } & AccionesDeAvance) {
  const [abierto, setAbierto] = useState(false)
  const r = resumenDe(e, aspectos)
  return (
    <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: '16px', bgcolor: 'background.paper', mb: 1.5, overflow: 'hidden' }}>
      <ButtonBase onClick={() => setAbierto((v) => !v)} aria-expanded={abierto} aria-label={`Avance de la información: ${r.titulo}. ${r.resto}`}
        sx={{ width: '100%', display: 'flex', alignItems: 'center', gap: 1.5, textAlign: 'left', px: { xs: 1.5, sm: 2 }, py: 1.25, '&:hover': { bgcolor: 'action.hover' } }}>
        <Anillo e={e} aspectos={aspectos} tamano={34} />
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Box sx={{ fontSize: 14, fontWeight: 600 }}>{r.titulo}</Box>
          {r.resto && <Box sx={{ fontSize: 13, color: 'text.secondary', lineHeight: 1.4 }}>{r.resto}</Box>}
        </Box>
        <ExpandMoreIcon sx={{ color: 'text.secondary', transform: abierto ? 'rotate(180deg)' : 'none', transition: 'transform .18s' }} />
      </ButtonBase>
      <Collapse in={abierto} unmountOnExit>
        <Box sx={{ px: { xs: 1.5, sm: 2 }, pb: 1 }}><ListaDeAspectos e={e} aspectos={aspectos} {...acciones} /></Box>
      </Collapse>
    </Box>
  )
}
