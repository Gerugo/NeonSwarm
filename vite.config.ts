import {defineConfig} from 'vite';

export default defineConfig({
  base: './',
  server: {
    port: 8000,
    strictPort: false,
    hmr: process.env.DISABLE_HMR !== 'true',
    watch: process.env.DISABLE_HMR === 'true' ? null : {},
  },
});
