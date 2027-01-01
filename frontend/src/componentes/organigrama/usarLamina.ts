/* Lo que se dibuja en cada vista del organigrama (2026-12-25). Las seis salen de la misma base: la oficial y la jerárquica, del
   organigrama; la funcional y la interinstitucional, de las relaciones con cita; la histórica, de las estructuras guardadas;
   la personalizada, de la oficial menos lo que la persona no quiere ver.
   Lo que una vista no necesita no se pide. */
import { useCallback, useMemo, useState } from 'react'
import { fechaLarga } from '../../fechas'
import { paraTrazar, plegadoInicial, type OrganigramaApi, type Vista } from './datos'
import { trazar, type Trazado } from './trazado'
import { abrirHasta, notasFuncionales, resumenDeCambios, columnasDe, trazarRelaciones, vecinos, VISTAS, type HistoricaApi, type OtraEntidad, type RelacionesApi, type VersionApi } from './vistas'
import { dicePersonalizado, notasPersonalizadas, personalizar } from './personalizada'
import { useMias } from './usarMias'
import { rutaOrganigrama, useLectura } from './usarOrganigrama'

const VACIO: ReadonlySet<number> = new Set()
/** Con más cambios que estos no se abren sus ramas: el dibujo dejaría de caber. */
const SE_ABREN = 60

export function useLamina({ raiz, datos, vista, version, elegido, columnas }: {
  raiz: { id: number; nombre: string; siglas: string } | null; datos: OrganigramaApi | null; vista: Vista; version: number; elegido: number | null
  /** Cuántas cajas por fila en la interinstitucional; sin decirlo, según cuántas haya. */
  columnas?: number
}) {
  const id = raiz?.id ?? null, base = id === null ? null : rutaOrganigrama(id)
  const mias = useMias(base, vista === 'personalizada'), { ajuste } = mias, propia = vista === 'personalizada'
  const relaciones = useLectura<RelacionesApi>(vista === 'funcional' || vista === 'interinstitucional' || (propia && ajuste.debajo !== 'nada') ? base && `${base}/relaciones` : null, version)
  const lista = useLectura<{ versiones: VersionApi[] }>(vista === 'historica' ? base && `${base}/versiones` : null, version)
  const versiones = lista.datos?.versiones ?? null
  // Lo elegido vale solo para esta entidad. De entrada, la más reciente contra la anterior; si es la única, contra la de hoy.
  const [elige, setElige] = useState<{ id: number | null; cual: number; contra: number | null }>({ id: null, cual: 0, contra: null })
  const cual = elige.id === id ? elige.cual : versiones?.[0]?.id ?? 0
  const contra = elige.id === id ? elige.contra : versiones?.[1]?.id ?? 0
  const elegir = useCallback((c: number, k: number | null) => setElige({ id, cual: c, contra: k === c ? null : k }), [id])
  const historica = useLectura<HistoricaApi>(versiones?.length ? `${base}/versiones/${cual}${contra === null ? '' : `?contra=${contra}`}` : null, version)

  const recorte = useMemo(() => (propia && datos && mias.vistas ? personalizar(datos, ajuste) : null), [propia, datos, mias.vistas, ajuste])
  const d = useMemo<OrganigramaApi | null>(() => (propia ? recorte?.d ?? null : vista !== 'historica' ? datos : datos && historica.datos ? { ...datos, ...historica.datos.dibujo, fuera: [] } : null), [propia, recorte, vista, datos, historica.datos])
  const cambios = vista === 'historica' ? historica.datos?.cambios ?? null : null
  const cambiadas = useMemo(() => new Set(Object.keys(cambios?.notas ?? {}).map(Number)), [cambios])

  // Lo plegado se decide al abrir otra entidad u otra estructura, no en cada relectura: no deshace lo que la persona abrió. Se
  // fija DURANTE el render para que el primer encuadre ya mida lo plegado.
  const clave = vista === 'historica' ? `${id}:${cual}:${contra}` : propia ? `${id}:mia:${mias.n}:${ajuste.desde}` : `${id}`
  const [plegados, setPlegados] = useState<Record<string, ReadonlySet<number>>>({})
  if (d && id !== null && !plegados[clave]) {
    const s = propia && mias.guardada && mias.guardada.ajuste.desde === ajuste.desde ? new Set(ajuste.plegados) : plegadoInicial(d.cabezas)
    setPlegados((v) => ({ ...v, [clave]: cambiadas.size && cambiadas.size <= SE_ABREN ? abrirHasta(d.cabezas, s, cambiadas) : s }))
  }
  const s = plegados[clave] ?? VACIO
  const plegar = useCallback((x: Set<number>) => setPlegados((v) => ({ ...v, [clave]: x })), [clave])

  const r = relaciones.datos
  const { t, cajas } = useMemo<{ t: Trazado | null; cajas: ReadonlyMap<number, OtraEntidad> | null }>(() => {
    if (vista === 'interinstitucional') return raiz && r ? trazarRelaciones(raiz, r, columnas ?? columnasDe(r)) : { t: null, cajas: null }
    if (!d || (vista === 'funcional' && !r)) return { t: null, cajas: null }
    const notas = vista === 'funcional' ? notasFuncionales(d, r!) : propia ? notasPersonalizadas(datos!, r, ajuste.debajo) : cambios ? new Map(Object.entries(cambios.notas).map(([k, n]) => [Number(k), [n.texto]])) : undefined
    return { t: trazar(paraTrazar(d, vista, s, notas)), cajas: null }
  }, [vista, propia, datos, ajuste.debajo, raiz, r, d, s, cambios, columnas])

  const cerca = useMemo(() => ((vista === 'funcional' || (propia && (ajuste.debajo === 'relaciones' || ajuste.debajo === 'ambos'))) && r ? vecinos(r.internas) : null), [vista, propia, ajuste.debajo, r])
  const enlaces = useMemo(() => {
    if (!cerca || elegido === null || !t) return undefined
    const visibles = new Set(t.cajas.map((c) => c.id))
    return [...(cerca.get(elegido) ?? [])].filter((x) => visibles.has(x)).map((x) => [elegido, x] as const)
  }, [cerca, elegido, t])
  const resaltadas = useMemo(() => (enlaces ? new Set(enlaces.map((e) => e[1])) : cambiadas), [enlaces, cambiadas])

  // En la interinstitucional no hay árbol: se buscan las entidades de las cajas.
  const dibujada = useMemo<OrganigramaApi | null>(() => (d && cajas ? { ...d, cabezas: [], leyenda: [], fuera: [], adscritos: [...cajas].map(([k, e]) => ({ id: k, nombre: e.nombre, siglas: e.siglas, propio: false })) } : d), [d, cajas])
  const lecturas = [relaciones, lista, historica, mias], conError = lecturas.find((x) => x.error)
  const cuantas = new Set([...(cajas?.values() ?? [])].map((e) => e.nombre)).size, elegida = versiones?.find((v) => v.id === cual)
  const dice = cajas ? `Se relaciona con ${cuantas} ${cuantas === 1 ? 'entidad' : 'entidades'} según las normas cargadas` : recorte ? dicePersonalizado(recorte)
    : vista === 'historica' && historica.datos ? `${historica.datos.organos} ${historica.datos.organos === 1 ? 'órgano' : 'órganos'} · ${!elegida ? 'La estructura de hoy' : elegida.vigente_desde ? `Desde el ${fechaLarga(elegida.vigente_desde)}` : 'El documento cargado no dice desde cuándo rige'}${cambios ? ` · Frente a la otra: ${resumenDeCambios(cambios) || 'no cambió ningún órgano'}` : ''}` : ''
  return {
    dice, mias, recorte, conNotas: vista === 'funcional' || (propia && ajuste.debajo !== 'nada'), d: dibujada, t, cajas, plegados: s, plegar, enlaces, resaltadas, cambios, versiones, cual, contra, elegir,
    sinEncargo: vista === 'funcional' && r && d ? t?.cajas.filter((c) => !r.encargos[c.id]).length ?? 0 : 0,
    clave: `${vista}:${clave}`, nombre: VISTAS.find((v) => v[0] === vista)!, error: conError?.error ?? '', reintentar: conError?.reintentar,
  }
}
