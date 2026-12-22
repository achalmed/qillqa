/**
 * LOS CONTACTOS COMO IMAGEN O PDF (2026-12-21, Edison: «generar imagen y PDF desde el Directorio, similar a lo que hace la
 * Agenda»). El servidor resuelve las celdas (`formato: 'cuadro'` de `POST /api/directorio/contactos/descargar`, las mismas
 * de la tabla a medida del Markdown, sin el DNI); aquí se dibujan en un lienzo, no se copia la pantalla, como la imagen de
 * la Agenda: siempre en claro, y NADA SE CORTA (se mide todo antes de dibujar; una celda larga se parte en renglones).
 *
 * La imagen es un solo cuadro alto para compartir por chat; el PDF, hojas A4 (verticales si la tabla cabe, si no
 * apaisadas) con el encabezado de la tabla repetido en cada hoja, el título de un grupo nunca solo al pie y «Página n de
 * N». Lo puro (`partir`, `repartir`, `maquetar`, `paginar`) se prueba en `pruebas/cuadroContactos.test.ts`.
 */
import { pdfDePaginas, type PaginaJpeg } from './pdfDePaginas.ts'

export interface Cuadro {
  titulo: string
  subtitulo: string
  columnas: { clave: string; rotulo: string }[]
  bloques: ({ titulo: string; nivel: 2 | 3 } | { filas: string[][] })[]
  abreviaturas: string
  nota: string
}

export type Medir = (texto: string, fuente: string) => number

// La letra y los colores de la imagen de la Agenda, para que todo lo que se comparte desde Qillqa se vea de una familia.
const LETRA = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, Inter, "Helvetica Neue", Arial, sans-serif'
const TINTA = '#1D1D1F'
const SECUNDARIO = '#515154'
const TENUE = '#66666B'
const LINEA = '#D1D1D6'
const FONDO_ENCABEZADO = '#F2F2F7'
const FONDO_ALTERNO = '#FAFAFC'

const TAM = { titulo: 22, subtitulo: 13, h2: 16, h3: 14, encabezado: 12, celda: 13, parrafo: 12, pie: 10 }
const PAD_H = 7
const PAD_V = 5
const MARGEN = 40
const MIN_COLUMNA = 44
const MAX_NATURAL = 320
/** Lo que mide la hoja A4 en píxeles CSS (96 por pulgada) y en puntos del PDF. */
const A4 = { corto: 794, largo: 1123, puntosCorto: 595.28, puntosLargo: 841.89 }
const ESCALA = 2
/** El lienzo más grande que dibuja Safari del iPhone (16 megapíxeles) y el lado más largo de cualquier navegador. */
const PIXELES_MAXIMOS = 16_000_000
const LADO_MAXIMO = 32_000
const PIE = 22

export const fuente = (tam: number, peso: 400 | 600 | 700 = 400) => `${peso} ${tam}px ${LETRA}`
const interlinea = (tam: number) => Math.ceil(tam * 1.35)

/** Parte un texto en renglones que caben en `ancho`: por palabras y, una palabra más ancha que el renglón, por letras.
 *  Un texto vacío es un renglón vacío (la celda conserva su alto). */
export function partir(texto: string, ancho: number, letra: string, medir: Medir): string[] {
  const palabras = texto.split(/\s+/).filter(Boolean)
  if (!palabras.length) return ['']
  const renglones: string[] = []
  let actual = ''
  const cerrar = () => { if (actual) renglones.push(actual); actual = '' }
  for (const palabra of palabras) {
    const junto = actual ? `${actual} ${palabra}` : palabra
    if (medir(junto, letra) <= ancho) { actual = junto; continue }
    cerrar()
    if (medir(palabra, letra) <= ancho) { actual = palabra; continue }
    for (const letraSuelta of palabra) {
      if (actual && medir(actual + letraSuelta, letra) > ancho) cerrar()
      actual += letraSuelta
    }
  }
  cerrar()
  return renglones
}

/** Los anchos de las columnas para `total`: si lo natural cabe, lo que sobra se reparte en proporción (salvo en las
 *  `fijas`, como el N.º); si no cabe, las angostas conservan lo suyo y las anchas se reparten lo demás por igual. */
export function repartir(naturales: number[], total: number, fijas: ReadonlySet<number> = new Set()): number[] {
  const suma = naturales.reduce((a, b) => a + b, 0)
  if (suma <= total) {
    const estirables = naturales.map((n, i) => (fijas.has(i) ? 0 : n))
    const base = estirables.reduce((a, b) => a + b, 0)
    return naturales.map((n, i) => n + (base ? ((total - suma) * estirables[i]) / base : 0))
  }
  const anchos: (number | null)[] = naturales.map(() => null)
  for (;;) {
    const libres = anchos.flatMap((a, i) => (a === null ? [i] : []))
    if (!libres.length) break
    const ocupado = anchos.reduce<number>((a, b) => a + (b ?? 0), 0)
    const justo = (total - ocupado) / libres.length
    const angostas = libres.filter((i) => naturales[i] <= justo)
    if (!angostas.length) { for (const i of libres) anchos[i] = Math.max(MIN_COLUMNA, justo); break }
    for (const i of angostas) anchos[i] = naturales[i]
  }
  return anchos.map((a) => a ?? MIN_COLUMNA)
}

export type Pieza =
  | { tipo: 'cabecera'; alto: number; titulo: string[]; subtitulo: string[] }
  | { tipo: 'grupo'; alto: number; nivel: 2 | 3; renglones: string[] }
  | { tipo: 'tabla'; encabezado: Fila; filas: Fila[] }
  | { tipo: 'parrafo'; alto: number; renglones: string[] }
export interface Fila { alto: number; celdas: string[][]; n: number }
/** Lo que va en una página (o en la imagen): la pieza y su altura desde el borde del contenido. */
export type Puesto =
  | { tipo: 'cabecera' | 'grupo' | 'parrafo'; y: number; pieza: Exclude<Pieza, { tipo: 'tabla' }> }
  | { tipo: 'encabezado' | 'fila'; y: number; fila: Fila }
export interface Maqueta { anchoTabla: number; anchos: number[]; piezas: Pieza[]; numero: number }

/** El ancho natural de la tabla: lo que pide cada columna sin partir renglones (hasta un tope). */
export function anchoNatural(c: Cuadro, medir: Medir): number[] {
  return c.columnas.map((col, i) => {
    let mayor = medir(col.rotulo, fuente(TAM.encabezado, 600))
    for (const b of c.bloques) {
      if (!('filas' in b)) continue
      for (const f of b.filas) mayor = Math.max(mayor, medir(f[i] ?? '', fuente(TAM.celda, col.clave === 'nombre' ? 600 : 400)))
    }
    return Math.ceil(Math.min(mayor, col.clave === 'numero' ? mayor : MAX_NATURAL)) + 2 * PAD_H
  })
}

/** Mide todo el cuadro para una tabla de `anchoTabla` píxeles: anchos de columna, renglones de cada celda y alturas. */
export function maquetar(c: Cuadro, anchoTabla: number, medir: Medir): Maqueta {
  const numero = c.columnas.findIndex((col) => col.clave === 'numero')
  const anchos = repartir(anchoNatural(c, medir), anchoTabla, new Set(numero >= 0 ? [numero] : []))
  const piezas: Pieza[] = []
  const tit = partir(c.titulo, anchoTabla, fuente(TAM.titulo, 700), medir)
  const sub = c.subtitulo ? partir(c.subtitulo, anchoTabla, fuente(TAM.subtitulo), medir) : []
  piezas.push({ tipo: 'cabecera', titulo: tit, subtitulo: sub,
    alto: tit.length * Math.ceil(TAM.titulo * 1.25) + (sub.length ? 6 + sub.length * interlinea(TAM.subtitulo) : 0) + 16 })
  const fila = (textos: string[], tam: number, n: number, encabezado: boolean): Fila => {
    const celdas = textos.map((t, i) => partir(t, anchos[i] - 2 * PAD_H,
      fuente(tam, encabezado || c.columnas[i]?.clave === 'nombre' ? 600 : 400), medir))
    return { celdas, n, alto: Math.max(1, ...celdas.map((r) => r.length)) * interlinea(tam) + 2 * PAD_V }
  }
  const encabezado = () => fila(c.columnas.map((col) => col.rotulo), TAM.encabezado, 0, true)
  let n = 0
  for (const b of c.bloques) {
    if ('filas' in b) {
      piezas.push({ tipo: 'tabla', encabezado: encabezado(), filas: b.filas.map((f) => fila(f, TAM.celda, n++, false)) })
    } else {
      const tam = b.nivel === 2 ? TAM.h2 : TAM.h3
      const renglones = partir(b.titulo, anchoTabla, fuente(tam, 700), medir)
      piezas.push({ tipo: 'grupo', nivel: b.nivel, renglones, alto: (b.nivel === 2 ? 16 : 10) + renglones.length * Math.ceil(tam * 1.3) + 6 })
    }
  }
  for (const texto of [c.abreviaturas, c.nota]) {
    if (!texto.trim()) continue
    const renglones = texto.split('\n').flatMap((p) => partir(p, anchoTabla, fuente(TAM.parrafo), medir))
    piezas.push({ tipo: 'parrafo', renglones, alto: 12 + renglones.length * Math.ceil(TAM.parrafo * 1.4) })
  }
  return { anchoTabla, anchos, piezas, numero }
}

/** Reparte las piezas en páginas de `altoUtil`: el encabezado de la tabla se repite en cada página que la continúa, el
 *  título de un grupo baja con su primera fila y una fila nunca se parte (si sola no cabe, va sola en su página).
 *  Con `altoUtil` infinito es la imagen: una sola página. */
export function paginar(piezas: Pieza[], altoUtil: number): Puesto[][] {
  const paginas: Puesto[][] = []
  let actual: Puesto[] = []
  let y = 0
  const nueva = () => { paginas.push(actual); actual = []; y = 0 }
  const cabe = (alto: number) => y === 0 || y + alto <= altoUtil
  const loQueSigue = (i: number): number => {
    const p = piezas[i]
    if (!p) return 0
    if (p.tipo === 'tabla') return p.encabezado.alto + (p.filas[0]?.alto ?? 0)
    if (p.tipo === 'grupo') return p.alto + loQueSigue(i + 1)
    return 0
  }
  piezas.forEach((p, i) => {
    if (p.tipo === 'tabla') {
      if (!cabe(loQueSigue(i))) nueva()
      actual.push({ tipo: 'encabezado', y, fila: p.encabezado }); y += p.encabezado.alto
      for (const f of p.filas) {
        // Solo el encabezado en la página: la fila va aunque no quepa (no hay dónde ponerla mejor).
        if (y + f.alto > altoUtil && y > p.encabezado.alto) {
          nueva()
          actual.push({ tipo: 'encabezado', y, fila: p.encabezado }); y += p.encabezado.alto
        }
        actual.push({ tipo: 'fila', y, fila: f }); y += f.alto
      }
      return
    }
    if (!cabe(p.tipo === 'grupo' ? loQueSigue(i) : p.alto)) nueva()
    actual.push({ tipo: p.tipo, y, pieza: p }); y += p.alto
  })
  if (actual.length) paginas.push(actual)
  return paginas
}

export const altoDe = (pagina: Puesto[]) =>
  pagina.reduce((a, p) => Math.max(a, p.y + ('fila' in p ? p.fila.alto : p.pieza.alto)), 0)

// ---------------------------------------------------------------- el dibujo

function dibujar(ctx: CanvasRenderingContext2D, m: Maqueta, columnas: Cuadro['columnas'], pagina: Puesto[], x0: number, y0: number) {
  ctx.textBaseline = 'top'
  const xs = m.anchos.reduce<number[]>((a, w) => [...a, a[a.length - 1] + w], [x0])
  for (const p of pagina) {
    const y = y0 + p.y
    if (p.tipo === 'cabecera' && p.pieza.tipo === 'cabecera') {
      ctx.fillStyle = TINTA; ctx.font = fuente(TAM.titulo, 700)
      p.pieza.titulo.forEach((r, i) => ctx.fillText(r, x0, y + i * Math.ceil(TAM.titulo * 1.25)))
      const ys = y + p.pieza.titulo.length * Math.ceil(TAM.titulo * 1.25) + 6
      ctx.fillStyle = SECUNDARIO; ctx.font = fuente(TAM.subtitulo)
      p.pieza.subtitulo.forEach((r, i) => ctx.fillText(r, x0, ys + i * interlinea(TAM.subtitulo)))
    } else if (p.tipo === 'grupo' && p.pieza.tipo === 'grupo') {
      const { nivel, renglones } = p.pieza
      const tam = nivel === 2 ? TAM.h2 : TAM.h3
      ctx.fillStyle = nivel === 2 ? TINTA : SECUNDARIO; ctx.font = fuente(tam, 700)
      renglones.forEach((r, i) => ctx.fillText(r, x0, y + (nivel === 2 ? 16 : 10) + i * Math.ceil(tam * 1.3)))
    } else if (p.tipo === 'parrafo' && p.pieza.tipo === 'parrafo') {
      ctx.fillStyle = TENUE; ctx.font = fuente(TAM.parrafo)
      p.pieza.renglones.forEach((r, i) => ctx.fillText(r, x0, y + 12 + i * Math.ceil(TAM.parrafo * 1.4)))
    } else if (p.tipo === 'encabezado' || p.tipo === 'fila') {
      const encabezado = p.tipo === 'encabezado'
      const tam = encabezado ? TAM.encabezado : TAM.celda
      const fondo = encabezado ? FONDO_ENCABEZADO : p.fila.n % 2 ? FONDO_ALTERNO : ''
      if (fondo) { ctx.fillStyle = fondo; ctx.fillRect(x0, y, m.anchoTabla, p.fila.alto) }
      p.fila.celdas.forEach((renglones, i) => {
        const clave = columnas[i]?.clave
        ctx.font = fuente(tam, encabezado || clave === 'nombre' ? 600 : 400)
        ctx.fillStyle = encabezado ? SECUNDARIO : clave === 'numero' ? TENUE : TINTA
        const centrado = clave === 'numero'
        ctx.textAlign = centrado ? 'center' : 'left'
        const x = centrado ? (xs[i] + xs[i + 1]) / 2 : xs[i] + PAD_H
        renglones.forEach((r, k) => ctx.fillText(r, x, y + PAD_V + k * interlinea(tam) + (interlinea(tam) - tam) / 2))
      })
      ctx.textAlign = 'left'
      // La cuadrícula: el borde de la fila y las divisiones de columna.
      ctx.strokeStyle = LINEA; ctx.lineWidth = 1
      ctx.beginPath()
      ctx.rect(x0 + 0.5, y + 0.5, m.anchoTabla - 1, p.fila.alto)
      for (const x of xs.slice(1, -1)) { ctx.moveTo(Math.round(x) + 0.5, y); ctx.lineTo(Math.round(x) + 0.5, y + p.fila.alto) }
      ctx.stroke()
    }
  }
}

function lienzo(ancho: number, alto: number, escala: number) {
  const c = document.createElement('canvas')
  c.width = Math.round(ancho * escala)
  c.height = Math.round(alto * escala)
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('Este navegador no dibuja imágenes.')
  ctx.scale(escala, escala)
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, ancho, alto)
  return { c, ctx }
}

function medidor(): Medir {
  const ctx = document.createElement('canvas').getContext('2d')
  if (!ctx) throw new Error('Este navegador no dibuja imágenes.')
  return (texto, letra) => { ctx.font = letra; return ctx.measureText(texto).width }
}

/** La calidad del JPEG de cada hoja: el doble de resolución mantiene la letra nítida al imprimir y 0,72 deja la hoja en
 *  unos 300 KB (con 0,9 pesaba 400). */
const CALIDAD_JPEG = 0.72

function blobDe(c: HTMLCanvasElement, tipo: 'image/png' | 'image/jpeg'): Promise<Blob> {
  return new Promise((ok, mal) => c.toBlob((b) => (b ? ok(b) : mal(new Error('No se pudo armar la imagen.'))), tipo, CALIDAD_JPEG))
}

/** El cuadro entero en una imagen: el ancho que pide la tabla (entre 600 y 1400 píxeles) y el alto de todo. Con tantos
 *  contactos que la imagen ya no se leería, pide el PDF en vez de achicar la letra. */
export async function cuadroPng(c: Cuadro): Promise<Blob> {
  await document.fonts?.ready
  const medir = medidor()
  const anchoTabla = Math.min(1400, Math.max(600, anchoNatural(c, medir).reduce((a, b) => a + b, 0)))
  const m = maquetar(c, anchoTabla, medir)
  const [pagina] = paginar(m.piezas, Infinity)
  const ancho = anchoTabla + 2 * MARGEN
  const alto = altoDe(pagina) + 2 * MARGEN
  const escala = Math.min(ESCALA, Math.sqrt(PIXELES_MAXIMOS / (ancho * alto)), LADO_MAXIMO / alto)
  if (escala < 1) throw new Error('Son demasiados contactos para una imagen que se pueda leer: descárguelos en PDF o filtre la lista.')
  const { c: lz, ctx } = lienzo(ancho, alto, escala)
  dibujar(ctx, m, c.columnas, pagina, MARGEN, MARGEN)
  return blobDe(lz, 'image/png')
}

/** El cuadro en hojas A4: vertical si la tabla cabe a lo ancho, si no apaisada; con «Página n de N» al pie. */
export async function cuadroPdf(c: Cuadro): Promise<Blob> {
  await document.fonts?.ready
  const medir = medidor()
  const natural = anchoNatural(c, medir).reduce((a, b) => a + b, 0)
  const vertical = natural <= A4.corto - 2 * MARGEN
  const ancho = vertical ? A4.corto : A4.largo
  const alto = vertical ? A4.largo : A4.corto
  const m = maquetar(c, ancho - 2 * MARGEN, medir)
  const paginas = paginar(m.piezas, alto - 2 * MARGEN - PIE)
  const hechas: PaginaJpeg[] = []
  for (const [k, pagina] of paginas.entries()) {
    const { c: lz, ctx } = lienzo(ancho, alto, ESCALA)
    dibujar(ctx, m, c.columnas, pagina, MARGEN, MARGEN)
    ctx.font = fuente(TAM.pie); ctx.fillStyle = TENUE; ctx.textBaseline = 'alphabetic'
    const pie = `Página ${k + 1} de ${paginas.length}`
    const anchoPie = medir(pie, fuente(TAM.pie))
    ctx.fillText(pie, ancho - MARGEN - anchoPie, alto - MARGEN / 2)
    if (k > 0) ctx.fillText(recortar(c.titulo, ancho - 2 * MARGEN - anchoPie - 24, fuente(TAM.pie), medir), MARGEN, alto - MARGEN / 2)
    const jpeg = new Uint8Array(await (await blobDe(lz, 'image/jpeg')).arrayBuffer())
    hechas.push({ jpeg, ancho: lz.width, alto: lz.height,
      puntosAncho: vertical ? A4.puntosCorto : A4.puntosLargo, puntosAlto: vertical ? A4.puntosLargo : A4.puntosCorto })
  }
  return new Blob([pdfDePaginas(hechas)], { type: 'application/pdf' })
}

function recortar(texto: string, ancho: number, letra: string, medir: Medir): string {
  if (medir(texto, letra) <= ancho) return texto
  let t = texto
  while (t && medir(`${t}…`, letra) > ancho) t = t.slice(0, -1)
  return `${t.trimEnd()}…`
}

/** La imagen al portapapeles, para pegarla en un chat. Se escribe en el mismo clic y la imagen llega después (la promesa
 *  dentro del ClipboardItem): Safari del iPhone solo deja copiar durante el gesto, y traer el cuadro tarda. Sin permiso
 *  (la ventana no está al frente) o sin soporte, falla con un mensaje que dice qué hacer. */
export async function copiarCuadro(traer: () => Promise<Cuadro>): Promise<void> {
  if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') throw new Error('Este navegador no copia imágenes; descárguela.')
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': traer().then(cuadroPng) })])
  } catch (e) {
    if (e instanceof DOMException && e.name === 'NotAllowedError') {
      throw new Error('El navegador no dejó copiar la imagen (la ventana debe estar al frente); vuelva a intentarlo o descárguela.')
    }
    throw e
  }
}
