import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
/** The clickable preview of the handover screens, with made-up data: `pnpm preview:screens`. Never part of the product build. */
export default defineConfig({ root: 'preview', publicDir: '../public', plugins: [react()], css: { postcss: { plugins: [] } }, build: { outDir: '../dist-preview', emptyOutDir: true, assetsInlineLimit: 1e8, chunkSizeWarningLimit: 2000 } })
