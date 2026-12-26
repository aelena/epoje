import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// Two builds from one codebase (see src/app/oracle/index.ts):
//   default       -> dist/        served by the API, which holds the model key
//   --mode pages  -> dist-pages/  static, bring-your-own-key, for GitHub Pages
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  // Relative asset URLs, so the static build works under any /<repo>/ path
  base: mode === 'pages' ? './' : '/',
  server: {
    port: 3000,
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: mode === 'pages' ? 'dist-pages' : 'dist',
  },
  worker: {
    format: 'es',  // the embedding worker loads its model code on demand
  },
  test: {
    include: ['src/app/**/*.test.ts'],
  },
}))
