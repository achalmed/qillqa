/// <reference types="vite/client" />

/** Datos de la construcción de la web (vite.config.ts → src/acercaDe.ts). */
interface ConstruccionQillqa {
  version: string
  commit: string | null
  fechaCommit: string | null
  construida: string
  bibliotecas: [string, string | null][]
}

interface Window {
  /** Los pone vite.config.ts en el index.html de cada build, NUNCA en el JS: ver `construccionEnElIndex`. */
  __QILLQA_CONSTRUCCION__?: ConstruccionQillqa
}
