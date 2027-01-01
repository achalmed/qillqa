/**
 * EL ÁRBOL DEL ESTADO (2026-12-25, Edison: «que se note las jerarquías por favor»): la vista «Con dependencias» y la
 * pestaña Jerarquía. La jerarquía se lee por cuatro señales a la vez, sin rayas: la sangría, el peso del nombre (la
 * entidad, su primer nivel, lo de más abajo), el rótulo del apartado (alta dirección, órganos de línea…) y el fondo
 * tenue que abraza lo que es de la entidad abierta. Las filas las calcula `arbol.ts`; aquí solo se pintan.
 */
import { memo, useDeferredValue, useEffect, useMemo, useState, type ReactNode } from 'react'
import Avatar from '@mui/material/Avatar'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import AccountTreeOutlinedIcon from '@mui/icons-material/AccountTreeOutlined'
import ApartmentOutlinedIcon from '@mui/icons-material/ApartmentOutlined'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import { VacioFicha, filaElegida, filaVelo } from '@qillqa/tiqsi'
import { PALETA } from '../../paleta'
import { esEntidad, normal, type Institucion } from '../../directorio'
import { alternar, filasDe, indexar, trozos, type Fila, type Vista } from './arbol'

const POR_TANDA = 150
const CERRADO: Vista = { abiertos: new Set(), cerrados: new Set() }

/** La sangría de un nivel; se frena en el sexto para que en el celular el nombre no quede en una columna de tres letras. En px: un número suelto en `sx` son unidades de 8. */
const sangria = (nivel: number) => ({ xs: `${Math.min(nivel, 6) * 12}px`, sm: `${Math.min(nivel, 8) * 18}px` })

const Nodo = memo(function Nodo({ f, elegida, q, marca, alAbrir, alAlternar, alOrganigrama }: {
  f: Extract<Fila, { clase: 'nodo' }>
  elegida: boolean
  q: string
  marca?: ReactNode
  alAbrir: (id: number) => void
  alAlternar: (id: number, abierto: boolean) => void
  alOrganigrama?: (id: number) => void
}) {
  const i = f.inst
  const entidad = esEntidad(i)
  return (
    <Box role="treeitem" aria-level={f.nivel + 1} aria-expanded={f.hijos ? f.abierto : undefined} aria-selected={elegida}
      sx={{ display: 'flex', alignItems: 'center', pl: sangria(f.nivel), pr: 0.5, bgcolor: f.nivel > 0 ? PALETA.velo : 'transparent' }}>
      {f.hijos > 0 ? (
        <IconButton onClick={() => alAlternar(i.id, f.abierto)} aria-label={`${f.abierto ? 'Plegar' : 'Desplegar'} ${i.nombre}`} sx={{ width: 40, height: 40, flexShrink: 0, color: 'text.secondary' }}>
          <ChevronRightIcon fontSize="small" sx={{ transform: f.abierto ? 'rotate(90deg)' : 'none', transition: 'transform .15s' }} />
        </IconButton>
      ) : <Box sx={{ width: 40, flexShrink: 0 }} />}
      <ButtonBase onClick={() => alAbrir(i.id)} aria-current={elegida || undefined}
        sx={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 1.25, justifyContent: 'flex-start', textAlign: 'left', px: 1, py: entidad ? 0.75 : 0.5, minHeight: 40,
          borderRadius: '10px', ...filaVelo, ...(elegida ? filaElegida : {}) }}>
        {entidad && (
          <Avatar variant="rounded" sx={{ width: 36, height: 36, borderRadius: '10px', fontSize: i.siglas.length > 4 ? 10 : 12, fontWeight: 700, bgcolor: elegida ? 'background.paper' : PALETA.veloMedio, color: 'text.primary' }}>
            {i.siglas ? i.siglas.slice(0, 6) : <ApartmentOutlinedIcon sx={{ fontSize: 18 }} />}
          </Avatar>
        )}
        <Box component="span" sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere', lineHeight: 1.35, fontSize: 14,
          fontWeight: entidad ? 700 : f.nivel === 1 ? 600 : 400, color: elegida ? 'inherit' : f.casa ? 'text.primary' : 'text.secondary' }}>
          {q && f.casa ? trozos(i.nombre, q).map((t, k) => (t.marca ? <Box key={k} component="mark" sx={{ bgcolor: elegida ? 'transparent' : PALETA.veloMedio, color: 'inherit', borderRadius: '4px', fontWeight: 700 }}>{t.t}</Box> : t.t)) : i.nombre}
          {!entidad && i.siglas && <Box component="span" className="fila-tenue" sx={{ color: 'text.secondary', fontWeight: 400 }}> {i.siglas}</Box>}
        </Box>
        {f.debajo > 0 && (
          <Box component="span" className="fila-tenue" title={`${f.debajo} dependencias`} sx={{ fontSize: 12, color: 'text.secondary', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>{f.debajo.toLocaleString('es-PE')}</Box>
        )}
        {marca}
      </ButtonBase>
      {alOrganigrama && f.hijos > 0 && entidad && (
        <Tooltip title="Ver el organigrama">
          <IconButton onClick={() => alOrganigrama(i.id)} aria-label={`Ver el organigrama de ${i.nombre}`} sx={{ width: 40, height: 40, color: 'text.secondary' }}><AccountTreeOutlinedIcon sx={{ fontSize: 18 }} /></IconButton>
        </Tooltip>
      )}
    </Box>
  )
})

export default function ArbolEntidades({ todas, q, filtro, elegida, marcaDe, alAbrir, alOrganigrama, alContar }: {
  todas: readonly Institucion[]
  q: string
  /** Un filtro de la página (tipo, por completar…): se suma a lo buscado. */
  filtro?: ((i: Institucion) => boolean) | null
  elegida?: number | null
  /** Lo que va al final de la fila de una entidad (su avance). */
  marcaDe?: (i: Institucion) => ReactNode
  alAbrir: (id: number) => void
  alOrganigrama?: (id: number) => void
  alContar?: (hallados: number | null) => void
}) {
  const [vista, setVista] = useState<Vista>(CERRADO)
  const [tope, setTope] = useState(POR_TANDA)
  // Lo escrito se ve al instante y el árbol lo sigue: filtrar miles de fichas no frena el teclado.
  const buscado = useDeferredValue(q.trim())
  const ind = useMemo(() => indexar(todas), [todas])
  const casa = useMemo(() => {
    const palabras = normal(buscado).split(' ').filter(Boolean)
    if (!palabras.length && !filtro) return null
    return (i: Institucion) => (!filtro || filtro(i)) && palabras.every((p) => ind.texto.get(i.id)!.includes(p))
  }, [buscado, filtro, ind])
  // Una búsqueda nueva empieza con su ruta abierta: lo que se cerró era de la anterior.
  useEffect(() => { setTope(POR_TANDA); setVista((v) => (v.cerrados.size ? { ...v, cerrados: new Set() } : v)) }, [casa])
  const { filas, hallados } = useMemo(() => filasDe(ind, vista, casa), [ind, vista, casa])
  useEffect(() => alContar?.(casa ? hallados : null), [hallados, casa]) // eslint-disable-line react-hooks/exhaustive-deps

  const alAlternar = useMemo(() => (id: number, abierto: boolean) => setVista((v) => alternar(v, id, abierto)), [])
  if (!filas.length) return <VacioFicha icono={<ApartmentOutlinedIcon />} sx={{ py: 4 }} titulo="Nada coincide con la búsqueda o los filtros." />
  return (
    <Box>
      <Box role="tree" aria-label="Entidades y sus dependencias">
        {filas.slice(0, tope).map((f) => (f.clase === 'nodo' ? (
          <Nodo key={f.clave} f={f} elegida={elegida === f.inst.id} q={buscado} marca={marcaDe?.(f.inst)} alAbrir={alAbrir} alAlternar={alAlternar} alOrganigrama={alOrganigrama} />
        ) : f.clase === 'grupo' ? (
          <Box key={f.clave} sx={{ display: 'flex', alignItems: 'baseline', gap: 1, px: 1.5, pt: 2, pb: 0.5, '&:first-of-type': { pt: 1 } }}>
            <Box component="h3" sx={{ m: 0, fontSize: 13, fontWeight: 600, color: 'text.secondary' }}>{f.texto}</Box>
            <Box component="span" sx={{ fontSize: 12, color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>{f.n}</Box>
          </Box>
        ) : (
          <Box key={f.clave} sx={{ pl: sangria(f.nivel), bgcolor: PALETA.velo }}>
            <Box sx={{ pl: 6, pt: 1, pb: 0.25, fontSize: 12, color: 'text.secondary' }}>{f.texto}</Box>
          </Box>
        )))}
      </Box>
      <Box sx={{ display: 'flex', gap: 1, mt: 0.5, justifyContent: 'center', flexWrap: 'wrap' }}>
        {filas.length > tope && <Button onClick={() => setTope((n) => n + POR_TANDA)}>Mostrar más ({tope.toLocaleString('es-PE')} de {filas.length.toLocaleString('es-PE')} filas)</Button>}
        {!casa && vista.abiertos.size > 0 && <Button onClick={() => setVista(CERRADO)}>Plegar todo</Button>}
      </Box>
    </Box>
  )
}
