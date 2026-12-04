import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// 2 つのエントリ:
//   index.html  … 操作パネル（STUDIO / LIBRARY / DIRECTOR / EDITOR / ARCHIVE / SETTINGS）
//   output.html … 映像出力。OBS のブラウザソースで取り込む（操作 UI は一切描画しない）
const RELAY = `http://127.0.0.1:${process.env.ORIGIN_RELAY_PORT || 4317}`

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // /api は ORIGIN RELAY（素材ライブラリ等）へ。同一オリジンになるので CORS 不要
  server: { host: '127.0.0.1', port: 5173, strictPort: true, proxy: { '/api': RELAY } },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true, proxy: { '/api': RELAY } },
  build: {
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        output: resolve(import.meta.dirname, 'output.html'),
      },
    },
  },
})
