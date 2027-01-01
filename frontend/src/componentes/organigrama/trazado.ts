/* organigrama/trazado.ts: de los órganos y lo que los une a cajas y líneas con su lugar (2026-12-24). Puro, sin React:
   la pantalla, el SVG, el PDF y la impresión salen del mismo trazado.

   El lugar lo da la clase del órgano, como recomiendan los Lineamientos 02-2020-SGP (Anexo 1): el control, la defensa y
   los consultivos a la altura del órgano que los tiene; el apoyo a la izquierda y el asesoramiento a la derecha; la línea
   abajo; los desconcentrados y los programas más abajo, tras una separación; los adscritos aparte y sin línea. El trazo lo
   da el vínculo, nunca la clase: es lo que el organigrama oficial de cada entidad puede declarar distinto. */

export type Vinculo = 'jerarquica' | 'control' | 'defensa' | 'consultiva' | 'coordinacion' | 'funcional' | 'adscripcion' | 'aparte' | 'relacion'
export interface Organo {
  id: number
  nombre: string
  clase: string            // la del catálogo de criterios.py; '' si no se sabe
  vinculo: Vinculo         // el trazo que lo une al que tiene encima («aparte»: discontinuo solo porque su oficial lo dibuja así)
  notas?: string[]         // a quién más responde, bajo su nombre
  hijos: Organo[]
  dentro?: string[]        // lo que el oficial dibuja en la misma caja (la Vicegobernación)
  banda?: string           // el rótulo de su banda, si el oficial la nombra de otro modo
  plegados?: number        // cuántos órganos quedan sin dibujar bajo él
  tambien?: { id: number; tipo: Vinculo }[]   // a quién más responde o con quién coordina
}
export interface Caja {
  id: number; x: number; y: number; w: number; h: number; lineas: string[]; dentro: string[]; notas: string[]
  nivel: number; clase: string; plegados: number
  sinFicha?: boolean       // la nombra una norma y no está en el Directorio
}
export interface Linea { puntos: [number, number][]; tipo: Vinculo; de: number; a: number }
export interface Separacion { x1: number; x2: number; y: number; texto: string }
export interface Trazo { x1: number; y1: number; x2: number; y2: number; tipo: Vinculo }
/** `lineas` dice qué une a quién (para resaltar); `trazos` es lo mismo sin repetir tramos, que es lo que se pinta: varias
    líneas discontinuas encimadas se ven continuas. */
export interface Trazado { cajas: Caja[]; lineas: Linea[]; trazos: Trazo[]; separaciones: Separacion[]; w: number; h: number }

/** El alto que ocupa una caja con su aviso de cuántos órganos tiene plegados. */
const ocupa = (c: Caja) => c.h + (c.plegados ? 16 : 0)

const W = 158, W1 = 196, GX = 26, GV = 26, GP = 8, LADO = 30, MARGEN = 24
export const LETRA = 10.5, RENGLON = 13, LETRA_NOTA = 9, RENGLON_NOTA = 11.5
const FILAS_ARRIBA = 5, FILAS_BANDA = 4, FILAS_PILA = 7

const ARRIBA_IZQ = ['organo_control', 'organo_defensa']
const ARRIBA_DER = ['organo_consultivo', 'organo_coordinacion', 'comision', 'organo_resolutivo', 'organo_especializado']
const BANDAS: Record<string, string> = {
  organo_desconcentrado: 'Órganos desconcentrados', programa: 'Programas y proyectos especiales', proyecto: 'Programas y proyectos especiales',
}

/** Parte el nombre en renglones por palabras. Nunca lo recorta: la caja crece. */
export function renglones(texto: string, ancho: number, letra = LETRA): string[] {
  const max = Math.floor(ancho / (letra * 0.54))
  const salida: string[] = []
  let actual = ''
  for (const p of texto.split(/\s+/)) {
    if (actual && (actual + ' ' + p).length > max) { salida.push(actual); actual = p } else actual = actual ? actual + ' ' + p : p
  }
  return actual ? [...salida, actual] : salida
}

/** Un trozo del dibujo con su eje en x = 0 y su caja (si tiene) en y = 0. */
interface Bloque { izq: number; der: number; alto: number; caja: Caja | null; cajas: Caja[]; lineas: Linea[]; separaciones: Separacion[] }
const vacio = (): Bloque => ({ izq: 0, der: 0, alto: 0, caja: null, cajas: [], lineas: [], separaciones: [] })

function pegar(a: Bloque, b: Bloque, dx: number, dy: number) {
  for (const c of b.cajas) { c.x += dx; c.y += dy; a.cajas.push(c) }
  for (const l of b.lineas) { l.puntos = l.puntos.map(([x, y]) => [x + dx, y + dy]); a.lineas.push(l) }
  for (const s of b.separaciones) { s.x1 += dx; s.x2 += dx; s.y += dy; a.separaciones.push(s) }
  a.izq = Math.min(a.izq, b.izq + dx); a.der = Math.max(a.der, b.der + dx); a.alto = Math.max(a.alto, b.alto + dy)
}

export function nuevaCaja(o: Organo, nivel: number, ancho?: number): Caja {
  const w = ancho ?? (nivel <= 1 ? W1 : W)
  const lineas = renglones(o.nombre, w - 16), dentro = (o.dentro ?? []).flatMap((d) => renglones(d, w - 30))
  const notas = (o.notas ?? []).flatMap((n) => renglones(n, w - 14, LETRA_NOTA))
  const h = Math.max(nivel <= 1 ? 44 : 34, lineas.length * RENGLON + 14) + (dentro.length ? dentro.length * RENGLON + 14 : 0) + (notas.length ? notas.length * RENGLON_NOTA + 3 : 0)
  return { id: o.id, x: -w / 2, y: 0, w, h, lineas, dentro, notas, nivel, clase: o.clase, plegados: o.plegados ?? 0 }
}

/** Dónde va un órgano respecto del que tiene encima. Dentro de una banda no se abre otra igual (las redes de salud bajo la
    dirección regional): ya están en ella. */
const lugar = (o: Organo, padre: Organo): 'izq' | 'der' | 'apoyo' | 'asesor' | 'banda' | 'abajo' =>
  o.vinculo !== 'jerarquica' && ARRIBA_DER.includes(o.clase) ? 'der'
    : ARRIBA_IZQ.includes(o.clase) ? 'izq' : ARRIBA_DER.includes(o.clase) ? 'der'
      : o.clase === 'organo_apoyo' ? 'apoyo' : o.clase === 'organo_asesoramiento' ? 'asesor'
        : o.banda || (BANDAS[o.clase] && BANDAS[o.clase] !== BANDAS[padre.clase]) ? 'banda' : 'abajo'
const hoja = (o: Organo) => !o.hijos.length

/** Una pila de cajas colgada de su lomo, para hojas seguidas. */
function pila(lista: Organo[], nivel: number, padre: number): Bloque {
  const b = vacio()
  let y = 0
  for (const o of lista) {
    const c = nuevaCaja(o, nivel, W - 14)
    c.x = -W / 2 + 14; c.y = y
    b.cajas.push(c)
    b.lineas.push({ puntos: [[-W / 2, 0], [-W / 2, y + c.h / 2], [c.x, y + c.h / 2]], tipo: o.vinculo, de: padre, a: o.id })
    y += ocupa(c) + GP
  }
  b.izq = -W / 2; b.der = W / 2; b.alto = y - GP
  return b
}

const partir = <T,>(l: T[], n: number): T[][] => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, i * n + n))

/** Las cajas que van a la altura del órgano, en columnas, unidas por un lomo del lado del órgano. */
function alCostado(b: Bloque, dueno: Caja, lista: Organo[], nivel: number, signo: 1 | -1) {
  if (!lista.length) return
  const medio = dueno.y + dueno.h / 2
  let x = signo * (dueno.w / 2 + LADO)
  const inicio = x
  partir(lista, FILAS_ARRIBA).forEach((columna, k) => {
    const bs = columna.map((o) => bloque(o, nivel + 1))
    const cerca = Math.max(...bs.map((s) => (signo > 0 ? -s.izq : s.der))), lejos = Math.max(...bs.map((s) => (signo > 0 ? s.der : -s.izq)))
    const eje = x + signo * cerca, lomo = x - signo * (LADO / 2)
    let y = bs.length === 1 && !k ? Math.max(0, medio - bs[0].caja!.h / 2) : 0
    bs.forEach((s, i) => {
      const c = s.caja!, yc = y + c.h / 2, borde = eje + signo * -c.w / 2
      const o = columna[i]
      b.lineas.push({ puntos: k ? [[inicio - signo * LADO / 2, medio], [inicio - signo * LADO / 2, -10], [lomo, -10], [lomo, yc], [borde, yc]]
        : [[signo * dueno.w / 2, medio], [lomo, medio], [lomo, yc], [borde, yc]], tipo: o.vinculo, de: dueno.id, a: o.id })
      pegar(b, s, eje, y)
      y += s.alto + GP + 4
    })
    x = eje + signo * (lejos + LADO)
  })
}

/** Bloques en fila bajo una línea común. Con `canal`, deja libre el eje para que el tronco siga hacia abajo. */
function enFila(b: Bloque, bloques: { b: Bloque; tipo: Vinculo; id: number }[], y: number, desde: number, padre: number, canal: boolean) {
  const lugares: number[] = []
  const anchos = bloques.map((s) => s.b.der - s.b.izq)
  const total = anchos.reduce((s, a) => s + a + GX, -GX)
  if (canal && bloques.length > 1) {
    let corte = 0, suma = 0
    while (corte < bloques.length - 1 && suma + anchos[corte] / 2 < total / 2) suma += anchos[corte++] + GX
    let x = -GX
    for (let i = corte - 1; i >= 0; i--) { lugares[i] = x - bloques[i].b.der; x -= anchos[i] + GX }
    x = GX
    for (let i = corte; i < bloques.length; i++) { lugares[i] = x - bloques[i].b.izq; x += anchos[i] + GX }
  } else if (canal) lugares[0] = GX - bloques[0].b.izq
  else {
    let x = 0
    bloques.forEach((s, i) => { lugares[i] = x - s.b.izq; x += anchos[i] + GX })
    const centro = (lugares[0] + lugares[lugares.length - 1]) / 2
    lugares.forEach((_, i) => { lugares[i] -= centro })
  }
  bloques.forEach((s, i) => {
    // Una pila cuelga de su lomo, que está en el borde izquierdo; un órgano, del centro de su caja.
    const x = lugares[i] + (s.b.caja ? 0 : s.b.izq)
    b.lineas.push({ puntos: [[0, desde], [0, y], [x, y], [x, y + GV / 2]], tipo: s.tipo, de: padre, a: s.id })
    pegar(b, s.b, lugares[i], y + GV / 2)
  })
  return lugares
}

const enPilas = (lista: Organo[], nivel: number, padre: number, filas: number) =>
  partir(lista, filas).map((g) => ({ b: pila(g, nivel, padre), tipo: 'jerarquica' as Vinculo, id: g[0].id }))

function bloque(o: Organo, nivel: number): Bloque {
  const b = vacio()
  const caja = nuevaCaja(o, nivel)
  b.caja = caja; b.cajas.push(caja); b.izq = -caja.w / 2; b.der = caja.w / 2; b.alto = ocupa(caja)
  if (!o.hijos.length) return b
  const de = (l: ReturnType<typeof lugar>) => o.hijos.filter((h) => lugar(h, o) === l)
  const abajo = de('abajo'), bandas = de('banda'), apoyo = de('apoyo'), asesor = de('asesor'), izq = de('izq'), der = de('der')

  if (abajo.length === o.hijos.length && abajo.every(hoja) && (nivel > 1 || abajo.length > 5)) {
    if (abajo.length <= FILAS_PILA + 2) {
      pegar(b, pila(abajo, nivel + 1, o.id), (W - caja.w) / 2, caja.h + GP)
      for (const l of b.lineas) l.puntos[0][1] = caja.h
    } else enFila(b, enPilas(abajo, nivel + 1, o.id, FILAS_PILA), caja.h + GV / 2, caja.h, o.id, false)
    return b
  }
  alCostado(b, caja, izq, nivel, -1)
  alCostado(b, caja, der, nivel, 1)
  let y = b.alto + GV
  // Con un solo órgano debajo (la Gerencia Municipal bajo la Alcaldía), él sigue en el eje y las bandas bajan por el costado.
  const alLado = bandas.length > 0 && abajo.length === 1 ? b.alto + GV / 2 : 0
  // Apoyo a la izquierda y asesoramiento a la derecha: las cajas sueltas, unidas al tronco; las que se abren, bajo una línea.
  const sueltas = [[apoyo.filter(hoja), -1], [asesor.filter(hoja), 1]] as const
  let hasta = y
  for (const [lista, s] of sueltas) {
    let yy = y
    for (const h of lista) {
      const c = bloque(h, nivel + 1)
      b.lineas.push({ puntos: [[0, caja.h], [0, yy + c.caja!.h / 2], [s * LADO, yy + c.caja!.h / 2]], tipo: h.vinculo, de: o.id, a: h.id })
      const alto = c.alto
      pegar(b, c, s * (LADO + c.caja!.w / 2), yy)
      yy += alto + GP
    }
    hasta = Math.max(hasta, yy)
  }
  if (hasta > y) y = hasta + GV / 2
  const abiertas = [[apoyo.filter((h) => !hoja(h)), -1], [asesor.filter((h) => !hoja(h)), 1]] as const
  hasta = y
  for (const [lista, s] of abiertas) {
    let x = s * LADO
    for (const h of lista) {
      const c = bloque(h, nivel + 1), eje = x - (s > 0 ? c.izq : c.der)
      b.lineas.push({ puntos: [[0, caja.h], [0, y], [eje, y], [eje, y + GV / 2]], tipo: h.vinculo, de: o.id, a: h.id })
      x += s * (c.der - c.izq + GX)
      hasta = Math.max(hasta, y + GV / 2 + c.alto)
      pegar(b, c, eje, y + GV / 2)
    }
  }
  if (hasta > y) y = hasta + GV
  const lugares = new Map<number, { x: number; y: number; izq: number }>()
  if (abajo.length) {
    // La alta dirección nunca se apila con las oficinas: un consejo directivo va en la fila, en el orden de su norma.
    const suelta = (h: Organo) => hoja(h) && h.clase !== 'alta_direccion'
    const juntas = abajo.filter(suelta), abre = abajo.filter((h) => !suelta(h))
    const fila = [...abre.map((h) => ({ b: bloque(h, nivel + 1), tipo: h.vinculo, id: h.id })),
      ...(juntas.length > 2 ? enPilas(juntas, nivel + 1, o.id, FILAS_PILA) : juntas.map((h) => ({ b: bloque(h, nivel + 1), tipo: h.vinculo, id: h.id })))]
    const bordes = fila.map((f) => f.b.izq)
    const xs = enFila(b, fila, y, caja.h, o.id, bandas.length > 0 && !alLado)
    fila.forEach((f, i) => { if (f.b.caja) lugares.set(f.id, { x: f.b.caja.x, y: f.b.caja.y + f.b.caja.h / 2, izq: xs[i] + bordes[i] }) })
    y = b.alto + GV
  }
  const grupos = new Map<string, Organo[]>()
  const propias: Separacion[] = []
  for (const h of bandas) { const t = h.banda || BANDAS[h.clase]; grupos.set(t, [...(grupos.get(t) ?? []), h]) }
  let i = 0
  const costado = b.izq - GX
  for (const [texto, lista] of grupos) {
    const sep: Separacion = { x1: b.izq, x2: b.der, y, texto }
    b.separaciones.push(sep)
    propias.push(sep)
    y += 26
    const cabe = Math.max(4, Math.floor((b.der - b.izq) / (W + GX)))
    const filas = Math.max(FILAS_BANDA, Math.ceil(lista.filter(hoja).length / cabe))
    const juntas = lista.filter(hoja)
    const fila = [...lista.filter((h) => !hoja(h)).map((h) => ({ b: bloque(h, nivel + 1), tipo: h.vinculo, id: h.id })),
      ...(juntas.length > 3 ? enPilas(juntas, nivel + 1, o.id, filas) : juntas.map((h) => ({ b: bloque(h, nivel + 1), tipo: h.vinculo, id: h.id })))]
    // Lo que la banda entera coordina con los órganos de línea se dibuja una vez, por el canal que hay entre ellos.
    const comunes = (lista[0].tambien ?? []).filter((t) => lugares.has(t.id) && lista.every((h) => h.tambien?.some((u) => u.id === t.id)))
    const ultima = ++i === grupos.size
    const antes = b.lineas.length
    enFila(b, fila, y, caja.h, o.id, !ultima && !alLado)
    if (alLado) for (const l of b.lineas.slice(antes)) if (l.de === o.id && l.puntos[0][0] === 0 && l.puntos[0][1] === caja.h) {
      l.puntos.splice(0, 2, [0, caja.h], [0, alLado], [costado, alLado], [costado, y])
      b.izq = Math.min(b.izq, costado)
    }
    const suyas = b.cajas.filter((c) => lista.some((h) => h.id === c.id)).sort((p, q) => p.x - q.x || p.y - q.y)
    const llegada = b.izq - GX / 2, primera = suyas[0], medio = primera.y + primera.h / 2
    for (const t of comunes) {
      const p = lugares.get(t.id)!, canal = p.izq - 8
      b.lineas.push({ puntos: [[p.x, p.y], [canal, p.y], [canal, sep.y - 10], [llegada, sep.y - 10], [llegada, medio], [primera.x, medio]],
        tipo: t.tipo, de: t.id, a: primera.id })
    }
    if (comunes.length) b.izq = llegada
    y = b.alto + GV
  }
  for (const s of propias) { s.x1 = Math.min(s.x1, b.izq); s.x2 = Math.max(s.x2, b.der) }
  return b
}

/** Los tramos de todas las líneas, unidos los que se pisan. */
export function sinRepetir(lineas: Linea[]): Trazo[] {
  const carriles = new Map<string, { tipo: Vinculo; vertical: boolean; fijo: number; tramos: [number, number][] }>()
  for (const l of lineas) for (let i = 1; i < l.puntos.length; i++) {
    const [x1, y1] = l.puntos[i - 1], [x2, y2] = l.puntos[i], vertical = Math.abs(x1 - x2) < 0.1
    const a = vertical ? y1 : x1, b = vertical ? y2 : x2
    if (Math.abs(a - b) < 0.1) continue
    const fijo = Math.round((vertical ? x1 : y1) * 2) / 2, clave = `${l.tipo}|${vertical}|${fijo}`
    const c = carriles.get(clave) ?? { tipo: l.tipo, vertical, fijo, tramos: [] }
    c.tramos.push([Math.min(a, b), Math.max(a, b)])
    carriles.set(clave, c)
  }
  const salida: Trazo[] = []
  for (const { tipo, vertical, fijo, tramos } of carriles.values()) {
    tramos.sort((a, b) => a[0] - b[0])
    const juntos: [number, number][] = []
    for (const [a, b] of tramos) {
      const u = juntos[juntos.length - 1]
      if (u && a <= u[1] + 0.1) u[1] = Math.max(u[1], b); else juntos.push([a, b])
    }
    for (const [a, b] of juntos) salida.push(vertical ? { x1: fijo, y1: a, x2: fijo, y2: b, tipo } : { x1: a, y1: fijo, x2: b, y2: fijo, tipo })
  }
  return salida
}

const cuantos = (o: Organo): number => 1 + o.hijos.reduce((s, h) => s + cuantos(h), 0)

export interface Entidad { cabezas: Organo[]; adscritos: Organo[]; entreCabezas?: { a: number; b: number; tipo: Vinculo }[] }

/** El trazado de una entidad: sus órganos de cabeza a la misma altura y, al pie, sus organismos adscritos. */
export function trazar(e: Entidad): Trazado {
  const orden = [...e.cabezas].sort((a, b) => cuantos(b) - cuantos(a))
  const b = orden.length ? bloque(orden[0], 1) : vacio()
  const principal = b.caja
  for (const o of orden.slice(1)) {
    const c = bloque(o, o.clase === 'alta_direccion' ? 1 : 2), alto = c.caja!, cerca = b.cajas.filter((k) => k.y < c.alto + GV).map((k) => k.x)
    const x = Math.min(b.der, ...cerca) - GX * 2 - c.der, une = (e.entreCabezas ?? []).find((u) => u.a === o.id || u.b === o.id)
    pegar(b, c, x, 0)
    if (une && principal) b.lineas.push({ puntos: [[alto.x + alto.w / 2, 0], [alto.x + alto.w / 2, -16], [0, -16], [0, 0]], tipo: une.tipo, de: o.id, a: principal.id })
  }
  if (e.adscritos.length) {
    let y = b.alto + GV * 1.6
    b.separaciones.push({ x1: b.izq, x2: b.der, y, texto: 'Organismos adscritos, sin línea de mando' })
    y += 24
    const cabe = Math.max(3, Math.floor((b.der - b.izq + GX) / (W + GX)))
    for (const fila of partir(e.adscritos, cabe)) {
      const cs = fila.map((o) => nuevaCaja({ ...o, clase: 'adscrito' }, 2)), ancho = fila.length * (W + GX) - GX
      const medio = (b.izq + b.der) / 2
      cs.forEach((c, i) => { c.x = medio - ancho / 2 + i * (W + GX); c.y = y; b.cajas.push(c) })
      y += Math.max(...cs.map((c) => c.h)) + GP * 1.5
    }
    b.izq = Math.min(b.izq, ...b.cajas.map((c) => c.x)); b.der = Math.max(b.der, ...b.cajas.map((c) => c.x + c.w)); b.alto = y
    const s = b.separaciones[b.separaciones.length - 1]
    s.x1 = b.izq; s.x2 = b.der
  }
  const dx = MARGEN - b.izq, dy = MARGEN, fin = vacio()
  pegar(fin, b, dx, dy)
  return { cajas: fin.cajas, lineas: fin.lineas, trazos: sinRepetir(fin.lineas), separaciones: fin.separaciones, w: b.der - b.izq + MARGEN * 2, h: b.alto + MARGEN * 2 }
}
