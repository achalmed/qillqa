/**
 * La lista de «Autoridades y funcionarios» de una institución, por jerarquía (2026-12-22; la lógica, en autoridades.ts):
 * grupos que se abren y cierran (Alta Dirección, direcciones, coordinación parlamentaria…), subgrupos por área cuando son
 * muchos, y cada secretaría sangrada bajo su jefe. Cada fila pone a la izquierda quién es y a la derecha cómo ubicarlo,
 * en columna; en angosto, uno debajo del otro. Con muchas personas, un buscador propio (la misma búsqueda de Contactos).
 */
import { useDeferredValue, useMemo, useState, type ReactNode } from 'react'
import Avatar from '@mui/material/Avatar'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import IconButton from '@mui/material/IconButton'
import InputAdornment from '@mui/material/InputAdornment'
import Link from '@mui/material/Link'
import TextField from '@mui/material/TextField'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import CloseIcon from '@mui/icons-material/Close'
import EditIcon from '@mui/icons-material/Edit'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import LocalPhoneOutlinedIcon from '@mui/icons-material/LocalPhoneOutlined'
import MailOutlineIcon from '@mui/icons-material/MailOutline'
import PhoneIphoneIcon from '@mui/icons-material/PhoneIphone'
import SearchIcon from '@mui/icons-material/Search'
import SubdirectoryArrowRightIcon from '@mui/icons-material/SubdirectoryArrowRight'
import { iniciales, tratamientoLegible, type Persona } from '../../directorio'
import { PALETA } from '../../paleta'
import { gruposDeAutoridades, jefeDe, type Puesto } from './autoridades'
import { UMBRAL_ABIERTO, claveCierre, filtrar } from './contactos'

/** Desde cuántas personas se ofrece el buscador, y cuántos puestos pinta un subgrupo antes de «Mostrar más». */
const CON_BUSCADOR = 9
const POR_TANDA = 60

// En tinta tenue: decenas de enlaces de color competían con los nombres (2026-12-24). El color llega al pasar el cursor.
const ENLACE = { display: 'inline-flex', alignItems: 'center', gap: 0.5, minWidth: 0, overflowWrap: 'anywhere', color: 'text.secondary', textDecoration: 'none',
  '&:hover, &:focus-visible': { color: 'text.primary', textDecoration: 'underline' }, '& svg': { fontSize: 14, flexShrink: 0, color: 'text.disabled' } } as const
const tel = (n: string) => `tel:${n.replace(/\s/g, '')}`

function Fila({ p, asiste = false, enArea = false, alVer, alEditar }: { p: Persona; asiste?: boolean; enArea?: boolean; alVer?: (p: Persona) => void; alEditar?: (p: Persona) => void }) {
  const correo = p.email || p.email_alterno
  // Bajo su jefe, «Secretaría de: Ministro…» ya lo dice la sangría; en un subgrupo, el área ya la dice su título.
  const linea = [p.cargo, enArea || (asiste && jefeDe(p)) ? '' : p.area, p.oficina].filter(Boolean).join(' · ')
  return (
    <Box sx={{ display: 'flex', gap: 1.25, alignItems: 'flex-start', py: asiste ? 0.5 : 0.875, px: 1, ml: asiste ? 2 : 0, borderRadius: '12px', opacity: p.activo ? 1 : 0.5,
      contentVisibility: 'auto', containIntrinsicSize: 'auto 56px', '&:hover': { bgcolor: 'action.hover' } }}>
      {asiste
        ? <SubdirectoryArrowRightIcon aria-hidden sx={{ fontSize: 18, color: 'text.disabled', mt: 0.125, flexShrink: 0 }} />
        : <Avatar sx={{ width: 34, height: 34, fontSize: 13, bgcolor: PALETA.primarioSuave, color: 'primary.main' }}>{iniciales(p.nombre)}</Avatar>}
      <Box sx={{ flex: 1, minWidth: 0, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', columnGap: 2, rowGap: 0.25,
        '@container (min-width: 620px)': { gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 300px)' } }}>
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontSize: asiste ? 13 : 14, fontWeight: asiste ? 500 : 600, lineHeight: 1.35 }}>
            {p.tratamiento && <Box component="span" sx={{ fontWeight: 400, color: 'text.secondary' }}>{tratamientoLegible(p.tratamiento)} </Box>}
            {alVer
              ? <Link component="button" color="inherit" underline="hover" onClick={() => alVer(p)} sx={{ font: 'inherit', textAlign: 'left' }}>{p.nombre}</Link>
              : p.nombre}
          </Typography>
          {linea && <Typography sx={{ fontSize: 13, color: 'text.secondary', lineHeight: 1.35 }}>{linea}</Typography>}
        </Box>
        <Box sx={{ minWidth: 0, fontSize: 13, lineHeight: 1.45, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', fontVariantNumeric: 'tabular-nums' }}>
          {(p.celular || p.telefono || p.anexo) && (
            <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 1.25 }}>
              {p.celular && <Link href={tel(p.celular)} sx={ENLACE}><PhoneIphoneIcon />{p.celular}</Link>}
              {p.telefono && p.telefono !== p.celular && <Link href={tel(p.telefono)} sx={ENLACE}><LocalPhoneOutlinedIcon />{p.telefono}</Link>}
              {p.anexo && <Box component="span" sx={{ color: 'text.secondary' }}>Anexo {p.anexo}</Box>}
            </Box>
          )}
          {correo && <Link href={`mailto:${correo}`} sx={ENLACE}><MailOutlineIcon />{correo}</Link>}
        </Box>
      </Box>
      {alEditar && (
        <Tooltip title="Editar persona">
          <IconButton size="small" onClick={() => alEditar(p)} aria-label={`Editar a ${p.nombre}`} sx={{ color: 'text.disabled', '&:hover, &:focus-visible': { color: 'text.primary' } }}>
            <EditIcon sx={{ fontSize: 17 }} />
          </IconButton>
        </Tooltip>
      )}
    </Box>
  )
}

function Titulo({ texto, n, abierto, sub = false, alAlternar }: { texto: string; n: number; abierto: boolean; sub?: boolean; alAlternar: () => void }) {
  return (
    <ButtonBase onClick={alAlternar} aria-expanded={abierto} focusRipple
      sx={{ display: 'flex', width: '100%', justifyContent: 'flex-start', textAlign: 'left', gap: 0.5, borderRadius: '10px', px: 1, minHeight: sub ? 32 : 36, pl: sub ? 2 : 1,
        bgcolor: sub ? 'transparent' : 'action.hover', '&:hover': { bgcolor: 'action.selected' } }}>
      <ExpandMoreIcon sx={{ fontSize: 18, color: 'text.secondary', flexShrink: 0, transition: 'transform 150ms', transform: abierto ? 'none' : 'rotate(-90deg)' }} />
      <Box component="span" sx={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: 600, color: sub ? 'text.secondary' : 'text.primary' }}>{texto}</Box>
      <Box component="span" sx={{ fontSize: 13, color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>{n}</Box>
    </ButtonBase>
  )
}

function Puestos({ puestos, fila }: { puestos: Puesto<Persona>[]; fila: (p: Persona, asiste?: boolean) => ReactNode }) {
  const [cuantos, setCuantos] = useState(POR_TANDA)
  return (
    <>
      {puestos.slice(0, cuantos).map((x) => (
        <Box key={x.persona.id}>{fila(x.persona)}{x.asisten.map((a) => fila(a, true))}</Box>
      ))}
      {puestos.length > cuantos && <Button size="small" onClick={() => setCuantos(cuantos + POR_TANDA)}>Mostrar más ({puestos.length - cuantos})</Button>}
    </>
  )
}

export default function ListaAutoridades({ personas, alVer, alEditar }: { personas: Persona[]; alVer?: (p: Persona) => void; alEditar?: (p: Persona) => void }) {
  const [q, setQ] = useState('')
  const buscado = useDeferredValue(q)
  // Lo abierto o cerrado a mano; lo demás, según el tamaño: una lista larga empieza con sus grupos cerrados.
  const [elegidos, setElegidos] = useState<Record<string, boolean>>({})
  const grupos = useMemo(() => gruposDeAutoridades(filtrar(personas, { q: buscado })), [personas, buscado])
  const buscando = Boolean(buscado.trim())
  const larga = personas.length > UMBRAL_ABIERTO
  const estaAbierto = (clave: string, deFabrica: boolean) => buscando || (elegidos[clave] ?? deFabrica)
  const alternar = (clave: string, abierto: boolean) => setElegidos((e) => ({ ...e, [clave]: !abierto }))
  const fila = (p: Persona, asiste = false, enArea = false) => <Fila key={p.id} p={p} asiste={asiste} enArea={enArea} alVer={alVer} alEditar={alEditar} />

  return (
    <Box sx={{ containerType: 'inline-size' }}>
      {personas.length >= CON_BUSCADOR && (
        <TextField size="small" fullWidth value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre, cargo o área"
          inputProps={{ 'aria-label': 'Buscar entre las autoridades y funcionarios' }} sx={{ mb: 1, '& .MuiOutlinedInput-root': { borderRadius: 999 } }}
          InputProps={{
            startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment>,
            endAdornment: q ? <IconButton size="small" onClick={() => setQ('')} aria-label="Limpiar la búsqueda"><CloseIcon fontSize="small" /></IconButton> : undefined,
          }} />
      )}
      {!grupos.length && <Typography variant="body2" color="text.secondary" sx={{ px: 1 }}>Nadie coincide con la búsqueda.</Typography>}
      {grupos.map((g) => {
        const abierto = estaAbierto(g.clave, !larga || g.clave === 'alta' || grupos.length === 1)
        return (
          <Box key={g.clave} component="section" aria-label={g.titulo} sx={{ mb: 0.75 }}>
            <Titulo texto={g.titulo} n={g.n} abierto={abierto} alAlternar={() => alternar(g.clave, abierto)} />
            {abierto && g.subgrupos.map((s) => {
              if (!s.titulo) return <Puestos key="" puestos={s.puestos} fila={fila} />
              const k = claveCierre(g.clave, s.titulo)
              const subAbierto = estaAbierto(k, g.n <= UMBRAL_ABIERTO)
              return (
                <Box key={k} component="section" aria-label={`${g.titulo}: ${s.titulo}`}>
                  <Titulo sub texto={s.titulo} n={s.n} abierto={subAbierto} alAlternar={() => alternar(k, subAbierto)} />
                  {subAbierto && <Box sx={{ pl: 2 }}><Puestos puestos={s.puestos} fila={(p, asiste) => fila(p, asiste, !asiste)} /></Box>}
                </Box>
              )
            })}
          </Box>
        )
      })}
    </Box>
  )
}
