import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const contractsSrc = fileURLToPath(new URL('../../packages/contracts/src/index.ts', import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // Consume the shared contracts from source so Vite treats them as ESM (ARCHITECTURE D-01).
      '@bijliwala/contracts': contractsSrc,
    },
  },
  server: {
    port: 5173,
    proxy: { '/api': { target: 'http://localhost:3000', changeOrigin: true } },
  },
  build: { sourcemap: true, target: 'es2022' },
  test: {
    globals: true,
    environment: 'jsdom',
    // Requests a test does not mock must not reach a dev server on localhost:3000 (maybe on live data).
    environmentOptions: { jsdom: { url: 'http://localhost:39999/' } },
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    // The first test in each file cold-loads lazy route chunks; under a full parallel run that
    // alone can exceed Vitest's 5 s default. Assertions keep their own explicit findBy timeouts.
    testTimeout: 15_000,
    // jsdom route tests are CPU-heavy (each file transforms the router graph). Capping the
    // workers keeps cold loads within their waits instead of starving each other.
    maxWorkers: 4,
    minWorkers: 1,
  },
});
