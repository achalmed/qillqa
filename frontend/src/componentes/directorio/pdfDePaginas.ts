/**
 * UN PDF CON UNA IMAGEN POR PÁGINA (2026-12-21, Edison: «generar imagen y PDF desde el Directorio, similar a la Agenda»).
 * Se arma en el equipo, sin dependencias: cada página es un JPEG tal cual (DCTDecode) que la ocupa entera, con el tamaño
 * que se le pida en puntos (una A4 vertical u horizontal). Es la técnica de `pdfDeImagen` de la Agenda (Minka) y de las
 * páginas fotografiadas de la Mesa de Partes, para varias páginas. Puro; pruebas en `pruebas/pdfDePaginas.test.ts`.
 */
export interface PaginaJpeg {
  jpeg: Uint8Array
  /** Píxeles de la imagen. */
  ancho: number
  alto: number
  /** Tamaño de la página en puntos (1/72 de pulgada). */
  puntosAncho: number
  puntosAlto: number
}

export function pdfDePaginas(paginas: PaginaJpeg[]): Uint8Array<ArrayBuffer> {
  if (!paginas.length) throw new Error('No hay páginas que poner en el PDF.')
  for (const p of paginas) {
    if (!p.jpeg.length || !(p.ancho > 0 && p.alto > 0 && p.puntosAncho > 0 && p.puntosAlto > 0)) throw new Error('Una página del PDF salió vacía.')
  }
  const ascii = new TextEncoder()
  const partes: Uint8Array[] = []
  const inicios: number[] = []
  let largo = 0
  const poner = (b: Uint8Array | string) => {
    const bytes = typeof b === 'string' ? ascii.encode(b) : b
    partes.push(bytes)
    largo += bytes.length
  }
  const objeto = (cuerpo: string, datos?: Uint8Array) => {
    inicios.push(largo)
    poner(`${inicios.length} 0 obj\n${cuerpo}\n`)
    if (datos) { poner('stream\n'); poner(datos); poner('\nendstream\n') }
    poner('endobj\n')
  }
  // 1 catálogo, 2 páginas; luego, por página k (desde 0): página 3+3k, dibujo 4+3k, imagen 5+3k.
  const pagina = (k: number) => 3 + 3 * k
  poner('%PDF-1.4\n')
  poner(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]))   // bytes altos: «este archivo es binario»
  objeto('<< /Type /Catalog /Pages 2 0 R >>')
  objeto(`<< /Type /Pages /Kids [${paginas.map((_, k) => `${pagina(k)} 0 R`).join(' ')}] /Count ${paginas.length} >>`)
  paginas.forEach((p, k) => {
    const w = p.puntosAncho.toFixed(2)
    const h = p.puntosAlto.toFixed(2)
    const dibujo = ascii.encode(`q ${w} 0 0 ${h} 0 0 cm /Im Do Q`)
    objeto(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im ${pagina(k) + 2} 0 R >> >> /Contents ${pagina(k) + 1} 0 R >>`)
    objeto(`<< /Length ${dibujo.length} >>`, dibujo)
    objeto(`<< /Type /XObject /Subtype /Image /Width ${p.ancho} /Height ${p.alto} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>`, p.jpeg)
  })
  // La tabla de referencias: cada entrada mide exactamente 20 bytes.
  const xref = largo
  const n = inicios.length + 1
  poner(`xref\n0 ${n}\n0000000000 65535 f \n${inicios.map((i) => `${String(i).padStart(10, '0')} 00000 n \n`).join('')}`)
  poner(`trailer\n<< /Size ${n} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  const salida: Uint8Array<ArrayBuffer> = new Uint8Array(largo)
  let en = 0
  for (const b of partes) { salida.set(b, en); en += b.length }
  return salida
}
