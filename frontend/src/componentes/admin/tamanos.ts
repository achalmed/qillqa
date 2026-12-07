/** «1,2 GB», «340 MB», «12 KB»: un tamaño legible (lo mismo que `almacenamiento.legible` del backend; 2026-11-23). */
export function legible(n: number): string {
  let v = n
  for (const u of ['B', 'KB', 'MB', 'GB', 'TB']) {
    if (v < 1024 || u === 'TB') return (u === 'B' || u === 'KB' || v >= 100 ? `${v.toFixed(0)} ${u}` : `${v.toFixed(1)} ${u}`).replace('.', ',')
    v /= 1024
  }
  return `${n} B`
}
