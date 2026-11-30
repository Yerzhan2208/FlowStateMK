import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  server: {
    // Camera and mic need a secure context; http://localhost counts as one.
    host: 'localhost',
    port: 5173,
  },
  optimizeDeps: {
    // ml5 and p5 are only imported lazily (after camera permission). Without
    // this, Vite discovers them on first use in dev and reloads the page,
    // which would wipe a running session.
    include: ['ml5', 'p5'],
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        debug: resolve(import.meta.dirname, 'debug.html'),
      },
    },
  },
  test: {
    // Pure-logic tests run in node. Tests that need the DOM opt in with
    // a `// @vitest-environment jsdom` comment at the top of the file.
    environment: 'node',
    include: ['tests/**/*.test.js'],
  },
});
