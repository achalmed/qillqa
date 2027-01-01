/**
 * EL TABLERO DEL AVANCE (`/directorio?pestana=avance`): todas las entidades contra sus ocho aspectos. Arriba, cada
 * aspecto con cuántas lo tienen listo; un toque deja solo las que aún no. Una fila se abre en su sitio con el detalle y
 * lo que toca hacer. En el celular la fila son dos líneas: el nombre y sus marcas.
 */
import { useMemo, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Collapse from '@mui/material/Collapse'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import ApartmentOutlinedIcon from '@mui/icons-material/ApartmentOutlined'
import { FICHA, FilaTeselas, Tesela, VacioFicha } from '@qillqa/tiqsi'
import type { Institucion } from '../../../directorio'
import { agrupar, cuentaDe, GRUPOS, NOMBRE_ESTADO, porAspecto, type Avance } from './avance'
import { ListaDeAspectos, type AccionesDeAvance } from './AvanceDeFicha'
import { Anillo, Leyenda, Punto } from './Marcas'

const COLUMNAS = 'minmax(0, 1fr) repeat(8, minmax(64px, 80px)) 64px'

export default function TableroAvance({ avance, porId, ids, alAbrir, accionesDe }: {
  avance: Avance
  porId: Map<number, Institucion>
  /** Las que casan con el buscador; `null`, todas. */
  ids: Set<number> | null
  alAbrir: (id: number) => void
  accionesDe: (i: Institucion) => AccionesDeAvance
}) {
  const [grupo, setGrupo] = useState('')
  const [aspecto, setAspecto] = useState('')
  const [abierta, setAbierta] = useState<number | null>(null)
  const conocidas = useMemo(() => avance.entidades.filter((e) => porId.has(e.id)), [avance, porId])
  const delGrupo = useMemo(() => conocidas.filter((e) => !grupo || e.grupo === grupo), [conocidas, grupo])
  const grupos = useMemo(() => agrupar(conocidas, { grupo, aspecto, ids }, (id) => porId.get(id)?.nombre ?? ''), [conocidas, grupo, aspecto, ids, porId])
  return (
    <Box>
      <FilaTeselas etiqueta="Entidades que tienen listo cada aspecto" minimo={118} sx={{ mb: { xs: 1.5, md: 2 } }}>
        {avance.aspectos.map((a, k) => {
          const c = porAspecto(delGrupo, a.clave)
          return (
            <Tesela key={a.clave} orden={k + 1} n={c.listos} nota={`de ${c.de}`} etiqueta={a.nombre} parte={c.de ? c.listos / c.de : 0} activa={aspecto === a.clave}
              titulo={aspecto === a.clave ? 'Verlas todas' : `${a.que}. Toque para ver las que aún no lo tienen listo`} alPulsar={() => setAspecto((v) => (v === a.clave ? '' : a.clave))} />
          )
        })}
      </FilaTeselas>
      <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', columnGap: 2, rowGap: 1, mb: 1.5 }}>
        <TextField select size="small" value={grupo} onChange={(ev) => setGrupo(ev.target.value)} SelectProps={{ displayEmpty: true }} inputProps={{ 'aria-label': 'Grupo de entidades' }}
          sx={{ minWidth: 200, '& .MuiInputBase-root': { borderRadius: 999, bgcolor: 'background.paper' } }}>
          <MenuItem value="">Todas las entidades · {conocidas.length}</MenuItem>
          {GRUPOS.map((g) => ({ ...g, n: conocidas.filter((e) => e.grupo === g.clave).length })).filter((g) => g.n > 0)
            .map((g) => <MenuItem key={g.clave} value={g.clave}>{g.nombre} · {g.n}</MenuItem>)}
        </TextField>
        <Leyenda />
      </Box>
      {grupos.length === 0 && <Box sx={FICHA}><VacioFicha icono={<ApartmentOutlinedIcon />} titulo="Ninguna entidad coincide con la búsqueda o los filtros." /></Box>}
      {grupos.map((g) => (
        <Box key={g.clave} sx={{ mb: 2 }}>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: COLUMNAS }, alignItems: 'end', px: { xs: 0.5, md: 2 }, mb: 0.5 }}>
            <Box component="h2" sx={{ m: 0, fontSize: 14, fontWeight: 600 }}>{g.nombre}<Box component="span" sx={{ color: 'text.secondary', fontWeight: 400 }}> · {g.entidades.length}</Box></Box>
            {avance.aspectos.map((a) => <Box key={a.clave} sx={{ display: { xs: 'none', md: 'block' }, textAlign: 'center', fontSize: 12, color: 'text.secondary', fontWeight: aspecto === a.clave ? 700 : 400 }}>{a.nombre}</Box>)}
          </Box>
          <Box sx={{ ...FICHA, overflow: 'hidden' }}>
            {g.entidades.map((e, k) => {
              const i = porId.get(e.id)!
              const c = cuentaDe(e)
              const esta = abierta === e.id
              return (
                <Box key={e.id} sx={{ borderTop: k ? '1px solid' : 'none', borderColor: 'divider', bgcolor: esta ? 'action.hover' : 'transparent' }}>
                  <ButtonBase onClick={() => setAbierta(esta ? null : e.id)} aria-expanded={esta} aria-label={`${i.nombre}: ${c.listos} de ${c.de} listos`}
                    sx={{ width: '100%', display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr) auto', md: COLUMNAS }, alignItems: 'center', textAlign: 'left', px: { xs: 1.5, md: 2 }, py: { xs: 1.25, md: 0.75 }, minHeight: 44, rowGap: 0.75, '&:hover': { bgcolor: 'action.hover' } }}>
                    <Box sx={{ minWidth: 0, pr: 1, fontSize: 14, lineHeight: 1.35 }}>
                      {i.siglas && <Box component="span" sx={{ fontWeight: 600 }}>{i.siglas} </Box>}
                      <Box component="span" sx={{ color: i.siglas ? 'text.secondary' : 'text.primary' }}>{i.nombre === i.siglas ? '' : i.nombre}</Box>
                    </Box>
                    {/* En el celular, las marcas van juntas bajo el nombre; en escritorio, cada una en su columna. */}
                    <Box sx={{ display: { xs: 'flex', md: 'contents' }, gap: 1.25, gridRow: { xs: 2, md: 'auto' }, gridColumn: { xs: '1 / 2', md: 'auto' } }}>
                      {avance.aspectos.map((a) => (
                        <Box key={a.clave} title={`${a.nombre}: ${NOMBRE_ESTADO[e.aspectos[a.clave].estado].toLowerCase()}. ${e.aspectos[a.clave].detalle}`} sx={{ display: 'flex', justifyContent: 'center' }}><Punto estado={e.aspectos[a.clave].estado} /></Box>
                      ))}
                    </Box>
                    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 0.75, gridRow: { xs: '1 / 3', md: 'auto' }, gridColumn: { xs: 2, md: 'auto' }, fontSize: 12, color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>
                      {c.listos}/{c.de}<Anillo e={e} aspectos={avance.aspectos} tamano={22} />
                    </Box>
                  </ButtonBase>
                  <Collapse in={esta} unmountOnExit>
                    <Box sx={{ mx: { xs: 1, md: 2 }, mb: 1.5, px: { xs: 1.5, md: 2 }, py: 1, borderRadius: '12px', bgcolor: 'background.paper', maxWidth: 860 }}>
                      <ListaDeAspectos e={e} aspectos={avance.aspectos} {...accionesDe(i)} />
                      <Button size="small" onClick={() => alAbrir(e.id)} sx={{ mt: 0.5, ml: -0.5 }}>Abrir su ficha</Button>
                    </Box>
                  </Collapse>
                </Box>
              )
            })}
          </Box>
        </Box>
      ))}
    </Box>
  )
}
