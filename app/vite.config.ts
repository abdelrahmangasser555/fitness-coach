import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import path from 'node:path'

const proxy = { '/api': { target: process.env.API_PROXY || 'http://127.0.0.1:8787', changeOrigin: true } }
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, './src') } },
  build: { chunkSizeWarningLimit: 1600 },
  server: { proxy, host: true, port: 5173 },
  preview: { proxy, host: true, port: 4173 },
})
