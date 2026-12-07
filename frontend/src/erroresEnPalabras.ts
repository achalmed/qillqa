/** Un detalle sin `mensaje` dicho en palabras (Edison, 2026-11-15: al pegar un estudio salía solo «Error 422»): la lista
 *  `errores` de un pegado o de una validación propia («Falta «Título» (titulo), que es obligatorio.»), o los de FastAPI
 *  (`[{loc, msg}]`). Sin nada de eso, `undefined` y queda el «Error N». Pura. */
export function erroresEnPalabras(detalle: unknown): string | undefined {
  const lista = Array.isArray(detalle) ? detalle : (detalle as { errores?: unknown } | null | undefined)?.errores
  if (!Array.isArray(lista) || lista.length === 0) return undefined
  const partes = lista.map((e) => {
    if (typeof e === 'string') return e
    const o = e as { msg?: string; loc?: unknown[] }
    const donde = Array.isArray(o.loc) ? o.loc.filter((x) => x !== 'body').join(' › ') : ''
    return o.msg ? (donde ? `${donde}: ${o.msg}` : o.msg) : ''
  }).filter(Boolean)
  return partes.length ? partes.slice(0, 4).join(' ') + (partes.length > 4 ? ` (y ${partes.length - 4} más)` : '') : undefined
}
