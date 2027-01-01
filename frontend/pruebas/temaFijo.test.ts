// El tema del Marco es siempre el mismo objeto (2026-12-28, src/theme.ts, temaFijoDe): si cambia en cada pintada, MUI
// repinta la página entera con cada guardado o aviso. Correr desde frontend/:  node --test pruebas/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const requerir = createRequire(import.meta.url)
const { ThemeProvider, createTheme } = requerir('@mui/material/styles') as { ThemeProvider: (p: object) => { props: { theme: unknown } }; createTheme: () => object }

test('MUI copia un tema dado como objeto y deja intacto el dado como función', () => {
  const tema = createTheme()
  const dado = () => tema
  assert.equal(ThemeProvider({ theme: dado, children: null }).props.theme, dado)
  // La razón de temaFijoDe. Si una versión nueva de MUI deja de copiarlo, esto falla y la función sobra.
  assert.notEqual(ThemeProvider({ theme: tema, children: null }).props.theme, tema)
})

test('el Marco da su tema como función', () => {
  const marco = readFileSync(new URL('../src/componentes/Marco.tsx', import.meta.url), 'utf8')
  const dados = marco.match(/<ThemeProvider theme=\{[^}]*\}/g) ?? []
  assert.ok(dados.length > 0)
  for (const x of dados) assert.match(x, /theme=\{temaFijoDe\(/)
})
