/**
 * EL DIBUJO DE QINTI (2026-11-24): un colibrí propio, en SVG, con partes que se mueven por separado (cabeza, ojo, alas, cuerpo).
 * Posada está quieta: solo parpadea. Cada gesto dice algo y dura poco; con «menos movimiento» en el sistema, theme.ts los detiene.
 */
import { memo } from 'react'
import Box from '@mui/material/Box'
import { keyframes } from '@mui/material/styles'
import { MODO, PALETA } from '../../paleta'
import type { Plumaje } from '../../qinti'
import type { Prenda } from '../../qintiPersonalidad'

export type Gesto = 'quieta' | 'contenta' | 'curiosa' | 'lee' | 'saluda' | 'celebra' | 'dormida' | 'vuela' | 'acicala' | 'bosteza' | 'picotea' | 'columpio' | 'pillada'

const aleteo = keyframes`0%, 100% { transform: rotate(0deg) } 50% { transform: rotate(-34deg) }`
const saludo = keyframes`0%, 100% { transform: rotate(4deg) } 50% { transform: rotate(-30deg) }`
const parpadeo = keyframes`0%, 95%, 100% { transform: scaleY(1) } 97.5% { transform: scaleY(0.08) }`
const vuelta = keyframes`0% { transform: none } 35% { transform: translateY(-9px) rotate(-14deg) } 65% { transform: translateY(-9px) rotate(10deg) } 100% { transform: none }`
const arrullo = keyframes`0%, 100% { transform: rotate(0deg) } 50% { transform: rotate(-4deg) translateY(1px) }`
const mecer = keyframes`0%, 100% { transform: rotate(168deg) } 50% { transform: rotate(192deg) }`
const susto = keyframes`0%, 100% { transform: none } 20% { transform: translateY(-7px) rotate(6deg) } 45% { transform: translateY(0) rotate(-5deg) } 70% { transform: translateY(-3px) }`
const chispa = keyframes`0% { opacity: 0; transform: translateY(0) scale(0.4) } 35% { opacity: 1 } 100% { opacity: 0; transform: translateY(-14px) scale(1) }`

interface Tonos { lomo: string; lomo2: string; pecho: string; ala: string; ala2: string; cuello: string }
const PLUMAS: Record<'claro' | 'oscuro', Record<Plumaje, Tonos>> = {
  claro: {
    salvia: { lomo: '#5E8F72', lomo2: '#356B5A', pecho: '#F3EBDB', ala: '#86B196', ala2: '#4F8568', cuello: '#B8935A' },
    arena: { lomo: '#C2A06A', lomo2: '#94713C', pecho: '#FBF4E6', ala: '#DCC294', ala2: '#B08A50', cuello: '#7C5B3A' },
    pizarra: { lomo: '#6D8DB3', lomo2: '#41608A', pecho: '#EEF1F6', ala: '#9DB5D2', ala2: '#567AA6', cuello: '#B8935A' },
    vino: { lomo: '#A25A66', lomo2: '#742F3E', pecho: '#F7E9E4', ala: '#C58A92', ala2: '#8F4552', cuello: '#C9A25F' },
  },
  oscuro: {
    salvia: { lomo: '#8DB89A', lomo2: '#5F8F78', pecho: '#E9DFC9', ala: '#A9C9B3', ala2: '#7FAF93', cuello: '#CFAF6E' },
    arena: { lomo: '#D8BB86', lomo2: '#AA8A55', pecho: '#F1E6CF', ala: '#E6D1A8', ala2: '#C3A26A', cuello: '#8F6F4B' },
    pizarra: { lomo: '#93B0D6', lomo2: '#6686B2', pecho: '#E4E9F2', ala: '#B7CBE5', ala2: '#7F9FC9', cuello: '#CFAF6E' },
    vino: { lomo: '#CC8993', lomo2: '#A05A67', pecho: '#F2DEDA', ala: '#DEAEB4', ala2: '#B8727E', cuello: '#D8B878' },
  },
}
export const tonosDe = (p: Plumaje): Tonos => PLUMAS[MODO === 'oscuro' ? 'oscuro' : 'claro'][p]
const PICO = MODO === 'oscuro' ? '#D1D1D6' : '#3A3A3D'
const OJO = MODO === 'oscuro' ? '#16181A' : '#1D1D1F'

/** Su ropa de fiesta (2026-12-24, Edison: «vístala mejor»): lana teñida, como la de un chullo y un poncho de la sierra. */
const LANA = MODO === 'oscuro'
  ? { rojo: '#D0606C', rojo2: '#A9434F', crema: '#F4EAD3', oro: '#E2BC62', agua: '#6FBFB2', tinta: '#2B2F36', azul: '#7C9BD0' }
  : { rojo: '#A8323E', rojo2: '#7E222E', crema: '#FBF3E0', oro: '#D2A23C', agua: '#2F8F86', tinta: '#22252B', azul: '#2F4E86' }
const conChullo = (p: Prenda) => p === 'chullo' || p === 'gala'
const conPoncho = (p: Prenda) => p === 'poncho' || p === 'gala'

const SIN_RAMA: Gesto[] = ['vuela', 'picotea', 'columpio', 'pillada']
const CABEZA: Partial<Record<Gesto, string>> = { curiosa: 'rotate(-13deg)', lee: 'rotate(-20deg) translate(1px, 3px)', acicala: 'rotate(-46deg) translate(-4px, 12px)', dormida: 'rotate(-9deg) translateY(3px)', contenta: 'rotate(5deg)', bosteza: 'rotate(9deg)', picotea: 'rotate(-16deg) translate(-3px, 4px)' }

function Ojo({ gesto, ojo, pecho, lomo, parpado }: { gesto: Gesto; ojo: { x: number; y: number }; pecho: string; lomo: string; parpado: number }) {
  if (gesto === 'dormida' || gesto === 'acicala' || gesto === 'bosteza') return <path d="M32 28 C35 31 39 31 42 28" fill="none" stroke={pecho} strokeWidth="2" strokeLinecap="round" />
  if (gesto === 'contenta' || gesto === 'celebra') return <path d="M31.5 30 C34 25 40 25 42.5 30" fill="none" stroke={pecho} strokeWidth="2.4" strokeLinecap="round" />
  const x = gesto === 'lee' ? -1.2 : ojo.x
  const y = gesto === 'lee' ? 1.4 : ojo.y
  return (
    <Box component="g" sx={{ transformOrigin: '37px 28px', animation: `${parpadeo} 7s linear infinite` }}>
      <circle cx="37" cy="28" r="5.6" fill={pecho} />
      <circle cx={37 + x} cy={28 + y} r={gesto === 'pillada' ? 4.5 : gesto === 'curiosa' ? 4.1 : 3.7} fill={OJO} style={{ transition: 'cx .18s ease-out, cy .18s ease-out' }} />
      <circle cx={35.7 + x} cy={26.6 + y} r="1.2" fill="#fff" />
      {/* El párpado dice su ánimo: a media asta, la irónica y la soñadora. */}
      {parpado > 0 && gesto !== 'curiosa' && gesto !== 'pillada' && <path d={`M30.6 ${22 + parpado * 11.5} Q37 ${22.6 + parpado * 12.5} 43.4 ${22 + parpado * 11.5} L43.4 21 Q37 18 30.6 21 Z`} fill={lomo} style={{ transition: 'd .3s' }} />}
    </Box>
  )
}

export default memo(function Dibujo({ tamano, gesto, ojo, plumaje, prenda, parpado = 0, encarinada, rama = true }: {
  tamano: number; gesto: Gesto; ojo: { x: number; y: number }; plumaje: Plumaje; prenda: Prenda; parpado?: number
  /** Quien la acaricia seguido ve sus mejillas al contentarse. */
  encarinada?: boolean
  rama?: boolean
}) {
  const C = tonosDe(plumaje)
  const abre = gesto === 'vuela' || gesto === 'celebra' || gesto === 'pillada'
  const id = `qinti-${plumaje}`
  return (
    <Box component="svg" viewBox="0 0 120 96" aria-hidden
      sx={{ display: 'block', width: tamano * 1.25, height: tamano, overflow: 'visible', transformOrigin: '60px 70px', animation: gesto === 'celebra' ? `${vuelta} .9s ease-in-out` : gesto === 'contenta' ? `${arrullo} .7s ease-in-out infinite` : gesto === 'columpio' ? `${mecer} 1.9s ease-in-out infinite` : gesto === 'pillada' ? `${susto} .6s ease-out` : 'none' }}>
      <defs>
        <linearGradient id={`${id}-l`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={C.lomo} /><stop offset="1" stopColor={C.lomo2} /></linearGradient>
        <linearGradient id={`${id}-a`} x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor={C.ala2} /><stop offset="1" stopColor={C.ala} stopOpacity="0.85" /></linearGradient>
      </defs>
      <g style={{ opacity: rama && !SIN_RAMA.includes(gesto) ? 1 : 0, transition: 'opacity .25s' }}>
        <path d="M22 86 C48 81 78 83 104 87" fill="none" stroke={PALETA.bordeFuerte} strokeWidth="2.4" strokeLinecap="round" />
        <path d="M96 86 C100 78 108 76 113 78 C111 84 104 88 96 86 Z" fill={C.ala} opacity="0.75" />
      </g>
      {/* Cola */}
      <path d="M76 62 C88 70 99 80 106 95 C95 92 82 84 70 73 Z" fill={C.lomo2} />
      <path d="M72 66 C82 74 90 84 94 95 C84 90 75 82 66 74 Z" fill={C.lomo} />
      <path d="M73 70 C80 76 86 83 90 90" fill="none" stroke={C.lomo2} strokeWidth="1" strokeLinecap="round" opacity=".5" />
      {/* El ala de atrás */}
      <Box component="path" d="M58 45 C64 26 78 12 94 6 C94 24 84 44 66 57 Z" fill={C.ala2} opacity={0.45}
        sx={{ transformOrigin: '60px 54px', transform: abre ? 'none' : 'rotate(84deg) scale(0.8)', transition: 'transform .35s ease', animation: abre ? `${aleteo} .13s linear infinite` : 'none' }} />
      <path d="M55 78 L54 84 M62 79 L62 84" fill="none" stroke={PICO} strokeWidth="1.8" strokeLinecap="round" />
      {/* Cuerpo y pecho */}
      <path d="M38 26 C56 22 76 38 81 60 C83 71 76 80 65 80 C48 80 34 66 31 48 C29 38 31 29 38 26 Z" fill={`url(#${id}-l)`} />
      <path d="M31 46 C34 64 46 79 64 80 C70 80 74 78 77 74 C62 74 47 62 41 45 Z" fill={C.pecho} />
      {/* La cabeza, que se ladea entera con su pico, su garganta y lo que lleve puesto */}
      <Box component="g" sx={{ transformOrigin: '46px 42px', transform: CABEZA[gesto] ?? 'none', transition: 'transform .45s cubic-bezier(.3, 1.4, .5, 1)' }}>
        <path d="M29 37 C28 47 32 55 39 57 C44 52 46 45 44 38 Z" fill={C.cuello} />
        <path d="M31.4 42 C32.6 47.4 35.2 51.4 38.6 53.4" fill="none" stroke="#fff" strokeWidth="1.3" strokeLinecap="round" opacity=".38" />
        <path d="M23 31 C23 20 31 13 41 13 C52 13 58 21 57 31 C56 39 48 44 39 43 C30 42 23 39 23 31 Z" fill={`url(#${id}-l)`} />
        {gesto === 'bosteza' ? <><path d="M25 29 C17 25 9 20 2 14 C10 24 17 30 25 33 Z" fill={PICO} /><path d="M25 34 C18 34 11 33 4 31 C11 37 18 38 25 37 Z" fill={PICO} /></>
          : <path d="M25 31 C17 29 9 26 2 22 C10 29 17 33 25 35 Z" fill={PICO} />}
        {gesto === 'contenta' && encarinada && <ellipse cx="33" cy="36" rx="3.6" ry="2.2" fill="#D98E8E" opacity="0.55" />}
        <Ojo gesto={gesto} ojo={ojo} pecho={C.pecho} lomo={C.lomo} parpado={parpado} />
        {prenda === 'cresta' && (
          <g fill={C.ala2}><path d="M38 14 C35 7 36 2 40 -2 C42 3 43 8 43 13 Z" /><path d="M43 13 C43 6 47 2 52 1 C52 6 50 11 47 15 Z" fill={C.ala} /><path d="M34 15 C30 10 29 6 30 2 C35 5 38 9 39 14 Z" fill={C.ala} /></g>
        )}
        {conChullo(prenda) && (
          <g>
            <path d="M50 20.5 C55 21 58.5 23.5 58 28 C57.5 33.5 55.5 38 53 41 C50.5 37 49.2 30 50 20.5 Z" fill={LANA.rojo2} />
            <path d="M51.2 30 C53.4 30.6 55.6 30.4 57.4 29.4" fill="none" stroke={LANA.oro} strokeWidth="1.3" strokeLinecap="round" />
            <path d="M53 41 L52.4 47.5" stroke={LANA.oro} strokeWidth="1.3" strokeLinecap="round" /><circle cx="52.3" cy="49.2" r="2" fill={LANA.oro} />
            <path d="M23.4 23 C21.8 11 31 3.6 41 3.6 C52 3.6 59.4 12 57.6 23 C47 19.4 34 19.4 23.4 23 Z" fill={LANA.rojo} />
            <path d="M27.6 11.6 C35 7.4 47.4 7.4 54.4 12.2" fill="none" stroke={LANA.oro} strokeWidth="1.7" strokeLinecap="round" />
            <path d="M25.6 14.9 C34.6 10.6 47.6 10.6 56.2 15.4" fill="none" stroke={LANA.agua} strokeWidth="1.3" strokeLinecap="round" />
            <path d="M23.5 23 C34 19.4 47 19.4 57.5 23 L57.4 17.6 C46.6 14.4 34.4 14.4 23.7 17.6 Z" fill={LANA.crema} />
            <path d="M25.6 20.9 l2.9 -2.7 l3 1.9 l3 -2.6 l3 2.2 l3 -2.3 l3 2.3 l3 -2.2 l3 2.6 l3 -1.9 l2.7 2.6" fill="none" stroke={LANA.rojo} strokeWidth="1.25" strokeLinejoin="round" strokeLinecap="round" />
            <circle cx="41" cy="2.6" r="3.5" fill={LANA.crema} /><circle cx="40" cy="1.8" r="1.2" fill="#fff" opacity=".7" />
          </g>
        )}
        {prenda === 'sombrero' && (
          <g>
            <path d="M28.5 17 C28 7 33.5 2.6 40.5 2.6 C47.5 2.6 53 7 52.5 17 Z" fill={LANA.crema} />
            <path d="M28.5 17 C36 14.6 45 14.6 52.5 17 L52.6 13.2 C45 10.9 36 10.9 28.4 13.2 Z" fill={LANA.tinta} />
            <path d="M17.5 18.6 C24 13.6 57 13.6 63.5 18.6 C58 22.6 23 22.6 17.5 18.6 Z" fill={LANA.crema} />
            <path d="M19.5 19.4 C28 21.8 53 21.8 61.5 19.4" fill="none" stroke={LANA.oro} strokeWidth="1" opacity=".8" />
          </g>
        )}
        {prenda === 'boina' && (
          <g><path d="M24 18 C22 8 34 2 46 4 C58 5 63 12 60 17 C50 21 34 22 24 18 Z" fill={MODO === 'oscuro' ? '#C46A73' : '#8C3B47'} /><path d="M45 4 C46 1 48 0 50 0" fill="none" stroke={MODO === 'oscuro' ? '#C46A73' : '#8C3B47'} strokeWidth="2" strokeLinecap="round" /></g>
        )}
        {prenda === 'gorro' && (
          <g><path d="M25 19 C28 6 44 2 56 10 C66 16 73 22 77 32 C69 28 63 25 57 23 C47 19 35 18 25 19 Z" fill={MODO === 'oscuro' ? '#8FAEE0' : '#5E7FA8'} /><path d="M23 20 C33 15 47 16 58 24" fill="none" stroke={C.pecho} strokeWidth="4" strokeLinecap="round" /><circle cx="78" cy="34" r="4.2" fill={C.pecho} /></g>
        )}
        {prenda === 'lupa' && (
          <g><circle cx="35" cy="29" r="9.6" fill="rgba(160, 205, 245, .22)" stroke={C.cuello} strokeWidth="2.6" /><path d="M42 36 L53 49" stroke={C.cuello} strokeWidth="3.4" strokeLinecap="round" /><path d="M30 24 C32 22 34 21.5 36 21.6" fill="none" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" opacity=".8" /></g>
        )}
        {prenda === 'lentes' && (
          <g fill="none" stroke={MODO === 'oscuro' ? '#F5F5F7' : '#1D1D1F'} strokeWidth="1.7">
            <circle cx="37" cy="28.5" r="7.6" /><path d="M44.6 27.5 C49 26 53 25.5 56.5 27" strokeLinecap="round" /><path d="M29.4 28 C27.5 27.5 26 27.8 24.6 28.6" strokeLinecap="round" />
          </g>
        )}
      </Box>
      {conPoncho(prenda) && (
        <g>
          <path d="M32.5 43.5 C39 50 50 50 56.5 44.5 C67 51 75.5 61.5 79.5 72.5 C67 79.5 48 80 35.5 70.5 C30.5 62.5 29.8 52 32.5 43.5 Z" fill={LANA.rojo} />
          <path d="M32.6 43.6 C39 50 50 50 56.4 44.6 L58.4 47.6 C50.6 53.6 38.6 53.6 31.8 46.8 Z" fill={LANA.crema} />
          <path d="M33.6 47.6 l2.6 1.8 l2.6 -1.2 l2.6 1.8 l2.7 -1.1 l2.7 1.4 l2.7 -1.5 l2.7 1 l2.6 -2" fill="none" stroke={LANA.agua} strokeWidth="1.1" strokeLinejoin="round" strokeLinecap="round" />
          <path d="M31.6 60.5 C42 69.5 60 71 76.6 64.5" fill="none" stroke={LANA.oro} strokeWidth="2.2" strokeLinecap="round" />
          <path d="M33 65 C44 73.6 61 75 78 68.6" fill="none" stroke={LANA.crema} strokeWidth="1.5" strokeLinecap="round" />
          <path d="M35.5 70.5 C48 80 67 79.5 79.5 72.5" fill="none" stroke={LANA.rojo2} strokeWidth="2.4" strokeLinecap="round" strokeDasharray="1.2 2.6" />
        </g>
      )}
      {prenda === 'corbata' && (
        <g>
          <path d="M32.6 44.6 L38.6 48.6 L35.2 52 Z" fill={LANA.crema} /><path d="M45.6 46.4 L39.4 48.8 L42.6 52.4 Z" fill={LANA.crema} />
          <path d="M36.9 47.6 L41 47.8 L40.5 51.2 L43.6 63.5 L39.6 68.6 L35.9 63 L37.6 51 Z" fill={LANA.azul} />
          <path d="M37.6 51 L40.5 51.2" stroke={LANA.tinta} strokeWidth="1" opacity=".5" /><path d="M37.4 57.5 L42.4 59.6" stroke={LANA.oro} strokeWidth="1.2" opacity=".9" />
        </g>
      )}
      {prenda === 'chalina' && (
        <g>
          <path d="M33 45 C40 52 50 51 55 46 C57 48 57 51 55 53 C49 58 39 57 32 51 C31 49 31 47 33 45 Z" fill={C.cuello} />
          <path d="M40 54 C40 61 38 67 35 71 L43 72 C46 67 47 61 47 55 Z" fill={C.cuello} /><path d="M36 69 L43.6 70" stroke={C.pecho} strokeWidth="1.2" />
        </g>
      )}
      {/* El ala de delante: plegada, saludando o batiendo */}
      <Box component="g"
        sx={{ transformOrigin: '56px 54px', transform: abre || gesto === 'saluda' ? 'none' : 'rotate(66deg) scale(0.86)', transition: 'transform .35s ease', animation: abre ? `${aleteo} .13s linear infinite` : gesto === 'saluda' ? `${saludo} .42s ease-in-out 4` : 'none' }}>
        <path d="M52 46 C62 26 84 14 106 16 C100 34 84 54 60 62 C54 60 51 53 52 46 Z" fill={`url(#${id}-a)`} />
        {/* Las plumas del ala: tres trazos, para que no sea una mancha lisa. */}
        <g fill="none" stroke={C.ala2} strokeWidth="1.1" strokeLinecap="round" opacity=".55">
          <path d="M58 52 C70 40 86 28 101 20" /><path d="M59.5 56.5 C71 48 84 38 95 29" /><path d="M56.5 47.5 C66 35 80 24 96 18" />
        </g>
      </Box>
      {gesto === 'celebra' && [[20, 14, 0], [64, 4, 0.12], [98, 20, 0.22]].map(([x, y, d]) => (
        <Box key={x} component="circle" cx={x} cy={y} r={2.6} fill={C.cuello} sx={{ transformBox: 'fill-box', transformOrigin: 'center', opacity: 0, animation: `${chispa} .9s ease-out ${d}s` }} />
      ))}
      {gesto === 'contenta' && [[12, 12, 0], [60, 4, 0.5]].map(([x, y, d]) => (
        <Box key={x} component="path" d={`M${x} ${y + 3} c-3 -4 -8 0 0 6 c8 -6 3 -10 0 -6 Z`} fill="#C9797F" sx={{ transformBox: 'fill-box', transformOrigin: 'center', opacity: 0, animation: `${chispa} 1.4s ease-out ${d}s infinite` }} />
      ))}
    </Box>
  )
})
