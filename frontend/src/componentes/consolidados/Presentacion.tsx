/**
 * EL PASO «PRESENTACIÓN» DEL GENERADOR (2026-11-18). Edison, al ver que el informe de la educación pública salió de un guion
 * fuera de Qillqa: «que el consolidado tenga esas capacidades… y mejor todavía». Aquí se elige, con los valores reales del
 * cruce, lo mismo que lleva ese informe: el gráfico (barras, apiladas, líneas, combinado con eje derecho, horizontales de mayor
 * a menor; los tipos son las clases de figura de datafw, el idioma de Data Studio), qué series se dibujan y qué se quita, una línea de referencia (la meta del 6 % del PBI), el título del
 * cuadro, sus totales, los nombres cortos de sus columnas y si los registros van como anexo del PDF. El dibujo lo hace el
 * servidor (servicios/graficos.py): el mismo en la pantalla y en el PDF.
 */
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import FormControlLabel from '@mui/material/FormControlLabel'
import IconButton from '@mui/material/IconButton'
import MenuItem from '@mui/material/MenuItem'
import Switch from '@mui/material/Switch'
import TextField from '@mui/material/TextField'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import AddIcon from '@mui/icons-material/Add'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import { OPERACIONES, TIPOS_GRAFICO, configConGraficos, graficosDeConfig, type Calculada, type Configuracion, type Ejecucion, type Grafico, type TipoGrafico } from '../../consolidados'

const TOTALES = [
  { valor: 'ambos', etiqueta: 'Columna y fila Total' }, { valor: 'filas', etiqueta: 'Solo la columna Total' },
  { valor: 'columnas', etiqueta: 'Solo la fila Total' }, { valor: 'ninguno', etiqueta: 'Sin totales (años o variables distintas)' },
]

/** Una lista que se elige marcando (varios valores): el texto elegido en una línea; vacío, «todas». */
function Varios({ etiqueta, opciones, valor, alCambiar, vacio = 'Todas' }: {
  etiqueta: string; opciones: string[]; valor: string[]; alCambiar: (v: string[]) => void; vacio?: string
}) {
  return (
    <TextField select size="small" fullWidth label={etiqueta} value={valor}
      SelectProps={{ multiple: true, displayEmpty: true, renderValue: (v) => ((v as string[]).length ? (v as string[]).join(' · ') : vacio) }}
      InputLabelProps={{ shrink: true }}
      onChange={(e) => alCambiar(typeof e.target.value === 'string' ? e.target.value.split(',') : (e.target.value as unknown as string[]))}>
      {opciones.map((o) => <MenuItem key={o} value={o} dense>{o}</MenuItem>)}
    </TextField>
  )
}

/** Lo elegido, en una línea (el resumen del paso cerrado). */
export function resumenPresentacion(c: Configuracion): string {
  const g = graficosDeConfig(c)
  const t = (x: Grafico) => TIPOS_GRAFICO.find((y) => y.valor === x.tipo)?.etiqueta.toLowerCase() ?? x.tipo
  return [g.length ? `${g.length === 1 ? 'Un gráfico' : `${g.length} gráficos`}: ${g.map(t).join(', ')}` : 'Sin gráfico propio',
    c.cruce?.totales === 'ninguno' ? 'cuadro sin totales' : '', c.cruce?.ordenar_por ? `ordenado por ${c.cruce.nombres?.[c.cruce.ordenar_por] || (c.cruce.ordenar_por === '_total' ? 'el total' : c.cruce.ordenar_por)}` : '',
    c.cruce?.referencia ? `${c.cruce.referencia} destacado` : '', c.cruce?.calculadas?.length ? `${c.cruce.calculadas.length} calculada${c.cruce.calculadas.length > 1 ? 's' : ''}` : '',
    c.anexo ? 'registros como anexo' : ''].filter(Boolean).join(' · ')
}

export default function Presentacion({ config, ej, alCambiar }: { config: Configuracion; ej?: Ejecucion | null; alCambiar: (c: Configuracion) => void }) {
  const r = ej && ej.fuente.clave === config.fuente ? ej.resultado : null
  const cruce = r?.cruce
  const filas = cruce?.filas.map((f) => f.valor) ?? []
  const columnas = cruce?.columnas.map((x) => x.valor) ?? []
  const lista = graficosDeConfig(config)
  const poner = (i: number, cambio: Partial<Grafico>) => alCambiar(configConGraficos(config, lista.map((g, j) => (j === i ? { ...g, ...cambio } : g))))
  const quitar = (i: number) => alCambiar(configConGraficos(config, lista.filter((_, j) => j !== i)))
  const agregar = () => alCambiar(configConGraficos(config, [...lista, { tipo: 'barras', desde: cruce ? 'cruce' : 'grupos', eje: 'columnas' }]))
  const cruceCfg = config.cruce
  const cifras = Boolean(cruce?.cifras)
  const corto = (v: string) => cruceCfg?.nombres?.[v] || v
  const calculadas = cruceCfg?.calculadas ?? []
  // Las columnas reales (sin las calculadas): con ellas se calcula una nueva.
  const reales = cruce?.columnas.filter((x) => !x.calculada).map((x) => x.valor) ?? []
  const ponerCalculada = (i: number, cambio: Partial<Calculada>) => ponerCruce({ calculadas: calculadas.map((c, j) => (j === i ? { ...c, ...cambio } : c)) })
  const ponerCruce = (cambio: Partial<NonNullable<Configuracion['cruce']>>) => cruceCfg && alCambiar({ ...config, cruce: { ...cruceCfg, ...cambio } })
  const nombres = cruceCfg?.nombres ?? {}
  // Los nombres cortos se ofrecen para la dimensión más corta del cruce (las variables o los años, no 25 departamentos).
  const conNombre = columnas.length && columnas.length <= 12 ? columnas : filas.length <= 12 ? filas : []

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      {!cruce && !r?.grupos && (
        <Typography variant="body2" color="text.secondary">Para dibujar, agrupe o cruce en el paso 4: el gráfico sale de esa tabla.</Typography>
      )}
      {lista.map((g, i) => {
        const series = g.eje === 'filas' ? filas : columnas
        const categorias = g.eje === 'filas' ? columnas : filas
        return (
          <Box key={i} sx={{ display: 'grid', gap: 1.25, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, p: 1.5, border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
            <Box sx={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: 1 }}>
              <Typography sx={{ fontWeight: 600, fontSize: 13, flex: 1 }}>{lista.length > 1 ? `Gráfico ${i + 1}` : 'Gráfico'}</Typography>
              <Tooltip title="Quitar este gráfico"><IconButton size="small" onClick={() => quitar(i)} aria-label="Quitar este gráfico"><DeleteOutlineIcon fontSize="small" /></IconButton></Tooltip>
            </Box>
            <TextField select size="small" label="Tipo" value={g.tipo} onChange={(e) => poner(i, { tipo: e.target.value as TipoGrafico })}>
              {TIPOS_GRAFICO.map((t) => <MenuItem key={t.valor} value={t.valor}>{t.etiqueta}</MenuItem>)}
            </TextField>
            {cruce
              ? <TextField select size="small" label="Cada serie es" value={g.eje ?? 'columnas'} onChange={(e) => poner(i, { eje: e.target.value as 'columnas' | 'filas', series: [], excluir: [], segundo_eje: [] })}>
                  <MenuItem value="columnas">Una columna del cuadro ({cruce.etiqueta_columnas.toLowerCase()})</MenuItem>
                  <MenuItem value="filas">Una fila del cuadro ({cruce.etiqueta_filas.toLowerCase()})</MenuItem>
                </TextField>
              : <Box />}
            {cruce && <Varios etiqueta="Series que se dibujan" opciones={series} valor={g.series ?? []} alCambiar={(v) => poner(i, { series: v })} vacio="Todas (hasta 8)" />}
            {cruce && <Varios etiqueta="Sin estas categorías" opciones={categorias} valor={g.excluir ?? []} alCambiar={(v) => poner(i, { excluir: v })} vacio="Ninguna" />}
            {cruce && (g.tipo === 'combinado' || g.tipo === 'linea') && (
              <Varios etiqueta="En el eje derecho" opciones={(g.series?.length ? g.series : series)} valor={g.segundo_eje ?? []} alCambiar={(v) => poner(i, { segundo_eje: v })} vacio="Ninguna" />
            )}
            {(g.segundo_eje?.length ?? 0) > 0 && <TextField size="small" label="Unidad del eje derecho" value={g.unidad2 ?? ''} onChange={(e) => poner(i, { unidad2: e.target.value })} />}
            <TextField size="small" label="Línea de referencia (cifra)" type="number" value={g.referencias?.[0]?.valor ?? ''}
              onChange={(e) => poner(i, { referencias: e.target.value === '' ? [] : [{ valor: Number(e.target.value), etiqueta: g.referencias?.[0]?.etiqueta ?? '' }] })} />
            <TextField size="small" label="Su etiqueta" placeholder="Meta legal: 6 % del PBI" value={g.referencias?.[0]?.etiqueta ?? ''} disabled={!g.referencias?.length}
              onChange={(e) => poner(i, { referencias: [{ valor: g.referencias?.[0]?.valor ?? 0, etiqueta: e.target.value }] })} />
            <TextField size="small" label="Título del gráfico" placeholder="El que se arma solo" value={g.titulo ?? ''} onChange={(e) => poner(i, { titulo: e.target.value })} sx={{ gridColumn: '1 / -1' }} />
          </Box>
        )
      })}
      <Box>
        <Button size="small" startIcon={<AddIcon />} onClick={agregar} disabled={!cruce && !r?.grupos}>{lista.length ? 'Añadir otro gráfico' : 'Añadir un gráfico'}</Button>
      </Box>
      {cruceCfg && (
        <Box sx={{ display: 'grid', gap: 1.25, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
          <TextField size="small" label="Título del cuadro" placeholder="El que se arma solo" value={cruceCfg.titulo ?? ''} onChange={(e) => ponerCruce({ titulo: e.target.value })} sx={{ gridColumn: '1 / -1' }} />
          {/* El ORDEN del cuadro (2026-11-19): por la cifra de una columna, para un ranking; la referencia (el Perú) va aparte. */}
          <TextField select size="small" label="Ordenar las filas por" value={cruceCfg.ordenar_por ?? ''} onChange={(e) => ponerCruce({ ordenar_por: e.target.value || undefined, descendente: e.target.value ? (cruceCfg.descendente ?? true) : undefined })}>
            <MenuItem value="">El de siempre ({cruce?.etiqueta_filas.toLowerCase() ?? 'filas'})</MenuItem>
            {columnas.map((c) => <MenuItem key={c} value={c}>{corto(c)}</MenuItem>)}
            {!cifras && <MenuItem value="_total">El total de cada fila</MenuItem>}
          </TextField>
          <TextField select size="small" label="De" value={cruceCfg.descendente === false ? 'menor' : 'mayor'} disabled={!cruceCfg.ordenar_por}
            onChange={(e) => ponerCruce({ descendente: e.target.value === 'mayor' })}>
            <MenuItem value="mayor">Mayor a menor</MenuItem>
            <MenuItem value="menor">Menor a mayor</MenuItem>
          </TextField>
          <TextField select size="small" label="Fila de referencia (destacada)" value={cruceCfg.referencia ?? ''} onChange={(e) => ponerCruce({ referencia: e.target.value || undefined })}>
            <MenuItem value="">Ninguna</MenuItem>
            {filas.map((f) => <MenuItem key={f} value={f}>{f}</MenuItem>)}
          </TextField>
          <TextField select size="small" label="Va" value={cruceCfg.referencia_lugar ?? 'arriba'} disabled={!cruceCfg.referencia}
            onChange={(e) => ponerCruce({ referencia_lugar: e.target.value as 'arriba' | 'abajo' })}>
            <MenuItem value="arriba">Arriba, antes de las demás</MenuItem>
            <MenuItem value="abajo">Abajo, después de las demás</MenuItem>
          </TextField>
          <TextField select size="small" label="Totales del cuadro" value={cruceCfg.totales ?? (cifras ? 'ninguno' : 'ambos')} onChange={(e) => ponerCruce({ totales: e.target.value as 'ambos' })}>
            {TOTALES.map((t) => <MenuItem key={t.valor} value={t.valor}>{t.etiqueta}</MenuItem>)}
          </TextField>
          <TextField size="small" type="number" label="Hasta cuántas filas y columnas" value={cruceCfg.limite ?? (cifras ? 60 : 25)}
            onChange={(e) => ponerCruce({ limite: Math.max(1, Math.min(60, Number(e.target.value) || 25)) })} />
          <TextField size="small" label="Unidad" placeholder="La de los datos, si es una" value={cruceCfg.unidad ?? ''} onChange={(e) => ponerCruce({ unidad: e.target.value || undefined })} />
          <TextField select size="small" label="Decimales" value={cruceCfg.decimales ?? ''} onChange={(e) => ponerCruce({ decimales: e.target.value === '' ? null : Number(e.target.value) })}>
            <MenuItem value="">Los de cada columna</MenuItem>
            {[0, 1, 2, 3].map((d) => <MenuItem key={d} value={d}>{d === 0 ? 'Sin decimales' : `${d} decimal${d > 1 ? 'es' : ''}`}</MenuItem>)}
          </TextField>
          <TextField size="small" label="Nota del cuadro" placeholder="Lo que el lector debe saber (va antes de la fuente)" value={cruceCfg.nota ?? ''} multiline minRows={1} maxRows={4}
            onChange={(e) => ponerCruce({ nota: e.target.value || undefined })} sx={{ gridColumn: '1 / -1' }} />
          {/* Las COLUMNAS CALCULADAS (2026-11-19): la pobreza no extrema (total menos extrema), la variación entre dos años. */}
          {reales.length >= 2 && (
            <Box sx={{ gridColumn: '1 / -1', display: 'flex', flexDirection: 'column', gap: 1 }}>
              <Typography variant="caption" color="text.secondary">Columnas calculadas</Typography>
              {calculadas.map((c, i) => (
                <Box key={i} sx={{ display: 'grid', gap: 1, alignItems: 'center', gridTemplateColumns: { xs: '1fr 1fr', sm: '1.3fr 1.2fr 1fr 1fr auto' } }}>
                  <TextField size="small" label="Nombre" value={c.nombre} onChange={(e) => ponerCalculada(i, { nombre: e.target.value })} sx={{ gridColumn: { xs: '1 / -1', sm: 'auto' } }} />
                  <TextField select size="small" label="Cálculo" value={c.op} onChange={(e) => ponerCalculada(i, { op: e.target.value as Calculada['op'] })}>
                    {OPERACIONES.map((o) => <MenuItem key={o.valor} value={o.valor}>{o.etiqueta}</MenuItem>)}
                  </TextField>
                  <TextField select size="small" label="A" value={c.a} onChange={(e) => ponerCalculada(i, { a: e.target.value })}>
                    {reales.map((x) => <MenuItem key={x} value={x}>{corto(x)}</MenuItem>)}
                  </TextField>
                  <TextField select size="small" label="B" value={c.b} onChange={(e) => ponerCalculada(i, { b: e.target.value })}>
                    {reales.map((x) => <MenuItem key={x} value={x}>{corto(x)}</MenuItem>)}
                  </TextField>
                  <Tooltip title="Quitar esta columna"><IconButton size="small" aria-label="Quitar esta columna calculada" onClick={() => ponerCruce({ calculadas: calculadas.filter((_, j) => j !== i) })}><DeleteOutlineIcon fontSize="small" /></IconButton></Tooltip>
                </Box>
              ))}
              <Box>
                <Button size="small" startIcon={<AddIcon />} onClick={() => ponerCruce({ calculadas: [...calculadas, { nombre: `Columna ${calculadas.length + 1}`, op: 'resta', a: reales[0], b: reales[1] }] })}>Añadir una columna calculada</Button>
              </Box>
            </Box>
          )}
          {conNombre.length > 0 && (
            <Box sx={{ gridColumn: '1 / -1', display: 'flex', flexDirection: 'column', gap: 1 }}>
              <Typography variant="caption" color="text.secondary">Nombres cortos (en el cuadro y en el gráfico; las columnas van en este orden)</Typography>
              {conNombre.map((v) => (
                <TextField key={v} size="small" label={v} value={nombres[v] ?? ''} placeholder={v}
                  onChange={(e) => {
                    const n = { ...nombres }
                    if (e.target.value.trim()) n[v] = e.target.value
                    else delete n[v]
                    // El orden en que se escriben, como lista (la base no conserva el orden de las claves de un diccionario).
                    const antes = (cruceCfg.orden_columnas ?? Object.keys(nombres)).filter((x) => x in n)
                    ponerCruce({ nombres: n, orden_columnas: antes.includes(v) || !(v in n) ? antes : [...antes, v] })
                  }} />
              ))}
            </Box>
          )}
        </Box>
      )}
      <FormControlLabel control={<Switch size="small" checked={Boolean(config.anexo)} onChange={(e) => alCambiar({ ...config, anexo: e.target.checked })} />}
        label={<Typography variant="body2">Los registros, como anexo del PDF</Typography>} />
    </Box>
  )
}
