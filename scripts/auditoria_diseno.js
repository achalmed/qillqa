/*
 * Auditoría de diseño de una pantalla de Qillqa (2026-11-12; docs/plataforma/rediseno-macos.md §Tercera fase y
 * §Todas las disciplinas). Se pega en la consola del navegador con la pantalla abierta; define `auditarDiseno()`,
 * que mide lo visible y devuelve un informe. No cambia nada de la página salvo mover el foco al medir el foco
 * visible (lo devuelve donde estaba).
 *
 *   auditarDiseno()                      → informe de la pantalla actual
 *   await auditarRutas(['/documentos'])  → navega dentro de la aplicación (sin recargar) y mide cada ruta
 *
 * Cada cifra sale de una regla con su fuente:
 *   contraste      WCAG 2.2 1.4.3: texto ≥ 4,5:1 contra el fondo que tiene debajo
 *   escala         diseno.ts: letra en 11, 12, 13, 14, 16, 20 o 24 px (más de 24 se admite: cifras y avatares)
 *   pesos          diseno.ts: 400, 600 y 700
 *   objetivos      Ley de Fitts, WCAG 2.5.8: todo control ≥ 24 × 24 px (salvo un enlace dentro de una frase, o uno
 *                  más chico con espacio: a 24 px de centro a centro de sus vecinos)
 *   controles      Ley de Hick: controles a la vista (cuantos menos, más rápida la decisión)
 *   primarias      Von Restorff: una sola acción rellena por pantalla
 *   foco           WCAG 2.4.7: el control enfocado con el teclado se distingue (pulsar Tab una vez antes de medir:
 *                  el navegador solo pinta :focus-visible si lo último fue el teclado)
 *   desborde       WCAG 1.4.10: sin desplazamiento horizontal de la página
 *   renglon        legibilidad: un párrafo largo no pasa de unos 90 caracteres por renglón
 *   api            umbral de Doherty: la respuesta llega en menos de 400 ms (mediana y p95)
 */
(() => {
  const ESCALA = new Set([11, 12, 13, 14, 16, 20, 24])
  const PESOS = new Set(['400', '600', '700'])
  // rgb()/rgba() en 0–255; color(srgb r g b / a) en 0–1 (lo que da color-mix o un tema con espacios de color).
  const rgba = (c) => {
    const n = (c.match(/[\d.]+/g) || []).map(Number)
    if (c.startsWith('color(')) { const [r, g, b, a] = n; return [r * 255, g * 255, b * 255, a ?? 1] }
    return n
  }
  const fondo = (el) => {
    const capas = []
    while (el) {
      const m = rgba(getComputedStyle(el).backgroundColor)
      if (m.length && (m[3] === undefined || m[3] > 0)) { capas.push(m); if (m[3] === undefined || m[3] >= 0.99) break }
      el = el.parentElement
    }
    let b = rgba(getComputedStyle(document.body).backgroundColor).slice(0, 3)
    if (b.length < 3) b = [255, 255, 255]
    for (let i = capas.length - 1; i >= 0; i--) { const l = capas[i], a = l[3] ?? 1; b = b.map((v, j) => Math.round(l[j] * a + v * (1 - a))) }
    return b
  }
  const lum = (c) => { const a = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2] }
  const razon = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
  const visible = (e) => {
    const r = e.getBoundingClientRect()
    if (!r.width || !r.height || r.bottom < 0 || r.top > innerHeight) return false
    const cs = getComputedStyle(e)
    return cs.visibility !== 'hidden' && cs.opacity !== '0' && !e.closest('.MuiCollapse-hidden,[aria-hidden=true]')
  }
  const nombre = (e) => (e.getAttribute('aria-label') || e.title || e.textContent || e.placeholder || e.tagName).trim().replace(/\s+/g, ' ').slice(0, 30)
  const CONTROLES = 'button,a[href],[role=button],[role=tab],[role=checkbox],[role=switch],[role=combobox],input:not([type=hidden]):not(.MuiSelect-nativeInput),textarea,select'

  function auditarDiseno() {
    const bajos = [], fuera = new Set(), pesosFuera = new Set(), renglones = []
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let t; (t = w.nextNode());) {
      if (!t.textContent.trim()) continue
      const p = t.parentElement
      if (!visible(p) || p.closest('canvas,svg,.ProseMirror-hideselection')) continue
      const cs = getComputedStyle(p)
      const px = parseFloat(cs.fontSize)
      if (px <= 24 && !ESCALA.has(px) && !p.closest('.MuiAvatar-root')) fuera.add(px)
      if (!PESOS.has(cs.fontWeight)) pesosFuera.add(cs.fontWeight)
      if (p.closest('.Mui-disabled,[disabled],[aria-disabled=true]')) continue
      const c = rgba(cs.color)
      if (c[3] !== undefined && c[3] < 1) continue
      const r = razon(c, fondo(p))
      if (r < 4.5) bajos.push(`${t.textContent.trim().slice(0, 24)} · ${r.toFixed(2)}`)
    }
    for (const p of document.querySelectorAll('p, .MuiTypography-body1, .MuiTypography-body2')) {
      if (!visible(p) || p.textContent.length < 160) continue
      const cpl = p.getBoundingClientRect().width / (parseFloat(getComputedStyle(p).fontSize) * 0.5)
      if (cpl > 90) renglones.push(`${nombre(p).slice(0, 20)}… · ${Math.round(cpl)} car.`)
    }
    const ctl = [...document.querySelectorAll(CONTROLES)].filter(visible)
    // Un campo se toca en toda su caja (MuiInputBase), no solo en el renglón del texto.
    const caja = (e) => (e.closest('.MuiInputBase-root') || e).getBoundingClientRect()
    const chicos = ctl.filter((e) => {
      const r = caja(e)
      const enFrase = e.tagName === 'A' && getComputedStyle(e).display === 'inline'
      return !enFrase && (r.width < 23.5 || r.height < 23.5)
    })
    // Excepción de separación de WCAG 2.5.8: el círculo de 24 px centrado en un objetivo chico no toca a otro objetivo
    // ni al círculo de otro chico (centros a ≥ 24 px). Los controles anidados (uno dentro de otro) no se comparan.
    const centro = (r) => [r.left + r.width / 2, r.top + r.height / 2]
    const aRect = (p, r) => Math.hypot(Math.max(r.left - p[0], 0, p[0] - r.right), Math.max(r.top - p[1], 0, p[1] - r.bottom))
    const peq = chicos.filter((e) => {
      const c = centro(caja(e))
      return ctl.some((o) => {
        if (o === e || o.contains(e) || e.contains(o)) return false
        const r = caja(o)
        return chicos.includes(o) ? Math.hypot(...centro(r).map((v, i) => v - c[i])) < 23.5 : aRect(c, r) < 11.75
      })
    }).map((e) => `${nombre(e)} ${Math.round(e.getBoundingClientRect().width)}×${Math.round(e.getBoundingClientRect().height)}`)
    // Una acción partida (ButtonGroup: «Subir ▾») cuenta una vez; el botón flotante del módulo se informa aparte.
    const vistos = new Set()
    const primarias = ctl.filter((e) => e.classList.contains('MuiButton-contained')).filter((e) => {
      const g = e.closest('.MuiButtonGroup-root') || e
      if (vistos.has(g)) return false
      vistos.add(g); return true
    }).map(nombre)
    const flotantes = ctl.filter((e) => e.classList.contains('MuiFab-root')).length
    // Foco visible: se enfoca cada uno de los primeros controles y se compara su contorno y su sombra.
    const previo = document.activeElement, sinFoco = []
    for (const e of ctl.filter((x) => x.tagName !== 'INPUT' && x.tagName !== 'TEXTAREA').slice(0, 25)) {
      const antes = getComputedStyle(e), a = `${antes.outlineStyle}${antes.outlineWidth}${antes.boxShadow}${antes.backgroundColor}`
      e.focus({ preventScroll: true })
      if (document.activeElement !== e) continue
      const d = getComputedStyle(e), b = `${d.outlineStyle}${d.outlineWidth}${d.boxShadow}${d.backgroundColor}`
      const conClase = e.classList.contains('Mui-focusVisible')
      if (a === b && !conClase) sinFoco.push(nombre(e))
      e.blur()
    }
    if (previo && previo.focus) previo.focus({ preventScroll: true })
    return {
      ruta: location.pathname, ancho: innerWidth,
      contraste: bajos.length, contrasteMuestra: bajos.slice(0, 4),
      escalaFuera: [...fuera].sort((a, b) => a - b), pesosFuera: [...pesosFuera],
      objetivos: peq.length, objetivosMuestra: peq.slice(0, 4),
      controles: ctl.length, primarias: primarias.length, primariasMuestra: primarias.slice(0, 3), flotantes,
      focoInvisible: sinFoco.length, focoMuestra: sinFoco.slice(0, 3),
      desborde: document.documentElement.scrollWidth > innerWidth + 1,
      // Umbral de Doherty: la respuesta de la API, en ms (mediana y p95 de lo pedido desde que abrió la página).
      api: (() => {
        const t = performance.getEntriesByType('resource').filter((x) => x.name.includes('/api/')).map((x) => x.duration).sort((a, b) => a - b)
        return t.length ? { n: t.length, mediana: Math.round(t[Math.floor(t.length / 2)]), p95: Math.round(t[Math.floor(t.length * 0.95)]) } : null
      })(),
      renglonLargo: renglones.slice(0, 3),
    }
  }

  async function auditarRutas(rutas, espera = 3500) {
    const salida = []
    for (const r of rutas) {
      history.pushState({}, '', r)
      dispatchEvent(new PopStateEvent('popstate'))
      await new Promise((ok) => setTimeout(ok, espera))
      try { salida.push(auditarDiseno()) } catch (err) { salida.push({ ruta: r, error: String(err) }) }
    }
    return salida
  }

  window.auditarDiseno = auditarDiseno
  window.auditarRutas = auditarRutas
  return 'auditarDiseno() y auditarRutas([...]) listos'
})()
