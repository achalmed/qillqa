/**
 * EL LUGAR DE UNA FICHA (2026-10-27, Edison: «departamento, provincia, distrito, centro poblado si aplica y dirección
 * exacta si aplica»): tres selectores encadenados sobre el catálogo INEI (`src/ubigeo.ts`) y dos textos opcionales.
 * Lo usan el formulario de contacto y el de institución (que proponen en una ficha nueva el distrito por defecto del
 * servidor, `conLugarPorDefecto`). En el celular los selectores van apilados y son los del aparato (nativos).
 *
 * Al elegir un departamento se proponen su capital (provincia y distrito); al elegir una provincia, su capital. Un
 * nombre guardado que no está en el catálogo (una ficha vieja) sigue a la vista como opción propia, no se pierde; un
 * lugar escrito que el servidor no reconoció llega como centro poblado (lo pone el formulario).
 */
import Box from '@mui/material/Box'
import InputAdornment from '@mui/material/InputAdornment'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import PlaceOutlinedIcon from '@mui/icons-material/PlaceOutlined'
import { capitalDe, departamentoDe, nombresDe, provinciaDe, useUbigeos } from '../../ubigeo'
import type { ConLugar } from './lugar'
import CampoSugerido from './CampoSugerido'
import { MENU_LISTA } from './estilos'

type Cambio = Partial<Pick<ConLugar, 'departamento' | 'provincia' | 'distrito' | 'centro_poblado' | 'direccion'>>

/** Las opciones de un selector, como hijos directos (un `Select` de MUI no acepta un fragmento ni un componente: no
 *  sabría qué texto mostrar). El valor guardado que no está en la lista (una ficha de antes del catálogo) se ofrece
 *  como opción para no perderlo. */
function opciones(nombres: string[], actual: string, nativo: boolean, vacio?: string) {
  const lista = actual && !nombres.some((n) => n === actual) ? [actual, ...nombres] : nombres
  if (nativo) {
    return [
      ...(vacio !== undefined ? [<option key="" value="">{vacio}</option>] : []),
      ...lista.map((n) => <option key={n} value={n}>{n}</option>),
    ]
  }
  return [
    ...(vacio !== undefined ? [<MenuItem key="" value=""><em>{vacio}</em></MenuItem>] : []),
    ...lista.map((n) => <MenuItem key={n} value={n}>{n}</MenuItem>),
  ]
}

export default function CamposLugar({ valor, alCambiar, conDireccion = true, conCentro = true, centros = [], direcciones = [] }: {
  valor: ConLugar
  alCambiar: (cambio: Cambio) => void
  /** Con el campo «Dirección exacta» (las instituciones lo traen desde antes; se muestra aquí igual). */
  conDireccion?: boolean
  /** Con el centro poblado (y la dirección) debajo; sin ellos, solo departamento, provincia y distrito (la edición en masa). */
  conCentro?: boolean
  /** Lo ya escrito en otras fichas (del mismo distrito), para sugerirlo. */
  centros?: string[]
  direcciones?: string[]
}) {
  const tema = useTheme()
  const nativo = useMediaQuery(tema.breakpoints.down('sm'))
  const u = useUbigeos()
  const dep = (valor.departamento ?? '').trim()
  const prov = (valor.provincia ?? '').trim()
  const dist = (valor.distrito ?? '').trim()

  const departamentos = u?.departamentos.map((d) => d.nombre) ?? []
  const provincias = u ? departamentoDe(u, dep)?.provincias.map((p) => p.nombre) ?? [] : []
  const distritos = u ? provinciaDe(u, dep, prov)?.distritos.map((d) => d.nombre) ?? [] : []
  const selectProps = { native: nativo, displayEmpty: true, MenuProps: MENU_LISTA }

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: { xs: 1.5, sm: 2 } }}>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(3, minmax(0, 1fr))' }, gap: { xs: 1.5, sm: 2 } }}>
        <TextField select label="Departamento" value={dep} disabled={!u} SelectProps={selectProps} InputLabelProps={{ shrink: true }}
          onChange={(e) => {
            const v = e.target.value
            alCambiar(v && u ? capitalDe(u, v) : { departamento: v, provincia: '', distrito: '' })
          }}
          InputProps={{ startAdornment: <InputAdornment position="start" sx={{ color: 'text.secondary', '& svg': { fontSize: 20 } }}><PlaceOutlinedIcon /></InputAdornment> }}>
          {opciones(departamentos, dep, nativo, 'Sin lugar')}
        </TextField>
        <TextField select label="Provincia" value={prov} disabled={!u || !dep} SelectProps={selectProps} InputLabelProps={{ shrink: true }}
          onChange={(e) => {
            const v = e.target.value
            const p = u ? provinciaDe(u, dep, v) : null
            alCambiar({ provincia: v, distrito: p && u ? nombresDe(u, `${p.codigo}01`).distrito || p.distritos[0]?.nombre || '' : '' })
          }}>
          {opciones(provincias, prov, nativo, 'Sin indicar')}
        </TextField>
        <TextField select label="Distrito" value={dist} disabled={!u || !prov} SelectProps={selectProps} InputLabelProps={{ shrink: true }}
          onChange={(e) => alCambiar({ distrito: e.target.value })}>
          {opciones(distritos, dist, nativo, 'Sin indicar')}
        </TextField>
      </Box>
      {conCentro && (
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: conDireccion ? 'repeat(2, minmax(0, 1fr))' : 'minmax(0, 1fr)' }, gap: { xs: 1.5, sm: 2 } }}>
        <CampoSugerido label="Centro poblado" valor={valor.centro_poblado ?? ''} alCambiar={(v) => alCambiar({ centro_poblado: v })} opciones={centros}
          placeholder="Comunidad, anexo, barrio (si aplica)" maxLength={120} />
        {conDireccion && (
          <CampoSugerido label="Dirección exacta" valor={valor.direccion ?? ''} alCambiar={(v) => alCambiar({ direccion: v })} opciones={direcciones}
            placeholder="Jr. Lima 123 (si aplica)" maxLength={200} />
        )}
      </Box>
      )}
    </Box>
  )
}
