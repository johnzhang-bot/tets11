import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5174,
    strictPort: true,
    watch: {
      // Watch the config file for changes
      ignored: ['!**/public/template_1_config.json'],
    },
  },
})
