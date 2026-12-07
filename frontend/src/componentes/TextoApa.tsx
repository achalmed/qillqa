/**
 * Una referencia APA 7 en pantalla (2026-11-16, docs/decisiones.md §Toda fuente, en APA 7): el título en cursiva (las
 * marcas `CURSIVA` de `@qillqa/tiqsi/apa` o el `*…*` de la cita de la biblioteca) y la URL entera, sin recortar, como
 * enlace que parte línea donde haga falta. La forma la arma `fuentesApa.ts` o Tiqsi; aquí solo se pinta.
 */
import Box from '@mui/material/Box'
import Link from '@mui/material/Link'
import { CURSIVA } from '@qillqa/tiqsi/apa'

const URL = /(https?:\/\/\S+)/g

function conEnlaces(t: string, clave: string) {
  return t.split(URL).map((x, i) => (i % 2
    ? <Link key={`${clave}-${i}`} href={x} target="_blank" rel="noopener" sx={{ overflowWrap: 'anywhere' }}>{x}</Link>
    : x))
}

export default function TextoApa({ texto }: { texto: string }) {
  // `*…*` (la cita de la biblioteca, `cita_apa_md`) se lee como las marcas de Tiqsi.
  const t = texto.replace(/\*([^*]+)\*/g, `${CURSIVA[0]}$1${CURSIVA[1]}`)
  const partes: { cursiva: boolean; texto: string }[] = []
  let resto = t
  while (resto) {
    const a = resto.indexOf(CURSIVA[0])
    const c = a < 0 ? -1 : resto.indexOf(CURSIVA[1], a)
    if (a < 0 || c < 0) { partes.push({ cursiva: false, texto: resto.split(CURSIVA[0]).join('').split(CURSIVA[1]).join('') }); break }
    if (a > 0) partes.push({ cursiva: false, texto: resto.slice(0, a) })
    partes.push({ cursiva: true, texto: resto.slice(a + 1, c) })
    resto = resto.slice(c + 1)
  }
  return (
    <Box component="span" sx={{ overflowWrap: 'anywhere' }}>
      {partes.map((p, i) => (p.cursiva ? <i key={i}>{conEnlaces(p.texto, String(i))}</i> : <span key={i}>{conEnlaces(p.texto, String(i))}</span>))}
    </Box>
  )
}
