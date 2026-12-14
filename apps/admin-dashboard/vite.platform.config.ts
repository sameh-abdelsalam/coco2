import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// The platform admin panel (owner 2026-12-07): its own bundle in dist-platform, never part of the
// merchant dashboard. Relative asset paths, so nginx can serve it at the secret path set on the server.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: { 'import.meta.env.VITE_BUILD_ID': JSON.stringify(String(Date.now())) },
  base: './',
  server: { proxy: { '/api': 'http://127.0.0.1:8080' } },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    outDir: 'dist-platform',
    rollupOptions: { input: fileURLToPath(new URL('./platform.html', import.meta.url)) },
  },
});
