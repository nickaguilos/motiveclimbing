import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // Relative assets work at both / and /repository-name/ on GitHub Pages.
  base: './',
  css: {
    preprocessorOptions: {
      // Bootstrap 5 still uses deprecated Sass internals; keep app warnings visible.
      scss: { quietDeps: true },
    },
  },
})
