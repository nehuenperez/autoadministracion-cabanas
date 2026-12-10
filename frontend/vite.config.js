// cabanas-frontend/vite.config.js
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { NEGOCIO } from './src/config/negocio.js'

// Completa el nombre del complejo en index.html (%NOMBRE_NEGOCIO%), para que
// esté escrito en un solo lugar: src/config/negocio.js
const nombreDelNegocio = {
  name: 'nombre-del-negocio',
  transformIndexHtml: (html) => html.replaceAll('%NOMBRE_NEGOCIO%', NEGOCIO.nombre),
}

export default defineConfig({
  plugins: [react(), tailwindcss(), nombreDelNegocio],
})
