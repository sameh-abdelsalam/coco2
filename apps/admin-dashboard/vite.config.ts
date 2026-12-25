import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // One id per build: answers kept across a tab reload (lib/last-seen.ts) never outlive a deploy.
  define: { 'import.meta.env.VITE_BUILD_ID': JSON.stringify(String(Date.now())) },
  // In development /api goes to the local Go API (tools/dev-api.sh), like nginx does on the server,
  // so the dashboard calls the same address everywhere (VITE_API_URL=/api/v1).
  server: {
    // API_TARGET=https://dashboard.cocoorders.com tries the local dashboard against the live API (owner, 2026-12-13):
    // the request looks as if it came from the live dashboard (Host and Origin), so its sign-in works.
    proxy: {
      '/api': process.env.API_TARGET
        ? {
            target: process.env.API_TARGET,
            changeOrigin: true,
            secure: true,
            headers: { origin: process.env.API_TARGET },
            cookieDomainRewrite: '',
          }
        : 'http://127.0.0.1:8080',
    },
  },
  // The live server's script rule (deploy/server-setup.sh), so the browser tests run under it.
  preview: { headers: { 'Content-Security-Policy': "script-src 'self' https://static.cloudflareinsights.com; worker-src 'self' blob:" } },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
});
