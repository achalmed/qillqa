/**
 * CORREGIR UN CONTACTO DE LA LISTA antes de guardarla (2026-12-31, Edison: «como la de Agenda, con todas sus
 * funcionalidades»). Los datos de la fila en un formulario corto; al aplicar, el servidor vuelve a cotejarla (duplicados,
 * entidad, teléfonos), así que lo corregido pasa por la misma revisión que lo leído.
 */
import { useState } from 'react'
import Autocomplete from '@mui/material/Autocomplete'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import TextField from '@mui/material/TextField'
import { correccionDe, type Correccion, type FilaLista } from './lista'

export default function CorregirFila({ fila, instituciones, ocupado, alAplicar, alCancelar }: {
  fila: FilaLista
  /** Los nombres del directorio, para elegir la entidad en vez de escribirla. */
  instituciones: string[]
  ocupado: boolean
  alAplicar: (r: Correccion) => void
  alCancelar: () => void
}) {
  const [r, setR] = useState<Correccion>(() => correccionDe(fila))
  const campo = (k: keyof Correccion, etiqueta: string, ancho = false, extra: Record<string, unknown> = {}) => (
    <TextField size="small" label={etiqueta} value={r[k]} onChange={(e) => { const v = e.target.value; setR((x) => ({ ...x, [k]: v })) }}
      sx={ancho ? { gridColumn: '1 / -1' } : undefined} {...extra} />
  )
  return (
    <Box component="form" onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); if (!ocupado) alAplicar(r) }}
      sx={{ flexBasis: '100%', display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))' }, gap: 1.25, pt: 1 }}>
      {campo('nombres', 'Nombres')}
      {campo('apellidos', 'Apellidos')}
      {campo('tratamiento', 'Tratamiento')}
      {campo('cargo', 'Cargo')}
      <Autocomplete freeSolo size="small" options={instituciones} inputValue={r.institucion} sx={{ gridColumn: '1 / -1' }}
        filterOptions={(o, s) => {
          const llano = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
          const partes = llano(s.inputValue).split(/\s+/).filter(Boolean)
          return partes.length ? o.filter((x) => { const t = llano(x); return partes.every((p) => t.includes(p)) }).slice(0, 40) : []
        }}
        onInputChange={(_, v) => setR((x) => ({ ...x, institucion: v }))}
        renderInput={(p) => <TextField {...p} label="Entidad" />} />
      {campo('area', 'Área u oficina', true)}
      {campo('celular', 'Celular', false, { inputProps: { inputMode: 'tel' } })}
      {campo('telefono', 'Teléfono', false, { inputProps: { inputMode: 'tel' } })}
      {campo('email', 'Correo', true, { inputProps: { inputMode: 'email' } })}
      {campo('departamento', 'Departamento')}
      {campo('provincia', 'Provincia')}
      {campo('distrito', 'Distrito')}
      {campo('notas', 'Notas', true, { multiline: true, maxRows: 4 })}
      <Box sx={{ gridColumn: '1 / -1', display: 'flex', gap: 1, justifyContent: 'flex-end' }}>
        <Button onClick={alCancelar} disabled={ocupado}>Cancelar</Button>
        <Button type="submit" variant="outlined" disabled={ocupado}>Aplicar la corrección</Button>
      </Box>
    </Box>
  )
}
