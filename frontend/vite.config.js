import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// "npm start" serves the site on this laptop. Requests for the back end are
// passed to the Go server, if one is running on port 8080.
const backend = 'http://localhost:8080';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: { '/api': backend, '/auth': backend, '/hooks': backend },
  },
  build: {
    outDir: 'build',
    // deploy/Caddyfile lets browsers keep /static/* for a year, because
    // every file name there changes when its contents do.
    assetsDir: 'static',
    // Keep fonts and images as files. Written into the styles as "data:"
    // text, fonts would be blocked by the Content-Security-Policy.
    assetsInlineLimit: 0,
  },
  test: {
    environment: 'jsdom', // a pretend browser
    globals: true, // test, expect and vi without importing them everywhere
    setupFiles: './src/test-setup.js',
  },
});
