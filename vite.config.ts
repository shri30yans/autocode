import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'

const repoRoot = resolve(__dirname)
const clientRoot = resolve(repoRoot, 'client')
const sharedLib = resolve(repoRoot, 'lib')

export default defineConfig({
  plugins: [react()],
  root: clientRoot,
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: {
      '@lib': sharedLib,
      react: resolve(repoRoot, 'node_modules/react'),
      'react-dom': resolve(repoRoot, 'node_modules/react-dom'),
    },
  },
  optimizeDeps: {
    include: ['react', 'react-dom'],
  },
  server: {
    port: 5180,
    fs: {
      allow: [repoRoot],
    },
    proxy: {
      '/api': 'http://127.0.0.1:9480',
      '/ws': { target: 'ws://127.0.0.1:9480', ws: true },
    },
  },
  build: {
    outDir: '../dist/client',
    emptyOutDir: true,
  },
})
