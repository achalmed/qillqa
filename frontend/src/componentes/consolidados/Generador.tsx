/**
 * EL GENERADOR de consolidados, en pasos (rediseño del 2026-11-08; Edison: «más agradables, intuitivos, interactivos y fáciles
 * de manejar»): 1 la fuente, 2 las columnas, 3 los filtros, 4 agrupar y cruzar, 5 el orden y 6 la presentación (2026-11-18:
 * el gráfico, los totales, los nombres cortos y el anexo; `Presentacion.tsx`). Cada paso dice en una línea lo que
 * tiene elegido y se abre para cambiarlo; la página recalcula sola a su lado (vista previa en vivo). No calcula nada: arma la
 * configuración que el motor ejecuta (`POST /api/consolidados/ejecutar`) y que se guarda con nombre.
 *
 * Fase 3 del plan de los filtros (2026-11-10): en el paso 1, las PLANTILLAS de la fuente elegida (los consolidados
 * predefinidos) como punto de partida; en el paso 3, el panel común de filtros de Tiqsi (las facetas de las columnas que se
 * muestran, con sus conteos del servidor) y, aparte, las condiciones fijas escritas a mano; en el paso 4, un cruce que suma.
 *
 * EL ÚNICO PANEL DE FILTROS (2026-11-12, Edison: «los filtros de CUI que se usan para oficios con varios CUI deben fusionarse
 * por completo con el panel de filtros de la izquierda (uno solo, no dos lugares), y agruparse jerárquicamente según los
 * lineamientos oficiales»): la fuente declara su catálogo (Tiqsi `Fuente.facetas`) y el panel lo ofrece siempre, por grupo
 * y sección con sus nombres oficiales (en las fichas de caso, los de la ficha del SSI del MEF: punku/catalogo_mef.py), aunque
 * la tabla no muestre esa columna; el oficio con varios CUI lleva lo que este panel deja.
 */
import { useMemo, useState, type ReactNode } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Checkbox from '@mui/material/Checkbox'
import Collapse from '@mui/material/Collapse'
import Switch from '@mui/material/Switch'
import FormControlLabel from '@mui/material/FormControlLabel'
import IconButton from '@mui/material/IconButton'
import InputAdornment from '@mui/material/InputAdornment'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import AddIcon from '@mui/icons-material/Add'
import CheckIcon from '@mui/icons-material/Check'
import CloseIcon from '@mui/icons-material/Close'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import SearchIcon from '@mui/icons-material/Search'
import { FiltrosFacetados, ListaCatalogo, PALETA, resumenFacetas } from '@qillqa/tiqsi'
import { MODULO, enFrase, operadoresPara, textoFiltro, type Configuracion, type Ejecucion, type Filtro, type Fuente, type Predefinido } from '../../consolidados'
import { breve } from './piezas'
import Presentacion, { resumenPresentacion } from './Presentacion'
import ElegirDeCatalogo from './ElegirDeCatalogo'

interface Props {
  fuentes: Fuente[]
  config: Configuracion
  etiquetaOperador: Record<string, string>
  granularidades: string[]
  alCambiar: (c: Configuracion) => void
  /** El último resultado (sus facetas y conteos alimentan el panel de filtros). */
  ej?: Ejecucion | null
  /** Los consolidados predefinidos: los de la fuente elegida se ofrecen como plantillas. */
  plantillas?: Predefinido[]
  alUsarPlantilla?: (p: Predefinido) => void
}

const GRANULARIDAD: Record<string, string> = { dia: 'Por día', mes: 'Por mes', trimestre: 'Por trimestre', anio: 'Por año' }
type Paso = 'fuente' | 'columnas' | 'filtros' | 'agrupar' | 'orden' | 'presentacion'

/** Un paso: su número (o la marca de hecho), su nombre, lo elegido en una línea y, abierto, lo que se cambia. */
function PasoGenerador({ n, titulo, resumen, abierto, hecho, alAlternar, children }: {
  n: number; titulo: string; resumen: string; abierto: boolean; hecho: boolean; alAlternar: () => void; children: ReactNode
}) {
  return (
    <Box sx={{ borderTop: n > 1 ? '1px solid' : 'none', borderColor: 'divider' }}>
      <ButtonBase onClick={alAlternar} focusRipple sx={{ width: '100%', justifyContent: 'flex-start', textAlign: 'left', gap: 1.5, px: 2, py: 1.5 }}>
        <Box sx={{ width: 26, height: 26, borderRadius: '50%', display: 'grid', placeItems: 'center', flexShrink: 0, fontSize: 13, fontWeight: 700,
          color: hecho || abierto ? PALETA.sobrePrimario ?? '#fff' : 'text.secondary', bgcolor: hecho || abierto ? PALETA.acento : 'action.selected' }}>
          {hecho && !abierto ? <CheckIcon sx={{ fontSize: 16 }} /> : n}
        </Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography sx={{ fontWeight: 600, fontSize: 14 }}>{titulo}</Typography>
          {!abierto && <Typography variant="caption" color="text.secondary" noWrap component="div">{resumen}</Typography>}
        </Box>
        <ExpandMoreIcon fontSize="small" sx={{ color: 'text.secondary', transform: abierto ? 'rotate(180deg)' : 'none', transition: '.2s' }} />
      </ButtonBase>
      <Collapse in={abierto} unmountOnExit><Box sx={{ px: 2, pb: 2, pl: { xs: 2, sm: 7 } }}>{children}</Box></Collapse>
    </Box>
  )
}

export default function Generador({ fuentes, config, etiquetaOperador, granularidades, alCambiar, ej, plantillas = [], alUsarPlantilla }: Props) {
  const fuente = fuentes.find((f) => f.clave === config.fuente)
  const [abierto, setAbierto] = useState<Paso | null>(fuente ? 'filtros' : 'fuente')
  const [nuevo, setNuevo] = useState<Filtro>({ campo: '', op: 'contiene', valor: '' })
  const [qColumnas, setQColumnas] = useState('')
  // Lo que se elige de una lista (un catálogo) o con el interruptor del último periodo no es «a mano» (2026-11-19).
  const esElegido = (f: Filtro) => f.op === 'ultimo' || (f.op === 'en' && Boolean(f.etiquetas?.length) && Boolean(fuente?.campos.find((c) => c.clave === f.campo)?.catalogo))
  const [aMano, setAMano] = useState(config.filtros.some((f) => !esElegido(f)))
  const deFuente = (clave: string) => plantillas.filter((p) => p.configuracion.fuente === clave && p.disponible)
  // Las facetas solo si el resultado es de esta misma fuente (al cambiarla, el anterior aún no se reemplaza).
  const resultado = ej && ej.fuente.clave === config.fuente ? ej.resultado : null
  const seleccion = config.facetas ?? {}
  const puestas = resultado?.facetas ? resumenFacetas(resultado.facetas, seleccion) : []
  const alternar = (p: Paso) => setAbierto((a) => (a === p ? null : p))
  const campos = fuente?.campos ?? []
  const campo = (k: string) => campos.find((c) => c.clave === k)
  const numericos = useMemo(() => campos.filter((c) => c.tipo === 'numero' || c.tipo === 'monto'), [campos])
  const agrupables = useMemo(() => campos.filter((c) => c.agrupable), [campos])
  const plano = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  const camposVisibles = qColumnas.trim() ? campos.filter((c) => plano(c.etiqueta).includes(plano(qColumnas.trim()))) : campos

  const cambiarFuente = (clave: string) => {
    const f = fuentes.find((x) => x.clave === clave)
    if (!f) return
    alCambiar({ ...config, fuente: clave, columnas: [...f.predeterminadas], filtros: [], agrupar: null, cruce: null, agregados: [], orden_manual: [],
      orden: f.orden ? [{ campo: f.orden.replace(/^-/, ''), descendente: f.orden.startsWith('-') }] : [], facetas: {}, facetas_universo: false })
    // Con plantillas, el paso 1 sigue abierto para ofrecerlas; sin ellas, a los filtros.
    setAbierto(deFuente(clave).length ? 'fuente' : 'filtros')
  }
  const alternarColumna = (k: string) => {
    const hay = config.columnas.includes(k)
    alCambiar({ ...config, columnas: hay ? config.columnas.filter((x) => x !== k) : campos.map((c) => c.clave).filter((c) => c === k || config.columnas.includes(c)) })
  }
  const agregarFiltro = () => {
    if (!nuevo.campo) return
    const c = campo(nuevo.campo)
    let valor: unknown = nuevo.valor
    if (nuevo.op === 'en') valor = String(nuevo.valor ?? '').split(',').map((x) => x.trim()).filter(Boolean)
    if (nuevo.op === 'entre') valor = String(nuevo.valor ?? '').split(/\s*(?:;|\.\.|–| a )\s*/).slice(0, 2)
    if (nuevo.op === 'vacio' || nuevo.op === 'no_vacio' || nuevo.op === 'ultimo') valor = undefined
    alCambiar({ ...config, filtros: [...config.filtros, { campo: nuevo.campo, op: nuevo.op, ...(valor === undefined ? {} : { valor }) }] })
    setNuevo({ campo: nuevo.campo, op: c ? operadoresPara(c.tipo)[0] : 'contiene', valor: '' })
  }
  // Elegir de un catálogo reemplaza lo elegido antes en ese campo; el último periodo se pone o se quita (2026-11-19).
  const deCatalogo = campos.filter((c) => c.catalogo && c.filtrable)
  const ponerElegido = (clave: string, f: Filtro | null) =>
    alCambiar({ ...config, filtros: [...config.filtros.filter((x) => !(x.campo === clave && x.op === 'en')), ...(f ? [f] : [])] })
  const periodo = fuente?.periodo && fuente.series?.length ? fuente.periodo : ''
  const conUltimo = Boolean(periodo) && config.filtros.some((f) => f.campo === periodo && f.op === 'ultimo')
  const alternarUltimo = (si: boolean) =>
    alCambiar({ ...config, filtros: [...config.filtros.filter((f) => !(f.campo === periodo && f.op === 'ultimo')), ...(si ? [{ campo: periodo, op: 'ultimo' }] : [])] })
  const tipoNuevo = campo(nuevo.campo)?.tipo ?? 'texto'
  const sinValor = nuevo.op === 'vacio' || nuevo.op === 'no_vacio' || nuevo.op === 'ultimo'
  const et = (k: string) => campo(k)?.etiqueta ?? k

  return (
    <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2.5, bgcolor: 'background.paper', overflow: 'hidden' }}>
      <PasoGenerador n={1} titulo="Fuente" hecho={Boolean(fuente)} abierto={abierto === 'fuente'} alAlternar={() => alternar('fuente')}
        resumen={fuente ? `${fuente.nombre} · ${MODULO[fuente.modulo] ?? fuente.modulo}` : 'Elija de dónde salen los datos'}>
        <ListaCatalogo buscar={false} alElegir={(i) => cambiarFuente(i.clave)}
          items={fuentes.map((f) => ({ clave: f.clave, titulo: f.nombre, descripcion: breve(f.descripcion), grupo: MODULO[f.modulo] ?? f.modulo, meta: `${f.campos.length} campos`, activo: f.clave === config.fuente }))} />
        {fuente && alUsarPlantilla && deFuente(fuente.clave).length > 0 && (
          <Box sx={{ mt: 1.5 }}>
            <Typography variant="caption" color="text.secondary" component="div" sx={{ fontWeight: 600, mb: 0.5 }}>
              Empezar desde una plantilla de {enFrase(fuente.nombre)}
            </Typography>
            <ListaCatalogo buscar={false} alElegir={(i) => { const p = deFuente(fuente.clave).find((x) => x.clave === i.clave); if (p) { alUsarPlantilla(p); setAbierto('filtros') } }}
              items={deFuente(fuente.clave).map((p) => ({ clave: p.clave, titulo: p.nombre, descripcion: breve(p.descripcion) }))} />
          </Box>
        )}
      </PasoGenerador>

      {fuente && (
        <>
          <PasoGenerador n={2} titulo="Columnas" hecho={config.columnas.length > 0} abierto={abierto === 'columnas'} alAlternar={() => alternar('columnas')}
            resumen={`${config.columnas.length} de ${campos.length}: ${config.columnas.map(et).join(', ')}`}>
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center', mb: 1 }}>
              <TextField size="small" value={qColumnas} onChange={(e) => setQColumnas(e.target.value)} placeholder="Buscar una columna" sx={{ flex: '1 1 200px' }}
                InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> }} />
              <Button size="small" onClick={() => alCambiar({ ...config, columnas: [...fuente.predeterminadas] })}>Predeterminadas</Button>
              <Button size="small" onClick={() => alCambiar({ ...config, columnas: campos.map((c) => c.clave) })}>Todas</Button>
              <Button size="small" onClick={() => alCambiar({ ...config, columnas: [] })}>Ninguna</Button>
            </Box>
            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 220px), 1fr))', maxHeight: 320, overflow: 'auto' }}>
              {camposVisibles.map((c) => (
                <Tooltip key={c.clave} title={[c.procedencia ? `Procedencia: ${c.procedencia}` : '', `Tipo: ${c.tipo}`].filter(Boolean).join(' · ')} placement="top-start" enterDelay={500}>
                  <FormControlLabel sx={{ m: 0, minWidth: 0 }} control={<Checkbox size="small" checked={config.columnas.includes(c.clave)} onChange={() => alternarColumna(c.clave)} />}
                    label={<Typography variant="body2" noWrap>{c.etiqueta}</Typography>} />
                </Tooltip>
              ))}
            </Box>
          </PasoGenerador>

          <PasoGenerador n={3} titulo="Filtros" hecho={config.filtros.length > 0 || puestas.length > 0} abierto={abierto === 'filtros'} alAlternar={() => alternar('filtros')}
            resumen={[...config.filtros.map((f) => textoFiltro(f, fuente, etiquetaOperador)), ...puestas.map((p) => p.texto)].join(' · ') || 'Todos los registros'}>
            {/* Lo que se elige de una lista (las variables del Observatorio) y el último periodo de cada serie (2026-11-19). */}
            {(deCatalogo.length > 0 || periodo) && (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5, mb: 1.5, pb: 1, borderBottom: '1px solid', borderColor: 'divider' }}>
                {deCatalogo.map((c) => (
                  <ElegirDeCatalogo key={c.clave} campo={c} fuentes={fuentes} alCambiar={(f) => ponerElegido(c.clave, f)}
                    filtro={config.filtros.find((f) => f.campo === c.clave && f.op === 'en')} />
                ))}
                {periodo && (
                  <FormControlLabel sx={{ m: 0 }} control={<Switch size="small" checked={conUltimo} onChange={(e) => alternarUltimo(e.target.checked)} />}
                    label={<Typography variant="body2">Solo el último año disponible de cada serie <Typography component="span" variant="caption" color="text.secondary">(avanza solo cuando llega el siguiente)</Typography></Typography>} />
                )}
              </Box>
            )}
            {/* El panel común de filtros: las facetas de las columnas que se muestran, con cuántos registros deja cada opción. */}
            {resultado?.facetas?.length ? (
              <FiltrosFacetados facetas={resultado.facetas} conteos={resultado.conteos} seleccion={seleccion}
                alCambiar={(sel) => alCambiar({ ...config, facetas: sel })} universo={Boolean(config.facetas_universo)}
                alCambiarUniverso={(u) => alCambiar({ ...config, facetas_universo: u })} />
            ) : (
              <Typography variant="caption" color="text.secondary" component="div">
                {resultado ? 'Las columnas elegidas no tienen datos para filtrar: añada columnas en el paso 2.' : 'Los filtros aparecen con la tabla.'}
              </Typography>
            )}
            {/* Las condiciones FIJAS, escritas a mano (contiene, desde, entre…): se suman a lo elegido arriba. */}
            <Box sx={{ mt: 1.5, pt: 1, borderTop: '1px solid', borderColor: 'divider' }}>
              <Button size="small" color="inherit" onClick={() => setAMano((v) => !v)} endIcon={<ExpandMoreIcon fontSize="small" sx={{ transform: aMano ? 'rotate(180deg)' : 'none', transition: '.2s' }} />}
                sx={{ textTransform: 'none', px: 0.5 }}>
                Condiciones escritas a mano{config.filtros.length ? ` (${config.filtros.length})` : ''}
              </Button>
              <Collapse in={aMano} unmountOnExit>
                {config.filtros.length > 0 && (
                  <Typography variant="caption" color="text.secondary" component="div" sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 0.5, my: 0.75 }}>
                    {config.filtros.map((f, i) => (
                      <Box key={i} component="span" sx={{ display: 'inline-flex', alignItems: 'center' }}>
                        {i > 0 && <Box component="span" sx={{ opacity: 0.5, mr: 0.5 }}>·</Box>}
                        {textoFiltro(f, fuente, etiquetaOperador)}
                        <IconButton size="small" aria-label={`Quitar la condición ${textoFiltro(f, fuente, etiquetaOperador)}`} sx={{ p: 0.25, ml: 0.25 }}
                          onClick={() => alCambiar({ ...config, filtros: config.filtros.filter((_, j) => j !== i) })}>
                          <CloseIcon sx={{ fontSize: 13 }} />
                        </IconButton>
                      </Box>
                    ))}
                  </Typography>
                )}
                <Box sx={{ display: 'grid', gap: 1, mt: 0.75, gridTemplateColumns: { xs: '1fr', sm: 'minmax(0, 1.2fr) minmax(0, 0.8fr)' } }}>
                  <TextField select size="small" label="Campo" value={nuevo.campo} onChange={(e) => { const c = campo(e.target.value); setNuevo({ campo: e.target.value, op: c ? operadoresPara(c.tipo)[0] : 'contiene', valor: '' }) }}>
                    {campos.filter((c) => c.filtrable).map((c) => <MenuItem key={c.clave} value={c.clave}>{c.etiqueta}</MenuItem>)}
                  </TextField>
                  <TextField select size="small" label="Condición" value={nuevo.op} onChange={(e) => setNuevo({ ...nuevo, op: e.target.value })} disabled={!nuevo.campo}>
                    {operadoresPara(tipoNuevo).map((op) => <MenuItem key={op} value={op}>{etiquetaOperador[op] ?? op}</MenuItem>)}
                  </TextField>
                  {!sinValor && (
                    <TextField size="small" label={nuevo.op === 'en' ? 'Valores, separados por coma' : nuevo.op === 'entre' ? 'Desde; hasta' : 'Valor'} disabled={!nuevo.campo}
                      value={String(nuevo.valor ?? '')} onChange={(e) => setNuevo({ ...nuevo, valor: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') agregarFiltro() }}
                      type={tipoNuevo === 'fecha' && nuevo.op !== 'entre' ? 'date' : 'text'} InputLabelProps={tipoNuevo === 'fecha' ? { shrink: true } : undefined}
                      sx={{ gridColumn: { sm: '1 / 2' } }} />
                  )}
                  <Button variant="outlined" startIcon={<AddIcon />} onClick={agregarFiltro} disabled={!nuevo.campo || (!sinValor && !String(nuevo.valor ?? '').trim())} sx={{ justifySelf: 'start' }}>Añadir</Button>
                </Box>
              </Collapse>
            </Box>
          </PasoGenerador>

          <PasoGenerador n={4} titulo="Agrupar y cruzar" hecho={Boolean(config.agrupar || config.cruce)} abierto={abierto === 'agrupar'} alAlternar={() => alternar('agrupar')}
            resumen={[config.agrupar ? `Por ${enFrase(et(config.agrupar.campo))}${config.agrupar.sumar?.length ? `, sumando ${enFrase(et(config.agrupar.sumar[0]))}` : ''}` : 'Sin agrupar',
              config.cruce ? `cruce ${enFrase(et(config.cruce.filas))} × ${enFrase(et(config.cruce.columnas))}${config.cruce.sumar ? `, sumando ${enFrase(et(config.cruce.sumar))}` : ''}` : ''].filter(Boolean).join(' · ')}>
            <Box sx={{ display: 'grid', gap: 1, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
              <TextField select size="small" label="Agrupar por" value={config.agrupar?.campo ?? ''} onChange={(e) => alCambiar({ ...config, agrupar: e.target.value ? { ...(config.agrupar ?? {}), campo: e.target.value, granularidad: campo(e.target.value)?.tipo === 'fecha' ? (config.agrupar?.granularidad || 'mes') : '' } : null })}>
                <MenuItem value="">Sin agrupar</MenuItem>
                {agrupables.map((c) => <MenuItem key={c.clave} value={c.clave}>{c.etiqueta}</MenuItem>)}
              </TextField>
              {config.agrupar && campo(config.agrupar.campo)?.tipo === 'fecha' ? (
                <TextField select size="small" label="Periodo" value={config.agrupar.granularidad ?? 'mes'} onChange={(e) => alCambiar({ ...config, agrupar: { ...config.agrupar!, granularidad: e.target.value } })}>
                  {granularidades.map((g) => <MenuItem key={g} value={g}>{GRANULARIDAD[g] ?? g}</MenuItem>)}
                </TextField>
              ) : (
                <TextField select size="small" label="Sumar" value={config.agrupar?.sumar?.[0] ?? ''} disabled={!config.agrupar || !numericos.length} onChange={(e) => alCambiar({ ...config, agrupar: { ...config.agrupar!, sumar: e.target.value ? [e.target.value] : [] } })}>
                  <MenuItem value="">Solo contar</MenuItem>
                  {numericos.map((c) => <MenuItem key={c.clave} value={c.clave}>{c.etiqueta}</MenuItem>)}
                </TextField>
              )}
              <TextField select size="small" label="Cruzar: filas" value={config.cruce?.filas ?? ''} onChange={(e) => alCambiar({ ...config, cruce: e.target.value ? { filas: e.target.value, columnas: config.cruce?.columnas || agrupables.find((c) => c.clave !== e.target.value)?.clave || '', granularidad: 'mes' } : null })}>
                <MenuItem value="">Sin cruce</MenuItem>
                {agrupables.map((c) => <MenuItem key={c.clave} value={c.clave}>{c.etiqueta}</MenuItem>)}
              </TextField>
              <TextField select size="small" label="Cruzar: columnas" value={config.cruce?.columnas ?? ''} disabled={!config.cruce} onChange={(e) => alCambiar({ ...config, cruce: { ...config.cruce!, columnas: e.target.value } })}>
                {agrupables.map((c) => <MenuItem key={c.clave} value={c.clave}>{c.etiqueta}</MenuItem>)}
              </TextField>
              {/* Un cruce que SUMA (2026-11-10): cada celda, la suma del monto; sin elegir, cuántos registros. */}
              <TextField select size="small" label="En cada celda del cruce" value={config.cruce?.sumar ?? ''} disabled={!config.cruce || !numericos.length}
                onChange={(e) => alCambiar({ ...config, cruce: { ...config.cruce!, sumar: e.target.value || undefined } })} sx={{ gridColumn: { sm: '1 / -1' } }}>
                <MenuItem value="">Cuántos registros</MenuItem>
                {/* Una cifra que no se suma (una serie): una por celda, sin «suma de» (2026-11-19). */}
                {numericos.map((c) => <MenuItem key={c.clave} value={c.clave}>{c.sumable === false ? `${c.etiqueta} (una por celda)` : `Suma de ${enFrase(c.etiqueta)}`}</MenuItem>)}
              </TextField>
            </Box>
          </PasoGenerador>

          <PasoGenerador n={5} titulo="Orden" hecho={config.orden.length > 0} abierto={abierto === 'orden'} alAlternar={() => alternar('orden')}
            resumen={`${config.orden.length ? config.orden.map((o) => `${et(o.campo)} ${o.descendente ? '↓' : '↑'}`).join(', ') : 'El de la fuente'} · hasta ${config.limite} filas`}>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
              {config.orden.map((o, i) => (
                <Box key={i} sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                  <TextField select size="small" value={o.campo} onChange={(e) => alCambiar({ ...config, orden: config.orden.map((x, j) => (j === i ? { ...x, campo: e.target.value } : x)) })} sx={{ flex: 1, minWidth: 0 }}>
                    {campos.map((c) => <MenuItem key={c.clave} value={c.clave}>{c.etiqueta}</MenuItem>)}
                  </TextField>
                  <Button size="small" onClick={() => alCambiar({ ...config, orden: config.orden.map((x, j) => (j === i ? { ...x, descendente: !x.descendente } : x)) })} sx={{ flexShrink: 0 }}>{o.descendente ? 'Mayor primero' : 'Menor primero'}</Button>
                  <IconButton size="small" onClick={() => alCambiar({ ...config, orden: config.orden.filter((_, j) => j !== i) })} aria-label="Quitar este criterio"><DeleteOutlineIcon fontSize="small" /></IconButton>
                </Box>
              ))}
              <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
                <Button size="small" startIcon={<AddIcon />} disabled={config.orden.length >= 4 || !campos.length} onClick={() => alCambiar({ ...config, orden: [...config.orden, { campo: campos[0].clave }] })}>Añadir criterio</Button>
                <TextField size="small" type="number" label="Hasta cuántas filas" value={config.limite} onChange={(e) => alCambiar({ ...config, limite: Math.max(1, Math.min(5000, Number(e.target.value) || 500)) })} sx={{ width: 160, ml: 'auto' }} />
              </Box>
            </Box>
          </PasoGenerador>

          <PasoGenerador n={6} titulo="Presentación" hecho={Boolean(config.grafico || config.anexo || config.cruce?.titulo || config.cruce?.nombres)} abierto={abierto === 'presentacion'}
            alAlternar={() => alternar('presentacion')} resumen={resumenPresentacion(config)}>
            <Presentacion config={config} ej={ej} alCambiar={alCambiar} />
          </PasoGenerador>
        </>
      )}
    </Box>
  )
}
