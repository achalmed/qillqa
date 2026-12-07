import { defineConfig, mergeConfig } from 'vite'
import base from './vite.config'
export default defineConfig(async (env) => {
  const b = typeof base === 'function' ? await (base as any)(env) : base
  return mergeConfig(b, { resolve: { alias: [{ find: /^@qillqa\/yachay(\/.*)?$/, replacement: '@qillqa/yachay-lab$1' }] } })
})
