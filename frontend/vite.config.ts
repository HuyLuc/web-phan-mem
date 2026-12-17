import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwind(), {
    name: 'novix-navigation-snapshot',
    apply: 'build',
    // Vite emits the entry module in <head>. Wait for it before capturing the new page.
    transformIndexHtml(html) {
      return html.replace('<script type="module"', '<script type="module" blocking="render"')
    },
  }],
  server: { proxy: { '/api': 'http://127.0.0.1:8001' } },
})
