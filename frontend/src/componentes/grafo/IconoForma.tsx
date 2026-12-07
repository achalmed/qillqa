/**
 * La forma de un punto del mapa en la leyenda (2026-11-08): la misma silueta que en el lienzo —círculo, rombo de las
 * instituciones, cuadrado de lo externo y, de los archivos, la hoja del firmado con su visto, el ticket con dientes
 * del cargo de recepción, las hojas apiladas del expediente y la hoja doblada de lo demás—.
 */
import { ARCHIVOS, type TemaMapa, type TipoNodo } from './estilo'

export default function IconoForma({ tipo, categoria = '', colores, tema }: {
  tipo: TipoNodo
  categoria?: string
  colores: Record<TipoNodo, string>
  tema: TemaMapa
}) {
  const color = tipo === 'archivo' ? ARCHIVOS.find((a) => a.categoria === categoria)?.[tema] ?? colores.archivo : colores[tipo]
  const caja = { width: 12, height: 12, viewBox: '0 0 12 12', 'aria-hidden': true } as const
  if (tipo === 'institucion') return <svg {...caja}><path d="M6 1 L11 6 L6 11 L1 6 Z" fill={color} /></svg>
  if (tipo === 'externo') return <svg {...caja}><rect x="2" y="2" width="8" height="8" fill={color} /></svg>
  if (tipo !== 'archivo') return <svg {...caja}><circle cx="6" cy="6" r="4" fill={color} /></svg>
  if (categoria === 'firmado') {
    return <svg {...caja}><rect x="2.5" y="1" width="7" height="10" fill={color} /><path d="M4 6.2 L5.4 7.8 L8 4.4" stroke="#fff" strokeWidth="1.3" fill="none" strokeLinecap="round" /></svg>
  }
  if (categoria === 'recepcion') return <svg {...caja}><path d="M2.5 1 H9.5 V9 L8.3 11 L7.2 9 L6 11 L4.8 9 L3.7 11 L2.5 9 Z" fill={color} /></svg>
  if (categoria === 'expediente') {
    return <svg {...caja}><rect x="3.5" y="0.5" width="6.5" height="9" fill={color} opacity="0.55" /><rect x="2" y="2" width="6.5" height="9.5" fill={color} /></svg>
  }
  return <svg {...caja}><path d="M2.5 1 H7.5 L9.5 3 V11 H2.5 Z" fill={color} /></svg>
}
