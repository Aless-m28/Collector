import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  // Set VITE_BASE=/Collector/ for a GitHub Pages project site.
  base: process.env.VITE_BASE || '/',
  // Cache-busting key for static-data.json, unique for each build.
  define: {
    __STATIC_DATA_VERSION__: JSON.stringify(process.env.VITE_BUILD_ID || Date.now().toString(36)),
  },
  plugins: [react()],
  resolve: {
    alias: { '@': path.resolve(__dirname, 'src'), '@shared': path.resolve(__dirname, 'shared') },
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
    proxy: {
      '/api': { target: 'http://127.0.0.1:3001', changeOrigin: false, timeout: 15000, proxyTimeout: 15000 },
    },
  },
  build: {
    outDir: 'dist/client',
    emptyOutDir: true,
    target: 'es2020',
    cssCodeSplit: true,
    reportCompressedSize: true,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          react: ['react', 'react-dom', 'react-router-dom'],
        },
      },
    },
  },
});
