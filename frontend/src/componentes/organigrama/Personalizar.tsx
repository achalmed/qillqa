/**
 * LO QUE SE ELIGE VER (2026-12-25): la barra de la vista Personalizada. Qué vista guardada está abierta, qué muestra y guardarla;
 * al tocar un órgano, sus dos acciones ocupan el mismo lugar. Todo se ve al momento en el dibujo.
 */
import { useState } from 'react'
import Autocomplete from '@mui/material/Autocomplete'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import FormControlLabel from '@mui/material/FormControlLabel'
import IconButton from '@mui/material/IconButton'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import MoreVertIcon from '@mui/icons-material/MoreVert'
import { conSiglas, recorrer, type OrganigramaApi } from './datos'
import { DEBAJO, gruposDe, mismoAjuste, NUEVO, type Ajuste, type Debajo } from './personalizada'
import type { Mias } from './usarMias'

const TITULO = { fontSize: 13, fontWeight: 650, mt: 2, mb: 0.25 } as const

function QueMostrar({ d, a, ajustar, alCerrar }: { d: OrganigramaApi; a: Ajuste; ajustar: (c: Partial<Ajuste>) => void; alCerrar: () => void }) {
  const organos = recorrer(d.cabezas), nombre = new Map([...organos.map((x) => x.o), ...d.adscritos].map((o) => [o.id, conSiglas(o)]))
  const ramas = organos.filter((x) => x.padre && x.o.hijos.length).map((x) => ({ id: x.o.id, nombre: conSiglas(x.o), bajo: x.padre!.siglas || x.padre!.nombre }))
  const ocultos = a.ocultos.filter((id) => nombre.has(id))
  return (
    <Dialog open onClose={alCerrar} fullWidth maxWidth="xs">
      <DialogTitle sx={{ pb: 0 }}>Qué se muestra</DialogTitle>
      <DialogContent>
        <Autocomplete size="small" sx={{ mt: 1.5 }} options={ramas} value={ramas.find((r) => r.id === a.desde) ?? null} onChange={(_, r) => ajustar({ desde: r?.id ?? null })}
          getOptionLabel={(r) => r.nombre} getOptionKey={(r) => r.id} isOptionEqualToValue={(x, y) => x.id === y.id} noOptionsText="Ninguno con ese nombre"
          renderOption={({ key, ...p }, r) => <Box component="li" key={key} {...p}><Box><Box sx={{ fontSize: 14 }}>{r.nombre}</Box><Box sx={{ fontSize: 12, color: 'text.secondary' }}>de {r.bajo}</Box></Box></Box>}
          renderInput={(p) => <TextField {...p} label="Empezar en" placeholder="Toda la entidad" InputLabelProps={{ ...p.InputLabelProps, shrink: true }} />} />
        <Typography component="h3" sx={TITULO}>Clases de órgano</Typography>
        {gruposDe(d).map(([g, texto, cuantos]) => (
          <FormControlLabel key={g} sx={{ display: 'flex', mr: 0 }} control={<Checkbox size="small" checked={!a.sin.includes(g)} onChange={(e) => ajustar({ sin: e.target.checked ? a.sin.filter((x) => x !== g) : [...a.sin, g] })} />}
            label={<Box sx={{ fontSize: 14 }}>{texto} <Box component="span" sx={{ color: 'text.secondary' }}>{cuantos}</Box></Box>} />
        ))}
        <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>Al quitar una clase se va también lo que depende de ella.</Typography>
        <TextField select size="small" fullWidth sx={{ mt: 2 }} label="Bajo cada nombre" value={a.debajo} onChange={(e) => ajustar({ debajo: e.target.value as Debajo })}>
          {DEBAJO.map(([v, texto]) => <MenuItem key={v} value={v}>{texto}</MenuItem>)}
        </TextField>
        <Typography component="h3" sx={TITULO}>Ocultos uno por uno</Typography>
        {ocultos.map((id) => (
          <Box key={id} sx={{ display: 'flex', alignItems: 'center', gap: 1, fontSize: 14 }}>
            <Box sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{nombre.get(id)}</Box>
            <Button size="small" aria-label={`Mostrar ${nombre.get(id)}`} onClick={() => ajustar({ ocultos: a.ocultos.filter((x) => x !== id) })}>Mostrar</Button>
          </Box>
        ))}
        {!ocultos.length && <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>Ninguno. Toca un órgano en el dibujo para ocultarlo.</Typography>}
      </DialogContent>
      <DialogActions sx={{ justifyContent: 'space-between' }}>
        <Button onClick={() => ajustar({ desde: null, sin: [], ocultos: [], debajo: 'nada' })} disabled={mismoAjuste({ ...a, plegados: [] }, NUEVO)}>Mostrar todo</Button>
        <Button variant="contained" disableElevation onClick={alCerrar}>Listo</Button>
      </DialogActions>
    </Dialog>
  )
}

export default function Personalizar({ d, mias, plegados, elegido, alSoltar }: {
  /** El organigrama completo: de él se elige. */
  d: OrganigramaApi
  mias: Mias
  plegados: ReadonlySet<number>
  elegido: number | null
  /** Se ocultó el elegido: ya no hay qué mostrar a su lado. */
  alSoltar: () => void
}) {
  const [abierto, setAbierto] = useState<'mostrar' | 'nueva' | 'nombre' | 'eliminar' | null>(null)
  const [nombre, setNombre] = useState('')
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [menu, setMenu] = useState<null | HTMLElement>(null)
  const { ajuste: a, guardada, vistas, ajustar } = mias
  const ahora = { ...a, plegados: [...plegados] }, cambio = !guardada || !mismoAjuste(ahora, guardada.ajuste)
  const suyo = recorrer(d.cabezas).find((x) => x.o.id === elegido), adscrito = d.adscritos.find((x) => x.id === elegido), tocado = suyo?.o ?? adscrito
  const encabeza = a.desde !== null ? a.desde === elegido : !!suyo && !suyo.padre

  const pedir = (que: 'nueva' | 'nombre' | 'eliminar') => { setMenu(null); setError(''); setNombre(que === 'nombre' ? guardada?.nombre ?? '' : ''); setAbierto(que) }
  const hacer = async (f: () => Promise<void>) => {
    setOcupado(true)
    setError('')
    try { await f(); setAbierto(null) } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar.') } finally { setOcupado(false) }
  }
  const guardarComo = () => hacer(() => (abierto === 'nombre' && guardada ? mias.guardar(guardada.id, nombre, guardada.ajuste) : mias.guardar(0, nombre, ahora)))

  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', px: { xs: 1.5, sm: 2.5 }, pb: 1.25, pt: 1, minHeight: 58 }}>
      {tocado ? (
        <>
          <Box sx={{ flex: '1 1 160px', minWidth: 0, fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{conSiglas(tocado)}</Box>
          {!encabeza && !!suyo?.o.hijos.length && <Button size="small" variant="outlined" onClick={() => ajustar({ desde: suyo.o.id })}>Solo su rama</Button>}
          {encabeza && a.desde !== null && <Button size="small" variant="outlined" onClick={() => ajustar({ desde: null })}>Toda la entidad</Button>}
          {!encabeza && <Button size="small" variant="outlined" onClick={() => { ajustar({ ocultos: [...a.ocultos, tocado.id] }); alSoltar() }}>Ocultar</Button>}
        </>
      ) : (
        <>
          <TextField select size="small" label="Vista" value={mias.id} onChange={(e) => mias.abrir(Number(e.target.value))} InputLabelProps={{ shrink: true }}
            sx={{ flex: { xs: '1 1 100%', sm: '0 1 280px' }, minWidth: 0, '& .MuiSelect-select': { fontSize: 14 } }}>
            {(vistas ?? []).map((v) => <MenuItem key={v.id} value={v.id} sx={{ fontSize: 14, whiteSpace: 'normal' }}>{v.nombre}</MenuItem>)}
            <MenuItem value={0} sx={{ fontSize: 14 }}>{vistas?.length ? 'Empezar otra' : 'Sin guardar'}</MenuItem>
          </TextField>
          <Button size="small" variant="outlined" onClick={() => setAbierto('mostrar')}>Qué se muestra</Button>
          <Button size="small" variant="contained" disableElevation disabled={!cambio || ocupado} onClick={() => (guardada ? void hacer(() => mias.guardar(guardada.id, guardada.nombre, ahora)) : pedir('nueva'))}>Guardar</Button>
          {guardada && <IconButton size="small" aria-label="Más acciones de la vista" onClick={(e) => setMenu(e.currentTarget)}><MoreVertIcon fontSize="small" /></IconButton>}
          {error && !abierto && <Typography role="alert" sx={{ fontSize: 12, color: 'error.main', flex: '1 1 100%' }}>{error}</Typography>}
        </>
      )}
      <Menu anchorEl={menu} open={menu !== null} onClose={() => setMenu(null)}>
        <MenuItem onClick={() => pedir('nueva')}>Guardar como otra</MenuItem>
        <MenuItem onClick={() => pedir('nombre')}>Cambiar el nombre</MenuItem>
        <MenuItem onClick={() => pedir('eliminar')}>Eliminar</MenuItem>
      </Menu>
      {abierto === 'mostrar' && <QueMostrar d={d} a={a} ajustar={ajustar} alCerrar={() => setAbierto(null)} />}
      <Dialog open={abierto === 'nueva' || abierto === 'nombre'} onClose={() => setAbierto(null)} fullWidth maxWidth="xs">
        <Box component="form" onSubmit={(e: React.FormEvent) => { e.preventDefault(); if (nombre.trim() && !ocupado) void guardarComo() }}>
          <DialogTitle>{abierto === 'nombre' ? 'Cambiar el nombre' : 'Guardar la vista'}</DialogTitle>
          <DialogContent>
            <TextField autoFocus fullWidth label="Nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} inputProps={{ maxLength: 80 }} error={!!error} sx={{ mt: 1 }}
              helperText={error || 'Solo la ves tú, en todos tus equipos.'} />
          </DialogContent>
          <DialogActions><Button type="submit" variant="contained" disableElevation disabled={!nombre.trim() || ocupado}>Guardar</Button></DialogActions>
        </Box>
      </Dialog>
      <Dialog open={abierto === 'eliminar'} onClose={() => setAbierto(null)} fullWidth maxWidth="xs">
        <DialogTitle>¿Eliminar “{guardada?.nombre}”?</DialogTitle>
        <DialogContent><Typography sx={{ fontSize: 14 }}>Se borra lo que elegiste mostrar. El organigrama no cambia.</Typography>{error && <Typography role="alert" sx={{ fontSize: 13, color: 'error.main', mt: 1 }}>{error}</Typography>}</DialogContent>
        <DialogActions><Button onClick={() => setAbierto(null)}>Cancelar</Button><Button color="error" disabled={ocupado} onClick={() => guardada && void hacer(() => mias.eliminar(guardada.id))}>Eliminar</Button></DialogActions>
      </Dialog>
    </Box>
  )
}
