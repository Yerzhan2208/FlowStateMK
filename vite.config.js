import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    // Camera and mic need a secure context; http://localhost counts as one.
    host: 'localhost',
    port: 5173,
  },
  optimizeDeps: {
    // ml5 is only imported lazily (after camera permission). Without this,
    // Vite discovers it on first use in dev and reloads the page, which
    // would wipe a running session.
    include: ['ml5'],
  },
  test: {
    // Pure-logic tests run in node. Tests that need the DOM opt in with
    // a `// @vitest-environment jsdom` comment at the top of the file.
    environment: 'node',
    include: ['tests/**/*.test.js'],
  },
});
