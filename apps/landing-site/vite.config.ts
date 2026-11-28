import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

// On the server the intro site's files are served from /store/_intro/ (nginx already serves files
// under /store/), while its pages stay at / and /privacy: the deploy copies the built index.html to
// web/index.html and web/privacy.html. Local dev keeps the root path.
export default defineConfig(({command}) => ({
  base: command === 'build' ? '/store/_intro/' : '/',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
}));
