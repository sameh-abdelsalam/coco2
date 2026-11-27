import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';

export default defineConfig(({mode}) => {
  // KOKO_STORE_BASE is the path the store is served under, for example /sam/ on kokoorders.online
  // (written to .env.production.local by deploy/deploy-storefront.sh); "/" when not set.
  const env = loadEnv(mode, process.cwd(), '');
  return {
    base: env.KOKO_STORE_BASE || '/',
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
