/* Sacar el organigrama (2026-12-25): una hoja lista para imprimir o guardar en PDF, y el archivo SVG. Los dos pintan el mismo
   componente que la pantalla, con la paleta clara: el papel es blanco también en el modo oscuro. */
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { CURSIVA } from '@qillqa/tiqsi/apa'
import { referenciaFuente, referenciaNormaTexto } from '../../fuentesApa'
import { PALETA_CLARA as P } from '../../paleta'
import type { InstitucionDet } from '../DetalleInstitucion'
import Dibujo, { TRAZOS } from './Dibujo'
import type { OrganigramaApi } from './datos'
import type { Trazado, Vinculo } from './trazado'

export type Papel = 'A4' | 'A3' | 'oficio'
const MEDIDAS: Record<Papel, [number, number]> = { A4: [297, 210], A3: [420, 297], oficio: [356, 216] }
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string)

function marcado(t: Trazado): string {
  const caja = document.createElement('div'), raiz = createRoot(caja)
  flushSync(() => raiz.render(<Dibujo t={t} p={{ ...P, fondo: P.superficie }} />))
  const svg = caja.innerHTML
  raiz.unmount()
  return svg
}

/** Lo que el archivo dice de sí mismo, bajo el dibujo: suelto, una vista parcial pasaría por el organigrama entero. */
function conRotulo(svg: string, t: Trazado, titulo: string, vista: string): string {
  const letra = 12, cabe = Math.max(24, Math.floor(t.w / (letra * 0.55))), lineas = [titulo]
  for (const palabra of vista.split(' ')) {
    const i = lineas.length - 1
    if (i && `${lineas[i]} ${palabra}`.length <= cabe) lineas[i] += ` ${palabra}`
    else lineas.push(palabra)
  }
  const alto = t.h + 20 + lineas.length * (letra + 4)
  const textos = lineas.map((x, i) => `<text x="8" y="${t.h + 24 + i * (letra + 4)}" font-size="${letra}" fill="${i ? P.textoTenue : P.texto}"${i ? '' : ' font-weight="650"'}>${esc(x)}</text>`).join('')
  return svg.replace(`height="${t.h}"`, `height="${alto}"`).replace(`viewBox="0 0 ${t.w} ${t.h}"`, `viewBox="0 0 ${t.w} ${alto}"`).replace(/<\/svg>$/, `${textos}</svg>`)
}

/** La leyenda de lo que aparece: los vínculos que se dibujan igual comparten renglón, y la línea de mando va primero. */
export function trazosDe(t: Trazado): [Vinculo, string][] {
  const usados = (Object.keys(TRAZOS) as Vinculo[]).filter((v) => TRAZOS[v][1] > 0 && t.lineas.some((l) => l.tipo === v))
  const iguales = new Map<string, Vinculo[]>()
  for (const v of usados) iguales.set(String(TRAZOS[v][0]), [...(iguales.get(String(TRAZOS[v][0])) ?? []), v])
  return [...iguales.values()].map((vs) => [vs[0], vs.map((v, i) => (i ? TRAZOS[v][2][0].toLowerCase() + TRAZOS[v][2].slice(1) : TRAZOS[v][2])).join(', ')])
}

/** La entidad del organigrama: basta su nombre; con la norma y la fuente, la hoja las cita al pie. */
export type DeQuien = Pick<InstitucionDet, 'id' | 'nombre' | 'siglas'> & Partial<InstitucionDet>
const tituloDe = (raiz: DeQuien) => (raiz.siglas ? `${raiz.siglas} · ` : '') + raiz.nombre

/** `nombre`: el de la vista, para el archivo. `vista`: qué muestra, como en `imprimir`. */
export function descargarSvg(raiz: DeQuien, t: Trazado, nombre = '', vista = '') {
  const svg = marcado(t)
  const url = URL.createObjectURL(new Blob([vista ? conRotulo(svg, t, tituloDe(raiz), vista) : svg], { type: 'image/svg+xml' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `Organigrama_${nombre ? `${nombre}_` : ''}${(raiz.siglas || raiz.nombre).replace(/[^\p{L}\p{N}]+/gu, '-')}.svg`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

/** `vista`: cómo se llama y qué muestra, si no es la oficial. */
export function imprimir(raiz: DeQuien, t: Trazado, d: Pick<OrganigramaApi, 'estado_nombre' | 'por_que'>, papel: Papel, avisos: string[], vista = '') {
  const w = window.open('', '_blank')
  if (!w) return
  const [largo, corto] = MEDIDAS[papel], medida = t.w >= t.h ? `${largo}mm ${corto}mm` : `${corto}mm ${largo}mm`
  const titulo = tituloDe(raiz)
  const leyenda = trazosDe(t).map(([v, texto]) => `<span><svg width="26" height="6"><line x1="1" x2="25" y1="3" y2="3" stroke="${P.apagado}" stroke-width="${TRAZOS[v][1]}" stroke-linecap="round"${TRAZOS[v][0] ? ` stroke-dasharray="${TRAZOS[v][0]}"` : ''}/></svg>${esc(texto)}</span>`).join('')
  // La norma y la fuente en APA 7 (docs/decisiones.md §Toda fuente, en APA 7), con el título en cursiva.
  const conCursiva = (x: string) => esc(x).split(CURSIVA[0]).join('<i>').split(CURSIVA[1]).join('</i>')
  const pie = [raiz.norma && `Norma: ${referenciaNormaTexto(raiz.norma)}`, (raiz.fuente || raiz.url_fuente) && `Fuente: ${referenciaFuente({ fuente: '', url_fuente: '', fecha_consulta: '', ...raiz })}`].filter(Boolean).join(' · ')
  w.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Organigrama, ${esc(titulo)}</title><style>` +
    `@page{size:${medida};margin:8mm}html,body{margin:0;height:100%;font-family:Inter,Arial,Helvetica,sans-serif;color:${P.texto};-webkit-print-color-adjust:exact;print-color-adjust:exact}` +
    `.hoja{box-sizing:border-box;height:100vh;display:flex;flex-direction:column}h1{font-size:14px;margin:0 0 1mm}.sub,footer{font-size:8.5px;color:${P.textoTenue}}` +
    `.ley{display:flex;flex-wrap:wrap;gap:1mm 5mm;font-size:8.5px;margin:1.5mm 0}.ley span{display:inline-flex;align-items:center;gap:1.5mm}` +
    `.dib{flex:1;min-height:0}.dib>svg{width:100%!important;height:100%!important}footer{padding-top:1.5mm;overflow-wrap:anywhere}</style></head><body><div class="hoja">` +
    `<h1>${esc(titulo)}</h1><div class="sub">${esc(vista || `${d.estado_nombre}. ${d.por_que}`)}</div><div class="ley">${leyenda}</div><div class="dib">${marcado(t)}</div>` +
    `<footer>${[pie ? conCursiva(pie) : 'Directorio de Qillqa', ...avisos.map(esc)].join(' · ')}</footer></div>` +
    `<script>window.onload=function(){setTimeout(function(){window.print()},250)}</script></body></html>`)
  w.document.close()
}
