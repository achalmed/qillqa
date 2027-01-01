/**
 * EL DIBUJO DEL ORGANIGRAMA (2026-12-25): el trazado (trazado.ts) pintado en SVG. La pantalla, la impresión y el archivo SVG
 * usan este mismo componente con otra paleta, así que lo impreso es lo que se vio.
 *
 * El color dice poco a propósito: la tinta, quién encabeza; un gris, la alta dirección y los adscritos. Qué clase de órgano es
 * lo dice su lugar, y qué lo une, su línea. Los nombres nunca se recortan.
 */
import { memo } from 'react'
import type { Paleta } from '../../paleta'
import { LETRA, LETRA_NOTA, RENGLON, RENGLON_NOTA, type Caja, type Trazado, type Vinculo } from './trazado'

/** Trazo de cada vínculo: guiones, grosor y cómo se lee en la leyenda. */
export const TRAZOS: Record<Vinculo, [string | undefined, number, string]> = {
  jerarquica: [undefined, 1.5, 'Línea de mando'],
  control: ['6 4', 1.3, 'Control gubernamental'],
  defensa: ['6 4', 1.3, 'Defensa jurídica'],
  consultiva: ['2 4', 1.5, 'Consulta'],
  coordinacion: ['2 4', 1.5, 'Coordinación'],
  funcional: ['10 4 2 4', 1.3, 'Dependencia técnica o normativa'],
  adscripcion: [undefined, 0, ''],
  aparte: ['6 4', 1.3, 'Así en su organigrama oficial'],
  relacion: [undefined, 1.2, 'Relación, sin línea de mando'],
}
const NADIE: ReadonlySet<number> = new Set()
const LETRAS = 'Inter, Arial, Helvetica, sans-serif'

interface Props {
  t: Trazado
  p: Paleta
  /** Los que se pueden plegar (tienen algo abierto debajo). */
  abiertos?: ReadonlySet<number>
  marcadas?: ReadonlySet<number>
  actual?: number | null
  elegido?: number | null
  conFicha?: ReadonlySet<number>
  /** Lo que cambió o lo que se relaciona con el elegido: borde más fuerte, sin apagar lo demás. */
  resaltadas?: ReadonlySet<number>
  /** Con quién se une el elegido en la vista funcional: de caja a caja, por detrás de ellas. */
  enlaces?: readonly (readonly [number, number])[]
  /** También se tocan las cajas sin ficha (la interinstitucional: dicen qué norma las nombra). */
  todasVivas?: boolean
  alPulsar?: (id: number) => void
  alConmutar?: (id: number) => void
}

function Tarjeta({ c, p, abierto, marcada, actual, elegida, atenuada, conFicha, resaltada, todasVivas, alPulsar, alConmutar }: {
  c: Caja; p: Paleta; abierto: boolean; marcada: boolean; actual: boolean; elegida: boolean; atenuada: boolean; conFicha: boolean; resaltada: boolean; todasVivas: boolean
  alPulsar?: (id: number) => void; alConmutar?: (id: number) => void
}) {
  const cabeza = c.nivel <= 1, alta = c.clase === 'alta_direccion' && !cabeza, vivo = !!alPulsar && (c.id > 0 || todasVivas)
  const fondo = cabeza ? p.primario : alta || c.clase === 'adscrito' ? p.superficieMedia : p.superficie
  const tinta = cabeza ? p.sobrePrimario : p.texto, borde = elegida || actual ? p.acento : marcada || resaltada ? p.primario : cabeza ? p.primario : p.bordeFuerte
  const altoDentro = c.dentro.length ? c.dentro.length * RENGLON + 14 : 0, altoNotas = c.notas.length ? c.notas.length * RENGLON_NOTA + 3 : 0
  const y0 = c.y + (c.h - altoDentro - altoNotas - c.lineas.length * RENGLON) / 2, medio = c.x + c.w / 2
  const nombre = c.lineas.join(' ')
  const boton = (texto: string, etiqueta: string, y: number, clase?: string) => {
    const w = texto.length * 5.6 + 14
    return (
      <g className={clase} role="button" tabIndex={alConmutar ? 0 : undefined} aria-label={etiqueta} style={{ cursor: 'pointer' }}
        onClick={(e) => { e.stopPropagation(); alConmutar?.(c.id) }}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); alConmutar?.(c.id) } }}>
        {/* Más alto que lo que se ve: se acierta con el dedo. */}
        <rect x={medio - w / 2 - 8} y={y - 5} width={w + 16} height={22} fill="transparent" />
        <rect x={medio - w / 2} y={y - 0.5} width={w} height={14} rx={7} fill={p.superficie} stroke={p.bordeFuerte} />
        <text x={medio} y={y + 9.6} textAnchor="middle" fontSize={9.5} fontWeight={600} fill={p.acento}>{texto}</text>
      </g>
    )
  }
  return (
    <g className="org-caja" opacity={atenuada ? 0.35 : 1}>
      <g role={vivo ? 'button' : undefined} tabIndex={vivo ? 0 : undefined} aria-label={vivo ? `${nombre}: qué es y qué hace` : undefined}
        aria-current={elegida || undefined} style={vivo ? { cursor: 'pointer' } : undefined}
        onClick={vivo ? () => alPulsar(c.id) : undefined} onKeyDown={vivo ? (e) => { if (e.key === 'Enter') alPulsar(c.id) } : undefined}>
        <title>{[nombre, ...c.dentro, ...c.notas].join('\n')}</title>
        <rect className="org-hoja" x={c.x} y={c.y} width={c.w} height={c.h} rx={5} fill={fondo} stroke={borde} strokeWidth={elegida || actual ? 2.6 : marcada || resaltada ? 2 : 1} strokeDasharray={c.sinFicha ? '4 3' : undefined} />
        {c.lineas.map((l, i) => (
          <text key={i} x={medio} y={y0 + (i + 0.76) * RENGLON} textAnchor="middle" fontSize={LETRA} fontWeight={cabeza || alta ? 650 : 480} fill={tinta}>{l}</text>
        ))}
        {c.notas.map((l, i) => (
          <text key={`n${i}`} x={medio} y={y0 + c.lineas.length * RENGLON + 3 + (i + 0.76) * RENGLON_NOTA} textAnchor="middle" fontSize={LETRA_NOTA} fill={cabeza ? p.sobrePrimario : p.textoTenue}>{l}</text>
        ))}
        {altoDentro > 0 && <rect x={c.x + 8} y={c.y + c.h - altoDentro + 2} width={c.w - 16} height={altoDentro - 8} rx={3} fill="none" stroke={tinta} strokeOpacity={0.5} />}
        {c.dentro.map((l, i) => (
          <text key={`d${i}`} x={medio} y={c.y + c.h - altoDentro + 5 + (i + 0.76) * RENGLON} textAnchor="middle" fontSize={LETRA} fill={tinta}>{l}</text>
        ))}
        {conFicha && <circle cx={c.x + c.w - 6} cy={c.y + c.h - 6} r={2.4} fill={cabeza ? p.sobrePrimario : p.textoTenue} />}
      </g>
      {c.plegados > 0 && boton(`+ ${c.plegados} ${c.plegados === 1 ? 'órgano' : 'órganos'}`, `Abrir ${nombre}`, c.y + c.h + 2)}
      {abierto && alConmutar && boton('Plegar', `Plegar ${nombre}`, c.y + c.h - 6, elegida ? undefined : 'org-plegar')}
    </g>
  )
}

const Dibujo = memo(function Dibujo({ t, p, abiertos = NADIE, marcadas = NADIE, actual = null, elegido = null, conFicha = NADIE, resaltadas = NADIE, enlaces, todasVivas = false, alPulsar, alConmutar }: Props) {
  const buscando = marcadas.size > 0
  const suyas = elegido === null ? [] : t.lineas.filter((l) => l.de === elegido || l.a === elegido)
  const porId = enlaces?.length ? new Map(t.cajas.map((c) => [c.id, c])) : null
  const arco = ([a, b]: readonly [number, number]) => {
    const p1 = porId?.get(a), p2 = porId?.get(b)
    if (!p1 || !p2) return ''
    const [x1, y1, x2, y2] = [p1.x + p1.w / 2, p1.y + p1.h / 2, p2.x + p2.w / 2, p2.y + p2.h / 2]
    return `M${x1} ${y1}C${x1} ${(y1 + y2) / 2} ${x2} ${(y1 + y2) / 2} ${x2} ${y2}`
  }
  const trazo = (tipo: Vinculo) => ({ strokeDasharray: TRAZOS[tipo][0], strokeWidth: TRAZOS[tipo][1], strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' })
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={t.w} height={t.h} viewBox={`0 0 ${t.w} ${t.h}`} fontFamily={LETRAS} style={{ display: 'block', overflow: 'visible' }}>
      {alConmutar && <style>{`.org-plegar{opacity:0;transition:opacity .12s}.org-caja:hover .org-plegar,.org-caja:focus-within .org-plegar{opacity:1}.org-caja [role=button]:focus{outline:none}.org-caja [role=button]:focus-visible .org-hoja{stroke:${p.acento};stroke-width:2.6}`}</style>}
      <g opacity={buscando ? 0.5 : 1}>
        {t.separaciones.map((s, i) => <line key={`b${i}`} x1={s.x1} x2={s.x2} y1={s.y} y2={s.y} stroke={p.apagado} strokeDasharray="1 5" strokeLinecap="round" />)}
        {t.trazos.map((l, i) => <line key={i} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} stroke={p.apagado} {...trazo(l.tipo)} />)}
        {suyas.map((l, i) => <polyline key={`s${i}`} points={l.puntos.map((q) => q.join()).join(' ')} stroke={p.acento} {...trazo(l.tipo)} strokeWidth={2.4} />)}
        {enlaces?.map((e) => <path key={e.join()} d={arco(e)} stroke={p.acento} {...trazo('coordinacion')} strokeWidth={2} />)}
        {/* Los rótulos, sobre las líneas y con un halo del fondo: ninguna los tacha. */}
        {t.separaciones.map((s, i) => <text key={`r${i}`} x={s.x1} y={s.y + 14} fontSize={11} fontWeight={600} fill={p.textoTenue} stroke={p.fondo} strokeWidth={5} paintOrder="stroke">{s.texto}</text>)}
      </g>
      {t.cajas.map((c) => (
        <Tarjeta key={c.id} c={c} p={p} abierto={abiertos.has(c.id)} marcada={marcadas.has(c.id)} actual={actual === c.id} elegida={elegido === c.id}
          atenuada={buscando && !marcadas.has(c.id)} conFicha={conFicha.has(c.id)} resaltada={resaltadas.has(c.id)} todasVivas={todasVivas} alPulsar={alPulsar} alConmutar={alConmutar} />
      ))}
    </svg>
  )
})
export default Dibujo
