/**
 * DOS VÍAS PARA COMPLETAR UN DATO (2026-12-25, Edison: «debe darme dos opciones: uno por formulario y otro con ayuda de
 * IA»). El botón de siempre abre las dos; si solo hay una, va directo a ella. Desde el 2026-12-31 es la misma ventana
 * «¿Cómo quiere empezar?» de los demás módulos (ElegirEntrada), no un menú aparte.
 */
import { useState, type ReactNode } from 'react'
import Button from '@mui/material/Button'
import ElegirEntrada from '../ElegirEntrada'

export default function DosVias({ texto, icono, rotulo, alFormulario, alIa, notaFormulario = 'Escribir los datos uno por uno.', notaIa = 'Copiar un prompt y pegar el resultado; se revisa antes de guardar.' }: {
  texto: string
  icono?: ReactNode
  /** Cómo se lee el botón con lector de pantalla. */
  rotulo?: string
  alFormulario?: () => void
  alIa?: () => void
  notaFormulario?: string
  notaIa?: string
}) {
  const [ancla, setAncla] = useState<HTMLElement | null>(null)
  if (!alFormulario && !alIa) return null
  const unica = alFormulario && alIa ? null : alFormulario ?? alIa
  return (
    <>
      <Button size="small" startIcon={icono} aria-label={rotulo} aria-haspopup={unica ? undefined : 'dialog'} aria-expanded={unica ? undefined : Boolean(ancla)}
        onClick={(e) => (unica ? unica() : setAncla(e.currentTarget))}>{texto}</Button>
      {alFormulario && alIa && (
        <ElegirEntrada ancla={ancla} alCerrar={() => setAncla(null)} iaDirecta alManual={alFormulario} alPrompt={alIa} ayudaManual={notaFormulario} ayudaPrompt={notaIa} />
      )}
    </>
  )
}
