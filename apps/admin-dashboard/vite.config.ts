import { fileURLToPath, URL } from "node:url"
import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
  ],
  // In development /api goes to the local Go API (tools/dev-api.sh), like nginx does on the server,
  // so the dashboard calls the same address everywhere (VITE_API_URL=/api/v1).
  server: {
    proxy: { "/api": "http://127.0.0.1:8080" },
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
})
